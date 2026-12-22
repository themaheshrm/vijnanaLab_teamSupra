import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ACID_VOLUME_ML,
  BURETTE_CAPACITY_ML,
  DROP_ML,
  TrialRow,
  describeColour,
  equivalenceVolume,
  flowMode,
  flowRate,
  phAfter,
  pinkIntensity,
  randomAcidMolarity,
  readBurette,
} from './model';

export interface CurvePoint {
  v: number;
  pH: number;
}

interface Persisted {
  acidMolarity: number;
  rinsed: boolean;
  /** Flask holds acid + indicator for the current trial. */
  flaskReady: boolean;
  pipetted: boolean;
  indicator: boolean;
  /** Burette reading at the liquid surface (mL from the top mark), null when empty. */
  level: number | null;
  /** NaOH added to the current flask, mL. */
  added: number;
  rows: TrialRow[];
  curve: CurvePoint[];
}

interface Transient {
  opening: number;
  /** Start times (ms) of drops in flight. */
  drops: number[];
  /** Transient pink where a drop lands, 0 to 1. Fades as the flask is swirled. */
  flash: number;
}

export const DROP_FALL_MS = 320;
const STORAGE_KEY = 'vl:c1:titration:v1';

const fresh = (): Persisted => ({
  acidMolarity: randomAcidMolarity(),
  rinsed: false,
  flaskReady: false,
  pipetted: false,
  indicator: false,
  level: null,
  added: 0,
  rows: [],
  curve: [],
});

const load = (): Persisted => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Persisted;
      if (typeof p.acidMolarity === 'number' && Array.isArray(p.rows)) return p;
    }
  } catch {
    /* ignore corrupt storage */
  }
  return fresh();
};

export type StepId = 'rinse' | 'pipette' | 'indicator' | 'initial' | 'titrate' | 'final' | 'done';

export type RecordResult =
  | { kind: 'initial'; value: number; trial: number }
  | { kind: 'final'; value: number; trial: number; colour: ReturnType<typeof describeColour> }
  | { kind: 'none' };

export function useTitration(reducedMotion: boolean) {
  const [s, setS] = useState<Persisted>(load);
  const [t, setT] = useState<Transient>({ opening: 0, drops: [], flash: 0 });

  const sRef = useRef(s);
  sRef.current = s;
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  }, [s]);

  const veq = equivalenceVolume(s.acidMolarity);
  const pH = s.pipetted ? phAfter(s.added, s.acidMolarity) : NaN;
  const intensity = s.pipetted && s.indicator ? pinkIntensity(pH, s.added - veq) : 0;
  const colour = describeColour(intensity);

  const current = s.rows[s.rows.length - 1];
  const step: StepId = !s.rinsed
    ? 'rinse'
    : !s.pipetted
      ? 'pipette'
      : !s.indicator
        ? 'indicator'
        : !current || current.final !== undefined
          ? current?.final !== undefined && !s.flaskReady
            ? 'done'
            : 'initial'
          : colour === 'colourless'
            ? 'titrate'
            : 'final';

  // Flow is allowed only while titrating a recorded trial.
  const canFlow = (step === 'titrate' || step === 'final') && s.level !== null && s.level < BURETTE_CAPACITY_ML;
  const reading = s.level === null ? null : readBurette(s.level);
  const canFlowRef = useRef(canFlow);
  canFlowRef.current = canFlow;
  // Undo is offered only for the reading just taken, before a new flask is set up.
  const canUndo = !!current && !(current.final !== undefined && s.flaskReady);

  /** Add base to the flask, extend the curve, and stop at the 50 mL mark. */
  const addVolume = useCallback((dv: number) => {
    setS((prev) => {
      if (prev.level === null) return prev;
      const room = BURETTE_CAPACITY_ML - prev.level;
      const d = Math.min(dv, room);
      if (d <= 0) return prev;
      const added = prev.added + d;
      const last = prev.curve[prev.curve.length - 1];
      const curve =
        !last || added - last.v >= DROP_ML - 1e-9
          ? [...prev.curve, { v: added, pH: phAfter(added, prev.acidMolarity) }]
          : prev.curve;
      return { ...prev, level: prev.level + d, added, curve };
    });
  }, []);

  const flashFor = (added: number, acidMolarity: number) => {
    const gap = equivalenceVolume(acidMolarity) - added;
    // Within 1 mL of the endpoint, each drop leaves a pink swirl that fades.
    return gap > 0 && gap < 1 ? 0.25 + 0.6 * (1 - gap) : 0;
  };

  // Animation and flow loop. Runs only while something is moving.
  const active = t.opening >= 0.08 || t.drops.length > 0 || t.flash > 0.01;
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let last = performance.now();
    let dropClock = 0;
    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      const cur = tRef.current;
      const st = sRef.current;
      const rate = canFlowRef.current ? flowRate(cur.opening) : 0;
      if (rate > 0) addVolume(rate * dt);

      let drops = cur.drops.filter((d) => now - d < DROP_FALL_MS);
      let flash = cur.flash * Math.pow(0.5, dt / 0.45); // half-life 0.45 s: the swirl clears
      const mode = flowMode(cur.opening);
      if (rate > 0 && mode === 'dropwise') {
        dropClock += dt;
        const interval = DROP_ML / rate;
        if (dropClock >= interval) {
          dropClock = 0;
          if (!reducedMotion) drops = [...drops, now];
          flash = Math.max(flash, flashFor(st.added, st.acidMolarity));
        }
      } else if (rate > 0 && mode === 'fast') {
        flash = Math.max(flash, flashFor(st.added, st.acidMolarity) * 0.8);
      }
      if (reducedMotion) flash = 0;
      if (st.level !== null && st.level >= BURETTE_CAPACITY_ML - 1e-9 && cur.opening > 0) {
        setT({ opening: 0, drops, flash });
      } else {
        setT((p) => ({ ...p, drops, flash }));
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [active, addVolume, reducedMotion]);

  // Close the stopcock whenever flow is no longer allowed.
  useEffect(() => {
    if (!canFlow && t.opening > 0) setT((p) => ({ ...p, opening: 0 }));
  }, [canFlow, t.opening]);

  const setOpening = useCallback((o: number) => {
    setT((p) => ({ ...p, opening: Math.max(0, Math.min(1, o)) }));
  }, []);

  const addDrop = useCallback(() => {
    if (!canFlowRef.current) return;
    const st = sRef.current;
    const f = flashFor(st.added, st.acidMolarity);
    if (reducedMotion) {
      addVolume(DROP_ML);
      return;
    }
    setT((p) => ({ ...p, drops: [...p.drops, performance.now()] }));
    window.setTimeout(() => {
      addVolume(DROP_ML);
      setT((p) => ({ ...p, flash: Math.max(p.flash, f) }));
    }, DROP_FALL_MS);
  }, [addVolume, reducedMotion]);

  const rinseAndFill = useCallback(() => setS((p) => ({ ...p, rinsed: true, level: 0 })), []);

  const pipette = useCallback(
    () =>
      setS((p) => ({ ...p, pipetted: true, flaskReady: true, added: 0, curve: [{ v: 0, pH: phAfter(0, p.acidMolarity) }] })),
    []
  );

  const addIndicator = useCallback(() => setS((p) => ({ ...p, indicator: true })), []);

  const record = useCallback((): RecordResult => {
    const st = sRef.current;
    if (st.level === null || !st.indicator) return { kind: 'none' };
    const value = readBurette(st.level);
    const last = st.rows[st.rows.length - 1];
    if (!last || last.final !== undefined) {
      if (!st.flaskReady) return { kind: 'none' };
      const trial = st.rows.length + 1;
      setS((p) => ({ ...p, rows: [...p.rows, { trial, initial: value }] }));
      return { kind: 'initial', value, trial };
    }
    const c = describeColour(pinkIntensity(phAfter(st.added, st.acidMolarity), st.added - equivalenceVolume(st.acidMolarity)));
    setT((p) => ({ ...p, opening: 0 }));
    setS((p) => ({
      ...p,
      flaskReady: false,
      rows: p.rows.map((r, i) => (i === p.rows.length - 1 ? { ...r, final: value } : r)),
    }));
    return { kind: 'final', value, trial: last.trial, colour: c };
  }, []);

  /** Remove the most recent recorded value. */
  const undo = useCallback(() => {
    setS((p) => {
      const last = p.rows[p.rows.length - 1];
      if (!last || (last.final !== undefined && p.flaskReady)) return p;
      if (last.final !== undefined) {
        return { ...p, flaskReady: true, rows: p.rows.map((r, i) => (i === p.rows.length - 1 ? { ...r, final: undefined } : r)) };
      }
      return { ...p, rows: p.rows.slice(0, -1) };
    });
  }, []);

  /**
   * Fresh 20.0 mL of HCl with indicator. The burette is refilled to 0.00 mL
   * if less than 30 mL is left, as you would on the bench.
   */
  const newTrial = useCallback((): { refilled: boolean } => {
    const st = sRef.current;
    const refilled = st.level === null || BURETTE_CAPACITY_ML - st.level < 30;
    setT((p) => ({ ...p, opening: 0, drops: [], flash: 0 }));
    setS((p) => ({
      ...p,
      pipetted: true,
      indicator: true,
      flaskReady: true,
      added: 0,
      level: refilled ? 0 : p.level,
      curve: [{ v: 0, pH: phAfter(0, p.acidMolarity) }],
    }));
    return { refilled };
  }, []);

  const resetAll = useCallback(() => {
    setT({ opening: 0, drops: [], flash: 0 });
    setS(fresh());
  }, []);

  return useMemo(
    () => ({
      state: s,
      opening: t.opening,
      drops: t.drops,
      flash: t.flash,
      pH,
      intensity,
      colour,
      step,
      reading,
      canFlow,
      canUndo,
      acidVolume: ACID_VOLUME_ML,
      flaskVolume: s.pipetted ? ACID_VOLUME_ML + s.added : 0,
      actions: { setOpening, addDrop, rinseAndFill, pipette, addIndicator, record, undo, newTrial, resetAll },
    }),
    [s, t, pH, intensity, colour, step, reading, canFlow, canUndo, setOpening, addDrop, rinseAndFill, pipette, addIndicator, record, undo, newTrial, resetAll]
  );
}

export type TitrationSim = ReturnType<typeof useTitration>;

/** Rows saved by the titration bench, for screens that show them without running it. */
export function readSavedTitrationRows(): TrialRow[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? ((JSON.parse(raw) as Persisted).rows ?? []) : [];
  } catch {
    return [];
  }
}
