import * as THREE from 'three';
import type { MeshData } from '../../../world/roads/kit/mesh';
import type { TileBuild } from '../../../world/roads/kit/layer';
import { roadsMem } from './flags';

/**
 * One tile's share of a super-tile mesh. Once merged it points into the merged arrays, so the
 * tile keeps no second copy of them.
 */
export interface Source {
  position: Float32Array; uv: Float32Array; surf: Float32Array;
  normal: Int8Array;
  /** Exact colours, needed should a later neighbour push the merged mesh out of the 0..1 range. */
  exact: Float32Array;
  /** The same colours as bytes, or null when out of range. */
  color: Uint8Array | null;
  index: Uint16Array | Uint32Array;
  /** Added to every entry of `index`. */
  base: number;
  homed: boolean;
}

/** Other systems cut paint out of merged meshes, so paint keeps sources of its own. */
export const shareable = (ch: string) => !/^(markings|wear)/.test(ch);

export function packSource(m: MeshData): Source {
  const n = m.position.length / 3, normal = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) {
    normal[i * 4] = Math.round(m.normal[i * 3] * 127); normal[i * 4 + 1] = Math.round(m.normal[i * 3 + 1] * 127); normal[i * 4 + 2] = Math.round(m.normal[i * 3 + 2] * 127);
  }
  let color: Uint8Array | null = new Uint8Array(n * 4);
  for (let i = 0; i < n * 4; i++) {
    const c = m.color[i];
    if (c < 0 || c > 1) { color = null; break; }
    color[i] = Math.round(c * 255);
  }
  return { position: m.position, uv: m.uv, surf: m.surf, normal, exact: m.color, color, index: m.index, base: 0, homed: false };
}

/** Geometry equal to `toGeometry(mergeMeshes(list))` of the meshes `list` came from. Re-homes the sources into it. */
export function mergeSources(list: readonly Source[]): THREE.BufferGeometry {
  let nv = 0, ni = 0, narrow = true;
  for (const m of list) { nv += m.position.length / 3; ni += m.index.length; if (!m.color) narrow = false; }
  const position = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), surf = new Float32Array(nv * 2), normal = new Int8Array(nv * 4);
  const color = narrow ? new Uint8Array(nv * 4) : new Float32Array(nv * 4);
  const index = nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni);
  let v = 0, i = 0;
  for (const m of list) {
    const n = m.position.length / 3, k = m.index.length, e = v + n;
    position.set(m.position, v * 3); uv.set(m.uv, v * 2); surf.set(m.surf, v * 2); normal.set(m.normal, v * 4);
    color.set(narrow ? m.color! : m.exact, v * 4);
    for (let j = 0; j < k; j++) index[i + j] = m.index[j] + m.base + v;
    if (!m.homed) { m.homed = true; roadsMem.sharedBytes += n * (narrow ? 40 : 56) + k * 4; }
    m.position = position.subarray(v * 3, e * 3); m.uv = uv.subarray(v * 2, e * 2); m.surf = surf.subarray(v * 2, e * 2);
    m.normal = normal.subarray(v * 4, e * 4);
    if (narrow) m.color = (color as Uint8Array).subarray(v * 4, e * 4);
    else { m.exact = (color as Float32Array).subarray(v * 4, e * 4); if (m.color && m.color.buffer.byteLength !== m.color.byteLength) m.color = m.color.slice(); }
    m.index = index.subarray(i, i + k); m.base = -v;
    v = e; i += k;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(normal, 4), 3, 0, true));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(color, 4, narrow));
  g.setAttribute('surf', new THREE.BufferAttribute(surf, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

const EMPTY = new Float32Array(0);
/** Let go of vertex arrays a consumer converted and never reads again. */
export function dropConverted(m: MeshData) {
  roadsMem.freedBytes += m.normal.byteLength + m.color.byteLength;
  m.normal = EMPTY; m.color = EMPTY;
}

/** Forget what a tile handed over once. Views keep their own references to what they still need. */
export function dropHandedOver(b: TileBuild) {
  b.emitted = []; b.lights = [];
  if (b.planting) b.planting = undefined;
}
