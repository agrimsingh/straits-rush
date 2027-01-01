import { applyBoost, approach, baseTopSpeed, clamp, damp, emit, endBoost, endDrift, isBoosting, type StepCtx } from '../../kart';
import { makeGroundHit, makeWallHits, type BoostSource, type DriftLevel, type KartState } from '../../types';

/**
 * k.ext keys owned by the traversal move. A missing key reads as 0.
 * The first group is meant for visuals, camera, audio and HUD.
 */
export const TRAVERSAL_KEYS = {
  /** 0..1 glider deployment. */
  glideDeploy: 'glideDeploy',
  /** Body pitch in radians, + = nose up. */
  pitch: 'bodyPitch',
  /** Body roll in radians, + = top of the kart leans LEFT (same sense as k.lean). */
  roll: 'bodyRoll',
  /** +1 = ridden wall is on the LEFT, -1 = RIGHT, 0 = none. */
  wallSide: 'wallSide',
  /** 0..1 overall charge of the current charge jump, rail or wall ride (1 = top tier). */
  charge: 'moveCharge',
  /** 0..3 tier of moveCharge. */
  level: 'moveLevel',
  /** Current flight: 0 plain, 1 charge jump, 2 rail hop, 3 wall exit. */
  flight: 'moveFlight',
  /** Charge seconds accumulated. */
  chargeTime: 'tvChargeT',
  hold: 'tvHold',
  grace: 'tvGrace',
  // glide
  // kart.ts reads this key to exempt glide launches from class gravity.
  glideArm: 'tvGlideArm',
  glideLaunch: 'tvGlideLaunch',
  glideRise: 'tvGlideRise',
  glidePitch: 'tvGlidePitch',
  glideBank: 'tvGlideBank',
  glideTouch: 'tvGlideTouch',
  glideShift: 'tvGlideShift',
  glideShiftT: 'tvGlideShiftT',
  glideShiftCool: 'tvGlideShiftCool',
  glideAirTrick: 'tvGlideAirTrick',
  // shared ride
  rideTime: 'tvRideT',
  // rail
  railId: 'tvRailId',
  railS: 'tvRailS',
  railDir: 'tvRailDir',
  offX: 'tvOffX',
  offY: 'tvOffY',
  offZ: 'tvOffZ',
  lockId: 'tvLockId',
  lockT: 'tvLockT',
  trickCool: 'tvTrickCool',
  railCap: 'tvRailCap',
  railBack: 'tvRailBack',
  railGrace: 'tvRailGrace',
  // wall
  wallNx: 'tvWallNx',
  wallNz: 'tvWallNz',
  wallUsed: 'tvWallUsed',
  wallCurve: 'tvWallCurve',
  wallConvex: 'tvWallConvex',
  wallTrim: 'tvWallTrim',
  wallVy: 'tvWallVy',
  fromRamp: 'tvFromRamp',
  wallLock: 'tvWallLock',
  wallLockSide: 'tvWallLockSide',
  // flight
  latX: 'tvLatX',
  latZ: 'tvLatZ',
  latT: 'tvLatT',
  latDur: 'tvLatDur',
  xfer: 'tvXfer',
  xferId: 'tvXferId',
  xferS: 'tvXferS',
  xferDir: 'tvXferDir',
  xferT: 'tvXferT',
  xferDur: 'tvXferDur',
  xferY: 'tvXferY',
  xferOX: 'tvXferOX',
  xferOZ: 'tvXferOZ',
  landBoost: 'tvLandBoost',
  landLevel: 'tvLandLevel',
  landKind: 'tvLandKind',
  keep: 'tvKeep',
  // net gain of an unboosted charge-jump streak
  chainNet: 'tvChainNet',
  chainIdle: 'tvChainIdle',
} as const;

export const K = TRAVERSAL_KEYS;

export const FLIGHT = { none: 0, jump: 1, rail: 2, wall: 3 } as const;

const VISUAL = [K.glideDeploy, K.pitch, K.roll];
const RIDE = [K.railId, K.railS, K.railDir, K.offX, K.offY, K.offZ, K.wallNx, K.wallNz, K.wallSide, K.rideTime,
  K.glideRise, K.glidePitch, K.glideBank, K.glideTouch, K.glideShift, K.glideShiftT, K.glideShiftCool, K.glideAirTrick, K.railCap, K.railBack,
  K.wallUsed, K.wallCurve, K.wallConvex, K.wallTrim, K.wallVy, K.charge, K.level, K.chargeTime, K.hold, K.grace];
const AIR = [K.flight, K.latX, K.latZ, K.latT, K.latDur, K.xfer, K.xferId, K.xferS, K.xferDir, K.xferT, K.xferDur,
  K.xferY, K.xferOX, K.xferOZ, K.landBoost, K.landLevel, K.landKind, K.keep];
const SOURCES: BoostSource[] = ['trick', 'trick', 'rail', 'wall'];
export const CHAIN = [K.chainNet, K.chainIdle];
const ALL = Object.values(K);

export const gbuf = makeGroundHit();
export const wbuf = makeWallHits(12);
export const GROUND_UP = 0.8;

export const get = (k: KartState, key: string): number => k.ext[key] ?? 0;
export function drop(k: KartState, keys: readonly string[]): void {
  for (const key of keys) delete k.ext[key];
}
export const clearRide = (k: KartState) => drop(k, RIDE);
export const clearFlight = (k: KartState) => drop(k, AIR);
export function clearAll(k: KartState): void {
  drop(k, ALL);
}

export interface TraversalView {
  glideDeploy: number;
  /** radians, + nose up */
  pitch: number;
  /** radians, + leans left */
  roll: number;
  /** +1 wall on the left, -1 on the right */
  wallSide: number;
  charge: number;
  level: number;
  flight: number;
}

/** Read the visual state with zeros for anything inactive. */
export function readTraversal(k: KartState, out: TraversalView = { glideDeploy: 0, pitch: 0, roll: 0, wallSide: 0, charge: 0, level: 0, flight: 0 }): TraversalView {
  out.glideDeploy = get(k, K.glideDeploy);
  out.pitch = get(k, K.pitch);
  out.roll = get(k, K.roll);
  out.wallSide = get(k, K.wallSide);
  out.charge = get(k, K.charge);
  out.level = get(k, K.level);
  out.flight = get(k, K.flight);
  return out;
}

export const classTop = (k: KartState, ctx: StepCtx) => ctx.t.speed.topSpeed * k.speedScale;
export const pressed = (k: KartState, drift: boolean) => drift && !k.prevDrift;

export function updateSteer(k: KartState, steer: number, ctx: StepCtx): void {
  const target = clamp(steer, -1, 1);
  k.steer = damp(k.steer, target, 1 / Math.max(0.005, ctx.t.steer.responseTime), ctx.dt);
}

export function setPose(k: KartState, pitch: number, roll: number, ctx: StepCtx, rate = 1): void {
  const tv = ctx.t.traversal;
  k.ext[K.pitch] = damp(get(k, K.pitch), pitch, tv.pitchResponse * rate, ctx.dt);
  k.ext[K.roll] = damp(get(k, K.roll), roll, tv.rollResponse * rate, ctx.dt);
  // Traversal roll lives in ext; fade the core body offsets and level the up vector.
  k.lean = damp(k.lean, 0, 8, ctx.dt);
  k.slipAngle = damp(k.slipAngle, 0, 10, ctx.dt);
  const ux = damp(k.up.x, 0, 4, ctx.dt);
  const uy = damp(k.up.y, 1, 4, ctx.dt);
  const uz = damp(k.up.z, 0, 4, ctx.dt);
  const l = Math.hypot(ux, uy, uz) || 1;
  k.up.x = ux / l;
  k.up.y = uy / l;
  k.up.z = uz / l;
}

export function settlePose(k: KartState, ctx: StepCtx, pitch = 0): void {
  const e = k.ext;
  if (pitch === 0 && e[K.glideDeploy] === undefined && e[K.pitch] === undefined && e[K.roll] === undefined) return;
  const tv = ctx.t.traversal;
  const d = approach(get(k, K.glideDeploy), 0, ctx.dt / Math.max(0.01, tv.glide.retractTime));
  const p = damp(get(k, K.pitch), pitch, pitch !== 0 ? tv.pitchResponse : tv.settleResponse, ctx.dt);
  const r = damp(get(k, K.roll), 0, tv.settleResponse, ctx.dt);
  if (d === 0 && pitch === 0 && Math.abs(p) < 2e-3 && Math.abs(r) < 2e-3) {
    drop(k, VISUAL);
    return;
  }
  e[K.glideDeploy] = d;
  e[K.pitch] = p;
  e[K.roll] = r;
}

export function addCharge(k: KartState, th: readonly number[], rate: number, source: BoostSource, ctx: StepCtx): void {
  const time = get(k, K.chargeTime) + rate * ctx.dt;
  const max = Math.min(3, th.length);
  let level = 0;
  while (level < max && time >= th[level]) level++;
  if (level > get(k, K.level)) emit(k, ctx.events, 'chargeLevel', time, level, source);
  k.ext[K.chargeTime] = time;
  k.ext[K.level] = level;
  k.ext[K.charge] = tierProgress(time, th);
}

/** Maps charge time so tier i completes at (i)/n. */
export function tierProgress(time: number, th: readonly number[]): number {
  let lo = 0;
  for (let i = 0; i < th.length; i++) {
    if (time < th[i]) return (i + (time - lo) / Math.max(1e-6, th[i] - lo)) / th.length;
    lo = th[i];
  }
  return 1;
}

export function grant(k: KartState, dur: number, level: number, source: BoostSource, ctx: StepCtx): void {
  const tv = ctx.t.traversal;
  const mult = source === 'rail' || source === 'wall' ? tv.rideBoostMult : tv.boostMult;
  applyBoost(k, dur, source, ctx.events, level as DriftLevel, ctx.t, mult);
}

/** Hold a reward until the flight ends. */
export function deferBoost(k: KartState, dur: number, level: number, kind: number): void {
  if (dur <= 0) return;
  k.ext[K.landBoost] = dur;
  k.ext[K.landLevel] = Math.max(1, Math.min(3, level));
  k.ext[K.landKind] = kind;
}

export function settleBoost(k: KartState, ctx: StepCtx): void {
  const dur = get(k, K.landBoost);
  if (dur > 0) grant(k, dur, get(k, K.landLevel), SOURCES[get(k, K.landKind)] ?? 'trick', ctx);
  drop(k, [K.landBoost, K.landLevel, K.landKind]);
}

/** Fixed speed for every combo; coins still count. */
export const rideTop = (k: KartState, ctx: StepCtx) =>
  classTop(k, ctx) * (1 + ctx.t.coins.speedPerCoin * Math.min(k.coins, ctx.t.coins.max));

/** Move toward a stat-independent cruise speed, honouring active boosts. */
export function cruise(k: KartState, base: number, accel: number, ctx: StepCtx, timeScale = 1): void {
  const cap = k.boostTime > 0 ? base * k.boostMult : base;
  const dt = ctx.dt * timeScale;
  if (k.speed < cap) k.speed = Math.min(cap, k.speed + (isBoosting(k) ? Math.max(accel, ctx.t.boost.accel) : accel) * dt);
  else k.speed = approach(k.speed, cap, Math.max(ctx.t.speed.overspeedDecel, accel * 0.5) * dt);
}

/** Speed premium of a rail or wall. Faster classes cover the same stretch sooner, so they get more of it. */
const ridePremium = (k: KartState, factor: number, ctx: StepCtx) =>
  (factor - 1) * Math.pow(Math.max(0.2, k.speedScale), ctx.t.traversal.premiumClassComp);

/**
 * Cruise on a rail or wall. Boosts add to the premium, and momentum carried in from a boost
 * bleeds away slowly. `share` scales the premium.
 */
export function rideCruise(k: KartState, ride: { speedFactor: number; decel: number }, ctx: StepCtx, share = 1): void {
  const tv = ctx.t.traversal, top = rideTop(k, ctx), sc = Math.max(0.2, k.speedScale);
  let boost = k.boostTime > 0 ? k.boostMult - 1 : 0;
  // A hop's reward only makes up for the hop, so mashing never beats riding on.
  if (boost > 0 && k.boostSource === 'rail') boost = hopGain(k, ctx);
  const cap = top * (1 + boost + ridePremium(k, ride.speedFactor, ctx) * share);
  if (k.speed < cap) k.speed = Math.min(cap, k.speed + (isBoosting(k) ? Math.max(tv.cruiseAccel, ctx.t.boost.accel) : tv.cruiseAccel) * sc * ctx.dt);
  else {
    // Shedding the premium in a hop is quick; momentum from an earlier boost fades as usual.
    const full = top * (1 + boost + ridePremium(k, ride.speedFactor, ctx));
    const quick = share < 1 && k.speed <= full + 1e-6;
    k.speed = approach(k.speed, cap, (quick ? tv.dropDecel * sc : (ride.decel * (share === 0 ? 1.5 : 1)) / sc) * ctx.dt);
  }
}

const hopGain = (k: KartState, ctx: StepCtx) => ridePremium(k, 1 + ctx.t.traversal.rail.hopGain * (1 + 0.5 * Math.max(0, k.boostLevel - 1)), ctx);

/** A reward earned by hopping along a rail ends with the ride. Momentum from before it stays. */
export function endHopBoost(k: KartState, ctx: StepCtx): void {
  if (k.boostSource !== 'rail' || k.boostTime <= 0 || (k.boosts?.length ?? 1) > 1) return;
  const top = rideTop(k, ctx), base = top * (1 + ridePremium(k, ctx.t.traversal.rail.speedFactor, ctx));
  if (k.speed > base && k.speed <= base + top * hopGain(k, ctx) + 1e-3) k.speed = base;
  endBoost(k, ctx.events);
  if (k.speed > top) k.boostDecay = -1;
}

/** Mark how fully the flight just begun keeps the ride's speed (0..1). */
export function keepSpeed(k: KartState, keep: number): void {
  k.ext[K.keep] = clamp(keep, 0, 1);
}

/** Hold the ride's speed through the flight off a rail or wall. */
export function carryFlight(k: KartState, before: number, ctx: StepCtx): void {
  const f = get(k, K.flight);
  if (k.mode !== 'air' || (f !== FLIGHT.rail && f !== FLIGHT.wall) || k.wallTime > 0) return;
  const tv = ctx.t.traversal, keep = k.ext[K.keep] ?? 1;
  if (get(k, K.xfer)) {
    // A guided hop is still part of the ride.
    k.speed = before;
    rideCruise(k, tv.rail, ctx, get(k, K.landBoost) > 0 ? tv.rail.hopPremium : 0);
    return;
  }
  const floor = baseTopSpeed(k, ctx.t) * (k.boostTime > 0 ? k.boostMult : 1);
  const decel = (tv.carryDecel + (tv.dropDecel - tv.carryDecel) * (1 - keep)) * k.speedScale;
  const held = before - decel * ctx.dt;
  if (keep >= 1) k.speed = Math.max(k.speed, held);
  else if (k.speed > floor) k.speed = Math.max(floor, Math.min(k.speed, held));
}

/**
 * A boost that ran out during a ride leaves its decay pending. Ease off the speed the ride
 * held instead of shedding it all at touchdown.
 */
export function easeRideLanding(k: KartState, ctx: StepCtx): void {
  const f = get(k, K.flight), decay = k.boostDecay ?? 0;
  if (f !== FLIGHT.rail && f !== FLIGHT.wall) return;
  const tv = ctx.t.traversal, keep = k.ext[K.keep] ?? 1;
  const cap = baseTopSpeed(k, ctx.t) * (k.boostTime > 0 ? k.boostMult : 1);
  if (k.speed <= cap) return;
  const sized = decay > 0 ? decay : decay < 0 ? (k.speed - cap) / Math.max(0.05, ctx.t.boost.decayTime) : ctx.t.speed.overspeedDecel;
  k.boostDecay = keep >= 1 ? Math.min(sized, tv.landDecel * k.speedScale) : (tv.landDecel + (tv.dropDecel - tv.landDecel) * (1 - keep)) * k.speedScale;
}

/** Enter a ride from ground or air. */
export function beginRide(k: KartState, ctx: StepCtx): void {
  endDrift(k, ctx.events, true, ctx.t);
  settleBoost(k, ctx);
  clearRide(k);
  clearFlight(k);
  drop(k, [K.glideArm, K.glideLaunch, K.fromRamp, ...CHAIN]);
  k.hopping = false;
  k.hopHeight = k.hopVel = 0;
  k.driftIntent = 0;
  k.driftArmed = false;
  k.driftBraking = false;
  k.onOffroad = false;
  k.onWater = false;
  k.rampLaunch = -1;
  k.stuckTime = 0;
  k.wallTime = 0;
  k.knock.x = k.knock.z = 0;
  k.ext[K.rideTime] = 0;
}

export function dropTrick(k: KartState): void {
  k.trickActive = false;
  k.trickWindow = 0;
  k.trickBuffer = 0;
  k.trickPhase = 0;
  k.trickTime = 0;
}

/** Leave a ride into ballistic flight. */
export function beginFlight(k: KartState, kind: number, vy: number, ctx: StepCtx): void {
  clearRide(k);
  clearFlight(k);
  k.mode = 'air';
  k.airTime = 0;
  k.vel.y = vy;
  k.driftIntent = 0;
  k.driftArmed = false;
  k.hopping = false;
  k.hopHeight = k.hopVel = 0;
  k.ext[K.flight] = kind;
  markFall(k);
  measureGround(k, ctx);
}

/** End-event level shared by glide, rail and wall exits caused by a knock. */
export const END_KNOCKED = 4;

/** Over void the core fall budget restarts from where a traversal move ended. */
export function markFall(k: KartState): void {
  k.fallFromY = k.pos.y;
}

export function measureGround(k: KartState, ctx: StepCtx): void {
  const g = ctx.world.ground(k.pos.x, k.pos.y, k.pos.z, GROUND_UP, gbuf);
  k.groundDist = g ? k.pos.y - g.y : 1e4;
}

/** Sideways displacement of (dx, dz) in total, eased out over `dur` seconds. */
export function setLateral(k: KartState, dx: number, dz: number, dur: number): void {
  k.ext[K.latX] = dx;
  k.ext[K.latZ] = dz;
  k.ext[K.latT] = 0;
  k.ext[K.latDur] = Math.max(0.05, dur);
}

/** Velocity for a jump peaking `h` metres up. */
export const jumpVel = (h: number, ctx: StepCtx) => Math.sqrt(2 * ctx.t.air.gravity * Math.max(0, h));

