import { Pause, Play, RotateCcw } from 'lucide-react';

/** Shared control widgets so every renderer's controls look and behave the same. */

export const ParamSlider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
}> = ({ label, value, min, max, step = 1, unit = '', onChange }) => (
  <label className="flex min-w-36 flex-1 flex-col gap-0.5 text-xs text-ink-600">
    <span className="flex justify-between gap-2">
      <span className="font-medium">{label}</span>
      <span className="tabular-nums text-ink-900">{Math.round(value * 100) / 100}{unit}</span>
    </span>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="accent-board-600"
      aria-label={label}
    />
  </label>
);

export const PlayControls: React.FC<{
  playing: boolean;
  onToggle: () => void;
  onReset?: () => void;
}> = ({ playing, onToggle, onReset }) => (
  <div className="flex items-center gap-1.5">
    <button
      type="button"
      onClick={onToggle}
      className="btn btn-primary !rounded-full !p-2"
      aria-label={playing ? 'Pause' : 'Play'}
      title={playing ? 'Pause' : 'Play'}
    >
      {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
    </button>
    {onReset && (
      <button type="button" onClick={onReset} className="btn btn-ghost !rounded-full !p-2" aria-label="Reset" title="Reset">
        <RotateCcw className="h-3.5 w-3.5" />
      </button>
    )}
  </div>
);
