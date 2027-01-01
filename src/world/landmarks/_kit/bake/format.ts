// On-disk layout of one baked LOD and the geometry fingerprint that guards it.
import * as THREE from 'three';

/** 1: rgb = sqrt(light), a = occlusion. 2: a = cbrt(light), g = occlusion, r and b = chromaticity. */
export const BAKE_VERSION = 2;
export const readableBake = (v: number) => v === 1 || v === 2;
export const bakePath = (folder: string, lod: number, tier?: string) => `${folder}/bake-lod${lod}${tier ? '-' + tier : ''}.bin`;
export const SCANS_PATH = '_scans/scans.ktx2';
/** Half-resolution scans for low and medium. */
export const SCANS_SMALL_PATH = '_scans/scans-512.ktx2';

export interface Span { offset: number; length: number }
export interface BakedMesh {
  name: string;
  vertices: number;
  /** uint16 pairs, one per output vertex; (0, 0) means unbaked. */
  uv: Span;
  /** uint32 source index of each duplicated vertex appended after the originals. */
  extra: Span;
  /** uint32 pairs [index slot, new vertex]. */
  patch: Span;
}
export interface BakeHeader {
  version: number;
  id: string;
  lod: number;
  hash: string;
  size: number;
  maxLight: number;
  meshes: BakedMesh[];
  ktx2: Span;
  info?: Record<string, number>;
}

/** Meshes that can carry a bake, in a stable order. */
export function bakeable(root: THREE.Object3D, part = ''): THREE.Mesh[] {
  return root.children.filter((o): o is THREE.Mesh => {
    const m = o as THREE.Mesh;
    return !!m.isMesh && !m.userData.lmDetail && (m.userData.lmPart ?? '') === part && !!(m.userData.lmStatic || (m.material as THREE.Material).userData.lmFixed) && !!m.geometry.index && !!m.geometry.attributes.lmInfo && !(m.material as THREE.Material).transparent;
  });
}

/** Fingerprint of positions and topology. Positions are rounded to 2 cm so float noise between engines is tolerated. */
export function geometryHash(meshes: THREE.Mesh[]): string {
  let h = 0x811c9dc5, g = 0x9e3779b9;
  const mix = (v: number) => { h = Math.imul(h ^ v, 0x01000193); g = Math.imul(g + v, 0x85ebca6b) ^ (g >>> 13); };
  for (const m of meshes) {
    const p = m.geometry.attributes.position.array as Float32Array, ix = m.geometry.index!.array;
    mix(p.length); mix(ix.length);
    for (let i = 0; i < p.length; i++) mix(Math.round(p[i] * 50));
    for (let i = 0; i < ix.length; i++) mix(ix[i]);
  }
  return (h >>> 0).toString(16).padStart(8, '0') + (g >>> 0).toString(16).padStart(8, '0');
}

const MAGIC = 0x4b424d4c;

/** Layout: 'LMBK', u32 json length, json, padding to 4, then gzip-compressed data. */
export function packBake(h: BakeHeader, gz: Uint8Array): Uint8Array {
  const json = new TextEncoder().encode(JSON.stringify(h)), start = (8 + json.length + 3) & ~3;
  const out = new Uint8Array(start + gz.length), dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true); dv.setUint32(4, json.length, true);
  out.set(json, 8); out.set(gz, start);
  return out;
}
export function readHeader(buf: ArrayBuffer): { header: BakeHeader; body: Uint8Array } | null {
  if (buf.byteLength < 12) return null;
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== MAGIC) return null;
  const n = dv.getUint32(4, true);
  try {
    return { header: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), body: new Uint8Array(buf, (8 + n + 3) & ~3) };
  } catch { return null; }
}
export async function gunzip(b: Uint8Array): Promise<ArrayBuffer> {
  const s = new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(s).arrayBuffer();
}

export function grow(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, extra: Uint32Array) {
  const il = (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute;
  const src = a.array as Float32Array, w = il ? (a as THREE.InterleavedBufferAttribute).data.stride : a.itemSize, n = a.count;
  const out = new (src.constructor as Float32ArrayConstructor)((n + extra.length) * w);
  out.set(src.subarray(0, n * w));
  for (let i = 0; i < extra.length; i++) for (let k = 0; k < w; k++) out[(n + i) * w + k] = src[extra[i] * w + k];
  return il ? new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(out, w), a.itemSize, (a as THREE.InterleavedBufferAttribute).offset, a.normalized)
    : new THREE.BufferAttribute(out, w, a.normalized);
}

/** Attach lightmap coordinates, duplicating vertices on chart seams. */
export function applyBake(g: THREE.BufferGeometry, m: BakedMesh, data: ArrayBuffer) {
  const extra = new Uint32Array(data, m.extra.offset, m.extra.length / 4);
  if (extra.length) {
    for (const k of Object.keys(g.attributes)) g.setAttribute(k, grow(g.attributes[k], extra));
    const patch = new Uint32Array(data, m.patch.offset, m.patch.length / 4), ix = g.index!.array as Uint32Array;
    for (let i = 0; i < patch.length; i += 2) ix[patch[i]] = patch[i + 1];
    g.index!.needsUpdate = true;
    g.dispose(); // drop GPU buffers of the old size
  }
  g.setAttribute('lmBake', new THREE.BufferAttribute(new Uint16Array(data, m.uv.offset, m.uv.length / 2), 2, true));
}
