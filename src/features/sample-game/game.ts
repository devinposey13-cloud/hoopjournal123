import {
  actionInfo, statActions, summarizeStats, playerGameStats, validActionsFor,
  type ActionId,
} from '@/features/game-capture/stats';

import type { GameStats } from '@/types/basketball';

export const home = 'Metro Flight';
export const away = 'Capital Storm';
export const players = [
  { id: 'kai', number: 3, name: 'Kai Brooks', position: 'PG' },
  { id: 'jalen', number: 11, name: 'Jalen Ellis', position: 'SG' },
  { id: 'mateo', number: 22, name: 'Mateo Cruz', position: 'SF' },
  { id: 'zion', number: 24, name: 'Zion Reed', position: 'PF' },
  { id: 'avery', number: 35, name: 'Avery Cole', position: 'C' },
] as const;
export type PlayerId = (typeof players)[number]['id'];
export type Scorer = PlayerId | 'opponent';
type PlayInfo = { player: Scorer; action: ActionId };
export type Play = PlayInfo & { id: number; quarter: number };
export type Game = {
  plays: Play[];
  undo: { id: number; index: number; before: Play | null }[];
  nextId: number;
  quarter: number;
  final: boolean;
  selected: PlayerId;
};

export { actionInfo, validActionsFor };
export type { ActionId };

export const scorerName = (player: Scorer) => players.find(p => p.id === player)?.name ?? away;
export const periodName = (quarter: number) => quarter === 5 ? 'OT' : `Q${quarter}`;

const openingBox = [
  // 2PM, 2P misses, 3PM, 3P misses, FTM, FT misses, OREB, DREB, AST, STL, BLK, TO, PF.
  [3, 2, 2, 2, 1, 1, 0, 3, 5, 2, 0, 2, 1],
  [2, 2, 1, 2, 1, 0, 1, 2, 2, 1, 0, 1, 1],
  [1, 2, 1, 1, 0, 0, 1, 3, 1, 1, 0, 1, 2],
  [2, 1, 0, 1, 1, 1, 2, 3, 1, 0, 1, 2, 2],
  [3, 2, 0, 0, 1, 1, 3, 4, 0, 0, 2, 1, 2],
];
const opponentPlays = [2, 3, 2, 2, 1, 3, 2, 2, 3, 2, 1, 3, 2, 2, 2] as const;
const closingPlays: PlayInfo[] = [
  { player: 'zion', action: 'oreb' },
  { player: 'jalen', action: 'twoMake' },
  { player: 'opponent', action: 'opp2' },
  { player: 'kai', action: 'ast' },
  { player: 'avery', action: 'twoMake' },
];

export function sampleGame(): Game {
  const pool: PlayInfo[] = players.flatMap((player, index) => openingBox[index].flatMap((count, col) =>
    Array.from({ length: count }, () => ({ player: player.id, action: statActions[col] })),
  ));
  pool.push(...opponentPlays.map(points => ({ player: 'opponent' as const, action: `opp${points}` as const })));
  for (const play of closingPlays) {
    pool.splice(pool.findIndex(entry => entry.player === play.player && entry.action === play.action), 1);
  }

  // Keep the quarter and opening play order reproducible across visits.
  let random = 472103;
  for (let index = pool.length - 1; index > 0; index--) {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    const other = random % (index + 1);
    [pool[index], pool[other]] = [pool[other], pool[index]];
  }
  const plays = [...pool, ...closingPlays].map((play, index) => ({
    ...play, id: index + 1, quarter: Math.min(4, Math.floor(index / (pool.length / 3.3)) + 1),
  }));
  return { plays, undo: [], nextId: plays.length + 1, selected: 'kai', quarter: 4, final: false };
}

const validQuarter = (quarter: number) => Number.isInteger(quarter) && quarter >= 1 && quarter <= 5;
const validPlay = (play: Play) => Boolean(play && Number.isSafeInteger(play.id) && play.id > 0 &&
  validQuarter(play.quarter) && (play.player === 'opponent' || players.some(player => player.id === play.player)) &&
  validActionsFor(play.player).includes(play.action));

export function readSampleGame(stored: string | null): Game {
  try {
    const game: Game | null = JSON.parse(stored ?? 'null');
    if (game && Array.isArray(game.plays) && game.plays.every(validPlay) &&
      new Set(game.plays.map(play => play.id)).size === game.plays.length &&
      Number.isSafeInteger(game.nextId) && game.nextId > 0 && game.plays.every(play => play.id < game.nextId) &&
      players.some(player => player.id === game.selected) && validQuarter(game.quarter) && typeof game.final === 'boolean' &&
      Array.isArray(game.undo) && game.undo.every(item => item && Number.isSafeInteger(item.id) &&
        Number.isInteger(item.index) && item.index >= 0 && (item.before === null || validPlay(item.before)))) {
      return game;
    }
  } catch {
    // Invalid or obsolete sessions open a fresh sample game.
  }
  return sampleGame();
}

export function changePlay(game: Game, id: number, replacement: Play | null): Game {
  const oldIndex = game.plays.findIndex(play => play.id === id);
  if (replacement && (replacement.id !== id || !validPlay(replacement))) return game;
  if (oldIndex === -1 && (!replacement || id !== game.nextId)) return game;
  const before = game.plays[oldIndex] ?? null;
  if (before && replacement && before.player === replacement.player &&
    before.action === replacement.action && before.quarter === replacement.quarter) return game;

  const index = oldIndex === -1 ? game.plays.length : oldIndex;
  const plays = [...game.plays];
  plays.splice(index, before ? 1 : 0, ...(replacement ? [replacement] : []));
  return { ...game, plays, nextId: before ? game.nextId : game.nextId + 1,
    undo: [...game.undo.slice(-24), { id, index, before }] };
}

export function undoPlay(game: Game): Game {
  const last = game.undo.at(-1);
  if (!last) return game;
  const plays = game.plays.filter(play => play.id !== last.id);
  if (last.before) plays.splice(last.index, 0, last.before);
  return { ...game, plays, undo: game.undo.slice(0, -1) };
}

export function summarize(plays: Play[]) {
  return summarizeStats(players.map(player => player.id), plays);
}

export function asGameStats(player: PlayerId, summary: ReturnType<typeof summarize>): GameStats {
  return playerGameStats(summary.rows[player], {
    id: `sample-${player}`, date: '2026-07-18T12:00:00', opponent: away, teamName: home,
    finalScoreUs: summary.total.points, finalScoreThem: summary.opponent,
  });
}
