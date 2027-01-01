// Shape of the lotus shell. Pure math, shared by geometry and colliders.
import { clamp, cross, D2R, lerp, lerp3, norm, polar, smooth, sub, TAU, type P2, type V3 } from './vec';

export const DISH_Y = 26.6; // walkway around the oculus
export const RING_R = 11.2;
export const OCULUS_R = 3.5;
export const BELLY_Y = 11.8;
export const BELLY_ROOT = 8.5;

type Arc = [number, number, number];
export interface Spec {
  /** compass bearing (deg), radius and height of the skylight centre */
  b: number; r: number; h: number;
  hw: number; depth: number;
  /** tilt of the skylight normal from vertical, outward positive (deg) */
  tilt: number;
  /** belly and roof arcs: [start distance, end anomaly deg, exponent] */
  ab: Arc; at: Arc;
}
const S = (b: number, r: number, h: number, depth: number, tilt: number, ab: Arc, at: Arc, hw = 6.5): Spec => ({ b, r, h, hw, depth, tilt, ab, at });

/** Clockwise from NNE. Tips fitted to OSM and eight photographs. */
export const SPECS: Spec[] = [
  S(19, 40.6, 60, 3.5, 0, [0, 91, 2.2], [12, 82, 2]),
  S(56, 44.5, 54.2, 3.5, -2, [-2, 89, 2.2], [9, 80, 2]),
  S(92, 48.2, 48.3, 3.6, 6, [-4, 84, 2.1], [6, 72, 2]),
  S(127, 49.5, 43.3, 3.9, 22, [-4, 80, 2.1], [6, 66, 2]),
  S(162.5, 45.4, 37.2, 4.4, 38, [-2, 76, 2.1], [6, 60, 2]),
  S(200, 29.8, 33.8, 4.3, 58, [6, 78, 2.5], [10, 64, 2], 6.1),
  S(236, 29.3, 33.6, 4.3, 58, [6, 78, 2.5], [10, 64, 2], 6.2),
  S(272.5, 30, 33, 4.3, 58, [5, 76, 2.5], [10, 62, 2], 6.2),
  S(308, 31.8, 32.3, 4.2, 56, [4, 74, 2.5], [10, 60, 2], 6.2),
  S(341.5, 33, 32.3, 4.2, 54, [4, 72, 2.5], [10, 58, 2], 6.1),
];

/** Target belly height where petals j-1 and j part. */
export const CROTCH_Y = [23, 27.5, 26.5, 25.5, 24, 22, 22.3, 22.3, 21.8, 21.8];
/** How much further in the roof parts than the belly. */
const CROTCH_INSET = [1.5, 2, 2.5, 3, 3, 2.5, 2.5, 2.5, 2.5, 2.5];

const N = 120;
export class Curve {
  m = new Float64Array(N + 1); y = new Float64Array(N + 1); end = N; length = 0;
  constructor([a0, deg, n]: Arc, y0: number, tip: P2) {
    const e = 2 / n, phi = deg * D2R, lead = 12, M = 400;
    const sx = (t: number) => Math.pow(Math.sin(t), e), sy = (t: number) => { const c = Math.cos(t); return c < 0 ? -Math.pow(-c, e) : Math.pow(c, e); };
    const A = (tip[0] - a0) / sx(phi), C = (tip[1] - y0) / (1 - sy(phi));
    const raw: P2[] = [[a0 - lead, y0]], acc = [0, lead];
    raw.push([a0, y0]);
    for (let i = 1; i <= M; i++) {
      const t = (phi * i) / M, p: P2 = [a0 + A * sx(t), y0 + C * (1 - sy(t))], q = raw[i];
      raw.push(p); acc.push(acc[i] + Math.hypot(p[0] - q[0], p[1] - q[1]));
    }
    this.length = acc[M + 1];
    let k = 0;
    for (let i = 0; i <= N; i++) {
      const s = (i / N) * this.length;
      while (k < M && acc[k + 1] < s) k++;
      const t = clamp((s - acc[k]) / (acc[k + 1] - acc[k] || 1));
      this.m[i] = lerp(raw[k][0], raw[k + 1][0], t); this.y[i] = lerp(raw[k][1], raw[k + 1][1], t);
      if (i && this.end === N && this.m[i] - this.m[i - 1] < (0.08 * this.length) / N) this.end = i - 1;
    }
  }
  at(a: Float64Array, q: number) { const f = clamp(q) * N, i = Math.min(Math.floor(f), N - 1); return a[i] + (a[i + 1] - a[i]) * (f - i); }
  qAt(m: number) {
    let lo = 0, hi = this.end;
    if (m <= this.m[0]) return 0;
    if (m >= this.m[hi]) return hi / N;
    while (hi - lo > 1) { const d = (lo + hi) >> 1; if (this.m[d] <= m) lo = d; else hi = d; }
    return (lo + clamp((m - this.m[lo]) / (this.m[hi] - this.m[lo] || 1))) / N;
  }
}

const bow = (c: number) => (c * c) / (1 + (c * c) / 600);

/** A finger. Faces are arcs swept along the axis and bowed across it, approximating spheroid slices. */
export class Petal {
  readonly B: number; readonly sn: number; readonly cs: number;
  readonly inner: P2; readonly outer: P2; readonly bot: Curve; readonly top: Curve;
  constructor(readonly i: number, readonly s: Spec) {
    this.B = s.b * D2R; this.sn = Math.sin(this.B); this.cs = Math.cos(this.B);
    const t = s.tilt * D2R, ca = (Math.cos(t) * s.depth) / 2, cy = (-Math.sin(t) * s.depth) / 2;
    this.inner = [s.r - ca, s.h - cy]; this.outer = [s.r + ca, s.h + cy];
    this.bot = new Curve(s.ab, BELLY_Y, this.outer);
    this.top = new Curve(s.at, DISH_Y, this.inner);
  }
  curve(top: boolean) { return top ? this.top : this.bot; }
  world(a: number, c: number, y: number): V3 { return [a * this.sn + c * this.cs, y, -a * this.cs + c * this.sn]; }
  toA(x: number, z: number) { return x * this.sn - z * this.cs; }
  toC(x: number, z: number) { return x * this.cs + z * this.sn; }
  axis(k = 1): V3 { return [this.sn * k, 0, -this.cs * k]; }
  side(k = 1): V3 { return [this.cs * k, 0, this.sn * k]; }
  /** Point on a face: q runs root to tip, c across. */
  at(top: boolean, q: number, c: number): V3 {
    const C = this.curve(top), m = C.at(C.m, q), y = C.at(C.y, q), k = bow(c);
    return top ? this.world(m - 0.006 * k, c, y + 0.004 * k * smooth(11, 24, m)) : this.world(m - 0.018 * k, c, y + 0.016 * k * smooth(6, 20, m));
  }
  qAt(top: boolean, x: number, z: number) {
    const c = this.toC(x, z);
    return Math.min(0.95, this.curve(top).qAt(this.toA(x, z) + (top ? 0.006 : 0.018) * bow(c)));
  }
  yAt(top: boolean, x: number, z: number) { return this.at(top, this.qAt(top, x, z), this.toC(x, z))[1]; }
}
export const PETALS = SPECS.map((s, i) => new Petal(i, s));

const angDiff = (a: number, b: number) => ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
export function crotchBearing(j: number) {
  const a = PETALS[(j + 9) % 10].B; return a + angDiff(a, PETALS[j % 10].B) / 2;
}
/** Radius at which petals j-1 and j part. */
export const CROTCH = PETALS.map((B, j) => {
  const A = PETALS[(j + 9) % 10], b = crotchBearing(j), k = 1 / Math.cos(17 * D2R);
  let lo = 18, hi = Math.min(A.inner[0], B.inner[0]) * k - 2.2;
  for (let n = 0; n < 18; n++) {
    const r = (lo + hi) / 2, w = polar(b, r);
    if (A.yAt(false, w[0], w[2]) + B.yAt(false, w[0], w[2]) < 2 * CROTCH_Y[j]) lo = r; else hi = r;
  }
  return lo;
});

/** Plan of joint j between petals j-1 and j. Roof joints leave the hub tangentially; belly joints twist back. */
export function joint(j: number, t: number, top: boolean): V3 {
  const rc = CROTCH[j % 10] - (top ? CROTCH_INSET[j % 10] : 0), r = lerp(top ? RING_R : BELLY_ROOT, rc, t), T = top ? 10.6 : 8, k = top ? 1 : -0.55;
  return polar(crotchBearing(j % 10) + k * (Math.acos(T / r) - Math.acos(T / rc)), r);
}

/** Height correction that limits how far neighbouring petals step apart along their joint. */
function relief(p: Petal, j: number, t: number, top: boolean) {
  const w = joint(j, t, top), o = PETALS[(j === p.i ? p.i + 9 : p.i + 1) % 10];
  const d = p.yAt(top, w[0], w[2]) - o.yAt(top, w[0], w[2]), max = (top ? 1.6 : j === 5 ? 3.2 : j % 10 > 5 ? 2.4 : 1.8) + 0.01;
  const bias = (j % 10 === 0 ? -0.35 : top ? (j % 10 > 5 ? 0.8 : 0.4) : j % 10 > 5 ? -1.0 : -0.3) * smooth(0, 0.35, t);
  return (max * Math.tanh(d / max) + (j === p.i ? -bias : bias) - d) / 2;
}

export interface Shell { p: Petal; top: V3[][]; bot: V3[][]; nc: number; n: number; w: number }

function face(p: Petal, top: boolean, nc: number, nf: number, w: number): V3[][] {
  const out: V3[][] = [];
  let ql = 0, qr = 0, cl = 0, cr = 0, dl = 0, dr = 0;
  for (let k = 0; k <= nc; k++) {
    const t = k / nc, A = joint(p.i, t, top), B = joint(p.i + 1, t, top);
    ql = p.qAt(top, A[0], A[2]); cl = p.toC(A[0], A[2]); qr = p.qAt(top, B[0], B[2]); cr = p.toC(B[0], B[2]);
    dl = relief(p, p.i, t, top); dr = relief(p, p.i + 1, t, top);
    const ba = Math.atan2(A[0], -A[2]), d = angDiff(ba, Math.atan2(B[0], -B[2]));
    const ra = Math.hypot(A[0], A[2]), rb = Math.hypot(B[0], B[2]), arc = 1 - smooth(0.2, 1, t), row: V3[] = [];
    for (let j = 0; j <= w; j++) {
      const s = j / w, base = p.at(top, lerp(ql, qr, s), lerp(cl, cr, s));
      let v = base;
      if (arc > 0) { const P = polar(ba + d * s, lerp(ra, rb, s)); const x = lerp(v[0], P[0], arc), z = lerp(v[2], P[2], arc); v = [x, p.yAt(top, x, z), z]; }
      v[1] += lerp(dl, dr, s * s * (3 - 2 * s));
      row.push(v);
    }
    out.push(row);
  }
  for (let k = 1; k <= nf; k++) {
    const u = k / nf, e = Math.pow(u, top ? 1 : p.i < 5 ? 1.2 : 1.1), fade = (1 - u) * (1 - u), row: V3[] = [];
    const L = lerp(cl, -p.s.hw, e), R = lerp(cr, p.s.hw, e);
    for (let j = 0; j <= w; j++) {
      const s = j / w, v = p.at(top, lerp(lerp(ql, 1, u), lerp(qr, 1, u), s), lerp(L, R, s));
      v[1] += fade * lerp(dl, dr, s * s * (3 - 2 * s));
      row.push(v);
    }
    out.push(row);
  }
  return out;
}
export const shell = (p: Petal, nc: number, nf: number, w: number): Shell => ({ p, top: face(p, true, nc, nf, w), bot: face(p, false, nc, nf, w), nc, n: nc + nf, w });

/** Point on a grid at fractional indices i (along) and j (across). */
export function sample(G: V3[][], fi: number, fj: number): V3 {
  const i = clamp(Math.floor(fi), 0, G.length - 2), j = clamp(Math.floor(fj), 0, G[0].length - 2), u = fi - i, v = fj - j;
  return lerp3(lerp3(G[i][j], G[i + 1][j], u), lerp3(G[i][j + 1], G[i + 1][j + 1], u), v);
}
export function sampleN(G: V3[][], fi: number, fj: number): V3 {
  const i = clamp(fi, 0.5, G.length - 1.5), j = clamp(fj, 0.5, G[0].length - 1.5);
  return norm(cross(sub(sample(G, i + 0.5, j), sample(G, i - 0.5, j)), sub(sample(G, i, j + 0.5), sample(G, i, j - 0.5))));
}
