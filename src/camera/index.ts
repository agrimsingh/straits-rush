import { tuning } from '../sim/kart/tuning';
import { wrapAngle, type KartEvent, type KartState, type Vec3 } from '../sim/kart/types';
import { blurScale, kickScale, rollScale } from './comfort';
import { ADJUST_KEYS, isSpecialMode, makeAdjust, modeAdjust, verticalProfile } from './modes';
import { Shake } from './shake';
import { Spring, clamp, ease, easeRamp, finite, lerp, smoothMax, smoothstep, softLimit } from './spring';
import type { CameraPose, ChaseCamera, ChaseCameraOptions } from './types';

export * from './types';
export type { CameraAdjust } from './modes';
export * from './comfort';
export { obstacleQueries, type Contact, type ObstacleSource } from './obstacles';

const DEG = Math.PI / 180;
const WIDE = 16 / 9;
const MAX_DT = 0.25;
const SUBSTEP = 1 / 240;
/** Height of the kart's visual centre used to hold framing. */
const FOCUS_HEIGHT = 0.7;

const vec = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
const set = (o: Vec3, x: number, y: number, z: number): Vec3 => {
  o.x = x;
  o.y = y;
  o.z = z;
  return o;
};
const copy = (o: Vec3, v: Vec3): Vec3 => set(o, v.x, v.y, v.z);
const okVec = (v: Vec3) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
/** Spring lag that settles in roughly `T` seconds. */
const settle = (T: number) => Math.max(0.01, T * 0.5);
const elevation = (a: Vec3, b: Vec3) => Math.atan2(b.y - a.y, Math.max(0.3, Math.hypot(b.x - a.x, b.z - a.z)));

/** Rise over run of the surface with normal `up`, along yaw. */
function slopeAlong(up: Vec3, yaw: number): number {
  return finite(-(up.x * -Math.sin(yaw) + up.z * -Math.cos(yaw)) / Math.max(0.35, up.y));
}

type RecoveryPhase = 'none' | 'hold' | 'placed';
const HOLD_TURNS = [0, 30, -30, 60, -60, 90, -90, 135, -135, 180];
const PLACED_TURNS = [0, 20, -20, 40, -40];

/**
 * Chase camera. tuning.camera is in metres, seconds and degrees. `*Lag` values and most `*Time`
 * values are spring lags; boost, mode blend, clearance and barrier times are settle durations.
 * `fovDeg` is the FOV at rest, `fovSpeedAddDeg` is added at top speed and
 * `fovBoostDeg` is the FOV reached in a full item boost at top speed.
 */
export function createChaseCamera(opts: ChaseCameraOptions = {}): ChaseCamera {
  const pose: CameraPose = { pos: vec(), target: vec(0, 0, -1), up: vec(0, 1, 0), fovDeg: tuning.camera.fovDeg, speedFx: 0, cut: false };

  let ready = false;
  let kartId = -1;
  let early: KartEvent[] = [];

  // Previous input sample.
  const prev = vec();
  let prevBase = 0;
  let prevSpeed = 0;
  let prevHeading = 0;

  const yaw = new Spring();
  let yawLag = 0.12;
  let headingGoal = 0; // unwrapped, continuous with yaw.x
  const lead = new Spring();
  const giveX = new Spring();
  const giveZ = new Spring();

  const height = new Spring();
  let vLag = 0.07;
  let vFeed = 0;
  let flyW = 0;
  let jumpingNow = false;
  const slope = new Spring();
  let rawSlope = 0;
  const lookDown = new Spring();
  const roll = new Spring();

  let lagSpeed = 0;
  const dist = new Spring();
  const revW = new Spring();
  const fovSpeed = new Spring();
  const boost = new Spring();
  /** Normalised ignition pulse, peaking near 1. */
  const surge = new Spring();
  let onRail = false;
  const carry = new Spring();
  const fx = new Spring();
  let roadW = 0;

  const adjGoal = makeAdjust();
  const adj = Object.fromEntries(ADJUST_KEYS.map((key) => [key, new Spring()])) as Record<(typeof ADJUST_KEYS)[number], Spring>;

  const shake = new Shake();
  let lift = 0;
  const retract = new Spring();
  const rise = new Spring();
  const pushX = new Spring();
  const pushZ = new Spring();
  let wasBack = false;
  let cut = true;

  let rec: RecoveryPhase = 'none';
  let recTimer = 0;
  let recGhost = false;
  // Blend out of the held shot after a short recovery move.
  const from = { pos: vec(), target: vec(), up: vec(0, 1, 0) };
  let blendT = Infinity;

  const pivot = vec();
  const focus = vec();
  const eye = vec();
  const aim = vec();
  const low = vec();

  const refSpeed = (k: KartState) => {
    const r = opts.topSpeed ?? tuning.camera.refSpeed * finite(k.speedScale, 1);
    return r > 1 ? r : 28;
  };

  /** Height followed by the rig: the road under the kart plus a small share of any hop. */
  const baseOf = (k: KartState): number => {
    if (k.mode === 'recover' && rec === 'placed') return k.recoverTo.y;
    if (k.mode === 'recover' && rec === 'hold') return k.recoverFrom.y;
    const hop = k.mode === 'ground' || k.mode === 'knocked' ? Math.max(0, finite(k.hopHeight)) : 0;
    return k.pos.y - hop * (1 - clamp(tuning.camera.hopFollow, 0, 1));
  };

  const boostKick = () => {
    const c = tuning.camera;
    return Math.max(0, c.fovBoostDeg - c.fovDeg - c.fovSpeedAddDeg);
  };
  /** Boost strength; 1 is a full item or pad boost. */
  const boostGoal = (k: KartState): number => {
    const c = tuning.camera;
    if (!(k.boostTime > 0) || k.boostSource === 'coin') return 0;
    if (k.mode === 'rail') return Math.min(1, rawBoost(k)) * c.railBoostScale;
    return rawBoost(k);
  };
  const rawBoost = (k: KartState): number => {
    const c = tuning.camera;
    if (k.boostSource === 'item' || k.boostSource === 'pad') return 1;
    if (k.boostLevel > 0) {
      const kick = boostKick();
      return kick > 0 ? clamp((c.boostTierFovDeg[k.boostLevel - 1] ?? kick) / kick, 0, 1.5) : k.boostLevel / 3;
    }
    const lo = tuning.boost.driftMult;
    const gain = finite(k.cls?.boostGain, 1) || 1;
    const mult = 1 + (finite(k.boostMult, 1) - 1) / gain;
    return lerp(c.boostMinStrength, 1, clamp((mult - lo) / Math.max(0.01, c.boostFullMult - lo), 0, 1));
  };
  const speedFrac = (k: KartState, s: number) => clamp(s / refSpeed(k), 0, 1.2);
  const fxGoal = (k: KartState, s: number) => {
    const c = tuning.camera;
    const b = boostGoal(k);
    const kick = b > 0 && k.mode !== 'rail' ? lerp(c.speedFxBoostMin, 1, clamp(b, 0, 1)) : b;
    return clamp(Math.max(c.speedFxCruise * smoothstep(c.speedFxStart, 1, speedFrac(k, s)), kick), 0, 1);
  };
  /** FOV at top speed, including the comfort override and the narrow-screen minimum. */
  const cruiseFov = () => {
    const c = tuning.camera;
    const [lo, hi] = c.comfortFovRange;
    const f = (opts.baseFovDeg ?? 0) > 0 ? opts.baseFovDeg! : c.comfortFovDeg > 0 ? clamp(c.comfortFovDeg, lo, hi) : c.fovDeg + c.fovSpeedAddDeg;
    const aspect = opts.aspect ?? WIDE;
    if (!(aspect > 0) || aspect >= WIDE) return f;
    const need = (2 * Math.atan(Math.tan((c.minHfovDeg * DEG) / 2) / aspect)) / DEG;
    return Math.max(f, Math.min(need, c.minHfovMaxVfovDeg));
  };
  const fovNow = () => {
    const c = tuning.camera;
    const kick = c.fovSpeedAddDeg * (fovSpeed.x - 1) + boostKick() * boost.x + adj.fovDeg.x;
    return clamp(cruiseFov() + kick * kickScale() + c.boostSurgeFovDeg * Math.max(0, surge.x), 10, 120);
  };

  const yawLagGoal = (k: KartState, s: number) => {
    const c = tuning.camera;
    const slow = s < -0.1 ? c.yawLagReverse : c.yawLagLowSpeed;
    return lerp(slow, k.driftDir !== 0 ? c.yawLagDrift : c.yawLag, smoothstep(0.5, Math.max(1, c.yawFullSpeed), s)) * verticalProfile(k, k.mode).yawScale;
  };
  /** Offset from travel heading: a share of the body's drift angle and a lead into the turn. */
  const yawOffset = (k: KartState) => clamp(finite(k.slipAngle), -1, 1) * (1 - clamp(tuning.camera.driftVelocityWeight, 0, 1)) + lead.x + adj.yaw.x;

  const flightPitch = (k: KartState) => {
    const run = Math.hypot(k.vel.x, k.vel.z);
    const lim = tuning.camera.slopeMaxDeg * DEG;
    return run > 2 ? clamp(finite(Math.atan2(k.vel.y, run)), -lim, lim) : 0;
  };
  const slopeGoal = (k: KartState, y: number, flying: boolean) => {
    const c = tuning.camera;
    if (flying || k.mode === 'rail' || k.mode === 'wall') return 0;
    const lim = c.slopeMaxDeg * DEG;
    return clamp(Math.atan(slopeAlong(k.up, y)), -lim, lim) * (k.rampLaunch >= 0 ? c.rampSlopeScale : 1);
  };
  const rollGoal = (k: KartState, flying: boolean) => {
    const c = tuning.camera;
    let r = adj.roll.x;
    if (!flying && (k.mode === 'ground' || k.mode === 'countdown')) {
      const left = clamp(finite(k.up.x * -Math.cos(yaw.x) + k.up.z * Math.sin(yaw.x)), -1, 1);
      const max = c.bankRollMaxDeg * DEG;
      r += clamp(Math.asin(left) * c.bankRollFollow + clamp(finite(k.yawRate) / 1.2, -1, 1) * c.turnRollDeg * DEG, -max, max);
    }
    return r * rollScale();
  };
  const adjFor = (k: KartState) => {
    modeAdjust(k, yaw.x, flightPitch(k), adjGoal);
    opts.adjust?.(k, adjGoal);
    return adjGoal;
  };

  /** Has stepRecovery moved the kart to the respawn point? */
  const recoveryMoved = (k: KartState): boolean => {
    if (k.mode !== 'recover') return true;
    const due = Math.max(0.01, tuning.recovery.duration) * tuning.camera.recoverCutFrac;
    if (k.recoverTime >= due - 1e-6) return true;
    // An interpolated position may trail the pickup point, so only arrival near the respawn counts.
    const from = k.recoverFrom;
    const to = k.recoverTo;
    const left = Math.hypot(k.pos.x - from.x, k.pos.z - from.z);
    const moved = left > 1e-4 && Math.hypot(k.pos.x - to.x, k.pos.z - to.z) < left;
    return moved || (!recGhost && k.ghostTime > 0);
  };

  const handleEvent = (e: KartEvent) => {
    if (e.kart !== kartId) return;
    shake.onEvent(e);
    if (e.type === 'boostStart' && e.source !== 'coin') {
      // A brief extra pull-back on ignition that eases back while the boost runs.
      if (e.source === 'rail' || onRail) return;
      const w = 2 / settle(tuning.camera.boostSurgeTime);
      const tier = e.level > 0 ? 0.75 + 0.1 * e.level : 1;
      surge.v = Math.max(surge.v, tier * kickScale() * w * Math.E);
    }
  };

  const snap = (k: KartState, keepPhase = false) => {
    ready = true;
    kartId = k.id;
    cut = true;
    recGhost = false;
    if (!keepPhase) rec = k.mode !== 'recover' ? 'none' : recoveryMoved(k) ? 'placed' : 'hold';
    recTimer = 0;
    recGhost = k.ghostTime > 0;

    const s = finite(k.speed);
    const prof = verticalProfile(k, k.mode);
    copy(prev, k.pos);
    prevBase = baseOf(k);
    prevSpeed = lagSpeed = Math.max(0, s);
    prevHeading = headingGoal = k.heading;
    yaw.set(k.heading);
    yawLag = yawLagGoal(k, s);
    lead.set(0);
    giveX.set(0);
    giveZ.set(0);
    height.set(prevBase);
    vLag = prof.lag;
    vFeed = 0;
    flyW = prof.flying ? 1 : 0;
    jumpingNow = false;
    rawSlope = prof.flying ? 0 : slopeAlong(k.up, k.heading);
    slope.set(slopeGoal(k, k.heading, prof.flying));
    lookDown.set(0);
    dist.set(0);
    revW.set(s < -0.5 ? 1 : 0);
    fovSpeed.set(Math.min(1, speedFrac(k, s)));
    boost.set(boostGoal(k));
    surge.set(0);
    onRail = k.mode === 'rail';
    carry.set(rec !== 'none' ? 1 : 0);
    fx.set(fxGoal(k, s));
    roadW = 0;
    const a = adjFor(k);
    for (const key of ADJUST_KEYS) adj[key].set(finite(a[key]));
    headingGoal = k.heading + yawOffset(k);
    yaw.set(headingGoal);
    roll.set(rollGoal(k, prof.flying));
    shake.clear();
    lift = 0;
    retract.set(0);
    rise.set(0);
    pushX.set(0);
    pushZ.set(0);
    blendT = Infinity;
  };

  const simulate = (k: KartState, dt: number) => {
    const c = tuning.camera;
    const prof = verticalProfile(k, k.mode);
    const base1 = baseOf(k);
    const s1 = finite(k.speed);
    const sp1 = Math.max(0, s1);

    // The view holds still through a spin-out and realigns gently afterwards.
    onRail = k.mode === 'rail';
    const frozen = k.mode === 'knocked';
    const h0 = headingGoal;
    const turn = frozen ? 0 : wrapAngle(k.heading - prevHeading);
    const fix = frozen ? 0 : clamp(wrapAngle(k.heading + yawOffset(k) - h0 - turn), -2 * dt, 2 * dt);
    prevHeading = k.heading;
    const h1 = h0 + turn + fix;
    const yawRate = (h1 - h0) / dt;
    const vy = (base1 - prevBase) / dt;
    const vyC = clamp(vy, -50, 50);

    const bGoal = boostGoal(k);
    const bLag = settle(bGoal > boost.x ? c.boostInTime : c.boostOutTime);
    const lagGoal = yawLagGoal(k, s1);
    const leadGoal = (k.mode === 'recover' || frozen ? 0 : finite(k.driftDir)) * c.driftLeadDeg * DEG;
    const fxG = fxGoal(k, s1);
    const jumping = (k.mode === 'air' || frozen) && prof.flying && finite(k.airTime) >= c.airMinTime;
    jumpingNow = jumping && (jumpingNow || finite(k.groundDist) > c.airMinHeight);
    const downG = jumpingNow ? clamp(0.3 - (0.7 * finite(k.vel.y)) / Math.max(1, c.airLookDownRef), 0, 1) : 0;
    const downLag = Math.max(0.05, jumpingNow ? c.airSettleTime : c.landSettleTime);
    const slopeG = slopeGoal(k, yaw.x, prof.flying);
    const revG = smoothstep(0.2, 2.5, -s1);
    const riding = k.mode === 'rail' || k.mode === 'wall';
    const surfSlope = prof.flying || riding ? 0 : clamp(slopeAlong(k.up, yaw.x), -1, 1);
    // Velocity the height spring rides along with. Steps in the road are absorbed.
    const predVy = prof.flying ? 0 : clamp(slopeAlong(k.up, k.heading), -1, 1) * s1;
    const feedGoal = prof.flying ? vyC * (vyC > 0 ? c.airFollowUp : c.airFollowDown) : riding ? vyC : k.onWater ? predVy : clamp(vyC, predVy - 3, predVy + 3);
    const a = adjFor(k);
    const blend = settle(k.mode === 'wall' ? c.wallEnterTime : isSpecialMode(k.mode) ? c.modeEnterTime : c.modeExitTime);
    const carrying = rec === 'placed' ? 1 : 0;
    const release = settle(c.recoverReleaseTime);
    const rollG = rollGoal(k, prof.flying);
    const rollRate = Math.max(1, c.rollRateMaxDeg) * DEG;
    const kx = finite(k.knock.x) * c.knockGive;
    const kz = finite(k.knock.z) * c.knockGive;
    const maxGive = Math.max(0, c.knockGiveMax);
    const maxLag = Math.max(1, c.maxYawLagDeg) * DEG;
    const yawCap = Math.max(30, finite(c.maxYawRateDeg, 120)) * DEG;
    const accelT = Math.max(0.02, c.accelTime);

    const n = Math.max(1, Math.ceil(dt / SUBSTEP - 1e-6));
    const h = dt / n;
    for (let i = 1; i <= n; i++) {
      const t1 = i / n;
      const hg = lerp(h0, h1, t1);
      const bg = lerp(prevBase, base1, t1);
      const sg1 = lerp(prevSpeed, sp1, t1);

      yawLag = ease(yawLag, lagGoal, 0.2, h);
      const y0 = yaw.x;
      yaw.track(hg, yawRate, 0, yawLag, h);
      capYaw(yaw, y0, hg, yawCap, maxLag, h);
      leashYaw(yaw, hg, yawRate, maxLag * 1.8, h);
      lead.step(leadGoal, c.driftLeadTime, h);
      // Soften sideways shoves from bumps: the rig takes up part of the motion late.
      absorb(giveX, kx, maxGive, h);
      absorb(giveZ, kz, maxGive, h);

      flyW = ease(flyW, prof.flying ? 1 : 0, prof.flying ? 0.06 : c.landSettleTime * 0.5, h);
      vLag = ease(vLag, prof.lag, prof.flying ? 0.06 : c.landSettleTime * 0.6, h);
      vFeed = ease(vFeed, feedGoal, prof.flying ? 0.03 : 0.08, h);
      height.trackWith(bg, vy, vFeed, vLag, h);
      tether(height, bg, vyC, c.maxDrop * 0.75, c.maxRise * 0.75, h);
      slope.step(slopeG, prof.flying ? c.airSlopeTime : c.slopeTime, h);
      rawSlope = ease(rawSlope, surfSlope, 0.1, h);
      lookDown.step(downG, downLag, h);
      const r0 = roll.x;
      const dr = roll.step(rollG, Math.max(0.05, c.rollTime), h) - r0;
      if (Math.abs(dr) > rollRate * h) roll.set(r0 + Math.sign(dr) * rollRate * h, Math.sign(dr) * rollRate);

      lagSpeed = easeRamp(lagSpeed, lerp(prevSpeed, sp1, (i - 1) / n), sg1, accelT, h);
      const accel = clamp((sg1 - lagSpeed) / accelT / Math.max(1, c.accelRef), -1, 1);
      boost.step(bGoal, bLag, h);
      surge.step(0, settle(c.boostSurgeTime), h);
      carry.step(carrying, release, h);
      fovSpeed.step(Math.min(1, speedFrac(k, sg1)), c.fovSpeedTime, h);
      fx.step(fxG, fxG > fx.x ? c.speedFxAttackTime : c.speedFxReleaseTime, h);
      dist.step(accel > 0 ? accel * c.accelPull : accel * c.brakePush, c.distanceTime, h);
      revW.step(revG, 0.6, h);
      for (const key of ADJUST_KEYS) adj[key].step(finite(a[key]), blend, h);
    }
    headingGoal = h1;
    prevBase = base1;
    prevSpeed = sp1;
    if (Math.abs(headingGoal) > 1e3) {
      const shift = headingGoal - wrapAngle(headingGoal);
      headingGoal -= shift;
      yaw.x -= shift;
    }

    let tex = 0;
    if (k.mode === 'ground') {
      const f = speedFrac(k, s1);
      tex = k.onOffroad ? c.offroadTexture * smoothstep(0.15, 0.6, f) : smoothstep(c.roadTextureStart, Math.max(c.roadTextureStart + 0.05, 1.05), f);
    }
    roadW = ease(roadW, tex, 0.15, dt);
    shake.update(dt, roadW);
  };

  const groundUnder = (x: number, y: number, z: number, fallback: number | null): number | null => {
    if (!opts.groundAt) return fallback;
    const g = opts.groundAt(x, y, z);
    return g !== null && Number.isFinite(g) ? g : null;
  };

  /** Re-aim after the eye moved so the kart keeps (most of) its place on screen. */
  const followFocus = (before: number, share: number) => {
    const el = clamp(elevation(eye, aim) + (elevation(eye, focus) - before) * share, -1.3, 1.3);
    aim.y = eye.y + Math.tan(el) * Math.max(0.5, Math.hypot(aim.x - eye.x, aim.z - eye.z));
  };

  const compose = (k: KartState, dt: number, back: boolean) => {
    const c = tuning.camera;
    const at = rec === 'hold' && k.mode === 'recover' ? k.recoverFrom : k.pos;
    const ax = at.x + (back ? 0 : giveX.x);
    const az = at.z + (back ? 0 : giveZ.x);
    const off = height.x - prevBase;
    const ay = prevBase + (off >= 0 ? softLimit(off, c.maxRise) : softLimit(off, c.maxDrop));
    const rev = clamp(revW.x, 0, 1);

    const view = back ? yaw.x + Math.PI : yaw.x;
    const fxw = -Math.sin(view);
    const fzw = -Math.cos(view);
    const lx = -Math.cos(view);
    const lz = Math.sin(view);

    const D0 = Math.max(0.5, back ? c.backDistance : c.distance);
    const D = back ? D0 : Math.max(0.5, D0 + dist.x + (c.distanceBoostAdd * boost.x * kickScale() + c.boostSurge * Math.max(0, surge.x)) * (1 - clamp(carry.x, 0, 1)) + c.distanceReverseAdd * rev + adj.distance.x);
    const L = Math.max(0.5, c.lookAhead);
    const side = back ? 0 : adj.side.x;
    const cruise = clamp(cruiseFov(), 10, 120);
    const fov = back ? cruise : fovNow();

    // Lay the rig out on flat ground as an eye (along, up) and a view elevation.
    let eA = -D;
    let eU = back ? c.height : c.height + c.heightReverseAdd * rev + adj.height.x;
    let el = Math.atan2(c.lookHeight - c.height, D0 + L);
    // A different base FOV re-aims so the tyres stay framed.
    const design = (c.fovDeg + c.fovSpeedAddDeg) * DEG;
    if (Math.abs(cruise * DEG - design) > 1e-4) {
      const rel = Math.atan2(FOCUS_HEIGHT - c.height, D0) - el;
      el += rel - Math.atan((Math.tan(rel) * Math.tan((cruise * DEG) / 2)) / Math.tan(design / 2));
    }
    const keep = (prevBase - ay) * c.airKeepInView;
    if (!back) {
      // Hold the kart's height on screen through pull-back and FOV kick.
      const rel0 = Math.atan2(FOCUS_HEIGHT - c.height, D0) - el;
      const rel1 = Math.atan((Math.tan(rel0) * Math.tan((fov * DEG) / 2)) / Math.tan((cruise * DEG) / 2));
      const pull = D - adj.distance.x - c.distanceReverseAdd * rev;
      el += (Math.atan2(FOCUS_HEIGHT - c.height, Math.max(0.5, pull)) - rel1 - el) * c.frameHold;
      el += c.boostPitchRelaxDeg * DEG * clamp(boost.x, 0, 1) * kickScale();
      // Extra downward tilt shows the landing; mostly orbiting over the kart keeps it framed.
      const tilt = lookDown.x * c.airLookDownDeg * DEG + adj.tilt.x;
      if (tilt !== 0) {
        const o = -tilt * c.tiltOrbit;
        const co = Math.cos(o);
        const so = Math.sin(o);
        const ru = eU - FOCUS_HEIGHT;
        eU = FOCUS_HEIGHT + eA * so + ru * co;
        eA = eA * co - ru * so;
        el -= tilt;
      }
    }
    el += Math.atan2(keep, Math.max(1, -eA));
    // Recovery: frame the span from the road up to the top of the carrier.
    const wide = back ? 0 : clamp(carry.x, 0, 1);
    if (wide > 1e-4) {
      const half = Math.atan(Math.tan((fov * DEG) / 2) * clamp(c.recoverFrameFill, 0.3, 1));
      const top = Math.max(1, finite(opts.recoverTop ?? c.recoverFrameTop, c.recoverFrameTop));
      const wd = Math.max(D + c.recoverDistance, top / 2 / Math.tan(half));
      const lo = Math.atan2(-0.3 - c.height, wd - 0.8);
      const hi = Math.atan2(top - c.height, wd);
      eA = lerp(eA, -wd, wide);
      eU = lerp(eU, c.height, wide);
      el = lerp(el, (lo + hi) / 2, wide);
    }

    // Rotate the whole rig about the anchor so framing holds on slopes.
    const pitch = clamp(slope.x * c.slopeFollow + adj.pitch.x, -1, 1) * (back ? -1 : 1);
    const cp = Math.cos(pitch);
    const spn = Math.sin(pitch);
    const eyeAlong = eA * cp - eU * spn;
    let eyeUp = eA * spn + eU * cp;
    // On descents rise with the full slope so the road behind never crowds the eye.
    const extra = Math.max(0, eU + eyeAlong * Math.tan(back ? -slope.x : slope.x) - eyeUp);
    eyeUp += extra;
    el = clamp(el + pitch - Math.atan2(extra, D + L), -1.3, 1.3);
    set(eye, ax + fxw * eyeAlong + lx * side, ay + eyeUp, az + fzw * eyeAlong + lz * side);
    set(focus, ax, ay + keep + FOCUS_HEIGHT, az);

    // After a sideways stand-off, pan back so the kart stays near the centre.
    let pan = 0;
    if (Math.abs(side) > 1e-4) {
      const toKart = Math.atan2(-side, Math.max(1, -eyeAlong));
      const room = Math.atan(2 * Math.max(c.maxLateralShift, c.wallShift) * Math.tan((fov * DEG) / 2) * WIDE);
      pan = toKart - softLimit(toKart, room);
    }
    const run = D + L;
    set(aim, eye.x - Math.sin(view + pan) * run, eye.y + Math.tan(el) * run, eye.z - Math.cos(view + pan) * run);
    set(pivot, at.x, prevBase + c.clearancePivot, at.z);

    if (opts.riseOver) {
      const want = clamp(finite(opts.riseOver(pivot, eye)), 0, Math.max(0, c.barrierMaxRise));
      if (cut) rise.set(want);
      else rise.step(want, settle(want > rise.x ? c.barrierRiseTime : c.barrierRiseTime * 2), dt);
      if (rise.x > 1e-4) {
        const before = elevation(eye, focus);
        eye.y += rise.x;
        aim.y += rise.x;
        followFocus(before, 1);
      }
    }

    // ---- ground clearance
    const onSurf = k.mode === 'ground' || k.mode === 'countdown' || rec === 'placed';
    const guess = onSurf ? prevBase + eyeAlong * rawSlope * (back ? -1 : 1) : null;
    const qy = Math.max(eye.y, ay + c.clearancePivot);
    const g = groundUnder(eye.x, qy, eye.z, guess);
    // After dropping off a ledge, hover above its deck for a while, then come in past the face.
    const drawIn = g !== null && !!opts.groundAt && g > prevBase + c.ledgeHover;
    const floorY = eye.y;
    if (opts.groundAt) {
      let need = g === null ? 0 : Math.max(0, g + c.groundClearance - eye.y);
      if (!back && !cut && dt > 0) {
        const t = c.groundProbeAhead;
        const pg = groundUnder(eye.x + finite(k.vel.x) * t, qy + c.groundClearance, eye.z + finite(k.vel.z) * t, null);
        if (pg !== null) need = Math.max(need, clamp(pg + c.groundClearance - eye.y - (flyW < 0.5 ? vFeed * t : 0), 0, need + 3));
      }
      lift = cut ? need : ease(lift, need, need > lift ? c.groundLiftTime : c.groundDropTime, dt);
      // Guarantee that the eye never goes under the surface.
      if (g !== null) lift = Math.max(lift, g + c.groundClearance * 0.6 - eye.y, 0);
    } else {
      // Estimated plane under the rig; eases out on take-off instead of dropping.
      lift = g === null ? (cut ? 0 : ease(lift, 0, c.groundDropTime, dt)) : smoothMax(eye.y, g + c.groundClearance, 0.5) - eye.y;
    }
    if (lift > 0) {
      const before = elevation(eye, focus);
      eye.y += lift;
      aim.y += lift;
      followFocus(before, 0.6);
    }

    // Keep some air between the eye and walls alongside, so the near plane never grazes them.
    if (opts.keepOut && c.wallKeepOut > 0) {
      const w = opts.keepOut(eye, c.wallKeepOut);
      const gx = finite(w?.x ?? 0);
      const gz = finite(w?.z ?? 0);
      if (cut) {
        pushX.set(gx);
        pushZ.set(gz);
      } else {
        const lag = settle(Math.hypot(gx, gz) > Math.hypot(pushX.x, pushZ.x) ? c.wallKeepOutTime : c.wallKeepOutTime * 2);
        pushX.step(gx, lag, dt);
        pushZ.step(gz, lag, dt);
      }
      eye.x += pushX.x;
      eye.z += pushZ.x;
      // Swing part of the view with it to keep the kart framed.
      aim.x += pushX.x * 0.5;
      aim.z += pushZ.x * 0.5;
    }

    // ---- obstacle clearance on tall walls
    if (opts.clearance) {
      let free = clamp(finite(opts.clearance(pivot, eye), 1), 0, 1);
      if (drawIn) {
        set(low, eye.x, floorY, eye.z);
        free = Math.min(free, clamp(finite(opts.clearance(pivot, low), 1), 0, 1));
      }
      const dx = eye.x - pivot.x;
      const dy = eye.y - pivot.y;
      const dz = eye.z - pivot.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      const allowed = free >= 1 ? len : Math.max(Math.min(len, c.clearanceMinDist), free * len - c.clearanceMargin);
      const want = len - allowed;
      if (cut || (c.clearanceInTime <= 0 && want > retract.x)) retract.set(want);
      else retract.step(want, settle(want <= retract.x ? c.clearanceOutTime : drawIn ? c.clearanceInTime * 2 : c.clearanceInTime), dt);
      if (retract.x > 1e-4) {
        const f = clamp(1 - retract.x / len, 0, 1);
        const before = elevation(eye, focus);
        set(eye, pivot.x + dx * f, pivot.y + dy * f, pivot.z + dz * f);
        followFocus(before, 0.8);
      }
    }

    if (!back) {
      // The dip moves the whole rig. Shake orbits a distant point so the road ahead stays steady.
      eye.y += shake.dip;
      aim.y += shake.dip;
      const tx = aim.x - eye.x;
      const ty = aim.y - eye.y;
      const tz = aim.z - eye.z;
      const tl = Math.hypot(tx, ty, tz) || 1;
      const far = 1 - tl / Math.max(tl, c.shakePivot);
      const es = shake.side;
      const as = es * far + shake.rotYaw * tl;
      eye.x += lx * es;
      eye.z += lz * es;
      eye.y += shake.vert;
      set(aim, aim.x + lx * as, aim.y + shake.vert * far + shake.rotPitch * tl, aim.z + lz * as);
    }

    copy(pose.pos, eye);
    copy(pose.target, aim);
    const r = back ? 0 : roll.x;
    if (Math.abs(r) > 1e-5) set(pose.up, lx * Math.sin(r), Math.cos(r), lz * Math.sin(r));
    else set(pose.up, 0, 1, 0);
    pose.fovDeg = fov;
    pose.speedFx = back ? 0 : clamp(fx.x, 0, 1) * blurScale();
    pose.cut = cut;
  };

  const valid = (k: KartState) => okVec(k.pos) && Number.isFinite(k.heading);

  const cutTo = (k: KartState, back: boolean, keepPhase = false) => {
    snap(k, keepPhase);
    compose(k, 0, back);
    return pose;
  };

  const reset = (k: KartState): CameraPose => {
    early = [];
    if (!valid(k)) return pose;
    wasBack = false;
    return cutTo(k, false);
  };

  /** Cut to the wide recovery shot, turning around the kart if a wall crowds the view from behind. */
  const wideShot = (k: KartState) => {
    cutTo(k, false, true);
    if (!opts.clearance || retract.x < 1) return;
    const c = tuning.camera;
    const reach = c.distance + c.recoverDistance;
    let best = yaw.x;
    let room = -1;
    // Once placed the view must end up behind the kart, so only small turns are allowed there.
    for (const deg of rec === 'placed' ? PLACED_TURNS : HOLD_TURNS) {
      const a = k.heading + deg * DEG;
      set(low, pivot.x + Math.sin(a) * reach, pivot.y + c.height - c.clearancePivot, pivot.z + Math.cos(a) * reach);
      const f = clamp(finite(opts.clearance(pivot, low), 1), 0, 1);
      if (f > room + 0.1) {
        room = f;
        best = a;
      }
      if (f >= 0.95) break;
    }
    if (best === yaw.x) return;
    cutTo(k, false, true);
    headingGoal = best;
    yaw.set(best);
    compose(k, 0, false);
  };

  const mix = (dt: number) => {
    if (blendT === Infinity) return pose;
    blendT += dt;
    const u = blendT / Math.max(0.01, tuning.camera.recoverEaseTime);
    if (u >= 1) {
      blendT = Infinity;
      return pose;
    }
    const e = u * u * (3 - 2 * u);
    for (const key of ['pos', 'target', 'up'] as const) {
      const a = from[key];
      const b = pose[key];
      set(b, lerp(a.x, b.x, e), lerp(a.y, b.y, e), lerp(a.z, b.z, e));
    }
    pose.cut = false;
    return pose;
  };

  const update = (k: KartState, dtIn: number, lookBack = false): CameraPose => {
    const c = tuning.camera;
    if (!valid(k)) {
      pose.cut = false;
      return pose;
    }
    if (!ready || k.id !== kartId) {
      const pending = ready ? [] : early;
      early = [];
      wasBack = lookBack;
      cutTo(k, lookBack);
      for (const e of pending) handleEvent(e);
      return pose;
    }
    const rawDt = Math.max(0, finite(dtIn));
    const dt = Math.min(rawDt, MAX_DT);
    const jumped = Math.hypot(k.pos.x - prev.x, k.pos.y - prev.y, k.pos.z - prev.z);
    const teleport = jumped > Math.max(c.teleportDistance, Math.abs(finite(k.speed)) * rawDt * 1.5);
    cut = lookBack !== wasBack;
    wasBack = lookBack;

    // ---- recovery
    if (rec === 'none' && k.mode === 'recover') {
      recGhost = k.ghostTime > 0;
      if (!recoveryMoved(k)) {
        // Go straight to the wide shot: the kart stops dead and the carrier arrives overhead.
        rec = 'hold';
        wideShot(k);
        return pose;
      }
      rec = 'hold';
    }
    if (rec === 'hold') {
      recTimer += dt;
      const moved = recoveryMoved(k);
      const midway = moved && k.mode === 'recover' && Math.hypot(k.pos.x - k.recoverTo.x, k.pos.z - k.recoverTo.z) > 0.05;
      if ((moved && !midway) || recTimer > c.recoverHoldMax) {
        rec = k.mode === 'recover' ? 'placed' : 'none';
        const to = k.recoverTo;
        const src = k.recoverFrom;
        const near = Math.hypot(to.x - src.x, to.y - src.y, to.z - src.z) <= c.recoverEaseDist;
        const turn = Math.abs(wrapAngle(k.heading - prevHeading));
        copy(from.pos, pose.pos);
        copy(from.target, pose.target);
        copy(from.up, pose.up);
        if (lookBack) return cutTo(k, true, true);
        if (rec === 'placed') wideShot(k);
        else cutTo(k, false, true);
        if (!near || turn > c.recoverEaseTurnDeg * DEG || !(c.recoverEaseTime > 0)) return pose;
        if (opts.clearance && finite(opts.clearance(from.pos, pose.pos), 1) < 1) return pose;
        blendT = 0;
        return mix(0);
      }
      pose.cut = false;
      copy(prev, k.pos);
      return pose;
    }
    if (rec === 'placed' && k.mode !== 'recover') rec = 'none';

    // With no time passing, any movement is a placement by game code.
    if (teleport || (dt === 0 && (jumped > 1e-3 || Math.abs(wrapAngle(k.heading - prevHeading)) > 0.05))) return cutTo(k, lookBack);
    if (dt > 0) {
      simulate(k, dt);
      copy(prev, k.pos);
    }
    if (lookBack) blendT = Infinity;
    compose(k, dt, lookBack);
    return mix(dt);
  };

  return {
    pose,
    onEvent(e) {
      if (!ready) {
        if (early.length < 32) early.push(e);
        return;
      }
      if (rec !== 'hold') handleEvent(e);
    },
    shake(amount) {
      if (ready && rec !== 'hold') shake.kick(clamp(finite(amount), 0, 1));
    },
    update,
    reset,
  };
}

function leashYaw(s: Spring, goal: number, rate: number, lim: number, dt: number): void {
  const e = s.x - goal;
  const soft = lim * 0.7;
  const over = Math.abs(e) - soft;
  if (over <= 0) return;
  const keep = Math.exp(-(4 + (40 * over) / lim) * dt);
  const sg = Math.sign(e);
  s.x = goal + sg * Math.min(lim * 1.5, soft + over * keep);
  const rel = s.v - rate;
  if (rel * sg > 0) s.v = rate + rel * keep;
}

function absorb(s: Spring, v: number, lim: number, dt: number): void {
  s.trackWith(0, 0, -v, Math.max(0.02, tuning.camera.knockGiveTime), dt);
  if (Math.abs(s.x) > lim) s.set(Math.sign(s.x) * lim, 0);
}

function tether(s: Spring, goal: number, rate: number, lo: number, hi: number, dt: number): void {
  const e = s.x - goal;
  const over = e > hi ? e - hi : e < -lo ? e + lo : 0;
  if (over === 0) return;
  const keep = Math.exp(-12 * dt);
  s.x = goal + (e - over) + over * keep;
  const rel = s.v - rate;
  if (rel * over > 0) s.v = rate + rel * keep;
}

/** Compresses yaw speed past `cap` unless that would leave the view far behind. */
function capYaw(s: Spring, from: number, goal: number, cap: number, lim: number, dt: number): void {
  const d = s.x - from;
  const rate = Math.abs(d) / dt;
  if (rate <= cap) return;
  const limit = (cap + (rate - cap) * 0.3) * (1 + 2 * smoothstep(lim, lim * 1.6, Math.abs(goal - s.x)));
  if (rate <= limit) return;
  const sg = Math.sign(d);
  s.set(from + sg * limit * dt, sg * limit);
}
