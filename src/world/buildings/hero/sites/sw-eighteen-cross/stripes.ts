// Striped cladding drawn by the shader's filtered joint lines, so fine ribs settle to their average tone at a distance.
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { crs, nrm, profN, sub } from './kit';
import type { Hole, Kit, Prof } from './kit';

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const ease = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
export const steps = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const rgb = (h: Hex) => [1, 3, 5].map((i) => toLin(parseInt(h.slice(i, i + 2), 16) / 255));
const hex = (c: number[]) => ('#' + c.map((v) => Math.round(255 * Math.min(1, Math.max(0, toSrgb(v)))).toString(16).padStart(2, '0')).join('')) as Hex;
/** Colour scaled in linear light. */
export const scale = (h: Hex, k: number): Hex => hex(rgb(h).map((v) => v * k));
/** Blend of two colours in linear light. */
export const blend = (a: Hex, b: Hex, t: number): Hex => { const B = rgb(b); return hex(rgb(a).map((v, i) => v + (B[i] - v) * t)); };

/** A striped pattern: `base` is the lit stripe, gaps between stripes are darkened by `k`. */
export interface Stripes {
  base: HeroSurface;
  k: number;
  /** Cross courses [pitch, share of the pitch that is gap], in metres. */
  cross?: [number, number];
}
/** Adjusts a pattern along a taper; `t` runs 0..1. */
export type Grade = (S: Stripes, t: number) => Stripes;

/** Pattern units per cell. */
export const U = 0.8;

/** Surface whose stripes fill `share` of each cell, and the factor from metres to v. */
export function striped(S: Stripes, share: number): { surf: HeroSurface; vs: number } {
  const w = Math.round(U * (1 - Math.min(0.98, Math.max(0, share))) * 1000) / 1000;
  if (!S.cross) return { surf: { ...S.base, joints: [U, 0, w, S.k] }, vs: 1 };
  const pv = Math.round((w / S.cross[1]) * 1000) / 1000;
  return { surf: { ...S.base, joints: [U, pv, w, S.k] }, vs: pv / S.cross[0] };
}

/** Arc coordinate of each profile point, equal to height on the upright part. */
export function arcV(p: Prof): number[] {
  const v = [0]; for (let i = 1; i < p.length; i++) v.push(v[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const o = p[p.length - 1][1] - v[v.length - 1]; return v.map((q) => q + o);
}

/** Grid of quads; rows run along the profile, columns across. */
export class Sheet {
  pos: Vec3[] = []; n: Vec3[] = []; uv: Vec2[] = []; idx: number[] = [];
  /** Adds a patch of `rows` x `cols` vertices. */
  patch(rows: number, cols: number, at: (i: number, j: number) => [Vec3, Vec3, Vec2]) {
    const o = this.pos.length;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const [p, n, uv] = at(i, j); this.pos.push(p); this.n.push(n); this.uv.push(uv); }
    for (let i = 0; i + 1 < rows; i++) for (let j = 0; j + 1 < cols; j++) {
      const a = o + i * cols + j, b = a + 1, c = a + cols + 1, d = a + cols;
      const g = crs(sub(this.pos[b], this.pos[a]), sub(this.pos[c], this.pos[a])), g2 = crs(sub(this.pos[c], this.pos[a]), sub(this.pos[d], this.pos[a]));
      const N = this.n[a], s = (g[0] + g2[0]) * N[0] + (g[1] + g2[1]) * N[1] + (g[2] + g2[2]) * N[2];
      // the rotated order keeps a lone quad from being read as a panel
      if (s >= 0) this.idx.push(b, c, d, b, d, a); else this.idx.push(a, c, b, a, d, c);
    }
    return this;
  }
  emit(k: Kit) { if (this.idx.length) k.m.raw(this.pos, this.n, this.uv, this.idx); }
}

const nrmAt = (f: HeroFrame, prof: Prof, i: number): Vec3 => {
  const [nd, nh] = profN(prof, i);
  return nrm([f.n[0] * nd, nh, f.n[1] * nd]);
};
const posAt = (k: Kit, f: HeroFrame, prof: Prof, i: number, s: number, off: number): Vec3 => {
  const [nd, nh] = profN(prof, i), [d, h] = prof[i];
  return k.p(f, s, h + nh * off, d + nd * off);
};

/** Even stripes over a swept band. `cell` is the width of one cell; a gap is centred on `s0`. */
export function even(k: Kit, f: HeroFrame, S: Stripes, share: number, prof: Prof, s0: number, a: number, b: number, cell: number, off = 0, V = arcV(prof)) {
  if (b - a < 1e-3 || prof.length < 2) return;
  const { surf, vs } = striped(S, share);
  k.use(surf);
  new Sheet().patch(prof.length, 2, (i, j) => { const s = j ? b : a; return [posAt(k, f, prof, i, s, off), nrmAt(f, prof, i), [((s - s0) / cell) * U, V[i] * vs]]; }).emit(k);
}

/** Even stripes on a flat wall around openings stacked in one column. */
export function evenWall(k: Kit, f: HeroFrame, S: Stripes, share: number, s0: number, h0: number, s1: number, h1: number, cell: number, d: number, holes: Hole[] = []) {
  const R = (a: number, lo: number, b: number, hi: number) => { if (hi - lo > 1e-3) even(k, f, S, share, [[0, lo], [0, hi]], s0, a, b, cell, d, [lo, hi]); };
  let y = h0;
  for (const [a, lo, b, hi] of holes) {
    if (hi <= h0 || lo >= h1) continue;
    R(s0, y, s1, lo); R(s0, Math.max(lo, y), a, Math.min(hi, h1)); R(b, Math.max(lo, y), s1, Math.min(hi, h1));
    y = hi;
  }
  R(s0, y, s1, h1);
}

/** Stripes whose share changes up a flat wall, drawn in many short bands so that every quad keeps even UVs. */
export function tapered(k: Kit, f: HeroFrame, S: Stripes, s0: number, a: number, b: number, h0: number, h1: number, cell: number, sh: (h: number) => number, bands: number, d = 0, grade?: Grade) {
  for (let r = 0; r < bands; r++) {
    const lo = h0 + ((h1 - h0) * r) / bands, hi = h0 + ((h1 - h0) * (r + 1)) / bands;
    even(k, f, grade ? grade(S, (r + 0.5) / bands) : S, sh((lo + hi) / 2), [[0, lo], [0, hi]], s0, a, b, cell, d, [lo, hi]);
  }
}

/** Flat quad with explicit UVs in the facade plane. */
export function face4(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, u0 = s0, v0 = h0, su = 1, sv = 1) {
  if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
  const n: Vec3 = [f.n[0], 0, f.n[1]];
  new Sheet().patch(2, 2, (i, j) => { const s = j ? s1 : s0, h = i ? h1 : h0; return [k.p(f, s, h, d), n, [(s - u0) * su, (h - v0) * sv]]; }).emit(k);
}
