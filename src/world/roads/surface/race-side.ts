// Kerbs and paving beside race routes. Planting there is left to the ground layer.
import { hash, lerp } from '../kit/geom';
import type { RaceArea } from '../kit/race';
import { SURFACE_ID } from '../kit/surfaces';
import { ST, type Ring } from './clip';
import { STRIPED } from './emit';
import type { Scene } from './gen';
import { G_EDGE } from './grime';
import { KEEP_UP } from './layout';
import { topAt, type Piece } from './pieces';
import { Sculpt, UP, type Map3 } from './sculpt';

/** True when the race surface passes within about `reach` metres of (x, z). */
export function nearRace(race: RaceArea, x: number, z: number, y: number, reach = 14) {
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]])
    for (const k of [0.5, 1]) if (race.heightAt(x + a * reach * k, z + b * reach * k, y, 4) !== null) return true;
  return false;
}

/** Closes the step left where a race corridor flattens part of a raised verge. */
export function cutKerb(sc: Scene, p: Piece, f: Ring, rich: boolean) {
  const { ctx } = sc, S = new Sculpt(sc.em.m), n = f.length, G = rich && sc.fine ? new Sculpt(sc.fine.m) : null;
  for (let i = 0; i < n; i += ST) {
    const j = (i + ST) % n, ex = f[j] - f[i], ez = f[j + 1] - f[i + 1], L = Math.hypot(ex, ez);
    if (L < 0.3) continue;
    const ox = ez / L, oz = -ex / L, mx = f[i] + ex / 2, mz = f[i + 1] + ez / 2, y = (f[i + 2] + f[j + 2]) / 2;
    const qx = mx + ox * 0.1, qz = mz + oz * 0.1;
    if (topAt(sc.verges, qx, qz, p.y) !== p || topAt(sc.roads, qx, qz, p.y) || !ctx.clear.blocked('edges', qx, qz, 0, y, y + 0.2)) continue;
    const P: Map3 = (u, o, h) => [f[i] + (ex * u) / L - ox * o, lerp(f[i + 2], f[j + 2], u / L) + h, f[i + 1] + (ez * u) / L - oz * o];
    const striped = STRIPED >= 0, W = 0.16, T = KEEP_UP + 0.01;
    S.use(striped ? STRIPED : SURFACE_ID.kerb, 0.95);
    S.q(P(0, 0, -0.05), P(L, 0, -0.05), P(L, 0, T), P(0, 0, T), [ox, 0, oz], [0, 0, 0, L * 1.5, 0.14, L * 1.5, 0.14, 0], [0.55, 0.55, 1, 1]);
    S.q(P(0, 0, T), P(L, 0, T), P(L, W, T), P(0, W, T), UP, [0.16, 0, 0.16, L * 1.5, 0.3, L * 1.5, 0.3, 0]);
    if (G) {
      // separate jointed stones with a rounded arris over the plain run
      const U = 2 / 3, n = Math.max(1, Math.round(L / U)), seed = Math.round(mx * 3 + mz * 7);
      const prof = [[-0.015, -0.05, 0.5, -0.02], [-0.008, T - 0.03, 0.92, 0.11], [0.012, T + 0.004, 1, 0.15], [0.035, T + 0.01, 1, 0.17], [W + 0.01, T + 0.01, 0.95, 0.3], [W + 0.02, T - 0.02, 0.7, 0.32]];
      const N = prof.map((_, k) => { const a = prof[Math.max(0, k - 1)], b = prof[Math.min(prof.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(ox * (b[1] - a[1])) / l, (b[0] - a[0]) / l, (oz * (b[1] - a[1])) / l]; });
      for (let q = 0; q < n; q++) {
        const a = (L * q) / n + 0.005, b = (L * (q + 1)) / n - 0.005, h = hash(q, seed), t = 0.86 + 0.14 * h, d = (hash(q, seed + 1) - 0.5) * 0.006;
        G.use(striped ? STRIPED : SURFACE_ID.kerb, t, t, t * 0.98);
        for (let k = 0; k + 1 < prof.length; k++) {
          const A = prof[k], B = prof[k + 1], ya = A[1] + (k ? d : 0), yb = B[1] + d;
          G.smooth(P(a, A[0], ya), P(b, A[0], ya), P(b, B[0], yb), P(a, B[0], yb), N[k], N[k + 1], [A[3], a * 1.5, A[3], b * 1.5, B[3], b * 1.5, B[3], a * 1.5], [A[2] + 0.2 * h, A[2] + 0.2 * h, B[2], B[2]]);
        }
        const g = 0.4 + 0.14 * hash(q >> 1, seed + 2), a0 = (L * q) / n, b0 = (L * (q + 1)) / n;
        G.use(SURFACE_ID.concreteWeathered, g * 0.97, g, g * 1.04).q(P(a0, -0.25, 0.008), P(b0, -0.25, 0.008), P(b0, 0, 0.008), P(a0, 0, 0.008), UP, [a0, 0, b0, 0, b0, 0.25, a0, 0.25], [1, 1, 0.6, 0.6]);
      }
      sc.grime?.quad(G_EDGE, P(0, 0, 0), P(0, -0.5, 0), P(L, -0.5, 0), P(L, 0, 0), 0.7, 0, L, 0.3);
      G.m.ao = 1;
    }
  }
  S.m.ao = 1;
}
