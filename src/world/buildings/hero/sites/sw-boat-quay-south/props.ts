// Street and dining furniture.
import { Rng, shadeHex } from '../../../core/geom';
import type { Hex, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { ART } from './art';
import type { Kit } from './kit';
import { lamp, M, paint } from './look';
import { disc, out, turned } from './parts';

export type Fin = (m: HeroSurface) => HeroSurface;
export type Chair = 'bistro' | 'slat' | 'tub';
const same: Fin = (m) => m;

/** Dining chair at (s, d); its back is toward +s of the turned frame. */
export function chair(k: Kit, f: HeroFrame, s: number, d: number, h: number, a: number, seat: HeroSurface, leg: HeroSurface, kind: Chair = 'bistro') {
  const g = turned(f, s, d, a), T: Vec3 = [g.t[0], 0, g.t[1]];
  k.use(seat);
  k.box(g, -0.21, h + 0.42, -0.21, 0.21, h + 0.47, 0.21, 31);
  if (kind === 'tub') {
    // Upholstered shell wrapping the seat.
    k.grid(g, 6, 1, (u, v) => { const t = (u - 0.5) * 3.6, R = 0.23 + v * 0.04; return [Math.cos(t) * R, h + 0.45 + v * (0.2 + 0.2 * Math.cos(t * 0.8)), Math.sin(t) * R]; }, T, true);
  } else if (kind === 'slat') {
    for (const q of [-0.13, 0, 0.13]) k.box(g, 0.2, h + 0.55, q - 0.035, 0.22, h + 0.85, q + 0.035, 12);
    k.box(g, 0.19, h + 0.82, -0.21, 0.23, h + 0.92, 0.21, 63);
  } else k.grid(g, 3, 1, (u, v) => { const q = u * 2 - 1; return [0.2 + 0.06 * (1 - q * q) + v * 0.04, h + 0.64 + v * 0.22, q * 0.21]; }, T, true);
  k.use(leg);
  for (const q of [-0.18, 0.18]) {
    k.stick(g, [-0.2, h, q * 1.1], [-0.17, h + 0.43, q], 0.018, 3);
    k.stick(g, [0.23, h, q * 1.1], [0.21, h + (kind === 'tub' ? 0.43 : 0.86), q], 0.018, 3);
  }
}

export interface TableO { round?: boolean; fin?: Fin; four?: boolean; a?: number; seed?: number; cloth?: boolean; big?: number; lazy?: boolean; seat2?: HeroSurface; kind?: Chair; /** Dishes and drinks laid out. */ set?: boolean; /** Leave out the first chair, for banquettes. */ skip?: boolean }

export function table(k: Kit, f: HeroFrame, s: number, d: number, h: number, top: HeroSurface, seat: HeroSurface, leg: HeroSurface, o: TableO = {}) {
  const fin = o.fin ?? same, r = new Rng((o.seed ?? 1) * 131 + Math.round(s * 50 + d * 70)), a = (o.a ?? 0) + r.range(-0.08, 0.08), g = turned(f, s, d, a);
  k.use(top);
  const R0 = o.big ?? 0.42, y = h + 0.76;
  if (o.round) k.lathe2(g, 0, 0, [[R0, h + 0.72], [R0, y], [0.001, y]], o.big ? 18 : 12);
  else if (o.cloth) {
    // Tablecloth falling over the edges; the corners hang lowest.
    k.floor(g, -0.4, -0.4, 0.4, 0.4, y);
    for (let i = 0; i < 4; i++) { const q = turned(f, s, d, a + (i * Math.PI) / 2); k.grid(q, 6, 1, (u, v) => { const e = Math.abs(u * 2 - 1), o2 = 0.4 + (1 - v) * 0.04, fall = 0.14 + 0.2 * e * e; return [(u * 2 - 1) * o2, y - (1 - v) * fall, o2 + (1 - v) * (1 - e) * 0.03 * Math.sin(u * 19)]; }, out(q)); }
  } else k.box(g, -0.38, h + 0.72, -0.4, 0.38, y, 0.4, 63);
  if (o.lazy) k.lathe2(g, 0, 0, [[R0 * 0.55, y], [R0 * 0.55, y + 0.04], [0.001, y + 0.04]], 14);
  k.use(leg); k.post(g, 0, 0, 0.035, h, h + 0.72, 5, 0.035, false); k.post(g, 0, 0, 0.22, h, h + 0.03, 6, 0.18);
  const n = o.lazy ? 6 : o.four ? 4 : 2;
  k.use(fin(paint('#e2ded6', { rough: 0.4 })));
  for (let i = 0; i < n; i++) { const t = (i * Math.PI * 2) / n + (o.four ? 0.6 : 0), q = o.lazy ? R0 * 0.78 : 0.24; k.post(g, Math.cos(t) * q, -Math.sin(t) * q, 0.11, y, y + 0.012, 7); }
  if (o.set) {
    // Drinks, a shared dish, condiments and a table card.
    k.use(fin(paint(r.pick<Hex>(['#c88a2a', '#b8c4c0', '#6a2a24']), { rough: 0.3 })));
    for (const q of [-1, 1]) k.post(g, q * 0.16, q * 0.2, 0.03, y, y + 0.13, 6, 0.038);
    if (r.chance(0.7)) { k.use(fin(paint('#e2ded6'))); k.box(g, -0.1, y, -0.1, 0.1, y + 0.03, 0.1, 15); k.art(r.chance(0.5) ? 'dish' : 'dish2', 0.1, o.fin ? { indoor: 1 } : {}); k.floor(g, -0.1, -0.1, 0.1, 0.1, y + 0.03); }
    k.use(fin(paint('#8a2a22'))); k.post(g, 0.02, -0.28, 0.025, y, y + 0.14, 5, 0.02);
    k.use(fin(paint('#d8d0c0'))); k.box(g, -0.05, y, 0.24, 0.05, y + 0.08, 0.32, 31);
    k.use(fin(paint('#2a2a2a'))); k.box(g, -0.005, y, 0.12, 0.005, y + 0.2, 0.24, 12);
  } else if (!o.lazy) { k.use(fin(paint(r.pick<Hex>(['#5a3a2c', '#3c4a3a', '#b0a48c'])))); k.post(g, 0, -0.24, 0.035, y, y + 0.18, 5, 0.02); }
  for (let i = o.skip ? 1 : 0; i < n; i++) {
    const b = a + (i * Math.PI * 2) / n + (o.four ? 0.6 : 0), R = R0 + 0.2 + r.range(-0.04, 0.06);
    const [x, , z] = k.p(turned(f, s, d, b), R, 0, 0), dx = x - f.o[0], dz = z - f.o[1];
    // Convert back into f's (possibly skewed) coordinates.
    const det = f.t[0] * f.n[1] - f.t[1] * f.n[0];
    chair(k, f, (dx * f.n[1] - dz * f.n[0]) / det, (f.t[0] * dz - f.t[1] * dx) / det, h, b + r.range(-0.2, 0.2), i % 2 && o.seat2 ? o.seat2 : seat, leg, o.kind);
  }
}

export function stool(k: Kit, f: HeroFrame, s: number, d: number, h: number, seat: HeroSurface, leg: HeroSurface) {
  k.use(seat); k.lathe2(f, s, d, [[0.17, h + 0.72], [0.17, h + 0.78], [0.001, h + 0.78]], 8);
  k.use(leg); k.post(f, s, d, 0.025, h, h + 0.72, 4, 0.025, false); k.post(f, s, d, 0.17, h, h + 0.03, 6, 0.14);
}

const glowOf = (c: Hex, g: number, tint: Hex, indoor: boolean): HeroSurface => (indoor ? { ...lamp(c, g, tint), indoor: 1 } : lamp(c, g, tint));

export function pendant(k: Kit, f: HeroFrame, s: number, d: number, ceil: number, drop: number, glow: Hex, r = 0.17, shade: HeroSurface = M.iron, indoor = true) {
  const y = ceil - drop;
  k.use(M.iron); k.post(f, s, d, 0.01, y, ceil, 3, 0.01, false);
  k.use(shade); k.lathe2(f, s, d, [[r, y - 0.18], [r * 0.7, y - 0.07], [0.03, y]], 10);
  k.use(glowOf(glow, 1.5, '#efe4cc', indoor)); k.lathe2(f, s, d, [[0.001, y - 0.25], [r * 0.45, y - 0.22], [r * 0.9, y - 0.17]], 8);
}

/** Glowing drum shade hung from the ceiling. */
export function drum(k: Kit, f: HeroFrame, s: number, d: number, ceil: number, drop: number, glow: Hex, r = 0.24) {
  const y = ceil - drop;
  k.use(M.iron); k.post(f, s, d, 0.01, y, ceil, 3, 0.01, false);
  k.use(glowOf(glow, 0.8, '#e4d2ae', true)); k.lathe2(f, s, d, [[0.001, y - 0.2], [r, y - 0.2], [r, y]], 14);
}

/** Ribbed paper lantern. */
export function lantern(k: Kit, f: HeroFrame, s: number, d: number, ceil: number, drop: number, glow: Hex = '#ff7a00', r = 0.16, indoor = false) {
  const y = ceil - drop, L = r * 2.6;
  k.use(M.iron); k.post(f, s, d, 0.01, y, ceil, 3, 0.01, false); k.post(f, s, d, r * 0.5, y - 0.03, y, 6, r * 0.5, false);
  k.use(glowOf(glow, indoor ? 0.5 : 0.8, '#e0701a', indoor));
  k.lathe2(f, s, d, [[0.001, y - L], [r * 0.55, y - L], [r * 0.95, y - L * 0.75], [r, y - L * 0.5], [r * 0.95, y - L * 0.25], [r * 0.5, y - 0.03]], 8);
}

/** Bare bulb on a flex. */
export function bulb(k: Kit, f: HeroFrame, s: number, d: number, ceil: number, drop: number, glow: Hex = '#ffb060', indoor = false) {
  const y = ceil - drop;
  k.use(M.iron); k.post(f, s, d, 0.008, y, ceil, 3, 0.008, false);
  k.use(glowOf(glow, 2.2, '#e8d8b8', indoor)); k.lathe2(f, s, d, [[0.001, y - 0.12], [0.05, y - 0.07], [0.02, y]], 6);
}

/** Free-standing photo menu: a lightbox on a foot, or a shorter board on legs. */
export function menu(k: Kit, f: HeroFrame, s: number, d: number, h: number, a: number, art: string, ht = 1.6) {
  if (!k.near) return;
  const g = turned(f, s, d, a), w = (ht * ART[art][4]) / 2, tall = ht > 1.3, y0 = h + (tall ? 0.15 : 0.6), y1 = y0 + ht;
  k.use(M.iron);
  k.box(g, -w - 0.03, y0 - 0.03, -0.05, w + 0.03, y1 + 0.03, 0.05, 63);
  k.box(g, -w * 0.8, h, -0.2, w * 0.8, h + 0.06, 0.2, 31);
  for (const q of [-w * 0.6, w * 0.6]) k.box(g, q - 0.02, h, -0.02, q + 0.02, y0, 0.02, 15);
  for (const q of [g, turned(g, 0, 0, Math.PI)]) k.pic(art, q, -w, y0, w, y1, 0.058, 0.45, { rough: 0.4, tint: '#e4e0da' });
}

/** Host stand with a printed front. */
export function host(k: Kit, f: HeroFrame, s: number, d: number, h: number, a: number, art: string) {
  if (!k.near) return;
  const g = turned(f, s, d, a);
  k.use(paint('#262626', { rough: 0.6 })); k.soft(g, -0.55, h, -0.25, 0.55, h + 1.05, 0.25, 0.03, 31);
  k.use(paint('#3a3a3a')); k.box(g, -0.58, h + 1.05, -0.28, 0.58, h + 1.09, 0.28, 63);
  k.fit(art, g, 0, h + 0.7, 0.56, 0.258, 0.4);
}

/** Wall fan under the arcade. */
export function fan(k: Kit, f: HeroFrame, s: number, h: number, d = 0) {
  if (!k.near) return;
  k.use(M.iron); k.box(f, s - 0.03, h - 0.03, d, s + 0.03, h + 0.03, d + 0.25, 60);
  k.use(paint('#6e6c68', { rough: 0.6, metal: 0.3 })); k.slab(f, disc(s, h, 0.2, 12), d + 0.22, d + 0.3);
  k.use(paint('#a8a6a0')); k.shape(f, disc(s, h, 0.06, 8), d + 0.315);
}

/** Wheeled refuse bin with a tapered body resting on the ground. */
export function bin(k: Kit, f: HeroFrame, s: number, d: number, big = false, a = 0, col: Hex = '#3f6652') {
  if (!k.near) return;
  const g = turned(f, s, d, a), w = big ? 0.6 : 0.29, t = big ? 0.42 : 0.33, H = big ? 1.15 : 0.98, m = paint(col, { wear: 0.8, rough: 0.7 });
  const y0 = big ? 0.1 : -0.02, i = big ? 0.06 : 0.05;
  const lo = (x: number, z: number): Vec3 => k.p(g, x * (w - i), y0, z * (t - i)), hi = (x: number, z: number): Vec3 => k.p(g, x * w, H, z * t);
  k.use(m);
  const C: [number, number][] = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  C.forEach(([x, z], j) => { const [x2, z2] = C[(j + 1) % 4]; k.quad(lo(x, z), lo(x2, z2), hi(x2, z2), hi(x, z)); });
  // Rim, lid and handle.
  k.box(g, -w - 0.02, H - 0.1, -t - 0.02, w + 0.02, H, t + 0.02, 47);
  k.use(paint(shadeHex(col, 0.88), { wear: 0.8, rough: 0.7 })); k.soft(g, -w - 0.02, H, -t - 0.02, w + 0.02, H + 0.06, t + 0.03, 0.025, 31);
  k.stick(g, [-w * 0.8, H - 0.04, -t - 0.07], [w * 0.8, H - 0.04, -t - 0.07], 0.02, 4);
  k.use(paint('#262626', { rough: 0.9 }));
  for (const x of [-1, 1]) for (const z of big ? [-0.7, 0.7] : [-0.85]) {
    const c = x * (w - (big ? 0.1 : 0.03)), q = z * t;
    k.stick(g, [c - 0.03, 0.09, q], [c + 0.03, 0.09, q], 0.1, 8);
    for (const e of [-1, 1]) k.shape(turned(g, c + e * 0.03, q, (e * Math.PI) / 2), disc(0, 0.09, 0.1, 8), 0);
  }
  k.use(paint('#d8d6cc', { wear: 0.6 })); k.rect(g, -0.1, H * 0.62, 0.1, H * 0.74, t - 0.008);
}
