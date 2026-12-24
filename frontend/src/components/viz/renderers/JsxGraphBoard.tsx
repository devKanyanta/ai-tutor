import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { JsxConfig, JsxCoord, JsxElement, RendererProps } from '../types';
import { fill, stroke } from '../palette';
import { compileExpression } from '../expr';

/**
 * Interactive mathematics on a JSXGraph board: draggable points, polygons with live angles,
 * function graphs whose parameters come from sliders, circles, vectors and labels.
 * The spec is declarative data; expressions are compiled by our whitelisted parser (expr.ts),
 * never evaluated as JavaScript.
 */

type JXGModule = typeof import('jsxgraph');

let jsxReady: Promise<JXGModule> | null = null;
const loadJsx = () => {
  if (!jsxReady) {
    // The package does not export its stylesheet; the few rules boards need (.jxgbox etc.)
    // live in src/index.css instead.
    jsxReady = import('jsxgraph').then((m) => (m as { default?: JXGModule }).default ?? (m as unknown as JXGModule));
  }
  return jsxReady;
};

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

const JsxGraphBoard: React.FC<RendererProps> = ({ spec, stepIndex, expanded }) => {
  const config = spec.config as JsxConfig;
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const objectsRef = useRef<Map<string, any>>(new Map());
  const boardRef = useRef<any>(null);

  const bounds = useMemo<[number, number, number, number]>(() => {
    const b = config.bounds;
    const xmin = num(b?.[0], -5), xmax = num(b?.[1], 5), ymin = num(b?.[2], -5), ymax = num(b?.[3], 5);
    return xmin < xmax && ymin < ymax ? [xmin, xmax, ymin, ymax] : [-5, 5, -5, 5];
  }, [config.bounds]);

  useEffect(() => {
    let cancelled = false;
    let board: any = null;
    let JXGRef: any = null;
    setFailed(false);
    setLoading(true);

    loadJsx()
      .then((JXG: any) => {
        if (cancelled || !host.current) return;
        JXGRef = JXG;
        const [xmin, xmax, ymin, ymax] = bounds;
        board = JXG.JSXGraph.initBoard(host.current, {
          boundingbox: [xmin, ymax, xmax, ymin],
          axis: config.axes !== false,
          grid: config.grid !== false,
          showCopyright: false,
          showNavigation: false,
          pan: { enabled: false },
          zoom: { enabled: false },
          keepAspectRatio: false,
        });
        boardRef.current = board;
        const objects = objectsRef.current;
        objects.clear();

        const point = (c: JsxCoord | undefined): any => {
          if (typeof c === 'string') return objects.get(c) ?? null;
          if (Array.isArray(c) && c.length >= 2) return [num(c[0], 0), num(c[1], 0)];
          return null;
        };

        const sliders: [string, any][] = [];
        const sliderValues = (): Record<string, number> =>
          Object.fromEntries(sliders.map(([id, s]) => [id, s.Value()]));

        // Sliders sit in a column at the top-left of the board.
        let sliderRow = 0;
        const dx = xmax - xmin, dy = ymax - ymin;

        const elements: JsxElement[] = Array.isArray(config.elements) ? config.elements : [];
        for (const el of elements) {
          if (!el || typeof el !== 'object') continue;
          const colors = {
            strokeColor: stroke(el.color), fillColor: fill(el.color),
          };
          try {
            let obj: any = null;
            switch (el.type) {
              case 'point':
                obj = board.create('point', [num(el.x, 0), num(el.y, 0)], {
                  name: el.label || el.id || '',
                  size: 3,
                  fixed: !el.draggable,
                  showInfobox: !!el.draggable,
                  ...colors,
                  fillColor: el.draggable ? fill('amber') : colors.fillColor,
                });
                break;
              case 'line':
              case 'segment': {
                const a = point(el.from), b = point(el.to);
                if (a == null || b == null) break;
                obj = board.create('line', [a, b], {
                  straightFirst: el.type === 'line', straightLast: el.type === 'line',
                  strokeWidth: 2, ...colors,
                });
                break;
              }
              case 'vector': {
                const a = point(el.from), b = point(el.to);
                if (a == null || b == null) break;
                obj = board.create('arrow', [a, b], { strokeWidth: 2, ...colors });
                break;
              }
              case 'circle': {
                const c = point(el.center);
                if (c == null) break;
                obj = board.create('circle', [c, Math.abs(num(el.radius, 1)) || 1], {
                  strokeWidth: 2, fillOpacity: 0.08, ...colors,
                });
                break;
              }
              case 'polygon': {
                const pts = (el.points ?? []).map(point).filter((p: unknown) => p != null);
                if (pts.length < 3) break;
                obj = board.create('polygon', pts, {
                  borders: { strokeColor: stroke(el.color), strokeWidth: 2 },
                  fillColor: fill(el.color), fillOpacity: 0.15,
                });
                break;
              }
              case 'angle': {
                const pts = (el.points ?? []).map(point).filter((p: any) => p != null && !Array.isArray(p));
                if (pts.length !== 3) break;
                obj = board.create('angle', pts as [any, any, any], {
                  radius: Math.min(dx, dy) * 0.12,
                  name: () => '', label: { visible: true },
                  ...colors, fillOpacity: 0.25,
                });
                break;
              }
              case 'functiongraph': {
                const compiled = compileExpression(el.expression ?? '');
                if (!compiled) break;
                const fn = (x: number) => compiled({ x, ...sliderValues() });
                // Same as JSXGraph's 'functiongraph', which gives x as text and compiles it with eval; the site forbids eval.
                obj = board.create('curve', [(x: number) => x, fn, xmin, xmax], {
                  curveType: 'functiongraph', strokeWidth: 2.5, strokeColor: colors.strokeColor, fillColor: 'none',
                });
                break;
              }
              case 'slider': {
                if (!el.id) break;
                const row = sliderRow++;
                const y = ymax - dy * (0.08 + row * 0.1);
                const lo = num(el.min, 0), hi = num(el.max, 10);
                const start = Math.min(Math.max(num(el.value, (lo + hi) / 2), lo), Math.max(lo, hi));
                obj = board.create('slider', [
                  [xmin + dx * 0.06, y], [xmin + dx * 0.3, y],
                  [lo, start, Math.max(lo + 1e-9, hi)],
                ], { name: el.label || el.id, strokeColor: stroke('amber'), fillColor: fill('amber') });
                sliders.push([el.id, obj]);
                break;
              }
              case 'text':
                obj = board.create('text', [num(el.x, 0), num(el.y, 0), String(el.text || el.label || '')], {
                  fontSize: 14, strokeColor: stroke(el.color ?? 'navy'), fixed: true,
                });
                break;
            }
            if (obj && el.id) objects.set(el.id, obj);
          } catch (err) {
            console.warn('Skipped jsxgraph element:', el.type, err);
          }
        }
        // Redraw function graphs when any slider moves.
        for (const [, slider] of sliders) slider.on('drag', () => board.update());
        setLoading(false);
      })
      .catch((err) => {
        console.error('JSXGraph failed to load:', err);
        if (!cancelled) { setFailed(true); setLoading(false); }
      });

    return () => {
      cancelled = true;
      objectsRef.current.clear();
      boardRef.current = null;
      if (board && JXGRef) {
        try { JXGRef.JSXGraph.freeBoard(board); } catch { /* already gone */ }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, bounds]);

  // Step highlighting: fade elements that are not part of the active step.
  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const step = stepIndex >= 0 ? spec.steps?.[stepIndex] : null;
    const keep = step && step.highlight.length > 0 ? new Set(step.highlight) : null;
    for (const [id, obj] of objectsRef.current) {
      const faded = !!keep && !keep.has(id);
      try { obj.setAttribute({ strokeOpacity: faded ? 0.15 : 1, fillOpacity: faded ? 0.05 : undefined }); } catch { /* not styleable */ }
    }
    try { board.update(); } catch { /* board gone */ }
  }, [stepIndex, spec.steps, loading]);

  const [xmin, xmax, ymin, ymax] = bounds;
  const ratio = Math.min(1.1, Math.max(0.45, (ymax - ymin) / (xmax - xmin)));

  if (failed) {
    return <p role="note" className="rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-600">The interactive graph couldn’t be loaded.</p>;
  }
  return (
    <div className="relative">
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-ink-500" role="status">
          <Loader2 className="h-4 w-4 animate-spin" /> Preparing the graph…
        </div>
      )}
      <div
        ref={host}
        className="mx-auto w-full overflow-hidden rounded-lg border border-ink-100 bg-white"
        style={{ aspectRatio: `${1 / ratio}`, maxWidth: expanded ? undefined : 620, maxHeight: expanded ? '60dvh' : 440, touchAction: 'none' }}
        aria-label={spec.title || 'Interactive graph'}
      />
      <p className="mt-2 text-xs text-ink-400">Drag the amber points and sliders to explore.</p>
    </div>
  );
};

export default JsxGraphBoard;
