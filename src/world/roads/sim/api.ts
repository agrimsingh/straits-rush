// Public, pure API of the roads network. See the roads API guide for usage.
import { TILE_SIZE } from '../../../core/geo';
import type { City } from '../kit/city';
import { footClassAt, footwayAt, plantingStrips, verge } from '../kit/footway';
import { FULLERTON_FIT_RECT, fullertonFit } from '../kit/fullerton';
import { inDrawnLawn } from '../kit/lawn';
import { widened } from '../kit/parking';
import { surveyFit } from '../kit/survey-fit';
import { bbox, frameAt, headingOf, project, tileId } from '../kit/geom';
import { KERB_HEIGHT, type Feature, type Flat3, type Grade, type Junction, type ParkingStretch, type Rect, type RoadData, type RoadEdge, type Structure, type WalkEdge } from '../kit/types';
import { RoadCollision, type CollisionOptions } from './collision';
import { loadCity, readFootData } from './data';
import type { FootData } from './footdata';
import { FootwayLayer } from './footways';
import { LaneGraph } from './lanes';
import { Signals } from './signals';
import { SurfaceField, type SurfaceHit, type SurfaceKind } from './surface';

export { RoadCollision, LaneGraph, Signals };
export type { CollisionOptions, SurfaceHit, SurfaceKind };
export type * from './lanes';
export type { SignalStatus } from './signals';
export type * from '../kit/types';

export interface EdgeLocation { edge: RoadEdge; id: number; s: number; lat: number; dist: number; x: number; y: number; z: number; heading: number }
export interface RoadsTile { id: string; tx: number; tz: number; rect: Rect }
export interface RoadFeature extends Feature { y: number }
/** A strip beside or between carriageways. `inner` and `outer` run along its two edges (relative to the road); `pts` is its centreline. */
export interface RoadStrip { kind: 'sidewalk' | 'verge' | 'median'; edge: number; side: 1 | -1; width: number; inner: Flat3; outer: Flat3; pts: Flat3; surface: string }

export interface RoadsOptions extends CollisionOptions {
  clock?: () => number;
  /** Use the generated footway layout at ground level (default true). false keeps the cheaper approximate verges. */
  footways?: boolean;
  /** Precomputed layout (roads-foot.bin). When given, nothing is generated live. null forces the approximate field. */
  baked?: FootData | null;
}

export class Roads {
  readonly data: RoadData;
  readonly signals: Signals;
  private _field: SurfaceField | null = null;
  private _graph: LaneGraph | null = null;
  private _col: RoadCollision | null = null;
  private _geo: Map<string, RoadEdge> | null = null;
  private _tiles: RoadsTile[] | null = null;
  private base: ((x: number, z: number) => number) | null = null;

  constructor(readonly city: City, private opts: RoadsOptions = {}) {
    this.data = city.data;
    const moved = surveyFit(city.data);
    if (moved && opts.baked) opts.baked.warp({ ...moved, rescale: new Map([...moved.edges].map(([id, L]) => [id, city.data.edges[id].length / L])) });
    const wide = widened(city.data);
    if (wide && opts.baked) opts.baked.widen(wide);
    const fit = fullertonFit(city.data);
    if (fit && opts.baked) opts.baked.patch({
      rect: FULLERTON_FIT_RECT,
      rescale: new Map([...fit.edges].map(([id, L]) => [id, city.data.edges[id].length / L])),
      cls: (x, z) => footClassAt(city, x, z),
      strips: () => plantingStrips(city, { minX: -256, minZ: -512, maxX: 256, maxZ: 0 }).filter((s) => fit.edges.has(s.edge)),
      shift: fit.shift,
    });
    this.signals = new Signals(this.data, () => this.laneGraph, opts.clock);
  }
  /** Built on first use. */
  get field() { return (this._field ??= new SurfaceField(this.data)); }
  get laneGraph() { return (this._graph ??= new LaneGraph(this.city, this.opts.baked)); }
  get collision() {
    if (!this._col) { this._col = new RoadCollision(this.data, this.field, () => this.laneGraph, { colliders: this.opts.baked?.colliders, ...this.opts, ...this.prep?.() }); this._col.footways = this.footways; }
    return this._col;
  }
  private _feet: FootwayLayer | null = null;
  /** The generated footway overlay, or null when disabled. */
  get footways(): FootwayLayer | null { return this.opts.footways === false || this.opts.baked === null ? null : (this._feet ??= new FootwayLayer(this.city, this.field, this.opts.baked)); }
  /** Prepare footways around (x, z) ahead of use. */
  warm(x: number, z: number, r = 64) { this.footways?.warm(x, z, r); }
  private prep: (() => CollisionOptions) | null = null;
  /** Supply extra collision options lazily, when collision is first needed. */
  prepareCollision(fn: () => CollisionOptions) { this.prep = fn; }
  setClock(fn: () => number) { this.signals.setClock(fn); }

  /** Use another sampler for bare terrain (the shared geo grid). */
  setBaseTerrain(fn: ((x: number, z: number) => number) | null) { this.base = fn; }

  // ---- heights and surfaces
  /** Bare terrain, excluding kerbs, decks and trenches. */
  terrainHeight(x: number, z: number) { return this.base ? this.base(x, z) : this.field.terrain(x, z); }

  /** Visible at-grade surface: terrain plus roads, kerbs and medians. Never a deck or tunnel floor. */
  groundHeight(x: number, z: number): number {
    const f = this.field;
    // Never generates layout: constant-time field plus the precomputed raster.
    f.query(x, z, Infinity, true, false, true);
    return this.rebase(x, z, this.opts.baked ? this.footways?.groundY(x, z, f.out.y) ?? f.out.y : f.out.y);
  }
  /** Exact generated ground height. Generates layout on first touch (tens of ms): for tools, not per-frame use. */
  exactGroundHeight(x: number, z: number): number {
    const h = footwayAt(this.city, x, z);
    return h ? h.y : this.groundHeight(x, z);
  }
  private rebase(x: number, z: number, v: number): number {
    if (!this.base) return v;
    const b = this.base(x, z), d = v - b;
    return Math.abs(d) <= 0.75 ? v : b;
  }

  /** Height of the surface nearest `yHint`, footbridges included. Without a hint: the topmost drivable surface. */
  deckHeight(x: number, z: number, yHint?: number | null): number | null {
    const f = this.field;
    if (!f.inBounds(x, z)) return null;
    const ok = yHint === undefined || yHint === null ? f.query(x, z, Infinity, false, false) : f.closest(x, z, yHint);
    return ok ? f.out.y : null;
  }
  /** Deck height on a specific geo edge nearest (x, z), or null when the id is unknown. */
  deckHeightOn(geo: string, x: number, z: number): number | null {
    const e = this.edgeByGeo(geo);
    if (!e) return null;
    let best = project(e.pts, e.cum, x, z);
    for (const id of this.laneGraph.byGeo(geo)) { const o = this.data.edges[id.edge]; const p = project(o.pts, o.cum, x, z); if (p.dist < best.dist) best = p; }
    return best.y;
  }
  /** Every stacked surface height at a point, highest first. */
  levelsAt(x: number, z: number) { return this.field.levels(x, z); }

  /** Detailed surface under (x, approxY, z). Pass `out` to avoid allocation. */
  surfaceAt(x: number, z: number, approxY?: number, out?: SurfaceHit): SurfaceHit | null {
    const f = this.field;
    const ok = this.surface(x, z, approxY);
    if (ok) { const o = Object.assign(out ?? ({} as SurfaceHit), f.out); o.kind = this.shown(x, z); return o; }
    if (f.isLand(x, z) || !f.inBounds(x, z)) return null;
    return Object.assign(out ?? ({} as SurfaceHit), { y: f.waterY(x, z), kind: 'water' as SurfaceKind, offroad: 0, edge: -1, junction: -1, walk: -1, lat: 0, s: 0, grade: 'ground' as Grade, nx: 0, ny: 1, nz: 0 });
  }
  surfaceKind(x: number, z: number, approxY?: number): SurfaceKind | null {
    const f = this.field;
    if (this.surface(x, z, approxY)) return this.shown(x, z);
    return f.isLand(x, z) ? null : 'water';
  }
  /** Kind of the current hit as drawn: lawns laid over mapped paving report grass. */
  private shown(x: number, z: number): SurfaceKind {
    const o = this.field.out, k = o.kind;
    return (k === 'paved' || k === 'plaza' || k === 'dirt') && o.grade === 'ground' && inDrawnLawn(this.city, x, z) ? 'grass' : k;
  }
  private surface(x: number, z: number, y?: number) {
    const q = this.footways ?? this.field;
    return y === undefined ? q.query(x, z, Infinity) : q.closest(x, z, y);
  }
  isWater(x: number, z: number) { return this.field.inBounds(x, z) && !this.field.isLand(x, z); }
  /** True on a carriageway or junction, optionally near height y. */
  isOnRoad(x: number, z: number, y?: number, margin = 0) {
    const f = this.field, yy = y ?? NaN;
    return f.nearEdge(x, z, yy, margin) >= 0 || f.hullAt(x, z, yy) >= 0;
  }

  // ---- edges
  edge(id: number): RoadEdge { return this.data.edges[id]; }
  edgeByGeo(geo: string): RoadEdge | undefined {
    if (!this._geo) { this._geo = new Map(); for (const e of this.data.edges) for (const g of e.geo) if (!this._geo.has(g)) this._geo.set(g, e); }
    return this._geo.get(geo) ?? this.edgesByWay(geo)[0];
  }
  private wy: Map<string, RoadEdge[]> | null = null;
  edgesByWay(way: string): RoadEdge[] {
    if (!this.wy) { this.wy = new Map(); for (const e of this.data.edges) for (const w of e.ways) (this.wy.get(w) ?? this.wy.set(w, []).get(w)!).push(e); }
    return this.wy.get(way) ?? [];
  }
  edgesNamed(name: string): RoadEdge[] { return this.data.edges.filter((e) => e.name === name); }
  nearestEdge(x: number, z: number, o: { maxDist?: number; y?: number; filter?: (e: RoadEdge) => boolean } = {}): EdgeLocation | null {
    let best: ReturnType<City['nearEdges']>[number] | null = null, score = Infinity;
    for (const r of [Math.min(40, o.maxDist ?? 100), o.maxDist ?? 100]) {
      for (const h of this.city.nearEdges(x, z, r, o.filter)) {
        const s = h.dist + (o.y === undefined ? 0 : 4 * Math.abs(h.y - o.y));
        if (s < score) { score = s; best = h; }
      }
      if ((best && score <= r) || r >= (o.maxDist ?? 100)) break;
    }
    if (!best) return null;
    const f = this.city.at(best.edge.id, best.s);
    return { edge: best.edge, id: best.edge.id, s: best.s, lat: best.lat, dist: best.dist, x: best.x, y: best.y, z: best.z, heading: headingOf(f.dx, f.dz) };
  }
  pointOnEdge(edge: number, s: number, lat = 0) { const f = this.city.at(edge, s); return { x: f.x + f.dz * lat, y: f.y, z: f.z - f.dx * lat, heading: headingOf(f.dx, f.dz) }; }
  edgesIn(r: Rect) { return this.city.edgesIn(r); }
  junctionsIn(r: Rect): Junction[] { return this.city.junctionsIn(r); }
  structuresIn(r?: Rect): Structure[] { return r ? this.city.structuresIn(r) : this.data.structures; }
  districtAt(x: number, z: number): string | null { return this.nearestEdge(x, z, { maxDist: 400 })?.edge.district ?? null; }

  // ---- parking
  /** Kerbside parking rows, optionally only on edges reaching into a rect. */
  parking(r?: Rect): (ParkingStretch & { edge: number })[] {
    const out: (ParkingStretch & { edge: number })[] = [];
    for (const e of r ? this.city.edgesIn(r) : this.data.edges) for (const p of e.parking ?? []) out.push({ ...p, edge: e.id });
    return out;
  }

  // ---- walks
  get walks(): readonly WalkEdge[] { return this.data.walks; }
  walksIn(r: Rect): WalkEdge[] { return this.city.walksIn(r); }
  walkByGeo(geo: string) { return (this._walks ??= new Map(this.data.walks.map((w) => [w.geo, w]))).get(geo); }
  private _walks: Map<string, WalkEdge> | null = null;
  /** Signal state for a walk that is a crossing. */
  walkSignal(walk: number, t?: number) { const c = this.data.walks[walk]?.crossing; return c === undefined ? null : this.signals.forCrossing(c, t); }

  // ---- tiles and features
  get coverage() { return this.data.coverage; }
  tiles(): readonly RoadsTile[] {
    if (this._tiles) return this._tiles;
    const c = this.data.coverage, out: RoadsTile[] = [];
    for (let tx = Math.floor(c.minX / TILE_SIZE); tx < Math.ceil(c.maxX / TILE_SIZE); tx++) for (let tz = Math.floor(c.minZ / TILE_SIZE); tz < Math.ceil(c.maxZ / TILE_SIZE); tz++)
      out.push({ id: tileId(tx, tz), tx, tz, rect: { minX: tx * TILE_SIZE, minZ: tz * TILE_SIZE, maxX: (tx + 1) * TILE_SIZE, maxZ: (tz + 1) * TILE_SIZE } });
    return (this._tiles = out);
  }
  featureKinds() { return [...this.city.featureKinds.keys()].sort(); }
  /** Features of one or more kinds (e.g. 'erp', 'gantry', 'busStop'), optionally inside a rect. */
  features(kind?: string | string[], r?: Rect): RoadFeature[] {
    const kinds = kind === undefined ? [...this.city.featureKinds.keys()] : [kind].flat();
    const list = kinds.flatMap((k) => (r ? this.city.featuresIn(r, k) : this.city.featureKinds.get(k) ?? []));
    return list.map((f) => ({ ...f, y: this.featureY(f) }));
  }
  featuresNear(x: number, z: number, radius: number, kind?: string): (RoadFeature & { dist: number })[] {
    return this.city.featuresIn({ minX: x, minZ: z, maxX: x, maxZ: z }, kind, radius).map((f) => ({ ...f, y: this.featureY(f), dist: Math.hypot(f.x - x, f.z - z) })).filter((f) => f.dist <= radius).sort((a, b) => a.dist - b.dist);
  }
  /** ERP and overhead sign gantries. */
  gantries(r?: Rect) { return this.features(['erp', 'gantry'], r); }
  private featureY(f: Feature) { return f.at ? this.city.at(f.at.edge, f.at.s).y : this.groundHeight(f.x, f.z); }

  // ---- planting strips
  /** Planted verges and medians of the generated layout inside a rect, plus sidewalks when asked for. */
  strips(r: Rect, kinds: RoadStrip['kind'][] = ['median', 'verge']): RoadStrip[] {
    const out: RoadStrip[] = [];
    if (kinds.includes('median') || kinds.includes('verge')) for (const b of this.opts.baked === undefined ? plantingStrips(this.city, r) : this.opts.baked?.strips(r) ?? []) {
      if (!kinds.includes(b.kind)) continue;
      const p = b.pts, h = b.width / 2, inner: number[] = [], outer: number[] = [];
      for (let i = 0; i < p.length; i += 3) {
        const i0 = Math.max(0, i - 3), i1 = Math.min(p.length - 3, i + 3), dx = p[i1] - p[i0], dz = p[i1 + 2] - p[i0 + 2];
        const k = (h * b.side) / (Math.hypot(dx, dz) || 1), ox = dz * k, oz = -dx * k;
        inner.push(p[i] - ox, p[i + 1], p[i + 2] - oz); outer.push(p[i] + ox, p[i + 1], p[i + 2] + oz);
      }
      out.push({ kind: b.kind, edge: b.edge, side: b.side, width: b.width, inner, outer, pts: p, surface: b.surface });
    }
    if (!kinds.includes('sidewalk') || this.opts.baked === null) return out;
    const baked = this.opts.baked;
    for (const e of this.city.edgesIn(r, 10)) {
      if (this.city.innerEdges.has(e.id) || e.kind === 'service' || e.grade !== 'ground') continue;
      const [s0, s1] = this.city.strip(e);
      if (s1 - s0 < 4) continue;
      const n = Math.max(1, Math.ceil((s1 - s0) / 10));
      const fr = Array.from({ length: n + 1 }, (_, i) => frameAt(e.pts, e.cum, s0 + ((s1 - s0) * i) / n));
      for (const side of [1, -1] as const) {
        const v = fr.map((f) => (baked ? rasterVerge(baked, e.width / 2, side * f.dz, -side * f.dx, f) : verge(this.city, e, f.s, side)));
        const kept = v.filter((q) => q.outer - q.kerb > 0.5);
        if (kept.length < fr.length / 2) continue;
        const width = kept.reduce((t, q) => t + q.outer - q.kerb, 0) / kept.length;
        const line = (pick: (q: (typeof v)[number]) => number) => fr.flatMap((f, i) => { const l = side * pick(v[i]); return [f.x + f.dz * l, v[i].outer > v[i].kerb ? v[i].top : f.y + KERB_HEIGHT, f.z - f.dx * l]; });
        const inner = line((q) => q.kerb), bx = bbox(inner, 3);
        if (bx.maxX >= r.minX && bx.minX <= r.maxX && bx.maxZ >= r.minZ && bx.minZ <= r.maxZ)
          out.push({ kind: 'sidewalk', edge: e.id, side, width, inner, outer: line((q) => q.outer), pts: line((q) => (q.kerb + q.outer) / 2), surface: 'pavers' });
      }
    }
    return out;
  }
}

export const createRoads = (city: City, opts: RoadsOptions = {}) => new Roads(city, opts);

/** Nominal extent of the paving beside a road, read from the raster. */
function rasterVerge(b: FootData, half: number, lx: number, lz: number, f: { x: number; y: number; z: number }) {
  const at = (o: number) => b.classAt(f.x + lx * o, f.z + lz * o);
  let k = Math.max(0, half - 1);
  while (k < half + 3 && at(k) <= 1) k += 0.4;
  let o = k;
  while (o < k + 14 && at(o) > 1) o += 0.4;
  return { kerb: k, outer: o, top: f.y + (o > k ? KERB_HEIGHT : 0) };
}

let shared: Promise<Roads | null> | null = null;
let current: Roads | null = null;
/** The shared roads services, or null when the road assets are absent. */
export function loadRoads(opts?: RoadsOptions): Promise<Roads | null> {
  if (shared) return shared;
  const foot = opts?.baked === undefined ? readFootData() : null;
  return (shared = loadCity().then(async (c) => {
    const b = await foot ?? opts?.baked;
    return (current = createRoads(c, { ...opts, baked: b?.matches(c.data) ? b : null }));
  }, () => null));
}
/** The roads services once loaded (after `loadWorld()` or `await loadRoads()`), else null. */
export const getRoads = (): Roads | null => current;
/** Install or clear the shared instance (tests, tools). */
export function setRoads(r: Roads | null | undefined) { current = r ?? null; shared = r === undefined ? null : Promise.resolve(r); }
