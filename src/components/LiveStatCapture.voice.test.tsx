// @vitest-environment jsdom
// Voice Mode in My Game's live scorer, driven by a stand-in for the browser's
// speech recognition and made-up phrases. No microphone and no real speech.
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
import { ActiveProfileContext } from '@/hooks/useActiveProfile';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const KEY = 'hoopjournal_live_stats_autosave';

class FakeRecognition {
  static made: FakeRecognition[] = [];
  continuous = false; interimResults = true; lang = '';
  onstart: any; onresult: any; onerror: any; onend: any;
  started = false; stopped = false; aborted = false;
  results: any[] = [];
  constructor() { FakeRecognition.made.push(this); }
  start() { this.started = true; }
  stop() { this.stopped = true; }
  abort() { this.aborted = true; }
}
const mic = () => FakeRecognition.made[FakeRecognition.made.length - 1];
const open = async (rec = mic()) => { await act(async () => rec.onstart?.()); };
/** The recognizer reports a phrase. `index` is its place in the session; a finished phrase is `final`. */
async function hear(text: string, o: { final?: boolean; index?: number; confidence?: number; rec?: FakeRecognition } = {}) {
  const rec = o.rec ?? mic();
  const index = o.index ?? rec.results.length;
  rec.results[index] = Object.assign([{ transcript: text, confidence: o.confidence ?? 0.9 }], { isFinal: o.final ?? true });
  await act(async () => rec.onresult?.({ resultIndex: index, results: rec.results }));
}

let host: HTMLDivElement, root: Root;
const onSave = vi.fn();
const tree = (profile = { id: 'p1', name: 'Riley Fixture' }, opponent = 'Fixture Owls') => (
  <ActiveProfileContext.Provider value={{ activeProfile: profile } as any}>
    <LiveStatCapture opponent={opponent} onSave={onSave} onCancel={() => {}} />
  </ActiveProfileContext.Provider>
);
async function show() {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(tree()));
}
const byLabel = (label: string) => document.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
const byText = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
const click = async (el: Element, at?: { clientX: number; clientY: number }) => {
  await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, ...at })); });
};
const key = async (el: Element, type: 'keydown' | 'keyup', k = ' ') => {
  await act(async () => { el.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true })); });
};
const court = () => document.querySelector('[data-testid="shot-court"]')!;
const points = () => document.querySelector('[data-testid="live-points"]')!.textContent;
const split = (k: string) => document.querySelector(`[data-testid="split-${k}"]`)!.textContent;
const pins = (kind: string) => court().querySelectorAll(`[data-shot="${kind}"]`).length;
const state = () => document.querySelector('[data-testid="voice-state"]')?.textContent ?? 'none';
const statButton = (label: string) => [...document.querySelectorAll('[aria-label="Other stats"] button')].find((b) => b.querySelector('span')?.textContent === label)!;
const count = (label: string) => statButton(label).querySelectorAll('span')[1].textContent;
const openVoice = () => click(document.querySelector('[aria-label^="Voice Mode:"]')!);
async function startVoice(kind: 'hands-free' | 'push-to-talk' = 'hands-free') {
  await openVoice();
  if (kind === 'push-to-talk') await click(document.querySelector('input[value="push-to-talk"]')!);
  await click(byText('Start Voice Mode'));
  if (kind === 'hands-free') await open();
}
const togglePanel = () => click([...document.querySelectorAll('button')].find((b) => /^(Voice log|Details|Review \(\d+\))$/.test(b.textContent!.trim()))!);
const reviews = () => document.querySelectorAll('[data-testid="voice-review"]').length;
const setVisibility = async (v: 'hidden' | 'visible') => {
  Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
};

beforeEach(() => {
  localStorage.clear();
  onSave.mockClear();
  FakeRecognition.made = [];
  (window as any).SpeechRecognition = FakeRecognition;
  vi.useFakeTimers();
  vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 500, height: 420, right: 500, bottom: 420, x: 0, y: 0, toJSON: () => {} });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  document.body.innerHTML = '';
  delete (window as any).SpeechRecognition;
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Voice Mode in the My Game live scorer (stand-in recognizer, made-up phrases)', () => {
  it('is off until Start Voice Mode is tapped, and says Listening only once the microphone really opened', async () => {
    await show();
    expect(FakeRecognition.made.length).toBe(0);
    expect(state()).toBe('none');
    await openVoice();
    expect(document.querySelector('[data-testid="voice-disclosure"]')!.textContent).toMatch(/may send audio/);
    expect(FakeRecognition.made.length).toBe(0);
    await click(byText('Start Voice Mode'));
    expect(mic().started).toBe(true);
    expect(mic().continuous).toBe(true);
    expect(mic().interimResults).toBe(false);
    expect(state()).toContain('Starting');
    await open();
    expect(state()).toContain('Listening');
  });

  it('counts a finished clear call once through the normal totals, and never an unfinished one', async () => {
    await show();
    await startVoice();
    await hear('made a three', { final: false });
    expect(points()).toBe('0');
    await hear('made a three', { index: 0 });
    expect(points()).toBe('3');
    expect(split('3pt')).toBe('1/1 (100%)');
    expect(pins('made')).toBe(0); // no spot was tapped, so none is invented
    await hear('made a three', { index: 0 }); // the same finished phrase reported again
    await hear('made a three', { index: 1 }); // and once more straight away under a new number
    expect(points()).toBe('3');
    await act(async () => { vi.advanceTimersByTime(2000); });
    await hear('made a three', { index: 2 }); // a real second three, said later
    expect(points()).toBe('6');
    expect(split('3pt')).toBe('2/2 (100%)');
  });

  it('logs every call of a compound clip, in order', async () => {
    await show();
    await startVoice();
    await hear('missed a three from the left corner, got his own rebound, made the putback');
    expect(split('3pt')).toBe('0/1 (0%)');
    expect(split('2pt')).toBe('1/1 (100%)');
    expect(count('OREB')).toBe('1');
    expect(points()).toBe('2');
    await togglePanel();
    expect([...document.querySelectorAll('[data-testid="voice-logged"]')].map((l) => l.textContent!.match(/^(.*?) \(/)![1]))
      .toEqual(['2PT Made', 'Off. Rebound', '3PT Miss']);
  });

  it('holds an unclear call for an explicit OK, and one OK logs it once', async () => {
    await show();
    await startVoice();
    await hear('rebound');
    expect(count('DREB')).toBe('0');
    expect(count('OREB')).toBe('0');
    await togglePanel();
    expect(reviews()).toBe(1);
    const ok = byText('Log Def. Rebound');
    await click(ok);
    await click(ok); // double tap
    expect(count('DREB')).toBe('1');
    expect(reviews()).toBe(0);
  });

  it('logs nothing for a denial, another player, a low-confidence phrase or chatter; each can be dismissed', async () => {
    await show();
    await startVoice();
    await hear("didn't make the three");
    await hear('Jordan made a layup');
    await hear('steal', { confidence: 0.2 });
    await hear('the crowd is loud');
    await hear('what a game');
    expect(points()).toBe('0');
    expect(count('STL')).toBe('0');
    await togglePanel();
    expect(reviews()).toBe(4); // only the newest piece of chatter is kept
    await click(byText('Dismiss'));
    expect(reviews()).toBe(3);
    expect(points()).toBe('0');
  });

  it('undoes one chosen voice call and leaves taps and other calls alone', async () => {
    await show();
    await startVoice();
    await hear('assist');
    await click(statButton('STL')); // a tap in between
    await hear('block');
    await togglePanel();
    const undo = byLabel('Undo Assist');
    await click(undo);
    await click(undo); // double tap
    expect(count('AST')).toBe('0');
    expect(count('STL')).toBe('1');
    expect(count('BLK')).toBe('1');
    await click(byLabel('Undo last action')); // the usual undo still takes the newest action, here the spoken block
    expect(count('BLK')).toBe('0');
    expect(count('STL')).toBe('1');
    expect(document.querySelectorAll('[data-testid="voice-logged"]').length).toBe(0);
  });

  it('gives a spoken shot a spot only when the court is tapped for it, and only on a spot worth the same', async () => {
    await show();
    await startVoice();
    await hear('made a three');
    await togglePanel();
    await click(byLabel('Add location for 3PT Made'));
    await click(court(), { clientX: 250, clientY: 100 }); // a 2-point spot: refused
    expect(pins('made')).toBe(0);
    await click(court(), { clientX: 250, clientY: 300 }); // a 3-point spot
    expect(pins('made')).toBe(1);
    expect(pins('pending')).toBe(0);
    expect(points()).toBe('3');
    expect(split('3pt')).toBe('1/1 (100%)');
    await click(court(), { clientX: 250, clientY: 100 }); // the court is back to normal
    expect(pins('pending')).toBe(1);
  });

  it('push-to-talk listens only while held, by keyboard too', async () => {
    await show();
    await startVoice('push-to-talk');
    expect(state()).toContain('Paused');
    expect(FakeRecognition.made.length).toBe(0);
    const talk = document.querySelector('[aria-label^="Hold to talk"]')!;
    await key(talk, 'keydown');
    expect(mic().continuous).toBe(false);
    await open();
    expect(state()).toContain('Listening');
    await key(talk, 'keyup');
    expect(mic().stopped).toBe(true);
    expect(state()).toContain('Paused');
    const held = mic();
    await hear('steal'); // the phrase said while held finishes just after release
    expect(count('STL')).toBe('1');
    await act(async () => held.onend?.());
    expect(FakeRecognition.made.length).toBe(1); // nothing restarts by itself
    await act(async () => { talk.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); });
    await open();
    await act(async () => { talk.dispatchEvent(new MouseEvent('pointerup', { bubbles: true })); });
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(mic().aborted).toBe(true); // the microphone is let go even if the browser never answers
    await hear('block');
    expect(count('BLK')).toBe('0');
  });

  it('pauses at halftime, ignores anything from the old session, and only carries on after Resume', async () => {
    await show();
    await startVoice();
    await hear('defensive rebound');
    const first = mic();
    await click(byText('2nd'));
    expect(state()).toContain('Paused');
    expect(first.aborted).toBe(true);
    await hear('steal', { rec: first });
    await act(async () => first.onend?.());
    expect(count('STL')).toBe('0');
    await click(byText('Continue to 2nd Half'));
    expect(state()).toContain('Paused');
    expect(FakeRecognition.made.length).toBe(1);
    await click(byText('Resume'));
    await open();
    expect(state()).toContain('Listening');
    await hear('steal');
    expect(count('STL')).toBe('1'); // counted in the second half
    await click(byText('1st'));
    expect(state()).toContain('Paused');
    expect(count('STL')).toBe('0');
    expect(count('DREB')).toBe('1');
  });

  it('turns off when the screen is hidden and stays off when it comes back', async () => {
    await show();
    await startVoice();
    const rec = mic();
    await setVisibility('hidden');
    expect(state()).toContain('Off');
    expect(rec.aborted).toBe(true);
    await setVisibility('visible');
    await hear('steal', { rec });
    expect(state()).toContain('Off');
    expect(FakeRecognition.made.length).toBe(1);
    expect(count('STL')).toBe('0');
    await click(statButton('STL'));
    expect(count('STL')).toBe('1');
  });

  it('turns off and forgets waiting calls when the player changes', async () => {
    await show();
    await startVoice();
    await hear('rebound');
    const rec = mic();
    await act(async () => root.render(tree({ id: 'p2', name: 'Casey Fixture' })));
    expect(state()).toContain('Off');
    expect(rec.aborted).toBe(true);
    await hear('steal', { rec });
    expect(count('STL')).toBe('0');
    await togglePanel();
    expect(reviews()).toBe(0);
  });

  it('carries on through the browser ending a session, but pauses instead of spinning', async () => {
    await show();
    await startVoice();
    await act(async () => { vi.advanceTimersByTime(5000); });
    await act(async () => mic().onend?.());
    expect(FakeRecognition.made.length).toBe(2);
    await open();
    await hear('assist');
    expect(count('AST')).toBe('1');
    for (let i = 0; i < 3; i++) { await act(async () => mic().onend?.()); if (i < 2) await open(); }
    expect(state()).toContain('Paused');
    expect(FakeRecognition.made.length).toBe(4);
  });

  it.each([
    ['not-allowed', /not allowed/],
    ['network', /could not be reached/],
    ['audio-capture', /No microphone/],
  ])('says so and keeps the buttons working when the microphone fails with %s', async (error, message) => {
    await show();
    await openVoice();
    await click(byText('Start Voice Mode'));
    await act(async () => mic().onerror?.({ error }));
    await act(async () => mic()?.onend?.());
    expect(state()).toContain('Off');
    expect(state()).not.toContain('Listening');
    expect(document.querySelector('[data-testid="voice-last"]')!.textContent).toMatch(message);
    expect(document.querySelector('[data-testid="voice-panel"]')).toBeNull(); // nothing pops up over the buttons
    await togglePanel();
    expect(document.querySelector('[data-testid="voice-notice"]')!.textContent).toMatch(message);
    expect(FakeRecognition.made.length).toBe(1);
    await click(byLabel('FT Made'));
    expect(points()).toBe('1');
  });

  it('keeps listening when nothing was said', async () => {
    await show();
    await startVoice();
    await act(async () => mic().onerror?.({ error: 'no-speech' }));
    expect(state()).toContain('Listening');
  });

  it('explains and stays off in a browser without speech recognition', async () => {
    delete (window as any).SpeechRecognition;
    await show();
    await openVoice();
    expect(document.querySelector('[data-testid="voice-unsupported"]')).not.toBeNull();
    expect((byText('Start Voice Mode') as HTMLButtonElement).disabled).toBe(true);
    await click(byText('Close'));
    await click(byLabel('FT Made'));
    expect(points()).toBe('1');
  });

  it('saves spoken and tapped stats together, with chart pins only for tapped spots, and stops listening', async () => {
    await show();
    await startVoice();
    await hear('made a layup');
    await click(court(), { clientX: 250, clientY: 300 });
    await click(byText('● Made'));
    await hear('missed the free throw');
    const rec = mic();
    await click(byText('Save'));
    expect(state()).toContain('Paused');
    await act(async () => {
      for (const id of ['gameover-us', 'gameover-them']) {
        const input = document.getElementById(id) as HTMLInputElement;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, id.endsWith('us') ? '50' : '40');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    await click(byText('Yes, Game Over'));
    expect(rec.aborted).toBe(true);
    const [total, payload] = onSave.mock.calls[0];
    expect(total).toMatchObject({ points: 5, fgMade: 1, fgAttempted: 1, threePtMade: 1, threePtAttempted: 1, ftMade: 0, ftAttempted: 1 });
    expect(payload.shotChart).toHaveLength(1);
    expect(payload.shotChart[0]).toMatchObject({ made: true, pts: 3 });
    await hear('steal', { rec });
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('reopens a game with its stats, with Voice Mode off, and nothing that was said kept on the device', async () => {
    await show();
    await startVoice();
    await hear('Riley hits a three from the secret corner phrase');
    await hear('rebound');
    const rec = mic();
    await act(async () => root.unmount());
    host.remove();
    expect(rec.aborted).toBe(true);
    const saved = localStorage.getItem(KEY)!;
    expect(saved).not.toMatch(/secret|corner|phrase|rebound"/i);
    expect(JSON.parse(saved).history.map((a: any) => a.label)).toEqual(['3PT Made']);
    FakeRecognition.made = [];
    await show();
    expect(points()).toBe('3');
    expect(split('3pt')).toBe('1/1 (100%)');
    expect(state()).toBe('none');
    expect(FakeRecognition.made.length).toBe(0);
  });
});
