import { DEG, clamp, emit, type KartMove, type StepCtx } from '../kart';
import type { FieldMove } from '../session';
import type { Tuning } from '../tuning';
import type { KartEvent, KartInput, KartState } from '../types';
import { chargeSpeedScale, governAfter, governBefore, isCharging, stepChargeJump, trackHold } from './traversal/charge-jump';
import { armGlide, stepGlide } from './traversal/glide';
import { railContact, spaceRiders, stepRail, stepTransfer, tryRail } from './traversal/rail';
import { END_KNOCKED, FLIGHT, K, carryFlight, clearAll, clearFlight, drop, easeRideLanding, get, markFall, settleBoost, settlePose } from './traversal/state';
import { stepWall, tryWall } from './traversal/wall';

export { makeRailSet, type RailInput, type RailSet, type RailSetHit } from './traversal/rail-set';
export { TRAVERSAL_KEYS, FLIGHT as TRAVERSAL_FLIGHT, readTraversal, type TraversalView } from './traversal/state';
export { glideDistance } from './traversal/glide';

const isRiding = (k: KartState) => k.mode === 'glide' || k.mode === 'rail' || k.mode === 'wall';

function countdown(k: KartState, time: string, other: string | null, dt: number): void {
  const v = k.ext[time];
  if (v === undefined) return;
  if (v - dt <= 1e-6) drop(k, other ? [time, other] : [time]);
  else k.ext[time] = v - dt;
}

// Scratch for this tick's lateral velocity.
let latVX = 0;
let latVZ = 0;

/** Apply the sideways part of a jump. Eases out so the total equals (latX, latZ). */
function applyLateral(k: KartState, ctx: StepCtx): void {
  latVX = latVZ = 0;
  const dur = get(k, K.latDur);
  if (dur <= 0) return;
  const t0 = get(k, K.latT);
  const t1 = Math.min(dur, t0 + ctx.dt);
  const f = (u: number) => 1.5 * u - 0.5 * u * u * u;
  const du = f(t1 / dur) - f(t0 / dur);
  const dx = get(k, K.latX) * du;
  const dz = get(k, K.latZ) * du;
  k.ext[K.latT] = t1;
  latVX = dx / ctx.dt;
  latVZ = dz / ctx.dt;
}

function moveLateral(k: KartState, dt: number): void {
  k.pos.x += latVX * dt;
  k.pos.z += latVZ * dt;
  if (get(k, K.latDur) > 0 && get(k, K.latT) >= get(k, K.latDur)) drop(k, [K.latX, K.latZ, K.latT, K.latDur]);
}

/** Set when this tick began on a ramp, so the take-off is recognised even without a trick window. */
let fromRampKart: KartState | null = null;
let flightSpeed = 0;

function step(k: KartState, input: KartInput, ctx: StepCtx): boolean {
  fromRampKart = null;
  if (!ctx.t.traversal.enabled) return false;
  if (k.mode === 'ground' && k.rampLaunch >= 0 && k.speed >= ctx.t.air.minLaunchSpeed) fromRampKart = k;
  governBefore(k, ctx);
  flightSpeed = 0;
  countdown(k, K.trickCool, null, ctx.dt);
  countdown(k, K.railGrace, null, ctx.dt);
  countdown(k, K.lockT, K.lockId, ctx.dt);
  countdown(k, K.wallLock, K.wallLockSide, ctx.dt);
  switch (k.mode) {
    case 'glide':
      return stepGlide(k, input, ctx);
    case 'rail':
      if (stepRail(k, input, ctx)) return true;
      flightSpeed = k.speed;
      return false;
    case 'wall':
      if (stepWall(k, input, ctx)) return true;
      flightSpeed = k.speed;
      applyLateral(k, ctx);
      moveLateral(k, ctx.dt);
      return false;
    case 'ground':
      if (tryRail(k, ctx)) return stepRail(k, input, ctx);
      stepChargeJump(k, input, ctx);
      if (k.mode === 'ground') return false;
      break;
    case 'air':
      flightSpeed = k.speed;
      if (get(k, K.xfer)) return stepTransfer(k, ctx) && stepRail(k, input, ctx);
      break;
    default:
      return false;
  }
  applyLateral(k, ctx);
  if (tryRail(k, ctx)) return stepRail(k, input, ctx);
  if (tryWall(k, latVX, latVZ, ctx)) return stepWall(k, input, ctx);
  moveLateral(k, ctx.dt);
  return false;
}

function after(k: KartState, input: KartInput, ctx: StepCtx): void {
  const tv = ctx.t.traversal;
  if (k.fallFromY !== undefined && (k.mode === 'ground' || (k.mode === 'knocked' && k.groundDist <= 0))) delete k.fallFromY;
  if (k.mode === 'knocked' || k.mode === 'recover' || k.mode === 'countdown') return;
  if (!tv.enabled) {
    clearAll(k);
    return;
  }
  if (isRiding(k)) return;
  if (k.mode === 'ground') {
    if (k.ext[K.flight] !== undefined) {
      settleBoost(k, ctx);
      easeRideLanding(k, ctx);
      clearFlight(k);
    }
    if (k.ext[K.fromRamp] !== undefined) delete k.ext[K.fromRamp];
  } else if (k.mode === 'air' && !get(k, K.flight) && (fromRampKart === k || k.trickWindow > 0 || k.trickFlight)) k.ext[K.fromRamp] = 1;
  fromRampKart = null;
  armGlide(k, ctx);
  if (isRiding(k)) return;
  if (k.mode === 'ground') trackHold(k, input, ctx);
  else if (k.ext[K.hold] !== undefined) drop(k, [K.hold, K.grace]);
  governAfter(k, input, ctx);
  if (flightSpeed > 0) carryFlight(k, flightSpeed, ctx);

  const flight = get(k, K.flight);
  const pitch = k.mode === 'air' && flight !== FLIGHT.none ? clamp(Math.atan2(k.vel.y, Math.max(8, k.speed)) * 0.6, -tv.airPitchDeg * DEG, tv.airPitchDeg * DEG) : 0;
  settlePose(k, ctx, pitch);
}

/** Runs before the core clears ext on a knock. */
function onKnock(k: KartState, events: KartEvent[], t: Tuning): void {
  if (!t.traversal.enabled || !isRiding(k)) return;
  const time = get(k, K.rideTime);
  if (k.mode === 'glide') emit(k, events, 'glideEnd', time, END_KNOCKED);
  else if (k.mode === 'rail') emit(k, events, 'railEnd', time, END_KNOCKED, 'rail');
  else emit(k, events, 'wallRideEnd', time, END_KNOCKED, 'wall');
  markFall(k);
}

const traversal: KartMove = {
  name: 'traversal',
  onKnock,
  contact: railContact,
  step,
  after,
  speedScale: chargeSpeedScale,
  steerScale: (k, ctx) => {
    const j = ctx.t.traversal.jump;
    if (isCharging(k)) return j.steerFactor;
    if (k.mode === 'air' && get(k, K.flight) === FLIGHT.jump) return j.airSteerFactor;
    return 1;
  },
};

export const traversalMoves: KartMove[] = [traversal];
export const traversalFieldMoves: FieldMove[] = [{ name: 'traversal.railSpacing', step: spaceRiders }];
