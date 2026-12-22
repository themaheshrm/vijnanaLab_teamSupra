import React, { useEffect, useRef, useState } from 'react';
import { Button, Readout, useToast } from '../../components/ui';
import { useLang } from '../../lib/i18n';
import { DragLab, DropResult, Src, Target } from '../engine/DragLab';
import type { BenchCtx } from '../engine/DragLab';
import { Beaker, Bottle, LINE, Strip, StripPack, Thumb } from '../engine/parts';
import { useLabHistory } from '../engine/useLabHistory';
import { sliderKeys } from '../shared/hooks';
import { ObsRow, ObservationTable, newRowId } from '../shared/ObservationTable';

/* ------------------------------------------------------------------ Model */

type Sample = 'lemon' | 'apple' | 'orange' | 'water';
const SAMPLES: Sample[] = ['lemon', 'apple', 'orange', 'water'];
const SAMPLE: Record<Sample, { name: string; short: string; ph: number; liquid: string }> = {
  lemon: { name: 'Lemon juice', short: 'Lemon', ph: 2.3, liquid: '#efe39a' },
  apple: { name: 'Apple juice', short: 'Apple', ph: 3.6, liquid: '#e2b866' },
  orange: { name: 'Orange juice', short: 'Orange', ph: 3.7, liquid: '#f3a23c' },
  water: { name: 'Distilled water', short: 'Water', ph: 7.0, liquid: 'var(--liquid-base)' },
};

/** Universal indicator chart colours, pH 1 to 14. */
const CHART = ['#e3262b', '#ec4a2a', '#f2782a', '#f6a524', '#f3cd1f', '#c2d52b', '#6dbb45', '#36a35a', '#1f9789', '#2a7db6', '#3a5dab', '#4a449e', '#5a348f', '#48236e'];

const mix = (a: string, b: string, t: number) => {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};
/** The colour the indicator turns at a pH: between the chart squares. */
export const indicatorColour = (ph: number) => {
  const c = Math.min(14, Math.max(1, ph));
  const i = Math.min(12, Math.floor(c) - 1);
  return mix(CHART[i], CHART[i + 1], c - (i + 1));
};

const COLOUR_NAME = ['Red', 'Red', 'Orange', 'Orange', 'Yellow', 'Yellow-green', 'Green', 'Green', 'Blue-green', 'Blue', 'Blue', 'Indigo', 'Violet', 'Violet'];
const nature = (ph: number) => (ph < 6.5 ? 'Acidic' : ph <= 7.5 ? 'Neutral' : 'Basic');

interface StripState {
  sample: Sample;
  at: 'rest' | 'chart';
  /** Chart square it is held against, 1..14. */
  match: number;
}
interface State {
  beakers: (Sample | null)[];
  strips: StripState[];
  rows: ObsRow[];
}
const initial = (): State => ({ beakers: [null, null, null, null], strips: [], rows: [] });
const valid = (v: unknown): v is State => !!v && Array.isArray((v as State).beakers) && Array.isArray((v as State).strips) && Array.isArray((v as State).rows);

/* ---------------------------------------------------------------- Drawing */

const W = 1000;
const H = 650;
const TILE = { x: 40, y: 24, w: 920, h: 276 };
const CH = { x0: 88, sw: 58, y: 52, h: 66 };
const BX = [170, 390, 610, 830];
const BEAKER_BASE = 600;
const REST_Y = 316;
const swatchX = (n: number) => CH.x0 + (n - 0.5) * CH.sw;

const TARGETS: Target[] = [
  { id: 'chart', label: 'Colour chart', x: TILE.x, y: TILE.y, w: TILE.w, h: TILE.h },
  ...BX.map((x, i) => ({ id: `b${i}`, label: `Beaker ${i + 1}`, x: x - 78, y: 306, w: 156, h: 300 })),
];

const bottleThumb = (s: Sample) => (
  <Thumb w={66} h={124} cy={-60}>
    <Bottle label={SAMPLE[s].short} liquid={SAMPLE[s].liquid} fs={13} />
  </Thumb>
);
const stripThumb = (pad: string) => (
  <Thumb w={20} h={118} cy={59}>
    <Strip pad={pad} />
  </Thumb>
);

/** Strip held against the chart: slide it sideways to the matching square. */
const ChartStrip: React.FC<{ ctx: BenchCtx; strip: StripState; onStart: () => void; onMatch: (n: number) => void }> = ({ ctx, strip, onStart, onMatch }) => {
  const active = useRef(false);
  const [focus, setFocus] = useState(false);
  const x = swatchX(strip.match);
  const move = (cx: number, cy: number) => {
    const q = ctx.toLocal(cx, cy);
    if (q) onMatch(Math.min(14, Math.max(1, Math.floor((q.x - CH.x0) / CH.sw) + 1)));
  };
  return (
    <g
      role="slider"
      tabIndex={0}
      aria-label={`${SAMPLE[strip.sample].name} strip against the colour chart`}
      aria-valuemin={1}
      aria-valuemax={14}
      aria-valuenow={strip.match}
      aria-valuetext={`Beside pH ${strip.match}`}
      onFocus={(e) => setFocus(e.currentTarget.matches(':focus-visible'))}
      onBlur={() => setFocus(false)}
      onKeyDown={(e) => {
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) onStart();
        sliderKeys(strip.match, (v) => onMatch(Math.round(v)), { min: 1, max: 14, step: 1 })(e);
      }}
      onPointerDown={(e) => {
        active.current = true;
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        onStart();
      }}
      onPointerMove={(e) => active.current && move(e.clientX, e.clientY)}
      onPointerUp={() => (active.current = false)}
      onPointerCancel={() => (active.current = false)}
      style={{ cursor: 'ew-resize', touchAction: 'none', outline: 'none', transform: `translate(${x}px, 0px)`, transition: ctx.reduced ? undefined : 'transform 120ms ease-out' }}
    >
      <rect x={-30} y={150} width={60} height={145} fill="transparent" />
      {/* Pad up, held just under the square it is compared with */}
      <g transform={`translate(0 292) rotate(180)`}>
        <Strip pad={indicatorColour(SAMPLE[strip.sample].ph)} />
      </g>
      <path d={`M -7 166 L 0 156 L 7 166`} fill="none" stroke="var(--ink)" {...LINE} />
      {focus && <rect x={-16} y={150} width={32} height={146} rx={4} fill="none" stroke="var(--focus)" strokeWidth={3} vectorEffect="non-scaling-stroke" />}
    </g>
  );
};

/* -------------------------------------------------------------------- Lab */

export const PhLab: React.FC = () => {
  const h = useLabHistory<State>('c3:ph:v1', initial, valid);
  const s = h.state;
  const toast = useToast();
  const { t } = useLang();
  const [lastId, setLastId] = useState<string | null>(null);
  const [pour, setPour] = useState<{ beaker: number; sample: Sample; key: number } | null>(null);
  const [dip, setDip] = useState<{ sample: Sample; key: number } | null>(null);
  useEffect(() => {
    if (!pour) return;
    const id = window.setTimeout(() => setPour(null), 1050);
    return () => window.clearTimeout(id);
  }, [pour]);
  useEffect(() => {
    if (!dip) return;
    const id = window.setTimeout(() => setDip(null), 1150);
    return () => window.clearTimeout(id);
  }, [dip]);

  const onChart = s.strips.find((x) => x.at === 'chart') ?? null;
  const beakerOf = (sm: Sample) => s.beakers.indexOf(sm);
  const recorded = new Set(s.rows.map((r) => String(r.values.sampleId)));

  const evaluate = (src: Src, target: string): DropResult => {
    if (src.from === 'shelf' && src.id !== 'paper') {
      const sm = src.id as Sample;
      if (target === 'chart') return { ok: false, reason: 'Keep liquids off the colour chart: a wet chart cannot be read.' };
      const i = Number(target.slice(1));
      const inIt = s.beakers[i];
      if (inIt === sm) return { ok: false, reason: `Beaker ${i + 1} already holds ${SAMPLE[sm].name.toLowerCase()}.` };
      if (inIt) return { ok: false, reason: `Beaker ${i + 1} holds ${SAMPLE[inIt].name.toLowerCase()}. Mixing samples gives the pH of neither: use an empty beaker.` };
      const other = beakerOf(sm);
      if (other >= 0) return { ok: false, reason: `${SAMPLE[sm].name} is already in beaker ${other + 1}. One beaker per sample keeps the results clear.` };
      return {
        ok: true,
        apply: () => {
          h.commit((p) => ({ ...p, beakers: p.beakers.map((b, j) => (j === i ? sm : b)) }));
          setPour({ beaker: i, sample: sm, key: Date.now() });
        },
      };
    }
    if (src.from === 'shelf') {
      // A fresh strip
      if (target === 'chart') return { ok: false, reason: 'A dry strip is still its paper colour. Dip it in a sample first.' };
      const i = Number(target.slice(1));
      const sm = s.beakers[i];
      if (!sm) return { ok: false, reason: `Beaker ${i + 1} is empty. Pour a sample into it first.` };
      if (s.strips.some((x) => x.sample === sm)) return { ok: false, reason: `A strip from the ${SAMPLE[sm].short.toLowerCase()} beaker is already out. Match and record it first.` };
      return {
        ok: true,
        apply: () => {
          h.commit((p) => ({ ...p, strips: [...p.strips, { sample: sm, at: 'rest', match: 7 }] }));
          setDip({ sample: sm, key: Date.now() });
        },
      };
    }
    // A used strip already on the bench
    const sm = src.id.replace('strip:', '') as Sample;
    if (target !== 'chart') return { ok: false, reason: 'A used strip carries the last sample with it. Take a fresh strip from the shelf.' };
    const cur = s.strips.find((x) => x.sample === sm);
    if (cur?.at === 'chart') return { ok: false, reason: 'This strip is already on the chart. Slide it sideways to match.' };
    return {
      ok: true,
      apply: () =>
        h.commit((p) => ({
          ...p,
          strips: p.strips.map((x) => (x.sample === sm ? { ...x, at: 'chart' as const } : x.at === 'chart' ? { ...x, at: 'rest' as const } : x)),
        })),
      note: onChart ? `The ${SAMPLE[onChart.sample].short.toLowerCase()} strip went back above its beaker.` : undefined,
    };
  };

  const onReturn = (id: string) => {
    const sm = id.replace('strip:', '') as Sample;
    h.commit((p) => ({ ...p, strips: p.strips.filter((x) => x.sample !== sm) }));
  };

  const record = () => {
    if (!onChart) return;
    const id = newRowId();
    const sm = onChart.sample;
    h.commit((p) => ({
      ...p,
      strips: p.strips.filter((x) => x.sample !== sm),
      rows: [...p.rows, { id, values: { sampleId: sm, sample: SAMPLE[sm].name, pH: onChart.match } }],
    }));
    setLastId(id);
    toast.show(`Recorded ${SAMPLE[sm].name.toLowerCase()}: pH ${onChart.match}. Strip discarded.`);
  };

  const setMatch = (n: number) => h.set((p) => ({ ...p, strips: p.strips.map((x) => (x.at === 'chart' ? { ...x, match: n } : x)) }));

  /* Step: one clear next action, per sample */
  const done = SAMPLES.filter((x) => recorded.has(x)).length;
  const resting = s.strips.find((x) => x.at === 'rest');
  const filledUntested = s.beakers.find((b) => b && !recorded.has(b) && !s.strips.some((x) => x.sample === b));
  const nextToPour = SAMPLES.find((x) => beakerOf(x) < 0);
  const step = onChart
    ? { title: `Slide the ${SAMPLE[onChart.sample].short.toLowerCase()} strip to the matching colour.`, hint: 'Drag it sideways along the chart, or use the arrow keys. Then record.' }
    : resting
      ? { title: 'Hold the strip against the colour chart.', hint: 'Drag the wet strip onto the chart.' }
      : filledUntested
        ? { title: `Dip a fresh pH strip in the ${SAMPLE[filledUntested].name.toLowerCase()}.`, hint: 'Drag a strip from the pH paper onto the beaker.' }
        : nextToPour
          ? { title: `Pour the ${SAMPLE[nextToPour].name.toLowerCase()} into an empty beaker.`, hint: 'Drag the bottle onto a beaker. It tilts and pours.' }
          : done < 4
            ? { title: 'Dip a strip in a sample you have not recorded.', hint: 'Each sample needs one reading.' }
            : { title: 'All four samples tested.', hint: 'Lowest pH is the most acidic. Repeat any sample to check your match.' };

  const reason = !onChart ? 'Hold a dipped strip against the colour chart first.' : undefined;

  const bench = (ctx: BenchCtx) => {
    const { fs } = ctx;
    return (
      <g>
        {/* White tile with the chart */}
        <rect x={TILE.x} y={TILE.y} width={TILE.w} height={TILE.h} rx={6} fill="var(--tile)" stroke="var(--glass-stroke)" {...LINE} />
        {fs < 22 && (
          <text x={TILE.x + 16} y={TILE.y + 4 + fs * 0.8} fontSize={fs * 0.8} fontWeight={600} fill="#13211d">
            Universal indicator chart
          </text>
        )}
        {CHART.map((c, i) => {
          const n = i + 1;
          const hi = onChart?.match === n;
          return (
            <g key={n}>
              <rect x={CH.x0 + i * CH.sw + 2} y={CH.y} width={CH.sw - 4} height={CH.h} rx={3} fill={c} stroke={hi ? '#13211d' : 'none'} strokeWidth={2} vectorEffect="non-scaling-stroke" />
              <text x={CH.x0 + (i + 0.5) * CH.sw} y={CH.y + CH.h + fs * 1.1} textAnchor="middle" fontSize={fs * 0.85} className="reading" fill="#13211d" fontWeight={hi ? 700 : 400}>
                {n}
              </text>
            </g>
          );
        })}
        {!onChart && (
          <text x={W / 2} y={232} textAnchor="middle" fontSize={fs * 0.85} fill="#5a6b66">
            Hold a wet strip here
          </text>
        )}
        {onChart && <ChartStrip ctx={ctx} strip={onChart} onStart={h.checkpoint} onMatch={setMatch} />}

        {/* Beakers */}
        {BX.map((x, i) => {
          const sm = s.beakers[i];
          const strip = sm ? s.strips.find((st) => st.sample === sm && st.at === 'rest') : undefined;
          const dipping = !!strip && dip?.sample === sm;
          const pouring = pour?.beaker === i;
          return (
            <g key={i}>
              <g transform={`translate(${x} ${BEAKER_BASE})`}>
                <Beaker w={130} h={150} level={sm ? 0.55 : 0} liquid={sm ? SAMPLE[sm].liquid : undefined} animate={!ctx.reduced} />
              </g>
              <text x={x} y={BEAKER_BASE + fs * 1.4} textAnchor="middle" fontSize={fs * 0.85} fill={sm ? 'var(--ink)' : 'var(--muted)'} fontWeight={sm ? 600 : 400}>
                {sm ? SAMPLE[sm].short : `Beaker ${i + 1}`}
              </text>
              {sm && recorded.has(sm) && (
                <text x={x} y={BEAKER_BASE + fs * 2.6} textAnchor="middle" fontSize={fs * 0.75} fill="var(--muted)">
                  Recorded
                </text>
              )}
              {pouring && pour && (
                <g transform={`translate(${x - 12} ${BEAKER_BASE - 168})`} aria-hidden="true">
                  <line x1={0} y1={0} x2={0} y2={92} stroke={SAMPLE[pour.sample].liquid} strokeWidth={5} strokeLinecap="round" className="vl-stream" />
                  <g className="vl-pour" style={{ transformBox: 'view-box', transformOrigin: '0px 0px' }}>
                    <g transform="translate(0 116)">
                      <Bottle label={SAMPLE[pour.sample].short} liquid={SAMPLE[pour.sample].liquid} fs={fs * 0.8} />
                    </g>
                  </g>
                </g>
              )}
              {strip && (
                <g
                  {...ctx.pick({
                    id: `strip:${strip.sample}`,
                    label: `Wet strip from ${SAMPLE[strip.sample].name.toLowerCase()}`,
                    thumb: stripThumb(indicatorColour(SAMPLE[strip.sample].ph)),
                  })}
                >
                  <g transform={`translate(${x} ${REST_Y})`}>
                    <g key={dipping ? dip!.key : 'still'} className={dipping ? 'vl-dip' : undefined}>
                      <rect x={-26} y={-6} width={52} height={130} fill="transparent" />
                      <Strip pad={indicatorColour(SAMPLE[strip.sample].ph)} padClass={dipping ? 'vl-pad-wet' : undefined} />
                    </g>
                  </g>
                </g>
              )}
            </g>
          );
        })}
      </g>
    );
  };

  const shelf = [
    ...SAMPLES.map((sm) => ({
      id: sm,
      name: SAMPLE[sm].name,
      detail: beakerOf(sm) >= 0 ? `In beaker ${beakerOf(sm) + 1}` : 'Bottle',
      thumb: bottleThumb(sm),
      hazard: sm === 'water' ? undefined : 'Never taste anything in the lab, even fruit juice.',
    })),
    {
      id: 'paper',
      name: 'pH paper',
      detail: 'One strip per test',
      thumb: (
        <Thumb w={70} h={90}>
          <StripPack />
        </Thumb>
      ),
    },
  ];

  return (
    <DragLab
      apparatusLabel="pH test bench"
      shelf={shelf}
      width={W}
      height={H}
      bench={bench}
      targets={TARGETS}
      evaluate={evaluate}
      onReturn={onReturn}
      status={
        onChart ? (
          <>
            {SAMPLE[onChart.sample].name} strip beside <span className="reading">pH {onChart.match}</span>
          </>
        ) : (
          `${s.beakers.filter(Boolean).length} of 4 samples poured · ${done} recorded`
        )
      }
      step={{ ...step, index: done, total: 4, context: `${done} of 4 samples` }}
      readout={<Readout label="Matched pH" value={onChart ? String(onChart.match) : '—'} live={!!onChart} size="lg" detail={onChart ? `${COLOUR_NAME[onChart.match - 1]} square · ${nature(onChart.match).toLowerCase()}` : 'Chart squares are whole pH units'} />}
      main={{ label: t('recordReading'), onClick: record, disabled: !!reason, reason }}
      controls={
        onChart ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => onChart.match > 1 && (h.checkpoint(), setMatch(onChart.match - 1))} disabled={onChart.match <= 1}>
              ← Lower pH
            </Button>
            <Button size="sm" onClick={() => onChart.match < 14 && (h.checkpoint(), setMatch(onChart.match + 1))} disabled={onChart.match >= 14}>
              Higher pH →
            </Button>
          </div>
        ) : undefined
      }
      table={
        <ObservationTable
          caption="pH of fruit juices and water, read from universal indicator paper against the colour chart."
          filename="ph-observations"
          rows={s.rows}
          onChange={(rows) => h.commit((p) => ({ ...p, rows }))}
          highlightId={lastId}
          columns={[
            { key: 'sample', header: 'Sample', text: true, align: 'left' },
            { key: 'colour', header: 'Colour', text: true, align: 'left', compute: (r) => (typeof r.values.pH === 'number' && r.values.pH >= 1 && r.values.pH <= 14 ? COLOUR_NAME[Math.round(r.values.pH) - 1] : undefined) },
            { key: 'pH', header: 'pH', decimals: 0, editable: true },
            { key: 'nature', header: 'Nature', text: true, align: 'left', compute: (r) => (typeof r.values.pH === 'number' ? nature(r.values.pH) : undefined) },
          ]}
          note="pH is the chart square that matches the wet pad. Click a value to correct it."
        />
      }
      onUndo={h.undo}
      canUndo={h.canUndo}
      onReset={h.reset}
      resetDescription="This empties the beakers, throws away the strips and clears every reading."
    />
  );
};

export default PhLab;
