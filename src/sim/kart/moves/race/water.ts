import { DEG, clamp, damp, emit, isBoosting, launchKart, syncVel, type KartMove, type StepCtx } from '../../kart';
import type { Tuning } from '../../tuning';
import { SIM_DT, wrapAngle, type KartEvent, type KartInput, type KartState } from '../../types';
import { raceOn } from './pad';

const waterOn = (t: Tuning) => raceOn(t) && t.race.water.enabled !== 0;

const KEYS = [
  'waterBlend', 'waterContact', 'waterBob', 'waterPitch', 'waterRoll', 'waterWake',
  'waterSlip', 'waterSlipSpeed', 'waterYaw', 'waterLean',
  'waterSplash', 'waterSplashMag', 'waterSplashTick',
  'waterTrim', 'waterDip', 'waterDipVel', 'waterTrough', 'waterRebound',
] as const;

// Handed from `step` to `after` within one tick. Kept out of `ext` so plain-road state stays untouched.
let preKart: KartState | null = null;
let preHeading = 0;
let preFall = 0;
let preGravity = 1;
let preDrifting = false;
let preRebound = false;
let preHopping = false;
let slideX = 0;
let slideZ = 0;

function clear(k: KartState): void {
  for (const key of KEYS) delete k.ext[key];
}

const wet = (k: KartState) => k.ext.waterContact === 1 && k.mode === 'ground';

/** level: 0 drove in, 1 landed from the air, 2 touched down from a hop. */
function contact(k: KartState, mag: number, level: number, events: KartEvent[], t: Tuning): void {
  if (mag <= 0.02) return;
  emit(k, events, 'splash', mag, level);
  const e = k.ext;
  e.waterSplash = Math.max(e.waterSplash ?? 0, mag);
  e.waterSplashMag = mag;
  e.waterSplashTick = k.tick;
  e.waterDipVel = (e.waterDipVel ?? 0) - mag * t.race.water.dipVel;
}

function init(k: KartState): void {
  for (const key of KEYS) k.ext[key] = 0;
  k.ext.waterSplashTick = -1;
}

function chargeBonus(k: KartState, input: KartInput, ctx: StepCtx): void {
  const { t, dt } = ctx;
  const extra = t.race.water.driftChargeScale - 1;
  if (extra === 0 || k.driftDir === 0 || !input.drift || k.driftBraking) return;
  const d = t.drift;
  const rate = clamp(input.steer, -1, 1) * k.driftDir >= d.tightChargeThreshold ? 1 : d.chargeSlowRate;
  k.charge = Math.max(0, k.charge + rate * extra * k.stats.charge * dt);
}

export const waterMove: KartMove = {
  name: 'race.water',

  step(k, input, ctx) {
    preKart = k;
    preHeading = k.heading;
    preFall = k.mode === 'air' ? Math.max(0, -k.vel.y) : 0;
    // Landing clears it, and the same drop lands slower under lighter class gravity.
    preGravity = Math.max(0.1, k.flightGravity ?? 1);
    // Charge jumps (moveFlight 1) peak near the threshold every time, so they don't count.
    preRebound = k.ext.waterRebound === 1 || k.ext.moveFlight === 1;
    preDrifting = k.driftDir !== 0;
    preHopping = k.hopping;
    slideX = slideZ = 0;
    if (k.ext.waterBlend === undefined) return false;
    const e = k.ext;
    k.slipAngle -= e.waterYaw;
    k.lean -= e.waterLean;
    if (!waterOn(ctx.t) || (k.mode !== 'ground' && k.mode !== 'air')) return false;
    if (wet(k)) chargeBonus(k, input, ctx);
    const slip = e.waterSlip;
    if (slip !== 0 && k.speed > 0) {
      // Carry the same speed along the lagging travel direction. Applied before the
      // core step so its ground following and wall collisions see the offset.
      const h = k.heading;
      slideX = (Math.sin(h) - Math.sin(h - slip)) * k.speed;
      slideZ = (Math.cos(h) - Math.cos(h - slip)) * k.speed;
      k.pos.x += slideX * ctx.dt;
      k.pos.z += slideZ * ctx.dt;
    }
    return false;
  },

  speedScale(k, { t }) {
    return wet(k) && waterOn(t) ? t.race.water.speedScale : 1;
  },

  steerScale(k, { t }) {
    if (!wet(k) || !waterOn(t)) return 1;
    return k.driftDir !== 0 ? t.race.water.driftSteerScale : t.race.water.steerScale;
  },

  after(k, input, { t, events, dt }) {
    const stepped = preKart === k;
    preKart = null;
    const w = t.race.water;
    const active = k.ext.waterBlend !== undefined;
    const now = k.mode === 'ground' && k.surface === 'water' && k.onWater;
    if (k.mode === 'knocked' && waterOn(t)) {
      // Remember contact through a knock so getting up on the same water is not a fresh entry.
      if (k.onWater && !active) {
        init(k);
        k.ext.waterContact = 1;
      } else if (!k.onWater && active) clear(k);
      return;
    }
    if (!active && !now) return;
    if (!waterOn(t) || k.mode === 'recover') {
      if (active) clear(k);
      return;
    }
    if (!active) init(k);
    const e = k.ext;
    if (!stepped) {
      // Another move owned this tick, so our visual offsets are still applied.
      k.slipAngle -= e.waterYaw;
      k.lean -= e.waterLean;
    }

    const top = Math.max(1, t.speed.topSpeed * k.speedScale);
    const frac = clamp(Math.abs(k.speed) / top, 0, 1.3);
    const entered = now && e.waterContact !== 1;
    e.waterContact = now ? 1 : 0;

    if (entered) {
      const fall = stepped && preFall > 0 ? preFall + t.air.gravity * preGravity * dt : 0;
      contact(k, clamp(w.splashSpeedWeight * frac + fall / Math.max(0.1, w.splashFallRef), 0, 1), fall > 0 ? 1 : 0, events, t);
      e.waterTrough = k.pos.y;
      e.waterRebound = 0;
      // One trickable rebound after a drop into the water.
      const dropH = (fall * fall) / (2 * Math.max(1, t.air.gravity) * preGravity);
      if (stepped && !preRebound && fall > 0 && w.reboundHeight > 0 && dropH >= w.reboundDrop - 0.05 && k.speed >= t.air.minLaunchSpeed && k.driftDir === 0) {
        e.waterContact = 0;
        e.waterRebound = 1;
        launchKart(k, Math.sqrt(2 * t.air.gravity * w.reboundHeight), events, t, true, input);
      }
    } else {
      e.waterSplash = damp(e.waterSplash, 0, w.splashDecay, dt);
      if (now && stepped && preHopping && !k.hopping) contact(k, clamp(w.splashHop * frac, 0, 1), 2, events, t);
    }

    // A crest of some height in the water surface acts as a trick ramp.
    if (now && k.mode === 'ground' && !k.hopping) {
      e.waterTrough = Math.min(k.pos.y, e.waterTrough + 0.4 * dt);
      const rise = k.pos.y - e.waterTrough;
      if (k.rampLaunch < 0 && w.crestHeight > 0 && rise >= w.crestHeight && k.speed >= t.air.minLaunchSpeed) {
        k.rampLaunch = 0;
        // Crests that roll over instead of ending sharply still throw the kart up.
        if (k.vel.y < 0.5 && k.driftDir === 0) {
          e.waterContact = 0;
          e.waterRebound = 1;
          e.waterTrough = k.pos.y;
          launchKart(k, Math.sqrt(2 * t.air.gravity * clamp(rise, 0.8, 2)), events, t, true, input);
        }
      }
    } else if (k.mode === 'ground') e.waterRebound = 0;

    // ---- lateral slip: the direction of travel lags the chassis.
    const core = stepped && (k.mode === 'ground' || k.mode === 'air');
    const drifting = k.driftDir !== 0;
    const authority = k.speed > 0 ? clamp(frac / Math.max(0.01, w.fullSlipSpeedFrac), 0, 1) : 0;
    let slip = e.waterSlip;
    if (now && core && !entered && k.wallTime <= 0 && k.speed > 0) {
      slip += wrapAngle(k.heading - preHeading);
      if (drifting && !preDrifting) {
        // Swing the chassis further into the turn while travel carries on.
        const kick = k.driftDir * w.driftKickDeg * DEG * authority;
        k.heading = wrapAngle(k.heading + kick);
        slip += kick;
        syncVel(k, k.vel.y);
      }
    }
    let grip = !now ? w.exitGrip : 1 / Math.max(0.02, drifting ? w.driftGripTime : w.gripTime);
    grip *= k.stats.traction;
    if (k.wallTime > 0) grip = Math.max(grip, 20);
    // Leaving a drift eases back into the narrower grip limit.
    const steady = (drifting ? w.maxDriftSlipDeg : w.maxSlipDeg) * DEG * authority;
    const held = Math.min(Math.abs(e.waterSlip), w.maxDriftSlipDeg * DEG * authority);
    const lim = Math.max(steady, held);
    slip = core && authority > 0.02 ? clamp(damp(slip, 0, grip, dt), -lim, lim) : 0;
    e.waterSlip = Math.abs(slip) > 1e-5 ? slip : 0;
    e.waterSlipSpeed = e.waterSlip === 0 ? 0 : -Math.sin(e.waterSlip) * Math.max(0, k.speed);
    if (core) {
      k.vel.x += slideX;
      k.vel.z += slideZ;
    }

    // ---- visual cues
    e.waterBlend = damp(e.waterBlend, now ? 1 : 0, now ? w.blendRate : w.blendRate * 1.5, dt);
    const b = e.waterBlend;
    const time = k.tick * SIM_DT + k.id * 0.37;
    const ph = time * w.bobHz * Math.PI * 2;
    const calm = 1 + (w.bobFastScale - 1) * Math.min(1, frac);

    e.waterDipVel += (-w.dipStiffness * e.waterDip - w.dipDamping * e.waterDipVel) * dt;
    e.waterDip += e.waterDipVel * dt;

    let trim = w.pitchCruiseDeg * Math.min(1, frac);
    if (isBoosting(k)) trim += w.pitchBoostDeg;
    else if (input.brake > 0.1 && k.speed > 1) trim -= w.pitchBrakeDeg * clamp(input.brake, 0, 1);
    e.waterTrim = damp(e.waterTrim, trim * DEG, w.pitchResponse, dt);

    const wave = Math.sin(ph) * (0.8 + 0.2 * Math.sin(ph * 0.43 + 1.1));
    e.waterBob = b * (w.bobAmp * calm * wave + e.waterDip);
    e.waterPitch = b * (e.waterTrim + w.pitchAmpDeg * DEG * calm * Math.sin(ph + 1.4) + e.waterDipVel * 0.08);
    e.waterRoll = b * w.rollAmpDeg * DEG * calm * Math.sin(ph * 0.7 + 0.6);
    e.waterWake = now && !k.hopping ? clamp(frac * 0.8 + Math.abs(e.waterSlipSpeed) / 20, 0, 1) : damp(e.waterWake, 0, 12, dt);

    const body = now && drifting ? k.driftDir * w.driftBodyDeg * DEG * (0.6 + 0.4 * k.driftBias) : 0;
    e.waterYaw = damp(e.waterYaw, e.waterSlip + body, w.bodyResponse, dt);
    const leanGoal = now ? clamp(k.yawRate / 1.3, -1, 1) * t.steer.leanDeg * DEG * w.leanScale : 0;
    e.waterLean = damp(e.waterLean, leanGoal, 8, dt);
    k.slipAngle += e.waterYaw;
    k.lean += e.waterLean;

    if (!now && b < 0.01 && Math.abs(e.waterSlip) < 1e-3 && e.waterSplash < 0.02) {
      k.slipAngle -= e.waterYaw;
      k.lean -= e.waterLean;
      clear(k);
    }
  },
};
