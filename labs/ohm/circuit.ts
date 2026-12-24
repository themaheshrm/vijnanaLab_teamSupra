/**
 * Ohm's law bench: pure circuit physics. No UI.
 *
 * The circuit is whatever the student wired. Terminals joined by wires become nodes; every
 * part is stamped into a nodal-analysis matrix and solved. Nothing here compares the wiring
 * with a "correct layout": faults are read off the solved currents and voltages.
 */

export type PartKind = 'battery' | 'key' | 'rheostat' | 'ammeter' | 'voltmeter' | 'resistor' | 'bulb';

export const PART_TERMINALS: Record<PartKind, readonly string[]> = {
  battery: ['-', '+'],
  key: ['a', 'b'],
  rheostat: ['A', 'B', 'C'],
  ammeter: ['-', '+'],
  voltmeter: ['-', '+'],
  resistor: ['a', 'b'],
  bulb: ['a', 'b'],
};

/** A terminal id: `<part>.<terminal>`, e.g. `ammeter.+`. */
export type Term = string;
export const term = (p: PartKind, t: string): Term => `${p}.${t}`;
export const partOf = (t: Term) => t.split('.')[0] as PartKind;

export interface Wire {
  id: string;
  a: Term;
  b: Term;
}

export interface Circuit {
  parts: PartKind[];
  wires: Wire[];
  /** Plug in the key. */
  keyIn: boolean;
  fuseOk: boolean;
  /** Rheostat slider, 0 at end A to 1 at end B. */
  pos: number;
  /** The unknown resistor, ohms. */
  r: number;
}

export interface MeterSpec {
  r: number;
  full: number;
  divisions: number;
  lc: number;
  unit: string;
  name: string;
}

export const SPEC = {
  emf: 4.5, // three 1.5 V cells
  rInt: 0.6, // cells plus fuse
  fuseA: 1.0,
  rKey: 0.01,
  rheoMax: 30,
  rheoMin: 0.2, // the slider never shorts a section to exactly zero
  ammeter: { r: 0.1, full: 1, divisions: 50, lc: 0.02, unit: 'A', name: 'ammeter' } as MeterSpec,
  voltmeter: { r: 5000, full: 5, divisions: 50, lc: 0.1, unit: 'V', name: 'voltmeter' } as MeterSpec,
  /** Torch bulb, 4.5 V 0.3 A. A tungsten filament's current goes roughly as V^0.6. */
  bulb: { vRated: 4.5, iRated: 0.3, rCold: 1.5, exp: 0.6 },
} as const;

export const PART_NAME: Record<PartKind, string> = {
  battery: 'battery',
  key: 'key',
  rheostat: 'rheostat',
  ammeter: 'ammeter',
  voltmeter: 'voltmeter',
  resistor: 'resistor',
  bulb: 'bulb',
};

/* ------------------------------------------------------------------ Bulb */

export const bulbCurrent = (v: number) => {
  const { vRated, iRated, rCold, exp } = SPEC.bulb;
  const a = Math.abs(v);
  if (a < 1e-12) return 0;
  const i = Math.min(a / rCold, iRated * (a / vRated) ** exp);
  return Math.sign(v) * i;
};
export const bulbResistance = (v: number) => {
  const i = bulbCurrent(v);
  return Math.abs(i) < 1e-12 ? SPEC.bulb.rCold : Math.abs(v / i);
};

/* --------------------------------------------------------------- Netlist */

interface Res {
  a: Term;
  b: Term;
  r: number;
  /** What this branch is, for diagnosis: a part, or a rheostat section. */
  tag: string;
}

/** Linear branches for the parts on the bench. The bulb is added separately (it is not linear). */
function branches(c: Circuit): Res[] {
  const out: Res[] = [];
  const has = (p: PartKind) => c.parts.includes(p);
  if (has('key') && c.keyIn) out.push({ a: 'key.a', b: 'key.b', r: SPEC.rKey, tag: 'key' });
  if (has('rheostat')) {
    const pos = Math.min(1, Math.max(0, c.pos));
    out.push({ a: 'rheostat.A', b: 'rheostat.C', r: Math.max(SPEC.rheoMin, pos * SPEC.rheoMax), tag: 'rheostat.AC' });
    out.push({ a: 'rheostat.C', b: 'rheostat.B', r: Math.max(SPEC.rheoMin, (1 - pos) * SPEC.rheoMax), tag: 'rheostat.CB' });
  }
  if (has('ammeter')) out.push({ a: 'ammeter.+', b: 'ammeter.-', r: SPEC.ammeter.r, tag: 'ammeter' });
  if (has('voltmeter')) out.push({ a: 'voltmeter.+', b: 'voltmeter.-', r: SPEC.voltmeter.r, tag: 'voltmeter' });
  if (has('resistor')) out.push({ a: 'resistor.a', b: 'resistor.b', r: c.r, tag: 'resistor' });
  return out;
}

/** Terminals joined by wires share a node. */
export function nodeMap(c: Circuit) {
  const terms: Term[] = c.parts.flatMap((p) => PART_TERMINALS[p].map((t) => term(p, t)));
  const parent = new Map<Term, Term>(terms.map((t) => [t, t]));
  const find = (t: Term): Term => {
    let r = t;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(t, r);
    return r;
  };
  for (const w of c.wires) {
    if (!parent.has(w.a) || !parent.has(w.b)) continue;
    const ra = find(w.a);
    const rb = find(w.b);
    if (ra !== rb) parent.set(ra, rb);
  }
  const index = new Map<Term, number>();
  const roots = new Map<Term, number>();
  for (const t of terms) {
    const r = find(t);
    if (!roots.has(r)) roots.set(r, roots.size);
    index.set(t, roots.get(r)!);
  }
  return { index, n: roots.size };
}

/** Gaussian elimination with partial pivoting. Solves A x = b in place. */
export function gauss(A: number[][], b: number[]): number[] {
  const n = b.length;
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > Math.abs(A[p][k])) p = i;
    if (p !== k) {
      [A[k], A[p]] = [A[p], A[k]];
      [b[k], b[p]] = [b[p], b[k]];
    }
    const d = A[k][k];
    if (Math.abs(d) < 1e-300) continue;
    for (let i = k + 1; i < n; i++) {
      const f = A[i][k] / d;
      if (f === 0) continue;
      for (let j = k; j < n; j++) A[i][j] -= f * A[k][j];
      b[i] -= f * b[k];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j];
    x[i] = Math.abs(A[i][i]) < 1e-300 ? 0 : s / A[i][i];
  }
  return x;
}

function solveLinear(c: Circuit, nodes: ReturnType<typeof nodeMap>, bulbR: number | null): number[] {
  const { index, n } = nodes;
  if (n === 0) return [];
  const G = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const I = new Array<number>(n).fill(0);
  const stamp = (a: number, b: number, g: number) => {
    if (a === b) return;
    G[a][a] += g;
    G[b][b] += g;
    G[a][b] -= g;
    G[b][a] -= g;
  };
  for (const br of branches(c)) stamp(index.get(br.a)!, index.get(br.b)!, 1 / br.r);
  if (bulbR !== null && c.parts.includes('bulb')) stamp(index.get('bulb.a')!, index.get('bulb.b')!, 1 / bulbR);
  if (c.parts.includes('battery') && c.fuseOk) {
    const neg = index.get('battery.-')!;
    const pos = index.get('battery.+')!;
    const g = 1 / SPEC.rInt;
    stamp(neg, pos, g);
    if (neg !== pos) {
      I[pos] += SPEC.emf * g;
      I[neg] -= SPEC.emf * g;
    }
  }
  // A tiny leak to ground keeps floating parts of the circuit solvable.
  for (let i = 0; i < n; i++) G[i][i] += 1e-9;
  const ground = c.parts.includes('battery') ? index.get('battery.-')! : 0;
  G[ground] = new Array<number>(n).fill(0);
  G[ground][ground] = 1;
  I[ground] = 0;
  return gauss(G, I);
}

export interface Solution {
  /** Potential of a terminal, volts; null if its part is not on the bench. */
  v: (t: Term) => number | null;
  node: (t: Term) => number | undefined;
  /** True meter readings (what an ideal eye would read), or null if absent. */
  ammeter: number | null;
  voltmeter: number | null;
  /** Current out of the battery's + terminal. */
  batteryI: number;
  /** Current through a branch, from its first terminal to its second. */
  branchI: (tag: string) => number;
  /** The part being studied (resistor or bulb) and its voltage and current. */
  load: 'resistor' | 'bulb' | null;
  loadV: number;
  loadI: number;
  /** Bulb power as a fraction of its rating (for how bright the filament is). */
  bulbGlow: number;
  bulbR: number | null;
}

export function solve(c: Circuit): Solution {
  const nodes = nodeMap(c);
  const hasBulb = c.parts.includes('bulb');
  let bulbR: number | null = null;
  let volts: number[];
  if (hasBulb) {
    // Thevenin equivalent seen by the filament, then solve V = Vth - I(V) Rth for the bulb voltage.
    const ia = nodes.index.get('bulb.a')!;
    const ib = nodes.index.get('bulb.b')!;
    const open = solveLinear(c, nodes, null);
    const vth = open[ia] - open[ib];
    if (ia === ib || Math.abs(vth) < 1e-9) {
      bulbR = SPEC.bulb.rCold;
    } else {
      const test = solveLinear(c, nodes, 1);
      const i1 = (test[ia] - test[ib]) / 1;
      const rth = Math.abs(i1) > 1e-15 ? Math.max(0, vth / i1 - 1) : Infinity;
      if (!Number.isFinite(rth)) bulbR = SPEC.bulb.rCold;
      else {
        const target = Math.abs(vth);
        let lo = 0;
        let hi = target;
        for (let k = 0; k < 80; k++) {
          const mid = (lo + hi) / 2;
          if (mid + Math.abs(bulbCurrent(mid)) * rth > target) hi = mid;
          else lo = mid;
        }
        bulbR = bulbResistance((lo + hi) / 2);
      }
    }
    volts = solveLinear(c, nodes, bulbR);
  } else volts = solveLinear(c, nodes, null);

  const node = (t: Term) => nodes.index.get(t);
  const v = (t: Term) => {
    const i = node(t);
    return i === undefined ? null : volts[i];
  };
  const brs = branches(c);
  if (hasBulb && bulbR !== null) brs.push({ a: 'bulb.a', b: 'bulb.b', r: bulbR, tag: 'bulb' });
  const branchI = (tag: string) => {
    const br = brs.find((x) => x.tag === tag);
    if (!br) return 0;
    return (v(br.a)! - v(br.b)!) / br.r;
  };
  const has = (p: PartKind) => c.parts.includes(p);
  const ammeter = has('ammeter') ? branchI('ammeter') : null;
  const voltmeter = has('voltmeter') ? v('voltmeter.+')! - v('voltmeter.-')! : null;
  const batteryI = has('battery') && c.fuseOk ? (SPEC.emf - (v('battery.+')! - v('battery.-')!)) / SPEC.rInt : 0;
  const load = has('resistor') ? 'resistor' : has('bulb') ? 'bulb' : null;
  const loadV = load ? v(`${load}.a`)! - v(`${load}.b`)! : 0;
  const loadI = load ? branchI(load) : 0;
  const bulbGlow = hasBulb && bulbR ? Math.min(1.5, ((v('bulb.a')! - v('bulb.b')!) ** 2 / bulbR) / (SPEC.bulb.vRated * SPEC.bulb.iRated)) : 0;
  return { v, node, ammeter, voltmeter, batteryI, branchI, load, loadV, loadI, bulbGlow, bulbR };
}

/* ------------------------------------------------------------- Diagnosis */

export type IssueCode =
  | 'fuse-blown'
  | 'no-battery'
  | 'key-open'
  | 'open-loop'
  | 'voltmeter-series'
  | 'ammeter-parallel'
  | 'load-out'
  | 'no-ammeter'
  | 'ammeter-not-series'
  | 'ammeter-reversed'
  | 'no-voltmeter'
  | 'voltmeter-not-across'
  | 'voltmeter-reversed'
  | 'ammeter-over'
  | 'voltmeter-over'
  | 'no-key'
  | 'rheostat-fixed';

export interface Issue {
  code: IssueCode;
  /** fault: readings would be wrong. warn: readings are right but the method is poor. info: a state, not a mistake. */
  severity: 'fault' | 'warn' | 'info';
  text: string;
}

const branchName = (tag: string) =>
  tag === 'rheostat.AC' || tag === 'rheostat.CB' ? 'part of the rheostat' : tag === 'rheostat.AB' ? 'rheostat' : PART_NAME[tag as PartKind] ?? tag;

/** Branches whose two ends sit on the same two nodes as the given terminals. */
function acrossOf(c: Circuit, s: Solution, a: Term, b: Term, exclude: string) {
  const na = s.node(a);
  const nb = s.node(b);
  if (na === undefined || nb === undefined || na === nb) return [];
  const same = (x: Term, y: Term) => {
    const nx = s.node(x);
    const ny = s.node(y);
    return (nx === na && ny === nb) || (nx === nb && ny === na);
  };
  const list: string[] = [];
  const has = (p: PartKind) => c.parts.includes(p);
  if (has('battery') && same('battery.-', 'battery.+')) list.push('battery');
  if (has('key') && same('key.a', 'key.b')) list.push('key');
  if (has('rheostat')) {
    if (same('rheostat.A', 'rheostat.B')) list.push('rheostat.AB');
    if (same('rheostat.A', 'rheostat.C')) list.push('rheostat.AC');
    if (same('rheostat.C', 'rheostat.B')) list.push('rheostat.CB');
  }
  for (const p of ['resistor', 'bulb', 'ammeter', 'voltmeter'] as const) {
    if (has(p) && p !== exclude) {
      const [x, y] = p === 'ammeter' || p === 'voltmeter' ? [`${p}.+`, `${p}.-`] : [`${p}.a`, `${p}.b`];
      if (same(x, y)) list.push(p);
    }
  }
  return list;
}

/** Why the fuse blew, worked out from the circuit at the moment it blew. */
export function blowCause(c: Circuit, s: Solution): string {
  const amps = Math.abs(s.batteryI).toFixed(1);
  if (s.node('battery.-') !== undefined && s.node('battery.-') === s.node('battery.+'))
    return `A wire joined the battery's + and − terminals directly: a short circuit. About ${amps} A flowed and the ${SPEC.fuseA} A fuse blew.`;
  const ia = s.ammeter ?? 0;
  if (c.parts.includes('ammeter') && Math.abs(ia) >= 0.8 * Math.abs(s.batteryI)) {
    const across = acrossOf(c, s, 'ammeter.+', 'ammeter.-', 'ammeter').filter((t) => t !== 'key');
    const what = across.includes('battery') ? 'straight across the battery' : across.length ? `in parallel with the ${branchName(across[0])}` : 'with almost nothing in series to limit the current';
    return `The ammeter was connected ${what}. Its resistance is only ${SPEC.ammeter.r} Ω, so about ${amps} A rushed through it and the ${SPEC.fuseA} A fuse blew. An ammeter goes in series.`;
  }
  return `There was almost no resistance between the battery terminals, so about ${amps} A flowed and the ${SPEC.fuseA} A fuse blew.`;
}

/** Apply consequences that change the apparatus: a current over the fuse rating blows it. */
export function settle<T extends Circuit & { blowCause?: string | null }>(c: T): T {
  if (!c.fuseOk || !c.parts.includes('battery')) return c;
  const s = solve(c);
  if (Math.abs(s.batteryI) <= SPEC.fuseA) return c;
  return { ...c, fuseOk: false, blowCause: blowCause(c, s) };
}

const EPS_I = 1e-5;

/** Load current at two rheostat settings: does the slider control the current? */
function rheostatVaries(c: Circuit) {
  const a = solve({ ...c, pos: 0.05 });
  const b = solve({ ...c, pos: 0.95 });
  const ia = Math.abs(a.loadI);
  const ib = Math.abs(b.loadI);
  return Math.abs(ia - ib) > 0.05 * Math.max(ia, ib, 1e-6);
}

/**
 * Everything wrong (or worth knowing) about the circuit, most important first,
 * worked out from the solution. `blowText` is the saved reason when the fuse has blown.
 */
export function diagnose(c: Circuit, s: Solution = solve(c), blowText?: string | null): Issue[] {
  const out: Issue[] = [];
  const has = (p: PartKind) => c.parts.includes(p);
  const loadName = s.load ? PART_NAME[s.load] : 'resistor';
  if (!has('battery')) return [{ code: 'no-battery', severity: 'info', text: 'Put the battery on the bench.' }];
  if (!c.fuseOk) return [{ code: 'fuse-blown', severity: 'fault', text: blowText ?? 'The fuse has blown.' }];

  const ib = Math.abs(s.batteryI);
  if (ib < EPS_I) {
    // Would it conduct with the key in? Then the open key is the only reason.
    if (has('key') && !c.keyIn && Math.abs(solve({ ...c, keyIn: true }).batteryI) > EPS_I) {
      out.push({ code: 'key-open', severity: 'info', text: 'The key is open, so no current flows. Put the plug in to close it.' });
    } else {
      out.push({ code: 'open-loop', severity: 'fault', text: 'No current flows: there is no closed loop from the battery + terminal back to its − terminal.' });
    }
    return out;
  }

  const iv = has('voltmeter') ? s.branchI('voltmeter') : 0;
  if (has('voltmeter') && Math.abs(iv) > EPS_I && Math.abs(iv) > 0.9 * ib) {
    out.push({
      code: 'voltmeter-series',
      severity: 'fault',
      text: `The voltmeter is in series. Its ${SPEC.voltmeter.r} Ω lets only ${(Math.abs(iv) * 1000).toFixed(1)} mA through, so the ammeter hardly moves. Connect the voltmeter across the ${loadName}.`,
    });
  }

  if (has('ammeter')) {
    const across = acrossOf(c, s, 'ammeter.+', 'ammeter.-', 'ammeter').filter((t) => t !== 'key' || c.keyIn);
    if (across.length) {
      const x = branchName(across[0]);
      out.push({
        code: 'ammeter-parallel',
        severity: 'fault',
        text: `The ammeter is in parallel with the ${x}. With only ${SPEC.ammeter.r} Ω it takes almost all the current and bypasses the ${x}. An ammeter goes in series.`,
      });
    }
  }

  if (!s.load) return out;
  const il = Math.abs(s.loadI);
  if (il < EPS_I && !out.some((i) => i.code === 'voltmeter-series')) {
    out.push({ code: 'load-out', severity: 'fault', text: `No current goes through the ${loadName}: it is not part of the loop.` });
    return out;
  }

  if (!has('ammeter')) out.push({ code: 'no-ammeter', severity: 'fault', text: `Connect the ammeter in series with the ${loadName} to measure its current.` });
  else {
    const ia = Math.abs(s.ammeter ?? 0);
    // The ammeter may also carry the voltmeter's ~1 mA: that is a real, small error, not a fault.
    if (!out.some((i) => i.code === 'ammeter-parallel') && Math.abs(ia - il) > 0.03 * il + 0.002) {
      out.push({ code: 'ammeter-not-series', severity: 'fault', text: `The ammeter is not in series with the ${loadName}, so it is not reading the ${loadName}'s current.` });
    }
    if ((s.ammeter ?? 0) < -SPEC.ammeter.lc / 2) {
      out.push({ code: 'ammeter-reversed', severity: 'fault', text: 'The ammeter needle kicks backwards: current enters at its − terminal. Swap the two wires on the ammeter.' });
    }
    if ((s.ammeter ?? 0) > SPEC.ammeter.full * 1.02) {
      out.push({ code: 'ammeter-over', severity: 'fault', text: 'The ammeter needle is past full scale, against the stop. Increase the rheostat resistance.' });
    }
  }

  if (!has('voltmeter')) out.push({ code: 'no-voltmeter', severity: 'fault', text: `Connect the voltmeter across the ${loadName}.` });
  else if (!out.some((i) => i.code === 'voltmeter-series')) {
    const vm = s.voltmeter ?? 0;
    const acrossLoad = Math.abs(Math.abs(vm) - Math.abs(s.loadV)) <= Math.max(0.01 * Math.abs(s.loadV), SPEC.voltmeter.lc / 4);
    if (!acrossLoad) {
      const across = acrossOf(c, s, 'voltmeter.+', 'voltmeter.-', 'voltmeter');
      const x = across.find((t) => t !== 'ammeter') ?? across[0];
      out.push({
        code: 'voltmeter-not-across',
        severity: 'fault',
        text: x
          ? `The voltmeter is across the ${branchName(x)}, so it reads the voltage across the ${branchName(x)}, not across the ${loadName}.`
          : `The voltmeter's two wires are not on the two ends of the ${loadName}.`,
      });
    } else if (vm < -SPEC.voltmeter.lc / 2) {
      out.push({ code: 'voltmeter-reversed', severity: 'fault', text: 'The voltmeter needle kicks backwards: its + terminal is on the low-potential side. Swap its two wires.' });
    }
    if (vm > SPEC.voltmeter.full * 1.02) {
      out.push({ code: 'voltmeter-over', severity: 'fault', text: 'The voltmeter needle is past full scale. Increase the rheostat resistance.' });
    }
  }

  // Method: a key to switch off between readings, a rheostat that actually varies the current.
  if (!has('key')) out.push({ code: 'no-key', severity: 'warn', text: 'There is no key in the circuit, so you cannot switch the current off between readings and the resistor heats up.' });
  else if (Math.abs(s.branchI('key')) < 0.5 * ib) out.push({ code: 'no-key', severity: 'warn', text: 'The key is not in the path of the current, so it cannot switch the circuit off.' });

  if (!has('rheostat')) out.push({ code: 'rheostat-fixed', severity: 'warn', text: 'There is no rheostat, so you cannot change the current for more readings.' });
  else if (!rheostatVaries(c)) {
    const cNode = s.node('rheostat.C');
    const cWired = c.wires.some((w) => w.a === 'rheostat.C' || w.b === 'rheostat.C');
    out.push({
      code: 'rheostat-fixed',
      severity: 'warn',
      text:
        !cWired && cNode !== undefined
          ? 'The rheostat is connected end to end (A to B), so moving the slider changes nothing. Use one end and the slider terminal C.'
          : 'Moving the rheostat slider does not change the current. Check how it is connected.',
    });
  }
  return out;
}

/** The setup checks a practical examiner marks. */
export interface SetupMarks {
  ammeterSeries: boolean;
  voltmeterAcross: boolean;
  polarity: boolean;
  keyInCircuit: boolean;
  rheostatVaries: boolean;
}
export function setupMarks(issues: Issue[]): SetupMarks {
  const no = (...codes: IssueCode[]) => !issues.some((i) => codes.includes(i.code));
  return {
    ammeterSeries: no('no-ammeter', 'ammeter-not-series', 'ammeter-parallel', 'voltmeter-series', 'fuse-blown', 'open-loop', 'load-out'),
    voltmeterAcross: no('no-voltmeter', 'voltmeter-not-across', 'voltmeter-series', 'fuse-blown'),
    polarity: no('ammeter-reversed', 'voltmeter-reversed'),
    keyInCircuit: no('no-key'),
    rheostatVaries: no('rheostat-fixed'),
  };
}

/* ------------------------------------------------------------------ Meter */

/**
 * Where the needle points, in scale units: the true value, plus the meter's zero error
 * (in divisions, after the student's zero-screw adjustment). It stops at the pins.
 */
export function needleValue(trueValue: number, m: MeterSpec, zeroDivs: number) {
  const v = trueValue + zeroDivs * m.lc;
  return Math.min(m.full * 1.04, Math.max(-m.full * 0.04, v));
}

/** Apparent shift from parallax, in scale units, for an eye offset -1..1 from straight in front. */
export const PARALLAX_DIVS = 1.6;
export const parallaxShift = (eye: number, m: MeterSpec) => eye * PARALLAX_DIVS * m.lc;

/* --------------------------------------------------------------- Results */

/** Least-squares line y = slope·x + intercept. */
export function fitLine(pts: { x: number; y: number }[]) {
  const n = pts.length;
  if (n < 2) return null;
  const mx = pts.reduce((a, p) => a + p.x, 0) / n;
  const my = pts.reduce((a, p) => a + p.y, 0) / n;
  const sxx = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0);
  if (sxx === 0) return null;
  const slope = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / sxx;
  const intercept = my - slope * mx;
  const ssr = pts.reduce((a, p) => a + (p.y - (slope * p.x + intercept)) ** 2, 0);
  const sst = pts.reduce((a, p) => a + (p.y - my) ** 2, 0);
  return { slope, intercept, r2: sst > 0 ? 1 - ssr / sst : 1 };
}

/** Least-squares slope of a line through the origin (Ohm's law: V = 0 when I = 0). */
export function fitThroughOrigin(pts: { x: number; y: number }[]) {
  const sxx = pts.reduce((a, p) => a + p.x * p.x, 0);
  if (pts.length < 2 || sxx === 0) return null;
  return { slope: pts.reduce((a, p) => a + p.x * p.y, 0) / sxx, intercept: 0 };
}

/** How far V/I drifts across the readings: an ohmic conductor keeps it constant. */
export function ohmicSpread(pts: { v: number; i: number }[]) {
  const r = pts.filter((p) => p.i > 0).map((p) => p.v / p.i);
  if (r.length < 2) return null;
  const min = Math.min(...r);
  const max = Math.max(...r);
  return { min, max, ratio: max / min };
}

export const percentError = (measured: number, actual: number) => (Math.abs(measured - actual) / actual) * 100;

export const randomResistance = (rand = Math.random) => Math.round((5 + rand() * 10) * 10) / 10;
/** A meter's zero error, in divisions: never zero, so there is always something to check. */
export const randomZero = (rand = Math.random) => {
  const choices = [-1.5, -1, -0.5, 0.5, 1, 1.5];
  return choices[Math.floor(rand() * choices.length)];
};
