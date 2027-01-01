import { TILE_SIZE } from '../../../core/geo';
import { SPECIES_IDS, type SpeciesId } from './catalog';

/**
 * Baked city placement: /__cursor/assets/vegetation/placement/plants.bin and ground.bin.
 * All little-endian. Record = 12 bytes.
 */

export const plantsPath = 'placement/plants.bin';
export const groundPath = 'placement/ground.bin';

export const FLAG_SURVEYED = 1; // position from survey data (NParks/OSM)
export const FLAG_ABSOLUTE_Y = 2; // y is final (planters, decks); otherwise renderer may re-seat on the ground
export const FLAG_MEDIAN = 4; // sits in a road median or near a kerb
export const FLAG_HERO = 8; // keep at all quality tiers

export interface PlantInstance {
  species: SpeciesId;
  x: number; y: number; z: number;
  heading: number;
  /** Uniform scale. */
  scale: number;
  /** Extra horizontal (crown) multiplier on top of scale. */
  spread: number;
  variant: number;
  /** 0..255 per-instance seed for tint. */
  seed: number;
  flags: number;
  /** 0..3 thinning rank: 0 always kept, 3 dropped first on low tiers. */
  rank: number;
}

/** One tile in typed-array form. */
export interface PlantTile {
  tx: number; tz: number; count: number;
  species: Uint16Array; // runtime catalog index
  x: Float32Array; y: Float32Array; z: Float32Array;
  heading: Float32Array; scale: Float32Array; spread: Float32Array;
  variant: Uint8Array; seed: Uint8Array; flags: Uint8Array; rank: Uint8Array;
}

const REC = 12;
const MAGIC = 0x31504c56;
const pad = (n: number) => (n + 3) & ~3;
const q = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(v)));

export interface PlantsHeader { version: 1; species: string[]; bounds: [number, number, number, number]; tiles: [number, number, number, number][]; source?: string }

export function encodePlants(list: PlantInstance[], source = ''): Uint8Array {
  const groups = new Map<string, PlantInstance[]>();
  const bounds: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of list) {
    const k = `${Math.floor(p.x / TILE_SIZE)}_${Math.floor(p.z / TILE_SIZE)}`;
    let g = groups.get(k); if (!g) groups.set(k, (g = []));
    g.push(p);
    bounds[0] = Math.min(bounds[0], p.x); bounds[1] = Math.min(bounds[1], p.z);
    bounds[2] = Math.max(bounds[2], p.x); bounds[3] = Math.max(bounds[3], p.z);
  }
  const head: PlantsHeader = { version: 1, species: [...SPECIES_IDS], bounds, tiles: [], source };
  let first = 0;
  const ordered: PlantInstance[] = [];
  for (const [k, g] of groups) {
    const [tx, tz] = k.split('_').map(Number);
    g.sort((a, b) => a.rank - b.rank);
    head.tiles.push([tx, tz, first, g.length]);
    for (const p of g) ordered.push(p);
    first += g.length;
  }
  const json = new TextEncoder().encode(JSON.stringify(head));
  const start = 8 + pad(json.length);
  const out = new Uint8Array(start + ordered.length * REC);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true); dv.setUint32(4, json.length, true);
  out.set(json, 8);
  const idx = new Map(SPECIES_IDS.map((s, i) => [s, i]));
  ordered.forEach((p, i) => {
    const o = start + i * REC;
    const ox = Math.floor(p.x / TILE_SIZE) * TILE_SIZE, oz = Math.floor(p.z / TILE_SIZE) * TILE_SIZE;
    dv.setUint16(o, q(((p.x - ox) / TILE_SIZE) * 65536, 0, 65535), true);
    dv.setUint16(o + 2, q(((p.z - oz) / TILE_SIZE) * 65536, 0, 65535), true);
    dv.setInt16(o + 4, q(p.y * 50, -32768, 32767), true);
    dv.setUint8(o + 6, idx.get(p.species)!);
    dv.setUint8(o + 7, (((Math.round((p.heading / (Math.PI * 2)) * 256) % 256) + 256) % 256));
    dv.setUint8(o + 8, q(p.scale * 100, 1, 255));
    dv.setUint8(o + 9, q(p.spread * 128, 1, 255));
    dv.setUint8(o + 10, (p.variant & 15) | ((p.flags & 15) << 4));
    dv.setUint8(o + 11, (p.seed & 63) | ((p.rank & 3) << 6));
  });
  return out;
}

export function decodePlants(buf: ArrayBuffer): { header: PlantsHeader; tiles: PlantTile[] } {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error('bad plants file');
  const jl = dv.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jl))) as PlantsHeader;
  const start = 8 + pad(jl);
  const remap = header.species.map((s) => SPECIES_IDS.indexOf(s as SpeciesId));
  const tiles = header.tiles.map(([tx, tz, first, n]) => {
    const t: PlantTile = {
      tx, tz, count: n, species: new Uint16Array(n),
      x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n),
      heading: new Float32Array(n), scale: new Float32Array(n), spread: new Float32Array(n),
      variant: new Uint8Array(n), seed: new Uint8Array(n), flags: new Uint8Array(n), rank: new Uint8Array(n),
    };
    const ox = tx * TILE_SIZE, oz = tz * TILE_SIZE;
    for (let i = 0; i < n; i++) {
      const o = start + (first + i) * REC;
      t.x[i] = ox + (dv.getUint16(o, true) / 65536) * TILE_SIZE;
      t.z[i] = oz + (dv.getUint16(o + 2, true) / 65536) * TILE_SIZE;
      t.y[i] = dv.getInt16(o + 4, true) / 50;
      t.species[i] = Math.max(0, remap[dv.getUint8(o + 6)]);
      t.heading[i] = (dv.getUint8(o + 7) / 256) * Math.PI * 2;
      t.scale[i] = dv.getUint8(o + 8) / 100;
      t.spread[i] = dv.getUint8(o + 9) / 128;
      const a = dv.getUint8(o + 10), b = dv.getUint8(o + 11);
      t.variant[i] = a & 15; t.flags[i] = a >> 4; t.seed[i] = b & 63; t.rank[i] = b >> 6;
    }
    return t;
  });
  return { header, tiles };
}

/**
 * Ground cover raster, sparse by 256 m tile.
 * Each stored tile has `res`×`res` cells (row-major, row = +z, col = +x) of one byte:
 * high nibble = cover class, low nibble = density 0..15.
 * Followed by a coarse (hres×hres) Int16 height lattice in units of 2 cm, samples at cell corners spanning the tile.
 */
export const COVER = { none: 0, lawn: 1, rough: 2, soil: 3, litter: 4, mulch: 5, wet: 6, shade: 7 } as const;
export interface GroundTile { tx: number; tz: number; cells: Uint8Array; heights: Int16Array }
export interface GroundRaster { res: number; hres: number; tiles: Map<string, GroundTile> }
const GMAGIC = 0x31475256;

export function encodeGround(res: number, hres: number, tiles: GroundTile[]): Uint8Array {
  const per = res * res, hb = hres * hres * 2, stride = pad(4 + per + hb);
  const out = new Uint8Array(16 + stride * tiles.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, GMAGIC, true); dv.setUint32(4, res, true); dv.setUint32(8, hres, true); dv.setUint32(12, tiles.length, true);
  tiles.forEach((t, i) => {
    const o = 16 + i * stride;
    dv.setInt16(o, t.tx, true); dv.setInt16(o + 2, t.tz, true);
    for (let j = 0; j < t.heights.length; j++) dv.setInt16(o + 4 + j * 2, t.heights[j], true);
    out.set(t.cells, o + 4 + hb);
  });
  return out;
}

export function decodeGround(buf: ArrayBuffer): GroundRaster {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== GMAGIC) throw new Error('bad ground file');
  const res = dv.getUint32(4, true), hres = dv.getUint32(8, true), n = dv.getUint32(12, true);
  const per = res * res, hb = hres * hres * 2, stride = pad(4 + per + hb);
  const tiles = new Map<string, GroundTile>();
  for (let i = 0; i < n; i++) {
    const o = 16 + i * stride, tx = dv.getInt16(o, true), tz = dv.getInt16(o + 2, true);
    tiles.set(`${tx}_${tz}`, { tx, tz, heights: new Int16Array(buf, o + 4, hres * hres), cells: new Uint8Array(buf, o + 4 + hb, per) });
  }
  return { res, hres, tiles };
}

/** Returns the packed cover byte (class << 4 | density), 0 outside data. */
export function coverAt(g: GroundRaster, x: number, z: number): number {
  const tx = Math.floor(x / TILE_SIZE), tz = Math.floor(z / TILE_SIZE);
  const t = g.tiles.get(`${tx}_${tz}`);
  if (!t) return 0;
  const i = Math.min(g.res - 1, Math.floor(((x - tx * TILE_SIZE) / TILE_SIZE) * g.res));
  const j = Math.min(g.res - 1, Math.floor(((z - tz * TILE_SIZE) / TILE_SIZE) * g.res));
  return t.cells[j * g.res + i];
}

/** Bilinear baked ground height, or NaN outside data. */
export function groundYAt(g: GroundRaster, x: number, z: number): number {
  const tx = Math.floor(x / TILE_SIZE), tz = Math.floor(z / TILE_SIZE);
  const t = g.tiles.get(`${tx}_${tz}`);
  if (!t) return NaN;
  const n = g.hres - 1;
  const fx = ((x - tx * TILE_SIZE) / TILE_SIZE) * n, fz = ((z - tz * TILE_SIZE) / TILE_SIZE) * n;
  const i = Math.min(n - 1, Math.floor(fx)), j = Math.min(n - 1, Math.floor(fz)), u = fx - i, v = fz - j;
  const h = t.heights, k = j * g.hres + i;
  return ((h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + g.hres] * (1 - u) + h[k + g.hres + 1] * u) * v) / 50;
}
