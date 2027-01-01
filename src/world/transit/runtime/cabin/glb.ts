/** Minimal reader for the cabin's meshopt-compressed glb. Keeps custom attributes as stored. */
import * as THREE from 'three';
import { MeshoptDecoder } from 'meshoptimizer';

type Arr = Float32Array | Uint32Array | Uint16Array | Int16Array | Uint8Array | Int8Array;
const TYPES: Record<number, new (b: ArrayBufferLike, o: number, n: number) => Arr> = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const COUNT: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const NAMES: Record<string, string> = { POSITION: 'position', NORMAL: 'normal', TEXCOORD_0: 'aLm', TEXCOORD_1: 'aUv', _INFO: 'aInfo', _LIGHT: 'aLit' };

interface View { byteOffset?: number; byteLength: number; byteStride?: number; extensions?: { EXT_meshopt_compression?: { byteOffset?: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string } } }
interface Acc { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean }
interface Gltf<T> { bufferViews: View[]; accessors: Acc[]; meshes: { name: string; primitives: { attributes: Record<string, number>; indices: number }[] }[]; extras: T }

export async function readCabinGlb<T>(buf: ArrayBuffer): Promise<{ meshes: Record<string, THREE.BufferGeometry>; extras: T; bytes: number }> {
  const dv = new DataView(buf);
  if (buf.byteLength < 28 || dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a glb');
  const jl = dv.getUint32(12, true);
  const j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))) as Gltf<T>;
  const bin = new Uint8Array(buf, 28 + jl, dv.getUint32(20 + jl, true));
  await MeshoptDecoder.ready;
  let bytes = 0;
  const view = (v: View) => {
    const e = v.extensions?.EXT_meshopt_compression;
    if (!e) return bin.slice(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
    const out = new Uint8Array(e.count * e.byteStride);
    MeshoptDecoder.decodeGltfBuffer(out, e.count, e.byteStride, bin.subarray(e.byteOffset ?? 0, (e.byteOffset ?? 0) + e.byteLength), e.mode, e.filter);
    return out;
  };
  const attr = (i: number) => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], T = TYPES[a.componentType], n = COUNT[a.type];
    if (!T || !n) throw new Error('unsupported accessor');
    const data = view(v), size = (T as unknown as { BYTES_PER_ELEMENT: number }).BYTES_PER_ELEMENT, stride = (v.byteStride ?? n * size) / size;
    bytes += data.byteLength;
    const off = a.byteOffset ?? 0;
    if (stride === n) return new THREE.BufferAttribute(new T(data.buffer, off, a.count * n), n, !!a.normalized);
    return new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new T(data.buffer, 0, data.byteLength / size), stride), n, off / size, !!a.normalized);
  };
  const meshes: Record<string, THREE.BufferGeometry> = {};
  for (const m of j.meshes) {
    const p = m.primitives[0], g = new THREE.BufferGeometry();
    for (const [k, i] of Object.entries(p.attributes)) if (NAMES[k]) g.setAttribute(NAMES[k], attr(i));
    g.setIndex(attr(p.indices) as THREE.BufferAttribute);
    g.computeBoundingSphere(); g.computeBoundingBox();
    meshes[m.name] = g;
  }
  return { meshes, extras: j.extras, bytes };
}
