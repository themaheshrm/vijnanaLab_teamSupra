import React, { useEffect, useId, useRef, useState } from 'react';
import { BURETTE_CAPACITY_ML, COLOUR_LABEL, FlaskColour, flowMode, formatMl } from './model';
import { DROP_FALL_MS } from './useTitration';

/** Phenolphthalein's pink form. The same hue as the UI accent, by design. */
const PINK = 'var(--phenol)';

// Geometry, in viewBox units. The drawing is 600 x 740; the viewBox widens to fill the frame.
const W = 600;
const H = 740;
const CX = 300; // burette and flask centre line
const TUBE_L = 289;
const TUBE_R = 311;
const TUBE_TOP = 28;
const Y0 = 60; // 0.00 mL mark
const PX_PER_ML = 8; // 50.00 mL mark at y = 460
const TUBE_BOTTOM = 486;
const COCK_Y = 500;
const TIP_END = 552;
const NECK_L = 284;
const NECK_R = 316;
const NECK_TOP = 530;
const SHOULDER = 575;
const FLASK_BOTTOM = 694;
const BENCH = 706;

const yOf = (ml: number) => Y0 + ml * PX_PER_ML;

/** Liquid surface height in the flask for a given volume (mL). */
const flaskSurfaceY = (volume: number) => FLASK_BOTTOM - (38 + Math.max(0, volume - 20) * 1.2);

const FLASK_PATH = `M ${NECK_L} ${NECK_TOP} L ${NECK_L} ${SHOULDER} L 212 680 Q 206 ${FLASK_BOTTOM} 222 ${FLASK_BOTTOM} L 378 ${FLASK_BOTTOM} Q 394 ${FLASK_BOTTOM} 388 680 L ${NECK_R} ${SHOULDER} L ${NECK_R} ${NECK_TOP}`;

export interface TitrationApparatusProps {
  level: number | null;
  reading: number | null;
  flaskVolume: number;
  hasIndicator: boolean;
  intensity: number;
  colour: FlaskColour;
  flash: number;
  opening: number;
  drops: number[];
  canFlow: boolean;
  onOpeningChange: (o: number) => void;
  lockedReason?: string;
  /** Times (performance.now) at which drops reached the flask's surface: each leaves a ring. */
  ripples?: number[];
  /** Assemble on first paint: bench, stand, burette, then the liquid. The landing page only. */
  intro?: boolean;
  /** A point at the burette tip, for anything that needs to know where drops leave from. */
  tipRef?: React.Ref<SVGCircleElement>;
}

const RIPPLE_LIFE_MS = 650;

export const TitrationApparatus: React.FC<TitrationApparatusProps> = (p) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [box, setBox] = useState({ w: 600, h: 740 });
  const [focused, setFocused] = useState(false);
  const dragging = useRef(false);
  const uid = useId().replace(/:/g, '');

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Widen the viewBox to the frame's aspect ratio so the bench fills it.
  const vbW = Math.max(W, (H * box.w) / Math.max(box.h, 1));
  const ox = (vbW - W) / 2;
  const scale = Math.min(box.w / vbW, box.h / H) || 1;
  // Keep text at least 12 px on screen, whatever the frame size.
  const fs = Math.max(13, 12.5 / scale);
  const compact = scale < 0.7;

  const angle = p.opening * 90; // 0 = handle across the tube (closed), 90 = along it (open)
  const mode = flowMode(p.opening);
  const surfaceY = p.flaskVolume > 0 ? flaskSurfaceY(p.flaskVolume) : FLASK_BOTTOM - 2;
  const now = performance.now();

  const setFromPointer = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return;
    const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    const dx = Math.abs(pt.x - ox - CX);
    const dy = COCK_Y - pt.y;
    const deg = (Math.atan2(Math.max(dy, 0), Math.max(dx, 1)) * 180) / Math.PI;
    p.onOpeningChange(Math.min(1, Math.max(0, deg / 90)));
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (!p.canFlow) return;
    const big = e.shiftKey ? 0.2 : 0.05;
    const map: Record<string, number> = {
      ArrowUp: p.opening + big,
      ArrowRight: p.opening + big,
      ArrowDown: p.opening - big,
      ArrowLeft: p.opening - big,
      PageUp: p.opening + 0.25,
      PageDown: p.opening - 0.25,
      Home: 0,
      End: 1,
    };
    if (e.key in map) {
      e.preventDefault();
      p.onOpeningChange(Math.min(1, Math.max(0, map[e.key])));
    }
  };

  const flowText = mode === 'closed' ? 'closed' : mode === 'dropwise' ? 'dropwise' : 'fast stream';

  // Burette graduations: 0.5 mL minor, 1 mL, 5 mL major with numbers.
  const ticks: React.ReactNode[] = [];
  for (let i = 0; i <= BURETTE_CAPACITY_ML * 2; i++) {
    const ml = i / 2;
    const major = ml % 5 === 0;
    const whole = ml % 1 === 0;
    const len = major ? 14 : whole ? 9 : 5;
    ticks.push(
      <line key={i} x1={TUBE_L} x2={TUBE_L + len} y1={yOf(ml)} y2={yOf(ml)} stroke="var(--scale-ink)" strokeWidth={major ? 1.2 : 0.8} />
    );
    if (major) {
      ticks.push(
        <text key={`n${i}`} x={TUBE_R + 6} y={yOf(ml)} dominantBaseline="middle" fontSize={fs * 0.85} className="reading" fill="var(--scale-ink)">
          {ml}
        </text>
      );
    }
  }

  // Magnified view around the meniscus: 80 units per mL, so 0.1 mL ticks are 8 units apart.
  const IN_X = 384;
  const IN_Y = 40;
  const IN_W = 200;
  const IN_H = 260;
  const IN_TOP = IN_Y + fs * 2.2;
  const inCY = IN_TOP + (IN_Y + IN_H - IN_TOP) / 2;
  const MAG = 80;
  const lv = p.level ?? 0;
  const inTicks: React.ReactNode[] = [];
  if (p.level !== null) {
    const span = (IN_Y + IN_H - IN_TOP) / 2 / MAG + 0.1;
    const from = Math.max(0, Math.floor((lv - span) * 10));
    const to = Math.min(BURETTE_CAPACITY_ML * 10, Math.ceil((lv + span) * 10));
    for (let k = from; k <= to; k++) {
      const y = inCY + (k / 10 - lv) * MAG;
      const whole = k % 10 === 0;
      const half = k % 5 === 0;
      inTicks.push(
        <line key={k} x1={IN_X + 34} x2={IN_X + 34 + (whole ? 44 : half ? 28 : 16)} y1={y} y2={y} stroke="var(--scale-ink)" strokeWidth={whole ? 1.6 : 1} />
      );
      if (whole) {
        inTicks.push(
          <text key={`t${k}`} x={IN_X + 34 + 50} y={y} dominantBaseline="middle" fontSize={fs} className="reading" fill="var(--scale-ink)">
            {k / 10}
          </text>
        );
      }
    }
  }

  const callout = (x1: number, y1: number, x2: number, y2: number, lines: string[], anchor: 'start' | 'end' = 'start') => (
    <g aria-hidden="true">
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--line-strong)" strokeWidth={1} />
      <circle cx={x1} cy={y1} r={2.2} fill="var(--line-strong)" />
      <text x={x2 + (anchor === 'start' ? 6 : -6)} y={y2} textAnchor={anchor} fontSize={fs} fill="var(--muted)">
        {lines.map((l, i) => (
          <tspan key={i} x={x2 + (anchor === 'start' ? 6 : -6)} dy={i === 0 ? '0.35em' : '1.25em'} fontWeight={i === 0 ? 600 : 400} fill={i === 0 ? 'var(--ink)' : 'var(--muted)'}>
            {l}
          </tspan>
        ))}
      </text>
    </g>
  );

  const stateText =
    p.level === null
      ? 'Burette is empty.'
      : `Burette reads ${formatMl(p.reading ?? 0)} mL. Stopcock ${flowText}. Flask: ${
          p.flaskVolume > 0 ? (p.hasIndicator ? COLOUR_LABEL[p.colour] : 'acid, no indicator yet') : 'empty'
        }.`;

  return (
    <div ref={wrapRef} className="relative h-full w-full select-none">
      <svg
        ref={svgRef}
        role="group"
        aria-labelledby={`${uid}-t`}
        aria-describedby={`${uid}-d`}
        viewBox={`0 0 ${vbW} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        className={`block h-full w-full${p.intro ? ' vl-intro' : ''}`}
      >
        <title id={`${uid}-t`}>Titration apparatus</title>
        <desc id={`${uid}-d`}>{stateText}</desc>
        <defs>
          <clipPath id={`${uid}-flask`}>
            <path d={`${FLASK_PATH} Z`} />
          </clipPath>
          <clipPath id={`${uid}-inset`}>
            <rect x={IN_X + 1} y={IN_TOP} width={IN_W - 2} height={IN_Y + IN_H - IN_TOP - 1} />
          </clipPath>
        </defs>

        {/* Bench */}
        <rect x={0} y={BENCH} width={vbW} height={H - BENCH} fill="var(--bench)" className="vl-in-bench" />
        <path d={`M 0 ${BENCH} H ${vbW}`} pathLength={1} stroke="var(--line-strong)" strokeWidth={1} className="vl-in-line" />

        <g transform={`translate(${ox} 0)`}>
          {/* Retort stand */}
          <g className="vl-in-stand">
            <rect x={30} y={690} width={160} height={16} rx={3} fill="var(--metal-dark)" />
            <rect x={96} y={18} width={8} height={672} rx={2} fill="var(--metal)" />
            <rect x={90} y={110} width={20} height={22} rx={3} fill="var(--metal-dark)" />
            <rect x={110} y={117} width={TUBE_L - 110 - 4} height={8} fill="var(--metal)" />
            <rect x={TUBE_L - 7} y={108} width={TUBE_R - TUBE_L + 14} height={26} rx={4} fill="none" stroke="var(--metal-dark)" strokeWidth={4} />
          </g>

          {/* White tile: makes the faint pink visible */}
          <rect x={170} y={FLASK_BOTTOM} width={260} height={BENCH - FLASK_BOTTOM} fill="var(--tile)" stroke="var(--line-strong)" strokeWidth={1} className="vl-in-bench" />

          {/* Burette liquid */}
          {p.level !== null && (
            <g className="vl-in-fill">
              <rect x={TUBE_L + 1} y={yOf(p.level)} width={TUBE_R - TUBE_L - 2} height={TUBE_BOTTOM - yOf(p.level)} fill="var(--liquid-base)" />
              <path
                d={`M ${TUBE_L + 1} ${yOf(p.level) - 3} Q ${CX} ${yOf(p.level) + 3} ${TUBE_R - 1} ${yOf(p.level) - 3} L ${TUBE_R - 1} ${yOf(p.level) + 1} L ${TUBE_L + 1} ${yOf(p.level) + 1} Z`}
                fill="var(--liquid-base)"
                stroke="var(--glass-stroke)"
                strokeWidth={0.8}
              />
            </g>
          )}
          <g className="vl-in-burette">
          {/* Burette glass */}
          <path
            d={`M ${TUBE_L - 3} ${TUBE_TOP} L ${TUBE_L} ${TUBE_TOP + 4} L ${TUBE_L} ${TUBE_BOTTOM} M ${TUBE_R + 3} ${TUBE_TOP} L ${TUBE_R} ${TUBE_TOP + 4} L ${TUBE_R} ${TUBE_BOTTOM}`}
            fill="none"
            stroke="var(--glass-stroke)"
            strokeWidth={1.6}
          />
          {ticks}
          <text x={TUBE_R + 6} y={Y0 - 18} fontSize={fs * 0.8} fill="var(--muted)">
            mL
          </text>

          {/* Tip */}
          <path
            d={`M ${TUBE_L} ${TUBE_BOTTOM} L ${TUBE_L} ${COCK_Y} L ${CX - 4} ${COCK_Y + 12} L ${CX - 1.6} ${TIP_END} L ${CX + 1.6} ${TIP_END} L ${CX + 4} ${COCK_Y + 12} L ${TUBE_R} ${COCK_Y} L ${TUBE_R} ${TUBE_BOTTOM}`}
            fill={p.level !== null ? 'var(--liquid-base)' : 'var(--glass-fill)'}
            stroke="var(--glass-stroke)"
            strokeWidth={1.4}
          />
          </g>
          <circle ref={p.tipRef} cx={CX} cy={TIP_END + 3} r={0.5} fill="none" aria-hidden="true" />

          {/* Falling drops and stream */}
          {mode === 'fast' && p.canFlow && (
            <rect x={CX - 1.2} y={TIP_END} width={2.4} height={Math.max(0, surfaceY - TIP_END)} fill="var(--liquid-base)" stroke="var(--glass-stroke)" strokeWidth={0.4} />
          )}
          {p.drops.map((start) => {
            const t = Math.min(1, (now - start) / DROP_FALL_MS);
            const y = TIP_END + 4 + t * t * (surfaceY - TIP_END - 4);
            return <ellipse key={start} cx={CX} cy={y} rx={3} ry={3.8} fill="var(--liquid-base)" stroke="var(--glass-stroke)" strokeWidth={0.8} />;
          })}
          {p.drops.length === 0 && mode === 'closed' && p.level !== null && (
            <ellipse cx={CX} cy={TIP_END + 2} rx={1.8} ry={2.2} fill="var(--liquid-base)" stroke="var(--glass-stroke)" strokeWidth={0.6} />
          )}

          {/* Flask contents */}
          <g clipPath={`url(#${uid}-flask)`} className="vl-in-bench">
            {p.flaskVolume > 0 && (
              <>
                <rect x={200} y={surfaceY} width={200} height={FLASK_BOTTOM - surfaceY} fill="var(--liquid-base)" opacity={0.7} />
                {p.hasIndicator && <rect x={200} y={surfaceY} width={200} height={FLASK_BOTTOM - surfaceY} fill={PINK} style={{ opacity: `calc(var(--phenol-gain) * ${p.intensity})` }} />}
                {p.hasIndicator && p.flash > 0.01 && (
                  <ellipse cx={CX} cy={surfaceY + 10} rx={18 + p.flash * 40} ry={6 + p.flash * 10} fill={PINK} opacity={p.flash * 0.55} />
                )}
                {(p.ripples ?? []).map((r) => {
                  const t = Math.min(1, (now - r) / RIPPLE_LIFE_MS);
                  const rx = 5 + t * 52;
                  return (
                    <g key={r} opacity={(1 - t) * 0.75}>
                      <ellipse cx={CX} cy={surfaceY + 1} rx={rx} ry={rx * 0.2} fill="none" stroke="var(--glass-stroke)" strokeWidth={1} />
                      {t > 0.18 && <ellipse cx={CX} cy={surfaceY + 1} rx={rx * 0.55} ry={rx * 0.11} fill="none" stroke="var(--glass-stroke)" strokeWidth={0.8} />}
                    </g>
                  );
                })}
                <line x1={200} x2={400} y1={surfaceY} y2={surfaceY} stroke="var(--glass-stroke)" strokeWidth={0.8} />
              </>
            )}
          </g>
          {/* Flask glass */}
          <g className="vl-in-bench">
            <path d={FLASK_PATH} fill="none" stroke="var(--glass-stroke)" strokeWidth={2} strokeLinejoin="round" />
            <rect x={NECK_L - 4} y={NECK_TOP - 3} width={NECK_R - NECK_L + 8} height={5} rx={2} fill="none" stroke="var(--glass-stroke)" strokeWidth={1.6} />
          </g>

          {/* Stopcock: drag the handle or use arrow keys. Handle across the tube = closed. */}
          <g
            role="slider"
            tabIndex={p.canFlow ? 0 : -1}
            aria-label="Stopcock"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(p.opening * 100)}
            aria-valuetext={`${Math.round(p.opening * 100)}% open, ${flowText}`}
            aria-disabled={!p.canFlow}
            aria-orientation="vertical"
            onKeyDown={onKey}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onPointerDown={(e) => {
              if (!p.canFlow) return;
              dragging.current = true;
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
              setFromPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => dragging.current && setFromPointer(e.clientX, e.clientY)}
            onPointerUp={() => (dragging.current = false)}
            onPointerCancel={() => (dragging.current = false)}
            style={{ cursor: p.canFlow ? 'grab' : 'not-allowed', touchAction: 'none', outline: 'none' }}
            className="vl-in-burette"
          >
            <circle cx={CX} cy={COCK_Y} r={46} fill="transparent" />
            {focused && <circle cx={CX} cy={COCK_Y} r={42} fill="none" stroke="var(--focus)" strokeWidth={2.5} />}
            <rect x={NECK_L - 1} y={COCK_Y - 8} width={NECK_R - NECK_L + 2} height={16} rx={4} fill="var(--glass-fill)" stroke="var(--glass-stroke)" strokeWidth={1.4} />
            <g transform={`rotate(${-angle} ${CX} ${COCK_Y})`} opacity={p.canFlow ? 1 : 0.55}>
              <rect x={CX - 34} y={COCK_Y - 4.5} width={68} height={9} rx={4.5} fill="var(--metal-dark)" />
              <circle cx={CX} cy={COCK_Y} r={7} fill="var(--metal)" stroke="var(--metal-dark)" strokeWidth={2} />
            </g>
          </g>

          {/* Labels */}
          <g className="vl-in-labels">
          {callout(TUBE_R + 1, 352, 380, 352, compact ? ['Burette', 'NaOH 0.100 M'] : ['Burette', '0.100 M NaOH'])}
          {callout(CX + 40, COCK_Y, 380, COCK_Y, compact ? ['Stopcock', mode === 'closed' ? 'Closed' : flowText] : ['Stopcock', `${mode === 'closed' ? 'Closed' : flowText}: drag or use arrow keys`])}
          {callout(370, 650, 420, 610, ['Conical flask', p.flaskVolume > 0 ? `${p.flaskVolume.toFixed(1)} mL` : 'Empty', ...(p.hasIndicator && p.flaskVolume > 0 ? ['+ phenolphthalein'] : [])])}
          {!compact && callout(100, 600, 112, 600, ['Retort stand'])}
          {callout(180, 700, 150, 724, ['White tile'], 'end')}
          </g>

          {/* Meniscus magnifier */}
          <g aria-hidden="true" className="vl-in-labels">
            <line x1={TUBE_R} y1={yOf(lv)} x2={IN_X} y2={inCY} stroke="var(--line-strong)" strokeDasharray="3 3" strokeWidth={1} />
            <rect x={IN_X} y={IN_Y} width={IN_W} height={IN_H} rx={6} fill="var(--surface)" stroke="var(--line-strong)" strokeWidth={1} />
            <text x={IN_X + 12} y={IN_Y + fs * 1.3} fontSize={fs} fontWeight={600} fill="var(--ink)">
              Meniscus ×10
            </text>
            <line x1={IN_X} x2={IN_X + IN_W} y1={IN_TOP} y2={IN_TOP} stroke="var(--line)" />
            <g clipPath={`url(#${uid}-inset)`}>
              {p.level !== null ? (
                <>
                  <path
                    d={`M ${IN_X + 24} ${inCY - 12} Q ${IN_X + IN_W / 2 - 10} ${inCY + 12} ${IN_X + IN_W - 44} ${inCY - 12} L ${IN_X + IN_W - 44} ${IN_Y + IN_H} L ${IN_X + 24} ${IN_Y + IN_H} Z`}
                    fill="var(--liquid-base)"
                    stroke="var(--glass-stroke)"
                    strokeWidth={1.2}
                  />
                  <line x1={IN_X + 24} x2={IN_X + 24} y1={IN_TOP} y2={IN_Y + IN_H} stroke="var(--glass-stroke)" strokeWidth={2} />
                  <line x1={IN_X + IN_W - 44} x2={IN_X + IN_W - 44} y1={IN_TOP} y2={IN_Y + IN_H} stroke="var(--glass-stroke)" strokeWidth={2} />
                  {inTicks}
                  {/* Eye level: bottom of the meniscus */}
                  <line x1={IN_X + 8} x2={IN_X + IN_W - 8} y1={inCY} y2={inCY} stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="5 3" />
                </>
              ) : (
                <text x={IN_X + IN_W / 2} y={inCY} textAnchor="middle" fontSize={fs} fill="var(--muted)">
                  Burette empty
                </text>
              )}
            </g>
          </g>
        </g>
      </svg>
      {p.lockedReason && !p.canFlow && p.level !== null && (
        <p className="pointer-events-none absolute bottom-2 left-2 max-w-[60%] rounded-sm border border-line bg-surface px-2 py-1 text-xs text-muted">
          {p.lockedReason}
        </p>
      )}
    </div>
  );
};
