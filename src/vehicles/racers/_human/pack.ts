/** Geometry layout and the single-file baked container. */
import * as THREE from 'three';
import type { ExtraBone } from '../../core/rig';
import type { BoneOptions } from '../../rig/secondary';
import type { MeshData } from './gen/mesh';
import type { HumanSpec } from './spec';

export type BoneOpts = Record<string, BoneOptions>;
export interface PackedMesh { count: number; pos: Int16Array; nor: Int8Array; uv: Uint16Array; si: Uint8Array; sw: Uint8Array; cls: Uint8Array; idx: Uint16Array }

/** Positions span +-SCALE metres. */
const SCALE = 2;
export function quantize(m: MeshData): PackedMesh {
  const n = m.pos.length / 3, pos = new Int16Array(n * 3), nor = new Int8Array(n * 4), uv = new Uint16Array(n * 2), cls = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) { pos[i * 3 + k] = Math.round((m.pos[i * 3 + k] / SCALE) * 32767); nor[i * 4 + k] = Math.round(m.nor[i * 3 + k] * 127); }
    uv[i * 2] = Math.round(m.uv[i * 2] * 65535); uv[i * 2 + 1] = Math.round(m.uv[i * 2 + 1] * 65535);
    // coat+iridescence, sheen+weave, visor, occlusion
    const c = m.cls;
    cls[i * 4] = c[i * 4]; cls[i * 4 + 1] = Math.round((c[i * 4 + 1] + c[i * 4 + 2]) / 2); cls[i * 4 + 2] = c[i * 4 + 3]; cls[i * 4 + 3] = m.ao[i];
  }
  return { count: n, pos, nor, uv, si: m.si, sw: m.sw, cls, idx: m.idx };
}

export function toGeometry(q: PackedMesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(q.count * 3);
  for (let i = 0; i < pos.length; i++) pos[i] = (q.pos[i] / 32767) * SCALE;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(q.nor, 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(q.uv, 2, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(q.si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(q.sw, 4, true));
  g.setAttribute('surf', new THREE.BufferAttribute(q.cls, 4, true));
  g.setIndex(new THREE.BufferAttribute(q.idx, 1));
  g.computeBoundingSphere();
  g.userData.shared = true;
  return g;
}

const KEYS = ['pos', 'nor', 'uv', 'si', 'sw', 'cls', 'idx'] as const;
const TYPES = { pos: Int16Array, nor: Int8Array, uv: Uint16Array, si: Uint8Array, sw: Uint8Array, cls: Uint8Array, idx: Uint16Array };
interface Span { o: number; n: number }
interface Header { hash: string; bones: ExtraBone[]; boneOpts: BoneOpts; lods: ({ count: number } & Record<(typeof KEYS)[number], Span>)[]; images: Span[] }
export const VERSION = 3;

export const assetPath = (id: string) => `vehicles/racers/${id}/model.bin`;
export function specHash(spec: HumanSpec) {
  const s = VERSION + JSON.stringify(spec);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16);
}

/** Layout: 'HUMN', header length, JSON header, then 4-aligned blobs. */
export function encodePack(hash: string, bones: ExtraBone[], boneOpts: BoneOpts, lods: PackedMesh[], images: Uint8Array[]): Uint8Array {
  const blobs: Uint8Array[] = [];
  let off = 0;
  const add = (a: ArrayBufferView): Span => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); blobs.push(b); const s = { o: off, n: b.byteLength }; off += (b.byteLength + 3) & ~3; return s; };
  const head: Header = { hash, bones, boneOpts, lods: lods.map((l) => ({ count: l.count, ...Object.fromEntries(KEYS.map((k) => [k, add(l[k])])) }) as Header['lods'][0]), images: images.map(add) };
  const js = new TextEncoder().encode(JSON.stringify(head)), hl = (js.byteLength + 3) & ~3;
  const out = new Uint8Array(8 + hl + off).fill(32, 8, 8 + hl);
  new DataView(out.buffer).setUint32(0, 0x4e4d5548, true); new DataView(out.buffer).setUint32(4, hl, true);
  out.set(js, 8);
  let o = 8 + hl;
  for (const b of blobs) { out.set(b, o); o += (b.byteLength + 3) & ~3; }
  return out;
}

export function decodePack(buf: ArrayBuffer) {
  const dv = new DataView(buf);
  if (buf.byteLength < 8 || dv.getUint32(0, true) !== 0x4e4d5548) return null;
  const hl = dv.getUint32(4, true), base = 8 + hl;
  const h: Header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl)));
  const lods = h.lods.map((l) => ({ count: l.count, ...Object.fromEntries(KEYS.map((k) => { const T = TYPES[k]; return [k, new T(buf, base + l[k].o, l[k].n / T.BYTES_PER_ELEMENT)]; })) }) as unknown as PackedMesh);
  return { hash: h.hash, bones: h.bones, boneOpts: h.boneOpts, lods, images: h.images.map((s) => new Uint8Array(buf, base + s.o, s.n)) };
}
