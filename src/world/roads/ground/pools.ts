import type { City } from '../kit/city';
import { occupancy } from '../kit/occupied';
import type { Layout, Run } from './layout';
import { POOL } from './surf';

/** A pool of light on the promenade, `s` metres along its run. `own` marks a downlight in the handrail. */
export interface Pool { s: number; own: boolean; x: number; y: number; z: number }

const REACH = 2.6;

/** Pools per run, sorted along it: under the furniture layer's lit posts, or under handrail downlights where it has none. */
export function poolsOf(city: City, L: Layout) {
  return city.memo('ground.pools', () => {
    const out = new Map<Run, Pool[]>();
    const add = (r: Run, p: Pool) => { const l = out.get(r); if (l) l.push(p); else out.set(r, [p]); };
    const occ = occupancy(city);
    for (const q of occ?.posts ?? []) {
      let best = Infinity, hit: [Run, number] | null = null;
      for (const { r, i } of L.segsIn({ minX: q.x, minZ: q.z, maxX: q.x, maxZ: q.z }, 12)) {
        const a = r.st[i], b = r.st[i + 1], ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez || 1;
        const t = Math.min(1, Math.max(0, ((q.x - a.x) * ex + (q.z - a.z) * ez) / l2));
        const d = Math.hypot(q.x - a.x - ex * t, q.z - a.z - ez * t);
        if (d < best && d < a.d + 4) { best = d; hit = [r, a.s + (b.s - a.s) * t]; }
      }
      if (hit) add(hit[0], { s: hit[1], own: false, x: q.x, y: q.y, z: q.z });
    }
    for (const r of L.runs) {
      const given = (out.get(r) ?? []).map((p) => p.s).sort((a, b) => a - b);
      for (let i = 0; i + 1 < r.st.length; i++) {
        const a = r.st[i], b = r.st[i + 1];
        if (!a.lit || !a.front || a.rail === 'none' || b.rail === 'none') continue;
        const s = (Math.floor(a.s / POOL - 0.5) + 1.5) * POOL;
        if (s >= b.s || given.some((g) => Math.abs(g - s) < 14)) continue;
        const t = (s - a.s) / (b.s - a.s);
        add(r, { s, own: true, x: a.x + (b.x - a.x) * t, y: a.top, z: a.z + (b.z - a.z) * t });
      }
    }
    for (const l of out.values()) l.sort((a, b) => a.s - b.s);
    return out;
  });
}

/** Index of the first pool at or after s. */
export function poolFrom(l: readonly Pool[], s: number) {
  let lo = 0, hi = l.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (l[m].s < s) lo = m + 1; else hi = m; }
  return lo;
}

/**
 * Split [s0, s1] so each piece belongs to its nearest pool. Pieces beyond every pool's reach join a neighbour.
 * Calls f(t0, t1, pool or null) with fractions of the span.
 */
export function poolPieces(l: readonly Pool[], s0: number, s1: number, f: (t0: number, t1: number, p: Pool | null) => void) {
  let i = poolFrom(l, s0);
  if (i > 0 && (i === l.length || s0 - l[i - 1].s < l[i].s - s0)) i--;
  let t0 = 0;
  while (i + 1 < l.length) {
    const cut = (l[i].s + l[i + 1].s) / 2;
    if (cut >= s1 - 0.1) break;
    if (cut > s0) {
      const t1 = (cut - s0) / (s1 - s0);
      if (t1 - t0 > 0.02) { f(t0, t1, l[i]); t0 = t1; }
    }
    i++;
  }
  const p = l[i];
  f(t0, 1, p && p.s > s0 - REACH && p.s < s1 + REACH ? p : null);
}

/** Packs a pool's position and strength level (0 none .. 3 full) into one float; decoded in material.ts. */
export const poolCode = (p: Pool | null, level: number) => (p ? (Math.round(p.s * 4) + 64) * 4 + level : 0);
