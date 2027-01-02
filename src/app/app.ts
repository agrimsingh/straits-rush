import { menuPainted, splash } from './splash';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { bootPhase, bootTrace, enterPhase, leavePhase } from '../core/bootTrace';
import { EventBus } from '../core/events';
import { createEnv, updateSun, WEATHER_PRESETS } from '../core/env';
import { DefaultMaterials } from '../core/materials';
import { FixedLoop } from '../core/loop';
import { QUALITY_PRESETS, type QualityTier } from '../core/quality';
import type { GameParams } from '../core/params';
import { FramePacer } from '../perf/cinematic';
import { bootQuality } from '../safeguards/bootQuality';
import { installSafeguards } from '../safeguards/install';
import { suspectStale } from '../safeguards/staleWatch';
import * as reg from '../core/registry';
import type { CameraPose, EntityVisual, EnvState, FrameInfo, GameControl, GameOptions, GameSystem, ModuleInstance, RaceSession, RawInput, Services, TrackView, Traversal, View, WorldContext } from '../core/world-types';
import { phoneAdmits, phoneQuality, setupPhone } from '../phone/core/boot';
import { isPhone } from '../phone/mode';
import { createCityData } from '../generated/cityData';
import { createRace, fallbackRoam, getTrackDef, tracks } from '../sim/registry';
import type { RaceConfig } from '../sim/sim';
import { loadWorld, world } from '../sim/world';
import { emptyInput, SIM_DT, type InputFrame } from '../sim/types';
import type { CollisionProvider, TrackDef } from '../sim/trackTypes';
import { Assets } from '../world/engine/assets';
import { TileStreamer } from '../world/engine/streamer';
import { MenuWarm } from '../world/engine/stream/menuWarm';
import { FIRST_DRAWS, type FirstDraws } from '../world/engine/stream/firstDraws';
import { settleForPlay, wantsPlaySettle } from '../world/engine/stream/playSettle';
import { asInstance, disposeInstance, LandmarkManager, landmarkView, placeLandmark } from '../world/engine/landmarks';
import { FALLBACK_SYSTEMS, defaultPipeline, entityStub, vehiclesStub } from './fallback';
import { SettleProgress, StartProgress } from './startProgress';
import { collisionView, greyboxRoad } from './debugDraw';
import { setupGl } from './glSetup';
import { Input } from './input';
import { guardLoads } from './loadError';
import { guardContext } from './contextLoss';
import { contextLoss } from '../core/contextLoss';
import { Session } from './session';
import { StartValve, wantsStartHold } from '../safeguards/startHold';

const SANDBOX_SLOTS = new Set(['materials', 'weather', 'sky', 'lighting', 'post']);

/** Systems that usually take most of a race start; they get a larger share of the loading bar. */
const SLOW_STARTS = new Set(['traffic', 'vehicles', 'perf-precompile']);

export class App implements GameControl {
  ctx!: WorldContext & { race: Session | null };
  systems: GameSystem[] = [];
  errors: { source: string; message: string }[] = [];
  paused = false;
  traversal: Traversal | null = null;
  camOverride: CameraPose | null = null;
  manual: boolean;
  readonly loop = new FixedLoop();
  readonly bootTrace = bootTrace;
  readonly streamer = new TileStreamer();
  readonly landmarks: LandmarkManager;
  readonly perf = { fps: 0, frameMs: 0, simMs: 0, updateMs: 0, renderMs: 0, drawCalls: 0, triangles: 0 };
  frame!: FrameInfo;
  private input: Input;
  private colliders = new Set<CollisionProvider>();
  private tracked = new Set<Promise<unknown>>();
  private visuals = new Map<string, EntityVisual>();
  private ents = new Map<number, { o: THREE.Object3D; v: EntityVisual }>();
  private viewInst: ModuleInstance | null = null;
  private sandboxInst: ModuleInstance | null = null;
  private controls: OrbitControls | null = null;
  private lastOpts: GameOptions = {};
  private debugEl: HTMLPreElement | null = null;
  private debugCol: THREE.Group | null = null;
  private seenPrograms = 0;
  private badPrograms = new WeakSet<object>();
  private wasPause = false;
  private lastNow = 0;
  private starting = false;
  /** Frames resumed during a start that ran long. */
  private overrun = false;
  /** The simulation waits while a long start finishes. */
  private holdSim = false;
  private valve = new StartValve();
  private settles = false;
  private held = false;
  private bootSettle = false;
  private nextBootFrame = 0;
  private bootFrames = 0;
  /** Set while a menu start loads behind its loading screen. */
  private trickle: FirstDraws | null = null;
  /** Extra time `settle(ms, true)` may take beyond `ms` to pace first draws. */
  get rampMs() { return !this.manual && this.ctx.services.get('firstDraws') ? FIRST_DRAWS.menuMs * FIRST_DRAWS.stretch + (this.ctx.services.get('cameraRig')?.lookAhead?.(null) ? FIRST_DRAWS.aheadMs * FIRST_DRAWS.stretch : 0) + this.ctx.services.get('firstDraws')!.lateMs + this.ctx.services.get('firstDraws')!.extraMs : 0; }
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private host: HTMLElement, private ui: HTMLElement, readonly params: GameParams) {
    this.input = new Input(host);
    this.manual = params.manual;
    this.camOverride = params.cam ?? null;
    this.landmarks = new LandmarkManager(isPhone() ? [] : reg.landmarks());
    guardLoads(this);
    installSafeguards(this);
  }
  get tracks() { return [...tracks.values()]; }
  get session() { return this.ctx.race; }
  fail(source: string, err: unknown) { console.error(`[${source}]`, err); this.errors.push({ source, message: String((err as Error)?.message ?? err) }); suspectStale(err); }

  private pixelRatio() { return Math.min(devicePixelRatio || 1, this.ctx.quality.pixelRatio); }

  async boot() {
    const P = this.params, sandbox = P.sandbox !== undefined;
    let t = enterPhase('renderer');
    const quality = isPhone() ? phoneQuality(P) : bootQuality(P);
    const renderer = new THREE.WebGLRenderer({ antialias: quality.antialias, powerPreference: 'high-performance', stencil: false });
    setupGl(renderer, P);
    guardContext(this, renderer.domElement);
    renderer.shadowMap.enabled = quality.shadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.info.autoReset = false;
    this.host.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(P.fov ?? 60, innerWidth / innerHeight, 0.4, 8000);
    const events = new EventBus();
    events.on('error', (e) => this.errors.push(e));
    const assets = new Assets(renderer);
    assets.setQuality(quality);
    const svc = new Map<string, any>();
    const fallbackMats = new DefaultMaterials();
    svc.set('materials', fallbackMats); svc.set('game', this);
    const services: Services = { provide: (k: string, v: any) => { svc.set(k, v); }, get: (k: string) => svc.get(k) };
    const views: View[] = [{ camera, viewport: { x: 0, y: 0, w: 1, h: 1 }, kart: 0 }];
    const env = createEnv(P.time ?? 16.5, P.weather ?? 'clear');
    this.frame = { dt: 0, time: 0, frame: 0, alpha: 1, focus: new THREE.Vector3(), input: this.input.state };
    leavePhase('renderer', t);
    const city = await bootTrace.span('cityData', () => createCityData(assets, !sandbox));
    const cityRoot = new THREE.Group(); cityRoot.name = 'city'; cityRoot.visible = false;
    if (!sandbox) await bootTrace.span('world', () => loadWorld((k, e) => this.fail(k, e)));

    this.ctx = {
      renderer, scene, camera, ui: this.ui, views, params: P, quality, env,
      get materials() { return svc.get('materials'); },
      assets, events, services, exclusions: world.masks, streamer: this.streamer, game: this, city, world, cityRoot, inCity: false, surfaceVisible: true,
      setSurfaceVisible: (v: boolean) => this.setSurface(v),
      race: null, sandbox,
      setEnv: (p: Partial<EnvState>) => {
        if (p.weather && p.weather !== env.weather) Object.assign(env, WEATHER_PRESETS[p.weather]);
        Object.assign(env, p);
        if (p.timeOfDay !== undefined) updateSun(env);
        events.emit('env:changed', { timeOfDay: env.timeOfDay, weather: env.weather });
      },
      setQuality: (t: QualityTier) => this.setQuality(t),
      track: (p) => { bootTrace.watch(`job:${bootPhase()}`, p); this.tracked.add(p); p.catch(() => {}).finally(() => this.tracked.delete(p)); return p; },
      addCollider: (c) => { this.colliders.add(c); return () => this.colliders.delete(c); },
    };
    const ctx = this.ctx;
    this.streamer.ctx = this.landmarks.ctx = ctx;
    svc.set('pipeline', defaultPipeline(ctx));
    await setupPhone(ctx);
    cityRoot.add(this.streamer.root, this.landmarks.root); scene.add(cityRoot);

    const allowed = (m: { id: string; slot?: string }) => {
      const keys = [m.id, m.slot ?? m.id];
      if (keys.some((k) => P.without.has(k))) return false;
      return !P.only || keys.some((k) => P.only!.has(k)) || SANDBOX_SLOTS.has(m.slot ?? '');
    };
    const onErr = (k: string, e: unknown) => this.fail(k, e);
    if (!sandbox) for (const l of reg.landmarks()) {
      if (!world.meta.has(l.id)) world.addMasks(l.id, l);
    }
    const eligible = (s: GameSystem) => {
      if (!allowed(s) || !phoneAdmits(s, ctx)) return false;
      if (sandbox && !(s.inSandbox ?? SANDBOX_SLOTS.has(s.slot ?? s.id)) && !P.with.has(s.slot ?? s.id) && !P.with.has(s.id)) return false;
      try { return !s.enabled || s.enabled(ctx); } catch (err) { this.fail(s.id, err); return false; }
    };
    splash.step('Preparing the grid');
    if (!sandbox) reg.prefetchModules(this.directRace() ? this.pickTrack(this.defaultOpts())?.id : undefined);
    const list = await bootTrace.span('modules:systems', () => reg.loadSystems(FALLBACK_SYSTEMS(), onErr, eligible));
    t = enterPhase('init');
    for (const s of list) {
      try { if (s.init) { enterPhase(`init:${s.id}`); await bootTrace.span(`init:${s.id}`, () => s.init!(ctx)); } this.systems.push(s); }
      catch (err) { this.fail(s.id, err); await this.useFallback(s); }
    }
    leavePhase('init', t);
    assets.materials = ctx.materials;
    this.resize();
    addEventListener('resize', () => this.resize());
    this.visuals = await bootTrace.span('modules:entities', () => reg.loadEntityVisuals(onErr));
    if (P.debug.has('stats')) this.setDebug('stats', true);

    requestAnimationFrame(this.tick);
    const menu = !sandbox && !this.spectating() && P.menu && this.systems.some((s) => s.slot === 'ui' && !s.stub && s.ownsMenu);
    // The menu is usable now; the rest of boot carries on behind it.
    if (menu && splash.shown && !P.raw.has('screen') && !P.raw.has('demo')) void menuPainted(this.ui).then(() => splash.done());
    else splash.step(sandbox ? 'Setting the scene' : 'Heading to the start');
    if (sandbox) await this.openSandbox(P.sandbox!);
    else {
      const layers = await bootTrace.span('modules:layers', () => reg.loadLayers(onErr, this.systems.flatMap((s) => s.replaces ?? [])));
      await Promise.all(layers.filter(allowed).map((l) => { enterPhase(`layer:${l.id}`); return bootTrace.span(`layer:${l.id}`, () => this.streamer.addLayer(l)); }));
      const spectate = this.spectating();
      if (P.view) this.setView(P.view);
      if (spectate) { this.setCity(true); this.applyCam(); this.frame.focus.copy(camera.position); }
      else if (!P.menu || !this.systems.some((s) => s.slot === 'ui' && !s.stub && s.ownsMenu)) await this.start(this.defaultOpts(), true);
    }
    t = enterPhase('settle');
    this.bootSettle = !!this.ctx.race || this.ctx.inCity;
    try { await this.settle(); } finally { this.bootSettle = false; this.lastNow = 0; }
    leavePhase('settle', t);
    bootTrace.on = false;
    if (!sandbox && !this.spectating() && !isPhone()) try {
      this.menuWarm = MenuWarm.create({ ctx, streamer: this.streamer, landmarks: this.landmarks, setCity: (on, only) => this.setCity(on, only) });
    } catch (err) { console.warn('[app] menu warming unavailable', err); }
  }
  private menuWarm: MenuWarm | null = null;

  private spectating() { const P = this.params; return (P.mode === 'spectate') || (!!P.view && !P.autoplay && !P.track); }
  private directRace() { return !this.spectating() && !this.params.menu; }
  private pickTrack(opts: GameOptions) {
    return (opts.track ? undefined : opts.mode === 'freeroam' ? this.tracks.find((t) => t.layout === 'open') ?? fallbackRoam() : undefined) ?? getTrackDef(opts.track);
  }

  defaultOpts(): GameOptions {
    const P = this.params;
    return { track: P.track, mode: P.mode, kartCount: P.karts, seed: P.seed, speedClass: P.speedClass, skipCountdown: P.raw.has('countdown') ? P.raw.get('countdown') === '0' : undefined };
  }

  private async useFallback(s: GameSystem) {
    if (s.stub && s.priority === -1) return;
    const slots = new Set([s.slot, ...(s.replaces ?? [])]);
    for (const fb of FALLBACK_SYSTEMS()) {
      if (!slots.has(fb.slot) || this.systems.some((o) => o.slot === fb.slot)) continue;
      if (this.ctx.sandbox && !SANDBOX_SLOTS.has(fb.slot!)) continue;
      await fb.init?.(this.ctx);
      this.systems.push(fb);
      this.systems.sort((a, b) => reg.systemOrder(a) - reg.systemOrder(b));
    }
  }
  private setSurface(v: boolean) {
    const c = this.ctx as { surfaceVisible: boolean };
    if (c.surfaceVisible === v) return;
    c.surfaceVisible = v;
    this.streamer.root.visible = v && this.streamer.enabled;
    this.landmarks.root.visible = v && this.ctx.inCity && !this.params.without.has('landmarks');
    for (const o of this.ctx.cityRoot.children) {
      if (!o.userData.surface) continue;
      if (!v) { o.userData.wasVisible = o.visible; o.visible = false; } else o.visible = o.userData.wasVisible ?? true;
    }
    this.ctx.events.emit('surface:visibility', { visible: v });
  }

  private resize() {
    this.ctx.services.get('pipeline')!.resize(innerWidth, innerHeight, this.pixelRatio());
    for (const s of this.systems) this.safe(s, () => s.onResize?.(innerWidth, innerHeight, this.ctx));
    this.ctx.events.emit('resize', { width: innerWidth, height: innerHeight });
  }
  private setQuality(t: QualityTier) {
    if (isPhone()) return;
    Object.assign(this.ctx.quality, structuredClone(QUALITY_PRESETS[t]));
    this.ctx.renderer.shadowMap.enabled = this.ctx.quality.shadows;
    (this.ctx.assets as Assets).setQuality?.(this.ctx.quality);
    for (const s of this.systems) this.safe(s, () => s.onQuality?.(this.ctx.quality, this.ctx));
    this.streamer.refresh(); this.resize();
    this.ctx.events.emit('quality:changed', { tier: t });
  }
  private safe(s: GameSystem & { _errs?: number }, fn: () => void) {
    if ((s._errs ?? 0) > 5) return;
    try { fn(); } catch (err) { s._errs = (s._errs ?? 0) + 1; this.fail(s.id, err); }
  }
  /** Systems not yet told that the city came on behind the menu. */
  private untold: GameSystem[] = [];
  private setCity(on: boolean, only?: (s: GameSystem) => boolean) {
    const c = this.ctx as { inCity: boolean };
    if (c.inCity !== on) {
      this.setSurface(true); c.inCity = on; this.ctx.cityRoot.visible = on;
      const skip = on ? [] : this.untold; this.untold = [];
      for (const s of this.systems) {
        if (only && !only(s)) this.untold.push(s);
        else if (!skip.includes(s)) this.safe(s, () => s.onCity?.(on, this.ctx));
      }
    } else if (on && this.untold.length) {
      const tell = only ? this.untold.filter(only) : this.untold;
      this.untold = only ? this.untold.filter((s) => !tell.includes(s)) : [];
      for (const s of tell) this.safe(s, () => s.onCity?.(on, this.ctx));
    }
    this.streamer.setActive(on); this.landmarks.root.visible = on && !this.params.without.has('landmarks'); }

  /** `forPlay` waits only for the scene near the player and throttles live frames meanwhile. */
  async settle(timeoutMs = 20000, forPlay = false) {
    if (!forPlay) { this.ctx.services.get('firstDraws')?.endLoading(); return this.settleNow(timeoutMs, forPlay); }
    // Only the settle behind a loading screen drives `settleProgress`.
    this.settling.begin(timeoutMs, this.rampMs);
    try { await this.settleNow(timeoutMs, forPlay); } finally { this.settling.end(); this.ctx.services.get('firstDraws')?.endLoading(); }
  }
  private async settleNow(timeoutMs: number, forPlay: boolean) {
    if (forPlay && !this.manual && !this.bootSettle && this.ctx.race && wantsPlaySettle(this.ctx)) {
      this.settling.begin(timeoutMs);
      this.applyCam();
      this.stepFrame(0, false, false);
      this.held = true;
      try {
        await settleForPlay({ ctx: this.ctx, frame: this.frame, streamer: this.streamer, landmarks: this.landmarks, tracked: this.tracked, step: (dt) => this.stepFrame(dt, true, false) }, timeoutMs);
        this.renderNow(1);
      } finally { this.held = false; this.lastNow = 0; this.landmarks.resume(); }
      return;
    }
    const wait = async () => {
      this.applyCam();
      this.stepFrame(0, false, false);
      const world = () => Promise.all([bootTrace.span('settle:landmarks', () => this.landmarks.settle(this.ctx.camera.position)), bootTrace.span('settle:tiles', () => this.streamer.settle(timeoutMs))]);
      // Overlap independent loading, then pick up anything the tracked jobs started.
      const busy = this.tracked.size > 0;
      await Promise.all([bootTrace.span('settle:jobs', () => Promise.allSettled([...this.tracked])), world()]);
      if (busy) await world();
      await bootTrace.span('settle:lateJobs', () => Promise.allSettled([...this.tracked]));
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const paced = !this.manual && timeoutMs > 5000 ? this.ctx.services.get('firstDraws') : undefined;
    // The menu flow stops waiting 2 s after timeoutMs + rampMs; end the ramps in time for the final frames.
    paced?.begin();
    if (paced && forPlay) { this.trickle = paced; paced.deadline = performance.now() + timeoutMs + this.rampMs; }
    try { await Promise.race([wait(), new Promise((r) => (timer = setTimeout(r, timeoutMs)))]); }
    finally { clearTimeout(timer); if (forPlay) this.trickle = null; }
    let failed = false;
    if (paced && !this.manual) {
      this.held = true;
      if (forPlay) this.settling.ramp(this.rampMs, () => paced.counts);
      try {
        const rig = this.ctx.services.get('cameraRig');
        if (rig?.lookAhead && !this.camOverride && !this.traversal) await bootTrace.span('settle:aheadDraws', () => paced.rampAhead(() => this.renderNow(1), (u) => rig.lookAhead!(u)));
        await bootTrace.span('settle:firstDraws', () => paced.ramp(() => this.renderNow(1), forPlay ? FIRST_DRAWS.menuMs : FIRST_DRAWS.rampMs));
        if (forPlay && paced.lateMs) await bootTrace.span('settle:lateDraws', () => paced.rampLate(() => this.renderNow(1), rig?.lookAhead && !this.camOverride && !this.traversal ? (u) => rig.lookAhead!(u) : undefined));
        if (forPlay && paced.extraMs) await bootTrace.span('settle:restDraws', () => paced.rampRest(() => this.renderNow(1), rig?.lookAhead && !this.camOverride && !this.traversal ? (u) => rig.lookAhead!(u) : undefined));
      }
      catch (err) { failed = true; console.warn('[app] paced first draws failed', err); }
      finally { this.held = false; this.lastNow = 0; paced.deadline = Infinity; }
    }
    const t = performance.now();
    this.ctx.services.get<{ finish?: () => void }>('buildingsRuntime')?.finish?.();
    if (paced && forPlay && !this.manual) paced.release(failed);
    this.renderNow(2);
    bootTrace.add('settle:render', t);
  }

  // ---------- GameControl ----------
  /** `settles` tells that the caller will `settle` next, so the first frame may be paced. */
  start(opts: GameOptions, settles = false): Promise<RaceSession> {
    const run = this.queue.then(async () => {
      // Live frames would simulate and draw a half-built race, compiling its shaders on the spot.
      this.starting = true; this.valve.begin(wantsStartHold(this.params)); this.overrun = this.holdSim = false; this.settles = settles;
      const draws = this.ctx.services.get('firstDraws');
      if (draws) { draws.endLoading(); draws.loading = settles && !this.manual && !bootTrace.on && draws.lateEnabled; }
      // Capture keeps waiting for every step so its frames stay complete.
      const lim = Number(this.params.raw.get('startLimit'));
      this.progress.limitMs = this.manual || this.params.manual ? Infinity : lim > 0 ? lim * 1000 : 30000;
      this.progress.budgetMs = Math.max(45000, this.progress.limitMs);
      this.progress.begin();
      try { return await this.startNow(opts); } catch (err) { draws?.endLoading(); throw err; } finally { this.progress.end(); this.streamer.release(); if (this.starting) this.lastNow = 0; this.starting = false; this.overrun = this.holdSim = false; }
    });
    this.queue = run.catch(() => {});
    return run;
  }
  restart() { return this.start(this.lastOpts); }
  private progress = new StartProgress();
  get startProgress() { return this.progress.value; }
  private settling = new SettleProgress();
  get settleProgress() { return this.settling.value; }
  /** Stand-in karts shown while the vehicle system is still loading. */
  private standIn: GameSystem | null = null;
  private dropStandIn(r: RaceSession) { const s = this.standIn; this.standIn = null; if (s) this.safe(s, () => s.onRaceEnd?.(r, this.ctx)); }
  private async startNow(opts: GameOptions): Promise<RaceSession> {
    this.menuWarm?.handOver();
    this.stop();
    this.lastOpts = opts;
    const P = this.params;
    const def = this.pickTrack(opts);
    if (!def) throw new Error('no tracks registered');
    if (opts.track && def.id !== opts.track) this.fail('app', `unknown track '${opts.track}', using '${def.id}'`);
    this.ctx.setEnv({ timeOfDay: opts.timeOfDay ?? P.time ?? def.env?.timeOfDay ?? this.ctx.env.timeOfDay, weather: opts.weather ?? P.weather ?? (def.env?.weather as any) ?? this.ctx.env.weather });
    let view: TrackView | null = null;
    const cols = def.inCity ? [...this.colliders] : [];
    const G = this.progress, lateError = (id: string) => (err: unknown) => this.fail(id, err);
    try {
      view = (await G.run('view module', 0.05, () => bootTrace.span('modules:view', () => reg.loadTrackView(def.id)))) ?? null;
      if (view?.collisions) cols.push(...((await G.run('view collisions', 0.08, () => bootTrace.span('view:collisions', () => view!.collisions!(def, this.ctx)))) ?? []));
    } catch (err) { this.fail(def.id, err); }
    G.enter('sim', 0.12);
    const autoplay = opts.options?.autoplay ?? P.autoplay;
    const config: RaceConfig = { ...opts, options: { ...opts.options, autoplay } };
    let t = enterPhase('race:sim');
    const sim = createRace({ track: def, config, colliders: cols });
    leavePhase('race:sim', t);
    if (autoplay) for (const k of sim.karts) if (k.kind === 'player') { k.kind = 'ai'; k.ext.autoplay = true; }
    const r = new Session(sim);
    this.ctx.race = r;
    this.ctx.views[0].kart = r.focus;
    for (const ring of def.exclusions ?? []) world.masks.add(`track:${def.id}`, ring, ['buildings', 'vegetation', 'props']);
    for (const m of def.masks ?? []) world.masks.addMask(`track:${def.id}`, { appliesTo: ['props'], ...m });
    if (def.exclusions?.length || def.masks?.length) this.streamer.invalidate();
    // Capture mode keeps its original loading order.
    const prefetch = !!def.inCity && !this.manual && !P.manual && P.raw.get('bootPrefetch') !== '0';
    if (prefetch) this.streamer.warmWorkers();
    t = enterPhase('race:city');
    this.setCity(!!def.inCity);
    leavePhase('race:city', t);
    this.ctx.scene.add(r.root);
    enterPhase('view:build');
    if (view?.build) try {
      const attach = (v: Awaited<ReturnType<NonNullable<TrackView['build']>>>) => { if (v) { this.viewInst = asInstance(v); r.root.add(this.viewInst.object); } };
      attach(await G.run('track view', 0.3, () => bootTrace.span('view:build', () => view!.build!(r, this.ctx)), {
        late: (v) => { if (this.ctx.race === r) attach(v); else if (v) disposeInstance(asInstance(v)); }, lateError: lateError(def.id),
      }));
    } catch (err) { this.fail(def.id, err); }
    if (!view?.drawsRoad && !def.inCity) r.root.add(greyboxRoad(r.track, this.ctx.materials));
    this.frame.focus.copy(r.pose(r.focus).pos);
    t = enterPhase('raceStart');
    // Once the systems that own tile layers have seen the race, workers can build while the rest load.
    let owner = -1;
    const layers = this.streamer.stats().layers as string[];
    if (prefetch) this.systems.forEach((s, i) => { if (s.onRaceStart && (layers.includes(s.id) || layers.includes(s.slot ?? ''))) owner = i; });
    const weight = (s: GameSystem) => (!s.onRaceStart ? 0 : SLOW_STARTS.has(s.id) ? 12 : 1);
    const total = this.systems.reduce((n, s) => n + weight(s), 0) || 1;
    let passed = 0;
    for (let i = 0; i < this.systems.length; i++) {
      const s = this.systems[i];
      passed += weight(s);
      try {
        if (s.onRaceStart) {
          enterPhase(`start:${s.id}`);
          const karts = (s.slot ?? s.id) === 'vehicles', before = G.timedOut.length;
          const done = () => { if (this.ctx.race !== r) { if (!this.ctx.race) this.safe(s, () => s.onRaceEnd?.(r, this.ctx)); } else if (karts) this.dropStandIn(r); };
          await G.run(s.id, 0.3 + (0.6 * passed) / total, () => (bootTrace.on ? bootTrace.span(`start:${s.id}`, () => s.onRaceStart!(r, this.ctx)) : s.onRaceStart!(r, this.ctx)), {
            late: done, lateError: lateError(s.id),
          });
          if (karts && G.timedOut.length > before) { this.standIn = vehiclesStub(); void this.standIn.onRaceStart?.(r, this.ctx); }
        }
      } catch (err) { this.fail(s.id, err); }
      if (i === owner && i < this.systems.length - 1) try { this.streamer.prefetch(this.frame.focus); } catch (err) { console.warn('[app] tile prefetch failed', err); }
    }
    this.streamer.release();
    leavePhase('raceStart', t);
    if (P.debug.has('collision')) this.setDebug('collision', true);
    this.loop.acc = 0;
    this.ctx.events.emit('race:loaded', { trackId: def.id, mode: sim.config.mode });
    t = enterPhase('firstFrame'); G.enter('first frame', 1);
    const paced = this.settles && !this.manual ? this.ctx.services.get('firstDraws') : undefined;
    if (paced) {
      this.stepFrame(1 / 60, false, false);
      const { ctx, frame: f } = this;
      try { paced.trickle(() => { ctx.renderer.info.reset(); ctx.services.get('pipeline')!.render(f.dt, ctx.views, f.time); }, true); }
      catch (err) { console.warn('[app] paced first draws failed', err); }
    } else this.stepFrame(1 / 60, false);
    leavePhase('firstFrame', t);
    return r;
  }
  stop() {
    const r = this.ctx.race; if (!r) return;
    this.setTraversal(null);
    this.setSurface(true);
    this.dropStandIn(r);
    for (const s of this.systems) this.safe(s, () => s.onRaceEnd?.(r, this.ctx));
    for (const id of [...this.ents.keys()]) this.dropEnt(id);
    if (this.viewInst) disposeInstance(this.viewInst);
    this.viewInst = null; this.debugCol = null;
    disposeInstance({ object: r.root });
    r.dispose();
    this.ctx.race = null; this.pause(false);
    if (r.track.def.exclusions?.length || r.track.def.masks?.length) { world.masks.removeOwner(`track:${r.track.def.id}`); this.streamer.invalidate(); }
    this.ctx.events.emit('race:unloaded', { trackId: r.track.def.id });
  }
  pause(p: boolean) { if (p !== this.paused) { this.paused = p; this.ctx.events.emit('pause', { paused: p }); } }
  teleport(i: number, to: Parameters<GameControl['teleport']>[1]) {
    const r = this.ctx.race; if (!r) return;
    const pose = 's' in to ? r.track.respawnPose(to.s) : { pos: to.pos, heading: to.heading ?? r.track.project(to.pos).heading };
    r.sim.teleport(i, pose); r.snap();
  }
  setInput(inp: Partial<InputFrame> | null, i = this.ctx.race?.focus ?? 0) { const m = this.ctx.race?.sim.forced; if (!m) return; if (inp) m.set(i, { ...emptyInput(), ...inp }); else m.delete(i); }
  private savedClip: [number, number] | null = null;
  setTraversal(t: Traversal | null) {
    const cam = this.ctx.camera, prev = this.traversal;
    if (prev === t) return;
    this.traversal = null;
    prev?.exit?.();
    if (this.savedClip) { [cam.near, cam.far] = this.savedClip; this.savedClip = null; cam.updateProjectionMatrix(); }
    if (t && !this.traversal) {
      this.traversal = t; this.savedClip = [cam.near, cam.far];
      if (t.near !== undefined) { cam.near = t.near; cam.updateProjectionMatrix(); }
    }
  }
  setDebug(flag: string, on: boolean) {
    on ? this.params.debug.add(flag) : this.params.debug.delete(flag);
    const views = this.ctx.services.get('debugViews');
    if (views?.handles(flag)) { views.set(flag, on); return; }
    if (flag === 'stats') {
      this.debugEl?.remove(); this.debugEl = null;
      if (on) { this.debugEl = document.createElement('pre'); this.debugEl.style.cssText = 'position:fixed;right:8px;top:8px;margin:0;padding:8px;background:#000a;color:#9f9;font:12px monospace;z-index:9999;pointer-events:none'; document.body.appendChild(this.debugEl); }
    }
    if (flag === 'collision') {
      if (this.debugCol) disposeInstance({ object: this.debugCol });
      this.debugCol = on && this.ctx.race ? collisionView(this.ctx.race.track) : null;
      if (this.debugCol) this.ctx.race!.root.add(this.debugCol);
    }
  }

  // ---------- camera & sandbox ----------
  setView(v: string) {
    const [id, name] = v.split(/[:/]/);
    const lm = reg.landmarks(true).find((l) => l.id === id);
    if (!lm) { this.fail('app', `unknown view '${v}'`); return false; }
    this.camOverride = { ...landmarkView(lm, name) }; this.applyCam(); return true;
  }
  private applyCam() {
    const c = this.camOverride, cam = this.ctx.camera; if (!c) return;
    cam.position.set(c.pos.x, c.pos.y, c.pos.z); if (c.up) cam.up.set(c.up.x, c.up.y, c.up.z).normalize(); else cam.up.set(0, 1, 0); cam.lookAt(c.target.x, c.target.y, c.target.z);
    const fov = c.fov ?? this.params.fov;
    if (fov && cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }
  private async openSandbox(id: string) {
    const boxes = await reg.loadSandboxes((k, e) => this.fail(k, e));
    const lms = reg.landmarks(true);
    const key = id.replace(/^[a-z]+:/, '');
    const lm = id.startsWith('landmark:') ? lms.find((l) => l.id === key) : boxes.some((b) => b.id === key) ? undefined : lms.find((l) => l.id === key);
    const box = lm ? undefined : boxes.find((b) => b.id === key) ?? (key ? undefined : boxes[0]);
    try {
      let center: THREE.Vector3, radius: number, pose: CameraPose | undefined;
      if (lm) {
        this.sandboxInst = placeLandmark(lm, asInstance(await lm.build(this.ctx)));
        center = new THREE.Vector3(lm.origin.x, lm.origin.y, lm.origin.z); radius = Math.max(lm.radius, lm.height * 0.7); pose = landmarkView(lm);
      } else if (box) {
        this.sandboxInst = asInstance(await box.build(this.ctx, this.params.raw));
        center = new THREE.Vector3(); radius = box.radius ?? Math.max(1, new THREE.Box3().setFromObject(this.sandboxInst.object).getBoundingSphere(new THREE.Sphere()).radius); pose = box.view;
      } else throw new Error(`unknown sandbox '${id}'. Available: ${[...boxes, ...lms].map((b) => b.id).join(', ')}`);
      this.ctx.scene.add(this.sandboxInst.object);
      this.sandboxInst.setLod?.(Number(this.params.raw.get('lod') ?? 0));
      if (box?.ground !== false && this.params.raw.get('ground') !== '0') {
        const g = new THREE.Mesh(new THREE.CircleGeometry(radius * 20, 64).rotateX(-Math.PI / 2), this.ctx.materials.get('concrete'));
        g.position.copy(center).y -= 0.01; g.receiveShadow = true; this.ctx.scene.add(g);
      }
      const cam = this.ctx.camera;
      cam.near = Math.max(0.02, radius / 200); cam.updateProjectionMatrix();
      pose ??= { pos: { x: center.x + radius * 1.6, y: center.y + radius, z: center.z + radius * 2 }, target: { x: center.x, y: center.y + radius * 0.4, z: center.z } };
      if (!this.camOverride) {
        this.camOverride = pose; this.applyCam(); this.camOverride = null;
        this.controls = new OrbitControls(cam, this.ctx.renderer.domElement);
        this.controls.target.set(pose.target.x, pose.target.y, pose.target.z);
        this.controls.autoRotate = this.params.raw.get('orbit') === '1';
        this.controls.update();
      }
      this.frame.focus.copy(center);
    } catch (err) {
      this.fail('sandbox', err);
      this.ui.textContent = String((err as Error).message);
    }
  }

  // ---------- frame ----------
  private dropEnt(id: number) {
    const e = this.ents.get(id)!;
    if (e.v.dispose) { e.o.removeFromParent(); e.v.dispose(e.o); } else disposeInstance({ object: e.o });
    this.ents.delete(id);
  }
  private syncEnts(r: Session) {
    const live = new Set<number>();
    for (const e of r.sim.entities) {
      if (!e.alive) continue;
      live.add(e.id);
      let v = this.ents.get(e.id);
      if (!v) {
        const vis = this.visuals.get(e.type) ?? this.visuals.get('*') ?? entityStub;
        v = { o: vis.create(e, this.ctx), v: vis }; this.ents.set(e.id, v); r.root.add(v.o);
      }
      v.o.position.copy(r.entityPos(e)); v.o.rotation.set(0, e.heading, 0);
      v.v.update?.(v.o, e, this.frame, this.ctx);
    }
    for (const id of this.ents.keys()) if (!live.has(id)) this.dropEnt(id);
  }
  private simStep = () => {
    const r = this.ctx.race!;
    for (const k of r.sim.karts) if (k.kind === 'player') Object.assign(r.sim.inputs[k.id], this.traversal ? emptyInput() : this.frame.input.kart);
    r.step();
  };
  /** Advance sim and render clocks together and draw one frame. */
  rawOverride: RawInput | null = null;
  advance(sec: number) {
    const r = this.ctx.race;
    if (this.rawOverride) this.frame.input = this.rawOverride;
    if (r) {
      this.loop.acc += sec + 1e-9;
      while (this.loop.acc >= SIM_DT) { this.simStep(); this.loop.acc -= SIM_DT; }
      this.loop.acc = Math.max(0, this.loop.acc);
      r.snap(); this.flush();
    }
    this.clock(sec);
    this.stepFrame(sec, false);
  }
  private clock(dt: number) {
    const env = this.ctx.env;
    this.frame.time += dt; world.clock += dt;
    if (env.timeScale) { env.timeOfDay = (env.timeOfDay + (dt * env.timeScale) / 3600) % 24; updateSun(env); }
  }
  private flush() { const r = this.ctx.race; if (r) for (const e of r.sim.drainEvents()) this.ctx.events.emit('sim', e); }

  private pacer = new FramePacer();
  private tick = (now: number) => {
    requestAnimationFrame(this.tick);
    if (this.manual || this.held || contextLoss.lost) { this.lastNow = 0; return; }
    if (this.starting) {
      // Safety valve: a start hook that waits for a frame must not hang forever.
      if (this.valve.holds(now, this.progress.step)) { this.lastNow = 0; return; }
      console.warn('[app] race start is taking over 20 s; resuming frames');
      this.starting = false; this.overrun = true; this.holdSim = this.valve.on;
    }
    if (this.bootSettle && now < this.nextBootFrame) return;
    if (!this.pacer.ready(now, this.ctx.quality)) return;
    const dt = this.lastNow ? Math.min(0.1, (now - this.lastNow) / 1000) : 1 / 60;
    this.lastNow = now;
    if (bootTrace.on) {
      const t = performance.now();
      // While the first scene settles, keep systems ticking but leave most of the time to loading.
      const draw = !this.bootSettle || ++this.bootFrames % 4 === 0;
      this.stepFrame(dt, true, draw);
      const d = performance.now() - t;
      bootTrace.live.frames++; bootTrace.live.ms += d;
      this.nextBootFrame = now + Math.max(50, d * 4);
    } else this.stepFrame(dt, true);
    this.perf.frameMs += (dt * 1000 - this.perf.frameMs) * 0.05;
    this.perf.fps = 1000 / Math.max(1, this.perf.frameMs);
    if (this.debugEl && this.frame.frame % 15 === 0) {
      const s = this.streamer.stats(), m = this.ctx.renderer.info.memory, p = this.frame.focus;
      this.debugEl.textContent = `${this.perf.fps.toFixed(0)} fps  ${this.ctx.quality.tier}\nsim ${this.perf.simMs.toFixed(1)} upd ${this.perf.updateMs.toFixed(1)} rnd ${this.perf.renderMs.toFixed(1)} ms\ncalls ${this.perf.drawCalls} tris ${(this.perf.triangles / 1e6).toFixed(2)}M\ngeo ${m.geometries} tex ${m.textures}\ntiles ${s.loaded} (+${s.pending}) ${s.memoryMB}MB\n${p.x.toFixed(0)},${p.y.toFixed(0)},${p.z.toFixed(0)}  err ${this.errors.length}`;
    }
  };
  renderNow(n = 1) { for (let i = 0; i < n; i++) this.stepFrame(this.manual ? 0 : 1 / 60, false); }

  private stepFrame(realDt: number, live: boolean, draw = true) {
    const ctx = this.ctx, f = this.frame;
    if (live) { const base = this.input.poll(realDt); f.input = ctx.services.get('input')?.poll(realDt, base) ?? base; }
    if (this.rawOverride) f.input = this.rawOverride;
    else if (!live) f.input = this.input.state;
    const inp = f.input;
    if (live) {
      if (inp.pause && !this.wasPause && ctx.race && !this.systems.some((s) => s.slot === 'ui' && s.ownsPause)) this.pause(!this.paused);
      this.wasPause = inp.pause;
    }
    const dt = live && (this.paused || this.manual) ? 0 : realDt;
    f.dt = dt; f.frame++;
    if (live) this.clock(dt);
    const t0 = performance.now(), r = ctx.race;
    if (r && live && dt > 0 && !this.holdSim) { f.alpha = this.loop.advance(dt, this.simStep); r.interpolate(f.alpha); this.flush(); }
    const t1 = performance.now();
    const t = this.traversal;
    if (t) f.focus.set(t.focus.x, t.focus.y, t.focus.z);
    else if (r && !(this.camOverride && this.params.view)) f.focus.copy(r.pose(r.focus).pos);
    else if (!this.sandboxInst) f.focus.copy(ctx.camera.position);
    const mw = live && !r ? this.menuWarm : null;
    mw?.begin();
    for (const s of this.systems) {
      if (s.slot === 'camera' && (t || this.camOverride)) continue;
      if (mw?.rests(s)) continue;
      if (s.update) this.safe(s, () => s.update!(f, ctx));
    }
    const extra = this.standIn; if (extra) this.safe(extra, () => extra.update!(f, ctx));
    if (r && ctx.race === r) { try { this.syncEnts(r); this.viewInst?.update?.(f, ctx, 0); } catch (err) { if (this.errors.length < 50) this.fail('entities', err); } }
    this.sandboxInst?.update?.(f, ctx, ctx.camera.position.distanceTo(f.focus));
    t?.update(f, inp, ctx.camera);
    if (this.camOverride) this.applyCam(); else this.controls?.update();
    this.streamer.update(f);
    if (!mw || mw.ticking) this.landmarks.update(f);
    for (const s of this.systems) if (s.lateUpdate && !mw?.rests(s)) this.safe(s, () => s.lateUpdate!(f, ctx));
    this.applyCam();
    const t2 = performance.now();
    if (!draw || mw?.hides(f)) return;
    const paced = live && (this.trickle ?? (this.overrun || this.bootSettle ? this.ctx.services.get('firstDraws') : null));
    if (paced) {
      try { paced.trickle(() => { ctx.renderer.info.reset(); ctx.services.get('pipeline')!.render(dt, ctx.views, f.time); }); return; }
      catch (err) { console.warn('[app] paced first draws failed', err); if (paced.failed()) return; this.trickle = null; this.overrun = false; }
    }
    ctx.renderer.info.reset();
    const tail = this.manual ? undefined : ctx.services.get('firstDraws');
    try { if (tail?.tailing) tail.drawTail(() => ctx.services.get('pipeline')!.render(dt, ctx.views, f.time)); else ctx.services.get('pipeline')!.render(dt, ctx.views, f.time); }
    catch (err) { this.fail('pipeline', err); ctx.services.provide('pipeline', defaultPipeline(ctx)); this.resize(); }
    const progs = ctx.renderer.info.programs ?? [];
    if (progs.length !== this.seenPrograms || f.frame % 60 === 0) {
      this.seenPrograms = progs.length;
      for (const p of progs as any[]) if (p.diagnostics?.runnable === false && !this.badPrograms.has(p)) {
        this.badPrograms.add(p);
        const d = p.diagnostics, log = (d.fragmentShader?.log || d.vertexShader?.log || d.programLog || '').trim().split('\n')[0];
        this.errors.push({ source: 'shader', message: `${p.name || p.type}: ${log}` });
      }
    }
    const info = ctx.renderer.info.render;
    Object.assign(this.perf, { simMs: t1 - t0, updateMs: t2 - t1, renderMs: performance.now() - t2, drawCalls: info.calls, triangles: info.triangles });
  }
}
