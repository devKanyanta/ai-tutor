import { useLayoutEffect, useRef, useState } from 'react';
import { PageCanvas, useMeasuredPages } from './Board';
import { PAGE_H, PAGE_W, type Entry } from './pages';
import { usePlayback } from './usePlayback';

/** One board page drawing itself, for the landing page. Uses the same code as a real lesson. */
const DemoBoard: React.FC<{ entries: Entry[] }> = ({ entries }) => {
  const { model, measured, measurer } = useMeasuredPages(entries);
  const playback = usePlayback(entries);
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={host} className="relative h-full overflow-hidden">
      {measurer}
      {width > 0 && (
        <PageCanvas
          model={model} page={0} space={{ w: width, h: (width * PAGE_H) / PAGE_W }} tall={false} measured={measured}
          visible={(i) => i < playback.shown} msOf={(i) => (playback.drawing?.index === i ? playback.drawing.ms : undefined)} drawingIndex={playback.drawing?.index}
        />
      )}
    </div>
  );
};

export default DemoBoard;
