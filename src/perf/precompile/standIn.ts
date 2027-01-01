/** Draw proxies for objects that exist but hold nothing yet (pools, batched effects, lights filled later). */
import * as THREE from 'three';
import type { Drawable } from './variants';

/** Whether drawing `o` as it is would rasterise nothing. */
export function isEmpty(o: Drawable): boolean {
  const g = o.geometry as THREE.InstancedBufferGeometry;
  if (o.isSprite || o.isBatchedMesh || o.isSkinnedMesh || g.morphAttributes.position) return false;
  if (o.isInstancedMesh) {
    const im = o as unknown as THREE.InstancedMesh;
    if (im.instanceMatrix.count === 0) return false;
    if (im.count === 0) return true;
  }
  if (g.isInstancedBufferGeometry && g.instanceCount === 0) return true;
  // Without positions a shader may be generating vertices itself.
  if (!g.attributes.position) return false;
  const n = g.index ? g.index.count : g.attributes.position.count;
  return n - g.drawRange.start <= 0 || g.drawRange.count <= 0;
}

function proxyAttr(a: THREE.BufferAttribute, tri?: Float32Array) {
  const Ctor = ArrayBuffer.isView(a.array) ? (a.array.constructor as Float32ArrayConstructor) : Float32Array;
  const instanced = !!(a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute, count = instanced ? 1 : 3;
  const arr = new Ctor(count * a.itemSize);
  if (tri && arr instanceof Float32Array && a.itemSize >= 3) for (let i = 0; i < count; i++) arr.set(tri.subarray(i * 3, i * 3 + 3), i * a.itemSize);
  const out = instanced ? new THREE.InstancedBufferAttribute(arr, a.itemSize, a.normalized) : new THREE.BufferAttribute(arr, a.itemSize, a.normalized);
  if (a.gpuType) out.gpuType = a.gpuType;
  return out;
}

/**
 * Lend `o` one primitive with the same attribute layout, placed just ahead of the camera, so the scratch
 * draw really builds the pipeline. The returned function puts the original geometry back untouched.
 */
export function lendStandIn(o: Drawable, cam: THREE.Camera): () => void {
  const g = o.geometry as THREE.InstancedBufferGeometry;
  const s = (g.isInstancedBufferGeometry ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry()) as THREE.InstancedBufferGeometry;
  if (s.isInstancedBufferGeometry) s.instanceCount = 1;

  const local = new THREE.Matrix4().copy(o.matrixWorld);
  let undo = () => {};
  if (o.isInstancedMesh) {
    const im = o as unknown as THREE.InstancedMesh, prev = im.count, M = new THREE.Matrix4();
    im.getMatrixAt(0, M);
    if (M.determinant() !== 0) local.multiply(M);
    im.count = 1;
    undo = () => { im.count = prev; };
  }
  const near = Math.max(((cam as THREE.PerspectiveCamera).near ?? 0.1) * 4, 1);
  const toLocal = local.invert().multiply(cam.matrixWorld), v = new THREE.Vector3(), tri = new Float32Array(9);
  [[-0.5, -0.5], [0.5, -0.5], [0, 0.5]].forEach(([x, y], i) => v.set(x * near, y * near, -near).applyMatrix4(toLocal).toArray(tri, i * 3));

  for (const k in g.attributes) s.setAttribute(k, proxyAttr(g.attributes[k] as THREE.BufferAttribute, k === 'position' ? tri : undefined));
  if (g.index) s.setIndex([0, 1, 2]);
  o.geometry = s;
  return () => { o.geometry = g; undo(); s.dispose(); };
}
