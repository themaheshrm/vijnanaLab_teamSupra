/** Pure models for the interactive labs. No UI; every number on screen comes from here. */

/* ----------------------------------------------------------- Vernier calipers */

/** 10 vernier divisions span 9 main-scale mm, so least count = 1 mm − 0.9 mm = 0.01 cm. */
export const VERNIER_LC_CM = 0.01;
export const VERNIER_DIVISIONS = 10;
export const VERNIER_SPAN_MM = 9;
export const VERNIER_MAX_CM = 10;

export const VERNIER_OBJECTS = [
  { id: 'A', name: 'Steel ball', diameterCm: 1.92 },
  { id: 'B', name: 'Brass cylinder', diameterCm: 2.47 },
  { id: 'C', name: 'Glass marble', diameterCm: 0.86 },
] as const;

/** Split a jaw opening (cm, to 0.01) into main scale reading and coinciding vernier division. */
export function vernierParts(openingCm: number) {
  const hundredths = Math.round(openingCm * 100);
  const msr = Math.floor(hundredths / 10) / 10; // cm, to the last whole mm
  const vc = hundredths % 10;
  return { msr, vc, total: hundredths / 100 };
}

/* --------------------------------------------------------------- Screw gauge */

export const SCREW_PITCH_MM = 1;
export const SCREW_DIVISIONS = 100;
export const SCREW_LC_MM = SCREW_PITCH_MM / SCREW_DIVISIONS; // 0.01 mm
export const SCREW_MAX_MM = 15;

export const SCREW_WIRES = [
  { id: 'A', name: 'Copper wire', diameterMm: 1.24 },
  { id: 'B', name: 'Nichrome wire', diameterMm: 0.57 },
  { id: 'C', name: 'Steel wire', diameterMm: 2.83 },
] as const;

/** Spindle gap (mm, to 0.01) to main scale reading and circular scale division. */
export function screwParts(gapMm: number) {
  const hundredths = Math.round(gapMm * 100);
  const msr = Math.floor(hundredths / 100); // mm
  const csr = hundredths % 100;
  return { msr, csr, total: hundredths / 100 };
}

/* ----------------------------------------------------------- Simple pendulum */

export const G = 9.8;
export const periodFor = (lengthM: number, g = G) => 2 * Math.PI * Math.sqrt(lengthM / g);
/** g from the slope of T² against L (through the origin): g = 4π² / slope. */
export const gFromSlope = (slope: number) => (4 * Math.PI * Math.PI) / slope;

/* ------------------------------------------------------------ Concave mirror */

/** Concave mirror, New Cartesian sign convention: object on the left, u < 0, f < 0. */
export const MIRROR_F_CM = -15;

/** At u = f the image is at infinity: v and m are Infinity and the other fields are meaningless. */
export interface MirrorImage {
  atInfinity: boolean;
  v: number;
  m: number;
  real: boolean;
  inverted: boolean;
  size: 'magnified' | 'same size' | 'diminished' | 'infinite';
}

/** Mirror formula 1/v + 1/u = 1/f, magnification m = −v/u. */
export function mirrorImage(u: number, f = MIRROR_F_CM): MirrorImage {
  const inv = 1 / f - 1 / u;
  if (Math.abs(inv) < 1e-9) return { atInfinity: true, v: Infinity, m: Infinity, real: false, inverted: false, size: 'infinite' };
  const v = 1 / inv;
  const m = -v / u;
  const am = Math.abs(m);
  return { atInfinity: false, v, m, real: v < 0, inverted: m < 0, size: Math.abs(am - 1) < 0.005 ? 'same size' : am > 1 ? 'magnified' : 'diminished' };
}

/* ---------------------------------------------------------------- Ohm's law */

export const OHM_MAX_V = 10;
export const randomResistance = () => Math.round((8 + Math.random() * 7) * 10) / 10; // 8.0 to 15.0 Ω
/** Ammeter reads to 0.01 A. */
export const currentFor = (v: number, r: number) => Math.round((v / r) * 100) / 100;

/* -------------------------------------------------------------- Logic gates */

export type Gate = 'AND' | 'OR' | 'NOT' | 'NAND' | 'NOR' | 'XOR';
export const GATES: Gate[] = ['AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR'];
export const gateInputs = (g: Gate) => (g === 'NOT' ? 1 : 2);
export function gateOut(g: Gate, a: boolean, b: boolean) {
  switch (g) {
    case 'AND':
      return a && b;
    case 'OR':
      return a || b;
    case 'NOT':
      return !a;
    case 'NAND':
      return !(a && b);
    case 'NOR':
      return !(a || b);
    case 'XOR':
      return a !== b;
  }
}
export const GATE_EXPR: Record<Gate, string> = {
  AND: 'Y = A · B',
  OR: 'Y = A + B',
  NOT: 'Y = A̅',
  NAND: 'Y = (A · B)̅',
  NOR: 'Y = (A + B)̅',
  XOR: 'Y = A ⊕ B',
};

/* -------------------------------------------------------------- Bubble sort */

export interface SortState {
  arr: number[];
  pass: number; // passes completed
  j: number; // index of the left element being compared
  comparisons: number;
  swaps: number;
  swappedThisPass: boolean;
  done: boolean;
  /** Last action, for the step description. */
  last: { kind: 'start' } | { kind: 'compare'; i: number; swapped: boolean; a: number; b: number } | { kind: 'pass'; pass: number; swaps: number } | { kind: 'done' };
  log: { pass: number; comparisons: number; swaps: number; arr: number[] }[];
  passStart: { comparisons: number; swaps: number };
}

export const newSort = (arr: number[]): SortState => ({
  arr,
  pass: 0,
  j: 0,
  comparisons: 0,
  swaps: 0,
  swappedThisPass: false,
  done: false,
  last: { kind: 'start' },
  log: [],
  passStart: { comparisons: 0, swaps: 0 },
});

export const randomArray = (n = 8) => Array.from({ length: n }, () => 5 + Math.floor(Math.random() * 95));

/** One comparison of bubble sort (with the early exit when a pass makes no swaps). */
export function sortStep(s: SortState): SortState {
  if (s.done) return s;
  const n = s.arr.length;
  const arr = [...s.arr];
  const i = s.j;
  const a = arr[i];
  const b = arr[i + 1];
  const swap = a > b;
  if (swap) [arr[i], arr[i + 1]] = [b, a];
  const comparisons = s.comparisons + 1;
  const swaps = s.swaps + (swap ? 1 : 0);
  const swappedThisPass = s.swappedThisPass || swap;
  const endOfPass = i + 1 >= n - 1 - s.pass;
  if (!endOfPass) {
    return { ...s, arr, j: i + 1, comparisons, swaps, swappedThisPass, last: { kind: 'compare', i, swapped: swap, a, b } };
  }
  const pass = s.pass + 1;
  const log = [...s.log, { pass, comparisons: comparisons - s.passStart.comparisons, swaps: swaps - s.passStart.swaps, arr: [...arr] }];
  const done = !swappedThisPass || pass >= n - 1;
  return {
    ...s,
    arr,
    j: 0,
    pass,
    comparisons,
    swaps,
    swappedThisPass: false,
    done,
    log,
    passStart: { comparisons, swaps },
    last: done ? { kind: 'done' } : { kind: 'pass', pass, swaps: swaps - s.passStart.swaps },
  };
}

/* --------------------------------------------------------------- Unit circle */

export function trig(deg: number) {
  const r = (deg * Math.PI) / 180;
  const s = Math.sin(r);
  const c = Math.cos(r);
  const clean = (x: number) => (Math.abs(x) < 1e-12 ? 0 : x);
  return { sin: clean(s), cos: clean(c), tan: Math.abs(c) < 1e-9 ? null : clean(s / c) };
}
export const quadrant = (deg: number) => {
  const d = ((deg % 360) + 360) % 360;
  if (d % 90 === 0) return null;
  return d < 90 ? 'I' : d < 180 ? 'II' : d < 270 ? 'III' : 'IV';
};
