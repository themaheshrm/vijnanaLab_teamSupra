import React, { useRef, useState } from 'react';
import { Readout, Slider, useToast } from '../../components/ui';
import { useLang } from '../../lib/i18n';
import { MIRROR_F_CM, mirrorImage } from '../models';
import { sliderKeys, useDrag, useStoredState, useSvgFit } from '../shared/hooks';
import { LabBench } from '../shared/LabBench';
import { ObsRow, ObservationTable, newRowId } from '../shared/ObservationTable';
import { XYChart, linearFit } from '../shared/XYChart';

const U_MIN = -58;
const U_MAX = -3;
interface State {
  u: number;
  rows: ObsRow[];
}
const initial = (): State => ({ u: -30, rows: [] });
const valid = (v: unknown): v is State => !!v && typeof (v as State).u === 'number' && Array.isArray((v as State).rows);

// Drawing 1000 x 520. 10 units per cm, pole at x = 690.
const W = 1000;
const H = 520;
const S = 10;
const PX = 690;
const AY = 250;
const OBJ_H = 60; // object height in units (6 cm)

const describe = (u: number) => {
  const img = mirrorImage(u);
  if (img.atInfinity) return 'Image at infinity';
  return `${img.real ? 'Real' : 'Virtual'}, ${img.inverted ? 'inverted' : 'erect'}, ${img.size}`;
};

export const MirrorLab: React.FC = () => {
  const [s, setS] = useStoredState<State>('p5:mirror:v1', initial, valid);
  const [lastId, setLastId] = useState<string | null>(null);
  const toast = useToast();
  const { t } = useLang();
  const img = mirrorImage(s.u);
  const setU = (u: number) => setS((p) => ({ ...p, u: Math.round(Math.min(U_MAX, Math.max(U_MIN, u)) * 2) / 2 }));
  const duplicate = s.rows.some((r) => r.values.u === s.u);

  const reason = img.atInfinity
    ? 'Image at infinity: the object is at F. Move it to record.'
    : duplicate
      ? 'This object distance is already recorded. Move the object.'
      : undefined;

  const record = () => {
    if (img.atInfinity) return;
    const id = newRowId();
    const v = Math.round(img.v * 100) / 100;
    setS((p) => ({ ...p, rows: [...p.rows, { id, values: { u: p.u, v } }].sort((a, b) => Number(a.values.u) - Number(b.values.u)) }));
    setLastId(id);
    toast.show(`Recorded u = ${s.u.toFixed(1)} cm, v = ${v.toFixed(1)} cm.`);
  };

  const pts = s.rows
    .filter((r) => typeof r.values.u === 'number' && typeof r.values.v === 'number' && r.values.u !== 0 && r.values.v !== 0)
    .map((r) => ({ x: 1 / (r.values.u as number), y: 1 / (r.values.v as number) }));
  const lf = linearFit(pts);
  const fFromFit = lf && Math.abs(lf.intercept) > 1e-9 ? 1 / lf.intercept : null;

  const step = img.atInfinity
    ? { title: 'The object is at the focus.', hint: 'Reflected rays leave parallel and never meet: the image is at infinity. Move the object.' }
    : { title: 'Move the object and record u and v.', hint: 'Drag the object arrow or use the slider. Take readings beyond C, between C and F, and inside F.' };

  const slider = (
    <Slider label="Object distance u" min={U_MIN * 2} max={U_MAX * 2} value={s.u * 2} onChange={(v) => setU(v / 2)} format={(v) => `${(v / 2).toFixed(1)} cm`} />
  );

  return (
    <LabBench
      apparatusLabel="Concave mirror ray diagram"
      mobileHeight="short"
      apparatus={<MirrorDrawing u={s.u} onU={setU} />}
      status={<>{describe(s.u)}{!img.atInfinity && <> · m = <span className="reading">{img.m.toFixed(2)}</span></>}</>}
      step={{ ...step, context: `f = ${MIRROR_F_CM} cm` }}
      readout={(size) => (
        <Readout
          label="Image distance v"
          value={img.atInfinity ? '∞' : `${img.v > 0 ? '+' : ''}${img.v.toFixed(1)}`}
          unit={img.atInfinity ? undefined : 'cm'}
          live
          size={size}
          detail={size === 'lg' ? (img.atInfinity ? 'Image at infinity' : `u = ${s.u.toFixed(1)} cm · 1/v + 1/u = 1/f`) : undefined}
        />
      )}
      main={{ label: t('recordReading'), onClick: record, disabled: !!reason, reason }}
      controls={slider}
      mobileControls={slider}
      table={
        <ObservationTable
          caption="Concave mirror. Object distance u and image distance v in cm, sign convention: distances measured from the pole, left is negative."
          filename="concave-mirror-observations"
          rows={s.rows}
          onChange={(rows) => setS((p) => ({ ...p, rows }))}
          highlightId={lastId}
          columns={[
            { key: 'u', header: 'u', unit: 'cm', decimals: 1, editable: true },
            { key: 'v', header: 'v', unit: 'cm', decimals: 1, editable: true },
            {
              key: 'f',
              header: 'f = uv/(u+v)',
              unit: 'cm',
              decimals: 1,
              compute: (r) => {
                const u = r.values.u;
                const v = r.values.v;
                return typeof u === 'number' && typeof v === 'number' && u + v !== 0 ? (u * v) / (u + v) : undefined;
              },
            },
            { key: 'nature', header: 'Image', text: true, align: 'left', compute: (r) => (typeof r.values.u === 'number' ? describe(r.values.u) : undefined) },
          ]}
          csvFooter={fFromFit ? [['f from intercept of 1/v against 1/u (cm)', fFromFit.toFixed(1)]] : []}
          note="New Cartesian sign convention: u is negative; v is negative for real images, positive for virtual ones."
        />
      }
      chart={
        <XYChart
          title="1/v against 1/u"
          points={pts}
          xLabel="1/u (cm⁻¹)"
          yLabel="1/v (cm⁻¹)"
          xDecimals={3}
          yDecimals={3}
          signed
          minX={0.02}
          minY={0.02}
          fit={lf ? { slope: lf.slope, intercept: lf.intercept, label: fFromFit ? `f = 1 ÷ intercept = ${fFromFit.toFixed(1)} cm` : undefined } : null}
        />
      }
      onReset={() => setS(initial())}
    />
  );
};

const MirrorDrawing: React.FC<{ u: number; onU: (u: number) => void }> = ({ u, onU }) => {
  const fit = useSvgFit(W, H);
  const { fs } = fit;
  const svgRef = useRef<SVGSVGElement>(null);
  const [focused, setFocused] = useState(false);
  const img = mirrorImage(u);
  const X = (cm: number) => PX + cm * S;
  const ox = X(u);
  const oy = AY - OBJ_H;
  const fx = X(MIRROR_F_CM);
  const cxp = X(2 * MIRROR_F_CM);
  const L = -fit.ox; // visible left edge in drawing units
  const R = W + fit.ox;
  const drag = useDrag((cx, cy) => {
    const p = fit.toLocal(svgRef.current, cx, cy);
    if (p) onU((p.x - PX) / S);
  });

  // Ray 1: parallel to the axis, reflects through F.  Ray 2: to the pole, reflects symmetrically.
  const r1Slope = (AY - oy) / (fx - PX); // dy/dx of the reflected ray (through (PX, oy) and (fx, AY))
  const r1At = (x: number) => oy + r1Slope * (x - PX);
  // Reflected ray 2 is the incoming ray mirrored in the axis.
  const r2Reflect = (x: number) => AY - (oy - AY) * ((x - PX) / (ox - PX));

  const real = !img.atInfinity && img.real;
  const virtual = !img.atInfinity && !img.real;
  const ix = img.atInfinity ? 0 : X(img.v);
  const ih = img.atInfinity ? 0 : OBJ_H * img.m;
  const imgOnScreen = !img.atInfinity && ix > L + 10 && ix < R - 10 && Math.abs(ih) < AY - 20;

  const ray = 'var(--primary)';
  const left = L + 4;

  const arrow = (x: number, h: number, color: string, dashed = false, width = 4) => (
    <g>
      <line x1={x} y1={AY} x2={x} y2={AY - h} stroke={color} strokeWidth={width} strokeDasharray={dashed ? '6 4' : undefined} />
      <path d={`M ${x - 9} ${AY - h + Math.sign(h) * 14} L ${x} ${AY - h} L ${x + 9} ${AY - h + Math.sign(h) * 14}`} fill="none" stroke={color} strokeWidth={width} strokeLinejoin="round" />
    </g>
  );

  // Axis ticks every 5 cm, labels every 10.
  const ticks: React.ReactNode[] = [];
  for (let cm = -80; cm <= 40; cm += 5) {
    const x = X(cm);
    if (x < L || x > R) continue;
    ticks.push(<line key={cm} x1={x} x2={x} y1={AY} y2={AY + (cm % 10 === 0 ? 10 : 5)} stroke="var(--line-strong)" />);
    if (cm % 10 === 0 && cm !== 0 && cm !== -30)
      ticks.push(
        <text key={`n${cm}`} x={x} y={AY + 12 + fs} textAnchor="middle" fontSize={fs * 0.75} className="reading" fill="var(--muted)">
          {cm}
        </text>
      );
  }

  return (
    <div ref={fit.ref} className="h-full w-full select-none">
      <svg ref={svgRef} viewBox={`0 0 ${fit.vbW} ${fit.vbH}`} className="block h-full w-full" role="group" aria-label="Concave mirror ray diagram">
        <g transform={`translate(${fit.ox} ${fit.oy})`}>
          {/* Principal axis */}
          <line x1={L} x2={R} y1={AY} y2={AY} stroke="var(--line-strong)" strokeWidth={1.2} />
          {ticks}
          <text x={R - 8} y={AY - 8} textAnchor="end" fontSize={fs * 0.75} fill="var(--muted)">
            cm
          </text>
          {/* Mirror: shallow arc, reflecting side on the left, hatching behind */}
          <path d={`M ${PX + 14} ${AY - 170} Q ${PX - 14} ${AY} ${PX + 14} ${AY + 170}`} fill="none" stroke="var(--ink)" strokeWidth={3} />
          {Array.from({ length: 12 }, (_, i) => {
            const y = AY - 160 + i * 29;
            const t = (y - (AY - 170)) / 340;
            const x = PX + 14 - 56 * t * (1 - t) + 0.5;
            return <line key={i} x1={x + 2} y1={y} x2={x + 14} y2={y - 10} stroke="var(--muted)" strokeWidth={1} />;
          })}
          {/* P, F, C */}
          {[
            { x: PX, l: 'P' },
            { x: fx, l: 'F' },
            { x: cxp, l: 'C' },
          ].map((p) => (
            <g key={p.l}>
              <circle cx={p.x} cy={AY} r={4} fill="var(--ink)" />
              <text x={p.x} y={AY + 14 + fs} textAnchor="middle" fontSize={fs} fontWeight={600} fill="var(--ink)">
                {p.l}
              </text>
            </g>
          ))}

          {/* Incident rays */}
          <line x1={ox} y1={oy} x2={PX} y2={oy} stroke={ray} strokeWidth={2} />
          <line x1={ox} y1={oy} x2={PX} y2={AY} stroke={ray} strokeWidth={2} />
          {/* Reflected rays, drawn to the left edge */}
          <line x1={PX} y1={oy} x2={left} y2={r1At(left)} stroke={ray} strokeWidth={2} />
          <line x1={PX} y1={AY} x2={left} y2={r2Reflect(left)} stroke={ray} strokeWidth={2} />
          {/* Virtual image: dashed extensions behind the mirror */}
          {virtual && (
            <>
              <line x1={PX} y1={oy} x2={Math.min(ix, R)} y2={r1At(Math.min(ix, R))} stroke={ray} strokeWidth={1.6} strokeDasharray="6 5" />
              <line x1={PX} y1={AY} x2={Math.min(ix, R)} y2={r2Reflect(Math.min(ix, R))} stroke={ray} strokeWidth={1.6} strokeDasharray="6 5" />
            </>
          )}

          {/* Image */}
          {imgOnScreen && arrow(ix, ih, 'var(--accent)', virtual, 3)}
          {imgOnScreen && (
            <text x={ix} y={ih > 0 ? AY - ih - 12 : AY - ih + fs + 10} textAnchor="middle" fontSize={fs * 0.85} fill="var(--accent-ink)">
              {virtual ? 'Virtual image' : 'Real image'}
            </text>
          )}
          {!img.atInfinity && !imgOnScreen && (
            <text x={real ? left + 6 : R - 8} y={AY - 110} textAnchor={real ? 'start' : 'end'} fontSize={fs * 0.85} fill="var(--accent-ink)">
              Image beyond view: v = {img.v.toFixed(0)} cm
            </text>
          )}
          {img.atInfinity && (
            <text x={left + 6} y={AY - OBJ_H - 18} fontSize={fs} fontWeight={600} fill="var(--accent-ink)">
              Image at infinity: reflected rays are parallel
            </text>
          )}

          {/* Object: drag along the axis */}
          <g
            role="slider"
            tabIndex={0}
            aria-label="Object distance"
            aria-valuemin={U_MIN}
            aria-valuemax={U_MAX}
            aria-valuenow={u}
            aria-valuetext={`u = ${u} cm. ${img.atInfinity ? 'Image at infinity' : `v = ${img.v.toFixed(1)} cm`}`}
            onKeyDown={sliderKeys(u, onU, { min: U_MIN, max: U_MAX, step: 0.5 })}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            {...drag}
            style={{ cursor: 'ew-resize', touchAction: 'none', outline: 'none' }}
          >
            <rect x={ox - 26} y={oy - 26} width={52} height={OBJ_H + 40} fill="transparent" />
            {arrow(ox, OBJ_H, 'var(--ink)')}
            {focused && <rect x={ox - 24} y={oy - 22} width={48} height={OBJ_H + 32} rx={6} fill="none" stroke="var(--focus)" strokeWidth={3} />}
          </g>
          <text x={ox} y={oy - 14} textAnchor="middle" fontSize={fs * 0.85} fill="var(--ink)">
            Object
          </text>
        </g>
      </svg>
    </div>
  );
};

export default MirrorLab;
