/** Spatially indexed clearance tests for exclusion masks, API clearances and race routes. Pure. */
import { inMask, type Exclusion } from '../../../core/masks';
import type { TrackRuntime } from '../../../sim/trackTypes';
import { clearanceBounds, clearanceSpan, clears, type Clearance } from '../core/api';
import type { PlantKind } from '../core/catalog';
import { FLAG_MEDIAN } from '../core/placement';
import { furnitureCore, outranks } from './stretch';

export interface Box { x0: number; z0: number; x1: number; z1: number }
export interface ClearItem extends Box {
  /** Does this remove a plant occupying [y, y+h]? */
  hits(kind: PlantKind, flags: number, x: number, y: number, z: number, h: number, r: number): boolean;
  grass?(x: number, y: number, z: number): boolean;
  /** A track's wide band that keeps generated canopies back from its edge. */
  verge?: boolean;
  /** Whether a hand-placed plant is exempt. */
  spares?(kind: PlantKind, flags: number, x: number, y: number, z: number, h: number, r: number): boolean;
}

export const ROUTE_MARGIN = 1.5, TREE_MARGIN = 2, ROUTE_HEADROOM = 6, ROUTE_BELOW = 1.5;

const MASK_ALL = ['vegetation', 'all', 'cut', 'cutGround', 'ground'];
const MASK_MEDIAN = ['medians', 'kerbs', 'flatten', 'flattenEdges'];

/** What a core mask removes: everything, understory only and/or median plants. */
export function maskEffect(e: Pick<Exclusion, 'appliesTo' | 'flags'>) {
  const names: string[] = [...(e.appliesTo ?? []), ...(e.flags ?? [])];
  const all = names.some((n) => MASK_ALL.includes(n));
  return { all, under: !all && names.includes('clearProps'), median: !all && names.some((n) => MASK_MEDIAN.includes(n)) };
}

export function maskItem(e: Exclusion): ClearItem | null {
  if (!e.ring?.length && !e.corridor) return null;
  const { all, under, median } = maskEffect(e);
  if (!all && !under && !median) return null;
  const lo = e.minY ?? -Infinity, hi = e.maxY ?? Infinity, b = e.bounds;
  // inMask does its own y test only when y is passed; vertical overlap is handled here.
  return {
    x0: b.minX, z0: b.minZ, x1: b.maxX, z1: b.maxZ,
    verge: /^track:[^:]+$/.test(e.owner ?? '') && e.appliesTo?.length === 1 && e.appliesTo[0] === 'vegetation' && !e.corridor && !e.flags?.length,
    hits: (kind, flags, x, y, z, h) => (all || (median && (flags & FLAG_MEDIAN) !== 0) || (under && kind !== 'tree' && kind !== 'palm'))
      && y + h > lo && y <= hi && inMask(e, x, z),
    grass: all ? (x, y, z) => y + 0.3 >= lo && y <= hi && inMask(e, x, z) : undefined,
  };
}

export function clearanceItems(c: Clearance): ClearItem[] {
  const core = furnitureCore(c);
  const grassOn = c.clearGrass ?? (c.affects ?? 'all') === 'all';
  const make = (part: Clearance): ClearItem => {
    const [x0, z0, x1, z1] = clearanceBounds(part), pad = 2;
    return {
      x0: x0 - pad, z0: z0 - pad, x1: x1 + pad, z1: z1 + pad,
      hits: (k, f, x, y, z, h, r) => clears(part, k, f, x, y, z, h, r),
      spares: core ? (k, f, x, y, z, h, r) => !clears(core, k, f, x, y, z, h, r) : c.affects === 'understory' && c.corridor ? (_k, _f, _x, y) => outranks(c, y) : undefined,
      grass: grassOn ? (x, y, z) => { const s = clearanceSpan(part, x, z); return !!s && y + 0.3 >= s[0] && y <= s[1]; } : undefined,
    };
  };
  // Split long corridors so each lookup only tests nearby segments.
  if (!c.polygon && c.corridor && c.corridor.length > 12) {
    const out: ClearItem[] = [];
    for (let i = 0; i < c.corridor.length - 1; i += 8) out.push(make({ ...c, corridor: c.corridor.slice(i, i + 9) }));
    return out;
  }
  return c.polygon || c.corridor ? [make(c)] : [];
}

interface RP { x: number; y: number; z: number; l: number; r: number }

function routeSegment(a: RP, b: RP): ClearItem {
  const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
  const m = Math.max(a.l, a.r, b.l, b.r) + ROUTE_MARGIN;
  const test = (x: number, y: number, z: number, h: number, pad: number) => {
    let t = ((x - a.x) * dx + (z - a.z) * dz) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ry = a.y + (b.y - a.y) * t;
    if (y + h <= ry - ROUTE_BELOW || y >= ry + ROUTE_HEADROOM) return false;
    const ex = x - a.x - dx * t, ez = z - a.z - dz * t;
    // Positive cross product (dz, -dx)·e is the left side of travel.
    const left = dz * ex - dx * ez > 0;
    const w = (left ? a.l + (b.l - a.l) * t : a.r + (b.r - a.r) * t) + ROUTE_MARGIN + pad;
    return ex * ex + ez * ez < w * w;
  };
  return {
    x0: Math.min(a.x, b.x) - m - 2, z0: Math.min(a.z, b.z) - m - 2, x1: Math.max(a.x, b.x) + m + 2, z1: Math.max(a.z, b.z) + m + 2,
    // Trunks keep 2 m from the route edge; their crowns may overhang it.
    hits: (k, _f, x, y, z, h, r) => test(x, y, z, h, k === 'tree' || k === 'palm' ? Math.max(r, TREE_MARGIN - ROUTE_MARGIN) : r),
    grass: (x, y, z) => test(x, y, z, 0.3, 0),
  };
}

/** Clearance along the main route and every shortcut of a race track in the city. */
export function routeItems(t: TrackRuntime): ClearItem[] {
  const def = t.def;
  if (!def.inCity || def.layout === 'open') return [];
  const out: ClearItem[] = [];
  const add = (pts: RP[]) => { for (let i = 1; i < pts.length; i++) out.push(routeSegment(pts[i - 1], pts[i])); };
  const sample = (route: string | undefined, s0: number, s1: number): RP[] => {
    const n = Math.min(8000, Math.max(1, Math.ceil(Math.abs(s1 - s0) / 4))), pts: RP[] = [];
    for (let i = 0; i <= n; i++) {
      const s = s0 + ((s1 - s0) * i) / n;
      const m = t.sampleAt(t.loop && i === n && s0 === 0 && s1 >= t.length ? s - 1e-3 : s, route);
      pts.push({ x: m.center.x, y: m.center.y, z: m.center.z, l: m.left?.halfWidth ?? m.halfWidth, r: m.right?.halfWidth ?? m.halfWidth });
    }
    return pts;
  };
  const authored = (r: TrackRuntime['def']['main'], loop: boolean): RP[] => {
    const p = r.points.map((q) => ({ x: q.x, y: q.y, z: q.z, l: q.width / 2, r: q.width / 2 }));
    if (loop && p.length > 2) p.push(p[0]);
    return p;
  };
  const one = (r: TrackRuntime['def']['main'], id: string | undefined, s0: number, s1: number) => {
    let pts: RP[] = [];
    try { pts = sample(id, s0, s1); } catch { /* fall back to authored points */ }
    // Guard against runtimes that ignore the route argument.
    if (id && r.points.length > 2 && pts.length > 2) {
      const mid = r.points[r.points.length >> 1];
      if (!pts.some((p) => Math.hypot(p.x - mid.x, p.z - mid.z) < mid.width)) pts = [];
    }
    add(pts.length > 1 ? pts : authored(r, !id && t.loop));
  };
  if (t.length > 0) one(def.main, undefined, 0, t.length);
  for (const s of def.shortcuts ?? []) one(s, s.id, s.sStart, t.loop && s.sEnd < s.sStart ? s.sEnd + t.length : s.sEnd);
  return out;
}

const G = 32;
const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);

/** Incrementally maintained grid over clearance shapes. */
export class ClearIndex {
  private grid = new Map<number, ClearItem[]>();
  private huge = new Set<ClearItem>();
  /** Only the items that affect grass, which is sampled far more often. */
  private lawnGrid = new Map<number, ClearItem[]>();
  private lawnHuge: ClearItem[] = [];
  private lastKey = NaN;
  private lastCell: ClearItem[] | undefined;
  size = 0;
  constructor(items: ClearItem[] = []) { for (const it of items) this.add(it); }
  get empty() { return this.size === 0; }
  private span(it: Box, f: (k: number) => void): boolean {
    const i0 = Math.floor(it.x0 / G), i1 = Math.floor(it.x1 / G), j0 = Math.floor(it.z0 / G), j1 = Math.floor(it.z1 / G);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 1200) return false;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) f(key(i, j));
    return true;
  }
  private static valid(it: Box) { return Number.isFinite(it.x0 + it.z0 + it.x1 + it.z1); }
  add(it: ClearItem) {
    if (!ClearIndex.valid(it)) return;
    this.size++;
    const put = (g: Map<number, ClearItem[]>) => (k: number) => { const c = g.get(k); if (c) c.push(it); else g.set(k, [it]); };
    if (!this.span(it, put(this.grid))) this.huge.add(it);
    if (it.grass) { this.lastKey = NaN; if (!this.span(it, put(this.lawnGrid))) this.lawnHuge.push(it); }
  }
  remove(it: ClearItem) {
    if (!ClearIndex.valid(it)) return;
    this.size--;
    if (!this.span(it, (k) => {
      const c = this.grid.get(k); if (!c) return;
      const i = c.indexOf(it); if (i >= 0) { c[i] = c[c.length - 1]; c.pop(); }
      if (!c.length) this.grid.delete(k);
    })) this.huge.delete(it);
    if (it.grass) {
      this.lastKey = NaN;
      if (!this.span(it, (k) => {
        const c = this.lawnGrid.get(k), i = c ? c.indexOf(it) : -1;
        if (c && i >= 0) { c.splice(i, 1); if (!c.length) this.lawnGrid.delete(k); }
      })) { const i = this.lawnHuge.indexOf(it); if (i >= 0) this.lawnHuge.splice(i, 1); }
    }
  }
  private lawnCell(x: number, z: number) {
    const k = key(Math.floor(x / G), Math.floor(z / G));
    if (k !== this.lastKey) { this.lastKey = k; this.lastCell = this.lawnGrid.get(k); }
    return this.lastCell;
  }
  mayTouch(x0: number, z0: number, x1: number, z1: number) {
    const ov = (b: Box) => b.x0 <= x1 && b.x1 >= x0 && b.z0 <= z1 && b.z1 >= z0;
    for (const h of this.huge) if (ov(h)) return true;
    for (let i = Math.floor(x0 / G); i <= Math.floor(x1 / G); i++) for (let j = Math.floor(z0 / G); j <= Math.floor(z1 / G); j++) if (this.grid.get(key(i, j))?.some(ov)) return true;
    return false;
  }
  private scan(x: number, z: number, f: (it: ClearItem) => boolean) {
    for (const it of this.huge) if (x >= it.x0 && x <= it.x1 && z >= it.z0 && z <= it.z1 && f(it)) return true;
    const c = this.grid.get(key(Math.floor(x / G), Math.floor(z / G)));
    if (c) for (const it of c) if (x >= it.x0 && x <= it.x1 && z >= it.z0 && z <= it.z1 && f(it)) return true;
    return false;
  }
  removes(kind: PlantKind, flags: number, x: number, y: number, z: number, h: number, r: number, authored = false, verge = false) {
    return this.scan(x, z, (it) => !(verge && it.verge) && it.hits(kind, flags, x, y, z, h, r) && !(authored && it.spares?.(kind, flags, x, y, z, h, r)));
  }
  /** Whether any clearance that affects grass could cover (x, z). */
  mayClearGrass(x: number, z: number) {
    const h = this.lawnHuge;
    for (let i = 0; i < h.length; i++) { const it = h[i]; if (x >= it.x0 && x <= it.x1 && z >= it.z0 && z <= it.z1) return true; }
    const c = this.lawnCell(x, z);
    if (c) for (let i = 0; i < c.length; i++) { const it = c[i]; if (x >= it.x0 && x <= it.x1 && z >= it.z0 && z <= it.z1) return true; }
    return false;
  }
  clearsGrass(x: number, y: number, z: number) {
    const h = this.lawnHuge;
    for (let i = 0; i < h.length; i++) { const it = h[i]; if (x >= it.x0 && x <= it.x1 && z >= it.z0 && z <= it.z1 && it.grass!(x, y, z)) return true; }
    const c = this.lawnCell(x, z);
    if (c) for (let i = 0; i < c.length; i++) { const it = c[i]; if (x >= it.x0 && x <= it.x1 && z >= it.z0 && z <= it.z1 && it.grass!(x, y, z)) return true; }
    return false;
  }
}
