import type { MeshBuilder, Surf } from '../_kit/kit';
import type { Vec2, Vec3 } from '../_kit/meta';
import { P, rotAt, type P2, type P3 } from './layout';

const sub = (a: Vec3, b: Vec3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const mix3 = (a: Vec3, b: Vec3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mix2 = (a: Vec2, b: Vec2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const up3 = (p: Vec2, y: number): P3 => [p[0], y, p[1]];
export const dist2 = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const UP: Vec3 = [0, 1, 0];
export const DOWN: Vec3 = [0, -1, 0];
/** Outward (east) direction at s. */
export function east(s: number, k = 1): P3 { const a = -rotAt(s); return [Math.cos(a) * k, 0, Math.sin(a) * k]; }
export function north(s: number, k = 1): P3 { const a = -rotAt(s); return [Math.sin(a) * k, 0, -Math.cos(a) * k]; }

/**
 * Parametric patch with explicit UVs. The winding is chosen so normals agree with `facing`.
 */
export function patch(b: MeshBuilder, surf: Surf, us: readonly number[], vs: readonly number[], f: (u: number, v: number) => Vec3,
  uv: (u: number, v: number, p: Vec3) => Vec2, facing: Vec3, mask?: (i: number, j: number) => boolean) {
  const nu = us.length - 1, nv = vs.length - 1;
  const pts: Vec3[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(f(us[i], vs[j]));
  const at = (i: number, j: number) => pts[Math.min(nv, Math.max(0, j)) * (nu + 1) + Math.min(nu, Math.max(0, i))];
  const N: P3[] = [];
  let agree = 0;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    let n = cross(sub(at(i + 1, j), at(i - 1, j)), sub(at(i, j + 1), at(i, j - 1)));
    if (dot(n, n) < 1e-10) {
      const jj = j === 0 ? 1 : j - 1;
      n = cross(sub(at(i + 1, jj), at(i - 1, jj)), sub(at(i, j + 1), at(i, j - 1)));
    }
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / l, n[1] / l, n[2] / l];
    agree += dot(n, facing);
    N.push(n);
  }
  const sg = agree < 0 ? -1 : 1;
  b.begin(surf);
  const ids: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const k = j * (nu + 1) + i, p = pts[k], n = N[k], t = uv(us[i], vs[j], p);
    ids.push(b.vert(p[0], p[1], p[2], n[0] * sg, n[1] * sg, n[2] * sg, t[0], t[1]));
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    if (mask && !mask(i, j)) continue;
    const k = j * (nu + 1) + i, A = ids[k], B = ids[k + 1], C = ids[k + nu + 2], D = ids[k + nu + 1];
    if (sg > 0) { b.tri(A, B, C); b.tri(A, C, D); } else { b.tri(A, C, B); b.tri(A, D, C); }
  }
}

export const range = (a: number, c: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((c - a) * i) / n);
export const planUV = (_u: number, _v: number, p: Vec3): Vec2 => [p[0], -p[2]];

/** Flat strip on the arc between two s values, optionally with varying edges. */
export function strip(b: MeshBuilder, surf: Surf, s0: number, s1: number, y: number | ((s: number) => number),
  d0: number | ((s: number) => number), d1: number | ((s: number) => number), n: number) {
  const F = (q: number | ((s: number) => number), s: number) => (typeof q === 'number' ? q : q(s));
  patch(b, surf, [0, 1], range(s0, s1, n), (u, s) => P(s, u ? F(d1, s) : F(d0, s), F(y, s)),
    (u, s) => [u ? F(d1, s) - F(d0, s) : 0, s], UP);
}

/** Quad facing roughly `facing`. */
export function face(b: MeshBuilder, surf: Surf, a: Vec3, c1: Vec3, c: Vec3, d: Vec3, facing: Vec3, uv?: readonly [number, number, number, number]) {
  const n = cross(sub(c, a), sub(d, c1));
  if (dot(n, facing) >= 0) b.quad(surf, a, c1, c, d, uv); else b.quad(surf, c1, a, d, c, uv);
}

/** Vertical wall between two plan points, facing `facing`. */
export function wallTo(b: MeshBuilder, surf: Surf, a: Vec2, c: Vec2, y0: number, y1: number, facing: Vec3, u0 = 0) {
  face(b, surf, up3(a, y0), up3(c, y0), up3(c, y1), up3(a, y1), facing, [u0, y0, u0 + dist2(a, c), y1]);
}

/** Box in arc coordinates (x = d extent, z = s extent) rotated to the arc. */
export function ablock(b: MeshBuilder, surf: Surf, s: number, d: number, y: number, ld: number, h: number, ls: number, o: { bevel?: number; top?: boolean | Surf; bottom?: boolean | Surf } = {}) {
  const p = P(s, d, 0);
  b.block(surf, p[0], y, p[2], ld, h, ls, { rotY: rotAt(s), ...o });
}

export const dir3 = (a: Vec2, c: Vec2): P3 => { const l = dist2(a, c) || 1; return [(c[0] - a[0]) / l, 0, (c[1] - a[1]) / l]; };
export const off2 = (p: Vec2, d: Vec3, k: number): P2 => [p[0] + d[0] * k, p[1] + d[2] * k];
export const neg = (d: Vec3): P3 => [-d[0], -d[1], -d[2]];

/** Flat triangle facing roughly `facing`. */
export function tri(b: MeshBuilder, surf: Surf, a: Vec3, c: Vec3, d: Vec3, facing: Vec3) {
  const n = cross(sub(c, a), sub(d, a));
  b.poly(surf, dot(n, facing) >= 0 ? [a, c, d] : [a, d, c]);
}
/** Quad with explicit per-corner UVs. */
export function faceUV(b: MeshBuilder, surf: Surf, p: readonly [Vec3, Vec3, Vec3, Vec3], t: readonly [Vec2, Vec2, Vec2, Vec2], facing: Vec3) {
  let n = cross(sub(p[2], p[0]), sub(p[3], p[1]));
  const l = Math.hypot(n[0], n[1], n[2]) || 1, sg = dot(n, facing) >= 0 ? 1 : -1;
  n = [(n[0] / l) * sg, (n[1] / l) * sg, (n[2] / l) * sg];
  b.begin(surf);
  const i = p.map((q, k) => b.vert(q[0], q[1], q[2], n[0], n[1], n[2], t[k][0], t[k][1]));
  if (sg > 0) { b.tri(i[0], i[1], i[2]); b.tri(i[0], i[2], i[3]); } else { b.tri(i[0], i[2], i[1]); b.tri(i[0], i[3], i[2]); }
}

/** Polyline sampled by distance; the outward normal is to the right of travel. */
export class Path2 {
  readonly len: number;
  private readonly acc: number[] = [0];
  private readonly nrm: P2[] = [];
  constructor(readonly pts: readonly Vec2[]) {
    for (let i = 1; i < pts.length; i++) this.acc.push(this.acc[i - 1] + dist2(pts[i - 1], pts[i]));
    this.len = this.acc[pts.length - 1];
    const seg = (i: number): P2 => { const d = dir3(pts[i], pts[i + 1]); return [-d[2], d[0]]; };
    pts.forEach((_, i) => {
      const a = seg(Math.max(0, i - 1)), c = seg(Math.min(pts.length - 2, i));
      const x = a[0] + c[0], z = a[1] + c[1], l = Math.hypot(x, z) || 1;
      this.nrm.push([x / l, z / l]);
    });
  }
  private find(t: number): [number, number] {
    const q = Math.min(this.len, Math.max(0, t));
    let i = 0;
    while (i < this.pts.length - 2 && this.acc[i + 1] < q) i++;
    return [i, (q - this.acc[i]) / (this.acc[i + 1] - this.acc[i] || 1)];
  }
  n(t: number): P3 { const [i, f] = this.find(t), m = mix2(this.nrm[i], this.nrm[i + 1], f), l = Math.hypot(m[0], m[1]) || 1; return [m[0] / l, 0, m[1] / l]; }
  at(t: number, off = 0): P2 { const [i, f] = this.find(t); return off2(mix2(this.pts[i], this.pts[i + 1], f), this.n(t), off); }
  p(t: number, off: number, y: number): P3 { return up3(this.at(t, off), y); }
  /** rotationY with +x along the path and +z outward. */
  rot(t: number) { const n = this.n(t); return Math.atan2(n[0], n[2]); }
  /** Samples including the corners between t0 and t1. */
  samples(t0 = 0, t1 = this.len) { return [t0, ...this.acc.filter((a) => a > t0 + 0.2 && a < t1 - 0.2), t1]; }
}

/** Box section swept along a path between two offsets. */
export function bar(b: MeshBuilder, surf: Surf, path: Path2, ts: readonly number[], o0: number, o1: number, y0: number, y1: number, o: { bottom?: Surf; top?: Surf; back?: boolean; caps?: boolean } = {}) {
  const out = path.n((ts[0] + ts[ts.length - 1]) / 2);
  patch(b, surf, ts, [y0, y1], (t, y) => path.p(t, o1, y), (t, y) => [t, y], out);
  if (o.back) patch(b, surf, ts, [y0, y1], (t, y) => path.p(t, o0, y), (t, y) => [t, y], neg(out));
  patch(b, o.top ?? surf, ts, [o0, o1], (t, q) => path.p(t, q, y1), (t, q) => [t, q], UP);
  patch(b, o.bottom ?? surf, ts, [o0, o1], (t, q) => path.p(t, q, y0), (t, q) => [t, q], DOWN);
  if (o.caps !== false) for (const [t, s] of [[ts[0], -1], [ts[ts.length - 1], 1]]) {
    const n = path.n(t);
    face(b, surf, path.p(t, o0, y0), path.p(t, o1, y0), path.p(t, o1, y1), path.p(t, o0, y1), [n[2] * s, 0, -n[0] * s]);
  }
}
