import type { AudioCue, BoardItem, FigureItem, MarkItem, SketchItem, WritingItem } from './types';

/**
 * Turns the running list of board items into pages. Pure: item heights come in from the caller, which
 * measures them in the DOM. Positions only ever depend on earlier items, so nothing already on the
 * board moves when something new is added.
 */
export const PAGE_W = 1600;
export const PAGE_H = 820;
export const COLUMN = { x: 60, top: 40, width: 720, height: 740 };
export const SKETCH = { x: 860, y: 45, size: 680 };
const GAP = 18;
const TITLE_GAP = 26;
/** A title needs at least this much room under it, or it moves on with what follows. */
const TITLE_FOLLOW = 150;

/** One item in the order the tutor produced it, across the whole lesson. */
export interface Entry {
  item: BoardItem;
  /** Index of the tutor turn it belongs to. */
  turn: number;
  /** Arrived during this visit, so it is drawn with animation; history simply appears. */
  live: boolean;
  /** Voice lessons: when to draw it. */
  cue?: AudioCue;
}

export interface Size { w: number; h: number }
export interface PlacedWriting { index: number; item: WritingItem; column: 0 | 1; y: number; w: number; h: number }

export interface BoardPage {
  writing: PlacedWriting[];
  sketch: { index: number; item: SketchItem }[];
  marks: { index: number; item: MarkItem; target: number }[];
  figure?: { index: number; item: FigureItem; turn: number };
}

export interface BoardModel {
  pages: BoardPage[];
  /** Page each entry shows on (a mark shows on its target's page). -1 when there is nothing to show. */
  pageOf: number[];
  /** Entry index -> index of the erase entry that removes it. */
  erasedBy: Map<number, number>;
}

const emptyPage = (): BoardPage => ({ writing: [], sketch: [], marks: [] });
const isEmpty = (p: BoardPage) => !p.writing.length && !p.sketch.length && !p.figure;

export function buildPages(entries: Entry[], sizeOf: (index: number) => Size): BoardModel {
  const pages: BoardPage[] = [emptyPage()];
  const pageOf: number[] = [];
  const erasedBy = new Map<number, number>();
  const latest = new Map<string, number>();   // item id -> newest entry with that id
  let page = 0;                                // where writing goes
  let sketchPage = -1;                         // page holding the current drawing, if any
  let column: 0 | 1 = 0;
  let y = 0;

  const newPage = () => {
    pages.push(emptyPage());
    page = pages.length - 1;
    column = 0;
    y = 0;
  };

  entries.forEach(({ item, turn }, index) => {
    pageOf[index] = page;
    switch (item.op) {
      case 'page':
        if (!isEmpty(pages[page])) newPage();
        sketchPage = -1;
        pageOf[index] = -1;
        return;

      case 'write':
      case 'math': {
        const { w, h } = sizeOf(index);
        const isTitle = item.op === 'write' && item.style === 'title';
        const gap = y === 0 ? 0 : isTitle ? TITLE_GAP : GAP;
        if (y > 0 && y + gap + h + (isTitle ? TITLE_FOLLOW : 0) > COLUMN.height) {
          // The left column is full: carry on in the right one if nothing is drawn there, else on a new page.
          if (column === 0 && !pages[page].sketch.length) { column = 1; y = 0; } else newPage();
        }
        const top = y === 0 ? 0 : y + gap;
        pages[page].writing.push({ index, item, column, y: top, w, h });
        y = top + h;
        pageOf[index] = page;
        break;
      }

      case 'draw':
      case 'icon':
      case 'plot': {
        if (sketchPage < 0) {
          if (column === 1) newPage();   // writing has already taken the sketch area
          sketchPage = page;
        }
        pages[sketchPage].sketch.push({ index, item });
        pageOf[index] = sketchPage;
        break;
      }

      case 'figure': {
        // A page of its own, slotted in at the end; writing carries on where it was.
        const own = isEmpty(pages[page]) ? page : pages.push(emptyPage()) - 1;
        pages[own].figure = { index, item, turn };
        pageOf[index] = own;
        if (own === page) newPage();
        break;
      }

      case 'mark': {
        const target = latest.get(item.target);
        if (target === undefined) { pageOf[index] = -1; return; }
        pages[pageOf[target]].marks.push({ index, item, target });
        pageOf[index] = pageOf[target];
        break;
      }

      case 'erase': {
        const target = latest.get(item.target);
        if (target === undefined) { pageOf[index] = -1; return; }
        erasedBy.set(target, index);
        // Marks around the erased thing go with it.
        pages[pageOf[target]].marks.forEach((m) => { if (m.target === target) erasedBy.set(m.index, index); });
        pageOf[index] = pageOf[target];
        return;
      }
    }
    latest.set(item.id, index);
  });

  if (pages.length > 1 && isEmpty(pages[pages.length - 1])) pages.pop();   // a page that was turned to but never used
  return { pages, pageOf, erasedBy };
}

/** How long an item takes to draw, in milliseconds. */
export function drawTime(item: BoardItem): number {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  switch (item.op) {
    case 'write': return clamp(item.text.length * 38, 350, 2200);
    case 'math': return clamp(item.latex.replace(/\\[a-zA-Z]+/g, 'x').length * 60, 500, 2400);
    case 'draw': return item.shape === 'text' ? 500 : item.label ? 1000 : 750;
    case 'icon': return 1000;
    case 'plot': return 2400;
    case 'mark': return 650;
    case 'figure': return 1200;
    case 'erase': return 350;
    case 'page': return 250;
  }
}
