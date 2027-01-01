import type { MeshBuilder, Surf, Vec2, Vec3 } from '../_kit/kit';
import { ground, type P2 } from './layout';

/** Quad facing `n` with explicit UVs per corner. */
export function quadUV(b: MeshBuilder, s: Surf, p: readonly Vec3[], n: Vec3, uv: readonly Vec2[]) {
  const [a, c, d] = p;
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const flip = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0;
  b.begin(s);
  const i0 = b.vert(a[0], a[1], a[2], n[0], n[1], n[2], uv[0][0], uv[0][1]);
  const i1 = b.vert(c[0], c[1], c[2], n[0], n[1], n[2], uv[1][0], uv[1][1]);
  const i2 = b.vert(d[0], d[1], d[2], n[0], n[1], n[2], uv[2][0], uv[2][1]);
  const i3 = b.vert(p[3][0], p[3][1], p[3][2], n[0], n[1], n[2], uv[3][0], uv[3][1]);
  if (flip) { b.tri(i0, i2, i1); b.tri(i0, i3, i2); } else { b.tri(i0, i1, i2); b.tri(i0, i2, i3); }
}

/** Front-facing (+z) rectangle in the current frame. */
export const front = (b: MeshBuilder, s: Surf, x0: number, x1: number, y0: number, y1: number, z: number, u0 = x0, u1 = x1, v0 = y0, v1 = y1) =>
  quadUV(b, s, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [0, 0, 1], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);

/** Horizontal rectangle. */
export const flat = (b: MeshBuilder, s: Surf, x0: number, x1: number, z0: number, z1: number, y: number, down = false) =>
  quadUV(b, s, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, down ? -1 : 1, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);

/** Box in the current frame. `skip` omits faces: t b f(+z) k(-z) l(-x) r(+x). */
export function cube(b: MeshBuilder, s: Surf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'b') {
  b.begin(s);
  const q = (nx: number, ny: number, nz: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, dx: number, dy: number, dz: number) => {
    const U = (x: number, z: number) => (nx ? z : x), V = (y: number, z: number) => (ny ? z : y);
    const i = b.vert(ax, ay, az, nx, ny, nz, U(ax, az), V(ay, az));
    b.vert(bx, by, bz, nx, ny, nz, U(bx, bz), V(by, bz));
    b.vert(cx, cy, cz, nx, ny, nz, U(cx, cz), V(cy, cz));
    b.vert(dx, dy, dz, nx, ny, nz, U(dx, dz), V(dy, dz));
    b.tri(i, i + 1, i + 2); b.tri(i, i + 2, i + 3);
  };
  if (!skip.includes('f')) q(0, 0, 1, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1);
  if (!skip.includes('k')) q(0, 0, -1, x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0);
  if (!skip.includes('r')) q(1, 0, 0, x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1);
  if (!skip.includes('l')) q(-1, 0, 0, x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0);
  if (!skip.includes('t')) q(0, 1, 0, x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0);
  if (!skip.includes('b')) q(0, -1, 0, x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1);
}
export const blk = (b: MeshBuilder, s: Surf, x: number, y: number, z: number, w: number, h: number, d: number, skip = 'b') => cube(b, s, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, skip);

/** Pier with chamfered front edges, open at the back. */
export function pier(b: MeshBuilder, s: Surf, side: Surf, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, ch = 0.06) {
  front(b, s, x0 + ch, x1 - ch, y0, y1, z1);
  const k = Math.SQRT1_2;
  quadUV(b, s, [[x0, y0, z1 - ch], [x0 + ch, y0, z1 - ch], [x0 + ch, y1, z1 - ch], [x0, y1, z1 - ch]], [-k, 0, k], [[x0, y0], [x0 + ch, y0], [x0 + ch, y1], [x0, y1]]);
  quadUV(b, s, [[x1 - ch, y0, z1], [x1, y0, z1 - ch], [x1, y1, z1 - ch], [x1 - ch, y1, z1]], [k, 0, k], [[x1, y0], [x1 + ch, y0], [x1 + ch, y1], [x1, y1]]);
  cube(b, side, x0, y0, z0, x1, y1, z1 - ch, 'fktb');
  cube(b, side, x0, y0, z0, x1, y1, z1, 'fklr');
}

/** Vertical panel along a→c facing right of travel. */
export function panel(b: MeshBuilder, s: Surf, a: Vec2, c: Vec2, y0: number, y1: number, u0 = 0, v0 = y0) {
  const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz);
  if (l < 1e-3) return;
  quadUV(b, s, [[a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]]], [-dz / l, 0, dx / l], [[u0, v0], [u0 + l, v0], [u0 + l, v0 + y1 - y0], [u0, v0 + y1 - y0]]);
}

/** Run fn in a frame on segment a→c: x from 0 to length, +z to the right of travel. */
export function along(b: MeshBuilder, a: Vec2, c: Vec2, fn: (len: number) => void) {
  const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz);
  if (l < 1e-3) return;
  b.at(a[0], 0, a[1], Math.atan2(-dz, dx), () => fn(l));
}

/** Horizontal polygon with UVs from a mapping. */
export function deck(b: MeshBuilder, s: Surf, ring: readonly Vec2[], y: number, uv: (p: Vec2) => Vec2, down = false) {
  b.begin(s);
  let area = 0;
  for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; area += p[0] * q[1] - q[0] * p[1]; }
  const ids = ring.map((p) => { const t = uv(p); return b.vert(p[0], y, p[1], 0, down ? -1 : 1, 0, t[0], t[1]); });
  const flip = (area > 0) !== down;
  for (let i = 1; i < ring.length - 1; i++) if (flip) b.tri(ids[0], ids[i + 1], ids[i]); else b.tri(ids[0], ids[i], ids[i + 1]);
}

/** Ribbon draped on the terrain (or at a fixed height). */
export function ribbon(b: MeshBuilder, s: Surf, pts: readonly Vec2[], w: number, lift = 0.12, fixed?: number, step = 6) {
  const P: P2[] = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], c = pts[i], n = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / step));
    for (let k = 0; k < n; k++) P.push([a[0] + ((c[0] - a[0]) * k) / n, a[1] + ((c[1] - a[1]) * k) / n]);
  }
  P.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
  b.begin(s);
  let prev = -1, u = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[Math.max(0, i - 1)], c = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const nx = (-(c[1] - a[1]) / l) * w / 2, nz = ((c[0] - a[0]) / l) * w / 2;
    if (i) u += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    const L: P2 = [P[i][0] - nx, P[i][1] - nz], R: P2 = [P[i][0] + nx, P[i][1] + nz];
    const Y = (p: P2) => (fixed ?? ground(p[0], p[1])) + lift;
    const i0 = b.vert(L[0], Y(L), L[1], 0, 1, 0, u, 0);
    b.vert(R[0], Y(R), R[1], 0, 1, 0, u, w);
    if (prev >= 0) { b.tri(prev, prev + 1, i0 + 1); b.tri(prev, i0 + 1, i0); }
    prev = i0;
  }
}

/** Vertical wall along a→c with sloped top and bottom, facing right of travel (or both ways). */
export function wallSeg(b: MeshBuilder, s: Surf, a: Vec2, c: Vec2, a0: number, a1: number, c0: number, c1: number, both = false) {
  const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz);
  if (l < 1e-3) return;
  const p: Vec3[] = [[a[0], a0, a[1]], [c[0], c0, c[1]], [c[0], c1, c[1]], [a[0], a1, a[1]]];
  const uv: Vec2[] = [[0, a0], [l, c0], [l, c1], [0, a1]];
  quadUV(b, s, p, [-dz / l, 0, dx / l], uv);
  if (both) quadUV(b, s, p, [dz / l, 0, -dx / l], uv);
}

/** Flat-shaded quad facing up. */
export function upQuad(b: MeshBuilder, s: Surf, p: readonly Vec3[]) {
  const ux = p[2][0] - p[0][0], uy = p[2][1] - p[0][1], uz = p[2][2] - p[0][2], vx = p[3][0] - p[1][0], vy = p[3][1] - p[1][1], vz = p[3][2] - p[1][2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = (Math.hypot(nx, ny, nz) || 1) * (ny < 0 ? -1 : 1);
  nx /= l; ny /= l; nz /= l;
  quadUV(b, s, p, [nx, ny, nz], p.map((q): Vec2 => [q[0], q[2]]));
}

/** Smooth height field over a (u, v) grid, always facing up. */
export function field(b: MeshBuilder, s: Surf, nu: number, nv: number, f: (u: number, v: number) => Vec3, mask?: (i: number, j: number) => boolean) {
  const o = f(0.5, 0.5), a = f(0.6, 0.5), c = f(0.5, 0.6);
  const ny = (a[2] - o[2]) * (c[0] - o[0]) - (a[0] - o[0]) * (c[2] - o[2]);
  b.grid(s, nu, nv, f, { flip: ny < 0, mask });
}

/** Cross-section [inward offset, height] swept along a polyline whose outside is on the right. Faces look left of the profile's travel. */
export function sweepAlong(b: MeshBuilder, s: Surf, pts: readonly Vec2[], y: number, prof: readonly Vec2[]) {
  const n = pts.length, N: P2[] = [], U = [0];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], c = pts[Math.min(n - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    N.push([(c[1] - a[1]) / l, -(c[0] - a[0]) / l]);
    if (i) U.push(U[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const P = (i: number, q: Vec2): Vec3 => [pts[i][0] + N[i][0] * q[0], y + q[1], pts[i][1] + N[i][1] * q[0]];
  for (let k = 1; k < prof.length; k++) {
    const p = prof[k - 1], q = prof[k], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const o = -(q[1] - p[1]) / l, up = (q[0] - p[0]) / l;
    for (let i = 1; i < n; i++) quadUV(b, s, [P(i - 1, p), P(i, p), P(i, q), P(i - 1, q)], [N[i][0] * o, up, N[i][1] * o], [[U[i - 1], p[0] + p[1]], [U[i], p[0] + p[1]], [U[i], q[0] + q[1]], [U[i - 1], q[0] + q[1]]]);
  }
}
