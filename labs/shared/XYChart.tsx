import React, { useEffect, useId, useRef, useState } from 'react';

export interface XYPoint {
  x: number;
  y: number;
}

interface Props {
  title: string;
  points: XYPoint[];
  xLabel: string;
  yLabel: string;
  /** Best-fit line y = slope·x + intercept, drawn across the plotted range. */
  fit?: { slope: number; intercept?: number; label?: string } | null;
  xDecimals?: number;
  yDecimals?: number;
  /** Axes start at zero and extend at least this far. */
  minX?: number;
  minY?: number;
  /** Allow negative values (draws axes through zero). */
  signed?: boolean;
  emptyText?: string;
  /** Label for the main series in the legend (shown only with a second series). */
  label?: string;
  /** A second series, drawn as hollow points joined in order of x. */
  series2?: { points: XYPoint[]; label: string } | null;
}

const M = { top: 16, right: 16, bottom: 40, left: 52 };

const niceStep = (span: number) => {
  const raw = span / 5;
  const p = 10 ** Math.floor(Math.log10(raw || 1));
  const n = raw / p;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p;
};

/** One series of recorded points plus an optional fit line. Hover or arrow keys read a point. */
export const XYChart: React.FC<Props> = ({
  title,
  points,
  xLabel,
  yLabel,
  fit,
  xDecimals = 2,
  yDecimals = 2,
  minX = 1,
  minY = 1,
  signed = false,
  emptyText = 'Record two or more readings to see the graph.',
  label,
  series2,
}) => {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(480);
  const [hover, setHover] = useState<number | null>(null);
  const uid = useId().replace(/:/g, '');
  const h = 230;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const all = [...points, ...(series2?.points ?? [])];
  const xs = all.map((p) => p.x);
  const ys = all.map((p) => p.y);
  const x0 = signed ? Math.min(0, ...xs) : 0;
  const y0 = signed ? Math.min(0, ...ys) : 0;
  const xSpan = Math.max(minX, ...xs.map((v) => v - x0)) * 1.1;
  const ySpan = Math.max(minY, ...ys.map((v) => v - y0)) * 1.1;
  const xs_ = niceStep(xSpan);
  const ys_ = niceStep(ySpan);
  const xMin = Math.floor(x0 / xs_) * xs_;
  const yMin = Math.floor(y0 / ys_) * ys_;
  const xMax = xMin + Math.ceil(xSpan / xs_) * xs_;
  const yMax = yMin + Math.ceil(ySpan / ys_) * ys_;
  const iw = Math.max(10, w - M.left - M.right);
  const ih = h - M.top - M.bottom;
  const X = (v: number) => M.left + ((v - xMin) / (xMax - xMin)) * iw;
  const Y = (v: number) => M.top + (1 - (v - yMin) / (yMax - yMin)) * ih;

  const ticks = (min: number, max: number, step: number) => {
    const out: number[] = [];
    for (let v = min; v <= max + step / 2; v += step) out.push(Math.round(v / step) * step);
    return out;
  };
  const dec = (step: number) => Math.max(0, -Math.floor(Math.log10(step)));

  const hp = hover !== null ? points[hover] : null;
  const fitLine = fit && points.length >= 2 ? (x: number) => fit.slope * x + (fit.intercept ?? 0) : null;

  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-sm font-medium text-ink">{title}</span>
        {fit?.label && points.length >= 2 && <span className="reading text-sm text-ink">{fit.label}</span>}
      </figcaption>
      <div
        ref={wrap}
        className="relative w-full"
        tabIndex={points.length ? 0 : -1}
        aria-describedby={`${uid}-sum`}
        onPointerMove={(e) => {
          const r = wrap.current!.getBoundingClientRect();
          const px = e.clientX - r.left;
          const py = e.clientY - r.top;
          let best: number | null = null;
          let bd = 24 * 24;
          points.forEach((p, i) => {
            const d = (X(p.x) - px) ** 2 + (Y(p.y) - py) ** 2;
            if (d < bd) {
              bd = d;
              best = i;
            }
          });
          setHover(best);
        }}
        onPointerLeave={() => setHover(null)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (!points.length || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
          e.preventDefault();
          const cur = hover ?? -1;
          setHover(Math.max(0, Math.min(points.length - 1, cur + (e.key === 'ArrowRight' ? 1 : -1))));
        }}
      >
        <svg width={w} height={h} role="img" aria-labelledby={`${uid}-sum`} className="block overflow-visible">
          {ticks(yMin, yMax, ys_).map((t) => (
            <g key={`y${t}`}>
              <line x1={M.left} x2={M.left + iw} y1={Y(t)} y2={Y(t)} stroke="var(--line)" strokeWidth={t === 0 ? 1.2 : 0.6} />
              <text x={M.left - 8} y={Y(t)} textAnchor="end" dominantBaseline="middle" fontSize={11} className="reading" fill="var(--muted)">
                {t.toFixed(dec(ys_))}
              </text>
            </g>
          ))}
          {ticks(xMin, xMax, xs_).map((t) => (
            <g key={`x${t}`}>
              {signed && t === 0 && <line x1={X(0)} x2={X(0)} y1={M.top} y2={M.top + ih} stroke="var(--line)" strokeWidth={1.2} />}
              <text x={X(t)} y={M.top + ih + 16} textAnchor="middle" fontSize={11} className="reading" fill="var(--muted)">
                {t.toFixed(dec(xs_))}
              </text>
            </g>
          ))}
          <line x1={M.left} x2={M.left + iw} y1={M.top + ih} y2={M.top + ih} stroke="var(--line-strong)" />
          <text x={M.left + iw / 2} y={h - 4} textAnchor="middle" fontSize={11} fill="var(--muted)">
            {xLabel}
          </text>
          <text x={12} y={M.top + ih / 2} textAnchor="middle" fontSize={11} fill="var(--muted)" transform={`rotate(-90 12 ${M.top + ih / 2})`}>
            {yLabel}
          </text>

          {fitLine && (
            <line
              x1={X(xMin)}
              y1={Y(fitLine(xMin))}
              x2={X(xMax)}
              y2={Y(fitLine(xMax))}
              stroke="var(--primary)"
              strokeWidth={2}
              strokeDasharray="6 4"
              clipPath={`url(#${uid}-clip)`}
            />
          )}
          <defs>
            <clipPath id={`${uid}-clip`}>
              <rect x={M.left} y={M.top} width={iw} height={ih} />
            </clipPath>
          </defs>
          {points.map((p, i) => (
            <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={hover === i ? 6 : 4.5} fill="var(--ink)" stroke="var(--surface)" strokeWidth={2} />
          ))}
          {series2 && series2.points.length > 0 && (
            <g>
              <polyline
                points={[...series2.points].sort((a, b) => a.x - b.x).map((p) => `${X(p.x)},${Y(p.y)}`).join(' ')}
                fill="none"
                stroke="var(--subject-physics)"
                strokeWidth={1.5}
                clipPath={`url(#${uid}-clip)`}
              />
              {series2.points.map((p, i) => (
                <rect key={i} x={X(p.x) - 4.5} y={Y(p.y) - 4.5} width={9} height={9} fill="var(--surface)" stroke="var(--subject-physics)" strokeWidth={2} />
              ))}
            </g>
          )}
        </svg>
        {hp && (
          <div
            className="pointer-events-none absolute top-1 rounded-sm border border-line-strong bg-surface px-2 py-1 text-xs text-ink"
            style={{ left: Math.min(Math.max(X(hp.x) + 10, 0), w - 150) }}
          >
            <span className="reading">
              {hp.x.toFixed(xDecimals)}, {hp.y.toFixed(yDecimals)}
            </span>
          </div>
        )}
        {series2 && (
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-full bg-ink" />
              {label ?? 'Series 1'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 border-2 border-physics" />
              {series2.label}
            </span>
          </div>
        )}
        {all.length < 2 && <p className="pointer-events-none absolute inset-x-0 top-1/3 px-8 text-center text-sm text-muted">{emptyText}</p>}
      </div>
      <p id={`${uid}-sum`} className="sr-only">
        {title}. {points.length} points{series2 ? `, and ${series2.points.length} ${series2.label} points` : ''}.
        {fit && points.length >= 2 ? ` ${fit.label ?? ''}` : ''} Use left and right arrow keys to read points.
      </p>
    </figure>
  );
};

/** Least-squares slope of a line through the origin. */
export const slopeThroughOrigin = (pts: XYPoint[]) => {
  const sxy = pts.reduce((a, p) => a + p.x * p.y, 0);
  const sxx = pts.reduce((a, p) => a + p.x * p.x, 0);
  return sxx > 0 ? sxy / sxx : NaN;
};

/** Ordinary least-squares line. */
export const linearFit = (pts: XYPoint[]) => {
  const n = pts.length;
  if (n < 2) return null;
  const mx = pts.reduce((a, p) => a + p.x, 0) / n;
  const my = pts.reduce((a, p) => a + p.y, 0) / n;
  const sxx = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0);
  if (sxx === 0) return null;
  const slope = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / sxx;
  return { slope, intercept: my - slope * mx };
};
