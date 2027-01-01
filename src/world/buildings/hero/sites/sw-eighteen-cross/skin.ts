// Baked interior and inlay tiles mapped onto the modelled geometry.
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { N3, T3, crs, nrm, profN, sub } from './kit';
import type { Hole, Kit, Prof } from './kit';
import { LAY } from './layout';
import { TUNE } from './tune';

export const lit = (tile: string, glow: number, glowColor: Hex = TUNE.wash, o: Partial<HeroSurface> = {}): HeroSurface =>
  ({ mat: 'paint', tint: '#7a786c', rough: 0.5, sculpt: tile, glow, glowColor, bounce: 0.25, ...o });
export const room = (name: string, k = 1, glowColor: Hex = '#fff4e8'): HeroSurface => ({ mat: 'paint', tint: '#6a5a48', sculpt: 'in_' + name, glow: TUNE.shop * k, glowColor, indoor: k < 0.5 ? 0.05 : 0.25 });

type TileName = keyof typeof LAY.TILES;
/** Maps facade metres onto a tile that repeats every `w` metres across. */
export function repOf(tile: TileName, s0: number, w: number): Map1 {
  const [tw, v0, v1] = LAY.TILES[tile];
  return { u: (s) => ((s - s0) / w) * tw, v: (h) => (h - v0) / (v1 - v0) };
}
/** Maps facade metres onto one copy of a tile. */
export function mapOf(tile: TileName, s0: number, w?: number): Map1 {
  const [tw, v0, v1] = LAY.TILES[tile], W = w ?? tw;
  return { u: (s) => (s - s0) / W, v: (h) => (h - v0) / (v1 - v0) };
}
/** Swept band carrying a mapped tile. */
export function sweep(k: Kit, f: HeroFrame, prof: Prof, a: number, b: number, M: Map1, V: number[], off = 0) {
  const A: Vec3[] = [], B: Vec3[] = [], N: Vec3[] = [], ua: Vec2[] = [], ub: Vec2[] = [];
  prof.forEach(([d, h], i) => {
    const [nd, nh] = profN(prof, i);
    A.push(k.p(f, a, h + nh * off, d + nd * off)); B.push(k.p(f, b, h + nh * off, d + nd * off));
    N.push([f.n[0] * nd, nh, f.n[1] * nd]); ua.push([M.u(a), M.v(V[i])]); ub.push([M.u(b), M.v(V[i])]);
  });
  k.strip(A, B, N, ua, ub);
}
/** Mapped wall around openings stacked in one column. */
export function twall(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, M: Map1, holes: Hole[]) {
  let y = h0;
  for (const [a, lo, b, hi] of holes) {
    if (hi <= h0 || lo >= h1) continue;
    trect(k, f, s0, y, s1, lo, d, M); trect(k, f, s0, Math.max(lo, y), a, Math.min(hi, h1), d, M); trect(k, f, b, Math.max(lo, y), s1, Math.min(hi, h1), d, M);
    y = hi;
  }
  trect(k, f, s0, y, s1, h1, d, M);
}

/** Maps facade metres to tile coordinates. */
export interface Map1 { u: (s: number) => number; v: (h: number) => number }
export const uvMap = (s0: number, h0: number, s1: number, h1: number, r: [number, number, number, number] = [0, 0, 1, 1]): Map1 =>
  ({ u: (s) => r[0] + ((s - s0) / (s1 - s0)) * (r[2] - r[0]), v: (h) => r[1] + ((h - h0) / (h1 - h0)) * (r[3] - r[1]) });

/** Swept band with one tile stretched across its width; `v` gives the coordinate along it. */
export function stretch(k: Kit, f: HeroFrame, prof: Prof, edge: (i: number) => [number, number], v: (i: number) => number, off = 0, u0 = 0, u1 = 1) {
  const A: Vec3[] = [], B: Vec3[] = [], N: Vec3[] = [], ua: Vec2[] = [], ub: Vec2[] = [];
  prof.forEach(([d, h], i) => {
    const [nd, nh] = profN(prof, i), [a, b] = edge(i);
    A.push(k.p(f, a, h + nh * off, d + nd * off)); B.push(k.p(f, b, h + nh * off, d + nd * off));
    N.push([f.n[0] * nd, nh, f.n[1] * nd]); ua.push([u0, v(i)]); ub.push([u1, v(i)]);
  });
  k.strip(A, B, N, ua, ub);
}

/** Any quad with explicit UVs, facing `toward`. */
export function tq(k: Kit, P: Vec3[], uv: Vec2[], toward: Vec3) {
  let n = nrm(crs(sub(P[1], P[0]), sub(P[3], P[0])));
  const flip = n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0;
  if (flip) n = [-n[0], -n[1], -n[2]];
  k.m.raw(P, [n, n, n, n], uv, flip ? [0, 2, 1, 0, 3, 2] : [1, 2, 3, 1, 3, 0]);
}
export function trect(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, M: Map1 = uvMap(s0, h0, s1, h1)) {
  if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
  const q: [number, number][] = [[s0, h0], [s1, h0], [s1, h1], [s0, h1]];
  tq(k, q.map(([s, h]) => k.p(f, s, h, d)), q.map(([s, h]) => [M.u(s), M.v(h)] as Vec2), N3(f));
}
/** A room behind an opening, lined with interior pictures. The wall at s0 faces arriving traffic and shows the middle of the picture. */
export function photoRoom(k: Kit, f: HeroFrame, o: Hole, d: number, depth: number, surf: HeroSurface, flip = false, fold = 0.5, side: HeroSurface = surf) {
  const [s0, h0, s1, h1] = o, b = d - depth, U = (u: number) => (flip ? 1 - u : u), hgt = h1 - h0;
  const P = (s: number, h: number, q: number) => k.p(f, s, h, q);
  const vb = 0.08, vt = 0.94;
  // share of the picture's width that keeps its 16:9 proportions on each wall
  const sw = Math.min(1, depth / (hgt * 1.6)), bw = Math.min(1, (s1 - s0) / (hgt * 1.78));
  const b0 = (1 - bw) / 2, q0 = Math.min(1 - sw, Math.max(0, fold - sw / 2));
  k.use(side);
  tq(k, [P(s0, h0, d), P(s0, h0, b), P(s0, h1, b), P(s0, h1, d)], [[U(q0), 0.02], [U(q0 + sw), 0.02], [U(q0 + sw), 0.98], [U(q0), 0.98]], T3(f));
  k.use(surf);
  tq(k, [P(s0, h0, b), P(s1, h0, b), P(s1, h1, b), P(s0, h1, b)], [[U(b0), vb], [U(b0 + bw), vb], [U(b0 + bw), vt], [U(b0), vt]], N3(f));
  tq(k, [P(s1, h0, b), P(s1, h0, d), P(s1, h1, d), P(s1, h1, b)], [[U(0.9), vb], [U(1), 0], [U(1), 1], [U(0.9), vt]], T3(f, -1));
  tq(k, [P(s0, h0, d), P(s1, h0, d), P(s1, h0, b), P(s0, h0, b)], [[U(0.2), 0], [U(0.8), 0], [U(0.8), 0.12], [U(0.2), 0.12]], [0, 1, 0]);
  tq(k, [P(s0, h1, b), P(s1, h1, b), P(s1, h1, d), P(s0, h1, d)], [[U(0.2), 0.9], [U(0.8), 0.9], [U(0.8), 1], [U(0.2), 1]], [0, -1, 0]);
}

/** A shallow showroom. Its back wall leans toward arriving traffic and keeps the car clear of the nearer pier. */
export function showRoom(k: Kit, f: HeroFrame, o: Hole, d: number, surf: HeroSurface) {
  const [s0, h0, s1, h1] = o, P = (s: number, h: number, q: number) => k.p(f, s, h, q);
  const qa = d - 3.0, qb = d - 1.0, u0 = 0.12, u1 = 1.0;
  k.use(surf);
  tq(k, [P(s0, h0, qa), P(s1, h0, qb), P(s1, h1, qb), P(s0, h1, qa)], [[u0, 0.04], [u1, 0.04], [u1, 0.96], [u0, 0.96]], N3(f));
  tq(k, [P(s0, h0, d), P(s0, h0, qa), P(s0, h1, qa), P(s0, h1, d)], [[0, 0.04], [0.25, 0.04], [0.25, 0.96], [0, 0.96]], T3(f));
  tq(k, [P(s1, h0, qb), P(s1, h0, d), P(s1, h1, d), P(s1, h1, qb)], [[0.9, 0.04], [1, 0.04], [1, 0.96], [0.9, 0.96]], T3(f, -1));
  tq(k, [P(s0, h0, d), P(s1, h0, d), P(s1, h0, qb), P(s0, h0, qa)], [[0.2, 0], [0.8, 0], [0.8, 0.1], [0.2, 0.1]], [0, 1, 0]);
  tq(k, [P(s0, h1, qa), P(s1, h1, qb), P(s1, h1, d), P(s0, h1, d)], [[0.2, 0.9], [0.8, 0.9], [0.8, 1], [0.2, 1]], [0, -1, 0]);
}

/** Shop name on a fascia strip. */
export function fascia(k: Kit, f: HeroFrame, name: string, c: number, h0: number, h1: number, d: number, w = 3.8) {
  const i = LAY.FASCIA.indexOf(name), n = LAY.FASCIA.length;
  if (i < 0) return;
  k.use(lit('fascia', 0.7, '#fff0dc', { tint: '#161514', bounce: 0 }));
  trect(k, f, c - w / 2, h0, c + w / 2, h1, d, uvMap(c - w / 2, h0, c + w / 2, h1, [0, 1 - (i + 1) / n, 1, 1 - i / n]));
}
