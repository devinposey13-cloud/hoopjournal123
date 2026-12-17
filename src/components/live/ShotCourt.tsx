import { useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { COURT, spotFromPoint, validSpot } from '@/lib/shotChart';

interface Mark { id: string; x: number; y: number; made: boolean }

interface ShotCourtProps {
  shots: Mark[];
  /** The spot waiting for Made or Miss. */
  pending?: { x: number; y: number } | null;
  /** Leave out for a chart that is only looked at. */
  onPlace?: (spot: { x: number; y: number }) => void;
  className?: string;
  /** Drawn under the court lines, such as a tint per zone. */
  underlay?: ReactNode;
  /** Drawn over the court lines, such as a label per zone. */
  children?: ReactNode;
  /** What a screen reader hears for a chart that is only looked at. */
  label?: string;
}

const STEP = 0.04;

/** The same half-court Courtside draws, in My Game's colours. */
export function ShotCourt({ shots, pending, onPlace, className, underlay, children, label }: ShotCourtProps) {
  const ref = useRef<SVGSVGElement>(null);
  const line = 'hsl(var(--muted-foreground))';

  const move = (e: React.KeyboardEvent) => {
    if (!onPlace) return;
    const step = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] }[e.key];
    if (!step && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    const from = pending && validSpot(pending) ? pending : { x: 0.5, y: 0.3 };
    const clamp = (n: number) => Math.min(1, Math.max(0, Math.round(n * 100) / 100));
    onPlace(step ? { x: clamp(from.x + step[0]), y: clamp(from.y + step[1]) } : from);
  };

  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${COURT.w} ${COURT.h}`}
      data-testid="shot-court"
      role={onPlace ? 'application' : 'img'}
      aria-label={onPlace
        ? 'Shot chart. Tap where the shot was taken, or use the arrow keys, then choose Made or Miss.'
        : label ?? `Shot chart with ${shots.length} located ${shots.length === 1 ? 'shot' : 'shots'}`}
      tabIndex={onPlace ? 0 : undefined}
      onKeyDown={move}
      onClick={onPlace ? (e) => {
        const box = ref.current?.getBoundingClientRect();
        // The drawing is centred in its box at its own shape; taps beside it miss the court.
        const scale = box ? Math.min(box.width / COURT.w, box.height / COURT.h) : 0;
        const rect = box && {
          left: box.left + (box.width - COURT.w * scale) / 2,
          top: box.top + (box.height - COURT.h * scale) / 2,
          width: COURT.w * scale,
          height: COURT.h * scale,
        };
        const spot = rect && spotFromPoint(e.clientX, e.clientY, rect);
        if (spot) onPlace(spot);
      } : undefined}
      // Dragging on the court must place a shot, not scroll the page.
      style={onPlace ? { touchAction: 'none' } : undefined}
      className={cn('block h-full w-full select-none rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-primary', onPlace && 'cursor-crosshair', className)}
    >
      <rect data-court-area width={COURT.w} height={COURT.h} fill="hsl(var(--card))" />
      <rect x="190" width="120" height="190" fill="hsl(var(--muted))" />
      {underlay}
      <g fill="none" stroke={line} strokeWidth="2.4" opacity=".8">
        <rect x="1" y="1" width={COURT.w - 2} height={COURT.h - 2} />
        <rect x="190" y="0" width="120" height="190" />
        <circle cx="250" cy="190" r="60" />
        <path d="M59.6 0V0 A197.5 197.5 0 1 0 440.4 0" />
        <path d="M220 32H280" />
        <path d="M190 420A60 60 0 0 1 310 420" />
      </g>
      <circle cx={COURT.hoopX} cy={COURT.hoopY} r="7" fill="none" stroke="hsl(var(--primary))" strokeWidth="2.4" />
      {shots.map((s) => {
        const x = s.x * COURT.w, y = s.y * COURT.h;
        // Made is a filled dot, missed is a cross: told apart by shape, not only colour.
        return s.made
          ? <circle key={s.id} data-shot="made" cx={x} cy={y} r="9" fill="#22c55e" stroke="hsl(var(--background))" strokeWidth="2.5" />
          : <path key={s.id} data-shot="missed" d={`M${x - 8} ${y - 8}L${x + 8} ${y + 8}M${x + 8} ${y - 8}L${x - 8} ${y + 8}`} stroke="#f87171" strokeWidth="4" strokeLinecap="round" />;
      })}
      {children}
      {pending && validSpot(pending) && (
        <g data-shot="pending">
          <circle cx={pending.x * COURT.w} cy={pending.y * COURT.h} r="13" fill="none" stroke="#facc15" strokeWidth="4" strokeDasharray="6 4" />
          <circle cx={pending.x * COURT.w} cy={pending.y * COURT.h} r="3" fill="#facc15" />
        </g>
      )}
    </svg>
  );
}
