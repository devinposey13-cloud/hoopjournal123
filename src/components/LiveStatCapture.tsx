import { useState, useCallback, useEffect, useRef, useContext } from 'react';
import { ShotCourt } from '@/components/live/ShotCourt';
import { ActiveProfileContext } from '@/hooks/useActiveProfile';
import { ChartShot, ShotSpot, chartFromHistory, newShotId, suggestPoints, validSpot } from '@/lib/shotChart';
import { HoopJournalMark } from '@/components/HoopJournalBrand';
import { useVoiceMode } from '@/hooks/useVoiceMode';
import { parseCall, VOICE_LABELS, type VoiceStat } from '@/lib/voiceCalls';
import { STATE_TEXT, VoiceBar, VoiceSetupDialog, type VoiceReviewItem } from '@/components/live/VoiceControls';
import { Button } from '@/components/ui/button';
import { LongPressButton } from '@/components/ui/long-press-button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { 
  ArrowLeft, 
  Undo2, 
  Save, 
  Target, 
  Circle,
  Repeat,
  Zap,
  Shield,
  HandMetal,
  AlertCircle,
  X,
  Camera,
  ImageIcon,
  Trash2,
  UserX,
  Radio,
  Check,
  Mic
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { FireCelebration } from './FireCelebration';
import { StatFlash, getFlashConfig } from './StatFlash';
import { useSoundEffects } from '@/hooks/useSoundEffects';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { useLiveStatsAutosave } from '@/hooks/useLiveStatsAutosave';
import { useShakeDetector } from '@/hooks/useShakeDetector';
import { HalfStats } from '@/types/basketball';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface LiveStats {
  points: number;
  fgMade: number;
  fgAttempted: number;
  threePtMade: number;
  threePtAttempted: number;
  ftMade: number;
  ftAttempted: number;
  rebounds: number;
  offensiveRebounds: number;
  defensiveRebounds: number;
  assists: number;
  steals: number;
  blocks: number;
  turnovers: number;
  fouls: number;
}

interface StatAction {
  type: keyof LiveStats;
  value: number;
  label: string;
  half: 1 | 2;
  /** Where the shot was taken, only when the player tapped the court for it. */
  shot?: ShotSpot;
  /** Set only on a call logged by Voice Mode, so that one call can be undone or given a spot. Never holds what was said. */
  voice?: string;
}

/** Takes one recorded action back out of a half's numbers. */
function withoutAction(stats: LiveStats, action: StatAction): LiveStats {
  const next = { ...stats };
  const drop = (key: keyof LiveStats, by = 1) => { next[key] = Math.max(0, next[key] - by); };
  switch (action.type) {
    case 'fgMade': drop('fgMade'); drop('fgAttempted'); drop('points', 2); break;
    case 'threePtMade': drop('threePtMade'); drop('threePtAttempted'); drop('points', 3); break;
    case 'ftMade': drop('ftMade'); drop('ftAttempted'); drop('points', 1); break;
    case 'offensiveRebounds': drop('offensiveRebounds'); drop('rebounds'); break;
    case 'defensiveRebounds': drop('defensiveRebounds'); drop('rebounds'); break;
    default: drop(action.type, action.value);
  }
  return next;
}

/** A spot tapped on the court that is waiting for Made or Miss; it counts for nothing yet. */
interface PendingShot {
  x: number;
  y: number;
  /** Decided by where the spot is, the way Courtside does. */
  pts: 2 | 3;
}

export interface TeamScore {
  us: number;
  them: number;
}

export interface LiveStatsSaveData {
  total: LiveStats;
  firstHalf: HalfStats;
  secondHalf: HalfStats;
  gamePhotoUrl?: string;
  /** Shots the player placed on the court. Shots logged without a location are not in it. */
  shotChart?: ChartShot[];
  isWin?: boolean;
  halftimeScore?: TeamScore;
  finalScore?: TeamScore;
}

interface LiveStatCaptureProps {
  opponent: string;
  initialStats?: Partial<LiveStats>;
  onSave: (stats: LiveStats, halfData?: LiveStatsSaveData, isGameOver?: boolean) => void;
  onCancel: () => void;
  isSaving?: boolean;
  onPhotoCapture?: (photoUrl: string) => void;
}

const defaultStats: LiveStats = {
  points: 0,
  fgMade: 0,
  fgAttempted: 0,
  threePtMade: 0,
  threePtAttempted: 0,
  ftMade: 0,
  ftAttempted: 0,
  rebounds: 0,
  offensiveRebounds: 0,
  defensiveRebounds: 0,
  assists: 0,
  steals: 0,
  blocks: 0,
  turnovers: 0,
  fouls: 0,
};

export function LiveStatCapture({ 
  opponent, 
  initialStats, 
  onSave, 
  onCancel,
  isSaving = false,
  onPhotoCapture
}: LiveStatCaptureProps) {
  const [currentHalf, setCurrentHalf] = useState<1 | 2>(1);
  const [firstHalfStats, setFirstHalfStats] = useState<LiveStats>({ ...defaultStats });
  const [secondHalfStats, setSecondHalfStats] = useState<LiveStats>({ ...defaultStats });
  const [history, setHistory] = useState<StatAction[]>([]);
  const [lastAction, setLastAction] = useState<string | null>(null);
  const [showFireCelebration, setShowFireCelebration] = useState(false);
  const [statFlash, setStatFlash] = useState<{
    show: boolean;
    emoji: string;
    message: string;
    variant: 'success' | 'danger' | 'warning' | 'neutral';
  } | null>(null);
  const [gamePhoto, setGamePhoto] = useState<string | null>(null);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [showGameOverDialog, setShowGameOverDialog] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [isWin, setIsWin] = useState<boolean | null>(null);
  const [soundEffectsEnabled, setSoundEffectsEnabled] = useState(() => {
    try { return localStorage.getItem('hj-sound-effects') === 'true'; } catch { return false; }
  });
  const [hasRestoredFromAutosave, setHasRestoredFromAutosave] = useState(false);
  const [showHalftimeDialog, setShowHalftimeDialog] = useState(false);
  const [halftimeScore, setHalftimeScore] = useState<TeamScore | null>(null);
  const [halftimeScoreInput, setHalftimeScoreInput] = useState({ us: '', them: '' });
  const [finalScore, setFinalScore] = useState<TeamScore | null>(null);
  const [finalScoreInput, setFinalScoreInput] = useState({ us: '', them: '' });
  const [pendingWinSelection, setPendingWinSelection] = useState<boolean | null>(null);
  const [showFinalScoreDialog, setShowFinalScoreDialog] = useState(false);
  const [editingStat, setEditingStat] = useState<{ key: keyof LiveStats; label: string } | null>(null);
  const [editingValue, setEditingValue] = useState<string>('');
  const [pending, setPending] = useState<PendingShot | null>(null);
  // Read by the Made/Miss buttons so two fast taps can never count one spot twice.
  const pendingRef = useRef<PendingShot | null>(null);
  const [showRotateHint, setShowRotateHint] = useState(() => {
    try { return localStorage.getItem('hj-live-rotate-hint') !== 'off'; } catch { return true; }
  });
  const profile = useContext(ActiveProfileContext)?.activeProfile;
  const playerName = profile?.name || 'You';
  // Voice Mode: off until started by hand for this game. Calls waiting for an OK live in memory only.
  const [voiceReviews, setVoiceReviews] = useState<VoiceReviewItem[]>([]);
  const [locatingId, setLocatingId] = useState<string | null>(null);
  const [showVoiceSetup, setShowVoiceSetup] = useState(false);
  const voiceHandledRef = useRef(new Set<string>());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isAutosaveEnabledRef = useRef(true);
  const { playSound } = useSoundEffects();
  const { triggerHaptic } = useHapticFeedback();
  const { getSavedData, saveData, immediateSave, clearSavedData } = useLiveStatsAutosave(opponent);

  // Initialize with any passed initial stats (goes to first half)
  // Using a ref to track if we've initialized to prevent re-running on every render
  const hasInitialized = useRef(false);
  
  // Restore from autosave on mount
  useEffect(() => {
    if (hasInitialized.current) return;
    
    const savedData = getSavedData();
    if (savedData) {
      // Restore all state from autosave
      setCurrentHalf(savedData.currentHalf);
      setFirstHalfStats(savedData.firstHalfStats);
      setSecondHalfStats(savedData.secondHalfStats);
      setHistory(savedData.history);
      setGamePhoto(savedData.gamePhoto);
      setIsWin(savedData.isWin);
      
      if (savedData.halftimeScore) {
        setHalftimeScore(savedData.halftimeScore);
      }
      if (savedData.finalScore) {
        setFinalScore(savedData.finalScore);
      }
      setHasRestoredFromAutosave(true);
      
      toast.success('Restored your stats from autosave!', {
        description: 'Your previous session was recovered.',
        duration: 3000,
      });
      
      hasInitialized.current = true;
    } else if (initialStats) {
      hasInitialized.current = true;
      setFirstHalfStats(prev => ({ ...prev, ...initialStats }));
    }
  }, [getSavedData, initialStats]);

  // Autosave on state changes (debounced)
  useEffect(() => {
    if (!hasInitialized.current || !isAutosaveEnabledRef.current) return;
    
    saveData({
      opponent,
      currentHalf,
      firstHalfStats,
      secondHalfStats,
      history,
      gamePhoto,
      isWin,
      soundEffectsEnabled,
      halftimeScore,
      finalScore,
    });
  }, [opponent, currentHalf, firstHalfStats, secondHalfStats, history, gamePhoto, isWin, soundEffectsEnabled, halftimeScore, finalScore, saveData]);

  // Keep a ref of current state for unmount save
  const stateRef = useRef({
    opponent, currentHalf, firstHalfStats, secondHalfStats, history,
    gamePhoto, isWin, soundEffectsEnabled, halftimeScore, finalScore,
  });
  useEffect(() => {
    stateRef.current = {
      opponent, currentHalf, firstHalfStats, secondHalfStats, history,
      gamePhoto, isWin, soundEffectsEnabled, halftimeScore, finalScore,
    };
  }, [opponent, currentHalf, firstHalfStats, secondHalfStats, history, gamePhoto, isWin, soundEffectsEnabled, halftimeScore, finalScore]);

  // Save on unmount (navigation away) so data persists
  useEffect(() => {
    return () => {
      if (isAutosaveEnabledRef.current) {
        immediateSave(stateRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Immediate save when page becomes hidden (user switches tabs, receives call, etc.)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && isAutosaveEnabledRef.current) {
        immediateSave(stateRef.current);
      }
    };

    const handlePageHide = () => {
      if (isAutosaveEnabledRef.current) {
        immediateSave(stateRef.current);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
    };
  }, [immediateSave]);

  // Calculate total stats from both halves
  const totalStats: LiveStats = {
    points: firstHalfStats.points + secondHalfStats.points,
    fgMade: firstHalfStats.fgMade + secondHalfStats.fgMade,
    fgAttempted: firstHalfStats.fgAttempted + secondHalfStats.fgAttempted,
    threePtMade: firstHalfStats.threePtMade + secondHalfStats.threePtMade,
    threePtAttempted: firstHalfStats.threePtAttempted + secondHalfStats.threePtAttempted,
    ftMade: firstHalfStats.ftMade + secondHalfStats.ftMade,
    ftAttempted: firstHalfStats.ftAttempted + secondHalfStats.ftAttempted,
    rebounds: firstHalfStats.rebounds + secondHalfStats.rebounds,
    offensiveRebounds: firstHalfStats.offensiveRebounds + secondHalfStats.offensiveRebounds,
    defensiveRebounds: firstHalfStats.defensiveRebounds + secondHalfStats.defensiveRebounds,
    assists: firstHalfStats.assists + secondHalfStats.assists,
    steals: firstHalfStats.steals + secondHalfStats.steals,
    blocks: firstHalfStats.blocks + secondHalfStats.blocks,
    turnovers: firstHalfStats.turnovers + secondHalfStats.turnovers,
    fouls: firstHalfStats.fouls + secondHalfStats.fouls,
  };

  // Get current half stats for display
  const currentStats = currentHalf === 1 ? firstHalfStats : secondHalfStats;
  const setCurrentStats = currentHalf === 1 ? setFirstHalfStats : setSecondHalfStats;

  // Auto-hide fire celebration after delay
  useEffect(() => {
    if (showFireCelebration) {
      const timer = setTimeout(() => setShowFireCelebration(false), 1200);
      return () => clearTimeout(timer);
    }
  }, [showFireCelebration]);

  const recordStat = useCallback((action: Omit<StatAction, 'half'>) => {
    const fullAction: StatAction = { ...action, half: currentHalf };
    
    // Check if this is a made shot to trigger fire celebration
    const isMadeShot = action.type === 'fgMade' || action.type === 'threePtMade' || action.type === 'ftMade';
    const isMiss = action.type === 'fgAttempted' || action.type === 'threePtAttempted' || action.type === 'ftAttempted';
    
    // Trigger haptic feedback on mobile devices (iOS + Android)
    if (isMadeShot) {
      triggerHaptic('success'); // Double haptic for made shots
    } else if (isMiss || action.type === 'turnovers' || action.type === 'fouls') {
      triggerHaptic('light'); // Light haptic for negative stats
    } else {
      triggerHaptic('medium'); // Medium haptic for positive stats
    }
    
    // Play appropriate sound effect only if enabled
    if (soundEffectsEnabled) {
      if (isMadeShot) {
        playSound('make');
      } else if (action.type === 'ftAttempted') {
        playSound('miss_ft');
      } else if (action.type === 'threePtAttempted') {
        playSound('miss_3pt');
      } else if (isMiss) {
        playSound('miss');
      } else if (action.type === 'offensiveRebounds' || action.type === 'defensiveRebounds') {
        playSound('rebound');
      } else if (action.type === 'assists') {
        playSound('assist');
      } else if (action.type === 'steals') {
        playSound('steal');
      } else if (action.type === 'blocks') {
        playSound('block');
      } else if (action.type === 'turnovers') {
        playSound('turnover');
      } else if (action.type === 'fouls') {
        playSound('foul');
      }
    }
    
    setCurrentStats(prev => {
      const newStats = { ...prev };
      
      // Handle shot makes - also increment attempts and points
      if (action.type === 'fgMade') {
        newStats.fgMade += 1;
        newStats.fgAttempted += 1;
        newStats.points += 2;
      } else if (action.type === 'threePtMade') {
        newStats.threePtMade += 1;
        newStats.threePtAttempted += 1;
        newStats.points += 3;
      } else if (action.type === 'ftMade') {
        newStats.ftMade += 1;
        newStats.ftAttempted += 1;
        newStats.points += 1;
      } else if (action.type === 'fgAttempted') {
        // Miss - only increment attempts
        newStats.fgAttempted += 1;
      } else if (action.type === 'threePtAttempted') {
        newStats.threePtAttempted += 1;
      } else if (action.type === 'ftAttempted') {
        newStats.ftAttempted += 1;
      } else if (action.type === 'offensiveRebounds') {
        newStats.offensiveRebounds += 1;
        newStats.rebounds += 1;
      } else if (action.type === 'defensiveRebounds') {
        newStats.defensiveRebounds += 1;
        newStats.rebounds += 1;
      } else {
        newStats[action.type] += action.value;
      }
      
      // Check for foul trouble (4+ fouls) - combine with other half stats
      if (action.type === 'fouls') {
        const otherHalfFouls = currentHalf === 1 ? secondHalfStats.fouls : firstHalfStats.fouls;
        const newTotalFouls = newStats.fouls + otherHalfFouls;
        
        if (newTotalFouls >= 4) {
          // Triple haptic pattern for foul trouble warning
          triggerHaptic('error');
          setTimeout(() => triggerHaptic('error'), 150);
          
          const foulMessage = newTotalFouls === 5 
            ? '⚠️ FOULED OUT! 5 fouls' 
            : `⚠️ Foul trouble! ${newTotalFouls} fouls`;
          
          toast.warning(foulMessage, {
            duration: 3000,
            icon: '🏀',
          });
        }
      }
      
      return newStats;
    });
    
    setHistory(prev => [...prev, fullAction]);
    setLastAction(action.label);
    
    // Trigger fire celebration for made shots
    if (isMadeShot) {
      setShowFireCelebration(true);
    } else {
      // Trigger stat flash for other actions
      const flashConfig = getFlashConfig(action.type);
      if (flashConfig) {
        setStatFlash({ show: true, ...flashConfig });
        // Reset after animation completes
        setTimeout(() => setStatFlash(null), 850);
      }
    }
    
    // Clear the last action indicator after a moment
    setTimeout(() => setLastAction(null), 1500);
  }, [currentHalf, setCurrentStats, playSound, soundEffectsEnabled, triggerHaptic, firstHalfStats.fouls, secondHalfStats.fouls]);

  const undoLast = useCallback(() => {
    if (history.length === 0) return;
    
    const lastAction = history[history.length - 1];
    const targetSetStats = lastAction.half === 1 ? setFirstHalfStats : setSecondHalfStats;
    
    targetSetStats(prev => {
      const newStats = { ...prev };
      
      // Reverse the action
      if (lastAction.type === 'fgMade') {
        newStats.fgMade -= 1;
        newStats.fgAttempted -= 1;
        newStats.points -= 2;
      } else if (lastAction.type === 'threePtMade') {
        newStats.threePtMade -= 1;
        newStats.threePtAttempted -= 1;
        newStats.points -= 3;
      } else if (lastAction.type === 'ftMade') {
        newStats.ftMade -= 1;
        newStats.ftAttempted -= 1;
        newStats.points -= 1;
      } else if (lastAction.type === 'fgAttempted') {
        newStats.fgAttempted -= 1;
      } else if (lastAction.type === 'threePtAttempted') {
        newStats.threePtAttempted -= 1;
      } else if (lastAction.type === 'ftAttempted') {
        newStats.ftAttempted -= 1;
      } else if (lastAction.type === 'offensiveRebounds') {
        newStats.offensiveRebounds -= 1;
        newStats.rebounds -= 1;
      } else if (lastAction.type === 'defensiveRebounds') {
        newStats.defensiveRebounds -= 1;
        newStats.rebounds -= 1;
      } else {
        newStats[lastAction.type] -= lastAction.value;
      }
      
      return newStats;
    });
    
    setHistory(prev => prev.slice(0, -1));
  }, [history]);

  // Court: a tap only marks a spot. Nothing is counted until Made or Miss.
  const holdPending = useCallback((next: PendingShot | null) => {
    pendingRef.current = next;
    setPending(next);
  }, []);

  const placeShot = useCallback((spot: { x: number; y: number }) => {
    if (!validSpot(spot)) return;
    const pts = suggestPoints(spot);
    if (pts === null) return;
    if (locatingId) {
      // Giving a spot to a shot that was called by voice: the shot is already counted, so nothing else changes.
      const target = history.find((a) => a.voice === locatingId);
      if (!target || target.shot) { setLocatingId(null); return; }
      const logged = target.type === 'threePtMade' || target.type === 'threePtAttempted' ? 3 : 2;
      if (pts !== logged) {
        toast.info(`That spot is a ${pts}-point spot, but this was logged as a ${logged}. Tap a ${logged}-point spot, or undo it and log it again.`, { duration: 4000 });
        return;
      }
      setHistory((prev) => prev.map((a) => (a.voice === locatingId && !a.shot ? { ...a, shot: { id: newShotId(), x: spot.x, y: spot.y } } : a)));
      setLocatingId(null);
      triggerHaptic('light');
      return;
    }
    holdPending({ x: spot.x, y: spot.y, pts });
    triggerHaptic('light');
  }, [holdPending, triggerHaptic, locatingId, history]);

  const cancelPending = useCallback(() => holdPending(null), [holdPending]);

  const confirmShot = useCallback((made: boolean) => {
    const spot = pendingRef.current;
    if (!spot) return;
    holdPending(null);
    const type = spot.pts === 3 ? (made ? 'threePtMade' : 'threePtAttempted') : (made ? 'fgMade' : 'fgAttempted');
    recordStat({
      type,
      value: 1,
      label: `${spot.pts}PT ${made ? 'Made' : 'Miss'}`,
      shot: { id: newShotId(), x: spot.x, y: spot.y },
    });
  }, [holdPending, recordStat]);

  // ---- Voice Mode -------------------------------------------------------
  // A spoken call goes through recordStat, exactly like a tap, so totals, the action list, undo and autosave treat it the same.
  const recordStatRef = useRef(recordStat);
  useEffect(() => { recordStatRef.current = recordStat; }, [recordStat]);
  const playerNameRef = useRef(playerName);
  useEffect(() => { playerNameRef.current = playerName; }, [playerName]);

  const handleVoiceFinal = useCallback((text: string, unsure: boolean) => {
    const parsed = parseCall(text, playerNameRef.current);
    // When the browser itself was not confident, nothing is counted without an OK.
    const events = unsure ? [] : parsed.events;
    const reviews = !unsure ? parsed.reviews : [{
      reason: parsed.events.length || parsed.reviews.some((r) => r.options.length) ? 'unclear' as const : 'unknown' as const,
      options: [...parsed.events, ...parsed.reviews.flatMap((r) => r.options)].filter((v, i, all) => all.indexOf(v) === i),
    }];
    for (const type of events) recordStatRef.current({ type, value: 1, label: VOICE_LABELS[type], voice: newShotId() });
    if (reviews.length) {
      const added = reviews.map((r) => ({ id: newShotId(), heard: text.slice(0, 160), ...r }));
      // Background chatter must not pile up: only the newest "didn't catch a stat" is kept.
      setVoiceReviews((prev) => [...prev.filter((r) => r.reason !== 'unknown' || !added.some((a) => a.reason === 'unknown')), ...added].slice(-6));
    }
  }, []);

  const voice = useVoiceMode({ onFinal: handleVoiceFinal });
  const { pause: pauseVoice, stop: stopVoice } = voice;

  const confirmVoiceReview = useCallback((reviewId: string, stat: VoiceStat) => {
    // One OK logs one stat, however fast the button is tapped.
    if (voiceHandledRef.current.has(reviewId)) return;
    voiceHandledRef.current.add(reviewId);
    setVoiceReviews((prev) => prev.filter((r) => r.id !== reviewId));
    recordStat({ type: stat, value: 1, label: VOICE_LABELS[stat], voice: newShotId() });
  }, [recordStat]);

  const dismissVoiceReview = useCallback((reviewId: string) => {
    voiceHandledRef.current.add(reviewId);
    setVoiceReviews((prev) => prev.filter((r) => r.id !== reviewId));
  }, []);

  const undoVoice = useCallback((id: string) => {
    if (voiceHandledRef.current.has(id)) return;
    const action = history.find((a) => a.voice === id);
    if (!action) return;
    voiceHandledRef.current.add(id);
    (action.half === 1 ? setFirstHalfStats : setSecondHalfStats)((prev) => withoutAction(prev, action));
    setHistory((prev) => prev.filter((a) => a.voice !== id));
    setLocatingId((current) => (current === id ? null : current));
    triggerHaptic('light');
    toast.info(`Undid ${action.label}`, { duration: 1500, icon: '↩️' });
  }, [history, triggerHaptic]);

  const startLocating = useCallback((id: string) => {
    holdPending(null);
    setLocatingId(id);
  }, [holdPending]);

  const locating = locatingId ? history.find((a) => a.voice === locatingId && !a.shot) ?? null : null;
  useEffect(() => { if (locatingId && !locating) setLocatingId(null); }, [locatingId, locating]);

  const voiceLogged = history.filter((a) => a.voice).map((a) => ({
    id: a.voice!,
    label: a.label,
    half: a.half,
    isFieldGoal: a.type === 'fgMade' || a.type === 'fgAttempted' || a.type === 'threePtMade' || a.type === 'threePtAttempted',
    located: !!a.shot,
  }));
  const voiceBarShown = voice.status !== 'off' || !!voice.notice || voiceReviews.length > 0;

  // Halftime and anything that covers the scorer pause listening; it only starts again when Resume is tapped.
  const coveredByDialog = showCancelConfirm || showGameOverDialog || showHalftimeDialog || showFinalScoreDialog || !!editingStat;
  useEffect(() => {
    if (coveredByDialog) pauseVoice('Voice Mode is paused because the scorer was covered. Tap Resume to carry on.');
  }, [coveredByDialog, pauseVoice]);
  const lastHalfRef = useRef(currentHalf);
  useEffect(() => {
    if (lastHalfRef.current === currentHalf) return;
    lastHalfRef.current = currentHalf;
    pauseVoice('Voice Mode is paused for the change of half. Tap Resume when play starts.');
  }, [currentHalf, pauseVoice]);
  // A different player or game never inherits a microphone or calls waiting for an OK.
  const voiceOwnerRef = useRef(`${profile?.id ?? ''}|${opponent}`);
  useEffect(() => {
    const owner = `${profile?.id ?? ''}|${opponent}`;
    if (voiceOwnerRef.current === owner) return;
    voiceOwnerRef.current = owner;
    stopVoice('Voice Mode turned off because the player or game changed.');
    setVoiceReviews([]);
    setLocatingId(null);
  }, [profile?.id, opponent, stopVoice]);

  useEffect(() => {
    if (!locatingId) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setLocatingId(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [locatingId]);

  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') cancelPending(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pending, cancelPending]);

  const dismissRotateHint = () => {
    setShowRotateHint(false);
    try { localStorage.setItem('hj-live-rotate-hint', 'off'); } catch { /* private mode */ }
  };

  // Undo last shot for a specific shot type (2PT, 3PT, FT)
  const undoLastShot = useCallback((shotType: '2pt' | '3pt' | 'ft') => {
    // Find the last action matching this shot type in current half
    const shotMadeKey = shotType === '2pt' ? 'fgMade' : shotType === '3pt' ? 'threePtMade' : 'ftMade';
    const shotMissKey = shotType === '2pt' ? 'fgAttempted' : shotType === '3pt' ? 'threePtAttempted' : 'ftAttempted';
    
    // Find the last matching shot action in history (for current half)
    const lastShotIndex = [...history].reverse().findIndex(
      action => action.half === currentHalf && (action.type === shotMadeKey || action.type === shotMissKey)
    );
    
    if (lastShotIndex === -1) {
      toast.info(`No ${shotType.toUpperCase()} shots to undo`, { duration: 1500 });
      return;
    }
    
    const actualIndex = history.length - 1 - lastShotIndex;
    const shotAction = history[actualIndex];
    
    // Undo the specific shot
    setCurrentStats(prev => {
      const newStats = { ...prev };
      
      if (shotAction.type === 'fgMade') {
        newStats.fgMade = Math.max(0, newStats.fgMade - 1);
        newStats.fgAttempted = Math.max(0, newStats.fgAttempted - 1);
        newStats.points = Math.max(0, newStats.points - 2);
      } else if (shotAction.type === 'threePtMade') {
        newStats.threePtMade = Math.max(0, newStats.threePtMade - 1);
        newStats.threePtAttempted = Math.max(0, newStats.threePtAttempted - 1);
        newStats.points = Math.max(0, newStats.points - 3);
      } else if (shotAction.type === 'ftMade') {
        newStats.ftMade = Math.max(0, newStats.ftMade - 1);
        newStats.ftAttempted = Math.max(0, newStats.ftAttempted - 1);
        newStats.points = Math.max(0, newStats.points - 1);
      } else if (shotAction.type === 'fgAttempted') {
        newStats.fgAttempted = Math.max(0, newStats.fgAttempted - 1);
      } else if (shotAction.type === 'threePtAttempted') {
        newStats.threePtAttempted = Math.max(0, newStats.threePtAttempted - 1);
      } else if (shotAction.type === 'ftAttempted') {
        newStats.ftAttempted = Math.max(0, newStats.ftAttempted - 1);
      }
      
      return newStats;
    });
    
    // Remove this action from history
    setHistory(prev => [...prev.slice(0, actualIndex), ...prev.slice(actualIndex + 1)]);
    
    triggerHaptic('light');
    const wasAMake = shotAction.type === shotMadeKey;
    toast.info(`Undid ${shotType.toUpperCase()} ${wasAMake ? 'make' : 'miss'}`, { duration: 1500, icon: '↩️' });
  }, [history, currentHalf, setCurrentStats, triggerHaptic]);

  // Shake-to-undo gesture handler
  const handleShakeUndo = useCallback(() => {
    if (history.length === 0) return;
    
    // Trigger haptic feedback for shake detection
    triggerHaptic('medium');
    
    // Undo the last action
    undoLast();
    
    // Show toast notification
    toast.info('Shake detected — last action undone', {
      duration: 1500,
      icon: '↩️',
    });
  }, [history.length, triggerHaptic, undoLast]);

  // Initialize shake detector
  useShakeDetector({
    threshold: 20, // Sensitivity - higher = less sensitive
    timeout: 1500, // Cooldown between shakes
    onShake: handleShakeUndo,
  });

  // Handle direct stat editing via long-press
  const handleStartEditStat = useCallback((key: keyof LiveStats, label: string) => {
    triggerHaptic('medium');
    setEditingStat({ key, label });
    setEditingValue(String(currentStats[key]));
  }, [currentStats, triggerHaptic]);

  const handleSaveEditStat = useCallback(() => {
    if (!editingStat) return;
    
    const newValue = parseInt(editingValue) || 0;
    const oldValue = currentStats[editingStat.key];
    
    // For compound stats, we need special handling
    if (editingStat.key === 'points') {
      // Points are derived from shots, so we adjust the difference
      const diff = newValue - oldValue;
      setCurrentStats(prev => ({ ...prev, points: Math.max(0, prev.points + diff) }));
    } else if (editingStat.key === 'rebounds') {
      // Adjust total rebounds
      const diff = newValue - oldValue;
      setCurrentStats(prev => ({ 
        ...prev, 
        rebounds: Math.max(0, newValue),
        // Proportionally adjust defensive rebounds
        defensiveRebounds: Math.max(0, prev.defensiveRebounds + diff)
      }));
    } else {
      setCurrentStats(prev => ({ ...prev, [editingStat.key]: Math.max(0, newValue) }));
    }
    
    toast.success(`${editingStat.label} updated to ${newValue}`, { duration: 1500 });
    setEditingStat(null);
    setEditingValue('');
  }, [editingStat, editingValue, currentStats, setCurrentStats]);

  const handlePhotoCapture = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsUploadingPhoto(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) {
        throw new Error('Please sign in to upload photos');
      }

      // Create a unique file name
      const fileExt = file.name.split('.').pop();
      const fileName = `${session.user.id}/${Date.now()}.${fileExt}`;

      // Upload to Supabase storage
      const { error: uploadError } = await supabase.storage
        .from('avatars') // Reusing avatars bucket for game photos
        .upload(`game-photos/${fileName}`, file, {
          cacheControl: '3600',
          upsert: false
        });

      if (uploadError) throw uploadError;

      // Get the public URL
      const { data: { publicUrl } } = supabase.storage
        .from('avatars')
        .getPublicUrl(`game-photos/${fileName}`);

      setGamePhoto(publicUrl);
      onPhotoCapture?.(publicUrl);
      toast.success('Game photo captured!');
    } catch (error) {
      console.error('Error uploading photo:', error);
      toast.error('Failed to upload photo');
    } finally {
      setIsUploadingPhoto(false);
      // Reset the input
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const removePhoto = () => {
    setGamePhoto(null);
    onPhotoCapture?.('');
  };

  const handleSaveClick = () => {
    // Pre-fill with existing scores or player's points
    if (!finalScore) {
      setFinalScoreInput({ 
        us: halftimeScore ? halftimeScore.us.toString() : totalStats.points.toString(), 
        them: halftimeScore ? halftimeScore.them.toString() : '' 
      });
    } else {
      setFinalScoreInput({ us: finalScore.us.toString(), them: finalScore.them.toString() });
    }
    setShowGameOverDialog(true);
  };

  // Handle game over confirmation with final score
  const handleGameOverConfirm = () => {
    const us = parseInt(finalScoreInput.us) || 0;
    const them = parseInt(finalScoreInput.them) || 0;
    const determinedWin = us > them;
    
    setFinalScore({ us, them });
    setIsWin(determinedWin);
    
    // Save with the determined values
    const savePayload: LiveStatsSaveData = {
      total: totalStats,
      firstHalf: firstHalfStats,
      secondHalf: secondHalfStats,
      gamePhotoUrl: gamePhoto || undefined,
      shotChart: chartFromHistory(history),
      isWin: determinedWin,
      halftimeScore: halftimeScore ?? undefined,
      finalScore: { us, them },
    };
    setShowGameOverDialog(false);
    stopVoice();
    isAutosaveEnabledRef.current = false;
    clearSavedData();
    onSave(totalStats, savePayload, true);
  };

  const handleSave = (isGameOver: boolean) => {
    const savePayload: LiveStatsSaveData = {
      total: totalStats,
      firstHalf: firstHalfStats,
      secondHalf: secondHalfStats,
      gamePhotoUrl: gamePhoto || undefined,
      shotChart: chartFromHistory(history),
      isWin: isWin ?? undefined,
      halftimeScore: halftimeScore ?? undefined,
      finalScore: finalScore ?? undefined,
    };
    setShowGameOverDialog(false);
    stopVoice();
    
    // Clear autosave data when successfully saving
    isAutosaveEnabledRef.current = false;
    clearSavedData();
    
    onSave(totalStats, savePayload, isGameOver);
  };

  // Handle switching to 2nd half - require halftime score
  const handleSwitchToSecondHalf = () => {
    if (!halftimeScore) {
      setShowHalftimeDialog(true);
    } else {
      setCurrentHalf(2);
    }
  };

  // Confirm halftime score and switch to 2nd half
  const handleHalftimeScoreConfirm = () => {
    const us = parseInt(halftimeScoreInput.us) || 0;
    const them = parseInt(halftimeScoreInput.them) || 0;
    setHalftimeScore({ us, them });
    setShowHalftimeDialog(false);
    setCurrentHalf(2);
  };

  // Handle win/loss selection - require final score first
  const handleWinLossClick = (isWinSelection: boolean) => {
    triggerHaptic('success'); // Double-pulse haptic for satisfying feedback
    setPendingWinSelection(isWinSelection);
    if (!finalScore) {
      // Pre-fill with player's total points as "us"
      setFinalScoreInput(prev => ({ ...prev, us: totalStats.points.toString() }));
      setShowFinalScoreDialog(true);
    } else {
      setIsWin(isWinSelection);
    }
  };

  // Confirm final score and set win/loss
  const handleFinalScoreConfirm = () => {
    const us = parseInt(finalScoreInput.us) || 0;
    const them = parseInt(finalScoreInput.them) || 0;
    setFinalScore({ us, them });
    setShowFinalScoreDialog(false);
    if (pendingWinSelection !== null) {
      setIsWin(pendingWinSelection);
    }
    setPendingWinSelection(null);
  };

  const fgPct = currentStats.fgAttempted > 0 ? Math.round((currentStats.fgMade / currentStats.fgAttempted) * 100) : 0;
  const threePct = currentStats.threePtAttempted > 0 ? Math.round((currentStats.threePtMade / currentStats.threePtAttempted) * 100) : 0;
  const ftPct = currentStats.ftAttempted > 0 ? Math.round((currentStats.ftMade / currentStats.ftAttempted) * 100) : 0;

  // Game totals. Holding one corrects the current half, as before.
  const totals = (
    <div className="grid grid-cols-6 gap-0.5 text-center" aria-label="Game totals. Hold a number to correct it.">
      <EditableStatCell value={totalStats.rebounds} label="REB" statKey="rebounds" onLongPress={handleStartEditStat} small />
      <EditableStatCell value={totalStats.assists} label="AST" statKey="assists" onLongPress={handleStartEditStat} small />
      <EditableStatCell value={totalStats.steals} label="STL" statKey="steals" onLongPress={handleStartEditStat} small />
      <EditableStatCell value={totalStats.blocks} label="BLK" statKey="blocks" onLongPress={handleStartEditStat} small />
      <EditableStatCell value={totalStats.turnovers} label="TO" statKey="turnovers" onLongPress={handleStartEditStat} small />
      <div className={cn('rounded-md', totalStats.fouls >= 4 && 'bg-red-500/20 ring-1 ring-red-500/50', totalStats.fouls >= 5 && 'animate-pulse')}>
        <p className={cn('text-sm font-bold', totalStats.fouls >= 4 && 'text-red-400')}>{totalStats.fouls}</p>
        <p className={cn('text-[9px] uppercase', totalStats.fouls >= 4 ? 'text-red-400/80' : 'text-muted-foreground/70')}>{totalStats.fouls >= 5 ? 'OUT' : 'PF'}</p>
      </div>
    </div>
  );

  return (
    <div
      data-testid="live-capture"
      className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-background"
      style={{
        // Keep clear of the notch and home bar in either orientation.
        paddingTop: 'env(safe-area-inset-top)',
        paddingRight: 'env(safe-area-inset-right)',
        paddingBottom: 'env(safe-area-inset-bottom)',
        paddingLeft: 'env(safe-area-inset-left)',
        // Room the Voice Mode bar takes from the court and buttons when it is showing.
        ['--voice-h' as string]: voiceBarShown ? '2.8125rem' : '0px',
      }}
    >
      {/* Visual Feedback Overlays */}
      <FireCelebration show={showFireCelebration} />
      {statFlash && (
        <StatFlash
          show={statFlash.show}
          emoji={statFlash.emoji}
          message={statFlash.message}
          variant={statFlash.variant}
        />
      )}
      
      {/* Top line: who, score, period, photo, undo */}
      <header className="flex shrink-0 items-center gap-1.5 border-b border-border bg-card px-2 py-0.5">
        <Button variant="ghost" size="icon" className="h-11 w-9 shrink-0" onClick={() => setShowCancelConfirm(true)} aria-label="Leave live capture">
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div className="min-w-0 flex-1 landscape:max-w-[11rem]">
          <p className="truncate text-xs font-semibold leading-tight">
            {playerName} <span className="font-normal text-muted-foreground">vs</span> {opponent}
          </p>
          <p className="flex items-center gap-1 truncate text-[10px] font-semibold uppercase tracking-wider text-destructive">
            <Radio className="h-3 w-3 shrink-0 animate-pulse" />
            Live
            {halftimeScore && (
              <button type="button" className="ml-1 normal-case tracking-normal text-muted-foreground underline-offset-2 hover:underline" onClick={() => setShowHalftimeDialog(true)} aria-label="Edit halftime score">
                HT {halftimeScore.us}-{halftimeScore.them}
              </button>
            )}
          </p>
        </div>
        <div className="shrink-0 px-1 text-center" aria-label={`${totalStats.points} points. First half ${firstHalfStats.points}, second half ${secondHalfStats.points}.`}>
          <p className="text-2xl font-bold leading-none text-primary" data-testid="live-points">{totalStats.points}</p>
          <p className="text-[9px] uppercase text-muted-foreground">PTS</p>
        </div>
        <div className="hidden min-w-0 flex-1 landscape:block">{totals}</div>
        <div className="flex shrink-0 overflow-hidden rounded-md border border-border" role="group" aria-label="Period">
          <button
            type="button"
            aria-pressed={currentHalf === 1}
            onClick={() => setCurrentHalf(1)}
            className={cn('h-11 px-2 text-xs font-semibold', currentHalf === 1 ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}
          >
            1st
          </button>
          <button
            type="button"
            aria-pressed={currentHalf === 2}
            onClick={() => handleSwitchToSecondHalf()}
            className={cn('h-11 border-l border-border px-2 text-xs font-semibold', currentHalf === 2 ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}
          >
            2nd{halftimeScore && <span className="ml-0.5 opacity-70">✓</span>}
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp,image/heic"
          onChange={handlePhotoCapture}
          className="hidden"
        />
        {gamePhoto && (
          <Button variant="ghost" size="icon" className="h-11 w-8 shrink-0 text-muted-foreground" onClick={removePhoto} aria-label="Remove game photo">
            <Trash2 className="w-4 h-4" />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          className={cn('relative h-11 w-9 shrink-0', voice.status === 'listening' && 'text-green-400', (voice.status === 'paused' || voice.status === 'starting') && 'text-amber-400')}
          onClick={() => setShowVoiceSetup(true)}
          aria-label={`Voice Mode: ${STATE_TEXT[voice.status]}. Open voice controls`}
        >
          <Mic className="w-4 h-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-9 shrink-0"
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploadingPhoto}
          aria-label={gamePhoto ? 'Replace game photo' : 'Add game photo'}
        >
          {isUploadingPhoto ? (
            <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          ) : gamePhoto ? (
            <img src={gamePhoto} alt="Game photo" className="h-7 w-7 rounded object-cover ring-1 ring-green-400" />
          ) : (
            <Camera className="w-4 h-4" />
          )}
        </Button>
        <Button variant="ghost" size="icon" className="h-11 w-9 shrink-0" onClick={undoLast} disabled={history.length === 0} aria-label="Undo last action">
          <Undo2 className="w-4 h-4" />
        </Button>
      </header>

      {voiceBarShown && (
        <VoiceBar
          voice={voice}
          logged={voiceLogged}
          reviews={voiceReviews}
          onUndo={undoVoice}
          onLocate={startLocating}
          onConfirm={confirmVoiceReview}
          onDismiss={dismissVoiceReview}
          onOpenSetup={() => setShowVoiceSetup(true)}
        />
      )}
      <VoiceSetupDialog open={showVoiceSetup} onOpenChange={setShowVoiceSetup} voice={voice} />

      {/* Upright phone: the totals get their own line, and a nudge to turn the phone */}
      <div className="shrink-0 border-b border-border bg-card px-2 landscape:hidden">{totals}</div>
      {showRotateHint && (
        <div className="flex shrink-0 items-center justify-center gap-2 bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground landscape:hidden sm:hidden">
          <span>Turn your phone sideways for a bigger court.</span>
          <button type="button" className="px-2 py-1 font-semibold text-foreground" onClick={dismissRotateHint}>Got it</button>
        </div>
      )}

      {/* Sideways: court on the left (about 55%), every other control on the right. Upright: court on top. */}
      <main className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-2 landscape:my-auto landscape:grid landscape:h-[min(calc(100dvh-4rem-var(--voice-h)),calc((100vw-1.5rem)*0.462+4.875rem))] landscape:flex-none landscape:grid-cols-[minmax(0,55fr)_minmax(0,45fr)] landscape:grid-rows-[minmax(0,1fr)] widescreen:h-[min(calc(100dvh-4rem-var(--voice-h)),calc((100vw-1.5rem)*0.462-3.3rem))]">
        {/* Court and its Made / Miss confirmation: never scrolls away */}
        {/* On a wide, short screen the Made / Miss column sits beside the court so the court keeps the full height. */}
        <section aria-label="Shot chart" data-testid="court-pane" className="flex min-h-0 min-w-0 flex-col gap-1.5 portrait:shrink-0 widescreen:flex-row">
          <div className="relative min-h-0 min-w-0 portrait:h-[min(38dvh,calc((100vw-1rem)*0.84))] landscape:flex-1">
            <ShotCourt shots={chartFromHistory(history)} pending={pending} onPlace={placeShot} />
            {pending && (
              <p className="pointer-events-none absolute left-1/2 top-1 max-w-[95%] -translate-x-1/2 truncate rounded-full bg-background/80 px-2 py-0.5 text-[11px] text-foreground" aria-live="polite">
                {`${pending.pts}-point shot. Made or Miss? Tap again to move it.`}
              </p>
            )}
          </div>
          <div className="h-12 shrink-0 md:h-14 widescreen:h-auto widescreen:w-[76px]" data-testid="shot-dock">
            {pending ? (
              <div role="group" aria-label="Confirm shot" className="flex h-full items-stretch gap-1.5 widescreen:flex-col">
                <p data-testid="shot-value" aria-label={`${pending.pts}-point shot`} className="flex w-14 shrink-0 items-center justify-center rounded-lg bg-primary text-base font-bold text-primary-foreground widescreen:h-10 widescreen:w-auto">
                  {pending.pts}PT
                </p>
                <button
                  type="button"
                  onClick={() => confirmShot(true)}
                  className="min-w-0 flex-1 rounded-lg border border-green-400/50 bg-green-500/30 text-base font-semibold text-green-300 widescreen:text-sm"
                >
                  ● Made
                </button>
                <button
                  type="button"
                  onClick={() => confirmShot(false)}
                  className="min-w-0 flex-1 rounded-lg border border-red-400/50 bg-red-500/30 text-base font-semibold text-red-300 widescreen:text-sm"
                >
                  ✕ Miss
                </button>
                <button type="button" onClick={cancelPending} aria-label="Cancel shot" className="w-12 shrink-0 rounded-lg border border-border text-muted-foreground widescreen:h-11 widescreen:w-auto">
                  <X className="mx-auto h-5 w-5" />
                </button>
              </div>
            ) : locating ? (
              <div role="group" aria-label="Add shot location" className="flex h-full items-stretch gap-1.5 widescreen:flex-col" data-testid="locate-dock">
                <p aria-live="polite" className="flex min-w-0 flex-1 items-center justify-center rounded-lg border border-primary/50 bg-primary/15 px-2 text-center text-xs font-semibold text-primary widescreen:px-1 widescreen:text-[11px]">
                  Tap where the {locating.label} was taken
                </p>
                <button type="button" onClick={() => setLocatingId(null)} aria-label="Cancel adding location" className="w-12 shrink-0 rounded-lg border border-border text-muted-foreground widescreen:h-11 widescreen:w-auto">
                  <X className="mx-auto h-5 w-5" />
                </button>
              </div>
            ) : (
              <p
                aria-live="polite"
                className={cn(
                  'flex h-full items-center justify-center rounded-lg border border-dashed px-2 text-center text-xs widescreen:px-1 widescreen:text-[11px]',
                  lastAction ? 'border-primary/50 bg-primary/15 font-semibold text-primary' : 'border-border text-muted-foreground'
                )}
              >
                {lastAction ? `+ ${lastAction} (${currentHalf === 1 ? '1st' : '2nd'} Half)` : 'Tap the court, then Made or Miss'}
              </p>
            )}
          </div>
        </section>

        {/* Everything that is not a field goal. Only this side scrolls when the screen is short. */}
        <section aria-label="Stats" data-testid="stats-pane" className="flex min-h-0 min-w-0 flex-1 flex-col gap-1.5 overflow-y-auto overflow-x-hidden overscroll-contain">
          {/* Shooting totals: 2PT and 3PT come from the court, FT from the buttons below */}
          <div className="grid shrink-0 grid-cols-3 gap-1.5" role="group" aria-label="Shooting totals">
            {([
              { key: '2pt', label: '2PT', made: 'fgMade', miss: 'fgAttempted', m: currentStats.fgMade, a: currentStats.fgAttempted, pct: fgPct },
              { key: '3pt', label: '3PT', made: 'threePtMade', miss: 'threePtAttempted', m: currentStats.threePtMade, a: currentStats.threePtAttempted, pct: threePct },
              { key: 'ft', label: 'FT', made: 'ftMade', miss: 'ftAttempted', m: currentStats.ftMade, a: currentStats.ftAttempted, pct: ftPct },
            ] as const).map((row) => (
              <div key={row.key} className="flex min-w-0 items-center justify-between rounded-lg border border-border bg-card pl-1.5">
                <div className="min-w-0 leading-tight">
                  <p className="text-[11px] font-semibold">{row.label}</p>
                  <p className="truncate text-[11px] text-muted-foreground" data-testid={`split-${row.key}`}>{row.m}/{row.a} ({row.pct}%)</p>
                </div>
                <button
                  type="button"
                  className="flex h-11 w-7 shrink-0 items-center justify-center text-muted-foreground disabled:opacity-30"
                  aria-label={`Undo last ${row.label} shot`}
                  onClick={() => undoLastShot(row.key)}
                  disabled={!history.some(a => a.half === currentHalf && (a.type === row.made || a.type === row.miss))}
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Free throws: no court tap */}
          <div className="grid max-h-20 min-h-[48px] flex-1 grid-cols-2 gap-1.5 landscape:max-h-none" role="group" aria-label="Free throws">
            <StatButton label="FT Made" variant="success" emphasis="primary" ariaLabel="FT Made" className="h-full"
              onPress={() => recordStat({ type: 'ftMade', value: 1, label: 'FT Made' })} />
            <StatButton label="FT Miss" variant="danger" emphasis="secondary" ariaLabel="FT Miss" className="h-full"
              onPress={() => recordStat({ type: 'ftAttempted', value: 1, label: 'FT Miss' })} />
          </div>

          <div className="grid max-h-48 min-h-[102px] flex-[2] grid-cols-4 grid-rows-2 gap-1.5 landscape:max-h-none" role="group" aria-label="Other stats">
            <StatButton stacked label="DREB" count={currentStats.defensiveRebounds} variant="primary" emphasis="primary"
              onPress={() => recordStat({ type: 'defensiveRebounds', value: 1, label: 'Def. Rebound' })} />
            <StatButton stacked label="OREB" count={currentStats.offensiveRebounds} variant="success" emphasis="secondary"
              onPress={() => recordStat({ type: 'offensiveRebounds', value: 1, label: 'Off. Rebound' })} />
            <StatButton stacked label="AST" count={currentStats.assists} variant="primary" emphasis="primary"
              onPress={() => recordStat({ type: 'assists', value: 1, label: 'Assist' })} />
            <StatButton stacked label="STL" count={currentStats.steals} variant="primary" emphasis="secondary"
              onPress={() => recordStat({ type: 'steals', value: 1, label: 'Steal' })} />
            <StatButton stacked label="BLK" count={currentStats.blocks} variant="primary" emphasis="secondary"
              onPress={() => recordStat({ type: 'blocks', value: 1, label: 'Block' })} />
            <StatButton stacked label="TO" count={currentStats.turnovers} variant="warning" emphasis="secondary"
              onPress={() => recordStat({ type: 'turnovers', value: 1, label: 'Turnover' })} />
            <StatButton
              stacked
              label={totalStats.fouls >= 5 ? 'Out' : 'PF'}
              ariaLabel="Personal foul"
              count={currentStats.fouls}
              variant="danger"
              emphasis={totalStats.fouls >= 4 ? 'primary' : 'secondary'}
              fullWidth
              onPress={() => recordStat({ type: 'fouls', value: 1, label: 'Personal Foul' })}
              className={cn(totalStats.fouls >= 4 && 'ring-2 ring-inset ring-red-500/50', totalStats.fouls >= 5 && 'ring-red-500 animate-pulse')}
            />
          </div>

          {/* Result */}
          <div className="flex shrink-0 items-center gap-1.5" role="group" aria-label="Result">
            <Button
              variant={isWin === true ? 'default' : 'outline'}
              onClick={() => handleWinLossClick(true)}
              className={cn('h-11 flex-1 px-1 text-xs font-semibold', isWin === true ? 'bg-green-500 hover:bg-green-600 text-white' : 'border-green-500/40')}
              aria-pressed={isWin === true}
            >
              <Check className="w-3 h-3 mr-1" />
              Win
            </Button>
            <Button
              variant={isWin === false ? 'default' : 'outline'}
              onClick={() => handleWinLossClick(false)}
              className={cn('h-11 flex-1 px-1 text-xs font-semibold', isWin === false ? 'bg-red-500 hover:bg-red-600 text-white' : 'border-red-500/40')}
              aria-pressed={isWin === false}
            >
              <X className="w-3 h-3 mr-1" />
              Loss
            </Button>
            {finalScore && (
              <button type="button" className="h-11 shrink-0 px-1 text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={() => setShowFinalScoreDialog(true)} aria-label="Edit final score">
                {finalScore.us}-{finalScore.them}
              </button>
            )}
          </div>
          <div className="grid shrink-0 grid-cols-2 gap-1.5">
            <LongPressButton variant="outline" onLongPress={onCancel} pressDuration={1200} className="h-11 text-xs">
              <X className="w-4 h-4 mr-1" />
              Hold to Cancel
            </LongPressButton>
            <Button onClick={handleSaveClick} disabled={isSaving} className="h-11 gradient-primary">
              <Save className="w-4 h-4 mr-1" />
              {isSaving ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </section>
      </main>

      {/* Cancel Confirmation Dialog */}
      <AlertDialog open={showCancelConfirm} onOpenChange={setShowCancelConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave Live Stats?</AlertDialogTitle>
            <AlertDialogDescription>
              Your current stats will not be saved. Are you sure you want to cancel?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Tracking</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setShowCancelConfirm(false);
                isAutosaveEnabledRef.current = false;
                clearSavedData();
                onCancel();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Cancel Game
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Game Over Confirmation Dialog */}
      <AlertDialog open={showGameOverDialog} onOpenChange={setShowGameOverDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Is the game over?</AlertDialogTitle>
            <AlertDialogDescription>
              If the game is over, enter the final score below.
            </AlertDialogDescription>
          </AlertDialogHeader>
          
          {/* Final Score Input - Always show in game over dialog */}
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="gameover-us" className="text-center block text-sm font-medium">Your Team</Label>
                <Input
                  id="gameover-us"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="999"
                  placeholder="0"
                  value={finalScoreInput.us}
                  onChange={(e) => setFinalScoreInput(prev => ({ ...prev, us: e.target.value }))}
                  className="text-center text-2xl font-bold h-14"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="gameover-them" className="text-center block text-sm font-medium">Opponent</Label>
                <Input
                  id="gameover-them"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="999"
                  placeholder="0"
                  value={finalScoreInput.them}
                  onChange={(e) => setFinalScoreInput(prev => ({ ...prev, them: e.target.value }))}
                  className="text-center text-2xl font-bold h-14"
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground text-center">
              Your total points: {totalStats.points}
            </p>
            
            {/* Win/Loss indicator based on score */}
            {finalScoreInput.us && finalScoreInput.them && (
              <div className={cn(
                "rounded-lg p-2 text-center text-sm font-medium",
                parseInt(finalScoreInput.us) > parseInt(finalScoreInput.them) 
                  ? "bg-green-500/20 text-green-400 border border-green-500/30"
                  : parseInt(finalScoreInput.us) < parseInt(finalScoreInput.them)
                  ? "bg-red-500/20 text-red-400 border border-red-500/30"
                  : "bg-muted text-muted-foreground border border-border"
              )}>
                {parseInt(finalScoreInput.us) > parseInt(finalScoreInput.them) 
                  ? "🏆 Win!" 
                  : parseInt(finalScoreInput.us) < parseInt(finalScoreInput.them)
                  ? "📉 Loss"
                  : "🤝 Tie"}
              </div>
            )}
          </div>

          <AlertDialogFooter className="flex-col sm:flex-row gap-2">
            <AlertDialogCancel onClick={() => setShowGameOverDialog(false)}>
              Cancel
            </AlertDialogCancel>
            <Button 
              variant="outline" 
              onClick={() => handleSave(false)}
              disabled={isSaving}
            >
              No, Save & Continue Later
            </Button>
            <AlertDialogAction 
              onClick={() => handleGameOverConfirm()}
              disabled={isSaving || !finalScoreInput.us || !finalScoreInput.them}
              className="gradient-primary"
            >
              Yes, Game Over
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Halftime Score Dialog */}
      <AlertDialog open={showHalftimeDialog} onOpenChange={setShowHalftimeDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Enter Halftime Score</AlertDialogTitle>
            <AlertDialogDescription>
              What's the score at halftime? This helps track team performance.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="halftime-us" className="text-center block">Your Team</Label>
                <Input
                  id="halftime-us"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="999"
                  placeholder="0"
                  value={halftimeScoreInput.us}
                  onChange={(e) => setHalftimeScoreInput(prev => ({ ...prev, us: e.target.value }))}
                  className="text-center text-2xl font-bold h-14"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="halftime-them" className="text-center block">Opponent</Label>
                <Input
                  id="halftime-them"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="999"
                  placeholder="0"
                  value={halftimeScoreInput.them}
                  onChange={(e) => setHalftimeScoreInput(prev => ({ ...prev, them: e.target.value }))}
                  className="text-center text-2xl font-bold h-14"
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground text-center">
              Your 1st half points: {firstHalfStats.points}
            </p>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setShowHalftimeDialog(false)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction 
              onClick={handleHalftimeScoreConfirm}
              className="gradient-primary"
            >
              Continue to 2nd Half
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Final Score Dialog */}
      <AlertDialog open={showFinalScoreDialog} onOpenChange={setShowFinalScoreDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Enter Final Score</AlertDialogTitle>
            <AlertDialogDescription>
              What was the final score of the game?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="final-us" className="text-center block">Your Team</Label>
                <Input
                  id="final-us"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="999"
                  placeholder="0"
                  value={finalScoreInput.us}
                  onChange={(e) => setFinalScoreInput(prev => ({ ...prev, us: e.target.value }))}
                  className="text-center text-2xl font-bold h-14"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="final-them" className="text-center block">Opponent</Label>
                <Input
                  id="final-them"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="999"
                  placeholder="0"
                  value={finalScoreInput.them}
                  onChange={(e) => setFinalScoreInput(prev => ({ ...prev, them: e.target.value }))}
                  className="text-center text-2xl font-bold h-14"
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground text-center">
              Your total points: {totalStats.points}
            </p>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => {
              setShowFinalScoreDialog(false);
              setPendingWinSelection(null);
            }}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction 
              onClick={handleFinalScoreConfirm}
              className="gradient-primary"
            >
              Confirm Score
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Edit Stat Dialog */}
      <AlertDialog open={!!editingStat} onOpenChange={(open) => !open && setEditingStat(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Edit {editingStat?.label} ({currentHalf === 1 ? '1st' : '2nd'} half)</AlertDialogTitle>
            <AlertDialogDescription>
              Enter the correct value for this half. Shots on the chart stay where they are.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="py-4">
            <Input
              type="number"
              min="0"
              value={editingValue}
              onChange={(e) => setEditingValue(e.target.value)}
              className="text-center text-2xl font-bold h-14"
              autoFocus
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setEditingStat(null)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction 
              onClick={handleSaveEditStat}
              className="gradient-primary"
            >
              Save
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// Editable stat cell with long-press to edit
interface EditableStatCellProps {
  value: number | string;
  label: string;
  statKey: keyof LiveStats;
  onLongPress: (key: keyof LiveStats, label: string) => void;
  small?: boolean;
}

function EditableStatCell({ value, label, statKey, onLongPress, small }: EditableStatCellProps) {
  const pressTimer = useRef<NodeJS.Timeout | null>(null);
  const [isPressing, setIsPressing] = useState(false);
  const [progress, setProgress] = useState(0);
  const pressDuration = 600; // ms

  const handlePressStart = useCallback(() => {
    setIsPressing(true);
    setProgress(0);
    
    const startTime = Date.now();
    const updateProgress = () => {
      const elapsed = Date.now() - startTime;
      const newProgress = Math.min((elapsed / pressDuration) * 100, 100);
      setProgress(newProgress);
      
      if (newProgress < 100) {
        pressTimer.current = setTimeout(updateProgress, 16);
      } else {
        onLongPress(statKey, label);
        setIsPressing(false);
        setProgress(0);
      }
    };
    
    pressTimer.current = setTimeout(updateProgress, 16);
  }, [onLongPress, statKey, label, pressDuration]);

  const handlePressEnd = useCallback(() => {
    if (pressTimer.current) {
      clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
    setIsPressing(false);
    setProgress(0);
  }, []);

  useEffect(() => {
    return () => {
      if (pressTimer.current) {
        clearTimeout(pressTimer.current);
      }
    };
  }, []);

  return (
    <div
      className={cn(
        "relative cursor-pointer select-none touch-manipulation rounded-md transition-all",
        isPressing && "bg-primary/20 scale-95"
      )}
      onMouseDown={handlePressStart}
      onMouseUp={handlePressEnd}
      onMouseLeave={handlePressEnd}
      onTouchStart={handlePressStart}
      onTouchEnd={handlePressEnd}
    >
      {/* Progress indicator */}
      {isPressing && (
        <div 
          className="absolute bottom-0 left-0 h-0.5 bg-primary rounded-full transition-none"
          style={{ width: `${progress}%` }}
        />
      )}
      <p className={cn(
        "font-bold text-foreground",
        small ? "text-sm" : "text-xl"
      )}>
        {value}
      </p>
      <p className={cn(
        "uppercase",
        small ? "text-[9px] text-muted-foreground/70" : "text-[10px] text-muted-foreground"
      )}>
        {label}
      </p>
    </div>
  );
}

interface StatButtonProps {
  label: string;
  icon?: React.ElementType;
  count?: number;
  variant: 'success' | 'danger' | 'primary' | 'warning';
  emphasis?: 'primary' | 'secondary';
  onPress: () => void;
  fullWidth?: boolean;
  className?: string;
  ariaLabel?: string;
  /** Label above the count, for narrow columns. */
  stacked?: boolean;
}

function StatButton({ label, icon: Icon, count, variant, emphasis = 'primary', onPress, fullWidth, className, ariaLabel, stacked }: StatButtonProps) {
  // Primary emphasis = brighter, stronger; Secondary = muted
  const isPrimary = emphasis === 'primary';
  
  const variantClasses = {
    success: isPrimary 
      ? 'bg-green-500/30 hover:bg-green-500/40 text-green-300 border-green-400/50 active:bg-green-500/50 shadow-sm shadow-green-500/20'
      : 'bg-green-500/15 hover:bg-green-500/25 text-green-400/80 border-green-500/20 active:bg-green-500/30',
    danger: isPrimary 
      ? 'bg-red-500/30 hover:bg-red-500/40 text-red-300 border-red-400/50 active:bg-red-500/50 shadow-sm shadow-red-500/20'
      : 'bg-red-500/15 hover:bg-red-500/25 text-red-400/70 border-red-500/20 active:bg-red-500/30',
    primary: isPrimary 
      ? 'bg-primary/30 hover:bg-primary/40 text-primary border-primary/50 active:bg-primary/50 shadow-sm shadow-primary/20'
      : 'bg-primary/15 hover:bg-primary/25 text-primary/80 border-primary/20 active:bg-primary/30',
    warning: isPrimary 
      ? 'bg-orange-500/30 hover:bg-orange-500/40 text-orange-300 border-orange-400/50 active:bg-orange-500/50 shadow-sm shadow-orange-500/20'
      : 'bg-orange-500/15 hover:bg-orange-500/25 text-orange-400/70 border-orange-500/20 active:bg-orange-500/30',
  };

  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={ariaLabel ? (count !== undefined ? `${ariaLabel} ${count}` : ariaLabel) : undefined}
      className={cn(
        'px-2 rounded-lg border font-semibold transition-all duration-100',
        stacked ? 'flex h-full min-w-0 flex-col items-center justify-center gap-0.5 py-1' : 'flex items-center justify-center gap-1.5 py-2',
        'touch-manipulation select-none',
        'min-h-[44px]', // Maintain accessible tap target
        variantClasses[variant],
        fullWidth && 'col-span-2',
        className
      )}
    >
      {Icon && <Icon className="w-4 h-4" />}
      <span className="text-sm">{label}</span>
      {count !== undefined && (
        <span className="bg-background/50 px-1.5 py-0.5 rounded-full text-xs">{count}</span>
      )}
    </button>
  );
}
