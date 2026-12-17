import { useState } from 'react';
import { PlayerProfile, GameStats, SeasonStats } from '@/types/basketball';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { TierBadges } from '@/components/xp/TierBadges';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { User, Target, Star, Percent, Flame, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { motion, AnimatePresence } from 'framer-motion';
import type { PlanId, AccessBadge } from '@/lib/plans';
import { getClassYearDisplay } from '@/utils/classYear';

interface TierAchievement {
  tier: string;
}

interface PlayerCardProps {
  profile: PlayerProfile;
  teamName?: string;
  tierAchievements?: TierAchievement[];
  seasonRecord?: { wins: number; losses: number };
  games?: GameStats[];
  seasonStats?: SeasonStats;
  xpProgress?: { current_level: number; current_xp: number } | null;
  planId?: PlanId;
  accessBadge?: AccessBadge;
  /** Shown before position, class and team, such as the active season. */
  eyebrow?: string;
  /** The main action, placed where Courtside puts Start a game. */
  action?: React.ReactNode;
  className?: string;
}

interface QuickStatProps {
  label: string;
  value: string | number;
  icon: React.ElementType;
  accent?: boolean;
  tooltip?: string;
}

function QuickStat({ label, value, icon: Icon, accent, tooltip }: QuickStatProps) {
  const content = (
    <div className="flex flex-col items-center min-w-[52px] px-1.5 cursor-default">
      <Icon className={cn("w-3.5 h-3.5 mb-0.5", accent ? "text-primary" : "text-muted-foreground")} />
      <p className={cn("text-sm font-bold tabular-nums", accent && "text-primary")}>{value}</p>
      <p className="text-[10px] text-muted-foreground leading-tight">{label}</p>
    </div>
  );

  if (!tooltip) return content;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {content}
      </TooltipTrigger>
      <TooltipContent side="top" className="text-xs">
        {tooltip}
      </TooltipContent>
    </Tooltip>
  );
}

// Tier colors mapping
const TIER_COLORS: Record<string, { ring: string; glow: string }> = {
  'Legendary': { ring: 'ring-amber-400', glow: 'shadow-[0_0_20px_-3px_rgba(251,191,36,0.5)]' },
  'Elite': { ring: 'ring-purple-500', glow: 'shadow-[0_0_15px_-3px_rgba(168,85,247,0.4)]' },
  'Great': { ring: 'ring-blue-500', glow: 'shadow-[0_0_12px_-3px_rgba(59,130,246,0.4)]' },
  'Solid': { ring: 'ring-emerald-500', glow: 'shadow-[0_0_10px_-3px_rgba(16,185,129,0.3)]' },
  'Rising': { ring: 'ring-sky-400', glow: '' },
  'Starter': { ring: 'ring-slate-400', glow: '' },
};

const TIER_ORDER = ['Legendary', 'Elite', 'Great', 'Solid', 'Rising', 'Starter'];

function getHighestTier(achievements: TierAchievement[]): string | null {
  if (achievements.length === 0) return null;
  const tiers = achievements.map(a => a.tier);
  for (const tier of TIER_ORDER) {
    if (tiers.includes(tier)) return tier;
  }
  return null;
}

export function PlayerCard({ 
  profile, 
  teamName, 
  tierAchievements = [], 
  seasonRecord, 
  games = [],
  seasonStats,
  xpProgress,
  planId,
  accessBadge,
  eyebrow,
  action,
  className 
}: PlayerCardProps) {
  const [avatarOpen, setAvatarOpen] = useState(false);
  const displayTeam = teamName || profile.team;
  const highestTier = getHighestTier(tierAchievements);
  const tierStyle = highestTier ? TIER_COLORS[highestTier] : null;
  
  // Calculate stats
  const lastGame = games[0];
  
  // Calculate current streak
  let streak = 0;
  let streakType: 'W' | 'L' | null = null;
  for (const game of games) {
    if (streakType === null) {
      streakType = game.isWin ? 'W' : 'L';
      streak = 1;
    } else if ((game.isWin && streakType === 'W') || (!game.isWin && streakType === 'L')) {
      streak++;
    } else {
      break;
    }
  }

  // Calculate last 5 games record
  const last5 = games.slice(0, 5);
  const last5Wins = last5.filter(g => g.isWin).length;
  const last5Losses = last5.length - last5Wins;

  const hasStats = seasonStats && games.length > 0;
  
  return (
    <>
      <section className={className} aria-label="Player and season">
        {/* Identity: who, which season, and the one main action */}
        <div className="flex flex-wrap items-center gap-3 pb-5 pt-2 sm:gap-[18px] sm:pb-7 sm:pt-6">
          <button
            onClick={() => setAvatarOpen(true)}
            className="focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-full transition-transform duration-200 hover:scale-105 active:scale-95 flex-shrink-0"
            aria-label="View full profile photo"
          >
            <div className="relative">
              {tierStyle && (
                <div
                  className={cn(
                    "absolute inset-0 rounded-full animate-ring-pulse blur-md",
                    tierStyle.ring.replace('ring-', 'bg-')
                  )}
                />
              )}
              <Avatar className={cn(
                "h-12 w-12 sm:h-[68px] sm:w-[68px] ring-2 cursor-pointer transition-shadow duration-300 relative",
                tierStyle ? `${tierStyle.ring} ${tierStyle.glow}` : 'ring-primary/30'
              )}>
                {profile.avatar ? (
                  <AvatarImage src={profile.avatar} alt={profile.name} className="object-cover" />
                ) : (
                  <AvatarFallback className="bg-primary/10 text-primary text-lg sm:text-2xl font-bold">
                    {profile.number || <User className="w-6 h-6 sm:w-8 sm:h-8" />}
                  </AvatarFallback>
                )}
              </Avatar>
            </div>
          </button>

          <div className="min-w-0 flex-1 basis-[calc(100%-64px)] sm:basis-0">
            <p className="flex flex-wrap items-center gap-x-1.5 text-[13px] font-medium text-muted-foreground">
              {[eyebrow, profile.position, (profile.classYear || profile.grade) ? getClassYearDisplay(profile.classYear, profile.grade) : null, displayTeam]
                .filter(Boolean)
                .map((part, index) => (
                  <span key={index} className="truncate">{index > 0 && <span aria-hidden>· </span>}{part}</span>
                ))}
            </p>
            <h1 className="text-[clamp(30px,5.8vw,64px)] font-extrabold leading-[1.06] tracking-[-0.055em] text-foreground [overflow-wrap:anywhere]">
              {profile.name || 'Player'}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {profile.number ? (
                <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary text-sm font-semibold">
                  #{profile.number}
                </span>
              ) : null}
              {accessBadge?.type === 'grandfathered' ? (
                <Badge className="text-[10px] px-1.5 py-0 bg-amber-500/20 text-amber-400 border-amber-500/30">
                  ⭐ Founding Member
                </Badge>
              ) : planId === 'elite' ? (
                <Badge className="text-[10px] px-1.5 py-0 bg-gradient-to-r from-amber-500/20 to-orange-500/20 text-amber-400 border-amber-500/30">
                  Elite
                </Badge>
              ) : planId === 'pro' ? (
                <Badge className="text-[10px] px-1.5 py-0 bg-primary/20 text-primary border-primary/30">
                  Pro
                </Badge>
              ) : null}
              {tierAchievements.length > 0 && (
                <TierBadges achievedTiers={tierAchievements} size="sm" />
              )}
            </div>
          </div>

          {action && <div className="w-full sm:ml-auto sm:w-auto sm:flex-none">{action}</div>}
        </div>

        {/* Season snapshot: real numbers only, a dash until there is a game */}
        {seasonStats && (
          <div className="grid grid-cols-4 border-y border-border py-[15px] sm:py-[22px]" aria-label="Season snapshot">
            {[
              ['Record', `${seasonRecord?.wins ?? 0}–${seasonRecord?.losses ?? 0}`],
              ['Points / game', hasStats ? seasonStats.avgPoints.toFixed(1) : '—'],
              ['Rebounds / game', hasStats ? seasonStats.avgRebounds.toFixed(1) : '—'],
              ['Assists / game', hasStats ? seasonStats.avgAssists.toFixed(1) : '—'],
            ].map(([label, value], index) => (
              <div key={label} className={cn(index > 0 && 'border-l border-border pl-[7px] sm:pl-[clamp(10px,3vw,34px)]')}>
                <small className="block min-h-[31px] text-[11px] font-medium text-muted-foreground sm:min-h-0 sm:text-[13px]">{label}</small>
                <strong className="mt-1 block text-2xl leading-[1.2] tracking-[-0.045em] tabular-nums sm:text-[clamp(26px,4vw,42px)]">{value}</strong>
              </div>
            ))}
          </div>
        )}

        {hasStats && (
          <TooltipProvider delayDuration={300}>
            <div className="flex items-center justify-between gap-3 sm:justify-start sm:gap-8 pt-4 overflow-x-auto scrollbar-hide">
              {lastGame && (
                <QuickStat
                  label="Last Game"
                  value={lastGame.points}
                  icon={Target}
                  tooltip={`Points scored in your most recent game vs ${lastGame.opponent}`}
                />
              )}
              <QuickStat
                label="FG%"
                value={`${seasonStats.fgPercentage.toFixed(0)}%`}
                icon={Percent}
                tooltip="Field goal percentage this season"
              />
              {streak > 0 && (
                <QuickStat
                  label="Streak"
                  value={`${streak}${streakType}`}
                  icon={Flame}
                  accent={streakType === 'W' && streak >= 3}
                  tooltip={streakType === 'W' ? `${streak} game winning streak` : `${streak} game losing streak`}
                />
              )}
              {last5.length > 0 && (
                <QuickStat
                  label="Last 5"
                  value={`${last5Wins}-${last5Losses}`}
                  icon={TrendingUp}
                  tooltip={`Record in last 5 games: ${last5Wins} wins, ${last5Losses} losses`}
                />
              )}
              {xpProgress && (
                <QuickStat
                  label="Level"
                  value={xpProgress.current_level}
                  icon={Star}
                  accent
                  tooltip={`Current XP level (${xpProgress.current_xp.toLocaleString()} XP)`}
                />
              )}
            </div>
          </TooltipProvider>
        )}
      </section>

      {/* Avatar Fullscreen Modal */}
      <Dialog open={avatarOpen} onOpenChange={setAvatarOpen}>
        <DialogContent className="max-w-md p-0 bg-transparent border-none shadow-none overflow-hidden">
          <DialogTitle className="sr-only">{profile.name}'s Profile Photo</DialogTitle>
          <AnimatePresence mode="wait">
            {avatarOpen && (
              <motion.div
                initial={{ opacity: 0, scale: 0.8, y: 20 }}
                animate={{ 
                  opacity: 1, 
                  scale: 1, 
                  y: 0,
                  transition: {
                    type: "spring",
                    stiffness: 300,
                    damping: 25,
                    mass: 0.8
                  }
                }}
                exit={{ 
                  opacity: 0, 
                  scale: 0.9, 
                  y: -10,
                  transition: { duration: 0.2, ease: "easeOut" }
                }}
              >
                <div className="relative flex items-center justify-center">
                  <div className="relative">
                    {/* Glow effect behind avatar - tier colored */}
                    <motion.div 
                      className={cn(
                        "absolute inset-0 rounded-full blur-2xl scale-110",
                        tierStyle ? tierStyle.ring.replace('ring-', 'bg-').replace('-500', '-500/30').replace('-400', '-400/30') : 'bg-primary/20'
                      )}
                      initial={{ opacity: 0, scale: 0.5 }}
                      animate={{ 
                        opacity: 1, 
                        scale: 1.1,
                        transition: { delay: 0.1, duration: 0.4 }
                      }}
                    />
                    <Avatar className={cn(
                      "h-72 w-72 md:h-80 md:w-80 ring-4 shadow-2xl relative z-10",
                      tierStyle ? tierStyle.ring : 'ring-primary/30'
                    )}>
                      {profile.avatar ? (
                        <AvatarImage src={profile.avatar} alt={profile.name} className="object-cover" />
                      ) : (
                        <AvatarFallback className="bg-primary/10 text-primary text-7xl font-bold">
                          {profile.number || <User className="w-20 h-20" />}
                        </AvatarFallback>
                      )}
                    </Avatar>
                  </div>
                </div>
                <motion.div 
                  className="text-center mt-4"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ 
                    opacity: 1, 
                    y: 0,
                    transition: { delay: 0.15, duration: 0.3 }
                  }}
                >
                  <p className="text-xl font-bold text-white drop-shadow-lg">{profile.name}</p>
                  <p className="text-sm text-white/80 drop-shadow">#{profile.number} • {displayTeam}</p>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </DialogContent>
      </Dialog>
    </>
  );
}
