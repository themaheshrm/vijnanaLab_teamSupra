import React, { useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { Button, Input } from '../../components/ui';

export interface ReadingParts {
  main: string;
  division: string;
}

interface Props {
  /** e.g. "Main scale reading" and "Vernier division that lines up". */
  mainLabel: string;
  mainUnit: string;
  divisionLabel: string;
  leastCount: number;
  leastCountLabel: string;
  unit: string;
  decimals: number;
  value: ReadingParts;
  onChange: (v: ReadingParts) => void;
  /** The true reading. Hidden until the student asks to check. */
  truth: { main: number; division: number; total: number } | null;
  /** Why checking is not possible yet. */
  disabledReason?: string;
  mainStep: number;
  maxDivision: number;
}

export const parseReading = (v: ReadingParts, leastCount: number, maxDivision: number) => {
  const m = Number(v.main.replace(',', '.'));
  const d = Number(v.division);
  const mainOk = v.main.trim() !== '' && Number.isFinite(m) && m >= 0;
  const divOk = v.division.trim() !== '' && Number.isInteger(d) && d >= 0 && d <= maxDivision;
  return { mainOk, divOk, ok: mainOk && divOk, main: m, division: d, total: mainOk && divOk ? m + d * leastCount : NaN };
};

/**
 * The student reads the instrument and types the two parts of the reading.
 * The correct answer stays hidden behind "Check my reading".
 */
export const CheckReading: React.FC<Props> = ({
  mainLabel,
  mainUnit,
  divisionLabel,
  leastCount,
  leastCountLabel,
  unit,
  decimals,
  value,
  onChange,
  truth,
  disabledReason,
  mainStep,
  maxDivision,
}) => {
  const [shown, setShown] = useState<string | null>(null);
  const p = parseReading(value, leastCount, maxDivision);
  const key = truth ? `${truth.total}|${value.main}|${value.division}` : '';
  const revealed = shown === key && truth;
  const correct = revealed && p.ok && Math.abs(p.total - truth.total) < leastCount / 2;

  return (
    <section aria-labelledby="your-reading" className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
      <h2 id="your-reading" className="text-base font-semibold text-ink">
        Your reading
      </h2>
      <div className="grid grid-cols-2 gap-3">
        <Input
          label={mainLabel}
          inputMode="decimal"
          suffix={mainUnit}
          value={value.main}
          onChange={(e) => onChange({ ...value, main: e.target.value })}
          error={value.main && !p.mainOk ? 'Enter a number' : undefined}
          step={mainStep}
        />
        <Input
          label={divisionLabel}
          inputMode="numeric"
          value={value.division}
          onChange={(e) => onChange({ ...value, division: e.target.value })}
          error={value.division && !p.divOk ? `Whole number, 0 to ${maxDivision}` : undefined}
        />
      </div>
      <p className="text-sm text-ink">
        Reading = {p.mainOk ? <span className="reading">{p.main}</span> : '…'} + {p.divOk ? <span className="reading">{p.division}</span> : '…'} ×{' '}
        <span className="reading">{leastCount}</span> ={' '}
        <span className="reading font-semibold">{p.ok ? `${p.total.toFixed(decimals)} ${unit}` : '…'}</span>
        <span className="block text-xs text-muted">{leastCountLabel}</span>
      </p>
      <Button onClick={() => setShown(key)} disabled={!truth || !p.ok}>
        Check my reading
      </Button>
      {!truth && disabledReason && <p className="text-sm text-muted">{disabledReason}</p>}
      {revealed && (
        <p role="status" className="flex items-start gap-2 text-sm text-ink">
          {correct ? (
            <>
              <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
              Correct: {truth.total.toFixed(decimals)} {unit}.
            </>
          ) : (
            <>
              <XCircle size={18} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
              <span>
                Not quite. The reading is {truth.main} {mainUnit} + {truth.division} × {leastCount} = {truth.total.toFixed(decimals)} {unit}. Look at the
                magnifier again.
              </span>
            </>
          )}
        </p>
      )}
    </section>
  );
};
