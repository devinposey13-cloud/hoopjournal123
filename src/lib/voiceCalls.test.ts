import { describe, expect, it } from 'vitest';
import { parseCall } from './voiceCalls';

const events = (text: string, name = 'Riley Fixture') => parseCall(text, name).events;
const review = (text: string, name = 'Riley Fixture') => parseCall(text, name).reviews;

describe('spoken stat calls for the one player being scored', () => {
  it.each([
    ['made a two', ['fgMade']],
    ['missed layup', ['fgAttempted']],
    ['made a three', ['threePtMade']],
    ['three pointer no good', ['threePtAttempted']],
    ['three pointer made', ['threePtMade']],
    ['free throw good', ['ftMade']],
    ['missed the free throw', ['ftAttempted']],
    ['offensive rebound', ['offensiveRebounds']],
    ['defensive board', ['defensiveRebounds']],
    ['assist', ['assists']],
    ['steal', ['steals']],
    ['block', ['blocks']],
    ['turnover', ['turnovers']],
    ['foul', ['fouls']],
    ['Riley hits a three', ['threePtMade']],
  ])('"%s" is a clear call', (text, expected) => {
    expect(events(text)).toEqual(expected);
    expect(review(text)).toEqual([]);
  });

  it('reads a compound clip in order, with or without punctuation', () => {
    const expected = ['threePtAttempted', 'offensiveRebounds', 'fgMade'];
    expect(events('missed a three from the left corner, got his own rebound, made the putback')).toEqual(expected);
    expect(events('missed a three from the left corner got his own rebound made the putback')).toEqual(expected);
  });

  it('never guesses the kind of rebound or the value of a shot', () => {
    expect(events('rebound')).toEqual([]);
    expect(review('rebound')).toEqual([{ reason: 'unclear', options: ['offensiveRebounds', 'defensiveRebounds'] }]);
    expect(events('made it')).toEqual([]);
    expect(review('hits the jumper')[0].options).toEqual(['fgMade', 'threePtMade']);
  });

  it('keeps the clear calls of a clip and holds only the unclear one', () => {
    const parsed = parseCall('missed a three, got the rebound, made the putback');
    expect(parsed.events).toEqual(['threePtAttempted', 'fgMade']);
    expect(parsed.reviews).toEqual([{ reason: 'unclear', options: ['offensiveRebounds', 'defensiveRebounds'] }]);
  });

  it.each([
    "didn't make the three", 'made a three no wait missed it', 'maybe a steal', 'almost a block',
    'I think that was a foul', 'not a turnover', 'going for a three',
  ])('counts nothing from a denial, correction or guess: "%s"', (text) => {
    expect(events(text)).toEqual([]);
    expect(review(text)[0].reason).toBe('changed');
  });

  it.each([
    'the other team made a three', 'Jordan made a three', 'number 12 with the steal', 'his teammate got the rebound',
    'got fouled', 'got blocked', 'assisted by Sam', '12 made a layup',
  ])('counts nothing that may be another player: "%s"', (text) => {
    expect(events(text)).toEqual([]);
    expect(review(text)[0].reason).toBe('other-player');
  });

  it('holds several of a thing for review instead of counting them', () => {
    expect(events('two rebounds')).toEqual([]);
    expect(events('3 assists')).toEqual([]);
    expect(review('3 assists')[0].options).toEqual(['assists']);
  });

  it('counts a pair of free throws only when it is said plainly', () => {
    expect(events('made both free throws')).toEqual(['ftMade', 'ftMade']);
    expect(events('split the free throws')).toEqual(['ftMade', 'ftAttempted']);
    expect(events('free throw')).toEqual([]);
  });

  it('treats chatter as unknown and words about the court as no call at all', () => {
    expect(parseCall('the crowd is loud')).toEqual({ events: [], reviews: [{ reason: 'unknown', options: [] }] });
    expect(parseCall('good defense').events).toEqual([]);
    expect(events('made a layup from the left block')).toEqual(['fgMade']);
    expect(parseCall('   ')).toEqual({ events: [], reviews: [] });
  });
});
