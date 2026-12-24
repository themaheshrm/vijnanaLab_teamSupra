import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPair, checkResult, errorSources, markExam } from './marking.ts';
import type { Reading } from './marking.ts';

const good = { ammeterSeries: true, voltmeterAcross: true, polarity: true, keyInCircuit: true, rheostatVaries: true };
const R = 10;
/** Six clean readings of a 10 Ω resistor, read correctly. */
const rows = (): Reading[] =>
  [0.1, 0.16, 0.2, 0.26, 0.32, 0.4].map((i) => ({ load: 'resistor', v: +(i * R).toFixed(1), i, tv: i * R, ti: i, zV: 0, zA: 0, eyeV: 0, eyeA: 0, setup: good }));

test('Full marks for a correct exam', () => {
  const m = markExam(rows(), 10, R);
  assert.equal(m.total, m.outOf);
  assert.equal(m.outOf, 15);
});

test('Setup marks are lost when any reading was taken with a wrong circuit', () => {
  const r = rows();
  r[2] = { ...r[2], setup: { ...good, polarity: false } };
  const m = markExam(r, 10, R);
  assert.equal(m.setup.find((s) => s.key === 'polarity')!.ok, false);
  assert.equal(m.total, 14);
});

test('A reading taken without zeroing loses its mark and says why', () => {
  const r = rows();
  // Ammeter not zeroed (+1 division = +0.02 A): the student read 0.22 for a true 0.20.
  r[2] = { ...r[2], i: 0.22, zA: 1 };
  const m = markExam(r, 10, R);
  assert.equal(m.readings[2].ok, false);
  assert.match(m.readings[2].note, /not set to zero/);
});

test('A repeated point counts as one reading', () => {
  const r = rows();
  r[1] = { ...r[0], v: r[0].v, i: r[0].i };
  const m = markExam(r, 10, R);
  assert.equal(m.readings.filter((x) => x.ok).length, 5);
  assert.equal(m.readings[5].note, 'Not taken.');
});

test('Missing readings and no result lose marks', () => {
  const m = markExam(rows().slice(0, 3), null, R);
  assert.equal(m.readings.filter((x) => x.ok).length, 3);
  assert.equal(m.calc.marks, 0);
  assert.equal(m.result.marks, 0);
});

test('Result: % error against the true value', () => {
  assert.equal(markExam(rows(), 10.4, R).result.marks, 2);
  assert.equal(markExam(rows(), 10.8, R).result.marks, 1);
  assert.equal(markExam(rows(), 12, R).result.marks, 0);
});

test('Result check explains I/V and unit mistakes', () => {
  assert.equal(checkResult(10.1, 10).ok, true);
  assert.match(checkResult(0.1, 10).message, /I ÷ V/);
  assert.match(checkResult(0.01, 10).message, /units/);
  assert.match(checkResult(7, 10).message, /far along the line/);
});

test('checkPair: parallax on the voltmeter is named', () => {
  // Eye offset 0.5 → apparent shift 0.5 × 1.6 × 0.1 V = 0.08 V; the student read 2.1 for 2.0.
  const c = checkPair({ v: 2.1, i: 0.2, tv: 2.0, ti: 0.2, zV: 0, zA: 0, eyeV: 0.6, eyeA: 0 });
  assert.equal(c.i.ok, true);
  assert.match(c.v.message, /Parallax/);
});

test('Correct readings at small currents still give R within 2% (fit through the origin)', () => {
  // The readings from a real run: R = 7.2 Ω, each read to the nearest division.
  const pts: [number, number][] = [[0.8, 0.1], [0.9, 0.12], [1.0, 0.14], [1.2, 0.16], [1.4, 0.2], [1.8, 0.26]];
  const r = pts.map(([v, i]) => ({ ...rows()[0], v, i, tv: v, ti: i }));
  const m = markExam(r, Math.round(m0(r) * 10) / 10, 7.2);
  assert.ok(m.result.error! < 2, `error ${m.result.error}`);
  assert.equal(m.result.marks, 2);
});
const m0 = (r: Reading[]) => markExam(r, 1, 1).calc.slope!;

test('Error sources quote the least count against the smallest current', () => {
  const s = errorSources(rows());
  assert.match(s[0], /20% of your smallest current \(0\.10 A\)/);
});
