import { useMemo, useState } from 'react';
import type { RendererProps, SvgConfig, SvgElement, VizColor } from '../types';
import { fill, stroke } from '../palette';

/**
 * Declarative labelled diagrams: the spec lists shapes on a 100x60 canvas and this component
 * draws them as responsive SVG. Elements can carry tooltips (tap/hover to see the explanation)
 * and steps can highlight subsets of elements. Only known shapes and attributes are drawn —
 * nothing from the spec is injected as markup.
 */

const VIEW_W = 100;
const VIEW_H = 60;

const dimmed = (el: SvgElement, highlight: Set<string> | null): boolean =>
  !!highlight && highlight.size > 0 && !highlight.has(el.id);

const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

const SvgDiagram: React.FC<RendererProps> = ({ spec, stepIndex, expanded }) => {
  const config = spec.config as SvgConfig;
  const [selected, setSelected] = useState<string | null>(null);

  const elements = useMemo(
    () => (Array.isArray(config.elements) ? config.elements.filter((e) => e && typeof e === 'object' && typeof e.type === 'string') : []),
    [config.elements],
  );

  const highlight = useMemo(() => {
    const step = stepIndex >= 0 ? spec.steps?.[stepIndex] : null;
    return step && step.highlight.length > 0 ? new Set(step.highlight) : null;
  }, [spec.steps, stepIndex]);

  const colorsUsed = useMemo(
    () => Array.from(new Set(elements.filter((e) => e.type === 'arrow').map((e) => e.color ?? 'blue'))),
    [elements],
  );

  const selectedElement = selected ? elements.find((e) => e.id === selected && e.tooltip) : null;

  const renderLabel = (el: SvgElement, x: number, y: number, anchor: 'middle' | 'start' = 'middle') =>
    el.label ? (
      <text x={x} y={y} textAnchor={anchor} fontSize={2.6} fontWeight={600} fill="#131d33" style={{ pointerEvents: 'none' }}>
        {el.label}
      </text>
    ) : null;

  const shape = (el: SvgElement, index: number) => {
    const color = (el.color ?? 'blue') as VizColor;
    const common = {
      fill: el.filled === false ? 'none' : fill(color),
      stroke: stroke(color),
      strokeWidth: 0.4,
      strokeDasharray: el.dashed ? '1.4 1' : undefined,
    };
    const interactive = !!el.tooltip;
    const group = (children: React.ReactNode, labelNode: React.ReactNode = null) => (
      <g
        key={el.id || index}
        opacity={dimmed(el, highlight) ? 0.25 : 1}
        style={{ transition: 'opacity .4s ease', cursor: interactive ? 'pointer' : undefined }}
        onClick={interactive ? () => setSelected((s) => (s === el.id ? null : el.id)) : undefined}
        role={interactive ? 'button' : undefined}
        aria-label={el.tooltip ? `${el.label || el.id}: tap for explanation` : undefined}
      >
        {interactive && el.id === selected && <SelectedRing el={el} />}
        {children}
        {labelNode}
        {interactive && <title>{el.tooltip}</title>}
      </g>
    );

    switch (el.type) {
      case 'rect': {
        const x = num(el.x), y = num(el.y), w = Math.max(0.5, num(el.width, 10)), h = Math.max(0.5, num(el.height, 6));
        return group(<rect x={x} y={y} width={w} height={h} rx={0.8} {...common} />, renderLabel(el, x + w / 2, y + h / 2 + 0.9));
      }
      case 'circle': {
        const cx = num(el.cx), cy = num(el.cy), r = Math.max(0.3, num(el.r, 4));
        return group(<circle cx={cx} cy={cy} r={r} {...common} />, renderLabel(el, cx, cy + r + 2.6));
      }
      case 'ellipse': {
        const cx = num(el.cx), cy = num(el.cy), rx = Math.max(0.3, num(el.rx, 6)), ry = Math.max(0.3, num(el.ry, 3));
        return group(<ellipse cx={cx} cy={cy} rx={rx} ry={ry} {...common} />, renderLabel(el, cx, cy + ry + 2.6));
      }
      case 'line':
      case 'arrow': {
        const x1 = num(el.x1), y1 = num(el.y1), x2 = num(el.x2), y2 = num(el.y2);
        const midX = (x1 + x2) / 2, midY = (y1 + y2) / 2;
        return group(
          <line
            x1={x1} y1={y1} x2={x2} y2={y2}
            stroke={stroke((el.color ?? 'gray') as VizColor)}
            strokeWidth={0.5}
            strokeDasharray={el.dashed ? '1.4 1' : undefined}
            markerEnd={el.type === 'arrow' ? `url(#viz-arrow-${el.color ?? 'gray'})` : undefined}
          />,
          renderLabel(el, midX, midY - 1.2),
        );
      }
      case 'polygon': {
        const pts = (el.points ?? []).map(([x, y]) => `${num(x)},${num(y)}`).join(' ');
        if (!pts) return null;
        const cx = (el.points ?? []).reduce((s, p) => s + num(p[0]), 0) / Math.max(1, el.points?.length ?? 1);
        const cy = (el.points ?? []).reduce((s, p) => s + num(p[1]), 0) / Math.max(1, el.points?.length ?? 1);
        return group(<polygon points={pts} {...common} />, renderLabel(el, cx, cy));
      }
      case 'text': {
        const x = num(el.x), y = num(el.y);
        return group(
          <text x={x} y={y} fontSize={2.8} fontWeight={600} fill={stroke((el.color ?? 'navy') as VizColor)}>
            {el.text || el.label}
          </text>,
        );
      }
      default:
        return null;
    }
  };

  return (
    <div>
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className={`mx-auto w-full ${expanded ? 'max-h-[60dvh]' : ''}`}
        role="img"
        aria-label={spec.title || 'Diagram'}
        style={{ maxWidth: expanded ? undefined : 640 }}
      >
        <defs>
          {colorsUsed.map((c) => (
            <marker key={c} id={`viz-arrow-${c}`} viewBox="0 0 10 10" refX={9} refY={5} markerWidth={5} markerHeight={5} orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill={stroke(c as VizColor)} />
            </marker>
          ))}
        </defs>
        {elements.map(shape)}
      </svg>
      {selectedElement && (
        <p className="anim-fade-in mt-2 rounded-lg bg-board-50 px-3 py-2 text-sm leading-snug text-board-800" role="status">
          <span className="font-semibold">{selectedElement.label || selectedElement.id}: </span>
          {selectedElement.tooltip}
        </p>
      )}
      {!selectedElement && elements.some((e) => e.tooltip) && (
        <p className="mt-2 text-xs text-ink-400">Tap a part of the diagram to see what it does.</p>
      )}
    </div>
  );
};

/** A soft ring marking the element whose explanation is open. */
const SelectedRing: React.FC<{ el: SvgElement }> = ({ el }) => {
  let cx = 0, cy = 0, r = 5;
  if (el.type === 'circle' || el.type === 'ellipse') {
    cx = num(el.cx); cy = num(el.cy);
    r = Math.max(num(el.r, 4), num(el.rx, 4)) + 1.6;
  } else if (el.type === 'rect') {
    const w = num(el.width, 10), h = num(el.height, 6);
    cx = num(el.x) + w / 2; cy = num(el.y) + h / 2;
    r = Math.hypot(w, h) / 2 + 1.2;
  } else if (el.type === 'line' || el.type === 'arrow') {
    cx = (num(el.x1) + num(el.x2)) / 2; cy = (num(el.y1) + num(el.y2)) / 2;
    r = Math.hypot(num(el.x2) - num(el.x1), num(el.y2) - num(el.y1)) / 2 + 1.2;
  } else if (el.type === 'polygon' && el.points?.length) {
    cx = el.points.reduce((s, p) => s + num(p[0]), 0) / el.points.length;
    cy = el.points.reduce((s, p) => s + num(p[1]), 0) / el.points.length;
    r = Math.max(...el.points.map((p) => Math.hypot(num(p[0]) - cx, num(p[1]) - cy))) + 1.4;
  } else if (el.type === 'text') {
    cx = num(el.x); cy = num(el.y); r = 4;
  }
  return <circle cx={cx} cy={cy} r={r} fill="none" stroke="#e8912a" strokeWidth={0.5} strokeDasharray="1.2 .8" />;
};

export default SvgDiagram;
