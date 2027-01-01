import * as THREE from 'three';
import { prewarm } from '../../../../perf/precompile';
import { DOOR, LANDMARK_ID, LIFT, OX, OZ } from './frame';

const f = (v: number) => v.toFixed(4);

/**
 * The landmark's glazing still crosses its walk-through vestibule. While the venue is loaded, the shell draws
 * with copies of its materials that discard what lies inside the vestibule. Cutting in the shader needs no CPU
 * vertex data, which landmarks may free in live play. The original materials return on release.
 */
export function cutGlsl(base: number) {
  // Between the side walls and lintels, above the floor and below the ceiling.
  return `{ vec3 fdQ = vLmWorld - vec3(${f(OX + DOOR.x)}, ${f(base - LIFT)}, ${f(OZ + DOOR.z)});
  float fdO = dot(fdQ.xz, vec2(${f(DOOR.nx)}, ${f(DOOR.nz)})), fdT = dot(fdQ.xz, vec2(${f(DOOR.nz)}, ${f(-DOOR.nx)}));
  if (abs(fdT) < 4.7 && fdO > -6.75 && fdO < 0.65 && fdQ.y > 0.26 && fdQ.y < 4.0) discard; }`;
}

export class Aperture {
  private lm: THREE.Object3D | undefined;
  private copies = new Map<THREE.Material, THREE.Material>();
  private swapped = new Map<THREE.Mesh, THREE.Material>();
  private pending = new Set<THREE.Mesh>();
  private gone = false;
  private cut: string;
  /** Dims the shell seen from inside after dark, where the garden lighting carries the view. */
  readonly dim = { value: 1 };
  constructor(base: number) { this.cut = cutGlsl(base); }

  private copy(m: THREE.Material) {
    let c = this.copies.get(m);
    if (c) return c;
    c = m.clone();
    c.defines = { ...(m as THREE.MeshStandardMaterial).defines };
    c.userData = { ...m.userData, owned: true, shared: false, srAdopted: true, pbr: 'own' };
    c.onBeforeCompile = (sh, r) => {
      m.onBeforeCompile.call(m, sh, r);
      if (!sh.fragmentShader.includes('varying vec3 vLmWorld;')) return;
      sh.uniforms.uFdDim = this.dim;
      sh.fragmentShader = 'uniform float uFdDim;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${this.cut}`).replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb *= uFdDim;');
    };
    c.customProgramCacheKey = () => m.customProgramCacheKey() + '|flower-dome-cut';
    this.copies.set(m, c);
    return c;
  }

  /** Adopt newly built shell meshes; resolves once their shaders are ready. */
  async sync(scene: THREE.Object3D) {
    if (this.gone) return;
    if (!this.lm?.parent) this.lm = scene.getObjectByName('landmark:' + LANDMARK_ID);
    for (const [mesh, m] of this.swapped) if (!mesh.parent?.parent) {
      this.swapped.delete(mesh);
      if (![...this.swapped.values()].includes(m)) { this.copies.get(m)?.dispose(); this.copies.delete(m); if (m.userData.owned) m.dispose(); }
    }
    const root = this.lm?.children.find((o) => o.name.endsWith(':lod0'));
    if (!root) return;
    const warm = new THREE.Group(), todo: [THREE.Mesh, THREE.Material, THREE.Material][] = [];
    for (const o of root.children) {
      const mesh = o as THREE.Mesh, m = mesh.material as THREE.Material;
      if (!mesh.isMesh || !o.name.startsWith('lm-') || o.userData.lmProxy || (o as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m) || !mesh.geometry.attributes.lmInfo) continue;
      const was = this.swapped.get(mesh);
      if (this.pending.has(mesh) || (was && this.copies.get(was) === m)) continue;
      const c = this.copy(m), s = new THREE.Mesh(mesh.geometry, c);
      s.receiveShadow = mesh.receiveShadow; s.castShadow = mesh.castShadow;
      warm.add(s); todo.push([mesh, m, c]); this.pending.add(mesh);
    }
    if (!todo.length) return;
    await prewarm(warm, { timeoutMs: 3000, shadows: false }).catch(() => undefined);
    for (const [mesh, m, c] of todo) {
      this.pending.delete(mesh);
      if (this.gone || mesh.material !== m) continue;
      mesh.material = c; this.swapped.set(mesh, m);
    }
  }

  restore() {
    this.gone = true;
    for (const [mesh, m] of this.swapped) if (mesh.material === this.copies.get(m)) mesh.material = m;
    this.swapped.clear();
    for (const c of this.copies.values()) c.dispose();
    this.copies.clear();
  }
}
