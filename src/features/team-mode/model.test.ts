import { describe, expect, it } from 'vitest';
import { summarizeStats } from '@/features/game-capture/stats';
import {
  correctTeamPlay, emptyWorkspace, formatPeriod, readWorkspace, recordTeamPlay, saveRosterPlayer,
  saveTeamName, setGameFinal, setGamePeriod, setRosterPlayerActive, startTeamGame, undoTeamPlay,
  updateGame, type TeamGame,
} from './model';

const id = (number: number) => `18a083cf-ce4a-440e-8e1a-${String(number).padStart(12, '0')}`;
const team = id(1);
const game = id(10);
const players = Array.from({ length: 7 }, (_, index) => id(20 + index));
const setup = (regulation: 2 | 4 = 4) => {
  let workspace = saveTeamName(emptyWorkspace(), team, 'Coastal Flight');
  for (const [index, player] of players.entries()) {
    workspace = saveRosterPlayer(workspace, team, player, { name: `Player ${index + 1}`, jersey: String(index + 1), position: 'Guard' });
  }
  return startTeamGame(workspace, { id: game, teamId: team, opponent: 'Capital Storm', date: '2026-12-08', regulation, createdAt: 1 });
};
const stats = (game: TeamGame) => summarizeStats(game.roster.map(player => player.id), game.plays);

describe('Team Mode', () => {
  it('captures bench players and aggregates independent opponent and team stats', () => {
    const [game] = setup().games;
    const bench = players[6];
    let captured = recordTeamPlay(game, { id: id(40), player: bench, action: 'threeMake' });
    captured = recordTeamPlay(captured, { id: id(41), player: bench, action: 'dreb' });
    captured = recordTeamPlay(captured, { id: id(42), player: 'opponent', action: 'opp2' });
    expect(captured.roster).toHaveLength(7);
    expect(stats(captured)).toMatchObject({ opponent: 2, total: { points: 3, dreb: 1 } });
    expect(stats(captured).rows[bench]).toMatchObject({ points: 3, dreb: 1, three: { made: 1, attempts: 1 } });
  });

  it('corrects a play’s player and period alongside later plays and undoes edits and removals', () => {
    const [opening] = setup().games;
    const played = recordTeamPlay(opening, { id: id(40), player: players[0], action: 'threeMake' });
    const earlier = played.plays[0];
    const second = setGamePeriod(played, 2);
    const withMore = recordTeamPlay(second, { id: id(41), player: 'opponent', action: 'opp2' });
    const corrected = correctTeamPlay(withMore, earlier, { ...earlier, player: players[5], action: 'twoMake', period: 2 });
    expect(stats(corrected)).toMatchObject({ total: { points: 2 }, opponent: 2 });
    expect(stats(corrected).rows[players[0]].points).toBe(0);
    expect(stats(corrected).rows[players[5]].points).toBe(2);
    expect(() => correctTeamPlay(corrected, earlier, null)).toThrow('This play changed');
    const removed = correctTeamPlay(corrected, corrected.plays[0], null);
    expect(stats(removed).total.points).toBe(0);
    expect(undoTeamPlay(removed).plays).toEqual(corrected.plays);
    expect(undoTeamPlay(corrected).plays).toEqual(withMore.plays);
  });

  it('updates live rosters but preserves finalized box scores when roster details change', () => {
    const live = updateGame(setup(), game, current => recordTeamPlay(current, { id: id(40), player: players[6], action: 'ftMake' }));
    const eight = saveRosterPlayer(live, team, id(27), { name: 'Player Eight', jersey: '08', position: 'C' });
    const archived = setRosterPlayerActive(eight, team, players[6], false);
    expect(archived.games[0].roster).toHaveLength(8);
    expect(archived.games[0].roster.find(player => player.id === players[6])?.active).toBe(false);
    expect(stats(archived.games[0]).rows[players[6]].points).toBe(1);
    expect(() => recordTeamPlay(archived.games[0], { id: id(41), player: players[6], action: 'ftMake' })).toThrow('available');
    const final = updateGame(archived, game, current => setGameFinal(current, true));
    const renamed = saveRosterPlayer(final, team, id(27), { name: 'Edited Player', jersey: '88', position: 'F' });
    expect(renamed.games[0]).toEqual(final.games[0]);
    expect(() => undoTeamPlay(renamed.games[0])).toThrow('Reopen');
  });

  it('handles halves, quarters, overtime, and returning to a prior period', () => {
    const [halves] = setup(2).games;
    const [quarters] = setup().games;
    expect(formatPeriod(2, 2)).toBe('Half 2');
    expect(formatPeriod(4, 4)).toBe('Q4');
    expect(setGamePeriod(halves, 3)).toBe(halves);
    const overtime = setGamePeriod(setGamePeriod(halves, 2), 3);
    expect(formatPeriod(overtime.period, overtime.regulation)).toBe('OT');
    expect(formatPeriod(setGamePeriod(overtime, 4).period, 2)).toBe('OT 2');
    expect(setGamePeriod(quarters, 4)).toMatchObject({ period: 4, periodsPlayed: 4 });
    expect(setGamePeriod(overtime, 1)).toMatchObject({ period: 1, periodsPlayed: 3 });
  });

  it('validates saved state and jersey numbers while keeping teams separate', () => {
    const current = setup();
    expect(readWorkspace(JSON.parse(JSON.stringify(current)))).toEqual(current);
    expect(() => readWorkspace({ version: 2 })).toThrow();
    expect(() => saveRosterPlayer(current, team, id(28), { name: 'New Player', jersey: '1', position: 'G' })).toThrow('already belongs');
    const another = saveTeamName(current, id(2), 'Other Team');
    expect(() => startTeamGame(another, { id: id(11), teamId: id(2), opponent: 'Rivals', date: '2026-12-08', regulation: 4, createdAt: 1 }))
      .toThrow('active player');
    expect(another.games[0]).toEqual(current.games[0]);
  });
});
