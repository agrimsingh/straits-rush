/** Lean phone audio: engine, driving, items, race calls, menu clicks and streamed music. */
import type { AudioApi } from '../../audio/api';
import { SimReader, scenePhase, simScene, v3, viewListener } from '../../audio/drive/adapt';
import type { AScene } from '../../audio/drive/frame';
import { UiBridge, type UiApi } from '../../audio/live/ui';
import type { FrameInfo, GameSystem, RaceSession, WorldContext } from '../../core/world-types';
import { PHONE_ORDER } from '../core/services';
import { PhoneAudio } from './runtime';

declare module '../../core/world-types' { interface ServiceMap { audio: AudioApi } }

const guard = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => { try { fn(...a); } catch { /* audio must never break the game */ } };

export default (): GameSystem => {
  let a: PhoneAudio | null = null, ui: UiBridge | null = null, reader: SimReader | null = null, scene: AScene | null = null;
  let lastT = 0, fed = false, tries = 0;
  const offs: (() => void)[] = [];
  const leave = () => { reader?.dispose(); reader = null; scene = null; };

  return {
    id: 'audio', slot: 'audio', order: PHONE_ORDER.audio, inSandbox: false,
    init: guard((ctx: WorldContext) => {
      const rt = (a = new PhoneAudio({ search: ctx.params.raw }));
      ctx.services.provide('audio', rt);
      (window as any).__audio = { mode: rt.live ? 'live' : 'off', api: rt, stats: () => rt.stats() };
      if (!rt.live) return;
      const ev = ctx.events as any;
      const on = (t: string, fn: (e: any) => void) => offs.push(ev.on(t, guard(fn)));
      on('audio:ui', (e) => rt.ui(typeof e === 'string' ? e : e.name));
      on('audio:play', ({ cue, ...o }) => rt.play(cue, o));
      on('audio:stinger', (e) => rt.stinger(e.id));
      on('audio:music', ({ id, ...o }) => rt.setMusic(id, o));
      on('audio:volume', (e) => rt.setVolume(e.bus, e.volume));
      on('audio:mute', (e) => rt.setMuted(e?.muted ?? !rt.isMuted()));
      offs.push(rt.onChange((s) => ev.emit('audio:changed', s)));
      ui = new UiBridge(rt as unknown as UiApi, { get: (n) => (ctx.services as any).get(n), on: (t, fn) => ev.on(t, fn) });
    }),
    onRaceStart: guard((race: RaceSession) => {
      leave();
      if (!a?.live) return;
      scene = simScene(race.sim);
      reader = new SimReader(race.sim);
      reader.ev.length = 0;
      lastT = race.sim.time; fed = false;
      a.begin(scene);
    }),
    onRaceEnd: guard(() => { leave(); a?.setPaused(false); a?.end(); }),
    lateUpdate: guard((_f: FrameInfo, ctx: WorldContext) => {
      if (!a?.live || !ui) return;
      if (!a.hosted && tries < 120 && tries++ % 30 === 0) ui.adopt();
      if (!a.active) { if (reader) reader.ev.length = 0; return; }
      const race = ctx.race;
      a.setPaused(!!race && (ctx.game.paused || ui.covered));
      if (!race || !reader || !scene) {
        if (scene || ui.loading) return;
        scene = { track: 'menu', mode: 'menu' };
        a.begin(scene);
        a.frame({ dt: 0, ph: 'menu', L: [{ k: -1, pos: [0, 0, 0], fwd: [0, 0, -1], vel: [0, 0, 0] }], K: [], E: [], ev: [] });
        return;
      }
      if (ui.loading || ctx.game.paused) return;
      const dt = Math.max(0, Math.min(1, race.sim.time - lastT));
      if (fed && (dt === 0 || (dt < 1 / 24 && !reader.ev.length))) return;
      lastT = race.sim.time; fed = true;
      const fr = reader.read(), cam = ctx.camera;
      cam.updateMatrixWorld();
      const e = cam.matrixWorld.elements;
      const k = fr.K.find((q) => q.id === (ctx.views[0]?.kart ?? race.focus));
      a.frame({ dt, ph: scenePhase(scene, fr.ph), L: [viewListener(v3(cam.position), [-e[8], -e[9], -e[10]], k)], K: fr.K, E: fr.E, ev: fr.ev });
    }),
    dispose() {
      leave(); ui?.dispose(); ui = null;
      offs.splice(0).forEach((f) => f());
      const w = window as any;
      if (w.__audio?.api === a) delete w.__audio;
      a?.dispose(); a = null;
    },
  };
};
