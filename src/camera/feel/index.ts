// Optional aggressive layer over the chase camera. It offsets a copy of the base pose and never touches the sim.
import { tuning } from '../../sim/kart/tuning';
import type { KartEvent, KartState, Vec3 } from '../../sim/kart/types';
import { Spring, clamp, ease, finite, smoothstep, softLimit } from '../spring';
import type { CameraPose, ChaseCamera, ChaseCameraOptions } from '../types';

export { feelEnabled } from './flag';

export type ImpactKind = 'none' | 'wall' | 'bump' | 'hit';

/**
 * Per-frame signals for effects and HUD. Every value already carries the comfort settings,
 * so a consumer can use them as they are. Screen directions: +x right, +y up.
 */
export interface FeelFx {
  /** 0..1 speed above the vibration threshold. */
  speed: number;
  /** 0..1 strength of the vibration and road texture now applied. */
  vibration: number;
  /** 0..1 pulse that fires when a boost starts. */
  surge: number;
  /** -1..1 drift swing, + = drifting left. */
  drift: number;
  /** 0..1 decaying strength of the latest impact. */
  impact: number;
  /** Screen direction the impact came from, each -1..1. */
  impactX: number;
  impactY: number;
  impactKind: ImpactKind;
  /** Counts impacts, so a consumer can spot a new one. */
  impactCount: number;
  /** 0..1 envelope after a heavy crash. A signal for effects only; the camera does not move with it. */
  crash: number;
}

/** Settings read from the interface. */
export interface FeelSettings {
  reducedMotion?: boolean;
  motionBlur?: boolean;
}

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const FOCUS = 0.7;
const v3 = (): Vec3 => ({ x: 0, y: 0, z: 0 });
const put = (o: Vec3, x: number, y: number, z: number) => {
  o.x = x;
  o.y = y;
  o.z = z;
  return o;
};
const unit = (v: number) => clamp(finite(v, 1), 0, 1);

function hash(i: number, seed: number): number {
  let h = Math.imul(i ^ Math.imul(seed, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return ((h >>> 0) / 0xffffffff) * 2 - 1;
}
function noise(t: number, seed: number): number {
  const i = Math.floor(t);
  const f = t - i;
  const a = hash(i, seed);
  return a + (hash(i + 1, seed) - a) * f * f * (3 - 2 * f);
}

/** Lag then catch-up: rises to 1 at `peak` and settles back to 0 by `end`. */
export function surgeCurve(t: number, peak: number, end: number): number {
  if (t <= 0 || t >= end) return 0;
  if (t < peak) {
    const u = 1 - t / peak;
    return 1 - u * u * u;
  }
  return 0.5 + 0.5 * Math.cos((Math.PI * (t - peak)) / (end - peak));
}

/** Damped rebound that peaks at 1. */
export function joltCurve(t: number, hz: number, zeta: number): number {
  if (t <= 0 || t > 1.2) return 0;
  const z = clamp(zeta, 0.1, 0.9);
  const w = TAU * Math.max(0.5, hz);
  const wd = w * Math.sqrt(1 - z * z);
  const tp = Math.acos(z) / wd;
  const top = Math.exp(-z * w * tp) * Math.sin(wd * tp);
  return ((Math.exp(-z * w * t) * Math.sin(wd * t)) / top) * (1 - smoothstep(0.8, 1.2, t));
}

export function crashCurve(t: number, rise: number, hold: number, end: number): number {
  if (t <= 0 || t >= end) return 0;
  return smoothstep(0, rise, t) * (1 - smoothstep(rise + hold, end, t));
}

function roughness(surface: string, k: KartState): number {
  const f = tuning.feelCam;
  if (k.onWater || surface === 'water') return f.textureWater;
  if (k.onOffroad) return f.textureOffroad;
  switch (surface) {
    case 'kerb':
    case 'pavement':
    case 'wood':
    case 'metal':
      return f.textureRough;
    case 'grass':
    case 'dirt':
    case 'sand':
      return f.textureOffroad;
    default:
      return f.textureRoad;
  }
}

interface Pending {
  kind: ImpactKind;
  strength: number;
  heavy: boolean;
  /** World direction the kart was pushed; zero when unknown. */
  px: number;
  pz: number;
}

export class FeelCamera implements ChaseCamera {
  readonly pose: CameraPose = { pos: v3(), target: v3(), up: { x: 0, y: 1, z: 0 }, fovDeg: 60, speedFx: 0, cut: false };
  readonly fx: FeelFx = { speed: 0, vibration: 0, surge: 0, drift: 0, impact: 0, impactX: 0, impactY: 0, impactKind: 'none', impactCount: 0, crash: 0 };
  /** Surface under the kart when the host knows more than the kart state. */
  surface = '';
  settings: FeelSettings | undefined;
  /** Set when the host reports impacts itself through `impact`. */
  hostImpacts = false;
  /** True while a scripted transfer carries the kart. */
  carried = false;

  private id = -1;
  private clock = 0;
  private odo = 0;
  private readonly stance = new Spring();
  private readonly drift = new Spring();
  private free = 1;
  private vibe = 0;
  private tex = 0;
  private fxAdd = 0;
  private surgeT = Infinity;
  private surgeAmp = 0;
  private surgeCarry = 0;
  private surgeNow = 0;
  private joltT = Infinity;
  private joltAmp = 0;
  private joltSide = 0;
  private joltFwd = 0;
  /** What was left of an interrupted jolt, faded out so a second hit does not pop. */
  private readonly rest = { amp: 0, side: 0, fwd: 0 };
  private surgeFade = 1;
  private sinceRide = Infinity;
  private crashT = Infinity;
  private guard = 1;
  private readonly queue: Pending[] = [];
  private readonly pivot = v3();
  private readonly eye = v3();

  constructor(
    readonly base: ChaseCamera,
    private readonly opts: ChaseCameraOptions = {},
  ) {}

  private get calm() {
    return !!tuning.camera.reducedMotion || !!this.settings?.reducedMotion;
  }
  private kick() {
    return unit(tuning.camera.fovKickScale) * (this.calm ? unit(tuning.camera.reducedMotionKick) : 1);
  }
  private shakeAmt() {
    return this.calm ? 0 : unit(tuning.camera.shakeScale);
  }
  private rollAmt() {
    return this.calm ? 0 : unit(tuning.camera.rollScale);
  }
  private blurAmt() {
    return this.calm || this.settings?.motionBlur === false ? 0 : unit(tuning.camera.blurScale);
  }

  private clear() {
    this.drift.set(0);
    this.free = 1;
    this.surgeFade = 1;
    this.sinceRide = Infinity;
    this.rest.amp = this.rest.side = this.rest.fwd = 0;
    this.vibe = this.tex = this.fxAdd = this.surgeCarry = this.surgeNow = this.surgeAmp = this.joltAmp = 0;
    this.surgeT = this.joltT = this.crashT = Infinity;
    this.guard = 1;
    this.queue.length = 0;
    const x = this.fx;
    x.speed = x.vibration = x.surge = x.drift = x.impact = x.impactX = x.impactY = x.crash = 0;
    x.impactKind = 'none';
  }

  private stanceGoal(k: KartState) {
    if (k.mode === 'recover') return 0;
    return this.carried || k.mode === 'glide' || k.mode === 'rail' || k.mode === 'wall' ? tuning.feelCam.stanceSpecial : 1;
  }

  onEvent(e: KartEvent): void {
    this.base.onEvent(e);
    if (e.kart !== this.id || (this.hostImpacts && e.type !== 'boostStart')) return;
    const f = tuning.feelCam;
    switch (e.type) {
      case 'boostStart': {
        if (e.source === 'coin' || e.source === 'rail') return;
        // Full strength is kept for items, pads and the higher drift tiers.
        this.startSurge(e.level > 0 ? (f.surgeTier[e.level - 1] ?? 1) : e.source === 'item' || e.source === 'pad' ? 1 : f.surgeMinor);
        return;
      }
      case 'launch':
        this.launch(e.value);
        return;
      case 'wall':
        this.impact('wall', e.value);
        return;
      case 'bump':
        this.impact('bump', e.value);
        return;
      case 'knocked':
        this.impact('hit', 1);
        return;
      default:
        return;
    }
  }

  /** Race-start launch of quality 0..1. Respawn boosts share the boost source but send no launch. */
  launch(quality: number): void {
    const f = tuning.feelCam;
    this.startSurge(f.surgeLaunch * (0.6 + 0.4 * clamp(finite(quality), 0, 1)));
  }

  private startSurge(amp: number) {
    if (!(amp > 0)) return;
    // Only a stronger surge may break through the cooldown.
    if (this.surgeT < tuning.feelCam.surgeCooldown && amp <= this.surgeAmp) return;
    this.surgeCarry = this.surgeNow;
    this.surgeAmp = amp;
    this.surgeT = 0;
    this.surgeFade = 1;
  }

  /** Queue an impact. `value` is impact speed in m/s (ignored for hits); (px, pz) is the world push on the kart. */
  impact(kind: ImpactKind, value: number, px = 0, pz = 0, heavyHit = true): void {
    const f = tuning.feelCam;
    const v = finite(value);
    let strength: number;
    let heavy: boolean;
    if (kind === 'hit') {
      strength = f.hitStrength;
      heavy = heavyHit;
    } else {
      const wall = kind === 'wall';
      const lo = wall ? f.wallMin : f.bumpMin;
      if (v < lo) return;
      strength = Math.max(f.joltMin, clamp((v - lo) / Math.max(0.1, (wall ? f.wallFull : f.bumpFull) - lo), 0, 1));
      heavy = v >= (wall ? f.crashWall : f.crashBump);
    }
    if (this.queue.length < 8) this.queue.push({ kind, strength, heavy, px: finite(px), pz: finite(pz) });
  }

  shake(amount: number): void {
    this.base.shake?.(amount);
  }

  reset(k: KartState): CameraPose {
    this.id = k.id;
    this.clear();
    this.stance.set(this.stanceGoal(k));
    return this.apply(this.base.reset(k), k, 0, false);
  }

  update(k: KartState, dt: number, lookBack = false): CameraPose {
    const b = this.base.update(k, dt, lookBack);
    this.id = k.id;
    if (b.cut) {
      this.clear();
      this.stance.set(this.stanceGoal(k));
    }
    return this.apply(b, k, clamp(finite(dt), 0, 0.25), lookBack);
  }

  private take(k: KartState, fx: number, fz: number, riding: boolean) {
    const f = tuning.feelCam;
    for (const q of this.queue) {
      let { px, pz } = q;
      if (Math.hypot(px, pz) < 1e-3) {
        px = finite(k.knock.x);
        pz = finite(k.knock.z);
        if (Math.hypot(px, pz) < 0.5) px = pz = 0;
      }
      const n = Math.hypot(px, pz);
      // Push in view space. Unknown direction: thrown back, with a sideways share that alternates.
      let fwd = -1;
      let side = q.kind === 'hit' ? (this.fx.impactCount % 2 ? 0.6 : -0.6) : 0;
      if (n > 0) {
        fwd = (px * fx + pz * fz) / n;
        side = (px * fz - pz * fx) / n;
      }
      const gap = q.kind === 'bump' ? f.bumpCooldown : f.joltCooldown;
      if (this.joltT >= gap || (q.kind !== 'bump' && q.strength > this.joltAmp)) {
        const left = joltCurve(this.joltT, f.joltFreq, f.joltDamping) * this.joltAmp;
        this.rest.amp += left;
        this.rest.side += left * this.joltSide;
        this.rest.fwd += left * this.joltFwd;
        this.joltT = 0;
        // Knocked off a ride, the view is busy enough already.
        this.joltAmp = q.strength * (riding ? f.joltRideScale : 1);
        this.joltSide = side;
        this.joltFwd = fwd;
        const s = this.shakeAmt();
        this.fx.impact = this.joltAmp * s;
        // The source of the hit lies opposite the push.
        this.fx.impactX = clamp(side, -1, 1) * s;
        this.fx.impactY = clamp(-fwd, -1, 1) * s;
        this.fx.impactKind = q.kind;
        this.fx.impactCount++;
      }
      if (q.heavy && this.crashT >= f.crashCooldown) this.crashT = 0;
    }
    this.queue.length = 0;
  }

  private apply(b: CameraPose, k: KartState, dt: number, back: boolean): CameraPose {
    const f = tuning.feelCam;
    const o = this.pose;
    put(o.pos, b.pos.x, b.pos.y, b.pos.z);
    put(o.target, b.target.x, b.target.y, b.target.z);
    put(o.up, b.up.x, b.up.y, b.up.z);
    o.fovDeg = b.fovDeg;
    o.speedFx = b.speedFx;
    o.cut = b.cut;
    const kick = this.kick();
    const shk = this.shakeAmt();
    const rl = this.rollAmt();
    const blur = this.blurAmt();

    let tx = b.target.x - b.pos.x;
    const ty = b.target.y - b.pos.y;
    let tz = b.target.z - b.pos.z;
    const run = Math.hypot(tx, tz);
    if (back || run < 0.1) {
      this.queue.length = 0;
      return o;
    }
    const fx = tx / run;
    const fz = tz / run;
    const lx = fz;
    const lz = -fx;

    const ref = this.opts.topSpeed ?? tuning.camera.refSpeed * finite(k.speedScale, 1);
    const sp = Math.max(0, finite(k.speed));
    const sf = sp / (ref > 1 ? ref : 28);
    const riding = this.carried || k.mode === 'rail' || k.mode === 'wall' || k.mode === 'glide';
    const live = k.mode !== 'recover';
    this.sinceRide = riding ? 0 : this.sinceRide + dt;
    if (live) this.take(k, fx, fz, this.sinceRide < 0.5);
    else this.queue.length = 0;

    if (dt > 0) {
      this.clock = (this.clock + dt) % 4096;
      this.odo = (this.odo + sp * dt) % 24000;
      this.stance.step(this.stanceGoal(k), f.stanceFadeTime * 0.5, dt);
      const d = k.mode === 'ground' || (k.mode === 'air' && k.airTime < 0.6 && !this.carried) ? finite(k.driftDir) * (0.75 + 0.25 * clamp(finite(k.driftBias), -1, 1)) : 0;
      this.drift.step(d, (d !== 0 ? f.driftInTime : f.driftOutTime) * 0.5, dt);
      const boosting = k.boostTime > 0 && k.boostSource !== 'coin' && !riding;
      const ground = k.mode === 'ground' && !k.hopping;
      this.vibe = ease(this.vibe, live && !riding ? clamp(smoothstep(f.vibeStart, f.vibeFull, sf) + (boosting ? f.vibeBoost : 0), 0, 1.4) * (k.mode === 'air' ? 0.4 : 1) : 0, 0.15, dt);
      this.tex = ease(this.tex, ground ? roughness(this.surface || k.surface, k) * smoothstep(0.1, 0.8, sf) : 0, 0.1, dt);
      this.surgeT += dt;
      this.joltT += dt;
      this.crashT += dt;
      const fade = Math.exp(-dt * 14);
      this.rest.amp *= fade;
      this.rest.side *= fade;
      this.rest.fwd *= fade;
      // A crash swallows any surge still running.
      if (this.crashT < f.crashTime) this.surgeFade = ease(this.surgeFade, 0, 0.06, dt);
      this.free = ease(this.free, riding ? 0.4 : 1, 0.2, dt);
      const curve = surgeCurve(this.surgeT, f.surgePeakTime, f.surgeCatchTime);
      // A surge that interrupts another rises from where that one stood.
      const carried = this.surgeT < f.surgePeakTime ? this.surgeCarry * (1 - curve) : 0;
      this.surgeNow = curve * this.surgeAmp * this.free * this.surgeFade + carried;
      this.fx.impact = this.fx.impact < 1e-3 ? 0 : this.fx.impact * Math.exp(-dt * 6);
      const add = live ? f.cruiseFx * smoothstep(f.vibeStart, 1, sf) + f.surgeFx * Math.max(0, this.surgeNow) : 0;
      this.fxAdd = ease(this.fxAdd, add, 0.08, dt);
    }

    const st = clamp(this.stance.x, 0, 1);
    const surge = this.surgeNow * kick;
    const dr = this.drift.x;
    const crash = this.calm ? 0 : crashCurve(this.crashT, f.crashInTime, f.crashHoldTime, f.crashTime) * kick;
    const own = joltCurve(this.joltT, f.joltFreq, f.joltDamping) * this.joltAmp;
    const jolt = own + this.rest.amp;
    const jSide = own * this.joltSide + this.rest.side;
    const jFwd = own * this.joltFwd + this.rest.fwd;

    // ---- framing offsets: back, up, left
    // The player's own FOV choice wins over the wider stance.
    const ownFov = (this.opts.baseFovDeg ?? 0) > 0 || tuning.camera.comfortFovDeg > 0;
    const dBack = f.stanceBack * st * kick + f.surgeBack * surge + f.driftBack * Math.abs(dr) * kick;
    const dUp = -f.stanceDrop * st * kick - f.surgeDrop * Math.max(0, surge);
    // Swing to the outside of the drift.
    const dLeft = -f.driftSwing * dr * kick;

    const kx = k.pos.x;
    const ky = k.pos.y - (k.mode === 'ground' ? Math.max(0, finite(k.hopHeight)) : 0) + FOCUS;
    const kz = k.pos.z;
    const e = this.eye;
    put(e, b.pos.x - fx * dBack + lx * dLeft, b.pos.y + dUp, b.pos.z - fz * dBack + lz * dLeft);

    // Give way to walls: outward offsets shrink when something is in the way.
    let want = 1;
    if (this.opts.clearance && (dBack > 0.01 || Math.abs(dLeft) > 0.01)) {
      put(this.pivot, kx, ky + 0.3, kz);
      // Look a little past the wanted spot so the offset is gone before the eye arrives.
      const ahead = f.guardMargin;
      put(e, e.x - fx * Math.max(0, dBack) * ahead + lx * dLeft * ahead, e.y, e.z - fz * Math.max(0, dBack) * ahead + lz * dLeft * ahead);
      if (finite(this.opts.clearance(this.pivot, e), 1) < 1 || this.opts.keepOut?.(e, tuning.camera.probeRadius * 2)) want = 0;
    }
    this.guard = b.cut ? want : ease(this.guard, want, want < this.guard ? 0.05 : f.guardOutTime * 0.5, dt);
    const g = this.guard;
    const gb = dBack > 0 ? dBack * g : dBack;
    put(e, b.pos.x - fx * gb + lx * dLeft * g, b.pos.y + dUp, b.pos.z - fz * gb + lz * dLeft * g);
    if (dUp < 0 && this.opts.groundAt) {
      const gy = this.opts.groundAt(e.x, b.pos.y, e.z);
      if (gy !== null && Number.isFinite(gy)) e.y = Math.max(e.y, Math.min(b.pos.y, gy + tuning.camera.groundClearance));
    }

    let add = (ownFov ? 0 : f.stanceFovDeg * st * kick) + f.surgeFovDeg * surge - f.joltFovDeg * jolt * shk * kick;
    // Stacked widening stops short of fisheye.
    if (add > 0) add = softLimit(add, Math.max(0, f.fovCeilingDeg - b.fovDeg));
    const fov = clamp(b.fovDeg + add, 10, 120);
    const zoom = Math.tan((fov * DEG) / 2) / Math.tan((b.fovDeg * DEG) / 2);

    // ---- re-aim to keep the kart near its place on screen
    const el0 = Math.atan2(ty, run);
    const k0 = Math.atan2(ky - b.pos.y, Math.max(0.5, Math.hypot(kx - b.pos.x, kz - b.pos.z)));
    const k1 = Math.atan2(ky - e.y, Math.max(0.5, Math.hypot(kx - e.x, kz - e.z)));
    const rel0 = k0 - el0;
    const held = k1 - Math.atan(Math.tan(rel0) * zoom);
    let el = el0 + (held - el0) * f.frameHold;

    const yaw0 = Math.atan2(-fx, -fz);
    const a0 = Math.atan2(-(kx - b.pos.x), -(kz - b.pos.z));
    const a1 = Math.atan2(-(kx - e.x), -(kz - e.z));
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    let turn = wrap(a1 - a0) * f.driftHold + f.driftLeadDeg * DEG * dr * kick;
    // Bound how far the kart may leave its usual place.
    const room = Math.atan(2 * f.driftMaxShift * Math.tan((fov * DEG) / 2) * (this.opts.aspect ?? 16 / 9));
    const shift = turn - wrap(a1 - a0);
    if (Math.abs(shift) > room) turn += clamp(shift, -room, room) - shift;

    // ---- jolt and vibration
    const ja = f.joltAmp * jolt * shk;
    const vt = this.clock * f.vibeFreq;
    const va = f.vibeAmp * this.vibe * shk;
    const ta = f.textureAmp * this.tex * shk;
    const tt = this.odo / Math.max(0.2, f.textureSpacing);
    // Inertia carries the eye on toward the obstacle, then it rebounds.
    const mLeft = -jSide * f.joltAmp * shk + va * 0.6 * noise(vt, 11) + ta * 0.4 * noise(tt * 0.7, 12);
    const mFwd = -jFwd * f.joltAmp * shk;
    const mUp = va * noise(vt * 1.13, 13) + ta * noise(tt, 14) - 0.25 * ja;
    turn += f.joltRotDeg * DEG * jSide * shk + f.vibeRotDeg * DEG * this.vibe * shk * noise(vt * 0.8, 15);
    el += f.joltRotDeg * DEG * 0.6 * jFwd * shk + f.vibeRotDeg * DEG * this.vibe * shk * noise(vt * 0.9, 16) + ta * 0.03 * noise(tt, 17);

    put(o.pos, e.x + fx * mFwd + lx * mLeft, e.y + mUp, e.z + fz * mFwd + lz * mLeft);
    const yaw = yaw0 + turn;
    tx = -Math.sin(yaw) * run;
    tz = -Math.cos(yaw) * run;
    put(o.target, o.pos.x + tx, o.pos.y + Math.tan(clamp(el, -1.4, 1.4)) * run, o.pos.z + tz);

    const roll = (f.driftRollDeg * dr + f.joltRollDeg * jSide * shk) * DEG * rl;
    if (roll !== 0) {
      const s = Math.sin(roll);
      const c = Math.cos(roll);
      const ux = b.up.x * c + lx * s;
      const uy = b.up.y * c;
      const uz = b.up.z * c + lz * s;
      const n = Math.hypot(ux, uy, uz) || 1;
      put(o.up, ux / n, uy / n, uz / n);
    }
    o.fovDeg = fov;
    o.speedFx = clamp(b.speedFx + this.fxAdd * blur, 0, 1);

    const x = this.fx;
    x.speed = smoothstep(f.vibeStart, f.vibeFull, sf) * (live ? kick : 0);
    x.vibration = clamp(this.vibe * 0.6 + this.tex * 0.5, 0, 1) * shk;
    x.surge = clamp(surge, 0, 1);
    x.drift = clamp(dr * kick, -1, 1);
    x.crash = crash;
    return o;
  }
}
