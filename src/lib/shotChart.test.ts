import { describe, expect, it } from 'vitest';
import { chartFromHistory, mergeCharts, parseChart, spotFromPoint, suggestPoints } from './shotChart';

const rect = { left: 10, top: 20, width: 500, height: 420 };

describe('shot locations', () => {
  it('turns a tap into a share of the court and refuses taps outside it', () => {
    expect(spotFromPoint(260, 125, rect)).toEqual({ x: 0.5, y: 0.25 });
    expect(spotFromPoint(5, 125, rect)).toBeNull();
    expect(spotFromPoint(260, 500, rect)).toBeNull();
    expect(spotFromPoint(NaN, 125, rect)).toBeNull();
    expect(spotFromPoint(260, 125, { ...rect, width: 0 })).toBeNull();
  });

  it('suggests 2 or 3 only when the spot is clearly one side of the line', () => {
    expect(suggestPoints({ x: 0.5, y: 100 / 420 })).toBe(2);
    expect(suggestPoints({ x: 0.5, y: 300 / 420 })).toBe(3);
    // 250 is exactly on the arc straight out from the hoop; a foot either side is still too close.
    expect(suggestPoints({ x: 0.5, y: 250 / 420 })).toBeNull();
    expect(suggestPoints({ x: 0.5, y: 240 / 420 })).toBeNull();
    expect(suggestPoints({ x: 0.5, y: 260 / 420 })).toBeNull();
    expect(suggestPoints({ x: 2, y: 0.5 })).toBeNull();
  });

  it('builds the chart from recorded attempts only: one pin per located attempt, none for the rest', () => {
    const history = [
      { type: 'fgMade', half: 1 as const, shot: { id: 'a', x: 0.5, y: 0.2 } },
      { type: 'fgMade', half: 1 as const },
      { type: 'threePtAttempted', half: 2 as const, shot: { id: 'b', x: 0.1, y: 0.9 } },
      { type: 'ftMade', half: 2 as const, shot: { id: 'c', x: 0.5, y: 0.4 } },
      { type: 'assists', half: 2 as const },
      { type: 'fgAttempted', half: 2 as const, shot: { id: 'a', x: 0.3, y: 0.3 } },
      { type: 'fgAttempted', half: 2 as const, shot: { id: 'd', x: 1.4, y: 0.3 } },
    ];
    expect(chartFromHistory(history)).toEqual([
      { id: 'a', x: 0.5, y: 0.2, made: true, pts: 2, half: 1 },
      { id: 'b', x: 0.1, y: 0.9, made: false, pts: 3, half: 2 },
    ]);
    // Undoing an attempt is removing it from the list, which removes its pin and nothing else.
    expect(chartFromHistory(history.filter((a) => a.shot?.id !== 'b')).map((s) => s.id)).toEqual(['a']);
  });

  it('reads saved charts defensively and never invents pins for old games', () => {
    expect(parseChart(null)).toEqual([]);
    expect(parseChart(undefined)).toEqual([]);
    expect(parseChart('x')).toEqual([]);
    const good = { id: 'a', x: 0.2, y: 0.3, made: true, pts: 2, half: 1 };
    expect(parseChart([good, { ...good }, { ...good, id: 'b', x: -1 }, { ...good, id: 'c', pts: 4 }, { ...good, id: 'd', made: 'yes' }])).toEqual([good]);
  });

  it('keeps the pins a resumed game already had and adds the new ones once', () => {
    const a = { id: 'a', x: 0.2, y: 0.3, made: true, pts: 2 as const, half: 1 as const };
    const b = { id: 'b', x: 0.6, y: 0.7, made: false, pts: 3 as const, half: 2 as const };
    expect(mergeCharts([a], [b])).toEqual([a, b]);
    expect(mergeCharts([a], [a])).toEqual([a]);
    expect(mergeCharts([a], undefined)).toEqual([a]);
    expect(mergeCharts(undefined, [])).toBeNull();
  });
});
