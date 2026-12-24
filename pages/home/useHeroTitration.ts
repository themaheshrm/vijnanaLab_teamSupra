import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ACID_VOLUME_ML,
  BURETTE_CAPACITY_ML,
  DROP_ML,
  describeColour,
  equivalenceVolume,
  flowMode,
  flowRate,
  phAfter,
  pinkIntensity,
  randomAcidMolarity,
  readBurette,
} from '../../labs/titration/model';
import { DROP_FALL_MS } from '../../labs/titration/useTitration';

/**
 * The landing page's titration: the c1 chemistry (model.ts), already set up.
 * 20.0 mL of HCl with phenolphthalein in the flask, burette filled to 0.00 mL.
 * Nothing is saved, so it never touches the full lab's observations.
 */

export type HeroPhase = 'start' | 'close' | 'endpoint' | 'past';

/** How long the rings spread on the flask's surface after a drop lands. */
export const RIPPLE_MS = 650;

/** Opening used by the "Open the tap" button: a steady stream. */
const TAP_OPEN = 0.8;

// Within 1 mL of the endpoint each drop leaves a pink swirl that fades (same rule as c1).
const flashFor = (added: number, acidMolarity: number) => {
  const gap = equivalenceVolume(acidMolarity) - added;
  return gap > 0 && gap < 1 ? 0.25 + 0.6 * (1 - gap) : 0;
};

/** `paused`: the hero is off-screen or the tab is hidden, so nothing flows or moves. */
export function useHeroTitration(reducedMotion: boolean, paused = false) {
  const [acidMolarity] = useState(randomAcidMolarity);
  const [added, setAdded] = useState(0);
  const [opening, setOpeningState] = useState(0);
  const [drops, setDrops] = useState<number[]>([]);
  const [flash, setFlash] = useState(0);
  const [ripples, setRipples] = useState<number[]>([]);

  const live = useRef({ added, opening, flash, drops, ripples });
  live.current = { added, opening, flash, drops, ripples };

  const veq = equivalenceVolume(acidMolarity);
  const level = added; // burette started at 0.00 mL
  const pH = phAfter(added, acidMolarity);
  const intensity = pinkIntensity(pH, added - veq);
  const colour = describeColour(intensity);
  const empty = level >= BURETTE_CAPACITY_ML - 1e-9;
  const canFlow = !empty;

  const phase: HeroPhase =
    colour === 'faint' ? 'endpoint' : colour !== 'colourless' ? 'past' : veq - added < 1 ? 'close' : 'start';

  const addVolume = useCallback((dv: number) => {
    setAdded((a) => Math.min(BURETTE_CAPACITY_ML, a + dv));
  }, []);

  // Flow and animation loop. Runs only while something is moving.
  const active = !paused && (opening >= 0.08 || drops.length > 0 || flash > 0.01 || ripples.length > 0);
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let last = performance.now();
    let dropClock = 0;
    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      const cur = live.current;
      const rate = cur.added < BURETTE_CAPACITY_ML ? flowRate(cur.opening) : 0;
      if (rate > 0) addVolume(rate * dt);

      let nextDrops = cur.drops.filter((d) => now - d < DROP_FALL_MS);
      // A drop that has just reached the surface leaves a ring.
      const landed = cur.drops.length - nextDrops.length;
      const nextRipples = cur.ripples.filter((r) => now - r < RIPPLE_MS);
      for (let k = 0; k < landed; k++) nextRipples.push(now);
      let nextFlash = cur.flash * Math.pow(0.5, dt / 0.45);
      const mode = flowMode(cur.opening);
      if (rate > 0 && mode === 'dropwise') {
        dropClock += dt;
        if (dropClock >= DROP_ML / rate) {
          dropClock = 0;
          if (!reducedMotion) nextDrops = [...nextDrops, now];
          nextFlash = Math.max(nextFlash, flashFor(cur.added, acidMolarity));
        }
      } else if (rate > 0 && mode === 'fast') {
        nextFlash = Math.max(nextFlash, flashFor(cur.added, acidMolarity) * 0.8);
      }
      if (reducedMotion) nextFlash = 0;
      if (cur.added >= BURETTE_CAPACITY_ML - 1e-9 && cur.opening > 0) setOpeningState(0);
      setDrops(nextDrops);
      setFlash(nextFlash);
      if (landed || cur.ripples.length) setRipples(nextRipples);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [active, addVolume, acidMolarity, reducedMotion]);

  const setOpening = useCallback((o: number) => setOpeningState(Math.max(0, Math.min(1, o))), []);

  const toggleTap = useCallback(() => {
    setOpeningState((o) => (o >= 0.08 ? 0 : TAP_OPEN));
  }, []);

  const addDrop = useCallback(() => {
    if (live.current.added >= BURETTE_CAPACITY_ML) return;
    setOpeningState(0);
    const f = flashFor(live.current.added, acidMolarity);
    if (reducedMotion) {
      addVolume(DROP_ML);
      return;
    }
    setDrops((d) => [...d, performance.now()]);
    window.setTimeout(() => {
      addVolume(DROP_ML);
      setFlash((p) => Math.max(p, f));
    }, DROP_FALL_MS);
  }, [acidMolarity, addVolume, reducedMotion]);

  /** Fresh 20.0 mL of acid with indicator, burette back to 0.00 mL. */
  const refill = useCallback(() => {
    setOpeningState(0);
    setDrops([]);
    setFlash(0);
    setRipples([]);
    setAdded(0);
  }, []);

  return useMemo(
    () => ({
      level,
      reading: readBurette(level),
      flaskVolume: ACID_VOLUME_ML + added,
      opening,
      drops,
      ripples,
      flash,
      intensity,
      colour,
      phase,
      canFlow,
      tapOpen: opening >= 0.08,
      actions: { setOpening, toggleTap, addDrop, refill },
    }),
    [level, added, opening, drops, ripples, flash, intensity, colour, phase, canFlow, setOpening, toggleTap, addDrop, refill]
  );
}
