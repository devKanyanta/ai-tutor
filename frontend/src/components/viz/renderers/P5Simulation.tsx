import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { RendererProps, SimulationConfig } from '../types';
import { ParamSlider, PlayControls } from '../controls';
import { SIM_TEMPLATES, type SimState } from './p5templates';

/**
 * Interactive experiments via p5.js. Only trusted templates run (p5templates.ts): the spec
 * picks a template and starting parameter values, which are clamped to each parameter's
 * declared range. The student drives the experiment with sliders and play/pause/reset.
 */

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

const P5Simulation: React.FC<RendererProps> = ({ spec, expanded }) => {
  const config = spec.config as SimulationConfig;
  const template = SIM_TEMPLATES[config.template];
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [resetCount, setResetCount] = useState(0);

  const initialParams = useMemo(() => {
    const out: Record<string, number> = {};
    for (const param of template?.params ?? []) {
      const requested = config.params?.[param.key];
      out[param.key] = typeof requested === 'number' && Number.isFinite(requested)
        ? clamp(requested, param.min, param.max)
        : param.value;
    }
    return out;
  }, [template, config.params]);

  const [params, setParams] = useState(initialParams);
  useEffect(() => setParams(initialParams), [initialParams]);

  const data = useMemo(
    () => (Array.isArray(config.data) ? config.data.filter((n) => typeof n === 'number' && Number.isFinite(n)).slice(0, 30).map((n) => clamp(Math.round(Math.abs(n)), 1, 999)) : []),
    [config.data],
  );

  // The running sketch reads the latest state through this ref — sliders act immediately.
  const stateRef = useRef<SimState>({ params, variant: config.variant ?? '', data, playing, resetCount });
  stateRef.current = { params, variant: config.variant ?? '', data, playing, resetCount };

  useEffect(() => {
    if (!template || !host.current) return;
    let cancelled = false;
    let instance: { remove: () => void } | null = null;
    setLoading(true);
    setFailed(false);

    import('p5')
      .then(({ default: P5 }) => {
        if (cancelled || !host.current) return;
        instance = new P5((p: InstanceType<typeof P5>) => template.sketch(p, () => stateRef.current), host.current);
        setLoading(false);
      })
      .catch((err) => {
        console.error('p5 failed to load:', err);
        if (!cancelled) { setFailed(true); setLoading(false); }
      });

    return () => {
      cancelled = true;
      try { instance?.remove(); } catch { /* already removed */ }
    };
  }, [template]);

  if (!template) {
    return <p role="note" className="rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-600">This simulation type isn’t available.</p>;
  }
  if (failed) {
    return <p role="note" className="rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-600">The simulation couldn’t be loaded.</p>;
  }

  return (
    <div>
      <div className="relative mx-auto w-full" style={{ maxWidth: expanded ? undefined : 640 }}>
        {loading && (
          <div className="flex h-40 items-center justify-center gap-2 text-sm text-ink-500" role="status">
            <Loader2 className="h-4 w-4 animate-spin" /> Setting up the experiment…
          </div>
        )}
        <div ref={host} aria-label={spec.title || 'Simulation'} className="[&_canvas]:!h-auto [&_canvas]:!w-full [&_canvas]:rounded-lg" />
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-x-5 gap-y-2">
        <PlayControls
          playing={playing}
          onToggle={() => setPlaying((v) => !v)}
          onReset={() => { setResetCount((c) => c + 1); setPlaying(true); }}
        />
        {template.params.map((param) => (
          <ParamSlider
            key={param.key}
            label={param.label}
            value={params[param.key] ?? param.value}
            min={param.min}
            max={param.max}
            step={param.step}
            unit={param.unit}
            onChange={(value) => setParams((prev) => ({ ...prev, [param.key]: value }))}
          />
        ))}
      </div>
    </div>
  );
};

export default P5Simulation;
