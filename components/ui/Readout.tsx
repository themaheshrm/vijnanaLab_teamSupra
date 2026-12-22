import React from 'react';
import { cx } from '../../lib/cx';

export interface ReadoutProps {
  label: string;
  value: string;
  unit?: string;
  /** Live: the value is changing with the apparatus. Shown in accent pink. */
  live?: boolean;
  /** Secondary line, e.g. resolution or the formula used. */
  detail?: React.ReactNode;
  size?: 'md' | 'lg';
  status?: { tone: 'neutral' | 'success' | 'warning' | 'danger'; text: string };
  className?: string;
}

const tones = {
  neutral: 'text-muted',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
};

/**
 * An instrument reading: label, monospaced tabular value, unit.
 * Continuous values are not announced on every change (that floods screen readers);
 * announce a reading when it is recorded instead.
 */
export const Readout: React.FC<ReadoutProps> = ({ label, value, unit, live, detail, size = 'md', status, className }) => (
  <div className={cx('flex flex-col gap-0.5', className)}>
    <div className="flex items-center gap-2 text-sm text-muted">
      {live && <span aria-hidden="true" className="size-2 rounded-full bg-accent" />}
      <span>{label}</span>
    </div>
    <div className="flex items-baseline gap-1.5">
      <span
        className={cx(
          'reading font-medium leading-none',
          size === 'lg' ? 'text-[2.5rem]' : 'text-2xl',
          live ? 'text-accent' : 'text-ink'
        )}
      >
        {value}
      </span>
      {unit && <span className="reading text-base text-muted">{unit}</span>}
    </div>
    {status && <p className={cx('text-sm font-medium', tones[status.tone])}>{status.text}</p>}
    {detail && <div className="text-xs text-muted">{detail}</div>}
  </div>
);
