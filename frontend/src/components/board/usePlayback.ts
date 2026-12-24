import { useEffect, useRef, useState } from 'react';
import { drawTime, type Entry } from './pages';
import type { AudioCue } from './types';

/** Whether a spoken item should be drawn yet: not reached, due, or overdue (the student interrupted). */
export type CueState = 'wait' | 'draw' | 'now';

export interface Playback {
  /** Entries before this index are on the board. */
  shown: number;
  /** The entry being drawn right now and how long it takes, or null. */
  drawing: { index: number; ms: number } | null;
}

const PAUSE = 160;        // a breath between items
const CUE_POLL = 80;

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Draws entries one at a time, in order, at a hand's pace. Entries from history appear at once; spoken
 * ones wait until the voice reaches them (`cueState`).
 */
export function usePlayback(entries: Entry[], cueState?: (cue: AudioCue) => CueState): Playback {
  const [state, setState] = useState<Playback>({ shown: 0, drawing: null });
  const freeAt = useRef(0);
  const latest = useRef({ entries, cueState });
  useEffect(() => { latest.current = { entries, cueState }; });

  const { shown } = state;
  const count = entries.length;
  useEffect(() => {
    if (shown > count) {   // the lesson was restarted
      freeAt.current = 0;
      setState({ shown: 0, drawing: null });
      return;
    }
    let timer = 0;
    const step = () => {
      const { entries: list, cueState: cueOf } = latest.current;
      const now = performance.now();
      let next = shown;
      const still = prefersReducedMotion();
      const cue = (e: Entry): CueState => (e.cue && cueOf ? cueOf(e.cue) : 'draw');
      while (next < list.length && (!list[next].live || (still && cue(list[next]) !== 'wait') || cue(list[next]) === 'now')) next += 1;
      if (next > shown) {
        freeAt.current = now;
        setState({ shown: next, drawing: null });
        return;
      }
      if (shown >= list.length) {   // nothing left: let the last item finish, then settle
        timer = window.setTimeout(() => setState((s) => (s.drawing ? { ...s, drawing: null } : s)), Math.max(0, freeAt.current - now));
        return;
      }
      if (cue(list[shown]) === 'wait') { timer = window.setTimeout(step, CUE_POLL); return; }
      if (now < freeAt.current) { timer = window.setTimeout(step, Math.min(CUE_POLL, freeAt.current - now)); return; }
      // Write faster when the voice is getting ahead of the hand.
      const behind = list[shown].cue ? list.slice(shown).filter((e) => cue(e) === 'draw').length : 0;
      const ms = Math.round(drawTime(list[shown].item) / (behind > 3 ? 1.7 : 1));
      freeAt.current = now + ms + PAUSE;
      setState({ shown: shown + 1, drawing: { index: shown, ms } });
    };
    step();
    return () => window.clearTimeout(timer);
  }, [shown, count]);

  return shown > count ? { shown: 0, drawing: null } : state;
}
