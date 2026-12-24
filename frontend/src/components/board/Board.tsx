import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Maximize2, RotateCcw, X } from 'lucide-react';
import { VisualizationCard } from '../viz/VisualizationCard';
import '@fontsource/caveat/500.css';   // bundled, because line widths depend on it: the board must not wait on a font CDN
import '@fontsource/caveat/700.css';
import type { VisualizationSpec } from '../viz/types';
import { SketchDrawing, Strokes, Writing } from './BoardItems';
import { describe } from './describe';
import type { Box } from './geometry';
import { buildPages, COLUMN, drawTime, PAGE_H, PAGE_W, SKETCH, type BoardModel, type Entry, type PlacedWriting, type Size } from './pages';
import { composeMark, composeSketch, type Drawing } from './sketch';
import { prefersReducedMotion, type Playback } from './usePlayback';
import type { WritingItem } from './types';

interface BoardProps {
  entries: Entry[];
  playback: Playback;
  /** Interactive visual for a figure item: the tutor turn it belongs to and its index in that turn. */
  figureSpec: (turn: number, viz: number) => VisualizationSpec | undefined;
  /** The turn whose words are on screen; choosing an earlier one turns the board back to it. Null follows the tutor. */
  focusTurn: number | null;
  /** Changes with each new tutor turn, which brings a student who was browsing back to the tutor. */
  turnCount: number;
  /** Where the page controls go, so they never cover the board. Full screen keeps them on the board itself. */
  controls: HTMLElement | null;
}

type Measured = Size & { fit: number };
const sizeKey = (item: WritingItem) => (item.op === 'math' ? `m:${item.latex}` : `${item.style}:${item.text}`);
const FALLBACK: Measured = { w: 300, h: 70, fit: 1 };
const NARROW = 640;
const TALL_MARGIN = 45;
const TALL_SKETCH = SKETCH.size + 170;   // a sketch with room for the labels around it

/** Reads the real size of every line of writing, once, off screen. */
function useWritingSizes(entries: Entry[]) {
  const [sizes, setSizes] = useState<Map<string, Measured>>(new Map());
  const host = useRef<HTMLDivElement>(null);
  const items = useMemo(() => {
    const seen = new Map<string, WritingItem>();
    for (const { item } of entries) if (item.op === 'write' || item.op === 'math') seen.set(sizeKey(item), item);
    return seen;
  }, [entries]);
  const missing = useMemo(() => Array.from(items).filter(([key]) => !sizes.has(key)), [items, sizes]);

  useLayoutEffect(() => {
    if (!host.current || !missing.length) return;
    const next = new Map(sizes);
    Array.from(host.current.children).forEach((child, i) => {
      const [key] = missing[i];
      const el = child as HTMLElement;
      const fit = Math.max(0.5, Math.min(1, COLUMN.width / Math.max(1, el.scrollWidth)));
      next.set(key, { w: Math.min(COLUMN.width, el.offsetWidth * fit), h: el.offsetHeight * fit, fit });
    });
    setSizes(next);
  }, [missing, sizes]);

  // The handwriting font may arrive after the first lines are measured.
  useEffect(() => {
    let live = true;
    void Promise.all([document.fonts?.load('500 56px Caveat'), document.fonts?.load('700 56px Caveat')])
      .then((loaded) => { if (live && loaded.some((f) => f?.length)) setSizes(new Map()); }).catch(() => { /* offline: the fallback font was measured */ });
    return () => { live = false; };
  }, []);

  const measurer = (
    <div ref={host} aria-hidden="true" className="pointer-events-none invisible absolute left-0 top-0 h-0 overflow-hidden" style={{ width: COLUMN.width }}>
      {missing.map(([key, item]) => <div key={key} style={{ width: 'max-content', maxWidth: item.op === 'math' ? undefined : COLUMN.width }}><Writing item={item} /></div>)}
    </div>
  );
  return { sizes, measurer };
}

/** The entries laid out on pages, using the real size of each line. Render `measurer` somewhere in the component. */
// eslint-disable-next-line react-refresh/only-export-components
export function useMeasuredPages(entries: Entry[]) {
  const { sizes, measurer } = useWritingSizes(entries);
  const measured = useCallback((index: number): Measured => {
    const { item } = entries[index];
    return (item.op === 'write' || item.op === 'math' ? sizes.get(sizeKey(item)) : undefined) ?? FALLBACK;
  }, [entries, sizes]);
  const model = useMemo(() => buildPages(entries, measured), [entries, measured]);
  return { model, measured, measurer };
}

export const Board: React.FC<BoardProps> = ({ entries, playback, figureSpec, focusTurn, turnCount, controls }) => {
  const { model, measured, measurer } = useMeasuredPages(entries);

  // Where the tutor is: the page of the newest thing on the board.
  const livePage = useMemo(() => {
    for (let i = playback.shown - 1; i >= 0; i -= 1) if (model.pageOf[i] >= 0) return model.pageOf[i];
    return 0;
  }, [model, playback.shown]);
  // Only pages with something already drawn on them; figure pages can come before writing that is still queued.
  const openPages = useMemo(() => {
    const open = new Set<number>();
    for (let i = 0; i < playback.shown; i += 1) if (model.pageOf[i] >= 0) open.add(model.pageOf[i]);
    return Array.from(open).sort((a, b) => a - b);
  }, [model, playback.shown]);

  // Browsing earlier pages lasts until the next tutor turn.
  const [manual, setManual] = useState<{ page: number; turnCount: number } | null>(null);
  const focusPage = useMemo(() => {
    if (focusTurn === null) return null;
    const i = entries.findIndex((e, k) => e.turn === focusTurn && model.pageOf[k] >= 0);
    return i < 0 ? null : model.pageOf[i];
  }, [entries, focusTurn, model]);
  const browsing = manual && manual.turnCount === turnCount ? manual.page : focusPage;
  const wanted = browsing ?? livePage;
  const page = openPages.includes(wanted) ? wanted : livePage;
  const position = Math.max(0, openPages.indexOf(page));
  const goTo = (delta: number) => {
    const next = openPages[position + delta];
    if (next === undefined) return;
    setReplay(null);
    setManual({ page: next, turnCount });
  };

  // Replay: draw this page again from the start.
  const [replay, setReplay] = useState<{ page: number; order: number[]; step: number } | null>(null);
  useEffect(() => {
    if (!replay) return;
    const current = replay.order[replay.step];
    const timer = window.setTimeout(
      () => setReplay((r) => (r && r.step + 1 < r.order.length ? { ...r, step: r.step + 1 } : null)),
      current === undefined ? 0 : drawTime(entries[current].item) + 140,
    );
    return () => window.clearTimeout(timer);
  }, [replay, entries]);
  const startReplay = () => {
    const order = entries.map((_, i) => i).filter((i) => i < playback.shown && model.pageOf[i] === page);
    if (order.length) setReplay({ page, order, step: 0 });
  };
  const replaying = replay && replay.page === page ? replay : null;

  const visible = (index: number) => {
    const upTo = replaying ? (replaying.order[replaying.step] ?? -1) : playback.shown - 1;
    const erased = model.erasedBy.get(index);
    return index <= upTo && !(erased !== undefined && erased <= upTo);
  };
  const drawing = replaying
    ? { index: replaying.order[replaying.step], ms: drawTime(entries[replaying.order[replaying.step]].item) }
    : playback.drawing;
  const msOf = (index: number) => (drawing?.index === index && !prefersReducedMotion() ? drawing.ms : undefined);

  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setExpanded(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  // Fit the page to the space available. On narrow screens the drawing sits above the writing and the page scrolls.
  const stage = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const read = () => setSpace((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const tall = space.w > 0 && space.w < NARROW;

  const figure = model.pages[page]?.figure;
  const round = 'rounded-full p-1.5 hover:bg-white/10 disabled:opacity-30';
  const toolbar = (
    <div className="flex items-center gap-0.5 text-xs text-[#c3cbdb]">
      {openPages.length > 1 && (
        <>
          <button onClick={() => goTo(-1)} disabled={position === 0} className={round} aria-label="Previous board page"><ChevronLeft className="h-4 w-4" /></button>
          <span className="whitespace-nowrap tabular-nums" aria-live="polite"><span className="sr-only sm:not-sr-only">Page </span>{position + 1} of {openPages.length}</span>
          <button onClick={() => goTo(1)} disabled={position >= openPages.length - 1} className={round} aria-label="Next board page"><ChevronRight className="h-4 w-4" /></button>
        </>
      )}
      {!figure && <button onClick={startReplay} className={round} aria-label="Draw this page again" title="Draw this page again"><RotateCcw className="h-3.5 w-3.5" /></button>}
      <button onClick={() => setExpanded((v) => !v)} className={round} aria-label={expanded ? 'Close full screen board' : 'Open board full screen'} title={expanded ? 'Close full screen' : 'Full screen'}>
        {expanded ? <X className="h-4 w-4" /> : <Maximize2 className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
  const spoken = entries.map((e, i) => ({ i, text: describe(e.item) })).filter(({ i, text }) => text && model.pageOf[i] === page && visible(i));

  return (
    <div
      className={expanded ? 'on-dark fixed inset-0 z-50 flex flex-col bg-board-900 text-[#f5efe4]' : 'relative flex h-full min-h-0 flex-col'}
      role="group" aria-label="What the tutor has drawn"
    >
      {measurer}
      <ul className="sr-only">{spoken.map(({ i, text }) => <li key={i}>{text}</li>)}</ul>

      <div ref={stage} className={`board-scroll relative min-h-0 flex-1 ${tall || figure ? 'overflow-y-auto overflow-x-hidden' : 'overflow-hidden'}`}>
        {figure && visible(figure.index) ? (
          <div
            key={page} className="anim-fade-in mx-auto flex min-h-full w-full flex-col justify-center px-2 py-2"
            // Visuals are about 16:9 plus their title and controls; narrow the card so all of it fits in view.
            style={{ maxWidth: tall ? undefined : Math.min(860, Math.max(440, (space.h - 185) * 1.78 + 60)) }}
          >
            <VisualizationCard spec={figureSpec(figure.turn, figure.item.viz)} />
          </div>
        ) : space.w > 0 && (
          <PageCanvas key={page} model={model} page={page} space={space} tall={tall} measured={measured} visible={visible} msOf={msOf} drawingIndex={drawing?.index ?? -1} stage={stage} />
        )}
      </div>

      {browsing !== null && page !== livePage && (
        <button
          onClick={() => { setReplay(null); setManual({ page: livePage, turnCount }); }}
          className="absolute bottom-2 left-1/2 z-10 -translate-x-1/2 rounded-full border border-white/20 bg-board-950/90 px-3 py-1 text-xs font-semibold text-mark-300 shadow-lg hover:bg-board-800"
        >
          Back to the tutor
        </button>
      )}
      {expanded ? <div className="absolute right-3 top-3 z-10 rounded-full bg-board-950/80 px-1">{toolbar}</div> : controls && createPortal(toolbar, controls)}
    </div>
  );
};

interface PageCanvasProps {
  model: BoardModel;
  page: number;
  space: { w: number; h: number };
  tall: boolean;
  measured: (index: number) => Measured;
  visible: (index: number) => boolean;
  /** Live lessons only: what is being drawn right now, for how long, and the element that scrolls to follow it. */
  msOf?: (index: number) => number | undefined;
  drawingIndex?: number;
  stage?: React.RefObject<HTMLDivElement | null>;
}

const NOT_DRAWING = () => undefined;

/** One page: a writing layer and a sketch layer, each in its own coordinates, scaled together. */
export const PageCanvas: React.FC<PageCanvasProps> = ({ model, page: pageIndex, space, tall, measured, visible, msOf = NOT_DRAWING, drawingIndex = -1, stage }) => {
  const page = model.pages[pageIndex];
  const drawings = useMemo(() => new Map<number, Drawing>(composeSketch(page.sketch).map((d) => [d.index, d])), [page.sketch]);
  const hasSketch = page.sketch.some(({ index }) => visible(index));

  const firstColumnHeight = Math.max(0, ...page.writing.filter((w) => w.column === 0).map((w) => w.y + w.h));
  const place = (w: PlacedWriting): Box => ({
    x: tall || w.column === 0 ? 0 : SKETCH.x - COLUMN.x,
    y: tall && w.column === 1 ? firstColumnHeight + 24 + w.y : w.y,
    w: w.w, h: w.h,
  });

  // On a phone the whole drawing should be in view at once, so it shrinks (a little) to the height there is.
  const width = tall ? COLUMN.width + TALL_MARGIN * 2 : PAGE_W;
  const sketchFit = tall ? Math.min(1, Math.max(0.6, (space.h * width) / space.w / TALL_SKETCH)) : 1;
  // Top-left of each layer on the page.
  const sketchAt = tall ? { x: TALL_MARGIN + 5 + (SKETCH.size * (1 - sketchFit)) / 2, y: 60 * sketchFit } : { x: SKETCH.x, y: SKETCH.y };
  const writingAt = tall ? { x: TALL_MARGIN, y: hasSketch ? TALL_SKETCH * sketchFit + 20 : 40 } : { x: COLUMN.x, y: COLUMN.top };
  const writtenHeight = Math.max(0, ...page.writing.filter((w) => visible(w.index)).map((w) => place(w).y + w.h));
  const height = tall ? writingAt.y + writtenHeight + 130 : PAGE_H;
  const scale = tall ? space.w / width : Math.min(space.w / PAGE_W, space.h / PAGE_H);

  // On a scrolling page, keep what is being drawn in view.
  useEffect(() => {
    const el = stage?.current;
    if (!tall || !el || drawingIndex < 0) return;
    const written = page.writing.find((w) => w.index === drawingIndex) ?? page.writing.find((w) => page.marks.some((m) => m.index === drawingIndex && m.target === w.index));
    const top = written ? (writingAt.y + place(written).y) * scale : 0;
    const bottom = written ? top + written.h * scale : TALL_SKETCH * sketchFit * scale;
    if (top < el.scrollTop || bottom > el.scrollTop + el.clientHeight - 48) {
      el.scrollTo({ top: written ? Math.max(0, bottom - el.clientHeight + 70) : 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawingIndex, tall]);

  const marks = page.marks.filter((m) => visible(m.index));
  const boxes = new Map(page.writing.map((w) => [w.index, place(w)]));

  return (
    <div className="anim-fade-in relative mx-auto" style={{ width: width * scale, height: height * scale, marginTop: tall ? 0 : Math.max(0, (space.h - height * scale) / 2) }}>
      <div className="absolute left-0 top-0 origin-top-left" style={{ width, height, transform: `scale(${scale})` }}>
        <div className="absolute" style={{ left: writingAt.x, top: writingAt.y }}>
          {page.writing.filter((w) => visible(w.index)).map((w) => {
            const at = place(w);
            return (
              <div key={w.index} className="absolute" style={{ left: at.x, top: at.y, width: 'max-content', maxWidth: COLUMN.width }}>
                <Writing item={w.item} fit={measured(w.index).fit} ms={msOf(w.index)} />
              </div>
            );
          })}
          <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width={1} height={1} aria-hidden="true">
            {marks.map((m) => { const box = boxes.get(m.target); return box && <Strokes key={m.index} strokes={composeMark(m.item, box)} ms={msOf(m.index)} />; })}
          </svg>
        </div>
        <svg className="pointer-events-none absolute origin-top-left overflow-visible" style={{ left: sketchAt.x, top: sketchAt.y, transform: `scale(${sketchFit})` }} width={SKETCH.size} height={SKETCH.size} aria-hidden="true">
          {page.sketch.filter(({ index }) => visible(index)).map(({ index }) => <SketchDrawing key={index} drawing={drawings.get(index)!} ms={msOf(index)} />)}
          {marks.map((m) => { const d = drawings.get(m.target); return d && <Strokes key={m.index} strokes={composeMark(m.item, d.box, true)} ms={msOf(m.index)} />; })}
        </svg>
      </div>
    </div>
  );
};

export default Board;
