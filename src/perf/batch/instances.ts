import * as THREE from 'three';

export interface PoolOptions {
  capacity?: number;
  colors?: boolean;
  /** Extra per-instance float attributes: name -> item size. */
  attributes?: Record<string, number>;
  castShadow?: boolean;
  receiveShadow?: boolean;
  name?: string;
}

/**
 * Growable set of moving instances. Handles stay valid until removed; storage is kept dense.
 * Call `commit()` once per frame.
 */
export class InstancePool {
  readonly object = new THREE.Group();
  mesh!: THREE.InstancedMesh;
  count = 0;
  private cap: number;
  private slot = new Map<number, number>();
  private handle: Int32Array;
  private next = 1;
  private lo = Infinity; private hi = -1;
  private extra = new Map<string, THREE.InstancedBufferAttribute>();
  private geo: THREE.BufferGeometry;

  constructor(geometry: THREE.BufferGeometry, private material: THREE.Material, private o: PoolOptions = {}) {
    this.object.name = o.name ?? 'instances';
    this.cap = Math.max(1, o.capacity ?? 64);
    this.handle = new Int32Array(this.cap);
    // Own wrapper so per-instance attributes don't leak into the shared geometry.
    if (o.attributes) {
      this.geo = new THREE.BufferGeometry(); this.geo.setIndex(geometry.index);
      for (const k in geometry.attributes) this.geo.setAttribute(k, geometry.attributes[k]);
      this.geo.groups = geometry.groups.slice(); this.geo.boundingSphere = geometry.boundingSphere;
    } else this.geo = geometry;
    this.alloc(this.cap);
  }

  private alloc(cap: number) {
    const old = this.mesh as THREE.InstancedMesh | undefined;
    const m = new THREE.InstancedMesh(this.geo, this.material, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.castShadow = this.o.castShadow ?? true; m.receiveShadow = this.o.receiveShadow ?? true; m.name = this.object.name;
    m.matrixAutoUpdate = false;
    if (old) (m.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array);
    if (this.o.colors) {
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      if (old) (m.instanceColor.array as Float32Array).set(old.instanceColor!.array);
    }
    for (const [k, n] of Object.entries(this.o.attributes ?? {})) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n); a.setUsage(THREE.DynamicDrawUsage);
      const prev = this.extra.get(k); if (prev) (a.array as Float32Array).set(prev.array);
      this.extra.set(k, a); this.geo.setAttribute(k, a);
    }
    if (old) {
      const h = new Int32Array(cap); h.set(this.handle); this.handle = h;
      this.object.remove(old); old.dispose();
      if (this.o.attributes) this.geo.dispose();
    }
    this.mesh = m; this.cap = cap; this.object.add(m); m.count = this.count;
    this.lo = 0; this.hi = this.count - 1;
  }

  add(m: THREE.Matrix4, color?: THREE.Color): number {
    if (this.count === this.cap) this.alloc(this.cap * 2);
    const h = this.next++, i = this.count++;
    this.slot.set(h, i); this.handle[i] = h;
    this.mesh.setMatrixAt(i, m);
    if (this.mesh.instanceColor) { if (color) this.mesh.setColorAt(i, color); else (this.mesh.instanceColor.array as Float32Array).fill(1, i * 3, i * 3 + 3); }
    for (const a of this.extra.values()) (a.array as Float32Array).fill(0, i * a.itemSize, (i + 1) * a.itemSize);
    this.dirty(i);
    return h;
  }
  remove(h: number) {
    const i = this.slot.get(h); if (i === undefined) return;
    const last = --this.count; this.slot.delete(h);
    if (i !== last) {
      const mv = (a: THREE.BufferAttribute | null) => { if (a) (a.array as Float32Array).copyWithin(i * a.itemSize, last * a.itemSize, (last + 1) * a.itemSize); };
      mv(this.mesh.instanceMatrix); mv(this.mesh.instanceColor); for (const a of this.extra.values()) mv(a);
      this.handle[i] = this.handle[last]; this.slot.set(this.handle[i], i); this.dirty(i);
    }
  }
  has(h: number) { return this.slot.has(h); }
  setMatrix(h: number, m: THREE.Matrix4) { const i = this.slot.get(h)!; m.toArray(this.mesh.instanceMatrix.array, i * 16); this.dirty(i); }
  setColor(h: number, c: THREE.Color) { const i = this.slot.get(h)!; this.mesh.setColorAt(i, c); this.dirty(i); }
  setAttribute(h: number, name: string, ...v: number[]) { const i = this.slot.get(h)!, a = this.extra.get(name)!; (a.array as Float32Array).set(v, i * a.itemSize); this.dirty(i); }
  clear() { this.slot.clear(); this.count = 0; }
  private dirty(i: number) { if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i; }

  commit() {
    this.mesh.count = this.count; this.mesh.visible = this.count > 0;
    const hi = Math.min(this.hi, this.count - 1);
    if (hi >= this.lo) {
      const up = (a: THREE.BufferAttribute | null) => { if (!a) return; a.addUpdateRange(this.lo * a.itemSize, (hi - this.lo + 1) * a.itemSize); a.needsUpdate = true; };
      up(this.mesh.instanceMatrix); up(this.mesh.instanceColor); for (const a of this.extra.values()) up(a);
    }
    this.lo = Infinity; this.hi = -1;
  }
  dispose() {
    this.mesh.dispose(); this.object.removeFromParent();
    if (this.o.attributes) this.geo.dispose();
  }
}

export interface LodLevel {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** Distance in metres up to which this level is drawn. */
  until: number;
  castShadow?: boolean;
}
export interface LodFieldOptions {
  /** 16 floats per instance, world space. */
  matrices: Float32Array;
  /** 3 floats per instance. */
  colors?: Float32Array;
  levels: LodLevel[];
  /** Pass ctx.quality.distanceScale. */
  distanceScale?: number;
  cellSize?: number;
  /** Recompute after the camera moved this far. */
  moveThreshold?: number;
  /** Cull instances outside the view. Shadow casters get `cullMargin` metres of slack. */
  frustumCull?: boolean;
  cullMargin?: number;
  receiveShadow?: boolean;
  name?: string;
}

/** Large static instance sets with per-instance distance LOD: one draw call per level. */
export class LodField {
  readonly object = new THREE.Group();
  readonly meshes: THREE.InstancedMesh[] = [];
  distanceScale: number;
  private cells: { cx: number; cz: number; minY: number; maxY: number; idx: number[] }[] = [];
  private radius: number;
  private last = new THREE.Vector3(Infinity, 0, 0);
  private lastDir = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private fr = new THREE.Frustum(); private pm = new THREE.Matrix4(); private sph = new THREE.Sphere();
  private size: number; private counts: Int32Array; private cap: Int32Array;
  private order: Float32Array; private cols?: Float32Array;
  private cellStart: Int32Array;

  constructor(private o: LodFieldOptions) {
    this.object.name = o.name ?? 'lod-field';
    this.distanceScale = o.distanceScale ?? 1;
    this.size = o.cellSize ?? 64;
    const src = o.matrices, n = src.length >> 4, map = new Map<number, LodField['cells'][0]>();
    for (let i = 0; i < n; i++) {
      const x = Math.floor(src[i * 16 + 12] / this.size), z = Math.floor(src[i * 16 + 14] / this.size), y = src[i * 16 + 13], k = x * 65536 + z;
      let c = map.get(k); if (!c) map.set(k, (c = { cx: (x + 0.5) * this.size, cz: (z + 0.5) * this.size, minY: y, maxY: y, idx: [] }));
      c.idx.push(i); c.minY = Math.min(c.minY, y); c.maxY = Math.max(c.maxY, y);
    }
    // Store instances contiguously per cell.
    this.order = new Float32Array(n * 16); if (o.colors) this.cols = new Float32Array(n * 3);
    this.cellStart = new Int32Array(map.size + 1); let j = 0;
    this.cells = [...map.values()];
    this.cells.forEach((c, ci) => { for (const i of c.idx) { this.order.set(src.subarray(i * 16, i * 16 + 16), j * 16); this.cols?.set(o.colors!.subarray(i * 3, i * 3 + 3), j * 3); j++; } this.cellStart[ci + 1] = j; });
    const g = o.levels[0].geometry; if (!g.boundingSphere) g.computeBoundingSphere();
    let s = 1; for (let i = 0; i < n; i++) s = Math.max(s, Math.hypot(src[i * 16], src[i * 16 + 1], src[i * 16 + 2]));
    this.radius = (g.boundingSphere!.radius + g.boundingSphere!.center.length()) * s;
    this.counts = new Int32Array(o.levels.length); this.cap = new Int32Array(o.levels.length);
    o.levels.forEach((_, l) => this.make(l, Math.min(n, 256)));
  }
  private make(l: number, cap: number) {
    const L = this.o.levels[l], old = this.meshes[l];
    const m = new THREE.InstancedMesh(L.geometry, L.material, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (this.cols) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    m.frustumCulled = false; m.matrixAutoUpdate = false; m.castShadow = L.castShadow ?? l === 0; m.receiveShadow = this.o.receiveShadow ?? true;
    m.name = `${this.object.name}:lod${l}`; m.count = 0; m.visible = false;
    if (old) {
      (m.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array);
      if (m.instanceColor) (m.instanceColor.array as Float32Array).set(old.instanceColor!.array);
      this.object.remove(old); old.dispose();
    }
    this.meshes[l] = m; this.cap[l] = cap; this.object.add(m);
  }
  setDistanceScale(s: number) { this.distanceScale = s; this.last.x = Infinity; }

  /** Call every frame; returns true when buffers changed. */
  update(camera: THREE.Camera, force = false): boolean {
    const e = camera.matrixWorld.elements, x = e[12], y = e[13], z = e[14];
    this.dir.set(-e[8], -e[9], -e[10]);
    const cull = this.o.frustumCull ?? false, th = this.o.moveThreshold ?? 3;
    if (!force && (x - this.last.x) ** 2 + (y - this.last.y) ** 2 + (z - this.last.z) ** 2 < th * th && (!cull || this.dir.dot(this.lastDir) > 0.995)) return false;
    this.last.set(x, y, z); this.lastDir.copy(this.dir);
    if (cull) this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const lv = this.o.levels, S = this.distanceScale, far = lv[lv.length - 1].until * S, half = this.size * 0.7072;
    const margin = (this.o.cullMargin ?? 15) + th;
    this.counts.fill(0);
    for (let ci = 0; ci < this.cells.length; ci++) {
      const c = this.cells[ci], dy = y < c.minY ? c.minY - y : y > c.maxY ? y - c.maxY : 0;
      if (Math.hypot(Math.max(0, Math.hypot(c.cx - x, c.cz - z) - half), dy) > far) continue;
      if (cull) { this.sph.center.set(c.cx, (c.minY + c.maxY) / 2, c.cz); this.sph.radius = half + (c.maxY - c.minY) / 2 + this.radius + margin + 10; if (!this.fr.intersectsSphere(this.sph)) continue; }
      for (let i = this.cellStart[ci]; i < this.cellStart[ci + 1]; i++) {
        const a = this.order, b = i * 16, px = a[b + 12], py = a[b + 13], pz = a[b + 14];
        const d = Math.sqrt((px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2) / S;
        let l = 0; while (l < lv.length && d > lv[l].until) l++;
        if (l === lv.length) continue;
        if (cull) { this.sph.center.set(px, py, pz); this.sph.radius = this.radius + (this.meshes[l].castShadow ? margin : margin * 0.6); if (!this.fr.intersectsSphere(this.sph)) continue; }
        if (this.counts[l] === this.cap[l]) this.make(l, this.cap[l] * 2);
        const w = this.counts[l]++, dst = this.meshes[l].instanceMatrix.array as Float32Array;
        for (let k = 0; k < 16; k++) dst[w * 16 + k] = a[b + k];
        if (this.cols) { const cc = this.meshes[l].instanceColor!.array as Float32Array; cc[w * 3] = this.cols[i * 3]; cc[w * 3 + 1] = this.cols[i * 3 + 1]; cc[w * 3 + 2] = this.cols[i * 3 + 2]; }
      }
    }
    this.meshes.forEach((m, l) => {
      m.count = this.counts[l]; m.visible = m.count > 0;
      if (!m.count) return;
      for (const a of [m.instanceMatrix, m.instanceColor]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, m.count * a.itemSize); a.needsUpdate = true; }
    });
    return true;
  }
  dispose() { for (const m of this.meshes) m.dispose(); this.object.removeFromParent(); }
}
