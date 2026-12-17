import { describe, expect, it } from 'vitest';
import { parseChart, suggestPoints, type ChartShot } from './shotChart';
import {
  coverage, hotSpots, lastGames, locatedShots, pct, previousGames, tone, totals, trend, zoneOf, zoneTable, ZONE_STRIPS, type ShotGame,
} from './shotAnalytics';

const spot = { rim: [0.5, 0.15], paint: [0.5, 0.35], leftMid: [0.25, 0.3], rightMid: [0.75, 0.3], left3: [0.1, 0.7], top3: [0.5, 0.8], right3: [0.9, 0.7] } as const;
let n = 0;
const shot = (where: keyof typeof spot, made: boolean): ChartShot => {
  const [x, y] = spot[where];
  return { id: 's' + n++, x, y, made, pts: suggestPoints({ x, y })!, half: 1 };
};
const game = (date: string, box: number[], shotChart?: ChartShot[]): ShotGame => ({
  id: date, date, opponent: 'Opp ' + date,
  fgMade: box[0], fgAttempted: box[1], threePtMade: box[2], threePtAttempted: box[3], ftMade: box[4], ftAttempted: box[5], shotChart,
});

// Oldest to newest: an older game with no locations, three logged games (one only half located), a game with no field goals.
const legacy = game('2026-11-01', [3, 8, 1, 3, 2, 4]);
const full = game('2026-11-08', [2, 3, 1, 2, 1, 2], [shot('rim', true), shot('rim', true), shot('leftMid', false), shot('top3', true), shot('left3', false)]);
const partial = game('2026-11-15', [3, 6, 0, 2, 0, 0], [shot('rim', true), shot('paint', false), shot('rightMid', true), shot('right3', false)]);
const threes = game('2026-11-22', [1, 2, 2, 3, 3, 3], [shot('paint', true), shot('leftMid', false), shot('top3', true), shot('top3', true), shot('top3', false)]);
const none = game('2026-11-29', [0, 0, 0, 0, 2, 2]);
const season = [partial, none, legacy, threes, full];

describe('zones match Courtside', () => {
  it('puts each spot in the Courtside zone and agrees with the 2 or 3 the live scorer gave it', () => {
    expect(Object.values(spot).map(([x, y]) => zoneOf({ x, y }))).toEqual([3, 4, 5, 6, 0, 1, 2]);
    for (const [x, y] of Object.values(spot)) expect(zoneOf({ x, y }) <= 2).toBe(suggestPoints({ x, y }) === 3);
  });
  it('uses the Courtside colour steps: 50% and up, 35% and up, below, and neutral with no attempts', () => {
    expect([tone(1, 2), tone(7, 20), tone(1, 3), tone(0, 4), tone(0, 0)]).toEqual(['hot', 'warm', 'cold', 'cold', 'none']);
  });
  it('tints the whole court, each strip in the zone its own points fall in', () => {
    expect(ZONE_STRIPS.reduce((area, s) => area + s.w * 5, 0)).toBe(500 * 420);
    expect(new Set(ZONE_STRIPS.map((s) => s.zone)).size).toBe(7);
  });
});

describe('percentages are safe', () => {
  it('gives no percentage without attempts and never more than 100', () => {
    expect([pct(0, 0), pct(3, 0), pct(1, 3), pct(5, 4), pct(NaN, 2)]).toEqual([null, null, 33, 100, null]);
  });
});

describe('ranges', () => {
  it('takes the most recent games whatever order they arrive in', () => {
    expect(lastGames(season, 3).map((g) => g.date)).toEqual(['2026-11-29', '2026-11-22', '2026-11-15']);
    expect(lastGames(season, 0)).toHaveLength(5);
    expect(lastGames(season, 10)).toHaveLength(5);
  });
  it('compares with the stretch before only when there are enough games', () => {
    expect(previousGames(season, 2)?.map((g) => g.date)).toEqual(['2026-11-15', '2026-11-08']);
    expect(previousGames(season, 3)).toBeNull();
    expect(previousGames(season, 0)).toBeNull();
  });
});

describe('older and logged games together', () => {
  it('keeps unlocated attempts in the shooting totals', () => {
    expect(totals(season)).toMatchObject({ fgMade: 13, fgAtt: 29, twoMade: 9, twoAtt: 19, threeMade: 4, threeAtt: 10, ftMade: 8, ftAtt: 11 });
    expect(totals(season).efg).toBe(51.7);
    expect(totals([none]).efg).toBeNull();
  });
  it('charts only located attempts and says how much that covers', () => {
    expect(coverage(season)).toEqual({ located: 14, attempts: 29, share: 48, gamesWithLocations: 3, games: 5 });
    expect(coverage([legacy])).toEqual({ located: 0, attempts: 11, share: 0, gamesWithLocations: 0, games: 1 });
    expect(coverage([none]).share).toBeNull();
  });
  it('never invents a spot for an older game', () => {
    expect(locatedShots([legacy, none])).toEqual([]);
    expect(zoneTable(locatedShots([legacy])).every((z) => z.attempts === 0 && z.pct === null && z.tone === 'none')).toBe(true);
  });
  it('never reports more located than attempted when a box score was lowered afterwards', () => {
    const lowered = { ...full, fgAttempted: 1, threePtAttempted: 0 };
    expect(coverage([lowered])).toMatchObject({ located: 5, attempts: 5, share: 100 });
  });
});

describe('zone counts follow the filter', () => {
  it('adds up makes and attempts per zone across games', () => {
    const rows = zoneTable(locatedShots(season));
    expect(rows.map((z) => [z.made, z.attempts])).toEqual([[0, 1], [3, 4], [0, 1], [3, 3], [1, 2], [0, 2], [1, 1]]);
    expect(rows.map((z) => z.pct)).toEqual([0, 75, 0, 100, 50, 0, 100]);
    expect(rows.reduce((sum, z) => sum + z.attempts, 0)).toBe(14);
  });
  it('regroups to one game and to a shorter range', () => {
    expect(zoneTable(locatedShots([threes])).map((z) => z.attempts)).toEqual([0, 3, 0, 0, 1, 1, 0]);
    expect(zoneTable(locatedShots(lastGames(season, 3))).reduce((sum, z) => sum + z.attempts, 0)).toBe(9);
  });
  it('keeps the same pin id in two games apart', () => {
    const twin = { ...full, id: 'twin', date: '2026-12-01' };
    expect(new Set(locatedShots([full, twin]).map((s) => s.id)).size).toBe(10);
  });
  it('ranks hot spots by percentage and leaves untried zones last', () => {
    const ranked = hotSpots(zoneTable(locatedShots([threes])));
    expect(ranked.slice(0, 3).map((z) => z.name)).toEqual(['Paint', 'Top three', 'Left mid-range']);
    expect(ranked.slice(3).every((z) => z.attempts === 0)).toBe(true);
  });
  it('leaves free throws off the chart but in the totals', () => {
    expect(locatedShots(season).every((s) => s.pts === 2 || s.pts === 3)).toBe(true);
    expect(parseChart([{ id: 'ft', x: 0.5, y: 0.45, made: true, pts: 1, half: 1 }])).toEqual([]);
    expect(totals([none])).toMatchObject({ ftMade: 2, ftAtt: 2, fgAtt: 0 });
  });
});

describe('trend by game', () => {
  it('runs oldest to newest and has no value for a game without attempts', () => {
    const fg = trend(season, 'fg');
    expect(fg.map((g) => g.date)).toEqual(['2026-11-01', '2026-11-08', '2026-11-15', '2026-11-22', '2026-11-29']);
    expect(fg.map((g) => g.value)).toEqual([36, 60, 38, 60, null]);
    expect(trend(season, 'three').map((g) => g.value)).toEqual([33, 50, 0, 67, null]);
    expect(trend(season, 'located').map((g) => g.value)).toEqual([0, 5, 4, 5, 0]);
  });
});
