import * as THREE from 'three';
import type { CullOpts } from '../../../core/world-types';
import { cullInfo } from '../meshData';

/** World-space vertical prism occluder. */
export interface Occluder { cx: number; cz: number; hx: number; hz: number; y0: number; y1: number; rot: number }

const BINS = 512, ROWS = 32, TAU = Math.PI * 2;
// Vertical bins over the elevation slope (dy/d), denser near the horizon.
const rowOf = (s: number) => Math.max(0, Math.min(ROWS - 1, Math.floor((0.5 + 0.5 * Math.sign(s) * Math.sqrt(Math.min(1, Math.abs(s) / 1.5))) * (ROWS - 1) + 1e-9)));

/**
 * Conservative cylindrical occlusion buffer. Each azimuth column stores, per elevation
 * row, the distance beyond which that band is hidden by a solid prism.
 */
export class OcclusionBuffer {
  private depth = new Float32Array(BINS * ROWS);
  private near = new Float32Array(BINS);
  private x = 0; private y = 0; private z = 0;
  active = 0;

  build(eye: THREE.Vector3, list: Iterable<Occluder>, maxDist = 800) {
    this.depth.fill(Infinity); this.near.fill(Infinity); this.active = 0;
    this.x = eye.x; this.y = eye.y; this.z = eye.z;
    for (const o of list) {
      const dx = o.cx - eye.x, dz = o.cz - eye.z, d = Math.hypot(dx, dz), rad = Math.hypot(o.hx, o.hz);
      if (d - rad > maxDist || d < 1) continue;
      const c = Math.cos(o.rot), s = Math.sin(o.rot);
      // Local coords of the eye.
      const lx = -dx * c + dz * s, lz = -dx * s - dz * c;
      if (Math.abs(lx) < o.hx + 0.5 && Math.abs(lz) < o.hz + 0.5) continue;
      if (eye.y > o.y1 + 60) continue;
      const mid = Math.atan2(dz, dx);
      let a0 = Infinity, a1 = -Infinity, far = 0, closest = Infinity;
      for (let i = 0; i < 4; i++) {
        const px = i & 1 ? o.hx : -o.hx, pz = i & 2 ? o.hz : -o.hz;
        const wx = dx + px * c + pz * s, wz = dz - px * s + pz * c;
        let a = Math.atan2(wz, wx) - mid;
        if (a > Math.PI) a -= TAU; else if (a < -Math.PI) a += TAU;
        if (a < a0) a0 = a; if (a > a1) a1 = a;
        const w = Math.hypot(wx, wz);
        if (w > far) far = w; if (w < closest) closest = w;
      }
      closest = Math.min(closest, Math.max(0.5, Math.hypot(Math.max(0, Math.abs(lx) - o.hx), Math.max(0, Math.abs(lz) - o.hz))));
      const top = o.y1 - eye.y, bot = o.y0 - eye.y;
      // Innermost slope range guaranteed covered across the prism.
      const hi = top / (top > 0 ? far : closest), lo = bot / (bot < 0 ? far : closest);
      const low = lo < -1.5 ? 0 : rowOf(lo) + 1, r1 = Math.min(ROWS - 1, rowOf(hi) - 1);
      if (r1 < low) continue;
      const b0 = Math.ceil(((mid + a0) / TAU) * BINS), b1 = Math.floor(((mid + a1) / TAU) * BINS);
      if (b1 <= b0) continue;
      this.active++;
      for (let b = b0; b < b1; b++) {
        const col = ((b % BINS) + BINS) % BINS, base = col * ROWS;
        if (far < this.near[col]) this.near[col] = far;
        for (let r = low; r <= r1; r++) if (far < this.depth[base + r]) this.depth[base + r] = far;
      }
    }
  }

  hidden(b: THREE.Box3): boolean {
    if (!this.active) return false;
    const dx = (b.min.x + b.max.x) / 2 - this.x, dz = (b.min.z + b.max.z) / 2 - this.z;
    const closest = Math.hypot(Math.max(b.min.x - this.x, 0, this.x - b.max.x), Math.max(b.min.z - this.z, 0, this.z - b.max.z));
    if (closest < 1) return false;
    const mid = Math.atan2(dz, dx);
    let a0 = Infinity, a1 = -Infinity, far = 0;
    for (let i = 0; i < 4; i++) {
      const wx = (i & 1 ? b.max.x : b.min.x) - this.x, wz = (i & 2 ? b.max.z : b.min.z) - this.z;
      let a = Math.atan2(wz, wx) - mid;
      if (a > Math.PI) a -= TAU; else if (a < -Math.PI) a += TAU;
      if (a < a0) a0 = a; if (a > a1) a1 = a;
      const w = Math.hypot(wx, wz); if (w > far) far = w;
    }
    const top = b.max.y - this.y, bot = b.min.y - this.y;
    const hi = top / (top > 0 ? closest : far), lo = bot / (bot < 0 ? closest : far);
    if (hi > 1.5) return false;
    const r0 = rowOf(lo), r1 = rowOf(hi);
    const b0 = Math.floor(((mid + a0) / TAU) * BINS), b1 = Math.floor(((mid + a1) / TAU) * BINS);
    for (let i = b0; i <= b1; i++) {
      const col = ((i % BINS) + BINS) % BINS;
      if (this.near[col] > closest) return false;
      const base = col * ROWS;
      for (let r = r0; r <= r1; r++) if (this.depth[base + r] > closest) return false;
    }
    return true;
  }
}

interface Item { o: any; box: THREE.Box3; cx: number; cy: number; cz: number; r: number; maxD: number; prev: ((f: THREE.Frustum) => boolean) | null; prevCulled: boolean }
export interface CullGroup { root: THREE.Object3D; box: THREE.Box3; items: Item[]; stamp: number; vis: boolean; opts: CullOpts }

/**
 * Per-pass culling for static content. Decisions are made inside three's own frustum
 * test for the pass being drawn, so shadows, reflections and late camera moves stay correct.
 */
export class Culler {
  private groups = new Set<CullGroup>();
  private stamp = 0;
  private pass: 'none' | 'main' | 'other' = 'none';
  private frustum: THREE.Frustum | null = null;
  private eye = new THREE.Vector3();
  private pxScale = 800;
  private occFor: THREE.Camera | null = null;
  readonly occlusion = new OcclusionBuffer();
  private occluders = new Set<Occluder>();
  scale = 1;
  enabled = true;
  viewportHeight = 900;
  stats = { total: 0, drawn: 0, culled: 0, occluded: 0 };

  get occluderCount() { return this.occluders.size; }
  addOccluders(list: Occluder[]) { for (const o of list) this.occluders.add(o); return () => { for (const o of list) this.occluders.delete(o); }; }

  /** Begin managing static meshes under root. `root` must already have world matrices. */
  add(root: THREE.Object3D, opts: CullOpts, taggedOnly = false): CullGroup {
    const g: CullGroup = { root, box: new THREE.Box3(), items: [], stamp: -1, vis: true, opts };
    root.updateMatrixWorld(true);
    const sph = new THREE.Sphere();
    root.traverse((o: any) => {
      if (!o.isMesh || !o.geometry || o.frustumCulled === false || o.isSkinnedMesh || o.userData?.noCull) return;
      const info = cullInfo.get(o);
      if (taggedOnly && (o.userData?.maxDistance ?? info?.maxDistance) === undefined) return;
      const box = new THREE.Box3();
      if (info) { box.copy(info.box).applyMatrix4(o.matrixWorld); sph.copy(info.sphere); }
      else {
        const src = o.isInstancedMesh || o.isBatchedMesh ? o : o.geometry;
        if (!src.boundingBox) src.computeBoundingBox?.();
        if (!src.boundingSphere) src.computeBoundingSphere?.();
        if (!src.boundingSphere) return;
        sph.copy(src.boundingSphere);
        if (src.boundingBox) box.copy(src.boundingBox).applyMatrix4(o.matrixWorld); else sph.getBoundingBox(box).applyMatrix4(o.matrixWorld);
      }
      sph.applyMatrix4(o.matrixWorld);
      if (box.isEmpty() || !Number.isFinite(sph.radius)) return;
      const it: Item = { o, box, cx: sph.center.x, cy: sph.center.y, cz: sph.center.z, r: sph.radius, maxD: (o.userData?.maxDistance ?? info?.maxDistance ?? Infinity) as number, 
        prev: Object.prototype.hasOwnProperty.call(o, 'intersectsFrustum') ? o.intersectsFrustum : null, prevCulled: o.frustumCulled };
      o.intersectsFrustum = (f: THREE.Frustum) => this.test(g, it, f);
      g.items.push(it); g.box.union(box);
    });
    this.groups.add(g); this.stats.total += g.items.length;
    return g;
  }

  remove(g: CullGroup) {
    if (!this.groups.delete(g)) return;
    this.stats.total -= g.items.length;
    for (const it of g.items) { if (it.prev) it.o.intersectsFrustum = it.prev; else delete it.o.intersectsFrustum; it.o.frustumCulled = it.prevCulled; }
  }

  /** Rebuild occlusion once per frame for the primary camera. */
  prepare(camera: THREE.Camera) {
    this.occFor = null;
    if (!this.enabled || !this.occluders.size) return;
    let any = false;
    for (const g of this.groups) if (g.opts.occlusion) { any = true; break; }
    if (!any) return;
    this.occlusion.build(this.eye.setFromMatrixPosition(camera.matrixWorld), this.occluders);
    this.occFor = camera;
  }

  /** Called as each scene pass starts. `isView` marks cameras subject to distance and size limits. */
  beginPass(camera: THREE.Camera, isView: boolean, reset = isView) {
    this.stamp++; this.frustum = null;
    if (!this.enabled) { this.pass = 'none'; return; }
    this.pass = isView ? 'main' : 'other';
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.pxScale = (camera.projectionMatrix.elements[5] * this.viewportHeight) / 2;
    this.occPass = camera === this.occFor;
    if (reset) this.stats.drawn = this.stats.culled = this.stats.occluded = 0;
  }
  private occPass = false;

  private test(g: CullGroup, it: Item, f: THREE.Frustum): boolean {
    if (this.pass === 'none' || !f.planes) return it.prev ? it.prev.call(it.o, f) : Object.getPrototypeOf(it.o).intersectsFrustum.call(it.o, f);
    // three tests the pass frustum first; any other frustum in the same pass is a shadow map.
    if (this.frustum === null) this.frustum = f;
    else if (f !== this.frustum) return this.testShadow(g, it, f);
    if (g.stamp !== this.stamp) { g.stamp = this.stamp; g.vis = g.opts.frustum === false || f.intersectsBox(g.box); }
    let v = g.vis && (g.opts.frustum === false || testBox(f, it));
    if (v) v = this.limit(g, it, this.pass === 'main');
    if (this.pass === 'main') { if (v) this.stats.drawn++; else this.stats.culled++; }
    return v;
  }
  private testShadow(g: CullGroup, it: Item, f: THREE.Frustum) {
    if (!testBox(f, it)) return false;
    const lim = g.opts.shadowDistance;
    if (lim !== undefined && lim > 0) {
      const flat = Math.max(0, Math.hypot(it.cx - this.eye.x, it.cz - this.eye.z) - it.r);
      if (flat > lim * this.scale * Math.min(4, Math.max(1, it.r / 10))) return false;
    }
    const maxD = Math.min(it.maxD, g.opts.maxDistance ?? Infinity);
    return maxD === Infinity || this.dist(it) <= maxD * this.scale;
  }
  private dist(it: Item) { return Math.max(0, Math.hypot(it.cx - this.eye.x, it.cy - this.eye.y, it.cz - this.eye.z) - it.r); }
  private limit(g: CullGroup, it: Item, main: boolean) {
    const o = g.opts, maxD = Math.min(it.maxD, o.maxDistance ?? Infinity);
    if (maxD < Infinity && this.dist(it) > maxD * this.scale) return false;
    if (o.minPixels) {
      const d = Math.hypot(it.cx - this.eye.x, it.cy - this.eye.y, it.cz - this.eye.z);
      if (d > it.r && (it.r / d) * this.pxScale * this.scale < o.minPixels) return false;
    }
    if (main && o.occlusion && this.occPass && this.occlusion.hidden(it.box)) { this.stats.occluded++; return false; }
    return true;
  }

  /** Manual evaluation for callers that drive visibility themselves. */
  evaluate(camera: THREE.PerspectiveCamera, apply: (o: THREE.Object3D, visible: boolean) => void = (o, v) => { o.visible = v; }) {
    camera.updateMatrixWorld();
    const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.prepare(camera); this.beginPass(camera, true);
    for (const g of this.groups) for (const it of g.items) apply(it.o, this.test(g, it, f));
    return this.stats;
  }
  endPass() { this.pass = 'none'; }
  clear() { for (const g of [...this.groups]) this.remove(g); this.occluders.clear(); }
}

function testBox(f: THREE.Frustum, it: Item) {
  const P = f.planes, r = -it.r;
  for (let i = 0; i < 6; i++) {
    const n = P[i].normal;
    if (n.x * it.cx + n.y * it.cy + n.z * it.cz + P[i].constant < r) return false;
  }
  return f.intersectsBox(it.box);
}
