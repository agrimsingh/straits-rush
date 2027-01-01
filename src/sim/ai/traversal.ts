// Plug-in driving for traversal modes. Every assumption about how glide, rail, wall ride, water
// and scripted sections are controlled lives in this file. Override a handler per race through
// `DriveOptions.modes`, or adjust the tables and handlers below when handling changes.
import type { Race } from '../race/types';
import type { CourseSample, RouteKind, TraversalMode } from '../race/course';
import type { KartState } from '../race/kart';
import { DEG, modeOf, canTrick, clamp, type DriveInput } from './handling';

export interface ModeSpec {
  /** Multiplier on corridor clearances. */
  margin: number;
  /** Keep the line near the route centre, within `pinWidth`. */
  pinned: boolean;
  pinWidth: number;
  drift: boolean;
  /** Multipliers on steering authority, speed and look-ahead. */
  grip: number;
  driftGrip: number;
  charge: number;
  speed: number;
  look: number;
  /** Seconds to start a drift earlier. */
  driftEarly: number;
  /** Steer on actual velocity (1) or chassis heading (0). */
  velWeight: number;
  /** Tactics should leave the driver alone. */
  busy: boolean;
  /** No pace cap or braking. */
  keepSpeed: boolean;
}

const ROAD: ModeSpec = { margin: 1, pinned: false, pinWidth: 0, drift: true, grip: 1, driftGrip: 1, charge: 1, speed: 1, look: 1, driftEarly: 0, velWeight: 0.3, busy: false, keepSpeed: false };
const SPECIAL: ModeSpec = { ...ROAD, drift: false, busy: true, keepSpeed: true };

export const MODES: Record<TraversalMode, ModeSpec> = {
  road: ROAD,
  // Leaning on the lagging direction of travel makes the steering swing from side to side.
  water: { ...ROAD, margin: 1.4, grip: 0.92, driftGrip: 1.1, charge: 1.1, speed: 0.95, look: 1.2, driftEarly: 0.1, velWeight: 0.3 },
  air: { ...SPECIAL, margin: 1.2, look: 1.4 },
  glide: { ...SPECIAL, margin: 0.7, speed: 1.03, look: 1.8 },
  rail: { ...SPECIAL, pinned: true, pinWidth: 0.3, speed: 1.05 },
  wall: { ...SPECIAL, pinned: true, pinWidth: 0.8, speed: 1.05 },
  scripted: { ...SPECIAL, pinned: true, pinWidth: 0 },
};

export const modeSpec = (m: TraversalMode): ModeSpec => MODES[m] ?? MODES.road;

/** Assumed controls. `pitch` +1 dives. */
export const CONTROLS = {
  /** `guided`: the controller follows the authored flight line and pitch only trims it. */
  glide: { yaw: 32 * DEG, pitchGain: 6, heightGain: 0.12, dropLimit: 4, trickDelay: 0.04, damping: 0.6, guided: 0, trim: 0.08, dive: 0.4 },
  /** `exitHop`: seconds before the end at which a straight hop earns a bonus. */
  rail: { steer: 0.6, exitHop: 0 },
  /** Wall rides end without reward after `maxTime`; hop off just before. */
  wall: { maxTime: 2.2, leaveAt: 2.05, height: 3, leaveSteer: 0.2, pull: 0.9, leadIn: 0.15 },
  /** Charged hop used to reach a raised rail or a wall ride: hold with stick centred, release to jump. */
  jump: { hold: 1.15, window: 1.5, ownTime: 0.65, centreSteer: 0.2, steerScale: 0.35, lead: 0.2, minHeight: 0.7, sideSteer: 0.6 },
  enterMaxOffset: 1.5,
  enterMaxAngle: 0.5,
  airGain: 1,
  approach: 2.5,
};

/** Controls and capabilities for one race. */
export interface Controls { glide: typeof CONTROLS.glide; rail: typeof CONTROLS.rail; wall: typeof CONTROLS.wall; jump: typeof CONTROLS.jump; enterMaxOffset: number; enterMaxAngle: number; airGain: number; approach: number; moves: Record<RouteKind, boolean>; water: boolean }

/** The subset of the handling build's own tuning read here, when that build publishes it. */
interface NativeTuning {
  glideGuide?: { enabled?: number };
  traversal?: { enabled?: number; glide?: { yawRateDeg?: number }; jump?: { commitTime?: number; driftGrace?: number; chargeThresholds?: number[] }; rail?: { groundHeight?: number; exitWindow?: number; exitBoost?: number }; wall?: { duration?: number; chargeThresholds?: number[] } };
  race?: { water?: { enabled?: number; speedScale?: number } };
}

/**
 * Resolve controls for a race. On the handling build that exposes its tuning, rail and wall
 * attempts are offered only when those moves are present. `force` overrides detection.
 */
export function controlsFor(race: Race, force?: boolean): Controls {
  const nat = race.sim?.services?.handling?.tuning as NativeTuning | undefined;
  const tv = nat?.traversal;
  const rides = force ?? (nat ? !!tv && tv.enabled !== 0 && !!tv.rail : false);
  const C = CONTROLS, j = tv?.jump, w = tv?.wall;
  const wallTiers = w?.chargeThresholds;
  return {
    ...C,
    glide: { ...C.glide, yaw: tv?.glide?.yawRateDeg ? tv.glide.yawRateDeg * DEG : C.glide.yaw, guided: nat?.glideGuide?.enabled ?? C.glide.guided },
    rail: { ...C.rail, exitHop: tv?.rail?.exitBoost ? (tv.rail.exitWindow ?? 0.3) * 0.7 : 0 },
    wall: { ...C.wall, maxTime: w?.duration ?? C.wall.maxTime, leaveAt: wallTiers ? Math.min((w?.duration ?? C.wall.maxTime) - C.wall.leadIn, wallTiers[wallTiers.length - 1] + 0.1) : C.wall.leaveAt },
    jump: { ...C.jump, hold: j?.chargeThresholds ? j.chargeThresholds[0] + 0.15 : C.jump.hold, window: j?.chargeThresholds ? j.chargeThresholds[0] + 0.5 : C.jump.window, ownTime: (j?.commitTime ?? (j?.driftGrace !== undefined ? 0.3 + j.driftGrace : 0.6)) + 0.05, minHeight: tv?.rail?.groundHeight ?? C.jump.minHeight },
    moves: { main: true, alternate: true, shortcut: true, hidden: true, rail: rides, wall: rides, glide: true },
    water: force ?? (nat ? !!nat.race?.water?.enabled : false),
  };
}

export interface TraversalCtx {
  ctl: Controls;
  k: KartState;
  sample: CourseSample;
  mode: TraversalMode;
  /** Yaw rate asked for by the path follower (rad/s) and heading error to the look-ahead point. */
  yaw: number;
  angle: number;
  target: number;
  offset: number;
  /** Height and horizontal distance of the look-ahead point; height of the path here. */
  lookY: number;
  lookDist: number;
  pathY: number;
  /** Expected air yaw authority, rad/s. */
  airYaw: number;
  /** Signed curvature of the route here. */
  curv: number;
  /** +1 when the feature lies to the left of the parent route. */
  side: number;
  /** Seconds spent in this mode and metres left of it. */
  time: number;
  left: number;
  /** Per-section roll for optional tricks. */
  wantsTrick: boolean;
  prevDrift: boolean;
  out: DriveInput;
  /** True on an authored glide corridor. */
  corridor?: boolean;
  /** Side to pull toward while airborne on the way to a wall. */
  pull?: number;
}

/** Writes one tick of control. Return false to use ordinary ground driving. */
export type ModeHandler = (c: TraversalCtx) => boolean;
export type ModeHandlers = Partial<Record<TraversalMode, ModeHandler>>;

const tap = (c: TraversalCtx) => { c.out.drift = !c.prevDrift; };

const glide: ModeHandler = (c) => {
  const G = c.ctl.glide, k = c.k;
  c.out.throttle = 1;
  c.out.steer = clamp(c.yaw / G.yaw - G.damping * k.yawRate, -1, 1);
  if (G.guided && c.corridor) {
    c.out.pitch = clamp((k.pos.y - c.pathY) * G.trim, -0.6, G.dive);
    if (c.wantsTrick && canTrick(k) && c.time > G.trickDelay) tap(c);
    return true;
  }
  const want = Math.atan2(c.lookY - k.pos.y, Math.max(5, c.lookDist));
  const have = Math.atan2(k.vel.y, Math.max(5, Math.hypot(k.vel.x, k.vel.z)));
  const below = c.pathY - k.pos.y;
  let climb = (want - have) * G.pitchGain + below * G.heightGain;
  if (below > G.dropLimit) climb = Math.max(climb, 0.7);
  c.out.pitch = clamp(-climb, -1, 1);
  if (c.wantsTrick && canTrick(k) && c.time > G.trickDelay && c.time < 0.4) tap(c);
  return true;
};

const rail: ModeHandler = (c) => {
  c.out.throttle = 1;
  const turn = Math.abs(c.k.yawRate) > 0.08 ? c.k.yawRate : Math.abs(c.curv) > 0.004 ? c.curv : 0;
  c.out.steer = Math.sign(turn) * c.ctl.rail.steer;
  const R = c.ctl.rail;
  if (R.exitHop > 0 && c.wantsTrick && c.time > 0.5 && c.left / Math.max(5, c.k.speed) < R.exitHop) { c.out.steer = 0; tap(c); }
  return true;
};

const wall: ModeHandler = (c) => {
  const W = c.ctl.wall, k = c.k, x = k.ext ?? {};
  const side = x.wallSide || c.side;
  const h = k.groundDist < 100 ? k.groundDist : W.height;
  c.out.throttle = 1;
  c.out.steer = side * clamp((W.height - h) * 0.6 - k.vel.y * 0.25, -1, 1);
  const remaining = c.left / Math.max(5, k.speed);
  // Newer builds spend a shared ride budget that lasts longer on concave walls.
  const used = x.tvWallUsed;
  // Walls cruise faster than the road and charge can follow distance, so stay on for the whole
  // budget. The timed exit is only for builds that report neither budget nor tier.
  const done = used !== undefined ? used > 0.92 : x.moveLevel !== undefined ? x.moveLevel >= 3 || c.time > W.maxTime - W.leadIn : c.time > W.leaveAt;
  const sinking = c.time > 0.8 && k.vel.y < -2 && h < (used !== undefined ? 1 : W.height * 0.7);
  // Only leaving under our own power pays, so hop off before time or wall runs out.
  if (c.time > 0.4 && (done || remaining < W.leadIn + 0.05 || (used === undefined && (x.moveCharge ?? 0) >= 0.99) || sinking)) {
    tap(c);
    c.out.steer = -side * W.leaveSteer;
  }
  return true;
};

const scripted: ModeHandler = () => true;

const air: ModeHandler = (c) => {
  c.out.throttle = 1;
  c.out.steer = c.pull ? c.pull * c.ctl.wall.pull : clamp((c.yaw / Math.max(0.05, c.airYaw)) * c.ctl.airGain, -1, 1);
  return true;
};

export const DEFAULT_HANDLERS: ModeHandlers = { glide, rail, wall, scripted, air };

export function activeMode(k: KartState, s: CourseSample): TraversalMode {
  const m = modeOf(k);
  if (s.mode === 'scripted') return 'scripted';
  switch (m) {
    case 'glide': case 'rail': case 'wall': return m;
    case 'air':
      // Skimming a crest keeps ordinary handling.
      return k.airTime < 0.15 && k.driftDir !== 0 ? 'road' : 'air';
    case 'ground':
      return k.onWater || (k.mode as string) === 'water' ? 'water' : 'road';
    case 'countdown': case 'recover': case 'knocked': return 'road';
    default: { const never: never = m; return never; }
  }
}

/** Per-driver memory for entry manoeuvres. */
export interface EntryState { held: number; done: boolean }

/**
 * Manoeuvre onto a rail or wall `dist` metres ahead. `rise` is the rail's height above the road,
 * `err` the lateral miss (+ = target is to the left). Returns true while it owns the controls.
 */
export function enterSection(e: EntryState, next: 'rail' | 'wall', dist: number, rise: number, err: number, angle: number, side: number, c: TraversalCtx, dt: number, ramp = false): boolean {
  const C = c.ctl, o = c.out;
  const lead = dist / Math.max(8, c.k.speed);
  if (lead > C.approach) return false;
  o.throttle = 1; o.brake = 0; o.paceCap = 1; o.boostCap = 1;
  if (e.done || ramp) return false;
  const aligned = Math.abs(err) < C.enterMaxOffset * (next === 'wall' ? 2.5 : 1.5) && Math.abs(angle) < C.enterMaxAngle;
  // Low rails are simply driven onto.
  if (next === 'rail' && rise <= C.jump.minHeight) return false;
  if (e.held === 0) {
    if (lead > C.jump.window || !aligned || c.prevDrift) return false;
    e.held = dt;
  } else e.held += dt;
  if ((e.held > C.jump.hold && lead < C.jump.lead) || e.held > C.jump.window + 1) {
    o.drift = false;
    o.steer = next === 'wall' ? side * C.jump.sideSteer : Math.abs(err) > 1 ? Math.sign(err) * C.jump.sideSteer : 0;
    e.held = 0; e.done = true;
  } else {
    o.drift = true;
    const lim = e.held < C.jump.ownTime ? C.jump.centreSteer : 1;
    o.steer = clamp(lim < 1 ? o.steer : o.steer / C.jump.steerScale, -lim, lim);
  }
  return true;
}
