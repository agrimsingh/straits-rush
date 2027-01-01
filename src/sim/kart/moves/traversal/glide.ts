import { DEG, approach, clamp, damp, emit, syncVel, type StepCtx } from '../../kart';
import type { Tuning } from '../../tuning';
import { wrapAngle, type KartInput, type KartState } from '../../types';
import { FLIGHT, GROUND_UP, K, beginRide, classTop, clearRide, cruise, drop, gbuf, get, markFall, pressed, setPose, updateSteer, wbuf } from './state';

/** Called after each core step: arm on a glide pad and open once airborne. */
export function armGlide(k: KartState, ctx: StepCtx): void {
  const gl = ctx.t.traversal.glide;
  const e = k.ext;
  if (k.mode === 'ground') {
    if (k.surface === 'glidePad') e[K.glideArm] = gl.armGrace;
    else if (e[K.glideArm] !== undefined) {
      const left = e[K.glideArm] - ctx.dt;
      if (left <= 0) drop(k, [K.glideArm, K.glideLaunch]);
      else e[K.glideArm] = left;
    }
    if (e[K.glideArm] !== undefined) e[K.glideLaunch] = k.rampLaunch;
    return;
  }
  if (k.mode !== 'air') return;
  if (e[K.glideArm] === undefined) return;
  if (k.speed < gl.minSpeedFrac * classTop(k, ctx)) return;
  // Wait over low ground so a kerb-sized step does not flicker the glider open.
  if (k.groundDist < gl.minClearance && k.vel.y <= 0) {
    if (k.airTime > gl.armGrace) drop(k, [K.glideArm, K.glideLaunch]);
    return;
  }
  openGlide(k, ctx);
}

/** Launch speed on the standard-class scale, so every class climbs along the same path. */
function standardLaunch(k: KartState, ctx: StepCtx): number {
  const t = ctx.t;
  const sc = k.speedScale;
  const launch = k.ext[K.glideLaunch] ?? -1;
  const raw = k.vel.y;
  if (get(k, K.flight) === FLIGHT.jump) return raw * 0.5;
  const fromRamp = (launch >= 0 || k.trickWindow > 0 || k.trickActive) && k.speed >= t.air.minLaunchSpeed;
  if (!fromRamp) return raw / sc;
  // Use the authored value directly; this holds whatever class compensation the core applies.
  if (launch > 0) return launch + (k.trickActive ? t.trick.hopBoost : 0);
  // Ballistic lip, or a launch applied after the core step: undo the core's compensation.
  const ls = Math.max(0.1, k.cls.launchScale);
  if (launch < 0) return (raw * sc) / ls;
  return raw > 0 ? (raw / ls) * sc * sc : raw / sc;
}

function openGlide(k: KartState, ctx: StepCtx): void {
  const gl = ctx.t.traversal.glide;
  const vy = clamp(standardLaunch(k, ctx), gl.minLaunch, gl.maxLaunch);
  beginRide(k, ctx);
  k.mode = 'glide';
  k.vel.y = vy * k.speedScale;
  k.ext[K.glideRise] = vy > ctx.t.air.gravity * gl.climbGravityScale * ctx.dt ? 1 : 0;
  k.speed = Math.max(k.speed, gl.entryFloor * classTop(k, ctx));
  emit(k, ctx.events, 'glideStart', k.speed);
}

function stopAirTrick(k: KartState): void {
  k.trickActive = false;
  k.trickPhase = 0;
  k.trickTime = 0;
  delete k.ext[K.glideAirTrick];
}

function endGlide(k: KartState, ctx: StepCtx, why: number): void {
  emit(k, ctx.events, 'glideEnd', get(k, K.rideTime), why);
  if (get(k, K.glideAirTrick)) stopAirTrick(k);
  clearRide(k);
  k.mode = 'air';
  k.driftIntent = 0;
  markFall(k);
}

type GlideTuning = Tuning['traversal']['glide'];
const sinkFactor = (p: number, gl: GlideTuning) => 1 + (p > 0 ? (gl.diveSink - 1) * p : (1 - gl.climbSink) * p);

function trick(k: KartState, input: KartInput, ctx: StepCtx): void {
  const gl = ctx.t.traversal.glide;
  const e = k.ext;
  const dir = Math.abs(input.steer) > 0.4 ? (input.steer > 0 ? 1 : -1) : 0;
  if (k.trickWindow <= 0 || k.trickActive) {
    // Mid-air tricks only reposition. A ramp trick already earned is kept for landing.
    if (dir === 0 || get(k, K.glideShiftCool) > 0) return;
    if (!k.trickActive) e[K.glideAirTrick] = 1;
    e[K.glideShift] = dir * gl.shift;
    e[K.glideShiftT] = 0;
    e[K.glideShiftCool] = gl.shiftCooldown;
  }
  k.trickActive = true;
  k.trickWindow = 0;
  k.trickTime = 0;
  k.trickDir = dir;
  emit(k, ctx.events, 'trick', k.trickDir);
}

/** Glide ticks run in class-scaled time so every speed class flies the same path. */
export function stepGlide(k: KartState, input: KartInput, ctx: StepCtx): boolean {
  const { t, world, dt } = ctx;
  const gl = t.traversal.glide;
  const sc = Math.max(0.1, k.speedScale);
  const sdt = dt * sc;
  const e = k.ext;
  e[K.rideTime] = get(k, K.rideTime) + sdt;
  e[K.glideDeploy] = approach(get(k, K.glideDeploy), 1, dt / Math.max(0.01, gl.deployTime));

  if (pressed(k, input.drift)) trick(k, input, ctx);
  if (k.trickWindow > 0) k.trickWindow = Math.max(0, k.trickWindow - dt);
  if (e[K.glideShiftCool]) e[K.glideShiftCool] = Math.max(0, e[K.glideShiftCool] - dt);
  if (k.trickActive) {
    k.trickTime += dt;
    const ph = k.trickTime / t.trick.animDuration;
    k.trickPhase = ph < 1 ? ph : 0;
    if (ph >= 1 && e[K.glideAirTrick]) stopAirTrick(k);
  }

  updateSteer(k, input.steer, ctx);
  const follow = (v: number, to: number, on: number, off: number) => {
    const n = damp(v, to, Math.abs(to) > Math.abs(v) && to * v >= 0 ? on : off, sdt);
    return Math.abs(n - to) < 1e-3 ? to : n;
  };
  const p = (e[K.glidePitch] = follow(get(k, K.glidePitch), clamp(input.pitch, -1, 1), gl.pitchEngage, gl.pitchLevel));
  const b = (e[K.glideBank] = follow(get(k, K.glideBank), clamp(input.steer, -1, 1), gl.bankEngage, gl.bankLevel));

  const nominal = t.speed.topSpeed * gl.speedFactor * (1 + gl.tradeoff * p);
  cruise(k, nominal * sc, gl.accel, ctx, sc);

  k.yawRate = b * gl.yawRateDeg * DEG * k.cls.yawScale;
  k.heading = wrapAngle(k.heading + k.yawRate * dt);

  // Vertical speeds are quoted at nominal pace and follow actual speed, so the path shape holds.
  const pace = k.speed / Math.max(0.1, nominal);
  let vy = k.vel.y;
  const target = -gl.sink * sinkFactor(p, gl) * pace;
  if (e[K.glideRise]) {
    vy -= t.air.gravity * gl.climbGravityScale * sc * sc * dt;
    if (vy <= target) {
      vy = target;
      e[K.glideRise] = 0;
    }
  } else vy = damp(vy, target, gl.flareResponse, sdt);

  // Sideways shift from a mid-air trick, taken out of forward travel to cap diagonal speed.
  let side = 0;
  if (e[K.glideShift]) {
    const T = Math.max(0.05, gl.shiftTime) / sc;
    const a = get(k, K.glideShiftT) / T;
    const c = Math.min(1, a + dt / T);
    const ease = (u: number) => u * u * (3 - 2 * u);
    side = e[K.glideShift] * (ease(c) - ease(a));
    e[K.glideShiftT] = c * T;
    if (c >= 1) drop(k, [K.glideShift, K.glideShiftT]);
  }
  const step = k.speed * dt;
  const fwd = Math.sqrt(Math.max(0.36 * step * step, step * step - side * side));
  const lx = -Math.cos(k.heading);
  const lz = Math.sin(k.heading);
  const nx = k.pos.x - Math.sin(k.heading) * fwd + lx * side + k.knock.x * dt;
  const nz = k.pos.z - Math.cos(k.heading) * fwd + lz * side + k.knock.z * dt;
  let ny = k.pos.y + vy * dt;

  const g = world.ground(nx, k.pos.y, nz, GROUND_UP, gbuf);
  const touching = get(k, K.glideTouch) > 0;
  if (g && ny <= g.y + (touching ? t.air.snapDown : 0)) {
    // Skim briefly, in case the ground falls away again, before closing.
    const touch = get(k, K.glideTouch) + dt;
    if (touch >= gl.exitGrace) {
      // Close through the core landing so tricks and buffered drifts behave as usual.
      k.pos.y = Math.max(k.pos.y, g.y);
      k.vel.y = (g.y - 0.02 - k.pos.y) / dt;
      endGlide(k, ctx, 0);
      return false;
    }
    e[K.glideTouch] = touch;
    ny = g.y;
    vy = 0;
  } else if (touching) delete e[K.glideTouch];

  // Walls: a solid impact folds the glider and hands the hit to the core.
  const n = world.walls(nx, ny, nz, t.wall.radius, wbuf);
  let px = nx;
  let pz = nz;
  if (n > 0) {
    let h = wbuf[0];
    for (let i = 1; i < n; i++) if (wbuf[i].depth > h.depth) h = wbuf[i];
    const into = Math.sin(k.heading) * h.nx + Math.cos(k.heading) * h.nz;
    if (into * k.speed > gl.wallEndSpeed && into > Math.sin(gl.wallEndAngleDeg * DEG)) {
      k.vel.y = vy;
      endGlide(k, ctx, 1);
      return false;
    }
    px += h.nx * (h.depth + 1e-3);
    pz += h.nz * (h.depth + 1e-3);
    if (into > 0) {
      const s = lx * h.nx + lz * h.nz;
      k.heading = wrapAngle(k.heading + Math.sign(s) * Math.min(Math.asin(clamp(into, 0, 1)), 3 * dt));
    }
  }

  k.pos.x = px;
  k.pos.z = pz;
  k.pos.y = ny;
  const kd = Math.exp(-t.bump.decay * dt);
  k.knock.x *= kd;
  k.knock.z *= kd;
  syncVel(k, vy);
  k.airTime += dt;
  k.groundDist = g ? Math.max(0, ny - g.y) : 1e4;

  const path = Math.atan2(vy, Math.max(1, k.speed));
  const neutral = -Math.atan(gl.sink / (t.speed.topSpeed * gl.speedFactor));
  const lim = gl.pitchDeg * DEG;
  setPose(k, clamp((path - neutral) * 1.6, -lim, lim) - p * lim * 0.4, b * gl.bankDeg * DEG, ctx);
  return true;
}

/** Steady horizontal distance for a drop while holding `pitch` (as in KartInput). Excludes the launch climb. */
export function glideDistance(height: number, pitch: number, t: Tuning): number {
  const gl = t.traversal.glide;
  const p = clamp(pitch, -1, 1);
  return (height * t.speed.topSpeed * gl.speedFactor * (1 + gl.tradeoff * p)) / Math.max(0.01, gl.sink * sinkFactor(p, gl));
}
