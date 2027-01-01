// Replanting where the garden edges stand in front of a Supertree or a dome: tall growth gives way to
// massed low planting of the same garden, so the beds stay full below the sightline.
import type { Track } from '../../../../sim/track';
import type { Cell } from '../../../lookdev/stretch/nature/assets';
import { add, clamp, Geo, Rng, STRIDE, type V } from '../garden/geo';
import type { Plant } from '../garden/plants';
import { makeFlora } from './forms';
import { opened, sightlines } from './sight';
import type { Chunk, Fix } from './silver';

/** Approximate height and spread of each plant at scale 1. */
const SIZE: Record<string, [number, number]> = {
  frangi: [4.6, 2.4], cane: [4.6, 1.8], dracaena: [3.6, 1.4], dracaenag: [3.2, 1.3], lowfan: [3.4, 2.2], bigcycad: [3.0, 1.8],
  hedge: [2.6, 1.2], lady: [2.6, 1.2], alo: [2.0, 1.0], cycad: [1.7, 1.3], ginger: [1.7, 0.8], ginger2: [1.7, 0.8],
  cordyline: [1.6, 0.7], shrub: [1.5, 0.9], philo: [1.4, 0.9], agave: [1.3, 1.1],
};

interface Mix { low: string[]; mid: string[]; floor: number }
function mixAt(s: number, side: number): Mix {
  // Chinese Garden: clipped mounds.
  if (s >= 1250 && s < 1295) return { low: ['liriope', 'ballY'], mid: ['ballG', 'ballY', 'ballL', 'ballG'], floor: 1.0 };
  // Lakeside approach: low cover in the lawn.
  if (s >= 1295) return { low: ['liriope', 'sedge'], mid: ['ballG', 'crinum', 'ballD'], floor: 1.0 };
  // Heritage main path: lady palm on the left, strappy cover and ferns on the right.
  return side > 0
    ? { low: ['fern', 'liriope', 'crinum'], mid: ['lady', 'ballD', 'lady', 'philo'], floor: 1.5 }
    : { low: ['liriope', 'fern', 'sedge'], mid: ['crinum', 'ballG', 'fern', 'ballI', 'philo'], floor: 1.1 };
}

export function makeFix(fix: Fix, t: Track, atlases: Record<string, Cell>[], plants: Record<string, Plant>) {
  const flora = makeFlora(atlases), all = { ...plants, ...flora.plants }, sight = sightlines(t);
  let s = -1, side = 0, hint = 0;
  const stats = { cleared: 0 };

  const grow = (c: Chunk, name: string, p: V, k: number, seed: number, top = Infinity) => {
    const f = all[name]; if (!f) return;
    const o: V = [p[0], p[1] - 0.04, p[2]], i0 = c.near.v.n, j0 = c.far.v.n;
    f(c.near, new Rng(seed), o, k, false); f(c.far, new Rng(seed), o, k, true);
    if (top === Infinity) return;
    const A = c.near.v.a; let hi = o[1];
    for (let i = i0; i < c.near.v.n; i += STRIDE) if (A[i + 1] > hi) hi = A[i + 1];
    const lim = top - ((seed % 97) / 97) * Math.min(0.35, (top - o[1]) * 0.25);
    if (hi <= lim) return;
    const q = Math.max(0.3, (lim - o[1]) / (hi - o[1])), w = Math.max(q, Math.sqrt(q) * 0.9);
    for (const [g, from] of [[c.near, i0], [c.far, j0]] as [Geo, number][]) {
      const B = g.v.a;
      for (let i = from; i < g.v.n; i += STRIDE) { B[i] = o[0] + (B[i] - o[0]) * w; B[i + 1] = o[1] + (B[i + 1] - o[1]) * q; B[i + 2] = o[2] + (B[i + 2] - o[2]) * w; }
    }
  };

  /** Highest world height allowed at `p` on the current stretch. */
  const limit = (p: V, r: number) => {
    const l = t.locateOn(0, p[0], p[1], p[2], hint || s); hint = l.s;
    const m = mixAt(l.s, side);
    return Math.max(sight(p, l.s, r), Math.max(l.y, p[1]) + m.floor);
  };

  return {
    fix, flora, stats,
    /** Enter a stretch; returns whether its planting gives way here. */
    enter(at: number, sd: number) { s = at; side = sd; hint = at; return opened(at, sd); },
    get on() { return opened(s, side); },
    /** Share of the bank height kept on this stretch. */
    bank() { return opened(s, side) ? 0.4 : 1; },
    grow(c: Chunk, name: string, p: V, k: number, seed: number, top?: number) { grow(c, name, p, k, seed, top); },
    /** Plant `name`, or lower growth in its place when it would cross a sightline. */
    plant(c: Chunk, name: string, p: V, k: number, seed: number, roof: number) {
      const size = SIZE[name];
      if (!size) { grow(c, name, p, k, seed, roof); return; }
      const h = size[0] * k, r = size[1] * k, top = Math.min(roof, limit(p, r));
      const room = top - p[1];
      if (h <= room + 0.1 || (room > h * 0.75 && h < 3)) { grow(c, name, p, k, seed, top); return; }
      stats.cleared++;
      const R = new Rng(seed), m = mixAt(hint, side), n = clamp(Math.round(r * 1.6), 1, 4), a0 = R.r(0, 6.28);
      const kind = m.mid[Math.floor((hint + p[0] * 0.1) / 4) % m.mid.length];
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * 6.28, d = n > 1 ? r * 0.45 : 0, q = add(p, [Math.cos(a), 0, Math.sin(a)], d);
        const nm = i % 2 ? R.pick(m.low) : kind, base = SIZE[nm]?.[0] ?? 0.9;
        grow(c, nm, q, clamp((room / base) * R.r(0.85, 1.1), 0.5, 1.5), seed + i * 7, top);
      }
    },
  };
}
export type Fixer = ReturnType<typeof makeFix>;
