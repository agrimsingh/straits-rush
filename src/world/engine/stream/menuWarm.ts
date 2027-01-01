/**
 * Prepares the likely next race while the player is in the menu. The front end covers the canvas with an
 * opaque backdrop, so behind it part of the city around the selected track's start is loaded without being
 * drawn, and its shaders, plus those of a few vehicles, are compiled through the precompile backend.
 * Off by default; `?menuWarm=1` turns it on.
 */
import * as THREE from 'three';
import { createEnv } from '../../../core/env';
import { loadTrackView } from '../../../core/registry';
import type { GameParams } from '../../../core/params';
import type { FrameInfo, GameOptions, GameSystem, WorldContext } from '../../../core/world-types';
import { GlBackend } from '../../../perf/precompile/glBackend';
import { emptyResult, type PrewarmOptions, type PrewarmResult } from '../../../perf/precompile';
import type { Warmer } from '../../../perf/precompile/warmer';
import { withTimeout } from '../../../perf/precompile/queue';
import { collectVariants, objectFlags, shadowKinds, type Variant } from '../../../perf/precompile/variants';
import { sunPosition } from '../../../render/sky/astro';
import { createTrackRuntime, fallbackRoam, getTrackDef } from '../../../sim/registry';
import type { Pose, TrackDef } from '../../../sim/trackTypes';
import type { LandmarkManager } from '../landmarks';
import type { TileStreamer } from '../streamer';
import { holdMenuAssets, menuHold, menuSamples } from './menuSamples';

export const MENU_WARM = {
  /** Lets the menu paint and settle before any work starts. */
  delayMs: 800,
  pollMs: 250,
  /** A selection must hold this long before the scene moves to it. */
  steadyMs: 700,
  scanMs: 500,
  /** Main-thread time per turn spent issuing compiles. */
  sliceMs: 2,
  gapMs: 12,
  /** Work pauses this long after player input. */
  quietMs: 600,
  inflight: 4,
  /** A frame longer than this makes background work back off. */
  slowMs: 50,
  /** Rest after a slow frame, as a multiple of its length. */
  backoff: 1.5,
  /** Each frame over `hitchMs` while building widens the gap between steps. Building stops for the visit after `hitches` of them; one over `stallMs` counts double. */
  hitchMs: 100,
  stallMs: 200,
  hitches: 4,
  /** Slowest acceptable time for the CPU probe; slower machines skip prewarming. */
  probeMs: 2.5,
  stepMs: 50,
  /** Longest building waits for vegetation still loading after boot. */
  bootWaitMs: 2500,
  /** Longest compiles wait for background GPU readbacks. */
  readWaitMs: 3000,
  /** Landmarks built for one selection, nearest first. */
  landmarks: 16,
  /** Gap between updates of the hidden city. */
  tickMs: 150,
  loadCap: 1,
  /** Longest a loader waits for its shaders here; the compile stays queued. */
  holdMs: 100,
  /** Road tiles built for one selection. Races rebuild them with their own corridor. */
  tiles: 6,
  /** Longest the road step may take. */
  streamMs: 4000,
  /** Vehicles built from the grid. */
  vehicles: 4,
};

const OFF = new Set(['0', 'false', 'off']);
/** City systems that sit out the menu. Buildings and transit compile from samples; vegetation and crowds are compiled at boot. */
const RESTING = new Set(['vegetation', 'crowds', 'traffic', 'buildings', 'transit']);
/** Systems told about the city later, each in a step of its own. */
const LATER = ['traffic', 'lookdev-skyline'];
/** City systems that stream content in as they update. */
const STREAMING = new Set(['roads', 'lookdev-skyline']);
/** Landmarks whose preparation blocks the main thread long enough to drop frames. They wait for the loading screen. */
const HEAVY_LANDMARKS = new Set(['esplanade', 'flower-dome-cloud-forest', 'lau-pa-sat', 'supertrees']);
const BLOCKING = ['capture', 'manual', 'perf', 'demo', 'screen', 'interiors', 'cam', 'view'];

export function wantsMenuWarm(P: GameParams | undefined): boolean {
  const q = P?.raw;
  if (!P || !q || P.manual || P.sandbox !== undefined || !P.hud || P.cam || P.view) return false;
  if (BLOCKING.some((k) => q.has(k))) return false;
  return ['1', 'true', 'on'].includes(q.get('menuWarm') ?? '') && !OFF.has(q.get('prewarm') ?? '');
}

/** Low tier, few cores or little memory: background building would cost more than it saves. */
export function weakDevice(level: number, nav: { hardwareConcurrency?: number; deviceMemory?: number } = typeof navigator === 'undefined' ? {} : navigator) {
  return level < 1 || (nav.hardwareConcurrency ?? 8) < 4 || (nav.deviceMemory ?? 8) < 4;
}

/** Best of three runs of a fixed bit of work, in ms. About 1 ms on a fast desktop core. */
export function cpuProbe(now: () => number = () => performance.now()): number {
  let best = Infinity;
  for (let k = 0; k < 3; k++) {
    const t = now(), m = new Map<number, { x: number; y: number }>();
    let x = 1;
    for (let i = 0; i < 40000; i++) {
      x = (x * 16807) % 2147483647;
      if (i % 8 === 0) m.set(x & 4095, { x, y: Math.sqrt(x) }); else x += m.get(x & 4095)?.x ?? 0;
    }
    best = Math.min(best, now() - t);
  }
  return best;
}

/** Decides when background work may run, from input and recent frame times. */
export class Pacer {
  holdUntil = 0;
  hitches = 0;
  /** Hitches count only once content building has started; earlier ones belong to boot. */
  counting = false;
  private last = 0;
  private readFrom = 0;
  constructor(private now: () => number = () => performance.now()) {}
  hold(ms: number) { this.holdUntil = Math.max(this.holdUntil, this.now() + ms); }
  input() { this.hold(MENU_WARM.quietMs); }
  reset() { this.hitches = 0; this.last = 0; this.counting = false; }
  frame() {
    const t = this.now(), gap = this.last ? t - this.last : 0;
    this.last = t;
    // Readbacks block behind compiles in the GPU process.
    if (menuHold.reading > 0) { this.readFrom ||= t; if (t - this.readFrom < MENU_WARM.readWaitMs) this.hold(100); }
    if (gap <= MENU_WARM.slowMs || gap > 5000) return;
    if (this.counting && gap > MENU_WARM.hitchMs) this.hitches += gap > MENU_WARM.stallMs ? 2 : 1;
    this.hold(Math.min(400, gap * MENU_WARM.backoff));
  }
  get calm() { return this.now() >= this.holdUntil; }
  get spent() { return this.hitches >= MENU_WARM.hitches; }
}

// ---------- what to prepare ----------
interface Sel { mode: string; trackId: string; cupId: string; racerId: string; kartId: string; timeOfDay?: number; weather?: string; racers?: number }
interface MenuUi {
  top: string | null;
  root?: HTMLElement;
  flow: { sel: Sel; options(trackId?: string): GameOptions; busy?: boolean };
  catalog?: { cup(id: string): { trackIds: string[] } | undefined };
}
export interface Plan { key: string; def: TrackDef; hours: number; opts: GameOptions }

export const selectionKey = (s: Sel, tier: string) => [s.mode, s.trackId, s.cupId, s.racerId, s.kartId, s.timeOfDay, s.weather, s.racers, tier].join('|');

/** The race the menu would launch now, resolved the way App.start resolves it. */
export function planFor(ui: MenuUi, ctx: Pick<WorldContext, 'params' | 'env' | 'game' | 'quality'>): Plan | null {
  const s = ui.flow.sel, P = ctx.params;
  const opts = ui.flow.options();
  if (opts.mode === 'gp') opts.track = ui.catalog?.cup(s.cupId)?.trackIds[0] ?? opts.track;
  const def = (!opts.track && opts.mode === 'freeroam' ? ctx.game.tracks.find((t) => t.layout === 'open') ?? fallbackRoam() : undefined) ?? getTrackDef(opts.track);
  if (!def) return null;
  return { key: selectionKey(s, ctx.quality.tier), def, hours: opts.timeOfDay ?? P.time ?? def.env?.timeOfDay ?? ctx.env.timeOfDay, opts };
}

/** Night factor the scene will have at `hours`, without changing the live environment. */
export function nightAt(ctx: Pick<WorldContext, 'services' | 'scene'>, hours: number): number {
  const env = ctx.services.get<{ env?: { dayOfYear?: number } }>('render')?.env;
  if (!env || !ctx.scene.getObjectByName('sr-sky-dome')) return createEnv(hours).night;
  // Same curve as the sky model's `night`.
  const e = (sunPosition(hours, env.dayOfYear).elevation * 180) / Math.PI;
  const t = Math.min(1, Math.max(0, (e - 5) / (-6.5 - 5)));
  return t * t * (3 - 2 * t);
}

// ---------- compile scheduling ----------
interface Job { v: Variant; done?: () => void }

/** Issues compiles in short turns, shared content first, landmarks next, shadow variants last. */
export class MenuQueue {
  private lanes: Job[][] = [[], [], []];
  private memo = new Set<string>();
  private sig = '';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private waits = new Set<Promise<void>>();
  inflight = 0;
  issued = 0;
  errors = 0;
  maxSliceMs = 0;
  readonly pacer = new Pacer();

  constructor(private r: THREE.WebGLRenderer, readonly gl: GlBackend) {}

  get queued() { return this.lanes.reduce((n, l) => n + l.length, 0); }
  /** Queued compiles other than shadow variants. */
  get urgent() { return this.lanes[0].length + this.lanes[1].length; }

  refresh() {
    const sig = this.gl.scanLights();
    if (sig !== this.sig) { this.sig = sig; this.memo = new Set(); this.clear(); }
  }

  /** Queue what `root` needs. Resolves once those compiles have finished. */
  add(root: THREE.Object3D, lane = 0, shadows = true): Promise<void> {
    const r = this.r;
    const list = collectVariants(root, { hidden: true, shadows: shadows && r.shadowMap.enabled ? shadowKinds(this.gl.lights) : [], vsm: r.shadowMap.type === THREE.VSMShadowMap, localClipping: r.localClippingEnabled }, [], this.memo)
      .filter((v) => !this.gl.isReady(v));
    if (!list.length) return Promise.resolve();
    let left = list.length;
    return new Promise<void>((ok) => {
      const done = () => { if (--left === 0) ok(); };
      for (const v of list) this.lanes[v.shadow ? 2 : lane].push({ v, done });
      this.kick();
    });
  }

  private kick(ms = MENU_WARM.gapMs) { if (!this.timer) this.timer = setTimeout(this.pump, ms); }

  private pump = () => {
    this.timer = null;
    const t0 = performance.now();
    if (t0 < this.pacer.holdUntil) { this.kick(this.pacer.holdUntil - t0); return; }
    while (this.inflight < MENU_WARM.inflight) {
      const job = this.lanes.find((l) => l.length)?.shift();
      if (!job) break;
      this.issue(job);
      if (performance.now() - t0 > MENU_WARM.sliceMs) break;
    }
    this.maxSliceMs = Math.max(this.maxSliceMs, performance.now() - t0);
    if (this.queued && this.inflight < MENU_WARM.inflight) this.kick();
  };

  private issue({ v, done }: Job) {
    let p: Promise<void>;
    try { p = this.gl.issue([v], true); } catch (err) { p = Promise.reject(err); }
    // Two-pass transparency bumps the version while compiling.
    if (!v.shadow) this.memo.add(`${v.material.id}.${v.material.version}/${objectFlags(v.object, v.material)}`);
    this.issued++; this.inflight++;
    const w: Promise<void> = withTimeout(p.catch(() => { this.errors++; }), 8000, () => undefined).then(() => {
      this.inflight--; this.waits.delete(w); done?.();
      if (this.queued) this.kick();
    });
    this.waits.add(w);
  }

  clear() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const l of this.lanes) for (const j of l.splice(0)) { this.memo.delete(j.v.key); j.done?.(); }
  }
}

// ---------- driver ----------
export interface MenuHost {
  ctx: WorldContext;
  streamer: TileStreamer;
  landmarks: LandmarkManager;
  setCity(on: boolean, only?: (s: GameSystem) => boolean): void;
}
interface Buildings { setEnvironment?(e: { night?: number } | null): void }
interface Vehicle { root: THREE.Object3D; setLod(l: 0 | 1 | 2 | null): void; dispose(): void }
interface Vehicles {
  create(o: { racerId?: string; kartId?: string; seed?: number; rival?: boolean; hero?: boolean; minLod?: 0 | 1 | 2 }): Promise<Vehicle>;
  tick(v: Vehicle, dt: number): void;
  family?(racerId: string): string;
  sample?(o: Parameters<Vehicles['create']>[0]): Promise<Vehicle>;
}
type Racer = { racerId?: string; kartId?: string; kind?: string; i: number };

const isManual = (ctx: WorldContext) => (ctx.game as { manual?: boolean }).manual === true;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class MenuWarm {
  readonly queue: MenuQueue;
  plan: Plan | null = null;
  active = false;
  vehicles = 0;
  landmarks = 0;
  private timer: ReturnType<typeof setInterval>;
  private since = performance.now();
  private seen = '';
  private seenAt = 0;
  private scanAt = 0;
  private gen = 0;
  private wasCity = false;
  private cam = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  private poses = new Map<string, Pose | null>();
  private built = new Set<string>();
  private samples = new Map<string, THREE.Object3D>();
  private kart: string | undefined;
  private streaming = false;
  private born = performance.now();
  private told = new Set<string>();
  private slowCpu: boolean | undefined;
  private tick = false;
  private tickAt = 0;
  private restore: (() => void) | null = null;
  private backdrop: HTMLElement | null = null;
  private off: () => void;

  static create(host: MenuHost): MenuWarm | null {
    const { ctx } = host;
    if (!wantsMenuWarm(ctx.params) || isManual(ctx)) return null;
    if (weakDevice(ctx.quality.level)) return null;
    const w = ctx.services.get('perfPrewarm') as Partial<Warmer> | undefined;
    if (!w?.gl?.parallel || !('delegate' in w) || !w.stats?.().enabled) return null;
    const m = new MenuWarm(host, w as Warmer);
    ctx.services.provide('menuWarm', m);
    return m;
  }

  constructor(private host: MenuHost, private warmer: Warmer) {
    const { ctx } = host;
    this.queue = new MenuQueue(ctx.renderer, new GlBackend(ctx.renderer, ctx.scene, () => ctx.views[0]?.camera ?? ctx.camera, 500));
    this.timer = setInterval(() => this.guard(() => this.poll()), MENU_WARM.pollMs);
    const quiet = () => { if (this.active) this.queue.pacer.input(); };
    const evs = ['keydown', 'pointerdown', 'wheel'];
    for (const e of evs) addEventListener(e, quiet, { capture: true, passive: true });
    const unscreen = ctx.events.on('ui:screen', quiet);
    this.off = () => { unscreen(); for (const e of evs) removeEventListener(e, quiet, { capture: true }); };
  }

  private guard(fn: () => void) {
    try { fn(); } catch (err) { console.warn('[stream] menu warming disabled', err); this.dispose(); }
  }

  private ui() { return (globalThis as { __ui?: MenuUi }).__ui; }

  /** Only work while the opaque backdrop hides the canvas. */
  private covered(ui: MenuUi | undefined): ui is MenuUi {
    const { ctx } = this.host;
    if (!ui?.flow?.sel || !ui.top || ctx.race || isManual(ctx) || !ctx.params.hud) return false;
    if (!this.backdrop?.isConnected) this.backdrop = ui.root?.querySelector<HTMLElement>('.sr-backdrop') ?? null;
    return !!this.backdrop && this.backdrop.style.display !== 'none';
  }

  /** Per live frame without a race, before systems update. */
  begin() {
    if (!this.active) return;
    const now = performance.now(), pacer = this.queue.pacer;
    pacer.frame();
    this.tick = now - this.tickAt >= MENU_WARM.tickMs && pacer.calm;
    if (this.tick) this.tickAt = now;
    this.host.streamer.loadCap = this.streaming && this.tick ? MENU_WARM.loadCap : 0;
  }
  /** Whether `s` sits out this frame. */
  rests(s: GameSystem) {
    if (!this.active) return false;
    if (RESTING.has(s.id)) return true;
    return STREAMING.has(s.id) && (!this.tick || (LATER.includes(s.id) && !this.told.has(s.id)));
  }
  /** Landmarks are loaded one by one here, so the manager's own update stays off. */
  get ticking() { return !this.active; }

  /** True while frames behind the menu need not be drawn. */
  hides(f: FrameInfo): boolean {
    if (!this.active) return false;
    if (!this.covered(this.ui())) { this.guard(() => this.leave(false)); return false; }
    const now = performance.now();
    if (now - this.scanAt >= MENU_WARM.scanMs && f.dt > 0) { this.scanAt = now; this.guard(() => this.scan()); }
    return true;
  }

  private poll() {
    const ui = this.ui(), now = performance.now(), { ctx } = this.host;
    if (!this.covered(ui)) { if (this.active) this.leave(false); this.since = now; return; }
    // The launch is under way; App.start hands over.
    if (ui.top === 'loading' || ui.flow.busy) return;
    if (!this.active) { if (now - this.since < MENU_WARM.delayMs || document.hidden || this.slowCpu) return;
      // The menu's own previews compile shaders synchronously and would wait behind ours.
      if ((this.slowCpu ??= cpuProbe() > MENU_WARM.probeMs)) return;
      this.enter(); }
    const key = selectionKey(ui.flow.sel, ctx.quality.tier);
    if (key === this.plan?.key) return;
    if (key !== this.seen) { this.seen = key; this.seenAt = now; }
    if (this.plan && (now - this.seenAt < MENU_WARM.steadyMs || !this.queue.pacer.calm)) return;
    const plan = planFor(ui, ctx);
    if (plan) this.follow(plan);
  }

  private enter() {
    const { ctx } = this.host, w = this.warmer;
    this.active = true; this.wasCity = ctx.inCity;
    this.cam.pos.copy(ctx.camera.position); this.cam.quat.copy(ctx.camera.quaternion);
    this.queue.gl.output = { ...w.gl.output };
    this.queue.pacer.reset();
    this.queue.refresh();
    // Loaders ask the shared warmer; route them through this queue while the menu is up.
    const mine = (o: THREE.Object3D, opts?: PrewarmOptions): Promise<PrewarmResult> => {
      if (!o) return Promise.resolve(emptyResult('skipped'));
      const p = this.queue.add(o, this.lane(o), opts?.shadows ?? true).then(() => emptyResult('done'));
      return withTimeout(p, Math.min(opts?.timeoutMs ?? MENU_WARM.holdMs, MENU_WARM.holdMs), () => emptyResult('timeout'));
    };
    w.delegate = mine;
    const st = this.host.streamer;
    st.compileOnly = (o) => mine(o);
    const release = holdMenuAssets();
    this.restore = () => { release(); st.compileOnly = null; st.loadCap = Infinity; w.delegate = null; };
  }

  private lane(o: THREE.Object3D) { return o.name.startsWith('landmark:') || o.parent === this.host.landmarks.root ? 1 : 0; }

  private pose(def: TrackDef, slot: number): Pose | null {
    const k = `${def.id}#${slot}`;
    if (!this.poses.has(k)) {
      let p: Pose | null = null;
      try { p = createTrackRuntime(def).spawnPose(slot); } catch { /* fall back to the first point */ }
      const a = def.main?.points?.[0];
      this.poses.set(k, p ?? (a ? { pos: a, heading: 0 } : null));
    }
    return this.poses.get(k)!;
  }

  private follow(plan: Plan) {
    const { ctx } = this.host;
    this.plan = plan; this.streaming = false;
    const gen = ++this.gen;
    if (plan.def.inCity) ctx.services.get<Buildings>('buildingsRuntime')?.setEnvironment?.({ night: nightAt(ctx, plan.hours) });
    this.scanAt = 0;
    void this.prepare(plan, gen).catch((err) => console.warn('[stream] menu warming failed', err));
  }

  private scan() {
    const { ctx, landmarks } = this.host;
    this.queue.refresh();
    for (const o of this.samples.values()) void this.queue.add(o, 0);
    for (const c of ctx.cityRoot.children) if (c !== landmarks.root) void this.queue.add(c, 0);
    for (const c of landmarks.root.children) void this.queue.add(c, 1);
    for (const c of ctx.scene.children) if (c !== ctx.cityRoot) void this.queue.add(c, 0);
  }

  /** Wait for a calm moment. False once this plan is abandoned. */
  private async turn(gen: number, ms = 30) {
    await sleep(ms);
    while (this.active && gen === this.gen && !this.queue.pacer.calm) await sleep(30);
    return this.active && gen === this.gen;
  }
  /** Same, for steps that build content and can stall a frame. */
  private async heavy(gen: number) {
    // Let compiles drain a little so building and compiling don't pile up.
    for (let i = 0; i < 12 && this.active && gen === this.gen && this.queue.urgent > 12; i++) await sleep(50);
    const pacer = this.queue.pacer;
    if (pacer.spent) return false;
    if (!(await this.turn(gen, MENU_WARM.stepMs * (1 + pacer.hitches))) || pacer.spent) return false;
    pacer.counting = true;
    return true;
  }

  /** One step at a time, cheapest coverage first. */
  private async prepare(plan: Plan, gen: number) {
    const { ctx } = this.host, city = !!plan.def.inCity;
    if (city) {
      for (const [id, make] of menuSamples) {
        if (this.samples.has(id)) continue;
        if (!(await this.turn(gen))) return;
        try { const o = await make(ctx); if (o) { this.samples.set(id, o); if (this.active) void this.queue.add(o, 0); } } catch (err) { console.warn(`[stream] ${id} sample failed`, err); }
      }
      if (!(await this.turn(gen))) return;
      const p = this.pose(plan.def, Math.max(0, (plan.opts.racers?.length ?? 12) - 1));
      if (p) {
        const c = ctx.camera;
        c.position.set(p.pos.x, p.pos.y + 2.5, p.pos.z);
        c.lookAt(p.pos.x - Math.sin(p.heading) * 10, p.pos.y + 2.5, p.pos.z - Math.cos(p.heading) * 10);
        c.updateMatrixWorld();
        if (!ctx.inCity) this.host.setCity(true, (s) => !RESTING.has(s.id) && !LATER.includes(s.id));
      }
    }
    loadTrackView(plan.def.id).catch(() => {});
    const grid = this.grid(plan);
    const marks = city && ctx.inCity && this.host.landmarks.root.visible ? this.host.landmarks.pending(ctx.camera.position).filter((l) => !HEAVY_LANDMARKS.has(l.m.id)) : [];
    // Vegetation finishes uploading after boot; keep building out of its way for a while.
    const veg = ctx.services.get<{ stats?(): unknown }>('vegetation');
    while (veg && !veg.stats && this.active && gen === this.gen && performance.now() - this.born < MENU_WARM.bootWaitMs) await sleep(100);
    const steps: (() => Promise<unknown>)[] = [];
    if (grid[0]) steps.push(() => this.vehicle(grid[0]));
    // Interleave so an early launch has some of everything.
    const near = this.loadMarks(marks, gen);
    const here = city && ctx.inCity;
    const tell = (id: string) => { if (here && !this.told.has(id)) steps.push(async () => { this.told.add(id); this.host.setCity(true, (s) => s.id === id); await sleep(150); }); };
    // Road tiles mostly wait on workers, so landmarks load alongside them.
    if (here) steps.push(async () => { void this.roads(gen); });
    tell('traffic');
    for (let i = 1; i < grid.length; i++) steps.push(() => this.vehicle(grid[i]), near, near);
    steps.push(near, near);
    tell('lookdev-skyline');
    for (const s of steps) {
      if (!(await this.heavy(gen))) return;
      await s();
    }
    while (marks.length && await this.heavy(gen)) if (!(await near())) break;
  }

  /** Returns a step that loads the next landmark, or resolves false when none is left. */
  private loadMarks(list: ReturnType<LandmarkManager['pending']>, gen: number) {
    let n = 0;
    return async () => {
      const l = n < MENU_WARM.landmarks && this.active && gen === this.gen ? list.shift() : undefined;
      if (!l) return false;
      n++;
      const o = await withTimeout(l.load(), 5000, () => null);
      if (o) { this.landmarks++; if (this.active) void this.queue.add(o, 1); }
      return true;
    };
  }

  private async roads(gen: number) {
    const st = this.host.streamer, t0 = performance.now(), from = st.stats().loaded;
    this.streaming = true;
    try {
      while (this.active && gen === this.gen && performance.now() - t0 < MENU_WARM.streamMs && st.stats().loaded - from < MENU_WARM.tiles && !this.queue.pacer.spent) await sleep(50);
    } finally { if (gen === this.gen) this.streaming = false; }
  }

  /** The player's vehicle first, then one rival of each family. */
  private grid(plan: Plan): Racer[] {
    const svc = this.host.ctx.services.get<Vehicles>('vehicles');
    if (!svc?.create) return [];
    const all: Racer[] = (plan.opts.racers ?? []).map((r, i) => ({ ...r, i }));
    const fams = new Set<string>(), first: Racer[] = [], rest: Racer[] = [];
    for (const r of all) if (r.kind !== 'player') { const f = svc.family?.(r.racerId ?? '') ?? ''; (fams.has(f) ? rest : first).push(r); fams.add(f); }
    return [...all.filter((r) => r.kind === 'player'), ...first, ...rest].slice(0, MENU_WARM.vehicles).filter((r) => !this.built.has(this.vid(r)) && (r.kind === 'player' || this.vehicles < MENU_WARM.vehicles * 2));
  }
  private vid(r: Racer) { return `${this.host.ctx.quality.tier}|${r.racerId}`; }

  private async vehicle(r: Racer) {
    const { ctx } = this.host, svc = ctx.services.get<Vehicles>('vehicles')!, me = r.kind === 'player';
    // Karts share shaders, so every sample reuses the first kart's geometry.
    this.kart ??= r.kartId;
    const v = await (svc.sample ?? svc.create).call(svc, { racerId: r.racerId, kartId: this.kart, seed: r.i, rival: !me && ctx.quality.level <= 1, hero: me, minLod: 0 });
    const jobs: Promise<void>[] = [];
    try {
      if (!this.active) return;
      // Each variant keeps its own material, so it can wait in the queue after the level changes.
      for (const lod of [0, 1] as const) {
        v.setLod(lod); svc.tick(v, 1 / 60);
        jobs.push(this.queue.add(v.root, 0, me));
      }
      this.built.add(this.vid(r)); this.vehicles++;
    } finally { void Promise.all(jobs).then(() => v.dispose()); }
  }

  /** Called just before a race starts. The streamed city stays for that race to reuse. */
  handOver() { this.since = performance.now(); if (this.active) this.guard(() => this.leave(true)); }

  private leave(racing: boolean) {
    const { ctx } = this.host;
    this.active = false; this.gen++; this.plan = null; this.seen = ''; this.streaming = false;
    this.restore?.(); this.restore = null;
    this.queue.clear();
    ctx.services.get<Buildings>('buildingsRuntime')?.setEnvironment?.(null);
    if (!racing && !ctx.race) {
      if (!this.wasCity && ctx.inCity) this.host.setCity(false);
      this.warmer.invalidate();
      ctx.camera.position.copy(this.cam.pos); ctx.camera.quaternion.copy(this.cam.quat); ctx.camera.updateMatrixWorld();
    }
  }

  stats() {
    const q = this.queue;
    return { active: this.active, track: this.plan?.def.id ?? null, hours: this.plan?.hours ?? null, programs: q.gl.created, issued: q.issued, queued: q.queued, inflight: q.inflight, vehicles: this.vehicles, landmarks: this.landmarks, hitches: q.pacer.hitches, errors: q.errors, maxSliceMs: Math.round(q.maxSliceMs) };
  }

  dispose() {
    clearInterval(this.timer); this.off();
    try { if (this.active) this.leave(false); } catch { /* already failing */ }
  }
}
