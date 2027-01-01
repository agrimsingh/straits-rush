// Draws a lighter copy of a hero's LOD0 while the planar water reflection is rendered.
import * as THREE from 'three';

/** Whether the planar water reflection is being drawn. */
export const mirrored = (r: THREE.WebGLRenderer) => r.getRenderTarget()?.texture.name === 'water-reflection';

/** Triangles smaller than this (m²) are left out of reflections, which render at a third of the screen size. */
export const MIRROR_AREA = 0.1;

/** Indices of the triangles of at least `min` square metres, in their original order. */
export function trimIndices(pos: ArrayLike<number>, idx: ArrayLike<number>, min = MIRROR_AREA) {
  const out = new Uint32Array(idx.length), lim = 4 * min * min; let n = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    if (x * x + y * y + z * z < lim) continue;
    out[n++] = idx[i]; out[n++] = idx[i + 1]; out[n++] = idx[i + 2];
  }
  return out.slice(0, n);
}

export interface MirrorGeo { geo: THREE.BufferGeometry; dispose(): void }

/** Geometry sharing `src`'s vertices without its smallest triangles, or null when too few would go. */
export function mirrorGeometry(src: THREE.BufferGeometry): MirrorGeo | null {
  const p = src.attributes.position as THREE.BufferAttribute | undefined, ia = src.index;
  if (!p || !ia || p.itemSize !== 3 || !p.isBufferAttribute) return null;
  const idx = trimIndices(p.array, ia.array);
  if (!idx.length || idx.length > ia.count * 0.8) return null;
  const geo = new THREE.BufferGeometry();
  for (const k in src.attributes) geo.setAttribute(k, src.attributes[k]);
  geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.boundingBox = src.boundingBox; geo.boundingSphere = src.boundingSphere;
  // the vertex buffers belong to `src`
  return { geo, dispose: () => { for (const k of Object.keys(geo.attributes)) geo.deleteAttribute(k); geo.dispose(); } };
}

const restore = (_r: THREE.WebGLRenderer, _s: THREE.Scene, _c: THREE.Camera, g: THREE.BufferGeometry) => g.setDrawRange(0, Infinity);

/** A mesh that draws `geo` with `near`'s material in reflections only, and hides `near` there until `unmirror`. */
export function mirrorProxy(near: THREE.Mesh, geo: THREE.BufferGeometry, at: THREE.Vector3, renderer?: THREE.WebGLRenderer | null) {
  const r = new THREE.Mesh(geo, near.material);
  r.name = 'hero-mirror'; r.position.copy(at); r.updateMatrix(); r.matrixAutoUpdate = false;
  // matching these keeps the same lighting and shader program as the main view
  r.receiveShadow = near.receiveShadow; r.renderOrder = near.renderOrder; r.layers.mask = near.layers.mask;
  r.userData.bake = { exclude: true }; r.userData.probe = false; r.userData.noMerge = true;
  if (renderer) r.intersectsFrustum = (f) => mirrored(renderer) && THREE.Mesh.prototype.intersectsFrustum.call(r, f);
  r.onBeforeRender = (rr, _s, _c, g) => g.setDrawRange(0, mirrored(rr) ? Infinity : 0); r.onAfterRender = restore;
  near.onBeforeRender = (rr, _s, _c, g) => g.setDrawRange(0, mirrored(rr) ? 0 : Infinity); near.onAfterRender = restore;
  return r;
}

export function unmirror(near: THREE.Object3D) {
  near.onBeforeRender = THREE.Object3D.prototype.onBeforeRender; near.onAfterRender = THREE.Object3D.prototype.onAfterRender;
}
