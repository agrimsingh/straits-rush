// Geo input: v0 layers plus feature-detected v1 terrain and street layers.
import fs from 'node:fs';
import path from 'node:path';
import { bearingToHeading } from '../../../core/geo';
import type { Feature, FeatureKind, Heightfield, Rect } from '../kit/types';
import { flat, r2, type G } from './common';

export interface GeoSource {
  manifest: G;
  coverage: Rect;
  /** Parsed layer by name, or null when absent. */
  layer(name: string): G | null;
  items(name: string): G[];
  bytes(file: string): Uint8Array | null;
  names: string[];
}

/** Read a processed geo directory; `overlays` add (staged) v1 layers that the base lacks. */
export function readGeoDir(dir: string, overlays: string[] = []): GeoSource {
  const cache = new Map<string, G>();
  const parse = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const manifest = parse(path.join(dir, 'manifest.json'));
  const files = new Map<string, string>();
  const dirs = [dir];
  for (const [n, l] of Object.entries<G>(manifest.layers ?? {})) if (l?.file) files.set(n, path.join(dir, l.file));
  const scan = (d: string) => { for (const f of fs.readdirSync(d).sort()) if (f.endsWith('.json') && f !== 'manifest.json' && !files.has(f.slice(0, -5))) files.set(f.slice(0, -5), path.join(d, f)); };
  scan(dir);
  for (const o of overlays) if (fs.existsSync(o)) { scan(o); dirs.push(o); }
  const layer = (n: string) => {
    if (cache.has(n)) return cache.get(n);
    const f = files.get(n);
    const v = f && f.endsWith('.json') && fs.existsSync(f) ? parse(f) : null;
    cache.set(n, v);
    return v;
  };
  const { minX, minZ, maxX, maxZ } = manifest.coverage;
  return {
    manifest, coverage: { minX, minZ, maxX, maxZ }, layer, names: [...files.keys()],
    items: (n) => (Array.isArray(layer(n)?.items) ? layer(n).items : []),
    bytes: (f) => { for (const d of dirs) { const p = path.join(d, f); if (fs.existsSync(p)) return new Uint8Array(fs.readFileSync(p)); } return null; },
  };
}

/** In-memory source for tests. */
export function geoFromObject(layers: Record<string, G>, coverage: Rect, release = 'test'): GeoSource {
  return {
    manifest: { release, coverage, waterY: 1, layers: Object.fromEntries(Object.keys(layers).map((k) => [k, { file: k + '.json' }])) },
    coverage, names: Object.keys(layers),
    layer: (n) => layers[n] ?? null, items: (n) => layers[n]?.items ?? [], bytes: () => null,
  };
}

const V0 = new Set(['buildings', 'roads', 'walks', 'water', 'land', 'coast', 'green', 'trees', 'bridges', 'piers', 'rail', 'ground']);
const TERRAIN = /^(terrain|dtm|dem|elevation|heightfield|heightmap)$/i;

export interface GeoTerrain { field: Heightfield; quayY: number | null; sources: string[] }

/** Look for a v1 terrain raster. Samples are copied unchanged. */
export function findTerrain(src: GeoSource): GeoTerrain | null {
  for (const n of src.names) {
    if (!TERRAIN.test(n)) continue;
    const meta = src.manifest.layers?.[n] ?? {}, doc = src.layer(n) ?? {};
    const t = { ...meta, ...(meta.meta ?? {}), ...doc, ...(doc.grid ?? doc.raster ?? {}) };
    const cols = t.cols ?? t.nx ?? t.width, rows = t.rows ?? t.nz ?? t.height, step = t.spacing ?? t.step ?? t.cellSize ?? t.resolution;
    if (typeof cols !== 'number' || typeof rows !== 'number' || typeof step !== 'number') continue;
    const x0 = t.x0 ?? src.coverage.minX, z0 = t.z0 ?? src.coverage.minZ;
    let h: ArrayLike<number> | null = null;
    const inline = [t.heights, t.data, t.values].find((v) => Array.isArray(v));
    if (inline) h = (inline as G[]).flat();
    else {
      const file = [t.file, t.data, t.bin, t.binary, meta.file].find((f) => typeof f === 'string' && !f.endsWith('.json')) ?? n + '.bin';
      const b = src.bytes(file);
      if (!b) continue;
      const buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, cnt = cols * rows;
      const enc = String(t.encoding ?? t.dtype ?? '').toLowerCase();
      if (/16/.test(enc) || (!enc && buf.byteLength < cnt * 4)) {
        if (buf.byteLength < cnt * 2) continue;
        const raw = /uint|u16/.test(enc) ? new Uint16Array(buf, 0, cnt) : new Int16Array(buf, 0, cnt);
        h = Float32Array.from(raw, (v) => v * (t.scale ?? 0.01) + (t.offset ?? 0));
      } else if (buf.byteLength >= cnt * 4) h = new Float32Array(buf, 0, cnt);
    }
    if (!h || h.length < cols * rows) continue;
    let bad = 0;
    for (let i = 0; i < cols * rows; i++) if (!(h[i] > -60 && h[i] < 500)) bad++;
    if (bad > cols * rows * 0.02) continue;
    const quayY: number | null = typeof t.quayY === 'number' ? t.quayY : null;
    return { field: { x0, z0, step, nx: cols, nz: rows, heights: Float32Array.from({ length: cols * rows }, (_, i) => h![i]) }, quayY, sources: doc.sources ?? meta.sources ?? [] };
  }
  return null;
}

const KNOWN: Record<string, string> = {
  lamp_post: 'lamp', bollard: 'bollard', sign: 'sign', control_box: 'cabinet', mirror: 'mirror', bicycle_parking: 'bikeParking',
  guard_rail: 'guardRail', railing: 'guardRail', retaining_wall: 'retainingWall', fence: 'fence', bus_stop: 'busStop', taxi_stand: 'taxiStand',
  hump: 'hump', bench: 'bench', bin: 'bin', post_box: 'postBox', hydrant: 'hydrant', barrier_gate: 'barrierGate', speed_camera: 'camera',
  drinking_water: 'drinkingFountain', life_ring: 'lifeRing', pickup_bay: 'pickupBay', strips: 'rumbleStrip',
  linkway: 'linkway', gantry: 'gantry', yellow_box: 'yellowBox', arrow: 'arrow', detector_loop: 'detectorLoop', street_paint: 'streetPaint', word: 'roadText',
  kerb: 'kerbLine', lane_line: 'laneMark',
};
const KIND_MAP: [RegExp, FeatureKind][] = [
  [/bus.?stop|bus.?shelter/i, 'busStop'], [/taxi/i, 'taxiStand'], [/lamp|street.?light/i, 'lamp'], [/bollard/i, 'bollard'],
  [/guard.?rail|railing/i, 'guardRail'], [/hoarding/i, 'hoarding'], [/fence/i, 'fence'], [/bench/i, 'bench'],
  [/hydrant/i, 'hydrant'], [/bicycle.?park|bike.?rack|cycle.?park/i, 'bikeParking'], [/hump|calming/i, 'hump'], [/(^|\W|_)lifts?\b|elevator/i, 'lift'],
  [/(^|\W|_)erp|toll/i, 'erp'], [/gantr/i, 'gantry'], [/yellow.?box/i, 'yellowBox'], [/linkway/i, 'linkway'],
];
/** Bulky geometry is folded into the graph (widths, lane turns); raw copies ship only inside the priority corridor. */
const BULKY = new Set(['kerbLine', 'laneMark', 'arrow', 'detectorLoop', 'roadText', 'bollard', 'sign']);
const CORRIDOR = { minX: -100, maxX: 1250, minZ: -1100, maxZ: 400 };
const SKIP = /traffic$|paths$|mrt|timetable|schedule|bus.?route|places|poi|business|landuse|land.?use|landmark|canopy|greenery|storefront|train/i;
const STREET_LAYER = /furniture|street|marking|structure|kerb|crossing|lta|bus|taxi|lamp|signal|gantr/i;

export interface V1Feature { f: Feature; edge: string | null; level: number }
export interface V1Street {
  features: V1Feature[]; signals: G[]; crossings: G[]; arrows: G[]; boxes: G[]; structures: G[];
  layers: string[]; sources: Set<string>; extras: Map<string, G>; heights: Map<string, G>; water: Map<string, G>;
}
const r3 = (v: number) => Math.round(v * 1000) / 1000;

function centre(it: G): [number, number] | null {
  if (typeof it.x === 'number' && typeof it.z === 'number') return [it.x, it.z];
  const g = it.points ?? it.footprint;
  if (!Array.isArray(g) || !g.length) return null;
  if (it.points && g.length >= 2) { const a = g[0], b = g[g.length - 1]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
  let x = 0, z = 0;
  for (const p of g) { x += p[0]; z += p[1]; }
  return [x / g.length, z / g.length];
}

/** Map v1 street layers (LTA and others) into generic features. */
export function readV1(src: GeoSource, opts: { fullFeatures?: boolean } = {}): V1Street {
  const out: V1Street = { features: [], signals: [], crossings: [], arrows: [], boxes: [], structures: [], layers: [], sources: new Set(), extras: new Map(), heights: new Map(), water: new Map() };
  const cov = src.coverage;
  for (const n of src.names) {
    if (V0.has(n) || TERRAIN.test(n)) continue;
    const wanted = /road.?(heights|extras)|water.?levels/.test(n) || (!SKIP.test(n) && STREET_LAYER.test(n));
    const doc = wanted ? src.layer(n) : null;
    if (!doc) continue;
    let items: G[] = Array.isArray(doc.items) ? doc.items : [];
    if (/^bus(es)?$/i.test(n) && Array.isArray(doc.stops)) items = doc.stops.map((s: G) => ({ ...s, kind: 'bus_stop' }));
    if (!items.length) continue;
    out.layers.push(n);
    for (const s of doc.sources ?? []) out.sources.add(s);
    if (/road.?heights/.test(n)) { for (const it of items) if (Array.isArray(it.y)) out.heights.set(it.edge ?? it.id, it); continue; }
    if (/water.?levels/.test(n)) { for (const it of items) out.water.set(it.water ?? it.id, it); continue; }
    if (/road.?extras/.test(n)) { for (const it of items) out.extras.set(it.edge ?? it.id, it); continue; }
    if (/bus/.test(n)) continue;
    for (const it of items) addItem(n, doc, it);
  }
  // Transit stops fill gaps in the street layers and complete service lists.
  const known = new Map(out.features.filter((v) => v.f.kind === 'busStop').map((v) => [String(v.f.props?.ref ?? ''), v]));
  for (const n of src.names) {
    if (!/bus/.test(n) || SKIP.test(n) || !out.layers.includes(n)) continue;
    const doc = src.layer(n);
    for (const s of (Array.isArray(doc.stops) ? doc.stops : doc.items) as G[]) {
      const code = s.code ?? s.ref ?? s.busStopCode, k = known.get(String(code ?? ''));
      if (k) { if (Array.isArray(s.services) && !k.f.props!.services) k.f.props!.services = s.services.map(String); continue; }
      addItem('buses', doc, { ...s, kind: 'bus_stop', ref: code });
    }
  }
  return out;
  function addItem(n: string, doc: G, it: G) {
    {
      const c = centre(it);
      if (!c) return;
      const [x, z] = c;
      if (x < cov.minX || x > cov.maxX || z < cov.minZ || z > cov.maxZ) return;
      const raw = String(it.kind ?? it.type ?? n);
      const label = `${n} ${raw}`.replace(/[_-]/g, ' ');
      if (raw === 'signal' || (!KNOWN[raw] && /traffic ?light|signal/i.test(label))) { out.signals.push({ ...it, x, z }); return; }
      if (raw === 'crossing' || (!KNOWN[raw] && /crossing/i.test(label))) { out.crossings.push({ ...it, x, z }); return; }
      if (!KNOWN[raw] && /structur/.test(n)) { out.structures.push({ ...it, x, z }); return; }
      if (it.temporary) return;
      let kind: string | undefined = KNOWN[raw] ?? (KIND_MAP.find(([r]) => r.test(raw)) ?? KIND_MAP.find(([r]) => r.test(n)))?.[1];
      if (!kind) return;
      if (kind === 'arrow') out.arrows.push(it);
      if (kind === 'yellowBox') out.boxes.push({ ...it, x, z });
      if (kind === 'gantry' && it.subtype === 'erp') kind = 'erp';
      if (BULKY.has(kind) && !opts.fullFeatures && it.mount !== 'gantry' && !(x >= CORRIDOR.minX && x <= CORRIDOR.maxX && z >= CORRIDOR.minZ && z <= CORRIDOR.maxZ)) return;
      const f: Feature = { geo: String(it.id ?? `${n}:${out.features.length}`), kind, x: r2(x), z: r2(z) };
      if (typeof it.heading === 'number') f.heading = r3(it.heading);
      else if (typeof it.bearingDeg === 'number') f.heading = r3(bearingToHeading(it.bearingDeg));
      if (it.points) f.pts = flat(it.points); else if (it.footprint) f.ring = flat(it.footprint);
      if (typeof it.name === 'string' && it.name) f.name = it.name;
      const p: NonNullable<Feature['props']> = {};
      if (it.subtype && it.subtype !== raw) p.subtype = it.subtype;
      for (const k of ['ref', 'code', 'colour', 'mount', 'capacity', 'covered', 'shelter', 'lots', 'clearance', 'width', 'text'])
        if (it[k] != null && typeof it[k] !== 'object') p[k] = it[k];
      if (it.busStopCode != null) p.ref = String(it.busStopCode);
      if (Array.isArray(it.services)) p.services = it.services.map(String);
      if (it.level) p.level = it.level;
      const table = it.code != null ? (raw === 'sign' ? doc.signs : doc.styles)?.[it.code] : null;
      if (table) for (const k of ['meaning', 'speedLimit', 'pattern', 'width']) if (table[k] != null && typeof table[k] !== 'object') p[k] = table[k];
      if (Object.keys(p).length) f.props = p;
      out.features.push({ f, edge: it.edge ?? it.edges?.[0] ?? null, level: it.level ?? 0 });
    }
  }
}
