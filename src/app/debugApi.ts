import { skiesLoading, skiesReady } from '../perf/mem/boot/skies';
import type { App } from './app';
import { geoCamera, parseCam, parseTime, parseWeather } from '../core/params';
import { toLat, toLon, headingToBearing } from '../core/geo';
import { landmarks, loadSandboxes } from '../core/registry';
import type { CameraPose, EnvState, GameOptions, RawInput } from '../core/world-types';
import type { QualityTier } from '../core/quality';
import { emptyInput, SIM_DT, type InputFrame } from '../sim/types';
import { trackOutline } from '../sim/trackTypes';
import type { Vec3 } from '../core/math';

type V = Vec3 | [number, number, number];
const v3 = (v: V): Vec3 => (Array.isArray(v) ? { x: v[0], y: v[1], z: v[2] } : v);

type CamArg = CameraPose | number[] | string | { lat: number; lon: number; alt?: number; bearingDeg?: number; pitchDeg?: number; fov?: number } | { position: V; target?: V; bearingDeg?: number; pitchDeg?: number; fovDeg?: number; fov?: number; up?: V } | null;

/** window.__game: stable surface for evaluation tools. */
export function installDebugApi(app: App, ready: Promise<void>) {

  const api = {
    version: 1,
    ready, isReady: false, app,
    get ctx() { return app.ctx; },
    get scene() { return app.ctx.scene; },
    get camera() { return app.ctx.camera; },
    get renderer() { return app.ctx.renderer; },
    get services() { return app.ctx.services; },
    get sim() { return app.session?.sim ?? null; },
    /** Plain JSON snapshot of everything. */
    getState() {
      const c = app.ctx.camera, d = c.getWorldDirection(c.position.clone()), r = app.session;
      return {
        ready: api.isReady, quality: app.ctx.quality.tier, paused: app.paused, manual: app.manual, frame: app.frame.frame,
        env: structuredClone(app.ctx.env), errors: [...app.errors],
        camera: { pos: c.position.toArray(), dir: d.toArray(), fov: c.fov, lat: toLat(c.position.z), lon: toLon(c.position.x), bearingDeg: headingToBearing(Math.atan2(-d.x, -d.z)) },
        perf: api.perf(), systems: app.systems.map((s) => ({ id: s.id, slot: s.slot, stub: !!s.stub })), landmarks: app.landmarks.loaded,
        race: r ? { track: r.track.def.id, mode: r.sim.config.mode, focus: r.focus, tick: r.sim.tick, time: r.sim.time, ...JSON.parse(JSON.stringify({ status: r.sim.status, karts: r.sim.karts, entities: r.sim.entities })) } : null,
      };
    },
    perf: () => ({ ...app.perf, ...app.ctx.renderer.info.memory, programs: app.ctx.renderer.info.programs?.length, stream: app.streamer.stats(), heapMB: ((performance as any).memory?.usedJSHeapSize ?? 0) / 1048576 }),
    /** Pin the camera. Accepts a pose, [x,y,z,tx,ty,tz], any ?cam string, {lat,lon,alt,bearingDeg,pitchDeg}, or null to release. Settles streaming unless wait=false. */
    async setCamera(c: CamArg, wait = true, fov?: number) {
      let pose: CameraPose | { position: V; target?: V; bearingDeg?: number; pitchDeg?: number; fovDeg?: number; fov?: number } | null;
      if (c === null) pose = null;
      else if (typeof c === 'string' || Array.isArray(c)) pose = parseCam(String(c)) ?? null;
      else if ('lat' in c) pose = { ...geoCamera(c.lat, c.lon, c.alt, c.bearingDeg, c.pitchDeg), fov: c.fov };
      else if ('position' in c) {
        const p = v3(c.position);
        pose = c.target ? { pos: p, target: v3(c.target) } : parseCam(`look:${p.x},${p.y},${p.z},${c.bearingDeg ?? 0},${c.pitchDeg ?? 0}`)!;
        pose.fov = c.fovDeg ?? c.fov;
        if (c.up) pose.up = v3(c.up);
      } else pose = { ...c };
      if (pose && fov) pose.fov = fov;
      if (!pose) app.ctx.camera.up.set(0, 1, 0);
      app.camOverride = pose;
      if (wait) await app.settle(); else app.renderNow();
     },
    async setView(v: string) { const ok = app.setView(v); await app.settle(); return ok; },
    clearCamera() { app.camOverride = null; app.ctx.camera.up.set(0, 1, 0); app.renderNow(); },
    /** Advance sim AND render clocks by `seconds`, synchronously, then draw one frame. Works without a race. */
    step(seconds = 1 / 60, input?: Partial<InputFrame>) { if (input) app.setInput(input); app.advance(seconds); return app.frame.time; },
    /** Same, counted in 120 Hz sim ticks. */
    stepTicks(n = 1, input?: Partial<InputFrame>) { return api.step(n * SIM_DT, input); },
    advance(seconds: number, input?: Partial<InputFrame>) { return api.step(seconds, input); },
    outline(spacing = 5) { return app.session ? trackOutline(app.session.track, spacing) : null; },
    /** Freeze real-time simulation so only step() advances it. */
    setManual(on: boolean) { app.manual = on; app.loop.acc = 0; },
    setInput(i: Partial<InputFrame> | null, kart?: number) { app.setInput(i, kart); },
    /** Feed device-level input (also in manual mode) for traversals: { keys: ['KeyW'], kart: { throttle: 1 }, look: { x: 1 }, interact: true }. Held until the next call; null clears. */
    setRawInput(r: (Partial<Omit<RawInput, 'keys' | 'kart' | 'look' | 'pointer'>> & { keys?: string[]; kart?: Partial<InputFrame>; look?: Partial<RawInput['look']>; pointer?: Partial<RawInput['pointer']> }) | null) {
      app.rawOverride = r && { interact: false, pause: false, gamepad: false, ...r, keys: new Set(r.keys ?? []), kart: { ...emptyInput(), ...r.kart }, look: { x: 0, y: 0, ...r.look }, pointer: { dx: 0, dy: 0, ...r.pointer } };
    },
    /** teleport({s}) | teleport({x,y,z,heading?}) | teleport(s) */
    async teleport(to: number | { s: number } | { x: number; y?: number; z: number; heading?: number }, kart = app.session?.focus ?? 0, wait = true) {
      const r = app.session; if (!r) return;
      if (typeof to === 'number') to = { s: to };
      app.teleport(kart, 's' in to ? to : { pos: { x: to.x, y: to.y ?? r.track.project({ x: to.x, y: 0, z: to.z }).center.y, z: to.z }, heading: to.heading });
      if (wait) await app.settle(); else app.renderNow();
    },
    async setEnv(e: Partial<EnvState> | { time?: string | number; weather?: string }) {
      const { time, weather, ...rest } = e as any;
      app.ctx.setEnv({ ...rest, ...(time !== undefined ? { timeOfDay: parseTime(String(time)) } : {}), ...(weather ? { weather: parseWeather(weather) } : {}) });
      if (skiesLoading()) await skiesReady();
      app.renderNow(3);
    },
    async setQuality(q: QualityTier) { app.ctx.setQuality(q); await app.settle(); },
    async start(o: GameOptions) { await app.start(o, true); await app.settle(); },
    follow(kart: number) { if (app.session) { app.session.focus = kart; app.ctx.views[0].kart = kart; app.renderNow(); } },
    pause: (p = true) => app.pause(p),
    setTimeScale(s: number) { app.loop.timeScale = s; app.loop.maxSteps = Math.max(8, Math.ceil(8 * s)); },
    settle: (ms?: number) => app.settle(ms),
    render: (n = 1) => app.renderNow(n),
    /** PNG data URL of a freshly rendered frame. */
    screenshot(type = 'image/png') { app.renderNow(); return app.ctx.renderer.domElement.toDataURL(type, 0.92); },
    setDebug: (f: string, on = true) => app.setDebug(f, on),
    setHud(on: boolean) { app.ctx.params.hud = on; app.ctx.ui.style.display = on ? '' : 'none'; app.renderNow(); },
    save() { return app.session?.sim.snapshot(); },
    load(s: any) { app.session?.sim.restore(s); app.session?.snap(); app.renderNow(); },
    async list() { return { tracks: app.tracks.map((t) => t.id), landmarks: landmarks(true).map((l) => ({ id: l.id, views: Object.keys(l.views ?? {}) })), sandboxes: (await loadSandboxes()).map((s) => s.id) }; },
  };
  ready.then(() => { api.isReady = true; (window as any).ready = true; }, () => {});
  (window as any).__game = api;
  return api;
}
