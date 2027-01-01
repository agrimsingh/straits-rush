// Pure layout of the remodelled east end: the schedule of precast courses, the lobed podium tiers, the stratified
// core behind the colonnade and the corner drum. Shared by geometry, shader, bake and planting.
import { rng } from '../_kit/pure';
import { DECK, GROUND, REAR_X, SITE, UNDER, edge, fillet, type Edge, type P2 } from './plan';

/** West end of the remodelled stretch of podium. */
export const CUT_X = 30;
/** Top of the planted ledge on the drum. */
export const LEDGE = 6.4;

// ---------- courses ----------
export interface Course {
  y0: number; y1: number;
  /** 0 charcoal .. 1 pale grey. */
  tone: number;
  /** 0 neutral .. 1 brown. */
  warm: number;
  /** 0 plain fins, 1 deep fins, 2 paired fins. */
  rib: number;
  /** Projection of this course from its neighbours, in metres. */
  out: number;
}

// [weight of height, tone, warmth, rib, projection]
type C = [number, number, number, number, number];
const PALE = (h: number, o = 0): C => [h, 0.8, 0.3, 0, o];
const LIGHT = (h: number, o = 0): C => [h, 0.66, 0.45, 2, o];
const MID = (h: number, o = 0): C => [h, 0.5, 0.55, 0, o];
const BROWN = (h: number, o = 0): C => [h, 0.4, 1.0, 2, o];
const DUSK = (h: number, o = 0): C => [h, 0.26, 0.8, 1, o];
const DARK = (h: number, o = 0): C => [h, 0.06, 0.2, 1, o];

export const COURSES: Course[] = [];
function span(y0: number, y1: number, list: C[]) {
  const total = list.reduce((a, c) => a + c[0], 0);
  let y = y0;
  list.forEach(([h, tone, warm, rib, out], i) => {
    const top = i === list.length - 1 ? y1 : y + ((y1 - y0) * h) / total;
    COURSES.push({ y0: y, y1: top, tone, warm, rib, out });
    y = top;
  });
}

// Read off street photographs of the drum, from the pavement up.
span(0, LEDGE, [
  MID(0.4, 0), LIGHT(0.35, 0.04), DARK(0.35, 0.0), DUSK(0.3, 0.03),
  PALE(0.35, 0.14), BROWN(0.4, 0.16), LIGHT(0.35, 0.2), DUSK(0.3, 0.16),
  LIGHT(0.35, 0.34), PALE(0.35, 0.38), BROWN(0.3, 0.38), DARK(0.4, 0.3),
  MID(0.3, 0.44), PALE(0.4, 0.5), BROWN(0.4, 0.52), DARK(0.35, 0.46), LIGHT(0.3, 0.62), PALE(0.35, 0.66),
]);
/** Levels of the podium tiers at the east end: [underside, top]. */
export const TIER_Y: [number, number][] = [[UNDER, 18.4], [20.2, 23.2], [24.4, DECK]];
span(LEDGE, 11.2, [
  MID(0.45, -0.5), BROWN(0.4, -0.46), DUSK(0.3, -0.46), BROWN(0.35, -0.38), PALE(0.4, -0.3), LIGHT(0.3, -0.28),
  DARK(0.35, -0.36), MID(0.3, -0.22), PALE(0.4, -0.16), BROWN(0.3, -0.14), DARK(0.3, -0.22), LIGHT(0.35, -0.06), PALE(0.35, 0),
]);
span(11.2, UNDER, [
  DARK(0.35, -0.04), DUSK(0.3, 0.02), LIGHT(0.35, 0.18), PALE(0.35, 0.22), BROWN(0.35, 0.24), DARK(0.35, 0.16),
  MID(0.3, 0.3), PALE(0.4, 0.38), LIGHT(0.3, 0.4), DARK(0.3, 0.34), MID(0.35, 0.46), LIGHT(0.3, 0.5),
]);
{
  const R = rng('pm-courses');
  const body = (y0: number, y1: number, k: number) => {
    const sets: C[][] = [
      [LIGHT(0.3, -0.15), PALE(0.6, 0.0), DARK(0.4, -0.15), MID(0.5, 0.0), LIGHT(0.5, 0.1), DUSK(0.4, -0.05), PALE(0.6, 0.15)],
      [MID(0.3, -0.15), LIGHT(0.6, 0.0), DARK(0.4, -0.15), BROWN(0.45, 0.0), PALE(0.6, 0.12), MID(0.5, 0.15)],
      [DUSK(0.35, -0.12), PALE(0.6, 0.0), MID(0.5, 0.05), LIGHT(0.6, 0.14)],
    ];
    span(y0, y1, sets[k].map(([h, t, w, r, o]): C => [h * (0.9 + R() * 0.2), t, w, r, o]));
  };
  TIER_Y.forEach(([a, c], k) => {
    body(a, c, k);
    if (k < 2) span(c, TIER_Y[k + 1][0], [DUSK(0.4, 0), DARK(0.5, -0.1), DUSK(0.4, 0)]);
  });
}
span(DECK, DECK + 4, [MID(1, 0)]);

export const coursesIn = (y0: number, y1: number) => COURSES.filter((c) => c.y0 >= y0 - 1e-6 && c.y1 <= y1 + 1e-6);

// ---------- outlines ----------
/** A chamfered outline with softened corners, resampled so that long faces carry several vertices. */
export function outline(pts: P2[], r = 0.9, step = 2.5, n = 3): Edge {
  const f = fillet(pts, r, n), out: P2[] = [f[0]];
  for (let i = 1; i < f.length; i++) {
    const a = f[i - 1], c = f[i], l = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (l < 1e-3) continue;
    const k = Math.max(1, Math.ceil(l / step));
    for (let j = 1; j <= k; j++) out.push([a[0] + ((c[0] - a[0]) * j) / k, a[1] + ((c[1] - a[1]) * j) / k]);
  }
  return edge(out, true);
}

/** Offset an outline outward, mitring the corners. */
export function grow(e: Edge, d: number | ((i: number) => number)): Edge {
  const p = e.p.map((q, i): P2 => {
    const k = typeof d === 'number' ? d : d(i);
    const a = e.p[Math.max(0, i - 1)], c = e.p[Math.min(e.p.length - 1, i + 1)];
    const s0 = i > 0 ? [q[0] - a[0], q[1] - a[1]] : [c[0] - q[0], c[1] - q[1]];
    const l = Math.hypot(s0[0], s0[1]) || 1;
    const cos = Math.max(0.7, (s0[1] / l) * e.n[i][0] + (-s0[0] / l) * e.n[i][1]);
    return [q[0] + (e.n[i][0] * k) / cos, q[1] + (e.n[i][1] * k) / cos];
  });
  return { ...e, p };
}

const X1 = SITE.x1, Z0 = SITE.z0, Z1 = SITE.z1;
const end: P2 = [REAR_X, Z1];

/** Outer line of each tier, from the cut round the east end to the rear corner. */
export const TIER_LINES: P2[][] = [
  // Lowest tier: full over the columns, with a chamfered bay on the corner.
  [[CUT_X, -16.4], [39, -16.4], [40.2, -15.6], [47, -15.6], [48.2, -16.8], [58, -16.8], [59, -16.3], [68, -16.3], [69, -17.0], [76.6, -17.0],
    [79.6, -14.0], [79.6, -5.0], [77.8, -3.2], [77.8, 1.0], [79.6, 2.8], [79.6, 13.2], [76.4, Z1], end],
  // Middle tier: set back along the front, flush over the notch in the east face.
  [[CUT_X, -14.8], [40, -14.8], [42, -16.4], [51, -16.4], [53, -14.6], [57, -14.6], [59, -16.5], [68, -16.5], [69, -16.8], [76.4, -16.8],
    [79.2, -14.0], [79.2, -8.6], [78.6, -8.0], [78.6, 4.0], [77.8, 4.8], [77.8, 10.5], [78.8, 11.5], [78.8, 14.0], [76.6, Z1], end],
  // Deck tier: runs along the columns of the east wing and steps back on the east face.
  [[CUT_X, -13.2], [36, -13.2], [38, -15.0], [44, -15.0], [46.4, -12.8], [55, -12.8], [58.6, -16.4], [75.9, -16.4],
    [78.0, -14.3], [78.0, -10.0], [77.2, -9.2], [77.2, 5.0], [77.8, 5.6], [77.8, 13.6], [75.6, Z1], end],
];
/** Recessed walls between the tiers. */
export const GAP_LINES: P2[][] = [
  [[CUT_X, -14.2], [40, -14.2], [42, -15.0], [47, -15.0], [48, -15.6], [51, -15.6], [53, -14.0], [57, -14.0], [59, -15.5], [68.5, -15.5], [69.5, -16.2], [76.1, -16.2],
    [78.6, -13.7], [78.6, -8.4], [78.0, -7.8], [78.0, -5.2], [77.2, -4.4], [77.2, 10.3], [78.2, 11.3], [78.2, 13.4], [75.8, Z1], end],
  [[CUT_X, -12.6], [36, -12.6], [38, -14.4], [44, -14.4], [46.4, -12.2], [55, -12.2], [58.8, -15.8], [75.6, -15.8],
    [77.4, -14.0], [77.4, -10.2], [76.6, -9.4], [76.6, 13.4], [75, Z1], end],
];
/** Layers stepping in under the lowest tier. */
export const UNDER_LINES: P2[][] = [
  [[CUT_X, -14.6], [45, -14.6], [46.5, -13.6], [60, -13.6], [61.5, -14.8], [74.5, -14.8], [77.8, -11.5], [77.8, -5], [76.4, -3.6], [76.4, 4], [77.8, 5.4], [77.8, 13.2], [75.4, Z1], end],
  [[CUT_X, -12.6], [40, -12.6], [41.5, -11.8], [56, -11.8], [58, -13.0], [72, -13.0], [75.4, -9.6], [75.4, 4], [76.2, 4.8], [76.2, 13.6], [74.4, Z1], end],
];
export const UNDER_Y: [number, number][] = [[13.6, UNDER], [12.2, 13.6]];

/** Core behind the colonnade: foot, glazed band and head. */
export const CORE_LINES: { foot: P2[]; body: P2[]; head: P2[] } = {
  foot: [[CUT_X, -8.4], [44, -8.4], [45.5, -9.0], [60, -9.0], [63.8, -5.2], [63.8, 1], [64.6, 1.8], [64.6, 10]],
  body: [[CUT_X, -9.4], [40, -9.4], [41.5, -10.0], [52, -10.0], [53.5, -9.6], [63.5, -9.6], [68.6, -4.5], [68.6, 0.5], [70.4, 2.3], [70.4, 10]],
  head: [[CUT_X, -10.6], [47, -10.6], [48.5, -10.8], [66, -10.8], [71.4, -5.4], [71.4, 1.5], [72.8, 2.9], [72.8, 10]],
};
export const CORE_Y = { foot: 5.2, body: 8.4, glass: 10.2, head: 12.2 };

/** Corner drum at its widest. */
export const DRUM_LINE: P2[] = [[GROUND.x1 + 1, 8.8], [73.8, 8.8], [77.6, 10.4], [79.3, 13.4], [78.0, Z1], end];

export const closeRing = (p: readonly P2[]): P2[] => [...p, [CUT_X, Z1]];

/** How far the outline `line` reaches outward from (x, z) along n. Negative when the point lies outside it. */
export function reach(line: readonly P2[], x: number, z: number, nx: number, nz: number): number {
  const r = closeRing(line);
  let best = Infinity;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], c = r[(i + 1) % r.length];
    const ex = c[0] - a[0], ez = c[1] - a[1], den = nx * ez - nz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const ax = a[0] - x, az = a[1] - z;
    const t = (ax * ez - az * ex) / den, u = (ax * nz - az * nx) / den;
    if (u >= 0 && u <= 1 && Math.abs(t) < Math.abs(best)) best = t;
  }
  if (best === Infinity) return 0;
  return best;
}
