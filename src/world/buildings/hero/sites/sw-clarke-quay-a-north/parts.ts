// Facade parts: pilasters, courses, balusters, signs and fittings.
import { Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { ART } from './art';
import type { Hole, Kit, P2 } from './kit';
import { dusty, lamp, M, paint, relief, vary, weathered } from './look';

export const out = (f: HeroFrame, k = 1): Vec3 => [f.n[0] * k, 0, f.n[1] * k];
export const plan = (f: HeroFrame, s: number, d: number): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
/** Frame perpendicular to f at s, covering depths d..d+len; faces +s when dir > 0. */
export function across(f: HeroFrame, s: number, d: number, len: number, dir: number): HeroFrame {
  return dir > 0 ? frameOn(plan(f, s, d + len), plan(f, s, d)) : frameOn(plan(f, s, d), plan(f, s, d + len));
}
/** Frame turned by `a` radians about (s, d), with s = 0 at the pivot. */
export function turned(f: HeroFrame, s: number, d: number, a: number): HeroFrame {
  const o = plan(f, s, d), c = Math.cos(a), n = Math.sin(a), t: Vec2 = [f.t[0] * c - f.n[0] * n, f.t[1] * c - f.n[1] * n];
  return frameOn(o, [o[0] + t[0], o[1] + t[1]]);
}
/** The same frame moved `d` outward. */
export const moved = (f: HeroFrame, d: number): HeroFrame => ({ ...f, o: plan(f, 0, d) });

export const rngAt = (f: HeroFrame, s: number, h: number) => new Rng(Math.round(Math.abs(s * 131 + h * 977 + f.o[0] * 17 + f.o[1] * 29)) * 7919 + 7);

/** Seed that shows variant `v` (0..3) of a room set, following the baker's hash. */
export function variant(v: number, salt = 0): number {
  for (let i = 1 + salt * 17; ; i++) {
    const seed = i * 0.37, sd = Math.abs(Math.floor(seed * 7919) % 9973) + 1, x = Math.sin(sd * 127.1 + 311.7) * 43758.5453, r = x - Math.floor(x);
    if (Math.floor(r * 4) === v) return seed;
  }
}

/** Glazing over an interior-mapped room, graded dark by day. */
export function glass(r: Rng, lit = 0, o: Partial<HeroWindow> & { room?: HeroRoom } = {}): HeroWindow {
  return {
    room: 'restaurant', lit, kelvin: r.pick([2700, 3000, 3200]), blind: r.chance(0.3) ? +r.range(0.1, 0.5).toFixed(2) : 0,
    seed: r.int(1, 9000), reflect: +r.range(0.2, 0.35).toFixed(2), depth: 5, tint: '#5c6872',
    grade: { gain: +r.range(0.25, 0.4).toFixed(2), chroma: 0.25, steady: 0.5, recess: [0.2, 0.25] }, ...o,
  };
}

export const arc = (c: number, y: number, rx: number, n: number, a0 = 0, a1 = Math.PI, ry = rx): P2[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [c + Math.cos(a) * rx, y + Math.sin(a) * ry]; });
export const disc = (c: number, y: number, r: number, n = 16): P2[] => arc(c, y, r, n, 0, Math.PI * 2).slice(0, n);

/** Ring band between two radii. */
export function band(k: Kit, f: HeroFrame, c: number, y: number, r0: number, r1: number, d0: number, d1: number, n = 12, a0 = 0, a1 = Math.PI, sq = 1) {
  const A = arc(c, y, r0, n, a0, a1, r0 * sq), B = arc(c, y, r1, n, a0, a1, r1 * sq);
  for (let i = 0; i < n; i++) {
    k.quad(k.p(f, ...A[i], d1), k.p(f, ...B[i], d1), k.p(f, ...B[i + 1], d1), k.p(f, ...A[i + 1], d1));
    if (d1 - d0 < 1e-3 || !k.near) continue;
    const ms = (B[i][0] + B[i + 1][0]) / 2 - c, mh = (B[i][1] + B[i + 1][1]) / 2 - y;
    k.quadT(k.p(f, ...B[i], d0), k.p(f, ...B[i + 1], d0), k.p(f, ...B[i + 1], d1), k.p(f, ...B[i], d1), [f.t[0] * ms, mh, f.t[1] * ms]);
    k.quadT(k.p(f, ...A[i], d0), k.p(f, ...A[i + 1], d0), k.p(f, ...A[i + 1], d1), k.p(f, ...A[i], d1), [-f.t[0] * ms, -mh, -f.t[1] * ms]);
  }
}

/** Slim turned balusters between rails. `cheap` swaps them for a baked run. */
export function balusters(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, ht: number, d: number, m: HeroSurface, rail: HeroSurface = m, cheap = false) {
  if (k.far) return;
  k.use(rail);
  k.box(f, s0, h, d - 0.12, s1, h + 0.08, d, 17); k.box(f, s0, h + ht - 0.08, d - 0.14, s1, h + ht, d + 0.02, 51);
  const a = h + 0.08, l = ht - 0.16, W = s1 - s0;
  if (!k.near || cheap) {
    const n = Math.max(1, Math.round(W / 0.8)); k.use(relief(m, 'balus'));
    for (let i = 0; i < n; i++) k.rect(f, s0 + (W * i) / n, a, s0 + (W * (i + 1)) / n, a + l, d - 0.05);
    return;
  }
  k.use(m);
  const n = Math.round(W / 0.19);
  for (let i = 0; i < n; i++) k.lathe2(f, s0 + ((i + 0.5) * W) / n, d - 0.06, [[0.035, a], [0.048, a + l * 0.3], [0.022, a + l * 0.78], [0.036, a + l]], 5);
}

/** Pilaster with base and capital. */
export function pilaster(k: Kit, f: HeroFrame, c: number, w: number, h0: number, h1: number, m: HeroSurface, p = 0.1, cheap = false) {
  if (k.far) return;
  k.use(m);
  if (cheap || !k.near) { k.box(f, c - w / 2, h0, 0, c + w / 2, h1, p, 13); if (k.near) k.box(f, c - w / 2 - 0.05, h1 - 0.14, 0, c + w / 2 + 0.05, h1, p + 0.05, 61); return; }
  k.soft(f, c - w / 2, h0, 0, c + w / 2, h1, p, 0.025, 13);
  k.use(weathered(m, 0.2)); k.soft(f, c - w / 2 - 0.03, h0, 0, c + w / 2 + 0.03, h0 + 0.2, p + 0.03, 0.02);
  k.use(m);
  k.soft(f, c - w / 2 - 0.02, h1 - 0.26, 0, c + w / 2 + 0.02, h1 - 0.12, p + 0.03, 0.02);
  k.soft(f, c - w / 2 - 0.06, h1 - 0.12, 0, c + w / 2 + 0.06, h1, p + 0.07, 0.02);
}

/** String course or cornice with a few broad steps. */
export function course(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, ht: number, p: number, m: HeroSurface) {
  if (k.far) { if (ht > 0.25) { k.use(m); k.rect(f, s0, h, s1, h + ht, 0.05); } return; }
  k.use(m);
  if (!k.near) { k.box(f, s0, h, 0, s1, h + ht, p, 49); return; }
  k.mould(f, s0, s1, [[0, h], [p * 0.6, h + 0.01], [p * 0.6, h + ht * 0.6], [p, h + ht * 0.72], [p, h + ht]]);
  k.use(dusty(m)); k.quad(k.p(f, s0, h + ht, p), k.p(f, s1, h + ht, p), k.p(f, s1, h + ht + 0.03, 0), k.p(f, s0, h + ht + 0.03, 0));
}

/** Signboard carrying a colour tile at its own aspect inside the given box. */
export function board(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, art: string, bg: Hex, glow = 0.8, t = 0.08) {
  const A = ART[art], H = Math.min(h1 - h0, (s1 - s0) / A), W = H * A, c = (s0 + s1) / 2, m = (h0 + h1) / 2;
  const r: Hole = [c - W / 2, m - H / 2, c + W / 2, m + H / 2];
  k.use(paint(bg));
  if (k.far) { k.rect(f, ...r, d + t); return; }
  k.box(f, r[0] - 0.02, r[1] - 0.02, d, r[2] + 0.02, r[3] + 0.02, d + t, 63);
  k.pic(art, f, ...r, d + t + 0.008, glow);
}

/** Projecting blade sign, readable from both sides. */
export function blade(k: Kit, f: HeroFrame, s: number, h0: number, len: number, art: string, glow = 0.9) {
  if (k.far) return;
  const d = 0.35, h1 = h0 + len / ART[art];
  k.use(M.iron);
  k.box(f, s - 0.07, h0 - 0.02, d - 0.02, s + 0.07, h1 + 0.02, d + len + 0.02, 63);
  if (k.near) for (const h of [h0 + 0.2, h1 - 0.25]) k.box(f, s - 0.025, h, 0, s + 0.025, h + 0.05, d, 60);
  for (const dir of [1, -1]) k.pic(art, across(f, s + dir * 0.07, d, len, dir), 0, h0, len, h1, 0.008, glow);
}

/** Downpipe with a swan neck out to the gutter. */
export function pipe(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, col: Hex, reach = 0, cheap = false) {
  if (!k.near) return;
  const m = paint(col, { wear: 0.4, rough: 0.6 }), d = 0.16, r = 0.06;
  k.use(m);
  if (reach > 0) k.tube(f, [[s, h0, d], [s, h1 - 0.9, d], [s, h1 - 0.6, d + 0.1], [s, h1 - 0.15, reach], [s, h1, reach]], r, cheap ? 5 : 8);
  else k.post(f, s, d, r, h0, h1, cheap ? 5 : 8, r, false);
  if (cheap) return;
  k.use(vary(m, 0.88)); for (let h = h0 + 1.2; h < h1 - 1; h += 2.4) k.box(f, s - 0.09, h, 0, s + 0.09, h + 0.05, d + r + 0.01, 29);
}

export function cctv(k: Kit, f: HeroFrame, s: number, h: number, d = 0) {
  if (!k.near) return;
  k.use(paint('#d8d6d0')); k.box(f, s - 0.02, h - 0.02, d, s + 0.02, h + 0.02, d + 0.15, 60);
  const g = turned(f, s, d + 0.2, 0.5); k.soft(g, -0.05, h - 0.05, -0.12, 0.05, h + 0.05, 0.12, 0.02, 63);
  k.use(M.void); k.rect(g, -0.03, h - 0.03, 0.03, h + 0.03, 0.125);
}

/** Black wall-mounted floodlight with the pool it throws on the facade. */
export function flood(k: Kit, f: HeroFrame, s: number, h: number, col: Hex = '#ffb878', power = 1.0, range = 6, up = 1, d = 0) {
  if (!k.near) return;
  k.use(M.iron); k.box(f, s - 0.02, h - 0.02, d, s + 0.02, h + 0.02, d + 0.16, 60);
  k.soft(f, s - 0.11, h - 0.1, d + 0.14, s + 0.11, h + 0.1, d + 0.26, 0.02, 63);
  k.use(lamp(col, 1.6, '#b8b4ac')); k.floor(f, s - 0.08, d + 0.16, s + 0.08, d + 0.24, h + (up > 0 ? 0.105 : -0.105), up < 0);
  if (power > 0) k.light(k.p(f, s, h + up * 0.4, d + 2.0), col, power * 1.8, range * 1.4, [-f.n[0] * 0.6, up, -f.n[1] * 0.6], 1.05);
}
