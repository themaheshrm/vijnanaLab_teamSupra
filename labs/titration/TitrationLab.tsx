import React, { useState } from 'react';
import { Check, Download, Droplet, RotateCcw, Undo2 } from 'lucide-react';
import { Button, DataTable, Dialog, Notice, Readout, Slider, useToast } from '../../components/ui';
import type { Column } from '../../components/ui';
import { cx } from '../../lib/cx';
import { useLang } from '../../lib/i18n';
import { usePrefersReducedMotion } from '../../lib/theme';
import { TitrationApparatus } from './TitrationApparatus';
import { PhChart } from './PhChart';
import {
  ACID_VOLUME_ML,
  BASE_MOLARITY,
  BURETTE_CAPACITY_ML,
  COLOUR_LABEL,
  CONCORDANT_TOLERANCE_ML,
  TrialRow,
  concordantRows,
  flowMode,
  formatMl,
  resultFromRows,
  titre,
} from './model';
import { StepId, TitrationSim, useTitration } from './useTitration';

interface StepDef {
  id: StepId;
  title: string;
  hint: string;
}

const buildSteps = (procedure: string[]): StepDef[] => [
  {
    id: 'rinse',
    title: procedure[0] ?? 'Rinse burette with NaOH.',
    hint: 'Rinsing with NaOH stops leftover water diluting it. Then fill to the 0.00 mL mark.',
  },
  { id: 'pipette', title: procedure[1] ?? 'Pipette HCl into flask.', hint: '20.0 mL of HCl whose molarity you will find.' },
  { id: 'indicator', title: procedure[2] ?? 'Add indicator.', hint: 'Two drops of phenolphthalein. It stays colourless in acid.' },
  {
    id: 'initial',
    title: 'Record the initial burette reading.',
    hint: 'Read the bottom of the meniscus at eye level, to the nearest 0.05 mL.',
  },
  {
    id: 'titrate',
    title: procedure[3] ?? 'Titrate till pale pink.',
    hint: 'Open the stopcock. When pink swirls start to linger, close it and add one drop at a time.',
  },
  { id: 'final', title: 'Record the final reading.', hint: 'A faint pink that stays after swirling is the endpoint.' },
  { id: 'done', title: 'Trial complete.', hint: `Repeat until two titres agree within ${CONCORDANT_TOLERANCE_ML.toFixed(2)} mL.` },
];

type Row = TrialRow & { idx: number };

const toCsv = (rows: TrialRow[]) => {
  const conc = concordantRows(rows);
  const lines = [
    'Trial,Initial reading (mL),Final reading (mL),Volume used (mL),Concordant',
    ...rows.map((r, i) => {
      const v = titre(r);
      return [r.trial, r.initial !== undefined ? formatMl(r.initial) : '', r.final !== undefined ? formatMl(r.final) : '', v !== undefined ? formatMl(v) : '', conc.has(i) ? 'Yes' : 'No'].join(',');
    }),
  ];
  const res = resultFromRows(rows);
  if (res) lines.push('', `Mean concordant titre (mL),${formatMl(res.meanTitre)}`, `Molarity of HCl (M),${res.acidMolarity.toFixed(4)}`);
  return lines.join('\n');
};

export const downloadObservationsCsv = (rows: TrialRow[]) => {
  const blob = new Blob([toCsv(rows)], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'titration-observations.csv';
  a.click();
  URL.revokeObjectURL(a.href);
};

/** Main action for the current step: the only accent-coloured button on screen. */
function useMainAction(sim: TitrationSim) {
  const { t } = useLang();
  const toast = useToast();
  const { actions, step } = sim;

  const record = () => {
    const r = actions.record();
    if (r.kind === 'initial') {
      toast.show(`Trial ${r.trial}: initial reading ${formatMl(r.value)} mL recorded.`);
    } else if (r.kind === 'final') {
      const row = sim.state.rows[sim.state.rows.length - 1];
      const v = row?.initial !== undefined ? r.value - row.initial : 0;
      const base = `Trial ${r.trial}: final reading ${formatMl(r.value)} mL, titre ${formatMl(v)} mL.`;
      if (r.colour === 'colourless') {
        toast.show(`${base} The flask is still colourless, so the endpoint was not reached.`, {
          tone: 'info',
          action: { label: 'Undo', onClick: actions.undo },
        });
      } else if (r.colour === 'deep') {
        toast.show(`${base} Deep pink means you went past the endpoint, so this titre is high.`, { tone: 'info' });
      } else {
        toast.show(base);
      }
    }
  };

  switch (step) {
    case 'rinse':
      return { label: 'Rinse and fill burette', onClick: actions.rinseAndFill };
    case 'pipette':
      return { label: `Pipette ${ACID_VOLUME_ML.toFixed(1)} mL HCl`, onClick: actions.pipette };
    case 'indicator':
      return { label: 'Add 2 drops phenolphthalein', onClick: actions.addIndicator };
    case 'initial':
    case 'final':
      return { label: t('recordReading'), onClick: record };
    case 'titrate':
      // While titrating, the stopcock is the main control; recording stays available.
      return { label: t('recordReading'), onClick: record, secondary: true };
    case 'done':
      return {
        label: t('newTrial'),
        onClick: () => {
          const { refilled } = actions.newTrial();
          toast.show(
            refilled
              ? `Fresh ${ACID_VOLUME_ML.toFixed(1)} mL HCl with indicator. Burette refilled to 0.00 mL.`
              : `Fresh ${ACID_VOLUME_ML.toFixed(1)} mL HCl with indicator. Burette not refilled: enough NaOH left.`,
            { tone: 'info' }
          );
        },
      };
  }
}

export const TitrationLab: React.FC<{ procedure: string[] }> = ({ procedure }) => {
  const reduced = usePrefersReducedMotion();
  const sim = useTitration(reduced);
  const { t } = useLang();
  const [confirmReset, setConfirmReset] = useState(false);
  const steps = buildSteps(procedure);
  const stepIdx = steps.findIndex((s) => s.id === sim.step);
  const step = steps[stepIdx];
  const main = useMainAction(sim);
  const rows = sim.state.rows;
  const conc = concordantRows(rows);
  const result = resultFromRows(rows);
  const atCapacity = sim.state.level !== null && sim.state.level >= BURETTE_CAPACITY_ML - 1e-9;
  const currentTrial = rows.length && rows[rows.length - 1].final === undefined ? rows[rows.length - 1].trial : rows.length + (sim.state.flaskReady ? 1 : 0);

  const readoutValue = sim.reading === null ? '—' : formatMl(sim.reading);
  const modeLabel = { closed: t('closed'), dropwise: t('dropwise'), fast: t('fast') }[flowMode(sim.opening)];

  const lockedReason =
    sim.step === 'initial' ? 'Stopcock locked: record the initial reading first.' : sim.step === 'done' ? 'Start a new trial to continue.' : undefined;

  // Next empty cell in the table.
  const activeCell =
    sim.step === 'initial'
      ? null
      : sim.step === 'titrate' || sim.step === 'final'
        ? { row: rows.length - 1, key: 'final' }
        : null;
  const tableRows: Row[] = rows.map((r, idx) => ({ ...r, idx }));
  if (sim.step === 'initial') tableRows.push({ trial: rows.length + 1, idx: rows.length });

  const cols: Column<Row>[] = [
    { key: 'trial', header: <abbr title='Trial' className='no-underline'>#</abbr>, numeric: true, align: 'left', render: (r) => r.trial },
    {
      key: 'initial',
      header: 'Initial',
      numeric: true,
      render: (r) => (r.initial !== undefined ? formatMl(r.initial) : <span className="text-muted">next</span>),
    },
    {
      key: 'final',
      header: 'Final',
      numeric: true,
      render: (r) => (r.final !== undefined ? formatMl(r.final) : r.initial !== undefined ? <span className="text-muted">next</span> : ''),
    },
    {
      key: 'vol',
      header: 'Titre',
      numeric: true,
      render: (r) => {
        const v = titre(r);
        return v !== undefined ? formatMl(v) : '';
      },
    },
    {
      key: 'conc',
      header: 'Concordant',
      align: 'center',
      render: (r) =>
        titre(r) === undefined ? (
          ''
        ) : conc.has(r.idx) ? (
          <span className="inline-flex items-center gap-1 text-success">
            <Check size={14} aria-hidden="true" />
            Yes
          </span>
        ) : (
          <span className="text-muted">No</span>
        ),
    },
  ];
  const tableActive = sim.step === 'initial' ? { row: rows.length, key: 'initial' } : activeCell;

  const stepCard = (
    <section aria-labelledby="current-step" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="current-step" className="text-sm font-medium text-muted">
          {t('currentStep')} · <span className="reading">{Math.min(stepIdx + 1, steps.length)}</span> of{' '}
          <span className="reading">{steps.length}</span>
          {currentTrial > 0 && <> · Trial <span className="reading">{currentTrial}</span></>}
        </h2>
      </div>
      <ol className="flex gap-1" aria-hidden="true">
        {steps.map((s, i) => (
          <li key={s.id} className={cx('h-1 flex-1 rounded-sm', i < stepIdx ? 'bg-primary' : i === stepIdx ? 'bg-accent' : 'bg-sunken')} />
        ))}
      </ol>
      <div className="border-l-[3px] border-accent pl-3">
        <p className="text-lg font-medium leading-snug text-ink">{step.title}</p>
        <p className="mt-1 text-sm text-muted">{step.hint}</p>
        {sim.step === 'done' && result && (
          <p className="mt-1 text-sm text-ink">You have {result.count} concordant titres. You can stop here or add another trial.</p>
        )}
      </div>
    </section>
  );

  const readout = (size: 'md' | 'lg') => (
    <Readout
      label={t('buretteReading')}
      value={readoutValue}
      unit="mL"
      live={sim.reading !== null}
      size={size}
      detail={size === 'lg' ? 'Bottom of meniscus, nearest 0.05 mL' : undefined}
    />
  );

  const mainButton = (full = false) => (
    <Button variant={main.secondary ? 'secondary' : 'accent'} size="lg" onClick={main.onClick} fullWidth={full} disabled={main.label === t('recordReading') && sim.reading === null}>
      {main.label}
    </Button>
  );

  const flowControls = (
    <div className="flex flex-col gap-3">
      <Slider
        label={t('stopcock')}
        min={0}
        max={100}
        step={1}
        value={Math.round(sim.opening * 100)}
        onChange={(v) => sim.actions.setOpening(v / 100)}
        format={(v) => `${v}% · ${modeLabel}`}
        disabled={!sim.canFlow}
        marks={[
          { value: 0, label: t('closed') },
          { value: 29, label: t('dropwise') },
          { value: 100, label: t('fast') },
        ]}
      />
      <Button variant="secondary" icon={<Droplet size={18} aria-hidden="true" />} onClick={sim.actions.addDrop} disabled={!sim.canFlow || sim.opening > 0}>
        {t('addDrop')} <span className="reading text-sm opacity-80">(0.05 mL)</span>
      </Button>
      {sim.opening > 0 && sim.canFlow && <p className="text-sm text-muted">Close the stopcock to add single drops.</p>}
    </div>
  );

  const observationTable = (
    <section aria-labelledby="obs-h" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="obs-h" className="text-base font-semibold text-ink">
          {t('observations')}
        </h2>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" icon={<Undo2 size={16} aria-hidden="true" />} onClick={sim.actions.undo} disabled={!sim.canUndo}>
            {t('undoReading')}
          </Button>
          <Button size="sm" variant="ghost" icon={<Download size={16} aria-hidden="true" />} onClick={() => downloadObservationsCsv(rows)} disabled={!rows.length}>
            CSV
          </Button>
        </div>
      </div>
      <DataTable
        caption={`Burette readings. ${ACID_VOLUME_ML.toFixed(1)} mL HCl titrated with ${BASE_MOLARITY.toFixed(3)} M NaOH.`}
        hideCaption
        columns={cols}
        rows={tableRows}
        rowKey={(r) => String(r.trial)}
        activeCell={tableActive}
        dense
        empty={<p className="px-3 py-4 text-sm text-muted">Readings you record appear here, one row per trial.</p>}
      />
      <p className="text-xs text-muted">
        All values in mL. Titre = final − initial. Concordant: titres that agree within {CONCORDANT_TOLERANCE_ML.toFixed(2)} mL. Pink outline: where the next reading goes.
      </p>
      {result && (
        <div className="mt-1 rounded-md border border-line bg-sunken p-3 text-sm">
          <p className="font-medium text-ink">Result</p>
          <p className="mt-1 text-ink">
            M<sub>HCl</sub> = M<sub>NaOH</sub> × V<sub>NaOH</sub> / V<sub>HCl</sub> ={' '}
            <span className="reading">
              {BASE_MOLARITY.toFixed(3)} × {formatMl(result.meanTitre)} / {ACID_VOLUME_ML.toFixed(1)}
            </span>{' '}
            = <span className="reading font-semibold">{result.acidMolarity.toFixed(4)} M</span>
          </p>
          <p className="mt-1 text-xs text-muted">From the mean of {result.count} concordant titres.</p>
        </div>
      )}
    </section>
  );

  return (
    <div className="lg:grid lg:min-h-[calc(100dvh-7rem)] lg:grid-cols-[minmax(0,65fr)_minmax(360px,35fr)]">
      {/* Apparatus */}
      <section aria-label="Apparatus" className="relative border-b border-line bg-surface lg:border-b-0 lg:border-r">
        <div className="h-[56svh] min-h-[320px] lg:sticky lg:top-[7rem] lg:h-[calc(100dvh-7rem)] lg:max-h-[900px]">
          <TitrationApparatus
            level={sim.state.level}
            reading={sim.reading}
            flaskVolume={sim.flaskVolume}
            hasIndicator={sim.state.indicator}
            intensity={sim.intensity}
            colour={sim.colour}
            flash={sim.flash}
            opening={sim.opening}
            drops={sim.drops}
            canFlow={sim.canFlow}
            onOpeningChange={sim.actions.setOpening}
            lockedReason={lockedReason}
          />
        </div>
        {sim.state.indicator && sim.flaskVolume > 0 && (
          <p
            aria-live="polite"
            className="flex items-center gap-2 border-t border-line px-4 py-2 text-sm text-ink lg:absolute lg:left-3 lg:top-3 lg:rounded-sm lg:border lg:bg-surface lg:px-2 lg:py-1"
          >
            <span aria-hidden="true" className="size-3 rounded-full border border-line-strong" style={{ background: sim.colour === 'colourless' ? 'transparent' : 'var(--phenol)', opacity: sim.colour === 'colourless' ? 1 : 0.35 + sim.intensity * 0.65 }} />
            Flask: {COLOUR_LABEL[sim.colour]}
          </p>
        )}
      </section>

      {/* Side panel: step, reading, controls, table */}
      <aside className="flex flex-col gap-6 p-4 sm:p-6">
        {stepCard}

        <div className="hidden flex-col gap-4 lg:flex">
          <div className="flex items-end justify-between gap-4">
            {readout('lg')}
          </div>
          {mainButton(true)}
          {atCapacity && (
            <Notice tone="warning">Burette is at the 50.00 mL mark. Record the reading; a new trial refills it.</Notice>
          )}
          <div className="border-t border-line pt-4">{flowControls}</div>
        </div>

        {observationTable}

        <div className="border-t border-line pt-4">
          <PhChart points={sim.state.curve} trial={sim.state.pipetted ? currentTrial || 1 : null} />
        </div>

        <div className="border-t border-line pt-4">
          <Button size="sm" variant="ghost" icon={<RotateCcw size={16} aria-hidden="true" />} onClick={() => setConfirmReset(true)}>
            Start over with a new sample
          </Button>
        </div>
      </aside>

      {/* Mobile: thumb-reachable control panel */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line-strong bg-surface px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 lg:hidden">
        <div className="mx-auto flex max-w-xl flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            {readout('md')}
            {mainButton()}
          </div>
          {sim.canFlow && (
            <div className="grid grid-cols-[1fr_auto] items-end gap-3">
              <Slider
                label={t('stopcock')}
                min={0}
                max={100}
                value={Math.round(sim.opening * 100)}
                onChange={(v) => sim.actions.setOpening(v / 100)}
                format={(v) => `${v}% · ${modeLabel}`}
              />
              <Button variant="secondary" onClick={sim.actions.addDrop} disabled={sim.opening > 0} icon={<Droplet size={18} aria-hidden="true" />} aria-label={t('addDrop')}>
                <span className="reading text-sm">+1</span>
              </Button>
            </div>
          )}
        </div>
      </div>

      <Dialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="Start over with a new sample?"
        description={`This clears ${rows.length ? `your ${rows.length} trial${rows.length > 1 ? 's' : ''}` : 'the apparatus'} and gives you HCl of a different, unknown molarity.`}
        size="sm"
        actions={
          <>
            <Button onClick={() => setConfirmReset(false)}>Keep my readings</Button>
            <Button
              variant="danger"
              onClick={() => {
                sim.actions.resetAll();
                setConfirmReset(false);
              }}
            >
              Clear and start over
            </Button>
          </>
        }
      />
    </div>
  );
};

export default TitrationLab;
