// Frames and small fittings.
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import { ART } from './art';
import type { Kit } from './kit';
import { LEN, P } from './layout';
import { COOL, lamp, M, paint } from './look';

export const fr = (u0: number, v0: number, u1: number, v1: number) => frameOn(P(u0, v0), P(u1, v1));
export const ring = (pts: Vec2[]) => pts.map((p) => P(p[0], p[1]));
export const rectR = (u0: number, v0: number, u1: number, v1: number) => ring([[u0, v1], [u1, v1], [u1, v0], [u0, v0]]);
export const edges = (r: Vec2[]) => r.map((a, i) => frameOn(a, r[(i + 1) % r.length]));
export const on = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const sub = (f: HeroFrame, s: number, d = 0, len = f.len - s): HeroFrame => ({ o: on(f, s, d), t: f.t, n: f.n, len });
/** Frame on the front of the footprint: s = u, d = v. */
export const G = fr(0, 0, LEN, 0);
/** Same frame moved to depth v, so s stays u. */
export const at = (v: number) => sub(G, 0, v);
export const out = (f: HeroFrame, k = 1): Vec3 => [f.n[0] * k, 0, f.n[1] * k];

export function across(f: HeroFrame, s: number, d: number, len: number, dir: number): HeroFrame {
  return dir > 0 ? frameOn(on(f, s, d + len), on(f, s, d)) : frameOn(on(f, s, d), on(f, s, d + len));
}
export function turned(f: HeroFrame, s: number, d: number, a: number): HeroFrame {
  const o = on(f, s, d), c = Math.cos(a), n = Math.sin(a), t: Vec2 = [f.t[0] * c - f.n[0] * n, f.t[1] * c - f.n[1] * n];
  return frameOn(o, [o[0] + t[0], o[1] + t[1]]);
}
export function hash(a: number, b = 0, c = 0) {
  let h = Math.imul(Math.round(a * 10) | 0, 374761393) ^ Math.imul(Math.round(b * 10) | 0, 668265263) ^ Math.imul(Math.round(c * 10) | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Round downlight in a soffit. */
export function down(k: Kit, f: HeroFrame, s: number, d: number, h: number, col: Hex = COOL, glow = 1.3, indoor = false, r = 0.09) {
  if (!k.near) return;
  k.use({ ...lamp(col, glow, '#e8e8e4'), bounce: 0.5, ...(indoor ? { indoor: 0.7 } : { fill: 0.2 }) });
  if (indoor) k.box(f, s - r, h - 0.08, d - r, s + r, h, d + r, 47);
  else k.floor(f, s - r, d - r, s + r, d + r, h - 0.015, true);
}

export function board(k: Kit, f: HeroFrame, art: string, c: number, h: number, w: number, d: number, glow = 0, o: Partial<HeroSurface> = {}, edge: HeroSurface = M.trim, t = 0.08) {
  const ht = w / ART[art][0];
  if (k.far) return;
  k.use(edge); k.box(f, c - w / 2, h - ht / 2, d, c + w / 2, h + ht / 2, d + t, 60);
  k.pic(art, f, c - w / 2, h - ht / 2, c + w / 2, h + ht / 2, d + t, glow, o);
}

export function cctv(k: Kit, f: HeroFrame, s: number, h: number, d = 0) {
  if (!k.near) return;
  k.use(paint('#d8d6d0')); k.box(f, s - 0.02, h - 0.02, d, s + 0.02, h + 0.02, d + 0.15, 60);
  const g = turned(f, s, d + 0.2, 0.5); k.soft(g, -0.05, h - 0.05, -0.12, 0.05, h + 0.05, 0.12, 0.02, 63);
  k.use(M.void); k.rect(g, -0.03, h - 0.03, 0.03, h + 0.03, 0.125);
}

/** Stainless guard rail. */
export function rail(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d: number) {
  if (!k.near) return;
  const n = Math.max(1, Math.round((s1 - s0) / 1.6));
  k.use(M.steel);
  k.stick(f, [s0, h + 1.0, d], [s1, h + 1.0, d], 0.03, 6);
  k.stick(f, [s0, h + 0.55, d], [s1, h + 0.55, d], 0.018, 4);
  k.stick(f, [s0, h + 0.2, d], [s1, h + 0.2, d], 0.018, 4);
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; k.stick(f, [s, h, d], [s, h + 1.0, d], 0.025, 5); }
}

/** Wall of repeating tiles laid out in a grid. */
export function tiled(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, mats: HeroSurface[], tw: number, th: number) {
  if (!k.near) { k.use(mats[0]); k.rect(f, s0, h0, s1, h1, d); return; }
  const nx = Math.max(1, Math.round((s1 - s0) / tw)), ny = Math.max(1, Math.round((h1 - h0) / th)), w = (s1 - s0) / nx, h = (h1 - h0) / ny;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    k.use(mats[Math.floor(hash(i, j, f.o[0]) * mats.length)]);
    k.rect(f, s0 + i * w, h0 + j * h, s0 + (i + 1) * w, h0 + (j + 1) * h, d);
  }
}
