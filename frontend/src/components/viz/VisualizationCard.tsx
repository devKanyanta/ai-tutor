import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Maximize2, Pause, Play, RotateCcw, X } from 'lucide-react';
import type { VisualizationSpec } from './types';
import { validateSpec } from './validate';
import { rendererComponent, rendererLabel } from './registry';
import { VizErrorBoundary } from './VizErrorBoundary';

const STEP_PLAY_MS = 4500;

/**
 * The consistent frame around every visualization: title, description, the rendering area,
 * step-by-step walkthrough controls (prev / next / play / reset) when the spec defines steps,
 * and a fullscreen workspace. Rendering itself is delegated through the registry, inside an
 * error boundary and Suspense, so heavy libraries load lazily and failures stay contained.
 */
export const VisualizationCard: React.FC<{ spec?: VisualizationSpec | null }> = ({ spec: raw }) => {
  const spec = raw ? validateSpec(raw) : null;
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const steps = spec?.steps ?? [];
  const hasSteps = steps.length > 0;
  const playTimer = useRef<number | null>(null);

  const stopPlaying = useCallback(() => {
    setPlaying(false);
    if (playTimer.current !== null) { window.clearInterval(playTimer.current); playTimer.current = null; }
  }, []);

  useEffect(() => {
    if (!playing) return;
    playTimer.current = window.setInterval(() => {
      setStepIndex((i) => {
        if (i + 1 >= steps.length) { stopPlaying(); return i; }
        return i + 1;
      });
    }, STEP_PLAY_MS);
    return () => { if (playTimer.current !== null) window.clearInterval(playTimer.current); playTimer.current = null; };
  }, [playing, steps.length, stopPlaying]);

  // Close fullscreen with Escape; stop timers on unmount.
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setExpanded(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  if (!spec) {
    return (
      <div role="note" className="rounded-lg border border-ink-200 bg-ink-50 px-4 py-3 text-sm text-ink-600">
        A visual for this step couldn’t be prepared. The explanation continues above.
      </div>
    );
  }

  const Renderer = rendererComponent(spec.renderer);
  if (!Renderer) {
    return (
      <div role="note" className="rounded-lg border border-ink-200 bg-ink-50 px-4 py-3 text-sm text-ink-600">
        This lesson uses a visualization type ({spec.renderer}) this app doesn’t support yet.
      </div>
    );
  }

  const step = hasSteps ? steps[Math.min(stepIndex, steps.length - 1)] : null;

  const goStep = (delta: number) => {
    stopPlaying();
    setStepIndex((i) => Math.min(Math.max(i + delta, 0), steps.length - 1));
  };

  const body = (
    <figure className={`card overflow-hidden text-left text-ink-900 ${expanded ? 'flex h-full flex-col' : 'not-prose'}`}>
      {/* Header */}
      <figcaption className="flex items-start justify-between gap-3 border-b border-ink-100 px-4 py-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-board-500">{rendererLabel(spec.renderer)}</p>
          {spec.title && <h3 className="truncate font-serif text-base font-semibold text-ink-900">{spec.title}</h3>}
          {spec.description && <p className="mt-0.5 text-sm leading-snug text-ink-600">{spec.description}</p>}
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="btn btn-ghost shrink-0 !p-2"
          aria-label={expanded ? 'Close fullscreen' : 'Open fullscreen'}
          title={expanded ? 'Close fullscreen' : 'Explore fullscreen'}
        >
          {expanded ? <X className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
      </figcaption>

      {/* Visualization area */}
      <div className={`relative bg-surface px-3 py-3 ${expanded ? 'min-h-0 flex-1 overflow-auto' : ''}`}>
        <VizErrorBoundary label={rendererLabel(spec.renderer).toLowerCase()}>
          <Suspense
            fallback={
              <div className="flex h-40 items-center justify-center gap-2 text-sm text-ink-500" role="status">
                <Loader2 className="h-4 w-4 animate-spin" /> Preparing the {rendererLabel(spec.renderer).toLowerCase()}…
              </div>
            }
          >
            <Renderer spec={spec} stepIndex={hasSteps ? Math.min(stepIndex, steps.length - 1) : -1} expanded={expanded} />
          </Suspense>
        </VizErrorBoundary>
      </div>

      {/* Step walkthrough */}
      {hasSteps && (
        <div className="border-t border-ink-100 px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => goStep(-1)} disabled={stepIndex === 0} className="btn btn-ghost !p-1.5" aria-label="Previous step">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-xs tabular-nums text-ink-500" aria-live="polite">Step {Math.min(stepIndex, steps.length - 1) + 1} of {steps.length}</span>
              <button type="button" onClick={() => goStep(1)} disabled={stepIndex >= steps.length - 1} className="btn btn-ghost !p-1.5" aria-label="Next step">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (playing) { stopPlaying(); return; }
                  if (stepIndex >= steps.length - 1) setStepIndex(0);
                  setPlaying(true);
                }}
                className="btn btn-ghost !p-1.5"
                aria-label={playing ? 'Pause walkthrough' : 'Play walkthrough'}
                title={playing ? 'Pause' : 'Play all steps'}
              >
                {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>
              <button type="button" onClick={() => { stopPlaying(); setStepIndex(0); }} className="btn btn-ghost !p-1.5" aria-label="Restart walkthrough" title="Restart">
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </div>
          {step && (step.title || step.description) && (
            <p key={stepIndex} className="anim-fade-in mt-2 text-sm leading-snug text-ink-700">
              {step.title && <span className="font-semibold text-ink-900">{step.title}. </span>}
              {step.description}
            </p>
          )}
        </div>
      )}
    </figure>
  );

  if (expanded) {
    return (
      <>
        {/* Keep layout height stable behind the overlay. */}
        <div className="rounded-lg border border-dashed border-ink-200 px-4 py-6 text-center text-sm text-ink-400">Open in fullscreen…</div>
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-board-950/90 p-3 sm:p-8" role="dialog" aria-modal="true" aria-label={spec.title || 'Visualization'}>
          <div className="h-full max-h-[92dvh] w-full max-w-5xl">{body}</div>
        </div>
      </>
    );
  }
  return body;
};
