import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui';
import { cx } from '../../lib/cx';
import { BatteryBox, MeterPart, PlugKey, ResistorPart, RheostatPart, TERM_POS, wireColour, wirePath } from '../../labs/ohm/apparatus';
import { SPEC, settle, solve } from '../../labs/ohm/circuit';
import type { Circuit, PartKind, Wire } from '../../labs/ohm/circuit';
import { LinkButton, useOnScreen } from './HeroTitration';

/*
 * Landing page, section 2: the Ohm's law bench, wired correctly, solved with the lab's own solver.
 * The drop pushes the plug into the key. Wiring the ammeter across the battery blows the fuse.
 */

const R = 10;
const W = 760;
const H = 560;
const AT: Partial<Record<PartKind, { x: number; y: number }>> = {
  battery: { x: 140, y: 96 },
  key: { x: 370, y: 80 },
  rheostat: { x: 600, y: 100 },
  ammeter: { x: 600, y: 350 },
  resistor: { x: 330, y: 330 },
  voltmeter: { x: 330, y: 470 },
};
const pt = (t: string) => {
  const [p, k] = t.split('.') as [PartKind, string];
  const o = AT[p]!;
  const d = TERM_POS[p][k];
  return { x: o.x + d.x, y: o.y + d.y };
};

/** Each lead runs from where conventional current enters it to where it leaves. */
const LEADS: Wire[] = [
  { id: 'w1', a: 'battery.+', b: 'key.a' },
  { id: 'w2', a: 'key.b', b: 'rheostat.A' },
  { id: 'w3', a: 'rheostat.C', b: 'ammeter.+' },
  { id: 'w4', a: 'ammeter.-', b: 'resistor.b' },
  { id: 'w5', a: 'resistor.a', b: 'battery.-' },
  { id: 'w6', a: 'resistor.b', b: 'voltmeter.+' },
  { id: 'w7', a: 'voltmeter.-', b: 'resistor.a' },
];
const WRONG: Wire[] = [
  { id: 'x1', a: 'battery.+', b: 'ammeter.+' },
  { id: 'x2', a: 'ammeter.-', b: 'battery.-' },
];
const PARTS: PartKind[] = ['battery', 'key', 'rheostat', 'ammeter', 'resistor', 'voltmeter'];

const circuitOf = (keyIn: boolean, pos: number, wrong: boolean, fuseOk = true): Circuit => ({
  parts: PARTS,
  wires: wrong ? [...LEADS, ...WRONG] : LEADS,
  keyIn,
  fuseOk,
  pos,
  r: R,
});

/** Rheostat setting that puts 2.0 V across the resistor, found with the solver (not typed in). */
const POS_2V = (() => {
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    const v = solve(circuitOf(true, mid, false)).voltmeter ?? 0;
    if (v > 2) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
})();

/** Dots move along a lead at a speed proportional to the current in it. */
const DOT_GAP = 16;
const SPEED_PER_AMP = 200; // drawing units per second for 1 A

/** Current in each lead (signed, + means from a to b). */
function leadCurrents(c: Circuit) {
  const s = solve(c);
  const i = c.fuseOk ? s.ammeter ?? 0 : 0;
  const iv = c.fuseOk && s.voltmeter !== null ? s.voltmeter / SPEC.voltmeter.r : 0;
  const map: Record<string, number> = { w1: i, w2: i, w3: i, w4: i, w5: i, w6: iv, w7: iv };
  return { s, map };
}

// Memoised so the drop reaching another station does not redraw this bench.
export const CircuitSection = React.memo(function CircuitSection({ closed, reduced, portRef, figRef }: {
  closed: boolean;
  reduced: boolean;
  portRef?: React.Ref<SVGCircleElement>;
  figRef?: React.RefObject<HTMLElement | null>;
}) {
  const ownFig = useRef<HTMLElement>(null);
  const fig = figRef ?? ownFig;
  const onScreen = useOnScreen(fig);
  const [wrong, setWrong] = useState(false);
  const [fuse, setFuse] = useState<{ ok: boolean; cause: string | null; n: number }>({ ok: true, cause: null, n: 0 });
  // The leads draw themselves the first time the bench comes into view.
  const [drawn, setDrawn] = useState(reduced);
  useEffect(() => {
    if (drawn || reduced) {
      setDrawn(true);
      return;
    }
    const el = fig.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setDrawn(true), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, [drawn, reduced, fig]);

  const c = circuitOf(closed, POS_2V, wrong, fuse.ok);
  const { s, map } = leadCurrents(c);
  const V = fuse.ok ? s.voltmeter ?? 0 : 0;
  const I = fuse.ok ? s.ammeter ?? 0 : 0;

  const tryWrong = () => {
    const next = settle({ ...circuitOf(closed, POS_2V, true, true), blowCause: null as string | null });
    setWrong(true);
    setFuse((f) => ({ ok: next.fuseOk, cause: next.blowCause ?? null, n: f.n + (next.fuseOk ? 0 : 1) }));
  };
  const repair = () => {
    setWrong(false);
    setFuse((f) => ({ ok: true, cause: null, n: f.n }));
  };

  const status = !fuse.ok
    ? fuse.cause
    : !closed
      ? 'Key open: no current. The drop will push the plug in.'
      : `Current flowing. ${R} Ω at ${V.toFixed(1)} V gives ${I.toFixed(2)} A, as V = IR says.`;

  const leads = wrong ? [...LEADS, ...WRONG] : LEADS;
  const fuseAt = AT.battery!;

  return (
    <section aria-labelledby="circuit-title" className="border-b border-line">
      <div className="mx-auto grid max-w-[1360px] gap-x-12 gap-y-6 px-4 py-14 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-center lg:py-24">
        {/* Phones: heading, bench, then the controls, so the controls sit below where the drop lands. */}
        <div className="contents lg:relative lg:z-20 lg:flex lg:flex-col lg:gap-5">
          <h2 id="circuit-title" className="relative z-20 order-1 text-3xl font-semibold leading-tight text-ink lg:order-none lg:text-4xl">
            Wire it. Close the key. Read the needles.
          </h2>
          <p className="relative z-20 order-1 max-w-[34rem] text-lg text-muted lg:order-none">
            The Ohm&rsquo;s law bench works out the current from how you connect it, not from a stored answer. Connect it wrongly and you see what really happens.
          </p>
          <div className="relative z-20 order-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap lg:order-none">
            {fuse.ok ? (
              <Button variant="secondary" size="lg" onClick={tryWrong}>
                Wire the ammeter across the battery
              </Button>
            ) : (
              <Button variant="secondary" size="lg" onClick={repair}>
                Fit a new fuse and rewire
              </Button>
            )}
            <LinkButton to="/subjects/physics/p4" variant="primary">
              Open the Ohm&rsquo;s law lab
            </LinkButton>
          </div>
        </div>

        <figure ref={fig} aria-label="Ohm's law circuit: battery, plug key, rheostat, ammeter, 10 ohm resistor and voltmeter" className="order-2 -mx-4 overflow-hidden border-y border-line bg-surface sm:mx-0 sm:rounded-lg sm:border-x lg:order-none">
          <div className="relative">
          <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={status ?? ''}>
            <rect width={W} height={H} fill="var(--bench)" />
            {PARTS.map((p) => (
              <g key={p} transform={`translate(${AT[p]!.x} ${AT[p]!.y})`}>
                {p === 'battery' && <BatteryBox fuseOk={fuse.ok} />}
                {p === 'key' && <PlugKey plugIn={closed} />}
                {p === 'rheostat' && <RheostatPart pos={POS_2V} />}
                {p === 'resistor' && <ResistorPart />}
                {p === 'ammeter' && <MeterPart m={SPEC.ammeter} letter="A" needle={I} reduced={reduced} />}
                {p === 'voltmeter' && <MeterPart m={SPEC.voltmeter} letter="V" needle={V} reduced={reduced} />}
              </g>
            ))}
            {/* The plug hole: where the drop lands */}
            <circle ref={portRef} cx={AT.key!.x} cy={AT.key!.y - 14} r={0.5} fill="none" />

            {/* A brief flash in the fuse cartridge as the wire melts */}
            {!fuse.ok && !reduced && (
              <rect key={fuse.n} x={fuseAt.x - 28} y={fuseAt.y + 35} width={56} height={14} rx={2} fill="#fff6d8" className="vl-fuse-flash" />
            )}

            {/* Leads */}
            {leads.map((w, k) => {
              const d = wirePath(pt(w.a), pt(w.b));
              return (
                  <path
                    key={w.id}
                    d={d}
                    pathLength={1}
                    fill="none"
                    stroke={wireColour(w.a, w.b, k)}
                    strokeWidth={4}
                    strokeLinecap="round"
                    style={
                      reduced
                        ? undefined
                        : {
                            strokeDasharray: 1,
                            strokeDashoffset: drawn ? 0 : 1,
                            transition: `stroke-dashoffset 420ms cubic-bezier(0.3, 0.6, 0.3, 1) ${(w.id.startsWith('x') ? 0 : k) * 70}ms`,
                          }
                    }
                  />
              );
            })}
          </svg>
          {/* Current: dots drifting from + to − at a speed set by the current, on a layer of their own so the
              moving dots repaint only themselves and not the whole bench. Static with reduced motion. */}
          <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true" className={cx('pointer-events-none absolute inset-0 h-full w-full', !onScreen && 'vl-paused')} style={{ willChange: 'transform' }}>
            {leads.map((w) => {
              const d = wirePath(pt(w.a), pt(w.b));
              const amps = map[w.id] ?? 0;
              const speed = Math.abs(amps) * SPEED_PER_AMP;
              return (
                  drawn && speed > 2 && (
                    <path
                      key={w.id}
                      d={d}
                      fill="none"
                      stroke="#f7f2e7"
                      strokeOpacity={0.9}
                      strokeWidth={2.4}
                      strokeLinecap="round"
                      strokeDasharray={`0 ${DOT_GAP}`}
                      className={reduced ? undefined : 'vl-flow'}
                      style={reduced ? undefined : { animationDuration: `${DOT_GAP / speed}s`, animationDirection: amps >= 0 ? 'normal' : 'reverse' }}
                    />
                  )
              );
            })}
          </svg>
          </div>
          <figcaption className="relative z-20 flex flex-col gap-2 border-t border-line bg-surface px-4 py-3 sm:flex-row sm:items-center sm:gap-5">
            <div className="flex shrink-0 gap-5">
              <span className="flex flex-col gap-0.5">
                <span className="text-sm text-muted">Voltmeter</span>
                <span className="reading text-xl font-medium leading-none text-ink">{V.toFixed(1)} V</span>
              </span>
              <span className="flex flex-col gap-0.5">
                <span className="flex items-center gap-2 text-sm text-muted">
                  <span aria-hidden="true" className="size-2 rounded-full bg-accent" />
                  Ammeter
                </span>
                <span className="reading text-xl font-medium leading-none text-ink">{I.toFixed(2)} A</span>
              </span>
            </div>
            <p aria-live="polite" className={cx('text-base leading-snug sm:border-l sm:border-line sm:pl-5', fuse.ok ? 'text-ink' : 'text-danger')}>
              {status}
            </p>
          </figcaption>
        </figure>
      </div>
    </section>
  );
});
