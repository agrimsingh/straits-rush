/** Issue compiles through three.js with the render state the active pipeline uses. */
import * as THREE from 'three';
import type { PrewarmPass } from './index';
import { sourceHold, sourceIds, type SourceHold } from './sources';
import { isEmpty, lendStandIn } from './standIn';
import { objectFlags, propsFlags, type Drawable, type Variant } from './variants';

export interface GlProgram { id: number; name: string; cacheKey: string; usedTimes: number; isReady?(): boolean }

/** What the main scene pass renders into. */
export interface OutputState { offscreen: boolean; toneMapping: THREE.ToneMapping; type?: THREE.TextureDataType; format?: number; samples?: number; stencil?: boolean }

type Item = { o: Drawable; m: THREE.Material };
const stateOf = (t: THREE.WebGLRenderTarget): OutputState => ({ offscreen: true, toneMapping: THREE.NoToneMapping, type: t.texture.type, format: t.texture.format, samples: t.samples, stencil: t.stencilBuffer });
const OP = THREE.Object3D.prototype, MP = THREE.Material.prototype;
/** Only draw plain objects that have no callbacks of their own and need no extra passes. */
const safeToDraw = ({ o, m }: Item) =>
  o.onBeforeRender === OP.onBeforeRender && o.onAfterRender === OP.onAfterRender && m.onBeforeRender === MP.onBeforeRender &&
  !((m as THREE.MeshPhysicalMaterial).transmission > 0) && (!o.isSkinnedMesh || !!(o as unknown as THREE.SkinnedMesh).skeleton) &&
  !!o.geometry.attributes.position;

/** True when `p` is ready, or when three freed it because it was not pinned. */
const settled = (p: GlProgram) => p.usedTimes === 0 || (p.isReady?.() ?? true);

const FLIP: Record<number, THREE.Side> = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };

/** Stands in for a subtree so unrelated objects share one light setup per compile call. */
class Chunk extends THREE.Object3D {
  items: { o: THREE.Object3D & { material?: any }; m: THREE.Material }[] = [];
  override traverseVisible() { /* lights come from the target scene only */ }
  override traverse(cb: (o: THREE.Object3D) => void) {
    for (const { o, m } of this.items) {
      const prev = o.material;
      o.material = m;
      try { cb(o); } finally { o.material = prev; }
    }
  }
}

export class GlBackend {
  output: OutputState;
  pinned = new Set<GlProgram>();
  private sources: SourceHold;
  /** Highest program id seen; ids only grow. */
  lastId = -1;
  created = 0;
  lights: THREE.Light[] = [];
  readonly parallel: boolean;
  private chunk = new Chunk();
  private probeTarget = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  private shadowScene = new THREE.Scene();
  private replicas = new Set<THREE.Material>();
  warmDraw = true;
  /** While set, warm draws wait here for `releaseDraws()`. */
  held: Item[] | null = null;
  draws = 0;
  /** When set, warm draws from every batch share one queue and go out this many at a time. */
  drawGroup = 0;
  private line: { items: Item[]; at: number; done: () => void }[] = [];
  private draining = false;
  private drawn = new Set<number>();
  private stage = new THREE.Scene();
  private stageTarget: THREE.WebGLRenderTarget | null = null;
  private stageKey = '';
  private none: THREE.Object3D[] = [];
  private compiledAt = new WeakMap<THREE.Material, number>();
  private litGen = new WeakMap<THREE.Material, number>();
  private gen = 0;
  private relit = false;
  private sig = '';
  /** Set by the owner to attribute programs created outside the backend. */
  onForeign?: (p: GlProgram[]) => void;

  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: () => THREE.Camera, private maxPinned = 400) {
    this.sources = sourceHold(r);
    this.parallel = r.extensions.has('KHR_parallel_shader_compile');
    this.output = { offscreen: false, toneMapping: r.toneMapping };
    const fwd = (cb: (o: THREE.Object3D) => void) => { for (const l of this.lights) cb(l); };
    this.shadowScene.traverseVisible = fwd;
    this.stage.matrixWorldAutoUpdate = false;
    this.syncIds();
  }

  programs(): GlProgram[] { return (this.r.info.programs ?? []) as unknown as GlProgram[]; }

  /** Collect programs created since the last call. */
  syncIds(out?: GlProgram[]): GlProgram[] {
    const list = this.programs(), res = out ?? [];
    let max = this.lastId;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      if (p.id > this.lastId) { res.push(p); if (p.id > max) max = p.id; }
    }
    this.lastId = max;
    return res;
  }

  pin(p: GlProgram) {
    if (this.pinned.has(p) || this.pinned.size >= this.maxPinned || typeof p.usedTimes !== 'number') return;
    // A custom program whose source ids are not held could never be found again.
    if (sourceIds(p) && !this.sources.has(p)) return;
    p.usedTimes++; // an extra reference three will never release
    this.pinned.add(p);
  }

  private holdSources(m: THREE.Material) {
    if (this.pinned.size >= this.maxPinned || !(m as THREE.ShaderMaterial).isShaderMaterial) return;
    const p = this.props(m).currentProgram as GlProgram | undefined;
    if (p) this.sources.hold(m, p);
  }

  scanLights(cam = this.camera()): string {
    const ls: THREE.Light[] = [];
    let sig = '';
    this.scene.traverseVisible((o) => {
      if ((o as THREE.Light).isLight && o.layers.test(cam.layers)) { ls.push(o as THREE.Light); sig += o.type + (o.castShadow ? '*' : '') + ','; }
    });
    this.lights = ls;
    const s = this.scene;
    const full = `${sig}|${s.fog?.constructor.name}|${s.environment ? s.environment.mapping + ':' + (s.environment.image as any)?.height : ''}|${this.r.shadowMap.enabled}${this.r.shadowMap.type}|${this.output.offscreen ? 'o' : this.output.toneMapping}`;
    if (full !== this.sig) {
      if (this.sig && full.split('|')[0] + full.split('|')[3] !== this.sig.split('|')[0] + this.sig.split('|')[3]) { this.gen++; this.relit = true; }
      this.sig = full;
    }
    return full;
  }

  private props(m: THREE.Material): any { return this.r.properties.get(m); }

  /** True when three would draw this pair without building a program. */
  isReady(v: Variant): boolean {
    if (v.shadow) return false;
    const p = this.props(v.material);
    if (!p.currentProgram) return false;
    // Skipping matching pairs also keeps whichever variant the real draw chose (e.g. for geometry without normals).
    if (p.__version !== undefined && p.__version !== v.material.version) return false;
    if (p.__version === undefined && this.compiledAt.get(v.material) !== v.material.version) return false;
    const m = v.material as any, s = this.scene;
    const env = m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial ? s.environment : null;
    // After the light rig changes, already drawn materials must be rebuilt too.
    if (this.relit && p.needsLights && this.litGen.get(v.material) !== this.gen) return false;
    return propsFlags(p) === objectFlags(v.object, v.material) && (p.environment ?? null) === (env ?? null) && (m.fog !== true || p.fog === s.fog) && this.matchesOutput(p, v.material);
  }

  private matchesOutput(p: any, m: THREE.Material) {
    const tm = !this.output.offscreen && m.toneMapped ? this.output.toneMapping : THREE.NoToneMapping;
    const cs = this.output.offscreen ? THREE.ColorManagement.workingColorSpace : this.r.outputColorSpace;
    return p.toneMapping === tm && p.outputColorSpace === cs;
  }

  private depthMaterial(v: Variant): THREE.Material {
    const o = v.object, m = v.material as any;
    const custom = v.shadow === 'distance' ? o.customDistanceMaterial : o.customDepthMaterial;
    // Mirrors WebGLShadowMap.getDepthMaterial.
    const d: any = custom ?? (v.shadow === 'distance' ? new THREE.MeshDistanceMaterial() : new THREE.MeshDepthMaterial());
    d.visible = m.visible; d.linewidth = m.linewidth;
    d.wireframe = m.wireframe;
    d.side = this.r.shadowMap.type === THREE.VSMShadowMap ? (m.shadowSide ?? m.side) : (m.shadowSide ?? FLIP[m.side]);
    d.alphaMap = m.alphaMap ?? null;
    d.alphaTest = m.alphaToCoverage === true ? 0.5 : m.alphaTest;
    d.map = m.map ?? null;
    d.clipShadows = m.clipShadows;
    d.clippingPlanes = m.clippingPlanes;
    d.clipIntersection = m.clipIntersection;
    d.displacementMap = m.displacementMap ?? null;
    d.displacementScale = m.displacementScale;
    d.displacementBias = m.displacementBias;
    if (!custom) this.replicas.add(d);
    return d;
  }

  private compile(items: Item[], target: THREE.Scene, offscreen: boolean, tm: THREE.ToneMapping, cam?: THREE.Camera): Promise<unknown> {
    const r = this.r, prevT = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel(), prevTM = r.toneMapping;
    const own = Object.prototype.hasOwnProperty.call(target, 'traverseVisible'), prevTV = target.traverseVisible;
    this.chunk.items = items;
    try {
      // The light set was gathered once for this job; avoid walking the city per chunk.
      if (!cam) target.traverseVisible = (cb) => { for (const l of this.lights) cb(l); };
      r.setRenderTarget(offscreen ? this.probeTarget : null);
      r.toneMapping = tm;
      return r.compileAsync(this.chunk, cam ?? this.camera(), target);
    } finally {
      r.toneMapping = prevTM;
      r.setRenderTarget(prevT, face, mip);
      if (!cam) { if (own) target.traverseVisible = prevTV; else delete (target as any).traverseVisible; }
      this.chunk.items = [];
    }
  }

  /** `linkOnly` skips the blocking uniform lookup and first draw, leaving them to the real draw. */
  issue(batch: Variant[], linkOnly = false): Promise<void> {
    const foreign = this.syncIds();
    if (foreign.length) this.onForeign?.(foreign);
    const color: Item[] = [], depth: Item[] = [], side: { pass: PrewarmPass; out: OutputState; item: Item }[] = [];
    for (const v of batch) {
      if (v.pass) { const t = v.pass.target(); if (t) side.push({ pass: v.pass, out: stateOf(t), item: { o: v.object, m: v.material } }); }
      else if (v.shadow) depth.push({ o: v.object, m: this.depthMaterial(v) });
      else color.push({ o: v.object, m: v.material });
    }
    const waits: Promise<unknown>[] = [];
    let fresh: GlProgram[] = [];
    try {
      if (color.length) waits.push(this.compile(color, this.scene, this.output.offscreen, this.output.toneMapping));
      if (depth.length) waits.push(this.compile(depth, this.shadowScene, true, THREE.NoToneMapping));
      for (const { pass, item } of side) waits.push(this.compile([item], pass.scene as THREE.Scene, true, THREE.NoToneMapping, pass.camera));
    } finally {
      fresh = this.syncIds();
      this.created += fresh.length;
      for (const { m } of color) this.holdSources(m);
      for (const { m } of depth) this.holdSources(m);
      for (const { item } of side) this.holdSources(item.m);
      for (const p of fresh) this.pin(p);
      // Also retain programs that already existed: they are what this content relies on.
      for (const { m } of color) {
        const p = this.props(m).currentProgram; if (p) this.pin(p);
        this.compiledAt.set(m, m.version); this.litGen.set(m, this.gen);
      }
    }
    const all = waits.length ? Promise.all(waits) : Promise.resolve();
    return all.then(() => this.ready(fresh)).then(() => {
      let fence: Promise<void> | undefined;
      if (linkOnly) { for (const { m } of depth) if (this.replicas.delete(m)) { const p = this.props(m).currentProgram; if (p) this.pin(p); m.dispose(); } return; }
      // Uniform lookup is otherwise paid on first draw.
      for (const p of fresh) if (p.usedTimes !== 0) (p as any).getUniforms?.();
      if (this.held) { if (this.held.length < 512) this.held.push(...color); }
      else if (this.warmDraw && this.output.offscreen && color.length) {
        fence = this.warm(color);
      }
      if (this.warmDraw && side.length) {
        try {
          let drew = false;
          for (const { pass, out, item } of side) drew = this.drawOnce([item], pass, out) || drew;
          if (drew && !fence) fence = this.fence();
        } catch (err) { this.warmDraw = false; console.warn('[perf] warm draw disabled', err); }
      }
      for (const { m } of depth) if (this.replicas.delete(m)) {
        const p = this.props(m).currentProgram;
        if (p) this.pin(p);
        m.dispose(); // the program itself stays pinned
      }
      return fence;
    });
  }

  /** Run the warm draws that were held, for the items `keep` accepts. */
  releaseDraws(keep: (o: THREE.Object3D) => boolean = () => true): Promise<void> {
    const items = this.held?.filter((i) => keep(i.o));
    this.held = null;
    if (!items?.length || !this.warmDraw || !this.output.offscreen) return Promise.resolve();
    return this.warm(items) ?? Promise.resolve();
  }

  private warm(items: Item[]): Promise<void> | undefined {
    if (this.drawGroup > 0) {
      const fresh = items.filter(({ m }) => { const p = this.props(m).currentProgram as GlProgram | undefined; return !!p && !this.drawn.has(p.id); });
      if (!fresh.length) return undefined;
      return new Promise((done) => { this.line.push({ items: fresh, at: 0, done }); void this.drain(); });
    }
    try { if (this.drawOnce(items)) return this.fence(); } catch (err) { this.warmDraw = false; console.warn('[perf] warm draw disabled', err); }
    return undefined;
  }

  /** One group of warm draws on the GPU at a time. */
  private async drain() {
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.line.length) {
        const group: Item[] = [], ended: (() => void)[] = [];
        while (this.line.length && group.length < this.drawGroup) {
          const j = this.line[0], it = j.items[j.at++];
          const p = it && (this.props(it.m).currentProgram as GlProgram | undefined);
          if (it && p && !this.drawn.has(p.id)) group.push(it);
          if (j.at >= j.items.length) { this.line.shift(); ended.push(j.done); }
        }
        let drew = false;
        if (this.warmDraw && group.length) try { drew = this.drawOnce(group); } catch (err) { this.warmDraw = false; console.warn('[perf] warm draw disabled', err); }
        if (drew) await this.fence(500);
        // Without parallel compiles the next group would otherwise follow in the same task.
        else if (!this.parallel && group.length && this.line.length) await new Promise((ok) => setTimeout(ok, 0));
        for (const e of ended) e();
      }
    } finally { this.draining = false; }
  }

  /** The pipeline is built on the GPU process; wait for that without blocking. */
  private fence(polls = 200): Promise<void> {
    const gl = this.r.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) return Promise.resolve();
    gl.flush();
    return new Promise((res) => {
      let n = 0;
      const poll = () => {
        if (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED && n++ < polls && !gl.isContextLost()) { setTimeout(poll, 8); return; }
        gl.deleteSync(sync); res();
      };
      setTimeout(poll, 4);
    });
  }

  private ready(ps: GlProgram[]): Promise<void> {
    if (!this.parallel || ps.every(settled)) return Promise.resolve();
    return new Promise((res) => { const t = () => (ps.every(settled) ? res() : setTimeout(t, 10)); setTimeout(t, 10); });
  }

  /**
   * ANGLE builds the native GPU pipeline on the first draw. Issue that draw once per program into a
   * 4 px target matching the scene target's format, leaving the frame, shadow maps and scene graph alone.
   */
  private drawOnce(items: Item[], pass?: PrewarmPass, out = this.output): boolean {
    const r = this.r, sm = r.shadowMap, src = (pass?.scene ?? this.scene) as THREE.Scene, cam = pass?.camera ?? this.camera();
    if (sm.needsUpdate) return false;
    const pick: Item[] = [], used = new Set<Drawable>();
    for (const it of items) {
      const p = this.props(it.m).currentProgram as GlProgram | undefined;
      if (!p || this.drawn.has(p.id) || used.has(it.o) || !it.o.layers.test(cam.layers) || !safeToDraw(it)) continue;
      this.drawn.add(p.id); used.add(it.o); pick.push(it);
    }
    if (!pick.length) return false;
    const { type = THREE.HalfFloatType, format = THREE.RGBAFormat, samples = 0, stencil = false } = out;
    const key = `${type}/${format}/${samples}/${stencil}`;
    if (!this.stageTarget || key !== this.stageKey) {
      this.stageTarget?.dispose();
      this.stageTarget = new THREE.WebGLRenderTarget(4, 4, { type, format: format as THREE.PixelFormat, samples, stencilBuffer: stencil });
      this.stageKey = key;
    }
    const st = this.stage;
    st.environment = src.environment ?? null; st.fog = src.fog ?? null;
    if (src.isScene) { st.environmentIntensity = src.environmentIntensity; st.environmentRotation.copy(src.environmentRotation); }
    const saved = pick.map(({ o, m }) => {
      const s = { o, m: o.material, visible: o.visible, culled: o.frustumCulled, children: o.children, undo: isEmpty(o) ? lendStandIn(o, cam) : null };
      o.material = m; o.visible = true; o.frustumCulled = false; o.children = this.none;
      return s;
    });
    st.children = [...(pass ? [] : this.lights), ...pick.map((i) => i.o)];
    const prevT = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
    const auto = sm.autoUpdate, reset = r.info.autoReset, clear = r.autoClear;
    const { calls, triangles, points, lines } = r.info.render;
    try {
      sm.autoUpdate = false; r.info.autoReset = false; r.autoClear = true;
      r.setRenderTarget(this.stageTarget);
      r.render(st, cam);
      this.draws += pick.length;
    } finally {
      sm.autoUpdate = auto; r.info.autoReset = reset; r.autoClear = clear;
      Object.assign(r.info.render, { calls, triangles, points, lines });
      r.setRenderTarget(prevT, face, mip);
      st.children = []; st.environment = null; st.fog = null;
      for (const s of saved) { s.undo?.(); s.o.material = s.m; s.o.visible = s.visible; s.o.frustumCulled = s.culled; s.o.children = s.children; }
      const extra = this.syncIds();
      this.created += extra.length;
      for (const p of extra) { this.pin(p); this.drawn.add(p.id); }
    }
    return true;
  }

  dispose() {
    this.warmDraw = false;
    this.stageTarget?.dispose();
    this.probeTarget.dispose();
    for (const m of this.replicas) m.dispose();
    this.replicas.clear();
  }
}
