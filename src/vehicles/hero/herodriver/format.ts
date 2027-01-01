/** Single-file container written by tools/vehicles/hero/herodriver/meshopt.mjs. */
import * as THREE from 'three';
import { MeshoptDecoder } from 'meshoptimizer';
import type { BoneName, V3 } from '../../core/fit';
import type { ExtraBone } from '../../core/rig';
import type { BoneOptions } from '../../rig/secondary';

interface Span { o: number; n: number }
export interface DriverHeader {
  id: string;
  overrides: Partial<Record<BoneName, V3>>;
  bones: ExtraBone[];
  boneOpts: Record<string, BoneOptions>;
  iridescence: number;
  matte: boolean;
  /** Repeats of the detail grain across the atlas. */
  detail: number;
  streams: Record<string, number>;
  /** hero, medium, lod1, lod2 */
  lods: { name: string; count: number; indices: number; wide: boolean; streams: Record<string, Span>; idx: Span }[];
  images: Span[];
}
export interface DriverFile { header: DriverHeader; buf: ArrayBuffer; base: number }

export function parseDriver(buf: ArrayBuffer): DriverFile | null {
  if (buf.byteLength < 8) return null;
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x56524448) return null;
  const hl = dv.getUint32(4, true);
  return { header: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))), buf, base: 8 + hl };
}

export const span = (f: DriverFile, s: Span) => new Uint8Array(f.buf, f.base + s.o, s.n);

export async function decodeLod(f: DriverFile, i: number): Promise<THREE.BufferGeometry> {
  await MeshoptDecoder.ready;
  const l = f.header.lods[i];
  const dec = (k: string) => {
    const size = f.header.streams[k], out = new Uint8Array(l.count * size);
    MeshoptDecoder.decodeVertexBuffer(out, l.count, size, span(f, l.streams[k]));
    return out;
  };
  const q = new Int16Array(dec('pos').buffer), qn = new Int8Array(dec('nor').buffer);
  const pos = new Float32Array(l.count * 3), nor = new Float32Array(l.count * 3);
  for (let v = 0; v < l.count; v++) for (let c = 0; c < 3; c++) { pos[v * 3 + c] = (q[v * 4 + c] / 32767) * 2; nor[v * 3 + c] = qn[v * 4 + c] / 127; }
  const idx = l.wide ? new Uint32Array(l.indices) : new Uint16Array(l.indices);
  MeshoptDecoder.decodeIndexBuffer(new Uint8Array(idx.buffer), l.indices, l.wide ? 4 : 2, span(f, l.idx));
  const g = new THREE.BufferGeometry();
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('tangent', new THREE.BufferAttribute(new Int8Array(dec('tan').buffer), 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(dec('uv').buffer), 2, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(dec('si'), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(dec('sw'), 4, true));
  g.setAttribute('surf', new THREE.BufferAttribute(dec('cls'), 4, true));
  g.computeBoundingSphere();
  g.userData.shared = true;
  return g;
}
