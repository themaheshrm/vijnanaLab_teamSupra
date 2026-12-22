import React, { useEffect, useId, useRef, useState } from 'react';
import type { CurvePoint } from './useTitration';

interface PhChartProps {
  points: CurvePoint[];
  trial: number | null;
}

const M = { top: 16, right: 16, bottom: 40, left: 44 };

/**
 * pH of the flask against NaOH added, for the current trial.
 * Calculated from the amounts mixed: this method uses an indicator, not a pH meter,
 * so the figure is labelled "Simulated".
 */
export const PhChart: React.FC<PhChartProps> = ({ points, trial }) => {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(480);
  const [hover, setHover] = useState<number | null>(null);
  const uid = useId().replace(/:/g, '');
  const h = 220;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const maxV = points.length ? points[points.length - 1].v : 0;
  // The x-axis grows with the titre and never hints at where the endpoint is.
  const xMax = Math.max(25, Math.ceil((maxV + 2) / 5) * 5);
  const iw = Math.max(10, w - M.left - M.right);
  const ih = h - M.top - M.bottom;
  const x = (v: number) => M.left + (v / xMax) * iw;
  const y = (ph: number) => M.top + (1 - ph / 14) * ih;

  const d = points.map((p, i) => `${i ? 'L' : 'M'} ${x(p.v).toFixed(1)} ${y(p.pH).toFixed(1)}`).join(' ');
  const xTicks = Array.from({ length: xMax / 5 + 1 }, (_, i) => i * 5);
  const yTicks = [0, 2, 4, 6, 7, 8, 10, 12, 14];
  const yLabels = new Set([0, 2, 4, 6, 8, 10, 12, 14]);

  const nearest = (clientX: number) => {
    const el = wrap.current;
    if (!el || !points.length) return null;
    const rect = el.getBoundingClientRect();
    const v = ((clientX - rect.left - M.left) / iw) * xMax;
    let best = 0;
    for (let i = 1; i < points.length; i++) if (Math.abs(points[i].v - v) < Math.abs(points[best].v - v)) best = i;
    return best;
  };

  const hp = hover !== null ? points[hover] : null;
  const last = points[points.length - 1];

  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-sm font-medium text-ink">
          pH of the flask{trial ? `, trial ${trial}` : ''}
        </span>
        <span className="rounded-sm border border-line-strong px-1.5 text-xs text-muted">Simulated, not measured</span>
      </figcaption>
      <div
        ref={wrap}
        className="relative w-full"
        tabIndex={points.length ? 0 : -1}
        aria-describedby={`${uid}-sum`}
        onPointerMove={(e) => setHover(nearest(e.clientX))}
        onPointerLeave={() => setHover(null)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (!points.length) return;
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault();
            const cur = hover ?? points.length - 1;
            setHover(Math.max(0, Math.min(points.length - 1, cur + (e.key === 'ArrowRight' ? 1 : -1))));
          }
        }}
      >
        <svg width={w} height={h} role="img" aria-labelledby={`${uid}-sum`} className="block overflow-visible">
          {/* Indicator range */}
          <rect x={M.left} y={y(10)} width={iw} height={y(8.2) - y(10)} fill="var(--accent-soft)" />
          <text x={M.left + iw - 4} y={y(10) - 4} textAnchor="end" fontSize={11} fill="var(--muted)">
            Phenolphthalein turns pink, pH 8.2 to 10
          </text>
          {/* Grid */}
          {yTicks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={M.left + iw} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={t === 7 ? 1 : 0.6} strokeDasharray={t === 7 ? '4 3' : undefined} />
              {yLabels.has(t) && (
                <text x={M.left - 8} y={y(t)} textAnchor="end" dominantBaseline="middle" fontSize={11} className="reading" fill="var(--muted)">
                  {t}
                </text>
              )}
            </g>
          ))}
          {xTicks.map((t) => (
            <text key={t} x={x(t)} y={M.top + ih + 16} textAnchor="middle" fontSize={11} className="reading" fill="var(--muted)">
              {t}
            </text>
          ))}
          <line x1={M.left} x2={M.left + iw} y1={M.top + ih} y2={M.top + ih} stroke="var(--line-strong)" />
          <text x={M.left + iw / 2} y={h - 4} textAnchor="middle" fontSize={11} fill="var(--muted)">
            NaOH added (mL)
          </text>
          <text x={12} y={M.top + ih / 2} textAnchor="middle" fontSize={11} fill="var(--muted)" transform={`rotate(-90 12 ${M.top + ih / 2})`}>
            pH
          </text>

          {points.length > 1 && <path d={d} fill="none" stroke="var(--ink)" strokeWidth={2} strokeLinejoin="round" />}
          {last && <circle cx={x(last.v)} cy={y(last.pH)} r={4} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />}

          {hp && (
            <g pointerEvents="none">
              <line x1={x(hp.v)} x2={x(hp.v)} y1={M.top} y2={M.top + ih} stroke="var(--line-strong)" />
              <circle cx={x(hp.v)} cy={y(hp.pH)} r={4} fill="var(--surface)" stroke="var(--ink)" strokeWidth={2} />
            </g>
          )}
        </svg>
        {hp && (
          <div
            className="pointer-events-none absolute top-1 rounded-sm border border-line-strong bg-surface px-2 py-1 text-xs text-ink"
            style={{ left: Math.min(Math.max(x(hp.v) + 8, 0), w - 130) }}
          >
            <span className="reading">{hp.v.toFixed(2)} mL</span> · <span className="reading">pH {hp.pH.toFixed(2)}</span>
          </div>
        )}
        {points.length <= 1 && (
          <p className="pointer-events-none absolute inset-x-0 top-1/3 text-center text-sm text-muted">
            The curve appears as you add NaOH.
          </p>
        )}
      </div>
      <p id={`${uid}-sum`} className="sr-only">
        {last
          ? `Simulated pH after ${last.v.toFixed(2)} mL of NaOH: ${last.pH.toFixed(2)}. Use left and right arrow keys to read earlier points.`
          : 'No NaOH added yet.'}
      </p>
    </figure>
  );
};
