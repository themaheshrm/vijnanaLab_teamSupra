import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button, Dialog } from '../../components/ui';
import { cx } from '../../lib/cx';

export interface BenchStep {
  title: string;
  hint: string;
  /** 0-based position, shown as a progress bar when given. */
  index?: number;
  total?: number;
  /** Extra label after the step count, e.g. "Object B" or "Trial 2". */
  context?: string;
}

export interface BenchAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  /** One line under the button: what to do to make it work. Shown while disabled. */
  reason?: string;
  icon?: React.ReactNode;
}

export interface LabBenchProps {
  apparatus: React.ReactNode;
  /** Short live status line about the apparatus (e.g. "Jaws touching object A"). */
  status?: React.ReactNode;
  step: BenchStep;
  readout: (size: 'md' | 'lg') => React.ReactNode;
  main: BenchAction;
  /** Controls in the desktop side panel. */
  controls?: React.ReactNode;
  /** Compact controls in the mobile bottom panel. */
  mobileControls?: React.ReactNode;
  /** Below the controls: reading forms, result boxes. */
  extra?: React.ReactNode;
  table?: React.ReactNode;
  chart?: React.ReactNode;
  onReset?: () => void;
  resetDescription?: string;
  /** Mobile apparatus height. Landscape apparatus (calipers) needs less. */
  mobileHeight?: 'short' | 'tall';
  apparatusLabel?: string;
}

/**
 * The lab layout shared by every interactive experiment, taken from the titration bench:
 * apparatus ~65% on desktop with a side panel (step, live reading, main action, controls, table, graph);
 * on mobile the apparatus sits on top and the reading, main action and controls in a bottom panel.
 */
export const LabBench: React.FC<LabBenchProps> = ({
  apparatus,
  status,
  step,
  readout,
  main,
  controls,
  mobileControls,
  extra,
  table,
  chart,
  onReset,
  resetDescription = 'This clears every reading in the table and resets the apparatus.',
  mobileHeight = 'tall',
  apparatusLabel = 'Apparatus',
}) => {
  const [confirm, setConfirm] = useState(false);

  const mainButton = (full: boolean) => (
    <Button variant="accent" size="lg" onClick={main.onClick} disabled={main.disabled} fullWidth={full} icon={main.icon}>
      {main.label}
    </Button>
  );
  const reason = main.disabled && main.reason ? main.reason : null;

  return (
    <div className="lg:grid lg:min-h-[calc(100dvh-7rem)] lg:grid-cols-[minmax(0,65fr)_minmax(360px,35fr)]">
      <section aria-label={apparatusLabel} className="relative border-b border-line bg-surface lg:border-b-0 lg:border-r">
        <div
          className={cx(
            'min-h-[260px] lg:sticky lg:top-[7rem] lg:h-[calc(100dvh-7rem)] lg:max-h-[900px]',
            mobileHeight === 'tall' ? 'h-[52svh]' : 'h-[40svh]'
          )}
        >
          {apparatus}
        </div>
        {status && (
          <p
            aria-live="polite"
            className="flex items-center gap-2 border-t border-line px-4 py-2 text-sm text-ink lg:absolute lg:left-3 lg:top-3 lg:max-w-[50%] lg:rounded-sm lg:border lg:bg-surface lg:px-2 lg:py-1"
          >
            {status}
          </p>
        )}
      </section>

      <aside className="flex flex-col gap-6 p-4 sm:p-6">
        <section aria-labelledby="bench-step" className="flex flex-col gap-3">
          <h2 id="bench-step" className="text-sm font-medium text-muted">
            Current step
            {step.index !== undefined && step.total !== undefined && (
              <>
                {' '}
                · <span className="reading">{step.index + 1}</span> of <span className="reading">{step.total}</span>
              </>
            )}
            {step.context && <> · {step.context}</>}
          </h2>
          {step.index !== undefined && step.total !== undefined && (
            <ol className="flex gap-1" aria-hidden="true">
              {Array.from({ length: step.total }, (_, i) => (
                <li key={i} className={cx('h-1 flex-1 rounded-sm', i < step.index! ? 'bg-primary' : i === step.index ? 'bg-accent' : 'bg-sunken')} />
              ))}
            </ol>
          )}
          <div className="border-l-[3px] border-accent pl-3">
            <p className="text-lg font-medium leading-snug text-ink">{step.title}</p>
            <p className="mt-1 text-sm text-muted">{step.hint}</p>
          </div>
        </section>

        <div className="hidden flex-col gap-3 lg:flex">
          {readout('lg')}
          {mainButton(true)}
          {reason && <p className="text-sm text-muted">{reason}</p>}
          {controls && <div className="mt-1 border-t border-line pt-4">{controls}</div>}
        </div>

        {extra}
        {table}
        {chart && <div className="border-t border-line pt-4">{chart}</div>}

        {onReset && (
          <div className="border-t border-line pt-4">
            <Button size="sm" variant="ghost" icon={<RotateCcw size={16} aria-hidden="true" />} onClick={() => setConfirm(true)}>
              Clear readings and start over
            </Button>
          </div>
        )}
        {/* Room for the fixed bottom panel on mobile */}
        <div aria-hidden="true" className="h-40 lg:hidden" />
      </aside>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line-strong bg-surface px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 lg:hidden">
        <div className="mx-auto flex max-w-xl flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">{readout('md')}</div>
            {mainButton(false)}
          </div>
          {reason && <p className="text-xs text-muted">{reason}</p>}
          {mobileControls}
        </div>
      </div>

      {onReset && (
        <Dialog
          open={confirm}
          onClose={() => setConfirm(false)}
          title="Clear readings and start over?"
          description={resetDescription}
          size="sm"
          actions={
            <>
              <Button onClick={() => setConfirm(false)}>Keep my readings</Button>
              <Button
                variant="danger"
                onClick={() => {
                  onReset();
                  setConfirm(false);
                }}
              >
                Clear and start over
              </Button>
            </>
          }
        />
      )}
    </div>
  );
};
