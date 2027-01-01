// Modelling helpers bound to the builder in use. Frame: x along the wall, y up, +z outward.
import type { MeshBuilder, Shade, Surface, Vec2, Vec3 } from '../../_kit/kit';
import { ELEVS, type Elev } from './layout';
import { K, xskin } from './palette';

export let b: MeshBuilder;
export let lod = 0;
/** True while modelling the hero front at full detail. */
export let hero = false;
let elev = 0, room = 1;
export const setB = (g: MeshBuilder) => { b = g; lod = g.lod; room = 1; hero = false; };
export const nextRoom = () => (room += 1);

export const with_ = (s: Shade, fn: () => void) => { b.shade(s, fn); };
export function onElev(e: Elev, fn: () => void) {
  const pe = elev, ph = hero;
  elev = e.i; hero = e.hero && lod === 0;
  b.at(e.F.o[0], 0, e.F.o[1], e.F.rot, () => b.shade({ phase: e.i }, fn));
  elev = pe; hero = ph;
}
/** Run in a sub-frame rotated about Y. */
export const turn = (x: number, z: number, a: number, fn: () => void) => { b.at(x, 0, z, a, fn); };

const v = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number) => b.vert(x, y, z, nx, ny, nz, u, w);
export const q4 = (a: number, c: number, d: number, e: number) => { b.tri(a, c, d); b.tri(a, d, e); };

export function F(s: Surface, x0: number, x1: number, y0: number, y1: number, z: number) {
  if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return;
  b.begin(s); q4(v(x0, y0, z, 0, 0, 1, x0, y0), v(x1, y0, z, 0, 0, 1, x1, y0), v(x1, y1, z, 0, 0, 1, x1, y1), v(x0, y1, z, 0, 0, 1, x0, y1));
}
/** Front face with UVs starting at its corner, optionally stretched to (su, sv). */
export function Fu(s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, su = x1 - x0, sv = y1 - y0) {
  b.begin(s); q4(v(x0, y0, z, 0, 0, 1, 0, 0), v(x1, y0, z, 0, 0, 1, su, 0), v(x1, y1, z, 0, 0, 1, su, sv), v(x0, y1, z, 0, 0, 1, 0, sv));
}
export function Bk(s: Surface, x0: number, x1: number, y0: number, y1: number, z: number) {
  b.begin(s); q4(v(x1, y0, z, 0, 0, -1, -x1, y0), v(x0, y0, z, 0, 0, -1, -x0, y0), v(x0, y1, z, 0, 0, -1, -x0, y1), v(x1, y1, z, 0, 0, -1, -x1, y1));
}
export function Sd(s: Surface, x: number, y0: number, y1: number, z0: number, z1: number, sx: 1 | -1) {
  if (z1 - z0 < 1e-3 || y1 - y0 < 1e-3) return;
  b.begin(s);
  const [za, zb] = sx > 0 ? [z1, z0] : [z0, z1];
  q4(v(x, y0, za, sx, 0, 0, -sx * za, y0), v(x, y0, zb, sx, 0, 0, -sx * zb, y0), v(x, y1, zb, sx, 0, 0, -sx * zb, y1), v(x, y1, za, sx, 0, 0, -sx * za, y1));
}
export function Hz(s: Surface, x0: number, x1: number, z0: number, z1: number, y: number, up = true) {
  if (x1 - x0 < 1e-3 || z1 - z0 < 1e-3) return;
  b.begin(s);
  const [za, zb] = up ? [z1, z0] : [z0, z1], n = up ? 1 : -1;
  q4(v(x0, y, za, 0, n, 0, x0, -n * za), v(x1, y, za, 0, n, 0, x1, -n * za), v(x1, y, zb, 0, n, 0, x1, -n * zb), v(x0, y, zb, 0, n, 0, x0, -n * zb));
}
/** Box. Faces drawn: f front, l left, r right, t top, b bottom, k back. */
export function box(s: Surface, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, f = 'flrtb') {
  if (f.includes('f')) F(s, x0, x1, y0, y1, z1);
  if (f.includes('l')) Sd(s, x0, y0, y1, z0, z1, -1);
  if (f.includes('r')) Sd(s, x1, y0, y1, z0, z1, 1);
  if (f.includes('t')) Hz(s, x0, x1, z0, z1, y1);
  if (f.includes('b')) Hz(s, x0, x1, z0, z1, y0, false);
  if (f.includes('k')) Bk(s, x0, x1, y0, y1, z0);
}
/** Centred free-standing box. */
export const cbox = (s: Surface, x: number, y: number, z: number, w: number, h: number, d: number, f = 'flrtk') => box(s, x - w / 2, x + w / 2, y, y + h, z - d / 2, z + d / 2, f);

/** Quad with explicit normals; winding follows the first normal. */
function quadN(P: Vec3[], N: Vec3[], U: Vec2[]) {
  const [A, B, , D] = P, e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], g = [D[0] - A[0], D[1] - A[1], D[2] - A[2]];
  const c = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]];
  const i = P.map((p, k) => v(p[0], p[1], p[2], N[k][0], N[k][1], N[k][2], U[k][0], U[k][1]));
  if (c[0] * N[0][0] + c[1] * N[0][1] + c[2] * N[0][2] >= 0) q4(i[0], i[1], i[2], i[3]); else q4(i[1], i[0], i[3], i[2]);
}
/** Flat polygon facing `hint`, with metric UVs. */
export function poly(s: Surface, P: readonly Vec3[], hint: Vec3) {
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[(i + 1) % P.length];
    nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]);
  }
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) return;
  nx /= l; ny /= l; nz /= l;
  let pts = P;
  if (nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) { pts = [...P].reverse(); nx = -nx; ny = -ny; nz = -nz; }
  const h = Math.hypot(nx, nz);
  const T: Vec3 = h < 0.05 ? [1, 0, 0] : [nz / h, 0, -nx / h];
  const B: Vec3 = [ny * T[2] - nz * T[1], nz * T[0] - nx * T[2], nx * T[1] - ny * T[0]];
  b.begin(s);
  const ids = pts.map((p) => v(p[0], p[1], p[2], nx, ny, nz, p[0] * T[0] + p[2] * T[2], p[0] * B[0] + p[1] * B[1] + p[2] * B[2]));
  for (let i = 1; i < ids.length - 1; i++) b.tri(ids[0], ids[i], ids[i + 1]);
}

/**
 * Extrude a profile of [z, y] points (bottom to top, facing +z) along x.
 * `m0`/`m1` mitre the ends: x moves outward by z * m.
 */
export function run(s: Surface | ((i: number) => Surface), x0: number, x1: number, prof: readonly Vec2[], m0 = 0, m1 = 0, caps: Surface | null = null) {
  let acc = 0;
  for (let i = 0; i + 1 < prof.length; i++) {
    const [za, ya] = prof[i], [zb, yb] = prof[i + 1], l = Math.hypot(zb - za, yb - ya);
    if (l < 1e-4) continue;
    const n: Vec3 = [0, -(zb - za) / l, (yb - ya) / l];
    b.begin(typeof s === 'function' ? s(i) : s);
    const a0 = x0 - za * m0, a1 = x1 + za * m1, b0 = x0 - zb * m0, b1 = x1 + zb * m1;
    const w0 = prof[0][1] + acc, w1 = w0 + l;
    q4(v(a0, ya, za, 0, n[1], n[2], a0, w0), v(a1, ya, za, 0, n[1], n[2], a1, w0), v(b1, yb, zb, 0, n[1], n[2], b1, w1), v(b0, yb, zb, 0, n[1], n[2], b0, w1));
    acc += l;
  }
  if (caps) {
    const zmin = Math.min(...prof.map((p) => p[0]));
    for (const [x, k] of [[x0, -1], [x1, 1]] as const) poly(caps, [[x, prof[0][1], zmin], ...prof.map(([z, y]): Vec3 => [x, y, z]), [x, prof[prof.length - 1][1], zmin]], [k, 0, 0]);
  }
}
/** Mitre factors for the ends of an outline face. */
export function mitre(e: Elev): [number, number] {
  const n = ELEVS.length, p = ELEVS[(e.i + n - 1) % n].F.d, q = ELEVS[(e.i + 1) % n].F.d, d = e.F.d;
  const m = (a: Vec2, c: Vec2) => { const cr = -(a[0] * c[1] - a[1] * c[0]), dt = a[0] * c[0] + a[1] * c[1]; return Math.tan(Math.atan2(cr, dt) / 2); };
  return [m(p, d), m(d, q)];
}

/** Block with chamfered front edges. */
export function bev(s: Surface, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c = 0.03, f = 'tb') {
  if (!hero) { box(s, x0, x1, y0, y1, z0, z1, 'flr' + f); return; }
  const zc = z1 - c, k = Math.SQRT1_2;
  F(s, x0 + c, x1 - c, y0 + c, y1 - c, z1);
  Sd(s, x0, y0, y1, z0, zc, -1); Sd(s, x1, y0, y1, z0, zc, 1);
  if (f.includes('t')) Hz(s, x0, x1, z0, zc, y1);
  if (f.includes('b')) Hz(s, x0, x1, z0, zc, y0, false);
  b.begin(s);
  const O: Vec3[] = [[x0, y0, zc], [x1, y0, zc], [x1, y1, zc], [x0, y1, zc]], I: Vec3[] = [[x0 + c, y0 + c, z1], [x1 - c, y0 + c, z1], [x1 - c, y1 - c, z1], [x0 + c, y1 - c, z1]];
  const N: Vec3[] = [[0, -k, k], [k, 0, k], [0, k, k], [-k, 0, k]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, P = [O[i], O[j], I[j], I[i]];
    quadN(P, [N[i], N[i], N[i], N[i]], P.map((p) => [p[0], p[1]]));
  }
}

export type Hole = readonly [number, number, number, number];
/** Wall with rectangular openings cut out. */
export function wall(s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, holes: readonly Hole[]) {
  const hs = holes.filter((h) => h[1] > x0 && h[0] < x1 && h[3] > y0 && h[2] < y1).sort((a, c) => a[0] - c[0]);
  // Group overlapping columns of holes.
  let x = x0;
  for (let i = 0; i < hs.length;) {
    const a = Math.max(x0, hs[i][0]);
    let c = hs[i][1], j = i + 1;
    while (j < hs.length && hs[j][0] < c - 1e-4) c = Math.max(c, hs[j++][1]);
    c = Math.min(c, x1);
    F(s, x, a, y0, y1, z);
    const g = hs.slice(i, j);
    if (g.every((h) => Math.abs(h[0] - hs[i][0]) < 1e-4 && Math.abs(h[1] - hs[i][1]) < 1e-4)) {
      let y = y0;
      for (const h of g.sort((p, q) => p[2] - q[2])) { F(s, a, c, y, h[2], z); y = Math.max(y, h[3]); }
      F(s, a, c, y, y1, z);
    } else {
      const ys = [...new Set([y0, y1, ...g.flatMap((h) => [h[2], h[3]])])].filter((y) => y >= y0 && y <= y1).sort((p, q) => p - q);
      for (let r = 0; r + 1 < ys.length; r++) {
        const m = (ys[r] + ys[r + 1]) / 2;
        let xx = a;
        for (const h of g) if (h[2] < m && h[3] > m) { F(s, xx, h[0], ys[r], ys[r + 1], z); xx = h[1]; }
        F(s, xx, c, ys[r], ys[r + 1], z);
      }
    }
    x = c; i = j;
  }
  F(s, x, x1, y0, y1, z);
}
/** Reveals of an opening from z back to z - d. */
export function reveal(s: Surface, [x0, x1, y0, y1]: Hole, z: number, d: number, sill = true) {
  Sd(s, x0, y0, y1, z - d, z, 1); Sd(s, x1, y0, y1, z - d, z, -1);
  Hz(s, x0, x1, z - d, z, y1, false);
  if (sill) Hz(s, x0, x1, z - d, z, y0);
}

/** Shallow sunk panel. The caller cuts `h` out of the wall at z. */
export function sunk(h: Hole, z: number, d = 0.08, s: Surface = K.trim) {
  reveal(s, h, z, d);
  F(K.shade, h[0], h[1], h[2], h[3], z - d);
}

/** Glass pane. style: 0 modelled joinery, 1 3×2, 2 2×3, 3 3×1, 4 1×3. */
export function pane(s: Surface, [x0, x1, y0, y1]: Hole, z: number, style = 0, id = nextRoom()) {
  const q = (m: number) => Math.min(255, Math.max(2, Math.round(m * 20)));
  const packed = q(x1 - x0) + 256 * q(y1 - y0) + 65536 * style;
  b.shade({ glow: packed, phase: elev + 64 * (id % 4000) }, () => Fu(s, x0, x1, y0, y1, z + (lod === 2 ? 0.4 : 0)));
}

/** Mullion or glazing bar. */
export function mull(s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, d = 0.06) {
  F(s, x0, x1, y0, y1, z + d);
  if (!hero) return;
  if (y1 - y0 > x1 - x0) { Sd(s, x0, y0, y1, z, z + d, -1); Sd(s, x1, y0, y1, z, z + d, 1); }
  else { Hz(s, x0, x1, z, z + d, y1); Hz(s, x0, x1, z, z + d, y0, false); }
}
/** Frame around an opening with a grid of bars. */
export function joinery(s: Surface, [x0, x1, y0, y1]: Hole, z: number, nx: number, ny: number, w = 0.07, o = 0.09) {
  mull(s, x0, x0 + o, y0, y1, z); mull(s, x1 - o, x1, y0, y1, z);
  mull(s, x0 + o, x1 - o, y1 - o, y1, z); mull(s, x0 + o, x1 - o, y0, y0 + o, z);
  for (let i = 1; i < nx; i++) { const x = x0 + ((x1 - x0) * i) / nx; mull(s, x - w / 2, x + w / 2, y0 + o, y1 - o, z); }
  for (let i = 1; i < ny; i++) { const y = y0 + ((y1 - y0) * i) / ny; mull(s, x0 + o, x1 - o, y - w / 2, y + w / 2, z, 0.05); }
}
/** Diagonal bar in the wall plane. */
export function diag(s: Surface, a: Vec2, c: Vec2, w: number, z: number, d: number) {
  const dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy), nx = ((-dy / l) * w) / 2, ny = ((dx / l) * w) / 2;
  const P = (p: Vec2, k: number, zz: number): Vec3 => [p[0] + nx * k, p[1] + ny * k, zz];
  poly(s, [P(a, -1, z + d), P(c, -1, z + d), P(c, 1, z + d), P(a, 1, z + d)], [0, 0, 1]);
  if (d > 0 && hero) for (const k of [1, -1]) poly(s, [P(a, k, z), P(c, k, z), P(c, k, z + d), P(a, k, z + d)], [nx * k, ny * k, 0]);
}
/** Row of n X-braced panels. */
export function xrow(x0: number, x1: number, y0: number, y1: number, z: number, n: number, s = K.bit, back = K.shade, model = hero) {
  if (!model) {
    const w = +((x1 - x0) / n).toFixed(2), h = +(y1 - y0).toFixed(2);
    Fu(xskin(w, h, s === K.whiteBit || s === K.white ? 0xd3cfc6 : undefined), x0, x1, y0, y1, z + 0.02, w * n, h);
    return;
  }
  F(back, x0, x1, y0, y1, z);
  const cw = (x1 - x0) / n, t = Math.min(cw, y1 - y0) * 0.13, d = 0.05;
  mull(s, x0, x1, y0, y0 + t, z, d); mull(s, x0, x1, y1 - t, y1, z, d);
  for (let i = 0; i <= n; i++) { const x = Math.min(x1 - t / 2, Math.max(x0 + t / 2, x0 + i * cw)); mull(s, x - t / 2, x + t / 2, y0 + t, y1 - t, z, d); }
  for (let i = 0; i < n; i++) {
    const a = x0 + i * cw + t * 0.6, c = x0 + (i + 1) * cw - t * 0.6;
    diag(s, [a, y0 + t], [c, y1 - t], t * 1.1, z, d * 0.8); diag(s, [a, y1 - t], [c, y0 + t], t * 1.1, z, d * 0.9);
  }
}

/** Disc facing +z, raised by d. */
export function disc(s: Surface, x: number, y: number, z: number, r: number, d: number, n = 12) {
  const ring = (rr: number, zz: number) => Array.from({ length: n }, (_, i): Vec3 => [x + rr * Math.cos((i / n) * 6.2832), y + rr * Math.sin((i / n) * 6.2832), zz]);
  const A = ring(r, z), B = ring(r * 0.9, z + d);
  poly(s, B, [0, 0, 1]);
  if (d > 0) for (let i = 0; i < n; i++) { const j = (i + 1) % n; poly(s, [A[i], A[j], B[j], B[i]], [A[i][0] - x, A[i][1] - y, 0.3]); }
}

/** Bracket: a [z, y] outline extruded across x0..x1. The outline runs from the wall foot out to the tip and back along the top. */
export function bracket(s: Surface, x0: number, x1: number, pts: readonly Vec2[], top: number) {
  run(s, x0, x1, pts);
  const root: Vec2 = [pts[0][0], top];
  for (const [x, k] of [[x0, -1], [x1, 1]] as const) poly(s, [[x, root[1], root[0]], ...pts.map(([z, y]): Vec3 => [x, y, z])], [k, 0, 0]);
}

/** Thin vertical rod. */
export function rod(s: Surface, x: number, y0: number, y1: number, z: number, w = 0.04) {
  F(s, x - w / 2, x + w / 2, y0, y1, z); Sd(s, x, y0, y1, z - w / 2, z + w / 2, 1); Sd(s, x, y0, y1, z - w / 2, z + w / 2, -1); Bk(s, x - w / 2, x + w / 2, y0, y1, z);
}
export const globe = (s: Surface, x: number, y: number, z: number, r: number, n = 8) => { b.ellipsoid(s, [x, y, z], r, n, Math.max(3, n >> 1)); };

/** Triangular pediment over [x-a, x+a]. */
export function pediment(s: Surface, x: number, y: number, a: number, z: number, d: number, rise = a * 0.4) {
  bev(s, x - a, x + a, y, y + 0.18, z, z + d + 0.06);
  const y1 = y + 0.18, zi = z + d * 0.7;
  poly(s, [[x - a + 0.1, y1, zi], [x + a - 0.1, y1, zi], [x, y1 + rise, zi]], [0, 0, 1]);
  for (const k of [-1, 1]) {
    const A: Vec3 = [x + k * a, y1, z + d + 0.06], C: Vec3 = [x, y1 + rise + 0.02, z + d + 0.06], t = 0.16;
    const up = (p: Vec3, zz = p[2]): Vec3 => [p[0], p[1] + t, zz], at = (p: Vec3, zz: number): Vec3 => [p[0], p[1], zz];
    poly(s, [A, C, up(C), up(A)], [0, 0, 1]);
    poly(s, [up(A), up(C), up(C, z), up(A, z)], [0, 1, 0]);
    poly(s, [A, C, at(C, zi), at(A, zi)], [0, -1, 0]);
  }
}

/** Turned balustrade from x0 to x1 on y, front face at z. */
export function balustrade(x0: number, x1: number, y: number, h: number, z: number, s: Surface = K.white, bit: Surface = K.whiteBit, far?: Surface) {
  const d = 0.3;
  if (lod === 2) { F(s, x0, x1, y, y + h, z); return; }
  if (lod === 1) {
    Fu(far ?? s, x0, x1, y, y + h, z); Bk(far ?? s, x0, x1, y, y + h, z - d); Hz(s, x0, x1, z - d, z, y + h);
    return;
  }
  const lo = h * 0.16, hi = h * 0.16;
  box(s, x0, x1, y, y + lo, z - d, z, 'ftk');
  box(s, x0, x1, y + h - hi, y + h, z - d - 0.05, z + 0.05, 'ftbk');
  const n = Math.max(2, Math.round((x1 - x0) / 0.34)), c = (x1 - x0) / n, bh = h - lo - hi, zc = z - d / 2;
  const P: Vec2[] = [[0.1, 0], [0.12, 0.35], [0.06, 0.8], [0.09, 1]];
  const prof = P.map(([r, t]): Vec2 => [r, t * bh]);
  for (let i = 0; i < n; i++) b.lathe(bit, prof, x0 + (i + 0.5) * c, y + lo, zc, hero ? 5 : 4, { from: Math.PI / 4, to: Math.PI / 4 + Math.PI * 2 });
}

/** Upholstered block with rounded corners and a rolled top edge. `n` segments per corner. */
export function soft(s: Surface, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.08, n = 2, lean = 0) {
  const hw = w / 2, hd = d / 2, rr = Math.min(r, hw * 0.9, hd * 0.9), top = Math.min(rr, h * 0.45);
  const ring = (ins: number, yy: number): Vec3[] => {
    const out: Vec3[] = [], k = Math.max(rr - ins, 0.005), dz = lean * (yy / h);
    for (let c = 0; c < 4; c++) {
      const cx = (c === 0 || c === 3 ? 1 : -1) * (hw - rr), cz = (c < 2 ? 1 : -1) * (hd - rr);
      for (let i = 0; i <= n; i++) { const a = ((c + i / n) * Math.PI) / 2; out.push([x + cx + Math.cos(a) * k, y + yy, z + cz + Math.sin(a) * k + dz]); }
    }
    return out;
  };
  const R = n > 1 ? [ring(0, 0), ring(0, h - top), ring(top * 0.35, h - top * 0.3), ring(top, h)] : [ring(0, 0), ring(0, h - top), ring(top * 0.8, h)];
  if (n > 1) { b.loft(s, R, { capEnd: s, smooth: 80 }); return; }
  // Cheaper form: one shared ring strip with leaning normals.
  b.begin(s);
  const A = R[0], m = A.length, ids: number[] = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i < m; i++) {
    const p = R[j][i], c = i >> 1, a = ((c + (i & 1)) * Math.PI) / 2, up = j === 2 ? 0.8 : j === 1 ? 0.25 : -0.2;
    ids.push(v(p[0], p[1], p[2], Math.cos(a) * (1 - Math.abs(up) * 0.5), up, Math.sin(a) * (1 - Math.abs(up) * 0.5), i * 0.2, p[1]));
  }
  for (let j = 0; j < 2; j++) for (let i = 0; i < m; i++) { const k = (i + 1) % m; q4(ids[j * m + k], ids[j * m + i], ids[(j + 1) * m + i], ids[(j + 1) * m + k]); }
  for (let i = 1; i < m - 1; i++) b.tri(ids[2 * m], ids[2 * m + i + 1], ids[2 * m + i]);
}
