import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { MermaidConfig, RendererProps } from '../types';

/**
 * Flowcharts, sequence/class/ER diagrams, mind maps and timelines via Mermaid.
 * The library is imported lazily and always runs with securityLevel "strict", so labels are
 * sanitized and click/interaction directives are inert (the backend also strips them).
 * Mermaid's output is its own sanitized SVG — the spec text itself is never injected as HTML.
 */

let mermaidReady: Promise<typeof import('mermaid')['default']> | null = null;

const loadMermaid = () => {
  if (!mermaidReady) {
    mermaidReady = import('mermaid').then((m) => {
      m.default.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'base',
        fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
        themeVariables: {
          primaryColor: '#e0e6f0',
          primaryTextColor: '#131d33',
          primaryBorderColor: '#34507f',
          lineColor: '#4b566c',
          secondaryColor: '#f7f3ea',
          tertiaryColor: '#fffdf8',
        },
      });
      return m.default;
    });
  }
  return mermaidReady;
};

let uid = 0;

const MermaidDiagram: React.FC<RendererProps> = ({ spec, expanded }) => {
  const config = spec.config as MermaidConfig;
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    loadMermaid()
      .then(async (mermaid) => {
        const code = String(config.code ?? '').slice(0, 4000);
        if (await mermaid.parse(code, { suppressErrors: true }) === false) throw new Error('invalid mermaid');
        const { svg } = await mermaid.render(`viz-mermaid-${uid++}`, code);
        if (cancelled || !host.current) return;
        host.current.innerHTML = svg; // mermaid's own sanitized output (securityLevel: strict)
        const el = host.current.querySelector('svg');
        if (el) {
          el.removeAttribute('height');
          el.style.maxWidth = '100%';
          el.style.height = 'auto';
        }
        setState('ready');
      })
      .catch((err) => {
        console.error('Mermaid render failed:', err);
        if (!cancelled) setState('failed');
      });
    return () => { cancelled = true; };
  }, [config.code]);

  return (
    <div className="overflow-x-auto">
      {state === 'loading' && (
        <div className="flex h-32 items-center justify-center gap-2 text-sm text-ink-500" role="status">
          <Loader2 className="h-4 w-4 animate-spin" /> Drawing the chart…
        </div>
      )}
      {state === 'failed' && (
        <p role="note" className="rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-600">
          This chart couldn’t be drawn. The explanation above covers the same idea.
        </p>
      )}
      <div
        ref={host}
        className={state === 'ready' ? `mx-auto w-fit max-w-full ${expanded ? '' : 'max-h-[420px]'}` : 'hidden'}
        aria-label={spec.title || 'Chart'}
        role="img"
      />
    </div>
  );
};

export default MermaidDiagram;
