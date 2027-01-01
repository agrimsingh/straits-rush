import * as THREE from 'three';
import type { MaterialService } from '../../core/world-types';
import type { KitResult } from './kit';
import { filmMaterial, itemDepthMaterial, itemMaterial } from './material';
import { bakedGlassMaterial, bakedMaterial } from './baked';
import { pickupMaterial } from './pickupMaterial';

/** Per-instance animation inputs. */
export interface InstState { open: number; brk: number; motion: number; seed: number; glow: number; off: number; chase: number; extra: number; tintA: THREE.Color | null; tintB: THREE.Color | null }
export const instState = (): InstState => ({ open: 0, brk: 0, motion: 0.35, seed: 0, glow: 1, off: 0, chase: 0, extra: 0, tintA: null, tintB: null });

/** A fixed-capacity instanced draw of one model. */
export class ItemBatch {
  readonly mesh: THREE.InstancedMesh;
  readonly film: THREE.InstancedMesh | null = null;
  readonly attrs: THREE.InstancedBufferAttribute[];
  private arr: Float32Array[];
  count = 0;
  private geoms: THREE.BufferGeometry[] = [];

  constructor(readonly model: KitResult, readonly cap: number, o: { svc?: MaterialService; shadow?: boolean; cull?: boolean; rich?: boolean } = {}) {
    this.attrs = ['iA', 'iB', 'iTintA', 'iTintB'].map(() => new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage));
    this.arr = this.attrs.map((a) => a.array as Float32Array);
    const wrap = (src: THREE.BufferGeometry) => {
      const g = new THREE.BufferGeometry();
      g.setIndex(src.index);
      for (const n in src.attributes) g.setAttribute(n, src.attributes[n]);
      ['iA', 'iB', 'iTintA', 'iTintB'].forEach((n, i) => g.setAttribute(n, this.attrs[i]));
      g.boundingSphere = src.boundingSphere!.clone(); g.boundingBox = src.boundingBox!.clone();
      this.geoms.push(g);
      return g;
    };
    this.mesh = new THREE.InstancedMesh(wrap(model.solid), model.solid.userData.pickup === 3 ? bakedMaterial(o.svc) : model.solid.userData.pickup ? pickupMaterial(model.solid.userData.pickup === 2, o.svc) : itemMaterial(o.svc, o.rich), cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = this.mesh.receiveShadow = !!o.shadow;
    this.mesh.customDepthMaterial = itemDepthMaterial();
    this.mesh.frustumCulled = !!o.cull;
    this.mesh.count = 0;
    this.mesh.boundingSphere = this.mesh.geometry.boundingSphere!.clone();
    if (model.film) {
      this.film = new THREE.InstancedMesh(wrap(model.film), model.solid.userData.pickup === 3 ? bakedGlassMaterial(o.svc) : filmMaterial(), cap);
      if (model.solid.userData.pickup === 3) this.film.receiveShadow = !!o.shadow;
      this.film.instanceMatrix = this.mesh.instanceMatrix;
      this.film.frustumCulled = !!o.cull; this.film.count = 0;
      this.film.boundingSphere = this.mesh.boundingSphere;
      this.mesh.add(this.film);
    }
  }

  add(m: THREE.Matrix4, s: InstState) {
    if (this.count >= this.cap) return;
    const i = this.count++, o = i * 4, A = this.arr[0], B = this.arr[1];
    m.toArray(this.mesh.instanceMatrix.array, i * 16);
    A[o] = s.open; A[o + 1] = s.brk; A[o + 2] = s.motion; A[o + 3] = s.seed;
    B[o] = s.glow; B[o + 1] = s.off; B[o + 2] = s.chase; B[o + 3] = s.extra;
    fill(this.arr[2], o, s.tintA); fill(this.arr[3], o, s.tintB);
  }

  flush() {
    this.mesh.count = this.count; this.mesh.visible = this.count > 0;
    if (this.film) this.film.count = this.count;
    if (!this.count) return;
    touch(this.mesh.instanceMatrix, this.count);
    for (const a of this.attrs) touch(a, this.count);
  }
  dispose() {
    this.mesh.removeFromParent();
    for (const g of this.geoms) g.dispose();
    this.film?.dispose(); this.mesh.dispose();
  }
}
function fill(a: Float32Array, o: number, c: THREE.Color | null) {
  a[o] = c ? c.r : 1; a[o + 1] = c ? c.g : 1; a[o + 2] = c ? c.b : 1; a[o + 3] = 1;
}
function touch(a: THREE.BufferAttribute, n: number) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
