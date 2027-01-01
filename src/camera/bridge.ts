// Adapter between the engine's sim contracts and the handling types the chase camera reads.
import { boostMultFor, cloneKart, createKart } from '../sim/kart/kart';
import { tuning } from '../sim/kart/tuning';
import {
  SIM_DT,
  wrapAngle,
  type BoostSource,
  type KartEvent,
  type KartEventType,
  type KartMode,
  type KartState,
  type SurfaceKind,
  type Vec3,
} from '../sim/kart/types';
import type { TimedSimEvent } from '../sim/events';
import type { TrackRuntime } from '../sim/trackTypes';
import type { BoostSource as SimBoost, KartState as SimKart, MoveMode, SurfaceType } from '../sim/types';
import { obstacleQueries, type Contact } from './obstacles';
import { clamp } from './spring';
import type { ChaseCameraOptions } from './types';

export interface ViewPose {
  pos: Vec3;
  heading: number;
  up: Vec3;
}

const copy = (o: Vec3, v: Vec3) => {
  o.x = v.x;
  o.y = v.y;
  o.z = v.z;
};

export function mapBoost(s: SimBoost | undefined): BoostSource {
  switch (s) {
    case 'drift':
    case 'pad':
    case 'item':
    case 'trick':
      return s;
    case 'start':
      return 'launch';
    case 'slipstream':
      return 'draft';
    case 'coins':
      return 'coin';
    case undefined:
    case 'other':
      return 'drift';
    default: {
      const never: never = s;
      void never;
      return 'drift';
    }
  }
}

function mapSurface(s: SurfaceType): SurfaceKind {
  switch (s) {
    case 'grass':
      return 'grass';
    case 'sand':
      return 'sand';
    case 'dirt':
      return 'dirt';
    case 'water':
      return 'water';
    case 'boost':
      return 'boostPad';
    case 'glide':
      return 'glidePad';
    default:
      return 'road';
  }
}

function mapMode(m: MoveMode, k: SimKart): KartMode {
  switch (m) {
    case 'ground':
    case 'water':
      return 'ground';
    case 'air':
      // Hops are airborne in some controllers but should not move the camera.
      return isHop(k) ? 'ground' : 'air';
    case 'glide':
    case 'rail':
    case 'wall':
      return m;
    case 'respawn':
      // Without the handling state the carry path is unknown, so follow it like any other motion.
      return 'air';
    default: {
      const never: never = m;
      void never;
      return 'ground';
    }
  }
}

const isHop = (k: SimKart) => k.drift.hopping && k.airTime < 0.6 && k.pos.y - k.groundY < 1;

/** The handling controller's private state, when present. */
export function handlingState(k: SimKart): KartState | null {
  const h = k.ext?.handling as KartState | undefined;
  return h && typeof h === 'object' && h.pos && typeof h.mode === 'string' && h.knock ? h : null;
}

/** Sim events that concern `kart`, translated for the chase camera. */
export function mapEvent(e: TimedSimEvent, kart: number, pos: Vec3, out: (e: KartEvent) => void): void {
  const send = (type: KartEventType, value = 0, level = 0, source: BoostSource = 'none') =>
    out({ type, kart, tick: e.tick, value, level, source, pos: { x: pos.x, y: pos.y, z: pos.z } });
  if (e.type === 'bump') {
    if (e.kart === kart || e.other === kart) send('bump', e.impact, e.kart === kart ? e.other : e.kart);
    return;
  }
  if (!('kart' in e) || e.kart !== kart) return;
  switch (e.type) {
    case 'boost':
      send('boostStart', e.duration, e.level ?? 0, mapBoost(e.source));
      break;
    case 'boostEnd':
      send('boostEnd');
      break;
    case 'land':
      if (e.airTime > 0.08) send('land', e.impact);
      break;
    case 'wallHit':
      send('wall', e.impact);
      break;
    case 'hit':
      if (!e.blocked) send(e.kind === 'bump' ? 'bump' : 'knocked', e.kind === 'bump' ? tuning.camera.shakeBumpRef : 1);
      break;
    case 'hop':
    case 'driftStart':
    case 'takeoff':
    case 'respawn':
    case 'glideStart':
    case 'glideEnd':
    case 'railStart':
    case 'railEnd':
    case 'wallRideStart':
    case 'wallRideEnd':
      send(e.type);
      break;
    default:
      break;
  }
}

/** Builds a reusable camera-side KartState. Never mutates sim state. */
export class KartView {
  readonly state: KartState = createKart(0, { x: 0, y: 0, z: 0, heading: 0 });
  private readonly template = cloneKart(this.state);
  private readonly pos = { x: 0, y: 0, z: 0 };
  private readonly up = { x: 0, y: 1, z: 0 };
  private readonly knock = { x: 0, y: 0, z: 0 };
  private readonly ext: Record<string, number> = {};
  synthetic = false;

  /**
   * @param alpha interpolation factor of `pose` between the previous and current tick
   * @param top nominal top speed from the controller, used only for synthesised state
   */
  read(k: SimKart, pose: ViewPose, tick: number, alpha = 1, top?: number): KartState {
    const s = this.state;
    const h = handlingState(k);
    this.synthetic = !h;
    copy(this.pos, pose.pos);
    if (h) {
      Object.assign(s, h);
      copy(this.up, h.up ?? pose.up);
      copy(this.knock, h.knock);
      if (h.hopping) s.hopHeight = Math.max(0, h.hopHeight - h.hopVel * (1 - clamp(alpha, 0, 1)) * SIM_DT);
    } else {
      Object.assign(s, this.template);
      const n = k.groundNormal;
      copy(this.up, n && (n.x !== 0 || n.z !== 0) ? n : pose.up);
      this.knock.x = this.knock.y = this.knock.z = 0;
      this.synth(k, top);
    }
    s.heading = wrapAngle(pose.heading);
    s.id = k.id;
    s.tick = tick;
    s.pos = this.pos;
    s.up = this.up;
    s.knock = this.knock;
    return s;
  }

  private synth(k: SimKart, top?: number): void {
    const s = this.state;
    const hop = (k.mode === 'air' || k.mode === 'ground') && isHop(k);
    let mode = mapMode(k.mode, k);
    const spin = k.effects.find((e) => e.kind === 'spinout' || e.kind === 'tumble');
    if (spin && (mode === 'ground' || mode === 'air')) {
      mode = 'knocked';
      s.knockTime = spin.time;
    }
    s.mode = mode;
    s.vel = k.vel;
    s.speed = k.speed;
    s.yawRate = k.yawRate;
    s.steer = k.steer;
    s.surface = mapSurface(k.surface);
    s.onOffroad = k.offroad > 0.3;
    s.onWater = k.mode === 'water' || k.surface === 'water';
    const above = Math.max(0, this.pos.y - k.groundY);
    s.groundDist = k.airborne || k.mode !== 'ground' ? (Number.isFinite(above) ? above : 1e4) : 0;
    if (k.mode === 'water') s.groundDist = 0;
    s.airTime = k.mode === 'respawn' ? 0 : k.airTime;
    if (hop) {
      s.hopping = true;
      s.hopHeight = above;
      s.hopVel = k.vel.y;
      s.airTime = 0;
    }
    s.driftDir = k.drift.active ? k.drift.dir : 0;
    s.driftLevel = k.drift.level;
    s.slipAngle = k.drift.angle;
    s.charge = k.drift.charge;
    if (k.boost.time > 0) {
      s.boostTime = k.boost.time;
      s.boostTotal = k.boost.duration;
      s.boostSource = mapBoost(k.boost.source);
      s.boostLevel = k.boost.source === 'drift' ? (k.boost.level ?? 0) : 0;
      s.boostMult = 1 + (boostMultFor(s.boostSource) - 1) * clamp(k.boost.power || 1, 0.25, 2);
    }
    s.trickActive = k.trick;
    s.draftCharge = k.slipstream;
    s.coins = k.coins;
    s.assist = k.assist;
    s.ext = this.ext;
    s.speedScale = top && top > 1 ? top / tuning.speed.topSpeed : 1;
  }
}

/** Ground and obstacle queries against the engine track. */
export function trackQueries(track: Pick<TrackRuntime, 'groundAt' | 'wallAt'>): Pick<ChaseCameraOptions, 'groundAt' | 'clearance' | 'riseOver' | 'keepOut'> {
  const q = { x: 0, y: 0, z: 0 };
  const contact: Contact = { nx: 0, nz: 0 };
  return {
    groundAt(x, y, z) {
      q.x = x;
      q.y = y;
      q.z = z;
      const g = track.groundAt(q, tuning.camera.probeGroundUp);
      return g && g.surface !== 'void' ? g.y : null;
    },
    ...obstacleQueries({
      radius: () => tuning.camera.probeRadius,
      ground: (x, y, z, up) => {
        q.x = x;
        q.y = y;
        q.z = z;
        return track.groundAt(q, up)?.y ?? null;
      },
      wall: (x, y, z, r) => {
        q.x = x;
        q.y = y;
        q.z = z;
        const w = track.wallAt(q, r);
        if (!w || w.depth <= 0) return null;
        contact.nx = w.normal.x;
        contact.nz = w.normal.z;
        contact.depth = w.depth;
        return contact;
      },
    }),
  };
}
