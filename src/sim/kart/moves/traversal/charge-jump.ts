import { approach, baseTopSpeed, clamp, emit, isBoosting, type StepCtx } from '../../kart';
import type { KartInput, KartState } from '../../types';
import { CHAIN, FLIGHT, K, addCharge, beginFlight, classTop, deferBoost, drop, dropTrick, get, setLateral } from './state';

const KEYS = [K.hold, K.grace, K.charge, K.level, K.chargeTime];

/**
 * Holding drift with no direction. For `driftGrace` after the hop lands the core keeps ownership,
 * so a late direction still starts a normal drift. After that the charge is committed and the
 * stick aims the jump.
 */
export const isCharging = (k: KartState) => k.mode === 'ground' && k.ext[K.chargeTime] !== undefined;

const minSpeed = (k: KartState, ctx: StepCtx) => ctx.t.traversal.jump.minSpeedFrac * classTop(k, ctx);

export function stepChargeJump(k: KartState, input: KartInput, ctx: StepCtx): void {
  if (k.ext[K.hold] === undefined) return;
  const j = ctx.t.traversal.jump;
  const committed = isCharging(k);
  if (k.mode !== 'ground' || k.driftDir !== 0 || k.onOffroad || (!committed && k.driftIntent !== 0)) {
    drop(k, KEYS);
    return;
  }
  if (!input.drift) {
    const level = committed ? get(k, K.level) : 0;
    drop(k, KEYS);
    if (level > 0 && k.speed >= minSpeed(k, ctx) * 0.8) launch(k, input, level, ctx);
    return;
  }
  if (!committed) {
    if (k.driftArmed && !k.hopping && get(k, K.grace) >= j.driftGrace && k.speed > minSpeed(k, ctx)) {
      k.driftArmed = false;
      k.ext[K.chargeTime] = get(k, K.hold);
      if (k.ext[K.chainNet] === undefined && !isBoosting(k)) {
        k.ext[K.chainNet] = 0;
        k.ext[K.chainIdle] = -1;
      }
    } else return;
  } else if (k.speed < minSpeed(k, ctx) * 0.9) {
    drop(k, KEYS);
    k.driftArmed = true;
    return;
  }
  addCharge(k, j.chargeThresholds, 1, 'none', ctx);
  const cap = baseTopSpeed(k, ctx.t) * j.speedFactor;
  if (!isBoosting(k) && k.speed > cap) k.speed = approach(k.speed, cap, j.chargeDecel * k.speedScale * ctx.dt);
}

/** Track how long drift has been held on the ground without a direction. */
export function trackHold(k: KartState, input: KartInput, ctx: StepCtx): void {
  const e = k.ext;
  if (k.mode !== 'ground') return;
  const eligible = input.drift && k.driftDir === 0 && k.driftIntent === 0 && !k.onOffroad && (k.hopping || k.driftArmed || isCharging(k));
  if (eligible) {
    e[K.hold] = get(k, K.hold) + ctx.dt;
    if (!k.hopping) e[K.grace] = get(k, K.grace) + ctx.dt;
  } else if (e[K.hold] !== undefined) drop(k, KEYS);
}

function launch(k: KartState, input: KartInput, level: number, ctx: StepCtx): void {
  const { t, events } = ctx;
  const j = t.traversal.jump;
  // Half a tick of the core's integration keeps the measured airtime on target.
  const vy = t.air.gravity * 0.5 * (j.airtime + ctx.dt);
  dropTrick(k);
  beginFlight(k, FLIGHT.jump, vy, ctx);
  k.onWater = false;
  k.rampLaunch = -1;
  const steer = Math.abs(input.steer) >= j.sideThreshold ? clamp(input.steer, -1, 1) : 0;
  if (steer !== 0) {
    const d = steer * j.lateralReach;
    setLateral(k, -Math.cos(k.heading) * d, Math.sin(k.heading) * d, Math.min(j.lateralTime, j.airtime));
  }
  deferBoost(k, j.boostDurations[level - 1] ?? 0, level, FLIGHT.jump);
  emit(k, events, 'hop', vy, level);
}

// ---- Streak governor.
// Chaining charge jumps on a plain straight should cost a little progress. While a streak runs,
// a ledger of progress against ordinary cruising trims speed, so the cost holds whatever ramps the
// core gives boosts. A streak begun under any other boost (a ramp trick, say) is exempt.

const gain = (k: KartState, ctx: StepCtx) => (ctx.t.traversal.boostMult - 1) * k.cls.boostGain;
const inJump = (k: KartState) => k.mode === 'air' && get(k, K.flight) === FLIGHT.jump;

/** Fraction of top speed to hold back right now. */
function trim(k: KartState, ctx: StepCtx): number {
  const net = k.ext[K.chainNet];
  if (net === undefined || get(k, K.chainIdle) < 0) return 0;
  const j = ctx.t.traversal.jump;
  const g = gain(k, ctx);
  const boosting = isBoosting(k);
  const airLeft = inJump(k) ? Math.max(0, j.airtime - k.airTime) : 0;
  const boostLeft = (boosting ? k.boostTime : 0) + get(k, K.landBoost);
  const over = Math.max(0, k.speed / baseTopSpeed(k, ctx.t) - 1);
  // Gain still to come from boosts already earned, including a rough decay tail.
  const future = g * boostLeft + 0.25 * (boostLeft > 0 ? g : over);
  const owed = net + future + j.chainLoss * (boostLeft + airLeft);
  const limit = boosting ? j.chainBoostTrim * (g / 0.13) : j.chainMaxTrim;
  return clamp(owed / Math.max(0.5, boostLeft + airLeft + 0.2), 0, limit);
}

export function chargeSpeedScale(k: KartState, ctx: StepCtx): number {
  if (k.mode !== 'ground') return 1;
  // Real boosts cancel the cost of charging; only a streak's own boost is trimmed.
  const base = isCharging(k) && !isBoosting(k) ? ctx.t.traversal.jump.speedFactor : 1;
  return Math.min(base, 1 - trim(k, ctx));
}

/** Before the core step, pull speed down to the governed cap. */
export function governBefore(k: KartState, ctx: StepCtx): void {
  if (k.ext[K.chainNet] === undefined) return;
  const boosting = isBoosting(k);
  if (boosting ? !inJump(k) : k.mode !== 'ground' && !inJump(k)) return;
  const tr = trim(k, ctx);
  if (tr <= 0) return;
  const cap = baseTopSpeed(k, ctx.t) * ((boosting ? k.boostMult : 1) - tr);
  if (k.speed > cap) k.speed = approach(k.speed, cap, ctx.t.traversal.jump.chainTrimDecel * k.speedScale * ctx.dt);
}

/** After the core step, update the ledger. */
export function governAfter(k: KartState, input: KartInput, ctx: StepCtx): void {
  const e = k.ext;
  if (e[K.chainNet] === undefined) return;
  const top = baseTopSpeed(k, ctx.t);
  const flying = inJump(k);
  const interrupted = (isBoosting(k) && k.boostSource !== 'trick') || input.throttle < 0.5 || input.brake > 0.1
    || k.onOffroad || k.wallTime > 0 || k.driftDir !== 0 || (k.mode !== 'ground' && !flying);
  if (interrupted) {
    drop(k, CHAIN);
    return;
  }
  if (get(k, K.chainIdle) < 0 && !flying) {
    if (!isCharging(k)) {
      drop(k, CHAIN);
      return;
    }
    e[K.chainNet] = Math.max(-0.15, e[K.chainNet] + (k.speed / top - (1 - ctx.t.traversal.jump.chainLoss)) * ctx.dt);
    return;
  }
  e[K.chainNet] = clamp(e[K.chainNet] + (k.speed / top - (1 - ctx.t.traversal.jump.chainLoss)) * ctx.dt, -0.15, 0.5);
  e[K.chainIdle] = flying || input.drift || k.boostTime > 0 ? 0 : get(k, K.chainIdle) + ctx.dt;
  if ((e[K.chainIdle] > 1.5 && e[K.chainNet] <= 0.01 && k.speed > 0.985 * top) || e[K.chainIdle] > 5) drop(k, CHAIN);
}
