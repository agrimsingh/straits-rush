// Fuller low planting and dark path bollards along the Heritage Gardens pens.
import type { Glow } from '../../../lookdev/trials/garden-a/span';
import { add, Geo, lift, mul, norm, Rng, type Lamp, type V } from '../garden/geo';
import { P, WARM, type St } from '../garden/kit';
import { CHARCOAL, pathBollard, type Flora } from './forms';
import type { Chunk } from './silver';

export interface Pen {
  cs: St[]; side: number; c: Chunk; flora: Flora; glows: Glow[];
  plant(name: string, p: V, k: number, top?: number): void;
  lamp(p: V, I: number, r: number, o?: Partial<Lamp>): void;
}

/** Dress the strip between the kerb and a pen. `front` is the distance to the first row of people. */
export function penFront(E: Pen, front: number) {
  const { cs, c, side } = E, L = cs.length, s0 = cs[0].s, R = new Rng(s0 * 3 + side + 1);
  const both = (f: (g: Geo, far: boolean, r: Rng) => void) => { const seed = Math.floor(R.next() * 1e6) + 1; f(c.near, false, new Rng(seed)); f(c.far, true, new Rng(seed)); };
  const chinese = s0 >= 1245 && s0 < 1295;
  const kinds = chinese ? ['gold', 'lime', 'green'] : side > 0 ? ['deep', 'green', 'lime'] : ['green', 'ixora', 'gold', 'deep'];
  const room = Math.min(front - 0.5, 1.8);
  if (room > 0.9) for (let d = 0.8; d < L - 0.8; d += 1.1) {
    const q = cs[Math.round(d)], o = 0.45 + (room - 0.4) / 2, p = P(q, o, Math.max(0, q.g(o)) + 0.02), yaw = Math.atan2(q.f[2], q.f[0]);
    const kind = kinds[Math.floor((q.s + 2) / 5) % kinds.length], h = R.r(0.42, 0.6);
    both((g, far, r) => E.flora.mound(g, r, p, 0.8, (room - 0.3) / 2 + 0.1, h, kind, far, yaw));
  }
  for (let d = 0.2; d < L - 0.5; d += 0.6) {
    const q = cs[Math.floor(d)], p = add(P(q, 0.5, 0.05), q.f, d % 1);
    E.plant(side > 0 && !chinese ? 'fern' : 'liriope', p, R.r(0.7, 0.95), p[1] + 0.6);
  }
  for (let d = 0; d < L; d++) {
    const q = cs[d];
    if ((q.s + (side > 0 ? 0 : 5)) % 10 !== 0) continue;
    const p = P(q, 0.62, Math.max(0, q.g(0.6))), f = norm(add(mul(q.f, -1), q.out, -1));
    both((g, far) => pathBollard(g, p, f, CHARCOAL, far));
    E.lamp(add(lift(p, 0.72), f, 0.35), 2.0, 4, { soft: 0.9 });
    E.glows.push({ p: add(lift(p, 0.72), f, 0.12), size: 0.3, k: 0.45, c: WARM });
  }
}
