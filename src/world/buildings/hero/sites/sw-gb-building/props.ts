// Outdoor dining furniture.
import { Rng } from '../../../core/geom';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Kit } from './kit';
import { paint } from './look';
import { turned } from './parts';

/** Slatted dining chair at (s, d); its back is toward +s of the turned frame. */
function chair(k: Kit, f: HeroFrame, s: number, d: number, h: number, a: number, seat: HeroSurface, leg: HeroSurface) {
  const g = turned(f, s, d, a);
  k.use(seat);
  k.box(g, -0.21, h + 0.42, -0.21, 0.21, h + 0.47, 0.21, 31);
  for (const q of [-0.13, 0, 0.13]) k.box(g, 0.2, h + 0.55, q - 0.035, 0.22, h + 0.85, q + 0.035, 12);
  k.box(g, 0.19, h + 0.82, -0.21, 0.23, h + 0.92, 0.21, 63);
  k.use(leg);
  for (const q of [-0.18, 0.18]) {
    k.stick(g, [-0.2, h, q * 1.1], [-0.17, h + 0.43, q], 0.018, 3);
    k.stick(g, [0.23, h, q * 1.1], [0.21, h + 0.86, q], 0.018, 3);
  }
}

export interface TableO { four?: boolean; seed?: number; /** Cups laid out. */ set?: boolean }

export function table(k: Kit, f: HeroFrame, s: number, d: number, h: number, top: HeroSurface, seat: HeroSurface, leg: HeroSurface, o: TableO = {}) {
  const r = new Rng((o.seed ?? 1) * 131 + Math.round(s * 50 + d * 70)), a = r.range(-0.08, 0.08), g = turned(f, s, d, a);
  const y = h + 0.76;
  k.use(top); k.box(g, -0.38, h + 0.72, -0.4, 0.38, y, 0.4, 63);
  k.use(leg); k.post(g, 0, 0, 0.035, h, h + 0.72, 5, 0.035, false); k.post(g, 0, 0, 0.22, h, h + 0.03, 6, 0.18);
  const n = o.four ? 4 : 2;
  if (o.set) {
    k.use(paint('#ece8e0', { rough: 0.4 }));
    for (const q of [-1, 1]) if (r.chance(0.7)) k.post(g, q * 0.18, q * 0.12, 0.035, y, y + 0.1, 6, 0.042);
  }
  for (let i = 0; i < n; i++) {
    const b = a + (i * Math.PI * 2) / n + (o.four ? 0.6 : 0), R = 0.62 + r.range(-0.04, 0.06);
    chair(k, f, s + Math.cos(b) * R, d - Math.sin(b) * R, h, b + r.range(-0.2, 0.2), seat, leg);
  }
}
