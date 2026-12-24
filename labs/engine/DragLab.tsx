import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, RotateCcw, Undo2 } from 'lucide-react';
import { Button, Dialog, IconButton } from '../../components/ui';
import { cx } from '../../lib/cx';
import { usePrefersReducedMotion } from '../../lib/theme';
import { useSvgFit } from '../shared/hooks';
import type { BenchAction, BenchStep } from '../shared/LabBench';

/* ----------------------------------------------------------------- Types */

/** What is being moved: a shelf item (a fresh one) or something already on the bench. */
export interface Src {
  from: 'shelf' | 'bench';
  /** Shelf item id, or the bench object's id. */
  id: string;
}

export interface ShelfItem {
  id: string;
  name: string;
  /** Short second line, e.g. "Unknown value". */
  detail?: string;
  thumb: React.ReactNode;
  /** Shown while the item is held. */
  hazard?: string;
  /** False when the only one is already on the bench. */
  available?: boolean;
  unavailableLabel?: string;
}

/** A place on the bench, in drawing coordinates. */
export interface Target {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type DropResult = { ok: true; apply: () => void; note?: string } | { ok: false; reason: string };

/** Something on the bench that can be picked up. */
export interface Pickable {
  id: string;
  label: string;
  thumb: React.ReactNode;
  hazard?: string;
}

export interface BenchCtx {
  /** Font size in drawing units that renders at >= 12 px. */
  fs: number;
  scale: number;
  reduced: boolean;
  held: Src | null;
  isHeld: (benchId: string) => boolean;
  /** Spread on an SVG <g> to make it pick-up-able by drag, tap or Enter. */
  pick: (p: Pickable) => React.SVGProps<SVGGElement>;
  /** Pointer position in drawing coordinates. */
  toLocal: (clientX: number, clientY: number) => { x: number; y: number } | null;
}

export interface DragLabProps {
  apparatusLabel: string;
  shelf: ShelfItem[];
  /** Drawing size; the bench fills its frame around it. */
  width: number;
  height: number;
  bench: (ctx: BenchCtx) => React.ReactNode;
  targets: Target[];
  /** Decide a drop. Called without applying to highlight valid places. */
  evaluate: (src: Src, targetId: string) => DropResult;
  /** A bench object dropped back on the shelf. */
  onReturn?: (benchId: string) => void;
  status?: React.ReactNode;
  step: BenchStep;
  readout: React.ReactNode;
  main: BenchAction;
  controls?: React.ReactNode;
  extra?: React.ReactNode;
  table?: React.ReactNode;
  chart?: React.ReactNode;
  onUndo: () => void;
  canUndo: boolean;
  onReset: () => void;
  resetDescription?: string;
  /** Bench height on phones (Tailwind classes). Wired benches need more room for 44 px targets. */
  benchClassName?: string;
  /** Above the current step in the side panel, e.g. a mode switch. */
  panelTop?: React.ReactNode;
  /** Extra buttons in the bench toolbar, before Undo. */
  toolbar?: React.ReactNode;
}

interface Held extends Pickable {
  src: Src;
  mode: 'drag' | 'select';
  /** Screen point to fly back to on a wrong drop. */
  home: { x: number; y: number };
}

interface Fly {
  key: number;
  thumb: React.ReactNode;
  x: number;
  y: number;
  moving: boolean;
  fade: boolean;
}

const DRAG_START_PX = 6;
const centre = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

/* ----------------------------------------------------------------- Engine */

/**
 * The shared hands-on lab: an equipment shelf, a large SVG bench and a side panel
 * (current step, live reading, Record reading). Items move by Pointer Events drag,
 * or tap/Enter on an item then on a place. Valid places highlight while an item is held;
 * a wrong drop returns the item with a one-line reason.
 */
export const DragLab: React.FC<DragLabProps> = (p) => {
  const reduced = usePrefersReducedMotion();
  const fit = useSvgFit(p.width, p.height);
  const svgRef = useRef<SVGSVGElement>(null);
  const groupRef = useRef<SVGGElement>(null);
  const shelfRef = useRef<HTMLDivElement>(null);
  const benchRef = useRef<HTMLElement>(null);
  const targetEls = useRef(new Map<string, SVGGElement>());

  const [held, setHeld] = useState<Held | null>(null);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [fly, setFly] = useState<Fly | null>(null);
  const [msg, setMsg] = useState<{ tone: 'warning' | 'info'; text: string; key: number } | null>(null);
  const [safety, setSafety] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const pending = useRef<{ h: Omit<Held, 'mode'>; sx: number; sy: number; id: number; dragging: boolean; detach: () => void } | null>(null);
  const suppressClick = useRef(false);
  const focusFirst = useRef(false);
  const safetyTimer = useRef<number>();

  // Latest props for window listeners.
  const latest = useRef(p);
  latest.current = p;

  const toLocal = useCallback((x: number, y: number) => {
    const m = groupRef.current?.getScreenCTM();
    if (!m) return null;
    const q = new DOMPoint(x, y).matrixTransform(m.inverse());
    return { x: q.x, y: q.y };
  }, []);

  const hitTest = useCallback(
    (x: number, y: number): string | null => {
      const s = shelfRef.current?.getBoundingClientRect();
      if (s && x >= s.left && x <= s.right && y >= s.top && y <= s.bottom) return 'shelf';
      const q = toLocal(x, y);
      if (!q) return null;
      let best: Target | null = null;
      for (const t of latest.current.targets) {
        const pad = 10;
        if (q.x >= t.x - pad && q.x <= t.x + t.w + pad && q.y >= t.y - pad && q.y <= t.y + t.h + pad) {
          if (!best || t.w * t.h < best.w * best.h) best = t;
        }
      }
      return best?.id ?? null;
    },
    [toLocal]
  );

  const targetCentre = (id: string) => {
    const el = targetEls.current.get(id);
    return el ? centre(el) : null;
  };

  const flyTo = (thumb: React.ReactNode, from: { x: number; y: number }, to: { x: number; y: number } | null, fade: boolean) => {
    if (reduced || !to) return setFly(null);
    const key = Date.now();
    setFly({ key, thumb, x: from.x, y: from.y, moving: false, fade: false });
    requestAnimationFrame(() =>
      requestAnimationFrame(() => setFly((f) => (f && f.key === key ? { ...f, x: to.x, y: to.y, moving: true, fade } : f)))
    );
    window.setTimeout(() => setFly((f) => (f && f.key === key ? null : f)), 260);
  };

  const showSafety = (h: Pickable) => {
    window.clearTimeout(safetyTimer.current);
    setSafety(h.hazard ?? null);
  };
  const fadeSafety = () => {
    window.clearTimeout(safetyTimer.current);
    safetyTimer.current = window.setTimeout(() => setSafety(null), 6000);
  };

  const end = () => {
    setHeld(null);
    setPointer(null);
    setHover(null);
    fadeSafety();
  };

  const resolve = (h: Omit<Held, 'mode'>, target: string | null, at: { x: number; y: number }) => {
    const L = latest.current;
    if (target === 'shelf') {
      if (h.src.from === 'bench' && L.onReturn) {
        L.onReturn(h.src.id);
        setMsg(null);
        setAnnounce(`${h.label} put back on the shelf.`);
        flyTo(h.thumb, at, shelfRef.current ? centre(shelfRef.current) : null, true);
      } else flyTo(h.thumb, at, h.home, false);
      return end();
    }
    if (!target) {
      flyTo(h.thumb, at, h.home, false);
      setAnnounce(`${h.label} not placed.`);
      return end();
    }
    const r = L.evaluate(h.src, target);
    const t = L.targets.find((x) => x.id === target);
    if (r.ok) {
      const to = targetCentre(target);
      r.apply();
      setMsg(r.note ? { tone: 'info', text: r.note, key: Date.now() } : null);
      setAnnounce(`${h.label} placed on ${t?.label ?? 'the bench'}.${r.note ? ` ${r.note}` : ''}`);
      flyTo(h.thumb, at, to, true);
    } else {
      setMsg({ tone: 'warning', text: r.reason, key: Date.now() });
      setAnnounce(r.reason);
      flyTo(h.thumb, at, h.home, false);
    }
    end();
  };

  /* Pointer: press, move past a few px to drag; release over a place to drop. */
  const begin = (e: React.PointerEvent, h: Omit<Held, 'mode' | 'home'>) => {
    if (e.button !== 0 || pending.current) return;
    if (held?.mode === 'select') return; // finish the tap-to-place first
    const home = centre(e.currentTarget as Element);
    const onMove = (ev: PointerEvent) => {
      const pd = pending.current;
      if (!pd || ev.pointerId !== pd.id) return;
      if (!pd.dragging) {
        if (Math.hypot(ev.clientX - pd.sx, ev.clientY - pd.sy) < DRAG_START_PX) return;
        pd.dragging = true;
        setHeld({ ...pd.h, mode: 'drag' });
        showSafety(pd.h);
        setMsg(null);
        document.documentElement.classList.add('vl-dragging');
      }
      ev.preventDefault();
      setPointer({ x: ev.clientX, y: ev.clientY });
      setHover(hitTest(ev.clientX, ev.clientY));
    };
    const finish = (ev: PointerEvent, cancelled: boolean) => {
      const pd = pending.current;
      if (!pd || ev.pointerId !== pd.id) return;
      pd.detach();
      pending.current = null;
      document.documentElement.classList.remove('vl-dragging');
      if (!pd.dragging) return;
      suppressClick.current = true;
      window.setTimeout(() => (suppressClick.current = false), 0);
      if (cancelled) {
        flyTo(pd.h.thumb, { x: ev.clientX, y: ev.clientY }, pd.h.home, false);
        return end();
      }
      resolve(pd.h, hitTest(ev.clientX, ev.clientY), { x: ev.clientX, y: ev.clientY });
    };
    const up = (ev: PointerEvent) => finish(ev, false);
    const cancel = (ev: PointerEvent) => finish(ev, true);
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    pending.current = {
      h: { ...h, home },
      sx: e.clientX,
      sy: e.clientY,
      id: e.pointerId,
      dragging: false,
      detach: () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
      },
    };
  };

  useEffect(() => () => pending.current?.detach(), []);

  /* Tap / Enter: select, then choose a place. */
  const select = (h: Omit<Held, 'mode' | 'home'>, el: Element, viaKeyboard: boolean) => {
    if (suppressClick.current) return;
    if (held && held.src.from === h.src.from && held.src.id === h.src.id) {
      setAnnounce(`${h.label} put down.`);
      return end();
    }
    setHeld({ ...h, mode: 'select', home: centre(el) });
    // On a phone the bench sits above the shelf: bring it back into view to choose a place.
    if (h.src.from === 'shelf' && benchRef.current) {
      const r = benchRef.current.getBoundingClientRect();
      const bar = document.querySelector('.sticky.top-14')?.getBoundingClientRect().bottom ?? 0;
      if (r.top < bar - 1 || r.bottom > window.innerHeight + 1) window.scrollBy({ top: r.top - bar, behavior: reduced ? 'auto' : 'smooth' });
    }
    showSafety(h);
    setMsg(null);
    setAnnounce(`${h.label} picked up. Choose a highlighted place${h.src.from === 'bench' ? ', or the shelf to put it back' : ''}. Escape cancels.`);
    focusFirst.current = viaKeyboard;
  };

  const validity = useMemo(() => {
    const v: Record<string, boolean> = {};
    if (held) for (const t of p.targets) v[t.id] = p.evaluate(held.src, t.id).ok;
    return v;
  }, [held, p]);

  useEffect(() => {
    if (!held || held.mode !== 'select' || !focusFirst.current) return;
    focusFirst.current = false;
    const first = p.targets.find((t) => validity[t.id]) ?? p.targets[0];
    if (first) targetEls.current.get(first.id)?.focus();
  }, [held, validity, p.targets]);

  useEffect(() => {
    if (!held) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAnnounce(`${held.label} put down.`);
        end();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held]);

  const isHeld = (id: string) => !!held && held.src.from === 'bench' && held.src.id === id && held.mode === 'drag';

  const pick = (pk: Pickable): React.SVGProps<SVGGElement> => {
    const src: Src = { from: 'bench', id: pk.id };
    const h = { ...pk, src };
    const selected = !!held && held.src.from === 'bench' && held.src.id === pk.id;
    return {
      role: 'button',
      tabIndex: 0,
      'aria-label': `${pk.label}. Press Enter to pick up.`,
      'aria-pressed': selected,
      className: 'vl-pick',
      onPointerDown: (e) => begin(e, h),
      onClick: (e) => select(h, e.currentTarget, e.detail === 0),
      onKeyDown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          select(h, e.currentTarget, true);
        }
      },
      style: { cursor: held?.mode === 'drag' ? 'grabbing' : 'grab', touchAction: 'none', opacity: isHeld(pk.id) ? 0.25 : 1 },
    };
  };

  const ctx: BenchCtx = { fs: fit.fs, scale: fit.scale, reduced, held: held?.src ?? null, isHeld, pick, toLocal };

  /* ------------------------------------------------------------------ View */

  const step = p.step;
  const reason = p.main.disabled && p.main.reason ? p.main.reason : null;
  const returnable = held?.src.from === 'bench' && !!p.onReturn;

  return (
    <div className="flex flex-col lg:grid lg:min-h-[calc(100dvh-7rem)] lg:grid-cols-[184px_minmax(0,1fr)_minmax(340px,380px)]">
      {/* Bench */}
      <section ref={benchRef} aria-label={p.apparatusLabel} className="relative order-1 flex flex-col border-b border-line bg-surface lg:order-2 lg:sticky lg:top-[7rem] lg:h-[calc(100dvh-7rem)] lg:border-b-0 lg:border-r">
        <div className="flex min-h-12 items-center gap-1 border-b border-line px-3 py-1">
          <p aria-live="polite" className="min-w-0 flex-1 truncate text-sm text-ink">
            {p.status}
          </p>
          {p.toolbar}
          <IconButton label="Undo last action" onClick={p.onUndo} disabled={!p.canUndo}>
            <Undo2 size={18} aria-hidden="true" />
          </IconButton>
          <IconButton label="Reset the lab" onClick={() => setConfirmReset(true)}>
            <RotateCcw size={18} aria-hidden="true" />
          </IconButton>
        </div>
        <div className={cx('relative select-none lg:h-auto lg:min-h-0 lg:flex-1', p.benchClassName ?? 'h-[44svh] min-h-[260px]')}>
          <div ref={fit.ref} className="absolute inset-0 touch-none">
            <svg ref={svgRef} viewBox={`0 0 ${fit.vbW} ${fit.vbH}`} className="block h-full w-full" role="group" aria-label={p.apparatusLabel}>
              <g ref={groupRef} transform={`translate(${fit.ox} ${fit.oy})`}>
                {p.bench(ctx)}
                {held?.mode === 'select' && (
                  <rect
                    x={-fit.ox}
                    y={-fit.oy}
                    width={fit.vbW}
                    height={fit.vbH}
                    fill="transparent"
                    onClick={() => {
                      setAnnounce(`${held.label} put down.`);
                      end();
                    }}
                  />
                )}
                {held &&
                  p.targets.map((t) => {
                    const ok = validity[t.id];
                    const hov = hover === t.id;
                    const focusable = held.mode === 'select';
                    return (
                      <g
                        key={t.id}
                        ref={(el) => {
                          if (el) targetEls.current.set(t.id, el);
                          else targetEls.current.delete(t.id);
                        }}
                        role={focusable ? 'button' : undefined}
                        tabIndex={focusable ? (ok ? 0 : -1) : undefined}
                        aria-label={focusable ? `Put ${held.label} on ${t.label}${ok ? '' : ' (not suitable)'}` : undefined}
                        className="vl-target"
                        onClick={(e) => {
                          e.stopPropagation();
                          resolve(held, t.id, centre(e.currentTarget));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            resolve(held, t.id, centre(e.currentTarget));
                          }
                        }}
                        style={{ pointerEvents: focusable ? 'auto' : 'none' }}
                      >
                        <rect
                          x={t.x}
                          y={t.y}
                          width={t.w}
                          height={t.h}
                          rx={8}
                          fill={ok ? 'var(--primary)' : 'transparent'}
                          fillOpacity={ok ? (hov ? 0.18 : 0.07) : 0}
                          stroke={ok ? 'var(--primary)' : hov ? 'var(--warning)' : 'transparent'}
                          strokeWidth={hov ? 2.5 : 1.5}
                          strokeDasharray={hov ? undefined : '6 5'}
                          vectorEffect="non-scaling-stroke"
                        />
                        {(hov || focusable) && ok && (
                          <text x={t.x + t.w / 2} y={t.y - 6} textAnchor="middle" fontSize={fit.fs * 0.85} fontWeight={600} fill="var(--primary)" className="vl-target-label">
                            {t.label}
                          </text>
                        )}
                      </g>
                    );
                  })}
              </g>
            </svg>
          </div>
        </div>
        {/* Messages: under the bench on phones, over its foot on desktop */}
        <div className="pointer-events-none absolute inset-x-2 bottom-2 flex flex-col gap-2 empty:hidden lg:inset-x-3 lg:bottom-3">
          {msg && (
            <p
              key={msg.key}
              className={cx(
                'rounded-sm border border-l-[3px] border-y-line border-r-line bg-surface px-3 py-2 text-sm text-ink',
                msg.tone === 'warning' ? 'border-l-warning' : 'border-l-primary'
              )}
            >
              {msg.text}
            </p>
          )}
          {safety && (
            <p className="flex items-start gap-2 rounded-sm border-l-[3px] border-danger bg-danger-soft px-3 py-2 text-sm text-ink">
              <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-danger" />
              <span>
                <span className="font-semibold">Safety: </span>
                {safety}
              </span>
            </p>
          )}
        </div>
      </section>

      {/* Shelf */}
      <div
        ref={shelfRef}
        className={cx(
          'order-2 border-b border-line bg-ground lg:order-1 lg:sticky lg:top-[7rem] lg:h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:border-b-0 lg:border-r',
          returnable && 'outline-2 -outline-offset-4 outline-dashed outline-primary'
        )}
      >
        <div className="flex items-baseline justify-between gap-2 px-3 pt-2 lg:pt-3">
          <h2 className="text-sm font-semibold text-ink">Shelf</h2>
          {returnable && held?.mode === 'select' ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={(e) => {
                resolve(held!, 'shelf', centre(e.currentTarget));
              }}
            >
              Put back
            </Button>
          ) : (
            <p className="text-xs text-muted">{returnable ? 'Drop here to put back' : 'Drag or tap'}</p>
          )}
        </div>
        <ul className="grid grid-cols-4 gap-1.5 px-3 pb-3 pt-2 sm:grid-cols-7 lg:flex lg:flex-col lg:gap-2">
          {p.shelf.map((it) => {
            const avail = it.available !== false;
            const selected = !!held && held.src.from === 'shelf' && held.src.id === it.id;
            const dragging = selected && held?.mode === 'drag';
            const h = { id: it.id, label: it.name, thumb: it.thumb, hazard: it.hazard, src: { from: 'shelf' as const, id: it.id } };
            return (
              <li key={it.id} className="shrink-0">
                <button
                  type="button"
                  disabled={!avail}
                  aria-pressed={selected}
                  aria-label={`${it.name}${it.detail ? `, ${it.detail}` : ''}${avail ? '' : `, ${it.unavailableLabel ?? 'on the bench'}`}`}
                  onPointerDown={(e) => avail && begin(e, h)}
                  onClick={(e) => avail && select(h, e.currentTarget, e.detail === 0)}
                  className={cx(
                    'flex min-h-11 w-full flex-col items-center gap-1 rounded-md border bg-surface p-1.5 text-center lg:flex-row lg:p-2 lg:text-left',
                    'touch-none [&>svg]:size-10 lg:[&>svg]:size-14',
                    selected ? 'border-primary ring-2 ring-primary' : 'border-line hover:border-line-strong',
                    !avail && 'cursor-not-allowed opacity-50',
                    dragging && 'opacity-40'
                  )}
                  style={{ cursor: avail ? 'grab' : undefined }}
                >
                  {it.thumb}
                  <span className="flex min-w-0 flex-col">
                    <span className="text-xs font-medium leading-tight text-ink lg:text-sm">{it.name}</span>
                    <span className="hidden text-xs leading-tight text-muted lg:inline">{avail ? it.detail : (it.unavailableLabel ?? 'On the bench')}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Panel */}
      <aside className="order-3 flex min-w-0 flex-col gap-6 p-4 sm:p-6">
        {p.panelTop}
        <section aria-labelledby="bench-step" className="flex flex-col gap-3">
          <h2 id="bench-step" className="text-sm font-medium text-muted">
            Current step
            {step.index !== undefined && step.total !== undefined && (
              <>
                {' '}
                · <span className="reading">{Math.min(step.index + 1, step.total)}</span> of <span className="reading">{step.total}</span>
              </>
            )}
            {step.context && <> · {step.context}</>}
          </h2>
          {step.index !== undefined && step.total !== undefined && (
            <ol className="flex gap-1" aria-hidden="true">
              {Array.from({ length: step.total }, (_, i) => (
                <li key={i} className={cx('h-1 flex-1 rounded-sm', i < step.index! ? 'bg-primary' : i === step.index ? 'bg-accent' : 'bg-sunken')} />
              ))}
            </ol>
          )}
          <div className="border-l-[3px] border-accent pl-3">
            <p className="text-lg font-medium leading-snug text-ink">{step.title}</p>
            {step.hint && <p className="mt-1 text-sm text-muted">{step.hint}</p>}
          </div>
        </section>

        <div className="flex flex-col gap-3">
          {p.readout}
          <Button variant="accent" size="lg" onClick={p.main.onClick} disabled={p.main.disabled} fullWidth icon={p.main.icon}>
            {p.main.label}
          </Button>
          {reason && <p className="text-sm text-muted">{reason}</p>}
          {p.controls && <div className="mt-1 border-t border-line pt-4">{p.controls}</div>}
        </div>

        {p.extra}
        {p.table}
        {p.chart && <div className="border-t border-line pt-4">{p.chart}</div>}
      </aside>

      {/* Held item following the pointer, and the snap / return flight */}
      {held?.mode === 'drag' && pointer && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed left-0 top-0 z-50"
          style={{
            transform: `translate(${pointer.x - 36}px, ${pointer.y - 44}px) ${reduced ? '' : 'rotate(-4deg) scale(1.08)'}`,
            transition: reduced ? undefined : 'transform 60ms linear',
          }}
        >
          <div className="rounded-md border border-line-strong bg-surface/90 p-2 shadow-[0_8px_18px_rgba(0,0,0,0.18)]">
            <div className="size-14">{held.thumb}</div>
          </div>
        </div>
      )}
      {fly && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed left-0 top-0 z-50"
          style={{
            transform: `translate(${fly.x - 36}px, ${fly.y - 44}px) scale(${fly.moving && fly.fade ? 0.6 : 1})`,
            opacity: fly.moving && fly.fade ? 0 : 1,
            transition: fly.moving ? 'transform 220ms ease-out, opacity 220ms ease-out' : undefined,
          }}
        >
          <div className="rounded-md border border-line-strong bg-surface/90 p-2">
            <div className="size-14">{fly.thumb}</div>
          </div>
        </div>
      )}
      <p className="sr-only" aria-live="assertive">
        {announce}
      </p>

      <Dialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="Reset the lab?"
        description={p.resetDescription ?? 'This clears the bench and every reading in the table.'}
        size="sm"
        actions={
          <>
            <Button onClick={() => setConfirmReset(false)}>Keep working</Button>
            <Button
              variant="danger"
              onClick={() => {
                p.onReset();
                setMsg(null);
                setSafety(null);
                end();
                setConfirmReset(false);
              }}
            >
              Reset
            </Button>
          </>
        }
      />
    </div>
  );
};

/** Pick the first unfinished step from a list. */
export function stepFrom(steps: { title: string; hint: string; done: boolean }[], context?: string): BenchStep {
  const i = steps.findIndex((s) => !s.done);
  const idx = i === -1 ? steps.length : i;
  const s = steps[Math.min(idx, steps.length - 1)];
  return { title: s.title, hint: s.hint, index: idx, total: steps.length, context };
}
