import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { RendererProps, VizRenderer } from './types';

/**
 * The visualization registry: which component renders which `renderer` value.
 *
 * Every entry is lazy-loaded, so heavy libraries (mermaid, jsxgraph, p5, three) are only
 * downloaded the first time a lesson actually shows that kind of visual — plain text lessons
 * pay nothing. To add a renderer: create a component taking RendererProps, add one entry here,
 * and extend the backend schema in app/tutor/visuals.py (see docs/visualizations.md).
 */
const REGISTRY: Record<VizRenderer, { label: string; load: () => Promise<{ default: ComponentType<RendererProps> }> }> = {
  svg: { label: 'Diagram', load: () => import('./renderers/SvgDiagram') },
  mermaid: { label: 'Chart', load: () => import('./renderers/MermaidDiagram') },
  jsxgraph: { label: 'Interactive graph', load: () => import('./renderers/JsxGraphBoard') },
  simulation: { label: 'Simulation', load: () => import('./renderers/P5Simulation') },
  three: { label: '3D view', load: () => import('./renderers/ThreeScene') },
};

const cache = new Map<VizRenderer, LazyExoticComponent<ComponentType<RendererProps>>>();

/** The lazy component for a renderer, or null for unknown/unsupported types. */
export function rendererComponent(renderer: string): LazyExoticComponent<ComponentType<RendererProps>> | null {
  const entry = REGISTRY[renderer as VizRenderer];
  if (!entry) return null;
  let component = cache.get(renderer as VizRenderer);
  if (!component) {
    component = lazy(entry.load);
    cache.set(renderer as VizRenderer, component);
  }
  return component;
}

export function rendererLabel(renderer: string): string {
  return REGISTRY[renderer as VizRenderer]?.label ?? 'Visualization';
}

export const supportedRenderers = Object.keys(REGISTRY) as VizRenderer[];
