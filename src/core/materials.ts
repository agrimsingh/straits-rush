import * as THREE from 'three';
import type { MaterialOpts, MaterialService } from './world-types';

const TABLE: Record<string, [number, number, number]> = {
  asphalt: [0x3a3b3d, 0.9, 0], concrete: [0x9a978f, 0.85, 0], pavement: [0x8a847a, 0.85, 0], grass: [0x4f6b34, 0.95, 0],
  soil: [0x6b5640, 1, 0], glass: [0x6f8fa6, 0.12, 0.8], brick: [0x8c4f3d, 0.9, 0], plaster: [0xd8d0c0, 0.8, 0],
  roof: [0x9a4a32, 0.8, 0], metal: [0xb8bcc0, 0.35, 1], steel: [0x8d9297, 0.4, 1], paint: [0xb02020, 0.3, 0.2],
  rubber: [0x1c1c1c, 0.8, 0], wood: [0x7a5535, 0.7, 0], foliage: [0x3d5f2a, 0.8, 0], bark: [0x5a4a3a, 0.95, 0],
  water: [0x2c5a60, 0.1, 0.3], fabric: [0x777777, 0.95, 0], marking: [0xe8e8e0, 0.6, 0], plastic: [0xcccccc, 0.45, 0],
};

/** Engine default; replaced by the materials system. */
export class DefaultMaterials implements MaterialService {
  private cache = new Map<string, THREE.Material>();
  private custom = new Map<string, (o: MaterialOpts) => THREE.Material>();
  register(name: string, f: (o: MaterialOpts) => THREE.Material) { this.custom.set(name, f); }
  list() { return [...Object.keys(TABLE), ...this.custom.keys()]; }
  get(name: string, o: MaterialOpts = {}): THREE.Material {
    const key = name + JSON.stringify(o);
    let m = this.cache.get(key);
    if (m) return m;
    const f = this.custom.get(name);
    if (f) m = f(o);
    else {
      const [c, r, mt] = TABLE[name] ?? TABLE[name.split(/[.:/_-]/)[0]] ?? [0x999999, 0.7, 0];
      m = new THREE.MeshStandardMaterial({
        color: o.color ?? c, roughness: o.roughness ?? r, metalness: o.metalness ?? mt,
        emissive: o.emissive ?? 0x000000, emissiveIntensity: o.emissiveIntensity ?? 1,
        vertexColors: !!o.vertexColors, side: o.side ?? THREE.FrontSide,
        transparent: o.transparent ?? (o.opacity !== undefined && o.opacity < 1), opacity: o.opacity ?? 1,
      });
    }
    m.name = name;
    m.userData.shared = true;
    this.cache.set(key, m);
    return m;
  }
}

/** Dispose geometry and non-shared materials below root. */
export function disposeObject(root: THREE.Object3D) {
  root.removeFromParent();
  root.traverse((o: any) => {
    if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) if (!m.userData?.shared) m.dispose();
    if (o.isInstancedMesh) o.dispose();
  });
}
