/** Ohm's law: checking a recorded reading, the result, and marking the practical exam. Pure. */
import { SPEC, fitThroughOrigin, parallaxShift, percentError } from './circuit.ts';
import type { SetupMarks } from './circuit.ts';
import { checkAnalogue, judgeReading } from '../shared/reading.ts';
import type { Verdict } from '../shared/reading.ts';

/** One recorded reading: what the student typed and what the meters really showed. */
export interface Reading {
  load: 'resistor' | 'bulb';
  /** Typed by the student. */
  v: number;
  i: number;
  /** True values (ideal eye, zeroed meters). */
  tv: number;
  ti: number;
  /** Zero error left in each meter, divisions, and eye offsets, when it was read. */
  zV: number;
  zA: number;
  eyeV: number;
  eyeA: number;
  setup: SetupMarks;
}

export function checkPair(r: Pick<Reading, 'v' | 'i' | 'tv' | 'ti' | 'zV' | 'zA' | 'eyeV' | 'eyeA'>): { v: Verdict; i: Verdict } {
  return {
    v: checkAnalogue(r.v, {
      correct: r.tv,
      lc: SPEC.voltmeter.lc,
      unit: 'V',
      name: 'voltmeter',
      full: SPEC.voltmeter.full,
      zeroError: r.zV * SPEC.voltmeter.lc,
      parallax: parallaxShift(r.eyeV, SPEC.voltmeter),
      other: { value: r.ti, name: 'ammeter' },
      subUnit: { unit: 'mV', factor: 1000 },
    }),
    i: checkAnalogue(r.i, {
      correct: r.ti,
      lc: SPEC.ammeter.lc,
      unit: 'A',
      name: 'ammeter',
      full: SPEC.ammeter.full,
      zeroError: r.zA * SPEC.ammeter.lc,
      parallax: parallaxShift(r.eyeA, SPEC.ammeter),
      other: { value: r.tv, name: 'voltmeter' },
      subUnit: { unit: 'mA', factor: 1000 },
    }),
  };
}

/** The resistance from the slope of the best line through the origin of V (up) against I (across). */
export function slopeR(rows: Reading[]) {
  const pts = rows.filter((r) => r.load === 'resistor').map((r) => ({ x: r.i, y: r.v }));
  return fitThroughOrigin(pts);
}

/** Check the R a student typed against the slope of their own graph. */
export function checkResult(typed: number, slope: number): Verdict {
  return judgeReading(
    typed,
    slope,
    0.03 * Math.abs(slope),
    [
      { value: 1 / slope, tol: 0.03 / Math.abs(slope), message: 'That is I ÷ V. Resistance is V ÷ I: the rise in V (up the graph) over the run in I (across).' },
      { value: slope / 1000, tol: Math.abs(slope) * 3e-5, message: 'Check your units: with V in volts and I in amperes, R comes out in ohms.' },
      { value: slope * 1000, tol: Math.abs(slope) * 30, message: 'That looks like the current was taken in milliamperes. Use amperes: R = ΔV ÷ ΔI in V/A = Ω.' },
    ],
    'Not quite. Draw the best straight line through the origin, then take V ÷ I at a point far along the line, not at one reading.',
    'Right: that matches the slope of your best-fit line.'
  );
}

export const SETUP_TEXT: Record<keyof SetupMarks, { label: string; why: string }> = {
  ammeterSeries: { label: 'Ammeter in series with R', why: 'The ammeter must carry the same current as the resistor.' },
  voltmeterAcross: { label: 'Voltmeter across R', why: 'The voltmeter must be connected across the two ends of the resistor.' },
  polarity: { label: 'Meter polarity', why: 'Current must enter each meter at its + terminal, or the needle kicks backwards.' },
  keyInCircuit: { label: 'Key in the circuit', why: 'A key in the loop lets you switch off between readings so R does not heat.' },
  rheostatVaries: { label: 'Rheostat varies the current', why: 'Use one end and the slider terminal so the current can be changed.' },
};

export interface ExamMarks {
  setup: { key: keyof SetupMarks; ok: boolean }[];
  readings: { n: number; ok: boolean; note: string }[];
  calc: { marks: number; slope: number | null; note: string };
  result: { marks: number; error: number | null; note: string };
  total: number;
  outOf: number;
}

export const EXAM_READINGS = 6;

export function markExam(rows: Reading[], typedR: number | null, trueR: number): ExamMarks {
  const all = rows.filter((r) => r.load === 'resistor');
  // A point recorded twice (same rheostat setting) is one reading, not two.
  const res = all.filter((r, k) => !all.slice(0, k).some((q) => Math.abs(q.ti - r.ti) < SPEC.ammeter.lc / 2 && Math.abs(q.tv - r.tv) < SPEC.voltmeter.lc / 2));
  const keys = Object.keys(SETUP_TEXT) as (keyof SetupMarks)[];
  const setup = keys.map((key) => ({ key, ok: res.length > 0 && res.every((r) => r.setup[key]) }));
  const readings = Array.from({ length: EXAM_READINGS }, (_, k) => {
    const r = res[k];
    if (!r) return { n: k + 1, ok: false, note: 'Not taken.' };
    const c = checkPair(r);
    const ok = c.v.ok && c.i.ok;
    return { n: k + 1, ok, note: ok ? 'Both readings right.' : [!c.v.ok && `V: ${c.v.message}`, !c.i.ok && `I: ${c.i.message}`].filter(Boolean).join(' ') };
  });
  const fit = slopeR(rows);
  let calc: ExamMarks['calc'];
  if (!fit) calc = { marks: 0, slope: null, note: 'At least two resistor readings are needed for a slope.' };
  else if (typedR === null) calc = { marks: 0, slope: fit.slope, note: 'No value of R was given.' };
  else {
    const e = percentError(typedR, fit.slope);
    calc =
      e <= 3
        ? { marks: 2, slope: fit.slope, note: 'Your R matches the slope of your own graph.' }
        : e <= 10
          ? { marks: 1, slope: fit.slope, note: `Your R is ${e.toFixed(0)}% from the slope of your own graph. Read V and I at a point far along your best line through the origin.` }
          : { marks: 0, slope: fit.slope, note: checkResult(typedR, fit.slope).message };
  }
  let result: ExamMarks['result'];
  if (typedR === null) result = { marks: 0, error: null, note: 'No result given.' };
  else {
    const e = percentError(typedR, trueR);
    result = { marks: e <= 5 ? 2 : e <= 10 ? 1 : 0, error: e, note: e <= 5 ? 'Within 5% of the true value.' : e <= 10 ? 'Within 10% of the true value.' : 'More than 10% from the true value.' };
  }
  const total = setup.filter((s) => s.ok).length + readings.filter((r) => r.ok).length + calc.marks + result.marks;
  return { setup, readings, calc, result, total, outOf: keys.length + EXAM_READINGS + 2 + 2 };
}

/** Likely error sources, worked out from this student's own readings. */
export function errorSources(rows: Reading[]): string[] {
  const res = rows.filter((r) => r.load === 'resistor');
  const out: string[] = [];
  const minI = Math.min(...res.map((r) => r.i).filter((i) => i > 0));
  if (Number.isFinite(minI))
    out.push(
      `Least count: the ammeter reads to ${SPEC.ammeter.lc} A, which is ${((SPEC.ammeter.lc / minI) * 100).toFixed(0)}% of your smallest current (${minI.toFixed(2)} A). Larger currents give a smaller relative error.`
    );
  if (res.some((r) => Math.abs(r.zA) > 0.01 || Math.abs(r.zV) > 0.01)) out.push('Zero error: a needle was not on zero before you started, so every reading from that meter is shifted.');
  out.push('Parallax: unless your eye hid the needle’s reflection in the mirror strip, the needle seems to sit on the wrong division.');
  out.push('Heating: current warms the coil and its resistance rises. Open the key between readings.');
  out.push(`The voltmeter (${SPEC.voltmeter.r} Ω) draws about ${((2 / SPEC.voltmeter.r) * 1000).toFixed(1)} mA at 2 V, which also flows through the ammeter, so I reads slightly high.`);
  return out;
}
