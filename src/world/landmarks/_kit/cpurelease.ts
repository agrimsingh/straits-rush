// Drops the CPU copy of static vertex data once the GPU holds it.
import * as THREE from 'three';

export const releaseStats = { freedBytes: 0, liveBytes: 0, meshes: 0 };

const empties = new Map<unknown, THREE.TypedArray>();
const empty = (a: THREE.TypedArray) => {
  let e = empties.get(a.constructor);
  // An empty array of the same type keeps `count` and lets inspectors read the element type.
  if (!e) empties.set(a.constructor, (e = new (a.constructor as Float32ArrayConstructor)(0)));
  return e;
};
const noRaycast = () => {};
const bufOf = (a: any) => (a.isInterleavedBufferAttribute ? a.data : a);

function buffers(g: THREE.BufferGeometry): any[] {
  const out = new Set<any>();
  for (const k in g.attributes) out.add(bufOf(g.attributes[k]));
  if (g.index) out.add(g.index);
  return [...out];
}

/**
 * Free the arrays of kit meshes under `root`. Call only after baking and shadow-proxy building are done
 * with them and after every buffer has been uploaded. `keepShape` retains positions and indices.
 */
export function releaseArrays(root: THREE.Object3D, keepShape = false): number {
  let total = 0;
  const seen = new Set<THREE.BufferGeometry>();
  root.traverse((o) => {
    const m = o as THREE.Mesh, g = m.geometry;
    if (!m.isMesh || !g || seen.has(g) || m.userData.sharedGeometry || m.userData.keepCpu || g.userData.lmReleased) return;
    if (!g.attributes.lmInfo && !m.userData.lmProxy) return;
    if ((m as THREE.InstancedMesh).isInstancedMesh && (m.userData.lmAnimated || (m as THREE.InstancedMesh).instanceMatrix.usage === THREE.DynamicDrawUsage)) return;
    const all = buffers(g);
    if (all.some((b) => !b.array || b.usage !== THREE.StaticDrawUsage || b.isInstancedBufferAttribute)) return;
    seen.add(g);
    if (!g.boundingSphere) g.computeBoundingSphere();
    if (!g.boundingBox) g.computeBoundingBox();
    const im = m as THREE.InstancedMesh;
    if (im.isInstancedMesh) { if (!im.boundingSphere) im.computeBoundingSphere(); if (!im.boundingBox) im.computeBoundingBox(); }
    const shape = new Set<any>(keepShape ? [bufOf(g.attributes.position), g.index] : []);
    let n = 0;
    for (const b of all) {
      if (shape.has(b)) continue;
      n += b.array.byteLength;
      b.array = empty(b.array);
    }
    g.userData.lmReleased = true;
    if (!keepShape) { m.raycast = noRaycast; m.userData.noMerge = true; }
    releaseStats.freedBytes += n; releaseStats.liveBytes += n; releaseStats.meshes++;
    const gone = () => { releaseStats.liveBytes -= n; g.removeEventListener('dispose', gone); };
    g.addEventListener('dispose', gone);
    total += n;
  });
  return total;
}

let sink: Promise<unknown>[] | null = null;
/** Pass to the bake host's `track` so that collectJobs() sees the jobs a build starts. */
export const noteJob = (p: Promise<unknown>) => { sink?.push(p); };
/** Run `f`, which starts background jobs synchronously, and return when all of them have settled. */
export function collectJobs<T>(f: () => T): [T, Promise<unknown>] {
  const jobs: Promise<unknown>[] = (sink = []);
  try { const r = f(); return [r, Promise.allSettled(jobs)]; } finally { sink = null; }
}
