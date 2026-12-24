import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, dropLook, EDGE_GAP, lengthAt, pointAt, reached, schedule } from './dropTrack.ts';
import type { Station } from './dropTrack.ts';

const ST: Station[] = [
  { port: { x: 900, y: 500 }, top: 100, bottom: 800 },
  { port: { x: 800, y: 1200 }, top: 1100, bottom: 1500 },
  { port: { x: 760, y: 1900 }, top: 1800, bottom: 2100 },
];

test('Desktop path leaves each figure below it and enters the next from above', () => {
  const t = buildTrack(ST, null);
  assert.deepEqual(t.pts[0], ST[0].port);
  assert.deepEqual(t.pts[1], { x: 900, y: 800 + EDGE_GAP });
  assert.deepEqual(t.pts[2], { x: 800, y: 800 + EDGE_GAP });
  assert.deepEqual(t.pts[3], { x: 800, y: 1100 - EDGE_GAP });
  assert.deepEqual(t.pts[4], ST[1].port);
  assert.equal(t.stops.length, 3);
  assert.equal(t.stops[0], 0);
});

test('Phone path runs down the margin between figures', () => {
  const t = buildTrack(ST, 8);
  const between = t.pts.filter((p) => p.y > 800 + EDGE_GAP && p.y < 1100 - EDGE_GAP);
  assert.equal(between.length, 0, 'no corner between the two figures except in the margin');
  assert.ok(t.pts.some((p) => p.x === 8 && p.y === 800 + EDGE_GAP));
  assert.ok(t.pts.some((p) => p.x === 8 && p.y === 1100 - EDGE_GAP));
});

test('Scroll maps forwards and backwards to the same point', () => {
  const t = buildTrack(ST, null);
  const s = schedule(ST, 0, 400, 100);
  const mid = (s.leave[0] + s.arrive[1]) / 2;
  const a = pointAt(t, lengthAt(t, s, mid));
  lengthAt(t, s, s.arrive[2] + 50);
  const b = pointAt(t, lengthAt(t, s, mid));
  assert.deepEqual(a, b);
});

test('The drop waits at a station, then moves on', () => {
  const t = buildTrack(ST, null);
  const s = schedule(ST, 0, 400, 100);
  assert.equal(s.arrive[1], 1200 - 400);
  assert.equal(lengthAt(t, s, s.arrive[1]), t.stops[1]);
  assert.equal(lengthAt(t, s, s.arrive[1] + 99), t.stops[1]);
  assert.ok(lengthAt(t, s, s.leave[1] + 10) > t.stops[1]);
  assert.equal(lengthAt(t, s, 1e6), t.stops[2], 'stops on the last station');
  assert.equal(lengthAt(t, s, 0), 0, 'at the top of the page it is at the burette');
});

test('Stations count as reached exactly when the drop lands', () => {
  const s = schedule(ST, 0, 400, 100);
  assert.equal(reached(s, 0), 1);
  assert.equal(reached(s, s.arrive[1] - 1), 1);
  assert.equal(reached(s, s.arrive[1]), 2);
  assert.equal(reached(s, s.arrive[2]), 3);
});

test('A start below the reading line still starts at scroll 0, and stations never overlap', () => {
  const s = schedule([{ port: { x: 0, y: 600 }, top: 0, bottom: 700 }, { port: { x: 0, y: 650 }, top: 620, bottom: 900 }], 0, 400, 100);
  assert.equal(s.arrive[0], 200);
  assert.ok(s.arrive[1] > s.leave[0], 'the second station comes after the drop leaves the first');
});

test('After landing, the drop passes through the apparatus unseen and reappears below it', () => {
  const t = buildTrack(ST, null);
  assert.equal(t.hidden.length, 1, 'hidden only after the middle station (not the burette, not the last)');
  const [a, b] = t.hidden[0];
  assert.equal(a, t.stops[1]);
  assert.equal(b - a, ST[1].bottom + EDGE_GAP - ST[1].port.y);
  assert.equal(dropLook(t, (a + b) / 2).opacity, 0);
  assert.equal(dropLook(t, b + 100).opacity, 1);
  assert.ok(dropLook(t, t.stops[0] + 100).opacity === 1, 'visible as it falls from the burette');
});

test('The drop is invisible on a station and full size between them', () => {
  const t = buildTrack(ST, null);
  assert.deepEqual(dropLook(t, t.stops[1]), { scale: 0.3, opacity: 0 });
  assert.deepEqual(dropLook(t, (t.stops[0] + t.stops[1]) / 2), { scale: 1, opacity: 1 });
});
