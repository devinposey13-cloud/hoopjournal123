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
type Shot = 'two' | 'three' | 'free';
type Count = 'oreb' | 'dreb' | 'assists' | 'steals' | 'blocks' | 'turnovers' | 'fouls';
type StatAction = { label: string; shot?: Shot; made?: boolean; points?: number; count?: Count; opponent?: boolean };

export const actions = {
  twoMake: { label: '2-point make', shot: 'two', made: true, points: 2 },
  twoMiss: { label: '2-point miss', shot: 'two' },
  threeMake: { label: '3-point make', shot: 'three', made: true, points: 3 },
  threeMiss: { label: '3-point miss', shot: 'three' },
  ftMake: { label: 'Free throw make', shot: 'free', made: true, points: 1 },
  ftMiss: { label: 'Free throw miss', shot: 'free' },
  oreb: { label: 'Offensive rebound', count: 'oreb' },
  dreb: { label: 'Defensive rebound', count: 'dreb' },
  ast: { label: 'Assist', count: 'assists' },
  stl: { label: 'Steal', count: 'steals' },
  blk: { label: 'Block', count: 'blocks' },
  tov: { label: 'Turnover', count: 'turnovers' },
  foul: { label: 'Foul', count: 'fouls' },
  opp1: { label: '1 point', points: 1, opponent: true },
  opp2: { label: '2 points', points: 2, opponent: true },
  opp3: { label: '3 points', points: 3, opponent: true },
} satisfies Record<string, StatAction>;

export type ActionId = keyof typeof actions;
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

const statActions = Object.keys(actions) as ActionId[];
export const actionInfo = (action: ActionId): StatAction => actions[action];
export const validActionsFor = (player: Scorer) => statActions.filter(
  action => Boolean(actionInfo(action).opponent) === (player === 'opponent'),
);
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

const emptyShot = () => ({ made: 0, attempts: 0 });
const emptyStats = () => ({
  points: 0, oreb: 0, dreb: 0, assists: 0, steals: 0, blocks: 0, turnovers: 0, fouls: 0,
  two: emptyShot(), three: emptyShot(), free: emptyShot(),
});
type Stats = ReturnType<typeof emptyStats>;

function accumulate(stats: Stats, action: StatAction) {
  stats.points += action.points ?? 0;
  if (action.shot) {
    stats[action.shot].attempts++;
    stats[action.shot].made += Number(Boolean(action.made));
  }
  if (action.count) stats[action.count]++;
}

export function summarize(plays: Play[]) {
  const rows: Record<PlayerId, Stats> = { kai: emptyStats(), jalen: emptyStats(), mateo: emptyStats(),
    zion: emptyStats(), avery: emptyStats() };
  const total = emptyStats();
  let opponent = 0;
  for (const play of plays) {
    const action = actionInfo(play.action);
    if (play.player === 'opponent') {
      opponent += action.points ?? 0;
    } else {
      accumulate(rows[play.player], action);
      accumulate(total, action);
    }
  }
  return { rows, total, opponent };
}

export function asGameStats(player: PlayerId, summary: ReturnType<typeof summarize>): GameStats {
  const stats = summary.rows[player];
  return {
    id: `sample-${player}`, date: '2026-07-18T12:00:00', opponent: away, teamName: home,
    points: stats.points, rebounds: stats.oreb + stats.dreb, offensiveRebounds: stats.oreb,
    defensiveRebounds: stats.dreb, assists: stats.assists, steals: stats.steals, blocks: stats.blocks,
    turnovers: stats.turnovers, fouls: stats.fouls, minutesPlayed: 0,
    fgMade: stats.two.made + stats.three.made, fgAttempted: stats.two.attempts + stats.three.attempts,
    threePtMade: stats.three.made, threePtAttempted: stats.three.attempts,
    ftMade: stats.free.made, ftAttempted: stats.free.attempts,
    isWin: summary.total.points > summary.opponent, finalScoreUs: summary.total.points,
    finalScoreThem: summary.opponent,
  };
}
