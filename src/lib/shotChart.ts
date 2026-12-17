// Shot locations for My Game's live capture. A location only ever exists
// because the player tapped the court for that attempt: nothing here guesses
// a spot for a shot logged without one.

/** Court drawing units, the same half-court Courtside draws (tenths of a foot). */
export const COURT = { w: 500, h: 420, hoopX: 250, hoopY: 52.5, arc: 197.5 } as const;
/** A tap this close to the three-point line is too close to call. */
export const LINE_MARGIN = 12;
export const MAX_SHOTS = 300;

/** A spot on the court, as a share of its width and height (0 to 1). */
export interface ShotSpot { id: string; x: number; y: number }
export interface ChartShot extends ShotSpot { made: boolean; pts: 2 | 3; half: 1 | 2 }

const inside = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;
const round = (n: number) => Math.round(n * 10000) / 10000;

export function validSpot(s: unknown): s is { x: number; y: number } {
  return !!s && typeof s === 'object' && inside((s as any).x) && inside((s as any).y);
}

/** Where a tap landed on the drawn court, or null when it missed the court. */
export function spotFromPoint(
  clientX: number, clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): { x: number; y: number } | null {
  if (!(rect.width > 0) || !(rect.height > 0)) return null;
  const spot = { x: round((clientX - rect.left) / rect.width), y: round((clientY - rect.top) / rect.height) };
  return validSpot(spot) ? spot : null;
}

/** 2 or 3 when the spot is clearly one side of the line; null when it is too close to call. */
export function suggestPoints(spot: { x: number; y: number }): 2 | 3 | null {
  if (!validSpot(spot)) return null;
  const gap = Math.hypot(spot.x * COURT.w - COURT.hoopX, spot.y * COURT.h - COURT.hoopY) - COURT.arc;
  if (Math.abs(gap) < LINE_MARGIN) return null;
  return gap > 0 ? 3 : 2;
}

export function newShotId(): string {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  } catch { /* older webviews */ }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

interface Action { type: string; half: 1 | 2; shot?: ShotSpot }

/**
 * The chart is read straight off the list of recorded actions, so a pin exists
 * exactly as long as its attempt does: undoing the attempt removes the pin,
 * and reloading or retrying can never add a second one.
 */
export function chartFromHistory(history: Action[]): ChartShot[] {
  const seen = new Set<string>();
  const out: ChartShot[] = [];
  for (const a of history) {
    const kind = { fgMade: [true, 2], fgAttempted: [false, 2], threePtMade: [true, 3], threePtAttempted: [false, 3] }[a.type] as [boolean, 2 | 3] | undefined;
    if (!kind || !a.shot || !validSpot(a.shot) || typeof a.shot.id !== 'string' || !a.shot.id || seen.has(a.shot.id)) continue;
    seen.add(a.shot.id);
    out.push({ id: a.shot.id.slice(0, 40), x: a.shot.x, y: a.shot.y, made: kind[0], pts: kind[1], half: a.half === 2 ? 2 : 1 });
  }
  return out.slice(0, MAX_SHOTS);
}

/** Reads a saved chart, dropping anything that is not a well-formed shot. */
export function parseChart(value: unknown): ChartShot[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: ChartShot[] = [];
  for (const s of value) {
    if (!validSpot(s)) continue;
    const { id, made, pts, half, x, y } = s as any;
    if (typeof id !== 'string' || !id || id.length > 40 || seen.has(id)) continue;
    if (typeof made !== 'boolean' || (pts !== 2 && pts !== 3) || (half !== 1 && half !== 2)) continue;
    seen.add(id);
    out.push({ id, x, y, made, pts, half });
  }
  return out.slice(0, MAX_SHOTS);
}

/** A game picked up again keeps the pins it had and adds the new ones. */
export function mergeCharts(saved: ChartShot[] | undefined, added: ChartShot[] | undefined): ChartShot[] | null {
  const all = parseChart([...(saved ?? []), ...(added ?? [])]);
  return all.length ? all : null;
}
