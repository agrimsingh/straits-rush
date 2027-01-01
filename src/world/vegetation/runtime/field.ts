/** Instance store on a uniform grid with clearance, thinning, queries, ground cover and trunk collision. Pure. */
import { TILE_SIZE } from '../../../core/geo';
import type { Exclusions } from '../../../core/masks';
import type { CollisionProvider, WallHit } from '../../../sim/trackTypes';
import * as api from '../core/api';
import { SPECIES, SPECIES_IDS, speciesIndex, type SpeciesId, type SpeciesInfo } from '../core/catalog';
import type { GroundSource } from '../core/grass';
import { COVER, FLAG_ABSOLUTE_Y, FLAG_HERO, type GroundRaster, type GroundTile, type PlantInstance, type PlantTile } from '../core/placement';
import { footprint, inStretch } from './stretch';
import { ClearIndex, clearanceItems, maskItem, type ClearItem } from './clearing';
import { indoorLevel } from './indoor';

export const INFO: SpeciesInfo[] = SPECIES_IDS.map((id) => SPECIES[id]);
export const IS_TALL = INFO.map((i) => i.kind === 'tree' || i.kind === 'palm');
const AUTHORED = INFO.map((i) => i.family === 'hero');
const COVER_NAMES = Object.keys(COVER) as (keyof typeof COVER)[];

export const CELL = 48;
const OFF = 1024;
const ckey = (i: number, j: number) => (i + OFF) * 2048 + (j + OFF);

/** Keep an instance at this density? Rank 0 and heroes always stay; rank 3 goes first. */
export function keepsAt(density: number, rank: number, flags: number, u: number): boolean {
  if (rank === 0 || (flags & FLAG_HERO) !== 0 || density >= 1) return true;
  return (rank - 1 + 0.25 + u * 0.75 + 0.0001) / 3.25 < density;
}

export const hash01 = (x: number, z: number) => {
  let h = Math.imul(Math.round(x * 16) | 0, 0x27d4eb2d) ^ Math.imul(Math.round(z * 16) | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};

export interface Cell {
  i: number; j: number;
  /** Contiguous range of city instances, plus separately added custom instances. */
  start: number; end: number; extra: number[] | null;
  y0: number; y1: number;
  /** Largest reach of any instance outside the cell. */
  pad: number;
  tall: number;
}

type Src = Pick<PlantTile, 'count' | 'species' | 'x' | 'y' | 'z' | 'heading' | 'scale' | 'spread' | 'variant' | 'seed' | 'flags' | 'rank'>;
export type Terrain = (x: number, z: number) => number;

export function toSource(list: readonly (Partial<PlantInstance> & api.ResolvedPlant)[]): Src {
  const n = list.length;
  const s: Src = { count: n, species: new Uint16Array(n), x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), heading: new Float32Array(n), scale: new Float32Array(n), spread: new Float32Array(n), variant: new Uint8Array(n), seed: new Uint8Array(n), flags: new Uint8Array(n), rank: new Uint8Array(n) };
  list.forEach((p, i) => {
    s.species[i] = speciesIndex(p.species); s.x[i] = p.x; s.y[i] = p.y; s.z[i] = p.z;
    s.heading[i] = p.heading; s.scale[i] = p.scale; s.spread[i] = p.spread; s.variant[i] = p.variant;
    s.seed[i] = p.seed ?? Math.floor(hash01(p.x, p.z) * 64); s.flags[i] = p.flags ?? 0; s.rank[i] = p.rank ?? 0;
  });
  return s;
}

const alloc = (n: number) => ({
  n, cap: n, sp: new Uint16Array(n), x: new Float32Array(n), y: new Float32Array(n), y0: new Float32Array(n), z: new Float32Array(n),
  cos: new Float32Array(n), sin: new Float32Array(n), scale: new Float32Array(n), spread: new Float32Array(n),
  variant: new Uint8Array(n), seed: new Uint8Array(n), flags: new Uint8Array(n), rank: new Uint8Array(n),
  hidden: new Uint8Array(n), custom: new Uint8Array(n), indoor: new Uint8Array(n), run: new Uint8Array(n), yields: new Uint8Array(n), cleared: new Uint8Array(n), on: new Uint8Array(n), slot: new Int16Array(n).fill(-1),
});
type Data = ReturnType<typeof alloc>;
function grow(d: Data, cap: number): Data {
  const g = alloc(cap) as any;
  for (const k in d) if (ArrayBuffer.isView((d as any)[k])) g[k].set((d as any)[k]);
  g.n = d.n;
  return g;
}

/** A render-only mask over existing vegetation. Collision is unaffected. */
export interface HideMask {
  /** [x0, z0, x1, z1] */
  bounds: readonly [number, number, number, number];
  plant?: (i: number) => boolean;
  grass?: (x: number, z: number) => boolean;
}

interface Lawn { patch: api.LawnPatch; b: number[]; code: number; keys: number[] }


export class VegField implements api.VegQuery {
  d = alloc(0);
  cells: Cell[] = [];
  private grid = new Map<number, Cell>();
  private ground: GroundRaster | null = null;
  private gtiles = new Map<number, GroundTile>();
  private lawns = new Map<api.LawnPatch, Lawn>();
  private lawnGrid = new Map<number, Lawn[]>();
  private clear = new ClearIndex();
  /** Live clearance sources (masks, API clearances, the route) and their indexed items. */
  private sources = new Map<object, ClearItem[]>();
  private route: ClearItem[] = [];
  private customSets = new Map<api.ResolvedPlant[], Int32Array>();
  private free: number[] = [];
  private terrain: Terrain | null = null;
  private density = 1;
  private seenReg = -1;
  private seenMasks = -1;
  private dirtyCells = new Set<Cell>();
  /** `layout` changes when city storage is rebuilt; `version` whenever what is visible changes. */
  layout = 0;
  version = 0;
  /** Cells whose tall plants changed since the renderer last drained this; null means all. */
  changed: Set<Cell> | null = null;
  /** Custom slots freed since the renderer last drained this; their indices may already hold new plants. */
  released = new Set<number>();
  private groundVersion = 0;
  private masks = new Set<HideMask>();

  /** Species with a drawable model, by catalog index; null counts every species. */
  drawn: Uint8Array | null = null;

  constructor(private opts: { masks?: Exclusions | null; terrain?: () => Terrain | null; registry?: boolean; groundY?: number } = {}) {}

  private groundLoader: (() => Promise<GroundRaster | null>) | null = null;
  private groundLoad: Promise<void> | null = null;
  /** Defer the cover raster until grass or a cover query asks for it. */
  deferGround(load: () => Promise<GroundRaster | null>) { this.groundLoader = load; this.groundLoad = null; }
  loadGround(): Promise<void> {
    const load = this.groundLoader;
    if (!load) return Promise.resolve();
    return (this.groundLoad ??= load().then((g) => { if (this.groundLoader === load) this.setGround(g); }));
  }
  private setGround(ground: GroundRaster | null) {
    this.ground = ground;
    this.gtiles.clear();
    if (ground) for (const t of ground.tiles.values()) this.gtiles.set(ckey(t.tx, t.tz), t);
    this.groundVersion++;
  }

  setCity(tiles: Src[], ground: GroundRaster | null) {
    this.setGround(ground);
    this.terrain = this.opts.terrain?.() ?? null;
    const n = tiles.reduce((a, s) => a + s.count, 0);
    const counts = new Map<number, number>(), keys = new Int32Array(n);
    const keyOf = (x: number, z: number) => ckey(Math.floor(x / CELL), Math.floor(z / CELL));
    let o = 0;
    for (const s of tiles) for (let i = 0; i < s.count; i++) { const k = (keys[o++] = keyOf(s.x[i], s.z[i])); counts.set(k, (counts.get(k) ?? 0) + 1); }
    this.cells = []; this.grid.clear(); this.customSets.clear(); this.free = []; this.released.clear(); this.dirtyCells.clear();
    let at = 0;
    const cursor = new Map<number, number>();
    for (const k of [...counts.keys()].sort((a, b) => a - b)) {
      const c = this.makeCell(k), m = counts.get(k)!;
      c.start = at; c.end = at + m; cursor.set(k, at); at += m;
    }
    this.d = alloc(n + (this.useReg ? Math.max(2048, n >> 2) : 0));
    this.d.n = n;
    o = 0;
    for (const s of tiles) for (let i = 0; i < s.count; i++) {
      const k = keys[o++], q = cursor.get(k)!;
      cursor.set(k, q + 1);
      this.put(q, this.grid.get(k)!, s, i, 0);
    }
    this.authored = false;
    for (let i = 0; i < n && !this.authored; i++) this.authored = AUTHORED[this.d.sp[i]];
    this.reseat();
    this.layout++;
    this.seenReg = this.seenMasks = -2;
    this.sync();
    for (const c of this.cells) this.recompute(c, -1e9, -1e9, 1e9, 1e9);
    this.changed = null; this.version++; this.groundVersion++;
  }

  private makeCell(k: number): Cell {
    const c: Cell = { i: (k >> 11) - OFF, j: (k & 2047) - OFF, start: 0, end: 0, extra: null, y0: Infinity, y1: -Infinity, pad: 0, tall: 0 };
    this.cells.push(c); this.grid.set(k, c);
    return c;
  }

  private put(q: number, c: Cell, s: Src, i: number, custom: number) {
    const d = this.d, sp = s.species[i], info = INFO[sp];
    d.sp[q] = sp; d.x[q] = s.x[i]; d.y0[q] = d.y[q] = s.y[i]; d.z[q] = s.z[i];
    d.cos[q] = Math.cos(s.heading[i]); d.sin[q] = Math.sin(s.heading[i]);
    d.scale[q] = s.scale[i]; d.spread[q] = s.spread[i]; d.variant[q] = s.variant[i];
    d.seed[q] = s.seed[i]; d.flags[q] = s.flags[i]; d.rank[q] = s.rank[i];
    d.custom[q] = custom; d.indoor[q] = 0; d.hidden[q] = this.masks.size && this.masked(q) ? 1 : 0; d.cleared[q] = 0; d.yields[q] = 0; d.run[q] = 0; d.slot[q] = -1;
    d.on[q] = this.visible(q);
    c.pad = Math.max(c.pad, Math.max(info.crown, info.length) * 0.6 * s.scale[i] * s.spread[i]);
    this.extend(c, q);
    if (IS_TALL[sp]) c.tall++;
  }
  private extend(c: Cell, q: number) {
    const info = INFO[this.d.sp[q]], y = this.d.y[q], h = info.height * this.d.scale[q];
    const lo = info.kind === 'drape' ? y - h : y;
    if (lo < c.y0) c.y0 = lo;
    if (y + h > c.y1) c.y1 = y + h;
  }
  private visible(i: number) {
    const d = this.d;
    return !d.hidden[i] && this.present(i) ? 1 : 0;
  }
  /** Whether the instance exists in the world, ignoring hide masks. */
  present(i: number) {
    const d = this.d;
    return !d.cleared[i] && !d.yields[i] && keepsAt(this.density, d.rank[i], d.flags[i], (d.seed[i] % 64) / 64);
  }

  /** Whether any hide mask covers this plant. */
  hiddenBy(i: number) { return this.masked(i); }
  /** Changes whenever a hide mask comes or goes, also where it overlaps another. */
  maskVersion = 0;
  /** Bumped whenever live clearances change, even where no city plant stands. */
  clearVersion = 0;
  private masked(i: number) {
    const x = this.d.x[i], z = this.d.z[i];
    for (const m of this.masks) { const b = m.bounds; if (m.plant && x >= b[0] && z >= b[1] && x <= b[2] && z <= b[3] && m.plant(i)) return true; }
    return false;
  }
  hidesGrass(x: number, z: number) { return this.masks.size > 0 && this.grassMasked(x, z); }
  private grassMasked(x: number, z: number) {
    for (const m of this.masks) { const b = m.bounds; if (m.grass && x >= b[0] && z >= b[1] && x <= b[2] && z <= b[3] && m.grass(x, z)) return true; }
    return false;
  }
  /** Stop drawing the plants and grass a mask covers. Returns a function that shows them again. */
  hide(m: HideMask): () => void {
    this.sync();
    this.masks.add(m); this.remask(m); this.maskVersion++;
    return () => { if (this.masks.delete(m)) { this.remask(m); this.maskVersion++; } };
  }
  private remask(m: HideMask) {
    if (m.grass) this.groundVersion++;
    if (!m.plant) return;
    const d = this.d;
    this.forCells(m.bounds[0], m.bounds[1], m.bounds[2], m.bounds[3], (c) => {
      const one = (i: number) => {
        const h = this.masked(i) ? 1 : 0;
        if (h === d.hidden[i]) return;
        d.hidden[i] = h; d.on[i] = this.visible(i);
        this.mark(c, true);
      };
      for (let i = c.start; i < c.end; i++) one(i);
      if (c.extra) c.extra.forEach(one);
    });
  }
  private mark(c: Cell, tall: boolean) {
    this.version++;
    if (tall && this.changed) this.changed.add(c);
  }

  setRoute(items: ClearItem[]) {
    this.dropSource(this.route);
    this.route = items;
    this.addSource(this.route, items);
    this.flush();
  }
  setDensity(dn: number) {
    if (dn === this.density) return;
    this.density = dn;
    const d = this.d;
    for (const c of this.cells) for (let i = c.start; i < c.end; i++) d.on[i] = this.visible(i);
    this.changed = null; this.version++;
  }

  private get useReg() { return this.opts.registry !== false; }

  /** Apply all registry, mask and terrain changes made since the last call, as one batch. */
  sync(): boolean {
    const v = this.version;
    const t = this.opts.terrain?.() ?? null;
    if (t !== this.terrain) { this.terrain = t; this.reseat(); for (const c of this.cells) this.dirtyCells.add(c); }
    const m = this.opts.masks;
    const masksMoved = !!m && this.seenMasks !== m.version, regMoved = this.useReg && this.seenReg !== api.registry.version;
    if (masksMoved || regMoved) {
      if (m) this.seenMasks = m.version;
      if (this.useReg) this.seenReg = api.registry.version;
      const R = api.registry, live = new Set<object>([this.route]);
      if (m) for (const e of m.all()) {
        live.add(e);
        if (!this.sources.has(e)) { const it = maskItem(e); this.addSource(e, it ? [it] : []); }
      }
      if (this.useReg) {
        for (const c of R.clearances) { live.add(c); if (!this.sources.has(c)) this.addSource(c, clearanceItems(c)); }
        for (const s of this.customSets.keys()) if (!R.plants.has(s)) this.removeCustom(s);
        for (const s of R.plants) if (!this.customSets.has(s)) this.addCustom(s);
        for (const l of this.lawns.keys()) if (!R.lawns.has(l)) this.removeLawn(l);
        for (const l of R.lawns) if (!this.lawns.has(l)) this.addLawn(l);
      }
      for (const k of this.sources.keys()) if (!live.has(k)) this.dropSource(k);
    }
    this.flush();
    if ((masksMoved || regMoved) && this.authored) this.yieldToAuthored();
    return v !== this.version;
  }

  private pending: ClearItem[] = [];
  private addSource(k: object, items: ClearItem[]) {
    this.sources.set(k, items);
    for (const it of items) { this.clear.add(it); this.pending.push(it); }
  }
  private dropSource(k: object) {
    const items = this.sources.get(k);
    if (!items) return;
    this.sources.delete(k);
    for (const it of items) { this.clear.remove(it); this.pending.push(it); }
  }
  private flush() {
    if (this.dirtyCells.size) {
      for (const c of this.dirtyCells) this.recompute(c, -1e9, -1e9, 1e9, 1e9);
      this.dirtyCells.clear();
    }
    if (!this.pending.length) return;
    this.clearVersion++;
    // Merge overlapping work per cell so a burst of small clearances costs one pass each.
    const boxes = new Map<Cell, number[]>();
    for (const it of this.pending) {
      if (it.grass) this.groundVersion++;
      if (!Number.isFinite(it.x0 + it.x1 + it.z0 + it.z1)) continue;
      this.forCells(it.x0, it.z0, it.x1, it.z1, (c) => {
        if (c.start === c.end) return;
        const b = boxes.get(c);
        if (b) { b[0] = Math.min(b[0], it.x0); b[1] = Math.min(b[1], it.z0); b[2] = Math.max(b[2], it.x1); b[3] = Math.max(b[3], it.z1); }
        else boxes.set(c, [it.x0, it.z0, it.x1, it.z1]);
      });
    }
    this.pending = [];
    for (const [c, b] of boxes) this.recompute(c, b[0], b[1], b[2], b[3]);
  }
  private recompute(c: Cell, x0: number, z0: number, x1: number, z1: number) {
    const d = this.d, empty = this.clear.empty;
    for (let i = c.start; i < c.end; i++) {
      const x = d.x[i], z = d.z[i];
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      let hit = 0;
      if (!empty) {
        const info = INFO[d.sp[i]], h = info.height * d.scale[i];
        const base = info.kind === 'drape' ? d.y[i] - h : d.y[i];
        hit = this.clear.removes(info.kind, d.flags[i], x, base, z, h, (info.trunk / 2) * d.scale[i], AUTHORED[d.sp[i]]) ? 1 : 0;
      }
      if (hit === d.cleared[i]) continue;
      d.cleared[i] = hit; d.on[i] = this.visible(i);
      this.mark(c, IS_TALL[d.sp[i]]);
    }
  }

  /** Whether a live clearance would remove a city plant of this species here. `verge` lets it stand in a track's cleared verge. */
  blocks(id: SpeciesId, x: number, y: number, z: number, scale: number, verge = false) {
    const i = SPECIES[id];
    return !this.clear.empty && this.clear.removes(i.kind, 0, x, y, z, i.height * scale, (i.trunk / 2) * scale, false, verge);
  }

  /** Instance indices of a registered set of added plants. */
  idsOf(list: api.ResolvedPlant[]): Int32Array | undefined { return this.customSets.get(list); }

  /** Re-evaluate hide masks for these added plants. */
  unhide(ids: ArrayLike<number>) {
    const d = this.d;
    for (let k = 0; k < ids.length; k++) {
      const i = ids[k], h = this.masks.size && this.masked(i) ? 1 : 0;
      if (h === d.hidden[i]) continue;
      d.hidden[i] = h; d.on[i] = this.visible(i);
      this.mark(this.grid.get(ckey(Math.floor(d.x[i] / CELL), Math.floor(d.z[i] / CELL)))!, true);
    }
  }

  private addCustom(list: api.ResolvedPlant[]) {
    const s = toSource(list.map((p) => ({ ...p, flags: FLAG_ABSOLUTE_Y | FLAG_HERO })));
    const ids = new Int32Array(list.length);
    let run = 0;
    for (let i = 0; i < list.length; i++) {
      const p = list[i], o = list[i - 1];
      // Consecutive pieces of one species form a run.
      if (!o || o.species !== p.species || Math.hypot(o.x - p.x, o.z - p.z) > 8) run = Math.floor(hash01(Math.round(p.x), Math.round(p.z)) * 256);
      let q = this.free.pop();
      if (q === undefined) {
        if (this.d.n === this.d.cap) this.d = grow(this.d, Math.max(1024, this.d.cap * 2));
        q = this.d.n++;
      }
      const k = ckey(Math.floor(s.x[i] / CELL), Math.floor(s.z[i] / CELL));
      const c = this.grid.get(k) ?? this.makeCell(k);
      this.put(q, c, s, i, 1);
      this.d.run[q] = run; this.d.indoor[q] = indoorLevel(p.indoor);
      (c.extra ??= []).push(q);
      ids[i] = q;
      this.mark(c, IS_TALL[s.species[i]]);
    }
    this.customSets.set(list, ids);
  }
  private authored = false;
  /** Inside the stretch, added planting steps aside where a hand-placed plant already stands. */
  private yieldToAuthored() {
    const d = this.d;
    for (const ids of this.customSets.values()) for (const q of ids) {
      const x = d.x[q], z = d.z[q];
      if (!inStretch(x, z) || AUTHORED[d.sp[q]]) continue;
      const tall = IS_TALL[d.sp[q]], r0 = footprint(INFO[d.sp[q]].id, d.scale[q]);
      let hit = 0;
      this.forCells(x - 12, z - 12, x + 12, z + 12, (c) => {
        for (let i = c.start; i < c.end && !hit; i++) {
          if (!AUTHORED[d.sp[i]] || d.cleared[i] || IS_TALL[d.sp[i]] !== tall || Math.abs(d.y[i] - d.y[q]) > (tall ? 1.5 : 0.12)) continue;
          const r = (r0 + footprint(INFO[d.sp[i]].id, d.scale[i])) * (tall ? 0.6 : 0.75);
          if ((d.x[i] - x) ** 2 + (d.z[i] - z) ** 2 < r * r) hit = 1;
        }
      });
      if (hit === d.yields[q]) continue;
      d.yields[q] = hit; d.on[q] = this.visible(q);
      this.mark(this.grid.get(ckey(Math.floor(x / CELL), Math.floor(z / CELL)))!, tall);
    }
  }
  private removeCustom(list: api.ResolvedPlant[]) {
    const ids = this.customSets.get(list)!, d = this.d;
    this.customSets.delete(list);
    const hit = new Set<Cell>();
    for (const q of ids) {
      const c = this.grid.get(ckey(Math.floor(d.x[q] / CELL), Math.floor(d.z[q] / CELL)))!;
      if (IS_TALL[d.sp[q]]) c.tall--;
      d.on[q] = 0; d.cleared[q] = 1; d.slot[q] = -1;
      this.free.push(q); this.released.add(q); hit.add(c); this.mark(c, IS_TALL[d.sp[q]]);
    }
    for (const c of hit) { const e = c.extra!.filter((q) => !d.cleared[q]); c.extra = e.length ? e : null; }
  }

  private addLawn(p: api.LawnPatch) {
    if (!p.polygon || p.polygon.length < 3) { this.lawns.set(p, { patch: p, b: [0, 0, 0, 0], code: 0, keys: [] }); return; }
    const xs = p.polygon.map((q) => q[0]), zs = p.polygon.map((q) => q[1]), dens = p.density ?? 1;
    const l: Lawn = { patch: p, b: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], code: ((COVER[p.cover ?? 'lawn'] ?? 1) << 4) | Math.max(1, Math.min(15, Math.round(dens > 1 ? dens : dens * 15))), keys: [] };
    for (let i = Math.floor(l.b[0] / CELL); i <= Math.floor(l.b[2] / CELL); i++) for (let j = Math.floor(l.b[1] / CELL); j <= Math.floor(l.b[3] / CELL); j++) {
      const k = ckey(i, j), c = this.lawnGrid.get(k);
      l.keys.push(k);
      if (c) c.push(l); else this.lawnGrid.set(k, [l]);
    }
    this.lawns.set(p, l); this.groundVersion++;
  }
  private removeLawn(p: api.LawnPatch) {
    const l = this.lawns.get(p)!;
    this.lawns.delete(p);
    for (const k of l.keys) { const c = this.lawnGrid.get(k)!.filter((o) => o !== l); if (c.length) this.lawnGrid.set(k, c); else this.lawnGrid.delete(k); }
    this.groundVersion++;
  }

  /** Re-seat ground-standing city plants, optionally only inside a rectangle. */
  reseat(box?: [number, number, number, number]) {
    const d = this.d, t = this.terrain;
    const one = (c: Cell) => {
      for (let i = c.start; i < c.end; i++) {
        if (d.flags[i] & FLAG_ABSOLUTE_Y || INFO[d.sp[i]].kind === 'drape') continue;
        const y = t ? t(d.x[i], d.z[i]) : d.y0[i];
        const ny = Math.fround(Number.isFinite(y) ? y : d.y0[i]);
        if (Math.abs(ny - d.y[i]) < 0.01) continue;
        d.y[i] = ny; this.extend(c, i);
        if (box) { this.dirtyCells.add(c); this.mark(c, IS_TALL[d.sp[i]]); this.groundVersion++; }
      }
      if (!box) this.mark(c, true);
    };
    if (box) { this.forCells(box[0], box[1], box[2], box[3], one); this.flush(); } else this.cells.forEach(one);
  }

  forCells(x0: number, z0: number, x1: number, z1: number, f: (c: Cell) => void) {
    const i0 = Math.floor(x0 / CELL), i1 = Math.floor(x1 / CELL), j0 = Math.floor(z0 / CELL), j1 = Math.floor(z1 / CELL);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > this.cells.length) { for (const c of this.cells) if (c.i >= i0 && c.i <= i1 && c.j >= j0 && c.j <= j1) f(c); return; }
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const c = this.grid.get(ckey(i, j)); if (c) f(c); }
  }

  private liveTrunks(x: number, z: number, r: number, f: (i: number) => void) {
    this.sync();
    const d = this.d;
    this.forCells(x - r, z - r, x + r, z + r, (c) => {
      if (c.tall <= 0) return;
      for (let i = c.start; i < c.end; i++) if (IS_TALL[d.sp[i]] && !d.cleared[i] && (!this.drawn || this.drawn[d.sp[i]])) f(i);
      if (c.extra) for (const i of c.extra) if (IS_TALL[d.sp[i]] && !d.yields[i] && (!this.drawn || this.drawn[d.sp[i]])) f(i);
    });
  }

  trunksNear(x: number, z: number, r: number, shownOnly = false): api.Trunk[] {
    const out: api.Trunk[] = [];
    this.liveTrunks(x, z, r, (i) => {
      const d = this.d;
      if (shownOnly && d.hidden[i]) return;
      if ((d.x[i] - x) ** 2 + (d.z[i] - z) ** 2 > r * r) return;
      const info = INFO[d.sp[i]];
      out.push({ x: d.x[i], y: d.y[i], z: d.z[i], radius: (info.trunk / 2) * d.scale[i], height: info.height * d.scale[i], species: info.id });
    });
    return out;
  }

  canopyAt(x: number, z: number): number {
    let open = 1;
    this.liveTrunks(x, z, 24, (i) => {
      const d = this.d, info = INFO[d.sp[i]], r = (info.crown / 2) * d.scale[i] * d.spread[i];
      const q = (d.x[i] - x) ** 2 + (d.z[i] - z) ** 2;
      if (q >= r * r) return;
      open *= 1 - Math.min(1, (1 - Math.sqrt(q) / r) * 3) * (info.kind === 'palm' ? 0.45 : 0.8);
    });
    return 1 - open;
  }

  coverAt(x: number, z: number) { if (!this.groundLoad && this.groundLoader) void this.loadGround(); this.sync(); return COVER_NAMES[this.cover(x, z) >> 4] ?? 'none'; }

  private lawnAt(x: number, z: number): Lawn | null {
    if (!this.lawnGrid.size) return null;
    const c = this.lawnGrid.get(ckey(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (c) for (const l of c) if (x >= l.b[0] && x <= l.b[2] && z >= l.b[1] && z <= l.b[3] && api.inPolygon(x, z, l.patch.polygon)) return l;
    return null;
  }
  /** Ground height: the shared terrain when present, else the baked lattice. */
  groundAt(x: number, z: number): number {
    if (this.terrain) { const y = this.terrain(x, z); if (Number.isFinite(y)) return y; }
    const g = this.ground;
    if (g) {
      const fx = x / TILE_SIZE, fz = z / TILE_SIZE, tx = Math.floor(fx), tz = Math.floor(fz), t = this.gtiles.get(ckey(tx, tz));
      if (t) {
        const n = g.hres - 1, u = (fx - tx) * n, v = (fz - tz) * n, i = Math.min(n - 1, Math.floor(u)), j = Math.min(n - 1, Math.floor(v));
        const a = u - i, b = v - j, h = t.heights, k = j * g.hres + i;
        return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + g.hres] * (1 - a) + h[k + g.hres + 1] * a) * b) / 50;
      }
    }
    return this.opts.groundY ?? NaN;
  }
  cover(x: number, z: number): number {
    const l = this.lawnAt(x, z);
    if (l) return l.code;
    const g = this.ground;
    if (!g) return 0;
    const fx = x / TILE_SIZE, fz = z / TILE_SIZE, tx = Math.floor(fx), tz = Math.floor(fz), t = this.gtiles.get(ckey(tx, tz));
    if (!t) return 0;
    const v = t.cells[Math.min(g.res - 1, Math.floor((fz - tz) * g.res)) * g.res + Math.min(g.res - 1, Math.floor((fx - tx) * g.res))];
    if (v < 16) return 0;
    return !this.clear.empty && this.clear.mayClearGrass(x, z) && this.clear.clearsGrass(x, this.groundAt(x, z), z) ? 0 : v;
  }
  /** 'lawn' on custom lawns, 'cleared' inside clearances, else the live surface kind. */
  grassSurface(x: number, y: number, z: number, kind: (x: number, z: number, y?: number) => string | null): string | null {
    if (this.lawnAt(x, z)) return 'lawn';
    return !this.clear.empty && this.clear.clearsGrass(x, y, z) ? 'cleared' : kind(x, z, y);
  }
  readonly source: GroundSource = {
    cover: (x, z) => (this.masks.size && this.grassMasked(x, z) ? 0 : this.cover(x, z)),
    height: (x, z) => this.lawnAt(x, z)?.patch.y ?? this.groundAt(x, z),
    version: () => { this.sync(); return this.groundVersion; },
  };

  /**
   * Forgiving trunk cylinders, looked up only in the cells around the query. For deterministic
   * simulation only trunks that every quality tier draws take part.
   */
  readonly collider: CollisionProvider = {
    id: 'vegetation-trunks',
    wallAt: (p, radius): WallHit | null => {
      this.sync();
      const d = this.d, R = radius + 1;
      let best = -1, bestDepth = 0, bestCore = 0;
      for (let ci = Math.floor((p.x - R) / CELL); ci <= Math.floor((p.x + R) / CELL); ci++)
        for (let cj = Math.floor((p.z - R) / CELL); cj <= Math.floor((p.z + R) / CELL); cj++) {
          const c = this.grid.get(ckey(ci, cj));
          if (!c || c.tall <= 0) continue;
          const n = c.end - c.start, m = n + (c.extra?.length ?? 0);
          for (let k = 0; k < m; k++) {
            const i = k < n ? c.start + k : c.extra![k - n];
            const dx = p.x - d.x[i], dz = p.z - d.z[i];
            if (dx > R || dx < -R || dz > R || dz < -R || d.cleared[i] || d.yields[i]) continue;
            if (this.drawn && !this.drawn[d.sp[i]]) continue;
            const info = INFO[d.sp[i]];
            if (info.trunk < 0.25 || (d.rank[i] > 0 && !(d.flags[i] & FLAG_HERO))) continue;
            const dy = p.y - d.y[i];
            if (dy < -1.5 || dy > Math.min(4, info.height * d.scale[i] * 0.4)) continue;
            const core = Math.min(0.6, info.trunk * d.scale[i] * 0.35), depth = core + radius - Math.sqrt(dx * dx + dz * dz);
            if (depth > bestDepth) { best = i; bestDepth = depth; bestCore = core; }
          }
        }
      if (best < 0) return null;
      const dx = p.x - d.x[best], dz = p.z - d.z[best], l = Math.hypot(dx, dz);
      const nx = l > 1e-4 ? dx / l : 1, nz = l > 1e-4 ? dz / l : 0;
      return { point: { x: d.x[best] + nx * bestCore, y: p.y, z: d.z[best] + nz * bestCore }, normal: { x: nx, y: 0, z: nz }, depth: bestDepth, kind: 'trunk' };
    },
  };
}
