import * as THREE from 'three';
import type { WorldContext } from '../../core/world-types';
import { describeProgram, findOwners, type Blame } from './blame';
import { GlBackend, type GlProgram } from './glBackend';
import { emptyResult, emptyStats, type PrewarmBackend, type PrewarmContent, type PrewarmFactory, type PrewarmHub, type PrewarmOptions, type PrewarmPass, type PrewarmResult, type PrewarmService, type PrewarmStats, type PrewarmStatus } from './index';
import { WarmQueue, withTimeout } from './queue';
import { collectVariants, SceneScanner, shadowKinds, type Drawable, type Variant } from './variants';

export const LIMITS = {
  defaultWaitMs: 5000,
  /** Longest a race start is held. */
  loadWaitMs: 2500,
  /** Longest `settle` is held afterwards for content streamed in during loading. */
  settleWaitMs: 1500,
  /** Grace after loading before new programs count as late. */
  minGraceMs: 500, maxGraceMs: 5000,
  playSliceMs: 2, loadSliceMs: 8,
  scanNodes: 300, scanEvery: 3, maxAutoQueue: 500,
};

const now = () => performance.now();
const nextTick = () => new Promise<void>((r) => setTimeout(r, 0));

export class Warmer implements PrewarmBackend, PrewarmService {
  readonly gl: GlBackend;
  readonly queue: WarmQueue<Variant>;
  private st = emptyStats(true);
  private memo = new Set<string>();
  private sig = '';
  private sigAt = -1e9;
  private scanner: SceneScanner;
  private found: THREE.Object3D[] = [];
  private flushScheduled = false;
  /** Lighting signature each factory was last compiled under. Its sample objects are not retained. */
  private built = new Map<string, string>();
  private building = new Map<string, Promise<void>>();
  private started = false;
  private frustum = new THREE.Frustum();
  private mat = new THREE.Matrix4();
  private loading = true;
  private armed = false;
  private graceFrom = 0;
  private rescan = false;
  private frames = 0;
  private lastFrame = 0;
  private unsettled: GlProgram[] = [];
  private observed = false;
  private disposed = false;
  /** Deadline for holding settle; 0 = unused in this load, -1 = spent or not offered. */
  private holdUntil = -1;
  private holding = false;
  private early: [THREE.Object3D, PrewarmOptions][] = [];
  private cleanup: (() => void)[] = [];
  /** While set, requests go here and automatic warming pauses. The next loadScene() picks up whatever is left. */
  delegate: ((o: THREE.Object3D, opts: PrewarmOptions) => Promise<PrewarmResult>) | null = null;

  constructor(private ctx: WorldContext, private hub: PrewarmHub) {
    this.gl = new GlBackend(ctx.renderer, ctx.scene, () => this.cam(), 500);
    this.gl.onForeign = (ps) => { this.unsettled.push(...ps); };
    if (ctx.services?.get('firstDraws')) this.gl.drawGroup = 4;
    // A warm draw can hold up the GPU process for hundreds of milliseconds, which shows as a stall in the menu.
    if (ctx.params?.menu && !ctx.sandbox) {
      this.gl.held = [];
      // Give the loading screen a moment to paint, then overlap the draws with loading.
      this.cleanup.push(ctx.events.on('ui:screen', (e) => { if (e.screen === 'loading' && this.gl.held) setTimeout(() => { if (!this.disposed) void this.gl.releaseDraws((o) => this.inScene(o)); }, 100); }));
    }
    this.queue = new WarmQueue<Variant>({ issue: (b) => this.issue(b) }, { sliceMs: LIMITS.loadSliceMs, maxInflight: 1, batchTimeoutMs: 4000 });
    if (!this.gl.parallel) this.queue.maxChunk = 1;
    this.scanner = new SceneScanner(ctx.scene);
    this.setLoading(true);
    this.inferOutput();
    this.observe();
    this.watchRenders();
    // Tiles and landmarks land asynchronously between frames, notably while `settle` runs.
    const onAdd = (e: { child: THREE.Object3D }) => { if (this.scanner.claim(e.child)) this.found.push(e.child); this.scheduleFlush(); };
    for (const root of [ctx.cityRoot, ...ctx.cityRoot.children, (ctx.streamer as { root?: THREE.Object3D }).root]) {
      if (!root?.isObject3D) continue;
      root.addEventListener('childadded', onAdd);
      this.cleanup.push(() => root.removeEventListener('childadded', onAdd));
    }
    this.cleanup.push(ctx.events.on('tile:loaded', () => this.holdSettle()));
  }

  private cam(): THREE.Camera { return this.ctx.views[0]?.camera ?? this.ctx.camera; }

  // ---------- output state ----------
  /** Post pipelines draw the scene offscreen. The first real frame confirms or corrects this. */
  private inferOutput() {
    if (this.observed) return;
    const r = this.ctx.renderer;
    const post = this.ctx.services.get<{ pipeline?: { post?: unknown } }>('render')?.pipeline?.post;
    const hdr = r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float');
    this.gl.output = { offscreen: !!post && hdr && this.ctx.views.length <= 1, toneMapping: r.toneMapping, type: THREE.HalfFloatType };
  }

  private observe() {
    const s = this.ctx.scene, own = Object.prototype.hasOwnProperty.call(s, 'onBeforeRender'), prev = s.onBeforeRender;
    const hook = ((r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, ...rest: unknown[]) => {
      (prev as (...a: unknown[]) => void).call(s, r, scene, camera, ...rest);
      if (r !== this.ctx.renderer || camera !== this.cam() || s.overrideMaterial) return;
      const t = r.getRenderTarget() as (THREE.WebGLRenderTarget & { isXRRenderTarget?: boolean }) | null;
      const offscreen = !!t && !t.isXRRenderTarget, o = this.gl.output;
      if (!this.observed || o.offscreen !== offscreen || o.toneMapping !== r.toneMapping) {
        this.observed = true;
        this.gl.output = { offscreen, toneMapping: r.toneMapping, type: t?.texture.type, format: t?.texture.format, samples: t?.samples, stencil: t?.stencilBuffer };
        this.sigAt = -1e9;
      }
    }) as unknown as typeof prev;
    s.onBeforeRender = hook;
    this.cleanup.push(() => { if (s.onBeforeRender === hook) { if (own) s.onBeforeRender = prev; else delete (s as any).onBeforeRender; } });
  }

  private owners = new Map<number, Blame>();

  /** Attribute programs created by any render pass, including off-scene passes such as bakes and wakes. */
  private watchRenders() {
    const r = this.ctx.renderer, orig = r.render;
    const props = (m: THREE.Material) => r.properties.get(m);
    const tail = () => { const l = this.gl.programs(); return l.length ? l[l.length - 1].id * 65536 + (l.length & 0xffff) : -1; };
    const hook: typeof orig = (scene, camera) => {
      if (!this.armed) return orig.call(r, scene, camera);
      const before = tail();
      orig.call(r, scene, camera);
      if (tail() === before) return;
      const fresh = new Set<number>(), floor = this.gl.lastId;
      for (const p of this.gl.programs()) if (p.id > floor && !this.owners.has(p.id)) fresh.add(p.id);
      if (!fresh.size) return;
      const main = scene === this.ctx.scene;
      const where = main ? (camera === this.cam() ? '' : ' (secondary pass)') : ` (pass ${(r.getRenderTarget()?.texture as THREE.Texture | undefined)?.name || 'offscreen'})`;
      findOwners(scene, fresh, props, this.owners, where);
    };
    r.render = hook;
    this.cleanup.push(() => { if (r.render === hook) r.render = orig; });
  }

  private refresh(force = false) {
    const t = now();
    if (!force && t - this.sigAt < 1000) return;
    this.sigAt = t;
    const sig = this.gl.scanLights(this.cam());
    if (sig !== this.sig || this.memo.size > 20000) { this.sig = sig; this.memo = new Set(); }
  }

  private setLoading(on: boolean) {
    this.loading = on;
    this.queue.sliceMs = on ? LIMITS.loadSliceMs : LIMITS.playSliceMs;
    this.queue.gapMs = on ? 0 : 10;
    this.queue.maxInflight = !this.gl.parallel ? 1 : on ? 8 : 3;
  }

  // ---------- requests ----------
  private issue(batch: Variant[]) {
    const live = batch.filter((v) => {
      // Content may have been unloaded or given another material while queued.
      const m = v.object.material, ok = !v.auto || (this.inScene(v.object) && (m === v.material || (Array.isArray(m) && m.includes(v.material)) || !!v.object.userData.prewarmMaterials));
      if (!ok) this.memo.delete(v.key);
      return ok;
    });
    if (!live.length) return Promise.resolve();
    for (const v of live) if (v.shadow) this.st.shadowVariants++; else this.st.variants++;
    return this.gl.issue(live);
  }

  private inScene(o: THREE.Object3D) {
    while (o.parent) o = o.parent;
    return o === this.ctx.scene;
  }

  private inView(o: Drawable) {
    if (!o.layers.test(this.cam().layers)) return false;
    if (!o.frustumCulled) return true;
    try { return o.intersectsFrustum(this.frustum); } catch { return true; }
  }

  /** Whether `o` hangs below a visible chain inside the scene. */
  private attachedVisible(o: THREE.Object3D) {
    for (let p = o.parent; p; p = p.parent) { if (!p.visible) return false; if (p === this.ctx.scene) return true; }
    return false;
  }

  private gather(roots: THREE.Object3D[], o: PrewarmOptions): Variant[] {
    this.refresh();
    const r = this.ctx.renderer, cam = this.cam(), out: Variant[] = [];
    const shadows = (o.shadows ?? true) && r.shadowMap.enabled ? shadowKinds(this.gl.lights) : [];
    if (o.inView === false) { cam.updateMatrixWorld(); this.frustum.setFromProjectionMatrix(this.mat.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); }
    for (const root of roots) {
      // Objects already in view compile on this frame regardless; queuing them only adds work.
      const cull = o.inView === false && this.attachedVisible(root);
      if (cull) root.updateWorldMatrix(true, true);
      collectVariants(root, {
        hidden: o.hidden ?? true, shadows, vsm: r.shadowMap.type === THREE.VSMShadowMap, localClipping: r.localClippingEnabled,
        accept: cull ? (d, vis) => !vis || !this.inView(d) : undefined,
        // Outside the city its content stays hidden; don't warm it there.
        skip: (x) => x === this.ctx.cityRoot && !this.ctx.inCity && root !== x,
      }, out, this.memo);
    }
    return out.filter((v) => !this.gl.isReady(v)).sort((a, b) => Number(!!a.shadow) - Number(!!b.shadow));
  }

  private run(roots: THREE.Object3D[], o: PrewarmOptions, urgent: boolean, auto = false): Promise<PrewarmResult> {
    if (this.disposed || this.delegate) return Promise.resolve(emptyResult('skipped'));
    const t0 = now(), p0 = this.gl.created;
    let list: Variant[];
    try { list = this.gather(roots, o); }
    catch (err) { this.st.errors++; console.warn('[perf] prewarm failed', err); return Promise.resolve(emptyResult('error')); }
    this.st.jobs++; this.st.objects += roots.length;
    const res = (status: PrewarmStatus): PrewarmResult => ({ status, variants: list.length, programs: this.gl.created - p0, ms: now() - t0 });
    if (!list.length) return Promise.resolve(res('done'));
    if (auto) for (const v of list) v.auto = true;
    return withTimeout(this.queue.add(list, urgent).then(() => res('done')), o.timeoutMs ?? LIMITS.defaultWaitMs, () => {
      if (urgent) this.st.timeouts++;
      return res('timeout');
    });
  }

  prewarm(object: THREE.Object3D, opts: PrewarmOptions = {}) {
    if (this.delegate && this.started) return this.delegate(object, opts);
    // Before the first frame other systems may still be adding lights: fold the request into the load pass.
    if (!this.started && this.early.length < 256) { this.early.push([object, opts]); return Promise.resolve(emptyResult('queued')); }
    this.inferOutput(); this.refresh(true);
    return this.run([object], opts, true);
  }

  prewarmPass(pass: PrewarmPass, opts: PrewarmOptions = {}) {
    if (this.disposed || !pass?.scene || !pass.target?.()) return Promise.resolve(emptyResult('skipped'));
    const t0 = now(), p0 = this.gl.created;
    const list = collectVariants(pass.scene, { hidden: true, shadows: [] }, [], this.memo).map((v) => ({ ...v, pass }));
    const res = (status: PrewarmStatus): PrewarmResult => ({ status, variants: list.length, programs: this.gl.created - p0, ms: now() - t0 });
    return withTimeout(this.queue.add(list).then(() => res('done')), opts.timeoutMs ?? LIMITS.defaultWaitMs, () => res('timeout'));
  }

  private passes(): Promise<PrewarmResult>[] {
    const sys = this.ctx.services.get<{ pipeline?: { systems?: { prewarmPasses?: PrewarmPass[] }[] } }>('render')?.pipeline?.systems ?? [];
    return sys.flatMap((s) => (Array.isArray(s.prewarmPasses) ? s.prewarmPasses : [])).map((p) => this.prewarmPass(p, { timeoutMs: 10000 }));
  }

  registerPrewarm(id: string, f: PrewarmFactory) { return this.hub.register(id, f); }
  added(id: string, f: PrewarmFactory) { this.built.delete(id); if (this.started) void this.build(id, f); }
  idle(ms = LIMITS.defaultWaitMs) { this.flush(); return this.queue.idle(ms); }

  private build(id: string, f: PrewarmFactory): Promise<void> {
    const cur = this.building.get(id);
    if (cur) return cur;
    const gen = `${this.ctx.quality.tier}|${this.sig}`;
    if (this.built.get(id) === gen) return Promise.resolve();
    const job = Promise.resolve().then(async () => {
      const c = await withTimeout<PrewarmContent>(Promise.resolve(f(this.ctx)), 8000, () => null);
      const objs = !c ? [] : (Array.isArray(c) ? c : [c]).filter(Boolean);
      for (const o of objs) o.updateMatrixWorld(true);
      this.built.set(id, gen);
      await this.run(objs, { timeoutMs: 8000 }, false);
    }).catch((err) => { this.st.errors++; console.warn(`[perf] prewarm factory '${id}' failed`, err); }).finally(() => this.building.delete(id));
    this.building.set(id, job);
    return job;
  }

  private warmAll(urgentOnly = false): Promise<unknown> {
    this.started = true;
    this.inferOutput(); this.refresh(true);
    this.scanner.mark(this.ctx.scene); this.found = [];
    for (const id of this.built.keys()) if (!this.hub.factories.has(id)) this.built.delete(id);
    // What the first frame shows goes first and alone holds up loading; the rest follows behind it.
    const shown = Promise.all([this.run([this.ctx.scene], { timeoutMs: 10000, hidden: false }, urgentOnly, true), ...this.passes(), ...this.early.splice(0).map(([o, e]) => this.run([o], e, urgentOnly))]);
    const rest = Promise.all([this.run([this.ctx.scene], { timeoutMs: 10000 }, false, true), ...[...this.hub.factories].map(([id, f]) => this.build(id, f))]);
    return urgentOnly ? shown : Promise.all([shown, rest]);
  }

  // ---------- lifecycle ----------
  /** From the last onRaceStart, before the race's first frame. */
  async loadScene() {
    this.armed = false; this.rescan = false; this.setLoading(true);
    const t0 = now();
    const held = this.gl.releaseDraws((o) => this.inScene(o));
    const ok = await withTimeout(Promise.all([this.warmAll(true), held]).then(() => true), LIMITS.loadWaitMs, () => false);
    if (!ok) this.st.timeouts++;
    this.st.loadWaitMs = now() - t0;
    this.holdUntil = 0;
    this.graceFrom = now();
  }

  endRace() { this.armed = false; this.graceFrom = now(); this.setLoading(true); }
  invalidate() { this.endRace(); this.rescan = true; }

  private holdSettle() {
    if (!this.loading || this.holding || this.holdUntil < 0) return;
    if (!this.holdUntil) this.holdUntil = now() + LIMITS.settleWaitMs;
    const left = this.holdUntil - now();
    if (left <= 0) { this.holdUntil = -1; return; }
    this.holding = true;
    const wait = (async () => {
      for (let i = 0; i < 200 && now() < this.holdUntil && !this.disposed; i++) {
        await nextTick(); this.flush();
        if (await this.queue.idle(Math.max(1, this.holdUntil - now())) && !this.found.length) break;
      }
    })();
    this.ctx.track(withTimeout(wait, left, () => undefined).finally(() => { this.holding = false; }));
  }

  private scheduleFlush() {
    if (this.loading) this.holdSettle();
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    setTimeout(() => { this.flushScheduled = false; this.flush(); }, 0);
  }

  private flush() {
    if (!this.found.length || this.disposed) return;
    const roots = this.found.filter((o) => o.parent);
    this.found = [];
    if (!roots.length) return;
    if (this.loading) void this.run(roots, {}, false, true);
    else if (this.queue.queued < LIMITS.maxAutoQueue) void this.run(roots, { inView: false }, false, true);
  }

  private recordLate(fresh: GlProgram[], at: number, frameMs: number) {
    // The engine's render timer is exact; fall back to the interval between frames.
    const ms = (this.ctx.game as { perf?: { renderMs?: number } }).perf?.renderMs ?? frameMs;
    const lost = new Set(fresh.filter((p) => !this.owners.has(p.id)).map((p) => p.id));
    if (lost.size) findOwners(this.ctx.scene, lost, (m) => this.ctx.renderer.properties.get(m), this.owners);
    const objects = fresh.slice(0, 8).map((p) => this.owners.get(p.id) ?? { object: /^(depth|distance),/.test(p.cacheKey) ? '(shadow pass)' : '(unknown)', material: describeProgram(p) });
    const l = { at, count: fresh.length, objects, name: [...new Set(objects.map((o) => `${o.object} [${o.material}]`))].slice(0, 4).join(', ') };
    const s = this.st;
    s.lateCompiles += l.count; s.lateFrames++; s.lateTotalMs += ms; s.lateWorstMs = Math.max(s.lateWorstMs, ms);
    s.recent.push({ at: Math.round(l.at), name: l.name, count: l.count, frameMs: Math.round(ms * 10) / 10, objects: l.objects });
    if (s.recent.length > 20) s.recent.shift();
  }

  /** Per frame, after streaming and before drawing. */
  frame() {
    if (this.delegate) return;
    // Without a menu in front, there is no later loading screen to wait for.
    if (this.gl.held && (this.ctx.inCity || this.ctx.race)) void this.gl.releaseDraws((o) => this.inScene(o));
    const t = now(), dt = this.lastFrame ? t - this.lastFrame : 0;
    this.lastFrame = t;
    const fresh = this.gl.syncIds(this.unsettled);
    this.unsettled = [];
    // Programs that appeared since the previous call were built by the previous frame.
    if (this.armed && fresh.length) this.recordLate(fresh, t, dt);
    if (this.owners.size) this.owners.clear();

    this.frames++;
    if (!this.started && this.frames > 2) this.rescan = true; // no race (menu or spectate)
    if (this.rescan) { this.rescan = false; this.graceFrom = t; void this.warmAll(); }

    if (this.started) {
      if (this.loading || this.frames % LIMITS.scanEvery === 0) this.scanner.step(this.loading ? 3000 : LIMITS.scanNodes, (o) => this.found.push(o));
      this.flush();
    }
    if (this.loading && this.started) {
      const age = t - this.graceFrom;
      if (age > LIMITS.maxGraceMs || (age > LIMITS.minGraceMs && !this.queue.busy && this.frames % 10 === 0 && !this.ctx.streamer.stats().pending)) {
        this.setLoading(false); this.holdUntil = -1; this.armed = true;
      }
    }
  }

  stats(): PrewarmStats {
    const q = this.queue;
    return { ...this.st, parallel: this.gl.parallel, queued: q.queued, inflight: q.inflight, errors: this.st.errors + q.errors, programs: this.gl.created, warmDraws: this.gl.draws, pinned: this.gl.pinned.size, cpuMs: q.cpuMs, maxSliceMs: q.maxSliceMs, recent: [...this.st.recent], output: this.gl.output.offscreen ? 'target' : 'screen', registered: [...this.hub.factories.keys()] };
  }

  resetStats() {
    Object.assign(this.st, { lateCompiles: 0, lateFrames: 0, lateWorstMs: 0, lateTotalMs: 0, recent: [] });
    this.queue.maxSliceMs = 0;
   
  }

  dispose() {
    this.disposed = true;
    for (const f of this.cleanup) f();
    this.queue.dispose(); this.gl.dispose(); this.built.clear();
  }
}
