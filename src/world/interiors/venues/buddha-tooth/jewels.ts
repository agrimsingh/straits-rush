import type { V3 } from '../../kit/batch';
import { M, orb, P, pipe, S, surf, type G } from './geo';
import type { F } from './sdf';

const GOLD = S(0xe8bc64, 0.3, P.gold, 0.85);
const GEM = S(0x3c6a50, 0.3, P.plain, 0.3), RUBY = S(0x8a3a24, 0.3, P.plain, 0.3);

/** Front surface depth of `f` at (x, y). */
export function frontZ(f: F, x: number, y: number, from = 1.2) {
  let z = from;
  for (let i = 0; i < 80 && z > -0.6; i++) { const d = f(x, y, z); if (d < 0.002) break; z -= Math.max(d * 0.8, 0.004); }
  return z;
}

/** Strand of beads hanging on the front of a body. */
export function strand(g: G, f: F, at: (t: number) => [number, number], n: number, r: number, drop = 0, lift = 0) {
  const pts: number[][] = [];
  for (let i = 0; i <= n; i++) { const [x, y] = at(i / n); pts.push([x, y, frontZ(f, x, y) + r * 0.7 + lift, r * 0.55]); }
  // Drop spikes where the probe grazes a silhouette, then relax.
  const z0 = pts.map((p) => p[2]);
  pts.forEach((p, i) => { const w = z0.slice(Math.max(0, i - 2), i + 3).sort((a, b) => a - b); p[2] = w[w.length >> 1]; });
  for (let k = 0; k < 3; k++) for (let i = 1; i < n; i++) pts[i][2] = (pts[i - 1][2] + pts[i][2] * 2 + pts[i + 1][2]) / 4;
  g.use(GOLD); pipe(g, pts, 5);
  pts.forEach((p, i) => {
    const big = i % 4 === 0;
    orb(g.use(GOLD), p[0], p[1], p[2], r * (big ? 1.35 : 1), r * (big ? 1.35 : 1), r, 6, 3);
    if (drop && big && i > 0 && i < n) orb(g.use(i % 8 ? GOLD : GEM), p[0], p[1] - drop, p[2] + r * 0.3, r * 0.9, r * 1.5, r * 0.8, 6, 3);
  });
  return pts;
}

/** Broad jewelled collar lying on the chest. */
export function collar(g: G, f: F, cx: number, cy: number, r0: number, r1: number, span = 1.35, lobes = 11) {
  const P_ = (u: number, v: number, lift: number): V3 => {
    const a = (u * 2 - 1) * span, l = Math.abs(Math.sin(u * lobes * Math.PI));
    const r = r0 + (r1 - r0) * v + v * (r1 - r0) * 0.35 * l;
    const x = cx + Math.sin(a) * r, y = cy - Math.cos(a) * r;
    return [x, y, frontZ(f, x, y) + lift + Math.sin(v * Math.PI) * 0.012];
  };
  const nu = lobes * 4, nv = 4, cache: V3[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) cache.push(P_(i / nu, j / nv, 0.012));
  const at = (u: number, v: number) => cache[Math.round(v * nv) * (nu + 1) + Math.round(u * nu)];
  g.use(GOLD);
  surf(g, nu, nv, (u, v) => at(u, 1 - v), { ao: (u, v) => 0.7 + 0.3 * Math.abs(Math.sin(u * lobes * Math.PI * 2)) * v });
  pipe(g, cache.slice(0, nu + 1).map((p) => [...p, 0.012]), 5);
  pipe(g, cache.slice(nv * (nu + 1)).map((p) => [...p, 0.012]), 5);
  for (let i = 0; i < lobes; i++) {
    const p = at((i * 4 + 2) / nu, 0.5), q = at((i * 4 + 2) / nu, 1), s = (r1 - r0) * 0.18;
    orb(g.use(i % 2 ? GEM : RUBY), p[0], p[1], p[2] + 0.005, s, s, s * 0.6, 8, 4);
    orb(g.use(GOLD), q[0], q[1] - s, q[2] + 0.005, s * 0.8, s * 1.3, s * 0.7, 8, 4);
  }
}

/** Rosette pendant facing +Z. */
export function pendant(g: G, x: number, y: number, z: number, r: number) {
  orb(g.use(GOLD), x, y, z, r * 0.75, r * 0.75, r * 0.3, 12, 6);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; orb(g, x + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.85, z, r * 0.24, r * 0.24, r * 0.2, 6, 4); }
  orb(g.use(RUBY), x, y, z + r * 0.25, r * 0.35, r * 0.35, r * 0.2, 10, 5);
  orb(g.use(GOLD), x, y - r * 1.4, z, r * 0.25, r * 0.45, r * 0.22, 8, 4);
}

/** Ring around an axis through c. */
export function band(g: G, c: V3, axis: V3, R: number, r: number) {
  const l = Math.hypot(...axis), [ax, ay, az] = axis.map((v) => v / l);
  let u: V3 = Math.abs(ay) < 0.9 ? [az, 0, -ax] : [1, 0, 0];
  const k = u[0] * ax + u[1] * ay + u[2] * az; u = [u[0] - ax * k, u[1] - ay * k, u[2] - az * k];
  const m = Math.hypot(...u); u = [u[0] / m, u[1] / m, u[2] / m];
  const w: V3 = [ay * u[2] - az * u[1], az * u[0] - ax * u[2], ax * u[1] - ay * u[0]];
  const pts: number[][] = [];
  for (let i = 0; i <= 24; i++) { const t = (i / 24) * Math.PI * 2, a = Math.cos(t) * R, b = Math.sin(t) * R; pts.push([c[0] + u[0] * a + w[0] * b, c[1] + u[1] * a + w[1] * b, c[2] + u[2] * a + w[2] * b, r]); }
  pipe(g.use(GOLD), pts, 6);
}

/** Kundika water flask standing on y. */
export function flask(g: G, x: number, y: number, z: number, s = 1) {
  g.push(x, y, z, 0, 0, 0, s).use(M.gold);
  g.lathe(0, 0, 0, [[0, 0], [0.06, 0], [0.06, 0.02], [0.04, 0.035], [0.085, 0.08], [0.1, 0.14], [0.085, 0.2], [0.04, 0.24], [0.03, 0.27], [0.03, 0.33], [0.07, 0.345], [0.07, 0.355], [0.025, 0.37], [0.02, 0.44], [0.03, 0.46], [0, 0.5]], 18, true);
  pipe(g, [[-0.08, 0.15, 0, 0.025], [-0.13, 0.19, 0, 0.018], [-0.15, 0.25, 0, 0.012]], 8);
  g.pop();
}
