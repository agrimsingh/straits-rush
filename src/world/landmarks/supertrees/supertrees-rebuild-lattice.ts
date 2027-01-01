// The branch lattice of one eighth of a canopy. Members run outward in straight lengths joined by diagonal jogs;
// neighbours mirror each other so that the gaps read as long hexagons, and crossing braces close the cells.

import { rng } from '../_kit/pure';
import type { TreeClass } from './sites';
import { curvesOf, PROFILES } from './supertrees-rebuild-shape';

/** [fraction across the panel, fraction along the meridian]. */
export type Q = [number, number];
export interface Bar { pts: Q[]; /** 0 main limb .. 3 twig, 4 brace. */ g: number; tip: boolean }

export interface LatticeOpts { roots: number; tips: number; from: number; seg: number; braces: number; seed: string; cross: number }

export function lattice(cls: TreeClass, o: LatticeOpts): Bar[] {
  const C = curvesOf(cls).canopy, R = rng(o.seed), out: Bar[] = [];
  const span = (s: number) => (C.at(Math.min(1, s))[0] * Math.PI) / 4;
  /** Sideways shift in panel units for `m` metres at s. */
  const du = (m: number, s: number) => m / span(s);
  const step = o.seg / C.len;
  const nodes: { p: Q; id: number }[] = [];
  let ids = 0;

  const grow = (u: number, s: number, lo: number, hi: number, g: number, dir: number) => {
    const n = hi - lo, mid = (lo + hi) / 2 / o.tips, half = n / 2 / o.tips, id = ids++;
    const pts: Q[] = [[u, s]];
    // Forks come early, while the shell is still narrow, so the spacing of members stays even.
    let end: number;
    if (n > 1) {
      const share = Math.log(n) / Math.log(o.tips / o.roots);
      const f = o.from + (0.64 - o.from * 0.5) * (1 - share) + 0.1;
      end = Math.min(0.74, Math.max(s + step * 0.6, f + (R() - 0.4) * step * 0.9));
    } else end = 0.93 + 0.1 * R();
    let k = 0;
    while (s < end - 1e-6) {
      let ds = step * (0.75 + 0.5 * R());
      if (end - s - ds < step * 0.55) ds = end - s;
      const s1 = s + ds, rise = ds * C.len;
      let u1 = u;
      const gap = mid - u;
      if (k === 0 && g > 0) {
        // Leave the fork on a diagonal.
        const reach = du(rise * 0.62, s1);
        u1 = u + Math.max(-reach, Math.min(reach, gap * 1.05));
      } else if (R() < 0.75 || Math.abs(gap) > half * 0.8) {
        // Zigzag across the lane, wide enough to meet the neighbours.
        const reach = du(rise * (0.45 + 0.3 * R()), s1);
        u1 = mid + dir * half * (0.7 + 0.6 * R());
        if (Math.abs(u1 - u) < reach * 0.4) { dir = -dir; u1 = mid + dir * half; }
        if (Math.abs(u1 - u) > reach) u1 = u + Math.sign(u1 - u) * reach;
        if (R() < 0.8) dir = -dir;
      } else u1 = u + gap * 0.15;
      if (n === 1 && s1 >= end - 1e-6 && k > 0 && R() < 0.5) u1 = u + (R() - 0.5) * du(rise * 0.6, s1);
      u = u1; s = s1; k++;
      pts.push([u, s]);
      nodes.push({ p: [u, s], id });
    }
    out.push({ pts, g: Math.min(3, g), tip: n === 1 });
    if (n > 1) {
      const c = lo + Math.max(1, Math.min(n - 1, Math.round(n * (0.4 + 0.2 * R()))));
      grow(u, s, lo, c, g + 1, -1);
      grow(u, s, c, hi, g + 1, 1);
    }
  };

  for (let i = 0; i < o.roots; i++) {
    const lo = Math.round((i * o.tips) / o.roots), hi = Math.round(((i + 1) * o.tips) / o.roots);
    grow((lo + hi) / 2 / o.tips, o.from, lo, hi, 0, i % 2 ? 1 : -1);
  }

  // Braces: diagonals from a node to the nearest node ahead on a neighbouring member.
  const used = new Set<number>();
  nodes.forEach((a, i) => {
    if (a.p[1] < o.from + 0.12 || a.p[1] > 0.86 || R() > o.braces) return;
    const sg = R() < 0.5 ? -1 : 1;
    let best: Q | null = null, bj = -1, bd = 1e9;
    for (let j = 0; j < nodes.length; j++) {
      const b = nodes[j];
      if (b.id === a.id || used.has(j)) continue;
      const ds = b.p[1] - a.p[1];
      if (ds < step * 0.4 || ds > step * 1.6 || b.p[1] > 0.95) continue;
      for (const w of [-1, 0, 1]) {
        const d = (b.p[0] + w - a.p[0]) * sg;
        if (d <= 0) continue;
        const slope = (d * span(b.p[1])) / (ds * C.len);
        if (slope < 0.35 || slope > 1.1) continue;
        const cost = ds + d * 0.8;
        if (cost < bd) { bd = cost; best = [b.p[0] + w, b.p[1]]; bj = j; }
      }
    }
    if (best) { used.add(bj); out.push({ pts: [a.p, best], g: 4, tip: false }); }
  });

  // Long crossing diagonals that run across several members.
  for (let i = 0; i < o.cross; i++) {
    const sg = i % 2 ? 1 : -1;
    let s = o.from + 0.2 + 0.4 * R(), u = R();
    const pts: Q[] = [[u, s]];
    for (let k = 0; k < 3 && s < 0.85; k++) {
      const ds = step * 1.3;
      u += sg * du(ds * C.len * 0.7, s + ds); s += ds; pts.push([u, s]);
    }
    out.push({ pts, g: 4, tip: false });
  }
  return out;
}

const cache = new Map<string, Bar[]>();
/** layer 0 outer, 1 inner. detail 0..2. */
export function latticeOf(cls: TreeClass, layer: number, detail: number): Bar[] {
  const key = `${cls}:${layer}:${detail}`;
  let L = cache.get(key);
  if (!L) {
    const p = PROFILES[cls], rim = p.canopy[p.canopy.length - 1][0];
    const seg = 1.4 + rim * 0.05;
    const k = [0.8, 0.72, 0.45][detail];
    L = lattice(cls, layer === 0
      ? { roots: p.roots, tips: Math.max(4, Math.round(p.tips * k)), from: 0, seg: seg * [1, 1.15, 1.7][detail], braces: [0.45, 0.35, 0.3][detail], cross: 0, seed: `rb-o${cls}` }
      : { roots: 2, tips: Math.max(3, Math.round(p.tips * 0.45 * k)), from: 0.22, seg: seg * [1.15, 1.3, 1.8][detail], braces: [0.25, 0.15, 0][detail], cross: 0, seed: `rb-i${cls}` });
    cache.set(key, L);
  }
  return L;
}
