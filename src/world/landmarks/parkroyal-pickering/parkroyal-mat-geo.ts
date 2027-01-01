// Rounded creeper cushions rolling over the lips, and shrub rows behind them.
import { rng, type MeshBuilder } from '../_kit/kit';
import { cushion, shrubFull, shrubRow } from './parkroyal-mat-leaves';
import { CASCADES, DECK, STRATA, at, sOfX, type Edge, type Stratum } from './plan';

export type Run = [number, number, number, number];

/** Emit one vertex with its own fullness. */
function put(b: MeshBuilder, full: number, fine: number, fn: () => number) {
  let i = 0;
  b.shade({ tint: [full, 0, fine] }, () => { i = fn(); });
  return i;
}

/**
 * A cushion of creeper rolling over a lip at height y. `clear(s, drop)` is how far the wall below stands out.
 */
export function drape(b: MeshBuilder, e: Edge, [s0, s1, drop]: Run, y: number, o: { light?: number; bulge?: number; clear?: (s: number, d: number) => number; step?: number; seed?: number; fine?: number; wave?: number } = {}) {
  const len = s1 - s0, n = Math.max(2, Math.round(len / (o.step ?? b.pick(1.0, 2.5))));
  const bulge = o.bulge ?? 0.5, seed = o.seed ?? y * 2.3;
  // [outward, up, v, normal up]
  const rows: [number, number, number, number][] = b.near
    ? [[-0.6, 0.4, 0.04, 1.2], [0.1, 0.62, 0.1, 0.9], [1, 0.15, 0.2, 0.45], [1.08, -0.45, 0.2 + 0.8 * Math.min(0.6, 0.45 / (drop / 0.8)), 0.1], [1, -1, 1, -0.15]]
    : [[-0.5, 0.45, 0.05, 1], [1, 0.2, 0.2, 0.4], [1, -1, 1, -0.1]];
  const H = drop / 0.8;
  b.shade({ phase: H, glow: o.light ?? 0.6 }, () => {
    b.begin(cushion);
    let prev: number[] = [];
    for (let i = 0; i <= n; i++) {
      const d = (len * i) / n, s = s0 + d;
      const full = Math.min(1, Math.min(d, len - d) / Math.min(1.8, len / 2.5));
      const wob = 0.9 + 0.35 * Math.sin(s * 0.9 + seed) * Math.sin(s * 0.37 + seed * 2) + 0.12 * Math.sin(s * 2.3 + seed);
      const k = bulge * wob * (0.45 + 0.55 * full);
      // Long runs swell and thin along the lip.
      const sw = o.wave ? 1 + o.wave * (0.6 * Math.sin(s * 0.55 + seed) + 0.4 * Math.sin(s * 1.3 + seed * 3)) : 1;
      const cur = rows.map(([out, up, v, ny]) => {
        const fall = up === -1 ? H * sw : up < 0 ? -up : 0;
        const cl = fall > 0 && o.clear ? o.clear(s, fall) : 0;
        const off = out < 0.5 ? out : Math.max(out * k * (0.5 + 0.5 * sw), cl + 0.25);
        const q = at(e, s, off);
        const yy = up === -1 ? y - fall : y + up * (up > 0 ? 0.5 + 0.5 * full : 1) * (up > 0 ? wob : 1);
        return put(b, full, o.fine ? 0 : 1, () => b.vert(q.x, yy, q.z, q.nx, ny, q.nz, s + seed, v));
      });
      if (i) for (let r = 0; r < rows.length - 1; r++) {
        const A = prev[r + 1], B = prev[r], a = cur[r + 1], c = cur[r];
        if (e.flip) { b.tri(A, c, a); b.tri(A, B, c); } else { b.tri(A, a, c); b.tri(A, c, B); }
      }
      prev = cur;
    }
  });
}

/** Row of shrubs rising from y. */
export function shrubs(b: MeshBuilder, e: Edge, y: number, h: number, off: number, light = 0.4, always = false) {
  const H = h * 1.35;
  b.shade({ phase: H, glow: light }, () => {
    b.begin(always ? shrubFull : shrubRow);
    let A = -1, B = -1;
    for (let i = 0; i < e.p.length; i++) {
      const [nx, nz] = e.n[i], x = e.p[i][0] + nx * off, z = e.p[i][1] + nz * off, u = e.s[i] + y * 1.7;
      const a = b.vert(x, y - 0.1, z, nx, 0, nz, u, 1), c = b.vert(x + nx * 0.15, y + H, z + nz * 0.15, nx, 0, nz, u, 0);
      if (i) { if (e.flip) { b.tri(A, c, a); b.tri(A, B, c); } else { b.tri(A, a, c); b.tri(A, c, B); } }
      A = a; B = c;
    }
  });
}

/** Runs of creeper along a lip: [s0, s1, drop, rank]. Runs ranked above 0.75 are left bare. */
export function runs(seed: string, s0: number, s1: number, w: [number, number], drop: [number, number], gap: number): Run[] {
  const R = rng(seed), out: Run[] = [];
  for (let s = s0 + R() * gap; s < s1 - 2;) {
    const len = Math.min(s1 - s, w[0] + R() * (w[1] - w[0]));
    if (len < 2) break;
    out.push([s, s + len, drop[0] + R() * (drop[1] - drop[0]), R() * 0.95]);
    s += len + gap * (0.3 + R());
  }
  return out;
}

/** Cushions on one planted podium stratum. */
export function podiumCushions(b: MeshBuilder, st: Stratum, e: Edge, y: number) {
  const i = STRATA.indexOf(st), below = STRATA.slice(0, i);
  const clear = (s: number, d: number) => {
    let c = 0;
    for (const o of below) if (o.y1 > y - d - 0.3) c = Math.max(c, st.inset(s) - o.inset(s));
    return c;
  };
  const top = st.y1 === DECK, low = st.group === 1;
  const list = runs('pm-pod' + st.group, 2, e.len - 4, [5, 12], top ? [1.3, 2.1] : low ? [1.7, 2.8] : [1.3, 2.2], 3);
  for (const x of CASCADES) if (sOfX(x) + 3 < e.len) list.push([sOfX(x) - 3, sOfX(x) + 3, 2.8, 0]);
  for (const r of list) if (r[3] <= 0.75) drape(b, e, r, y, { clear, bulge: top ? 0.45 : 0.55 });
}

/** Cushions along any other lip. */
export function lipCushions(b: MeshBuilder, seed: string, e: Edge, y: number, drop: [number, number], o: { gap?: number; bulge?: number; light?: number; bias?: number; w?: [number, number]; margin?: number } = {}) {
  const m = o.margin ?? 1.2;
  for (const r of runs(seed, m, e.len - m, o.w ?? [4, 10], drop, o.gap ?? 3)) {
    r[3] *= o.bias ?? 1;
    if (r[3] <= 0.75) drape(b, e, r, y, { bulge: o.bulge ?? 0.4, light: o.light ?? 0.7 });
  }
}
