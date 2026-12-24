import React, { useEffect, useId, useRef, useState } from 'react';
import type { MeterSpec, PartKind } from './circuit';

/**
 * Ohm's law apparatus, drawn top-down on the bench. Rules shared by every part:
 * - light from the upper left: highlights on top-left edges, a flat shadow to the lower right
 * - outlines 1.5 px on screen (non-scaling); materials keep their physical colours in both themes
 * - each part draws around its own centre; terminal posts are listed in TERM_POS
 */

export const LINE = { strokeWidth: 1.5, vectorEffect: 'non-scaling-stroke' as const, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
const THIN = { ...LINE, strokeWidth: 1 };

export const MAT = {
  brass: { fill: '#c9a24a', stroke: '#6f5418', hl: '#efd98f', dark: '#9b7a2b' },
  steel: { fill: '#b3bcbe', stroke: '#4f585a', hl: '#eef2f3', dark: '#879092' },
  ebonite: { fill: '#2a2725', stroke: '#0f0e0d', hl: '#5a544e' },
  wood: { fill: '#c69766', stroke: '#6e4b28', grain: '#a97b4b', hl: '#e2bd8f', dark: '#8f6638' },
  ceramic: { fill: '#ece3cf', stroke: '#857659' },
  copper: '#b0612b',
  dial: '#f8f6ef',
  ink: '#1c1d1b',
  red: '#c3302c',
  black: '#24292a',
} as const;

const SHADOW = { dx: 5, dy: 7, fill: 'rgba(0,0,0,0.16)' };

/** Terminal positions relative to each part's centre. */
export const TERM_POS: Record<PartKind, Record<string, { x: number; y: number }>> = {
  battery: { '-': { x: -84, y: 42 }, '+': { x: 84, y: 42 } },
  key: { a: { x: -50, y: -14 }, b: { x: 50, y: -14 } },
  rheostat: { A: { x: -128, y: 38 }, B: { x: 128, y: 38 }, C: { x: 128, y: -40 } },
  ammeter: { '-': { x: -66, y: 62 }, '+': { x: 66, y: 62 } },
  voltmeter: { '-': { x: -66, y: 62 }, '+': { x: 66, y: 62 } },
  resistor: { a: { x: -76, y: 0 }, b: { x: 76, y: 0 } },
  bulb: { a: { x: -66, y: 8 }, b: { x: 66, y: 8 } },
};

/** Footprint of each part, for shelf thumbnails and the bench layout. */
export const SIZE: Record<PartKind, { w: number; h: number }> = {
  battery: { w: 224, h: 128 },
  key: { w: 160, h: 112 },
  rheostat: { w: 284, h: 112 },
  ammeter: { w: 184, h: 172 },
  voltmeter: { w: 184, h: 172 },
  resistor: { w: 192, h: 76 },
  bulb: { w: 168, h: 96 },
};

/** Post colour: red for +, black for −, brass otherwise. */
export const postKind = (t: string): 'red' | 'black' | 'brass' => (t === '+' ? 'red' : t === '-' ? 'black' : 'brass');

/* ------------------------------------------------------------ Materials */

const Shadow: React.FC<{ x: number; y: number; w: number; h: number; rx?: number }> = ({ x, y, w, h, rx = 6 }) => (
  <rect x={x + SHADOW.dx} y={y + SHADOW.dy} width={w} height={h} rx={rx} fill={SHADOW.fill} />
);

/** A wooden board with grain and a lit top-left edge. */
const Board: React.FC<{ x: number; y: number; w: number; h: number; rx?: number; fill?: string }> = ({ x, y, w, h, rx = 5, fill = MAT.wood.fill }) => {
  const lines = Math.max(2, Math.floor(h / 16));
  return (
    <g>
      <Shadow x={x} y={y} w={w} h={h} rx={rx} />
      <rect x={x} y={y} width={w} height={h} rx={rx} fill={fill} stroke={MAT.wood.stroke} {...LINE} />
      {Array.from({ length: lines }, (_, i) => {
        const yy = y + ((i + 0.7) * h) / (lines + 0.4);
        const k = (i % 2 ? 1 : -1) * 3;
        return (
          <path
            key={i}
            d={`M ${x + 8} ${yy} C ${x + w * 0.3} ${yy + k}, ${x + w * 0.55} ${yy - k}, ${x + w - 8} ${yy + k * 0.5}`}
            fill="none"
            stroke={MAT.wood.grain}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
            opacity={0.7}
          />
        );
      })}
      <path d={`M ${x + rx} ${y + 1.5} H ${x + w - rx} M ${x + 1.5} ${y + rx} V ${y + h - rx}`} stroke={MAT.wood.hl} {...LINE} strokeWidth={2} />
      <path d={`M ${x + rx} ${y + h - 1.5} H ${x + w - rx} M ${x + w - 1.5} ${y + rx} V ${y + h - rx}`} stroke={MAT.wood.dark} {...LINE} />
    </g>
  );
};

/** Knurled binding post seen from above. */
export const Post: React.FC<{ x: number; y: number; kind?: 'red' | 'black' | 'brass' }> = ({ x, y, kind = 'brass' }) => {
  const cap = kind === 'red' ? MAT.red : kind === 'black' ? MAT.black : MAT.brass.fill;
  return (
    <g>
      <circle cx={x + 3} cy={y + 4} r={12} fill={SHADOW.fill} />
      <circle cx={x} cy={y} r={12} fill={MAT.brass.dark} stroke={MAT.brass.stroke} {...LINE} />
      {Array.from({ length: 16 }, (_, i) => {
        const a = (i / 16) * Math.PI * 2;
        return <line key={i} x1={x + Math.cos(a) * 9.5} y1={y + Math.sin(a) * 9.5} x2={x + Math.cos(a) * 12} y2={y + Math.sin(a) * 12} stroke={MAT.brass.stroke} strokeWidth={0.8} vectorEffect="non-scaling-stroke" />;
      })}
      <circle cx={x} cy={y} r={8} fill={cap} stroke={kind === 'brass' ? MAT.brass.stroke : '#111'} {...LINE} />
      <circle cx={x - 3} cy={y - 3} r={2.6} fill="#ffffff" opacity={kind === 'black' ? 0.35 : 0.55} />
      <circle cx={x} cy={y} r={2} fill="#151515" opacity={0.7} />
    </g>
  );
};

/** Engraved label text: dark on light materials. */
const Engrave: React.FC<{ x: number; y: number; fs: number; children: React.ReactNode; fill?: string; anchor?: 'start' | 'middle' | 'end'; weight?: number }> = ({
  x,
  y,
  fs,
  children,
  fill = MAT.ink,
  anchor = 'middle',
  weight = 600,
}) => (
  <text x={x} y={y} textAnchor={anchor} dominantBaseline="middle" fontSize={fs} fontWeight={weight} fill={fill} style={{ pointerEvents: 'none' }}>
    {children}
  </text>
);

/* -------------------------------------------------------------- Battery */

/** Three 1.5 V cells in a wooden box, with a 1 A cartridge fuse in series. */
export const BatteryBox: React.FC<{ fs?: number; fuseOk?: boolean }> = ({ fs = 13, fuseOk = true }) => (
  <g>
    <Board x={-112} y={-64} w={224} h={128} rx={6} />
    <rect x={-100} y={-52} width={200} height={76} rx={3} fill={MAT.wood.dark} stroke={MAT.wood.stroke} {...THIN} />
    {[-40, -14, 12].map((y, i) => {
      const plusRight = i % 2 === 0;
      return (
        <g key={y}>
          <rect x={-86} y={y} width={164} height={22} rx={10} fill="#8b9496" stroke={MAT.steel.stroke} {...THIN} />
          <rect x={-62} y={y} width={116} height={22} fill="#2a4a7c" />
          <rect x={-62} y={y + 3} width={116} height={4} fill="#ffffff" opacity={0.25} />
          <text x={-4} y={y + 13} textAnchor="middle" dominantBaseline="middle" fontSize={Math.min(11, fs * 0.72)} fontWeight={700} fill="#f2f2f2" style={{ pointerEvents: 'none' }}>
            1.5 V
          </text>
          <rect x={plusRight ? 76 : -92} y={y + 7} width={7} height={8} rx={2} fill={MAT.steel.fill} stroke={MAT.steel.stroke} {...THIN} />
          <rect x={-84} y={y + 2} width={160} height={3} rx={1.5} fill="#ffffff" opacity={0.3} />
        </g>
      );
    })}
    {/* Series straps */}
    <path d="M 84 -29 C 96 -29, 96 -3, 84 -3" fill="none" stroke={MAT.brass.fill} strokeWidth={4} vectorEffect="non-scaling-stroke" />
    <path d="M -92 -3 C -102 -3, -102 23, -92 23" fill="none" stroke={MAT.brass.fill} strokeWidth={4} vectorEffect="non-scaling-stroke" />
    {/* Fuse cartridge on the front strip */}
    <g>
      <rect x={-34} y={34} width={68} height={16} rx={3} fill="var(--glass-fill)" stroke="var(--glass-stroke)" {...LINE} />
      <rect x={-40} y={33} width={12} height={18} rx={2} fill={MAT.steel.fill} stroke={MAT.steel.stroke} {...THIN} />
      <rect x={28} y={33} width={12} height={18} rx={2} fill={MAT.steel.fill} stroke={MAT.steel.stroke} {...THIN} />
      {fuseOk ? (
        <line x1={-28} x2={28} y1={42} y2={42} stroke="#6b6b6b" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
      ) : (
        <g>
          <rect x={-28} y={35} width={56} height={14} fill="#4a4440" opacity={0.45} />
          <path d="M -28 42 L -8 42 L -4 38 M 6 46 L 10 42 L 28 42" fill="none" stroke="#3a3a3a" strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
        </g>
      )}
      <rect x={-30} y={36} width={60} height={3} rx={1.5} fill="#ffffff" opacity={0.5} />
    </g>
    <Engrave x={-60} y={42} fs={fs * 0.95} fill="#1a1a1a">
      −
    </Engrave>
    <Engrave x={60} y={42} fs={fs * 0.95} fill="#1a1a1a">
      +
    </Engrave>
    <Engrave x={0} y={58} fs={Math.min(fs * 0.7, 12)} fill="#2a1d10" weight={600}>
      FUSE 1 A
    </Engrave>
    <Post {...TERM_POS.battery['-']} kind="black" />
    <Post {...TERM_POS.battery['+']} kind="red" />
  </g>
);

/* ------------------------------------------------------------------ Key */

/** Plug key: two brass blocks on ebonite; the brass plug bridges them when pushed in. */
export const PlugKey: React.FC<{ plugIn: boolean; fs?: number; drawPlug?: boolean }> = ({ plugIn, drawPlug = true }) => (
  <g>
    <Shadow x={-80} y={-50} w={160} h={104} rx={8} />
    <rect x={-80} y={-50} width={160} height={104} rx={8} fill={MAT.ebonite.fill} stroke={MAT.ebonite.stroke} {...LINE} />
    <path d="M -72 -48.5 H 72 M -78.5 -42 V 46" stroke={MAT.ebonite.hl} {...LINE} strokeWidth={2} />
    {[-1, 1].map((sd) => (
      <g key={sd}>
        <rect x={sd < 0 ? -66 : 8} y={-36} width={58} height={44} rx={3} fill={MAT.brass.fill} stroke={MAT.brass.stroke} {...LINE} />
        <rect x={sd < 0 ? -64 : 10} y={-34} width={54} height={4} rx={2} fill={MAT.brass.hl} opacity={0.8} />
      </g>
    ))}
    {/* Tapered hole between the blocks */}
    <circle cx={0} cy={-14} r={10} fill="#141210" stroke={MAT.brass.stroke} {...THIN} />
    {drawPlug && <KeyPlug plugIn={plugIn} />}
    <Post {...TERM_POS.key.a} />
    <Post {...TERM_POS.key.b} />
  </g>
);

/** Where the plug sits: in the hole, or lying on the base. */
export const PLUG_AT = { in: { x: 0, y: -14 }, out: { x: 22, y: 36 } };

export const KeyPlug: React.FC<{ plugIn: boolean }> = ({ plugIn }) => {
  const p = plugIn ? PLUG_AT.in : PLUG_AT.out;
  return plugIn ? (
    <g>
      <circle cx={p.x + 3} cy={p.y + 4} r={16} fill={SHADOW.fill} />
      <circle cx={p.x} cy={p.y} r={16} fill={MAT.ebonite.fill} stroke={MAT.brass.stroke} {...LINE} />
      <circle cx={p.x} cy={p.y} r={10} fill="#3a3531" />
      <circle cx={p.x - 5} cy={p.y - 5} r={3.5} fill="#ffffff" opacity={0.3} />
    </g>
  ) : (
    <g>
      <path d={`M ${p.x - 46} ${p.y - 4} L ${p.x - 14} ${p.y - 6} L ${p.x - 14} ${p.y + 6} L ${p.x - 46} ${p.y + 4} Z`} fill={MAT.brass.fill} stroke={MAT.brass.stroke} {...LINE} />
      <rect x={p.x - 44} y={p.y - 3} width={28} height={2} fill={MAT.brass.hl} />
      <circle cx={p.x + 2} cy={p.y + 3} r={15} fill={SHADOW.fill} />
      <circle cx={p.x} cy={p.y} r={15} fill={MAT.ebonite.fill} stroke="#000" {...LINE} />
      <circle cx={p.x - 5} cy={p.y - 5} r={3.5} fill="#ffffff" opacity={0.3} />
    </g>
  );
};

/* ------------------------------------------------------------- Rheostat */

export const RHEO = { x0: -108, x1: 108, barY: -36 };
export const rheoX = (pos: number) => RHEO.x0 + (RHEO.x1 - RHEO.x0) * pos;

/** Sliding rheostat: nichrome coil on a ceramic tube; brass jockey on a square steel bar. */
export const RheostatPart: React.FC<{ fs?: number; pos?: number; drawJockey?: boolean }> = ({ fs = 13, pos = 0.5, drawJockey = true }) => (
  <g>
    <Shadow x={-124} y={-16} w={248} h={40} rx={18} />
    {/* End plates */}
    {[-1, 1].map((sd) => (
      <g key={sd}>
        <Shadow x={sd < 0 ? -142 : 128} y={-54} w={14} h={106} rx={2} />
        <rect x={sd < 0 ? -142 : 128} y={-54} width={14} height={106} rx={2} fill={MAT.steel.fill} stroke={MAT.steel.stroke} {...LINE} />
        <rect x={sd < 0 ? -140 : 130} y={-52} width={3} height={102} fill={MAT.steel.hl} />
      </g>
    ))}
    {/* Tube and coil */}
    <rect x={-128} y={-16} width={256} height={36} rx={17} fill={MAT.ceramic.fill} stroke={MAT.ceramic.stroke} {...LINE} />
    {Array.from({ length: 64 }, (_, i) => {
      const x = -118 + i * 3.7;
      return <line key={i} x1={x} x2={x + 2.2} y1={-15} y2={19} stroke={MAT.copper} strokeWidth={1.1} vectorEffect="non-scaling-stroke" />;
    })}
    <rect x={-120} y={-12} width={240} height={5} rx={2.5} fill="#ffffff" opacity={0.45} />
    {/* Square bar */}
    <rect x={-128} y={RHEO.barY - 4} width={256} height={8} rx={1} fill={MAT.steel.fill} stroke={MAT.steel.stroke} {...LINE} />
    <rect x={-126} y={RHEO.barY - 3} width={252} height={2} fill={MAT.steel.hl} />
    {drawJockey && <Jockey x={rheoX(pos)} />}
    <Engrave x={-118} y={38} fs={Math.min(fs * 0.8, 13)} anchor="start" fill="var(--ink)">
      A
    </Engrave>
    <Engrave x={110} y={38} fs={Math.min(fs * 0.8, 13)} anchor="end" fill="var(--ink)">
      B
    </Engrave>
    <Engrave x={110} y={-56} fs={Math.min(fs * 0.8, 13)} anchor="end" fill="var(--ink)">
      C
    </Engrave>
    <Engrave x={0} y={40} fs={Math.min(fs * 0.75, 12)} fill="var(--muted)" weight={500}>
      0–30 Ω
    </Engrave>
    <Post {...TERM_POS.rheostat.A} />
    <Post {...TERM_POS.rheostat.B} />
    <Post {...TERM_POS.rheostat.C} />
  </g>
);

export const Jockey: React.FC<{ x: number }> = ({ x }) => (
  <g>
    <rect x={x - 13 + 3} y={RHEO.barY - 12 + 4} width={26} height={26} rx={3} fill={SHADOW.fill} />
    <line x1={x} x2={x} y1={RHEO.barY + 10} y2={-15} stroke={MAT.brass.stroke} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
    <rect x={x - 13} y={RHEO.barY - 12} width={26} height={26} rx={3} fill={MAT.brass.fill} stroke={MAT.brass.stroke} {...LINE} />
    <rect x={x - 11} y={RHEO.barY - 10} width={22} height={4} rx={2} fill={MAT.brass.hl} />
    <line x1={x - 6} x2={x + 6} y1={RHEO.barY + 4} y2={RHEO.barY + 4} stroke={MAT.brass.stroke} strokeWidth={1} vectorEffect="non-scaling-stroke" />
    <line x1={x - 6} x2={x + 6} y1={RHEO.barY + 8} y2={RHEO.barY + 8} stroke={MAT.brass.stroke} strokeWidth={1} vectorEffect="non-scaling-stroke" />
  </g>
);

/* ------------------------------------------------------------- Resistor */

/** Resistance coil on a wooden board. The value is not printed: it is what you measure. */
export const ResistorPart: React.FC<{ fs?: number }> = ({ fs = 13 }) => (
  <g>
    <Board x={-96} y={-38} w={192} h={76} />
    <line x1={-76} x2={-50} y1={0} y2={0} stroke={MAT.copper} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
    <line x1={50} x2={76} y1={0} y2={0} stroke={MAT.copper} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
    <rect x={-52} y={-16} width={104} height={32} rx={4} fill={MAT.ceramic.fill} stroke={MAT.ceramic.stroke} {...LINE} />
    {Array.from({ length: 22 }, (_, i) => (
      <ellipse key={i} cx={-46 + i * 4.4} cy={0} rx={1.8} ry={15} fill="none" stroke={MAT.copper} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
    ))}
    <rect x={-50} y={-14} width={100} height={4} rx={2} fill="#ffffff" opacity={0.4} />
    <rect x={-16} y={-34} width={32} height={15} rx={2} fill="#f4efe2" stroke={MAT.wood.stroke} {...THIN} />
    <Engrave x={0} y={-26} fs={Math.min(fs * 0.75, 12)}>
      R
    </Engrave>
    <Post {...TERM_POS.resistor.a} />
    <Post {...TERM_POS.resistor.b} />
  </g>
);

/* ----------------------------------------------------------------- Bulb */

const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = (c: number[]) => `rgb(${c[0]} ${c[1]} ${c[2]})`;

/** Torch bulb in a batten holder. `glow` is power over rated power: the filament heats from dull red to yellow-white. */
export const BulbPart: React.FC<{ fs?: number; glow?: number }> = ({ glow = 0 }) => {
  const g = Math.max(0, Math.min(1.2, glow));
  const fil = g < 0.02 ? '#5b5249' : rgb(g < 0.35 ? mix([120, 40, 20], [220, 80, 20], g / 0.35) : mix([230, 110, 30], [255, 236, 170], Math.min(1, (g - 0.35) / 0.65)));
  const tint = Math.max(0, Math.min(0.75, (g - 0.08) * 0.9));
  return (
    <g>
      <Board x={-84} y={-40} w={168} h={88} />
      <path d={`M ${TERM_POS.bulb.a.x} 8 H -30 M 30 8 H ${TERM_POS.bulb.b.x}`} stroke={MAT.brass.fill} strokeWidth={6} vectorEffect="non-scaling-stroke" />
      <circle cx={3} cy={4} r={31} fill={SHADOW.fill} />
      <circle cx={0} cy={0} r={31} fill={MAT.brass.dark} stroke={MAT.brass.stroke} {...LINE} />
      <circle cx={0} cy={0} r={25} fill={MAT.brass.fill} stroke={MAT.brass.stroke} {...THIN} />
      <circle cx={0} cy={0} r={20} fill="var(--glass-fill)" stroke="var(--glass-stroke)" {...LINE} />
      <circle cx={0} cy={0} r={19} fill="#ffcf6a" opacity={tint} />
      <path d="M -9 4 L -6 -4 L -3 4 L 0 -4 L 3 4 L 6 -4 L 9 4" fill="none" stroke={fil} strokeWidth={g > 0.35 ? 2.2 : 1.6} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <path d="M -9 4 L -12 12 M 9 4 L 12 12" stroke="#7d7a74" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      <circle cx={-7} cy={-9} r={4} fill="#ffffff" opacity={0.55} />
      <Post {...TERM_POS.bulb.a} />
      <Post {...TERM_POS.bulb.b} />
    </g>
  );
};

/* ---------------------------------------------------------------- Meter */

export const DIAL = { pivotY: 30, rMirror0: 60, rMirror1: 68, rTick: 70, rNum: 92, sweep: 50 };

/** Needle angle from vertical, degrees, for a value on the scale. */
export const needleAngle = (v: number, m: MeterSpec) => -DIAL.sweep + (2 * DIAL.sweep * v) / m.full;

const polar = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180;
  return { x: Math.sin(a) * r, y: DIAL.pivotY - Math.cos(a) * r };
};

const fmtNum = (v: number) => (Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(1));

const arc = (r: number) => {
  const a = polar(-DIAL.sweep - 3, r);
  const b = polar(DIAL.sweep + 3, r);
  return `M ${a.x} ${a.y} A ${r} ${r} 0 0 1 ${b.x} ${b.y}`;
};

/** The printed face of a dial: divisions, numbers, mirror strip. It never changes while the needle swings. */
const DialFace = React.memo(function DialFace({ m, letter, fs, detail }: { m: MeterSpec; letter: 'A' | 'V'; fs: number; detail: boolean }) {
  const numFs = detail ? 10 : Math.min(12, fs * 0.62);
  return (
    <g>
      <rect x={-80} y={-72} width={160} height={114} rx={6} fill={MAT.dial} stroke="#6e6a5f" {...LINE} />
      {/* Mirror strip */}
      <path d={`${arc(DIAL.rMirror1)}`} fill="none" stroke="#b9c3c6" strokeWidth={detail ? 9 : 7} strokeLinecap="butt" />
      <path d={arc(DIAL.rMirror1 + 4)} fill="none" stroke="#7d878a" strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
      <path d={arc(DIAL.rMirror1 - 4)} fill="none" stroke="#7d878a" strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
      <path d={arc(DIAL.rTick)} fill="none" stroke={MAT.ink} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      {Array.from({ length: m.divisions + 1 }, (_, i) => {
        const deg = -DIAL.sweep + (2 * DIAL.sweep * i) / m.divisions;
        const len = i % 10 === 0 ? 13 : i % 5 === 0 ? 9 : 5.5;
        const p0 = polar(deg, DIAL.rTick);
        const p1 = polar(deg, DIAL.rTick + len);
        return <line key={i} x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke={MAT.ink} strokeWidth={i % 5 === 0 ? 1.1 : 0.7} vectorEffect="non-scaling-stroke" />;
      })}
      {Array.from({ length: 6 }, (_, i) => {
        const deg = -DIAL.sweep + (2 * DIAL.sweep * i) / 5;
        const p = polar(deg, DIAL.rNum + (detail ? 2 : 0));
        return (
          <text key={i} x={p.x} y={p.y} textAnchor="middle" dominantBaseline="middle" fontSize={numFs} className="reading" fill={MAT.ink} style={{ pointerEvents: 'none' }}>
            {fmtNum((m.full * i) / 5)}
          </text>
        );
      })}
      <text x={0} y={DIAL.pivotY - 30} textAnchor="middle" dominantBaseline="middle" fontSize={detail ? 22 : Math.min(20, fs * 1.1)} fontWeight={700} fill={MAT.ink} style={{ pointerEvents: 'none' }}>
        {letter}
      </text>
      {detail && (
        <text x={-74} y={34} textAnchor="start" fontSize={10} fill="#55524a" style={{ pointerEvents: 'none' }}>
          {`0–${m.full} ${m.unit}`}
        </text>
      )}
    </g>
  );
});

/**
 * Moving-coil meter dial. `needle` is where the needle points (scale units); `reflection` draws
 * its image in the mirror strip, offset by parallax, when the meter is seen up close.
 */
export const Dial: React.FC<{ m: MeterSpec; needle: number; letter: 'A' | 'V'; fs: number; reflection?: number | null; detail?: boolean }> = ({
  m,
  needle,
  letter,
  fs,
  reflection = null,
  detail = false,
}) => {
  const clipId = useId().replace(/:/g, '');
  const nAng = needleAngle(needle, m);
  const tip = polar(nAng, DIAL.rTick + 10);
  const tail = polar(nAng + 180, 12);
  return (
    <g>
      <DialFace m={m} letter={letter} fs={fs} detail={detail} />
      {/* Reflection of the needle in the mirror strip, seen only where the mirror is */}
      {reflection !== null && (
        <g>
          <clipPath id={clipId}>
            <path d={`${arc(DIAL.rMirror1 + 4.5)} L ${polar(DIAL.sweep + 3, DIAL.rMirror1 - 4.5).x} ${polar(DIAL.sweep + 3, DIAL.rMirror1 - 4.5).y} A ${DIAL.rMirror1 - 4.5} ${DIAL.rMirror1 - 4.5} 0 0 0 ${polar(-DIAL.sweep - 3, DIAL.rMirror1 - 4.5).x} ${polar(-DIAL.sweep - 3, DIAL.rMirror1 - 4.5).y} Z`} />
          </clipPath>
          <g clipPath={`url(#${clipId})`}>
            {(() => {
              const r0 = polar(needleAngle(reflection, m), 40);
              const r1 = polar(needleAngle(reflection, m), DIAL.rTick + 10);
              return <line x1={r0.x} y1={r0.y} x2={r1.x} y2={r1.y} stroke="#59646a" strokeWidth={2.2} vectorEffect="non-scaling-stroke" opacity={0.85} />;
            })()}
          </g>
        </g>
      )}
      <line x1={tail.x} y1={tail.y} x2={tip.x} y2={tip.y} stroke="var(--accent)" strokeWidth={detail ? 2 : 1.8} vectorEffect="non-scaling-stroke" strokeLinecap="round" />
      <circle cx={0} cy={DIAL.pivotY} r={5} fill="#3c3a35" />
      <circle cx={-1.5} cy={DIAL.pivotY - 1.5} r={1.5} fill="#ffffff" opacity={0.5} />
    </g>
  );
};

/**
 * A needle with inertia and damping: it swings past the new value and settles, and stops at the
 * pins at either end of the scale. With reduced motion it jumps straight there.
 */
export function useNeedle(target: number, m: MeterSpec, reduced: boolean) {
  const [v, setV] = useState(target);
  const st = useRef({ x: target, vel: 0, raf: 0 });
  useEffect(() => {
    const s = st.current;
    cancelAnimationFrame(s.raf);
    if (reduced) {
      s.x = target;
      s.vel = 0;
      setV(target);
      return;
    }
    const lo = -m.full * 0.04;
    const hi = m.full * 1.04;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      const a = -170 * (s.x - target) - 15 * s.vel;
      s.vel += a * dt;
      s.x += s.vel * dt;
      if (s.x > hi || s.x < lo) {
        s.x = Math.min(hi, Math.max(lo, s.x));
        s.vel = -s.vel * 0.25;
      }
      if (Math.abs(s.x - target) < m.full * 2e-4 && Math.abs(s.vel) < m.full * 2e-3) {
        s.x = target;
        s.vel = 0;
        setV(target);
        return;
      }
      setV(s.x);
      s.raf = requestAnimationFrame(tick);
    };
    s.raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(s.raf);
  }, [target, reduced, m.full]);
  return v;
}

/** Dial whose needle swings to `target`. */
export const LiveDial: React.FC<{ m: MeterSpec; target: number; letter: 'A' | 'V'; fs: number; reduced: boolean; parallax?: number | null; detail?: boolean }> = ({
  m,
  target,
  letter,
  fs,
  reduced,
  parallax = null,
  detail,
}) => {
  const v = useNeedle(target, m, reduced);
  return <Dial m={m} needle={parallax === null ? v : v + parallax} reflection={parallax === null ? null : v - parallax} letter={letter} fs={fs} detail={detail} />;
};

/** Meter case: bakelite, glass over the dial, zero screw, two posts. */
export const MeterPart: React.FC<{ m: MeterSpec; letter: 'A' | 'V'; needle: number; fs?: number; zeroTurn?: number; reduced?: boolean }> = ({
  m,
  letter,
  needle,
  fs = 13,
  zeroTurn = 0,
  reduced = true,
}) => (
  <g>
    <Shadow x={-92} y={-86} w={184} h={172} rx={14} />
    <rect x={-92} y={-86} width={184} height={172} rx={14} fill="#3b312a" stroke="#120e0b" {...LINE} />
    <path d="M -80 -84.5 H 80 M -90.5 -74 V 72" stroke="#6b5a4c" {...LINE} strokeWidth={2} />
    <LiveDial m={m} target={needle} letter={letter} fs={fs} reduced={reduced} />
    {/* Glass over the dial: a lit edge, no gloss */}
    <rect x={-80} y={-72} width={160} height={114} rx={6} fill="none" stroke="#ffffff" strokeOpacity={0.35} strokeWidth={1} vectorEffect="non-scaling-stroke" />
    <ZeroScrew x={0} y={60} turn={zeroTurn} />
    <Post {...TERM_POS[letter === 'A' ? 'ammeter' : 'voltmeter']['-']} kind="black" />
    <Post {...TERM_POS[letter === 'A' ? 'ammeter' : 'voltmeter']['+']} kind="red" />
    <Engrave x={-44} y={62} fs={Math.min(fs * 0.95, 15)} fill="#e9e2d6">
      −
    </Engrave>
    <Engrave x={44} y={62} fs={Math.min(fs * 0.95, 15)} fill="#e9e2d6">
      +
    </Engrave>
  </g>
);

export const ZeroScrew: React.FC<{ x: number; y: number; turn: number; r?: number }> = ({ x, y, turn, r = 8 }) => (
  <g>
    <circle cx={x} cy={y} r={r} fill="#d3d6d2" stroke="#3a3a36" {...LINE} />
    <line
      x1={x - r * 0.75}
      x2={x + r * 0.75}
      y1={y}
      y2={y}
      stroke="#3a3a36"
      strokeWidth={2}
      vectorEffect="non-scaling-stroke"
      transform={`rotate(${turn * 60} ${x} ${y})`}
    />
  </g>
);

/* ---------------------------------------------------------------- Wires */

/** A lead lying on the bench: it droops between its two ends. */
export function wirePath(a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const sag = Math.min(90, 16 + len * 0.16);
  return `M ${a.x} ${a.y} C ${a.x + dx * 0.25} ${a.y + dy * 0.1 + sag}, ${b.x - dx * 0.25} ${b.y - dy * 0.1 + sag}, ${b.x} ${b.y}`;
}

/** Lead colour: red if it touches a + post, black for −, otherwise blue or yellow. */
export function wireColour(a: string, b: string, i: number) {
  const ta = a.split('.')[1];
  const tb = b.split('.')[1];
  if (ta === '+' || tb === '+') return '#c3302c';
  if (ta === '-' || tb === '-') return '#22282a';
  return i % 2 ? '#d39b1f' : '#2c62a8';
}
