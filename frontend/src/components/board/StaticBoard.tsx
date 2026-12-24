import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Message } from '../../types';
import { VisualizationCard } from '../viz/VisualizationCard';
import { PageCanvas, useMeasuredPages } from './Board';
import { toEntries } from './entries';
import { PAGE_H, PAGE_W } from './pages';

/** Finished boards laid out one under another, as in study notes: nothing moves and nothing scrolls. */
export const StaticBoard: React.FC<{ messages: Message[] }> = ({ messages }) => {
  const entries = useMemo(() => toEntries(messages), [messages]);
  const { model, measured, measurer } = useMeasuredPages(entries);
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const read = () => setWidth(el.clientWidth);
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const visible = (index: number) => !model.erasedBy.has(index);
  const pages = model.pages
    .map((page, index) => ({ page, index }))
    .filter(({ page }) => page.figure || page.writing.some((w) => visible(w.index)) || page.sketch.some((s) => visible(s.index)));
  const tall = width > 0 && width < 560;
  const space = { w: width, h: tall ? width * 1.35 : (width * PAGE_H) / PAGE_W };

  return (
    <div ref={host} className="relative space-y-3">
      {measurer}
      {width > 0 && pages.map(({ page, index }) => (
        <div key={index} className="on-dark board-print break-inside-avoid overflow-hidden rounded-lg bg-board-900 text-[#f5efe4]">
          {page.figure
            ? <div className="mx-auto max-w-3xl p-3 print:hidden"><VisualizationCard spec={messages[page.figure.turn]?.visuals?.[page.figure.item.viz]} /></div>
            : <PageCanvas model={model} page={index} space={space} tall={tall} measured={measured} visible={visible} />}
        </div>
      ))}
    </div>
  );
};

export default StaticBoard;
