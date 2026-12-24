import { describe, expect, it } from 'vitest';
import { joinTurnContent } from '../viz/validate';
import { toEntries } from './entries';
import { boxAround, distanceTo, labelSize, overlap, placeLabel, tickStep, trimToEdges, wrapLabel } from './geometry';
import { buildPages, COLUMN, type Entry } from './pages';
import { composeMark, composeSketch, prettyExpression } from './sketch';
import { mathHtml, validateBoard, validateBoardItem } from './validate';
import { segmentAt, toSegments, toSpokenSegments } from './words';
import type { BoardItem, SketchItem } from './types';

const item = (raw: Record<string, unknown>): BoardItem => {
  const v = validateBoardItem(raw);
  if (!v) throw new Error(`invalid ${JSON.stringify(raw)}`);
  return v;
};
const note = (id: string, text = 'note') => item({ op: 'write', id, text });
const title = (id: string) => item({ op: 'write', id, text: 'Title', style: 'title' });
const sun = (id: string, x = 20, y = 20) => item({ op: 'icon', id, name: 'sun', x, y, label: 'Sun' });
const entries = (...items: BoardItem[]): Entry[] => items.map((i) => ({ item: i, turn: 0, live: true }));
const size = (h: number) => () => ({ w: 300, h });

describe('validateBoardItem', () => {
  it('accepts good items and refuses unsafe or incomplete ones', () => {
    expect(validateBoardItem({ op: 'math', id: 'm', latex: '\\frac{1}{2}' })).not.toBeNull();
    expect(validateBoardItem({ op: 'math', id: 'm', latex: '\\ce{2H2 + O2 -> 2H2O}' })).not.toBeNull();
    for (const bad of [
      null, {}, { op: 'write', text: 'no id' }, { op: 'math', id: 'm', latex: '\\badcommand{x}' },
      { op: 'icon', id: 'i', name: 'constructor', x: 1, y: 1 }, { op: 'icon', id: 'i', name: 'sun', x: NaN, y: 1 },
      { op: 'draw', id: 'd', shape: 'script', x: 1, y: 1 }, { op: 'plot', id: 'p', exprs: ['x'], range: [1, 0, 0, 1] },
      { op: 'figure', id: 'f', viz: -1 },
    ]) expect(validateBoardItem(bad)).toBeNull();
    expect(validateBoard([{ op: 'page', id: 'p' }, 'junk', null])).toHaveLength(1);
    expect(validateBoard('junk')).toEqual([]);
  });

  it('never lets LaTeX produce links or raw HTML', () => {
    for (const latex of ['\\href{javascript:alert(1)}{x}', '\\url{https://example.com}', '\\includegraphics{x.png}', '\\htmlData{a=b}{x}', '\\text{<img src=x onerror=alert(1)>}']) {
      expect(mathHtml(latex) ?? '').not.toMatch(/<a[ >]|<img|href=|data-a/);
    }
    expect(mathHtml('x^2')).toContain('katex');
  });
});

describe('buildPages', () => {
  it('stacks writing, then uses the right column, then a new page', () => {
    const { pages } = buildPages(entries(...Array.from({ length: 9 }, (_, i) => note(`n${i}`))), size(200));
    expect(pages.map((p) => p.writing.map((w) => w.column))).toEqual([[0, 0, 0, 1, 1, 1], [0, 0, 0]]);
    for (const p of pages) for (const w of p.writing) expect(w.y + w.h).toBeLessThanOrEqual(COLUMN.height);
  });

  it('keeps a drawing beside its writing and never writes over it', () => {
    const { pages, pageOf } = buildPages(entries(sun('s'), ...Array.from({ length: 5 }, (_, i) => note(`n${i}`)), sun('s2', 60)), size(200));
    expect(pages[0].writing.every((w) => w.column === 0)).toBe(true);
    expect(pageOf[6]).toBe(0);   // adding to the drawing goes back to its page
  });

  it('does not strand a title at the bottom of a page', () => {
    const { pages } = buildPages(entries(sun('s'), note('a'), note('b'), note('c'), title('t'), note('d')), (i) => ({ w: 300, h: i === 4 ? 60 : 190 }));
    expect(pages[1].writing.map((w) => w.item.id)).toEqual(['t', 'd']);
  });

  it('never moves what is already there when more is added', () => {
    const all = entries(title('t'), note('a'), sun('s'), note('b'), item({ op: 'page', id: 'p' }), note('c'));
    const full = buildPages(all, size(90));
    for (let n = 1; n < all.length; n += 1) {
      const part = buildPages(all.slice(0, n), size(90));
      expect(part.pages[0].writing).toEqual(full.pages[0].writing.slice(0, part.pages[0].writing.length));
    }
  });

  it('turns back to the page a mark points at, and erases marks with their target', () => {
    const model = buildPages(entries(note('a'), item({ op: 'page', id: 'p' }), note('b'), item({ op: 'mark', id: 'k', target: 'a' }), item({ op: 'erase', id: 'x', target: 'a' }), item({ op: 'mark', id: 'k2', target: 'gone' })), size(90));
    expect(model.pageOf).toEqual([0, -1, 1, 0, 0, -1]);
    expect([...model.erasedBy]).toEqual([[0, 4], [3, 4]]);
  });

  it('gives an interactive visual its own page and carries on where it was', () => {
    const { pages, pageOf } = buildPages(entries(note('a'), item({ op: 'figure', id: 'f', viz: 0 }), note('b')), size(90));
    expect(pageOf).toEqual([0, 1, 0]);
    expect(pages[1].figure?.item.viz).toBe(0);
  });
});

describe('sketch geometry', () => {
  it('pulls arrows back to the edges of what they join', () => {
    const [start, end] = trimToEdges([[50, 50], [250, 50]], [boxAround(50, 50, 60, 60), boxAround(250, 50, 60, 60)]);
    expect(start).toEqual([80, 50]);
    expect(end).toEqual([220, 50]);
    expect(trimToEdges([[50, 50], [70, 50]], [boxAround(50, 50, 30, 30)])).toEqual([[50, 50], [70, 50]]);
  });

  it('places labels where they do not collide', () => {
    const blocked = boxAround(100, 100, 80, 30);
    const box = placeLabel({ w: 60, h: 20 }, [[100, 100], [100, 200]], [blocked], { x: 0, y: 0, w: 400, h: 400 });
    expect(overlap(box, blocked)).toBe(0);
    expect(wrapLabel('carbon dioxide gas', 9)).toEqual(['carbon', 'dioxide', 'gas']);
  });

  it('keeps opposite arrow labels apart', () => {
    const drawn = composeSketch([
      { op: 'draw', id: 'a', shape: 'arrow', points: [[25, 48], [75, 48]], label: 'Request' },
      { op: 'draw', id: 'b', shape: 'arrow', points: [[75, 52], [25, 52]], label: 'Response' },
    ].map((raw, index) => ({ index, item: item(raw) as SketchItem })));
    expect(Math.abs(drawn[0].labels[0].top - drawn[1].labels[0].top)).toBeGreaterThan(30);
  });

  it('draws the same thing the same way every time, and only finite paths', () => {
    const all = [
      sun('s'), item({ op: 'draw', id: 'r', shape: 'rect', x: 50, y: 50, w: 90, h: 80, label: 'cell', fill: true }),
      item({ op: 'draw', id: 'c', shape: 'curve', points: [[1, 1], [50, 9], [99, 1]] }),
      item({ op: 'draw', id: 'p', shape: 'polygon', points: [[1, 1], [50, 9], [99, 1]] }),
    ].map((i, index) => ({ index, item: i as SketchItem }));
    expect(composeSketch(all)).toEqual(composeSketch(all));
    const plot = composeSketch([{ index: 0, item: item({ op: 'plot', id: 'g', exprs: ['1/x', 'tan(x)', 'x^2'], range: [-5, 5, -5, 5], points: [[1, 1]] }) as SketchItem }]);
    for (const d of [...composeSketch(all), ...plot]) for (const s of d.strokes) expect(s.d).not.toMatch(/NaN|Infinity|undefined/);
    for (const kind of ['underline', 'circle', 'box', 'cross', 'arrow']) {
      expect(composeMark(item({ op: 'mark', id: 'k', target: 's', kind }) as never, boxAround(50, 50, 20, 20)).length).toBeGreaterThan(0);
    }
  });

  it('finds room for every label in a crowded sketch', () => {
    // From a real lesson, where "water from soil" and "CO2 enters stomata" ran into each other.
    const drawn = composeSketch([
      { op: 'icon', id: 'i3', name: 'tree-pine', x: 50, y: 70, size: 15, label: 'Roots absorb water' },
      { op: 'draw', id: 'w', shape: 'arrow', points: [[50, 60], [50, 30]], label: 'water from soil' },
      { op: 'icon', id: 'leaf', name: 'leaf', x: 25, y: 30, size: 15, label: 'Leaf pores (stomata)' },
      { op: 'draw', id: 'c', shape: 'arrow', points: [[15, 30], [25, 30]], label: 'CO2 enters stomata' },
    ].map((raw, index) => ({ index, item: item(raw) as SketchItem })));
    const boxes = drawn.flatMap((d) => d.labels.map((l) => { const { w, h } = labelSize(l.lines, l.font); return { x: l.cx - w / 2, y: l.top, w, h }; }));
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBe(0)));
  });

  it('never puts the name of one point next to another', () => {
    const graphs: [string, number[], number[][]][] = [
      ['x^2-5*x+6', [-1, 6, -2, 8], [[2, 0], [3, 0]]], ['x^2-5*x+6', [0, 5, -1, 6], [[2, 0], [3, 0], [2.5, -0.25]]],
      ['x^2-1', [-10, 10, -10, 10], [[-1, 0], [1, 0], [0, -1]]], ['sin(x)', [-7, 7, -2, 2], [[0, 0], [3.14, 0], [-3.14, 0]]],
    ];
    for (const [expr, range, points] of graphs) {
      const [plot] = composeSketch([{ index: 0, item: item({ op: 'plot', id: 'g', exprs: [expr], range, points }) as SketchItem }]);
      const at = ([x, y]: number[]): [number, number] => [34 + ((x - range[0]) / (range[1] - range[0])) * 612, 34 + ((range[3] - y) / (range[3] - range[2])) * 612];
      for (const p of points) {
        const label = plot.labels.find((l) => l.lines[0] === `(${p[0]}, ${p[1]})`)!;
        const { w, h } = labelSize(label.lines, label.font), box = { x: label.cx - w / 2, y: label.top, w, h };
        for (const other of points) if (other !== p) expect(distanceTo(box, at(p)), `${expr} ${p}`).toBeLessThan(distanceTo(box, at(other)));
      }
    }
  });

  it('labels graphs the way a person would', () => {
    expect(prettyExpression('x^2-5*x+6')).toBe('y = x² - 5x + 6');
    expect(prettyExpression('-2*x')).toBe('y = -2x');
    expect(tickStep(10)).toBe(2);
    expect(tickStep(0.6)).toBeCloseTo(0.1);
  });
});

describe('words beside the board', () => {
  const content = 'First part.\n\nSecond part\nstill second.\n\n[[viz:0]]\n\n```js\na\n\nb\n```';

  it('splits replies into paragraphs and finds the one being drawn', () => {
    const segments = toSegments(content);
    expect(segments.map((s) => s.text)).toEqual(['First part.', 'Second part\nstill second.', '```js\na\n\nb\n```']);
    expect(segmentAt(segments, 0)).toBe(0);
    expect(segmentAt(segments, 12)).toBe(1);
    expect(segmentAt(segments, 9999)).toBe(2);
  });

  it('keeps every word of a spoken transcript', () => {
    const said = 'Hello there. ' + 'This is a sentence about plants. '.repeat(12) + 'And no full stop';
    const parts = toSpokenSegments(said);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.map((p) => p.text).join(' ').replace(/\s+/g, ' ')).toBe(said.trim());
  });
});

describe('board items across messages', () => {
  it('moves offsets and visuals along when turns are joined', () => {
    const fig = item({ op: 'figure', id: 'f', viz: 0, at: 3 });
    const spec = { renderer: 'svg', config: { elements: [] } } as never;
    const joined = joinTurnContent({ content: 'abc', visuals: [spec], board: [note('a')] }, { content: 'def', visuals: [spec], board: [fig], cues: [{ turn: 2, seconds: 1 }] }, ' ');
    expect(joined.board[1]).toMatchObject({ viz: 1, at: 7 });
    expect(joined.cues).toEqual([null, { turn: 2, seconds: 1 }]);
  });

  it('gives visuals saved before the board existed a page of their own', () => {
    const old = toEntries([{ id: '1', role: 'assistant', content: '[[viz:0]]', visuals: [{ renderer: 'svg', title: 'Old', config: { elements: [] } }] }]);
    expect(old.map((e) => e.item.op)).toEqual(['figure']);
    expect(old[0].live).toBe(false);
  });
});
