import React, { useId } from 'react';
import { cx } from '../../lib/cx';

export interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  /** Formats the visible value and aria-valuetext, e.g. "Dropwise". */
  format?: (value: number) => string;
  /** Labels under the track at given values. */
  marks?: { value: number; label: string }[];
  disabled?: boolean;
  hint?: string;
  className?: string;
}

/** Native range input with a visible value. Arrow keys, Page Up/Down, Home/End all work. */
export const Slider: React.FC<SliderProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format,
  marks,
  disabled,
  hint,
  className,
}) => {
  const id = useId();
  const pct = ((value - min) / (max - min)) * 100;
  const text = format ? format(value) : String(value);
  return (
    <div className={cx('flex flex-col', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {label}
        </label>
        <span className="reading text-sm text-ink" aria-hidden="true">
          {text}
        </span>
      </div>
      <input
        id={id}
        type="range"
        className="vl-range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={text}
        aria-describedby={hint ? `${id}-hint` : undefined}
        style={{ ['--fill' as string]: `${pct}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {marks && (
        <div className="relative h-5 text-xs text-muted" aria-hidden="true">
          {marks.map((m) => {
            const left = ((m.value - min) / (max - min)) * 100;
            const align = left <= 0 ? 'translate-x-0' : left >= 100 ? '-translate-x-full' : '-translate-x-1/2';
            return (
              <span key={m.value} className={cx('absolute top-0 whitespace-nowrap', align)} style={{ left: `${left}%` }}>
                {m.label}
              </span>
            );
          })}
        </div>
      )}
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-sm text-muted">
          {hint}
        </p>
      )}
    </div>
  );
};
