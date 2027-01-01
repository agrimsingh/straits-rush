import type { GameOptions, GameSystem, RaceSession, WorldContext } from '../../../core/world-types';
import { tracks } from '../../../sim/registry';

import { SIM_HZ } from '../../../sim/types';
import { CAMERAS, cameraAt, isCamera, type ReplayCamera } from '../core/cameras';
import { GhostRecorder, ghostMatches, ghostTimeDelta, sampleGhost, serializeGhost, type Ghost } from '../core/ghost';
import { PosePlayback } from '../core/playback';
import { emptyPose, samplePose } from '../core/pose';
import { describeReplay, encodeReplay, ReplayRecorder, replaySizes, replayToString, type Replay } from '../core/replay';
import { verifyReplay, type VerifyOptions } from '../core/resim';
import { engineId, isolatedAsync, playbackConfig, raceFactory } from '../factory';
import { crossEngine } from '../core/resim';
import { fmt, playbackBar, statusBar, type Bar } from './bar';
import { GhostView } from './ghostView';
import { asGhost, asReplay, defaultKart, load, save, saved, type ReplaySource } from './storage';

/** Members of the engine's App and Session that this module leans on, all optional. */
type Host = WorldContext['game'] & { camOverride?: unknown; manual?: boolean; renderNow?(n?: number): void; settle?(): Promise<void> };
type Sess = RaceSession & { snap?(): void; interpolate?(a: number): void };

const MAX_SPEED = 16;
const on = (v: string | null): v is string => v !== null && !['0', 'false', 'off', 'no'].includes(v);
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function createRuntime(ctx: WorldContext) {
  const P = ctx.params, Q = P.raw, host = ctx.game as Host;
  const qnum = (k: string) => (Q.get(k) && Number.isFinite(+Q.get(k)!) ? +Q.get(k)! : undefined);
  const errors: string[] = [];
  const fail = (e: unknown) => { errors.push(msg(e)); ctx.events.emit('error', { source: 'replay', message: msg(e) }); console.error('[replay]', e); };

  const recParam = Q.get('record');
  const recKey = !on(recParam) ? null : ['', '1', 'true', 'on'].includes(recParam) ? 'last' : recParam;
  let wanted: Replay | null = null, ghost: Ghost | null = null;
  if (on(Q.get('replay'))) try { wanted = asReplay(await load('replay', Q.get('replay') || 'last')); } catch (e) { fail(e); }
  if (on(Q.get('ghost'))) try { ghost = asGhost(await load('ghost', Q.get('ghost') || 'last'), qnum('ghost-kart')); } catch (e) { fail(e); }

  let race: Sess | null = null;
  let pb: PosePlayback | null = null;
  let rec: ReplayRecorder | null = null;
  let grec: GhostRecorder | null = null;
  let last: Replay | null = null;
  let view: GhostView | null = null;
  let bar: Bar | null = null;
  let playing = true, speed = 1, loop = on(Q.get('replay-loop')), camera: ReplayCamera = 'chase';
  let delta: number | null = null;
  const pose = emptyPose();

  // Steer the engine's first race toward the recorded one.
  const startOpts = (r: Replay): GameOptions => ({ ...playbackConfig(r.config), track: r.track });
  if ((wanted || ghost) && !Q.has('menu')) P.menu = false;
  if (wanted) { P.track = wanted.track; P.mode = wanted.config.mode; }
  else if (ghost && !P.track && tracks.has(ghost.track)) {
    P.track = ghost.track; P.mode ??= 'timetrial'; P.speedClass ??= ghost.speedClass;
  }
  const origStart = host.start;
  host.start = (o: GameOptions) => { const r = wanted; return r ? isolatedAsync(() => origStart.call(host, startOpts(r))) : origStart.call(host, o); };

  const need = () => { if (!pb) throw new Error('no replay is playing'); return pb; };
  const redraw = () => { if (host.manual) host.renderNow?.(1); };
  const snap = () => { race?.snap?.(); race?.interpolate?.(1); };
  const resetChase = () => { try { ctx.services.get('cameraRig')?.setMode?.('reset'); } catch { /* optional */ } };

  function jump(tick: number) { pb!.sim.drainEvents(); pb!.seek(tick); snap(); resetChase(); }

  function tickPlayback() {
    const p = pb!;
    if (!playing) return;
    p.advance(speed);
    if (p.tick >= p.replay.ticks) { if (loop && p.replay.ticks > 0) jump(0); else playing = false; }
  }
  function follow(i: number) {
    if (!race) return;
    if (!Number.isInteger(i) || !race.sim.karts[i]) throw new Error(`no kart ${i}`);
    race.focus = i; if (ctx.views[0]) ctx.views[0].kart = i;
    resetChase();
  }
  function setCamera(c: ReplayCamera) {
    if (!isCamera(c)) throw new Error(`unknown camera '${c}' (${CAMERAS.join(', ')})`);
    camera = c; resetChase();
  }
  function setSpeed(s: number) {
    if (!(s > 0)) throw new Error('speed must be > 0');
    speed = Math.min(MAX_SPEED, s);
  }
  function play() { const p = need(); if (p.tick >= p.replay.ticks) jump(0); playing = true; }

  const current = (): Replay => { const r = rec?.snapshot() ?? last ?? pb?.replay; if (!r) throw new Error('nothing recorded'); return r; };
  function store(key: string) { save('replay', key, replayToString(current())); return key; }
  function download(name = `${current().track}.replay`) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([encodeReplay(current()) as Uint8Array<ArrayBuffer>], { type: 'application/octet-stream' }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function autosave() { if (rec && recKey && rec.ticks > 0) try { save('replay', recKey, replayToString(rec.snapshot())); } catch (e) { console.warn('[replay]', msg(e)); } }

  async function mountGhost() {
    view?.dispose(); view = null; delta = null;
    if (!ghost || !race) return;
    const v = (view = new GhostView(ctx, ghost, race.root));
    placeGhost(0);
    await ctx.track(v.ready);
    if (view === v) placeGhost(0);
  }
  function placeGhost(dt: number) {
    if (!view || !ghost || !race) return;
    const sim = race.sim, t = sim.status.clock, started = sim.status.phase === 'racing' || sim.status.phase === 'finished';
    sampleGhost(ghost, t, pose);
    const k = sim.karts[race.focus];
    delta = started && k ? ghostTimeDelta(ghost, k.progress.distance, t) : null;
    // Fade when the camera is inside it and after its run ends.
    const cam = Math.hypot(ctx.camera.position.x - pose.pos.x, ctx.camera.position.y - pose.pos.y, ctx.camera.position.z - pose.pos.z);
    view.place(pose, Math.min(1, Math.max(0, (cam - 1.5) / 2), Math.max(0, 1 - Math.max(0, t - ghost.duration))), dt);
  }

  const api = {
    version: 1,
    get replay() { return pb?.replay ?? null; },
    get state() {
      const r = pb?.replay;
      return {
        mode: pb ? 'playback' : rec ? 'recording' : 'idle', playing: !!pb && playing, time: pb ? pb.time : (rec?.ticks ?? 0) / SIM_HZ,
        tick: pb ? pb.tick : rec?.ticks ?? 0, duration: r?.duration ?? 0, speed, loop, kart: race?.focus ?? 0, camera,
        karts: race?.sim.karts.length ?? 0, track: race?.track.def.id ?? null,
        ghost: ghost ? { track: ghost.track, name: ghost.name, duration: ghost.duration, finishTime: ghost.finishTime, matches: !!race && ghostMatches(ghost, race.track.def), delta, pos: { ...pose.pos } } : null,
        errors: [...errors],
      };
    },
    cameras: [...CAMERAS],
    play() { play(); redraw(); },
    pause() { need(); playing = false; redraw(); },
    toggle() { if (playing) api.pause(); else api.play(); },
    /** Seconds on the replay timeline (0 = race creation, including countdown). */
    seek(seconds: number) { jump(seconds * need().replay.hz); redraw(); },
    seekTick(tick: number) { need(); jump(tick); redraw(); },
    setSpeed(s: number) { setSpeed(s); redraw(); },
    setLoop(v: boolean) { loop = !!v; },
    follow(i: number) { follow(i); redraw(); },
    setCamera(c: ReplayCamera) { setCamera(c); redraw(); },
    info: () => describeReplay(current()),
    size: () => replaySizes(current()),
    /** Pose of any kart at any time of the loaded replay. */
    sample: (kart: number, seconds: number) => samplePose(need().replay.poses[kart], seconds),
    events: (from = 0, to = Infinity) => { const p = need(), hz = p.replay.hz; return p.timeline.eventsBetween(from * hz, Math.min(to * hz, p.replay.ticks)); },
    /** Re-simulate the loaded or recorded replay in this page. Blocks while running. */
    verify: (o?: VerifyOptions) => { const r = current(); return verifyReplay(r, raceFactory, { tolerance: crossEngine(r, engineId()), ...o }); },
    /** 0 when exact verification suits this engine, else the default tolerance in metres. */
    autoTolerance: () => crossEngine(current(), engineId()),
    /** Switch to playing another replay. */
    async load(src: ReplaySource) {
      const r = asReplay(await load('replay', src));
      endRecording(); wanted = r;
      await host.start(startOpts(r)); await host.settle?.();
    },
    /** Finish recording; returns the encoded text. */
    stop() { endRecording(); return replayToString(current()); },
    /** Encoded text of the current recording or replay. */
    export: () => replayToString(current()),
    save: (key = recKey ?? 'last') => store(key),
    list: () => ({ replays: saved('replay'), ghosts: saved('ghost') }),
    download,
    /** Ghost text of the focused kart's recorded run, or of `kart` from the current replay. */
    ghostExport(kart?: number) {
      if (grec && !grec.empty && kart === undefined) return serializeGhost(grec.finish());
      const r = current(); return serializeGhost(asGhost(r, kart ?? defaultKart(r)));
    },
    saveGhost(key = recKey ?? 'last', kart?: number) { save('ghost', key, api.ghostExport(kart)); return key; },
    async setGhost(src: ReplaySource | null, kart?: number) { ghost = src === null ? null : asGhost(await load('ghost', src), kart); await mountGhost(); redraw(); },
  };

  function endRecording() {
    if (!rec) return;
    last = rec.finish(); rec = null;
    if (recKey && last.ticks > 0) try { save('replay', recKey, replayToString(last)); } catch (e) { console.warn('[replay]', msg(e)); }
  }
  const attempt = (fn: () => void) => () => { try { fn(); flash = 'saved'; } catch (e) { flash = msg(e); } flashUntil = performance.now() + 2000; };
  let flash = '', flashUntil = 0, offEnd: (() => void) | null = null;
  const onHide = () => autosave();
  addEventListener('pagehide', onHide);

  function syncBar() {
    if (!bar) return;
    bar.sync(P.hud);
    if (!P.hud) return;
    const bits: string[] = [];
    if (rec) bits.push(`● REC ${fmt(rec.ticks / SIM_HZ)}`);
    if (ghost) bits.push(delta === null ? 'ghost' : `ghost ${delta >= 0 ? '+' : '−'}${Math.abs(delta).toFixed(2)}s`);
    if (flash && performance.now() < flashUntil) bits.push(flash);
    if (errors.length) bits.push(errors[errors.length - 1]);
    const t = bits.join('  ');
    if (bar.info.textContent !== t) bar.info.textContent = t;
  }


  ctx.services.provide('replay', api);
  window.__replay = api;

  const system: GameSystem = {
    id: 'replay',
    async onRaceStart(r) {
      race = r;
      const sim = r.sim;
      if (wanted) {
        if (sim.karts.length !== wanted.karts.length || !wanted.karts.length) throw new Error(`replay has ${wanted.karts.length} karts but the race built ${sim.karts.length}`);
        // The engine steps the sim through this method, live and under __game.step.
        sim.step = (n = 1) => { for (let i = 0; i < n; i++) tickPlayback(); };
        pb = new PosePlayback(sim, wanted, (e) => ctx.events.emit('sim', e));
        playing = !on(Q.get('replay-paused'));
        setSpeed(qnum('replay-speed') || 1);
        const k = qnum('follow');
        follow(k !== undefined && sim.karts[k] ? k : defaultKart(wanted));
        const c = Q.get('camera');
        camera = 'chase';
        if (c) try { setCamera(c as ReplayCamera); } catch (e) { fail(e); }
        jump((qnum('replay-t') ?? 0) * wanted.hz);
        bar = playbackBar(ctx.ui, {
          duration: wanted.duration, names: wanted.karts.map((q) => q.name),
          toggle: api.toggle, seek: api.seek, time: () => pb?.time ?? 0, playing: () => playing,
          speed: () => speed, setSpeed: api.setSpeed, kart: () => r.focus, follow: api.follow, camera: () => camera, setCamera: api.setCamera,
        });
      } else if (recKey) {
        rec = ReplayRecorder.attach(sim, { meta: { source: 'browser', engine: engineId(), timeOfDay: ctx.env.timeOfDay, weather: ctx.env.weather } });
        const g = (grec = new GhostRecorder()), focus = r.focus, inner = sim.step;
        sim.step = (n = 1) => { for (let i = 0; i < n; i++) { inner.call(sim, 1); if (grec === g && rec) g.record(sim, focus); } };
        bar = statusBar(ctx.ui, [
          ['Save', attempt(() => store(recKey))], ['Save ghost', attempt(() => api.saveGhost())],
          ['Download', attempt(() => download())], ['Watch', attempt(() => { api.load(current()).catch(fail); })],
        ]);
        offEnd = sim.onType('raceEnd', autosave);
      } else if (ghost || errors.length) bar = statusBar(ctx.ui);
      if (ghost && !ghostMatches(ghost, r.track.def)) console.warn(`[replay] ghost was recorded on '${ghost.track}' ${ghost.trackVersion ?? ''}`);
      syncBar();
    },
    onRaceEnd() {
      endRecording(); offEnd?.(); offEnd = null;
      view?.dispose(); view = null; bar?.remove(); bar = null;
      race = null; pb = null; delta = null; flash = ''; grec = null;
    },
    update(f) {
      if (race && ghost && !view) void mountGhost();
      placeGhost(f.dt * (pb ? (playing ? speed : 0) : 1));
      syncBar();
    },
    lateUpdate() {
      if (!pb || !race || camera === 'chase' || host.camOverride || host.traversal) return;
      const track = pb.replay.poses[race.focus]; if (!track) return;
      const c = cameraAt(camera, track, pb.time, P.fov), cam = ctx.camera;
      cam.position.set(c.pos.x, c.pos.y, c.pos.z); cam.up.set(0, 1, 0); cam.lookAt(c.target.x, c.target.y, c.target.z);
      if (c.fov && Math.abs(cam.fov - c.fov) > 0.01) { cam.fov = c.fov; cam.updateProjectionMatrix(); }
      cam.updateMatrixWorld();
    },
    dispose() { removeEventListener('pagehide', onHide); host.start = origStart; delete window.__replay; },
  };
  return { system, api };
}

export type ReplayApi = Awaited<ReturnType<typeof createRuntime>>['api'];
declare module '../../../core/world-types' {
  interface ServiceMap { replay: ReplayApi }
}
declare global { interface Window { __replay?: ReplayApi } }
