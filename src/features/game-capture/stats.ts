import type { GameStats } from '@/types/basketball';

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

export const statActions = Object.keys(actions) as ActionId[];
export const actionInfo = (action: ActionId): StatAction => actions[action];
export const validActionsFor = (player: string) => statActions.filter(
  action => Boolean(actionInfo(action).opponent) === (player === 'opponent'),
);

export const shotGroups = [
  { label: '2-point', make: 'twoMake', miss: 'twoMiss' },
  { label: '3-point', make: 'threeMake', miss: 'threeMiss' },
  { label: 'Free throw', make: 'ftMake', miss: 'ftMiss' },
] as const;
export const otherStats = [
  ['oreb', 'Off. reb'], ['dreb', 'Def. reb'], ['ast', 'Assist'], ['stl', 'Steal'],
  ['blk', 'Block'], ['tov', 'Turnover'], ['foul', 'Foul'],
] as const;

const emptyShot = () => ({ made: 0, attempts: 0 });
const emptyStats = () => ({
  points: 0, oreb: 0, dreb: 0, assists: 0, steals: 0, blocks: 0, turnovers: 0, fouls: 0,
  two: emptyShot(), three: emptyShot(), free: emptyShot(),
});
export type CaptureStats = ReturnType<typeof emptyStats>;

function accumulate(stats: CaptureStats, action: StatAction) {
  stats.points += action.points ?? 0;
  if (action.shot) {
    stats[action.shot].attempts++;
    stats[action.shot].made += Number(Boolean(action.made));
  }
  if (action.count) stats[action.count]++;
}

export function summarizeStats<Player extends string>(
  players: readonly Player[],
  plays: readonly { player: Player | 'opponent'; action: ActionId }[],
) {
  const rows = Object.fromEntries(players.map(id => [id, emptyStats()])) as Record<Player, CaptureStats>;
  const total = emptyStats();
  let opponent = 0;
  for (const play of plays) {
    const action = actionInfo(play.action);
    if (play.player === 'opponent') {
      opponent += action.points ?? 0;
    } else if (Object.prototype.hasOwnProperty.call(rows, play.player)) {
      accumulate(rows[play.player as Player], action);
      accumulate(total, action);
    }
  }
  return { rows, total, opponent };
}

export function playerGameStats(stats: CaptureStats, game: Pick<GameStats, 'id' | 'date' | 'opponent' | 'teamName'> & {
  finalScoreUs: number;
  finalScoreThem: number;
}): GameStats {
  return {
    ...game,
    points: stats.points, rebounds: stats.oreb + stats.dreb, offensiveRebounds: stats.oreb,
    defensiveRebounds: stats.dreb, assists: stats.assists, steals: stats.steals, blocks: stats.blocks,
    turnovers: stats.turnovers, fouls: stats.fouls, minutesPlayed: 0,
    fgMade: stats.two.made + stats.three.made, fgAttempted: stats.two.attempts + stats.three.attempts,
    threePtMade: stats.three.made, threePtAttempted: stats.three.attempts,
    ftMade: stats.free.made, ftAttempted: stats.free.attempts,
    isWin: game.finalScoreUs > game.finalScoreThem,
  };
}
