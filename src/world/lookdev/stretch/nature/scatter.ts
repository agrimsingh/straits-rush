import * as THREE from 'three';
import type { C3 } from './mesh';
import type { Model } from './plants';

export interface Inst { x: number; y: number; z: number; rot: number; s: number; sy?: number; tint?: C3; seed: number }

interface Batch { mesh: THREE.InstancedMesh; inst: THREE.InstancedBufferAttribute; n: number }
interface Group { model: Model; items: Inst[]; mats: Float32Array; extra: Float32Array; lods: Batch[]; caster: Batch | null }

/** Instanced plants with per-instance LOD chosen from the camera. */
export class Scatter {
  root = new THREE.Group();
  private groups: Group[] = [];
  private last = new THREE.Vector3(1e9, 0, 0);
  private lastQ = new THREE.Quaternion();
  tris = 0;
  constructor(models: Record<string, Model>, placed: Map<string, Inst[]>, mat: THREE.Material, depth: THREE.Material,
    private ranges: { tall: number[]; low: number[]; shadow: number }) {
    this.root.name = 'nature-plants'; Object.defineProperty(this.root, 'scatter', { value: this });
    for (const [k, items] of placed) {
      const model = models[k];
      if (!model || !items.length) continue;
      const mats = new Float32Array(items.length * 16), extra = new Float32Array(items.length * 4);
      const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      items.forEach((it, i) => {
        M.compose(new THREE.Vector3(it.x, it.y, it.z), q.setFromAxisAngle(up, it.rot), new THREE.Vector3(it.s, it.s * (it.sy ?? 1), it.s)).toArray(mats, i * 16);
        const t = it.tint ?? [1, 1, 1]; extra.set([t[0], t[1], t[2], it.seed], i * 4);
      });
      const mk = (lod: number, cast: boolean): Batch => {
        const src = model.lods[lod], g = new THREE.BufferGeometry();
        for (const [n, a] of Object.entries(src.attributes)) g.setAttribute(n, a);
        g.setIndex(src.index);
        const inst = new THREE.InstancedBufferAttribute(new Float32Array(items.length * 4), 4).setUsage(THREE.DynamicDrawUsage);
        g.setAttribute('aInst', inst);
        const mesh = new THREE.InstancedMesh(g, mat, items.length);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false;
        mesh.receiveShadow = true; mesh.castShadow = cast; mesh.customDepthMaterial = depth;
        mesh.matrixAutoUpdate = false; mesh.userData.reflection = false; mesh.userData.noReflection = true;
        if (cast) { mesh.userData.shadowAlways = true; mesh.userData.shadowCascades = 2; }
        this.root.add(mesh);
        return { mesh, inst, n: 0 };
      };
      const lods = model.lods.map((_, l) => mk(l, false));
      const caster = model.tall && ranges.shadow > 0 ? mk(Math.min(1, model.lods.length - 1), true) : null;
      if (caster) {
        const c = caster.mesh; c.material = depth; c.receiveShadow = false;
        c.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
        c.onBeforeRender = () => { c.count = 0; };
        c.onAfterRender = () => { c.count = caster.n; };
        c.onBeforeShadow = () => { c.count = caster.n; };
      }
      this.groups.push({ model, items, mats, extra, lods, caster });
    }
  }

  update(cam: THREE.Camera, force = false) {
    if (!force && cam.position.distanceToSquared(this.last) < 4 && Math.abs(cam.quaternion.dot(this.lastQ)) > 0.995) return;
    this.last.copy(cam.position); this.lastQ.copy(cam.quaternion);
    const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const sp = new THREE.Sphere();
    this.tris = 0;
    const put = (g: Group, b: Batch, i: number) => {
      (b.mesh.instanceMatrix.array as Float32Array).set(g.mats.subarray(i * 16, i * 16 + 16), b.n * 16);
      (b.inst.array as Float32Array).set(g.extra.subarray(i * 4, i * 4 + 4), b.n * 4);
      b.n++;
    };
    for (const g of this.groups) {
      const R = g.model.tall ? this.ranges.tall : this.ranges.low, L = g.lods.length;
      for (const b of g.lods) b.n = 0;
      if (g.caster) g.caster.n = 0;
      const small = g.model.tall ? 1 : THREE.MathUtils.clamp(0.45 + g.model.height * 0.5, 0.5, 1.2);
      for (let i = 0; i < g.items.length; i++) {
        const it = g.items[i];
        const dist = Math.hypot(it.x - cam.position.x, it.y - cam.position.y, it.z - cam.position.z);
        if (g.caster && dist < this.ranges.shadow) put(g, g.caster, i);
        const e = Math.max(0, dist - g.model.radius * it.s * 0.6) / small;
        let l = 0;
        while (l < R.length && e > R[l]) l++;
        if (l >= R.length) continue;
        sp.center.set(it.x, it.y + g.model.height * it.s * 0.5, it.z); sp.radius = Math.max(g.model.radius, g.model.height * 0.6) * it.s * 1.3 + 4;
        if (!fr.intersectsSphere(sp)) continue;
        l = Math.min(l, L - 1);
        put(g, g.lods[l], i); this.tris += g.model.tris[l];
      }
      for (const b of g.caster ? [...g.lods, g.caster] : g.lods) {
        b.mesh.count = b.n; b.mesh.visible = b.n > 0;
        if (b.n) { b.mesh.instanceMatrix.needsUpdate = true; b.inst.needsUpdate = true; }
      }
    }
  }
  dispose() { for (const g of this.groups) for (const b of g.caster ? [...g.lods, g.caster] : g.lods) { b.mesh.dispose(); b.mesh.geometry.dispose(); } this.root.removeFromParent(); }
}
