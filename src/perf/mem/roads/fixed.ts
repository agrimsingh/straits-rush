import type * as THREE from 'three';
import { canRelease, releaseCopy } from '../../../core/releaseCopy';
import { roadsMem } from './flags';

/** Uniforms of road materials whose textures are loaded once, live as long as the page and are never read back. */
const FIXED: Record<string, readonly string[]> = {
  'roads-uber': ['rdMacro'],
  'roads-ground': ['gDetail'],
  'roads-ground-hero': ['hAlbT', 'hDatT'],
  'roads-hero': ['hAlb', 'hSurf', 'hAtlas'],
  'road-wear': ['wDecals'],
  'road-furniture-kit': ['fkDetail', 'fkNormal'],
  'road-signs': ['fkDetail', 'fkNormal'],
};
/** Smaller textures are the stand-ins shown while the real ones load. */
const MIN_PX = 64;

interface Props { uniforms?: Record<string, THREE.IUniform>; __webglTexture?: unknown }

/** Drops the CPU copies of fixed road textures once they are on the GPU. */
export class FixedTextures {
  private next = 0;
  constructor(private renderer: THREE.WebGLRenderer, private root: THREE.Object3D) {}

  /** Call every frame; looks once a second. */
  tick(now = performance.now()) {
    if (now < this.next || !canRelease()) return;
    this.next = now + 1000;
    const seen = new Set<THREE.Material>(), props = this.renderer.properties;
    this.root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (!m || Array.isArray(m) || seen.has(m)) return;
      seen.add(m);
      const keys = FIXED[m.name];
      if (!keys || !props.has(m)) return;
      const u = (props.get(m) as Props).uniforms ?? (m as THREE.ShaderMaterial).uniforms;
      if (!u) return;
      for (const k of keys) {
        const t = u[k]?.value as THREE.Texture | undefined;
        // Ask for the GPU copy first: loaders take any read of `dataReady` for an upload.
        if (!t?.isTexture || !props.has(t) || !(props.get(t) as Props).__webglTexture) continue;
        if (!t.source.dataReady || !((t.image as { width?: number } | null)?.width! >= MIN_PX)) continue;
        roadsMem.freedBytes += releaseCopy(t, 'roads');
      }
    });
  }
}
