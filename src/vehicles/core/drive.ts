import { clamp, damp } from '../../core/math';
import { tuning } from '../../sim/kart/tuning';
import type { KartState, MoveMode } from '../../sim/types';
import { FIT } from './fit';
import type { ImpactMotion } from './impact';
import type { DriveState, RacerEmote } from './types';

/** Raw intent fed to a Drive each frame. */
export interface DriveInput {
  speed: number; topSpeed: number; steer: number; yawRate: number; throttle: number; brake: number;
  mode: MoveMode; airborne: boolean;
  drifting: boolean; driftDir: number; driftLevel: number; slip: number;
  boosting: boolean; hit: boolean; waiting: boolean; night: number; look: number;
  /** Optional extras from the controller: body offsets in metres and radians. */
  bob?: number; tilt?: number; bank?: number;
  /** Whole-vehicle attitude from glide, rail and wall moves: radians, + nose up and + top leans left. */
  movePitch?: number; moveRoll?: number;
  /** +1 when riding a wall on the left, -1 on the right. */
  wallSide?: number;
}

export const neutralInput = (): DriveInput => ({
  speed: 0, topSpeed: 28, steer: 0, yawRate: 0, throttle: 0, brake: 0, mode: 'ground', airborne: false,
  drifting: false, driftDir: 0, driftLevel: 0, slip: 0, boosting: false, hit: false, waiting: false, night: 0, look: 0,
});

export function neutralState(seed = 0): DriveState {
  return {
    seed, focus: true, time: 0, speed: 0, speed01: 0, accel: 0, steer: 0, wheelTurn: 0, lean: 0, wheelSpin: 0,
    throttle: 0, brake: 0, mode: 'ground', airborne: false, air: 0, glide: 0, water: 0, rail: 0, drift: 0, boost: 0,
    driftDir: 0, driftLevel: 0, heave: 0, pitch: 0, roll: 0, impact: 0, hit: 0, emote: 'none', emoteTime: 0,
    idle: 1, night: 0, waiting: false, look: 0, kart: null,
  };
}

export const HIT_KINDS = new Set(['spinout', 'tumble', 'squashed', 'stunned', 'launch', 'noControl']);

export function inputFromKart(k: KartState, out: DriveInput, topSpeed = 28): DriveInput {
  out.speed = k.speed; out.topSpeed = topSpeed; out.steer = k.steer; out.yawRate = k.yawRate;
  out.throttle = k.prevInput.throttle; out.brake = k.prevInput.brake;
  out.mode = k.mode; out.airborne = k.airborne || k.mode === 'air' || k.mode === 'glide';
  out.drifting = k.drift.active; out.driftDir = k.drift.dir; out.driftLevel = k.drift.level; out.slip = k.drift.angle;
  out.boosting = k.boost.time > 0;
  out.hit = k.effects.some((e) => HIT_KINDS.has(e.kind));
  out.waiting = !k.mods.canDrive;
  const x = k.ext.handling?.ext;
  out.bob = x?.waterBob ?? 0; out.tilt = x?.waterPitch ?? 0; out.bank = x?.waterRoll ?? 0;
  out.movePitch = x?.bodyPitch ?? 0; out.moveRoll = x?.bodyRoll ?? 0; out.wallSide = x?.wallSide ?? 0;
  if (k.ext.handling?.mode === 'knocked') out.hit = true;
  if (k.boost.source === 'coins') out.boosting = false;
  return out;
}

class Spring {
  x = 0; v = 0;
  constructor(private k: number, private c: number) {}
  step(target: number, dt: number) {
    const n = dt > 1 / 50 ? Math.ceil(dt * 60) : 1, h = dt / n;
    for (let i = 0; i < n; i++) { this.v += ((target - this.x) * this.k - this.v * this.c) * h; this.x += this.v * h; }
    return this.x;
  }
}

const PRIORITY: Record<RacerEmote, number> = { none: 0, boost: 1, throw: 2, throwBack: 2, trick: 3, cheer: 3, select: 3, hit: 5, win: 6, lose: 6 };
const DURATION: Record<RacerEmote, number> = { none: 0, boost: 0.8, throw: 0.6, throwBack: 0.6, trick: 0.9, cheer: 1.6, select: 2.2, hit: 1.2, win: 1e9, lose: 1e9 };

/** Turns raw intent into smoothed DriveState plus whole-body reaction motion. */
export class Drive {
  readonly s: DriveState;
  readonly input = neutralInput();
  /** Whole-vehicle offsets applied by the vehicle root. */
  yaw = 0; lift = 0; flip = 0; spin = 0;
  /** Move attitude and the sideways shift (+ right) that puts the wheels on a ridden wall. */
  movePitch = 0; moveRoll = 0; shift = 0;
  private emoteLeft = 0;
  private heave = new Spring(180, 16);
  private pitch = new Spring(110, 9);
  private roll = new Spring(100, 9);
  private prevSpeed = 0;
  private trickT = -1; private trickDir = 1;
  private hitT = -1; private hitDur = 1; private hitKind = '';
  wheelRadius = FIT.wheelRadius;
  /** Directional reactions, attached in races. */
  impact: ImpactMotion | null = null;

  constructor(seed = 0) { this.s = neutralState(seed); }

  trigger(e: RacerEmote, duration = DURATION[e]) {
    if (e !== 'none' && this.emoteLeft > 0 && PRIORITY[e] < PRIORITY[this.s.emote]) return;
    this.s.emote = e; this.s.emoteTime = 0; this.emoteLeft = e === 'none' ? 0 : duration;
  }
  land(impact: number) {
    const a = clamp(impact / 14, 0.15, 1);
    this.s.impact = Math.max(this.s.impact, a);
    this.heave.v -= 0.6 + a * 1.4;
    this.pitch.v -= 0.8 * a;
  }
  hop() { this.heave.v += 1.0; this.pitch.v += 1.0; }
  kick() { this.pitch.v += 0.9; }
  jolt(a: number) { this.roll.v += a; this.heave.v += Math.abs(a) * 0.2; }
  trick(dir = 1) { if (this.trickT < 0) { this.trickT = 0; this.trickDir = dir || 1; } this.trigger('trick'); }
  react(kind: string, duration = 1.1) {
    this.trigger('hit', Math.max(0.8, duration));
    if (kind === 'bump') { this.roll.v += 2; return; }
    this.hitT = 0; this.hitDur = clamp(duration, 0.6, 2.4); this.hitKind = kind;
  }

  step(dt: number, i: DriveInput = this.input) {
    const s = this.s;
    if (dt <= 0) return;
    dt = Math.min(dt, 0.1);
    s.time += dt;
    s.accel = damp(s.accel, clamp((i.speed - this.prevSpeed) / dt, -40, 40), 8, dt);
    this.prevSpeed = i.speed;
    s.speed = i.speed;
    s.speed01 = damp(s.speed01, Math.abs(i.speed) / Math.max(1, i.topSpeed), 10, dt);
    s.steer = damp(s.steer, clamp(i.steer, -1, 1), 16, dt);
    s.wheelTurn = s.steer * FIT.wheelMaxTurn;
    const turn = clamp(i.steer * 0.6 + i.yawRate * 0.6 + (i.drifting ? i.driftDir * 0.4 : 0), -1, 1) * clamp(s.speed01 * 2.5, 0, 1);
    s.lean = damp(s.lean, turn, 7, dt);
    s.throttle = i.throttle; s.brake = i.brake;
    s.mode = i.mode; s.airborne = i.airborne; s.night = i.night; s.waiting = i.waiting;
    s.air = damp(s.air, i.airborne ? 1 : 0, 10, dt);
    const gl = FIT.gliderDeployS;
    s.glide = clamp(s.glide + (i.mode === 'glide' ? dt / gl : -dt / (gl * 1.3)), 0, 1);
    s.water = clamp(s.water + (i.mode === 'water' ? dt * 3 : -dt * 3), 0, 1);
    s.rail = damp(s.rail, i.mode === 'rail' ? 1 : 0, 12, dt);
    s.drift = damp(s.drift, i.drifting ? 1 : 0, 10, dt);
    s.boost = damp(s.boost, i.boosting ? 1 : 0, i.boosting ? 14 : 5, dt);
    if (i.drifting) { s.driftDir = i.driftDir; s.driftLevel = i.driftLevel; } else if (s.drift < 0.05) { s.driftDir = 0; s.driftLevel = 0; }
    s.wheelSpin += (i.speed / this.wheelRadius) * dt * (1 - s.water * 0.8);
    s.impact = damp(s.impact, 0, 5, dt);
    s.idle = damp(s.idle, Math.abs(i.speed) < 0.6 ? 1 : 0, 3, dt);
    s.look = damp(s.look, i.look, 5, dt);
    s.hit = damp(s.hit, i.hit || this.hitT >= 0 || this.impact?.active ? 1 : 0, 10, dt);

    s.emoteTime += dt;
    if (this.emoteLeft > 0 && (this.emoteLeft -= dt) <= 0) { s.emote = 'none'; s.emoteTime = 0; }

    const ground = i.airborne ? 0 : 1;
    const buzz = Math.sin(s.time * 31 + s.seed) * 0.0015 * Math.min(1, s.speed01) * ground;
    s.heave = clamp(this.heave.step(i.airborne ? 0.01 : -0.005 * s.speed01, dt), -0.07, 0.06) + buzz;
    s.pitch = clamp(this.pitch.step(clamp(s.accel * 0.004, -0.07, 0.07) * ground, dt), -0.12, 0.12);
    // The chassis rolls outward under cornering load; the driver leans in.
    this.movePitch = i.movePitch ?? 0; this.moveRoll = i.moveRoll ?? 0;
    const side = i.wallSide ?? 0;
    if (side) {
      const gap = tuning.wall.radius + tuning.traversal.wall.gap, t = clamp(Math.abs(this.moveRoll) / 0.6, 0, 1);
      this.shift = -side * Math.max(0, gap - 0.05 - 0.7 * Math.cos(this.moveRoll)) * t * t * (3 - 2 * t);
    } else this.shift = damp(this.shift, 0, 8, dt);
    // Moves that bank the whole kart replace the chassis's own air roll.
    const own = i.mode === 'glide' || i.mode === 'wall' || i.mode === 'rail' ? 0 : s.air;
    s.roll = clamp(this.roll.step(-s.lean * 0.065 * ground + s.lean * 0.2 * own, dt), -0.35, 0.35);
    s.heave += i.bob ?? 0; s.pitch += i.tilt ?? 0; s.roll += i.bank ?? 0;
    this.yaw = damp(this.yaw, i.slip, 14, dt);

    this.lift = 0; this.flip = 0; this.spin = 0;
    if (this.trickT >= 0) {
      this.trickT += dt / 0.55;
      const t = Math.min(1, this.trickT), e = t * t * (3 - 2 * t);
      if (i.drifting || (!i.airborne && t > 0.3) || t >= 1) this.trickT = -1;
      else { this.flip = e * Math.PI * 2 * this.trickDir; this.lift = Math.sin(t * Math.PI) * 0.25; }
    }
    if (this.hitT >= 0) {
      this.hitT += dt / this.hitDur;
      const t = Math.min(1, this.hitT), e = 1 - (1 - t) * (1 - t);
      if (this.hitKind === 'tumble' || this.hitKind === 'launch') {
        const up = Math.min(1, t / 0.6);
        this.lift = Math.sin(up * Math.PI) * 1.1;
        this.spin = e * Math.PI * 2;
        this.flip = this.hitKind === 'tumble' ? (up * up * (3 - 2 * up)) * Math.PI * 2 : 0;
      } else {
        this.spin = e * Math.PI * (this.hitDur > 1.4 ? 4 : 2);
        this.lift = Math.sin(Math.min(1, t / 0.35) * Math.PI) * 0.2;
      }
      if (t >= 1) { this.hitT = -1; this.spin = this.flip = this.lift = 0; }
    }
    if (this.impact) { this.impact.step(dt, i, this); if (this.impact.active) this.trickT = -1; }
  }
}
