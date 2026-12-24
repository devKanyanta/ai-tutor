import type { VizColor } from './types';

/**
 * The named colors visualization specs may use, mapped onto the app's brand palette
 * (navy board, amber mark, clay red — see src/index.css). Diagrams are drawn on the light
 * "surface" card, so fills are mid-tones with darker strokes for contrast.
 */
export const FILL: Record<VizColor, string> = {
  blue: '#4a6797',   // board-500
  navy: '#112240',   // board-900
  amber: '#e8912a',  // mark-400
  green: '#3f7d4e',
  red: '#b4472f',    // clay-500
  purple: '#6d5096',
  teal: '#2f7a7a',
  gray: '#8c919d',   // ink-400
  brown: '#8a5f3c',
  white: '#fffdf8',  // surface
};

export const STROKE: Record<VizColor, string> = {
  blue: '#243d66',
  navy: '#0a1730',
  amber: '#8a5000',
  green: '#2a5635',
  red: '#8a3321',
  purple: '#4c3769',
  teal: '#1f5454',
  gray: '#4b566c',
  brown: '#5e402a',
  white: '#bbb8b0',
};

export const fill = (c?: VizColor): string => FILL[c ?? 'blue'] ?? FILL.blue;
export const stroke = (c?: VizColor): string => STROKE[c ?? 'blue'] ?? STROKE.blue;

/** CPK-ish colors for chemistry (molecule template). */
export const ELEMENT_COLORS: Record<string, string> = {
  H: '#e8e4da', C: '#333a47', N: '#3b5ca8', O: '#b4472f', S: '#d9a62a',
  P: '#d97b2a', F: '#3f7d4e', Cl: '#3f7d4e', Br: '#8a3321', I: '#6d5096',
  Na: '#8a6fc0', K: '#8a6fc0', Ca: '#3f7d4e', Fe: '#b06a2a', Mg: '#2a9d5c',
};

export const elementColor = (symbol: string): string =>
  ELEMENT_COLORS[symbol] ?? ELEMENT_COLORS[symbol.charAt(0).toUpperCase() + symbol.slice(1).toLowerCase()] ?? '#667087';

/** Rough covalent radii (visual only). */
export const ELEMENT_RADIUS: Record<string, number> = {
  H: 0.32, C: 0.5, N: 0.47, O: 0.45, S: 0.65, P: 0.68, F: 0.42, Cl: 0.65, Br: 0.75, I: 0.9,
};
export const elementRadius = (symbol: string): number => ELEMENT_RADIUS[symbol] ?? 0.55;
