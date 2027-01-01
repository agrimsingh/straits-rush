// Geometry helpers private to the podium.
import type { MeshBuilder, Surf } from '../_kit/kit';
import type { Vec2, Vec3 } from '../_kit/meta';
import type { Path2 } from './podium-plan';

export type P2 = [number, number];
export type P3 = [number, number, number];

const sub = (a: Vec3, b: Vec3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const mix3 = (a: Vec3, b: Vec3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mix2 = (a: Vec2, b: Vec2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const up3 = (p: Vec2, y: number): P3 => [p[0], y, p[1]];
export const dist2 = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const UP: Vec3 = [0, 1, 0];
export const DOWN: Vec3 = [0, -1, 0];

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

/** Quad facing roughly `facing`. */
export function face(b: MeshBuilder, surf: Surf, a: Vec3, c1: Vec3, c: Vec3, d: Vec3, facing: Vec3, uv?: readonly [number, number, number, number]) {
  const n = cross(sub(c, a), sub(d, c1));
  if (dot(n, facing) >= 0) b.quad(surf, a, c1, c, d, uv); else b.quad(surf, c1, a, d, c, uv);
}

/** Vertical wall between two plan points, facing `facing`. */
export function wallTo(b: MeshBuilder, surf: Surf, a: Vec2, c: Vec2, y0: number, y1: number, facing: Vec3, u0 = 0) {
  face(b, surf, up3(a, y0), up3(c, y0), up3(c, y1), up3(a, y1), facing, [u0, y0, u0 + dist2(a, c), y1]);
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

/** Vertical wall with UVs that stay attached to their corners. */
export function wallUV(b: MeshBuilder, surf: Surf, a: Vec2, c: Vec2, y0: number, y1: number, facing: Vec3, u0 = 0, u1 = u0 + dist2(a, c), v0 = y0, v1 = y1) {
  faceUV(b, surf, [up3(a, y0), up3(c, y0), up3(c, y1), up3(a, y1)], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], facing);
}

// Axis-aligned helpers in the current frame. UVs are metric; `v0` is subtracted from heights.
/** Wall in the plane z facing +z (or -z). */
export function wz(b: MeshBuilder, s: Surf, x0: number, x1: number, y0: number, y1: number, z: number, dir = 1, v0 = 0, u0 = 0) {
  if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return;
  const t: [number, number, number, number] = [x0 - u0, y0 - v0, x1 - u0, y1 - v0];
  if (dir > 0) b.quad(s, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], t);
  else b.quad(s, [x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], t);
}
/** Wall in the plane x facing +x (or -x). */
export function wx(b: MeshBuilder, s: Surf, z0: number, z1: number, y0: number, y1: number, x: number, dir = 1, v0 = 0) {
  if (z1 - z0 < 1e-3 || y1 - y0 < 1e-3) return;
  const t: [number, number, number, number] = [-z1, y0 - v0, -z0, y1 - v0];
  if (dir > 0) b.quad(s, [x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1], t);
  else b.quad(s, [x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], t);
}
/** Slab in the plane y facing up (or down). */
export function wy(b: MeshBuilder, s: Surf, x0: number, x1: number, z0: number, z1: number, y: number, dir = 1) {
  if (x1 - x0 < 1e-3 || z1 - z0 < 1e-3) return;
  const t: [number, number, number, number] = [x0, -z1, x1, -z0];
  if (dir > 0) b.quad(s, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], t);
  else b.quad(s, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], t);
}
/** Box without the faces named in `skip` (f front, k back, l, r, t top, b bottom). */
export function bx(b: MeshBuilder, s: Surf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'k') {
  if (!skip.includes('f')) wz(b, s, x0, x1, y0, y1, z1);
  if (!skip.includes('k')) wz(b, s, x0, x1, y0, y1, z0, -1);
  if (!skip.includes('l')) wx(b, s, z0, z1, y0, y1, x0, -1);
  if (!skip.includes('r')) wx(b, s, z0, z1, y0, y1, x1);
  if (!skip.includes('t')) wy(b, s, x0, x1, z0, z1, y1);
  if (!skip.includes('b')) wy(b, s, x0, x1, z0, z1, y0, -1);
}
/** Box centred on (x, z) standing on y. */
export const cb = (b: MeshBuilder, s: Surf, x: number, y: number, z: number, w: number, h: number, d: number, skip = 'kb') =>
  bx(b, s, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, skip);

export const hexTint = (h: number): [number, number, number] => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255].map((c) => c * c) as [number, number, number];
