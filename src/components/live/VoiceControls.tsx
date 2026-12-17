import { useRef, useState } from 'react';
import { Mic, MicOff, Pause, Play, Square, Undo2, X, MapPin, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { isEmbedded, type VoiceKind, type VoiceMode, type VoiceStatus } from '@/hooks/useVoiceMode';
import { REVIEW_TEXT, VOICE_LABELS, type ReviewReason, type VoiceStat } from '@/lib/voiceCalls';

export interface VoiceLogged { id: string; label: string; half: 1 | 2; isFieldGoal: boolean; located: boolean }
/** Held in memory only while the scorer is open; never saved. */
export interface VoiceReviewItem { id: string; heard: string; reason: ReviewReason; options: VoiceStat[] }

export const STATE_TEXT: Record<VoiceStatus, string> = { off: 'Off', starting: 'Starting…', listening: 'Listening', paused: 'Paused' };

export function VoiceStateDot({ status }: { status: VoiceStatus }) {
  return (
    <span
      aria-hidden
      className={cn(
        'h-2.5 w-2.5 shrink-0 rounded-full',
        status === 'listening' && 'animate-pulse bg-green-400',
        status === 'starting' && 'animate-pulse bg-amber-400',
        status === 'paused' && 'bg-amber-400',
        status === 'off' && 'bg-muted-foreground/50',
      )}
    />
  );
}

interface SetupProps { open: boolean; onOpenChange: (open: boolean) => void; voice: VoiceMode }

/** The only way Voice Mode starts: a deliberate tap here, once per game. */
export function VoiceSetupDialog({ open, onOpenChange, voice }: SetupProps) {
  const [kind, setKind] = useState<VoiceKind>(voice.kind);
  const on = voice.status !== 'off';
  const embedded = isEmbedded();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Voice Mode</DialogTitle>
          <DialogDescription>
            Optional. Call this player's stats out loud and they are logged for you. Every button keeps working.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <p className="rounded-md border border-border bg-muted/40 p-2 text-xs text-muted-foreground" data-testid="voice-disclosure">
            Your browser's own speech recognition turns speech into text, and it may send audio to the browser maker's servers to do so.
            Hoop Journal does not record, save or upload audio or what you say. Only the stats you see logged are kept.
          </p>
          {!voice.supported && (
            <p role="alert" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-300" data-testid="voice-unsupported">
              This browser does not offer speech recognition, so Voice Mode is not available here. Keep scoring with the buttons.
            </p>
          )}
          {voice.supported && embedded && (
            <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-300" data-testid="voice-embedded">
              This screen is showing inside another page (such as an editor preview), where the microphone is often blocked.
              If it does not start, open the app in its own browser tab.
            </p>
          )}
          {on ? (
            <p className="flex items-center gap-2 font-semibold" role="status">
              <VoiceStateDot status={voice.status} /> Voice Mode is on: {STATE_TEXT[voice.status]}
            </p>
          ) : (
            <fieldset className="space-y-1.5" disabled={!voice.supported}>
              <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">How to listen</legend>
              {([
                ['hands-free', 'Hands-free', 'Keeps listening until you pause or stop it.'],
                ['push-to-talk', 'Push-to-talk', 'Listens only while you hold the Talk button (or hold Space on it).'],
              ] as const).map(([value, title, hint]) => (
                <label key={value} className={cn('flex min-h-[44px] cursor-pointer items-start gap-2 rounded-md border p-2', kind === value ? 'border-primary bg-primary/10' : 'border-border')}>
                  <input type="radio" name="voice-kind" className="mt-1" value={value} checked={kind === value} onChange={() => setKind(value)} />
                  <span><span className="block font-semibold">{title}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
                </label>
              ))}
            </fieldset>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          {on ? (
            <Button variant="destructive" onClick={() => { voice.stop(); onOpenChange(false); }}>Stop Voice Mode</Button>
          ) : (
            <Button className="gradient-primary" disabled={!voice.supported} onClick={() => { voice.start(kind); onOpenChange(false); }}>
              <Mic className="mr-1 h-4 w-4" /> Start Voice Mode
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface BarProps {
  voice: VoiceMode;
  /** Calls logged by voice that are still counted, oldest first. */
  logged: VoiceLogged[];
  reviews: VoiceReviewItem[];
  onUndo: (id: string) => void;
  onLocate: (id: string) => void;
  onConfirm: (reviewId: string, stat: VoiceStat) => void;
  onDismiss: (reviewId: string) => void;
  onOpenSetup: () => void;
}

export function VoiceBar({ voice, logged, reviews, onUndo, onLocate, onConfirm, onDismiss, onOpenSetup }: BarProps) {
  const [open, setOpen] = useState(false);
  const [held, setHeld] = useState(false);
  const { status, kind, notice } = voice;
  const last = logged[logged.length - 1];
  const half = (h: 1 | 2) => (h === 1 ? '1st' : '2nd');

  // How the Talk button is being held. Focus moving away only ends a hold made with the keyboard:
  // a finger hold ends when the finger lifts, wherever focus goes meanwhile.
  const heldBy = useRef<'pointer' | 'key' | null>(null);
  const talk = (down: boolean, by: 'pointer' | 'key' = 'pointer') => {
    heldBy.current = down ? by : null;
    setHeld(down);
    if (down) voice.talkStart(); else voice.talkEnd();
  };

  return (
    <div data-testid="voice-bar" className="relative z-10 flex h-11 shrink-0 items-center gap-1.5 border-b border-border bg-card px-2 text-xs">
      <p
        role="status"
        aria-live="polite"
        data-testid="voice-state"
        className={cn(
          'flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 font-semibold',
          status === 'listening' ? 'border-green-400/60 bg-green-500/15 text-green-300'
            : status === 'off' ? 'border-border text-muted-foreground' : 'border-amber-400/60 bg-amber-500/15 text-amber-300',
        )}
      >
        <VoiceStateDot status={status} />
        <span className="sr-only">Voice Mode: </span>
        {status === 'off' ? <MicOff className="h-3.5 w-3.5" aria-hidden /> : <Mic className="h-3.5 w-3.5" aria-hidden />}
        {STATE_TEXT[status]}
      </p>

      {status !== 'off' && kind === 'hands-free' && (status === 'paused' ? (
        <Button size="sm" className="h-9 shrink-0 px-2.5 text-xs" onClick={voice.resume}><Play className="mr-1 h-3.5 w-3.5" />Resume</Button>
      ) : (
        <Button size="sm" variant="outline" className="h-9 shrink-0 border-amber-400/60 px-2.5 text-xs text-amber-300" onClick={() => voice.pause()}><Pause className="mr-1 h-3.5 w-3.5" />Pause</Button>
      ))}
      {status !== 'off' && kind === 'push-to-talk' && (
        <button
          type="button"
          aria-pressed={held}
          aria-label="Hold to talk. Hold this button, or hold Space or Enter on it, and say the stat."
          className={cn(
            'h-9 shrink-0 touch-none select-none rounded-md border px-2.5 font-semibold',
            held ? 'border-green-400 bg-green-500/30 text-green-200' : 'border-primary/60 bg-primary/20 text-primary',
          )}
          onPointerDown={(e) => {
            e.preventDefault();
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the lift is still caught below */ }
            if (!held) talk(true);
          }}
          onPointerUp={() => held && talk(false)}
          onPointerCancel={() => held && talk(false)}
          onLostPointerCapture={() => heldBy.current === 'pointer' && talk(false)}
          onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); if (!held) talk(true, 'key'); } }}
          onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (held) talk(false); } }}
          onBlur={() => heldBy.current === 'key' && talk(false)}
          onContextMenu={(e) => e.preventDefault()}
        >
          <Mic className="mr-1 inline h-3.5 w-3.5" />{held ? 'Release to stop' : 'Hold to talk'}
        </button>
      )}
      {status !== 'off' ? (
        <Button size="sm" variant="outline" className="h-9 shrink-0 border-red-400/60 px-2.5 text-xs text-red-300" onClick={() => voice.stop()} aria-label="Stop Voice Mode">
          <Square className="mr-1 h-3.5 w-3.5" />Stop
        </Button>
      ) : (
        <Button size="sm" variant="outline" className="h-9 shrink-0 px-2.5 text-xs" onClick={onOpenSetup}>Start</Button>
      )}

      <p className={cn('hidden min-w-0 flex-1 truncate min-[520px]:block', notice ? 'text-amber-300' : 'text-muted-foreground')} data-testid="voice-last" title={notice ?? undefined}>
        {notice ? notice
          : last ? <>Logged by voice: <span className="font-semibold text-foreground">{last.label}</span> ({half(last.half)})</>
            : status === 'listening' ? 'Say a stat, like "made a three" or "defensive rebound".' : ''}
      </p>
      <span className="flex-1 min-[520px]:hidden" />
      {last && (
        <Button size="sm" variant="ghost" className="hidden h-9 shrink-0 px-2 text-xs min-[520px]:inline-flex" onClick={() => onUndo(last.id)} aria-label={`Undo voice call: ${last.label}`}>
          <Undo2 className="mr-1 h-3.5 w-3.5" />Undo
        </Button>
      )}
      <Button
        size="sm"
        variant={reviews.length ? 'default' : 'outline'}
        className={cn('h-9 shrink-0 px-2.5 text-xs', notice && !reviews.length && 'border-amber-400/60 text-amber-300')}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {reviews.length ? `Review (${reviews.length})` : notice ? 'Details' : 'Voice log'}
      </Button>

      {open && (
        <div
          role="region"
          aria-label="Voice log"
          data-testid="voice-panel"
          className="absolute right-1 top-full z-20 mt-1 max-h-[calc(100dvh-7rem)] w-[min(24rem,calc(100vw-0.5rem))] space-y-2 overflow-y-auto rounded-lg border border-border bg-popover p-2 text-popover-foreground shadow-xl"
        >
          <div className="flex items-center justify-between">
            <p className="font-semibold">Voice log</p>
            <button type="button" className="flex h-9 w-9 items-center justify-center text-muted-foreground" onClick={() => setOpen(false)} aria-label="Close voice log"><X className="h-4 w-4" /></button>
          </div>
          {notice && (
            <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-amber-200" role="alert" data-testid="voice-notice">
              <p className="flex-1">{notice}</p>
              <button type="button" className="shrink-0 underline" onClick={voice.clearNotice}>Dismiss</button>
            </div>
          )}
          {reviews.length > 0 && (
            <ul className="space-y-1.5" aria-label="Calls waiting for your OK">
              {reviews.map((r) => (
                <li key={r.id} className="space-y-1.5 rounded-md border border-primary/40 bg-primary/5 p-2" data-testid="voice-review">
                  <p className="font-semibold">{REVIEW_TEXT[r.reason]}. Nothing was logged.</p>
                  <p className="break-words text-muted-foreground">Heard: “{r.heard}”</p>
                  <div className="flex flex-wrap gap-1.5">
                    {r.options.map((stat) => (
                      <Button key={stat} size="sm" className="h-10 px-2.5 text-xs" onClick={() => onConfirm(r.id, stat)}>Log {VOICE_LABELS[stat]}</Button>
                    ))}
                    <Button size="sm" variant="outline" className="h-10 px-2.5 text-xs" onClick={() => onDismiss(r.id)}>Dismiss</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Logged by voice</p>
            {logged.length === 0 ? (
              <p className="text-muted-foreground">Nothing yet.</p>
            ) : (
              <ul className="space-y-1">
                {[...logged].reverse().slice(0, 8).map((l) => (
                  <li key={l.id} className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1" data-testid="voice-logged">
                    <span className="min-w-0 flex-1 truncate"><span className="font-semibold">{l.label}</span> <span className="text-muted-foreground">({half(l.half)})</span></span>
                    {l.isFieldGoal && (l.located ? (
                      <span className="flex shrink-0 items-center gap-0.5 text-green-400"><Check className="h-3.5 w-3.5" />On chart</span>
                    ) : (
                      <Button size="sm" variant="outline" className="h-9 shrink-0 px-2 text-xs" onClick={() => { setOpen(false); onLocate(l.id); }} aria-label={`Add location for ${l.label}`}>
                        <MapPin className="mr-1 h-3.5 w-3.5" />Add location
                      </Button>
                    ))}
                    <Button size="sm" variant="ghost" className="h-9 shrink-0 px-2 text-xs" onClick={() => onUndo(l.id)} aria-label={`Undo ${l.label}`}>
                      <Undo2 className="mr-1 h-3.5 w-3.5" />Undo
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">Shots called by voice have no spot on the chart until you add one. No audio or wording is saved.</p>
        </div>
      )}
    </div>
  );
}
