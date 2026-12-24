/**
 * What the tutor writes and draws on the board (mirrors backend app/tutor/board.py). These are *data*,
 * validated on the backend and re-checked in validate.ts; nothing here is executed or injected as markup.
 *
 * Writing (write, math) stacks by itself in the left column. Sketches (draw, icon, plot) use a square
 * area on the right with coordinates 0-100, x to the right and y down.
 */
export type ChalkColor = 'white' | 'yellow' | 'orange' | 'blue' | 'green' | 'red' | 'pink';
export type Point = [number, number];

interface Base { id: string; at?: number }

export interface WriteItem extends Base { op: 'write'; text: string; style: 'title' | 'note' | 'bullet'; color: ChalkColor }
export interface MathItem extends Base { op: 'math'; latex: string; color: ChalkColor }
export interface DrawItem extends Base {
  op: 'draw';
  shape: 'line' | 'arrow' | 'curve' | 'polygon' | 'rect' | 'circle' | 'ellipse' | 'text';
  points?: Point[];
  /** Centre and size, for rect, circle, ellipse and text. */
  x?: number; y?: number; w?: number; h?: number;
  label: string; color: ChalkColor; fill: boolean; dashed: boolean;
}
export interface IconItem extends Base { op: 'icon'; name: string; x: number; y: number; size: number; label: string; color: ChalkColor }
export interface PlotItem extends Base { op: 'plot'; exprs: string[]; range: [number, number, number, number]; points: Point[]; label: string; color: ChalkColor }
export interface MarkItem extends Base { op: 'mark'; target: string; kind: 'underline' | 'circle' | 'box' | 'cross' | 'arrow'; color: ChalkColor }
export interface EraseItem extends Base { op: 'erase'; target: string }
export interface PageItem extends Base { op: 'page' }
/** An interactive visual (see ../viz), shown on a page of its own. `viz` indexes the message's visuals. */
export interface FigureItem extends Base { op: 'figure'; viz: number; title: string }

export type WritingItem = WriteItem | MathItem;
export type SketchItem = DrawItem | IconItem | PlotItem;
export type BoardItem = WritingItem | SketchItem | MarkItem | EraseItem | PageItem | FigureItem;

/** When a spoken lesson should draw an item: this many seconds into the audio of tutor turn `turn`. */
export interface AudioCue { turn: number; seconds: number }
