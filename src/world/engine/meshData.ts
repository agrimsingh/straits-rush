import * as THREE from 'three';
import type { MaterialService, MeshData } from '../../core/world-types';
import { computeBounds, computeNormals, meshArrays } from './stream/prep';

export { computeBounds, mergeMeshData } from './stream/prep';

export function meshDataBytes(m: MeshData) {
  let n = 0;
  for (const a of meshArrays(m)) n += a.byteLength;
  // Without normals the engine generates them.
  if (!m.normals) n += m.positions.byteLength;
  return n;
}

export function meshTriangles(m: MeshData) {
  return Math.floor((m.indices?.length ?? m.positions.length / 3) / 3) * (m.instances ? m.instances.length / 16 : 1);
}

/** Per-mesh streaming metadata kept off `userData` so it is never serialized. */
export const cullInfo = new WeakMap<THREE.Object3D, { box: THREE.Box3; sphere: THREE.Sphere; maxDistance?: number }>();

export function meshFromData(m: MeshData, materials: MaterialService): THREE.Mesh | null {
  if (!m.positions.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(m.normals ?? computeNormals(m.positions, m.indices), 3));
  if (m.uvs) geo.setAttribute('uv', new THREE.BufferAttribute(m.uvs, 2));
  if (m.colors) geo.setAttribute('color', new THREE.BufferAttribute(m.colors, m.colors.length / (m.positions.length / 3)));
  if (m.attributes) for (const [k, a] of Object.entries(m.attributes)) geo.setAttribute(k, new THREE.BufferAttribute(a.data, a.itemSize, a.normalized));
  if (m.indices) geo.setIndex(new THREE.BufferAttribute(m.indices, 1));
  if (!m.bounds || !m.box) computeBounds(m);
  const b = m.bounds!, x = m.box!;
  const sphere = new THREE.Sphere(new THREE.Vector3(b[0], b[1], b[2]), b[3]);
  const box = new THREE.Box3(new THREE.Vector3(x[0], x[1], x[2]), new THREE.Vector3(x[3], x[4], x[5]));
  const mat = materials.get(m.material, { ...(m.colors ? { vertexColors: true } : {}), ...(m.instances ? { instanced: true } : {}), ...m.materialOpts });
  let mesh: THREE.Mesh;
  if (m.instances) {
    geo.computeBoundingSphere();
    const im = new THREE.InstancedMesh(geo, mat, m.instances.length / 16);
    im.instanceMatrix = new THREE.InstancedBufferAttribute(m.instances, 16);
    if (m.instanceColors) im.instanceColor = new THREE.InstancedBufferAttribute(m.instanceColors, 3);
    im.boundingSphere = sphere.clone();
    im.boundingBox = box.clone();
    mesh = im;
  } else {
    geo.boundingSphere = sphere.clone();
    mesh = new THREE.Mesh(geo, mat);
  }
  mesh.castShadow = m.castShadow ?? true;
  mesh.receiveShadow = m.receiveShadow ?? true;
  mesh.matrixAutoUpdate = false;
  cullInfo.set(mesh, { box, sphere, maxDistance: m.maxDistance });
  return mesh;
}

export function meshesFromData(list: MeshData[], materials: MaterialService): THREE.Group {
  const g = new THREE.Group();
  for (const m of list) { const mesh = meshFromData(m, materials); if (mesh) g.add(mesh); }
  return g;
}

/** Approximate geometry bytes under `root`, excluding shared assets. */
export function objectBytes(root: THREE.Object3D): number {
  let n = 0;
  const seen = new Set<object>();
  root.traverse((o: any) => {
    const g: THREE.BufferGeometry | undefined = o.geometry;
    if (o.isInstancedMesh) n += o.instanceMatrix.array.byteLength + (o.instanceColor?.array.byteLength ?? 0);
    if (!g || g.userData?.shared || seen.has(g)) return;
    seen.add(g);
    for (const k in g.attributes) {
      const a: any = g.attributes[k], d = a.isInterleavedBufferAttribute ? a.data : a;
      if (!seen.has(d)) { seen.add(d); n += d.array?.byteLength ?? 0; }
    }
    n += g.index?.array?.byteLength ?? 0;
  });
  return n;
}

const SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'lightMap', 'bumpMap', 'displacementMap', 'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'specularMap', 'specularColorMap', 'sheenColorMap', 'transmissionMap', 'thicknessMap'];

/**
 * Approximate GPU bytes of textures held by materials that `root` owns. Shared materials and textures are excluded.
 * With `claim`, a texture source already claimed elsewhere is skipped and new ones are recorded in `claimed`.
 */
export function objectTextureBytes(root: THREE.Object3D, includeShared = false, claim?: { taken: WeakSet<object>; claimed: object[] }): number {
  let n = 0;
  const seen = new Set<object>();
  const add = (t: any) => {
    if (!t?.isTexture || t.isRenderTargetTexture || seen.has(t.source) || (!includeShared && t.userData?.shared)) return;
    seen.add(t.source);
    if (claim) { if (claim.taken.has(t.source)) return; claim.taken.add(t.source); claim.claimed.push(t.source); }
    const mips = t.mipmaps, img = Array.isArray(t.image) ? t.image[0] : t.image;
    if (mips?.length && mips[0]?.data) { for (const m of mips) n += m.data?.byteLength ?? 0; return; }
    if (!img) return;
    const faces = Array.isArray(t.image) ? t.image.length : 1;
    n += (img.data?.byteLength ?? (img.width ?? 0) * (img.height ?? 0) * 4) * faces * (t.generateMipmaps ? 4 / 3 : 1);
  };
  root.traverse((o: any) => {
    const ms = o.material;
    if (!ms) return;
    for (const m of Array.isArray(ms) ? ms : [ms]) {
      if (seen.has(m) || (!includeShared && m.userData?.shared)) continue;
      seen.add(m);
      for (const k of SLOTS) if (m[k]) add(m[k]);
      if (m.uniforms) for (const k in m.uniforms) add(m.uniforms[k]?.value);
    }
  });
  return n;
}
