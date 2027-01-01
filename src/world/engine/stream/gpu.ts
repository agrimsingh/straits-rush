import * as THREE from 'three';
import type { WorldContext } from '../../../core/world-types';
import { borrow } from './borrow';
import { WAIT } from './scheduler';

type Ctx = Pick<WorldContext, 'renderer' | 'scene' | 'camera'> & Partial<Pick<WorldContext, 'services' | 'views'>>;

/** Observes which camera and target the pipeline is drawing the main scene with. */
export class SceneProbe {
  camera: THREE.Camera | null = null;
  target: THREE.WebGLRenderTarget | null | undefined;
  onPass: ((camera: THREE.Camera) => void) | null = null;
  onPassEnd: (() => void) | null = null;
  private restore: () => void;
  constructor(private ctx: Ctx) {
    const scene = ctx.scene, prev = scene.onBeforeRender;
    const self = this;
    const after = scene.onAfterRender;
    scene.onBeforeRender = function (this: THREE.Scene, ...args: any[]) {
      (prev as any).apply(this, args);
      const camera = args[2] as THREE.Camera, target = args[3];
      self.camera = camera;
      if (camera === self.ctx.camera) self.target = (target as any)?.isWebGLRenderTarget ? (target as unknown as THREE.WebGLRenderTarget) : null;
      self.onPass?.(camera);
    };
    const mine = scene.onBeforeRender;
    scene.onAfterRender = function (this: THREE.Scene, ...args: any[]) { self.onPassEnd?.(); (after as any).apply(this, args); };
    const mineAfter = scene.onAfterRender;
    this.restore = () => { if (scene.onBeforeRender === mine) scene.onBeforeRender = prev; if (scene.onAfterRender === mineAfter) scene.onAfterRender = after; };
  }
  dispose() { this.restore(); }

  targetForCompile(fallback: THREE.WebGLRenderTarget): THREE.WebGLRenderTarget | null {
    const p: any = this.ctx.services?.get('pipeline');
    if (p && 'prewarmTarget' in p) return p.prewarmTarget;
    const rs: any = this.ctx.services?.get('render');
    if (this.target !== undefined) return this.target;
    if (rs?.pipeline) return rs.pipeline.post ? fallback : null;
    // Before the first frame: the built-in pipeline draws to the canvas, custom ones to a float target.
    const systems: any[] | undefined = (this.ctx.services?.get('game') as any)?.systems;
    const post = systems?.find((s) => s.slot === 'post');
    return post && !post.stub ? fallback : null;
  }
}

interface Slice { buffer: WebGLBuffer; data: Uint8Array; offset: number }
const SLICE = 512 * 1024;
const defaultUpload = THREE.BufferAttribute.prototype.onUploadCallback;

const drawable = (o: any): boolean => !!(o.isMesh || o.isLine || o.isPoints) && !!o.geometry;
const mats = (m: THREE.Material | THREE.Material[]) => (Array.isArray(m) ? m : [m]);

const noop = () => {};
const bufOf = (a: any) => (a.isInterleavedBufferAttribute ? a.data : a);
function hasHook(o: any) {
  const g = o.geometry;
  if (g.index && g.index.onUploadCallback !== defaultUpload) return true;
  for (const k in g.attributes) {
    const a = bufOf(g.attributes[k]);
    if (a.isGLBufferAttribute || a.onUploadCallback !== (a.isInterleavedBuffer ? THREE.InterleavedBuffer.prototype.onUploadCallback : defaultUpload)) return true;
  }
  return false;
}
function geoBytes(o: any) {
  let n = (o.geometry.attributes.position ? bufOf(o.geometry.attributes.position).array?.byteLength ?? 0 : 0) * 3;
  if (o.isInstancedMesh) n += o.instanceMatrix.array.byteLength;
  return n;
}

/** Sliced geometry upload and non-blocking shader prewarm. */
export class GpuPrep {
  private gl: WebGL2RenderingContext;
  private stage = new THREE.Group();
  private tiny = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  private probeMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false });
  private cam = new THREE.PerspectiveCamera();
  private warmed = new WeakMap<THREE.Material, Map<string, any>>();
  private textured = new WeakSet<THREE.Texture>();
  frameBytes = 0;
  bytesPerFrame = 4 * 1024 * 1024;
  /** When true, slicing and waiting are skipped. */
  immediate = false;
  totalUploaded = 0;
  compiled = 0;
  private keepers = new Map<string, THREE.Material>();

  constructor(private ctx: Ctx, readonly probe: SceneProbe) { this.gl = ctx.renderer.getContext() as WebGL2RenderingContext; }

  beginFrame() { this.frameBytes = 0; }

  private signature(o: any, m: THREE.Material) {
    const g = o.geometry as THREE.BufferGeometry;
    const col = g.attributes.color;
    return `${m.version}|${o.isInstancedMesh ? (o.instanceColor ? 2 : 1) : 0}${o.isSkinnedMesh ? 's' : ''}${o.isBatchedMesh ? 'b' : ''}${o.receiveShadow ? 'r' : ''}|${col?.itemSize ?? 0}${g.attributes.uv ? 'u' : ''}${g.attributes.tangent ? 't' : ''}${g.attributes.uv1 ? '1' : ''}|${this.ctx.renderer.shadowMap.enabled ? 1 : 0}|${this.ctx.scene.environment ? 1 : 0}|${this.ctx.scene.fog ? 1 : 0}`;
  }

  /** Compile every unseen material variant under root and wait, without timers, until linked. */
  *compile(root: THREE.Object3D): Generator<unknown> {
    const r = this.ctx.renderer;
    const fresh: [any, THREE.Material, string][] = [];
    const waiting: any[] = [];
    const seen = new Set<string>();
    root.traverse((o: any) => {
      if (!drawable(o) || !o.material) return;
      for (const m of mats(o.material)) {
        if (!m.visible) continue;
        const sig = this.signature(o, m), w = this.warmed.get(m);
        if (w?.has(sig)) { const p = w.get(sig); if (p) waiting.push(p); continue; }
        const k = m.id + ':' + sig;
        if (seen.has(k)) continue;
        seen.add(k); fresh.push([o, m, sig]);
      }
    });
    if (fresh.length) {
      const group = new THREE.Group(), undo: (() => void)[] = [];
      // One object may own several materials, so compile in rounds with distinct objects.
      const rounds: (typeof fresh)[] = [];
      for (const f of fresh) { let rd = rounds.find((x) => !x.some((y) => y[0] === f[0])); if (!rd) rounds.push((rd = [])); rd.push(f); }
      const prev = r.getRenderTarget();
      try {
        r.setRenderTarget(this.probe.targetForCompile(this.tiny));
        for (const rd of rounds) {
          for (const [o, m] of rd) borrow(o, { material: m }, group.children, undo);
          r.compile(group, this.ctx.camera, this.ctx.scene);
          while (undo.length) undo.pop()!();
          group.children.length = 0;
        }
      } finally { while (undo.length) undo.pop()!(); r.setRenderTarget(prev); group.children.length = 0; }
      for (const [, m, sig] of fresh) {
        const p = (r.properties.get(m) as any).currentProgram ?? null;
        let w = this.warmed.get(m);
        if (!w) this.warmed.set(m, (w = new Map()));
        w.set(sig, p);
        if (p) waiting.push(p);
        this.compiled++;
      }
      yield 0.5;
    }
    for (let i = 0; i < 300 && !this.immediate && waiting.length; i++) {
      // A program released meanwhile is no longer listed and must not be polled.
      const live = r.info.programs as any[];
      if (!waiting.some((p) => p.isReady && live.includes(p) && !p.isReady())) break;
      yield WAIT;
    }
  }

  /** Put geometry and textures on the GPU in bounded slices. */
  *upload(root: THREE.Object3D, releaseCpu = false): Generator<unknown> {
    const list: any[] = [];
    root.traverse((o: any) => { if (drawable(o) && !o.isBatchedMesh) list.push(o); });
    let batch: any[] = [], size = 0;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      batch.push(o); size += geoBytes(o);
      const solo = size > SLICE || hasHook(o) || (list[i + 1] && hasHook(list[i + 1]));
      if (!solo && i < list.length - 1 && batch.length < 24) continue;
      while (!this.immediate && this.frameBytes >= this.bytesPerFrame) yield WAIT;
      const before = this.totalUploaded;
      const slices = this.create(batch);
      if (this.totalUploaded > before) yield 0.05 + (this.totalUploaded - before) / 4e6;
      for (const s of slices) {
        while (s.offset < s.data.length) {
          if (!this.immediate && this.frameBytes >= this.bytesPerFrame) yield WAIT;
          const end = this.immediate ? s.data.length : Math.min(s.data.length, s.offset + SLICE);
          this.gl.bindBuffer(this.gl.COPY_WRITE_BUFFER, s.buffer);
          this.gl.bufferSubData(this.gl.COPY_WRITE_BUFFER, s.offset, s.data, s.offset, end - s.offset);
          this.gl.bindBuffer(this.gl.COPY_WRITE_BUFFER, null);
          this.count(end - s.offset);
          const n = end - s.offset; s.offset = end;
          yield 0.05 + n / 4e6;
        }
      }
      if (releaseCpu) for (const x of batch) if (!x.geometry.userData?.shared) for (const k in x.geometry.attributes) { const a = x.geometry.attributes[k]; if (a.isBufferAttribute) a.array = null; }
      batch = []; size = 0;
    }
    const tex: THREE.Texture[] = [];
    const seenM = new Set<THREE.Material>();
    for (const o of list) for (const m of mats(o.material)) {
      if (seenM.has(m)) continue;
      seenM.add(m);
      for (const k in m) {
        const t = (m as any)[k];
        if (t?.isTexture && !t.isRenderTargetTexture && !this.textured.has(t) && t.version > 0) { this.textured.add(t); tex.push(t); }
      }
    }
    for (const t of tex) {
      while (!this.immediate && this.frameBytes >= this.bytesPerFrame) yield WAIT;
      this.ctx.renderer.initTexture(t);
      const img: any = t.image, n = (t.mipmaps?.[0] as any)?.data?.byteLength ?? img?.data?.byteLength ?? (img?.width ?? 0) * (img?.height ?? 0) * 4;
      this.count(n);
      yield 0.2 + n / 8e6;
    }
  }

  private count(n: number) { this.frameBytes += n; this.totalUploaded += n; }

  /** Make three allocate and own the GPU buffers, deferring the contents of large ones. */
  private create(batch: any[]): Slice[] {
    const r = this.ctx.renderer, gl = this.gl;
    const out: Slice[] = [];
    const defer = !this.immediate && !batch.some(hasHook);
    const orig = gl.bufferData, create = gl.createBuffer, own = Object.prototype.hasOwnProperty;
    const hadData = own.call(gl, 'bufferData'), hadCreate = own.call(gl, 'createBuffer');
    // three creates, binds and fills each buffer back to back; tracking creation avoids a synchronous getParameter.
    let last: WebGLBuffer | null = null;
    if (defer) (gl as any).createBuffer = function () { return (last = create.call(gl)); };
    const self = this;
    const info = r.info.render, calls = info.calls, tris = info.triangles, lines = info.lines, points = info.points, fr = info.frame;
    const prev = r.getRenderTarget(), auto = r.autoClear, shadow = r.shadowMap.autoUpdate, reset = r.info.autoReset;
    const undo: (() => void)[] = [];
    const saved = batch.map((o) => { const c = o.geometry.drawRange.count; o.geometry.drawRange.count = 0; borrow(o, { material: this.probeMat, onBeforeRender: noop, onAfterRender: noop, parent: null }, this.stage.children, undo); return c; });
    (gl as any).bufferData = function (target: number, data: any, usage: number) {
      if (!ArrayBuffer.isView(data) || arguments.length > 3) return (orig as any).apply(gl, arguments);
      if (!last || !defer || data.byteLength <= SLICE / 2 || (target !== gl.ARRAY_BUFFER && target !== gl.ELEMENT_ARRAY_BUFFER) || usage !== gl.STATIC_DRAW) { self.count(data.byteLength); return (orig as any).call(gl, target, data, usage); }
      (orig as any).call(gl, target, data.byteLength, usage);
      const buffer = last; last = null;
      out.push({ buffer, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength), offset: 0 });
    };
    try {
      r.info.autoReset = false; r.autoClear = false; r.shadowMap.autoUpdate = false;
      r.setRenderTarget(this.tiny);
      r.render(this.stage, this.cam);
    } finally {
      if (hadData) (gl as any).bufferData = orig; else delete (gl as any).bufferData;
      if (hadCreate) (gl as any).createBuffer = create; else delete (gl as any).createBuffer;
      for (let i = batch.length - 1; i >= 0; i--) batch[i].geometry.drawRange.count = saved[i];
      while (undo.length) undo.pop()!();
      this.stage.children.length = 0;
      r.setRenderTarget(prev); r.autoClear = auto; r.shadowMap.autoUpdate = shadow; r.info.autoReset = reset;
      info.calls = calls; info.triangles = tris; info.lines = lines; info.points = points;
      // Keep the frame counter moving so three never skips a later update in the same frame.
      info.frame = Math.max(info.frame, fr);
    }
    return out;
  }

  /** Hold on to one owner per program so evicting every tile doesn't force a recompile. */
  retire(root: THREE.Object3D) {
    root.traverse((o: any) => {
      if (!o.material) return;
      for (const m of mats(o.material)) {
        if (m.userData?.shared) continue;
        const key = (this.ctx.renderer.properties.get(m) as any).currentProgram?.cacheKey;
        if (key && !this.keepers.has(key) && this.keepers.size < 64) { this.keepers.set(key, m); m.userData.shared = true; }
      }
    });
  }

  dispose() {
    for (const m of this.keepers.values()) m.dispose();
    this.keepers.clear(); this.tiny.dispose(); this.probeMat.dispose();
  }
}
