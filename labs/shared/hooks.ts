import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';

/** State saved to localStorage under `vl:<key>`, so readings survive a refresh. */
export function useStoredState<T>(key: string, initial: () => T, isValid?: (v: unknown) => v is T) {
  const storageKey = `vl:${key}`;
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (!isValid || isValid(parsed)) return parsed as T;
      }
    } catch {
      /* corrupt or unavailable storage: start fresh */
    }
    return initial();
  });
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(value));
    } catch {
      /* storage full or blocked: keep working in memory */
    }
  }, [storageKey, value]);
  return [value, setValue] as const;
}

/**
 * Fits a W x H drawing into its frame. The viewBox grows in whichever direction the frame
 * has room, so the bench fills it, and `fs` keeps text at least 12 px on screen.
 */
export function useSvgFit(W: number, H: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: W, h: H });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const ar = box.w / Math.max(box.h, 1);
  const vbW = Math.max(W, H * ar);
  const vbH = Math.max(H, W / ar);
  const scale = Math.min(box.w / vbW, box.h / vbH) || 1;
  return {
    ref,
    vbW,
    vbH,
    ox: (vbW - W) / 2,
    oy: (vbH - H) / 2,
    scale,
    /** Font size in viewBox units that renders at >= 12 px. */
    fs: Math.max(13, 12.5 / scale),
    /** Convert a pointer position to drawing coordinates (before the ox/oy offset). */
    toLocal: (svg: SVGSVGElement | null, clientX: number, clientY: number) => {
      const ctm = svg?.getScreenCTM();
      if (!svg || !ctm) return null;
      const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
      return { x: p.x - (vbW - W) / 2, y: p.y - (vbH - H) / 2 };
    },
  };
}

/** Pointer-drag helper: calls onMove with client coordinates while a pointer is held down. */
export function useDrag(onMove: (clientX: number, clientY: number) => void, enabled = true) {
  const active = useRef(false);
  const cb = useRef(onMove);
  cb.current = onMove;
  const onPointerDown = useCallback(
    (e: ReactPointerEvent) => {
      if (!enabled) return;
      active.current = true;
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
      cb.current(e.clientX, e.clientY);
    },
    [enabled]
  );
  const onPointerMove = useCallback((e: ReactPointerEvent) => {
    if (active.current) cb.current(e.clientX, e.clientY);
  }, []);
  const end = useCallback(() => {
    active.current = false;
  }, []);
  return { onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end };
}

/** Keyboard handler for an SVG slider: arrows step, Shift+arrows step x10, Home/End jump. */
export function sliderKeys(
  value: number,
  set: (v: number) => void,
  { min, max, step, invert = false }: { min: number; max: number; step: number; invert?: boolean }
) {
  return (e: ReactKeyboardEvent) => {
    const s = (e.shiftKey ? step * 10 : step) * (invert ? -1 : 1);
    const map: Record<string, number> = {
      ArrowRight: value + s,
      ArrowUp: value + s,
      ArrowLeft: value - s,
      ArrowDown: value - s,
      PageUp: value + s * 10,
      PageDown: value - s * 10,
      Home: invert ? max : min,
      End: invert ? min : max,
    };
    if (e.key in map) {
      e.preventDefault();
      set(Math.min(max, Math.max(min, map[e.key])));
    }
  };
}

/** Round to n decimals without floating-point noise. */
export const roundTo = (v: number, n: number) => Math.round(v * 10 ** n) / 10 ** n;

export function downloadCsv(filename: string, header: string[], rows: (string | number)[][], footer: string[][] = []) {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = [header, ...rows, ...(footer.length ? [[], ...footer] : [])].map((r) => r.map(esc).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** True while a media query matches, e.g. a narrow phone screen. */
export function useMediaQuery(query: string) {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}
