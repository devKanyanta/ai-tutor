import type { VisualizationSpec, VizStep, VizRenderer } from './types';
import type { AudioCue, BoardItem } from '../board/types';

/**
 * Defensive re-validation of visualization specs on the client. The backend already validates
 * every spec against strict schemas, but data also arrives from history and over the wire, so
 * the UI never trusts a spec blindly: anything malformed renders as nothing instead of crashing.
 */

const RENDERERS: VizRenderer[] = ['svg', 'mermaid', 'jsxgraph', 'simulation', 'three'];
const SIM_TEMPLATES = ['projectile', 'pendulum', 'gravity_balls', 'waves', 'sorting', 'circuit'];
const THREE_TEMPLATES = ['molecule', 'solar_system', 'shapes'];

const MAX_STEPS = 12;

const str = (v: unknown, limit: number): string => (typeof v === 'string' ? v.slice(0, limit) : '');
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

function steps(v: unknown): VizStep[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, MAX_STEPS).flatMap((s) => {
    if (!s || typeof s !== 'object') return [];
    const o = s as Record<string, unknown>;
    return [{
      title: str(o.title, 120),
      description: str(o.description, 500),
      highlight: Array.isArray(o.highlight) ? o.highlight.filter((h): h is string => typeof h === 'string').slice(0, 20) : [],
    }];
  });
}

/** Returns a safe spec, or null when it cannot be rendered. */
export function validateSpec(data: unknown): VisualizationSpec | null {
  if (!data || typeof data !== 'object') return null;
  const o = data as Record<string, unknown>;
  const renderer = o.renderer as VizRenderer;
  if (!RENDERERS.includes(renderer)) return null;
  const config = o.config;
  if (!config || typeof config !== 'object') return null;
  const c = config as Record<string, unknown>;

  switch (renderer) {
    case 'svg':
      if (!Array.isArray(c.elements) || c.elements.length === 0) return null;
      break;
    case 'mermaid': {
      const code = str(c.code, 4000);
      if (!code.trim()) return null;
      if (/<\s*script|javascript\s*:|srcdoc|onerror|onload/i.test(code)) return null;
      break;
    }
    case 'jsxgraph': {
      if (!Array.isArray(c.elements) || c.elements.length === 0) return null;
      const b = c.bounds;
      if (!Array.isArray(b) || b.length !== 4 || b.some((n) => num(n) === undefined)) return null;
      if ((b[0] as number) >= (b[1] as number) || (b[2] as number) >= (b[3] as number)) return null;
      break;
    }
    case 'simulation':
      if (!SIM_TEMPLATES.includes(String(c.template))) return null;
      break;
    case 'three':
      if (!THREE_TEMPLATES.includes(String(c.template))) return null;
      if (c.template === 'molecule' && !(Array.isArray(c.atoms) && c.atoms.length > 0)) return null;
      if (c.template === 'solar_system' && !(Array.isArray(c.bodies) && c.bodies.length > 0)) return null;
      if (c.template === 'shapes' && !(Array.isArray(c.shapes) && c.shapes.length > 0)) return null;
      break;
  }

  return {
    renderer,
    title: str(o.title, 120),
    description: str(o.description, 500),
    steps: steps(o.steps),
    config: config as VisualizationSpec['config'],
  };
}

/* ------------------------- [[viz:N]] marker helpers ------------------------ */

export const VIZ_MARKER = /\[\[viz:(\d+)\]\]/;
const VIZ_MARKER_ALL = /\[\[viz:(\d+)\]\]/g;

/** The viz index when the slide/block is exactly one marker, else null. */
export function markerIndex(block: string): number | null {
  const m = /^\[\[viz:(\d+)\]\]$/.exec(block.trim());
  return m ? Number(m[1]) : null;
}

/** Remove stray markers from prose (e.g. when a visual failed to load). */
export function stripMarkers(text: string): string {
  return text.replace(VIZ_MARKER_ALL, '').trim();
}

interface TurnContent {
  content: string;
  visuals?: VisualizationSpec[];
  board?: BoardItem[];
  cues?: (AudioCue | null)[];
}

/**
 * Join two assistant messages into one turn, re-numbering the second message's [[viz:N]] markers and
 * board items so they keep pointing at the right visual and the right words in the combined turn.
 */
export function joinTurnContent(prev: TurnContent, next: TurnContent, separator: string): Required<TurnContent> {
  const offset = prev.visuals?.length ?? 0;
  const shifted = offset === 0
    ? next.content
    : next.content.replace(VIZ_MARKER_ALL, (_, n) => `[[viz:${Number(n) + offset}]]`);
  const lead = prev.content.length + separator.length;
  const prevBoard = prev.board ?? [], nextBoard = next.board ?? [];
  return {
    content: `${prev.content}${separator}${shifted}`,
    visuals: [...(prev.visuals ?? []), ...(next.visuals ?? [])],
    board: [
      ...prevBoard,
      ...nextBoard.map((item) => ({ ...item, at: (item.at ?? 0) + lead, ...(item.op === 'figure' ? { viz: item.viz + offset } : {}) })),
    ],
    cues: [...prevBoard.map((_, i) => prev.cues?.[i] ?? null), ...nextBoard.map((_, i) => next.cues?.[i] ?? null)],
  };
}
