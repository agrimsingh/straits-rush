/**
 * Engine-side loader for city data. The schema belongs to the geo team (tools/geo/SCHEMA.md): they may drop
 * `src/generated/<name>.ts` files here and/or `/__cursor/assets/geo/manifest.json`, loose or inside a pack.
 * Everything here is tolerant: unknown fields pass through and missing data resolves to null.
 * The baked `straits-geo` format is served through src/world/data; `await city.geo()` gives that client directly.
 * Do not add large data inline; this folder is committed. Runs in the browser, workers and Node.
 */
import { DEFAULT_WATER_Y, TILE_SIZE, parseTileId, tileBounds, type Rect2, type TileId } from '../core/geo';
import { assetIO, type AssetIO } from '../core/assets-io';
import { loadGeoData, type GeoData } from '../world/data/loader';
import { sharedGeoData } from '../world/data/shared';

export type XZ = [number, number];
/** `file` is relative to geo/. Future tiled layers may give `tilePattern` (+ optional `tiles`). */
export interface CityLayerInfo {
  name?: string;
  id?: string;
  file?: string;
  path?: string;
  count?: number | Record<string, number>;
  release?: string | null;
  mode?: string;
  tilePattern?: string;
  pattern?: string;
  tiles?: TileId[] | Record<TileId, unknown>;
  tileSize?: number;
  coverage?: Rect2;
  [key: string]: unknown;
}

/** Minimal shape the engine understands. All other fields pass through untouched. */
export interface CityManifest {
  version?: string | number;
  schemaVersion?: number;
  format?: string;
  release?: string | null;
  area?: Rect2 & { name?: string };
  coverage?: Rect2 & { name?: string };
  bounds?: Rect2;
  waterY?: number;
  generated?: string;
  layers?: Record<string, CityLayerInfo | string> | (CityLayerInfo | string)[];
  /** Tiles that contain data, if known. */
  tiles?: TileId[] | Record<TileId, unknown>;
  /** Pattern for per-tile files relative to assets, e.g. 'geo/tiles/{id}.json'. Accepts {id} {tx} {tz} {layer}. */
  tilePattern?: string;
  tileSize?: number;
  [key: string]: unknown;
}

/** Loose feature record: polygons have footprint/holes, lines points, points x/z. */
export interface CityFeature {
  id: string;
  form?: 'area' | 'line' | 'point' | string;
  kind?: string;
  name?: string | null;
  names?: Partial<Record<'en' | 'zh' | 'ms' | 'ta', string>>;
  footprint?: XZ[];
  holes?: XZ[][];
  points?: XZ[];
  x?: number; z?: number;
  tile?: TileId;
  layer?: number;
  [key: string]: any;
}
/** A layer file. Graph layers (roads, walks) carry nodes/edges instead of items. */
export interface CityLayer<T = CityFeature> {
  schema?: string; schemaVersion?: number; release?: string; frame?: string; coverage?: Rect2; sources?: string[];
  items?: T[];
  nodes?: CityFeature[];
  edges?: (CityFeature & { from: string; to: string; width?: number })[];
  [key: string]: any;
}

export interface CityData {
  /** null until the geo pipeline has published data. */
  readonly manifest: CityManifest | null;
  /** Named datasets exported by files in src/generated (module exports keyed by file name without extension). */
  module<T = any>(name: string): Promise<T | null>;
  /** Load a geo asset ('roads.json' -> assets/geo/roads.json) or a manifest layer by name ('roads'). null when absent. */
  load<T = any>(name: string): Promise<T | null>;
  /**
   * Data for one tile, from a per-tile file when the manifest declares one. Otherwise, with `layer`, a slice of the
   * whole layer: features in their own `tile` if they name one, else wherever their bounds overlap.
   * Baked data: the GeoTile without `layer`; with it `{ tile, items }` (`{ tile, edges }` for graphs, `{ tile, raster }`).
   */
  tile<T = any>(id: TileId, layer?: string): Promise<T | null>;
  /** From declared tiles or coverage; null when unknown. */
  hasTile(id: TileId): boolean | null;
  /** Raw dataset lookup shared with workers: in-memory overrides for tests and tools. */
  overrides: Map<string, unknown>;

  readonly release: string | null;
  readonly coverage: Rect2 | null;
  readonly waterY: number;
  /** Layer names in the manifest. */
  layers(): string[];
  layerInfo(name: string): CityLayerInfo | null;
  /** Baked geo client (src/world/data), opened on first use. null for other formats. */
  geo(): Promise<GeoData | null>;
  /** Whole layer. For baked tiled layers this decodes the entire city: prefer tile() or query(). */
  layer<T extends CityLayer = CityLayer>(name: string): Promise<T | null>;
  /** items, or edges for graphs; [] when absent. */
  features<T = CityFeature>(name: string): Promise<T[]>;
  /** Features whose bounds overlap `rect`. */
  query<T = CityFeature>(name: string, rect: Rect2): Promise<T[]>;
  /** Forget a cached layer so its memory can be reclaimed. */
  unload(name: string): void;
}

/** Subset of AssetLoader needed here. */
export interface CitySource {
  json<T = any>(path: string): Promise<T>;
  binary(path: string): Promise<ArrayBuffer>;
  tryLoad<T>(p: Promise<T>): Promise<T | null>;
  release?(path: string): void;
}

const mods = import.meta.glob<Record<string, any>>(['./*.ts', './*.json', './*/index.ts', '!./cityData.ts', '!./**/*.test.ts']);

const strip = (p: string) => p.replace(/^\.\//, '').replace(/^\/?(__cursor\/assets\/)?(geo\/)?/, '');
const isJson = (p: string) => /\.(geo)?json$/i.test(p);
const hasExt = (p: string) => /\.[a-z0-9]{1,8}$/i.test(p);
const tileSet = (t: unknown): Set<string> | null => (Array.isArray(t) ? new Set(t.filter((x) => typeof x === 'string')) : t && typeof t === 'object' ? new Set(Object.keys(t)) : null);
const rect = (r: any): Rect2 | null => Array.isArray(r) && r.length === 4 && r.every(Number.isFinite) ? { minX: r[0], minZ: r[1], maxX: r[2], maxZ: r[3] }
  : r && [r.minX, r.minZ, r.maxX, r.maxZ].every(Number.isFinite) ? r : null;
const NON_FEATURES = new Set(['sources', 'attribution', 'notes', 'tiles', 'fields', 'tags']);

export function featuresOf(d: any): any[] {
  if (Array.isArray(d)) return d;
  if (!d || typeof d !== 'object') return [];
  for (const k of ['items', 'features', 'edges', 'records']) if (Array.isArray(d[k])) return d[k];
  return [];
}

function featureBounds(f: any): Rect2 | null {
  if (!f || typeof f !== 'object') return null;
  const b = rect(f.bounds) ?? rect(f.bbox);
  if (b) return b;
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  const add = (p: any) => {
    const x = Array.isArray(p) ? p[0] : p?.x, z = Array.isArray(p) ? p[1] : p?.z;
    if (typeof x !== 'number' || typeof z !== 'number') return;
    if (x < minX) minX = x; if (x > maxX) maxX = x; if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  };
  for (const k of ['footprint', 'points', 'path', 'axis', 'outline']) if (Array.isArray(f[k])) for (const p of f[k]) add(Array.isArray(p?.[0]) ? (p.forEach(add), null) : p);
  if (Array.isArray(f.extraFootprints)) for (const e of f.extraFootprints) for (const p of e?.footprint ?? []) add(p);
  if (minX === Infinity) add(f.x !== undefined ? f : f.centroid ?? f.center ?? f.anchor ?? f.pos);
  if (minX === Infinity && typeof f.tile === 'string') { const [tx, tz] = parseTileId(f.tile); if (Number.isFinite(tx + tz)) return tileBounds(tx, tz); }
  return minX === Infinity ? null : { minX, minZ, maxX, maxZ };
}

interface Grid { cells: Map<number, number[]>; big: number[]; box: Float64Array; byTile: Map<string, number[]>; rest: number[] }
const ck = (x: number, z: number) => x * 65536 + z;
const grids = new WeakMap<object, Grid>();

function grid(list: any[]): Grid {
  let g = grids.get(list);
  if (g) return g;
  g = { cells: new Map(), big: [], box: new Float64Array(list.length * 4).fill(NaN), byTile: new Map(), rest: [] };
  for (let i = 0; i < list.length; i++) {
    const f = list[i], b = featureBounds(f);
    if (!b) { g.rest.push(i); continue; }
    g.box.set([b.minX, b.minZ, b.maxX, b.maxZ], i * 4);
    if (typeof f.tile === 'string') { const l = g.byTile.get(f.tile); l ? l.push(i) : g.byTile.set(f.tile, [i]); }
    const x0 = Math.floor(b.minX / TILE_SIZE), x1 = Math.floor(b.maxX / TILE_SIZE), z0 = Math.floor(b.minZ / TILE_SIZE), z1 = Math.floor(b.maxZ / TILE_SIZE);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 64) { g.big.push(i); continue; }
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const k = ck(x, z), l = g.cells.get(k); l ? l.push(i) : g.cells.set(k, [i]); }
  }
  grids.set(list, g);
  return g;
}

function search(list: any[], r: Rect2, exclusiveMax = false): number[] {
  if (!list.length) return [];
  const g = grid(list), hit = new Set<number>();
  const test = (i: number) => {
    const o = i * 4, bx = g.box;
    if (bx[o + 2] < r.minX || bx[o + 3] < r.minZ) return;
    if (exclusiveMax ? bx[o] < r.maxX && bx[o + 1] < r.maxZ : bx[o] <= r.maxX && bx[o + 1] <= r.maxZ) hit.add(i);
  };
  const x0 = Math.floor(r.minX / TILE_SIZE), x1 = Math.floor(r.maxX / TILE_SIZE), z0 = Math.floor(r.minZ / TILE_SIZE), z1 = Math.floor(r.maxZ / TILE_SIZE);
  if ((x1 - x0 + 1) * (z1 - z0 + 1) > g.cells.size * 2) {
    const seen = new Set<number>();
    for (const l of g.cells.values()) for (const i of l) if (!seen.has(i)) { seen.add(i); test(i); }
  } else for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (const i of g.cells.get(ck(x, z)) ?? []) test(i);
  for (const i of g.big) test(i);
  return [...hit].sort((a, b) => a - b);
}

const nodeMaps = new WeakMap<object, Map<string, any>>();
function sliceTile(d: any, id: TileId): any {
  const [tx, tz] = parseTileId(id);
  if (!Number.isFinite(tx + tz)) return null;
  const r = tileBounds(tx, tz), ids = new Set<string>();
  const pick = (list: any[]) => {
    const g = grid(list);
    const idx = (g.byTile.size ? search(list, r, true).filter((i) => typeof list[i].tile !== 'string').concat(g.byTile.get(id) ?? []).sort((a, b) => a - b) : search(list, r, true));
    return idx.map((i) => { const f = list[i]; if (f.id) ids.add(f.id); return f; });
  };
  if (Array.isArray(d)) return pick(d);
  if (!d || typeof d !== 'object') return null;
  const out: any = {}, later: string[] = [];
  for (const [k, v] of Object.entries<any>(d)) {
    if (!Array.isArray(v) || NON_FEATURES.has(k) || !v.length || typeof v[0] !== 'object') { out[k] = v; continue; }
    if (grid(v).rest.length === v.length) later.push(k); else out[k] = pick(v);
  }
  if (Array.isArray(d.nodes) && Array.isArray(out.edges)) {
    let m = nodeMaps.get(d);
    if (!m) nodeMaps.set(d, (m = new Map(d.nodes.map((n: any) => [n.id, n]))));
    out.nodes ??= [];
    for (const e of out.edges) for (const n of [e.from, e.to]) if (!ids.has(n) && m.has(n)) { ids.add(n); out.nodes.push(m.get(n)); }
    for (const e of out.edges) if (e.way) ids.add(e.way);
  }
  for (const k of later) out[k] = d[k].filter((f: any) => ids.has(f.via ?? f.node ?? f.edge ?? f.building ?? f.from));
  out.tile = id;
  return out;
}

function readLayers(m: CityManifest | null): Map<string, CityLayerInfo> {
  const out = new Map<string, CityLayerInfo>();
  const src: any = m?.layers ?? (m as any)?.datasets ?? (m as any)?.files;
  const add = (name: string | undefined, v: any) => {
    const info: CityLayerInfo = typeof v === 'string' ? { file: v } : v && typeof v === 'object' ? v : {};
    const file = [info.file, info.path, info.url].find((x) => typeof x === 'string') as string | undefined;
    name ??= info.name ?? info.id ?? file?.replace(/^.*\//, '').replace(/\..*$/, '');
    if (name) out.set(name, { ...info, file });
  };
  if (Array.isArray(src)) for (const v of src) typeof v === 'string' ? add(undefined, v) : add(v?.name ?? v?.id, v);
  else if (src && typeof src === 'object') for (const [k, v] of Object.entries(src)) add(k, v);
  return out;
}

async function loadModule<T>(name: string): Promise<T | null> {
  const key = [`./${name}.ts`, `./${name}.json`, `./${name}/index.ts`].find((k) => Object.prototype.hasOwnProperty.call(mods, k));
  if (!key) return null;
  const m = await mods[key]();
  return (m.default ?? m) as T;
}

export async function createCityData(assets: CitySource, enabled = true, sharedGeo = true): Promise<CityData> {
  const overrides = new Map<string, unknown>();
  const safe = async <T>(f: () => Promise<T>) => { try { return (await assets.tryLoad(f())) ?? null; } catch { return null; } };
  let manifest: CityManifest | null = enabled ? await safe(() => assets.json<CityManifest>('geo/manifest.json')) : null;
  if (!manifest && enabled) {
    const m = await safe(() => loadModule<CityManifest>('manifest'));
    if (m && (m.layers || m.coverage || m.tiles || m.tilePattern)) manifest = m;
  }
  if (manifest && (typeof manifest !== 'object' || Array.isArray(manifest))) manifest = null;

  const tiles = tileSet(manifest?.tiles);
  const coverage = rect(manifest?.coverage) ?? rect(manifest?.bounds) ?? rect(manifest?.area);
  const layers = readLayers(manifest);
  const baked = manifest?.format === 'straits-geo' ? manifest : null;
  let geoP: Promise<GeoData | null> | null = null;
  const geo = () => (geoP ??= !baked ? Promise.resolve(null) : safe(() => (sharedGeo ? sharedGeoData().then((g) => { if (!g) geoP = null; return g; }) : loadGeoData({
    read: (f) => (f === 'manifest.json' ? Promise.resolve(new TextEncoder().encode(JSON.stringify(baked)).buffer as ArrayBuffer) : assets.binary(`geo/${f}`)),
  }))));
  const patternOf = (i?: CityLayerInfo | null) => { const p = i?.tilePattern ?? i?.pattern; return typeof p === 'string' ? p : null; };
  const layerTiles = new Map<string, Set<string> | null>();

  const fetchFile = async <T>(file: string): Promise<T | null> => {
    if (overrides.has(file)) return overrides.get(file) as T;
    if (!manifest) return null;
    const p = `geo/${file}`;
    return safe(() => (isJson(file) ? assets.json(p) : assets.binary(p)) as Promise<T>);
  };
  const fileOf = (name: string) => {
    const f = layers.get(name)?.file;
    return f ? strip(f) : hasExt(name) ? strip(name) : `${strip(name)}.json`;
  };
  const bakedLayer = async (g: GeoData, n: string): Promise<any> => {
    if (g.globalNames.includes(n)) return g.loadGlobal(n);
    if (n === 'terrain') return g.terrainGrid ? { raster: g.terrainGrid } : null;
    if (!layers.has(n)) return null;
    return { schema: `geo.${n}`, release: layers.get(n)!.release ?? baked!.release, coverage, items: await g.allFeatures(n) };
  };
  const load = async <T>(name: string): Promise<T | null> => {
    if (overrides.has(name)) return overrides.get(name) as T;
    if (baked && !hasExt(name)) return layer<any>(name);
    return fetchFile<T>(layers.has(name) ? fileOf(name) : strip(name));
  };
  const layer = async <T extends CityLayer = CityLayer>(name: string): Promise<T | null> => {
    if (overrides.has(name)) return overrides.get(name) as T;
    if (baked) return safe(async () => { const g = await geo(); return g ? bakedLayer(g, name) : null; });
    const info = layers.get(name);
    if (info && !info.file && patternOf(info)) return null;
    return (await fetchFile<T>(fileOf(name))) ?? (enabled ? safe(() => loadModule<T>(name)) : null);
  };
  const fill = (pat: string, id: TileId, l?: string) => {
    const [tx, tz] = parseTileId(id);
    return strip(pat.replace(/\{id\}/g, id).replace(/\{tx\}/g, String(tx)).replace(/\{tz\}/g, String(tz)).replace(/\{layer\}/g, l ?? ''));
  };
  const globalPattern = typeof manifest?.tilePattern === 'string' ? manifest.tilePattern : null;
  const hasTile = (id: TileId) => {
    if (tiles) return tiles.has(id);
    if (!coverage) return null;
    const [tx, tz] = parseTileId(id), b = tileBounds(tx, tz, manifest?.tileSize || TILE_SIZE);
    return b.minX < coverage.maxX && b.maxX > coverage.minX && b.minZ < coverage.maxZ && b.maxZ > coverage.minZ;
  };

  return {
    manifest, overrides, load, hasTile, layer, geo,
    module: (name) => loadModule(name),
    release: manifest ? String(manifest.release ?? manifest.version ?? '') || null : null,
    coverage,
    waterY: typeof manifest?.waterY === 'number' ? manifest.waterY : DEFAULT_WATER_Y,
    layers: () => [...layers.keys()],
    layerInfo: (n) => layers.get(n) ?? null,
    async features(n) { return featuresOf(await layer(n)); },
    async query(n, r) {
      if (baked && !overrides.has(n)) {
        const g = await geo();
        if (!g) return [];
        if (!g.globalNames.includes(n)) return layers.has(n) ? ((await safe(() => g.queryRect<any>(n, r))) ?? []) : [];
      }
      const f = featuresOf(await layer(n)); return search(f, r).map((i) => f[i]); },
    unload(n) { assets.release?.(`geo/${fileOf(n)}`); },
    async tile(id, l) {
      if (baked) return safe(async () => {
        const t = tiles?.has(id) ? await (await geo())?.loadTile(id) : null;
        if (!t || !l) return t;
        const g = (await geo())!, raster = t.raster(l);
        if (raster) return { tile: id, raster };
        const idx = t.graphEdges[l];
        if (layers.get(l)?.mode === 'graph') { const gr = idx?.length ? await g.loadGraph(l) : null; return { tile: id, edges: gr ? Array.from(idx, (i) => gr.edges[i]) : [] }; }
        return layers.has(l) ? { tile: id, items: await g.featuresInTile(t, l) } : null;
      });
      const info = l ? layers.get(l) : undefined, own = patternOf(info);
      if (own && l) {
        if (!layerTiles.has(l)) layerTiles.set(l, tileSet(info!.tiles));
        const set = layerTiles.get(l) ?? tiles;
        return set && !set.has(id) ? null : load(fill(own, id, l));
      }
      if (tiles && !tiles.has(id)) return null;
      if (globalPattern && !(info?.file && !globalPattern.includes('{layer}'))) return load(fill(globalPattern, id, l));
      if (!l) {
        const entry = tiles && !Array.isArray(manifest!.tiles) ? (manifest!.tiles as Record<string, unknown>)[id] : null;
        const f = typeof entry === 'string' ? entry : (entry as any)?.file ?? (entry as any)?.path;
        return typeof f === 'string' ? load(f) : null;
      }
      if (!info && !overrides.has(l) && !overrides.has(fileOf(l))) return null;
      return sliceTile(await layer(l), id);
    },
  };
}

let shared: Promise<CityData> | null = null;
/** City data over assetIO, for *.world.ts, tile builders and headless tools. */
export function loadCityData(io?: AssetIO | CitySource): Promise<CityData> {
  const make = (src: AssetIO | CitySource) => createCityData('tryLoad' in src ? src : {
    json: (p) => src.json(p), binary: (p) => src.read(p), tryLoad: (p) => p.catch(() => null),
  }, true, src === assetIO);
  return io ? make(io) : (shared ??= make(assetIO));
}
