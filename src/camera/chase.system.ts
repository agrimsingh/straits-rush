import type { GameSystem, RaceSession, WorldContext } from '../core/world-types';
import { tuning } from '../sim/kart/tuning';
import type { KartEvent } from '../sim/kart/types';
import { applyCameraPose } from './apply';
import { KartView, handlingState, mapEvent, trackQueries } from './bridge';
import { getComfort, setComfort, type CameraComfort } from './comfort';
import type { FeelFx } from './feel';
import { feelEnabled } from './feel/flag';
import { feelEvent, feelFrame, hostFeel } from './feel/host';
import type { ShotKind } from './feel/shots';
import { ShotHost } from './feel/shots-host';
import { createChaseCamera, type CameraPose, type ChaseCamera, type ChaseCameraOptions } from './index';

/** Per-frame camera effects for post-processing and UI. */
export interface CameraFx {
  /** 0..1 strength for radial blur or speed lines. */
  readonly speedFx: number;
  /** True on a frame where the view cut; drop temporal history. */
  readonly cut: boolean;
  readonly lookBack: boolean;
  readonly pose: Readonly<CameraPose>;
  /** Current comfort settings (stored in tuning.camera). */
  comfort(): CameraComfort;
  /** Change some comfort settings and return the result. */
  setComfort(settings: Partial<CameraComfort>): CameraComfort;
  /** Signals of the feel layer; present only while the `cam` part of the feel switch is on. */
  readonly feel?: Readonly<FeelFx>;
  /** Cinematic shot now playing; present only while the `shots` part of the feel switch is on. */
  readonly shot?: ShotKind;
  /** 0..1 through that shot; present with `shot`. */
  readonly shotProgress?: number;
}

declare module '../core/world-types' {
  interface ServiceMap {
    cameraFx: CameraFx;
  }
}

export default function chaseCameraSystem(): GameSystem {
  const view = new KartView();
  const options: ChaseCameraOptions = {};
  let cam: ChaseCamera = createChaseCamera(options);
  let ctx: WorldContext | null = null;
  let race: RaceSession | null = null;
  let queue: KartEvent[] = [];
  let lastBump = -1;
  let lastFrame = -1;
  let followed = -1;
  let fresh = true;
  let carried = false;
  let forceBack = false;
  let ahead: number | null = null;
  const fx: { speedFx: number; cut: boolean; lookBack: boolean; pose: CameraPose; comfort: typeof getComfort; setComfort: typeof setComfort; feel?: FeelFx; shot?: ShotKind; shotProgress?: number } = { speedFx: 0, cut: false, lookBack: false, pose: cam.pose, comfort: getComfort, setComfort };
  let feel: ReturnType<typeof hostFeel> | null = null;
  let shots: ShotHost | null = null;

  const read = (r: RaceSession, alpha: number) => {
    const k = r.sim.karts[r.focus];
    if (!k) return null;
    const top = handlingState(k) ? undefined : r.sim.controller.topSpeed?.(k, r.sim);
    // Ignore momentary modifiers so item slowdowns do not rescale the reference.
    return view.read(k, r.pose(r.focus), r.sim.tick, alpha, top ? top / Math.max(0.1, k.mods.topSpeed || 1) : undefined);
  };

  const present = (cut = false, p: CameraPose = cam.pose) => {
    if (shots) {
      fx.pose = p;
      fx.shot = shots.director.kind;
      fx.shotProgress = shots.director.progress;
    }
    fx.speedFx = p.speedFx;
    fx.cut = cut || !!p.cut;
    if (ctx) applyCameraPose(ctx.camera, p);
  };

  const attach = (r: RaceSession) => {
    race = r;
    ahead = null;
    Object.assign(options, trackQueries(r.track));
    cam = createChaseCamera(options);
    if (feelEnabled(ctx?.params.raw)) cam = feel = hostFeel(cam, options);
    else if (feel) { feel = null; delete fx.feel; }
    if (feel) fx.feel = feel.fx;
    if (feelEnabled(ctx?.params.raw, 'shots')) shots = new ShotHost(options);
    else if (shots) { shots = null; delete fx.shot; delete fx.shotProgress; }
    fx.pose = cam.pose;
    queue = [];
    lastBump = -1;
    r.on((e) => {
      if (race !== r) return;
      if (feel) feelEvent(feel, e, r.focus, r.sim.karts);
      // An instant respawn cuts; the carried one cuts by itself.
      if (e.type === 'respawn' && e.kart === r.focus && !carried) fresh = true;
      mapEvent(e, r.focus, r.sim.karts[r.focus]?.pos ?? { x: 0, y: 0, z: 0 }, (ev) => {
        // Some controllers report one contact from both sides.
        if (ev.type === 'bump') {
          if (ev.tick === lastBump) return;
          lastBump = ev.tick;
        }
        if (queue.length < 32) queue.push(ev);
      });
    });
    followed = r.focus;
    const s = read(r, 1);
    if (s) {
      cam.reset(s);
      present(true, shots?.update(cam.pose, s, r, 0, false, ctx?.services.get('uiSettings')));
      fresh = false;
    }
  };

  return {
    id: 'chase-camera',
    slot: 'camera',
    inSandbox: false,
    init(c) {
      ctx = c;
      options.baseFovDeg = c.params.fov;
      options.aspect = c.camera.aspect;
      options.recoverTop = tuning.camera.recoverDroneTop;
      c.services.provide('cameraRig', {
        pose: () => ({ pos: { ...cam.pose.pos }, target: { ...cam.pose.target }, fov: cam.pose.fovDeg }),
        shake: (amount) => cam.shake?.(amount),
        lookAhead: (u) => { ahead = u; return shots?.director.kind === 'intro'; },
        // 'back' holds the rear view, 'reset' cuts behind the kart, anything else returns to chase.
        setMode: (mode) => {
          forceBack = mode === 'back';
          if (mode === 'reset') fresh = true;
        },
      });
      c.services.provide('cameraFx', fx);
    },
    onRaceStart(r) {
      attach(r);
    },
    update(f, c) {
      const r = c.race;
      if (!r) return;
      if (r !== race) attach(r);
      const s = read(r, f.alpha ?? 1);
      if (!s) return;
      options.baseFovDeg = c.params.fov;
      options.aspect = c.camera.aspect;
      options.recoverTop = tuning.camera.recoverDroneTop;
      const back = forceBack || !!f.input?.kart?.lookBack || !!r.sim.forced?.get(r.focus)?.lookBack;
      // The engine skips this system while another camera is in charge.
      const skipped = lastFrame >= 0 && f.frame > lastFrame + 1;
      const resync = fresh || skipped || followed !== r.focus;
      lastFrame = f.frame;
      followed = r.focus;
      if (feel) feelFrame(feel, r.sim.karts[r.focus], c.services.get('uiSettings'));
      carried = s.mode === 'recover';
      fx.lookBack = back;
      if (resync) {
        cam.reset(s);
        queue = [];
        fresh = false;
      } else if (f.dt > 0) {
        for (const e of queue) cam.onEvent(e);
        queue.length = 0;
      }
      cam.update(s, f.dt, back);
      if (shots) {
        present(resync, shots.update(cam.pose, s, r, f.dt, back, c.services.get('uiSettings'), !!c.services.get<{ ending?: boolean }>('ui')?.ending));
        if (ahead !== null) applyCameraPose(c.camera, shots.preview(cam.pose, s, ahead));
      }
      else present(resync);
    },
    onRaceEnd() {
      race = null;
      queue = [];
      fresh = true;
      lastFrame = -1;
      fx.speedFx = 0;
      fx.cut = false;
    },
    dispose() {
      race = null;
      ctx = null;
    },
  };
}
