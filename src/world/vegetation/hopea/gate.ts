/** What has to be read from the stretch before the traced daylight replaces its materials. */
import type * as THREE from 'three';

export const TRACK = 'skyline-glide';
export const RUN = 'baked:bayfront';

export interface Sources { leaf: THREE.ShaderMaterial; bark: THREE.ShaderMaterial; cast: THREE.MeshBasicMaterial | null; solid: THREE.MeshBasicMaterial | null }

/** The stretch's own foliage materials, or null when they are missing or already replaced. */
export function sources(scene: THREE.Object3D): Sources | null {
  const foliage = scene.getObjectByName(RUN)?.getObjectByName('baked-foliage');
  if (!foliage) return null;
  const s: Partial<Sources> = { cast: null, solid: null };
  foliage.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.ShaderMaterial;
    if (m.name === 'foliage-leaves' && mat.name === 'foliage-leaf') s.leaf ??= mat;
    else if (m.name === 'foliage-bark' && mat.name === 'foliage-bark') s.bark ??= mat;
    else if (m.name === 'foliage-caster') { const c = m.material as THREE.MeshBasicMaterial; if (c.alphaTest) s.cast = c; else s.solid = c; }
  });
  return s.leaf && s.bark ? (s as Sources) : null;
}
