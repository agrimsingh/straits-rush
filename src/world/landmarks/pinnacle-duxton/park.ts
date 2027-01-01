// Bank and furniture along the park promenade.
import type { MeshBuilder, Vec3 } from '../_kit/kit';
import { BANK, bankBack, bankCrest, bankY, FITNESS, pa, PROM } from './grounds';
import { ground, PARK_PATH, type P2 } from './layout';
import { M } from './palette';
import { blk, field, upQuad } from './shapes';

const g = (s: number, d: number) => { const p = pa(s, d); return ground(p[0], p[1]); };
const L = (s: number, d: number, y: number): Vec3 => [s, y, d];

export const PARK_LAMPS: P2[] = (() => {
  const out: P2[] = [];
  for (let i = 1; i < PARK_PATH.length; i++) {
    const a = PARK_PATH[i - 1], c = PARK_PATH[i], l = Math.hypot(c[0] - a[0], c[1] - a[1]), n = Math.max(1, Math.round(l / 22));
    // Keep lamps off the bank along the long stretch.
    const o = i === 2 ? -3.8 : 3.6;
    for (let k = 0; k < n; k++) {
      const t = (k + (i === 2 ? 0.2 : 0.5)) / n;
      out.push([a[0] + (c[0] - a[0]) * t - ((c[1] - a[1]) / l) * o, a[1] + (c[1] - a[1]) * t + ((c[0] - a[0]) / l) * o]);
    }
  }
  return out;
})();

export function buildPark(b: MeshBuilder) {
  const lod = b.lod;
  b.at(PROM.o[0], 0, PROM.o[1], PROM.rot, () => {
    const S = (u: number) => BANK.s0 + (BANK.s1 - BANK.s0) * u;
    const nu = lod === 0 ? 51 : lod === 1 ? 17 : 6, nv = lod === 0 ? 8 : lod === 1 ? 3 : 1;
    // Sink the toe so the edge meets the terrain cleanly.
    field(b, M.lawn, nu, nv, (u, v) => { const s = S(u), d = BANK.toe - 0.5 + (bankCrest(s) - BANK.toe + 0.5) * v; return L(s, d, bankY(s, Math.min(d, bankCrest(s) - 0.01)) - (v === 0 ? 0.4 : 0)); });
    field(b, M.lawn, nu, 1, (u, v) => { const s = S(u), d = v ? bankBack(s) : bankCrest(s); return L(s, d, bankY(s, bankCrest(s)) - (v === 0 && (u === 0 || u === 1) ? 0.3 : 0)); });
    if (lod === 2) return;

    // Planted strip between the promenade and the bank.
    field(b, M.bed, nu, 1, (u, v) => { const s = S(u), d = v ? BANK.toe + 0.5 : 2.9; return L(s, d, g(s, d) + 0.1); });

    if (lod > 0) return;

    // Dark fence at the foot of the bank.
    for (let s = 60; s < 100; s += 4) {
      const y0 = g(s, 5.2), y1 = g(s + 4, 5.2);
      b.beam(M.post, L(s, 5.2, y0 + 1.3), L(s + 4, 5.2, y1 + 1.3), 0.06);
      b.beam(M.post, L(s, 5.2, y0 + 0.25), L(s + 4, 5.2, y1 + 0.25), 0.05);
      for (let x = 0; x < 4; x += 0.25) blk(b, M.post, s + x, y0 + ((y1 - y0) * x) / 4, 5.2, 0.05, 1.45, 0.04, 'bt');
    }
    // Picnic table and a swing frame beside the hedge.
    b.at(86, g(86, 3.6) + 0.12, 3.6, 0, () => {
      blk(b, M.concrete, 0, 0.7, 0, 1.8, 0.08, 0.8, '');
      for (const z of [-0.7, 0.7]) blk(b, M.concrete, 0, 0.4, z, 1.8, 0.07, 0.35, '');
      for (const x of [-0.6, 0.6]) { blk(b, M.concrete, x, 0, 0, 0.12, 0.7, 0.5); blk(b, M.concrete, x, 0.3, 0, 0.12, 0.1, 1.6, ''); }
    });
    b.at(98, g(98, 3.7) + 0.12, 3.7, 0, () => {
      for (const x of [-1.1, 1.1]) for (const z of [-0.6, 0.6]) b.strut(M.steel, [x, 0, z], [x, 1.9, 0], 0.035, 5);
      b.strut(M.steel, [-1.1, 1.9, 0], [1.1, 1.9, 0], 0.04, 5);
      blk(b, M.steel, 0, 0.5, 0, 1.5, 0.05, 0.45, '');
      b.beam(M.steel, [0, 0.52, 0.2], [0, 1.0, 0.35], 1.5, 0.04, true);
      for (const x of [-0.7, 0.7]) b.strut(M.steel, [x, 0.5, 0], [x, 1.9, 0], 0.015, 3);
    });
    // Fitness corner across the promenade.
    for (let s = FITNESS.s0; s < FITNESS.s1; s += 4) upQuad(b, M.rubber, [L(s, -3, g(s, -3) + 0.18), L(s + 4, -3, g(s + 4, -3) + 0.18), L(s + 4, -8, g(s + 4, -8) + 0.18), L(s, -8, g(s, -8) + 0.18)]);
    for (let k = 0; k < 5; k++) b.at(FITNESS.s0 + 2 + k * 3, g(FITNESS.s0 + 2 + k * 3, -5.5) + 0.1, -5.5, 0, () => {
      const h = k % 2 ? 1.5 : 2.5;
      for (const x of [-1, 1]) b.cylinder(M.steel, x, 0, 0, 0.06, h, 6);
      b.strut(M.steel, [-1, h - 0.1, 0], [1, h - 0.1, 0], 0.04, 5);
      if (k === 1) { b.beam(M.steel, [-0.8, 0.3, 1.2], [0.8, 1.0, 1.2], 0.5, 0.06, true); blk(b, M.steel, 0.7, 0, 1.2, 0.08, 1.0, 0.08); }
      if (k === 3) for (const x of [-0.5, 0.5]) b.cylinder(M.steel, x, 0, 1.4, 0.15, 0.3, 8);
    });
  });
}
