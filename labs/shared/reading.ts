/**
 * Reading checker shared by the measuring labs. Pure.
 *
 * The student types what they read. We know the true value and the values a student
 * would get from each typical mistake (zero error ignored, parallax, wrong least count,
 * wrong unit...). The first mistake that explains the typed number gives the message.
 */

export interface Mistake {
  /** The number a student would type if they made this mistake. */
  value: number;
  message: string;
  /** Own tolerance, when the mistake is on a different scale from the answer. */
  tol?: number;
}

export interface Verdict {
  ok: boolean;
  message: string;
  /** Which mistake matched, if any. */
  mistake?: number;
}

/** Parse a typed number; accepts a decimal comma. */
export function parseTyped(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '' || !/^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Judge a reading. `tol` is how close counts as the same reading (half a least count for a scale
 * read to the nearest division). Mistakes are only matched when they differ from the right answer.
 */
export function judgeReading(typed: number, correct: number, tol: number, mistakes: Mistake[], fallback: string, okText = 'Correct.'): Verdict {
  const near = (a: number, b: number) => Math.abs(a - b) <= tol + 1e-9;
  if (near(typed, correct)) return { ok: true, message: okText };
  for (let i = 0; i < mistakes.length; i++) {
    const m = mistakes[i];
    if (!Number.isFinite(m.value) || near(m.value, correct)) continue;
    if (Math.abs(typed - m.value) <= (m.tol ?? tol) + 1e-9) return { ok: false, message: m.message, mistake: i };
  }
  return { ok: false, message: fallback };
}

/** Round to the nearest multiple of a least count, without float noise. */
export const toCount = (v: number, lc: number) => Math.round(Math.round(v / lc) * lc * 1e6) / 1e6;

export interface AnalogueContext {
  /** What an ideal reader would get: the true value, rounded to the scale. */
  correct: number;
  lc: number;
  unit: string;
  /** The meter's name, e.g. "ammeter". */
  name: string;
  full: number;
  /** Extra the needle shows because it was not zeroed, in scale units. */
  zeroError: number;
  /** Apparent shift from the eye position when the reading was taken, in scale units. */
  parallax: number;
  /** The other meter's reading, to catch reading the wrong instrument. */
  other?: { value: number; name: string };
  /** Smaller unit the student might type in, e.g. mA for A. */
  subUnit?: { unit: string; factor: number };
}

/** The typical mistakes reading an analogue meter, in the order they should be blamed. */
export function analogueMistakes(c: AnalogueContext): Mistake[] {
  const divs = Math.round(c.correct / c.lc);
  const m: Mistake[] = [];
  if (c.zeroError !== 0)
    m.push({
      value: c.correct + c.zeroError,
      message: `You read the needle correctly, but the ${c.name} was not set to zero: with no current its needle sits ${c.zeroError > 0 ? 'above' : 'below'} zero. Open the key, turn the zero screw until the needle is on 0, then read again.`,
    });
  if (Math.abs(c.parallax) >= c.lc / 2) {
    m.push({
      value: c.correct + c.zeroError + c.parallax,
      message: `Parallax: your eye was not straight in front of the needle, so it seemed to point ${c.parallax > 0 ? 'higher' : 'lower'} on the scale. Move until the needle hides its own reflection in the mirror strip.`,
    });
    if (c.zeroError !== 0)
      m.push({ value: c.correct + c.parallax, message: `Parallax: your eye was not straight in front of the needle. Move until the needle hides its reflection in the mirror strip.` });
  }
  if (c.subUnit)
    m.push({
      value: c.correct * c.subUnit.factor,
      tol: (c.lc / 2) * c.subUnit.factor,
      message: `That looks like ${c.subUnit.unit}. Enter the reading in ${c.unit}: 1 ${c.unit} = ${c.subUnit.factor} ${c.subUnit.unit}.`,
    });
  if (c.other) m.push({ value: c.other.value, message: `That is the ${c.other.name}'s reading. Read the ${c.name} for this one.` });
  m.push({ value: divs, message: `That is the number of divisions. Each division is ${c.lc} ${c.unit}, so multiply the count by ${c.lc}.` });
  for (const wrong of [c.lc * 2, c.lc / 2, c.lc * 5, c.lc / 5, c.lc * 10])
    m.push({
      value: Math.round(divs * wrong * 1e6) / 1e6,
      message: `Check the least count. Between two numbered marks there are ${Math.round((c.full / 5) / c.lc)} small divisions, so each one is ${c.lc} ${c.unit}, not ${Math.round(wrong * 1e6) / 1e6} ${c.unit}.`,
    });
  m.push({ value: c.correct + c.lc, message: `Close: you are one division too high. Look again at where the needle points.` });
  m.push({ value: c.correct - c.lc, message: `Close: you are one division too low. Look again at where the needle points.` });
  return m;
}

export function checkAnalogue(typed: number, c: AnalogueContext): Verdict {
  const v = judgeReading(
    typed,
    c.correct,
    c.lc / 2,
    analogueMistakes(c),
    `Not right. Find the last numbered mark before the needle, then count the small divisions after it: each is ${c.lc} ${c.unit}.`
  );
  if (!v.ok && v.mistake === undefined && typed > c.full * 1.05) return { ok: false, message: `The ${c.name} only reads up to ${c.full} ${c.unit}. Look at the scale again.` };
  return v;
}
