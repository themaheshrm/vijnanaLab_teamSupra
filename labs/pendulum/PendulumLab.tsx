import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { Button, Readout, Slider, useToast } from '../../components/ui';
import { useLang } from '../../lib/i18n';
import { usePrefersReducedMotion } from '../../lib/theme';
import { G, gFromSlope, periodFor } from '../models';
import { roundTo, sliderKeys, useDrag, useStoredState, useSvgFit } from '../shared/hooks';
import { LabBench } from '../shared/LabBench';
import { ObsRow, ObservationTable, newRowId } from '../shared/ObservationTable';
import { XYChart, slopeThroughOrigin } from '../shared/XYChart';

const OSC = 20;
const L_MIN = 20;
const L_MAX = 120;
const AMP = (8 * Math.PI) / 180; // 8°: small enough for T = 2π√(L/g)

interface State {
  lengthCm: number;
  rows: ObsRow[];
  /** Completed timing for a length, ready to record. */
  timed: { lengthCm: number; t20: number } | null;
}
const initial = (): State => ({ lengthCm: 50, rows: [], timed: null });
const valid = (v: unknown): v is State => !!v && typeof (v as State).lengthCm === 'number' && Array.isArray((v as State).rows);

interface Watch {
  running: boolean;
  /** Simulated seconds since the bob was released. */
  t: number;
  /** Simulated seconds on the stopwatch. */
  watch: number;
  timing: boolean;
}

// Drawing 700 x 760; 5 units per cm of string.
const W = 700;
const H = 760;
const PX = 5;
const PIVOT = { x: 380, y: 64 };
const BOB_R = 16;

export const PendulumLab: React.FC = () => {
  const [s, setS] = useStoredState<State>('p2:pendulum:v1', initial, valid);
  const [w, setW] = useState<Watch>({ running: false, t: 0, watch: 0, timing: false });
  const [speed, setSpeed] = useState<1 | 4>(1);
  const [lastId, setLastId] = useState<string | null>(null);
  const reduced = usePrefersReducedMotion();
  const toast = useToast();
  const { t } = useLang();

  const L = s.lengthCm / 100;
  const T = periodFor(L);
  const stopAt = OSC * T;

  // Swing and stopwatch loop.
  const speedRef = useRef(speed);
  speedRef.current = speed;
  useEffect(() => {
    if (!w.running) return;
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1) * speedRef.current;
      last = now;
      setW((p) => {
        if (!p.running) return p;
        const watch = p.timing ? p.watch + dt : p.watch;
        if (p.timing && watch >= stopAt) {
          // Stopwatch stops on the 20th oscillation.
          const t20 = roundTo(stopAt, 2);
          setS((st) => ({ ...st, timed: { lengthCm: st.lengthCm, t20 } }));
          return { ...p, t: p.t + dt, watch: stopAt, timing: false };
        }
        return { ...p, t: p.t + dt, watch };
      });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [w.running, stopAt, setS]);

  const setLength = (cm: number) => {
    const v = Math.round(Math.min(L_MAX, Math.max(L_MIN, cm)));
    if (v === s.lengthCm) return;
    setW({ running: false, t: 0, watch: 0, timing: false });
    setS((p) => ({ ...p, lengthCm: v, timed: null }));
  };

  const startTiming = () => {
    setS((p) => ({ ...p, timed: null }));
    // Start from the extreme position so the count is clean.
    setW({ running: true, t: 0, watch: 0, timing: true });
  };

  const count = Math.min(OSC, Math.floor(w.watch / T + 1e-6));
  const done = s.timed && s.timed.lengthCm === s.lengthCm;
  const duplicate = s.rows.some((r) => r.values.L === s.lengthCm);

  const reason = w.timing
    ? `Timing… wait for ${OSC} oscillations.`
    : !done
      ? `Start the stopwatch and let it count ${OSC} oscillations.`
      : duplicate
        ? 'This length is already in the table. Change L for a new point.'
        : undefined;

  const record = () => {
    if (!s.timed) return;
    const id = newRowId();
    setS((p) => ({ ...p, rows: [...p.rows, { id, values: { L: p.lengthCm, t20: p.timed!.t20 } }].sort((a, b) => Number(a.values.L) - Number(b.values.L)) }));
    setLastId(id);
    toast.show(`Recorded L = ${s.lengthCm} cm, ${OSC} oscillations in ${s.timed.t20.toFixed(2)} s.`);
  };

  const pts = s.rows
    .filter((r) => typeof r.values.L === 'number' && typeof r.values.t20 === 'number' && (r.values.t20 as number) > 0)
    .map((r) => ({ x: (r.values.L as number) / 100, y: ((r.values.t20 as number) / OSC) ** 2 }));
  const slope = pts.length >= 2 ? slopeThroughOrigin(pts) : NaN;
  const g = Number.isFinite(slope) ? gFromSlope(slope) : null;

  const theta = w.running || w.t > 0 ? AMP * Math.cos(Math.sqrt(G / L) * w.t) : AMP;

  const step = w.timing
    ? { index: 1, title: `Counting oscillations: ${count} of ${OSC}.`, hint: speed === 4 ? 'Running at 4× speed. The stopwatch shows simulated time.' : 'One oscillation is a full swing out and back.' }
    : !done
      ? { index: 0, title: 'Set the string length, then start timing.', hint: `Drag the bob up or down, or use the slider. Lengths from ${L_MIN} to ${L_MAX} cm.` }
      : { index: 2, title: 'Record the time.', hint: 'Then change L and repeat. Five lengths give a good T² against L graph.' };

  const controls = (compact: boolean) => (
    <div className="flex flex-col gap-3">
      <Slider label="String length L" min={L_MIN} max={L_MAX} value={s.lengthCm} onChange={setLength} format={(v) => `${v} cm`} disabled={w.timing} />
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" icon={<Play size={18} aria-hidden="true" />} onClick={startTiming} disabled={w.timing}>
          {compact ? `Time ${OSC}` : `Start timing ${OSC} oscillations`}
        </Button>
        <Button
          icon={w.running ? <Pause size={18} aria-hidden="true" /> : <RotateCcw size={18} aria-hidden="true" />}
          onClick={() => (w.running ? setW({ running: false, t: 0, watch: w.timing ? 0 : w.watch, timing: false }) : setW((p) => ({ ...p, running: true })))}
        >
          {w.running ? 'Stop' : 'Swing'}
        </Button>
        <div role="group" aria-label="Simulation speed" className="flex">
          {([1, 4] as const).map((v) => (
            <Button key={v} size={compact ? 'sm' : 'md'} variant={speed === v ? 'primary' : 'secondary'} aria-pressed={speed === v} onClick={() => setSpeed(v)} className={v === 1 ? 'rounded-r-none' : '-ml-px rounded-l-none'}>
              {v}×
            </Button>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <LabBench
      apparatusLabel="Simple pendulum"
      apparatus={<PendulumDrawing lengthCm={s.lengthCm} theta={reduced && w.running ? AMP : theta} reduced={reduced} onLength={setLength} locked={w.timing} />}
      status={
        <>
          Stopwatch <span className="reading font-medium">{w.watch.toFixed(2)} s</span> ·{' '}
          <span className="reading">
            {count}/{OSC}
          </span>{' '}
          oscillations{speed === 4 && ' · 4×'}
        </>
      }
      step={{ ...step, total: 3, context: `L = ${s.lengthCm} cm` }}
      readout={(size) => (
        <Readout
          label={`Time for ${OSC} oscillations`}
          value={w.watch.toFixed(2)}
          unit="s"
          live
          size={size}
          detail={size === 'lg' ? `${count} of ${OSC} counted · stopwatch reads to 0.01 s` : undefined}
        />
      )}
      main={{ label: t('recordReading'), onClick: record, disabled: !!reason, reason }}
      controls={controls(false)}
      mobileControls={controls(true)}
      table={
        <ObservationTable
          caption="Simple pendulum. Length in cm, time for 20 oscillations in s, period T and T squared."
          filename="pendulum-observations"
          rows={s.rows}
          onChange={(rows) => setS((p) => ({ ...p, rows }))}
          highlightId={lastId}
          columns={[
            { key: 'L', header: 'L', unit: 'cm', decimals: 0, editable: true },
            { key: 't20', header: `t (${OSC} osc)`, unit: 's', decimals: 2, editable: true },
            { key: 'T', header: 'T', unit: 's', decimals: 3, compute: (r) => (typeof r.values.t20 === 'number' ? r.values.t20 / OSC : undefined) },
            { key: 'T2', header: 'T²', unit: 's²', decimals: 3, compute: (r) => (typeof r.values.t20 === 'number' ? (r.values.t20 / OSC) ** 2 : undefined) },
          ]}
          csvFooter={g ? [['g from slope of T² against L (m/s²)', g.toFixed(2)]] : []}
          note={`T = t ÷ ${OSC}. Click a value to correct it.`}
        />
      }
      chart={
        <div className="flex flex-col gap-3">
          <XYChart
            title="T² against L"
            points={pts}
            xLabel="L (m)"
            yLabel="T² (s²)"
            xDecimals={2}
            yDecimals={3}
            fit={Number.isFinite(slope) ? { slope, label: `slope ${slope.toFixed(3)} s²/m` } : null}
          />
          {g && (
            <div className="rounded-md border border-line bg-sunken p-3 text-sm text-ink">
              <p className="font-medium">Result</p>
              <p className="mt-1">
                g = 4π² ÷ slope = <span className="reading">39.48 ÷ {slope.toFixed(3)}</span> = <span className="reading font-semibold">{g.toFixed(2)} m/s²</span>
              </p>
              <p className="mt-1 text-xs text-muted">Straight line through the origin, fitted to {pts.length} readings.</p>
            </div>
          )}
        </div>
      }
      onReset={() => {
        setW({ running: false, t: 0, watch: 0, timing: false });
        setS(initial());
      }}
    />
  );
};

const PendulumDrawing: React.FC<{ lengthCm: number; theta: number; reduced: boolean; locked: boolean; onLength: (cm: number) => void }> = ({
  lengthCm,
  theta,
  reduced,
  locked,
  onLength,
}) => {
  const fit = useSvgFit(W, H);
  const { fs } = fit;
  const svgRef = useRef<SVGSVGElement>(null);
  const [focused, setFocused] = useState(false);
  const len = lengthCm * PX;
  const bx = PIVOT.x + len * Math.sin(theta);
  const by = PIVOT.y + len * Math.cos(theta);
  const drag = useDrag((cx, cy) => {
    const p = fit.toLocal(svgRef.current, cx, cy);
    if (p) onLength(Math.hypot(p.x - PIVOT.x, p.y - PIVOT.y) / PX);
  }, !locked);

  const RX = 170; // metre rule
  const ticks: React.ReactNode[] = [];
  for (let cm = 0; cm <= L_MAX; cm++) {
    const y = PIVOT.y + cm * PX;
    const major = cm % 10 === 0;
    ticks.push(<line key={cm} x1={RX} x2={RX + (major ? 18 : cm % 5 === 0 ? 12 : 7)} y1={y} y2={y} stroke="var(--scale-ink)" strokeWidth={major ? 1.3 : 0.7} />);
    if (major)
      ticks.push(
        <text key={`n${cm}`} x={RX - 6} y={y} textAnchor="end" dominantBaseline="middle" fontSize={fs * 0.8} className="reading" fill="var(--scale-ink)">
          {cm}
        </text>
      );
  }

  const ampX = len * Math.sin(AMP);
  const ampY = len * Math.cos(AMP);

  return (
    <div ref={fit.ref} className="h-full w-full select-none">
      <svg ref={svgRef} viewBox={`0 0 ${fit.vbW} ${fit.vbH}`} className="block h-full w-full" role="group" aria-label="Simple pendulum">
        <g transform={`translate(${fit.ox} ${fit.oy})`}>
          {/* Rigid support and clamp */}
          <rect x={PIVOT.x - 150} y={PIVOT.y - 34} width={300} height={18} rx={3} fill="var(--metal)" stroke="var(--metal-dark)" />
          <rect x={PIVOT.x - 14} y={PIVOT.y - 18} width={28} height={18} fill="var(--metal-dark)" />
          {/* Metre rule */}
          <rect x={RX} y={PIVOT.y - 6} width={28} height={L_MAX * PX + 12} fill="var(--glass-fill)" stroke="var(--line-strong)" />
          {ticks}
          <text x={RX - 6} y={PIVOT.y - 22} textAnchor="end" fontSize={fs * 0.8} fill="var(--muted)">
            cm
          </text>
          {/* L marker */}
          <line x1={RX + 28} x2={PIVOT.x} y1={PIVOT.y + len} y2={PIVOT.y + len} stroke="var(--accent)" strokeDasharray="5 4" strokeWidth={1.4} />
          <text x={RX + 34} y={PIVOT.y + len - 8} fontSize={fs} className="reading" fill="var(--accent-ink)">
            L = {lengthCm} cm
          </text>
          {/* Mean position and amplitude arc */}
          <line x1={PIVOT.x} x2={PIVOT.x} y1={PIVOT.y} y2={PIVOT.y + len + BOB_R + 20} stroke="var(--line-strong)" strokeDasharray="3 5" />
          <path d={`M ${PIVOT.x - ampX} ${PIVOT.y + ampY} A ${len} ${len} 0 0 0 ${PIVOT.x + ampX} ${PIVOT.y + ampY}`} fill="none" stroke="var(--line-strong)" strokeDasharray="3 4" />
          <text x={PIVOT.x + ampX + 8} y={PIVOT.y + ampY} fontSize={fs * 0.8} fill="var(--muted)">
            8°
          </text>
          {/* String and bob */}
          <line x1={PIVOT.x} y1={PIVOT.y} x2={bx} y2={by} stroke="var(--ink)" strokeWidth={1.6} />
          <circle cx={PIVOT.x} cy={PIVOT.y} r={3} fill="var(--ink)" />
          <g
            role="slider"
            tabIndex={locked ? -1 : 0}
            aria-label="String length"
            aria-valuemin={L_MIN}
            aria-valuemax={L_MAX}
            aria-valuenow={lengthCm}
            aria-valuetext={`${lengthCm} cm`}
            aria-disabled={locked}
            onKeyDown={sliderKeys(lengthCm, onLength, { min: L_MIN, max: L_MAX, step: 1, invert: true })}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            {...drag}
            style={{ cursor: locked ? 'not-allowed' : 'ns-resize', touchAction: 'none', outline: 'none' }}
          >
            <circle cx={bx} cy={by} r={40} fill="transparent" />
            <circle cx={bx} cy={by} r={BOB_R} fill="var(--metal)" stroke="var(--metal-dark)" strokeWidth={2} />
            {focused && <circle cx={bx} cy={by} r={BOB_R + 8} fill="none" stroke="var(--focus)" strokeWidth={3} />}
          </g>
          <text x={bx + BOB_R + 10} y={by + 4} fontSize={fs * 0.85} fill="var(--muted)">
            Bob{locked ? '' : ': drag to change L'}
          </text>
          {reduced && (
            <text x={PIVOT.x} y={H - 20} textAnchor="middle" fontSize={fs * 0.8} fill="var(--muted)">
              Reduced motion is on: the bob is drawn still; timing still runs.
            </text>
          )}
        </g>
      </svg>
    </div>
  );
};

export default PendulumLab;
