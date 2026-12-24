import { memo, useMemo } from 'react';
import type { Drawing, Stroke } from './sketch';
import { CHALK } from './sketch';
import { LINE } from './geometry';
import { mathHtml } from './validate';
import type { WritingItem } from './types';

/** `ms` is set while an item is being drawn; without it the item is simply there. */
interface Animated { ms?: number }

/** Strokes drawn one after the other, each for a share of the time that fits its length. */
export const Strokes = memo<{ strokes: Stroke[] } & Animated>(({ strokes, ms }) => {
  const total = strokes.reduce((sum, s) => sum + weight(s), 0) || 1;
  const starts = runningTotals(strokes.map(weight));
  return (
    <>
      {strokes.map((s, i) => {
        const share = weight(s) / total;
        const style = ms ? { animationDuration: `${Math.max(60, ms * share)}ms`, animationDelay: `${ms * (starts[i] / total)}ms` } : undefined;
        if (s.fill) return <path key={i} d={s.d} fill={s.fill} fillOpacity={0.16} className={ms ? 'board-fade' : undefined} style={ms ? { animationDuration: `${ms}ms` } : undefined} />;
        // A dashed line can't also use the dash trick that draws it, so it fades in.
        const drawn = !!ms && !s.dash;
        return (
          <path
            key={i} d={s.d} fill="none" stroke={s.color} strokeWidth={s.width} strokeLinecap="round" strokeLinejoin="round"
            strokeDasharray={s.dash} pathLength={drawn ? 1 : undefined}
            className={drawn ? 'board-stroke' : ms ? 'board-fade' : undefined} style={style}
          />
        );
      })}
    </>
  );
});
/** How much came before each value: [3, 4, 5] -> [0, 3, 7]. */
const runningTotals = (values: number[]) => values.map((_, i) => values.slice(0, i).reduce((sum, v) => sum + v, 0));
const weight = (s: Stroke) => (s.fill ? 0 : Math.min(400, s.d.length) + 40);

export const SketchDrawing = memo<{ drawing: Drawing } & Animated>(({ drawing, ms }) => {
  const { icon, labels, strokes } = drawing;
  const penMs = ms && labels.length ? ms * 0.7 : ms;
  return (
    <g>
      <Strokes strokes={strokes} ms={penMs} />
      {icon && (
        <g transform={`translate(${icon.x} ${icon.y}) scale(${icon.scale})`} fill="none" stroke={icon.color} strokeWidth={4.2 / icon.scale} strokeLinecap="round" strokeLinejoin="round">
          {icon.nodes.map(([Tag, attrs], i) => {
            const El = Tag as 'path';
            const slot = (penMs ?? 0) / icon.nodes.length;
            return (
              <El
                key={i} {...attrs} pathLength={penMs ? 1 : undefined} className={penMs ? 'board-stroke' : undefined}
                style={penMs ? { animationDuration: `${Math.max(80, slot)}ms`, animationDelay: `${slot * i}ms` } : undefined}
              />
            );
          })}
        </g>
      )}
      {labels.map((label, i) => (
        <text
          key={i} textAnchor="middle" fontSize={label.font} fill={label.color} className={`board-hand ${ms ? 'board-fade' : ''}`}
          style={ms ? { animationDuration: `${ms * 0.35}ms`, animationDelay: `${ms * 0.65}ms` } : undefined}
        >
          {label.lines.map((line, j) => (
            <tspan key={j} x={label.cx} y={label.top + label.font * (LINE * j + 0.7)}>{line}</tspan>
          ))}
        </text>
      ))}
    </g>
  );
});

/** A line of handwriting or maths. `fit` shrinks maths that is wider than the column. */
export const Writing = memo<{ item: WritingItem; fit?: number } & Animated>(({ item, fit = 1, ms }) => {
  const html = useMemo(() => (item.op === 'math' ? mathHtml(item.latex) : null), [item]);
  const color = CHALK[item.color];

  if (item.op === 'math') {
    const wipe = ms ? { animationDuration: `${ms}ms` } : undefined;
    return html && (
      <div className={`board-math ${ms ? 'board-wipe' : ''}`} style={{ color, fontSize: 56 * fit, ...wipe }} dangerouslySetInnerHTML={{ __html: html }} />
    );
  }

  const letters = item.text.length || 1;
  const words = item.text.split(' ');
  const starts = runningTotals(words.map((word) => word.length + 1));
  return (
    <div className={`board-hand board-${item.style}`} style={{ color: item.style === 'title' && item.color === 'white' ? CHALK.yellow : color }}>
      {item.style === 'bullet' && <span className={ms ? 'board-fade' : undefined} style={{ animationDuration: '120ms' }}>• </span>}
      {words.map((word, i) => {
        const delay = ((ms ?? 0) * starts[i]) / letters;
        return (
          <span key={i}>
            {i > 0 && ' '}
            <span className={ms ? 'board-word' : undefined} style={ms ? { animationDuration: `${Math.max(80, (ms * word.length) / letters)}ms`, animationDelay: `${delay}ms` } : undefined}>{word}</span>
          </span>
        );
      })}
    </div>
  );
});
