// Plan of The Fullerton Waterboat House (pure data). The OSM trace is coarse, so the outline is regularised
// from street panoramas and seated inside it. (s, e): s runs south-south-east along the west front, e inward.
import { W, frame, type V } from '../plan';

const brg = (153 * Math.PI) / 180;
/** West-front frame: +s southward, +o outward (west). */
export const F = frame(W(49.6, -456.8), [Math.sin(brg), -Math.cos(brg)]);
/** Building coordinates → landmark-local. */
export const P = (s: number, e: number): V => F.at(s, -e);

export const Y = {
  foot: -1.2,
  floor: 0.25,
  balcony: 4.75, slab: 0.32,
  brow: 7.55,
  deck: 8.35, parapet: 9.55,
  crown: 11.9, // top of the lower tower parapet
  top: 12.7, // tower roof
  annexe: 5.0, annexeGlass: 7.0,
} as const;
/** Tower ribbon windows: [sill, head]. */
export const TIERS: readonly [number, number][] = [[2.4, 3.25], [5.8, 6.75], [8.9, 9.85]];

/** A sampled curve in plan. Travel runs left to right seen from outside; +o is outward. */
export class Path {
  readonly pts: V[];
  readonly len: number[];
  readonly nrm: V[];
  readonly L: number;
  constructor(pts: V[], readonly u0 = 0) {
    this.pts = pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1e-4);
    this.len = [0];
    for (let i = 1; i < this.pts.length; i++) this.len.push(this.len[i - 1] + Math.hypot(this.pts[i][0] - this.pts[i - 1][0], this.pts[i][1] - this.pts[i - 1][1]));
    this.L = this.len[this.len.length - 1];
    const n = this.pts.length;
    this.nrm = this.pts.map((_, i) => {
      const a = this.pts[Math.max(0, i - 1)], b = this.pts[Math.min(n - 1, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    });
  }
  private seg(s: number): [number, number] {
    let lo = 0, hi = this.len.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.len[m] <= s) lo = m; else hi = m; }
    return [lo, (s - this.len[lo]) / (this.len[hi] - this.len[lo])];
  }
  n(s: number): V {
    const [i, t] = this.seg(s), k = Math.min(1, Math.max(0, t)), a = this.nrm[i], b = this.nrm[i + 1];
    const x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k, l = Math.hypot(x, z);
    return [x / l, z / l];
  }
  d(s: number): V { const n = this.n(s); return [n[1], -n[0]]; }
  at(s: number, o = 0): V {
    const [i, t] = this.seg(s), a = this.pts[i], b = this.pts[i + 1], n = this.n(s);
    return [a[0] + (b[0] - a[0]) * t + n[0] * o, a[1] + (b[1] - a[1]) * t + n[1] * o];
  }
  p3(s: number, y: number, o = 0): [number, number, number] { const p = this.at(s, o); return [p[0], y, p[1]]; }
  /** Frame on the curve: x along travel, +z outward. */
  frame(s: number, o = 0) { return frame(this.at(s, o), this.d(s)); }
  /** Sample stations between s0 and s1. */
  st(s0: number, s1: number, step: number): number[] {
    if (this.pts.length === 2) return [s0, s1];
    const n = Math.max(1, Math.ceil((s1 - s0) / step - 1e-6));
    return Array.from({ length: n + 1 }, (_, i) => s0 + ((s1 - s0) * i) / n);
  }
  line(s0: number, s1: number, o: number | ((s: number) => number), step = 0.8): V[] {
    const n = Math.max(1, Math.ceil((s1 - s0) / step - 1e-6));
    return Array.from({ length: n + 1 }, (_, i) => { const s = s0 + ((s1 - s0) * i) / n; return this.at(s, typeof o === 'number' ? o : o(s)); });
  }
}

const range = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);
/** Circular arc through a and b bulging `sag` metres outward (negative = concave). */
export function arc(a: V, b: V, sag: number, n = 40, u0 = 0): Path {
  const c = Math.hypot(b[0] - a[0], b[1] - a[1]), d: V = [(b[0] - a[0]) / c, (b[1] - a[1]) / c], o: V = [-d[1], d[0]];
  if (Math.abs(sag) < 1e-3) return new Path([a, b], u0);
  const h = Math.abs(sag), sg = Math.sign(sag), r = (c * c) / 4 / (2 * h) + h / 2, half = Math.asin(c / 2 / r);
  const m: V = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], k = (h - r) * sg;
  const C: V = [m[0] + o[0] * k, m[1] + o[1] * k];
  return new Path(range(n).map((t) => {
    const th = (t * 2 - 1) * half, x = Math.sin(th) * r, y = Math.cos(th) * r * sg;
    return [C[0] + d[0] * x + o[0] * y, C[1] + d[1] * x + o[1] * y] as V;
  }), u0);
}
export const straight = (a: V, b: V, u0 = 0) => new Path([a, b], u0);
/** Catmull-Rom through points. */
export function curve(c: V[], n = 10, u0 = 0): Path {
  const out: V[] = [];
  for (let i = 0; i < c.length - 1; i++) {
    const p0 = c[Math.max(0, i - 1)], p1 = c[i], p2 = c[i + 1], p3 = c[Math.min(c.length - 1, i + 2)];
    for (let j = 0; j < n; j++) {
      const t = j / n, f = (k: 0 | 1) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(c[c.length - 1]);
  return new Path(out, u0);
}

// ---- corners in (s, e) ----
type SE = [number, number];
const mv = (p: SE, d: SE, k: number): SE => [p[0] + d[0] * k, p[1] + d[1] * k];
const Q = (p: SE) => P(p[0], p[1]);
const dirSE = (deg: number): SE => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];

const NW: SE = [0, 0];
const NOSE_R = 2.8, TURN = 74, FACE = 7.4;
const WEST_END: SE = [18.6, 0.1];
export const WEST = arc(Q(NW), Q(WEST_END), -1.3, 48);
const se = (v: V): SE => [v[0] * F.d[0] + v[1] * F.d[1], -(v[0] * F.n[0] + v[1] * F.n[1])];
const IN = se(WEST.d(WEST.L)), IN_DEG = (Math.atan2(IN[1], IN[0]) * 180) / Math.PI;
const INWARD: SE = [-IN[1], IN[0]];
const T0 = mv(WEST_END, INWARD, -0.6);
const C = mv(T0, INWARD, NOSE_R);
const nose = (deg: number, r = NOSE_R): SE => { const d = dirSE(deg); return mv(C, [d[1], -d[0]], r); };
const OUT = dirSE(IN_DEG + TURN);
const T1 = nose(IN_DEG + TURN);
const SE_ = mv(T1, OUT, FACE);
const NE: SE = [-2.8, 10.2];

/** Short return, nose arc, then the flat south face. */
const nosePts = [Q(mv(T0, IN, -0.6)), ...range(24).map((t) => Q(nose(IN_DEG + TURN * t))), Q(SE_)];
export const TOWER = new Path(nosePts, 40);
export const NOSE0 = 0.6, NOSE1 = TOWER.L - FACE;
export const EAST = arc(Q(SE_), Q(NE), 1.6, 56, 70);
export const NORTH = straight(Q(NE), Q(NW), 110);

/** Where the tower mass ends along the east face. */
export const TOWER_E = 9.8;
/** Inner corner of the tower mass. */
export const TOWER_IN = Q(mv(mv(T0, IN, -4.0), INWARD, 4.2));
export const TOWER_BACK = Q(mv(mv(T0, IN, -0.6), INWARD, 1.4));

/** Entrance bay on the ground floor, bowed outward under the balcony. */
export const BAY0 = 5.55, BAY1 = 16.6;
export const BAY = (() => {
  const pts: V[] = [];
  const n = 60;
  for (let i = 0; i <= n; i++) {
    const s = BAY0 + ((BAY1 - BAY0) * i) / n, m = Math.min(s - BAY0, BAY1 - s), r = 1.3;
    const round = m >= r ? 1 : Math.sqrt(Math.max(0, 1 - (1 - m / r) ** 2));
    const bow = 0.75 + 0.45 * Math.sin((Math.PI * i) / n);
    pts.push(WEST.at(s, bow * round - 0.02));
  }
  return new Path(pts, 140);
})();
/** Station on the bay nearest a station on the west front. */
export const onBay = (s: number) => {
  const p = WEST.at(s, 1);
  let best = 0, bd = 1e9;
  BAY.pts.forEach((q, i) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; best = BAY.len[i]; } });
  return best;
};
export const DOOR = onBay(11.0);

/** Glass annexe wrapping the east side. */
export const ANN0 = 3.2, ANN1 = EAST.L - 2.3;
const annDepth = (s: number) => {
  const t = (s - ANN0) / (ANN1 - ANN0);
  return 4.6 + 2.6 * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.04)) ** 0.8;
};
export const ANNEXE = (() => {
  const c: V[] = [EAST.at(ANN0, 0), EAST.at(ANN0, 1.8), EAST.at(ANN0, 3.6), EAST.at(ANN0 + 0.25, 4.8)];
  for (let i = 0; i <= 10; i++) { const s = ANN0 + 1.4 + ((ANN1 - ANN0 - 2.8) * i) / 10; c.push(EAST.at(s, annDepth(s))); }
  c.push(EAST.at(ANN1, 2.6), EAST.at(ANN1, 0));
  return curve(c, 8, 170);
})();

export const BODY: V[] = [...WEST.line(0, WEST.L, 0, 1.5), ...TOWER.line(0, NOSE1, 0, 0.6), ...EAST.line(0, EAST.L, 0, 1.5)];
export const TOWER_RING: V[] = [...TOWER.line(0, NOSE1, 0, 0.6), ...EAST.line(0, TOWER_E, 0, 1.2), TOWER_IN, TOWER_BACK];
export const ANNEXE_RING: V[] = [...ANNEXE.line(0, ANNEXE.L, 0, 1.2), ...EAST.line(ANN0, ANN1, -0.1, 2).reverse()];

/** Cantilevered balcony along the west front, wrapping the nose. */
export const BALCONY = (() => {
  const c: V[] = [WEST.at(5.0, 0.0), WEST.at(5.0, 1.3), WEST.at(5.7, 2.25), WEST.at(7.5, 2.6), WEST.at(11, 2.75), WEST.at(15, 2.6), WEST.at(WEST.L - 0.6, 2.0),
    TOWER.at(NOSE0 + 0.8, 1.25), TOWER.at(NOSE0 + 2.2, 1.15), TOWER.at(NOSE1 - 0.3, 1.1), TOWER.at(NOSE1 + 0.4, 0.9), TOWER.at(NOSE1 + 0.8, 0.4), TOWER.at(NOSE1 + 0.85, -0.05)];
  return curve(c, 8, 210);
})();
export const BALCONY_RING: V[] = [...BALCONY.line(0, BALCONY.L, 0, 0.5), TOWER.at(NOSE0 + 1.5, -0.6), ...WEST.line(5.0, WEST.L, -0.3, 2).reverse()];

export const ROOF_POTS: V[] = [13.2, 16.2].map((s) => WEST.at(s, -1.6));
