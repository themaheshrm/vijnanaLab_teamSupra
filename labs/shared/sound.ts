import { useCallback, useRef } from 'react';
import { useStoredState } from './hooks';

export type LabSound = 'click' | 'clip' | 'key' | 'pop' | 'ratchet';

/**
 * Soft synthesised apparatus sounds (no audio files, works offline). Off until the student turns
 * them on; the choice is saved for every lab.
 */
export function useLabSound() {
  const [on, setOn] = useStoredState<boolean>('sound', () => false, (v): v is boolean => typeof v === 'boolean');
  const ctx = useRef<AudioContext | null>(null);

  const play = useCallback(
    (kind: LabSound) => {
      if (!on) return;
      try {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        ctx.current ??= new AC();
        const ac = ctx.current;
        const t = ac.currentTime;
        const tone = (freq: number, dur: number, gain: number, type: OscillatorType = 'triangle', at = 0) => {
          const o = ac.createOscillator();
          const g = ac.createGain();
          o.type = type;
          o.frequency.setValueAtTime(freq, t + at);
          o.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.5), t + at + dur);
          g.gain.setValueAtTime(gain, t + at);
          g.gain.exponentialRampToValueAtTime(0.0001, t + at + dur);
          o.connect(g).connect(ac.destination);
          o.start(t + at);
          o.stop(t + at + dur + 0.02);
        };
        if (kind === 'click') tone(1800, 0.03, 0.05, 'square');
        if (kind === 'clip') tone(900, 0.05, 0.06);
        if (kind === 'key') {
          tone(420, 0.06, 0.08);
          tone(1300, 0.03, 0.04, 'square', 0.015);
        }
        if (kind === 'pop') tone(160, 0.18, 0.12, 'sawtooth');
        if (kind === 'ratchet') tone(2400, 0.015, 0.04, 'square');
      } catch {
        /* audio blocked: stay silent */
      }
    },
    [on]
  );

  return { on, setOn, play };
}
