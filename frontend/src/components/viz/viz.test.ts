import { describe, expect, it } from 'vitest';
import { joinTurnContent, markerIndex, stripMarkers, validateSpec } from './validate';
import { rendererComponent, rendererLabel, supportedRenderers } from './registry';
import { compileExpression } from './expr';
import { sortFrames } from './renderers/p5templates';
import { toSlides } from '../lesson/slides';
import type { VisualizationSpec } from './types';

const svgSpec = (): VisualizationSpec => ({
  renderer: 'svg',
  title: 'Water cycle',
  description: 'Evaporation and rain.',
  steps: [{ title: 'Evaporation', description: 'Water rises.', highlight: ['sea'] }],
  config: { elements: [{ id: 'sea', type: 'rect', x: 0, y: 40, width: 100, height: 20, color: 'blue' }] },
});

describe('validateSpec', () => {
  it('accepts valid specs for each renderer', () => {
    expect(validateSpec(svgSpec())?.renderer).toBe('svg');
    expect(validateSpec({ renderer: 'mermaid', config: { code: 'flowchart TD\n A-->B' } })).toBeTruthy();
    expect(validateSpec({ renderer: 'jsxgraph', config: { bounds: [-5, 5, -5, 5], elements: [{ type: 'point', x: 1, y: 1 }] } })).toBeTruthy();
    expect(validateSpec({ renderer: 'simulation', config: { template: 'pendulum' } })).toBeTruthy();
    expect(validateSpec({ renderer: 'three', config: { template: 'shapes', shapes: [{ type: 'cube' }] } })).toBeTruthy();
  });

  it('rejects malformed or unsafe specs', () => {
    expect(validateSpec(null)).toBeNull();
    expect(validateSpec({ renderer: 'iframe', config: {} })).toBeNull();
    expect(validateSpec({ renderer: 'svg', config: { elements: [] } })).toBeNull();
    expect(validateSpec({ renderer: 'mermaid', config: { code: 'graph TD\n A[<script>x</script>]' } })).toBeNull();
    expect(validateSpec({ renderer: 'simulation', config: { template: 'not_a_template' } })).toBeNull();
    expect(validateSpec({ renderer: 'jsxgraph', config: { bounds: [5, -5, 0, 1], elements: [{ type: 'point' }] } })).toBeNull();
    expect(validateSpec({ renderer: 'three', config: { template: 'molecule', atoms: [] } })).toBeNull();
  });

  it('clamps steps and copes with junk step entries', () => {
    const spec = svgSpec();
    (spec as { steps: unknown }).steps = [...Array(30).fill({ title: 't' }), 'junk', null];
    const out = validateSpec(spec);
    expect(out?.steps?.length).toBeLessThanOrEqual(12);
  });
});

describe('renderer registry', () => {
  it('selects a component for every supported renderer', () => {
    for (const renderer of supportedRenderers) {
      expect(rendererComponent(renderer)).toBeTruthy();
    }
  });
  it('returns null for unsupported types instead of crashing', () => {
    expect(rendererComponent('hologram')).toBeNull();
    expect(rendererLabel('hologram')).toBe('Visualization');
  });
});

describe('viz markers', () => {
  it('recognises a marker-only block', () => {
    expect(markerIndex('[[viz:0]]')).toBe(0);
    expect(markerIndex('  [[viz:3]]\n')).toBe(3);
    expect(markerIndex('see [[viz:0]]')).toBeNull();
  });

  it('strips stray markers from prose', () => {
    expect(stripMarkers('a [[viz:0]] b')).toBe('a  b');
  });

  it('re-numbers markers when turns are merged', () => {
    const a = { content: 'First [[viz:0]]', visuals: [svgSpec()] };
    const b = { content: 'Second [[viz:0]] and [[viz:1]]', visuals: [svgSpec(), svgSpec()] };
    const joined = joinTurnContent(a, b, '\n\n');
    expect(joined.content).toBe('First [[viz:0]]\n\nSecond [[viz:1]] and [[viz:2]]');
    expect(joined.visuals).toHaveLength(3);
  });
});

describe('slide splitting with visuals', () => {
  it('gives a visualization marker its own slide', () => {
    const slides = toSlides('Plants make food from light.\n\n[[viz:0]]\n\nWhat do you notice about the arrows?');
    expect(slides).toContain('[[viz:0]]');
    const marker = slides.find((s) => s === '[[viz:0]]');
    expect(marker).toBeDefined();
  });

  it('never merges prose into a marker slide', () => {
    const slides = toSlides('Short.\n\n[[viz:0]]\n\nTiny.');
    for (const slide of slides) {
      if (slide.includes('[[viz:')) expect(slide.trim()).toBe('[[viz:0]]');
    }
  });
});

describe('safe expression evaluator', () => {
  it('evaluates arithmetic with variables and functions', () => {
    expect(compileExpression('2 + 3 * 4')!({})).toBe(14);
    expect(compileExpression('a*x^2 + 1')!({ a: 2, x: 3 })).toBe(19);
    expect(compileExpression('sin(pi/2)')!({})).toBeCloseTo(1);
    expect(compileExpression('-x + max(1, 5)')!({ x: 2 })).toBe(3);
    expect(compileExpression('(x+1)/(x-1)')!({ x: 3 })).toBe(2);
  });

  it('refuses anything that is not pure math', () => {
    expect(compileExpression('alert(1)')).toBeNull();          // unknown function
    expect(compileExpression('window.alert')).toBeNull();      // illegal character
    expect(compileExpression('x; y')).toBeNull();
    expect(compileExpression('')).toBeNull();
    expect(compileExpression('x ** y')).toBeNull();
    const unknownVar = compileExpression('q + 1')!;
    expect(unknownVar({})).toBeNaN();                          // missing variable → NaN, never a crash
  });
});

describe('sorting simulation frames', () => {
  it.each(['bubble', 'selection', 'insertion'])('%s sort ends sorted', (variant) => {
    const input = [5, 1, 4, 2, 8, 3];
    const frames = sortFrames(input, variant);
    expect(frames[0].array).toEqual(input);
    expect(frames[frames.length - 1].array).toEqual([...input].sort((a, b) => a - b));
    expect(frames[frames.length - 1].sortedFrom).toBe(0);
  });

  it('caps runaway frame counts', () => {
    const big = Array.from({ length: 40 }, (_, i) => 40 - i);
    expect(sortFrames(big, 'bubble').length).toBeLessThanOrEqual(600);
  });
});
