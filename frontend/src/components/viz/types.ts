/**
 * Visualization instructions the tutor produces (mirrors backend app/tutor/visuals.py).
 * These are *data*, validated on the backend and re-checked in validate.ts; the components in
 * ./renderers turn them into diagrams, graphs and simulations. No AI-generated code is executed.
 */

export type VizColor =
  | 'blue' | 'navy' | 'amber' | 'green' | 'red'
  | 'purple' | 'teal' | 'gray' | 'brown' | 'white';

export type VizRenderer = 'svg' | 'mermaid' | 'jsxgraph' | 'simulation' | 'three';

export interface VizStep {
  title: string;
  description: string;
  /** Element ids to emphasise while this step is active (svg / jsxgraph). */
  highlight: string[];
}

/* ---------------------------------- svg ---------------------------------- */
export type SvgElementType = 'rect' | 'circle' | 'ellipse' | 'line' | 'arrow' | 'polygon' | 'text';

export interface SvgElement {
  id: string;
  type: SvgElementType;
  x?: number; y?: number; width?: number; height?: number;
  cx?: number; cy?: number; r?: number; rx?: number; ry?: number;
  x1?: number; y1?: number; x2?: number; y2?: number;
  points?: [number, number][];
  label?: string;
  text?: string;
  tooltip?: string;
  color?: VizColor;
  filled?: boolean;
  dashed?: boolean;
}

export interface SvgConfig { elements: SvgElement[] }

/* -------------------------------- mermaid -------------------------------- */
export interface MermaidConfig { code: string }

/* -------------------------------- jsxgraph ------------------------------- */
export type JsxCoord = string | [number, number];

export interface JsxElement {
  type: 'point' | 'line' | 'segment' | 'vector' | 'circle' | 'polygon'
      | 'functiongraph' | 'slider' | 'angle' | 'text';
  id?: string;
  x?: number; y?: number;
  draggable?: boolean;
  from?: JsxCoord; to?: JsxCoord;
  points?: JsxCoord[];
  center?: JsxCoord; radius?: number;
  expression?: string;
  min?: number; max?: number; value?: number;
  label?: string; text?: string;
  color?: VizColor;
}

export interface JsxConfig {
  bounds: [number, number, number, number];
  axes?: boolean;
  grid?: boolean;
  elements: JsxElement[];
}

/* ------------------------------- simulation ------------------------------ */
export type SimTemplate = 'projectile' | 'pendulum' | 'gravity_balls' | 'waves' | 'sorting' | 'circuit';

export interface SimulationConfig {
  template: SimTemplate;
  params?: Record<string, number>;
  variant?: string;
  data?: number[];
}

/* --------------------------------- three --------------------------------- */
export interface VizAtom { element: string; x: number; y: number; z: number }
export interface VizBody { name?: string; radius?: number; distance?: number; speed?: number; color?: VizColor }
export interface VizShape {
  type: 'cube' | 'sphere' | 'cone' | 'cylinder' | 'pyramid' | 'torus';
  size?: number; position?: [number, number, number]; color?: VizColor; label?: string;
}

export interface ThreeConfig {
  template: 'molecule' | 'solar_system' | 'shapes';
  atoms?: VizAtom[];
  bonds?: [number, number][];
  bodies?: VizBody[];
  shapes?: VizShape[];
  spin?: boolean;
}

/* --------------------------------- spec ---------------------------------- */
export interface VisualizationSpec {
  renderer: VizRenderer;
  title?: string;
  description?: string;
  steps?: VizStep[];
  config: SvgConfig | MermaidConfig | JsxConfig | SimulationConfig | ThreeConfig;
}

/** Props every renderer component receives from VisualizationCard. */
export interface RendererProps {
  spec: VisualizationSpec;
  /** Index of the active step (0-based), or -1 when the spec has no steps / none selected. */
  stepIndex: number;
  /** True while shown in the fullscreen workspace (renderers may use more height). */
  expanded: boolean;
}
