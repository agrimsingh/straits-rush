/** Draws any mix of character meshes in one call. Vertices are pulled from a texture; each item owns a row of pose data. */
import * as THREE from 'three';
import { extendMaterial, inject } from '../../render/lighting/shared';
import { HELPER_PARENT } from '../shared/format';
import { VW, type Built } from './build';
import { NBONES } from './pose';
import { BONE0, GLSL, ROW, TINT0 } from './shader';
import type { TextureBank } from './textures';

export interface Resident { first: number; b: Built; gone?: boolean }
export interface ItemState {
  x: number; y: number; z: number; heading: number; scale: number;
  fade: number; xfade: number;
  /** Blend `fade` smoothly in a pass of its own. */
  soft?: boolean;
  lean: number; slope: number; stoop: number; dy: number;
  sway: ArrayLike<number>; wet: number;
  r: number; g: number; b: number; indoor: number; skyVis: number;
  headScale: number; seed: number; detail: number; seat: number;
  /** 8 x rgb multipliers. */
  tint: Float32Array;
}
export const newState = (): ItemState => ({ x: 0, y: 0, z: 0, heading: 0, scale: 1, fade: 1, xfade: 0, lean: 0, slope: 0, stoop: 0, dy: 0, sway: [0, 0, 0], wet: 0, r: 0, g: 0, b: 0, indoor: 0, skyVis: 1, headScale: 1, seed: 0, detail: 1, seat: 0, tint: new Float32Array(24).fill(1) });

const HEAD = new Uint8Array(NBONES);
for (let b = 0; b < NBONES; b++) HEAD[b] = (b >= 22 ? HELPER_PARENT[b - 22] : b) === 4 ? 1 : 0;

export const tune = { value: new THREE.Vector4(1, 1, 1, 1) };

export function charMaterial(U: Record<string, THREE.IUniform>, rich: boolean, soft = false) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0, transparent: soft, depthWrite: !soft });
  mat.shadowSide = THREE.DoubleSide;
  mat.name = 'characters';
  if (rich) mat.defines = { ...mat.defines, CH_RICH: '' };
  return extendMaterial(mat, {
    id: `characters-v2${rich ? 'r' : ''}${soft ? 's' : ''}`, uniforms: U,
    apply(s) {
      let v = inject(s.vertexShader, 'common', GLSL.vert);
      v = inject(v, 'beginnormal_vertex', 'chSkin(); objectNormal = gN;');
      v = inject(v, 'begin_vertex', 'transformed = gP;');
      s.vertexShader = inject(v, 'shadowmap_vertex', GLSL.vshadow);
      let f = inject(s.fragmentShader, 'common', GLSL.fpars);
      f = inject(f, 'lights_physical_pars_fragment', GLSL.fbrdf);
      f = inject(f, 'map_fragment', soft ? GLSL.fmain.replace('if (dn > vChC.x) discard;', 'diffuseColor.a = vChC.x;') : GLSL.fmain);
      f = inject(f, 'roughnessmap_fragment', 'roughnessFactor = cRough;');
      f = inject(f, 'metalnessmap_fragment', 'metalnessFactor = cMetal;');
      f = inject(f, 'normal_fragment_maps', GLSL.fnormal);
      f = inject(f, 'lights_fragment_begin', GLSL.flight, 'before');
      s.fragmentShader = inject(f, 'aomap_fragment', GLSL.fpost);
    },
  });
}

export class CharBatch {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshStandardMaterial;
  private depth: THREE.MeshDepthMaterial | null = null;
  private store: Uint32Array; private storeTex: THREE.DataTexture; private used = 0;
  private inst: Float32Array; private instTex: THREE.DataTexture;
  private idx: Uint32Array; private idxAttr: THREE.BufferAttribute;
  private list: (Resident | null)[] = []; private dirty = false;
  private U: Record<string, THREE.IUniform>;
  /** Released ranges [first, count]. */
  private holes: [number, number][] = [];
  n = 0; tris = 0;
  /** Figures blended smoothly while they fade in front of a followed player. Made on first use. */
  private soft: { mesh: THREE.Mesh; depth: THREE.Mesh; idx: Uint32Array; attr: THREE.BufferAttribute; n: number; ready: boolean } | null = null;
  private softRows: boolean[] = [];
  private rich: boolean;
  private watcher: THREE.WebGLRenderer | null = null;
  /** Hold the probe back while the program compiles elsewhere. */
  warming = false;
  private disposed = false;
  /** When set, figures may replace others only after a draw with a working program was seen. */
  get guard() { return this.watcher; }
  set guard(r: THREE.WebGLRenderer | null) {
    this.watcher = r;
    this.mesh.onAfterRender = (r, _s, _c, _g, mat) => {
      if (!this.guard || (mat !== this.material && mat !== this.soft?.mesh.material)) return;
      const p = (r.properties.get(mat) as { currentProgram?: { program?: WebGLProgram; diagnostics?: { runnable: boolean } } }).currentProgram;
      if (!p?.program) return;
      let ok = this.checked.get(p);
      if (ok === undefined) {
        const gl = r.getContext();
        ok = p.diagnostics?.runnable !== false && gl.getProgramParameter(p.program, gl.LINK_STATUS) === true;
        this.checked.set(p, ok);
      }
      if (ok) { this.proven = true; this.drew = true; this.missed = 0; } else this.broken = true;
    };
  }

  /**
   * Issue the first draw of the compiled program into a scratch target and wait off the main thread.
   * The shared warmer skips geometry without positions, and ANGLE builds the pipeline on first draw.
   */
  async warmDraw(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, o: { type?: THREE.TextureDataType; format?: number; samples?: number; stencil?: boolean }): Promise<boolean> {
    const gl = r.getContext() as WebGL2RenderingContext;
    if (gl.isContextLost() || !(r.properties.get(this.material) as { currentProgram?: unknown }).currentProgram) return false;
    // Upload the pools one per frame so no single step carries all of it.
    for (const t of [this.tex.albedo, this.tex.surface, this.storeTex, this.instTex]) { r.initTexture(t); await new Promise((k) => setTimeout(k, 16)); }
    if (gl.isContextLost() || this.disposed) return false;
    const lights: THREE.Object3D[] = [];
    scene.traverseVisible((l) => { if ((l as THREE.Light).isLight && l.layers.test(cam.layers)) lights.push(l); });
    const g = new THREE.BufferGeometry(); g.setIndex([0, 1, 2]);
    const m = new THREE.Mesh(g, this.material); m.frustumCulled = false; m.receiveShadow = true;
    const st = new THREE.Scene(); st.matrixWorldAutoUpdate = false;
    st.environment = scene.environment; st.fog = scene.fog; st.environmentIntensity = scene.environmentIntensity; st.environmentRotation.copy(scene.environmentRotation);
    st.children = [...lights, m];
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: o.type ?? THREE.HalfFloatType, format: (o.format ?? THREE.RGBAFormat) as THREE.PixelFormat, samples: o.samples ?? 0, stencilBuffer: o.stencil ?? false });
    const prev = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel(), sm = r.shadowMap;
    const auto = sm.autoUpdate, need = sm.needsUpdate, reset = r.info.autoReset, clear = r.autoClear, info = { ...r.info.render };
    let sync: WebGLSync | null = null;
    try {
      sm.autoUpdate = false; sm.needsUpdate = false; r.info.autoReset = false; r.autoClear = true;
      r.setRenderTarget(rt); r.render(st, cam);
      sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    } finally {
      sm.autoUpdate = auto; sm.needsUpdate = need; r.info.autoReset = reset; r.autoClear = clear;
      Object.assign(r.info.render, info);
      r.setRenderTarget(prev, face, mip); st.children = [];
    }
    if (sync) {
      for (let i = 0; i < 200 && !gl.isContextLost() && gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED; i++) await new Promise((k) => setTimeout(k, 8));
      gl.deleteSync(sync);
    }
    rt.dispose(); g.dispose();
    return true;
  }
  private proven = false; private broken = false; private drew = false; private missed = 0; private lastFrame = -1; private since = 0;
  private checked = new WeakMap<object, boolean>();

  /** Whether what this batch holds will really appear on screen. */
  get drawable() {
    if (!this.guard) return true;
    if (this.broken || this.guard.getContext().isContextLost()) return false;
    return this.proven && !(this.missed > 5 && performance.now() - this.since > 500);
  }
  get failed() { return this.broken; }
  private watch() {
    const r = this.guard!, f = r.info.render.frame;
    if (this.drew || !this.mesh.visible) { this.missed = 0; this.drew = false; }
    else if (this.proven && f !== this.lastFrame && this.missed++ === 0) this.since = performance.now();
    this.lastFrame = f;
  }

  constructor(readonly tex: TextureBank, readonly cap: number, vertCap: number, idxCap: number, o: { rich?: boolean; castShadow?: boolean } = {}) {
    const rows = Math.ceil((vertCap * 3) / 2048);
    this.store = new Uint32Array(rows * 2048 * 4);
    this.storeTex = new THREE.DataTexture(this.store, 2048, rows, THREE.RGBAIntegerFormat, THREE.UnsignedIntType);
    this.storeTex.internalFormat = 'RGBA32UI'; this.storeTex.needsUpdate = true;
    this.inst = new Float32Array(ROW * 4 * cap);
    this.instTex = new THREE.DataTexture(this.inst, ROW, cap, THREE.RGBAFormat, THREE.FloatType); this.instTex.needsUpdate = true;
    this.U = { chVerts: { value: this.storeTex }, chInst: { value: this.instTex }, chAlb: { value: tex.albedo }, chSurf: { value: tex.surface }, chTune: tune };
    this.rich = !!o.rich;
    this.material = charMaterial(this.U, this.rich);
    this.idx = new Uint32Array(idxCap);
    this.idxAttr = new THREE.BufferAttribute(this.idx, 1).setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.BufferGeometry();
    g.setIndex(this.idxAttr); g.setDrawRange(0, 0);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.name = 'characters'; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
    this.mesh.userData.perfLayer = 'crowds'; this.mesh.userData.bake = { exclude: true };
    if (o.castShadow) {
      const d = (this.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
      d.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, this.U);
        s.vertexShader = inject(inject(s.vertexShader, 'common', GLSL.vertDepth), 'begin_vertex', 'chSkin(); transformed = gP;');
        s.fragmentShader = inject(inject(s.fragmentShader, 'common', GLSL.dpars), 'alphatest_fragment', GLSL.dmain);
      };
      d.customProgramCacheKey = () => 'characters-depth-v1';
      this.mesh.customDepthMaterial = d; this.mesh.castShadow = true; this.mesh.userData.shadowCascades = 2;
    }
  }

  get bytes() { return this.tex.bytes + this.store.byteLength + this.inst.byteLength + this.idx.byteLength; }
  get free() { return Math.floor(this.store.length / VW) - this.used; }
  get fill() { let n = this.used; for (const h of this.holes) n -= h[1]; return n / (this.store.length / VW); }

  remove(r: Resident) {
    if (r.gone) return;
    r.gone = true;
    const H = this.holes;
    let i = 0; while (i < H.length && H[i]![0] < r.first) i++;
    H.splice(i, 0, [r.first, r.b.count]);
    for (const k of [i, i - 1]) { const a = H[k], b = H[k + 1]; if (a && b && a[0] + a[1] === b[0]) { a[1] += b[1]; H.splice(k + 1, 1); } }
    const z = H[H.length - 1]!;
    if (z[0] + z[1] === this.used) { this.used = z[0]; H.pop(); }
    this.dirty = true;
  }

  add(b: Built): Resident | null {
    let first = -1;
    const h = this.holes.findIndex((q) => q[1] >= b.count);
    if (h >= 0) { const q = this.holes[h]!; first = q[0]; q[0] += b.count; q[1] -= b.count; if (!q[1]) this.holes.splice(h, 1); }
    else { if (b.count > this.free) return null; first = this.used; this.used += b.count; }
    this.store.set(b.verts.subarray(0, b.count * VW), first * VW);
    this.storeTex.needsUpdate = true;
    const r = { first, b };
    b.verts = new Uint32Array(0);
    return r;
  }

  begin() { if (this.guard) this.watch(); this.n = 0; this.tris = 0; if (this.soft) this.soft.n = 0; }

  push(r: Resident, P: Float32Array, s: ItemState): boolean {
    if (r.gone || this.n >= this.cap || (this.tris + r.b.tris) * 3 > this.idx.length) return false;
    const soft = !!s.soft && !!this.soft?.ready && this.soft.n + r.b.index.length <= this.soft.idx.length;
    if (!(Number.isFinite(s.x + s.y + s.z + s.heading + s.scale + P[4]! + P[5]! + P[6]! + P[7]! + P[32 + 5]!) && s.scale > 0)) return false;
    const row = this.n++;
    this.tris += r.b.tris;
    if (this.list[row] !== r || !!this.softRows[row] !== soft) { this.list[row] = r; this.softRows[row] = soft; this.dirty = true; }
    if (soft) this.soft!.n += r.b.index.length;
    const D = this.inst;
    let o = row * ROW * 4;
    const put = (a: number, b: number, c: number, d: number) => { D[o] = a; D[o + 1] = b; D[o + 2] = c; D[o + 3] = d; o += 4; };
    put(s.x, s.y, s.z, s.heading); put(s.scale, r.first, s.fade, s.xfade); put(s.lean, s.slope, s.stoop, s.dy);
    put(s.sway[0]!, s.sway[1]!, s.sway[2]!, s.wet); put(s.r, s.g, s.b, s.indoor); put(s.skyVis, s.headScale, s.seed, s.detail); put(0, 0, s.seat, 0);
    o = (row * ROW + TINT0) * 4;
    for (let k = 0; k < 24; k += 3) put(s.tint[k]!, s.tint[k + 1]!, s.tint[k + 2]!, s.tint[k] !== 1 || s.tint[k + 1] !== 1 || s.tint[k + 2] !== 1 ? 1 : 0);
    o = (row * ROW + BONE0) * 4;
    for (let b = 0; b < NBONES; b++, o += 12) {
      if (b >= 22 && !(r.b.helpers & (1 << (b - 22)))) continue;
      const i = b * 8, x = P[i]!, y = P[i + 1]!, z = P[i + 2]!, w = P[i + 3]!;
      let tx = P[i + 4]!, ty = P[i + 5]!, tz = P[i + 6]!, k = 1;
      const m00 = 1 - 2 * (y * y + z * z), m01 = 2 * (x * y - z * w), m02 = 2 * (x * z + y * w);
      const m10 = 2 * (x * y + z * w), m11 = 1 - 2 * (x * x + z * z), m12 = 2 * (y * z - x * w);
      const m20 = 2 * (x * z - y * w), m21 = 2 * (y * z + x * w), m22 = 1 - 2 * (x * x + y * y);
      if (HEAD[b] && s.headScale !== 1) {
        // Scale about the head joint, as skinV does.
        k = s.headScale; const e = 1 - k;
        tx += e * (m01 * 1.535 + m02 * 0.01); ty += e * (m11 * 1.535 + m12 * 0.01); tz += e * (m21 * 1.535 + m22 * 0.01);
      }
      D[o] = m00 * k; D[o + 1] = m01 * k; D[o + 2] = m02 * k; D[o + 3] = tx;
      D[o + 4] = m10 * k; D[o + 5] = m11 * k; D[o + 6] = m12 * k; D[o + 7] = ty;
      D[o + 8] = m20 * k; D[o + 9] = m21 * k; D[o + 10] = m22 * k; D[o + 11] = tz;
    }
    return true;
  }

  end(): number {
    if (this.list.length !== this.n) { this.list.length = this.n; this.dirty = true; }
    const g = this.mesh.geometry, S = this.soft;
    this.mesh.visible = this.n > 0;
    if (S) { S.mesh.visible = S.depth.visible = S.n > 0; S.mesh.geometry.setDrawRange(0, S.n); }
    if (!this.n) {
      if (this.guard && !this.broken && !this.drawable && !this.warming) {
        // An empty triangle proves the program before anyone depends on it.
        this.idx[0] = this.idx[1] = this.idx[2] = 0; this.dirty = true;
        this.idxAttr.clearUpdateRanges(); this.idxAttr.addUpdateRange(0, 3); this.idxAttr.needsUpdate = true;
        g.setDrawRange(0, 3); this.mesh.visible = true;
        return 0;
      }
      g.setDrawRange(0, 0); return 0;
    }
    if (this.dirty) {
      let o = 0, q = 0;
      for (let r = 0; r < this.n; r++) {
        const I = this.list[r]!.b.index, base = r << 17;
        if (S && this.softRows[r]) for (let i = 0; i < I.length; i++) S.idx[q++] = base + I[i]!;
        else for (let i = 0; i < I.length; i++) this.idx[o++] = base + I[i]!;
      }
      if (S && q) { S.attr.clearUpdateRanges(); S.attr.addUpdateRange(0, q); S.attr.needsUpdate = true; }
      this.idxAttr.clearUpdateRanges(); this.idxAttr.addUpdateRange(0, o); this.idxAttr.needsUpdate = true;
      this.dirty = false;
    }
    g.setDrawRange(0, this.tris * 3 - (S?.n ?? 0));
    this.instTex.needsUpdate = true;
    return S?.n ? 3 : 1;
  }

  /** Prepare the blended pass. `warm` compiles its materials; until then fades stay dithered. */
  prepareSoft(warm: ((o: THREE.Object3D) => Promise<unknown>) | null) {
    if (this.soft) return;
    const idx = new Uint32Array(Math.min(this.idx.length, 3 * 80000));
    const attr = new THREE.BufferAttribute(idx, 1).setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.BufferGeometry(); g.setIndex(attr); g.setDrawRange(0, 0);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    // Depth first, then colour blended over it.
    const d = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
    d.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.U);
      s.vertexShader = inject(inject(s.vertexShader, 'common', GLSL.vertDepth), 'begin_vertex', 'chSkin(); transformed = gP;');
      s.fragmentShader = inject(inject(s.fragmentShader, 'common', GLSL.dpars), 'alphatest_fragment', GLSL.dmain);
    };
    d.customProgramCacheKey = () => 'characters-softdepth-v1';
    const depth = new THREE.Mesh(g, d), mesh = new THREE.Mesh(g, charMaterial(this.U, this.rich, true));
    mesh.onAfterRender = (...a) => this.mesh.onAfterRender(...a);
    depth.renderOrder = 3; mesh.renderOrder = 4; mesh.receiveShadow = true;
    depth.name = 'characters-soft-depth'; mesh.name = 'characters-soft';
    const S = (this.soft = { mesh, depth, idx, attr, n: 0, ready: !warm });
    for (const o of [depth, mesh]) {
      o.frustumCulled = false; o.matrixAutoUpdate = false; o.visible = false;
      o.userData.perfLayer = 'crowds'; o.userData.bake = { exclude: true };
      this.mesh.add(o);
    }
    if (warm) void Promise.all([warm(mesh), warm(depth)]).finally(() => { S.ready = true; });
  }

  dispose() {
    this.disposed = true;
    if (this.soft) { this.soft.mesh.geometry.dispose(); for (const o of [this.soft.mesh, this.soft.depth]) (o.material as THREE.Material).dispose(); }
    this.mesh.removeFromParent(); this.mesh.geometry.dispose();
    for (const d of [this.material, this.depth, this.storeTex, this.instTex, this.tex]) d?.dispose();
  }
}
