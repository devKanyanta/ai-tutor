import katex from 'katex';
import 'katex/contrib/mhchem';   // chemistry: \ce{2H2 + O2 -> 2H2O}
import { ICON_PATHS } from './iconPaths';
import type { BoardItem, ChalkColor, DrawItem, Point } from './types';

/**
 * Defensive re-validation of board items on the client. The backend already validates each one, but they
 * also arrive from history and over the wire, so anything malformed is skipped instead of crashing the board.
 */
const COLORS: ChalkColor[] = ['white', 'yellow', 'orange', 'blue', 'green', 'red', 'pink'];
const SHAPES: DrawItem['shape'][] = ['line', 'arrow', 'curve', 'polygon', 'rect', 'circle', 'ellipse', 'text'];
const MARKS = ['underline', 'circle', 'box', 'cross', 'arrow'] as const;

const str = (v: unknown, limit: number): string => (typeof v === 'string' ? v.slice(0, limit) : '');
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const coord = (v: unknown): number | undefined => (finite(v) ? Math.min(100, Math.max(0, v)) : undefined);
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback);

const pairs = (v: unknown, limit: number): Point[] =>
  (Array.isArray(v) ? v.slice(0, limit) : []).flatMap((p) => (Array.isArray(p) && finite(p[0]) && finite(p[1]) ? [[p[0], p[1]] as Point] : []));

/** Maths as HTML, or null when it is not valid LaTeX. `trust: false` keeps links and raw HTML out. */
export function mathHtml(latex: string): string | null {
  try {
    return katex.renderToString(latex, { throwOnError: true, trust: false, strict: 'ignore', maxExpand: 200, maxSize: 20, displayMode: true });
  } catch {
    return null;
  }
}

export function validateBoardItem(data: unknown): BoardItem | null {
  if (!data || typeof data !== 'object') return null;
  const o = data as Record<string, unknown>;
  const id = str(o.id, 60);
  if (!id) return null;
  const base = { id, ...(finite(o.at) && o.at >= 0 ? { at: o.at } : {}) };
  const color = oneOf(o.color, COLORS, 'white');
  const label = str(o.label, 60);

  switch (o.op) {
    case 'write': {
      const text = str(o.text, 140).trim();
      return text ? { ...base, op: 'write', text, style: oneOf(o.style, ['title', 'note', 'bullet'] as const, 'note'), color } : null;
    }
    case 'math': {
      const latex = str(o.latex, 300).trim();
      return latex && mathHtml(latex) !== null ? { ...base, op: 'math', latex, color } : null;
    }
    case 'draw': {
      if (!SHAPES.includes(o.shape as DrawItem['shape'])) return null;
      const shape = o.shape as DrawItem['shape'];
      const common = { ...base, op: 'draw' as const, shape, label, color, fill: o.fill === true, dashed: o.dashed === true };
      if (shape === 'line' || shape === 'arrow' || shape === 'curve' || shape === 'polygon') {
        const points = pairs(o.points, 40).map(([x, y]) => [coord(x)!, coord(y)!] as Point);
        return points.length >= (shape === 'polygon' ? 3 : 2) ? { ...common, points } : null;
      }
      const x = coord(o.x), y = coord(o.y);
      if (x === undefined || y === undefined || (shape === 'text' && !label)) return null;
      if (shape === 'text') return { ...common, x, y };
      return { ...common, x, y, w: Math.max(3, coord(o.w) ?? 16), h: Math.max(3, coord(o.h) ?? 16) };
    }
    case 'icon': {
      const name = str(o.name, 40), x = coord(o.x), y = coord(o.y);
      if (!Object.hasOwn(ICON_PATHS, name) || x === undefined || y === undefined) return null;
      return { ...base, op: 'icon', name, x, y, size: Math.min(45, Math.max(8, coord(o.size) ?? 16)), label, color };
    }
    case 'plot': {
      const exprs = (Array.isArray(o.exprs) ? o.exprs : []).filter((e): e is string => typeof e === 'string' && !!e.trim()).slice(0, 3);
      const r = Array.isArray(o.range) ? o.range : [];
      if (!exprs.length || r.length !== 4 || !r.every(finite) || r[0] >= r[1] || r[2] >= r[3]) return null;
      return { ...base, op: 'plot', exprs, range: r as [number, number, number, number], points: pairs(o.points, 8), label, color };
    }
    case 'mark': {
      const target = str(o.target, 60);
      return target ? { ...base, op: 'mark', target, kind: oneOf(o.kind, MARKS, 'circle'), color } : null;
    }
    case 'erase': {
      const target = str(o.target, 60);
      return target ? { ...base, op: 'erase', target } : null;
    }
    case 'page':
      return { ...base, op: 'page' };
    case 'figure':
      return Number.isInteger(o.viz) && (o.viz as number) >= 0 ? { ...base, op: 'figure', viz: o.viz as number, title: str(o.title, 120) } : null;
    default:
      return null;
  }
}

export const validateBoard = (data: unknown): BoardItem[] =>
  (Array.isArray(data) ? data : []).map(validateBoardItem).filter((i): i is BoardItem => i !== null);
