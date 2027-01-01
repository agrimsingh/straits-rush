// Accumulates one merged mesh. uv = (s, h, width, extra) in metres on the face; k = (kind, occlusion, seed, style).
import { BufferAttribute, BufferGeometry } from 'three';
import { triangulate } from '../../../buildings/core/geom';
import { ORIGIN } from './plan';
import type { V2 } from './plan';

export type V3 = [number, number, number];
export const K = {
  white: 0, red: 1, stone: 2, base: 3, lower: 4, upper: 5, arcade: 6, tiles: 7, deck: 8, shaft: 9, drum: 10,
  spire: 11, curtain: 12, steel: 13, awning: 14, louvre: 15, frame: 16, soffit: 17, rail: 18, sign: 19, vault: 20, paving: 21, lobby: 22, flank: 23, neon: 24, ramp: 25, paint: 26, canopy: 27,
} as const;

/** A vertical face frame: s runs left to right seen from outside, d points outward. */
export interface F { o: V2; t: V2; n: V2; len: number }
export const frame = (a: V2, b: V2): F => {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, t: V2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  return { o: a, t, n: [-t[1], t[0]], len };
};
export const P = (f: F, s: number, h: number, d = 0): V3 => [f.o[0] + f.t[0] * s + f.n[0] * d, h, f.o[1] + f.t[1] * s + f.n[1] * d];
export const xz = (f: F, s: number, d = 0): V2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const mix2 = (a: V2, b: V2, t: number): V2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const dist = (a: V2, b: V2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** Point m metres from a toward b. */
export const along = (a: V2, b: V2, m: number) => mix2(a, b, m / dist(a, b));

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Shell {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; k: number[] = []; idx: number[] = [];
  kind = 0; ao = 1; seed = 0; style = 0; w = 0; x = 0;
  use(kind: number, ao = 1, seed = this.seed, style = 0) { this.kind = kind; this.ao = ao; this.seed = seed; this.style = style; this.w = 0; this.x = 0; return this; }
  face(w: number, x = 0) { this.w = w; this.x = x; return this; }
  get tris() { return this.idx.length / 3; }
  v(p: V3, n: V3, u: number, h: number, ao = this.ao) {
    this.pos.push(p[0] - ORIGIN[0], p[1], p[2] - ORIGIN[1]); this.nrm.push(n[0], n[1], n[2]);
    this.uv.push(u, h, this.w, this.x); this.k.push(this.kind, ao, this.seed, this.style);
    return this.pos.length / 3 - 1;
  }
  /** Counter-clockwise from bottom left. `ao` scales occlusion at the bottom and top edges. */
  quad(a: V3, b: V3, c: V3, d: V3, uv?: [number, number, number, number], ao?: [number, number]) {
    const e1 = sub(b, a), e2 = sub(d, a), w = Math.hypot(...e1), h = Math.hypot(...e2);
    const cr = cross(e1, sub(c, a));
    if (Math.hypot(...cr) < 1e-6) return;
    const n = norm(cr), [u0, v0, u1, v1] = uv ?? [0, a[1], w, a[1] + h];
    const lo = this.ao * (ao?.[0] ?? 1), hi = this.ao * (ao?.[1] ?? 1);
    const i = this.v(a, n, u0, v0, lo); this.v(b, n, u1, v0, lo); this.v(c, n, u1, v1, hi); this.v(d, n, u0, v1, hi);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Quad whose winding is fixed to face `out`. */
  quadOut(a: V3, b: V3, c: V3, d: V3, out: V3, uv?: [number, number, number, number]) {
    const n = cross(sub(b, a), sub(c, a));
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) this.quad(b, a, d, c, uv && [uv[2], uv[1], uv[0], uv[3]]);
    else this.quad(a, b, c, d, uv);
  }
  tri(a: V3, b: V3, c: V3, out: V3, uv: V2[] = [[0, 0], [1, 0], [0.5, 1]]) {
    let n = cross(sub(b, a), sub(c, a));
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) { [b, c] = [c, b]; uv = [uv[0], uv[2], uv[1]]; n = [-n[0], -n[1], -n[2]]; }
    n = norm(n);
    const i = this.v(a, n, uv[0][0], uv[0][1]); this.v(b, n, uv[1][0], uv[1][1]); this.v(c, n, uv[2][0], uv[2][1]);
    this.idx.push(i, i + 1, i + 2);
  }
  rect(f: F, s0: number, h0: number, s1: number, h1: number, d = 0, ao?: [number, number]) {
    this.quad(P(f, s0, h0, d), P(f, s1, h0, d), P(f, s1, h1, d), P(f, s0, h1, d), [s0, h0, s1, h1], ao);
  }
  /** Convex polygon on a face, counter-clockwise. */
  poly(f: F, pts: V2[], d = 0) {
    const n: V3 = [f.n[0], 0, f.n[1]], i = this.pos.length / 3;
    for (const [s, h] of pts) this.v(P(f, s, h, d), n, s, h);
    for (let j = 1; j < pts.length - 1; j++) this.idx.push(i, i + j, i + j + 1);
  }
  /** Sides: 1 front, 2 back, 4 left, 8 right, 16 top, 32 bottom. */
  box(f: F, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = 29) {
    const Q = (s: number, h: number, d: number) => P(f, s, h, d);
    if (sides & 1) this.quad(Q(s0, h0, d1), Q(s1, h0, d1), Q(s1, h1, d1), Q(s0, h1, d1), [s0, h0, s1, h1]);
    if (sides & 2) this.quad(Q(s1, h0, d0), Q(s0, h0, d0), Q(s0, h1, d0), Q(s1, h1, d0), [s0, h0, s1, h1]);
    if (sides & 4) this.quad(Q(s0, h0, d0), Q(s0, h0, d1), Q(s0, h1, d1), Q(s0, h1, d0), [d0, h0, d1, h1]);
    if (sides & 8) this.quad(Q(s1, h0, d1), Q(s1, h0, d0), Q(s1, h1, d0), Q(s1, h1, d1), [d0, h0, d1, h1]);
    if (sides & 16) this.quad(Q(s0, h1, d1), Q(s1, h1, d1), Q(s1, h1, d0), Q(s0, h1, d0), [s0, d1, s1, d0]);
    if (sides & 32) this.quad(Q(s0, h0, d0), Q(s1, h0, d0), Q(s1, h0, d1), Q(s0, h0, d1), [s0, d0, s1, d1]);
  }
  /** A bar of width w and depth t lying on a face between two points. */
  bar(f: F, a: V2, b: V2, w: number, d0: number, d1: number, sides = true) {
    const l = dist(a, b) || 1, ns = (-(b[1] - a[1]) / l) * w / 2, nh = ((b[0] - a[0]) / l) * w / 2;
    const c: V2[] = [[a[0] - ns, a[1] - nh], [b[0] - ns, b[1] - nh], [b[0] + ns, b[1] + nh], [a[0] + ns, a[1] + nh]];
    const Q = (i: number, d: number) => P(f, c[i][0], c[i][1], d);
    this.quad(Q(0, d1), Q(1, d1), Q(2, d1), Q(3, d1), [0, 0, l, w]);
    if (!sides) return;
    this.quad(Q(0, d0), Q(1, d0), Q(1, d1), Q(0, d1), [0, 0, l, d1 - d0]);
    this.quad(Q(2, d0), Q(3, d0), Q(3, d1), Q(2, d1), [0, 0, l, d1 - d0]);
  }
  /** Square-section member between two points in space. */
  beam(a: V3, b: V3, w: number) {
    const t = norm(sub(b, a)), r = norm(cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), u = cross(r, t), h = w / 2;
    const o = (p: V3, i: number, j: number): V3 => [p[0] + (r[0] * i + u[0] * j) * h, p[1] + (r[1] * i + u[1] * j) * h, p[2] + (r[2] * i + u[2] * j) * h];
    const ring = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let i = 0; i < 4; i++) {
      const [p, q] = [ring[i], ring[(i + 1) % 4]];
      const out: V3 = [r[0] * (p[0] + q[0]) + u[0] * (p[1] + q[1]), r[1] * (p[0] + q[0]) + u[1] * (p[1] + q[1]), r[2] * (p[0] + q[0]) + u[2] * (p[1] + q[1])];
      this.quadOut(o(a, p[0], p[1]), o(a, q[0], q[1]), o(b, q[0], q[1]), o(b, p[0], p[1]), out, [0, 0, w, 1]);
    }
  }
  cap(ring: V2[], y: number, down = false) {
    const t = triangulate(ring), i = this.pos.length / 3, n: V3 = [0, down ? -1 : 1, 0];
    for (const q of t.pts) this.v([q[0], y, q[1]], n, q[0] - ORIGIN[0], q[1] - ORIGIN[1]);
    for (let j = 0; j < t.idx.length; j += 3) this.idx.push(i + t.idx[j], i + t.idx[j + (down ? 2 : 1)], i + t.idx[j + (down ? 1 : 2)]);
  }
  geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nrm), 3));
    g.setAttribute('aUv', new BufferAttribute(new Float32Array(this.uv), 4));
    g.setAttribute('aK', new BufferAttribute(new Float32Array(this.k), 4));
    g.setIndex(this.idx); g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
