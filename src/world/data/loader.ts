import { assetIO, fetchAssetUrl } from "../../core/assets-io";
import { parseTileId, rectsOverlap, TILE_SIZE, tileBounds, tileId, type Rect2, type TileId } from "../../core/geo";
import type { TileInfo } from "../../core/world-types";
import { unreachable } from "./assert";
import { FORMAT_VERSION, openPack, type Body, type Pack } from "./decode";
import { distanceToBounds, featureBounds, featureDistance, inShape, tileIdAt } from "./geometry";
import { Graph } from "./graph";
import type { BoatsLayer, BusesLayer, CanopyMeta, GreenMeta, Hotspot, MrtLayer, Place, PlantingMeta, RidershipLayer, SchedulesLayer, TreesMeta } from "./layers";
import type { Raster } from "./raster";
import { GeoTile } from "./tile";
import type { Building, FlatZone, Feature, GeoManifest, GlobalLayer, GraphEdge, Landmark, Overview, PackInfo, RoadEdge, WalkEdge, WaterLevel, WaterSurface } from "./types";

export const DEFAULT_BASE_URL = "/__cursor/assets/geo/";

/** Street level in metres on all low-lying land. */
export const GROUND_Y = 4;

export class GeoLoadError extends Error {
  readonly missing: boolean;
  constructor(message: string, missing = false) { super(message); this.name = "GeoLoadError"; this.missing = missing; }
}

/** Whether a load failure means the data was never published. */
export function isMissingData(err: any): boolean {
  if (err instanceof GeoLoadError) return err.missing;
  // assetIO reports every HTTP failure and SPA fallback this way; server errors are transient.
  if (err?.status >= 500 || err?.status === 429 || err?.status === 408) return false;
  return err?.code === "ENOENT" || /^asset not found:/.test(String(err?.message ?? ""));
}

export type FetchLike = (url: string) => Promise<Pick<Response, "ok" | "status" | "arrayBuffer"> & { headers?: { get(k: string): string | null } }>;

export interface GeoLoadOptions {
  /** Folder holding manifest.json. Default `/__cursor/assets/geo/`. */
  baseUrl?: string;
  /** Assets root, as passed to `TileBuilder.init`. Ignored when `baseUrl` is set. */
  assetBase?: string;
  /** Replacement for global fetch. */
  fetch?: FetchLike;
  /** Byte reader for a file name relative to the base. Wins over `fetch`. */
  read?: (file: string) => Promise<ArrayBuffer>;
  /** Decoded tiles kept in memory. */
  maxCachedTiles?: number;
  /** Downloaded packs kept in memory. */
  maxCachedPacks?: number;
}

/** A tile id or anything with grid coordinates, such as the engine's TileInfo. */
/** Coarse engine tiles (size > 256) are only valid for `hasTile` and `loadTileInfo`. */
export type TileKey = TileId | (Pick<TileInfo, "tx" | "tz"> & { size?: number });

class Lru<K, V> {
  readonly map = new Map<K, V>();
  private readonly max: number;
  constructor(max: number) { this.max = max; }
  get(k: K): V | undefined {
    const v = this.map.get(k);
    if (v !== undefined) { this.map.delete(k); this.map.set(k, v); }
    return v;
  }
  set(k: K, v: V) {
    this.map.delete(k); this.map.set(k, v);
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value!);
  }
}

const withSlash = (u: string) => (u.endsWith("/") ? u : u + "/");
let warnedCoarse = false;
function keyOf(k: TileKey): TileId {
  if (typeof k === "string") return k;
  if (k.size !== undefined && k.size !== TILE_SIZE && !warnedCoarse) {
    warnedCoarse = true;
    console.warn(`geo data: ${k.size} m tile passed where one 256 m tile is expected; use loadTileInfo()`);
  }
  return tileId(k.tx, k.tz);
}

function makeReader(o: GeoLoadOptions): (file: string) => Promise<ArrayBuffer> {
  if (o.read) return o.read;
  const base = withSlash(o.baseUrl ?? (o.assetBase !== undefined ? withSlash(o.assetBase) + "geo/" : DEFAULT_BASE_URL));
  // Without an explicit fetch, the core asset IO serves browser, workers and Node alike.
  if (!o.fetch && base.startsWith("/__cursor/assets/")) return (f) => assetIO.read(base + f);
  const f: FetchLike = o.fetch ?? ((u) => fetchAssetUrl(u));
  return async (file) => {
    const url = base + file, r = await f(url);
    if (!r.ok || r.headers?.get("content-type")?.includes("text/html")) throw new GeoLoadError(`geo data: cannot load ${url} (${r.status})`, r.ok || r.status === 404 || r.status === 410);
    return r.arrayBuffer();
  };
}

/** Load the manifest, plus the height grid when the dataset has terrain. Everything else loads on demand. */
export async function loadGeoData(opts: GeoLoadOptions = {}): Promise<GeoData> {
  const read = makeReader(opts);
  const manifest = JSON.parse(new TextDecoder().decode(await read("manifest.json"))) as GeoManifest;
  if (manifest.format !== "straits-geo" || manifest.version !== FORMAT_VERSION)
    throw new GeoLoadError(`geo data: unsupported manifest ${manifest.format} v${manifest.version}`);
  let grid: Raster | null = null;
  if (manifest.hasTerrain) {
    const pack = manifest.terrain;
    if (!pack) throw new GeoLoadError("geo data: manifest promises terrain but lists no terrain pack");
    try {
      const c = await (await fetchPack(read, pack)).chunk(0);
      const b = c.body(c.header.body!);
      if (b.kind !== "raster") throw new Error("not a grid");
      grid = b.raster;
    } catch (e: any) {
      // The manifest exists, so this is never "no data published".
      throw new GeoLoadError(`geo data: terrain failed to load: ${e?.message ?? e}`);
    }
  }
  return GeoData.create(manifest, read, opts, grid);
}

async function fetchPack(read: (file: string) => Promise<ArrayBuffer>, info: PackInfo): Promise<Pack> {
  const buf = await read(info.file);
  if (buf.byteLength !== info.bytes) throw new GeoLoadError(`geo data: ${info.file} does not match the manifest`);
  return openPack(buf);
}

const EMPTY_OVERVIEW: Overview = { land: [], water: [], green: [], buildings: [], roads: [], rail: [], landmarks: [] };

export class GeoData {
  readonly manifest: GeoManifest;
  /** Every tile id in the dataset. */
  readonly tileIds: readonly TileId[];

  /** The full-resolution height grid `heightAt` samples; null without terrain. Read-only. */
  readonly terrainGrid: Raster | null;
  private globals?: Promise<Pack>;
  private readonly read: (file: string) => Promise<ArrayBuffer>;
  private readonly globalCache = new Map<string, Promise<Body>>();
  private readonly everything = new Map<string, Promise<Feature[]>>();
  private readonly indexes = new Map<string, Promise<Map<string, Feature>>>();
  private readonly packs: Lru<number, Promise<Pack>>;
  private readonly tiles: Lru<TileId, GeoTile>;
  private readonly inflight = new Map<TileId, Promise<GeoTile>>();
  private readonly pinned = new Map<TileId, { tile: GeoTile; n: number }>();

  private constructor(manifest: GeoManifest, read: (file: string) => Promise<ArrayBuffer>, opts: GeoLoadOptions, grid: Raster | null) {
    this.manifest = manifest; this.read = read; this.terrainGrid = grid;
    this.tileIds = Object.keys(manifest.tiles);
    this.packs = new Lru(opts.maxCachedPacks ?? Math.max(32, manifest.packs.length));
    this.tiles = new Lru(opts.maxCachedTiles ?? Math.max(400, this.tileIds.length));
  }

  /** @internal Use `loadGeoData`. */
  static create(manifest: GeoManifest, read: (file: string) => Promise<ArrayBuffer>, opts: GeoLoadOptions = {}, grid: Raster | null = null): GeoData {
    return new GeoData(manifest, read, opts, grid);
  }

  get coverage(): Rect2 { return this.manifest.coverage; }
  get waterY(): number { return this.manifest.waterY; }
  /** False while the dataset has no terrain; `heightAt` is then constant (4). */
  get hasTerrain(): boolean { return this.terrainGrid !== null; }
  /** Suggested top of quays and seawalls on low shores. */
  get quayY(): number { return this.manifest.quayY ?? this.manifest.groundY; }
  /** Remaining metadata of the terrain source, including `flatZones` when present. */
  get terrainMeta(): Readonly<Record<string, unknown>> { return this.manifest.layers.terrain?.meta ?? {}; }
  get flatZones(): readonly FlatZone[] { return (this.terrainMeta.flatZones as FlatZone[] | undefined) ?? []; }

  // ---- global layers

  get globalNames(): string[] { return [...Object.keys(this.manifest.global.chunks), ...Object.keys(this.manifest.global.files ?? {})]; }

  private globalBody(name: string): Promise<Body> | null {
    const { chunks, files = {} } = this.manifest.global;
    const own = Object.hasOwn(files, name) ? files[name] : undefined;
    const i = Object.hasOwn(chunks, name) ? chunks[name] : undefined;
    if (!own && i === undefined) return null;
    let p = this.globalCache.get(name);
    if (!p) {
      p = (own ? fetchPack(this.read, own).then((pk) => pk.chunk(0)) : this.globalPack().then((pk) => pk.chunk(i!)))
        .then((c) => c.body(c.header.body!));
      p.catch(() => this.globalCache.delete(name));
      this.globalCache.set(name, p);
    }
    return p;
  }

  private globalPack(): Promise<Pack> {
    return (this.globals ??= fetchPack(this.read, this.manifest.global).catch((e) => { this.globals = undefined; throw e; }));
  }

  /** Any global layer, e.g. 'mrt', 'buses', 'schedules'. null when absent. */
  async loadGlobal<T = GlobalLayer>(name: string): Promise<T | null> {
    const p = this.globalBody(name);
    if (!p) return null;
    const b = await p;
    switch (b.kind) {
      case "group": return b.layer as T;
      case "graph": return { ...b.graph.extra, nodes: b.graph.nodes, edges: b.graph.edges } as T;
      case "features": return { items: b.features } as T;
      case "points": return b.points as T;
      case "raster": return b.raster as T;
      default: return unreachable(b);
    }
  }

  async loadGraph<E extends GraphEdge = GraphEdge>(name: string): Promise<Graph<E> | null> {
    const b = await this.globalBody(name);
    if (b?.kind !== "graph") return null;
    return b.graph as Graph<E>;
  }
  /** The whole drivable road graph. */
  async loadRoads(): Promise<Graph<RoadEdge>> {
    return (await this.loadGraph<RoadEdge>("roads")) ?? new Graph<RoadEdge>("roads", [], [], new Int32Array(0), {});
  }
  loadWalks(): Promise<Graph<WalkEdge> | null> { return this.loadGraph<WalkEdge>("walks"); }
  async loadLandmarks(): Promise<readonly Landmark[]> {
    return ((await this.loadGlobal("landmarks"))?.items ?? []) as unknown as Landmark[];
  }
  async loadOverview(): Promise<Overview> { return { ...EMPTY_OVERVIEW, ...(await this.loadGlobal<Overview>("overview")) }; }

  /** Per-body water levels; [] if none. Baked `water` features already carry these `surfaceY` values. */
  async loadWaterLevels(): Promise<readonly WaterLevel[]> {
    return ((await this.loadGlobal("water-levels"))?.items ?? []) as unknown as WaterLevel[];
  }
  /** Optional illustrative bed grid under water; null if none. */
  async loadTerrainBed(): Promise<Raster | null> {
    const b = await this.globalBody("terrain-bed");
    return b?.kind === "raster" ? b.raster : null;
  }

  private async items<T>(name: string): Promise<readonly T[]> { return ((await this.loadGlobal(name))?.items ?? []) as unknown as T[]; }
  // Each transit call resolves null when the layer is absent.
  loadMrt() { return this.loadGlobal<MrtLayer>("mrt"); }
  loadSchedules() { return this.loadGlobal<SchedulesLayer>("schedules"); }
  loadBuses() { return this.loadGlobal<BusesLayer>("buses"); }
  loadRidership() { return this.loadGlobal<RidershipLayer>("ridership"); }
  loadBoats() { return this.loadGlobal<BoatsLayer>("boats"); }
  loadHotspots() { return this.items<Hotspot>("hotspots"); }
  /** Places without a frontage, e.g. inside malls and on upper floors. Frontage places are in `tile.places`. */
  loadPlacesDirectory() { return this.items<Place>("places-directory"); }
  loadHiddenBuildings() { return this.items<Building>("hidden-buildings"); }
  /** Top-level extras of a tiled layer, e.g. palettes or sign tables. */
  loadMeta(name: "trees"): Promise<TreesMeta | null>;
  loadMeta(name: "planting"): Promise<PlantingMeta | null>;
  loadMeta(name: "green"): Promise<GreenMeta | null>;
  loadMeta(name: "canopy"): Promise<CanopyMeta | null>;
  loadMeta<T = GlobalLayer>(name: string): Promise<T | null>;
  loadMeta<T>(name: string): Promise<T | null> { return this.loadGlobal<T>(`${name}.meta`); }
  /** Whole-city reference bands (ecosystem, ndvi, ethHeight). */
  loadCanopyReference() { return this.loadGlobal<{ bands: Record<string, Record<string, unknown>>; ecosystem?: Raster; ndvi?: Raster; ethHeight?: Raster }>("canopy-reference"); }

  // ---- tiles

  /** Whether data exists. Accepts coarse engine tiles (size > 256). */
  hasTile(k: TileKey | TileInfo): boolean {
    if (typeof k !== "string" && "bounds" in k && k.size !== TILE_SIZE) return this.tilesIn(k.bounds).length > 0;
    return Object.hasOwn(this.manifest.tiles, keyOf(k));
  }

  /** Existing tiles overlapping a rectangle; rectangles touching only at an edge don't count. */
  tilesIn(r: Rect2): TileId[] {
    const out: TileId[] = [];
    if (!rectsOverlap(r, this.coverage)) return out;
    const c = this.coverage;
    const x0 = Math.floor(Math.max(r.minX, c.minX) / TILE_SIZE), x1 = Math.ceil(Math.min(r.maxX, c.maxX) / TILE_SIZE);
    const z0 = Math.floor(Math.max(r.minZ, c.minZ) / TILE_SIZE), z1 = Math.ceil(Math.min(r.maxZ, c.maxZ) / TILE_SIZE);
    for (let tz = z0; tz < Math.max(z1, z0 + (r.maxZ === r.minZ ? 1 : 0)); tz++)
      for (let tx = x0; tx < Math.max(x1, x0 + (r.maxX === r.minX ? 1 : 0)); tx++) {
        const id = tileId(tx, tz);
        if (Object.hasOwn(this.manifest.tiles, id)) out.push(id);
      }
    return out;
  }

  /** Existing tiles within `radius`, nearest first. */
  tilesNear(x: number, z: number, radius: number): TileId[] {
    return this.tilesIn({ minX: x - radius, minZ: z - radius, maxX: x + radius, maxZ: z + radius })
      .map((id) => ({ id, d: distanceToBounds(tileBounds(...parseTileId(id)), x, z) }))
      .filter((t) => t.d <= radius).sort((a, b) => a.d - b.d).map((t) => t.id);
  }

  /** Cached tile, if resident. */
  peekTile(k: TileKey): GeoTile | undefined {
    const id = keyOf(k);
    return this.pinned.get(id)?.tile ?? this.tiles.get(id);
  }
  peekTileAt(x: number, z: number): GeoTile | undefined { return this.peekTile(tileIdAt(x, z)); }

  /** Load one 256 m tile; null when the dataset has none there. */
  async loadTile(k: TileKey): Promise<GeoTile | null> {
    const id = keyOf(k), at = Object.hasOwn(this.manifest.tiles, id) ? this.manifest.tiles[id] : undefined;
    if (!at) return null;
    const hit = this.peekTile(id);
    if (hit) return hit;
    return this.fetchTile(id, at);
  }

  private fetchTile(id: TileId, at: [number, number]): Promise<GeoTile> {
    let p = this.inflight.get(id);
    if (!p) {
      p = this.pack(at[0]).then((pk) => pk.chunk(at[1])).then((c) => {
        const t = new GeoTile(c, this.terrainGrid);
        this.tiles.set(id, t);
        return t;
      }).finally(() => this.inflight.delete(id));
      this.inflight.set(id, p);
    }
    return p;
  }
  loadTileAt(x: number, z: number): Promise<GeoTile | null> { return this.loadTile(tileIdAt(x, z)); }
  async loadTiles(ids: readonly TileKey[]): Promise<GeoTile[]> {
    return (await Promise.all(ids.map((i) => this.loadTile(i)))).filter((t): t is GeoTile => t !== null);
  }
  loadTilesIn(r: Rect2) { return this.loadTiles(this.tilesIn(r)); }
  loadTilesNear(x: number, z: number, radius: number) { return this.loadTiles(this.tilesNear(x, z, radius)); }
  loadAllTiles() { return this.loadTiles(this.tileIds); }
  /** All data tiles under an engine tile of any size. */
  loadTileInfo(t: TileInfo) { return this.loadTilesIn(t.bounds); }

  /** Keep tiles resident (e.g. along a track) until the returned function is called. */
  async pin(ids: readonly TileId[]): Promise<() => void> {
    const held = await this.loadTiles([...new Set(ids)]);
    for (const tile of held) {
      const e = this.pinned.get(tile.id);
      if (e) e.n++; else this.pinned.set(tile.id, { tile, n: 1 });
    }
    let done = false;
    return () => {
      if (done) return;
      done = true;
      for (const t of held) { const e = this.pinned.get(t.id)!; if (--e.n === 0) this.pinned.delete(t.id); }
    };
  }

  clearCache() { this.tiles.map.clear(); this.packs.map.clear(); this.everything.clear(); this.indexes.clear(); }

  private pack(i: number): Promise<Pack> {
    let p = this.packs.get(i);
    if (!p) {
      p = fetchPack(this.read, this.manifest.packs[i]);
      p.catch(() => this.packs.map.delete(i));
      this.packs.set(i, p);
    }
    return p;
  }

  // ---- queries

  /** Features reaching into `tile` from other tiles. */
  async resolveRefs<T = Feature>(tile: GeoTile, layer?: string): Promise<T[]> {
    const refs = layer ? tile.refs.filter((r) => r.layer === layer) : tile.refs;
    const owners = new Map((await this.loadTiles([...new Set(refs.map((r) => r.tile))])).map((t) => [t.id, t]));
    return refs.map((r) => owners.get(r.tile)?.feature<T>(r.layer, r.id)).filter((f): f is T => f !== undefined);
  }

  /** Everything of `layer` touching `tile`, each owned feature once. */
  async featuresInTile<T = Feature>(tile: GeoTile, layer: string): Promise<T[]> {
    return [...tile.features<T>(layer), ...(await this.resolveRefs<T>(tile, layer))];
  }

  /** Features of `layer` whose bounds overlap `r`. Owned features appear once; clipped layers yield one piece per tile. */
  async queryRect<T = Feature>(layer: string, r: Rect2): Promise<T[]> {
    const lists = await Promise.all((await this.loadTilesIn(r)).map((t) => this.featuresInTile(t, layer)));
    const out: Feature[] = [], mode = this.manifest.layers[layer]?.mode, seen = new Set<unknown>();
    for (const f of lists.flat()) {
      // Clip modes repeat an id legitimately, so only whole features dedupe by id.
      const key = mode === "own" && f.id !== undefined ? f.id : f;
      if (seen.has(key)) continue;
      seen.add(key);
      const b = featureBounds(f);
      if (b && rectsOverlap(b, r)) out.push(f);
    }
    return out as unknown as T[];
  }

  /** Features within `radius` of a point, nearest first. */
  async queryRadius<T = Feature>(layer: string, x: number, z: number, radius: number): Promise<T[]> {
    const c = await this.queryRect(layer, { minX: x - radius, minZ: z - radius, maxX: x + radius, maxZ: z + radius });
    return c.map((f) => ({ f, d: featureDistance(f, x, z) })).filter((h) => h.d <= radius).sort((a, b) => a.d - b.d).map((h) => h.f as unknown as T);
  }
  buildingsNear(x: number, z: number, radius: number) { return this.queryRadius<Building>("buildings", x, z, radius); }

  /** Every feature of a layer across the city. Kept in memory after the first call. */
  allFeatures<T = Feature>(layer: string): Promise<T[]> {
    let p = this.everything.get(layer);
    if (!p) {
      p = this.loadAllTiles().then((ts) => ts.flatMap((t) => t.features(layer)));
      p.catch(() => this.everything.delete(layer));
      this.everything.set(layer, p);
    }
    return p as unknown as Promise<T[]>;
  }
  allBuildings(): Promise<Building[]> { return this.allFeatures<Building>("buildings"); }

  /** Look up a feature anywhere by id (first piece for clipped layers). */
  async findFeature<T = Feature>(layer: string, id: string): Promise<T | undefined> {
    let p = this.indexes.get(layer);
    if (!p) {
      p = this.allFeatures(layer).then((fs) => {
        const m = new Map<string, Feature>();
        for (const f of fs) if (!m.has(f.id)) m.set(f.id, f);
        return m;
      });
      p.catch(() => this.indexes.delete(layer));
      this.indexes.set(layer, p);
    }
    return (await p).get(id) as T | undefined;
  }

  /** Water polygon under a point in a resident tile. */
  waterAt(x: number, z: number): WaterSurface | undefined {
    return this.peekTileAt(x, z)?.water.find((w) => inShape(w, x, z));
  }

  // ---- terrain

  /** @deprecated The grid is loaded before the client is returned. */
  async loadTerrain(): Promise<void> {}

  /** Bare ground height, independent of loaded tiles. Clamped to the coverage edge. 4 without terrain. */
  heightAt(x: number, z: number): number {
    return this.terrainGrid ? this.terrainGrid.sample(x, z) : this.manifest.groundY;
  }

  /** Terrain normal from central differences. */
  normalAt(x: number, z: number, d = 2): { x: number; y: number; z: number } {
    const nx = this.heightAt(x - d, z) - this.heightAt(x + d, z), nz = this.heightAt(x, z - d) - this.heightAt(x, z + d), ny = 2 * d;
    const l = Math.hypot(nx, ny, nz);
    return { x: nx / l, y: ny / l, z: nz / l };
  }

  /** Sample a named raster (e.g. 'canopy') in a resident tile. */
  sampleRaster(name: string, x: number, z: number): number | undefined {
    if (name === "terrain" && this.terrainGrid) return this.terrainGrid.sample(x, z);
    return this.peekTileAt(x, z)?.raster(name)?.sample(x, z);
  }

}
