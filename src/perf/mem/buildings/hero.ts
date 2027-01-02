// CPU and GPU copies held by hero buildings.
import type * as THREE from 'three';
import type { Decoded } from '../../../world/buildings/hero/decode';
import { countShed, emptyLike, leanBuildings, shedAttribute, shedBuildings, shedTexture } from './shed';

const solo = new WeakMap<THREE.Group, THREE.Texture[]>();
const FIELD = { hUv: 'uv', hLight: 'light', hMisc: 'misc', hFace: 'faces' } as const;

const own = (U: Record<string, THREE.IUniform>) => {
  const out = [U.hTable.value as THREE.Texture];
  if ((U.hBld.value as THREE.Vector4).z > 0.5) out.push(U.hRelief.value as THREE.Texture);
  return out;
};

/**
 * After a hero LOD is assembled. `merges`: its arrays feed merged batches later.
 * `keepsRelief`: reflection probes may upload its relief map again.
 */
export function shedHero(d: Decoded, group: THREE.Group, U: Record<string, THREE.IUniform>, merges: boolean, keepsRelief: boolean) {
  if (!leanBuildings()) return;
  // The encoded relief is a view into the whole inflated file.
  if (d.relief) { countShed('hero files', d.relief.buffer.byteLength); d.relief = null; }
  const tex = own(U);
  if (merges) { solo.set(group, tex); return; }
  if (!shedBuildings()) return;
  countShed('hero tables', d.table.byteLength); d.table = emptyLike(d.table);
  const g = (group.children[0] as THREE.Mesh | undefined)?.geometry;
  if (g) for (const n in FIELD) {
    const f = FIELD[n as keyof typeof FIELD], D = d as unknown as Record<string, THREE.TypedArray>;
    shedAttribute(g.attributes[n] as THREE.BufferAttribute | undefined, 'hero vertices', () => { D[f] = emptyLike(D[f]); });
  }
  shedTexture(tex[0], 'hero tables');
  if (tex[1] && !keepsRelief) shedTexture(tex[1], 'hero relief');
}

/** A LOD joined a merged batch: free what it uploaded while it drew alone. Its arrays stay for a later return. */
export function parkSolo(m: { group: THREE.Group }) {
  const tex = solo.get(m.group); if (!tex) return;
  for (const c of m.group.children as THREE.Mesh[]) c.geometry?.dispose();
  for (const t of tex) t.dispose();
}
