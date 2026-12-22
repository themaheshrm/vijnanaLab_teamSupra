/**
 * Strong acid (HCl, in the flask) titrated with strong base (NaOH, in the burette).
 * All volumes in mL, concentrations in mol/L.
 */

export const BURETTE_CAPACITY_ML = 50;
/** One drop from a standard burette tip. */
export const DROP_ML = 0.05;
/** Burettes are read to the nearest 0.05 mL. */
export const READ_RESOLUTION_ML = 0.05;
export const ACID_VOLUME_ML = 20.0;
export const BASE_MOLARITY = 0.1;
/** Concordant titres differ by no more than this (see the lab's quiz). */
export const CONCORDANT_TOLERANCE_ML = 0.1;

const KW = 1e-14;

/**
 * Exact pH of the mixture after `baseMl` of NaOH is added to `acidMl` of HCl.
 * Uses the charge balance, so it is correct at and near the equivalence point
 * (pH 7.00 exactly at equivalence, at 25 °C).
 */
export function phAfter(baseMl: number, acidMolarity: number, acidMl = ACID_VOLUME_ML, baseMolarity = BASE_MOLARITY): number {
  const totalL = (acidMl + baseMl) / 1000;
  const nAcid = (acidMolarity * acidMl) / 1000;
  const nBase = (baseMolarity * baseMl) / 1000;
  const c = (nAcid - nBase) / totalL; // net strong-acid concentration (negative = excess base)
  const h = (c + Math.sqrt(c * c + 4 * KW)) / 2;
  return -Math.log10(h);
}

export function equivalenceVolume(acidMolarity: number, acidMl = ACID_VOLUME_ML, baseMolarity = BASE_MOLARITY) {
  return (acidMolarity * acidMl) / baseMolarity;
}

/** Fraction of phenolphthalein in its pink form (pKa about 9.4). */
export function pinkFraction(pH: number) {
  return 1 / (1 + Math.pow(10, 9.4 - pH));
}

/**
 * Visible pink strength in the flask, 0 to 1.
 * Below pH 8.2 the indicator is colourless. One or two drops past equivalence gives a faint pink;
 * about 0.5 mL past reads as deep magenta.
 */
export function pinkIntensity(pH: number, excessBaseMl: number) {
  if (pH < 8.2) return 0;
  const f = pinkFraction(pH);
  const over = Math.min(Math.max(excessBaseMl, 0) / 0.6, 1);
  return Math.min(1, 0.4 * f + 0.6 * over);
}

export type FlaskColour = 'colourless' | 'faint' | 'pink' | 'deep';

export function describeColour(intensity: number): FlaskColour {
  if (intensity <= 0.02) return 'colourless';
  if (intensity < 0.5) return 'faint';
  if (intensity < 0.8) return 'pink';
  return 'deep';
}

export const COLOUR_LABEL: Record<FlaskColour, string> = {
  colourless: 'Colourless',
  faint: 'Faint pink, stays on swirling',
  pink: 'Pink',
  deep: 'Deep pink: well past the endpoint',
};

/**
 * Stopcock opening (0 closed, 1 fully open) to flow rate in mL/s.
 * 0 to 0.08: closed. Up to 0.5: dropwise, 0.5 to 4 drops per second. Above 0.5: a stream.
 */
export function flowRate(opening: number) {
  if (opening < 0.08) return 0;
  if (opening <= 0.5) {
    const dropsPerSecond = 0.5 + ((opening - 0.08) / 0.42) * 3.5;
    return dropsPerSecond * DROP_ML;
  }
  return 0.2 + ((opening - 0.5) / 0.5) * 0.8;
}

export type FlowMode = 'closed' | 'dropwise' | 'fast';
export const flowMode = (opening: number): FlowMode => (opening < 0.08 ? 'closed' : opening <= 0.5 ? 'dropwise' : 'fast');

/** What the student reads off the scale: nearest 0.05 mL. */
export const readBurette = (level: number) => Math.round(level / READ_RESOLUTION_ML) * READ_RESOLUTION_ML;
export const formatMl = (v: number) => v.toFixed(2);

/** Unknown HCl molarity for this session, 0.0850 to 0.1150 M, to 4 decimal places. */
export const randomAcidMolarity = () => Math.round((0.085 + Math.random() * 0.03) * 10000) / 10000;

export interface TrialRow {
  trial: number;
  initial?: number;
  final?: number;
}

export const titre = (r: TrialRow) => (r.initial !== undefined && r.final !== undefined ? r.final - r.initial : undefined);

/** Indexes of rows whose titre agrees with at least one other row within tolerance. */
export function concordantRows(rows: TrialRow[]): Set<number> {
  const out = new Set<number>();
  const v = rows.map(titre);
  for (let i = 0; i < v.length; i++) {
    for (let j = i + 1; j < v.length; j++) {
      const a = v[i];
      const b = v[j];
      if (a !== undefined && b !== undefined && a > 0 && b > 0 && Math.abs(a - b) <= CONCORDANT_TOLERANCE_ML + 1e-9) {
        out.add(i);
        out.add(j);
      }
    }
  }
  return out;
}

/** M(acid) = M(base) × V(base) / V(acid), from the mean concordant titre. */
export function resultFromRows(rows: TrialRow[]) {
  const idx = concordantRows(rows);
  if (idx.size < 2) return null;
  const vols = [...idx].map((i) => titre(rows[i])!);
  const mean = vols.reduce((a, b) => a + b, 0) / vols.length;
  return { meanTitre: mean, acidMolarity: (BASE_MOLARITY * mean) / ACID_VOLUME_ML, count: vols.length };
}
