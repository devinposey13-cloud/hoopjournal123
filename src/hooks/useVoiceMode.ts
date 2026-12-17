import { useCallback, useEffect, useRef, useState } from 'react';

// Voice Mode for My Game's live scorer. It uses the speech recognition the
// browser itself provides (which may process speech online) and nothing else.
// This file never records, stores, uploads or logs audio or what was said: a
// finished phrase is handed to `onFinal` once and then forgotten.

export type VoiceStatus = 'off' | 'starting' | 'listening' | 'paused';
export type VoiceKind = 'hands-free' | 'push-to-talk';

interface Options {
  /** A finished phrase. `unsure` when the browser itself reported low confidence. */
  onFinal: (text: string, unsure: boolean) => void;
}

const DUPLICATE_WINDOW_MS = 1200;
const QUICK_END_MS = 1500;
const PTT_TAIL_MS = 2500;

function recognitionClass(): any {
  if (typeof window === 'undefined') return null;
  return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
}

/** True when the app is shown inside another page, where the microphone is often blocked. */
export function isEmbedded(): boolean {
  try { return window.self !== window.top; } catch { return true; }
}

export function useVoiceMode({ onFinal }: Options) {
  const [status, setStatus] = useState<VoiceStatus>('off');
  const [kind, setKind] = useState<VoiceKind>('hands-free');
  const [notice, setNotice] = useState<string | null>(null);
  const supported = !!recognitionClass();

  const recRef = useRef<any>(null);
  // Every start, pause and stop gets a new number; anything a recognizer reports under an old number is ignored.
  const runRef = useRef(0);
  const statusRef = useRef<VoiceStatus>('off');
  const kindRef = useRef<VoiceKind>('hands-free');
  const onFinalRef = useRef(onFinal);
  const lastFinalRef = useRef<{ text: string; at: number } | null>(null);
  const quickEndsRef = useRef(0);
  const tailRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { onFinalRef.current = onFinal; }, [onFinal]);

  const set = useCallback((next: VoiceStatus) => { statusRef.current = next; setStatus(next); }, []);

  /** Lets go of the microphone at once and throws away anything still on its way. */
  const release = useCallback(() => {
    runRef.current += 1;
    if (tailRef.current) { clearTimeout(tailRef.current); tailRef.current = null; }
    const rec = recRef.current;
    recRef.current = null;
    if (rec) {
      rec.onstart = rec.onresult = rec.onerror = rec.onend = null;
      try { rec.abort(); } catch { /* already stopped */ }
    }
  }, []);

  const listen = useCallback(() => {
    const Recognition = recognitionClass();
    if (!Recognition) return false;
    release();
    const run = runRef.current;
    const handsFree = kindRef.current === 'hands-free';
    let rec: any;
    try { rec = new Recognition(); } catch { return false; }
    rec.continuous = handsFree;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    try { rec.lang = navigator.language || 'en-US'; } catch { /* keep the browser default */ }
    const seen = new Set<number>();
    let startedAt = 0;
    let failed = false;

    rec.onstart = () => {
      if (run !== runRef.current) return;
      startedAt = Date.now();
      set('listening');
    };
    rec.onresult = (e: any) => {
      // Only while this very run is still listening: a phrase that lands after a pause or stop counts for nothing.
      if (run !== runRef.current || (statusRef.current !== 'listening' && !tailRef.current)) return;
      for (let i = e.resultIndex ?? 0; i < (e.results?.length ?? 0); i++) {
        const result = e.results[i];
        if (!result || !result.isFinal || seen.has(i)) continue; // words still being worked out never count
        seen.add(i);
        const text = String(result[0]?.transcript ?? '').trim();
        if (!text) continue;
        // Some phones report the same finished phrase twice in a row; a real second call takes longer to say.
        const now = Date.now();
        const last = lastFinalRef.current;
        if (last && last.text === text.toLowerCase() && now - last.at < DUPLICATE_WINDOW_MS) continue;
        lastFinalRef.current = { text: text.toLowerCase(), at: now };
        const confidence = Number(result[0]?.confidence);
        onFinalRef.current(text, confidence > 0 && confidence < 0.5);
      }
    };
    rec.onerror = (e: any) => {
      if (run !== runRef.current) return;
      const code = String(e?.error ?? '');
      if (code === 'no-speech') { setNotice('No speech heard yet. Still listening.'); return; }
      if (code === 'aborted') return;
      failed = true;
      release();
      set('off');
      setNotice(
        code === 'not-allowed' || code === 'service-not-allowed'
          ? 'Microphone access was not allowed, so Voice Mode is off. Allow the microphone for this site in your browser settings, then start it again. The buttons work as usual.'
          : code === 'audio-capture'
            ? 'No microphone was found, so Voice Mode is off. The buttons work as usual.'
            : code === 'network'
              ? "The browser's speech service could not be reached (it may need an internet connection), so Voice Mode is off. The buttons work as usual."
              : code === 'language-not-supported'
                ? "The browser's speech service does not support this device's language, so Voice Mode is off. The buttons work as usual."
                : 'Voice Mode was interrupted and is off. The buttons work as usual.',
      );
    };
    rec.onend = () => {
      if (run !== runRef.current || failed) return;
      if (tailRef.current) { clearTimeout(tailRef.current); tailRef.current = null; }
      if (kindRef.current === 'push-to-talk') { recRef.current = null; set('paused'); return; }
      // Browsers end a listening session by themselves every so often. While Voice Mode is still on and nothing
      // paused or stopped it, carry on; if it keeps ending straight away, pause rather than spin.
      quickEndsRef.current = startedAt && Date.now() - startedAt < QUICK_END_MS ? quickEndsRef.current + 1 : 0;
      if (!startedAt || quickEndsRef.current >= 3) {
        quickEndsRef.current = 0;
        release();
        set('paused');
        setNotice(startedAt ? 'Listening kept getting interrupted, so Voice Mode is paused. Tap Resume to try again.' : 'The microphone could not be started, so Voice Mode is paused. Tap Resume to try again.');
        return;
      }
      set('starting');
      if (!listen()) { set('off'); setNotice('Voice Mode could not keep listening and is off. The buttons work as usual.'); }
    };

    recRef.current = rec;
    try { rec.start(); } catch {
      release();
      return false;
    }
    return true;
  }, [release, set]);

  const fail = useCallback(() => {
    set('off');
    setNotice('Voice Mode could not start in this browser. The buttons work as usual.');
  }, [set]);

  /** Must be called from a tap or key press: browsers only open the microphone on a direct action. */
  const start = useCallback((next: VoiceKind) => {
    if (!recognitionClass()) { fail(); return; }
    kindRef.current = next;
    setKind(next);
    setNotice(null);
    quickEndsRef.current = 0;
    lastFinalRef.current = null;
    if (next === 'push-to-talk') { release(); set('paused'); return; }
    set('starting');
    if (!listen()) fail();
  }, [fail, listen, release, set]);

  const pause = useCallback((why?: string) => {
    if (statusRef.current === 'off') return;
    release();
    set('paused');
    if (why) setNotice(why);
  }, [release, set]);

  const resume = useCallback(() => {
    if (statusRef.current !== 'paused' || kindRef.current !== 'hands-free') return;
    setNotice(null);
    quickEndsRef.current = 0;
    set('starting');
    if (!listen()) fail();
  }, [fail, listen, set]);

  const stop = useCallback((why?: string) => {
    const wasOn = statusRef.current !== 'off';
    release();
    set('off');
    if (wasOn) setNotice(why ?? null);
  }, [release, set]);

  /** Push-to-talk: listen only while held. */
  const talkStart = useCallback(() => {
    if (kindRef.current !== 'push-to-talk' || statusRef.current !== 'paused') return;
    setNotice(null);
    set('starting');
    if (!listen()) fail();
  }, [fail, listen, set]);

  const talkEnd = useCallback(() => {
    if (kindRef.current !== 'push-to-talk' || (statusRef.current !== 'listening' && statusRef.current !== 'starting')) return;
    const rec = recRef.current;
    if (!rec || statusRef.current === 'starting') { release(); set('paused'); return; }
    // Let the phrase that was being said finish, briefly, then let go of the microphone whatever happens.
    set('paused');
    const run = runRef.current;
    tailRef.current = setTimeout(() => { tailRef.current = null; if (run === runRef.current) release(); }, PTT_TAIL_MS);
    try { rec.stop(); } catch { release(); }
  }, [release, set]);

  // The screen going away (other app, locked phone, closed tab) turns Voice Mode off, and it stays off.
  useEffect(() => {
    const away = () => stop('Voice Mode turned off because the scorer left the screen. Start it again when you are ready.');
    const onVisibility = () => { if (document.visibilityState === 'hidden') away(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', away);
    window.addEventListener('freeze', away);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', away);
      window.removeEventListener('freeze', away);
      release();
    };
  }, [release, stop]);

  return { supported, status, kind, notice, clearNotice: useCallback(() => setNotice(null), []), start, pause, resume, stop, talkStart, talkEnd };
}

export type VoiceMode = ReturnType<typeof useVoiceMode>;
