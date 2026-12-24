/**
 * The landing page's drop: where it is for a given scroll position. Pure, no DOM.
 *
 * A station is a point the drop lands on (the burette tip, the key's plug hole, the vernier zero),
 * inside a figure whose top and bottom edges are known. Between stations the drop leaves the figure
 * through its bottom edge, runs along a gutter that holds no text, and enters the next figure through
 * its top edge. All coordinates are in one frame (the page wrapper), in CSS pixels.
 */

export interface Pt {
  x: number;
  y: number;
}

export interface Station {
  port: Pt;
  /** Top and bottom edges of the figure that holds the port. */
  top: number;
  bottom: number;
}

export interface Track {
  pts: Pt[];
  /** Path length from the start to each point. */
  cum: number[];
  /** Path length at each station. */
  stops: number[];
  /**
   * Stretches where the drop is out of sight: from each station after the first to the point where
   * it leaves that figure. It passes through the apparatus unseen instead of resting on its scales.
   */
  hidden: [number, number][];
}

/** Clearance between the path and a figure edge, so it runs in the gap and not over text. */
export const EDGE_GAP = 10;

/**
 * The path through every station. `gutterX` is the x of a text-free column (the page margin on
 * phones); null routes straight down at the next station's x (desktop, where all figures share
 * the right-hand column).
 */
export function buildTrack(st: Station[], gutterX: number | null): Track {
  const pts: Pt[] = [];
  const stopIdx: number[] = [];
  const push = (p: Pt) => {
    const last = pts[pts.length - 1];
    if (!last || Math.abs(last.x - p.x) > 0.01 || Math.abs(last.y - p.y) > 0.01) pts.push(p);
  };
  st.forEach((s, i) => {
    if (i > 0) {
      const a = st[i - 1];
      const gx = gutterX ?? s.port.x;
      const out = a.bottom + EDGE_GAP;
      const into = s.top - EDGE_GAP;
      push({ x: a.port.x, y: out });
      push({ x: gx, y: out });
      push({ x: gx, y: into });
      push({ x: s.port.x, y: into });
    }
    push(s.port);
    stopIdx.push(pts.length - 1);
  });
  const cum = [0];
  for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y));
  const hidden: [number, number][] = [];
  for (let i = 1; i < stopIdx.length - 1; i++) hidden.push([cum[stopIdx[i]], cum[Math.min(stopIdx[i] + 1, cum.length - 1)]]);
  return { pts, cum, stops: stopIdx.map((k) => cum[k]), hidden };
}

/** The point a given distance along the path. */
export function pointAt(t: Track, len: number): Pt {
  const { pts, cum } = t;
  if (pts.length === 0) return { x: 0, y: 0 };
  if (len <= 0) return pts[0];
  const total = cum[cum.length - 1];
  if (len >= total) return pts[pts.length - 1];
  let k = 1;
  while (cum[k] < len) k++;
  const f = (len - cum[k - 1]) / (cum[k] - cum[k - 1] || 1);
  return { x: pts[k - 1].x + (pts[k].x - pts[k - 1].x) * f, y: pts[k - 1].y + (pts[k].y - pts[k - 1].y) * f };
}

export interface Schedule {
  /** Scroll position at which the drop lands on each station. */
  arrive: number[];
  /** Scroll position at which it leaves each station. */
  leave: number[];
}

/**
 * When the drop is at each station. It lands on a station when the station reaches `line` px from
 * the top of the viewport, waits there for `dwell` px of scrolling, then moves on. The first station
 * is the start: the drop leaves it after `dwell` px of scrolling from the top of the page (or later,
 * if the start is below the line at load).
 */
export function schedule(st: Station[], pageTop: number, line: number, dwell: number): Schedule {
  const arrive: number[] = [];
  const leave: number[] = [];
  st.forEach((s, i) => {
    let a = pageTop + s.port.y - line;
    if (i === 0) a = Math.max(0, a);
    else a = Math.max(a, leave[i - 1] + 1);
    arrive.push(a);
    leave.push(a + dwell);
  });
  return { arrive, leave };
}

/** Distance along the path for a scroll position. Scrolling back runs the drop backwards. */
export function lengthAt(t: Track, s: Schedule, scroll: number): number {
  const n = t.stops.length;
  if (n === 0) return 0;
  for (let i = 0; i < n; i++) {
    if (scroll < s.arrive[i]) {
      if (i === 0) return 0;
      const f = (scroll - s.leave[i - 1]) / (s.arrive[i] - s.leave[i - 1]);
      return t.stops[i - 1] + Math.max(0, Math.min(1, f)) * (t.stops[i] - t.stops[i - 1]);
    }
    if (scroll <= s.leave[i]) return t.stops[i];
  }
  return t.stops[n - 1];
}

/** How many stations the drop has landed on so far (the first, the burette, counts once it starts). */
export function reached(s: Schedule, scroll: number): number {
  if (s.arrive.length === 0) return 0;
  let n = 1; // the burette is where it starts
  for (let i = 1; i < s.arrive.length; i++) if (scroll >= s.arrive[i]) n++;
  return n;
}

/**
 * Size and opacity of the drop: it shrinks into a station as it lands and grows out of it as it
 * leaves, so it never sits on top of the apparatus it has just worked.
 */
export function dropLook(t: Track, len: number, absorb = 28): { scale: number; opacity: number } {
  for (const [a, b] of t.hidden) if (len > a && len < b) return { scale: 0.3, opacity: 0 };
  let d = Infinity;
  for (const s of t.stops) d = Math.min(d, Math.abs(len - s));
  // It grows back as it comes out of the bottom of a figure.
  for (const [, b] of t.hidden) if (len >= b) d = Math.min(d, len - b);
  const f = Math.max(0, Math.min(1, d / absorb));
  return { scale: 0.3 + 0.7 * f, opacity: f };
}
