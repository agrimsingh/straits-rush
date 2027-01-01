import * as THREE from 'three';
import { decorateMaterial } from './shared/hooks';
import { DefaultMaterials } from '../../core/materials';
import type { MaterialOpts, MaterialService } from '../../core/world-types';

export interface MaterialsModule {
  getMaterial(id: string, opts?: Record<string, unknown>): THREE.MeshStandardMaterial;
  listMaterials?(): { id: string }[];
  getEmissive?(color: THREE.ColorRepresentation, opts?: Record<string, unknown>): THREE.Material;
  applyRenderHooks?(m: THREE.MeshStandardMaterial, opts?: Record<string, unknown>): THREE.Material;
  whenSettled?(): Promise<void>;
  preloadMaterials?(ids?: string[]): Promise<void>;
}

/** Exposes the material library through the engine's MaterialService. */
export class LibraryMaterials implements MaterialService {
  private fallback = new DefaultMaterials();
  private custom = new Map<string, (o: MaterialOpts) => THREE.Material>();
  private cache = new Map<string, THREE.Material>();
  constructor(private lib: MaterialsModule) {}

  register(name: string, f: (o: MaterialOpts) => THREE.Material) {
    this.custom.set(name, f);
    for (const k of [...this.cache.keys()]) if (k.startsWith(name + '{')) this.cache.delete(k);
  }

  list() { return [...(this.lib.listMaterials?.() ?? []).map((m) => m.id), ...this.custom.keys()]; }

  get(name: string, o: MaterialOpts = {}): THREE.Material {
    const key = name + JSON.stringify(o);
    const hit = this.cache.get(key);
    if (hit) return hit;
    let m: THREE.Material;
    const f = this.custom.get(name);
    if (f) m = f(o);
    else if (name === 'water' || name.startsWith('water-')) m = this.fallback.get('water', o);
    else if (name === 'emissive' && this.lib.getEmissive) {
      const { color, emissive, emissiveIntensity, ...rest } = o;
      m = this.lib.getEmissive(emissive ?? color ?? 0xffffff, { ...rest, intensity: emissiveIntensity ?? rest.intensity });
    } else {
      const { scale, ...rest } = o;
      m = this.lib.getMaterial(name, scale === undefined ? rest : { ...rest, tileSize: scale });
    }
    if (!m.name) m.name = name;
    if (!o.unique) {
      m.userData.shared = true;
      this.cache.set(key, m);
    }
    return m;
  }

  extend(m: THREE.Material, o: MaterialOpts = {}): THREE.Material {
    const std = m as THREE.MeshStandardMaterial;
    if (!std.isMeshStandardMaterial || !this.lib.applyRenderHooks) return m;
    const { wettable, role, ...rest } = o;
    const out = this.lib.applyRenderHooks(std, wettable === undefined ? rest : { wetness: wettable, ...rest }) ?? m;
    if (typeof role === 'string') decorateMaterial(out, role);
    return out;
  }

  adopt(root: THREE.Object3D) {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (m && !m.userData.srAdopted) { m.userData.srAdopted = true; this.extend(m); }
      }
    });
  }
}
