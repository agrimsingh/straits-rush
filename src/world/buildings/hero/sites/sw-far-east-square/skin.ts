// Baked curtain walls: relief tiles of frit bands, joints and reflected dusk sky, with light measured per building.
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Kit } from './kit';
import { P } from './parts';
import type { Patch } from './parts';

/** Glow that reproduces the radiance stored in the glazing tiles. */
export const PEAK = 0.25;

export const photo = (tile: string, tint: Hex, k = 1, o: Partial<HeroSurface> = {}): HeroSurface =>
  ({ mat: 'paint', tint, sculpt: tile, wear: 0, weather: 0, detail: 0, glow: PEAK * k, glowColor: '#ffffff', ...o });

/** Quad on a patch, clipped to its edges, with UVs from `uv(s, h)`. */
export function sheetOn(k: Kit, p: Patch, s0: number, h0: number, s1: number, h1: number, uv: (s: number, h: number) => Vec2, o = 0) {
  let a = Math.max(s0, p.l(h0)), b = Math.min(s1, p.r(h0)), c = Math.min(s1, p.r(h1)), e = Math.max(s0, p.l(h1));
  if (b - a < 0.02 && c - e < 0.02) return;
  if (b - a < 0.02) { if (p.l(h0) > s0) a = b - 0.02; else b = a + 0.02; }
  if (c - e < 0.02) { if (p.l(h1) > s0) e = c - 0.02; else c = e + 0.02; }
  const q: Vec3[] = [P(k, p, a, h0, o), P(k, p, b, h0, o), P(k, p, c, h1, o), P(k, p, e, h1, o)];
  const u = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], v = [q[3][0] - q[0][0], q[3][1] - q[0][1], q[3][2] - q[0][2]];
  const n: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
  k.uvq(q[0], q[1], q[2], q[3], [uv(a, h0), uv(b, h0), uv(c, h1), uv(e, h1)], [n[0] / l, n[1] / l, n[2] / l]);
}

/** Stretch a tile once over [s0, h0, s1, h1]. */
export const once = (k: Kit, p: Patch, s0: number, h0: number, s1: number, h1: number) =>
  sheetOn(k, p, s0, h0, s1, h1, (s, h) => [(s - s0) / (s1 - s0), (h - h0) / (h1 - h0)]);

/** Repeat a tile from origin (so, ho), scaled by `ks` across and `kh` up. */
export const tiled = (k: Kit, p: Patch, s0: number, h0: number, s1: number, h1: number, so: number, ho: number, ks = 1, kh = 1) =>
  sheetOn(k, p, s0, h0, s1, h1, (s, h) => [(s - so) * ks, (h - ho) * kh]);

/** Round sleeve wrapped in a baked sheet; u = 0 faces along the frame. */
export function sleeve(k: Kit, f: HeroFrame, s: number, d: number, r: number, h0: number, h1: number, seg: number) {
  const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), n: Vec3 = [f.t[0] * c + f.n[0] * q, 0, f.t[1] * c + f.n[1] * q];
    for (const [h, v] of [[h0, 0], [h1, 1]]) { pos.push(k.p(f, s + c * r, h, d + q * r)); nn.push(n); uv.push([i / seg, v]); }
    if (i < seg) { const b = i * 2; idx.push(b, b + 1, b + 3, b, b + 3, b + 2); }
  }
  // Wind outward whichever way the frame turns.
  const A = pos[0], B = pos[idx[1]], C = pos[idx[2]];
  const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
  const cx = e1[1] * e2[2] - e1[2] * e2[1], cz = e1[0] * e2[1] - e1[1] * e2[0];
  if (cx * nn[0][0] + cz * nn[0][2] < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  k.m.raw(pos, nn, uv, idx);
}

/** Interior strip repeated along a rectangle of a frame. */
export function interior(k: Kit, tile: string, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, gain = 1, shift = 0, ks = 1) {
  k.m.use(photo(tile, '#5a5048', gain));
  const u0 = s0 * ks + shift, u1 = s1 * ks + shift;
  k.uvq(k.p(f, s0, h0, d), k.p(f, s1, h0, d), k.p(f, s1, h1, d), k.p(f, s0, h1, d), [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], [f.n[0], 0, f.n[1]]);
}

/** Horizontal strip repeating along s, with v = 0 at d0 and 1 at d1. */
export function strip(k: Kit, tile: string, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, gain = 1, down = false, shift = 0) {
  k.m.use(photo(tile, '#6a5a52', gain));
  const A = k.p(f, s0, h, d0), B = k.p(f, s1, h, d0), C = k.p(f, s1, h, d1), D = k.p(f, s0, h, d1), u0 = s0 + shift, u1 = s1 + shift;
  if (down) k.uvq(A, B, C, D, [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], [0, -1, 0]);
  else k.uvq(D, C, B, A, [[u0, 1], [u1, 1], [u1, 0], [u0, 0]], [0, 1, 0]);
}

/** One tile stretched over a horizontal rectangle, seen from below. */
export function under(k: Kit, tile: string, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, gain = 1) {
  k.m.use(photo(tile, '#6a7478', gain));
  k.uvq(k.p(f, s0, h, d0), k.p(f, s1, h, d0), k.p(f, s1, h, d1), k.p(f, s0, h, d1), [[0, 0], [1, 0], [1, 1], [0, 1]], [0, -1, 0]);
}

/** One room of an interior tile fitted to each stretch of about 6.4 m. */
export function rooms(k: Kit, tile: string, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, gain = 1, flip = false) {
  k.m.use(photo(tile, '#6a5c50', gain));
  const n = Math.max(1, Math.round((s1 - s0) / 6.8)), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w, b = a + w, [u0, u1] = (i % 2 === 1) !== flip ? [6.4, 0] : [0, 6.4];
    k.uvq(k.p(f, a, h0, d), k.p(f, b, h0, d), k.p(f, b, h1, d), k.p(f, a, h1, d), [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], [f.n[0], 0, f.n[1]]);
  }
}
