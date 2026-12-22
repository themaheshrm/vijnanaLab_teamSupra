import React from 'react';
import { Download, Trash2 } from 'lucide-react';
import { Button, IconButton, Readout, useToast } from '../../components/ui';
import { cx } from '../../lib/cx';
import { useLang } from '../../lib/i18n';
import { GATES, GATE_EXPR, Gate, gateInputs, gateOut } from '../models';
import { downloadCsv, useStoredState, useSvgFit } from '../shared/hooks';
import { LabBench } from '../shared/LabBench';

interface State {
  gate: Gate;
  a: boolean;
  b: boolean;
  /** Recorded outputs per gate, keyed by input pattern "01". */
  recorded: Partial<Record<Gate, Record<string, 0 | 1>>>;
}
const initial = (): State => ({ gate: 'AND', a: false, b: false, recorded: {} });
const valid = (v: unknown): v is State => !!v && typeof (v as State).gate === 'string' && typeof (v as State).recorded === 'object';

const rowsFor = (g: Gate) => (gateInputs(g) === 1 ? ['0', '1'] : ['00', '01', '10', '11']);
const bit = (v: boolean) => (v ? '1' : '0');

export const LogicLab: React.FC = () => {
  const [s, setS] = useStoredState<State>('cs1:logic:v1', initial, valid);
  const toast = useToast();
  const { t } = useLang();
  const n = gateInputs(s.gate);
  const y = gateOut(s.gate, s.a, s.b);
  const key = n === 1 ? bit(s.a) : bit(s.a) + bit(s.b);
  const rec = s.recorded[s.gate] ?? {};
  const rows = rowsFor(s.gate);
  const doneCount = rows.filter((r) => rec[r] !== undefined).length;
  const complete = doneCount === rows.length;

  const reason = rec[key] !== undefined ? (complete ? 'Truth table complete. Pick another gate.' : 'This row is recorded. Flip a switch to test another input.') : undefined;

  const record = () => {
    setS((p) => ({ ...p, recorded: { ...p.recorded, [p.gate]: { ...(p.recorded[p.gate] ?? {}), [key]: y ? 1 : 0 } } }));
    toast.show(`${s.gate}: A = ${bit(s.a)}${n === 2 ? `, B = ${bit(s.b)}` : ''} gives Y = ${bit(y)}.`);
  };

  const gatePicker = (
    <div role="group" aria-label="Gate" className="grid grid-cols-3 gap-2">
      {GATES.map((g) => (
        <Button key={g} size="sm" variant={g === s.gate ? 'primary' : 'secondary'} aria-pressed={g === s.gate} onClick={() => setS((p) => ({ ...p, gate: g }))}>
          {g}
        </Button>
      ))}
    </div>
  );

  const switches = (
    <div className="flex gap-2">
      {(['a', 'b'] as const).slice(0, n).map((k) => (
        <Button key={k} role="switch" aria-checked={s[k]} variant="secondary" onClick={() => setS((p) => ({ ...p, [k]: !p[k] }))} className="flex-1">
          {k.toUpperCase()} = <span className="reading">{bit(s[k])}</span>
        </Button>
      ))}
    </div>
  );

  const table = (
    <section aria-labelledby="tt-h" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="tt-h" className="text-base font-semibold text-ink">
          Truth table · {s.gate}
        </h2>
        <Button
          size="sm"
          variant="ghost"
          icon={<Download size={16} aria-hidden="true" />}
          disabled={!Object.keys(s.recorded).length}
          onClick={() =>
            downloadCsv(
              'logic-gates-truth-tables.csv',
              ['Gate', 'A', 'B', 'Y (recorded)'],
              GATES.flatMap((g) => rowsFor(g).filter((r) => s.recorded[g]?.[r] !== undefined).map((r) => [g, r[0], gateInputs(g) === 2 ? r[1] : '', String(s.recorded[g]![r])]))
            )
          }
        >
          CSV
        </Button>
      </div>
      <div className="overflow-x-auto rounded-md border border-line bg-surface">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">Truth table for the {s.gate} gate. The highlighted row matches the switches.</caption>
          <thead className="bg-sunken">
            <tr>
              <th scope="col" className="border-b border-line px-3 py-1.5 text-center font-medium text-muted">A</th>
              {n === 2 && <th scope="col" className="border-b border-line px-3 py-1.5 text-center font-medium text-muted">B</th>}
              <th scope="col" className="border-b border-line px-3 py-1.5 text-center font-medium text-muted">Y</th>
              <th scope="col" className="border-b border-line px-3 py-1.5"><span className="sr-only">Clear</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const current = r === key;
              return (
                <tr key={r} aria-current={current ? 'true' : undefined} className={cx('border-b border-line last:border-b-0', current && 'bg-accent-soft shadow-[inset_3px_0_0_var(--accent)]')}>
                  {r.split('').map((c, i) => (
                    <td key={i} className="reading px-3 py-1.5 text-center text-ink">{c}</td>
                  ))}
                  <td className="reading px-3 py-1.5 text-center font-semibold text-ink">{rec[r] ?? <span className="font-normal text-muted">?</span>}</td>
                  <td className="px-1 text-right">
                    {rec[r] !== undefined && (
                      <IconButton
                        label={`Clear row ${r}`}
                        className="size-9"
                        onClick={() =>
                          setS((p) => {
                            const g = { ...(p.recorded[p.gate] ?? {}) };
                            delete g[r];
                            return { ...p, recorded: { ...p.recorded, [p.gate]: g } };
                          })
                        }
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </IconButton>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">
        <span className="reading">{GATE_EXPR[s.gate]}</span> · Highlighted: the row your switches are set to. ? = not tested yet.
      </p>
    </section>
  );

  return (
    <LabBench
      apparatusLabel={`${s.gate} gate circuit`}
      mobileHeight="short"
      apparatus={<GateDrawing gate={s.gate} a={s.a} b={s.b} y={y} onToggle={(k) => setS((p) => ({ ...p, [k]: !p[k] }))} />}
      status={
        <>
          <span aria-hidden="true" className={cx('size-2.5 rounded-full', y ? 'bg-warning' : 'bg-line-strong')} />
          Lamp {y ? 'on' : 'off'} · Y = <span className="reading">{bit(y)}</span>
        </>
      }
      step={{
        title: complete ? `${s.gate} truth table complete.` : 'Set the switches, then record the output.',
        hint: complete ? 'Compare it with the Boolean expression, then try another gate.' : 'Click a switch on the board or below it. Test every row of the table.',
        index: Math.min(doneCount, rows.length - 1),
        total: rows.length,
        context: s.gate,
      }}
      readout={(size) => <Readout label="Output Y" value={bit(y)} live size={size} detail={size === 'lg' ? (y ? 'High: lamp on' : 'Low: lamp off') : undefined} />}
      main={{ label: t('recordReading'), onClick: record, disabled: !!reason, reason }}
      controls={
        <div className="flex flex-col gap-4">
          {gatePicker}
          {switches}
        </div>
      }
      mobileControls={switches}
      extra={<div className="lg:hidden">{gatePicker}</div>}
      table={table}
      onReset={() => setS(initial())}
      resetDescription="This clears every recorded row for all six gates."
    />
  );
};

/* ------------------------------------------------------------------ Drawing */

// Gate body paths in a 100 x 100 box (ANSI distinctive shapes).
const BODY: Record<'AND' | 'OR' | 'NOT', string> = {
  AND: 'M 0 0 L 50 0 A 50 50 0 0 1 50 100 L 0 100 Z',
  OR: 'M 0 0 Q 45 0 100 50 Q 45 100 0 100 Q 26 50 0 0 Z',
  NOT: 'M 0 8 L 84 50 L 0 92 Z',
};

const W = 900;
const H = 460;

const GateDrawing: React.FC<{ gate: Gate; a: boolean; b: boolean; y: boolean; onToggle: (k: 'a' | 'b') => void }> = ({ gate, a, b, y, onToggle }) => {
  const fit = useSvgFit(W, H);
  const { fs } = fit;
  const n = gateInputs(gate);
  const base = gate === 'NAND' ? 'AND' : gate === 'NOR' || gate === 'XOR' ? 'OR' : gate === 'NOT' ? 'NOT' : gate;
  const bubble = gate === 'NAND' || gate === 'NOR' || gate === 'NOT';
  const K = 1.7; // gate scale
  const GX = 360;
  const GY = 230 - 50 * K;
  const gx = (x: number) => GX + x * K;
  const gy = (y: number) => GY + y * K;
  const outX = gx(base === 'NOT' ? 84 : 100) + (bubble ? 16 * K : 0);
  // Input attachment x: the OR/XOR back curve is concave.
  const inX = (yy: number) => (base === 'OR' ? gx(2 * (yy / 100) * (1 - yy / 100) * 26 * 2 * 0.5 + 0) : gx(0));
  const ins = n === 1 ? [{ k: 'a' as const, v: a, y: 50 }] : [{ k: 'a' as const, v: a, y: 28 }, { k: 'b' as const, v: b, y: 72 }];
  const hi = 'var(--primary)';
  const lo = 'var(--line-strong)';
  const lampX = 760;

  return (
    <div ref={fit.ref} className="h-full w-full select-none">
      <svg viewBox={`0 0 ${fit.vbW} ${fit.vbH}`} className="block h-full w-full" role="group" aria-label={`${gate} gate with switches and lamp`}>
        <g transform={`translate(${fit.ox} ${fit.oy})`}>
          {/* Input switches */}
          {ins.map(({ k, v, y: yy }) => {
            const wy = gy(yy);
            const sx = 90;
            return (
              <g key={k}>
                <line x1={sx + 70} x2={inX(yy) + (gate === 'XOR' ? -14 * K : 0) + 2} y1={wy} y2={wy} stroke={v ? hi : lo} strokeWidth={v ? 5 : 3} />
                <g
                  role="switch"
                  aria-checked={v}
                  aria-label={`Input ${k.toUpperCase()}`}
                  tabIndex={0}
                  onClick={() => onToggle(k)}
                  onKeyDown={(e) => {
                    if (e.key === ' ' || e.key === 'Enter') {
                      e.preventDefault();
                      onToggle(k);
                    }
                  }}
                  className="cursor-pointer focus:outline-none [&:focus-visible>rect:first-child]:stroke-[var(--focus)] [&:focus-visible>rect:first-child]:[stroke-width:4]"
                >
                  <rect x={sx - 8} y={wy - 34} width={86} height={68} rx={8} fill="var(--surface)" stroke="var(--line-strong)" strokeWidth={1.5} />
                  <rect x={sx + 6} y={wy - 14} width={58} height={28} rx={14} fill={v ? hi : 'var(--sunken)'} stroke="var(--line-strong)" />
                  <circle cx={v ? sx + 50 : sx + 20} cy={wy} r={11} fill="var(--surface)" stroke="var(--ink)" strokeWidth={1.5} style={{ transition: 'cx 150ms ease-out' }} />
                  <text x={sx - 18} y={wy} textAnchor="end" dominantBaseline="middle" fontSize={fs * 1.1} fontWeight={600} fill="var(--ink)">
                    {k.toUpperCase()}
                  </text>
                  <text x={sx + 35} y={wy + 34 + fs} textAnchor="middle" fontSize={fs * 0.9} className="reading" fill="var(--ink)">
                    {v ? '1' : '0'}
                  </text>
                </g>
              </g>
            );
          })}

          {/* Gate symbol */}
          <g transform={`translate(${GX} ${GY}) scale(${K})`}>
            {gate === 'XOR' && <path d="M -14 0 Q 12 50 -14 100" fill="none" stroke="var(--ink)" strokeWidth={3 / K} />}
            <path d={BODY[base]} fill="var(--surface)" stroke="var(--ink)" strokeWidth={3 / K} strokeLinejoin="round" />
            {bubble && <circle cx={(base === 'NOT' ? 84 : 100) + 8} cy={50} r={8} fill="var(--surface)" stroke="var(--ink)" strokeWidth={3 / K} />}
          </g>
          <text x={gx(base === 'NOT' ? 30 : 42)} y={gy(50)} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 1.1} fontWeight={600} fill="var(--ink)">
            {gate}
          </text>

          {/* Output wire and lamp */}
          <line x1={outX} x2={lampX - 34} y1={gy(50)} y2={gy(50)} stroke={y ? hi : lo} strokeWidth={y ? 5 : 3} />
          <text x={(outX + lampX) / 2} y={gy(50) - 14} textAnchor="middle" fontSize={fs} className="reading" fill="var(--ink)">
            Y = {y ? 1 : 0}
          </text>
          {y &&
            Array.from({ length: 8 }, (_, i) => {
              const ang = (i * Math.PI) / 4;
              return (
                <line key={i} x1={lampX + Math.cos(ang) * 44} y1={gy(50) + Math.sin(ang) * 44} x2={lampX + Math.cos(ang) * 58} y2={gy(50) + Math.sin(ang) * 58} stroke="var(--warning)" strokeWidth={3} strokeLinecap="round" />
              );
            })}
          <circle cx={lampX} cy={gy(50)} r={34} fill={y ? '#f6c945' : 'var(--sunken)'} stroke="var(--ink)" strokeWidth={2} />
          <path d={`M ${lampX - 12} ${gy(50) + 8} L ${lampX - 4} ${gy(50) - 8} L ${lampX + 4} ${gy(50) + 8} L ${lampX + 12} ${gy(50) - 8}`} fill="none" stroke={y ? '#5a3d00' : 'var(--muted)'} strokeWidth={2} />
          <text x={lampX} y={gy(50) + 56 + fs} textAnchor="middle" fontSize={fs * 0.9} fill="var(--ink)">
            Lamp {y ? 'on' : 'off'}
          </text>
          <text x={W / 2} y={H - 24} textAnchor="middle" fontSize={fs * 0.9} className="reading" fill="var(--muted)">
            {GATE_EXPR[gate]}
          </text>
        </g>
      </svg>
    </div>
  );
};

export default LogicLab;
