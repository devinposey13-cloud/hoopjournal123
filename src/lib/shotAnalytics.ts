// Multi-game shot analytics for one My Game player. The zones, their order, the
// colour thresholds and the ranges are Courtside's (scorebook.js.txt: zone, court,
// explorer), so a number means the same thing in both modes.
import { COURT, type ChartShot } from './shotChart';

/** The slice of a saved game these charts read. */
export interface ShotGame {
  id: string;
  date: string;
  opponent: string;
  /** Two-point makes and attempts, as My Game saves them. */
  fgMade: number;
  fgAttempted: number;
  threePtMade: number;
  threePtAttempted: number;
  ftMade: number;
  ftAttempted: number;
  shotChart?: ChartShot[];
}

/** Courtside's seven zones, in its order, with where each label sits on the court. */
export const ZONES = [
  { name: 'Left three', x: 65, y: 310 },
  { name: 'Top three', x: 250, y: 345 },
  { name: 'Right three', x: 435, y: 310 },
  { name: 'At the rim', x: 250, y: 90 },
  { name: 'Paint', x: 250, y: 155 },
  { name: 'Left mid-range', x: 110, y: 155 },
  { name: 'Right mid-range', x: 390, y: 155 },
] as const;

/** Season, last 3, last 5, last 10: the same ranges as Courtside's player page. */
export const RANGES = [0, 3, 5, 10] as const;

/** Which zone a spot is in. The spot is a share of the court (0 to 1), as saved. */
export function zoneOf(spot: { x: number; y: number }): number {
  const x = spot.x * COURT.w, y = spot.y * COURT.h;
  const d = Math.hypot(x - COURT.hoopX, y - COURT.hoopY);
  if (d > COURT.arc) return x < 165 ? 0 : x > 335 ? 2 : 1;
  if (d < 40) return 3;
  if (x > 190 && x < 310 && y < 190) return 4;
  return x < 250 ? 5 : 6;
}

/** A whole percentage, or null when there were no attempts: never NaN or above 100. */
export function pct(made: number, attempts: number): number | null {
  if (!(attempts > 0) || !(made >= 0)) return null;
  return Math.round((Math.min(made, attempts) / attempts) * 100);
}

export type Tone = 'none' | 'hot' | 'warm' | 'cold';
/** Courtside's colour steps: half or better, 35% or better, below that; no attempts is neutral. */
export function tone(made: number, attempts: number): Tone {
  if (!(attempts > 0)) return 'none';
  const r = made / attempts;
  return r >= 0.5 ? 'hot' : r >= 0.35 ? 'warm' : 'cold';
}

/** Newest first, so "last 3" is the three most recent saved games. */
export function newestFirst<G extends ShotGame>(games: G[]): G[] {
  return [...games].sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
export function lastGames<G extends ShotGame>(games: G[], n: number): G[] {
  const sorted = newestFirst(games);
  return n > 0 ? sorted.slice(0, n) : sorted;
}
/** The stretch just before the chosen one, or null when there are not enough games to compare. */
export function previousGames<G extends ShotGame>(games: G[], n: number): G[] | null {
  const sorted = newestFirst(games);
  return n > 0 && sorted.length >= 2 * n ? sorted.slice(n, 2 * n) : null;
}

const count = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/** Shooting totals from the saved box score: every attempt counts, located or not. */
export function totals(games: ShotGame[]) {
  let twoMade = 0, twoAtt = 0, threeMade = 0, threeAtt = 0, ftMade = 0, ftAtt = 0;
  for (const g of games) {
    twoMade += count(g.fgMade); twoAtt += count(g.fgAttempted);
    threeMade += count(g.threePtMade); threeAtt += count(g.threePtAttempted);
    ftMade += count(g.ftMade); ftAtt += count(g.ftAttempted);
  }
  const fgMade = twoMade + threeMade, fgAtt = twoAtt + threeAtt;
  return {
    fgMade, fgAtt, twoMade, twoAtt, threeMade, threeAtt, ftMade, ftAtt,
    /** Effective FG gives extra credit for threes, as in Courtside. One decimal, or null with no attempts. */
    efg: fgAtt > 0 ? Math.round(((fgMade + 0.5 * threeMade) / fgAtt) * 1000) / 10 : null,
  };
}

/** Every located field-goal attempt in these games. Free throws are never on the chart. */
export function locatedShots(games: ShotGame[]): (ChartShot & { gameId: string })[] {
  return games.flatMap((g) => (g.shotChart ?? []).map((s) => ({ ...s, id: g.id + ':' + s.id, gameId: g.id })));
}

/** How much of the shooting the chart covers: located attempts out of all field-goal attempts. */
export function coverage(games: ShotGame[]) {
  const located = locatedShots(games).length;
  // A chart can never cover more than was attempted.
  const attempts = Math.max(totals(games).fgAtt, located);
  return {
    located,
    attempts,
    share: pct(located, attempts),
    gamesWithLocations: games.filter((g) => g.shotChart?.length).length,
    games: games.length,
  };
}

export interface ZoneRow { zone: number; name: string; made: number; attempts: number; pct: number | null; tone: Tone }
export function zoneTable(shots: { x: number; y: number; made: boolean }[]): ZoneRow[] {
  const rows = ZONES.map((z, zone) => ({ zone, name: z.name, made: 0, attempts: 0 }));
  for (const s of shots) {
    const row = rows[zoneOf(s)];
    row.attempts += 1;
    if (s.made) row.made += 1;
  }
  return rows.map((r) => ({ ...r, pct: pct(r.made, r.attempts), tone: tone(r.made, r.attempts) }));
}
/** Best zone first; zones with no attempts go last and are never ranked as cold. */
export function hotSpots(rows: ZoneRow[]): ZoneRow[] {
  return [...rows].sort((a, b) =>
    (b.attempts > 0 ? 1 : 0) - (a.attempts > 0 ? 1 : 0) || (b.pct ?? 0) - (a.pct ?? 0) || b.attempts - a.attempts || a.zone - b.zone);
}

export type TrendMetric = 'fg' | 'three' | 'located';
/** One bar per game, oldest first. A game with no attempts has no value rather than 0%. */
export function trend(games: ShotGame[], metric: TrendMetric) {
  return newestFirst(games).reverse().map((g) => {
    const t = totals([g]);
    const located = g.shotChart?.length ?? 0;
    const [made, attempts] = metric === 'three' ? [t.threeMade, t.threeAtt] : [t.fgMade, t.fgAtt];
    return {
      id: g.id, date: g.date, opponent: g.opponent, made, attempts, located,
      value: metric === 'located' ? located : pct(made, attempts),
    };
  });
}

/** The court as rows of same-zone strips, for tinting each zone. Built from zoneOf, so the tint and the counts always agree. */
export const ZONE_STRIPS: { x: number; y: number; w: number; zone: number }[] = (() => {
  const step = 5, out: { x: number; y: number; w: number; zone: number }[] = [];
  for (let y = 0; y < COURT.h; y += step) {
    let run: { x: number; y: number; w: number; zone: number } | null = null;
    for (let x = 0; x < COURT.w; x += step) {
      const zone = zoneOf({ x: (x + step / 2) / COURT.w, y: (y + step / 2) / COURT.h });
      if (run && run.zone === zone) run.w += step;
      else out.push((run = { x, y, w: step, zone }));
    }
  }
  return out;
})();
