import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Download, FileUp, Square, Volume2 } from 'lucide-react';
import { SUBJECTS } from '../constants';
import { Button, DataTable, EmptyState, Notice, Select, Skeleton, TabPanel, Tabs } from '../components/ui';
import { RichText } from '../components/RichText';
import { cx } from '../lib/cx';
import { LANGS, Lang, useLang } from '../lib/i18n';
import { labKindLabel, subjectMarker } from '../lib/labs';
import type { LabExperiment, SubjectData } from '../types';
import { readSavedTitrationRows } from '../labs/titration/useTitration';
import { concordantRows, formatMl, titre } from '../labs/titration/model';
import { downloadObservationsCsv } from '../labs/titration/TitrationLab';
import { HANDS_ON_LABS } from '../labs/registry';

const TitrationLab = lazy(() => import('../labs/titration/TitrationLab'));
const SimulationStage = lazy(() => import('../components/SimulationStage'));

type Stage = 'prepare' | 'experiment' | 'check' | 'submit';
const STAGES: Stage[] = ['prepare', 'experiment', 'check', 'submit'];

const LabView: React.FC = () => {
  const { subjectId, labId } = useParams<{ subjectId: string; labId: string }>();
  const [params, setParams] = useSearchParams();
  const { lang, setLang, t } = useLang();

  const subject = SUBJECTS.find((s) => s.id === subjectId);
  const lab = subject?.labs.find((l) => l.id === labId);

  // Open on the experiment: a student is in the simulation the moment the page loads.
  const stageParam = params.get('stage') as Stage | null;
  const stage: Stage = stageParam && STAGES.includes(stageParam) ? stageParam : 'experiment';
  const setStage = (s: Stage) => {
    const next = new URLSearchParams(params);
    next.set('stage', s);
    setParams(next, { replace: true });
  };

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [labId, stage]);

  if (!subject || !lab) return <Navigate to="/subjects" replace />;

  return (
    <div lang={lang} className="flex flex-1 flex-col bg-ground">
      {/* Lab bar: where you are, which stage, language */}
      <div className="sticky top-14 z-20 border-b border-line bg-surface">
        <div className="flex flex-col gap-x-6 gap-y-1 px-4 pt-2 sm:px-6 lg:min-h-14 lg:flex-row lg:items-center lg:pt-0">
          <div className="flex min-w-0 items-center gap-2 lg:w-[30%] lg:shrink-0">
            <Link
              to={`/subjects/${subject.id}`}
              className="-ml-2 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted hover:bg-sunken hover:text-ink"
              aria-label={`Back to ${subject.name} labs`}
              title={`Back to ${subject.name} labs`}
            >
              <ArrowLeft size={20} aria-hidden="true" />
            </Link>
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs text-muted">
                <span aria-hidden="true" className="size-2 rounded-full" style={{ background: subjectMarker(subject.id) }} />
                {subject.name === 'CS' ? 'Computer Science' : subject.name} · {labKindLabel(lab.id)}
              </p>
              <h1 className="truncate text-base font-semibold leading-tight text-ink sm:text-lg">{lab.title}</h1>
            </div>
          </div>
          <div className="-mx-1 flex min-w-0 flex-1 items-center justify-between gap-3">
            <Tabs<Stage>
              label="Lab stages"
              idBase="lab"
              variant="stages"
              value={stage}
              onChange={setStage}
              items={STAGES.map((s, i) => ({ id: s, label: t(s), prefix: i + 1 }))}
              className="min-w-0"
            />
            <Select
              label={t('language')}
              hideLabel
              value={lang}
              onChange={(e) => setLang(e.target.value as Lang)}
              options={LANGS.map((l) => ({ value: l.id, label: l.native }))}
              containerClassName="hidden w-36 shrink-0 sm:flex"
              className="min-h-9 text-sm"
            />
          </div>
        </div>
      </div>

      <TabPanel idBase="lab" id="prepare" active={stage === 'prepare'} className="flex-1 focus:outline-none">
        <PrepareStage lab={lab} subject={subject} onStart={() => setStage('experiment')} />
      </TabPanel>
      <TabPanel idBase="lab" id="experiment" active={stage === 'experiment'} className="flex-1 focus:outline-none">
        <ExperimentStage lab={lab} subject={subject} />
      </TabPanel>
      <TabPanel idBase="lab" id="check" active={stage === 'check'} className="flex-1 focus:outline-none">
        <CheckStage lab={lab} onNext={() => setStage('submit')} />
      </TabPanel>
      <TabPanel idBase="lab" id="submit" active={stage === 'submit'} className="flex-1 focus:outline-none">
        <SubmitStage lab={lab} />
      </TabPanel>

      {/* Language on small screens sits at the end of the page, out of the lab bar. */}
      <div className={cx('border-t border-line bg-surface px-4 py-3 sm:hidden', stage === 'experiment' && lab.id === 'c1' && 'mb-44')}>
        <Select
          label={t('language')}
          value={lang}
          onChange={(e) => setLang(e.target.value as Lang)}
          options={LANGS.map((l) => ({ value: l.id, label: l.native }))}
        />
      </div>
    </div>
  );
};

/* ---------------------------------------------------------------- Prepare */

const Section: React.FC<{ title: string; children: React.ReactNode; aside?: React.ReactNode }> = ({ title, children, aside }) => (
  <section className="flex flex-col gap-3 border-t border-line pt-6 first:border-t-0 first:pt-0">
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-xl font-semibold text-ink">{title}</h2>
      {aside}
    </div>
    <div className="text-base text-ink">{children}</div>
  </section>
);

const PrepareStage: React.FC<{ lab: LabExperiment; subject: SubjectData; onStart: () => void }> = ({ lab, onStart }) => {
  const c = lab.content;
  const [speaking, setSpeaking] = useState(false);
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  const toggleSpeak = () => {
    if (!c?.theory) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const u = new SpeechSynthesisUtterance(c.theory.replace(/\*\*/g, ''));
    u.onend = () => setSpeaking(false);
    window.speechSynthesis.speak(u);
    setSpeaking(true);
  };

  if (!c) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <EmptyState title="No preparation notes for this lab yet">You can go straight to the experiment.</EmptyState>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:py-10">
      <article className="flex max-w-[72ch] flex-col gap-8">
        <Section title="Aim">
          <p className="text-lg">{c.aim}</p>
        </Section>

        {c.objectives?.length ? (
          <Section title="You will learn">
            <ul className="list-disc space-y-1 pl-6">
              {c.objectives.map((o, i) => (
                <li key={i}>{o}</li>
              ))}
            </ul>
          </Section>
        ) : null}

        <Section
          title="Theory"
          aside={
            canSpeak ? (
              <Button size="sm" variant="ghost" onClick={toggleSpeak} icon={speaking ? <Square size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}>
                {speaking ? 'Stop reading' : 'Read aloud'}
              </Button>
            ) : null
          }
        >
          <RichText text={c.theory} className="flex flex-col gap-4 leading-relaxed" />
        </Section>

        <Section title="Safety">
          {c.safety?.length ? (
            <ul className="list-disc space-y-1 pl-6">
              {c.safety.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">No lab-specific precautions are listed for this experiment. Follow your school's general lab rules.</p>
          )}
        </Section>

        {c.realWorldApplications?.length ? (
          <Section title="Where this is used">
            <ul className="list-disc space-y-1 pl-6">
              {c.realWorldApplications.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          </Section>
        ) : null}
      </article>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-[8rem] lg:self-start">
        <div className="rounded-lg border border-line bg-surface p-4">
          <h2 className="text-sm font-medium text-muted">You need</h2>
          <ul className="mt-2 flex flex-col divide-y divide-line">
            {c.requirements.map((r, i) => (
              <li key={i} className="py-2 text-ink">
                {r}
              </li>
            ))}
          </ul>
          <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 text-sm">
            <dt className="text-muted">Time</dt>
            <dd className="text-ink">{lab.duration}</dd>
            <dt className="text-muted">Difficulty</dt>
            <dd className="text-ink">{lab.difficulty}</dd>
          </dl>
        </div>
        <Button variant="accent" size="lg" fullWidth onClick={onStart}>
          Go to the experiment
        </Button>
      </aside>
    </div>
  );
};

/* ------------------------------------------------------------- Experiment */

const ExperimentStage: React.FC<{ lab: LabExperiment; subject: SubjectData }> = ({ lab, subject }) => {
  const HandsOn = HANDS_ON_LABS[lab.id];
  if (HandsOn) {
    return (
      <Suspense fallback={<Skeleton className="m-6 h-[60vh]" label="Loading apparatus" />}>
        <HandsOn />
      </Suspense>
    );
  }
  if (lab.id === 'c1') {
    return (
      <Suspense fallback={<Skeleton className="m-6 h-[60vh]" label="Loading apparatus" />}>
        <TitrationLab procedure={lab.content?.procedure ?? []} />
      </Suspense>
    );
  }
  return <LegacyExperiment lab={lab} subject={subject} />;
};

/** Labs not yet redrawn: the existing simulation, plus a notebook-style table. */
const LegacyExperiment: React.FC<{ lab: LabExperiment; subject: SubjectData }> = ({ lab, subject }) => {
  const table = lab.content?.observationTable;
  const rowCount = table?.rows ?? 5;
  const rows = useMemo(() => Array.from({ length: rowCount }, (_, i) => ({ n: i + 1 })), [rowCount]);
  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      <div className="h-[65vh] min-h-[360px] overflow-hidden rounded-lg border border-line bg-surface">
        <Suspense fallback={<Skeleton className="h-full w-full" label="Loading simulation" />}>
          <SimulationStage subjectId={subject.id} labId={lab.id} hex={subject.hex} isActive />
        </Suspense>
      </div>
      {table && (
        <section aria-labelledby="obs-legacy" className="flex flex-col gap-2">
          <h2 id="obs-legacy" className="text-base font-semibold text-ink">
            Observations
          </h2>
          <DataTable
            caption="Observation table. Type your readings; they are not saved."
            columns={[
              { key: 'n', header: '#', numeric: true, align: 'left', render: (r: { n: number }) => r.n },
              ...table.columns.map((col, ci) => ({
                key: `c${ci}`,
                header: col,
                render: (r: { n: number }) => (
                  <input
                    aria-label={`${col}, row ${r.n}`}
                    className="reading min-h-9 w-full min-w-24 rounded-sm border border-line-strong bg-surface px-2 text-sm text-ink"
                  />
                ),
              })),
            ]}
            rows={rows}
            rowKey={(r) => String(r.n)}
          />
        </section>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ Check */

const CheckStage: React.FC<{ lab: LabExperiment; onNext: () => void }> = ({ lab, onNext }) => {
  const viva = lab.content?.vivaQuestions ?? [];
  const quiz = lab.content?.quizQuestions ?? [];
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [checked, setChecked] = useState(false);
  const score = quiz.filter((q) => answers[q.id] === q.correctIndex).length;
  const answered = Object.keys(answers).length;

  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-6 sm:px-6 lg:grid-cols-2 lg:py-10">
      <section aria-labelledby="viva-h" className="flex flex-col gap-3">
        <h2 id="viva-h" className="text-xl font-semibold text-ink">
          Viva questions
        </h2>
        <p className="text-sm text-muted">Answer out loud first, then open the question to compare.</p>
        {viva.length ? (
          <div className="divide-y divide-line rounded-lg border border-line bg-surface">
            {viva.map((q, i) => (
              <details key={i} className="group">
                <summary className="flex min-h-12 list-none items-start gap-3 px-4 py-3 text-ink hover:bg-sunken [&::-webkit-details-marker]:hidden">
                  <span className="reading mt-0.5 text-sm text-muted">{String(i + 1).padStart(2, '0')}</span>
                  <span className="flex-1">{q.question}</span>
                  <span aria-hidden="true" className="text-muted transition-transform duration-150 group-open:rotate-90">
                    ›
                  </span>
                </summary>
                <p className="border-l-[3px] border-primary bg-sunken px-4 py-3 ml-11 mr-4 mb-3 text-ink">{q.answer}</p>
              </details>
            ))}
          </div>
        ) : (
          <EmptyState compact title="No viva questions for this lab yet" />
        )}
      </section>

      <section aria-labelledby="quiz-h" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="quiz-h" className="text-xl font-semibold text-ink">
            Quiz
          </h2>
          {quiz.length > 0 && (
            <span className="reading text-sm text-muted">
              {checked ? `${score} / ${quiz.length} correct` : `${answered} / ${quiz.length} answered`}
            </span>
          )}
        </div>
        {quiz.length ? (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              setChecked(true);
            }}
          >
            {quiz.map((q, i) => {
              const picked = answers[q.id];
              const right = picked === q.correctIndex;
              return (
                <fieldset key={q.id} className="rounded-lg border border-line bg-surface p-4">
                  <legend className="sr-only">Question {i + 1}</legend>
                  <p className="mb-3 text-ink">
                    <span className="reading mr-2 text-sm text-muted">{i + 1}.</span>
                    {q.question}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {q.options.map((opt, oi) => {
                      const isCorrect = oi === q.correctIndex;
                      const state = checked ? (isCorrect ? 'correct' : picked === oi ? 'wrong' : 'idle') : picked === oi ? 'picked' : 'idle';
                      return (
                        <label
                          key={oi}
                          className={cx(
                            'flex min-h-11 items-center gap-3 rounded-md border px-3 py-2 text-ink',
                            checked ? 'cursor-default' : 'cursor-pointer hover:bg-sunken',
                            state === 'picked' && 'border-primary bg-primary-soft',
                            state === 'correct' && 'border-success bg-success-soft',
                            state === 'wrong' && 'border-danger bg-danger-soft',
                            state === 'idle' && 'border-line-strong'
                          )}
                        >
                          <input
                            type="radio"
                            name={`q${q.id}`}
                            checked={picked === oi}
                            disabled={checked}
                            onChange={() => setAnswers((a) => ({ ...a, [q.id]: oi }))}
                            className="size-4 accent-[var(--primary)]"
                          />
                          <span className="flex-1">{opt}</span>
                          {state === 'correct' && <span className="text-sm font-medium text-success">Correct answer</span>}
                          {state === 'wrong' && <span className="text-sm font-medium text-danger">Your answer</span>}
                        </label>
                      );
                    })}
                  </div>
                  {checked && picked === undefined && <p className="mt-2 text-sm text-muted">Not answered.</p>}
                  {checked && picked !== undefined && !right && <p className="sr-only">Incorrect.</p>}
                </fieldset>
              );
            })}
            <div className="flex flex-wrap gap-2">
              {!checked ? (
                <Button type="submit" variant="accent" disabled={answered === 0}>
                  Check answers
                </Button>
              ) : (
                <>
                  <Button
                    onClick={() => {
                      setChecked(false);
                      setAnswers({});
                    }}
                  >
                    Try again
                  </Button>
                  <Button variant="primary" onClick={onNext}>
                    Go to Submit
                  </Button>
                </>
              )}
            </div>
            {checked && (
              <p role="status" className="text-ink">
                You got <span className="reading font-semibold">{score}</span> of <span className="reading">{quiz.length}</span> right.
              </p>
            )}
          </form>
        ) : (
          <EmptyState compact title="No quiz for this lab yet" />
        )}
      </section>
    </div>
  );
};

/* ----------------------------------------------------------------- Submit */

const SubmitStage: React.FC<{ lab: LabExperiment }> = ({ lab }) => {
  const assignments = lab.content?.assignments ?? [];
  const [file, setFile] = useState<File | null>(null);
  const rows = lab.id === 'c1' ? readSavedTitrationRows() : [];
  const conc = concordantRows(rows);
  const total = assignments.reduce((a, b) => a + b.marks, 0);

  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:py-10">
      <section aria-labelledby="asg-h" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="asg-h" className="text-xl font-semibold text-ink">
            Assignment
          </h2>
          {total > 0 && <span className="reading text-sm text-muted">{total} marks</span>}
        </div>
        {assignments.length ? (
          <ol className="divide-y divide-line rounded-lg border border-line bg-surface">
            {assignments.map((a, i) => (
              <li key={a.id} className="flex gap-4 px-4 py-3">
                <span className="reading mt-0.5 text-sm text-muted">{i + 1}.</span>
                <p className="flex-1 text-ink">{a.question}</p>
                <span className="reading shrink-0 text-sm text-muted">
                  {a.marks} {a.marks === 1 ? 'mark' : 'marks'}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <EmptyState compact title="No assignment for this lab yet" />
        )}
      </section>

      <aside className="flex flex-col gap-6">
        {lab.id === 'c1' && (
          <section aria-labelledby="your-obs" className="flex flex-col gap-2">
            <h2 id="your-obs" className="text-base font-semibold text-ink">
              Your observations
            </h2>
            {rows.length ? (
              <>
                <DataTable
                  caption="Your recorded titration readings"
                  hideCaption
                  dense
                  columns={[
                    { key: 't', header: 'Trial', numeric: true, align: 'left', render: (r) => r.trial },
                    { key: 'v', header: 'Titre (mL)', numeric: true, render: (r) => (titre(r) !== undefined ? formatMl(titre(r)!) : 'incomplete') },
                    { key: 'c', header: 'Concordant', align: 'center', render: (_r, i) => (conc.has(i) ? 'Yes' : 'No') },
                  ]}
                  rows={rows}
                  rowKey={(r) => String(r.trial)}
                />
                <Button icon={<Download size={18} aria-hidden="true" />} onClick={() => downloadObservationsCsv(rows)}>
                  Download observations (CSV)
                </Button>
              </>
            ) : (
              <EmptyState compact title="No readings recorded yet">
                Record readings in the Experiment stage and they will appear here.
              </EmptyState>
            )}
          </section>
        )}

        <section aria-labelledby="upload-h" className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
          <h2 id="upload-h" className="text-base font-semibold text-ink">
            Hand in your work
          </h2>
          <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-line-strong px-3 py-4 text-center hover:bg-sunken focus-within:outline-2 focus-within:outline-focus">
            <FileUp size={20} aria-hidden="true" className="text-muted" />
            <span className="text-sm font-medium text-ink">{file ? file.name : 'Choose a PDF or Word file'}</span>
            {file && <span className="reading text-xs text-muted">{(file.size / 1024).toFixed(0)} KB</span>}
            <input type="file" accept=".pdf,.doc,.docx" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          <Button variant="primary" disabled aria-describedby="upload-note">
            Submit assignment
          </Button>
          <Notice tone="info">
            <span id="upload-note">
              Online submission is not connected yet, so nothing is sent from here. Download your observations and give your work to your teacher.
            </span>
          </Notice>
        </section>
      </aside>
    </div>
  );
};

export default LabView;
