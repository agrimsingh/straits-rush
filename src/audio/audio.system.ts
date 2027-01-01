import type { FrameInfo, GameSystem, QualitySettings, RaceSession, WorldContext } from '../core/world-types';
import type { AudioApi, AudioState, EnvInput, MusicOpts, PlayOpts } from './api';
import type { StingerId } from './bank';
import { AMBIENCE } from './ambience/map';
import { SimReader, courseEnv, sceneHour, scenePhase, simScene, v3, viewListener } from './drive/adapt';
import type { AListener, AScene } from './drive/frame';
import { isRoam } from './drive/music';
import { createRuntime } from './index';
import type { Runtime } from './live/runtime';
import { CityBridge } from './live/city';
import { UiBridge } from './live/ui';
import { trackAlias, type Bus } from './mix/commands';

declare module '../core/world-types' { interface ServiceMap { audio: AudioApi } }
declare module '../core/events' {
  interface AppEvents {
    'audio:ui': { name: string };
    'audio:play': { cue: string } & PlayOpts;
    'audio:stinger': { id: StingerId };
    'audio:music': { id: string | null } & MusicOpts;
    'audio:volume': { bus: Bus; volume: number };
    'audio:mute': { muted?: boolean };
    'audio:env': EnvInput;
    'audio:toggle': { visible: boolean };
    /** Emitted by this system. */
    'audio:changed': AudioState;
  }
}

/** Read a gameplay adapter's per-tick item events, which are only valid right after each tick. */
function hookTicks(race: RaceSession, reader: SimReader): () => void {
  const s = race as RaceSession & { step?: () => void };
  if (typeof s.step !== 'function' || !reader.needsTicks) return () => {};
  const orig = s.step;
  const wrapped = function () {
    orig.call(s);
    if (reader.needsTicks) reader.tick(); else restore();
  };
  const own = Object.prototype.hasOwnProperty.call(s, 'step');
  const restore = () => { if (s.step !== wrapped) return; if (own) s.step = orig; else delete s.step; };
  s.step = wrapped;
  return restore;
}

function camOf(c: WorldContext['camera']) {
  c.updateMatrixWorld();
  const e = c.matrixWorld.elements;
  return { pos: v3(c.position), fwd: [-e[8], -e[9], -e[10]] as [number, number, number] };
}

/** Slots know their item while still rolling, which gives time to fetch its sounds. */
function prefetch(rt: Runtime, race: RaceSession) {
  for (const k of race.sim.karts) for (const s of k.items) if (s?.id) rt.prefetchItem(s.id);
}

export default (): GameSystem => {
  let rt: Runtime | null = null;
  let reader: SimReader | null = null;
  let ui: UiBridge | null = null;
  let city: CityBridge | null = null;
  let roads = (): any => undefined;
  let noUi = 0, idleFed = false, idleT = 0, lookT = 0;
  let scene: AScene | null = null;
  let unhook = () => {};
  let lastT = 0, fed = false;
  const offs: (() => void)[] = [];
  const guard = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => { try { fn(...a); } catch { /* audio must never break the game */ } };

  const enter = (race: RaceSession) => {
    leave();
    if (!rt || rt.flags.mode === 'off') return;
    scene = simScene(race.sim, courseEnv(roads()));
    reader = new SimReader(race.sim);
    reader.ev.length = 0;
    unhook = hookTicks(race, reader);
    city?.reset();
    lookT = 0;
    lastT = race.sim.time; fed = false;
    rt.setEnv({ zone: null });
    rt.begin(scene);
  };
  const leave = () => { unhook(); unhook = () => {}; reader?.dispose(); reader = null; scene = null; };
  const menu = (ctx: WorldContext) => {
    if (!rt || scene) return;
    scene = ctx.params.mode === 'spectate' || ctx.params.view ? { track: 'roam', mode: 'freeroam' } : { track: 'menu', mode: 'menu' };
    idleFed = false;
    rt.begin(scene);
  };

  return {
    id: 'audio', slot: 'audio', inSandbox: false,
    init: guard((ctx: WorldContext) => {
      const a = (rt = createRuntime({ search: ctx.params.raw, toggle: ctx.ui, hud: ctx.params.hud, deferScene: true, seed: ctx.params.seed }));
      a.setQuality(ctx.quality.tier);
      ctx.services.provide('audio', a);
      if (a.flags.mode === 'off') return;
      const ev = ctx.events;
      offs.push(
        ev.on('audio:ui', guard((e) => a.ui(typeof e === 'string' ? e : e.name))),
        ev.on('audio:play', guard(({ cue, ...o }) => a.play(cue, o))),
        ev.on('audio:stinger', guard((e) => a.stinger(e.id))),
        ev.on('audio:music', guard(({ id, ...o }) => a.setMusic(id, o))),
        ev.on('audio:volume', guard((e) => a.setVolume(e.bus, e.volume))),
        ev.on('audio:mute', guard((e) => a.setMuted(e?.muted ?? !a.isMuted()))),
        ev.on('audio:env', guard((e) => a.setEnv(e))),
        ev.on('audio:toggle', guard((e) => a.setToggleVisible(e.visible))),
        a.onChange((s) => ev.emit('audio:changed', s)),
      );
      const bus = ev as any;
      const io = { get: (n: string) => (ctx.services as any).get(n), on: (t: string, fn: (e: any) => void) => bus.on(t, fn) };
      ui = new UiBridge(a, io);
      roads = () => ctx.world?.services?.get('roads');
      city = new CityBridge({ ...io, get: (n) => io.get(n) ?? (n === 'roads' ? ctx.world?.services?.get(n) : undefined) }, (e) => a.event(e), a.flags.record || Object.keys(a.bank.cues).some((c) => c.startsWith('step.')));
    }),
    onQuality: guard((q: QualitySettings) => rt?.setQuality(q.tier)),
    onRaceStart: guard((race: RaceSession) => enter(race)),
    // Menu music starts on the next frame, so a restart does not flash the menu theme.
    onRaceEnd: guard(() => { leave(); rt?.setPaused(false); rt?.end(); }),
    lateUpdate: guard((f: FrameInfo, ctx: WorldContext) => {
      if (!rt || rt.flags.mode === 'off') return;
      if (f.input?.gamepad) rt.tryGamepad();
      if (ui && !rt.hosted && noUi < 120) { if (noUi++ % 30 === 0) ui.adopt(); }
      if (!rt.active) { if (reader) reader.ev.length = 0; return; }
      const race = ctx.race;
      const env = ctx.env;
      if (ui) rt.setPaused(!!race && !rt.flags.record && (ctx.game.paused || ui.covered));
      if (!race || !reader || !scene) {
        if (ui?.loading && !scene) return;
        menu(ctx);
        idleT += f.dt;
        if (idleT <= 0 && (rt.flags.record || idleFed)) return;
        if (idleFed && idleT < 0.1) return;
        idleFed = true;
        const c = camOf(ctx.camera), dt = idleT; idleT = 0;
        rt.frame({ dt, ph: isRoam(scene!) ? 'free' : 'menu', L: [{ k: -1, ...c, vel: [0, 0, 0] }], K: [], E: [], ev: [], city: isRoam(scene!) ? city?.sample(c.pos, dt, false) : undefined, hour: env.timeOfDay, rain: env.rain, indoor: env.indoor ?? 0 });
        return;
      }
      const el = race.sim.time - lastT;
      const dt = Math.max(0, Math.min(1, el));
      if (ui?.loading || (ctx.game.paused && !rt.flags.record)) return;
      // 30 Hz is plenty for control data; events go out on the frame they happen.
      if (fed && (dt === 0 || (dt < 1 / 32 && !reader.ev.length && !rt.flags.record))) return;
      lastT = race.sim.time; fed = true;
      const fr = reader.read();
      const views = ctx.views.length ? ctx.views : [{ camera: ctx.camera, kart: race.focus }];
      const L: AListener[] = views.map((v, i) => {
        const c = camOf(v.camera);
        return viewListener(c.pos, c.fwd, ctx.game.traversal ? undefined : fr.K.find((k) => k.id === v.kart), i, views.length);
      });
      if ((lookT -= dt) <= 0 && rt.out) { lookT = 0.25; prefetch(rt, race); }
      const given = (race.config as { timeOfDay?: number }).timeOfDay ?? ctx.params.time;
      const tv = ctx.game.traversal as { id?: string } | null | undefined;
      const life = race.track.def.inCity ? city?.sample(L[0].pos, dt, !isRoam(scene), tv?.id ?? '') : undefined;
      if (tv && city?.vel && L[0].k < 0) L[0].vel = city.vel;
      rt.frame({ dt, city: life, ph: scenePhase(scene, fr.ph), L, K: fr.K, E: fr.E, ev: fr.ev, hour: Math.round(sceneHour(race.track.def, given, env.timeOfDay, AMBIENCE.defaults, trackAlias) * 100) / 100, rain: env.rain, indoor: Math.round((env.indoor ?? 0) * 20) / 20 });
    }),
    dispose() { leave(); city?.dispose(); city = null; ui?.dispose(); ui = null; offs.splice(0).forEach((f) => f()); rt?.dispose(); rt = null; },
  };
};
