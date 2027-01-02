// Leaves out the atlas maps that no surface of a coarse hero LOD samples.
import * as THREE from 'three';
import type { Decoded } from '../../../world/buildings/hero/decode';
import { SLOT_TEXELS } from '../../../world/buildings/hero/format';
import type { HeroEntry } from '../../../world/buildings/hero/format';
import { countShed, leanBuildings } from './shed';

type Atlas = NonNullable<HeroEntry['atlas']>;
const F = SLOT_TEXELS * 4;
/** Extensions whose atlas lookups all sit behind the per-slot map bits. */
const KNOWN = new Set(['chunks', 'nslots', 'table', 'signs', 'relief', 'sculpt', 'finish', 'mullions', 'finishExtra', 'photoGlaze']);

/** Bit set of the atlas maps a LOD samples. */
export function atlasMask(e: Pick<HeroEntry, 'photoGlaze'>, d: Pick<Decoded, 'header' | 'table'>) {
  for (const k in d.header) if (!KNOWN.has(k)) return 15;
  let m = 0;
  for (let s = 0; s < d.table.length; s += F) if (d.table[s + 3] < 199.5 && d.table[s + 15] > 0.5) m |= Math.round(d.table[s + 15]);
  if (e.photoGlaze && !e.photoGlaze.file && d.header.photoGlaze) m |= 1;
  return m;
}

export interface AtlasFit { maps: Atlas; /** 0 when every map stays */ bits: number }

/** The maps a coarse LOD needs. The shader variant stays the same; left-out maps take `standIn()`. */
export function fitAtlas(e: Pick<HeroEntry, 'atlas' | 'photoGlaze'>, d: Pick<Decoded, 'header' | 'table'> | undefined, lod: number, size: number): AtlasFit | null {
  const a = e.atlas;
  if (!a || !d || lod < 1 || !leanBuildings()) return null;
  const m = atlasMask(e, d), A = !!(m & 1) || !a.albedo, N = !!(m & 2) || !a.normal, O = !!(m & 12) || !a.orm;
  if (A && N && O) return null;
  countShed('gpu: unused atlas maps', (+!A + +!N + +!O) * size * size);
  return { maps: { ...a, albedo: A ? a.albedo : undefined, normal: N ? a.normal : undefined, orm: O ? a.orm : undefined }, bits: (+!A) | (+!N << 1) | (+!O << 2) };
}

let stand: THREE.Texture | null = null;
/** Stands in for a left-out map. Distinct from the runtime's blank texture, so the program stays the same. */
export function standIn(): THREE.Texture {
  if (!stand) { stand = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); stand.needsUpdate = true; }
  return stand;
}
