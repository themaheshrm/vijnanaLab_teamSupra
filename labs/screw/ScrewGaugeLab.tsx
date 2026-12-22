import React, { useId, useRef, useState } from 'react';
import { Button, Readout, Slider, useToast } from '../../components/ui';
import { cx } from '../../lib/cx';
import { useLang } from '../../lib/i18n';
import { CheckReading, ReadingParts, parseReading } from '../shared/CheckReading';
import { roundTo, sliderKeys, useStoredState, useSvgFit } from '../shared/hooks';
import { LabBench } from '../shared/LabBench';
import { ObsRow, ObservationTable, newRowId } from '../shared/ObservationTable';
import { SCREW_DIVISIONS, SCREW_LC_MM, SCREW_MAX_MM, SCREW_PITCH_MM, SCREW_WIRES, screwParts } from '../models';

type WireId = (typeof SCREW_WIRES)[number]['id'];
interface State {
  wire: WireId;
  /** Gap between anvil and spindle, mm, to 0.01 (one circular division). */
  gap: number;
  entry: ReadingParts;
  rows: ObsRow[];
}
const initial = (): State => ({ wire: 'A', gap: 5, entry: { main: '', division: '' }, rows: [] });
const valid = (v: unknown): v is State => !!v && typeof (v as State).gap === 'number' && Array.isArray((v as State).rows);

const MAX = 10; // usable travel shown, mm
// Drawing 1000 x 520. 30 units per mm along the axis.
const W = 1000;
const H = 520;
const S = 30;
const AXIS = 230; // datum line
const XT0 = 400; // thimble edge at zero gap = main scale zero
const XA = 250; // anvil face
const SPINDLE_LEN = XT0 - XA; // spindle face to thimble edge
const THIMBLE_W = 190;
const R = 52; // thimble radius in the drawing

export const ScrewGaugeLab: React.FC = () => {
  const [s, setS] = useStoredState<State>('p3:screw:v1', initial, valid);
  const [lastId, setLastId] = useState<string | null>(null);
  const toast = useToast();
  const { t } = useLang();
  const wire = SCREW_WIRES.find((w) => w.id === s.wire)!;
  const touching = Math.abs(s.gap - wire.diameterMm) < 0.005;
  const parsed = parseReading(s.entry, SCREW_LC_MM, SCREW_DIVISIONS - 1);
  const truth = touching ? screwParts(s.gap) : null;

  const setGap = (mm: number) => setS((p) => ({ ...p, gap: roundTo(Math.min(Math.min(MAX, SCREW_MAX_MM), Math.max(wire.diameterMm, mm)), 2) }));
  const pickWire = (id: WireId) =>
    setS((p) => {
      const w = SCREW_WIRES.find((x) => x.id === id)!;
      return { ...p, wire: id, gap: Math.max(p.gap, roundTo(w.diameterMm + 1.5, 2)), entry: { main: '', division: '' } };
    });

  const step = !touching
    ? { title: `Close the spindle on ${wire.name.toLowerCase()} (${wire.id}).`, hint: 'Turn the thimble: drag it up or down, use the slider, or the arrow keys. The ratchet stops it at the wire.' }
    : !parsed.ok
      ? {
          title: 'Read the two scales.',
          hint: 'Main scale: the last mm mark visible beside the thimble. Circular scale: the division on the datum line. Use the magnifier.',
        }
      : { title: 'Record your reading.', hint: 'Check it first if you like. Measure each wire at least twice, turning the wire between readings.' };
  const reason = !touching ? 'Close the spindle on the wire first.' : !parsed.ok ? 'Enter the main scale reading and the circular division.' : undefined;

  const record = () => {
    const id = newRowId();
    setS((p) => ({ ...p, entry: { main: '', division: '' }, rows: [...p.rows, { id, values: { wire: `${wire.id} · ${wire.name}`, msr: parsed.main, csr: parsed.division } }] }));
    setLastId(id);
    toast.show(`Recorded ${parsed.total.toFixed(2)} mm for wire ${wire.id}.`);
  };

  const picker = (
    <div role="group" aria-label="Wire between anvil and spindle" className="flex flex-wrap gap-2">
      {SCREW_WIRES.map((w) => (
        <Button key={w.id} size="sm" variant={w.id === s.wire ? 'primary' : 'secondary'} aria-pressed={w.id === s.wire} onClick={() => pickWire(w.id)}>
          {w.id} · {w.name}
        </Button>
      ))}
    </div>
  );
  const slider = (
    <Slider label="Thimble" min={0} max={MAX * 100} value={Math.round(s.gap * 100)} onChange={(v) => setGap(v / 100)} format={() => (touching ? 'Touching' : 'Open')} />
  );

  return (
    <LabBench
      apparatusLabel="Screw gauge"
      mobileHeight="short"
      apparatus={<ScrewDrawing gap={s.gap} wireMm={wire.diameterMm} wireLabel={wire.id} touching={touching} onGap={setGap} />}
      status={
        <>
          <span aria-hidden="true" className={cx('size-2.5 rounded-full', touching ? 'bg-success' : 'bg-line-strong')} />
          {touching ? `Ratchet clicked: spindle touching wire ${wire.id}` : `Spindle open · wire ${wire.id} on the anvil`}
        </>
      }
      step={{ ...step, context: `Wire ${wire.id}` }}
      readout={(size) => (
        <Readout label="Your reading" value={parsed.ok ? parsed.total.toFixed(2) : '—'} unit="mm" live={parsed.ok} size={size} detail={size === 'lg' ? 'Least count 0.01 mm' : undefined} />
      )}
      main={{ label: t('recordReading'), onClick: record, disabled: !!reason, reason }}
      controls={
        <div className="flex flex-col gap-4">
          {picker}
          {slider}
        </div>
      }
      mobileControls={slider}
      extra={
        <>
          <div className="lg:hidden">{picker}</div>
          <CheckReading
            mainLabel="Main scale"
            mainUnit="mm"
            mainStep={1}
            divisionLabel="Circular division"
            maxDivision={SCREW_DIVISIONS - 1}
            leastCount={SCREW_LC_MM}
            leastCountLabel={`Least count = pitch ÷ divisions = ${SCREW_PITCH_MM} mm ÷ ${SCREW_DIVISIONS} = 0.01 mm`}
            unit="mm"
            decimals={2}
            value={s.entry}
            onChange={(entry) => setS((p) => ({ ...p, entry }))}
            truth={truth ? { main: truth.msr, division: truth.csr, total: truth.total } : null}
            disabledReason="Close the spindle on the wire to check a reading."
          />
        </>
      }
      table={
        <ObservationTable
          caption="Screw gauge readings. Main scale in mm, circular division as a count, diameter in mm."
          filename="screw-gauge-observations"
          rows={s.rows}
          onChange={(rows) => setS((p) => ({ ...p, rows }))}
          highlightId={lastId}
          columns={[
            { key: 'wire', header: 'Wire', text: true, align: 'left' },
            { key: 'msr', header: 'MSR', unit: 'mm', decimals: 0, editable: true },
            { key: 'csr', header: 'CSR', decimals: 0, editable: true },
            {
              key: 'd',
              header: 'Diameter',
              unit: 'mm',
              decimals: 2,
              compute: (r) => (typeof r.values.msr === 'number' && typeof r.values.csr === 'number' ? r.values.msr + r.values.csr * SCREW_LC_MM : undefined),
            },
          ]}
          note="MSR: main scale reading (mm). CSR: circular scale division on the datum line. Diameter = MSR + CSR × 0.01 mm."
        />
      }
      onReset={() => setS(initial())}
    />
  );
};

/* ------------------------------------------------------------------ Drawing */

const ScrewDrawing: React.FC<{ gap: number; wireMm: number; wireLabel: string; touching: boolean; onGap: (mm: number) => void }> = ({
  gap,
  wireMm,
  wireLabel,
  touching,
  onGap,
}) => {
  const probe = useSvgFit(W, H);
  const portrait = probe.vbH > H + 220;
  const fit = useSvgFit(W, portrait ? H + 300 : H);
  const { fs } = fit;
  const svgRef = useRef<SVGSVGElement>(null);
  const uid = useId().replace(/:/g, '');
  const [focused, setFocused] = useState(false);
  const last = useRef<{ x: number; y: number; gap: number } | null>(null);

  const xt = XT0 + gap * S; // thimble edge
  const rot = (gap / SCREW_PITCH_MM) * SCREW_DIVISIONS; // total divisions turned
  const csrCont = ((rot % SCREW_DIVISIONS) + SCREW_DIVISIONS) % SCREW_DIVISIONS;

  // Circular scale ticks around the cylinder, foreshortened: y = R·sin(φ).
  const circ = (cx: number, cy: number, r: number, k: number) => {
    const out: React.ReactNode[] = [];
    for (let n = 0; n < SCREW_DIVISIONS; n++) {
      let d = n - csrCont;
      if (d > 50) d -= 100;
      if (d < -50) d += 100;
      const phi = (d * 3.6 * Math.PI) / 180;
      if (Math.abs(phi) > (80 * Math.PI) / 180) continue;
      const y = cy - r * Math.sin(phi);
      const len = (n % 5 === 0 ? 22 : 12) * k;
      out.push(<line key={n} x1={cx} x2={cx + len} y1={y} y2={y} stroke="var(--scale-ink)" strokeWidth={(n % 5 === 0 ? 1.4 : 1) * Math.max(1, k * 0.7)} opacity={Math.cos(phi) * 0.7 + 0.3} />);
      if (n % 10 === 0 && Math.abs(phi) < 1.1)
        out.push(
          <text key={`t${n}`} x={cx + len + 4 * k} y={y} dominantBaseline="middle" fontSize={fs * 0.85 * Math.min(k, 1.4)} className="reading" fill="var(--scale-ink)" opacity={Math.cos(phi)}>
            {n}
          </text>
        );
    }
    return out;
  };

  const sleeve: React.ReactNode[] = [];
  for (let mm = 0; mm <= MAX; mm++) {
    const x = XT0 + mm * S;
    sleeve.push(<line key={mm} x1={x} x2={x} y1={AXIS} y2={AXIS - (mm % 5 === 0 ? 20 : 13)} stroke="var(--scale-ink)" strokeWidth={1.2} />);
    if (mm % 5 === 0)
      sleeve.push(
        <text key={`n${mm}`} x={x} y={AXIS - 26} textAnchor="middle" fontSize={fs * 0.8} className="reading" fill="var(--scale-ink)">
          {mm}
        </text>
      );
  }

  // Knurling: scrolls with rotation.
  const knurl: React.ReactNode[] = [];
  const kSpace = 10;
  const phase = ((rot * 1.3) % kSpace + kSpace) % kSpace;
  for (let y = AXIS - R + phase; y < AXIS + R; y += kSpace) knurl.push(<line key={y} x1={xt + 90} x2={xt + THIMBLE_W - 6} y1={y} y2={y} stroke="var(--metal-dark)" strokeWidth={1} opacity={0.6} />);

  // Magnifier: 3x around the thimble edge on the datum line.
  const Z = 3;
  const IW = portrait ? 960 : 420;
  const IH = portrait ? 280 : 190;
  const IX = portrait ? 20 : 560;
  const IY = portrait ? H : 318;
  const icx = IX + IW * (portrait ? 0.45 : 0.42); // thimble edge in the zoom
  const icy = IY + IH / 2 + 8;
  const zx = (x: number) => icx + (x - xt) * Z;
  const zoomSleeve: React.ReactNode[] = [];
  for (let mm = 0; mm <= MAX; mm++) {
    const x = zx(XT0 + mm * S);
    if (x < IX || x > icx) continue;
    zoomSleeve.push(<line key={mm} x1={x} x2={x} y1={icy} y2={icy - 34} stroke="var(--scale-ink)" strokeWidth={2} />);
    zoomSleeve.push(
      <text key={`z${mm}`} x={x} y={icy - 42} textAnchor="middle" fontSize={fs} className="reading" fill="var(--scale-ink)">
        {mm}
      </text>
    );
  }

  const wireW = wireMm * S;

  const onKey = sliderKeys(gap, onGap, { min: wireMm, max: MAX, step: SCREW_LC_MM });

  return (
    <div
      ref={(el) => {
        (probe.ref as React.MutableRefObject<HTMLDivElement | null>).current = el;
        (fit.ref as React.MutableRefObject<HTMLDivElement | null>).current = el;
      }}
      className="h-full w-full select-none"
    >
      <svg ref={svgRef} viewBox={`0 0 ${fit.vbW} ${fit.vbH}`} className="block h-full w-full" role="group" aria-label="Screw gauge">
        <defs>
          <clipPath id={`${uid}-z`}>
            <rect x={IX + 1} y={IY + 1} width={IW - 2} height={IH - 2} />
          </clipPath>
        </defs>
        <g transform={`translate(${fit.ox} ${fit.oy})`}>
          {/* U frame */}
          <path
            d={`M ${XA - 30} ${AXIS - 22} L ${XA - 30} ${AXIS + 60} Q ${XA - 30} ${AXIS + 190} ${XA + 80} ${AXIS + 190} L ${XT0 - 60} ${AXIS + 190} Q ${XT0 - 30} ${AXIS + 190} ${XT0 - 30} ${AXIS + 150} L ${XT0 - 30} ${AXIS + 22} L ${XT0 - 70} ${AXIS + 22} L ${XT0 - 70} ${AXIS + 140} L ${XA + 40} ${AXIS + 140} Q ${XA + 10} ${AXIS + 140} ${XA + 10} ${AXIS + 100} L ${XA + 10} ${AXIS - 22} Z`}
            fill="var(--metal)"
            stroke="var(--metal-dark)"
            strokeWidth={1.5}
          />
          <text x={XA + 60} y={AXIS + 172} textAnchor="middle" fontSize={fs * 0.85} fill="var(--ink)">
            Frame
          </text>
          {/* Anvil */}
          <rect x={XA - 40} y={AXIS - 12} width={40} height={24} fill="var(--metal-dark)" />
          {/* Wire */}
          <rect x={XA} y={AXIS - 80} width={wireW} height={160} rx={Math.min(6, wireW / 2)} fill="var(--subject-chemistry)" opacity={0.55} stroke="var(--ink)" strokeWidth={1} />
          <text x={XA + wireW / 2} y={AXIS - 92} textAnchor="middle" fontSize={fs} fontWeight={600} fill="var(--ink)">
            {wireLabel}
          </text>
          {/* Spindle */}
          <rect x={XA + gap * S} y={AXIS - 12} width={SPINDLE_LEN} height={24} fill="var(--metal)" stroke="var(--metal-dark)" strokeWidth={1.2} />
          {/* Sleeve with main scale */}
          <rect x={XT0 - 30} y={AXIS - 30} width={MAX * S + 60} height={60} fill="var(--glass-fill)" stroke="var(--metal-dark)" strokeWidth={1.5} />
          <line x1={XT0 - 30} x2={XT0 + MAX * S + 30} y1={AXIS} y2={AXIS} stroke="var(--scale-ink)" strokeWidth={1.4} />
          {sleeve}
          <text x={XT0 - 26} y={AXIS + 22} fontSize={fs * 0.75} fill="var(--muted)">
            mm
          </text>

          {/* Thimble: drag to rotate */}
          <g
            role="slider"
            tabIndex={0}
            aria-label="Thimble"
            aria-valuemin={Math.round(wireMm * 100)}
            aria-valuemax={MAX * 100}
            aria-valuenow={Math.round(gap * 100)}
            aria-valuetext={touching ? 'Spindle touching the wire' : 'Spindle open'}
            onKeyDown={onKey}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onPointerDown={(e) => {
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
              const p = fit.toLocal(svgRef.current, e.clientX, e.clientY);
              if (p) last.current = { x: p.x, y: p.y, gap };
            }}
            onPointerMove={(e) => {
              if (!last.current) return;
              const p = fit.toLocal(svgRef.current, e.clientX, e.clientY);
              if (!p) return;
              // Drag up or right to open; 1 mm (one turn) per 200 units of drag.
              const d = (p.x - last.current.x - (p.y - last.current.y)) / 200;
              onGap(last.current.gap + d);
            }}
            onPointerUp={() => (last.current = null)}
            onPointerCancel={() => (last.current = null)}
            style={{ cursor: 'ns-resize', touchAction: 'none', outline: 'none' }}
          >
            <path d={`M ${xt} ${AXIS - R + 14} L ${xt + 18} ${AXIS - R} L ${xt + THIMBLE_W} ${AXIS - R} L ${xt + THIMBLE_W} ${AXIS + R} L ${xt + 18} ${AXIS + R} L ${xt} ${AXIS + R - 14} Z`} fill="var(--metal)" stroke="var(--metal-dark)" strokeWidth={1.5} />
            <rect x={xt + 84} y={AXIS - R} width={THIMBLE_W - 84} height={R * 2} fill="var(--metal)" opacity={0.9} />
            {knurl}
            {circ(xt + 2, AXIS, R - 8, 1)}
            {/* Ratchet */}
            <rect x={xt + THIMBLE_W} y={AXIS - 22} width={56} height={44} rx={6} fill="var(--metal-dark)" />
            <text x={xt + THIMBLE_W + 28} y={AXIS + 44} textAnchor="middle" fontSize={fs * 0.75} fill="var(--muted)">
              Ratchet
            </text>
            <rect x={xt - 6} y={AXIS - R - 10} width={THIMBLE_W + 70} height={R * 2 + 20} fill="transparent" />
            {focused && <rect x={xt - 8} y={AXIS - R - 12} width={THIMBLE_W + 74} height={R * 2 + 24} rx={8} fill="none" stroke="var(--focus)" strokeWidth={3} />}
          </g>
          <text x={xt + 100} y={AXIS - R - 12} textAnchor="middle" fontSize={fs * 0.85} fill="var(--ink)">
            Thimble
          </text>

          {/* Magnifier */}
          <line x1={xt} y1={AXIS + R} x2={icx} y2={IY} stroke="var(--line-strong)" strokeDasharray="4 4" />
          <rect x={IX} y={IY} width={IW} height={IH} rx={6} fill="var(--surface)" stroke="var(--line-strong)" />
          <g clipPath={`url(#${uid}-z)`}>
            <rect x={IX} y={icy - 60} width={icx - IX} height={120} fill="var(--glass-fill)" />
            <line x1={IX} x2={icx} y1={icy} y2={icy} stroke="var(--scale-ink)" strokeWidth={2} />
            {zoomSleeve}
            <path d={`M ${icx} ${IY} L ${icx} ${IY + IH} L ${IX + IW} ${IY + IH} L ${IX + IW} ${IY} Z`} fill="var(--metal)" opacity={0.55} />
            <line x1={icx} x2={icx} y1={IY} y2={IY + IH} stroke="var(--metal-dark)" strokeWidth={2} />
            {circ(icx + 2, icy, (IH / 2) * 1.6, 2.2)}
            <line x1={icx - 30} x2={IX + IW} y1={icy} y2={icy} stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="6 4" />
          </g>
          <text x={IX + 10} y={IY + fs * 1.1} fontSize={fs * 0.9} fontWeight={600} fill="var(--ink)">
            Datum line ×3
          </text>
        </g>
      </svg>
    </div>
  );
};

export default ScrewGaugeLab;
