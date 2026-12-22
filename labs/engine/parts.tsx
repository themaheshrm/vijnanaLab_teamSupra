import React, { useId } from 'react';

/**
 * Shared apparatus drawings. Every part follows the same rules so labs look like one set:
 * - 1.5 px outlines on screen at any zoom (non-scaling stroke)
 * - light from the upper left: a pale highlight on the left, a faint shade on the right
 * - colours from theme tokens; liquids and indicators use their physical colour
 * Each part draws around its own origin, documented per part, at a natural bench size.
 */

export const LINE = {
  strokeWidth: 1.5,
  vectorEffect: 'non-scaling-stroke' as const,
  strokeLinejoin: 'round' as const,
  strokeLinecap: 'round' as const,
};
const glass = { ...LINE, fill: 'var(--glass-fill)', stroke: 'var(--glass-stroke)' };
const metal = { ...LINE, fill: 'var(--metal)', stroke: 'var(--metal-dark)' };
/** Highlight on the lit (left) side. */
const HL = { fill: 'var(--glass-hl)' } as const;
/** Shade on the right side. */
const SH = { fill: 'var(--glass-sh)' } as const;

/** Wraps a part as a shelf thumbnail: fits a w x h part (centred on its origin offset) into a square. */
export const Thumb: React.FC<{ w: number; h: number; cx?: number; cy?: number; size?: number; children: React.ReactNode }> = ({
  w,
  h,
  cx = 0,
  cy = 0,
  size = 56,
  children,
}) => {
  const s = Math.max(w, h) + 12;
  return (
    <svg viewBox={`${cx - s / 2} ${cy - s / 2} ${s} ${s}`} width={size} height={size} aria-hidden="true" className="block shrink-0 overflow-visible">
      {children}
    </svg>
  );
};

/* --------------------------------------------------------------- Glassware */

/** Beaker. Origin: bottom centre. Natural size 120 x 150. `level` 0..1 of the usable height. */
export const Beaker: React.FC<{ w?: number; h?: number; level?: number; liquid?: string; animate?: boolean }> = ({
  w = 120,
  h = 150,
  level = 0,
  liquid = 'var(--liquid-base)',
  animate = true,
}) => {
  const id = useId().replace(/:/g, '');
  const l = -w / 2;
  const r = w / 2;
  const inner = `M ${l + 2} ${-h + 10} L ${l + 2} -7 Q ${l + 2} -2 ${l + 7} -2 L ${r - 7} -2 Q ${r - 2} -2 ${r - 2} -7 L ${r - 2} ${-h + 10} Z`;
  const fillH = h - 22;
  return (
    <g>
      <defs>
        <clipPath id={`${id}-in`}>
          <path d={inner} />
        </clipPath>
      </defs>
      <path d={`M ${l - 7} ${-h - 3} L ${l} ${-h + 5} L ${l} -8 Q ${l} 0 ${l + 8} 0 L ${r - 8} 0 Q ${r} 0 ${r} -8 L ${r} ${-h} L ${r + 3} ${-h - 3}`} {...glass} />
      <g clipPath={`url(#${id}-in)`}>
        <rect
          x={l}
          y={-2 - fillH}
          width={w}
          height={fillH}
          fill={liquid}
          style={{
            transformBox: 'fill-box',
            transformOrigin: '50% 100%',
            transform: `scaleY(${Math.max(0, Math.min(1, level))})`,
            transition: animate ? 'transform 700ms ease-out, fill 600ms linear' : undefined,
          }}
        />
      </g>
      {/* Graduations on the right */}
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1={r - 16} x2={r - 4} y1={-2 - fillH * f} y2={-2 - fillH * f} stroke="var(--glass-stroke)" {...LINE} strokeWidth={1} />
      ))}
      <rect x={l + 6} y={-h + 16} width={6} height={h - 34} rx={3} {...HL} />
      <rect x={r - 9} y={-h + 16} width={5} height={h - 34} rx={2.5} {...SH} />
    </g>
  );
};

/** Reagent bottle with stopper. Origin: bottom centre. Natural size 66 x 124. */
export const Bottle: React.FC<{ label: string; liquid?: string; level?: number; fs?: number; dark?: boolean }> = ({
  label,
  liquid = 'var(--liquid-base)',
  level = 0.7,
  fs = 12,
  dark = false,
}) => {
  const id = useId().replace(/:/g, '');
  const body = 'M -33 -8 Q -33 0 -25 0 L 25 0 Q 33 0 33 -8 L 33 -72 Q 33 -84 20 -86 L 11 -88 L 11 -100 L -11 -100 L -11 -88 L -20 -86 Q -33 -84 -33 -72 Z';
  return (
    <g>
      <defs>
        <clipPath id={`${id}-b`}>
          <path d={body} />
        </clipPath>
      </defs>
      <path d={body} {...glass} fill={dark ? '#6b4a2a' : 'var(--glass-fill)'} fillOpacity={dark ? 0.35 : 1} />
      <rect x={-34} y={-86 * level} width={68} height={86 * level} fill={liquid} clipPath={`url(#${id}-b)`} />
      <path d={body} fill="none" stroke="var(--glass-stroke)" {...LINE} />
      {/* Stopper */}
      <path d="M -13 -100 L -13 -110 Q -13 -116 -7 -116 L 7 -116 Q 13 -116 13 -110 L 13 -100 Z" {...metal} fill="var(--metal-dark)" stroke="var(--metal-dark)" />
      {/* Label */}
      <rect x={-26} y={-62} width={52} height={30} rx={2} fill="var(--tile)" stroke="var(--glass-stroke)" {...LINE} strokeWidth={1} />
      <text x={0} y={-47} textAnchor="middle" dominantBaseline="middle" fontSize={fs} fontWeight={600} fill="#13211d">
        {label}
      </text>
      <rect x={-29} y={-78} width={5} height={66} rx={2.5} {...HL} />
      <rect x={25} y={-76} width={4} height={62} rx={2} {...SH} />
    </g>
  );
};

/** Indicator paper strip. Origin: top centre (the end you hold). Natural size 16 x 118; pad is the bottom 30. */
export const Strip: React.FC<{ pad?: string; w?: number; len?: number; padClass?: string }> = ({ pad = '#efe3b4', w = 16, len = 118, padClass }) => (
  <g>
    <rect x={-w / 2} y={0} width={w} height={len} rx={1.5} fill="#f6f2e6" stroke="var(--glass-stroke)" {...LINE} />
    <rect x={-w / 2 + 1} y={len - 30} width={w - 2} height={29} fill={pad} className={padClass} />
    <line x1={-w / 2} x2={w / 2} y1={len - 30} y2={len - 30} stroke="var(--glass-stroke)" {...LINE} strokeWidth={1} />
  </g>
);

/** Booklet of pH paper (shelf only). Origin: centre. 70 x 90. */
export const StripPack: React.FC = () => (
  <g>
    <rect x={-35} y={-45} width={70} height={90} rx={4} fill="var(--tile)" stroke="var(--glass-stroke)" {...LINE} />
    {[-18, -6, 6, 18].map((x) => (
      <g key={x} transform={`translate(${x} -38)`}>
        <Strip w={9} len={70} pad={x < 0 ? '#ee4c2a' : x < 10 ? '#f5cf1f' : '#3aa65a'} />
      </g>
    ))}
    <rect x={-35} y={20} width={70} height={25} fill="var(--metal)" stroke="var(--metal-dark)" {...LINE} />
    <text x={0} y={33} textAnchor="middle" dominantBaseline="middle" fontSize={12} fontWeight={600} fill="#ffffff">
      pH 1–14
    </text>
  </g>
);

/* -------------------------------------------------------------- Electrical */

/** Moving-coil meter. Origin: centre. Natural size 130 x 116. Terminals at (±65, 0). */
export const Meter: React.FC<{ letter: 'A' | 'V'; value: number; max: number; ticks: number[]; fs?: number; overload?: boolean; animate?: boolean }> = ({
  letter,
  value,
  max,
  ticks,
  fs = 12,
  overload = false,
  animate = true,
}) => {
  const r = 44;
  const cy = 14;
  const a0 = (-150 * Math.PI) / 180;
  const a1 = (-30 * Math.PI) / 180;
  const frac = Math.min(1.04, Math.max(-0.02, value / max));
  const ang = a0 + (a1 - a0) * frac;
  const pt = (a: number, rr: number) => [rr * Math.cos(a), cy + rr * Math.sin(a)] as const;
  return (
    <g>
      <rect x={-58} y={-58} width={116} height={116} rx={10} {...metal} />
      <rect x={-50} y={-50} width={100} height={70} rx={6} fill="var(--surface)" stroke="var(--metal-dark)" {...LINE} />
      {ticks.map((tv) => {
        const a = a0 + (a1 - a0) * (tv / max);
        const [x1, y1] = pt(a, r);
        const [x2, y2] = pt(a, r - 8);
        const [tx, ty] = pt(a, r - 17);
        return (
          <g key={tv}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--ink)" {...LINE} strokeWidth={1.2} />
            <text x={tx} y={ty} textAnchor="middle" dominantBaseline="middle" fontSize={Math.min(fs * 0.62, 11)} className="reading" fill="var(--ink)">
              {tv}
            </text>
          </g>
        );
      })}
      {Array.from({ length: 21 }, (_, i) => {
        const a = a0 + ((a1 - a0) * i) / 20;
        const [x1, y1] = pt(a, r);
        const [x2, y2] = pt(a, r - 4);
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--ink)" strokeWidth={0.8} vectorEffect="non-scaling-stroke" />;
      })}
      <g style={{ transform: `rotate(${(ang * 180) / Math.PI + 90}deg)`, transformOrigin: `0px ${cy}px`, transition: animate ? 'transform 250ms ease-out' : undefined }}>
        <line x1={0} y1={cy} x2={0} y2={cy - r + 2} stroke={overload ? 'var(--danger)' : 'var(--accent)'} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinecap="round" />
      </g>
      <circle cx={0} cy={cy} r={4} fill="var(--ink)" />
      <text x={0} y={42} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 1.3} fontWeight={700} fill="#ffffff">
        {letter}
      </text>
      <rect x={-54} y={-54} width={6} height={100} rx={3} {...HL} opacity={0.6} />
      <Terminal x={-65} y={0} pos={false} />
      <Terminal x={65} y={0} pos />
    </g>
  );
};

/** Binding-post terminal. Red for +, dark for −. */
export const Terminal: React.FC<{ x: number; y: number; pos: boolean }> = ({ x, y, pos }) => (
  <g>
    <circle cx={x} cy={y} r={7} fill={pos ? '#c8312f' : '#2b3431'} stroke="var(--metal-dark)" {...LINE} />
    <circle cx={x - 2} cy={y - 2} r={2} fill="#ffffff" opacity={0.5} />
  </g>
);

/** Battery of four 1.5 V cells in a holder. Origin: centre. Natural size 170 x 84. Terminals at (±85, 0); + on the right. */
export const Battery: React.FC<{ fs?: number }> = ({ fs = 12 }) => (
  <g>
    <rect x={-76} y={-38} width={152} height={76} rx={6} fill="var(--sunken)" stroke="var(--metal-dark)" {...LINE} />
    {[-54, -18, 18, 54].map((x) => (
      <g key={x}>
        <rect x={x - 16} y={-28} width={32} height={56} rx={4} fill="#2f3a36" stroke="var(--metal-dark)" {...LINE} />
        <rect x={x - 16} y={-28} width={32} height={14} rx={4} fill="#d3a43a" />
        <rect x={x - 12} y={-24} width={4} height={48} rx={2} fill="#ffffff" opacity={0.3} />
      </g>
    ))}
    <text x={0} y={10} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.9} fontWeight={600} fill="#ffffff" className="reading">
      6 V
    </text>
    <text x={-66} y={-46} textAnchor="middle" fontSize={fs} fontWeight={700} fill="var(--ink)">
      −
    </text>
    <text x={66} y={-46} textAnchor="middle" fontSize={fs} fontWeight={700} fill="var(--ink)">
      +
    </text>
    <line x1={-85} x2={-76} y1={0} y2={0} stroke="var(--metal-dark)" {...LINE} />
    <line x1={76} x2={85} y1={0} y2={0} stroke="var(--metal-dark)" {...LINE} />
    <Terminal x={-85} y={0} pos={false} />
    <Terminal x={85} y={0} pos />
  </g>
);

/** Fixed resistor: coil on a ceramic former. Origin: centre. Natural size 160 x 60. Terminals at (±80, 0). */
export const Resistor: React.FC<{ fs?: number; label?: string }> = ({ fs = 12, label = 'R' }) => (
  <g>
    <line x1={-80} x2={80} y1={0} y2={0} stroke="var(--metal-dark)" {...LINE} />
    <rect x={-56} y={-20} width={112} height={40} rx={8} fill="#e9dcc2" stroke="var(--metal-dark)" {...LINE} />
    {Array.from({ length: 13 }, (_, i) => (
      <line key={i} x1={-44 + i * 7.5} x2={-40 + i * 7.5} y1={-20} y2={20} stroke="#8a5a2b" {...LINE} strokeWidth={1.2} />
    ))}
    <rect x={-52} y={-16} width={104} height={6} rx={3} {...HL} />
    <rect x={-20} y={-34} width={40} height={18} rx={3} fill="var(--surface)" stroke="var(--metal-dark)" {...LINE} />
    <text x={0} y={-25} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.85} fontWeight={700} fill="var(--ink)">
      {label}
    </text>
    <Terminal x={-80} y={0} pos={false} />
    <Terminal x={80} y={0} pos />
  </g>
);

export const RHEO = { half: 95, track: 66, barY: -34 };

/** Rheostat: coil on a tube, a sliding contact on the top bar. Origin: centre. 190 x 92. Terminals at (±95, 0). `pos` 0..1. */
export const Rheostat: React.FC<{ pos?: number; showContact?: boolean }> = ({ pos = 0.5, showContact = true }) => {
  const cx = -RHEO.track + 2 * RHEO.track * pos;
  return (
    <g>
      <line x1={-95} x2={-78} y1={0} y2={0} stroke="var(--metal-dark)" {...LINE} />
      <line x1={78} x2={95} y1={0} y2={0} stroke="var(--metal-dark)" {...LINE} />
      {/* End blocks */}
      <rect x={-80} y={-44} width={14} height={70} rx={2} {...metal} />
      <rect x={66} y={-44} width={14} height={70} rx={2} {...metal} />
      {/* Tube with coil */}
      <rect x={-66} y={-14} width={132} height={32} rx={14} fill="#e9dcc2" stroke="var(--metal-dark)" {...LINE} />
      {Array.from({ length: 30 }, (_, i) => (
        <line key={i} x1={-60 + i * 4.2} x2={-57 + i * 4.2} y1={-14} y2={18} stroke="#8a5a2b" strokeWidth={0.9} vectorEffect="non-scaling-stroke" />
      ))}
      <rect x={-62} y={-10} width={124} height={5} rx={2.5} {...HL} />
      {/* Top bar */}
      <rect x={-78} y={RHEO.barY - 4} width={156} height={8} rx={2} {...metal} />
      {showContact && <RheostatContact x={cx} />}
      <Terminal x={-95} y={0} pos={false} />
      <Terminal x={95} y={0} pos />
    </g>
  );
};

export const RheostatContact: React.FC<{ x: number }> = ({ x }) => (
  <g>
    <rect x={x - 10} y={RHEO.barY - 12} width={20} height={24} rx={3} fill="var(--metal-dark)" stroke="var(--metal-dark)" {...LINE} />
    <line x1={x} x2={x} y1={RHEO.barY + 12} y2={-14} stroke="var(--metal-dark)" {...LINE} strokeWidth={2} />
    <rect x={x - 7} y={RHEO.barY - 9} width={4} height={18} rx={2} {...HL} />
  </g>
);
