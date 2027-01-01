// Skips static meshes that GPU occlusion queries found hidden in the main view.
import * as THREE from 'three';
import { forget, mayHide, newTrack, padding, POLICY, record, wantsQuery, type Policy, type Track, type Verdict } from './policy';

/** A group of static meshes that appears and disappears together, such as one LOD of a landmark. */
export interface OcclusionSource {
  id: string;
  root: THREE.Object3D;
  /** Narrows which meshes of the group may be managed. */
  accept?(m: THREE.Mesh): boolean;
}

type Test = (f: THREE.Frustum) => boolean;

interface Item extends Track {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  group: Group;
  hook: Test;
  /** World matrix when the bounds were taken. */
  world: THREE.Matrix4;
  /** Centre and half extents in the mesh's own frame, scaled to metres. */
  center: THREE.Vector3;
  half: THREE.Vector3;
  basis: THREE.Matrix4;
  /** World-space bounds. */
  box: THREE.Box3;
  phase: number;
  dist: number;
  drawn: boolean;
  /** Frame in which the mesh was last skipped. */
  skipped: number;
  dead: boolean;
}
interface Group { id: string; root: THREE.Object3D; items: Item[]; seen: number }
interface Pending extends Verdict { q: WebGLQuery; item: Item; gen: number; batch: Batch }
/** Queries of one frame, led by a check that must pass. */
interface Batch { ok: boolean }

export interface OcclusionStats {
  enabled: boolean; reason: string | null;
  tracked: number; tested: number; culled: number; queries: number; latency: number; resets: number; cpuMs: number;
}

const shown = (o: THREE.Object3D, top: THREE.Object3D) => {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) { if (!p.visible) return false; if (p === top) return true; }
  return false;
};

/** Static meshes whose bounds are known and whose material cannot draw outside them. */
export function cullable(o: THREE.Object3D): o is THREE.Mesh {
  const m = o as THREE.Mesh & { isSkinnedMesh?: boolean; isBatchedMesh?: boolean; isInstancedMesh?: boolean; instanceMatrix?: THREE.BufferAttribute };
  if (!m.isMesh || m.isSkinnedMesh || m.isBatchedMesh || !m.frustumCulled || !m.geometry) return false;
  const u = m.userData;
  if (u.noCull || u.noOcclusion) return false;
  if (Object.prototype.hasOwnProperty.call(m, 'intersectsFrustum')) return false;
  if (m.isInstancedMesh && m.instanceMatrix?.usage === THREE.DynamicDrawUsage) return false;
  const g = m.geometry;
  if (!g.attributes.position || Object.keys(g.morphAttributes).length || (g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry) return false;
  for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
    if (!mat || !mat.depthTest || mat.colorWrite === false || mat.depthFunc !== THREE.LessEqualDepth) return false;
    if ((mat as THREE.MeshStandardMaterial).displacementMap) return false;
    // Custom shaders may move vertices anywhere.
    if ((mat as THREE.ShaderMaterial).isShaderMaterial) return false;
  }
  return true;
}

function localBox(m: THREE.Mesh): THREE.Box3 | null {
  const src = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh) : m.geometry;
  if (!src.boundingBox) {
    const a = m.geometry.attributes.position as THREE.BufferAttribute;
    if (a.count && !(a.array ?? (a as unknown as THREE.InterleavedBufferAttribute).data?.array)?.length) return null;
    src.computeBoundingBox();
  }
  const b = src.boundingBox;
  return b && !b.isEmpty() && Number.isFinite(b.min.x + b.min.y + b.min.z + b.max.x + b.max.y + b.max.z) ? b : null;
}

export interface CullerHost {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  /** The camera of the main view, or null while culling should stand down. */
  camera(): THREE.Camera | null;
}

export class OcclusionCuller {
  enabled = true;
  readonly policy: Policy = { ...POLICY };
  readonly stats: OcclusionStats = { enabled: true, reason: null, tracked: 0, tested: 0, culled: 0, queries: 0, latency: 0, resets: 0, cpuMs: 0 };

  private gl: WebGL2RenderingContext;
  private groups = new Map<THREE.Object3D, Group>();
  private live: Item[] = [];
  private pending: Pending[] = [];
  private free: WebGLQuery[] = [];
  private frame = 0;
  private gen = 0;
  private count = 0;
  private active = false;
  private cam: THREE.Camera | null = null;
  private frustum: THREE.Frustum | null = null;
  private eye = new THREE.Vector3();
  private fwd = new THREE.Vector3();
  private step = 0;
  private zoom = 1;
  private latency = 2;
  private spent = 0;
  /** Milliseconds spent in total, for measurement. */
  total = 0;
  private vp = new THREE.Matrix4();
  private view = new THREE.Frustum();
  private v = new THREE.Vector3();
  private w = new THREE.Vector4();
  private probe: THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial>;
  private box: THREE.Mesh;
  private batches: { q: WebGLQuery; batch: Batch; at: number }[] = [];
  private issued = 0;
  private faults = 0;
  private unhook: () => void;
  private gone = false;

  constructor(private host: CullerHost) {
    this.gl = host.renderer.getContext() as WebGL2RenderingContext;
    const mat = new THREE.ShaderMaterial({
      name: 'occlusion-probe', transparent: true, blending: THREE.NoBlending, colorWrite: false, depthWrite: false, depthTest: true,
      uniforms: { uCheck: { value: 0 } },
      vertexShader: 'uniform float uCheck; void main() { gl_Position = uCheck > 0.5 ? vec4(position.xy, 0.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
    });
    // The carrier sits last in the transparent list: three uploads its geometry and the depth buffer is complete.
    const probe = (this.probe = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), mat));
    probe.name = 'occlusion-probe';
    probe.renderOrder = 1e7;
    probe.matrixAutoUpdate = false;
    probe.raycast = () => {};
    Object.assign(probe.userData, { noCull: true, noMerge: true, noPrewarm: true, noFrame: true, reflection: false, perfLayer: 'render', bake: { exclude: true } });
    probe.intersectsFrustum = (f) => this.active && (f === this.frustum || ('planes' in f && this.isView(f)));
    probe.onBeforeRender = (_r, _s, cam) => {
      if (this.active && cam === this.cam) this.guard(() => this.issue(cam));
      probe.geometry.drawRange.count = 0;
    };
    probe.onAfterRender = () => { probe.geometry.drawRange.count = Infinity; };
    this.box = new THREE.Mesh(probe.geometry, mat);
    this.box.name = probe.name;
    host.scene.add(probe);

    const s = host.scene, before = s.onBeforeRender, after = s.onAfterRender, self = this;
    const pre = function (this: THREE.Scene, ...a: any[]) {
      (before as any).apply(this, a);
      self.guard(() => self.begin(a[0], a[2]));
    } as unknown as typeof before;
    const post = function (this: THREE.Scene, ...a: any[]) {
      if (self.active) self.end();
      (after as any).apply(this, a);
    } as unknown as typeof after;
    s.onBeforeRender = pre; s.onAfterRender = post;
    this.unhook = () => { if (s.onBeforeRender === pre) s.onBeforeRender = before; if (s.onAfterRender === post) s.onAfterRender = after; };
  }

  private guard(f: () => void) {
    if (this.gone) return;
    const t = performance.now();
    try { f(); } catch (err) { console.warn('[perf] occlusion culling disabled after error', err); this.dispose(); this.stats.reason = 'error'; }
    this.spent += performance.now() - t;
  }

  /** Replace the set of groups to manage. Cheap enough to call every few frames. */
  sync(sources: Iterable<OcclusionSource>) { this.guard(() => this.reconcile(sources)); }

  private reconcile(sources: Iterable<OcclusionSource>) {
    const stamp = ++this.count;
    for (const s of sources) {
      let g = this.groups.get(s.root);
      if (!g) this.groups.set(s.root, (g = this.adopt(s)));
      g.seen = stamp;
    }
    for (const g of this.groups.values()) if (g.seen !== stamp) this.drop(g);
    let n = 0; for (const g of this.groups.values()) n += g.items.length;
    this.stats.tracked = n;
  }

  private adopt(s: OcclusionSource): Group {
    const g: Group = { id: s.id, root: s.root, items: [], seen: 0 };
    s.root.updateWorldMatrix(true, true);
    let k = 0;
    s.root.traverse((o) => {
      if (!cullable(o) || (s.accept && !s.accept(o))) return;
      const b = localBox(o);
      if (!b) return;
      const pos = new THREE.Vector3(), rot = new THREE.Quaternion(), sc = new THREE.Vector3();
      o.matrixWorld.decompose(pos, rot, sc);
      const basis = new THREE.Matrix4().makeRotationFromQuaternion(rot);
      const it: Item = {
        ...newTrack(), mesh: o, geometry: o.geometry, group: g, hook: null as unknown as Test,
        world: o.matrixWorld.clone(), basis, center: b.getCenter(new THREE.Vector3()).applyMatrix4(o.matrixWorld),
        half: b.getSize(new THREE.Vector3()).multiply(sc).multiplyScalar(0.5), box: b.clone().applyMatrix4(o.matrixWorld),
        phase: k++, dist: 0, drawn: false, skipped: -1, dead: false,
      };
      it.half.set(Math.abs(it.half.x), Math.abs(it.half.y), Math.abs(it.half.z));
      it.hook = (f) => {
        if (!f.intersectsObject(o)) return false;
        if (!this.active) return true;
        if (f !== this.frustum && !this.isView(f)) return true;
        if (!this.consider(it)) return true;
        this.stats.culled++; it.skipped = this.frame;
        return false;
      };
      (o as unknown as { intersectsFrustum: Test }).intersectsFrustum = it.hook;
      g.items.push(it);
    });
    return g;
  }

  private drop(g: Group) {
    for (const it of g.items) {
      it.dead = true; it.hidden = false;
      const o = it.mesh as unknown as { intersectsFrustum?: Test };
      if (o.intersectsFrustum === it.hook) delete o.intersectsFrustum;
    }
    this.groups.delete(g.root);
  }

  /** Draw everything until fresh results arrive. */
  reset() {
    this.gen++; this.stats.resets++; this.step = 0;
    for (const g of this.groups.values()) for (const it of g.items) forget(it);
  }

  private begin(r: THREE.WebGLRenderer, cam: THREE.Camera) {
    this.active = false; this.frustum = null;
    const s = this.host.scene;
    if (!this.enabled || r !== this.host.renderer || cam !== this.host.camera() || s.overrideMaterial || !(cam as THREE.PerspectiveCamera).isPerspectiveCamera) return;
    const P = this.policy, e = cam.matrixWorld.elements;
    const v = this.v.set(-e[8]!, -e[9]!, -e[10]!).normalize();
    const d = Math.hypot(e[12]! - this.eye.x, e[13]! - this.eye.y, e[14]! - this.eye.z);
    if (d > P.cutDist || v.dot(this.fwd) < Math.cos(P.cutTurn)) this.reset();
    // Rise at once, decay slowly, so padding stays ahead of the motion.
    else this.step = Math.max(d, this.step * 0.9);
    this.eye.set(e[12]!, e[13]!, e[14]!); this.fwd.copy(v);
    this.zoom = cam.projectionMatrix.elements[5]!;
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.view.setFromProjectionMatrix(this.vp, THREE.WebGLCoordinateSystem, (cam as THREE.PerspectiveCamera & { reversedDepth?: boolean }).reversedDepth);
    this.frame++;
    this.total += this.spent; this.stats.cpuMs += (this.spent - this.stats.cpuMs) * 0.05; this.spent = 0;
    this.poll();
    this.live.length = 0;
    this.stats.culled = 0;
    this.active = true; this.cam = cam;
  }

  private poll() {
    const gl = this.gl, L = this.pending, P = this.policy;
    let n = 0, k = 0;
    while (k < this.batches.length) {
      const b = this.batches[k]!;
      if (!gl.getQueryParameter(b.q, gl.QUERY_RESULT_AVAILABLE)) break;
      k++;
      b.batch.ok = !!gl.getQueryParameter(b.q, gl.QUERY_RESULT);
      this.free.push(b.q);
      this.faults = b.batch.ok ? 0 : this.faults + 1;
      if (this.faults > 30) throw new Error('occlusion queries return nothing');
      for (; n < b.at; n++) {
        const p = L[n]!, it = p.item;
        it.inflight--;
        if (p.gen === this.gen && !it.dead) {
          if (p.batch.ok) {
            this.latency += (this.frame - p.frame - this.latency) * 0.1;
            record(it, !!gl.getQueryParameter(p.q, gl.QUERY_RESULT), p, P);
          } else forget(it);
        }
        this.free.push(p.q);
      }
    }
    if (k) {
      this.batches.splice(0, k); L.splice(0, n);
      for (const b of this.batches) b.at -= n;
    }
    this.stats.latency = Math.round(this.latency * 10) / 10;
  }

  /** Shadow maps are projected inside the same pass with frusta of their own. */
  private isView(f: THREE.Frustum) {
    if (this.frustum || (f as { shadowCascade?: boolean }).shadowCascade) return false;
    const a = f.planes, b = this.view.planes;
    for (let i = 0; i < 6; i++) if (Math.abs(a[i]!.constant - b[i]!.constant) > 1e-3 || a[i]!.normal.distanceToSquared(b[i]!.normal) > 1e-8) return false;
    this.frustum = f;
    return true;
  }

  /** True when the mesh is skipped this pass. */
  private consider(it: Item): boolean {
    const e = this.eye, f = this.fwd;
    it.dist = it.box.distanceToPoint(e);
    if (it.dist < this.policy.minDist) { if (it.misses) forget(it); return false; }
    // Let every mesh draw once so its shaders and buffers are ready when it reappears.
    if (!it.drawn) { it.drawn = true; return false; }
    if (it.hidden && this.changed(it)) { this.moved(it); return false; }
    this.live.push(it);
    return mayHide(it, this.frame, e.x, e.y, e.z, f.x, f.y, f.z, this.zoom, this.policy);
  }

  /** Whether the padded box reaches past the edge of the view. */
  private crossesEdge(b: THREE.Box3, pad: number) {
    const w = this.w;
    for (let i = 0; i < 8; i++) {
      w.set(i & 1 ? b.max.x + pad : b.min.x - pad, i & 2 ? b.max.y + pad : b.min.y - pad, i & 4 ? b.max.z + pad : b.min.z - pad, 1).applyMatrix4(this.vp);
      if (w.w <= 0 || Math.abs(w.x) > w.w || Math.abs(w.y) > w.w) return true;
    }
    return false;
  }

  private end() {
    this.active = false;
    this.stats.tested = this.live.length;
    this.stats.queries = this.issued;
    this.issued = 0;
    this.live.length = 0;
  }

  private ask(cam: THREE.Camera): WebGLQuery | null {
    const gl = this.gl, r = this.host.renderer, info = r.info.render, box = this.box;
    const q = this.free.pop() ?? gl.createQuery();
    if (!q) return null;
    const before = info.calls;
    gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, q);
    try { r.renderBufferDirect(cam, this.host.scene, box.geometry, this.probe.material, box, null as unknown as THREE.GeometryGroup); }
    finally { gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE); }
    // A wrapper that swallowed the draw would make every box look hidden.
    if (info.calls === before) { this.free.push(q); return null; }
    return q;
  }

  private issue(cam: THREE.Camera) {
    const r = this.host.renderer, P = this.policy, L = this.live, box = this.box, mat = this.probe.material;
    let n = 0;
    const info = r.info.render, calls = info.calls, tris = info.triangles;
    const batch: Batch = { ok: false };
    // Hidden meshes first: a late answer there is what shows. The start rotates so none starves.
    const from = L.length > P.maxQueries ? (this.frame * 17) % L.length : 0;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < L.length && n < P.maxQueries; i++) {
      const it = L[(i + from) % L.length]!;
      if ((it.misses > 0) !== (pass === 0) || !wantsQuery(it, this.frame, it.phase, P)) continue;
      if (!it.hidden && this.changed(it)) { this.moved(it); continue; }
      const pad = padding(it.dist, this.step, this.latency, P);
      if (pad > it.dist * 0.8) { forget(it); continue; }
      box.matrixWorld.copy(it.basis).scale(this.v.set(it.half.x + pad, it.half.y + pad, it.half.z + pad)).setPosition(it.center);
      box.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, box.matrixWorld);
      const q = this.ask(cam);
      if (!q) { forget(it); pass = 2; break; }
      it.asked = this.frame; it.inflight++; n++;
      this.pending.push({ q, item: it, gen: this.gen, batch, frame: this.frame, x: this.eye.x, y: this.eye.y, z: this.eye.z, fx: this.fwd.x, fy: this.fwd.y, fz: this.fwd.z, zoom: this.zoom, pad, edge: this.crossesEdge(it.box, pad) });
    }
    if (n) {
      mat.uniforms.uCheck!.value = 1; mat.uniformsNeedUpdate = true; mat.depthTest = false;
      const q = this.ask(cam);
      mat.uniforms.uCheck!.value = 0; mat.uniformsNeedUpdate = true; mat.depthTest = true;
      if (!q) throw new Error('occlusion check was not drawn');
      this.batches.push({ q, batch, at: this.pending.length });
    }
    info.calls = calls; info.triangles = tris;
    this.issued = n;
  }

  private changed(it: Item) { return it.mesh.geometry !== it.geometry || !it.world.equals(it.mesh.matrixWorld); }

  private moved(it: Item) {
    // Something animates this mesh; stop managing it.
    it.dead = true; it.hidden = false;
    const o = it.mesh as unknown as { intersectsFrustum?: Test };
    if (o.intersectsFrustum === it.hook) delete o.intersectsFrustum;
    it.group.items.splice(it.group.items.indexOf(it), 1);
  }

  /** Meshes skipped in the latest main pass, for inspection. */
  hiddenMeshes(): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const g of this.groups.values()) if (shown(g.root, this.host.scene)) for (const it of g.items) if (it.skipped === this.frame && this.enabled) out.push(it.mesh);
    return out;
  }

  dispose() {
    if (this.gone) return;
    this.gone = true; this.active = false; this.stats.enabled = false;
    this.unhook();
    for (const g of [...this.groups.values()]) this.drop(g);
    for (const q of [...this.free, ...this.pending.map((p) => p.q), ...this.batches.map((b) => b.q)]) this.gl.deleteQuery(q);
    this.free = []; this.pending = []; this.batches = [];
    this.probe.removeFromParent(); this.probe.geometry.dispose(); this.probe.material.dispose();
  }
}
