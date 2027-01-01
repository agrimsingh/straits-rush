// Where tree pits go. Building the ground layout and the street surface on the main thread is costly,
// so each near tile carries what fitting its pits needs.
import type { City } from '../kit/city';
import type { Clearance } from '../kit/clearance';
import { footwayOutlines, footwayPieces } from '../kit/footway';
import { forecourtRise } from '../kit/fullerton';
import { bbox, Grid, inRing, rectsOverlap, tileRect } from '../kit/geom';
import { occupied, occupancy, type Occupancy } from '../kit/occupied';
import type { Rect } from '../kit/types';
import { TREE_CLEARING } from './hero-planting';
import { zoneAt, zonesOf, type Zone } from './hero-plan';
import { inStretch, STRETCH } from './hero-surf';
import { layoutOf } from './layout';

const TREE_RING = TREE_CLEARING.flat(), RING_BOX = bbox(TREE_RING);
const AROUND = [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]];
/** Terrain lattice nodes and land mask cells along one side of a tile. */
const NODES = 33, LAND = 129;

/** Ground under one tile, gathered in the worker. */
export interface PitGround {
  /** Convex outlines of the street surface, each as a vertex count followed by x, z pairs. */
  cover: Float32Array;
  /** Terrain heights on the 8 m lattice, or a single height when level. */
  heights: Float64Array;
  /** One bit per 2 m cell of the land mask, absent when the whole tile is land. */
  land?: Uint8Array;
  /** Floor zones of the stretch, on tiles that touch it. */
  zones?: Zone[];
  /** Topmost-first pieces around the tree clearing, each as a vertex count, 1 on footway, then x, z, y triples. */
  walks?: Float32Array;
}

export interface Pit { x: number; y: number; z: number; radius: number }
interface Trunk { x: number; y: number; z: number; radius: number }

const hardAt = (h: Uint8Array, tx: number, tz: number, x: number, z: number) => {
  const at = (u: number, v: number) => h[Math.min(63, Math.max(0, Math.floor((v - tz * 256) / 4))) * 64 + Math.min(63, Math.max(0, Math.floor((u - tx * 256) / 4)))];
  return !!(at(x, z) && at(x + 3, z) && at(x - 3, z) && at(x, z + 3) && at(x, z - 3));
};

/** Gather what fitting pits on this tile needs. */
export function pitGround(city: City, r: Rect, hard: Uint8Array | undefined): PitGround {
  const L = layoutOf(city), stretch = rectsOverlap(r, STRETCH);
  // Only outlines near ground that can take a pit are kept.
  const want = new Uint8Array(64 * 64);
  for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) {
    const x = r.minX + i * 4 + 2, z = r.minZ + j * 4 + 2;
    if (!inStretch(x, z) && !hard?.[j * 64 + i]) continue;
    for (let b = Math.max(0, j - 1); b <= Math.min(63, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(63, i + 1); a++) want[b * 64 + a] = 1;
  }
  const cover: number[] = [];
  if (want.includes(1)) for (const o of footwayOutlines(city, { minX: r.minX - 1, minZ: r.minZ - 1, maxX: r.maxX + 1, maxZ: r.maxZ + 1 })) {
    const b = bbox(o), cell = (v: number, o0: number) => Math.min(63, Math.max(0, Math.floor((v - o0) / 4)));
    let near = false;
    for (let j = cell(b.minZ, r.minZ); j <= cell(b.maxZ, r.minZ) && !near; j++) for (let i = cell(b.minX, r.minX); i <= cell(b.maxX, r.minX) && !near; i++) near = want[j * 64 + i] === 1;
    if (near) { cover.push(o.length / 2); for (const v of o) cover.push(v); }
  }
  const heights = L.model.flat !== null ? Float64Array.of(L.model.flat) : new Float64Array(NODES * NODES);
  if (heights.length > 1) for (let j = 0; j < NODES; j++) for (let i = 0; i < NODES; i++) heights[j * NODES + i] = L.model.node(r.minX / 8 + i, r.minZ / 8 + j);
  const out: PitGround = { cover: Float32Array.from(cover), heights };

  const c = city.data.coverage, i0 = Math.floor((r.minX - c.minX) / 2), j0 = Math.floor((r.minZ - c.minZ) / 2);
  const land = new Uint8Array(Math.ceil((LAND * LAND) / 8));
  let water = false;
  for (let j = 0; j < LAND; j++) for (let i = 0; i < LAND; i++) {
    const k = j * LAND + i;
    if (L.land(c.minX + (i0 + i) * 2 + 1, c.minZ + (j0 + j) * 2 + 1)) land[k >> 3] |= 1 << (k & 7);
    else water = true;
  }
  if (water) out.land = land;

  if (stretch) out.zones = zonesOf(city);
  if (rectsOverlap(r, RING_BOX)) {
    const w: number[] = [];
    for (const p of footwayPieces(city, RING_BOX)) { w.push(p.pts.length / 3, p.kind === 'footway' ? 1 : 0); for (const v of p.pts) w.push(v); }
    out.walks = Float32Array.from(w);
  }
  return out;
}

function within(a: Float32Array, o: number, n: number, st: number, x: number, z: number) {
  for (let i = 0; i < n; i++) {
    const p = o + i * st, q = o + ((i + 1) % n) * st, ex = a[q] - a[p], ez = a[q + 1] - a[p + 1];
    const c = ex * (z - a[p + 1]) - ez * (x - a[p]);
    if (c < 0 && c < -1e-6 * Math.sqrt(ex * ex + ez * ez)) return false;
  }
  return true;
}

function heightIn(a: Float32Array, o: number, n: number, x: number, z: number) {
  for (let i = 1; i + 1 < n; i++) {
    const p = o + i * 3, q = p + 3, ax = a[p] - a[o], az = a[p + 1] - a[o + 1], bx = a[q] - a[o], bz = a[q + 1] - a[o + 1], px = x - a[o], pz = z - a[o + 1];
    const den = ax * bz - az * bx;
    if (den < 1e-12) continue;
    const u = (px * bz - pz * bx) / den, v = (ax * pz - az * px) / den;
    if ((u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) || i + 2 === n) return a[o + 2] + (a[p + 2] - a[o + 2]) * u + (a[q + 2] - a[o + 2]) * v;
  }
  return a[o + 2];
}

class Tile {
  private grid: Grid<number> | null = null;
  private readonly x0: number; private readonly z0: number; private readonly i0: number; private readonly j0: number;
  constructor(readonly g: PitGround, tx: number, tz: number, private c: Rect) {
    this.x0 = tx * 256; this.z0 = tz * 256;
    this.i0 = Math.floor((this.x0 - c.minX) / 2); this.j0 = Math.floor((this.z0 - c.minZ) / 2);
  }
  land(x: number, z: number) {
    const m = this.g.land;
    if (!m) return true;
    const k = (Math.floor((z - this.c.minZ) / 2) - this.j0) * LAND + Math.floor((x - this.c.minX) / 2) - this.i0;
    return (m[k >> 3] & (1 << (k & 7))) !== 0;
  }
  /** Same interpolation as Layout.groundY. */
  height(x: number, z: number) {
    const h = this.g.heights;
    if (h.length === 1) return h[0];
    const fx = (x - this.x0) / 8, fz = (z - this.z0) / 8, i = Math.floor(fx), j = Math.floor(fz), s = fx - i, t = fz - j, o = j * NODES + i;
    const a = h[o], d = h[o + NODES + 1];
    if (s >= t) { const b = h[o + 1]; return a + (b - a) * s + (d - b) * t; }
    const c = h[o + NODES]; return a + (c - a) * t + (d - c) * s;
  }
  covered(x: number, z: number) {
    const a = this.g.cover;
    if (!this.grid) {
      this.grid = new Grid<number>(8);
      for (let o = 0; o < a.length; o += 1 + a[o] * 2) this.grid.insert(bbox(a.subarray(o + 1, o + 1 + a[o] * 2)), o);
    }
    for (const o of this.grid.cell(x, z)) if (within(a, o + 1, a[o], 2, x, z)) return true;
    return false;
  }
}

interface Known { y: number; pit: number | null }

/** Fits pits to trunks and remembers the answer for each trunk. Trunks wait for their tile. */
export class PitFitter {
  private hard = new Map<string, Uint8Array>();
  private tiles = new Map<string, Tile>();
  private known = new Map<string, Known>();
  private clear: Clearance | null = null;
  private busy: Occupancy | undefined;
  private authored = false;

  constructor(private city: City) {}

  addTile(tx: number, tz: number, hard: Uint8Array | undefined, ground: PitGround | undefined) {
    const k = `${tx},${tz}`;
    let changed = false;
    if (hard) { this.hard.set(k, hard); changed = true; }
    if (ground && !this.tiles.has(k)) { this.tiles.set(k, new Tile(ground, tx, tz, this.city.data.coverage)); changed = true; }
    if (!changed || !this.known.size) return;
    const r = tileRect(tx, tz);
    for (const key of this.known.keys()) {
      const c = key.indexOf(','), x = +key.slice(0, c), z = +key.slice(c + 1);
      if (x >= r.minX && x < r.maxX && z >= r.minZ && z < r.maxZ) this.known.delete(key);
    }
  }

  /** Pits for the given trunks. `authored` lets trunks in the tree clearing stand on footway. */
  fit(trunks: readonly Trunk[], clear: Clearance, authored: boolean): Pit[] {
    const busy = occupancy(this.city);
    if (clear !== this.clear || busy !== this.busy || authored !== this.authored || this.known.size > 20000) {
      this.known.clear(); this.clear = clear; this.busy = busy; this.authored = authored;
    }
    const out: Pit[] = [];
    for (const t of trunks) {
      const key = `${t.x},${t.z}`;
      let k = this.known.get(key);
      if (!k || k.y !== t.y) this.known.set(key, (k = { y: t.y, pit: this.place(t, clear, authored) }));
      if (k.pit !== null) out.push({ x: t.x, y: k.pit, z: t.z, radius: t.radius });
    }
    return out;
  }

  private place(t: Trunk, clear: Clearance, authored: boolean): number | null {
    const city = this.city, { x, z } = t, tx = Math.floor(x / 256), tz = Math.floor(z / 256), k = `${tx},${tz}`;
    const tile = this.tiles.get(k);
    if (!tile || !tile.land(x, z)) return null;
    const g = tile.height(x, z);
    if (Math.abs(t.y - g) > 0.65) return null;
    if (inStretch(x, z)) { if (!tile.g.zones || zoneAt(tile.g.zones, x, z).soft) return null; }
    else {
      const h = this.hard.get(k);
      if (!h || !hardAt(h, tx, tz, x, z) || occupied(city, x, z, 1.2) || clear.blocked('edges', x, z, 1.5) || clear.blocked('cut', x, z, 1.5)) return null;
    }
    const rise = forecourtRise(city.data, x, z), floor = rise ? Math.max(g, city.ground(x, z) + rise) : g;
    const a = tile.g.walks;
    if (authored && a && inRing(TREE_RING, x, z)) for (let o = 0; o < a.length; o += 2 + a[o] * 3) {
      if (!within(a, o + 2, a[o], 3, x, z)) continue;
      if (a[o + 1]) return clear.blocked('edges', x, z, 1) ? null : Math.max(floor, heightIn(a, o + 2, a[o], x, z));
      break;
    }
    for (const [ox, oz] of AROUND) {
      if (tile.covered(x + ox, z + oz)) return null;
      const b = city.buildingAt(x + ox, z + oz);
      if (b && !clear.isReplaced(b.geo)) return null;
    }
    return floor;
  }
}
