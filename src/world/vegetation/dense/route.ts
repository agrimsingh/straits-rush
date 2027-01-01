/** Keeps dense foliage off the racing surface. Pure. */
import type { TrackRuntime } from '../../../sim/trackTypes';
import { mid } from './layout';
import type { DenseBed, DenseTree, V3 } from './types';

/** Headroom foliage keeps over the racing surface. */
export const HEADROOM = 5;
const BELOW = 1.5, G = 32;
const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);

export interface RoutePoint { x: number; y: number; z: number; l: number; r: number }
interface Seg { a: RoutePoint; b: RoutePoint; dx: number; dz: number; l2: number }

export class Route {
  private grid = new Map<number, Seg[]>();
  constructor(lines: RoutePoint[][], reach = 16) {
    for (const p of lines) for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i], dx = b.x - a.x, dz = b.z - a.z, m = Math.max(a.l, a.r, b.l, b.r) + reach;
      const s = { a, b, dx, dz, l2: dx * dx + dz * dz || 1 };
      for (let u = Math.floor((Math.min(a.x, b.x) - m) / G); u <= Math.floor((Math.max(a.x, b.x) + m) / G); u++)
        for (let v = Math.floor((Math.min(a.z, b.z) - m) / G); v <= Math.floor((Math.max(a.z, b.z) + m) / G); v++) {
          const k = key(u, v), c = this.grid.get(k);
          if (c) c.push(s); else this.grid.set(k, [s]);
        }
    }
  }

  /** Nearest racing surface to a plant standing at `p` and `h` tall: metres outside its edge (negative inside) and its height. */
  gap(p: V3, h: number, out = { d: Infinity, y: 0 }) {
    out.d = Infinity; out.y = 0;
    const c = this.grid.get(key(Math.floor(p[0] / G), Math.floor(p[2] / G)));
    if (c) for (const { a, b, dx, dz, l2 } of c) {
      const t = Math.min(1, Math.max(0, ((p[0] - a.x) * dx + (p[2] - a.z) * dz) / l2));
      const y = a.y + (b.y - a.y) * t;
      if (p[1] + h <= y - BELOW || p[1] >= y + HEADROOM) continue;
      const ex = p[0] - a.x - dx * t, ez = p[2] - a.z - dz * t;
      const w = dz * ex - dx * ez > 0 ? a.l + (b.l - a.l) * t : a.r + (b.r - a.r) * t;
      const d = Math.hypot(ex, ez) - w;
      if (d < out.d) { out.d = d; out.y = y; }
    }
    return out;
  }
}

export interface Guarded { trees: DenseTree[]; beds: DenseBed[]; dropped: (DenseTree | DenseBed)[]; raised: number }

/**
 * Drop trunks and bed pieces on the racing surface, and lift crowns that reach well over it to
 * keep HEADROOM clear.
 */
export function guardRoute(route: Route, trees: DenseTree[], beds: DenseBed[]): Guarded {
  const out: Guarded = { trees: [], beds: [], dropped: [], raised: 0 }, g = { d: 0, y: 0 };
  for (const t of trees) {
    route.gap(t.pos, t.height, g);
    if (g.d < 0.5) { out.dropped.push(t); continue; }
    const need = g.y + HEADROOM - t.pos[1];
    if (g.d < t.crown * 0.4 && t.clear < need) {
      if (need > t.height * 0.65) { out.dropped.push(t); continue; }
      out.raised++;
      out.trees.push({ ...t, clear: need });
    } else out.trees.push(t);
  }
  for (const b of beds) {
    const n = b.inner.length, bad: boolean[] = [];
    for (let i = 0; i < n; i++) bad.push(route.gap(b.inner[i], b.height, g).d < -0.3 || route.gap(mid(b, i), b.height, g).d < 0);
    if (!bad.includes(true)) { out.beds.push(b); continue; }
    for (let i = 0; i < n;) {
      if (bad[i]) {
        let j = i; while (j < n && bad[j]) j++;
        const a = Math.max(0, i - 1), e = Math.min(n, j + 1);
        out.dropped.push({ ...b, inner: b.inner.slice(a, e), outer: b.outer.slice(a, e) });
        i = j; continue;
      }
      let j = i; while (j < n && !bad[j]) j++;
      if (j - i >= 2) out.beds.push({ ...b, inner: b.inner.slice(i, j), outer: b.outer.slice(i, j) });
      i = j;
    }
  }
  return out;
}

/** The main route and shortcuts of a city track. */
export function routeOf(t: TrackRuntime): Route | null {
  const def = t?.def;
  if (!def?.inCity || def.layout === 'open' || !(t.length > 0)) return null;
  const line = (id: string | undefined, s0: number, s1: number) => {
    const n = Math.min(4000, Math.max(1, Math.ceil(Math.abs(s1 - s0) / 4))), pts: RoutePoint[] = [];
    for (let i = 0; i <= n; i++) {
      const s = s0 + ((s1 - s0) * i) / n, m = t.sampleAt(!id && i === n ? s - 1e-3 : s, id);
      pts.push({ x: m.center.x, y: m.center.y, z: m.center.z, l: m.left?.halfWidth ?? m.halfWidth, r: m.right?.halfWidth ?? m.halfWidth });
    }
    return pts;
  };
  try {
    const lines = [line(undefined, 0, t.length)];
    for (const s of def.shortcuts ?? []) lines.push(line(s.id, s.sStart, t.loop && s.sEnd < s.sStart ? s.sEnd + t.length : s.sEnd));
    return new Route(lines);
  } catch (e) { console.warn('[vegdense] route unavailable', e); return null; }
}

/** Lift plants buried under ground the track built up. `made` returns -Infinity elsewhere. */
export function seatOn(made: (x: number, z: number) => number, trees: DenseTree[], beds: DenseBed[]) {
  let lifted = 0;
  const up = (p: V3): V3 => { const y = made(p[0], p[2]); return y > p[1] + 0.02 && Number.isFinite(y) ? [p[0], y, p[2]] : p; };
  return {
    trees: trees.map((t) => { const pos = up(t.pos); if (pos === t.pos) return t; lifted++; return { ...t, pos }; }),
    beds: beds.map((b) => {
      const inner = b.inner.map(up), outer = b.outer.map(up);
      if (inner.every((p, i) => p === b.inner[i] && outer[i] === b.outer[i])) return b;
      lifted++; return { ...b, inner, outer };
    }),
    lifted,
  };
}
