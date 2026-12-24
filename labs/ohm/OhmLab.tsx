import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Volume2, VolumeX, XCircle } from 'lucide-react';
import { Button, Dialog, IconButton, Input, Notice, useToast } from '../../components/ui';
import { cx } from '../../lib/cx';
import { useLang } from '../../lib/i18n';
import { DragLab } from '../engine/DragLab';
import type { BenchCtx, DropResult, Src, Target } from '../engine/DragLab';
import { useLabHistory } from '../engine/useLabHistory';
import { sliderKeys, useMediaQuery } from '../shared/hooks';
import { ObservationTable, newRowId } from '../shared/ObservationTable';
import type { ObsRow } from '../shared/ObservationTable';
import { XYChart } from '../shared/XYChart';
import { useLabSound } from '../shared/sound';
import { parseTyped } from '../shared/reading';
import type { Verdict } from '../shared/reading';
import { PART_NAME, PART_TERMINALS, SPEC, diagnose, needleValue, ohmicSpread, parallaxShift, percentError, randomResistance, randomZero, settle, setupMarks, solve } from './circuit';
import type { Circuit, PartKind, SetupMarks, Solution, Term, Wire } from './circuit';
import { EXAM_READINGS, SETUP_TEXT, checkPair, checkResult, errorSources, markExam, slopeR } from './marking';
import type { Reading } from './marking';
import {
  BatteryBox,
  BulbPart,
  Jockey,
  KeyPlug,
  LiveDial,
  MeterPart,
  PLUG_AT,
  PlugKey,
  RHEO,
  ResistorPart,
  RheostatPart,
  SIZE,
  TERM_POS,
  rheoX,
  wireColour,
  wirePath,
} from './apparatus';

/* ------------------------------------------------------------------ State */

type Mode = 'guided' | 'exam';
type MeterId = 'A' | 'V';

interface State {
  ver: 3;
  mode: Mode;
  /** Hidden per sample: the resistor's value and each meter's zero error (divisions). */
  sample: { r: number; zA: number; zV: number };
  spots: (PartKind | null)[];
  wires: Wire[];
  keyIn: boolean;
  fuseOk: boolean;
  blowCause: string | null;
  pos: number;
  /** Zero-screw turns, in divisions. */
  adj: Record<MeterId, number>;
  /** Eye offset from straight in front of each needle, −1..1. */
  eye: Record<MeterId, number>;
  entry: { V: string; I: string };
  rows: ObsRow[];
  result: string;
  resultOk: boolean;
  marked: boolean;
}

const SPOTS = 6;
const randomEye = () => (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.45);
const newSample = () => ({ r: randomResistance(), zA: randomZero(), zV: randomZero() });
const initial = (mode: Mode = 'guided'): State => ({
  ver: 3,
  mode,
  sample: newSample(),
  spots: Array(SPOTS).fill(null),
  wires: [],
  keyIn: false,
  fuseOk: true,
  blowCause: null,
  pos: 0.7,
  adj: { A: 0, V: 0 },
  eye: { A: randomEye(), V: randomEye() },
  entry: { V: '', I: '' },
  rows: [],
  result: '',
  resultOk: false,
  marked: false,
});
const valid = (v: unknown): v is State => {
  const s = v as State;
  return !!s && s.ver === 3 && Array.isArray(s.spots) && s.spots.length === SPOTS && Array.isArray(s.wires) && Array.isArray(s.rows) && !!s.sample;
};

const toCircuit = (s: State): Circuit => ({
  parts: s.spots.filter((p): p is PartKind => !!p),
  wires: s.wires,
  keyIn: s.keyIn,
  fuseOk: s.fuseOk,
  pos: s.pos,
  r: s.sample.r,
});
/** Physical consequences of a change: too much current blows the fuse. */
const settleState = (s: State): State => {
  const out = settle({ ...toCircuit(s), blowCause: s.blowCause });
  return out.fuseOk === s.fuseOk ? s : { ...s, fuseOk: false, blowCause: out.blowCause ?? null };
};

const SETUP_KEYS = Object.keys(SETUP_TEXT) as (keyof SetupMarks)[];
const encodeSetup = (m: SetupMarks) => SETUP_KEYS.map((k) => (m[k] ? '1' : '0')).join('');
const decodeSetup = (s: unknown): SetupMarks =>
  Object.fromEntries(SETUP_KEYS.map((k, i) => [k, typeof s === 'string' && s[i] === '1'])) as unknown as SetupMarks;

const num = (v: unknown) => (typeof v === 'number' ? v : NaN);
const toReading = (r: ObsRow): Reading => ({
  load: r.values.load === 'Bulb' ? 'bulb' : 'resistor',
  v: num(r.values.V),
  i: num(r.values.I),
  tv: num(r.values.tV),
  ti: num(r.values.tI),
  zV: num(r.values.zV) || 0,
  zA: num(r.values.zA) || 0,
  eyeV: num(r.values.eV) || 0,
  eyeA: num(r.values.eA) || 0,
  setup: decodeSetup(r.values.setup),
});

/* --------------------------------------------------------------- Geometry */

function geometry(compact: boolean) {
  const W = compact ? 600 : 1000;
  const H = compact ? 780 : 650;
  const centres = compact
    ? [
        [150, 125],
        [450, 125],
        [150, 385],
        [450, 385],
        [150, 645],
        [450, 645],
      ]
    : [
        [180, 165],
        [500, 165],
        [820, 165],
        [180, 480],
        [500, 480],
        [820, 480],
      ];
  const spotW = compact ? 292 : 310;
  const spotH = compact ? 255 : 290;
  const spots = centres.map(([x, y]) => ({ x, y }));
  const targets: Target[] = spots.map((c, k) => ({ id: `s${k}`, label: `Place ${k + 1}`, x: c.x - spotW / 2, y: c.y - spotH / 2, w: spotW, h: spotH }));
  return { W, H, spots, spotW, spotH, targets };
}
type Geo = ReturnType<typeof geometry>;

const Cap = (p: PartKind) => PART_NAME[p][0].toUpperCase() + PART_NAME[p].slice(1);
const TERM_LABEL: Record<string, string> = { '+': '+ terminal', '-': '− terminal', a: 'left terminal', b: 'right terminal', A: 'end A', B: 'end B', C: 'slider terminal C' };
const termLabel = (t: Term) => {
  const [p, k] = t.split('.');
  return `${Cap(p as PartKind)} ${TERM_LABEL[k] ?? k}`;
};
const isLoad = (p: PartKind | null) => p === 'resistor' || p === 'bulb';

const HAZARD: Partial<Record<PartKind, string>> = {
  battery: 'Never join the terminals with a bare wire or an ammeter. A short circuit heats the wires and drains the cells.',
  ammeter: 'Never connect an ammeter straight across the battery. It has almost no resistance and draws a very large current.',
};

/* ------------------------------------------------------------ Part views */

interface Live {
  s: State;
  sol: Solution;
  zero: Record<MeterId, number>;
}

const needleTarget = (sol: Solution, which: MeterId, zero: number) =>
  which === 'A' ? needleValue(sol.ammeter ?? 0, SPEC.ammeter, zero) : needleValue(sol.voltmeter ?? 0, SPEC.voltmeter, zero);

const PartBody: React.FC<{ part: PartKind; live: Live; fs: number; reduced: boolean }> = ({ part, live, fs, reduced }) => {
  const { s, sol, zero } = live;
  switch (part) {
    case 'battery':
      return <BatteryBox fs={fs} fuseOk={s.fuseOk} />;
    case 'key':
      return <PlugKey plugIn={s.keyIn} drawPlug={false} />;
    case 'rheostat':
      return <RheostatPart fs={fs} drawJockey={false} />;
    case 'ammeter':
      return <MeterPart m={SPEC.ammeter} letter="A" needle={needleTarget(sol, 'A', zero.A)} fs={fs} zeroTurn={s.adj.A} reduced={reduced} />;
    case 'voltmeter':
      return <MeterPart m={SPEC.voltmeter} letter="V" needle={needleTarget(sol, 'V', zero.V)} fs={fs} zeroTurn={s.adj.V} reduced={reduced} />;
    case 'resistor':
      return <ResistorPart fs={fs} />;
    case 'bulb':
      return <BulbPart fs={fs} glow={sol.bulbGlow} />;
  }
};

const thumbFor = (part: PartKind) => {
  const { w, h } = SIZE[part];
  const size = Math.max(w, h) + 16;
  const blank: Live = { s: { ...initial(), keyIn: false }, sol: solve({ parts: [], wires: [], keyIn: false, fuseOk: true, pos: 0.5, r: 10 }), zero: { A: 0, V: 0 } };
  return (
    <svg viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`} width={56} height={56} aria-hidden="true" className="block shrink-0 overflow-visible">
      <PartBody part={part} live={blank} fs={13} reduced />
      {part === 'key' && <KeyPlug plugIn={false} />}
      {part === 'rheostat' && <Jockey x={rheoX(0.5)} />}
    </svg>
  );
};
const THUMBS = Object.fromEntries((['battery', 'key', 'rheostat', 'ammeter', 'voltmeter', 'resistor', 'bulb'] as PartKind[]).map((p) => [p, thumbFor(p)])) as Record<
  PartKind,
  React.ReactNode
>;

/* ------------------------------------------------------------------ Bench */

interface BenchProps {
  ctx: BenchCtx;
  geo: Geo;
  live: Live;
  onWire: (a: Term, b: Term) => void;
  onRemoveWire: (id: string) => void;
  onKey: () => void;
  onJockeyStart: () => void;
  onPos: (p: number) => void;
  say: (msg: string) => void;
}

const bezierMid = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const d = wirePath(a, b).match(/-?\d+(\.\d+)?/g)!.map(Number);
  const [x0, y0, x1, y1, x2, y2, x3, y3] = d;
  return { x: (x0 + 3 * x1 + 3 * x2 + x3) / 8, y: (y0 + 3 * y1 + 3 * y2 + y3) / 8 };
};

const OhmBench: React.FC<BenchProps> = ({ ctx, geo, live, onWire, onRemoveWire, onKey, onJockeyStart, onPos, say }) => {
  const { s } = live;
  const { fs, scale } = ctx;
  const px = (n: number) => n / scale; // screen px to drawing units
  const [armed, setArmed] = useState<Term | null>(null);
  const [draft, setDraft] = useState<{ from: Term; x: number; y: number; snap: Term | null } | null>(null);
  const [hoverPt, setHoverPt] = useState<{ x: number; y: number } | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const down = useRef<{ term: Term; id: number; sx: number; sy: number; moved: boolean } | null>(null);
  const jockeyActive = useRef(false);

  const spotOf = (p: PartKind) => s.spots.indexOf(p);
  const terms = useMemo(() => {
    const out: { id: Term; x: number; y: number }[] = [];
    s.spots.forEach((p, k) => {
      if (!p) return;
      const c = geo.spots[k];
      for (const t of PART_TERMINALS[p]) out.push({ id: `${p}.${t}`, x: c.x + TERM_POS[p][t].x, y: c.y + TERM_POS[p][t].y });
    });
    return out;
  }, [s.spots, geo]);
  const posOf = (t: Term) => terms.find((x) => x.id === t) ?? null;
  const nearest = (q: { x: number; y: number }, except: Term) => {
    let best: Term | null = null;
    let bd = px(34) ** 2;
    for (const t of terms) {
      if (t.id === except) continue;
      const d = (t.x - q.x) ** 2 + (t.y - q.y) ** 2;
      if (d < bd) {
        bd = d;
        best = t.id;
      }
    }
    return best;
  };

  // Disarm when a part leaves the bench, or on Escape.
  useEffect(() => {
    if (armed && !posOf(armed)) setArmed(null);
    if (sel && !s.wires.some((w) => w.id === sel)) setSel(null);
  });
  useEffect(() => {
    if (!armed && !sel) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setArmed(null);
        setSel(null);
        say('Lead cancelled.');
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [armed, sel, say]);

  const tap = (t: Term) => {
    setSel(null);
    if (!armed) {
      setArmed(t);
      say(`Lead started at the ${termLabel(t)}. Choose the post to connect it to, or press Escape.`);
    } else if (armed === t) {
      setArmed(null);
      say('Lead cancelled.');
    } else {
      onWire(armed, t);
      setArmed(null);
    }
  };

  const heldPart = !!ctx.held;
  const wiring = !!draft || !!armed;
  const from = draft?.from ?? armed;
  const fromPos = from ? posOf(from) : null;
  const toPt = draft ? (draft.snap ? posOf(draft.snap) : { x: draft.x, y: draft.y }) : hoverPt;

  return (
    <g
      onPointerMove={(e) => {
        if (armed && e.pointerType === 'mouse') setHoverPt(ctx.toLocal(e.clientX, e.clientY));
      }}
      onPointerLeave={() => setHoverPt(null)}
    >
      <rect
        x={-4000}
        y={-4000}
        width={8000 + geo.W}
        height={8000 + geo.H}
        fill="transparent"
        onClick={() => {
          if (armed) say('Lead cancelled.');
          setArmed(null);
          setSel(null);
        }}
      />
      {/* Empty places */}
      {s.spots.map((p, k) =>
        p ? null : (
          <g key={`e${k}`} style={{ pointerEvents: 'none' }}>
            <rect
              x={geo.spots[k].x - geo.spotW / 2 + 14}
              y={geo.spots[k].y - geo.spotH / 2 + 14}
              width={geo.spotW - 28}
              height={geo.spotH - 28}
              rx={8}
              fill="none"
              stroke="var(--line-strong)"
              strokeDasharray="6 6"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
              opacity={0.7}
            />
            <text x={geo.spots[k].x} y={geo.spots[k].y} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.9} fill="var(--muted)">
              Place {k + 1}
            </text>
          </g>
        )
      )}

      {/* Part bodies: drag or tap to move */}
      {s.spots.map((p, k) => {
        if (!p) return null;
        const c = geo.spots[k];
        const { w, h } = SIZE[p];
        return (
          <g key={p} {...ctx.pick({ id: p, label: `${Cap(p)} on place ${k + 1}`, thumb: THUMBS[p], hazard: HAZARD[p] })}>
            <rect x={c.x - w / 2} y={c.y - h / 2} width={w} height={h} fill="transparent" />
            <g transform={`translate(${c.x} ${c.y})`}>
              <PartBody part={p} live={live} fs={fs} reduced={ctx.reduced} />
            </g>
          </g>
        );
      })}

      {/* Leads */}
      {s.wires.map((w, i) => {
        const a = posOf(w.a);
        const b = posOf(w.b);
        if (!a || !b) return null;
        const d = wirePath(a, b);
        const col = wireColour(w.a, w.b, i);
        const dark = col === '#22282a';
        const on = sel === w.id;
        return (
          <g
            key={w.id}
            role="button"
            tabIndex={heldPart ? -1 : 0}
            aria-label={`Lead from the ${termLabel(w.a)} to the ${termLabel(w.b)}. Press Delete to remove it.`}
            aria-pressed={on}
            className="vl-pick"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setArmed(null);
              setSel(on ? null : w.id);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Delete' || e.key === 'Backspace') {
                e.preventDefault();
                onRemoveWire(w.id);
              } else if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setSel(on ? null : w.id);
              }
            }}
            style={{ cursor: 'pointer', pointerEvents: heldPart || wiring ? 'none' : undefined }}
          >
            <path d={d} fill="none" stroke="rgba(0,0,0,0.16)" strokeWidth={7} transform="translate(3 5)" strokeLinecap="round" />
            {on && <path d={d} fill="none" stroke="var(--focus)" strokeWidth={13} strokeLinecap="round" />}
            <path d={d} fill="none" stroke={dark ? '#8d989b' : '#141414'} strokeWidth={7.5} strokeLinecap="round" />
            <path d={d} fill="none" stroke={col} strokeWidth={5} strokeLinecap="round" />
            <path d={d} fill="none" stroke="#ffffff" strokeOpacity={0.3} strokeWidth={1.4} transform="translate(-1 -1.2)" strokeLinecap="round" />
            {[a, b].map((p, j) => (
              <g key={j}>
                <circle cx={p.x} cy={p.y} r={7.5} fill={col} stroke={dark ? '#8d989b' : '#141414'} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
                <circle cx={p.x - 2} cy={p.y - 2} r={2} fill="#ffffff" opacity={0.4} />
              </g>
            ))}
            <path d={d} fill="none" stroke="transparent" strokeWidth={Math.max(18, px(22))} />
          </g>
        );
      })}

      {/* Posts: drag from one to another, or tap one then the other */}
      {terms.map((t) => {
        const isFrom = from === t.id;
        const isSnap = draft?.snap === t.id;
        const r = Math.max(20, px(22));
        return (
          <g
            key={t.id}
            role="button"
            tabIndex={heldPart ? -1 : 0}
            aria-label={`${termLabel(t.id)}. ${s.wires.filter((w) => w.a === t.id || w.b === t.id).length} leads. ${armed && armed !== t.id ? 'Press Enter to connect the lead here.' : 'Press Enter to start a lead.'}`}
            aria-pressed={isFrom}
            className="vl-term"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (e.button !== 0) return;
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
              down.current = { term: t.id, id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false };
            }}
            onPointerMove={(e) => {
              const d = down.current;
              if (!d || d.id !== e.pointerId) return;
              if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) return;
              d.moved = true;
              const q = ctx.toLocal(e.clientX, e.clientY);
              if (q) setDraft({ from: d.term, x: q.x, y: q.y, snap: nearest(q, d.term) });
            }}
            onPointerUp={(e) => {
              const d = down.current;
              down.current = null;
              if (!d || d.id !== e.pointerId) return;
              if (d.moved) {
                const q = ctx.toLocal(e.clientX, e.clientY);
                const snap = q ? nearest(q, d.term) : null;
                setDraft(null);
                setArmed(null);
                if (snap) onWire(d.term, snap);
                else say('Lead not connected: let go over a post.');
              } else tap(t.id);
            }}
            onPointerCancel={() => {
              down.current = null;
              setDraft(null);
            }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                tap(t.id);
              }
            }}
            style={{ cursor: 'crosshair', touchAction: 'none', pointerEvents: heldPart ? 'none' : undefined }}
          >
            <circle cx={t.x} cy={t.y} r={r} fill="transparent" />
            {(wiring && !isFrom) || isSnap ? (
              <circle cx={t.x} cy={t.y} r={isSnap ? 19 : 16} fill="var(--primary)" fillOpacity={isSnap ? 0.22 : 0.08} stroke="var(--primary)" strokeWidth={isSnap ? 2.5 : 1.5} vectorEffect="non-scaling-stroke" />
            ) : null}
            {isFrom && <circle cx={t.x} cy={t.y} r={18} fill="none" stroke="var(--primary)" strokeWidth={3} vectorEffect="non-scaling-stroke" />}
            <circle cx={t.x} cy={t.y} r={17} fill="none" stroke="var(--focus)" strokeWidth={3} vectorEffect="non-scaling-stroke" className="vl-ring" />
          </g>
        );
      })}

      {/* Part names, above the leads so a lead never hides them */}
      {s.spots.map((p, k) =>
        p ? (
          <text
            key={`n${p}`}
            x={geo.spots[k].x}
            y={geo.spots[k].y + SIZE[p].h / 2 + fs * 0.95}
            textAnchor="middle"
            fontSize={fs * 0.85}
            fill="var(--muted)"
            stroke="var(--surface)"
            strokeWidth={4}
            paintOrder="stroke"
            style={{ pointerEvents: 'none' }}
          >
            {p === 'resistor' ? 'Resistor R' : p === 'bulb' ? 'Filament bulb' : Cap(p)}
          </text>
        ) : null
      )}

      {/* Key plug */}
      {spotOf('key') >= 0 &&
        (() => {
          const c = geo.spots[spotOf('key')];
          const at = s.keyIn ? PLUG_AT.in : PLUG_AT.out;
          return (
            <g
              role="switch"
              tabIndex={heldPart ? -1 : 0}
              aria-checked={s.keyIn}
              aria-label={s.keyIn ? 'Plug key: closed. Press to pull the plug out.' : 'Plug key: open. Press to push the plug in.'}
              className="vl-term"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onKey();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onKey();
                }
              }}
              style={{ cursor: 'pointer', pointerEvents: heldPart || wiring ? 'none' : undefined }}
            >
              <g transform={`translate(${c.x} ${c.y})`}>
                <KeyPlug plugIn={s.keyIn} />
              </g>
              <circle cx={c.x + at.x} cy={c.y + at.y} r={Math.max(22, px(24))} fill="transparent" />
              <circle cx={c.x + at.x} cy={c.y + at.y} r={21} fill="none" stroke="var(--focus)" strokeWidth={3} vectorEffect="non-scaling-stroke" className="vl-ring" />
            </g>
          );
        })()}

      {/* Rheostat jockey */}
      {spotOf('rheostat') >= 0 &&
        (() => {
          const c = geo.spots[spotOf('rheostat')];
          const x = c.x + rheoX(s.pos);
          const y = c.y + RHEO.barY;
          const move = (cx: number, cy: number) => {
            const q = ctx.toLocal(cx, cy);
            if (q) onPos(Math.round(Math.min(1, Math.max(0, (q.x - c.x - RHEO.x0) / (RHEO.x1 - RHEO.x0))) * 1000) / 1000);
          };
          return (
            <g
              role="slider"
              tabIndex={heldPart ? -1 : 0}
              aria-label="Rheostat jockey"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(s.pos * 100)}
              aria-valuetext={`${Math.round(s.pos * 100)}% of the way from end A to end B`}
              className="vl-term"
              onPointerDown={(e) => {
                e.stopPropagation();
                jockeyActive.current = true;
                (e.currentTarget as Element).setPointerCapture(e.pointerId);
                onJockeyStart();
              }}
              onPointerMove={(e) => jockeyActive.current && move(e.clientX, e.clientY)}
              onPointerUp={() => (jockeyActive.current = false)}
              onPointerCancel={() => (jockeyActive.current = false)}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) onJockeyStart();
                sliderKeys(s.pos, (v) => onPos(Math.round(v * 1000) / 1000), { min: 0, max: 1, step: 0.02 })(e);
              }}
              style={{ cursor: 'ew-resize', touchAction: 'none', pointerEvents: heldPart || wiring ? 'none' : undefined }}
            >
              <g transform={`translate(${c.x} ${c.y})`}>
                <Jockey x={rheoX(s.pos)} />
              </g>
              <rect x={x - 18} y={y - 18} width={36} height={36} rx={5} fill="none" stroke="var(--focus)" strokeWidth={3} vectorEffect="non-scaling-stroke" className="vl-ring" />
              <rect x={x - Math.max(24, px(24))} y={y - Math.max(24, px(24))} width={Math.max(48, px(48))} height={Math.max(48, px(48))} fill="transparent" />
            </g>
          );
        })()}

      {/* Lead being run */}
      {fromPos && toPt && (
        <path d={wirePath(fromPos, toPt)} fill="none" stroke="var(--primary)" strokeWidth={5} strokeDasharray="10 7" strokeLinecap="round" style={{ pointerEvents: 'none' }} />
      )}

      {/* Remove a selected lead */}
      {sel &&
        (() => {
          const w = s.wires.find((x) => x.id === sel);
          const a = w && posOf(w.a);
          const b = w && posOf(w.b);
          if (!w || !a || !b) return null;
          const m = bezierMid(a, b);
          const bw = Math.max(110, px(120));
          const bh = Math.max(40, px(44));
          return (
            <g
              role="button"
              tabIndex={0}
              aria-label="Remove this lead"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onRemoveWire(w.id);
                setSel(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onRemoveWire(w.id);
                  setSel(null);
                }
              }}
              className="vl-pick"
              style={{ cursor: 'pointer' }}
            >
              <rect x={m.x - bw / 2} y={m.y - bh / 2} width={bw} height={bh} rx={6} fill="var(--surface)" stroke="var(--line-strong)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
              <text x={m.x} y={m.y} textAnchor="middle" dominantBaseline="middle" fontSize={fs} fontWeight={600} fill="var(--ink)">
                Remove lead
              </text>
            </g>
          );
        })()}
    </g>
  );
};

/* ------------------------------------------------------------- Meter view */

const MeterZoom: React.FC<{
  which: MeterId;
  target: number;
  eye: number;
  reduced: boolean;
  onEye: (e: number) => void;
  onZero: (d: number) => void;
}> = ({ which, target, eye, reduced, onEye, onZero }) => {
  const m = which === 'A' ? SPEC.ammeter : SPEC.voltmeter;
  const drag = useRef<{ x: number; eye: number; w: number } | null>(null);
  const name = which === 'A' ? 'ammeter' : 'voltmeter';
  return (
    <div className="flex flex-col gap-2">
      <svg
        viewBox="-84 -76 168 122"
        className="block w-full touch-none select-none rounded-md border border-line bg-[#3b312a]"
        role="slider"
        tabIndex={0}
        aria-label={`Close-up of the ${name}. Drag across the dial, or use the arrow keys, to move your eye.`}
        aria-valuemin={-100}
        aria-valuemax={100}
        aria-valuenow={Math.round(eye * 100)}
        aria-valuetext={Math.abs(eye) < 0.06 ? 'Eye straight in front of the needle' : `Eye ${Math.round(Math.abs(eye) * 10)} millimetres to the ${eye < 0 ? 'left' : 'right'}`}
        onPointerDown={(e) => {
          (e.currentTarget as Element).setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, eye, w: (e.currentTarget as Element).getBoundingClientRect().width };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) onEye(Math.max(-1, Math.min(1, d.eye + (e.clientX - d.x) / (d.w * 0.45))));
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            onEye(Math.max(-1, Math.min(1, Math.round((eye + (e.key === 'ArrowRight' ? 0.05 : -0.05)) * 100) / 100)));
          }
        }}
        style={{ cursor: 'ew-resize' }}
      >
        <LiveDial m={m} target={target} letter={which} fs={12} reduced={reduced} parallax={parallaxShift(eye, m)} detail />
      </svg>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">Drag the dial to move your eye. Each division: {m.lc} {m.unit}.</p>
        <div className="flex items-center gap-1" role="group" aria-label={`${name} zero screw`}>
          <span className="text-xs text-muted">Zero screw</span>
          <IconButton label={`Turn the ${name} zero screw anticlockwise`} variant="secondary" onClick={() => onZero(-0.25)}>
            <span aria-hidden="true" className="text-lg leading-none">
              ↺
            </span>
          </IconButton>
          <IconButton label={`Turn the ${name} zero screw clockwise`} variant="secondary" onClick={() => onZero(0.25)}>
            <span aria-hidden="true" className="text-lg leading-none">
              ↻
            </span>
          </IconButton>
        </div>
      </div>
    </div>
  );
};

const VerdictLine: React.FC<{ label: string; v: Verdict }> = ({ label, v }) => (
  <p className="flex items-start gap-2 text-sm text-ink">
    {v.ok ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-success" aria-hidden="true" /> : <XCircle size={18} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />}
    <span>
      <span className="font-medium">{label}: </span>
      {v.message}
    </span>
  </p>
);

/* -------------------------------------------------------------------- Lab */

export const OhmLab: React.FC = () => {
  const modeRef = useRef<Mode>('guided');
  const h = useLabHistory<State>('p4:ohm:v3', () => initial(modeRef.current), valid);
  const s = h.state;
  modeRef.current = s.mode;
  const compact = useMediaQuery('(max-width: 639px)');
  const geo = useMemo(() => geometry(compact), [compact]);
  const toast = useToast();
  const { t } = useLang();
  const sound = useLabSound();
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [which, setWhich] = useState<MeterId>('V');
  const [verdict, setVerdict] = useState<{ v: Verdict; i: Verdict } | null>(null);
  const [rVerdict, setRVerdict] = useState<Verdict | null>(null);
  const [ask, setAsk] = useState<null | 'guided' | 'exam' | 'sample'>(null);
  const [lastId, setLastId] = useState<string | null>(null);
  const [said, setSaid] = useState('');

  const c = toCircuit(s);
  const sol = solve(c);
  const issues = diagnose(c, sol, s.blowCause);
  const guided = s.mode === 'guided';
  const zero = { A: s.sample.zA + s.adj.A, V: s.sample.zV + s.adj.V };
  const live: Live = { s, sol, zero };
  const has = (p: PartKind) => s.spots.includes(p);
  const flowing = Math.abs(sol.batteryI) > 1e-5;
  const faults = issues.filter((i) => i.severity === 'fault');
  const firstProblem = issues.find((i) => i.severity !== 'info');

  // A blown fuse makes a sound once.
  const prevFuse = useRef(s.fuseOk);
  useEffect(() => {
    if (prevFuse.current && !s.fuseOk) sound.play('pop');
    prevFuse.current = s.fuseOk;
  }, [s.fuseOk, sound]);

  const act = (fn: (p: State) => State) => h.commit((p) => settleState(fn(p)));

  /* Drops: parts onto places */
  const evaluate = (src: Src, target: string): DropResult => {
    const part = src.id as PartKind;
    const k = Number(target.slice(1));
    const occ = s.spots[k];
    const from = s.spots.indexOf(part);
    if (occ === part) return { ok: true, apply: () => undefined };
    if (!occ) {
      const other = part === 'bulb' ? 'resistor' : part === 'resistor' ? 'bulb' : null;
      if (src.from === 'shelf' && other && has(other)) return { ok: false, reason: `Test one part at a time. Drop the ${part} onto the ${other} to swap them; the leads stay on the same posts.` };
      return {
        ok: true,
        apply: () =>
          act((p) => {
            const spots = [...p.spots];
            if (from >= 0) spots[from] = null;
            spots[k] = part;
            return { ...p, spots };
          }),
      };
    }
    if (isLoad(part) && isLoad(occ)) {
      return {
        ok: true,
        note: `The ${part} replaces the ${occ}. The leads stay on the same posts.`,
        apply: () =>
          act((p) => {
            const spots = [...p.spots];
            spots[k] = part;
            const ren = (x: Term) => (x.startsWith(`${occ}.`) ? `${part}.${x.split('.')[1]}` : x);
            return { ...p, spots, wires: p.wires.map((w) => ({ ...w, a: ren(w.a), b: ren(w.b) })) };
          }),
      };
    }
    if (src.from === 'bench')
      return {
        ok: true,
        note: `Swapped places with the ${occ}. The leads moved with them.`,
        apply: () =>
          act((p) => {
            const spots = [...p.spots];
            spots[from] = occ;
            spots[k] = part;
            return { ...p, spots };
          }),
      };
    return { ok: false, reason: `Place ${k + 1} already has the ${occ}. Put the ${part} on an empty place.` };
  };
  const onReturn = (id: string) =>
    act((p) => ({
      ...p,
      spots: p.spots.map((x) => (x === id ? null : x)),
      wires: p.wires.filter((w) => !w.a.startsWith(`${id}.`) && !w.b.startsWith(`${id}.`)),
      keyIn: id === 'key' ? false : p.keyIn,
    }));

  const onWire = (a: Term, b: Term) => {
    if (s.wires.some((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a))) {
      setSaid('Those two posts are already joined.');
      toast.show('Those two posts are already joined by a lead.');
      return;
    }
    act((p) => ({ ...p, wires: [...p.wires, { id: newRowId(), a, b }] }));
    sound.play('clip');
    setSaid(`Lead connected from the ${termLabel(a)} to the ${termLabel(b)}.`);
  };
  const onRemoveWire = (id: string) => {
    act((p) => ({ ...p, wires: p.wires.filter((w) => w.id !== id) }));
    sound.play('clip');
    setSaid('Lead removed.');
  };
  const onKey = () => {
    act((p) => ({ ...p, keyIn: !p.keyIn }));
    sound.play('key');
    setSaid(s.keyIn ? 'Plug pulled out: key open.' : 'Plug pushed in: key closed.');
  };

  /* Reading */
  const loadRows = (load: 'Resistor' | 'Bulb') => s.rows.filter((r) => r.values.load === load);
  const readings = s.rows.map(toReading);
  const loadName = sol.load === 'bulb' ? 'Bulb' : 'Resistor';
  const tV = sol.voltmeter ?? 0;
  const tI = sol.ammeter ?? 0;
  const typedV = parseTyped(s.entry.V);
  const typedI = parseTyped(s.entry.I);
  const duplicate = loadRows(loadName).some((r) => Math.abs(num(r.values.tI) - tI) < SPEC.ammeter.lc / 2 && Math.abs(num(r.values.tV) - tV) < SPEC.voltmeter.lc / 2);

  const reason = s.marked
    ? 'This exam has been marked. Start a new exam to measure again.'
    : !has('ammeter') || !has('voltmeter') || !sol.load
      ? 'Put both meters and the resistor on the bench and in the circuit.'
      : guided && faults.length
        ? 'Fix the circuit first (see the note above).'
        : guided && !flowing
          ? 'No current is flowing. Push the plug into the key.'
          : duplicate
            ? 'This reading is already in the table. Slide the rheostat jockey for a new one.'
            : typedV === null || typedI === null
              ? 'Read both meters and type the two values.'
              : undefined;

  const record = () => {
    if (typedV === null || typedI === null) return;
    const rd = { v: typedV, i: typedI, tv: tV, ti: tI, zV: zero.V, zA: zero.A, eyeV: s.eye.V, eyeA: s.eye.A };
    const check = checkPair(rd);
    if (guided) {
      setVerdict(check);
      if (!check.v.ok || !check.i.ok) return;
    }
    const id = newRowId();
    const row: ObsRow = {
      id,
      values: { load: loadName, V: typedV, I: typedI, tV, tI, zV: zero.V, zA: zero.A, eV: s.eye.V, eA: s.eye.A, setup: encodeSetup(setupMarks(issues)) },
    };
    h.commit((p) => ({ ...p, rows: [...p.rows, row], entry: { V: '', I: '' }, eye: { A: randomEye(), V: randomEye() } }));
    setLastId(id);
    sound.play('click');
    toast.show(guided ? `Recorded V = ${typedV} V, I = ${typedI} A.` : 'Reading recorded.');
  };

  const fit = slopeR(readings);
  const resRows = readings.filter((r) => r.load === 'resistor');
  const bulbRows = readings.filter((r) => r.load === 'bulb');
  const revealed = (guided && s.resultOk) || s.marked;
  const marks = s.marked ? markExam(readings, parseTyped(s.result), s.sample.r) : null;

  const checkR = () => {
    const typed = parseTyped(s.result);
    if (typed === null || !fit) return;
    const v = checkResult(typed, fit.slope);
    setRVerdict(v);
    if (v.ok) h.commit((p) => ({ ...p, resultOk: true }));
  };

  /* Steps */
  const allParts = (['battery', 'key', 'rheostat', 'ammeter', 'voltmeter'] as PartKind[]).every(has) && !!sol.load;
  const zeroed = Math.abs(zero.A) < 0.01 && Math.abs(zero.V) < 0.01;
  const wiredOk = allParts && s.fuseOk && diagnose({ ...c, keyIn: true }).filter((i) => i.severity !== 'info').length === 0;
  const ctxLabel = `${resRows.length} R reading${resRows.length === 1 ? '' : 's'}${bulbRows.length ? `, ${bulbRows.length} bulb` : ''}`;
  const STEPS = [
    { title: 'Put the six parts on the bench.', hint: 'Drag each one from the shelf to a place, or tap it and then tap a place.', done: allParts },
    { title: 'Set both meters to zero.', hint: 'With no current flowing, open each meter below and turn its zero screw until the needle sits on 0.', done: zeroed },
    {
      title: 'Wire the circuit.',
      hint:
        s.wires.length >= 7 && !wiredOk
          ? 'In order: battery + → key → rheostat (one end and slider C) → ammeter + … − → resistor → battery −. Then the voltmeter across the resistor, its + on the side nearer battery +.'
          : 'Drag from post to post to run a lead. Make one loop through the battery, key, rheostat, ammeter and resistor; then connect the voltmeter.',
      done: wiredOk,
    },
    { title: `Close the key and take ${EXAM_READINGS} readings.`, hint: 'Push the plug in. Line each needle up with its reflection, read the scale and type both values. Spread the readings from one end of the rheostat to the other.', done: resRows.length >= EXAM_READINGS },
    { title: 'Find R from the slope of V against I.', hint: 'Draw the best line through the origin and pick a point far along it: R = V ÷ I there. Type your value below the graph.', done: s.resultOk },
    { title: 'Swap in the filament bulb and take 5 readings.', hint: 'Drop the bulb onto the resistor; the leads stay on the same posts. Watch the shape of the graph.', done: bulbRows.length >= 5 },
  ];
  const idx = STEPS.findIndex((x) => !x.done);
  const step = !guided
    ? { title: s.marked ? 'Exam marked.' : 'Practical exam: find the resistance of R.', hint: s.marked ? '' : `No hints. Take at least ${EXAM_READINGS} readings, then give R from your graph.`, context: ctxLabel }
    : idx === -1
      ? { title: 'Experiment complete.', hint: 'Download your table as CSV, or start a new sample.', index: STEPS.length, total: STEPS.length, context: ctxLabel }
      : { title: STEPS[idx].title, hint: STEPS[idx].hint, index: idx, total: STEPS.length, context: ctxLabel };

  const showProblem = guided && !!firstProblem && (!s.fuseOk || flowing || s.wires.length >= 6);

  const status = !s.fuseOk ? (
    <span className="font-medium text-danger">Fuse blown: no current.</span>
  ) : !has('battery') ? (
    'Put the parts on the bench, then run leads between their posts.'
  ) : flowing ? (
    <span>
      Current flowing{sol.load === 'bulb' && sol.bulbGlow > 0.05 ? ', filament glowing' : ''}.
    </span>
  ) : issues.some((i) => i.code === 'key-open') ? (
    'Key open: no current.'
  ) : (
    'No closed loop: no current.'
  );

  const meterPresent = which === 'A' ? has('ammeter') : has('voltmeter');
  const readout = (
    <div className="flex flex-col gap-3">
      {showProblem && (
        <Notice tone={firstProblem!.severity === 'fault' ? 'warning' : 'info'} title={firstProblem!.code === 'fuse-blown' ? 'The fuse blew' : 'Check the circuit'}>
          {firstProblem!.text}
        </Notice>
      )}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-muted">Read the meter</h2>
        <div role="group" aria-label="Choose a meter" className="inline-flex rounded-md border border-line-strong p-0.5">
          {(['V', 'A'] as MeterId[]).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={which === m}
              onClick={() => setWhich(m)}
              className={cx('min-h-10 rounded-sm px-3 text-sm font-medium', which === m ? 'bg-primary text-on-primary' : 'text-ink hover:bg-sunken')}
            >
              {m === 'V' ? 'Voltmeter' : 'Ammeter'}
            </button>
          ))}
        </div>
      </div>
      {meterPresent ? (
        <MeterZoom
          key={which}
          which={which}
          target={needleTarget(sol, which, zero[which])}
          eye={s.eye[which]}
          reduced={reducedMotion}
          onEye={(e) => h.set((p) => ({ ...p, eye: { ...p.eye, [which]: e } }))}
          onZero={(d) => {
            h.commit((p) => ({ ...p, adj: { ...p.adj, [which]: Math.max(-3, Math.min(3, p.adj[which] + d)) } }));
            sound.play('ratchet');
          }}
        />
      ) : (
        <p className="rounded-md border border-dashed border-line-strong px-3 py-6 text-center text-sm text-muted">Put the {which === 'A' ? 'ammeter' : 'voltmeter'} on the bench to read it here.</p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Input
          label="Voltmeter reading"
          inputMode="decimal"
          suffix="V"
          value={s.entry.V}
          disabled={s.marked}
          onChange={(e) => {
            const V = e.target.value;
            h.set((p) => ({ ...p, entry: { ...p.entry, V } }));
            setVerdict(null);
          }}
          error={s.entry.V.trim() && typedV === null ? 'Enter a number' : undefined}
        />
        <Input
          label="Ammeter reading"
          inputMode="decimal"
          suffix="A"
          value={s.entry.I}
          disabled={s.marked}
          onChange={(e) => {
            const I = e.target.value;
            h.set((p) => ({ ...p, entry: { ...p.entry, I } }));
            setVerdict(null);
          }}
          error={s.entry.I.trim() && typedI === null ? 'Enter a number' : undefined}
        />
      </div>
    </div>
  );

  const controls = (
    <div className="flex flex-col gap-3">
      {verdict && (
        <div role="status" className="flex flex-col gap-1.5">
          <VerdictLine label="V" v={verdict.v} />
          <VerdictLine label="I" v={verdict.i} />
        </div>
      )}
      {!s.fuseOk && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => {
              act((p) => ({ ...p, fuseOk: true, blowCause: null }));
              setSaid('New fuse fitted.');
            }}
          >
            Fit a new fuse
          </Button>
          <span className="text-sm text-muted">If the fault is still there, it blows again.</span>
        </div>
      )}
      {!verdict && s.fuseOk && <p className="text-sm text-muted">Slide the rheostat jockey on the bench (or focus it and use the arrow keys) to change the current.</p>}
    </div>
  );

  const errSources = errorSources(readings);
  const spreadR = ohmicSpread(resRows.map((r) => ({ v: r.v, i: r.i })));
  const spreadB = ohmicSpread(bulbRows.map((r) => ({ v: r.v, i: r.i })));

  const resultSection =
    resRows.length >= 2 ? (
      <section aria-labelledby="ohm-result" className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
        <h2 id="ohm-result" className="text-base font-semibold text-ink">
          Result
        </h2>
        <div className="flex items-end gap-2">
          <Input
            label="R from the slope of your graph"
            inputMode="decimal"
            suffix="Ω"
            value={s.result}
            disabled={s.marked || (guided && s.resultOk)}
            containerClassName="flex-1"
            onChange={(e) => {
              const result = e.target.value;
              h.set((p) => ({ ...p, result }));
              setRVerdict(null);
            }}
          />
          {guided && !s.resultOk && (
            <Button onClick={checkR} disabled={parseTyped(s.result) === null || !fit}>
              Check
            </Button>
          )}
        </div>
        {rVerdict && !rVerdict.ok && <VerdictLine label="R" v={rVerdict} />}
        {!guided && !s.marked && (
          <Button variant="primary" onClick={() => h.commit((p) => ({ ...p, marked: true }))} disabled={parseTyped(s.result) === null}>
            Finish and mark my exam
          </Button>
        )}
        {revealed && fit && parseTyped(s.result) !== null && (
          <div className="flex flex-col gap-2 border-t border-line pt-3 text-sm text-ink">
            <p>
              Your R = <span className="reading font-semibold">{parseTyped(s.result)} Ω</span>. Slope of the best line through the origin ={' '}
              <span className="reading">{fit.slope.toFixed(2)} Ω</span>.
            </p>
            <p>
              True value of this resistor: <span className="reading">{s.sample.r.toFixed(1)} Ω</span>. Error:{' '}
              <span className="reading font-semibold">{percentError(parseTyped(s.result)!, s.sample.r).toFixed(1)} %</span>.
            </p>
            {spreadR && (
              <p className="text-muted">
                V/I stayed between <span className="reading">{spreadR.min.toFixed(1)}</span> and <span className="reading">{spreadR.max.toFixed(1)} Ω</span>: a straight line through
                the origin, so the resistor is ohmic.
              </p>
            )}
            <div>
              <p className="font-medium">Likely error sources</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-muted">
                {errSources.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>
    ) : null;

  const bulbSection =
    bulbRows.length >= 3 && spreadB ? (
      <Notice tone="info" title="Filament bulb">
        V/I rose from <span className="reading">{spreadB.min.toFixed(1)} Ω</span> to <span className="reading">{spreadB.max.toFixed(1)} Ω</span> as the filament got hotter. Its V–I graph
        curves, so the bulb is non-ohmic.
      </Notice>
    ) : null;

  const marksSection = marks ? (
    <section aria-labelledby="ohm-marks" className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 text-sm">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="ohm-marks" className="text-base font-semibold text-ink">
          Your marks
        </h2>
        <span className="reading text-lg font-semibold text-ink">
          {marks.total} / {marks.outOf}
        </span>
      </div>
      <div>
        <p className="font-medium text-ink">Setup ({marks.setup.filter((x) => x.ok).length} / {marks.setup.length})</p>
        <ul className="mt-1 flex flex-col gap-1">
          {marks.setup.map((x) => (
            <li key={x.key} className="flex items-start gap-2">
              {x.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" aria-hidden="true" /> : <XCircle size={16} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />}
              <span>
                {SETUP_TEXT[x.key].label}
                {!x.ok && <span className="text-muted"> · {SETUP_TEXT[x.key].why}</span>}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="font-medium text-ink">Readings ({marks.readings.filter((x) => x.ok).length} / {marks.readings.length})</p>
        <ul className="mt-1 flex flex-col gap-1">
          {marks.readings.map((x) => (
            <li key={x.n} className="flex items-start gap-2">
              {x.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" aria-hidden="true" /> : <XCircle size={16} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />}
              <span>
                <span className="reading">#{x.n}</span> <span className={x.ok ? 'text-ink' : 'text-muted'}>{x.note}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p>
        <span className="font-medium">Calculation ({marks.calc.marks} / 2):</span> <span className="text-muted">{marks.calc.note}</span>
      </p>
      <p>
        <span className="font-medium">Result ({marks.result.marks} / 2):</span> <span className="text-muted">{marks.result.note}</span>
      </p>
    </section>
  ) : null;

  const resPts = resRows.map((r) => ({ x: r.i, y: r.v }));
  const bulbPts = bulbRows.map((r) => ({ x: r.i, y: r.v }));

  const panelTop = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div role="group" aria-label="Lab mode" className="inline-flex rounded-md border border-line-strong p-0.5">
        {(['guided', 'exam'] as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={s.mode === m}
            onClick={() => s.mode !== m && setAsk(m)}
            className={cx('min-h-11 rounded-sm px-3 text-sm font-medium', s.mode === m ? 'bg-primary text-on-primary' : 'text-ink hover:bg-sunken')}
          >
            {m === 'guided' ? 'Guided' : 'Practical exam'}
          </button>
        ))}
      </div>
      {guided ? (
        <Button size="sm" variant="ghost" onClick={() => setAsk('sample')}>
          New sample
        </Button>
      ) : s.marked ? (
        <Button size="sm" onClick={() => setAsk('exam')}>
          New exam
        </Button>
      ) : null}
    </div>
  );

  const DETAIL: Record<PartKind, string> = {
    battery: '4.5 V, 1 A fuse',
    key: 'Plug key',
    rheostat: '0–30 Ω',
    ammeter: '0–1 A',
    voltmeter: '0–5 V',
    resistor: 'Unknown R',
    bulb: '4.5 V, 0.3 A',
  };
  const shelf = (['battery', 'key', 'rheostat', 'ammeter', 'voltmeter', 'resistor', 'bulb'] as PartKind[]).map((p) => ({
    id: p,
    name: p === 'bulb' ? 'Filament bulb' : Cap(p),
    detail: DETAIL[p],
    thumb: THUMBS[p],
    hazard: HAZARD[p],
    available: !has(p),
  }));

  const askText = {
    exam: {
      title: 'Start a practical exam?',
      body: 'You get a new resistor and new meters, and the bench and table clear. There are no hints until your exam is marked.',
      go: 'Start exam',
    },
    guided: { title: 'Go back to guided mode?', body: 'This ends the exam. The bench and table clear and you get a new sample.', go: 'Switch to guided' },
    sample: {
      title: 'Measure a new sample?',
      body: 'You get a new resistor of unknown value and the meters are swapped. Your wiring stays; the table clears.',
      go: 'New sample',
    },
  };

  return (
    <>
      <DragLab
        apparatusLabel="Ohm's law bench"
        shelf={shelf}
        width={geo.W}
        height={geo.H}
        bench={(ctx) => (
          <OhmBench
            ctx={ctx}
            geo={geo}
            live={live}
            onWire={onWire}
            onRemoveWire={onRemoveWire}
            onKey={onKey}
            onJockeyStart={h.checkpoint}
            onPos={(pos) => h.set((p) => settleState({ ...p, pos }))}
            say={setSaid}
          />
        )}
        targets={geo.targets}
        evaluate={evaluate}
        onReturn={onReturn}
        status={status}
        step={step}
        readout={readout}
        main={{ label: t('recordReading'), onClick: record, disabled: !!reason, reason }}
        controls={controls}
        extra={
          <>
            {marksSection}
            {resultSection}
            {bulbSection}
          </>
        }
        table={
          <ObservationTable
            caption="Ohm's law readings: the part tested, voltage across it in volts, current in amperes, and V divided by I in ohms."
            filename="ohms-law-observations"
            rows={s.rows}
            onChange={(rows) => h.commit((p) => ({ ...p, rows }))}
            highlightId={lastId}
            columns={[
              { key: 'part', header: 'Part', text: true, align: 'left', compute: (r) => (r.values.load === 'Bulb' ? 'Bulb' : 'R') },
              { key: 'V', header: 'Voltage (V)', unit: 'V', decimals: 2, editable: !s.marked },
              { key: 'I', header: 'Current (I)', unit: 'A', decimals: 2, editable: !s.marked },
              {
                key: 'R',
                header: 'V/I (R)',
                unit: 'Ω',
                decimals: 1,
                compute: (r) =>
                  revealed || r.values.load === 'Bulb'
                    ? typeof r.values.V === 'number' && typeof r.values.I === 'number' && r.values.I > 0
                      ? r.values.V / r.values.I
                      : undefined
                    : '…',
              },
            ]}
            csvFooter={[
              ...(spreadR && revealed ? [['Mean R (ohm)', (resRows.reduce((a, r) => a + r.v / r.i, 0) / resRows.length).toFixed(2)]] : []),
              ...(fit && revealed ? [['R from slope of V against I (ohm)', fit.slope.toFixed(2)]] : []),
              ...(parseTyped(s.result) !== null ? [['Your R (ohm)', String(parseTyped(s.result))]] : []),
            ]}
            note={
              <>
                Voltmeter: 0–5 V, least count {SPEC.voltmeter.lc} V. Ammeter: 0–1 A, least count {SPEC.ammeter.lc} A.
                {!revealed && ' V/I for the resistor appears once your result is checked.'}
                {spreadR && revealed && (
                  <>
                    {' '}
                    Mean R ={' '}
                    <span className="reading">{(resRows.reduce((a, r) => a + r.v / r.i, 0) / resRows.length).toFixed(2)} Ω</span>.
                  </>
                )}
              </>
            }
          />
        }
        chart={
          <XYChart
            title="V against I"
            points={resPts}
            label="Resistor"
            series2={bulbPts.length ? { points: bulbPts, label: 'Filament bulb' } : null}
            xLabel="I (A)"
            yLabel="V (V)"
            minX={0.2}
            minY={2}
            xDecimals={2}
            yDecimals={2}
            fit={fit ? { slope: fit.slope, intercept: fit.intercept, label: revealed ? `slope (line through origin) = ${fit.slope.toFixed(2)} Ω` : undefined } : null}
          />
        }
        onUndo={() => {
          const blown = !s.fuseOk ? s.blowCause : null;
          h.undo();
          // Undo takes back what you did, not what it did: a blown fuse stays blown until you fit a new one.
          if (blown !== null) h.set((p) => ({ ...p, fuseOk: false, blowCause: blown }));
        }}
        canUndo={h.canUndo}
        onReset={h.reset}
        resetDescription="This clears the bench and every reading, and gives you a resistor of a new, unknown value."
        benchClassName="h-[calc(100svh-24.5rem)] min-h-[280px]"
        panelTop={panelTop}
        toolbar={
          <IconButton label={sound.on ? 'Turn apparatus sounds off' : 'Turn apparatus sounds on'} aria-pressed={sound.on} onClick={() => sound.setOn(!sound.on)}>
            {sound.on ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
          </IconButton>
        }
      />
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
      <Dialog
        open={!!ask}
        onClose={() => setAsk(null)}
        title={ask ? askText[ask].title : ''}
        description={ask ? askText[ask].body : undefined}
        size="sm"
        actions={
          <>
            <Button onClick={() => setAsk(null)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (ask === 'sample') h.commit((p) => ({ ...p, sample: newSample(), adj: { A: 0, V: 0 }, rows: [], result: '', resultOk: false, entry: { V: '', I: '' } }));
                else if (ask) h.replace(initial(ask));
                setVerdict(null);
                setRVerdict(null);
                setAsk(null);
              }}
            >
              {ask ? askText[ask].go : ''}
            </Button>
          </>
        }
      />
    </>
  );
};

export default OhmLab;
