import { RoughGenerator } from 'roughjs/bin/generator';
import type { Drawable, Options } from 'roughjs/bin/core';
import { compileExpression } from '../viz/expr';
import { ICON_PATHS, type IconNode } from './iconPaths';
import { SKETCH } from './pages';
import {
  boxAround, boxOfPoints, contains, grow, labelSize, placeLabel, tickStep, trimToEdges, union, wrapLabel, type Box,
} from './geometry';
import type { ChalkColor, MarkItem, PlotItem, Point, SketchItem } from './types';

/**
 * Turns sketch items into hand-drawn strokes and labels, in pixels local to the sketch area
 * (0..SKETCH.size on both axes). Wobble is seeded by item id, so a drawing looks the same every time.
 */
export const CHALK: Record<ChalkColor, string> = {
  white: '#f5efe4', yellow: '#ffd166', orange: '#f2a33a', blue: '#8ec5ff', green: '#93dba4', red: '#ff9a8a', pink: '#f2b2dc',
};
export const LABEL_FONT = 38;
const TICK_FONT = 28;
const STROKE = 4;
const U = SKETCH.size / 100;
const BOUNDS: Box = { x: -45, y: -45, w: SKETCH.size + 90, h: SKETCH.size + 125 };

export interface Stroke { d: string; color: string; width: number; fill?: string; dash?: string }
export interface Label { lines: string[]; cx: number; top: number; font: number; color: string }
export interface Drawing {
  index: number;
  strokes: Stroke[];
  labels: Label[];
  icon?: { nodes: IconNode[]; x: number; y: number; scale: number; color: string };
  /** What a mark drawn around this item should surround. */
  box: Box;
}

const generator = new RoughGenerator();

export function seedOf(id: string): number {
  let hash = 7;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return (hash % 2147483646) + 1;   // rough treats 0 as "random"
}

const strokesOf = (drawable: Drawable, color: string, width = STROKE, dash?: string): Stroke[] =>
  generator.toPaths(drawable).map((p) => ({ d: p.d, color, width, dash }));

const options = (id: string, extra: Options = {}): Options => ({ seed: seedOf(id), roughness: 1.3, bowing: 1.2, ...extra });

const px = ([x, y]: Point): Point => [x * U, y * U];

function arrowHead(from: Point, to: Point, id: string, color: string): Stroke[] {
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const wing = (turn: number): Point => [to[0] - 26 * Math.cos(angle + turn), to[1] - 26 * Math.sin(angle + turn)];
  const [a, b] = [wing(0.48), wing(-0.48)];
  return [
    { d: `M${a[0]} ${a[1]} L${to[0]} ${to[1]} L${b[0]} ${b[1]}`, color, width: STROKE },
    ...strokesOf(generator.line(a[0], a[1], to[0], to[1], options(`${id}h`, { roughness: 0.8 })), color, STROKE - 1.5),
  ];
}

const CONNECTORS = ['line', 'arrow', 'curve'];
const isConnector = (item: SketchItem): boolean => item.op === 'draw' && CONNECTORS.includes(item.shape);

/** The solid extent of an item, before labels. */
function bodyBox(item: SketchItem): Box {
  if (item.op === 'plot') return { x: 0, y: 0, w: SKETCH.size, h: SKETCH.size };
  if (item.op === 'icon') return boxAround(item.x * U, item.y * U, item.size * U, item.size * U);
  if (item.points) return boxOfPoints(item.points.map(px));
  if (item.shape === 'text') {
    const size = labelSize(wrapLabel(item.label, 22), LABEL_FONT);
    return boxAround(item.x! * U, item.y! * U, size.w, size.h);
  }
  return boxAround(item.x! * U, item.y! * U, item.w! * U, item.h! * U);
}

export function composeSketch(items: { index: number; item: SketchItem }[]): Drawing[] {
  const bodies = items.map(({ item }) => bodyBox(item));
  // A shape drawn around other things is a container: arrows may cross it and its label goes at the top.
  const container = items.map(({ item }, i) => item.op === 'draw' && !item.points && item.shape !== 'text'
    && items.some((other, j) => j !== i && !isConnector(other.item) && other.item.op !== 'plot'
      && contains(bodies[i], [bodies[j].x + bodies[j].w / 2, bodies[j].y + bodies[j].h / 2]) && bodies[j].w * bodies[j].h < bodies[i].w * bodies[i].h));
  const solid = (i: number) => !isConnector(items[i].item) && !container[i] && items[i].item.op !== 'plot';
  const obstacles = bodies.filter((_, i) => solid(i));
  const labelled: Box[] = [];

  return items.map(({ index, item }, i) => {
    if (item.op === 'plot') return { index, ...composePlot(item) };
    const color = CHALK[item.color];
    const body = bodies[i];
    const drawing: Drawing = { index, strokes: [], labels: [], box: body };

    const addLabel = (maxChars: number, candidates: (size: { w: number; h: number }) => Point[], avoidOwn = false) => {
      const lines = wrapLabel(item.label, maxChars);
      const size = labelSize(lines, LABEL_FONT);
      const own = avoidOwn ? obstacles : obstacles.filter((o) => o !== body);
      const box = placeLabel(size, candidates(size), [...own, ...labelled], BOUNDS);
      labelled.push(box);
      drawing.labels.push({ lines, cx: box.x + box.w / 2, top: box.y, font: LABEL_FONT, color });
      return box;
    };
    const cx = body.x + body.w / 2, cy = body.y + body.h / 2;
    const around = (size: { w: number; h: number }): Point[] => [
      [cx, body.y + body.h + size.h / 2 + 6], [cx, body.y - size.h / 2 - 6],
      [body.x + body.w + size.w / 2 + 12, cy], [body.x - size.w / 2 - 12, cy],
      // Crowded: still under or over it, but pushed to one side.
      ...[0.4, -0.4].flatMap((t) => [[cx + size.w * t, body.y + body.h + size.h / 2 + 6], [cx + size.w * t, body.y - size.h / 2 - 6]] as Point[]),
    ];

    if (item.op === 'icon') {
      const side = item.size * U;
      drawing.icon = { nodes: ICON_PATHS[item.name] ?? [], x: body.x, y: body.y, scale: side / 24, color };
      if (item.label) drawing.box = union([body, addLabel(16, around)]);
      return drawing;
    }

    if (item.shape === 'text') {
      const lines = wrapLabel(item.label, 22);
      drawing.labels.push({ lines, cx, top: body.y, font: LABEL_FONT, color });
      labelled.push(body);
      return drawing;
    }

    const opts = options(item.id);
    const dash = item.dashed ? '16 14' : undefined;
    if (isConnector(item)) {
      const before = bodies.filter((_, j) => j < i && solid(j)).map((b) => grow(b, 8));
      const points = trimToEdges(item.points!.map(px), before);
      const last = points.length - 1;
      drawing.strokes = strokesOf(
        points.length === 2 ? generator.line(...points[0], ...points[1], opts) : generator.curve(points, opts), color, STROKE, dash,
      );
      if (item.shape === 'arrow') drawing.strokes.push(...arrowHead(points[last - 1], points[last], item.id, color));
      drawing.box = boxOfPoints(points);
      if (item.label) {
        const k = Math.floor(last / 2), [a, b] = [points[k], points[k + 1]];
        const mid: Point = last === 1 || last % 2 ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : points[last / 2];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const normal: Point = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
        const up = normal[1] > 0 || (normal[1] === 0 && normal[0] > 0) ? -1 : 1;   // prefer above / right of the line
        addLabel(14, (size) => {
          const off = (Math.abs(normal[0]) * size.w + Math.abs(normal[1]) * size.h) / 2 + 12;
          const slide = (Math.abs(normal[1]) * size.w + Math.abs(normal[0]) * size.h) / 2;   // half the label, measured along the line
          return [0, 0.6, -0.6, 1.1, -1.1].flatMap((t) => [up, -up, up * 1.8, -up * 1.8].map((s) => [
            mid[0] + normal[0] * off * s + ((b[0] - a[0]) / len) * slide * t,
            mid[1] + normal[1] * off * s + ((b[1] - a[1]) / len) * slide * t,
          ] as Point));
        }, true);
      }
      return drawing;
    }

    // Closed shapes
    const { x, y, w, h } = body;
    let outline: string;
    if (item.shape === 'polygon') {
      const points = item.points!.map(px);
      drawing.strokes = strokesOf(generator.polygon(points, opts), color, STROKE, dash);
      outline = `M${points.map((p) => p.join(' ')).join(' L')} Z`;
    } else if (item.shape === 'rect') {
      drawing.strokes = strokesOf(generator.rectangle(x, y, w, h, opts), color, STROKE, dash);
      outline = `M${x} ${y} h${w} v${h} h${-w} Z`;
    } else {
      drawing.strokes = strokesOf(generator.ellipse(cx, cy, w, h, opts), color, STROKE, dash);
      outline = `M${x} ${cy} a${w / 2} ${h / 2} 0 1 0 ${w} 0 a${w / 2} ${h / 2} 0 1 0 ${-w} 0 Z`;
    }
    if (item.fill) drawing.strokes.unshift({ d: outline, color: 'none', width: 0, fill: color });
    if (item.label) {
      const inside = wrapLabel(item.label, Math.max(4, Math.floor((w * (item.shape === 'rect' ? 0.92 : 0.72)) / (LABEL_FONT * 0.43))));
      const size = labelSize(inside, LABEL_FONT);
      const room = item.shape === 'rect' ? 0.94 : item.shape === 'polygon' ? 0.55 : 0.8;
      if (container[i]) addLabel(24, (s) => [[cx, y + s.h / 2 + 8], [cx, y - s.h / 2 - 6], [cx, y + h + s.h / 2 + 6]]);
      else if (size.w <= w * room && size.h <= h * room) {
        drawing.labels.push({ lines: inside, cx, top: cy - size.h / 2, font: LABEL_FONT, color });
        labelled.push(boxAround(cx, cy, size.w, size.h));
      } else drawing.box = union([body, addLabel(18, around)]);
    }
    return drawing;
  });
}

const PLOT_COLORS: ChalkColor[] = ['yellow', 'blue', 'pink'];

/** "x^2-5*x+6" as a person would write it. */
export const prettyExpression = (expr: string): string =>
  `y = ${expr.replace(/\s+/g, '').replace(/\^([0-9])(?![0-9])/g, (_, d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).replace(/(?<=[0-9)a-z⁰-⁹²³¹])\*(?=[a-z(])/g, '').replace(/(?<=.)([+-])/g, ' $1 ').replace(/([(*/^]) ([+-]) /g, '$1$2')}`;

function composePlot(item: PlotItem): Omit<Drawing, 'index'> {
  const [x0, x1, y0, y1] = item.range;
  const pad = 34, side = SKETCH.size - pad * 2;
  const X = (x: number) => pad + ((x - x0) / (x1 - x0)) * side;
  const Y = (y: number) => pad + ((y1 - y) / (y1 - y0)) * side;
  const strokes: Stroke[] = [], labels: Label[] = [];
  const axisX = Math.min(Math.max(0, x0), x1), axisY = Math.min(Math.max(0, y0), y1);
  const text = (value: string, cx: number, cy: number, font = TICK_FONT, color = CHALK.white) =>
    labels.push({ lines: [value], cx, top: cy - (font * 0.92) / 2, font, color });
  const show = (v: number) => String(Number(v.toPrecision(6)));

  const calm = { roughness: 0.7, bowing: 0.4 };
  strokes.push(
    ...strokesOf(generator.line(pad - 12, Y(axisY), pad + side + 18, Y(axisY), options(`${item.id}x`, calm)), CHALK.white, 3),
    ...arrowHead([pad, Y(axisY)], [pad + side + 20, Y(axisY)], `${item.id}ax`, CHALK.white),
    ...strokesOf(generator.line(X(axisX), pad + side + 12, X(axisX), pad - 18, options(`${item.id}y`, calm)), CHALK.white, 3),
    ...arrowHead([X(axisX), pad + side], [X(axisX), pad - 20], `${item.id}ay`, CHALK.white),
  );
  const stepX = tickStep(x1 - x0), stepY = tickStep(y1 - y0);
  let ticks = '';
  for (let v = Math.ceil(x0 / stepX) * stepX; v <= x1 + 1e-9; v += stepX) {
    if (Math.abs(v - axisX) < stepX / 1e3 || X(v) > pad + side - 4) continue;
    ticks += `M${X(v)} ${Y(axisY) - 8} v16 `;
    text(show(v), X(v), Y(axisY) + 26);
  }
  for (let v = Math.ceil(y0 / stepY) * stepY; v <= y1 + 1e-9; v += stepY) {
    if (Math.abs(v - axisY) < stepY / 1e3 || Y(v) < pad + 4) continue;
    ticks += `M${X(axisX) - 8} ${Y(v)} h16 `;
    text(show(v), X(axisX) - 14 - show(v).length * 6.5, Y(v));
  }
  if (ticks) strokes.push({ d: ticks, color: CHALK.white, width: 3 });
  text('x', pad + side + 14, Y(axisY) - 30, 34);
  text('y', X(axisX) + 30, pad - 12, 34);

  const colors = [item.color, ...PLOT_COLORS.filter((c) => c !== item.color)];
  const curves: { expr: string; color: string }[] = [];
  const taken: Box[] = [];   // where labels should not go: along the curves, then on each other
  item.exprs.forEach((expr, i) => {
    const fn = compileExpression(expr);
    if (!fn) return;
    const color = CHALK[colors[i % colors.length]];
    let d = '', pen = false;
    let prev: Point | null = null;
    const samples = 360;
    for (let s = 0; s <= samples; s += 1) {
      const x = x0 + ((x1 - x0) * s) / samples, y = fn({ x });
      const inside = Number.isFinite(y) && y >= y0 && y <= y1;
      const jump = prev !== null && Number.isFinite(y) && Math.abs(y - prev[1]) > (y1 - y0) * 1.5;   // an asymptote, not a slope
      const edge = (out: number, from: Point, to: Point): string => {   // where the curve crosses the top or bottom of the graph
        const limit = out > y1 ? y1 : y0, t = (limit - from[1]) / (to[1] - from[1] || 1);
        return `${X(from[0] + (to[0] - from[0]) * t).toFixed(1)} ${Y(limit).toFixed(1)}`;
      };
      if (inside) {
        if (!pen && prev && !jump) d += `M${edge(prev[1], prev, [x, y])} L`;
        else d += pen && !jump ? 'L' : 'M';
        d += `${X(x).toFixed(1)} ${Y(y).toFixed(1)} `;
        if (s % 3 === 0) taken.push(boxAround(X(x), Y(y), 14, 14));
      } else if (pen && prev && Number.isFinite(y) && !jump) d += `L${edge(y, prev, [x, y])} `;
      pen = inside;
      prev = Number.isFinite(y) ? [x, y] : null;
    }
    if (d) { strokes.push({ d, color, width: 5 }); curves.push({ expr, color }); }
  });

  if (item.points.length) taken.push({ x: 0, y: Y(axisY) - 10, w: SKETCH.size, h: 50 });   // the axis and its numbers
  const plotted = item.points.filter(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
  plotted.forEach(([x, y], i) => {
    strokes.push(...strokesOf(generator.circle(X(x), Y(y), 20, options(`${item.id}p${i}`, { roughness: 0.8 })), CHALK.orange, 5));
    const lines = [`(${show(x)}, ${show(y)})`], size = labelSize(lines, 32);
    const box = placeLabel(size, [
      ...[-38, -72, 66, 100].flatMap((dy) => [1, -1, 0].map((side) => [X(x) + side * (size.w / 2 + 16), Y(y) + dy] as Point)),
    ], taken, BOUNDS, {
      point: [X(x), Y(y)],
      others: plotted.filter(([px, py]) => px !== x || py !== y).map(([px, py]) => [X(px), Y(py)] as Point),
    });
    taken.push(box);
    labels.push({ lines, cx: box.x + box.w / 2, top: box.y, font: 32, color: CHALK.orange });
  });
  // Name the curves underneath the graph.
  const names = curves.map((c, i) => ({ text: i === 0 && item.label && curves.length === 1 ? item.label : prettyExpression(c.expr), color: c.color }));
  names.forEach((n, i) => text(n.text, (SKETCH.size / (names.length + 1)) * (i + 1), SKETCH.size + 22, 36, n.color));

  return { strokes, labels, box: { x: pad, y: pad, w: side, h: side } };
}

/** The strokes of a mark (circle, underline...) around a box, in the box's own coordinate space. */
export function composeMark(item: MarkItem, target: Box, bold = false): Stroke[] {
  const color = CHALK[item.color];
  const { x, y, w, h } = target;
  const opts = options(item.id, { roughness: 1.8, bowing: 1.5 });
  switch (item.kind) {
    case 'underline':
      return strokesOf(generator.line(x - 6, y + h + 4, x + w + 10, y + h + 2, opts), color, 5);
    case 'box':
      return strokesOf(generator.rectangle(x - 16, y - 10, w + 32, h + 20, opts), color, 5);
    case 'cross':
      return bold
        ? [...strokesOf(generator.line(x, y, x + w, y + h, opts), color, 6), ...strokesOf(generator.line(x + w, y, x, y + h, opts), color, 6)]
        : strokesOf(generator.line(x - 10, y + h / 2 + 6, x + w + 12, y + h / 2 - 6, opts), color, 6);
    case 'arrow': {
      const tip: Point = [x + w + 14, y + h / 2], tail: Point = [tip[0] + 95, tip[1] - 34];
      return [...strokesOf(generator.curve([tail, [tip[0] + 45, tip[1] - 30], tip], opts), color, 5), ...arrowHead([tip[0] + 45, tip[1] - 16], tip, item.id, color)];
    }
    default:
      // A ring around something tall, such as a graph, would run off the page: frame it instead.
      if (h > 300) return strokesOf(generator.rectangle(x - 8, y - 6, w + 16, h + 12, opts), color, 5);
      return strokesOf(generator.ellipse(x + w / 2, y + h / 2, w * 1.12 + 44, h * 1.25 + 26, opts), color, 5);
  }
}
