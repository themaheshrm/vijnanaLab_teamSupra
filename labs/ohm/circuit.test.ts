import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Circuit, PartKind, Wire } from './circuit.ts';
import { SPEC, diagnose, fitLine, needleValue, ohmicSpread, settle, setupMarks, solve } from './circuit.ts';
import { checkAnalogue } from '../shared/reading.ts';

const ALL: PartKind[] = ['battery', 'key', 'rheostat', 'ammeter', 'voltmeter', 'resistor'];
let n = 0;
const w = (a: string, b: string): Wire => ({ id: `w${n++}`, a, b });

/** battery+ → key → rheostat A..C → ammeter(+ −) → resistor → battery−, voltmeter across the resistor. */
const correctWires = (): Wire[] => [
  w('battery.+', 'key.a'),
  w('key.b', 'rheostat.A'),
  w('rheostat.C', 'ammeter.+'),
  w('ammeter.-', 'resistor.a'),
  w('resistor.b', 'battery.-'),
  w('voltmeter.+', 'resistor.a'),
  w('voltmeter.-', 'resistor.b'),
];
const circuit = (over: Partial<Circuit> = {}): Circuit => ({ parts: ALL, wires: correctWires(), keyIn: true, fuseOk: true, pos: 0.5, r: 10, ...over });
const codes = (c: Circuit) => diagnose(c).map((i) => i.code);

/** Slide the rheostat until the voltmeter reads `target` volts. */
function posFor(c: Circuit, target: number) {
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if ((solve({ ...c, pos: mid }).voltmeter ?? 0) > target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

test('Check value: 10 Ω resistor at 2 V gives 0.20 A', () => {
  const c = circuit();
  const pos = posFor(c, 2);
  const s = solve({ ...c, pos });
  assert.ok(Math.abs((s.voltmeter ?? 0) - 2) < 1e-6);
  // The ammeter also carries the voltmeter's 0.4 mA: still 0.20 A to the meter's 0.02 A least count.
  assert.ok(Math.abs((s.ammeter ?? 0) - 0.2) < 0.001, `ammeter ${s.ammeter}`);
  assert.ok(Math.abs(s.loadI - 0.2) < 1e-6);
  assert.deepEqual(codes({ ...c, pos }), []);
});

test('Correct circuit: no faults, all setup marks', () => {
  const c = circuit();
  const issues = diagnose(c);
  assert.deepEqual(issues, []);
  assert.deepEqual(setupMarks(issues), { ammeterSeries: true, voltmeterAcross: true, polarity: true, keyInCircuit: true, rheostatVaries: true });
});

test('Rheostat changes the current: more resistance, less current', () => {
  const a = solve(circuit({ pos: 0.1 })).ammeter!;
  const b = solve(circuit({ pos: 0.9 })).ammeter!;
  assert.ok(a > b);
  assert.ok(a < SPEC.ammeter.full && b > 0.05);
});

test('Open key gives zero current and says the key is open', () => {
  const c = circuit({ keyIn: false });
  const s = solve(c);
  assert.ok(Math.abs(s.ammeter!) < 1e-6);
  assert.ok(Math.abs(s.voltmeter!) < 1e-6);
  assert.deepEqual(codes(c), ['key-open']);
});

test('Ammeter straight across the battery blows the fuse', () => {
  const c = circuit({ wires: [w('ammeter.+', 'battery.+'), w('ammeter.-', 'battery.-')] });
  const s = solve(c);
  assert.ok(Math.abs(s.batteryI) > SPEC.fuseA, `battery current ${s.batteryI}`);
  const after = settle({ ...c, blowCause: null });
  assert.equal(after.fuseOk, false);
  assert.match(after.blowCause!, /straight across the battery/);
  // With the fuse gone, nothing flows.
  assert.equal(solve(after).batteryI, 0);
  assert.deepEqual(codes(after), ['fuse-blown']);
});

test('Ammeter in parallel with the resistor at low rheostat resistance blows the fuse', () => {
  const wires = [
    w('battery.+', 'key.a'),
    w('key.b', 'rheostat.A'),
    w('rheostat.C', 'resistor.a'),
    w('resistor.b', 'battery.-'),
    w('ammeter.+', 'resistor.a'),
    w('ammeter.-', 'resistor.b'),
  ];
  const after = settle({ ...circuit({ wires, pos: 0 }), blowCause: null });
  assert.equal(after.fuseOk, false);
  assert.match(after.blowCause!, /in parallel with the resistor/);
});

test('Ammeter in parallel with the resistor at high rheostat resistance bypasses it', () => {
  const wires = [
    w('battery.+', 'key.a'),
    w('key.b', 'rheostat.A'),
    w('rheostat.C', 'resistor.a'),
    w('resistor.b', 'battery.-'),
    w('ammeter.+', 'resistor.a'),
    w('ammeter.-', 'resistor.b'),
    w('voltmeter.+', 'resistor.a'),
    w('voltmeter.-', 'resistor.b'),
  ];
  const c = circuit({ wires, pos: 1 });
  assert.equal(settle(c).fuseOk, true);
  const s = solve(c);
  assert.ok(s.loadI <= 0.011 * (s.ammeter ?? 0), 'resistor is bypassed');
  assert.ok((s.voltmeter ?? 1) < 0.02, 'voltmeter reads almost nothing (about 1% of normal)');
  assert.ok(codes(c).includes('ammeter-parallel'));
});

test('Voltmeter in series gives almost no current', () => {
  const wires = [
    w('battery.+', 'key.a'),
    w('key.b', 'rheostat.A'),
    w('rheostat.C', 'ammeter.+'),
    w('ammeter.-', 'voltmeter.+'),
    w('voltmeter.-', 'resistor.a'),
    w('resistor.b', 'battery.-'),
  ];
  const c = circuit({ wires });
  const s = solve(c);
  assert.ok((s.ammeter ?? 1) < 0.001, `ammeter ${s.ammeter}`);
  assert.ok((s.voltmeter ?? 0) > 4.4, 'voltmeter reads nearly the whole EMF');
  assert.equal(codes(c)[0], 'voltmeter-series');
  assert.equal(setupMarks(diagnose(c)).voltmeterAcross, false);
});

test('Reversed ammeter deflects backwards', () => {
  const wires = correctWires().map((x) => (x.a === 'rheostat.C' ? { ...x, b: 'ammeter.-' } : x.a === 'ammeter.-' ? { ...x, a: 'ammeter.+' } : x));
  const c = circuit({ wires });
  const s = solve(c);
  assert.ok((s.ammeter ?? 0) < -0.05);
  assert.ok(needleValue(s.ammeter!, SPEC.ammeter, 0) < 0);
  assert.ok(needleValue(-5, SPEC.ammeter, 0) >= -SPEC.ammeter.full * 0.04, 'needle stops at the pin');
  assert.ok(codes(c).includes('ammeter-reversed'));
  assert.equal(setupMarks(diagnose(c)).polarity, false);
});

test('Reversed voltmeter deflects backwards', () => {
  const wires = correctWires().map((x) => (x.a === 'voltmeter.+' ? { ...x, a: 'voltmeter.-' } : x.a === 'voltmeter.-' ? { ...x, a: 'voltmeter.+' } : x));
  const c = circuit({ wires });
  assert.ok((solve(c).voltmeter ?? 0) < -0.5);
  assert.ok(codes(c).includes('voltmeter-reversed'));
});

test('Voltmeter across the rheostat reads the rheostat voltage', () => {
  const wires = correctWires().filter((x) => !x.a.startsWith('voltmeter')).concat([w('voltmeter.+', 'rheostat.A'), w('voltmeter.-', 'rheostat.C')]);
  const c = circuit({ wires });
  const d = diagnose(c);
  assert.equal(d[0].code, 'voltmeter-not-across');
  assert.match(d[0].text, /rheostat/);
});

test('Rheostat end to end: slider changes nothing', () => {
  const wires = correctWires().map((x) => (x.a === 'rheostat.C' ? { ...x, a: 'rheostat.B' } : x));
  const c = circuit({ wires });
  assert.ok(Math.abs(solve({ ...c, pos: 0.1 }).ammeter! - solve({ ...c, pos: 0.9 }).ammeter!) < 1e-9);
  const d = diagnose(c);
  assert.deepEqual(d.map((i) => i.code), ['rheostat-fixed']);
  assert.match(d[0].text, /end to end/);
});

test('Rheostat as a potential divider is a valid circuit', () => {
  const wires = [
    w('battery.+', 'key.a'),
    w('key.b', 'rheostat.A'),
    w('rheostat.B', 'battery.-'),
    w('rheostat.C', 'ammeter.+'),
    w('ammeter.-', 'resistor.a'),
    w('resistor.b', 'rheostat.B'),
    w('voltmeter.+', 'resistor.a'),
    w('voltmeter.-', 'resistor.b'),
  ];
  const c = circuit({ wires });
  assert.deepEqual(codes(c), []);
  // Near end B the resistor gets almost nothing; near A, almost the whole battery.
  assert.ok(solve({ ...c, pos: 1 }).voltmeter! < 0.2);
  assert.ok(solve({ ...c, pos: 0 }).voltmeter! > 3.5);
});

test('No key in the circuit is a method warning, not a fault', () => {
  const wires = correctWires()
    .filter((x) => !x.a.startsWith('key') && !x.b.startsWith('key'))
    .concat([w('battery.+', 'rheostat.A')]);
  const c = circuit({ wires, parts: ALL.filter((p) => p !== 'key') });
  const d = diagnose(c);
  assert.deepEqual(d.map((i) => i.code), ['no-key']);
  assert.equal(d[0].severity, 'warn');
});

test('A wire across the battery terminals is a short circuit that blows the fuse', () => {
  const after = settle({ ...circuit({ wires: [w('battery.+', 'battery.-')] }), blowCause: null });
  assert.equal(after.fuseOk, false);
  assert.match(after.blowCause!, /short circuit/);
});

test('Incomplete loop: no current and no NaN', () => {
  const c = circuit({ wires: correctWires().slice(0, 3) });
  const s = solve(c);
  assert.ok(Number.isFinite(s.ammeter!) && Math.abs(s.ammeter!) < 1e-6);
  assert.ok(Number.isFinite(s.voltmeter!));
  assert.deepEqual(codes(c), ['open-loop']);
  // Nothing on the bench but the battery.
  assert.ok(Number.isFinite(solve({ ...c, parts: ['battery'], wires: [] }).batteryI));
});

test('Filament bulb is non-ohmic: V/I rises with V', () => {
  const wires = correctWires().map((x) => ({ ...x, a: x.a.replace('resistor', 'bulb'), b: x.b.replace('resistor', 'bulb') }));
  const c = circuit({ wires, parts: ALL.map((p) => (p === 'resistor' ? 'bulb' : p)) });
  assert.deepEqual(codes(c), []);
  const pts = [0, 0.2, 0.4, 0.6, 0.8, 1].map((pos) => {
    const s = solve({ ...c, pos });
    return { v: s.loadV, i: s.loadI };
  });
  const spread = ohmicSpread(pts)!;
  assert.ok(spread.ratio > 1.5, `V/I ratio ${spread.ratio}`);
  // Hotter filament: brighter at low rheostat resistance.
  assert.ok(solve({ ...c, pos: 0 }).bulbGlow > solve({ ...c, pos: 1 }).bulbGlow);
  // Bulb solution is self-consistent: I matches the filament law at its own voltage.
  const s = solve({ ...c, pos: 0.3 });
  assert.ok(Math.abs(s.loadV / s.bulbR! - s.loadI) < 1e-9);
});

test('Resistor is ohmic: V/I stays constant and the slope of V against I is R', () => {
  const c = circuit({ r: 12.3 });
  const pts = [0, 0.2, 0.4, 0.6, 0.8, 1].map((pos) => {
    const s = solve({ ...c, pos });
    return { x: s.loadI, y: s.loadV, v: s.loadV, i: s.loadI };
  });
  assert.ok(ohmicSpread(pts)!.ratio < 1.0001);
  assert.ok(Math.abs(fitLine(pts)!.slope - 12.3) < 1e-6);
});

/* --------------------------------------------------------- Reading checks */

const ctx = { correct: 0.2, lc: 0.02, unit: 'A', name: 'ammeter', full: 1, zeroError: 0, parallax: 0, subUnit: { unit: 'mA', factor: 1000 } };

test('Reading check: right value passes, to half a division', () => {
  assert.equal(checkAnalogue(0.2, ctx).ok, true);
  assert.equal(checkAnalogue(0.2, { ...ctx, correct: 0.207 }).ok, true);
  assert.equal(checkAnalogue(0.22, { ...ctx, correct: 0.207 }).ok, false);
});

test('Reading check: names the exact mistake', () => {
  assert.match(checkAnalogue(0.24, { ...ctx, zeroError: 0.04 }).message, /not set to zero/);
  assert.match(checkAnalogue(0.23, { ...ctx, parallax: 0.03 }).message, /Parallax/);
  assert.match(checkAnalogue(200, ctx).message, /mA/);
  // Typed to the nearest mA, not exactly 1000 × the true value.
  assert.match(checkAnalogue(105, { ...ctx, correct: 0.1049 }).message, /mA/);
  assert.match(checkAnalogue(10, ctx).message, /number of divisions/);
  assert.match(checkAnalogue(0.4, ctx).message, /least count/);
  assert.match(checkAnalogue(2, { ...ctx, other: { value: 2, name: 'voltmeter' } }).message, /voltmeter's reading/);
  assert.match(checkAnalogue(0.22, ctx).message, /one division too high/);
  assert.match(checkAnalogue(0.5, ctx).message, /numbered mark/);
});
