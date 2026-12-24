import React, { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../components/ui';
import { cx } from '../../lib/cx';
import { judgeReading, parseTyped } from '../../labs/shared/reading';
import type { Mistake } from '../../labs/shared/reading';
import { LinkButton } from './HeroTitration';

/*
 * Landing page, section 3: a vernier calliper closed on a steel ball. The visitor reads it.
 * Main scale 1 mm divisions; 10 vernier divisions span 9 mm, so the least count is 0.01 cm.
 */

export const BALL_CM = 1.92;
const LC = 0.01;
const W = 640;
const H = 280;
const S = 60; // drawing units per cm
const X0 = 60; // main-scale zero = face of the fixed jaw
const XZ = X0 + BALL_CM * S; // vernier zero when the jaws are on the ball
const OPEN = 0.9 * S; // how far the jaw stands off when open
const EDGE = 100; // where the main scale meets the vernier
const VDIV = 0.9 * (S / 10); // one vernier division, drawing units
const MATCH = Math.round((BALL_CM * 10 - Math.floor(BALL_CM * 10 + 1e-9)) * 10); // the line that matches: 2
const MAG = 3.5;
const LENS_R = 54;

const STEEL = { fill: '#c9cdca', face: '#dde0dc', stroke: '#565c59', ink: '#1d2321' };

const MISTAKES: Mistake[] = [
  { value: 1.9, message: 'That is the main-scale reading only. Add the vernier: the number of the line that matches, × 0.01 cm.' },
  { value: 2.02, message: 'Read the main scale at the last mark before the vernier zero. That mark is 1.9 cm, not 2.0 cm.' },
  { value: 2.0, message: 'The vernier zero has not reached 2.0 cm. Read the last main-scale mark before it, then add the vernier.' },
  { value: 1.98, message: 'Count the vernier lines from its zero (0, 1, 2 …), not from the 10 end.' },
  { value: 19.2, message: 'That is the reading in mm. The answer is asked in cm: 19.2 mm = 1.92 cm.', tol: 0.05 },
  { value: 1.91, message: 'One line off. Use the magnifier to find the vernier line that sits exactly on a main-scale line.' },
  { value: 1.93, message: 'One line off. Use the magnifier to find the vernier line that sits exactly on a main-scale line.' },
  { value: 1.2, message: 'Main scale first: the vernier zero is past 1.9 cm. Then add the matching line × 0.01 cm.' },
];

/** Main and vernier scales: drawn once on the instrument and again, enlarged, inside the lens. */
// Memoised: the lens moves its own transform, so the hundred-odd scale lines are not redrawn as it moves.
const Scales = React.memo(function Scales({ fs, lit, shut, reduced, inLens }: { fs: number; lit: boolean; shut: boolean; reduced: boolean; inLens?: boolean }) {
  const main: React.ReactNode[] = [];
  for (let mm = 0; mm <= 90; mm++) {
    const x = X0 + mm * (S / 10);
    const len = mm % 10 === 0 ? 17 : mm % 5 === 0 ? 12 : 8;
    const on = lit && mm === Math.floor(BALL_CM * 10 + 1e-9) + MATCH;
    main.push(<line key={mm} x1={x} x2={x} y1={EDGE - len} y2={EDGE} stroke={on ? 'var(--accent)' : STEEL.ink} strokeWidth={on ? 2 : 1} vectorEffect="non-scaling-stroke" />);
    if (mm % 10 === 0)
      main.push(
        <text key={`n${mm}`} x={x} y={EDGE - 17 - fs * 0.45} textAnchor="middle" fontSize={fs} className="reading" fill={STEEL.ink}>
          {mm / 10}
        </text>
      );
  }
  const vern: React.ReactNode[] = [];
  for (let k = 0; k <= 10; k++) {
    const x = XZ + k * VDIV;
    const on = lit && k === MATCH;
    vern.push(<line key={k} x1={x} x2={x} y1={EDGE} y2={EDGE + (k % 5 === 0 ? 13 : 8)} stroke={on ? 'var(--accent)' : STEEL.ink} strokeWidth={on ? 2 : 1} vectorEffect="non-scaling-stroke" />);
    if (k % 5 === 0)
      vern.push(
        <text key={`v${k}`} x={x} y={EDGE + 13 + fs * 0.75} textAnchor="middle" fontSize={fs * 0.85} className="reading" fill={STEEL.ink}>
          {k}
        </text>
      );
  }
  return (
    <g>
      {inLens && (
        <>
          <rect x={0} y={EDGE - 40} width={W} height={40} fill={STEEL.face} />
          <rect x={0} y={EDGE} width={W} height={40} fill={STEEL.fill} />
        </>
      )}
      {main}
      <g className={reduced ? undefined : 'vl-jaw'} style={{ transform: `translateX(${shut ? 0 : OPEN}px)` }}>
        {inLens && <rect x={XZ - 14} y={EDGE} width={170} height={40} fill={STEEL.face} stroke={STEEL.stroke} strokeWidth={1} vectorEffect="non-scaling-stroke" />}
        {vern}
      </g>
    </g>
  );
});

export const VernierSection = React.memo(function VernierSection({ closed, reduced, portRef, figRef }: {
  closed: boolean;
  reduced: boolean;
  portRef?: React.Ref<SVGCircleElement>;
  figRef?: React.RefObject<HTMLElement | null>;
}) {
  const uid = useId().replace(/:/g, '');
  const ownFig = useRef<HTMLElement>(null);
  const fig = figRef ?? ownFig;
  const svgRef = useRef<SVGSVGElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setScale(e.contentRect.width / W || 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fs = Math.max(11, 12.5 / scale);

  const shut = closed;
  const [typed, setTyped] = useState('');
  const [verdict, setVerdict] = useState<{ ok: boolean; message: string } | null>(null);
  useEffect(() => {
    if (!shut) setVerdict((v) => (v?.ok ? null : v));
  }, [shut]);

  // Magnifier: follows the pointer with a little lag, as a hand-held lens would.
  const [lensX, setLensX] = useState(XZ + 64);
  const target = useRef(XZ + 64);
  const raf = useRef(0);
  const moveLensTo = (x: number) => {
    target.current = Math.max(X0 - 10, Math.min(X0 + 9 * S, x));
    if (reduced) {
      setLensX(target.current);
      return;
    }
    if (raf.current) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let settled = false;
      setLensX((x0) => {
        const d = target.current - x0;
        if (Math.abs(d) < 0.05) {
          settled = true;
          return target.current;
        }
        return x0 + d * (1 - Math.exp(-dt / 0.07));
      });
      raf.current = settled ? 0 : requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const toSvgX = (clientX: number) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    return new DOMPoint(clientX, 0).matrixTransform(ctm.inverse()).x;
  };
  const dragging = useRef(false);

  const check = () => {
    const n = parseTyped(typed);
    if (n === null) return setVerdict({ ok: false, message: 'Type the reading as a number of cm, for example 2.45.' });
    if (!shut) return setVerdict({ ok: false, message: 'The jaws are open. Close them on the ball before you read.' });
    const v = judgeReading(
      n,
      BALL_CM,
      LC / 2,
      MISTAKES,
      'Not quite. Reading = main scale (the last cm and mm mark before the vernier zero) + the matching vernier line × 0.01 cm.',
      'Correct: 1.9 cm on the main scale + line 2 × 0.01 cm = 1.92 cm.'
    );
    setVerdict(v);
    // Bring the lens to the matching line so the lit pair is in view, not hidden under the glass.
    if (v.ok) moveLensTo(XZ + MATCH * VDIV);
  };
  const lit = !!verdict?.ok && shut;

  const jaw = reduced ? undefined : 'vl-jaw';
  return (
    <section aria-labelledby="vernier-title" className="border-b border-line">
      <div className="mx-auto grid max-w-[1360px] gap-x-12 gap-y-6 px-4 py-14 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-center lg:py-24">
        {/* Phones: heading, calliper, then the answer box, which sits below where the drop lands. */}
        <div className="contents lg:relative lg:z-20 lg:flex lg:flex-col lg:gap-5">
          <h2 id="vernier-title" className="relative z-20 order-1 text-3xl font-semibold leading-tight text-ink lg:order-none lg:text-4xl">
            Read the scale yourself.
          </h2>
          <p className="relative z-20 order-1 max-w-[34rem] text-lg text-muted lg:order-none">
            Main scale up to the vernier zero, then the vernier line that sits exactly on a main-scale line. Least count 0.01 cm. If you get it wrong, it says which mistake you made.
          </p>
          <form
            className="relative z-20 order-3 flex flex-col gap-3 lg:order-none"
            onSubmit={(e) => {
              e.preventDefault();
              check();
            }}
          >
            <label htmlFor={`${uid}-r`} className="text-base font-medium text-ink">
              Diameter of the ball
            </label>
            <div className="flex gap-3">
              <span className="relative flex-1 sm:max-w-[14rem]">
                <input
                  id={`${uid}-r`}
                  inputMode="decimal"
                  autoComplete="off"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  aria-describedby={`${uid}-f`}
                  className="reading min-h-12 w-full rounded-md border border-line-strong bg-surface px-3 pr-12 text-lg text-ink"
                />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted">cm</span>
              </span>
              <Button type="submit" variant="primary" size="lg">
                Check
              </Button>
            </div>
            <p id={`${uid}-f`} aria-live="polite" className={cx('min-h-[3em] text-base', verdict ? (verdict.ok ? 'text-success' : 'text-danger') : 'text-muted')}>
              {verdict?.message ?? ''}
            </p>
          </form>
          <div className="relative z-20 order-3 lg:order-none">
            <LinkButton to="/subjects/physics/p1" variant="secondary">
              Open the vernier lab
            </LinkButton>
          </div>
        </div>

        <figure ref={fig} aria-label={`Vernier calliper ${shut ? 'closed on' : 'open beside'} a steel ball`} className="order-2 -mx-4 overflow-hidden border-y border-line bg-surface sm:mx-0 sm:rounded-lg sm:border-x lg:order-none">
          <div className="relative">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className="block h-auto w-full select-none"
            style={{ touchAction: 'pan-y' }}
            role="group"
            aria-label="Vernier calliper and magnifier"
            onPointerMove={(e) => {
              if (e.pointerType !== 'mouse' && !dragging.current) return;
              const x = toSvgX(e.clientX);
              if (x !== null) moveLensTo(x);
            }}
            onPointerDown={(e) => {
              dragging.current = true;
              const x = toSvgX(e.clientX);
              if (x !== null) moveLensTo(x);
            }}
            onPointerUp={() => (dragging.current = false)}
            onPointerCancel={() => (dragging.current = false)}
          >
            <rect width={W} height={H} fill="var(--bench)" />

            {/* Steel ball */}
            <circle cx={X0 + (BALL_CM * S) / 2} cy={EDGE + 76} r={(BALL_CM * S) / 2} fill="#9aa19e" stroke={STEEL.stroke} strokeWidth={1} />
            <path d={`M ${X0 + 20} ${EDGE + 62} A ${BALL_CM * S * 0.42} ${BALL_CM * S * 0.42} 0 0 1 ${X0 + 64} ${EDGE + 34}`} fill="none" stroke="#e8ecea" strokeWidth={5} strokeLinecap="round" opacity={0.8} />

            {/* Beam with the main scale; fixed jaw */}
            <rect x={24} y={EDGE - 44} width={600} height={44} rx={3} fill={STEEL.face} stroke={STEEL.stroke} strokeWidth={1} />
            <path d={`M 24 ${EDGE} H ${X0} V ${EDGE + 146} L ${X0 - 8} ${EDGE + 152} L 24 ${EDGE + 130} Z`} fill={STEEL.fill} stroke={STEEL.stroke} strokeWidth={1} strokeLinejoin="round" />

            {/* Vernier slider and moving jaw */}
            <g className={jaw} style={{ transform: `translateX(${shut ? 0 : OPEN}px)` }}>
              <path d={`M ${XZ} ${EDGE + 36} V ${EDGE + 146} L ${XZ + 8} ${EDGE + 152} L ${XZ + 30} ${EDGE + 130} V ${EDGE + 36} Z`} fill={STEEL.fill} stroke={STEEL.stroke} strokeWidth={1} strokeLinejoin="round" />
              <rect x={XZ - 14} y={EDGE} width={170} height={36} rx={2} fill={STEEL.face} stroke={STEEL.stroke} strokeWidth={1} />
              {[0, 1, 2, 3, 4].map((k) => (
                <line key={k} x1={XZ + 128 + k * 5} x2={XZ + 128 + k * 5} y1={EDGE + 40} y2={EDGE + 52} stroke={STEEL.stroke} strokeWidth={1.4} />
              ))}
              <rect x={XZ + 122} y={EDGE + 36} width={34} height={20} rx={3} fill="none" stroke={STEEL.stroke} strokeWidth={1} />
            </g>
            <Scales fs={fs} lit={lit} shut={shut} reduced={reduced} />

            {/* Top of the beam, straight above where the vernier zero comes to rest: the drop lands here
                and the jaw slides shut beneath it. Landing on the beam keeps it off the engraved numbers. */}
            <circle ref={portRef} cx={XZ} cy={EDGE - 44} r={0.5} fill="none" />

          </svg>
          {/* The lens: its own layer, so moving it repaints only the lens, not the whole calliper. */}
          <svg viewBox={`0 0 ${W} ${H}`} className="pointer-events-none absolute inset-0 h-full w-full" style={{ willChange: 'transform' }}>
            <defs>
              <clipPath id={`${uid}-lens`}>
                <circle cx={lensX} cy={EDGE} r={LENS_R} />
              </clipPath>
            </defs>
            {/* Magnifier: drag it along the scale, or focus it and use the arrow keys */}
            <g
              role="slider"
              tabIndex={0}
              aria-label="Magnifier"
              aria-valuemin={0}
              aria-valuemax={9}
              aria-valuenow={Math.round(((lensX - X0) / S) * 100) / 100}
              aria-valuetext={`Magnifier over ${((lensX - X0) / S).toFixed(2)} cm`}
              className="vl-term cursor-grab"
              onKeyDown={(e) => {
                const step = e.shiftKey ? 9 : 1.8;
                if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') moveLensTo(target.current - step);
                else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') moveLensTo(target.current + step);
                else return;
                e.preventDefault();
              }}
            >
              <circle cx={lensX} cy={EDGE} r={LENS_R} fill="var(--surface)" />
              <g clipPath={`url(#${uid}-lens)`}>
                <g transform={`translate(${lensX} ${EDGE}) scale(${MAG}) translate(${-lensX} ${-EDGE})`}>
                  <Scales fs={fs / MAG} lit={lit} shut={shut} reduced={reduced} inLens />
                </g>
              </g>
              <line x1={lensX + LENS_R * 0.71} y1={EDGE + LENS_R * 0.71} x2={lensX + LENS_R * 1.5} y2={EDGE + LENS_R * 1.5} stroke="#3b312a" strokeWidth={9} strokeLinecap="round" />
              <circle cx={lensX} cy={EDGE} r={LENS_R} fill="none" stroke="#3b312a" strokeWidth={4} />
              <circle className="vl-ring" cx={lensX} cy={EDGE} r={LENS_R + 6} fill="none" stroke="var(--focus)" strokeWidth={3} />
            </g>
          </svg>
          </div>
          <figcaption className="relative z-20 border-t border-line bg-surface px-4 py-3 text-base text-muted">
            {shut ? 'Jaws closed on the ball. Move the magnifier along the scale to find the matching line.' : 'Jaws open. When the drop lands, the jaw slides shut on the ball.'}
          </figcaption>
        </figure>
      </div>
    </section>
  );
});
