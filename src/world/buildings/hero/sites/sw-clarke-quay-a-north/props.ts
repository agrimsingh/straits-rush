// Street and dining furniture.
import { Rng } from '../../../core/geom';
import type { Hex, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { ART } from './art';
import type { Kit } from './kit';
import { lamp, M, paint, wood } from './look';
import { out, turned } from './parts';

export type Fin = (m: HeroSurface) => HeroSurface;
export type Chair = 'bistro' | 'slat' | 'tub';
const same: Fin = (m) => m;

/** Dining chair at (s, d); its back is toward +s of the turned frame. */
export function chair(k: Kit, f: HeroFrame, s: number, d: number, h: number, a: number, seat: HeroSurface, leg: HeroSurface, kind: Chair = 'bistro', pad: HeroSurface = seat) {
  const g = turned(f, s, d, a), T: Vec3 = [g.t[0], 0, g.t[1]];
  k.use(pad);
  k.box(g, -0.21, h + 0.42, -0.21, 0.21, h + 0.47, 0.21, 31);
  k.use(seat);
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

export interface TableO { round?: boolean; fin?: Fin; four?: boolean; a?: number; seed?: number; cloth?: boolean; big?: number; lazy?: boolean; seat2?: HeroSurface; pad?: HeroSurface; kind?: Chair; /** Dishes and drinks laid out. */ set?: boolean; /** Leave out the first chair, for banquettes. */ skip?: boolean }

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
    chair(k, f, (dx * f.n[1] - dz * f.n[0]) / det, (f.t[0] * dz - f.t[1] * dx) / det, h, b + r.range(-0.2, 0.2), i % 2 && o.seat2 ? o.seat2 : seat, leg, o.kind, o.pad);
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

/** Free-standing photo menu: a lightbox on a foot, or a shorter board on legs. */
export function menu(k: Kit, f: HeroFrame, s: number, d: number, h: number, a: number, art: string, ht = 1.6) {
  if (!k.near) return;
  const g = turned(f, s, d, a), w = (ht * ART[art]) / 2, tall = ht > 1.3, y0 = h + (tall ? 0.15 : 0.6), y1 = y0 + ht;
  k.use(M.iron);
  k.box(g, -w - 0.03, y0 - 0.03, -0.05, w + 0.03, y1 + 0.03, 0.05, 63);
  k.box(g, -w * 0.8, h, -0.2, w * 0.8, h + 0.06, 0.2, 31);
  for (const q of [-w * 0.6, w * 0.6]) k.box(g, q - 0.02, h, -0.02, q + 0.02, y0, 0.02, 15);
  for (const q of [g, turned(g, 0, 0, Math.PI)]) k.pic(art, q, -w, y0, w, y1, 0.058, 0.45);
}

/** Timber lectern at a restaurant door, with an optional printed front. */
export function host(k: Kit, f: HeroFrame, s: number, d: number, h: number, a: number, col: Hex, art?: string) {
  if (!k.near) return;
  const g = turned(f, s, d, a);
  k.use(wood(col)); k.soft(g, -0.28, h, -0.22, 0.28, h + 1.05, 0.22, 0.03, 31);
  k.use(wood(col)); k.box(g, -0.32, h + 1.05, -0.26, 0.32, h + 1.1, 0.26, 63);
  k.use(paint('#d8d2c4')); k.box(g, -0.22, h + 1.1, -0.15, 0.22, h + 1.13, 0.15, 31);
  if (art) k.fit(art, g, 0, h + 0.65, 0.46, 0.228, 0.1);
}

/** Folding A-frame chalkboard. */
export function aframe(k: Kit, f: HeroFrame, s: number, d: number, h: number, a: number) {
  if (!k.near) return;
  const g = turned(f, s, d, a), w = 0.3, H = 1.15, sp = 0.25;
  for (const dir of [1, -1]) {
    const q = dir > 0 ? g : turned(g, 0, 0, Math.PI);
    k.use(wood('#8a6a48'));
    k.quad(k.p(q, -w - 0.04, h + 0.08, sp), k.p(q, w + 0.04, h + 0.08, sp), k.p(q, w + 0.04, h + H, 0.02), k.p(q, -w - 0.04, h + H, 0.02));
    for (const x of [-w - 0.02, w + 0.02]) k.stick(q, [x, h, sp + 0.02], [x, h + H, 0.02], 0.025, 4);
    const at2 = (t: number) => sp + (0.02 - sp) * t + 0.012;
    k.art('chalk', 0.12);
    k.quad(k.p(q, -w, h + 0.08 + (H - 0.08) * 0.05, at2(0.05)), k.p(q, w, h + 0.08 + (H - 0.08) * 0.05, at2(0.05)), k.p(q, w, h + 0.08 + (H - 0.08) * 0.96, at2(0.96)), k.p(q, -w, h + 0.08 + (H - 0.08) * 0.96, at2(0.96)));
  }
}
