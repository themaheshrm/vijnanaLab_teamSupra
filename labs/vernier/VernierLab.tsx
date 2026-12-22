import React, { useId, useRef, useState } from 'react';
import { Button, Readout, Slider, useToast } from '../../components/ui';
import { cx } from '../../lib/cx';
import { useLang } from '../../lib/i18n';
import { CheckReading, ReadingParts, parseReading } from '../shared/CheckReading';
import { roundTo, sliderKeys, useDrag, useStoredState, useSvgFit } from '../shared/hooks';
import { LabBench } from '../shared/LabBench';
import { ObsRow, ObservationTable, newRowId } from '../shared/ObservationTable';
import { VERNIER_DIVISIONS, VERNIER_LC_CM, VERNIER_MAX_CM, VERNIER_OBJECTS, VERNIER_SPAN_MM, vernierParts } from '../models';

type ObjId = (typeof VERNIER_OBJECTS)[number]['id'];

interface State {
  object: ObjId;
  /** Jaw opening in cm, to 0.01. */
  opening: number;
  entry: ReadingParts;
  rows: ObsRow[];
}

const initial = (): State => ({ object: 'A', opening: 4, entry: { main: '', division: '' }, rows: [] });
const valid = (v: unknown): v is State => !!v && typeof (v as State).opening === 'number' && Array.isArray((v as State).rows);

// Drawing: 1000 x 470. 80 units per cm on the main scale.
const W = 1000;
const H = 470;
const S = 80;
const X0 = 130; // inner face of the fixed jaw = main scale zero
const BEAM_T = 80;
const BEAM_B = 140;
const VPLATE_B = 186;
const JAW_B = 432;
const OBJ_Y = 312;
const V_DIV = (VERNIER_SPAN_MM / VERNIER_DIVISIONS) * (S / 10); // 7.2 units per vernier division

export const VernierLab: React.FC = () => {
  const [s, setS] = useStoredState<State>('p1:vernier:v1', initial, valid);
  const [lastId, setLastId] = useState<string | null>(null);
  const toast = useToast();
  const { t } = useLang();
  const obj = VERNIER_OBJECTS.find((o) => o.id === s.object)!;
  const touching = Math.abs(s.opening - obj.diameterCm) < 0.005;
  const parsed = parseReading(s.entry, VERNIER_LC_CM, VERNIER_DIVISIONS - 1);
  const truth = touching ? vernierParts(s.opening) : null;

  const setOpening = (cm: number) => setS((p) => ({ ...p, opening: roundTo(Math.min(VERNIER_MAX_CM, Math.max(obj.diameterCm, cm)), 2) }));
  const pickObject = (id: ObjId) =>
    setS((p) => {
      const o = VERNIER_OBJECTS.find((x) => x.id === id)!;
      return { ...p, object: id, opening: Math.max(p.opening, roundTo(o.diameterCm + 0.6, 2)), entry: { main: '', division: '' } };
    });

  const step = !touching
    ? { title: `Close the jaws on ${obj.name.toLowerCase()} (${obj.id}).`, hint: 'Drag the sliding jaw left until it stops against the object, or use the slider or arrow keys.' }
    : !parsed.ok
      ? {
          title: 'Read the two scales.',
          hint: 'Main scale: the last mm mark before the vernier zero. Vernier: the division that lines up exactly with a main-scale mark. Use the magnifier.',
        }
      : { title: 'Record your reading.', hint: 'Check it first if you like. Measure each object at least twice.' };

  const reason = !touching ? 'Close the jaws on the object first.' : !parsed.ok ? 'Enter the main scale reading and the vernier division.' : undefined;

  const record = () => {
    const id = newRowId();
    setS((p) => ({
      ...p,
      entry: { main: '', division: '' },
      rows: [...p.rows, { id, values: { object: `${obj.id} · ${obj.name}`, msr: parsed.main, vc: parsed.division } }],
    }));
    setLastId(id);
    toast.show(`Recorded ${parsed.total.toFixed(2)} cm for object ${obj.id}.`);
  };

  const objectPicker = (
    <div role="group" aria-label="Object between the jaws" className="flex flex-wrap gap-2">
      {VERNIER_OBJECTS.map((o) => (
        <Button key={o.id} size="sm" variant={o.id === s.object ? 'primary' : 'secondary'} aria-pressed={o.id === s.object} onClick={() => pickObject(o.id)}>
          {o.id} · {o.name}
        </Button>
      ))}
    </div>
  );

  const jawSlider = (
    <Slider
      label="Sliding jaw"
      min={0}
      max={VERNIER_MAX_CM * 100}
      value={Math.round(s.opening * 100)}
      onChange={(v) => setOpening(v / 100)}
      format={() => (touching ? 'Touching' : 'Open')}
      hint={undefined}
    />
  );

  return (
    <LabBench
      apparatusLabel="Vernier calipers"
      mobileHeight="short"
      apparatus={<VernierDrawing opening={s.opening} objectCm={obj.diameterCm} objectLabel={obj.id} onOpening={setOpening} touching={touching} />}
      status={
        <>
          <span aria-hidden="true" className={cx('size-2.5 rounded-full', touching ? 'bg-success' : 'bg-line-strong')} />
          {touching ? `Jaws touching object ${obj.id}` : `Jaws open · object ${obj.id} between them`}
        </>
      }
      step={{ ...step, context: `Object ${obj.id}` }}
      readout={(size) => (
        <Readout label="Your reading" value={parsed.ok ? parsed.total.toFixed(2) : '—'} unit="cm" live={parsed.ok} size={size} detail={size === 'lg' ? 'Least count 0.01 cm' : undefined} />
      )}
      main={{ label: t('recordReading'), onClick: record, disabled: !!reason, reason }}
      controls={
        <div className="flex flex-col gap-4">
          {objectPicker}
          {jawSlider}
        </div>
      }
      mobileControls={<div className="flex flex-col gap-2">{jawSlider}</div>}
      extra={
        <>
          <div className="lg:hidden">{objectPicker}</div>
          <CheckReading
            mainLabel="Main scale"
            mainUnit="cm"
            mainStep={0.1}
            divisionLabel="Vernier division"
            maxDivision={VERNIER_DIVISIONS - 1}
            leastCount={VERNIER_LC_CM}
            leastCountLabel={`Least count = 1 MSD − 1 VSD = 1 mm − ${VERNIER_SPAN_MM / VERNIER_DIVISIONS} mm = 0.01 cm`}
            unit="cm"
            decimals={2}
            value={s.entry}
            onChange={(entry) => setS((p) => ({ ...p, entry }))}
            truth={truth ? { main: truth.msr, division: truth.vc, total: truth.total } : null}
            disabledReason="Close the jaws on the object to check a reading."
          />
        </>
      }
      table={
        <ObservationTable
          caption="Vernier calipers readings. Main scale in cm, vernier division as a count, reading in cm."
          filename="vernier-observations"
          rows={s.rows}
          onChange={(rows) => setS((p) => ({ ...p, rows }))}
          highlightId={lastId}
          columns={[
            { key: 'object', header: 'Object', text: true, align: 'left' },
            { key: 'msr', header: 'MSR', unit: 'cm', decimals: 1, editable: true },
            { key: 'vc', header: 'VC', decimals: 0, editable: true },
            {
              key: 'reading',
              header: 'Reading',
              unit: 'cm',
              decimals: 2,
              compute: (r) => (typeof r.values.msr === 'number' && typeof r.values.vc === 'number' ? r.values.msr + r.values.vc * VERNIER_LC_CM : undefined),
            },
          ]}
          note="MSR: main scale reading (cm). VC: vernier coincidence. Reading = MSR + VC × 0.01 cm. Click a value to correct it."
        />
      }
      onReset={() => setS(initial())}
    />
  );
};

/* ------------------------------------------------------------------ Drawing */

const VernierDrawing: React.FC<{ opening: number; objectCm: number; objectLabel: string; touching: boolean; onOpening: (cm: number) => void }> = ({
  opening,
  objectCm,
  objectLabel,
  touching,
  onOpening,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  // Portrait frames (phones) get the magnifier under the calipers, larger.
  const probe = useSvgFit(W, H);
  const portrait = probe.vbH > H + 240;
  const fit = useSvgFit(W, portrait ? H + 330 : H);
  const { fs } = fit;
  const uid = useId().replace(/:/g, '');
  const [focused, setFocused] = useState(false);
  const xv = X0 + opening * S; // vernier zero
  const grab = useRef(0);
  const drag = useDrag((cx, cy) => {
    const p = fit.toLocal(svgRef.current, cx, cy);
    if (p) onOpening((p.x - grab.current - X0) / S);
  });

  // Main scale: mm ticks, cm numbers.
  const main: React.ReactNode[] = [];
  for (let mm = 0; mm <= VERNIER_MAX_CM * 10 + 5; mm++) {
    const x = X0 + mm * (S / 10);
    const len = mm % 10 === 0 ? 26 : mm % 5 === 0 ? 18 : 11;
    main.push(<line key={mm} x1={x} x2={x} y1={BEAM_B} y2={BEAM_B - len} stroke="var(--scale-ink)" strokeWidth={mm % 10 === 0 ? 1.6 : 1} />);
    if (mm % 10 === 0)
      main.push(
        <text key={`n${mm}`} x={x} y={BEAM_B - 32} textAnchor="middle" fontSize={fs * 0.9} className="reading" fill="var(--scale-ink)">
          {mm / 10}
        </text>
      );
  }
  const vern: React.ReactNode[] = [];
  for (let k = 0; k <= VERNIER_DIVISIONS; k++) {
    const x = xv + k * V_DIV;
    vern.push(<line key={k} x1={x} x2={x} y1={BEAM_B} y2={BEAM_B + (k % 5 === 0 ? 20 : 13)} stroke="var(--scale-ink)" strokeWidth={1} />);
  }

  // Magnifier: 4x around the vernier.
  const Z = 4;
  const IW = portrait ? 960 : 380;
  const IH = portrait ? 300 : 186;
  const IX = portrait ? 20 : 600;
  const IY = portrait ? H + 14 : 268;
  const pxmm = (S / 10) * Z; // 32 units per mm
  const startMm = opening * 10 - (portrait ? 8 : 2.2);
  const jy = IY + IH * 0.52; // junction between main scale and vernier
  const mx = (mm: number) => IX + (mm - startMm) * pxmm;
  const zoom: React.ReactNode[] = [];
  for (let mm = Math.max(0, Math.floor(startMm)); mm <= Math.ceil(startMm + IW / pxmm); mm++) {
    const x = mx(mm);
    const len = mm % 10 === 0 ? 46 : mm % 5 === 0 ? 34 : 22;
    zoom.push(<line key={`m${mm}`} x1={x} x2={x} y1={jy} y2={jy - len} stroke="var(--scale-ink)" strokeWidth={mm % 10 === 0 ? 2 : 1.4} />);
    if (mm % 10 === 0)
      zoom.push(
        <text key={`mn${mm}`} x={x} y={jy - 54} textAnchor="middle" fontSize={fs} className="reading" fill="var(--scale-ink)">
          {mm / 10} cm
        </text>
      );
  }
  for (let k = 0; k <= VERNIER_DIVISIONS; k++) {
    const x = mx(opening * 10 + k * (VERNIER_SPAN_MM / VERNIER_DIVISIONS));
    zoom.push(<line key={`v${k}`} x1={x} x2={x} y1={jy} y2={jy + (k % 5 === 0 ? 40 : 26)} stroke="var(--scale-ink)" strokeWidth={1.4} />);
    if (k % 5 === 0)
      zoom.push(
        <text key={`vn${k}`} x={x} y={jy + 40 + fs} textAnchor="middle" fontSize={fs} className="reading" fill="var(--scale-ink)">
          {k}
        </text>
      );
  }

  const objR = (objectCm * S) / 2;

  return (
    <div ref={(el) => { (probe.ref as React.MutableRefObject<HTMLDivElement | null>).current = el; (fit.ref as React.MutableRefObject<HTMLDivElement | null>).current = el; }} className="h-full w-full select-none">
      <svg ref={svgRef} viewBox={`0 0 ${fit.vbW} ${fit.vbH}`} className="block h-full w-full" role="group" aria-label="Vernier calipers">
        <defs>
          <clipPath id={`${uid}-z`}>
            <rect x={IX + 1} y={IY + 1} width={IW - 2} height={IH - 2} />
          </clipPath>
        </defs>
        <g transform={`translate(${fit.ox} ${fit.oy})`}>
          {/* Main beam with scale */}
          <rect x={X0 - 70} y={BEAM_T} width={(VERNIER_MAX_CM + 1.4) * S + 70} height={BEAM_B - BEAM_T} rx={3} fill="var(--glass-fill)" stroke="var(--metal-dark)" strokeWidth={1.5} />
          {main}
          <text x={X0 + (VERNIER_MAX_CM + 0.9) * S} y={BEAM_T + 18} textAnchor="end" fontSize={fs * 0.8} fill="var(--muted)">
            cm
          </text>
          {/* Fixed jaw */}
          <path d={`M ${X0 - 70} ${BEAM_B} L ${X0} ${BEAM_B} L ${X0} ${JAW_B - 30} L ${X0 - 12} ${JAW_B} L ${X0 - 70} ${JAW_B - 40} Z`} fill="var(--metal)" stroke="var(--metal-dark)" strokeWidth={1.5} />

          {/* Object */}
          <circle cx={X0 + objR} cy={OBJ_Y} r={objR} fill="var(--sunken)" stroke="var(--ink)" strokeWidth={1.5} />
          <text x={X0 + objR} y={OBJ_Y} textAnchor="middle" dominantBaseline="middle" fontSize={fs} fontWeight={600} fill="var(--ink)">
            {objectLabel}
          </text>

          {/* Sliding jaw + vernier: drag it */}
          <g
            role="slider"
            tabIndex={0}
            aria-label="Sliding jaw"
            aria-valuemin={Math.round(objectCm * 100)}
            aria-valuemax={VERNIER_MAX_CM * 100}
            aria-valuenow={Math.round(opening * 100)}
            aria-valuetext={touching ? 'Jaws touching the object' : 'Jaws open'}
            onKeyDown={sliderKeys(opening, onOpening, { min: objectCm, max: VERNIER_MAX_CM, step: 0.01 })}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            {...drag}
            onPointerDown={(e) => {
              const p = fit.toLocal(svgRef.current, e.clientX, e.clientY);
              grab.current = p ? p.x - xv : 0;
              drag.onPointerDown(e);
            }}
            style={{ cursor: 'ew-resize', touchAction: 'none', outline: 'none' }}
          >
            <path
              d={`M ${xv} ${BEAM_B + 46} L ${xv} ${JAW_B - 30} L ${xv + 12} ${JAW_B} L ${xv + 70} ${JAW_B - 40} L ${xv + 70} ${VPLATE_B}`}
              fill="var(--metal)"
              stroke="var(--metal-dark)"
              strokeWidth={1.5}
            />
            <rect x={xv - 18} y={BEAM_T - 12} width={V_DIV * 10 + 60} height={VPLATE_B - BEAM_T + 12} rx={4} fill="none" stroke="var(--metal-dark)" strokeWidth={2} />
            <rect x={xv - 18} y={BEAM_B} width={V_DIV * 10 + 60} height={VPLATE_B - BEAM_B} fill="var(--glass-fill)" stroke="var(--metal-dark)" strokeWidth={1.5} />
            {vern}
            <rect x={xv + 20} y={BEAM_T - 34} width={34} height={22} rx={4} fill="var(--metal-dark)" />
            <rect x={xv - 30} y={BEAM_T - 40} width={V_DIV * 10 + 84} height={JAW_B - BEAM_T + 50} fill="transparent" />
            {focused && (
              <rect x={xv - 24} y={BEAM_T - 44} width={V_DIV * 10 + 72} height={VPLATE_B - BEAM_T + 50} rx={6} fill="none" stroke="var(--focus)" strokeWidth={3} />
            )}
          </g>

          {/* Labels */}
          <text x={X0 - 70} y={BEAM_T - 14} fontSize={fs} fontWeight={600} fill="var(--ink)">
            Main scale
          </text>
          <text x={xv + V_DIV * 10 + 52} y={VPLATE_B + fs * 0.9} fontSize={fs * 0.9} fill="var(--muted)">
            Vernier
          </text>

          {/* Magnifier */}
          <line x1={xv + 30} y1={VPLATE_B} x2={IX + IW / 2} y2={IY} stroke="var(--line-strong)" strokeDasharray="4 4" />
          <rect x={IX} y={IY} width={IW} height={IH} rx={6} fill="var(--surface)" stroke="var(--line-strong)" />
          <g clipPath={`url(#${uid}-z)`}>
            <rect x={IX} y={jy} width={IW} height={IH} fill="var(--sunken)" />
            {zoom}
          </g>
          <text x={IX + 10} y={IY + fs * 1.1} fontSize={fs * 0.9} fontWeight={600} fill="var(--ink)">
            Vernier ×4
          </text>
        </g>
      </svg>
    </div>
  );
};

export default VernierLab;
