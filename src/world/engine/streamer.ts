import { TilePoolGovernor, tilePoolPlan } from '../../perf/mem/workers/tilePool';
import * as THREE from 'three';
import { MAX_AREA, PLAY_AREA, TILE_SIZE, rectsOverlap, tileBounds, tileId, unionRect, type Rect2 } from '../../core/geo';
import { disposeObject } from '../../core/materials';
import type { CullOpts, FrameInfo, ScheduleOpts, StreamConfig, Streamer, TileBuildInput, TileBuildOutput, TileHandle, TileInfo, WorldContext, WorldLayer } from '../../core/world-types';
import { ASSET_BASE } from './assets';
import { cullInfo, meshDataBytes, meshFromData, objectBytes, objectTextureBytes } from './meshData';
import { StreamBudget, type BudgetLease } from './stream/budget';
import { realTimeout, yieldNow } from './stream/clock';
import { Culler, type CullGroup, type Occluder } from './stream/cull';
import { createFader, FadeMaterials, type Fader } from './stream/fade';
import { FarField } from './stream/farfield';
import { GpuPrep, SceneProbe } from './stream/gpu';
import { localWorker, type BuilderTable } from './stream/host';
import { distTo, LruCache, loadScore, MotionTracker, selectLod, type Focus } from './stream/policy';
import { PoolDownError, WorkerPool, type WorkerLike } from './stream/pool';
import type { PrepOpts } from './stream/prep';
import { FrameScheduler } from './stream/scheduler';

declare module '../../core/world-types' { interface ServiceMap { streaming: TileStreamer; farField: FarField } }

export { yieldNow };

// Used only where Web Workers don't exist (Node); keeps builders out of the browser bundle.
const NODE_BUILDERS = (import.meta.env.SSR ? import.meta.glob('/src/**/*.builder.ts') : {}) as BuilderTable;

interface Resident { key: string; lod: number; handle: TileHandle | null; bytes: number; occluders: Occluder[]; owned: boolean; layer: string; nocache?: boolean; tex?: object[] }
interface Fade { t: number; dur: number; from: Resident | null; out: Fader | null; in: Fader | null; outGroup: CullGroup | null }
interface Job { early?: string; lod: number; ctl: AbortController; target: number; building?: boolean }
interface Cell {
  key: string; L: LayerState; tile: TileInfo; want: number; dist: number; score: number;
  cur: Resident | null; stale: boolean; job: Job | null; fade: Fade | null;
  group: CullGroup | null; dropOcc: (() => void) | null; failed: number; seen: boolean;
  lost?: string;
  /** Read by the perf probe. */
  readonly layer: WorldLayer; readonly handle: TileHandle | null;
}
interface ContentGate { prewarm(o: THREE.Object3D, opts?: { timeoutMs?: number }): Promise<unknown> }
interface ActiveFade { c: Cell | null; f: Fade }
interface LayerState { def: WorldLayer; size: number; index: Map<number, Cell>; empty: Set<number> }

const cellKey = (tx: number, tz: number) => (tx + 32768) * 65536 + (tz + 32768);
const MB = 1048576;

/** Recovery for tiles the player needs. */
export interface TileRecovery {
  /** Waits before restarting workers that could not start. */
  pool: readonly number[];
  /** Waits before loading one failed tile again. */
  tile: readonly number[];
  /** A lost tile closer than this to the focus is reported. */
  near: number;
  /** Wait before trying lost far tiles again. */
  again: number;
  essential(l: WorldLayer): boolean;
  /** Whether a lost tile matters now, e.g. while playing. */
  active(): boolean;
  report(layer: string, message: string, final?: boolean): void;
  /** Called when lost tiles near the focus have loaded after all. */
  healed?(): void;
}

export interface TileStreamerOpts { createWorker?: () => WorkerLike; workers?: number; builders?: BuilderTable; clock?: () => number }

export class TileStreamer implements Streamer {
  readonly root = new THREE.Group();
  enabled = false;
  errors = 0;
  frame?: FrameInfo;
  ctx!: WorldContext;
  readonly culler = new Culler();
  readonly motion = new MotionTracker();
  readonly scheduler: FrameScheduler;
  readonly pool: WorkerPool;
  private layers = new Map<string, LayerState>();
  private off = new Set<string>();
  private cells = new Map<string, Cell>();
  private fading: ActiveFade[] = [];
  private cache = new LruCache<Resident>((r) => this.trash(r), 512);
  /** Cells that need loading, and cells whose handle has update(). */
  private wanted = new Set<Cell>();
  private ticking: Cell[] | null = null;
  private budget: StreamBudget | null = null;
  private lease: BudgetLease | null = null;
  private area: Rect2 = PLAY_AREA;
  private areaSrc: Rect2 | undefined;
  private extra: Rect2 | null = null;
  /** Texture sources already charged to a resident tile. */
  private texTaken = new WeakSet<object>();
  private graveyard: (() => void)[] = [];
  private graveBusy = false;
  private liveBytes = 0;
  private inflight = 0;
  private last = new THREE.Vector3(1e9, 0, 0);
  private lastDir = new THREE.Vector2();
  private dirty = true;
  private settling = 0;
  private pressure = 1;
  private focus: Focus = { x: 0, z: 0, vx: 0, vz: 0, dirX: 0, dirZ: -1 };
  private over: Partial<StreamConfig> = {};
  private gpu: GpuPrep | null = null;
  private probe: SceneProbe | null = null;
  private fades: FadeMaterials | null = null;
  private far: FarField | null = null;
  private bound: WorldContext | null = null;
  private counters = { loads: 0, swaps: 0, cancels: 0, settleTimeouts: 0 };

  constructor(o: TileStreamerOpts = {}) {
    this.root.name = 'tiles';
    this.scheduler = new FrameScheduler(o.clock);
    this.local = !!(o.createWorker || o.builders);
    this.scheduler.onAdd = () => this.wake();
    const hc = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
    const size = o.workers ?? Math.max(1, Math.min(3, hc - 2));
    const table = o.builders ?? NODE_BUILDERS;
    const create = o.createWorker ?? (typeof Worker !== 'undefined' && !o.builders && !import.meta.env.SSR
      ? () => new Worker(new URL('./tile.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike
      : () => localWorker(table));
    const plan = !this.local && o.workers === undefined && typeof Worker !== 'undefined' && !import.meta.env.SSR ? tilePoolPlan(size) : null;
    const g = (this.governor = plan && new TilePoolGovernor(create, {
      pending: () => (this.enabled && this.loadCap > 0 ? this.pending() : this.inflight),
      loading: () => this.settling > 0 || !!this.holding,
      racing: () => !!this.ctx?.race,
      behind: () => {
        let count = 0, late = 0;
        const scale = (this.ctx?.quality?.distanceScale ?? 1) * this.pressure;
        for (const c of this.cells.values()) {
          if (c.want > 1 || c.want < 0 || (c.cur && c.cur.lod <= c.want) || !(c.job || this.needs(c))) continue;
          count++;
          // Overdue once the focus has closed a good part of the way since the tile was asked for.
          if (c.dist < c.L.def.lodDistances[c.want] * scale * (c.want === 0 ? 0.7 : 0.85)) late++;
        }
        return { count, late };
      },
    }, plan, realTimeout));
    this.pool = g ? new WorkerPool({ size: g.slots, create: g.create, jobTimeoutMs: 60000, cancelGraceMs: 0 }) : new WorkerPool({ size, create, jobTimeoutMs: 60000 });
    if (g) g.limit = (n) => this.pool.setLimit(n);
  }
  private governor: TilePoolGovernor | null = null;

  private recovery: TileRecovery | null = null;
  private lost = new Set<Cell>();
  private lostAt = 0;
  private againMs = 0;
  private reported = false;
  /** Retry failed tiles and report essential ones lost near the focus. */
  setRecovery(r: TileRecovery | null) {
    this.recovery = r; this.againMs = r?.again ?? 0; this.reported = false;
    this.pool.setRecovery(r?.pool);
  }
  private guarded(l: WorldLayer) { return !!this.recovery && this.recovery.essential(l); }
  private watchLost() {
    const r = this.recovery!;
    if (!r.active()) return;
    let near: Cell | undefined, waiting = false;
    for (const c of this.lost) {
      if (c.cur || distTo(c.tile.bounds, this.focus.x, this.focus.z) > r.near) continue;
      if (c.failed < 0 || c.job) waiting = true; else near ??= c;
    }
    if (near && !this.reported) { this.reported = true; r.report(near.L.def.id, near.lost ?? 'tile failed'); }
    if (this.reported && !near && !waiting) for (const c of this.cells.values()) if (!c.cur && c.dist <= r.near && r.essential(c.L.def)) { waiting = true; break; }
    if (this.reported && !near && !waiting) { this.reported = false; this.againMs = r.again; r.healed?.(); }
    if (this.reported && !r.healed) return;
    // Keep trying, so a passing outage heals by itself.
    if (performance.now() - this.lostAt < this.againMs) return;
    let any = false;
    for (const c of this.lost) if (c.failed >= 0 && !c.job) { any = true; break; }
    if (!any) return;
    this.againMs = Math.min(this.againMs * 2, this.reported ? r.again * 2 : 120000);
    this.lostAt = performance.now();
    this.pool.revive();
    for (const c of this.lost) { c.failed = -1; this.mark(c); }
    this.dirty = true;
  }
  private pause(ms: number, signal: AbortSignal) {
    return new Promise<void>((done) => {
      const end = () => { stop(); signal.removeEventListener('abort', end); done(); };
      const stop = realTimeout(ms, end);
      signal.addEventListener('abort', end, { once: true });
    });
  }

  // ---------- configuration ----------
  get config(): StreamConfig {
    const q = this.ctx?.quality;
    return {
      budgetMs: q?.streamBudgetMs ?? 3, memoryMB: q?.memoryBudgetMB ?? 768, uploadBytesPerFrame: 6 * MB,
      lookaheadSec: 0, hysteresis: 0.1, crossfade: 0, prewarm: true, cache: false,
      ...this.over, cull: { ...this.over.cull },
    };
  }
  private cfg!: StreamConfig;
  configure(o: Partial<StreamConfig>) {
    this.over = { ...this.over, ...o, cull: { ...this.over.cull, ...o.cull } };
    this.cfg = this.config; this.dirty = true;
  }

  /** Attach to ctx once; also publishes the 'streaming' and 'farField' services. */
  private bind() {
    if (this.bound === this.ctx) return;
    this.bound = this.ctx;
    this.cfg = this.config;
    const raw = this.ctx.params?.raw;
    if (raw) {
      const n = (k: string) => (raw.has(k) && Number.isFinite(+raw.get(k)!) ? +raw.get(k)! : undefined);
      const set = <K extends keyof StreamConfig>(k: K, v: StreamConfig[K] | undefined) => { if (v !== undefined) this.over[k] = v; };
      set('budgetMs', n('streamBudget')); set('memoryMB', n('streamMem')); set('crossfade', n('streamFade'));
      if (raw.get('streamPrewarm') === '0') this.over.prewarm = false;
      if (raw.get('streamOcclusion') === '1') this.over.cull = { ...this.over.cull, occlusion: true };
      if (raw.get('streamCull') === '0') this.culler.enabled = false;
      this.cfg = this.config;
      if (raw.get('poolShare') === '1') { this.over.shareBudget = true; this.cfg = this.config; }
      this.budget ??= new StreamBudget({ memoryMB: n('poolMem'), frameMs: n('poolMs') });
    }
    this.budget ??= new StreamBudget();
    if (this.ctx.quality) this.budget.setQuality(this.ctx.quality);
    this.ctx.services?.provide('streamBudget', this.budget);
    const r = this.ctx.renderer;
    if ((r as any)?.isWebGLRenderer && this.ctx.scene) {
      this.probe = new SceneProbe(this.ctx);
      this.gpu = new GpuPrep(this.ctx, this.probe);
      const v = new THREE.Vector2();
      this.probe.onPass = (cam) => {
        const isView = cam === this.ctx.camera || !!this.ctx.views?.some((x) => x.camera === cam);
        this.culler.viewportHeight = r.getDrawingBufferSize(v).y;
        this.culler.beginPass(cam, isView, cam === this.ctx.camera);
      };
      this.probe.onPassEnd = () => this.culler.endPass();
    }
    this.fades = new FadeMaterials(r);
    this.ctx.services?.provide('streaming', this);
    this.ctx.services?.provide('farField', this.farField);
  }

  /** Opt-in far-field impostors. Idle until something is attached. */
  get farField() {
    if (!this.far) {
      this.far = new FarField(this.ctx, this);
      if (this.ctx.cityRoot) this.ctx.cityRoot.add(this.far.root);
    }
    return this.far;
  }

  /** Default streaming area: world.bounds plus anything added with extendBounds(), inside MAX_AREA. */
  get bounds(): Rect2 {
    const w = this.ctx?.world?.bounds;
    if (w !== this.areaSrc || this.areaStale) {
      this.areaSrc = w; this.areaStale = false;
      const a = unionRect(w ?? PLAY_AREA, this.extra ?? w ?? PLAY_AREA);
      this.area = { minX: Math.max(a.minX, MAX_AREA.minX), minZ: Math.max(a.minZ, MAX_AREA.minZ), maxX: Math.min(a.maxX, MAX_AREA.maxX), maxZ: Math.min(a.maxZ, MAX_AREA.maxZ) };
    }
    return this.area;
  }
  private areaStale = true;
  /** Widen the default area for layers without their own bounds. */
  extendBounds(r: Rect2) { this.extra = this.extra ? unionRect(this.extra, r) : { ...r }; this.areaStale = true; this.dirty = true; }

  /** Register the shared services without waiting for a layer. */
  attach(ctx: WorldContext) { this.ctx = ctx; this.bind(); return this; }

  schedule(steps: Iterator<unknown>, o: ScheduleOpts = {}) {
    this.bind(); this.external++;
    this.watchIdle();
    return this.scheduler.add(steps, o).finally(() => { this.external--; });
  }
  private external = 0;
  private beat = 0;
  private watching = false;
  /** External work must finish even when no frames are being drawn (manual clock between steps). */
  private watchIdle() {
    if (this.watching) return;
    this.watching = true;
    const seen = this.beat;
    realTimeout(250, () => {
      this.watching = false;
      if (!this.external) return;
      if (this.beat === seen && !this.settling) void this.idlePump(seen);
      else this.watchIdle();
    });
  }
  private async idlePump(seen: number) {
    if (this.gpu) this.gpu.immediate = true;
    while (this.external && this.beat === seen) { this.scheduler.run(12, true); await yieldNow(); }
    if (this.gpu && this.beat === seen) this.gpu.immediate = this.settling > 0;
  }

  /** While set, prewarm() only compiles through this and leaves uploads for later. */
  compileOnly: ((root: THREE.Object3D) => Promise<unknown>) | null = null;
  /** Most tile loads started at once outside settling. */
  loadCap = Infinity;
  async prewarm(root: THREE.Object3D, o: ScheduleOpts = {}) {
    this.bind();
    if (this.compileOnly && !this.settling) { await this.compileOnly(root).catch(() => {}); return false; }
    const g = this.gpu;
    if (!g) return true;
    // The perf warmer also covers shadow variants and the first draw.
    const w = this.settling ? undefined : this.ctx.services?.get<ContentGate & { stats?(): { enabled: boolean } }>('perfPrewarm');
    const gate = w?.stats?.().enabled === false ? undefined : w;
    if (gate) { root.updateWorldMatrix(true, true); await gate.prewarm(root, { timeoutMs: 1500 }).catch(() => {}); }
    return this.schedule((function* () { if (!gate) yield* g.compile(root); yield* g.upload(root); })(), o);
  }

  // ---------- layers ----------
  async addLayer(l: WorldLayer) {
    this.bind();
    try {
      await (this.guarded(l) ? this.retrying(l, () => l.init?.(this.ctx)) : l.init?.(this.ctx));
      if (this.layers.has(l.id)) this.removeLayer(l.id);
      this.layers.set(l.id, { def: l, size: l.tileSize ?? TILE_SIZE, index: new Map(), empty: new Set() });
      this.dirty = true;
    } catch (err) { this.fail(l.id, err); if (this.guarded(l)) this.recovery!.report(l.id, String((err as Error)?.message ?? err), true); }
  }
  private async retrying<T>(l: WorldLayer, fn: () => T | Promise<T>, signal?: AbortSignal): Promise<T> {
    const delays = this.recovery!.tile;
    for (let i = 0; ; i++) {
      try { return await fn(); } catch (err) {
        if (err instanceof PoolDownError || i >= delays.length || signal?.aborted) throw err;
        console.warn(`[load] ${l.id} failed, retrying in ${delays[i]} ms:`, String(err).split('\n')[0]);
        await this.pause(delays[i], signal ?? new AbortController().signal);
        if (signal?.aborted) throw err;
      }
    }
  }
  removeLayer(id: string) { this.invalidate(id); this.layers.delete(id); this.off.delete(id); }
  private fail(id: string, err: unknown) {
    this.errors++;
    console.error(`[stream] ${id}:`, err);
    this.ctx.events.emit('error', { source: id, message: String(err) });
  }
  setActive(on: boolean) { if (this.ctx) this.bind(); this.enabled = on; this.root.visible = on; this.dirty = true; if (!on) { this.invalidate(); this.motion.reset(); } }
  setLayerEnabled(id: string, on: boolean) { on ? this.off.delete(id) : this.off.add(id); if (!on) this.invalidate(id); this.dirty = true; }
  /** Drop tiles immediately; they reload from scratch. */
  invalidate(layer?: string) {
    this.wake();
    for (const c of [...this.cells.values()]) if (!layer || c.L.def.id === layer) this.drop(c, false);
    for (const L of this.layers.values()) if (!layer || L.def.id === layer) L.empty.clear();
    this.cache.clear((k) => !layer || k.startsWith(layer + ':'));
    for (const x of this.fading.slice()) if (!x.c) this.endFade(x);
    this.pressure = 1; this.dirty = true;
    this.pool.revive();
    if (this.ctx) { this.cfg = this.config; if (!layer && this.ctx.quality) this.budget?.setQuality(this.ctx.quality); }
    this.flushGraveyard();
  }
  /** Rebuild tiles in place, swapping each one only when its replacement is ready. */
  refresh(layer?: string) {
    if (this.ctx) { this.cfg = this.config; if (!layer && this.ctx.quality) this.budget?.setQuality(this.ctx.quality); }
    this.pool.revive(); this.pressure = 1;
    // Stateful layers keep the old contract on refresh: their tiles are dropped before rebuilding.
    for (const L of this.layers.values()) if ((!layer || L.def.id === layer) && L.def.build && !L.def.stream?.softRefresh) this.invalidate(L.def.id);
    this.cache.clear((k) => !layer || k.startsWith(layer + ':'));
    for (const L of this.layers.values()) if (!layer || L.def.id === layer) L.empty.clear();
    for (const c of this.cells.values()) if (!layer || c.L.def.id === layer) { this.cancel(c); c.stale = !!c.cur; c.failed = -1; if (this.lost.size) this.lost.delete(c); this.mark(c); }
    this.dirty = true;
  }

  // ---------- resources ----------
  private trash(r: Resident) {
    const h = r.handle;
    if (!h) return;
    if (r.tex) for (const t of r.tex) this.texTaken.delete(t);
    h.object.removeFromParent();
    if (!r.owned) {
      // Custom content is released synchronously, in the order layers have always seen.
      try { if (h.dispose) h.dispose(); else disposeObject(h.object); } catch (e) { console.error('[stream] dispose', e); }
      return;
    }
    const kids = h.object.children;
    if (r.owned && !h.dispose && kids.length > 32) {
      // Free large tiles in chunks.
      const list = kids.slice(); kids.forEach((k) => (k.parent = null)); kids.length = 0;
      for (let i = 0; i < list.length; i += 32) this.graveyard.push(() => { for (const k of list.slice(i, i + 32)) this.free(k); });
    }
    this.graveyard.push(() => {
      try { if (h.dispose) h.dispose(); else this.free(h.object); } catch (e) { console.error('[stream] dispose', e); }
    });
  }
  private free(o: THREE.Object3D) { if (this.gpu && this.enabled) this.gpu.retire(o); disposeObject(o); }
  private flushGraveyard() { for (const g of this.graveyard.splice(0)) g(); }
  private drainGraveyard() {
    // Guaranteed share so disposal can't starve behind a busy load queue.
    if (this.graveyard.length) { const n = Math.min(this.graveyard.length, 1 + (this.graveyard.length >> 3)); for (let i = 0; i < n; i++) this.graveyard.shift()!(); }
    if (this.graveBusy || !this.graveyard.length) return;
    this.graveBusy = true;
    const g = this.graveyard;
    void this.scheduler.add((function* () { while (g.length) { g.shift()!(); yield 0.1; } })(), { priority: 5000 }).finally(() => { this.graveBusy = false; });
  }
  private cacheable(l: WorldLayer) { return l.stream?.keepCache ?? (this.cfg.cache && !l.build); }
  private retire(c: Cell, r: Resident, keep: boolean) {
    if (keep && this.cacheable(c.L.def) && !r.nocache && r.handle) this.cache.put(`${r.key}#${r.lod}`, r);
    else this.trash(r);
  }
  private memoryLimit() { return this.lease ? Math.min(this.cfg.memoryMB * MB, this.lease.limit) : this.cfg.memoryMB * MB; }
  private trim() {
    const b = this.memoryLimit();
    // Grow the cache only while entries are actually reused.
    const share = 0.02 + 0.13 * Math.min(1, Math.max(0, this.cache.rate - 0.05) * 3);
    this.cache.trim(Math.max(0, Math.min(b * share, b * 0.9 - this.liveBytes)));
  }

  private cancel(c: Cell) {
    if (!c.job) return;
    const j = c.job; c.job = null; this.inflight--; this.counters.cancels++;
    j.ctl.abort();
  }
  private unhook(c: Cell) { if (c.group) { this.culler.remove(c.group); c.group = null; } c.dropOcc?.(); c.dropOcc = null; }
  private show(c: Cell, r: Resident) {
    c.cur = r; this.liveBytes += r.bytes;
    if (r.handle) {
      r.handle.object.visible = true;
      this.root.add(r.handle.object);
      c.group = this.manage(c.L.def, r);
    }
    if (r.occluders.length) c.dropOcc = this.culler.addOccluders(r.occluders);
  }
  private manage(l: WorldLayer, r: Resident): CullGroup | null {
    const o = l.stream?.cull, h = r.handle!;
    if (o === false || !this.culler.enabled) return null;
    // By default three's own frustum culling applies; per-mesh hooks are installed only on request.
    const global = r.owned && Object.keys(this.cfg.cull).length > 0;
    if (!o && !global) return h.update || !this.hasExplicit(h.object) ? null : this.culler.add(h.object, { frustum: true }, true);
    const merged: CullOpts = { ...this.cfg.cull, ...o };
    return this.culler.add(h.object, merged);
  }
  private hasExplicit(o: THREE.Object3D) { let y = false; o.traverse((x) => { if ((x.userData?.maxDistance ?? cullInfo.get(x)?.maxDistance) !== undefined) y = true; }); return y; }

  private drop(c: Cell, keep: boolean) {
    this.cancel(c);
    this.finishFades(c);
    const r = c.cur, opts = c.L.def.stream;
    c.cur = null;
    c.L.index.delete(cellKey(c.tile.tx, c.tile.tz));
    this.cells.delete(c.key); this.wanted.delete(c);
    if (this.lost.size) this.lost.delete(c);
    if (r?.handle?.update) this.ticking = null;
    if (r) {
      this.liveBytes -= r.bytes;
      const g = c.group; c.group = null; this.unhook(c);
      const dur = r.owned || opts?.crossfade !== undefined ? opts?.crossfade ?? this.cfg?.crossfade ?? 0 : 0;
      const usable = keep && !c.stale;
      if (keep && opts?.fadeEdges && dur > 0 && r.handle && this.canFade()) {
        r.nocache = !usable;
      this.fading.push({ c: null, f: { t: 0, dur, from: r, out: createFader(r.handle, false, this.fades!), in: null, outGroup: g } });
      } else {
        if (g) this.culler.remove(g);
        if (usable) this.retire(c, r, true); else this.trash(r);
      }
    }
    this.ctx.events.emit('tile:unloaded', { tile: c.tile.id, layer: c.L.def.id });
  }

  private canFade() { return !this.settling && !this.ctx.params?.manual && !!this.fades && (this.frame?.dt ?? 0) > 0; }
  private endFade(x: ActiveFade) {
    this.fading.splice(this.fading.indexOf(x), 1);
    const f = x.f;
    f.in?.end(); f.out?.end();
    if (f.outGroup) this.culler.remove(f.outGroup);
    if (f.from) {
      const L = this.layers.get(f.from.layer);
      f.from.handle?.object.removeFromParent();
      if (L && this.enabled && this.cacheable(L.def) && !f.from.nocache) this.cache.put(`${f.from.key}#${f.from.lod}`, f.from);
      else this.trash(f.from);
    }
    if (x.c) x.c.fade = null;
  }
  private finishFades(c?: Cell) { for (const x of this.fading.slice()) if (!c || x.c === c) this.endFade(x); }

  private commit(c: Cell, r: Resident) {
    if (this.lost.size) this.lost.delete(c);
    this.finishFades(c);
    const old = c.cur, oldGroup = c.group, l = c.L.def;
    c.group = null; this.unhook(c);
    if (old) { this.liveBytes -= old.bytes; this.counters.swaps++; if (c.stale) old.nocache = true; }
    c.stale = false;
    // The replacement joins the scene in the same frame the old one leaves.
    const dur = l.stream?.crossfade ?? (r.owned ? this.cfg.crossfade : 0);
    const willFade = dur > 0 && this.canFade() && r.handle && (old ? old.handle : l.stream?.fadeEdges);
    let released = false;
    if (old && !old.owned && !willFade) {
      if (oldGroup) this.culler.remove(oldGroup);
      old.handle?.object.removeFromParent(); this.retire(c, old, true); released = true;
    }
    this.show(c, r);
    if (willFade && r.handle) {
      const f: Fade = { t: 0, dur, from: old, out: old?.handle ? createFader(old.handle, false, this.fades!) : null, in: createFader(r.handle, true, this.fades!), outGroup: oldGroup };
      c.fade = f; this.fading.push({ c, f });
    } else if (!released) {
      if (oldGroup) this.culler.remove(oldGroup);
      if (old) { old.handle?.object.removeFromParent(); this.retire(c, old, true); }
    }
    if (old?.handle?.update || r.handle?.update) this.ticking = null;
    this.mark(c);
    this.trim();
    this.ctx.events.emit('tile:loaded', { tile: c.tile.id, layer: l.id, lod: r.lod });
  }

  // ---------- planning ----------
  private scoreOpts: { missing: boolean; refine: boolean; priority?: number } = { missing: false, refine: false };
  private scratch: Rect2 = { minX: 0, minZ: 0, maxX: 0, maxZ: 0 };
  private plan(p: THREE.Vector3) {
    const scale = this.ctx.quality.distanceScale, inner = scale * this.pressure, look = this.cfg.lookaheadSec;
    const f = this.focus;
    const ax = f.vx * look, az = f.vz * look;
    const settling = this.settling > 0, world = this.bounds;
    for (const c of this.cells.values()) c.seen = false;
    for (const L of this.layers.values()) {
      const l = L.def;
      if (this.off.has(l.id) || !l.lodDistances.length) continue;
      const size = L.size, lods = l.lodDistances, h = l.stream?.hysteresis ?? this.cfg.hysteresis, area = l.bounds ?? world;
      const R = lods[lods.length - 1] * scale;
      // Same candidate range as the original planner (rectsOverlap is inclusive of touching edges).
      const tx0 = Math.max(Math.floor((p.x + Math.min(0, ax) - R) / size), Math.ceil(area.minX / size) - 1), tx1 = Math.min(Math.floor((p.x + Math.max(0, ax) + R) / size), Math.floor(area.maxX / size));
      const tz0 = Math.max(Math.floor((p.z + Math.min(0, az) - R) / size), Math.ceil(area.minZ / size) - 1), tz1 = Math.min(Math.floor((p.z + Math.max(0, az) + R) / size), Math.floor(area.maxZ / size));
      const so = this.scoreOpts;
      so.priority = l.priority;
      for (let tx = tx0; tx <= tx1; tx++) for (let tz = tz0; tz <= tz1; tz++) {
        const k = cellKey(tx, tz);
        if (L.empty.size && L.empty.has(k)) continue;
        let c = L.index.get(k);
        let b = c?.tile.bounds;
        if (!b) { const s = this.scratch; s.minX = tx * size; s.minZ = tz * size; s.maxX = s.minX + size; s.maxZ = s.minZ + size; b = s; }
        const d = distTo(b, p.x, p.z);
        // While settling, select exactly by distance so captures don't depend on history.
        const held = c && !settling ? (c.job ? Math.min(c.job.lod, c.want < 0 ? 99 : c.want) : c.want) : -1;
        let lod = selectLod(d, lods, scale, held, h, inner);
        if (look > 0 && !settling && (ax || az)) {
          // Opt-in prefetch along travel; what is needed now is never coarsened.
          const ahead = selectLod(distTo(b, p.x + ax, p.z + az), lods, scale, -1, 0, inner);
          // Prefetch only inner LODs near the focus; the outer ring and far tiles would add geometry for little gain.
          if (ahead >= 0 && ahead < lods.length - 1 && (lod < 0 || ahead < lod)) lod = ahead;
        }
        if (lod < 0) continue;
        if (!c) {
          if (!rectsOverlap(b, area)) continue;
          b = tileBounds(tx, tz, size);
          const tile = { id: tileId(tx, tz), tx, tz, size, bounds: b };
          if (l.hasTile && !l.hasTile(tile)) { if (L.empty.size > 20000) L.empty.clear(); L.empty.add(k); continue; }
          c = { key: `${l.id}:${tile.id}`, L, tile, want: lod, dist: d, score: 0, cur: null, stale: false, job: null, fade: null, group: null, dropOcc: null, failed: -1, seen: true,
            layer: l, get handle() { return this.cur?.handle ?? null; } };
          this.cells.set(c.key, c); L.index.set(k, c);
        }
        c.seen = true;
        c.want = lod; c.dist = d;
        const curLod = c.cur?.lod ?? -1;
        // Once a custom build() has started it may hold layer state, so let it land.
        if (c.job && !c.job.building && c.job.lod !== lod && !(c.job.target !== c.job.lod && !c.cur) && !(c.cur === null && c.job.lod > lod)) this.cancel(c);
        if (c.job || this.needs(c)) { so.missing = curLod < 0; so.refine = lod < curLod; c.score = loadScore(b, f, Math.max(look, 2.5), so); }
        this.mark(c);
      }
    }
    for (const c of this.cells.values()) if (!c.seen) this.drop(c, true);
    this.trim();
  }

  // ---------- loading ----------
  private async load(c: Cell, early = false) {
    const l = c.L.def, n = l.lodDistances.length;
    const lod = !c.cur && l.stream?.coarseFirst && !this.settling && !this.cache.has(`${c.key}#${c.want}`) ? n - 1 : c.want;
    const hit = this.cache.take(`${c.key}#${lod}`);
    if (hit) { this.commit(c, hit); return; }
    const job: Job = { lod, target: c.want, ctl: new AbortController() };
    const hold = early ? this.holding : null;
    const signal = job.ctl.signal;
    c.job = job; this.inflight++; this.wanted.delete(c);
    const so: ScheduleOpts = { signal, priority: () => c.score, label: c.key };
    let res: Resident | null = null;
    try {
      let out: TileBuildOutput | null = null;
      if (l.worker) {
        const input: TileBuildInput = {
          tile: c.tile, lod, level: this.ctx.quality.level, exclusions: l.excludedBy ? this.ctx.exclusions.query(c.tile.bounds, l.excludedBy) : [],
          params: l.worker.params?.(this.ctx, c.tile, lod), assetBase: this.assetBase(),
        };
        if (hold) { try { job.early = this.inputKey(c, lod, this.earlyMemo); } catch { job.early = ''; this.cancel(c); return; } }
        const prep: PrepOpts = l.build ? {} : { normals: true, merge: !!l.stream?.merge };
        const builder = l.worker.builder;
        out = await (this.guarded(l) ? this.retrying(l, () => this.pool.run(builder, input, signal, () => c.score, prep), signal) : this.pool.run(builder, input, signal, () => c.score, prep));
      }
      if (hold) { await hold; job.early = undefined; }
      if (signal.aborted) return;
      let h: TileHandle | null = null;
      const owned = !l.build;
      let bytes = 0;
      for (const m of out?.meshes ?? []) bytes += meshDataBytes(m);
      if (l.build) {
        const make = () => this.inBudget(() => { job.building = true; return l.build!(this.ctx, c.tile, lod, out, signal); }, so, signal);
        const r = await (this.guarded(l) ? this.retrying(l, make, signal) : make());
        if (r) h = (r as THREE.Object3D).isObject3D ? { object: r as THREE.Object3D } : (r as TileHandle);
      } else if (out?.meshes) {
        const g = new THREE.Group(), mats = this.ctx.materials, list = out.meshes;
        h = { object: g, space: 'tile' };
        const made = h;
        const ok = await this.scheduler.add((function* () {
          for (let i = 0, acc = 0; i < list.length; i++) {
            const m = meshFromData(list[i], mats);
            if (m) g.add(m);
            acc += meshDataBytes(list[i]);
            if (acc > 2 * MB || i % 32 === 31) { acc = 0; yield 0.1; }
          }
        })(), so);
        if (!ok) { disposeObject(made.object); return; }
        bytes = g.children.length ? objectBytes(g) || bytes : 0;
      }
      if (signal.aborted) {
        if (h) this.trash({ key: c.key, layer: l.id, lod, handle: h, bytes: 0, occluders: [], owned });
        return;
      }
      const tile = c.tile.bounds;
      let tex: object[] | undefined;
      if (h && h.memoryBytes !== undefined) bytes = h.memoryBytes;
      else if (h && !owned) {
        const claim = { taken: this.texTaken, claimed: [] as object[] };
        bytes = Math.max(bytes, objectBytes(h.object)) + objectTextureBytes(h.object, false, claim);
        if (claim.claimed.length) tex = claim.claimed;
      }
      res = {
        key: c.key, layer: l.id, lod, handle: h, owned, tex,
        bytes: h ? bytes : 0,
        occluders: h ? (out?.occluders ?? []).map((o) => ({ cx: o[0] + tile.minX, cz: o[1] + tile.minZ, hx: o[2], hz: o[3], y0: o[4], y1: o[5], rot: o[6] ?? 0 })) : [],
      };
      if (h) {
        if (h.space === 'tile') h.object.position.set(tile.minX, 0, tile.minZ);
        h.object.name ||= `${l.id}:${c.tile.id}`;
        h.object.updateMatrix(); h.object.matrixAutoUpdate = false;
        h.object.updateMatrixWorld(true);
      }
      const gpu = this.cfg.prewarm ? this.gpu : null, ready = res;
      if (!owned && !l.stream?.prewarm) {
        // Same order as before: build, release the old tile, attach the new one, with nothing in between.
        res = null; this.finish(c, job); this.counters.loads++;
        this.commit(c, ready);
        return;
      }
      // The perf team's warmer covers shadow programs too; use it when present.
      const gate = gpu && h && !this.settling ? this.ctx.services?.get<ContentGate>('perfPrewarm') : undefined;
      if (gate && h && this.unwarmed(h.object)) {
        await gate.prewarm(h.object, { timeoutMs: 1000 }).catch(() => {});
        if (signal.aborted) return;
      }
      // Commit inside the scheduled task so every integration cost lands in the budget.
      const self = this;
      await this.scheduler.add((function* () {
        if (gpu && ready.handle) {
          try {
            if (!self.ctx.services?.get('perfPrewarm')) yield* gpu.compile(ready.handle.object);
            if ((l.stream?.crossfade ?? (owned ? self.cfg.crossfade : 0)) > 0 && !h?.setFade) {
              const v = self.fades!.variants(ready.handle.object);
              try { if (v.group) yield* gpu.compile(v.group); } finally { v.release(); }
            }
            // By default geometry uploads lazily when first drawn, as three normally does.
            if (l.stream?.prewarm || l.stream?.releaseCpu) yield* gpu.upload(ready.handle.object, owned && !!l.stream?.releaseCpu);
          }
          catch (e) { console.warn('[stream] prewarm skipped', e); }
        }
        res = null;
        self.finish(c, job); self.counters.loads++;
        self.commit(c, ready);
      })(), so);
    } catch (err) {
      if (hold) await hold;
      if (!signal.aborted) {
        c.failed = c.want; c.stale = false;
        this.fail(l.id, err);
        if (this.guarded(l) && !c.cur) {
          c.lost = String((err as Error)?.message ?? err).split('\n')[0];
          this.lost.add(c); this.lostAt = performance.now();
        }
      }
    } finally {
      if (res) this.trash(res);
      this.finish(c, job);
    }
  }
  private gated = new WeakMap<THREE.Material, number>();
  /** The gate rescans scene lights on every call, so ask only for materials it hasn't seen. */
  private unwarmed(root: THREE.Object3D) {
    let fresh = false;
    for (const o of root.children.length ? root.children : [root]) {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (!m || Array.isArray(m) || o.children.length) return true;
      if (this.gated.get(m) !== m.version) { this.gated.set(m, m.version); fresh = true; }
    }
    return fresh;
  }
  private finish(c: Cell, j: Job) { if (c.job === j) { c.job = null; this.inflight--; this.mark(c); this.wake(); } }

  // ---------- early loading ----------
  private waker: (() => void) | null = null;
  private woken = false;
  private wake() { this.woken = true; const w = this.waker; if (w) { this.waker = null; w(); } }
  /** Resolves when there is something to do, or after a short while as a safety net. */
  private idle(): Promise<void> | void {
    if (this.woken || this.waker || this.scheduler.size || this.graveyard.length) { this.woken = false; return; }
    return new Promise<void>((r) => {
      const stop = realTimeout(20, () => { this.waker = null; r(); });
      this.waker = () => { stop(); this.woken = false; r(); };
    });
  }

  /** Called when a live race start begins preparing the city. */
  onWarm: (() => void) | null = null;
  /** Spawn workers and initialize a layer's builder ahead of the first tile. */
  warmWorkers() {
    try { this.onWarm?.(); } catch (err) { console.warn('[stream] early start failed', err); }
    if (typeof Worker === 'undefined' || this.local) return;
    for (const L of this.layers.values()) if (L.def.worker) this.pool.warm(L.def.worker.builder, this.assetBase());
  }
  private base = '';
  private local: boolean;
  private assetBase() { return (this.base ||= new URL(ASSET_BASE, typeof location !== 'undefined' ? location.href : 'http://localhost/').href); }

  private held: (() => void) | null = null;
  private earlyMemo = new Map<unknown, string>();
  private holding: Promise<void> | null = null;
  /**
   * Start worker builds around `focus` while other loading continues. Results wait off the main thread's
   * integration path until release(), which discards any whose inputs changed meanwhile.
   */
  prefetch(focus: THREE.Vector3) {
    if (!this.enabled || this.holding || this.settling || this.cells.size) return;
    this.bind();
    this.holding = new Promise((r) => (this.held = r));
    const f = this.focus;
    f.x = focus.x; f.z = focus.z; f.vx = f.vz = 0;
    this.settling++;
    try { this.plan(focus); } finally { this.settling--; }
    const todo = [...this.wanted].filter((c) => c.L.def.worker).sort((a, b) => a.score - b.score);
    for (const c of todo) void this.load(c, true);
    this.earlyMemo.clear();
    this.dirty = true;
  }
  release() {
    if (!this.held) return;
    const memo = new Map<unknown, string>();
    for (const c of [...this.cells.values()]) {
      if (c.job?.early === undefined) continue;
      let same = false;
      try { same = this.inputKey(c, c.job.lod, memo) === c.job.early; } catch { /* rebuild below */ }
      if (!same) this.cancel(c);
    }
    const r = this.held; this.held = this.holding = null; r();
  }
  private inputKey(c: Cell, lod: number, memo?: Map<unknown, string>) {
    const l = c.L.def, p = l.worker!.params?.(this.ctx, c.tile, lod);
    const ex = l.excludedBy ? this.ctx.exclusions.version : 0;
    // Shared nested objects are serialized once per pass.
    const str = (v: any): string => JSON.stringify(v, (_k, x) => (x instanceof Map || x instanceof Set ? [...x] : x)) ?? '';
    const enc = (v: any): string => {
      if (!v || typeof v !== 'object' || !memo) return str(v);
      let s = memo.get(v); if (s === undefined) memo.set(v, (s = str(v))); return s;
    };
    const body = p && typeof p === 'object' && !Array.isArray(p) ? Object.keys(p).map((k) => k + '=' + enc(p[k])).join(',') : enc(p);
    return `${this.ctx.quality.level}|${ex}|${body}`;
  }
  private mark(c: Cell) { if (this.needs(c)) this.wanted.add(c); else this.wanted.delete(c); }
  private inBudget<T>(fn: () => T | Promise<T>, o: ScheduleOpts, signal: AbortSignal): Promise<T | null> {
    return new Promise((resolve, reject) => {
      let started = false;
      void this.scheduler.add((function* () { started = true; try { resolve(fn()); } catch (e) { reject(e); } yield 0.2; })(), o).then(() => { if (!started && signal.aborted) resolve(null); });
    });
  }

  private todo: Cell[] = [];

  // ---------- frame ----------
  private needs(c: Cell) { return !c.job && c.failed !== c.want && (c.stale || !c.cur || c.cur.lod !== c.want); }

  update(f: FrameInfo, force = false) {
    if (this.held) this.release();
    this.frame = f; this.beat++;
    this.bind();
    const g = this.gpu;
    if (g) { g.beginFrame(); g.bytesPerFrame = this.cfg.uploadBytesPerFrame; g.immediate = this.settling > 0; }
    this.far?.update(this.ctx.camera);
    if (this.budget) {
      if (this.over.shareBudget) (this.lease ??= this.budget.join('tiles', { memoryMB: 200, reclaim: (b) => { this.cache.trim(Math.max(0, this.cache.bytes - b)); this.lease?.report(this.liveBytes + this.cache.bytes); } })).report(this.liveBytes + this.cache.bytes);
      else if (this.lease) { this.lease.leave(); this.lease = null; }
      this.budget.endFrame(this.settling > 0);
    }
    if (!this.enabled) { if (this.external || this.scheduler.size) this.scheduler.run(this.settling ? 30 : this.cfg.budgetMs, this.settling > 0); return; }
    const jumped = this.settling ? (this.motion.reset(f.focus.x, f.focus.z), false) : this.motion.update(f.focus.x, f.focus.z, f.dt);
    const fo = this.focus;
    fo.x = f.focus.x; fo.z = f.focus.z; fo.vx = this.motion.vx; fo.vz = this.motion.vz;
    if (this.ctx.camera) {
      this.ctx.camera.updateMatrixWorld();
      const m = this.ctx.camera.matrixWorld.elements, l = Math.hypot(m[8], m[10]);
      if (l > 0.1) { fo.dirX = -m[8] / l; fo.dirZ = -m[10] / l; }
    }
    if (jumped) this.finishFades();
    if ((this.lost.size || this.reported) && this.recovery) this.watchLost();
    const turned = this.inflight > 0 && fo.dirX * this.lastDir.x + fo.dirZ * this.lastDir.y < 0.85;
    if (this.dirty || force || jumped || turned || this.ctx.world?.bounds !== this.areaSrc || f.focus.distanceToSquared(this.last) > 400) {
      this.adapt();
      this.plan(f.focus); this.last.copy(f.focus); this.lastDir.set(fo.dirX, fo.dirZ); this.dirty = false;
    }
    // Keep only a short queue in flight so priorities stay fresh.
    // Very many small tiles need a wider queue; the frame budget still bounds the work.
    const cap = this.settling ? 32 : Math.min(this.loadCap, this.cells.size > 600 ? 24 : 8);
    if (this.inflight < cap && this.wanted.size) {
      const todo = this.todo; todo.length = 0;
      for (const c of this.wanted) if (this.needs(c)) {
        if (this.cache.size && this.cache.has(`${c.key}#${c.want}`)) void this.load(c); // cache hits are free
        else todo.push(c);
      }
      if (todo.length) {
        if (todo.length > 128) {
          // Only the nearest few start now, so pick them without sorting everything.
          for (let i = 0; i < todo.length && this.inflight < cap; i++) {
            let m = i;
            for (let j = i + 1; j < todo.length; j++) if (todo[j].score < todo[m].score) m = j;
            const c = todo[m]; todo[m] = todo[i]; todo[i] = c;
            void this.load(c);
          }
        } else {
          todo.sort((a, b) => a.score - b.score);
          for (const c of todo) { if (this.inflight >= cap) break; void this.load(c); }
        }
        todo.length = 0;
      }
    }
    this.culler.scale = this.ctx.quality.distanceScale;
    this.drainGraveyard();
    const ms = this.settling ? 30 : this.lease ? Math.max(0.5, Math.min(this.cfg.budgetMs, this.lease.remainingMs())) : this.cfg.budgetMs;
    this.scheduler.run(ms, this.settling > 0);
    if (this.lease && this.scheduler.lastMs > 0) this.lease.take(this.scheduler.lastMs);
    if (this.fading.length) for (const x of this.fading.slice()) {
      x.f.t += f.dt / x.f.dur;
      if (x.f.t >= 1 || this.settling) this.endFade(x); else { x.f.in?.set(x.f.t); x.f.out?.set(x.f.t); }
    }
    if (!this.ticking) { this.ticking = []; for (const c of this.cells.values()) if (c.cur?.handle?.update) this.ticking.push(c); }
    const tk = this.ticking;
    for (let i = 0; i < tk.length; i++) { const c = tk[i]; c.cur?.handle?.update?.(f, c.dist); }
    if (this.ctx.camera) this.culler.prepare(this.ctx.camera);
  }

  /** Pull finer LODs inward when live geometry alone exceeds the memory budget. */
  private adapt() {
    const budget = this.memoryLimit();
    if (this.liveBytes > budget && this.pressure > 0.3) this.pressure = Math.max(0.3, this.pressure * 0.85);
    else if (this.liveBytes < budget * 0.6 && this.pressure < 1) this.pressure = Math.min(1, this.pressure * 1.05);
  }

  private stopNear: (() => void) | null = null;
  /** End a settle() that was limited to nearby tiles. */
  endNear() { this.stopNear?.(); }
  private pendingNear(r: number) {
    for (const c of this.cells.values()) if (c.dist < r && (c.job || this.needs(c))) return true;
    return false;
  }

  /** With `near`, returns once tiles within that distance are in place; the others keep streaming. */
  async settle(timeoutMs = 15000, near?: number) {
    if (this.ctx) this.bind();
    this.dirty = true; this.settling++;
    let expired = false, stopped = false;
    if (near !== undefined) this.stopNear = () => { stopped = true; this.wake(); };
    const stop = realTimeout(timeoutMs, () => { expired = true; this.wake(); });
    const t0 = Date.now();
    try {
      this.finishFades();
      this.motion.reset();
      // Pump independently of rAF and timers so capture clocks cannot deadlock.
      this.release();
      do {
        if (this.frame) this.update(this.frame);
        await yieldNow();
        if (!this.dirty && this.inflight > 0 && !this.external && !expired) await this.idle();
      } while (near !== undefined
        ? !stopped && !expired && this.enabled && (this.dirty || this.pendingNear(near))
        : (this.enabled && (this.dirty || this.pending() > 0) || this.external > 0) && !expired && Date.now() - t0 < timeoutMs);
      if (near !== undefined) { this.stopNear = null; return; }
      if (this.far?.pending) await this.far.settle(timeoutMs);
      if (expired || Date.now() - t0 >= timeoutMs) this.counters.settleTimeouts++;
      this.finishFades();
      this.flushGraveyard();
    } finally { if (this.lost.size && this.recovery && this.enabled) this.watchLost(); stop(); if (near !== undefined) this.stopNear = null; this.settling--; if (this.gpu) this.gpu.immediate = this.settling > 0; }
  }

  private pending() { return this.inflight + this.wanted.size; }

  /** Snapshot of tile states, for debugging and overlays. */
  tiles() { return [...this.cells.values()].map((c) => ({ layer: c.L.def.id, tile: c.tile.id, lod: c.cur?.lod ?? -1, want: c.want, dist: c.dist, loading: !!c.job, bytes: c.cur?.bytes ?? 0 })); }

  stats() {
    let loaded = 0, pending = 0, missing = 0;
    for (const c of this.cells.values()) {
      if (c.cur || (c.failed >= 0 && c.failed === c.want)) loaded++;
      if (c.job || this.needs(c)) { pending++; if (!c.cur) missing++; }
    }
    return {
      loaded, pending, memoryMB: +((this.liveBytes + this.cache.bytes) / MB).toFixed(2),
      layers: [...this.layers.keys()], errors: this.errors,
      liveMB: +(this.liveBytes / MB).toFixed(2), budgetMB: this.cfg?.memoryMB, cached: this.cache.size, cacheHits: this.cache.hits, evicted: this.cache.evicted,
      missing, fading: this.fading.length, bounds: this.bounds, ...(this.budget?.size ? { pool: this.budget.stats() } : {}), detailScale: this.pressure, speed: +this.motion.speed.toFixed(1),
      integrateMs: +this.scheduler.lastMs.toFixed(3), integrateMaxMs: +this.scheduler.maxMs.toFixed(2), overruns: this.scheduler.overruns,
      ...this.counters, workers: { alive: this.pool.workers, busy: this.pool.busy, ...this.pool.counters },
      cull: { ...this.culler.stats }, uploadedMB: +((this.gpu?.totalUploaded ?? 0) / MB).toFixed(1), compiled: this.gpu?.compiled ?? 0,
    };
  }

  dispose() {
    this.setActive(false); this.lease?.leave(); this.lease = null; this.scheduler.clear(); this.governor?.dispose(); this.pool.dispose();
    this.far?.dispose(); this.culler.clear(); this.fades?.dispose(); this.gpu?.dispose(); this.probe?.dispose();
  }
}
