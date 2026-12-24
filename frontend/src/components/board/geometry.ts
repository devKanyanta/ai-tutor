import type { Point } from './types';

/** Plain geometry for the board: boxes, arrow trimming and label placement. No drawing, no DOM. */
export interface Box { x: number; y: number; w: number; h: number }

export const boxAround = (cx: number, cy: number, w: number, h: number): Box => ({ x: cx - w / 2, y: cy - h / 2, w, h });
export const grow = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, w: b.w + by * 2, h: b.h + by * 2 });
export const contains = (b: Box, [x, y]: Point): boolean => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

export function union(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}

export const boxOfPoints = (points: Point[]): Box => union(points.map(([x, y]) => ({ x, y, w: 0, h: 0 })));

export function overlap(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Where the segment from `inside` (in the box) to `outside` crosses the box edge. */
function exitPoint(b: Box, inside: Point, outside: Point): Point {
  const dx = outside[0] - inside[0], dy = outside[1] - inside[1];
  const tx = dx > 0 ? (b.x + b.w - inside[0]) / dx : dx < 0 ? (b.x - inside[0]) / dx : Infinity;
  const ty = dy > 0 ? (b.y + b.h - inside[1]) / dy : dy < 0 ? (b.y - inside[1]) / dy : Infinity;
  const t = Math.min(tx, ty, 1);
  return [inside[0] + dx * t, inside[1] + dy * t];
}

/**
 * Tutors often aim arrows at the centre of a drawing. Pull each end back to the edge of whatever it
 * lands on, so arrows touch things instead of running through them.
 */
export function trimToEdges(points: Point[], obstacles: Box[]): Point[] {
  if (points.length < 2) return points;
  const out = points.map((p) => [...p] as Point);
  const last = out.length - 1;
  for (const box of obstacles) {
    if (contains(box, out[0]) && !contains(box, out[1])) out[0] = exitPoint(box, out[0], out[1]);
    if (contains(box, out[last]) && !contains(box, out[last - 1])) out[last] = exitPoint(box, out[last], out[last - 1]);
  }
  const length = Math.hypot(out[last][0] - out[0][0], out[last][1] - out[0][1]);
  return length < 30 ? points : out;   // trimmed to nothing: better a crowded arrow than none
}

/** Break a label into at most three lines of roughly `maxChars`. */
export function wrapLabel(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const current = lines[lines.length - 1];
    if (current !== undefined && (current.length + 1 + word.length <= maxChars || lines.length === 3)) lines[lines.length - 1] = `${current} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** Average advance of the handwriting font, as a fraction of the font size. */
const CHAR = 0.43;
export const LINE = 0.92;
export const labelSize = (lines: string[], font: number) => ({
  w: Math.max(...lines.map((l) => l.length), 1) * font * CHAR,
  h: lines.length * font * LINE,
});

/** How far a point is from the nearest edge of a box (0 inside it). */
export const distanceTo = (box: Box, [x, y]: Point): number =>
  Math.hypot(Math.max(box.x - x, 0, x - box.x - box.w), Math.max(box.y - y, 0, y - box.y - box.h));

/**
 * Pick the candidate centre whose label box collides least; the first clean one wins. When the label names a point
 * (`belongsTo`) it must also end up nearest to that point: a label beside the wrong one teaches something false.
 */
export function placeLabel(
  size: { w: number; h: number }, candidates: Point[], obstacles: Box[], bounds: Box,
  belongsTo?: { point: Point; others: Point[] },
): Box {
  let best: Box | null = null, bestCost = Infinity;
  candidates.forEach(([cx, cy], i) => {
    const raw = boxAround(cx, cy, size.w, size.h);
    const box = {
      ...raw,
      x: Math.min(Math.max(raw.x, bounds.x), Math.max(bounds.x, bounds.x + bounds.w - size.w)),
      y: Math.min(Math.max(raw.y, bounds.y), Math.max(bounds.y, bounds.y + bounds.h - size.h)),
    };
    const moved = Math.abs(box.x - raw.x) + Math.abs(box.y - raw.y);
    const own = belongsTo ? distanceTo(box, belongsTo.point) * 1.4 : 0;
    const misleading = belongsTo?.others.some((o) => distanceTo(box, o) < own) ? 1e5 : 0;
    const cost = obstacles.reduce((sum, o) => sum + overlap(box, o), 0) + moved * 4 + i * 0.5 + misleading;
    if (cost < bestCost - 1e-6) { best = box; bestCost = cost; }
  });
  return best ?? boxAround(candidates[0]?.[0] ?? 0, candidates[0]?.[1] ?? 0, size.w, size.h);
}

/** Round tick step for an axis, aiming for about `count` ticks. */
export function tickStep(span: number, count = 6): number {
  const raw = span / count, power = 10 ** Math.floor(Math.log10(raw));
  const scaled = raw / power;
  return (scaled < 1.5 ? 1 : scaled < 3.5 ? 2 : scaled < 7.5 ? 5 : 10) * power;
}
