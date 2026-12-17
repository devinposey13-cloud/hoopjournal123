// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { getSession: vi.fn() }, storage: { from: vi.fn() } } }));
vi.mock('@/hooks/useSoundEffects', () => ({ useSoundEffects: () => ({ playSound: vi.fn() }) }));
vi.mock('@/hooks/useHapticFeedback', () => ({ useHapticFeedback: () => ({ triggerHaptic: vi.fn() }) }));
vi.mock('@/hooks/useShakeDetector', () => ({ useShakeDetector: () => {} }));
vi.mock('./FireCelebration', () => ({ FireCelebration: () => null }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn() }) }));

import { LiveStatCapture } from './LiveStatCapture';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const KEY = 'hoopjournal_live_stats_autosave';
let host: HTMLDivElement, root: Root;
const onSave = vi.fn();

async function show() {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<LiveStatCapture opponent="Fixture Owls" onSave={onSave} onCancel={() => {}} />));
}
const byLabel = (label: string) => document.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
const byText = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
const click = async (el: Element, at?: { clientX: number; clientY: number }) => {
  await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, ...at })); });
};
const court = () => document.querySelector('[data-testid="shot-court"]')!;
const points = () => document.querySelector('[data-testid="live-points"]')!.textContent;
const split = (k: string) => document.querySelector(`[data-testid="split-${k}"]`)!.textContent;
const pins = (kind: string) => court().querySelectorAll(`[data-shot="${kind}"]`).length;
const stored = () => JSON.parse(localStorage.getItem(KEY)!);

beforeEach(() => {
  localStorage.clear();
  onSave.mockClear();
  vi.useFakeTimers();
  // jsdom has no layout: give the court the size it is drawn at.
  vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 500, height: 420, right: 500, bottom: 420, x: 0, y: 0, toJSON: () => {} });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('My Game live capture with the shot chart', () => {
  it('counts nothing for a tapped spot until Made or Miss, then counts it once with its pin', async () => {
    await show();
    await click(court(), { clientX: 250, clientY: 100 });
    expect(pins('pending')).toBe(1);
    expect(points()).toBe('0');
    expect(split('2pt')).toBe('0/0 (0%)');
    expect(document.body.textContent).toContain('Looks like a 2');

    const made = byText('● Made');
    await click(made);
    await click(made); // a second fast tap on the same button
    expect(points()).toBe('2');
    expect(split('2pt')).toBe('1/1 (100%)');
    expect(pins('made')).toBe(1);
    expect(pins('pending')).toBe(0);
  });

  it('lets the player override the suggestion, and asks when the spot is on the line', async () => {
    await show();
    await click(court(), { clientX: 250, clientY: 100 });
    await click(byText('3PT'));
    await click(byText('✕ Miss'));
    expect(split('3pt')).toBe('0/1 (0%)');
    expect(split('2pt')).toBe('0/0 (0%)');
    expect(pins('missed')).toBe(1);

    await click(court(), { clientX: 250, clientY: 250 });
    expect(document.body.textContent).toContain('Too close to the line to call');
    expect((byText('● Made') as HTMLButtonElement).disabled).toBe(true);
    await click(byText('2PT'));
    await click(byText('● Made'));
    expect(points()).toBe('2');
  });

  it('cancelling a tapped spot leaves every number alone', async () => {
    await show();
    await click(court(), { clientX: 250, clientY: 300 });
    await click(byLabel('Cancel shot'));
    expect(pins('pending')).toBe(0);
    expect(points()).toBe('0');
    expect(split('3pt')).toBe('0/0 (0%)');
  });

  it('keeps one-tap entry without a location and never draws a pin for it', async () => {
    await show();
    await click(byLabel('2PT Made'));
    await click(byLabel('3PT Miss'));
    await click(byLabel('FT Made'));
    expect(points()).toBe('3');
    expect(split('3pt')).toBe('0/1 (0%)');
    expect(split('ft')).toBe('1/1 (100%)');
    expect(pins('made') + pins('missed')).toBe(0);
  });

  it('undo removes the attempt and its pin together and leaves the rest', async () => {
    await show();
    await click(byLabel('2PT Made'));
    await click(court(), { clientX: 250, clientY: 300 });
    await click(byText('● Made'));
    expect(points()).toBe('5');
    await click(byLabel('Undo last action'));
    expect(points()).toBe('2');
    expect(pins('made')).toBe(0);
    expect(split('2pt')).toBe('1/1 (100%)');
  });

  it('saves and resumes the pins with the stats, and sends them once when the game is saved', async () => {
    await show();
    await click(court(), { clientX: 125, clientY: 105 });
    await click(byText('● Made'));
    await act(async () => root.unmount()); // leaving the screen saves the game in progress
    host.remove();
    expect(stored().history).toHaveLength(1);

    await show(); // reload
    expect(points()).toBe('2');
    expect(pins('made')).toBe(1);
    await click(byText('Save'));
    await click(byText('No, Save & Continue Later'));
    expect(onSave).toHaveBeenCalledTimes(1);
    const chart = onSave.mock.calls[0][1].shotChart;
    expect(chart).toHaveLength(1);
    expect(chart[0]).toMatchObject({ x: 0.25, y: 0.25, made: true, pts: 2, half: 1 });
    expect(onSave.mock.calls[0][0]).toMatchObject({ points: 2, fgMade: 1, fgAttempted: 1 });
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('resumes a game autosaved before shot locations existed, with its stats and no guessed pins', async () => {
    const zero = { points: 0, fgMade: 0, fgAttempted: 0, threePtMade: 0, threePtAttempted: 0, ftMade: 0, ftAttempted: 0, rebounds: 0, offensiveRebounds: 0, defensiveRebounds: 0, assists: 0, steals: 0, blocks: 0, turnovers: 0, fouls: 0 };
    localStorage.setItem(KEY, JSON.stringify({
      opponent: 'Fixture Owls', currentHalf: 2,
      firstHalfStats: { ...zero, points: 7, fgMade: 2, fgAttempted: 4, threePtMade: 1, threePtAttempted: 2, rebounds: 3, defensiveRebounds: 3 },
      secondHalfStats: { ...zero, assists: 2 },
      history: [{ type: 'fgMade', value: 1, label: '2PT Made', half: 1 }, { type: 'assists', value: 1, label: 'Assist', half: 2 }],
      gamePhoto: null, isWin: null, soundEffectsEnabled: false, halftimeScore: { us: 20, them: 18 }, savedAt: Date.now(),
    }));
    await show();
    expect(points()).toBe('7');
    expect(byLabel('Edit halftime score').textContent).toContain('20-18');
    expect(pins('made') + pins('missed') + pins('pending')).toBe(0);
    await click(byLabel('Undo last action'));
    expect(points()).toBe('7'); // the last action was the assist
  });
});
