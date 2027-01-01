/**
 * Exclusions and clearance masks as pure data, usable in Node, workers and the browser.
 */
import { pointInRing, rectsOverlap, ringBounds, type Rect2, type Ring } from './geo';

/**
 * What a mask removes. Known: buildings, roads, vegetation, props, medians, traffic, crowds, water, ground, all.
 * Teams may define more (e.g. 'cut', 'flatten').
 */
export type ExclusionTarget = 'buildings' | 'roads' | 'vegetation' | 'props' | 'medians' | 'traffic' | 'crowds' | 'water' | 'ground' | 'all' | (string & {});

export interface MaskDef {
  /** Polygon in world [x, z] ... */
  ring?: Ring;
  /** ... or a corridor along a polyline. */
  corridor?: { path: Ring; halfWidth: number };
  appliesTo?: ExclusionTarget[];
  minY?: number; maxY?: number;
  /** Geo feature ids this replaces outright. */
  replaces?: string[];
  /** Free-form intents, e.g. 'cut', 'flatten', 'permanent'. */
  flags?: string[];
}
export interface Exclusion extends MaskDef { owner: string; ring: Ring; appliesTo: ExclusionTarget[]; bounds: Rect2 }

export function makeMask(owner: string, m: MaskDef, dflt: ExclusionTarget[] = ['buildings']): Exclusion {
  const pts = m.ring ?? m.corridor?.path ?? [];
  const b = ringBounds(pts), pad = m.corridor?.halfWidth ?? 0;
  return { ...m, owner, ring: m.ring ?? [], appliesTo: m.appliesTo ?? dflt, bounds: { minX: b.minX - pad, minZ: b.minZ - pad, maxX: b.maxX + pad, maxZ: b.maxZ + pad } };
}

const CELL = 128;
const ck = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);
const ci = (v: number) => Math.floor(v / CELL);
const finite = (b: Rect2) => Number.isFinite(b.minX + b.minZ + b.maxX + b.maxZ);

function nearSeg(path: Ring, i: number, w: number, x: number, z: number) {
  const a = path[i], b = path[i + 1], ax = a[0], az = a[1], dx = b[0] - ax, dz = b[1] - az;
  // Cheap rejection before the exact test.
  const lim = w + 1e-6;
  if ((dx >= 0 ? x < ax - lim || x > b[0] + lim : x < b[0] - lim || x > ax + lim) || (dz >= 0 ? z < az - lim || z > b[1] + lim : z < b[1] - lim || z > az + lim)) return false;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t) <= w;
}

/** Visit the cells a segment's padded bounds touch. Returns false when that is too many. */
function segCells(path: Ring, i: number, w: number, visit: (k: number) => void) {
  const a = path[i], b = path[i + 1], p = w + 1e-6;
  const x0 = ci(Math.min(a[0], b[0]) - p), x1 = ci(Math.max(a[0], b[0]) + p), z0 = ci(Math.min(a[1], b[1]) - p), z1 = ci(Math.max(a[1], b[1]) + p);
  if (!((x1 - x0 + 1) * (z1 - z0 + 1) <= 1024)) return false;
  for (let u = x0; u <= x1; u++) for (let v = z0; v <= z1; v++) visit(ck(u, v));
  return true;
}
const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => { const l = m.get(k); if (l) { if (l[l.length - 1] !== v) l.push(v); } else m.set(k, [v]); };

const corridors = new WeakMap<Ring, { w: number; n: number; cells: Map<number, number[]> | null }>();
function corridorCells(path: Ring, w: number) {
  let c = corridors.get(path);
  if (c && c.w === w && c.n === path.length) return c.cells;
  const cells = new Map<number, number[]>();
  let ok = w >= 0;
  for (let i = 0; ok && i < path.length - 1; i++) ok = segCells(path, i, w, (k) => push(cells, k, i));
  corridors.set(path, (c = { w, n: path.length, cells: ok ? cells : null }));
  return c.cells;
}

export function inMask(e: Exclusion, x: number, z: number, y?: number): boolean {
  const b = e.bounds;
  if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return false;
  if (y !== undefined && ((e.minY !== undefined && y < e.minY) || (e.maxY !== undefined && y > e.maxY))) return false;
  if (e.corridor) {
    const { path, halfWidth } = e.corridor;
    const cells = path.length > 24 ? corridorCells(path, halfWidth) : null;
    if (cells) {
      const l = cells.get(ck(ci(x), ci(z)));
      if (l) for (let k = 0; k < l.length; k++) if (nearSeg(path, l[k], halfWidth, x, z)) return true;
      return false;
    }
    for (let i = 0; i < path.length - 1; i++) if (nearSeg(path, i, halfWidth, x, z)) return true;
    return false;
  }
  return pointInRing(x, z, e.ring);
}
export const maskApplies = (e: Exclusion, t: ExclusionTarget) => t === 'all' || e.appliesTo.includes('all') || e.appliesTo.includes(t);

/** Uniform grid over mask bounds. Entries too large for the grid stay in a short list. */
class Grid {
  cells = new Map<number, number[]>();
  wide: number[] = [];
  insert(e: Exclusion, id: number) {
    const b = e.bounds;
    if (!finite(b)) { if (b.minX <= b.maxX && b.minZ <= b.maxZ) this.wide.push(id); return; }
    const x0 = ci(b.minX), x1 = ci(b.maxX), z0 = ci(b.minZ), z1 = ci(b.maxZ);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 256) { this.wide.push(id); return; }
    for (let u = x0; u <= x1; u++) for (let v = z0; v <= z1; v++) push(this.cells, ck(u, v), id);
  }
}

const lists = new WeakMap<readonly Exclusion[], { n: number; first: Exclusion; last: Exclusion; grid: Grid | null; uses: number }>();
/** Usable inside workers on an already filtered list. Long lists queried repeatedly get a spatial index. */
export const isExcluded = (list: readonly Exclusion[], x: number, z: number, y?: number) => {
  const n = list.length;
  if (n > 32) {
    let c = lists.get(list);
    if (!c || c.n !== n || c.first !== list[0] || c.last !== list[n - 1]) lists.set(list, (c = { n, first: list[0], last: list[n - 1], grid: null, uses: 0 }));
    if (c.grid || ++c.uses > 8) {
      if (!c.grid) { c.grid = new Grid(); for (let i = 0; i < n; i++) c.grid.insert(list[i], i); }
      const l = c.grid.cells.get(ck(ci(x), ci(z))), w = c.grid.wide;
      if (l) for (let k = 0; k < l.length; k++) if (inMask(list[l[k]], x, z, y)) return true;
      for (let k = 0; k < w.length; k++) if (inMask(list[w[k]], x, z, y)) return true;
      return false;
    }
  }
  return list.some((e) => inMask(e, x, z, y));
};

const global = (e: Exclusion) => !e.ring.length && !e.corridor && !!e.replaces?.length;

export class Exclusions {
  private items: Exclusion[] = [];
  private replaced = new Set<string>();
  private grid: Grid | null = null;
  private indexed = 0;
  private everywhere: number[] = [];
  /** Bumped on every change; race-only masks come and go without reload. */
  version = 0;
  add(owner: string, ring: Ring, appliesTo: ExclusionTarget[] = ['buildings']): Exclusion { return this.addMask(owner, { ring, appliesTo }); }
  addMask(owner: string, m: MaskDef): Exclusion {
    const e = makeMask(owner, m);
    this.items.push(e); this.version++;
    if (e.replaces) for (const id of e.replaces) this.replaced.add(id);
    return e;
  }
  removeOwner(owner: string) {
    this.items = this.items.filter((e) => e.owner !== owner);
    this.version++;
    this.replaced = new Set();
    for (const e of this.items) if (e.replaces) for (const id of e.replaces) this.replaced.add(id);
    this.grid = null;
  }
  private index() {
    if (!this.grid) { this.grid = new Grid(); this.indexed = 0; this.everywhere = []; }
    for (; this.indexed < this.items.length; this.indexed++) {
      const e = this.items[this.indexed];
      if (global(e)) this.everywhere.push(this.indexed); else this.grid.insert(e, this.indexed);
    }
    return this.grid;
  }
  has(x: number, z: number, t: ExclusionTarget, y?: number) {
    const it = this.items;
    if (it.length <= 16) return it.some((e) => maskApplies(e, t) && inMask(e, x, z, y));
    const g = this.index(), l = g.cells.get(ck(ci(x), ci(z)));
    if (l) for (let k = 0; k < l.length; k++) { const e = it[l[k]]; if (maskApplies(e, t) && inMask(e, x, z, y)) return true; }
    for (let k = 0; k < g.wide.length; k++) { const e = it[g.wide[k]]; if (maskApplies(e, t) && inMask(e, x, z, y)) return true; }
    return false;
  }
  /** True if some mask replaces this geo feature id. */
  isReplaced(geoId: string) { return this.replaced.has(geoId); }
  query(r: Rect2, t: ExclusionTarget) {
    const it = this.items;
    const x0 = ci(r.minX), x1 = ci(r.maxX), z0 = ci(r.minZ), z1 = ci(r.maxZ);
    if (it.length <= 16 || x1 < x0 || z1 < z0 || !((x1 - x0 + 1) * (z1 - z0 + 1) <= 4096)) return it.filter((e) => maskApplies(e, t) && (rectsOverlap(e.bounds, r) || global(e)));
    const g = this.index(), ids: number[] = [];
    const take = (l: number[] | undefined, single: boolean) => {
      if (l) for (let k = 0; k < l.length; k++) {
        const e = it[l[k]], b = e.bounds;
        // Count each mask once, in the first cell shared with the query.
        if (rectsOverlap(b, r) && (single || ck(Math.max(x0, ci(b.minX)), Math.max(z0, ci(b.minZ))) === cur) && maskApplies(e, t)) ids.push(l[k]);
      }
    };
    let cur = 0;
    for (let u = x0; u <= x1; u++) for (let v = z0; v <= z1; v++) take(g.cells.get((cur = ck(u, v))), false);
    take(g.wide, true);
    for (const i of this.everywhere) if (maskApplies(it[i], t)) ids.push(i);
    return ids.sort((a, b) => a - b).map((i) => it[i]);
  }
  all(): readonly Exclusion[] { return this.items; }
}
