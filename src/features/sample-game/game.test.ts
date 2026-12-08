import { describe, expect, it } from 'vitest';
import { asGameStats, changePlay, readSampleGame, sampleGame, summarize, undoPlay } from './game';

describe('Hoop Journal sample game', () => {
  it('reconstructs the 38–32 opener from plays and builds the existing report stats', () => {
    const game = sampleGame();
    const summary = summarize(game.plays);
    expect(game.quarter).toBe(4);
    expect(summary.total.points).toBe(38);
    expect(summary.opponent).toBe(32);
    expect(asGameStats('kai', summary)).toMatchObject({
      points: 13, rebounds: 3, assists: 5, fgMade: 5, fgAttempted: 9,
      threePtMade: 2, threePtAttempted: 4, finalScoreUs: 38, finalScoreThem: 32,
    });
  });

  it('edits, reassigns, removes, and restores scoring plays', () => {
    const game = sampleGame();
    const id = game.nextId;
    const scored = changePlay(game, id, { id, quarter: 4, action: 'threeMake', player: 'kai' });
    const corrected = changePlay(scored, id, { id, quarter: 3, action: 'twoMiss', player: 'jalen' });
    expect(summarize(scored.plays).total.points).toBe(41);
    expect(summarize(corrected.plays)).toMatchObject({ total: { points: 38 }, rows: { jalen: { two: { attempts: 5 } } } });
    const removed = changePlay(corrected, id, null);
    expect(removed.plays).toEqual(game.plays);
    expect(undoPlay(removed).plays).toEqual(corrected.plays);
    expect(undoPlay(undoPlay(removed)).plays).toEqual(scored.plays);
  });

  it('updates free throws, rebounds, and opponent points independently', () => {
    let game = sampleGame();
    game = changePlay(game, game.nextId, { id: game.nextId, quarter: 4, player: 'kai', action: 'ftMake' });
    game = changePlay(game, game.nextId, { id: game.nextId, quarter: 4, player: 'kai', action: 'dreb' });
    game = changePlay(game, game.nextId, { id: game.nextId, quarter: 4, player: 'opponent', action: 'opp3' });
    const summary = summarize(game.plays);
    expect(summary.total.points).toBe(39);
    expect(summary.opponent).toBe(35);
    expect(asGameStats('kai', summary)).toMatchObject({ fgMade: 5, ftMade: 2, ftAttempted: 3, rebounds: 4 });
  });

  it('restores a valid tab snapshot and replaces an invalid one', () => {
    const game = sampleGame();
    const updated = changePlay(game, game.nextId, { id: game.nextId, quarter: 4, player: 'kai', action: 'ast' });
    expect(readSampleGame(JSON.stringify(updated))).toEqual(updated);
    expect(readSampleGame('{"plays":[{}]}')).toEqual(game);
    expect(readSampleGame('invalid JSON')).toEqual(game);
  });
});
