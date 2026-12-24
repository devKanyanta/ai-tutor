import type { Message } from '../../types';
import type { Entry } from './pages';

/** Everything drawn in the lesson, in order. Visuals saved before the board existed get a page of their own too. */
export function toEntries(turns: Message[]): Entry[] {
  return turns.flatMap((message, turn) => {
    const board = message.board ?? [];
    const live = !!message.live;
    const entries: Entry[] = board.map((item, i) => ({ item, turn, live, cue: message.cues?.[i] ?? undefined }));
    (message.visuals ?? []).forEach((spec, viz) => {
      if (!spec || board.some((item) => item.op === 'figure' && item.viz === viz)) return;
      entries.push({ item: { id: `visual-${turn}-${viz}`, op: 'figure', viz, title: spec.title ?? '' }, turn, live });
    });
    return entries;
  });
}
