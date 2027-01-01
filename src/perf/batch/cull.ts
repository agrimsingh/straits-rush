import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';

interface Item { o: THREE.Object3D; c: THREE.Vector3; limit: number; shadow: number; casts: THREE.Object3D[] }

/** Toggles visibility and shadow casting of fixed objects by distance, checking a slice of them each frame. */
export class DistanceCuller {
  distanceScale = 1;
  private items: Item[] = [];
  private cursor = 0;
  constructor(private perFrame = 200) {}
  /** Register an object. `casts` lists meshes that stop casting shadows beyond `shadowDistance`. */
  add(o: THREE.Object3D, maxDistance: number, shadowDistance = Infinity) {
    o.updateWorldMatrix(true, true);
    const s = new THREE.Box3().setFromObject(o).getBoundingSphere(new THREE.Sphere());
    const casts: THREE.Object3D[] = [];
    if (shadowDistance < Infinity) o.traverse((c) => { if (c.castShadow) casts.push(c); });
    this.items.push({ o, c: s.center, limit: maxDistance + s.radius, shadow: shadowDistance + s.radius, casts });
  }
  /** Register each direct child whose size warrants a limit: far = radius × `factor`. */
  addChildren(root: THREE.Object3D, factor = 150, shadowFactor = 50) {
    for (const c of root.children) { const r = new THREE.Box3().setFromObject(c).getBoundingSphere(new THREE.Sphere()).radius; if (r > 0) this.add(c, r * factor, r * shadowFactor); }
  }
  remove(o: THREE.Object3D) { this.items = this.items.filter((i) => i.o !== o); }
  update(p: THREE.Vector3Like, all = false) {
    const n = this.items.length, k = all ? n : Math.min(n, this.perFrame);
    for (let j = 0; j < k; j++) {
      const it = this.items[(this.cursor = (this.cursor + 1) % n)];
      const d = Math.hypot(it.c.x - p.x, it.c.y - p.y, it.c.z - p.z), s = this.distanceScale;
      const vis = d < it.limit * s * (it.o.visible ? 1.08 : 1);
      it.o.visible = vis;
      if (vis && it.casts.length) { const on = d < it.shadow * s; if (it.casts[0].castShadow !== on) for (const c of it.casts) c.castShadow = on; }
    }
  }
}

export const simplifierReady = () => MeshoptSimplifier.ready;

/**
 * Reduced index buffer for raw triangles; usable in workers. Call `await simplifierReady()` first.
 * `ratio` is the target share of triangles, `error` the allowed deviation relative to the mesh size.
 */
export function simplifyIndices(indices: Uint32Array, positions: Float32Array, ratio: number, error = 0.02, sloppy = false): Uint32Array {
  const target = Math.max(3, Math.floor((indices.length * ratio) / 3) * 3);
  const [out] = MeshoptSimplifier.simplify(indices, positions, 3, target, error, ['Prune']);
  if (sloppy && out.length > target * 1.5) return MeshoptSimplifier.simplifySloppy(indices, positions, 3, null, target, error * 2)[0];
  return out;
}

/** LOD geometry sharing the vertex buffers of `g` with fewer triangles. */
export async function simplifyGeometry(g: THREE.BufferGeometry, ratio: number, error = 0.02, sloppy = false): Promise<THREE.BufferGeometry> {
  await MeshoptSimplifier.ready;
  const p = g.attributes.position, pos = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { pos[i * 3] = p.getX(i); pos[i * 3 + 1] = p.getY(i); pos[i * 3 + 2] = p.getZ(i); }
  const idx = g.index ? Uint32Array.from(g.index.array as ArrayLike<number>) : Uint32Array.from({ length: p.count }, (_, i) => i);
  let out = simplifyIndices(idx, pos, ratio, error, sloppy);
  if (!out.length) out = idx;
  const r = new THREE.BufferGeometry();
  for (const k in g.attributes) r.setAttribute(k, g.attributes[k]);
  r.setIndex(new THREE.BufferAttribute(p.count > 65535 ? out : Uint16Array.from(out), 1));
  r.computeBoundingSphere();
  return r;
}
