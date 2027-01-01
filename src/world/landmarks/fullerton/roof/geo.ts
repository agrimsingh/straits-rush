// Modelling helpers in a facade frame: x along the wall, y up, +z outward. UVs stay metric.
import * as THREE from 'three';
import { type MeshBuilder, type Ring, type Surface, type Vec2, type Vec3 } from '../../_kit/kit';
import { dirTo, frame, type Fr, type V } from '../plan';

export type G = MeshBuilder;
type S = Surface;

const vt = (b: G, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number) => b.vert(x, y, z, nx, ny, nz, u, v);
const q4 = (b: G, a: number, c: number, d: number, e: number) => { b.tri(a, c, d); b.tri(a, d, e); };

export function F(b: G, s: S, x0: number, x1: number, y0: number, y1: number, z: number, rows = 1) {
  if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4) return;
  b.begin(s);
  let p = vt(b, x0, y0, z, 0, 0, 1, x0, y0), q = vt(b, x1, y0, z, 0, 0, 1, x1, y0);
  for (let i = 1; i <= rows; i++) {
    const y = y0 + ((y1 - y0) * i) / rows, r = vt(b, x1, y, z, 0, 0, 1, x1, y), t = vt(b, x0, y, z, 0, 0, 1, x0, y);
    q4(b, p, q, r, t); p = t; q = r;
  }
}
export function K(b: G, s: S, x0: number, x1: number, y0: number, y1: number, z: number) {
  b.begin(s);
  q4(b, vt(b, x1, y0, z, 0, 0, -1, -x1, y0), vt(b, x0, y0, z, 0, 0, -1, -x0, y0), vt(b, x0, y1, z, 0, 0, -1, -x0, y1), vt(b, x1, y1, z, 0, 0, -1, -x1, y1));
}
export function Sd(b: G, s: S, x: number, y0: number, y1: number, z0: number, z1: number, sx: 1 | -1) {
  b.begin(s);
  const [za, zb] = sx > 0 ? [z1, z0] : [z0, z1];
  q4(b, vt(b, x, y0, za, sx, 0, 0, -za * sx, y0), vt(b, x, y0, zb, sx, 0, 0, -zb * sx, y0), vt(b, x, y1, zb, sx, 0, 0, -zb * sx, y1), vt(b, x, y1, za, sx, 0, 0, -za * sx, y1));
}
export function Hz(b: G, s: S, x0: number, x1: number, z0: number, z1: number, y: number, up = true) {
  if (x1 - x0 < 1e-4 || z1 - z0 < 1e-4) return;
  b.begin(s);
  const [za, zb] = up ? [z1, z0] : [z0, z1], n = up ? 1 : -1;
  q4(b, vt(b, x0, y, za, 0, n, 0, x0, -za * n), vt(b, x1, y, za, 0, n, 0, x1, -za * n), vt(b, x1, y, zb, 0, n, 0, x1, -zb * n), vt(b, x0, y, zb, 0, n, 0, x0, -zb * n));
}
/** Box. flags: t top, b bottom, k back, l/r omit left/right, f omit front. */
export function Bx(b: G, s: S, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, fl = 'tb') {
  if (!fl.includes('f')) F(b, s, x0, x1, y0, y1, z1);
  if (!fl.includes('l')) Sd(b, s, x0, y0, y1, z0, z1, -1);
  if (!fl.includes('r')) Sd(b, s, x1, y0, y1, z0, z1, 1);
  if (fl.includes('t')) Hz(b, s, x0, x1, z0, z1, y1);
  if (fl.includes('b')) Hz(b, s, x0, x1, z0, z1, y0, false);
  if (fl.includes('k')) K(b, s, x0, x1, y0, y1, z0);
}
/** Upright with chamfered front arrises. */
export function Bv(b: G, s: S, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c = 0.04, fl = '') {
  if (!b.near || c <= 0) { Bx(b, s, x0, x1, y0, y1, z0, z1, fl); return; }
  F(b, s, x0 + c, x1 - c, y0, y1, z1);
  Sd(b, s, x0, y0, y1, z0, z1 - c, -1); Sd(b, s, x1, y0, y1, z0, z1 - c, 1);
  const h = Math.SQRT1_2;
  b.begin(s);
  q4(b, vt(b, x0, y0, z1 - c, -h, 0, h, x0, y0), vt(b, x0 + c, y0, z1, -h, 0, h, x0 + c, y0), vt(b, x0 + c, y1, z1, -h, 0, h, x0 + c, y1), vt(b, x0, y1, z1 - c, -h, 0, h, x0, y1));
  q4(b, vt(b, x1 - c, y0, z1, h, 0, h, x1 - c, y0), vt(b, x1, y0, z1 - c, h, 0, h, x1, y0), vt(b, x1, y1, z1 - c, h, 0, h, x1, y1), vt(b, x1 - c, y1, z1, h, 0, h, x1 - c, y1));
  if (fl.includes('t')) Hz(b, s, x0, x1, z0, z1, y1);
  if (fl.includes('b')) Hz(b, s, x0, x1, z0, z1, y0, false);
  if (fl.includes('k')) K(b, s, x0, x1, y0, y1, z0);
}
/** Four reveals of an opening from z1 back to z0. */
export function reveal(b: G, s: S, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, bottom = true) {
  Sd(b, s, x0, y0, y1, z0, z1, 1); Sd(b, s, x1, y0, y1, z0, z1, -1);
  Hz(b, s, x0, x1, z0, z1, y1, false);
  if (bottom) Hz(b, s, x0, x1, z0, z1, y0);
}
/** Wall rectangle pierced by openings [x0, x1, y0, y1] that share one vertical span. */
export function pierced(b: G, s: S, x0: number, x1: number, y0: number, y1: number, z: number, holes: [number, number][], h0: number, h1: number) {
  F(b, s, x0, x1, y0, h0, z); F(b, s, x0, x1, h1, y1, z);
  let x = x0;
  for (const [a, c] of holes) { F(b, s, x, a, h0, h1, z); x = c; }
  F(b, s, x, x1, h0, h1, z);
}
/** Moulding swept along x. prof: [z, y] from bottom to top. Ends are capped when `caps`. */
export function run(b: G, s: S, x0: number, x1: number, prof: readonly Vec2[], caps = false) {
  b.begin(s);
  let acc = prof[0][1];
  for (let i = 0; i + 1 < prof.length; i++) {
    const [za, ya] = prof[i], [zb, yb] = prof[i + 1], dz = zb - za, dy = yb - ya, l = Math.hypot(dz, dy);
    if (l < 1e-5) continue;
    const nz = dy / l, ny = -dz / l;
    q4(b, vt(b, x0, ya, za, 0, ny, nz, x0, acc), vt(b, x1, ya, za, 0, ny, nz, x1, acc), vt(b, x1, yb, zb, 0, ny, nz, x1, acc + l), vt(b, x0, yb, zb, 0, ny, nz, x0, acc + l));
    acc += l;
  }
  if (caps) {
    const zmin = Math.min(...prof.map((p) => p[0]));
    for (let i = 0; i + 1 < prof.length; i++) {
      const [za, ya] = prof[i], [zb, yb] = prof[i + 1];
      if (yb - ya < 1e-4) continue;
      for (const [x, sx] of [[x0, -1], [x1, 1]] as const) Q(b, s, [[x, ya, zmin], [x, ya, za], [x, yb, zb], [x, yb, zmin]], [sx, 0, 0]);
    }
  }
}
/** Quad facing roughly along `hint`, with metric UVs (u along a→b). */
export function Q(b: G, s: S, p: readonly Vec3[], hint: Vec3, uv?: readonly Vec2[]) {
  let [A, B, C, D] = p;
  const e = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], g = [D[0] - B[0], D[1] - B[1], D[2] - B[2]];
  let n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]];
  const l = Math.hypot(n[0], n[1], n[2]);
  if (l < 1e-9) return;
  n = n.map((v) => v / l);
  let t = uv;
  if (!t) {
    const u = new THREE.Vector3(B[0] - A[0], B[1] - A[1], B[2] - A[2]).normalize(), w = new THREE.Vector3(n[0], n[1], n[2]).cross(u);
    t = p.map((q) => [q[0] * u.x + q[1] * u.y + q[2] * u.z, q[0] * w.x + q[1] * w.y + q[2] * w.z] as Vec2);
  }
  if (n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) { [A, B, C, D] = [B, A, D, C]; t = [t[1], t[0], t[3], t[2]]; n = n.map((v) => -v); }
  b.begin(s);
  const i = [A, B, C, D].map((q, k) => vt(b, q[0], q[1], q[2], n[0], n[1], n[2], t![k][0], t![k][1]));
  q4(b, i[0], i[1], i[2], i[3]);
}
/** Flat polygon (convex or not) facing roughly along `hint`. */
export function poly(b: G, s: S, pts: readonly Vec3[], hint: Vec3, uvf?: (p: Vec3) => Vec2) {
  const n = new THREE.Vector3();
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; n.x += (p[1] - q[1]) * (p[2] + q[2]); n.y += (p[2] - q[2]) * (p[0] + q[0]); n.z += (p[0] - q[0]) * (p[1] + q[1]); });
  if (n.lengthSq() < 1e-12) return;
  n.normalize();
  const flip = n.x * hint[0] + n.y * hint[1] + n.z * hint[2] < 0;
  if (flip) n.negate();
  const t = Math.abs(n.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(n).normalize(), w = new THREE.Vector3().crossVectors(n, t);
  const P2 = pts.map((p) => new THREE.Vector2(p[0] * t.x + p[1] * t.y + p[2] * t.z, p[0] * w.x + p[1] * w.y + p[2] * w.z));
  b.begin(s);
  const ids = pts.map((p, i) => { const u = uvf ? uvf(p) : [P2[i].x, P2[i].y]; return vt(b, p[0], p[1], p[2], n.x, n.y, n.z, u[0], u[1]); });
  const tris = pts.length === 3 ? [[0, 1, 2]] : THREE.ShapeUtils.triangulateShape(P2, []);
  for (const [i, j, k] of tris) {
    const c = (P2[j].x - P2[i].x) * (P2[k].y - P2[i].y) - (P2[j].y - P2[i].y) * (P2[k].x - P2[i].x);
    if (c >= 0) b.tri(ids[i], ids[j], ids[k]); else b.tri(ids[i], ids[k], ids[j]);
  }
}
/** Glazed opening for the window material. */
export function glass(b: G, s: S, x0: number, x1: number, y0: number, y1: number, z: number, level: number, id: number) {
  const w = Math.min(255, Math.max(2, Math.round((x1 - x0) * 10))), h = Math.min(127, Math.max(2, Math.round((y1 - y0) * 10)));
  b.shade({ glow: level, phase: w + 256 * h + 32768 * (Math.abs(Math.floor(id)) % 500), ao: 1 }, () => {
    b.begin(s);
    const W = w / 10, H = h / 10;
    q4(b, vt(b, x0, y0, z, 0, 0, 1, 0, 0), vt(b, x1, y0, z, 0, 0, 1, W, 0), vt(b, x1, y1, z, 0, 0, 1, W, H), vt(b, x0, y1, z, 0, 0, 1, 0, H));
  });
}
export const on = (b: G, f: Fr, fn: () => void) => b.at(f.o[0], 0, f.o[1], f.rot, fn);
export const P3 = (p: Vec2, y: number): Vec3 => [p[0], y, p[1]];
export const edgeF = (a: Vec2, c: Vec2) => frame(a, dirTo(a, c));
export const dist = (a: Vec2, c: Vec2) => Math.hypot(c[0] - a[0], c[1] - a[1]);
export const eachEdge = (r: Ring, fn: (f: Fr, L: number, i: number) => void) => r.forEach((a, i) => { const c = r[(i + 1) % r.length]; fn(edgeF(a, c), dist(a, c), i); });
export const lerp2 = (a: Vec2, c: Vec2, t: number): V => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t];

/** Moulding around a closed ring, keeping vertex order. `each` wraps the faces of edge i. */
export function mould(b: G, s: S, ring: Ring, prof: readonly Vec2[], each?: (i: number, fn: () => void) => void, only?: (i: number) => boolean) {
  const rings = prof.map(([o]) => offsetKeep(ring, o));
  for (let i = 0; i < ring.length; i++) {
    if (only && !only(i)) continue;
    const j = (i + 1) % ring.length, d = dirTo(ring[i], ring[j]), L = dist(ring[i], ring[j]);
    const go = () => {
      let acc = prof[0][1];
      for (let k = 0; k + 1 < prof.length; k++) {
        const dz = prof[k + 1][0] - prof[k][0], dy = prof[k + 1][1] - prof[k][1], l = Math.hypot(dz, dy);
        if (l < 1e-5) continue;
        Q(b, s, [P3(rings[k][i], prof[k][1]), P3(rings[k][j], prof[k][1]), P3(rings[k + 1][j], prof[k + 1][1]), P3(rings[k + 1][i], prof[k + 1][1])],
          [(-d[1] * dy) / l, -dz / l, (d[0] * dy) / l], [[0, acc], [L, acc], [L, acc + l], [0, acc + l]]);
        acc += l;
      }
    };
    if (each) each(i, go); else go();
  }
}
/** Mitred offset of a counter-clockwise ring, keeping vertex order. */
export function offsetKeep(r: Ring, o: number): V[] {
  const n = r.length;
  return r.map((p, i) => {
    const a = dirTo(r[(i + n - 1) % n], p), c = dirTo(p, r[(i + 1) % n]);
    let mx = -a[1] - c[1], mz = a[0] + c[0];
    const l = Math.hypot(mx, mz) || 1; mx /= l; mz /= l;
    const k = o / Math.max(0.55, -mx * a[1] + mz * a[0]);
    return [p[0] + mx * k, p[1] + mz * k];
  });
}
/** Vertical walls around a ring. */
export const walls = (b: G, s: S, ring: Ring, y0: number, y1: number, inward = false) =>
  mould(b, s, ring, inward ? [[0, y1], [0, y0]] : [[0, y0], [0, y1]]);

/** Hipped roof over a rectangle. */
export function hip(b: G, s: S, x0: number, x1: number, z0: number, z1: number, y: number, h: number, inset: number) {
  const i = inset, t = y + h, sl = Math.hypot(i, h);
  const face = (A: Vec3, B: Vec3, C: Vec3, D: Vec3, L: number, hint: Vec3) => Q(b, s, [A, B, C, D], hint, [[0, 0], [L, 0], [L - i, sl], [i, sl]]);
  const A: Vec3 = [x0, y, z1], B: Vec3 = [x1, y, z1], C: Vec3 = [x1, y, z0], D: Vec3 = [x0, y, z0];
  const a: Vec3 = [x0 + i, t, z1 - i], c: Vec3 = [x1 - i, t, z1 - i], d: Vec3 = [x1 - i, t, z0 + i], e: Vec3 = [x0 + i, t, z0 + i];
  face(A, B, c, a, x1 - x0, [0, 1, 1]); face(B, C, d, c, z1 - z0, [1, 1, 0]); face(C, D, e, d, x1 - x0, [0, 1, -1]); face(D, A, a, e, z1 - z0, [-1, 1, 0]);
  Hz(b, s, a[0], c[0], e[2], a[2], t);
}
