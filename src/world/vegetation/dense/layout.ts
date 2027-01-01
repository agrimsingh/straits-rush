/** Reading dense layouts and the areas of stock planting they replace. Pure. */
import type { ClearWhat, DenseBed, DenseClear, DenseLayout, DenseTree, V2, V3 } from './types';

export type Bounds = [number, number, number, number];

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const isV3 = (p: any): p is V3 => Array.isArray(p) && p.length >= 3 && p.slice(0, 3).every((v) => typeof v === 'number' && Number.isFinite(v));
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);

export type TreeInput = Pick<DenseTree, 'pos'> & Partial<DenseTree>;
export type BedInput = Pick<DenseBed, 'inner' | 'outer'> & Partial<DenseBed>;
export interface LayoutInput { version?: number; track?: string; trees?: TreeInput[]; beds?: BedInput[]; clear?: DenseClear[]; zones?: Record<string, boolean> }

/** Fill defaults and drop malformed entries. Entries with form 'none' are left out. */
export function readLayout(raw: LayoutInput, track = ''): DenseLayout {
  if (!raw || typeof raw !== 'object') throw new Error('dense layout is not an object');
  if ((raw.version ?? 1) !== 1) throw new Error(`dense layout version ${raw.version} is not supported`);
  const trees: DenseTree[] = [], beds: DenseBed[] = [], clear: DenseClear[] = [];
  arr(raw.trees).forEach((t, i) => {
    if (!t || !isV3(t.pos) || t.form === 'none') return;
    const height = num(t.height, 12);
    if (height <= 0 || height > 80) return;
    const crown = num(t.crown, height * 0.7);
    trees.push({ ...t, id: String(t.id ?? `t${i}`), pos: t.pos, form: typeof t.form === 'string' ? t.form : 'oval-crown', height, crown: crown > 0 ? Math.min(crown, 60) : height * 0.7,
      clear: Math.min(height * 0.9, Math.max(0, num(t.clear, height * 0.3))), heading: num(t.heading, 0), seed: num(t.seed, i + 1), s: num(t.s, 0) });
  });
  arr(raw.beds).forEach((b, i) => {
    if (!b || b.form === 'none') return;
    const inner = arr(b.inner), outer = arr(b.outer);
    if (inner.length < 2 || inner.length !== outer.length || !inner.every(isV3) || !outer.every(isV3)) return;
    const height = num(b.height, 0.8);
    let len = 0;
    for (let k = 1; k < inner.length; k++) len += Math.hypot(inner[k][0] - inner[k - 1][0], inner[k][2] - inner[k - 1][2]);
    if (height <= 0 || len < 0.4) return;
    beds.push({ ...b, id: String(b.id ?? `b${i}`), form: typeof b.form === 'string' ? b.form : 'clipped-hedge', height, inner, outer, seed: num(b.seed, i + 1), s: num(b.s, 0) });
  });
  for (const c of arr(raw.clear)) {
    const what = [c?.what ?? []].flat().filter((w) => w === 'trees' || w === 'palms' || w === 'understory' || w === 'grass') as ClearWhat[];
    const polygon = arr(c?.polygon).filter((p) => Array.isArray(p) && Number.isFinite(p[0] + p[1])) as V2[];
    if (!what.length || polygon.length < 3) continue;
    const e: DenseClear = { what, polygon };
    if (Array.isArray(c.y) && Number.isFinite(c.y[0]) && Number.isFinite(c.y[1])) e.y = [c.y[0], c.y[1]];
    if (c.all === true) e.all = true;
    if (typeof c.zone === 'string' && c.zone) e.zone = c.zone;
    clear.push(e);
  }
  for (const e of [...trees, ...beds]) if (e.zone !== undefined && (typeof e.zone !== 'string' || !e.zone)) delete e.zone;
  const out: DenseLayout = { version: 1, track: raw.track ?? track, trees, beds, clear };
  if (raw.zones && typeof raw.zones === 'object') out.zones = Object.fromEntries(Object.entries(raw.zones).map(([k, v]) => [k, v === true]));
  return out;
}

/** Areas under the given plants, for layouts that name none. */
export function footprint(trees: DenseTree[], beds: DenseBed[], grass = false): DenseClear[] {
  const out: DenseClear[] = trees.map((t) => {
    const r = Math.max(2.5, t.crown * 0.4);
    return { what: ['trees'], polygon: Array.from({ length: 10 }, (_, k): V2 => [t.pos[0] + Math.cos(k * 0.6283) * r, t.pos[2] + Math.sin(k * 0.6283) * r]) };
  });
  for (const b of beds) {
    const what: ClearWhat[] = grass ? ['understory', 'grass'] : ['understory'];
    // Short pieces keep long curved beds cheap to test.
    for (let i = 0; i < b.inner.length - 1; i += 8) {
      const xz = (p: V3): V2 => [p[0], p[2]];
      out.push({ what, polygon: [...b.inner.slice(i, i + 9).map(xz), ...b.outer.slice(i, i + 9).reverse().map(xz)] });
    }
  }
  return out;
}

export interface Shape { p: V2[]; b: Bounds; y?: readonly [number, number]; all?: boolean }
const CELL = 32;
const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);

export function inside(p: V2[], x: number, z: number) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i], b = p[j];
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

/** Union of polygons on a grid. */
export class Area {
  readonly bounds: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
  private grid = new Map<number, Shape[]>();
  size = 0;
  /** Cut out of this area. */
  except: Area | null = null;
  constructor(polys: V2[][] = []) { for (const p of polys) this.add(p); }
  readonly shapes: Shape[] = [];
  add(p: V2[], y?: readonly [number, number], all?: boolean) {
    const b: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, z] of p) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z); }
    const B = this.bounds;
    B[0] = Math.min(B[0], b[0]); B[1] = Math.min(B[1], b[1]); B[2] = Math.max(B[2], b[2]); B[3] = Math.max(B[3], b[3]);
    const s: Shape = { p, b, y, all };
    this.size++; this.shapes.push(s);
    for (let i = Math.floor(b[0] / CELL); i <= Math.floor(b[2] / CELL); i++) for (let j = Math.floor(b[1] / CELL); j <= Math.floor(b[3] / CELL); j++) {
      const k = key(i, j), l = this.grid.get(k);
      if (l) l.push(s); else this.grid.set(k, [s]);
    }
  }
  has = (x: number, z: number): boolean => {
    const l = this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (l) for (const { p, b } of l) if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && inside(p, x, z)) return !this.except?.has(x, z);
    return false;
  };
  /** The shape holding (x, z) that accepts height `y`. */
  at(x: number, z: number, y: number): Shape | null {
    const l = this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (l) for (const s of l) {
      const b = s.b;
      if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && (!s.y || (y >= s.y[0] && y <= s.y[1])) && inside(s.p, x, z)) return this.except?.has(x, z) ? null : s;
    }
    return null;
  }
}

/** Points of the kit on a grid, to find the one nearest a stock plant. */
export class Anchors {
  private grid = new Map<number, { p: V3; tag: number }[]>();
  add(p: V3, tag = 0) {
    const k = key(Math.floor(p[0] / CELL), Math.floor(p[2] / CELL)), l = this.grid.get(k);
    if (l) l.push({ p, tag }); else this.grid.set(k, [{ p, tag }]);
  }
  /** Whether any point lies inside polygon `p`. */
  inside(p: V2[]) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of p) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
      const l = this.grid.get(key(i, j));
      if (l) for (const e of l) if (e.p[0] >= x0 && e.p[0] <= x1 && e.p[2] >= z0 && e.p[2] <= z1 && inside(p, e.p[0], e.p[2])) return true;
    }
    return false;
  }
  /** Whether a point with `tag` lies within `r` metres (at most one cell). */
  within(x: number, y: number, z: number, r: number, tag: number) {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const l = this.grid.get(key(i + a, j + b));
      if (l) for (const e of l) if (e.tag === tag && (e.p[0] - x) ** 2 + (e.p[2] - z) ** 2 < r * r && Math.abs(e.p[1] - y) < 4) return true;
    }
    return false;
  }
  /** Nearest point within about one cell, preferring points near height `y`. */
  near(x: number, y: number, z: number) {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    let best: { p: V3; tag: number } | null = null, bd = Infinity;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const l = this.grid.get(key(i + a, j + b));
      if (l) for (const e of l) { const d = (e.p[0] - x) ** 2 + (e.p[2] - z) ** 2 + 4 * (e.p[1] - y) ** 2; if (d < bd) { bd = d; best = e; } }
    }
    return best;
  }
}

export const mid = (b: DenseBed, i: number): V3 => [(b.inner[i][0] + b.outer[i][0]) / 2, (b.inner[i][1] + b.outer[i][1]) / 2, (b.inner[i][2] + b.outer[i][2]) / 2];

export const areaOf = (clear: DenseClear[], what: ClearWhat) => {
  const a = new Area();
  for (const c of clear) if (c.what.includes(what)) a.add(c.polygon, c.y, c.all);
  return a;
};
