import { useEffect, useMemo, useRef } from 'react';
import { MarkdownBoard } from '../lesson/MarkdownBoard';
import { segmentAt, toSegments, toSpokenSegments } from './words';

interface WordsPanelProps {
  content: string;
  /** Spoken transcript: plain text, revealed as it is heard. */
  plain: boolean;
  /** Offset in the reply of the thing being drawn, to light up the words that go with it. */
  drawingAt: number | null;
  /** The reply is still arriving or being spoken, so keep the newest words in view. */
  live: boolean;
}

/** What the tutor is saying, under the board. */
export const WordsPanel: React.FC<WordsPanelProps> = ({ content, plain, drawingAt, live }) => {
  const segments = useMemo(() => (plain ? toSpokenSegments(content) : toSegments(content)), [content, plain]);
  const active = plain ? (live ? segments.length - 1 : -1) : drawingAt === null ? -1 : segmentAt(segments, drawingAt);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    const target = el?.children[0]?.children[active] as HTMLElement | undefined;
    if (!el || !target) return;
    const top = target.offsetTop - el.offsetTop;
    if (plain) el.scrollTop = el.scrollHeight;
    else if (top < el.scrollTop || top + target.offsetHeight > el.scrollTop + el.clientHeight) el.scrollTo({ top: Math.max(0, top - 12), behavior: 'smooth' });
  }, [active, plain, content]);

  return (
    <div ref={box} className="board-scroll h-full overflow-y-auto px-7 pb-5 pt-3 [mask-image:linear-gradient(to_bottom,black_calc(100%-1.25rem),transparent)] sm:px-12" aria-live="polite" tabIndex={0} role="region" aria-label="What the tutor is saying">
      <div className="mx-auto max-w-4xl space-y-2.5 text-[1rem] leading-relaxed sm:text-[1.08rem]">
        {segments.map((s, i) => (
          <div key={s.start} className={`transition-opacity duration-300 ${active >= 0 && i !== active ? 'opacity-55' : ''}`}>
            {plain ? <p>{s.text}</p> : <MarkdownBoard content={s.text} />}
          </div>
        ))}
      </div>
    </div>
  );
};
