import React, { useEffect, useRef, useState } from 'react';
import { buildTrack, dropLook, lengthAt, pointAt, reached, schedule } from './dropTrack';
import type { Schedule, Station, Track } from './dropTrack';

/*
 * The pink drop. It leaves the hero burette and runs down the page with the scroll, forwards and
 * backwards, landing on each station in turn. It lives in a layer above the apparatus but below all
 * text and controls, and it never takes pointer events.
 */

export interface StationRefs {
  port: React.RefObject<Element | null>;
  figure: React.RefObject<Element | null>;
}

/** Where the drop lands, as a fraction of the viewport height from the top. */
const LINE = 0.55;
/** Scroll distance the drop waits on each station. */
const DWELL = 140;

/**
 * Drives the drop element from the scroll position and returns how many stations it has reached.
 * Reads layout only on resize; on scroll it only writes a transform.
 */
export function useDrop(wrap: React.RefObject<HTMLElement | null>, drop: React.RefObject<HTMLElement | null>, stations: StationRefs[], enabled: boolean) {
  const [count, setCount] = useState(enabled ? 1 : stations.length);
  const geo = useRef<{ track: Track; sched: Schedule } | null>(null);
  const countRef = useRef(count);

  useEffect(() => {
    if (!enabled) {
      setCount(stations.length);
      return;
    }
    const el = wrap.current;
    if (!el) return;
    let raf = 0;

    const measure = () => {
      const box = el.getBoundingClientRect();
      const st: Station[] = [];
      for (const s of stations) {
        const p = s.port.current?.getBoundingClientRect();
        const f = s.figure.current?.getBoundingClientRect();
        if (!p || !f) return;
        st.push({ port: { x: p.left + p.width / 2 - box.left, y: p.top + p.height / 2 - box.top }, top: f.top - box.top, bottom: f.bottom - box.top });
      }
      const phone = window.innerWidth < 1024;
      geo.current = {
        track: buildTrack(st, phone ? 8 : null),
        sched: schedule(st, box.top + window.scrollY, window.innerHeight * LINE, DWELL),
      };
    };

    const paint = () => {
      raf = 0;
      const g = geo.current;
      const d = drop.current;
      if (!g || !d) return;
      const y = window.scrollY;
      const len = lengthAt(g.track, g.sched, y);
      const p = pointAt(g.track, len);
      const look = dropLook(g.track, len);
      d.style.transform = `translate3d(${p.x - 6}px, ${p.y - 16}px, 0) scale(${look.scale})`;
      d.style.opacity = String(look.opacity);
      const n = reached(g.sched, y);
      if (n !== countRef.current) {
        countRef.current = n;
        setCount(n);
      }
    };
    const request = () => {
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const remeasure = () => {
      measure();
      request();
    };

    remeasure();
    const ro = new ResizeObserver(remeasure);
    ro.observe(el);
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', remeasure);
    document.fonts?.ready.then(remeasure).catch(() => undefined);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('scroll', request);
      window.removeEventListener('resize', remeasure);
    };
    // The station refs are stable objects; their elements are read on every measure.
  }, [enabled, wrap, drop]);

  return count;
}

/** The drop itself: 12 × 16 px, its point at the bottom so it lands on what it touches. */
export const DropLayer = React.forwardRef<HTMLDivElement>(function DropLayer(_, ref) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      <div ref={ref} className="absolute left-0 top-0 h-4 w-3 will-change-transform" style={{ opacity: 0, transformOrigin: '50% 100%' }}>
        <svg viewBox="0 0 12 16" className="block h-full w-full">
          <path d="M 6 0.5 C 6 0.5 11.5 7.2 11.5 10.4 A 5.5 5.5 0 0 1 0.5 10.4 C 0.5 7.2 6 0.5 6 0.5 Z" fill="var(--phenol)" stroke="var(--surface)" strokeWidth={1} />
        </svg>
      </div>
    </div>
  );
});
