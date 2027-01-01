// Baked hero asset layout, shared by the baker and the runtime.
import type { HeroLight, HeroSign } from './api';
import type { SculptHeader } from './sculpt/api';
import type { BakedEntry } from './baked/runtime';
import type { TracedHeader } from './traced/api';

export const HERO_DIR = 'buildings/hero/';
export const HERO_VERSION = 1;
/** vec4 texels per surface or window slot. */
export const SLOT_TEXELS = 6;
export const TABLE_W = 1020;
/** Night irradiance is stored as sqrt(v / LIGHT_MAX). */
export const LIGHT_MAX = 6;
/** Bytes per stored vertex: pos u16x4, nrm i8x4, uv f32x2, slot u16, relief u16x2, pad. */
export const VSTRIDE = 28;
/** Bytes per stored light sample: ao, sky, r, g, b, detected enclosure, corner growth code, pad. */
export const LSTRIDE = 8;
/** Floats per instance transform: origin xyz, tangent xz, scale xyz. */
export const XSTRIDE = 8;

export const ATLAS_ALBEDO = 1, ATLAS_NORMAL = 2, ATLAS_ORM = 4, ATLAS_AO = 8;

export interface HeroEntry {
  id: string; replaces: string[];
  site?: string;
  min: [number, number, number]; max: [number, number, number];
  ground: number;
  lods: { file: string; tris: number; bytes: number }[];
  /** Position-only shadow caster. */
  shadow?: string;
  lights: HeroLight[];
  /** Authored collision, attached to the first replaced building. */
  collision?: { replace: boolean; solids: { ring: [number, number][]; minY: number; maxY: number }[] };
  /** Per-site textures; `maps` is a bit set of ATLAS_*. */
  atlas?: { albedo?: string; normal?: string; orm?: string; maps: number; bytes: number };
  /** Metres beyond which the procedural building stands in. */
  range?: number;
  /** Whole-building bake drawn by baked/runtime.ts. */
  baked?: BakedEntry;
}
export interface HeroIndex { version: number; buildings: HeroEntry[] }

type Span = [number, number];
export interface HeroChunk {
  nv: number; ni: number;
  /** index count of the opaque and glazed part; clear glass follows */
  opaque: number;
  lo: [number, number, number]; ext: [number, number, number];
  v: Span; i: Span; light: Span;
  /** Instanced chunks: count, transforms, and per-instance slot remap of `slots` entries. */
  inst?: number; xf?: Span; remap?: Span; slots?: number;
}
export interface HeroLodHeader {
  chunks: HeroChunk[];
  /** number of slots; table holds SLOT_TEXELS*4 floats each */
  nslots: number; table: Span;
  signs: HeroSign[];
  /** PNG relief atlas: R,G tangent normal, B occlusion */
  relief?: Span;
  sculpt?: SculptHeader;
  traced?: TracedHeader;
}

export function packContainer(header: HeroLodHeader, body: Uint8Array): Uint8Array {
  const h = new TextEncoder().encode(JSON.stringify(header));
  const off = 8 + Math.ceil(h.length / 4) * 4, out = new Uint8Array(off + body.length), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x4f524548, true); dv.setUint32(4, h.length, true);
  out.set(h, 8); out.set(body, off);
  return out;
}
export function unpackContainer(buf: Uint8Array): { header: HeroLodHeader; body: Uint8Array } {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint32(0, true) !== 0x4f524548) throw new Error('not a hero mesh');
  const n = dv.getUint32(4, true), off = 8 + Math.ceil(n / 4) * 4;
  return { header: JSON.parse(new TextDecoder().decode(buf.subarray(8, 8 + n))), body: buf.subarray(off) };
}

/** One site's baked buildings. Lives at sites/<site>/site.json (published) or local/<site>/site.json (unpublished bakes). */
export interface HeroSite extends HeroIndex { site: string; stamp?: number }

/** Merge catalogues; later lists win per site, and a source building is replaced only once. */
export function mergeHeroes(lists: (HeroIndex | null | undefined)[]): HeroEntry[] {
  const bySite = new Map<string, HeroEntry[]>();
  for (const l of lists) {
    if (!l || l.version !== HERO_VERSION || !Array.isArray(l.buildings)) continue;
    const g = new Map<string, HeroEntry[]>();
    for (const e of l.buildings) { const k = e.site ?? e.id, a = g.get(k); if (a) a.push(e); else g.set(k, [e]); }
    const own = (l as HeroSite).site; if (own) bySite.set(own, l.buildings);
    for (const [k, v] of g) bySite.set(k, v);
  }
  const taken = new Set<string>(), out: HeroEntry[] = [];
  for (const k of [...bySite.keys()].sort()) for (const e of bySite.get(k)!) {
    if (e.replaces.some((id) => taken.has(id))) continue;
    e.replaces.forEach((id) => taken.add(id)); out.push(e);
  }
  return out;
}
