import * as THREE from 'three';

/**
 * Extensions whose plain meshes are drawn as a single instance when the same material is also instanced
 * in that level, so both use one program. Instance 0 adds nothing to `vLmInfo.z` and moves nothing.
 */
export const ONE_INSTANCE: ReadonlySet<string> = new Set(['landmark-singapore-flyer-look']);

/** Replace plain meshes that share a material with an instanced one by single-instance copies. Returns how many. */
export function joinInstanced(root: THREE.Object3D, names: ReadonlySet<string> = ONE_INSTANCE): number {
  const instanced = new Set<THREE.Material>(), plain: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.InstancedMesh, mat = m.material as THREE.Material;
    if (!m.isMesh || !mat || Array.isArray(mat) || !names.has(mat.name) || mat.userData.owned) return;
    if (m.isInstancedMesh) { if (!m.instanceColor) instanced.add(mat); } else plain.push(m);
  });
  let n = 0;
  for (const m of plain) {
    const mat = m.material as THREE.Material, parent = m.parent, g = m.geometry;
    if (!instanced.has(mat) || !parent || m.children.length || m.customDepthMaterial || m.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) continue;
    const one = new THREE.InstancedMesh(g, mat, 1);
    THREE.Object3D.prototype.copy.call(one, m, false);
    one.setMatrixAt(0, new THREE.Matrix4());
    if (!g.boundingSphere) g.computeBoundingSphere();
    if (!g.boundingBox) g.computeBoundingBox();
    one.boundingSphere = g.boundingSphere!.clone(); one.boundingBox = g.boundingBox!.clone();
    const at = parent.children.indexOf(m);
    parent.remove(m); parent.add(one);
    parent.children.splice(parent.children.indexOf(one), 1); parent.children.splice(at, 0, one);
    n++;
  }
  return n;
}

/**
 * Extensions whose plain meshes may use the baked variant with scans and bake switched off. Render's surface
 * decorator must leave them alone (pbrRoleOf in render/materials/pbr/hosts.ts) and they must not read bake inputs.
 */
export const NEUTRAL_BAKE = /^landmark-supertrees-/;
const undecorated = (name: string) => NEUTRAL_BAKE.test(name);

/** Give plain meshes of such an extension a neutral copy of the baked variant its siblings use. */
export function joinBaked(root: THREE.Object3D, neutral: (base: THREE.Material) => THREE.Material | null): number {
  const baked = new Set<string>(), plain: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh, mat = m.material as THREE.Material;
    if (!m.isMesh || !mat || Array.isArray(mat) || mat.transparent || m.userData.lmProxy || !undecorated(mat.name)) return;
    if (mat.userData.owned) { if (mat.customProgramCacheKey().includes(':baked')) baked.add(mat.name); } else if (mat.userData.uber) plain.push(m);
  });
  const made = new Map<THREE.Material, THREE.Material | null>();
  let n = 0;
  for (const m of plain) {
    const base = m.material as THREE.Material;
    if (!baked.has(base.name)) continue;
    if (!made.has(base)) made.set(base, neutral(base));
    const v = made.get(base);
    if (v) { m.material = v; n++; }
  }
  return n;
}
