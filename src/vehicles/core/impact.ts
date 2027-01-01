/**
 * Directional, graded reactions to item hits, bumps and wall hits. Presentation only.
 * `?impacts=0` turns them off and restores the fixed reactions in `Drive`.
 *
 * Frames: `forward` and `left` describe the push on the kart. Yaw and lean are + to the left,
 * pitch + nose up. Offsets `x`, `z` and the tilt axis live in the unspun kart frame
 * (+X right, -Z forward).
 */
import * as THREE from 'three';
import { clamp, wrapAngle } from '../../core/math';
import { lastContact, type HitContact } from '../../sim/contact';
import type { SimEventOf, TimedSimEvent } from '../../sim/events';
import { tuning } from '../../sim/kart/tuning';
import type { SimApi } from '../../sim/sim';
import type { KartState } from '../../sim/types';
import type { Drive, DriveInput } from './drive';
import type { KartAnchors } from './types';

/** What the driver's animator reads. Leans are in radians, already enveloped. */
export interface Recoil {
  /** Counts reactions, so the animator can tell a new one. */
  seq: number;
  /** +1 when the body is thrown left, -1 right, 0 before any hit. */
  side: number;
  /** 0 nudge .. 3 slam for the latest hit, -1 when that was a bump. */
  level: number;
  /** Torso lean, + left and + forward. */
  left: number; fwd: number;
  /** Head lean, same signs. */
  headLeft: number; headFwd: number;
  /** Torso twist, + left. */
  twist: number;
  /** 0..1 how much the gesture's own sideways motion should give way. */
  hold: number;
  /** 0..1 how far the arms are thrown off the wheel, and the clock that drives them. */
  fling: number; clock: number;
  calm: boolean;
}

declare module './types' {
  interface DriveState { recoil?: Recoil }
}

const TAU = Math.PI * 2;
const PIVOT = 0.5;
const c01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number) => { v = c01(v); return v * v * (3 - 2 * v); };
const ramp = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
const easeOut = (u: number, p: number) => 1 - Math.pow(1 - c01(u), p);
const arc = (u: number) => (u <= 0 || u >= 1 ? 0 : 4 * u * (1 - u));
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Damped swing that leaves rest at full speed, peaks at 1 after `peak` seconds and rings down. */
export function swing(t: number, peak: number, ring = 0.3): number {
  if (t <= 0) return 0;
  // exp(-a t) sin(w t); `ring` is the share of the peak left in the first rebound.
  const q = -Math.log(clamp(ring, 0.01, 0.9)) / Math.PI; // a / w
  const ph = Math.atan(1 / q), w = ph / peak;
  return (Math.exp(-q * w * t) * Math.sin(w * t)) / (Math.exp(-q * ph) * Math.sin(ph));
}
/** Same attack without a rebound. */
export function pulse(t: number, peak: number): number {
  if (t <= 0) return 0;
  const u = t / peak;
  return u * Math.exp(1 - u);
}
/** Return from an overshoot of 1 to rest, starting and ending still. */
const settle = (u: number) => (u >= 1 ? 0 : u <= 0 ? 1 : (1 - smooth(u)) * Math.cos(u * 4.4));
/** Clock that gathers speed from rest over the first `a` seconds. */
const gather = (t: number, a = 0.1) => (t <= 0 ? 0 : t < a ? (t * t) / (2 * a) : t - a / 2);
/** Clock that starts at 40% speed and reaches full speed within a few frames. */
const ONSET = 0.08, LAG = 0.3 * ONSET;
const onset = (t: number) => (t <= 0 ? 0 : t < ONSET ? 0.4 * t + (0.3 * t * t) / ONSET : t - LAG);
/** Leaves at full speed and comes to rest at 1. */
const thrown = (t: number, T: number) => easeOut(t / T, 3);

/** Whether reactions are on. Omit `q` to read the page URL. */
export function impactsOn(q?: URLSearchParams | string | null): boolean {
  const src = q === undefined ? (typeof location !== 'undefined' ? location.search : '') : q;
  if (src === null) return true;
  const v = (typeof src === 'string' ? new URLSearchParams(src) : src).get('impacts');
  return !(v === '0' || v === 'off' || v === 'false');
}

interface Grade {
  /** Seconds the reaction may take, whatever the stun length. */
  min: number; max: number;
  /** Full turns of yaw and of roll-over. */
  turns: number; rolls: number;
  /** Yaw kick for reactions without a full turn, radians. */
  kick: number;
  /** Throw distance and arc height in metres, lean in radians. */
  shove: number; hop: number; lean: number;
  /** Share of the reaction spent in the air. */
  air: number;
  /** Rebound height in metres and landing strength 0..1. */
  bounce: number; land: number;
  /** Driver recoil in radians. */
  body: number;
}

export const GRADES: readonly Grade[] = [
  { min: 0.75, max: 1.0, turns: 0, rolls: 0, kick: 0.6, shove: 0.45, hop: 0.06, lean: 0.26, air: 0.28, bounce: 0, land: 0.25, body: 0.32 },
  { min: 1.1, max: 1.6, turns: 1, rolls: 0, kick: 0, shove: 0.8, hop: 0.14, lean: 0.34, air: 0.22, bounce: 0, land: 0.45, body: 0.44 },
  { min: 1.5, max: 2.1, turns: 1, rolls: 1, kick: 0, shove: 1.0, hop: 0.65, lean: 0.3, air: 0.56, bounce: 0.22, land: 0.8, body: 0.48 },
  { min: 1.9, max: 2.5, turns: 1, rolls: 2, kick: 0, shove: 1.15, hop: 1.05, lean: 0.36, air: 0.66, bounce: 0.14, land: 1, body: 0.52 },
];

/** Side the nose and body go, +1 left. `spare` decides for a dead-centre hit. */
export function sideOf(left: number, spare: number): number {
  return Math.abs(left) > 0.03 ? Math.sign(left) : spare < 0 ? -1 : 1;
}

/**
 * Strength 0..1 of a kart bump from the closing speed in m/s. Closing speed means the same under
 * the narrow (about 7 m/s) and the wide (3 to 10 m/s) shove tuning, so the curve follows the wide
 * one: grazes near 1 m/s, typical contacts near 3.5, hard ones from 9. `share` is this kart's
 * part of the separation, above 0.5 for the lighter kart.
 */
export function bumpStrength(closing: number, share = 0.5): number {
  const c = Math.max(0, num(closing));
  const u = c < 1 ? 0.1 * c : c < 3.5 ? 0.1 + 0.4 * ((c - 1) / 2.5) : c < 9 ? 0.5 + 0.4 * ((c - 3.5) / 5.5) : 0.9 + 0.1 * c01((c - 9) / 6);
  return c01(u * clamp(0.6 + 0.8 * num(share, 0.5), 0.75, 1.2));
}

/** Strength 0..1 of a wall hit from the speed into the wall. */
export function wallStrength(impact: number): number {
  return 0.2 + 0.8 * Math.pow(c01((num(impact) - 4) / 16), 0.8);
}

export interface Strike {
  /** Push in the kart frame. */
  forward: number; left: number;
  /** Heading of the kart when struck; keeps the throw fixed in the world. */
  heading?: number;
  level: number;
  seconds: number;
  /** Only a jolt, as on a glider or rail. */
  soft?: boolean;
  /** Lift without rolling over. */
  upright?: boolean;
  calm?: boolean;
  /** Longest throw the surroundings allow, metres. */
  room?: number;
  /** Sideways speed the simulation itself already gave the kart. */
  carried?: number;
}

interface Jolt { t: number; amp: number; side: number; x: number; z: number; yaw: number; lean: number; shove: number; hop: number; peak: number; body: number; calm: boolean }

const qT = new THREE.Quaternion(), qY = new THREE.Quaternion(), qI = new THREE.Quaternion(), vA = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

/** One vehicle's reaction motion. */
export class ImpactMotion {
  /** Whole-vehicle output. */
  yaw = 0; lift = 0; x = 0; z = 0;
  /** Tilt in the unspun frame as a rotation vector about X and Z. */
  tx = 0; tz = 0;
  /** True while a hit reaction plays. */
  active = false;
  /** True while any output is non-zero. */
  live = false;
  readonly recoil: Recoil = { seq: 0, side: 0, level: -1, left: 0, fwd: 0, headLeft: 0, headFwd: 0, twist: 0, hold: 0, fling: 0, clock: 0, calm: false };

  private hull: number[] = [];
  private g: Grade = GRADES[0];
  private t = 0; private T = 1; private level = 0; private side = 1; private spare: number;
  private fx = 0; private fz = 0; // unit push in the frame at impact
  private lx = 0; private lz = 0; // unit lean direction in that frame
  private head0 = 0; private fixed = false;
  private shove = 0; private calm = false; private upright = false; private soft = false;
  private landed = 0; private fade = 1; private ending = false;
  private jolts: Jolt[] = [];
  /** Runs before each step; resolves events queued since the last one. */
  before: (() => void) | null = null;
  private rest = { yaw: 0, lift: 0, x: 0, z: 0, tx: 0, tz: 0 };
  private out = { yaw: 0, lift: 0, x: 0, z: 0, tx: 0, tz: 0 };
  private rT = 9; private rAmp = 0; private rLeft = 0; private rFwd = 0; private rLen = 0.6; private rCalm = false; private rHit = false;
  private r0 = { left: 0, fwd: 0, headLeft: 0, headFwd: 0, twist: 0, hold: 0, fling: 0 };
  private rAir = 0; private rFling = 0; private squash = 9; private squashA = 0;

  constructor(seed = 0) {
    this.spare = seed % 2 ? -1 : 1;
    this.fit();
  }

  /** Size the clearance hull to a kart. */
  fit(a?: KartAnchors) {
    let w = 0.74, zf = -0.95, zr = 0.95, wf = -0.62, wr = 0.62;
    if (a?.wheels?.length === 4) {
      const xs = a.wheels.map((p) => Math.abs(p[0])), zs = a.wheels.map((p) => p[2]);
      w = clamp(Math.max(...xs) + 0.14, 0.6, 0.85);
      wf = Math.min(...zs); wr = Math.max(...zs);
      zf = Math.min(-0.85, wf - 0.36); zr = Math.max(0.85, wr + 0.34);
    }
    const h: number[] = [];
    const add = (x: number, y: number, z: number) => h.push(x, y - PIVOT, z, -x, y - PIVOT, z);
    add(w, 0, wf); add(w, 0, wr);
    add(w * 0.6, 0.12, zf); add(w * 0.6, 0.14, zr);
    add(w, 0.45, wf); add(w, 0.45, wr);
    add(0.4, 0.8, zr - 0.15);
    add(0.22, 1.28, 0.12);
    this.hull = h;
  }

  /** Lift that keeps the hull above the road for a tilt applied outside a yaw. */
  clearance(tx: number, tz: number, yaw: number): number {
    const ang = Math.hypot(tx, tz);
    if (ang < 1e-5) return 0;
    // Up axis seen from the body: inverse of tilt * yaw applied to +Y.
    const ax = tx / ang, az = tz / ang, s = Math.sin(ang), c = Math.cos(ang);
    // R(-ang) * (0,1,0) = (-(axis x up)) * s + up * c; axis x up = (-az, 0, ax)
    const ux = az * s, uz = -ax * s;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const bx = ux * cy - uz * sy, bz = ux * sy + uz * cy;
    let low = 0;
    const h = this.hull;
    for (let i = 0; i < h.length; i += 3) {
      const y = h[i] * bx + h[i + 1] * c + h[i + 2] * bz;
      if (y < low) low = y;
    }
    return Math.max(0, -low - PIVOT);
  }

  private pick(left: number, hint: number) {
    const spare = Math.abs(hint) > 0.15 ? Math.sign(hint) : this.spare;
    const side = sideOf(left, spare);
    this.spare = -side;
    return side;
  }

  /** Start a hit reaction. `hint` is the driver's current lean, used to break ties. */
  strike(o: Strike, hint = 0) {
    this.carryOver();
    let f = num(o.forward), l = num(o.left);
    const n = Math.hypot(f, l);
    if (n > 1e-3) { f /= n; l /= n; } else { f = 1; l = 0; }
    this.level = clamp(Math.round(num(o.level, 1)), 0, 3);
    this.soft = !!o.soft;
    const g = (this.g = GRADES[this.soft ? 0 : this.level]);
    this.side = this.pick(l, hint);
    this.calm = !!o.calm; this.upright = !!o.upright;
    this.T = clamp(num(o.seconds, g.min), g.min, g.max);
    this.t = 0; this.landed = 0; this.fade = 1; this.ending = false; this.active = true; this.live = true;
    this.fixed = o.heading !== undefined && Number.isFinite(o.heading);
    this.head0 = this.fixed ? o.heading! : 0;
    this.fx = -l; this.fz = -f;
    // Keep a clear sideways share even for near head-on hits, so the side reads from behind.
    const lat = Math.max(Math.abs(l), g.rolls ? 0.9 : 0.6), lon = f * (g.rolls ? 0.4 : 0.8);
    const m = Math.hypot(lat, lon);
    this.lx = (-this.side * lat) / m; this.lz = -lon / m;
    // Knock decays at about 5/s; part of the distance it covers comes off the drawn throw.
    const carried = Math.max(0, num(o.carried)) / 5.3;
    // A slam leans on the real shove and only tops up what it leaves short.
    const drawn = g.rolls > 1 ? Math.max(0, g.shove - 1.15 * carried) : Math.max(g.shove * 0.55, g.shove - 0.6 * carried);
    this.shove = Math.min(drawn, Math.max(0, num(o.room, 9))) * (this.calm ? 0.4 : 1);
    this.jolts.length = 0;
    const r = this.recoil;
    r.seq++; r.side = this.side; r.level = this.level; r.calm = this.calm;
    const amp = (this.soft ? GRADES[0].body + 0.03 * this.level : g.body) * (this.calm ? 0.6 : 1);
    const flies = g.rolls > 0 && !this.calm;
    this.recoilFrom(amp, this.side * Math.max(Math.abs(l), 0.75), f * 0.8, flies ? this.T * g.air + 0.45 : Math.min(this.T, 0.8 + 0.4 * this.level), this.calm, true);
    if (flies) { this.rAir = this.T * g.air; this.rFling = 1; }
    else if (g.turns && !this.calm) { this.rAir = 0.55; this.rFling = 0.5; }
  }

  /** A bump or wall hit. `amp` 0..1. */
  jolt(forward: number, left: number, amp: number, o: { calm?: boolean; hint?: number; tight?: boolean } = {}) {
    amp = c01(num(amp));
    if (amp <= 0) return;
    let f = num(forward), l = num(left);
    const n = Math.hypot(f, l);
    if (n > 1e-3) { f /= n; l /= n; } else { f = 0; l = this.spare; }
    // A tumble in progress hides small knocks.
    if (this.active) amp *= this.g.turns && !this.calm ? 0.3 : 0.6;
    const last = this.jolts[this.jolts.length - 1];
    if (last && last.t < 0.12 && amp <= last.amp) return;
    const side = this.pick(l, o.hint ?? 0), calm = !!o.calm;
    const k = (calm ? 0.45 : 1) * (o.tight ? 0.5 : 1);
    const lat = Math.max(Math.abs(l), 0.4), lon = f * 0.75, m = Math.hypot(lat, lon);
    if (this.jolts.length >= 3) this.jolts.shift();
    this.jolts.push({
      t: 0, amp, side, x: (-side * lat) / m, z: -lon / m, calm,
      yaw: side * (0.04 + 0.26 * amp) * (0.6 + 0.4 * Math.abs(l)) * k,
      lean: (0.04 + 0.21 * amp) * k,
      shove: o.tight ? 0 : (0.02 + 0.16 * amp) * k,
      hop: amp > 0.7 && !o.tight ? (amp - 0.6) * 0.25 * k : 0,
      peak: 0.07 + 0.05 * amp,
      body: (0.06 + 0.2 * amp + 0.16 * ramp(amp, 0.45, 0.95)) * (calm ? 0.6 : 1),
    });
    this.live = true;
    if (!this.active || this.t > this.rLen) {
      const j = this.jolts[this.jolts.length - 1];
      if (!this.active) { this.recoil.level = -1; this.recoil.calm = calm; }
      this.recoilFrom(j.body, side * Math.max(Math.abs(l), 0.7), f * 0.8, 0.6 + 0.45 * amp, calm, false);
    }
  }

  /** Wind everything down quickly, as when the kart is picked up. */
  release() {
    if (this.active) this.ending = true;
    this.jolts.length = 0;
    this.rLen = Math.min(this.rLen, this.rT + 0.2);
    this.rAir = Math.min(this.rAir, this.rT);
  }

  private carryOver() {
    const r = this.rest, o = this.out;
    r.yaw = wrapAngle(o.yaw); r.lift = o.lift; r.x = o.x; r.z = o.z;
    const a = Math.hypot(o.tx, o.tz), w = wrapAngle(a);
    r.tx = a > 1e-6 ? (o.tx / a) * w : 0; r.tz = a > 1e-6 ? (o.tz / a) * w : 0;
  }

  private recoilFrom(amp: number, left: number, fwd: number, len: number, calm: boolean, hit: boolean) {
    const r = this.recoil, r0 = this.r0;
    r0.left = r.left; r0.fwd = r.fwd; r0.headLeft = r.headLeft; r0.headFwd = r.headFwd; r0.twist = r.twist; r0.hold = r.hold; r0.fling = r.fling;
    const m = Math.max(1, Math.hypot(left, fwd));
    this.rT = 0; this.rAmp = amp; this.rLeft = left / m; this.rFwd = fwd / m; this.rLen = len; this.rCalm = calm; this.rHit = hit;
    this.rAir = 0; this.rFling = 0;
  }

  private stepRecoil(dt: number) {
    const r = this.recoil;
    if (this.rT > this.rLen + 0.6) return;
    const t = (this.rT += dt), L = this.rLen;
    const end = 1 - ramp(t, L * 0.75, L + 0.3);
    // The body trails the chassis and the head trails the body.
    const tb = gather(t - 0.05, 0.08), th = gather(t - 0.1, 0.08);
    let b: number, h: number, sway = 0, nod = 0;
    if (this.rCalm) { b = pulse(t - 0.03, 0.16); h = pulse(t - 0.07, 0.18); }
    else if (this.rHit) {
      // Thrown away, held there through the worst of it, then back with one rebound.
      const flies = this.rFling >= 1, h0 = flies ? this.rAir - 0.15 : L * 0.45, h1 = flies ? this.rAir + 0.3 : L * 0.85;
      const hang = thrown(tb, 0.3) * (1 - ramp(t, h0, h1));
      b = 0.7 * hang + 0.4 * swing(tb, 0.14, 0.25) - 0.25 * swing(t - L * 0.68, 0.16, 0.25);
      const hh = thrown(th, 0.32) * (1 - ramp(t, h0 + 0.06, h1 + 0.08));
      h = 0.65 * hh + 0.55 * swing(th, 0.16, 0.3) - 0.32 * swing(t - L * 0.73, 0.17, 0.3);
      if (this.rFling >= 1) {
        const w = ramp(t, 0.25, 0.5) * (1 - ramp(t, this.rAir - 0.1, this.rAir + 0.2));
        sway = 0.4 * w * Math.sin(t * 9); nod = 0.35 * w * Math.sin(t * 7 + 1);
      }
    } else { b = swing(tb, 0.12, 0.4); h = swing(th, 0.14, 0.45); }
    b = (b + sway) * this.rAmp * end; h = (h + sway * 1.2) * this.rAmp * 1.25 * end; nod *= this.rAmp * end;
    const keep = Math.exp(-t * 18) * (t < 0.5 ? 1 : 0), r0 = this.r0;
    r.left = b * this.rLeft + r0.left * keep; r.fwd = b * this.rFwd + nod + r0.fwd * keep;
    r.headLeft = h * this.rLeft + r0.headLeft * keep; r.headFwd = h * this.rFwd + nod + r0.headFwd * keep;
    r.twist = b * this.rLeft * 0.8 + r0.twist * keep;
    r.hold = Math.max(this.rHit ? 1 - ramp(t, L * 0.5, L) : 0, r0.hold * keep);
    r.fling = Math.max(this.rFling * ramp(t, 0.04, 0.24) * (1 - ramp(t, this.rAir - 0.05, this.rAir + 0.3)), r0.fling * Math.max(0, 1 - t * 4));
    r.clock = t;
    if (t > L + 0.6) r.left = r.fwd = r.headLeft = r.headFwd = r.twist = r.hold = r.fling = 0;
  }

  /** Evaluate the hit reaction at `t` into `out`. Returns a landing strength on touchdown. */
  private evalHit(): number {
    const g = this.g, o = this.out, sd = this.side, slam = g.rolls > 1 && !this.calm;
    const t = slam ? this.t : onset(this.t), T = slam ? this.T : this.T - LAG;
    let yaw = 0, lift = 0, lean = 0, dist = 0, hit = 0, carry = 0;
    const touch = (at: number, i: number, a: number) => { if (this.landed === i && t >= at) { this.landed = i + 1; hit = a; } };
    // Throw: mostly along the push, with enough sideways share to read.
    let dx = this.fx + this.lx * 0.8, dz = this.fz * 0.6 + this.lz * 0.5;
    const dn = Math.hypot(dx, dz) || 1; dx /= dn; dz /= dn;

    if (this.calm) {
      const lv = this.soft ? 0 : this.level;
      const e = thrown(t, 0.3) * (1 - ramp(t, T * 0.35, T));
      yaw = sd * (0.22 + 0.2 * lv) * e;
      lean = (0.08 + 0.03 * lv) * e;
      lift = lv >= 2 ? (0.1 + 0.08 * (lv - 2)) * arc(t / (T * 0.5)) : 0;
      dist = e;
    } else if (!g.turns) {
      const air = T * g.air;
      yaw = sd * g.kick * swing(t, 0.16, 0.22) * (1 - ramp(t, T * 0.7, T));
      lean = g.lean * swing(t, 0.11, 0.3) * (1 - ramp(t, T * 0.7, T));
      lift = g.hop * arc(t / air);
      dist = thrown(t, 0.28) * (1 - ramp(t, 0.25, T));
      touch(air, 0, g.land);
    } else if (!g.rolls) {
      const air = T * g.air, stop = T * 0.76, over = 0.24;
      const total = TAU * g.turns;
      yaw = sd * (total + (t < stop ? (total + over) * easeOut(t / stop, 2.1) - total : over * settle((t - stop) / (T - stop))));
      // Up on two wheels at once, rocking down as the tyres bite again.
      const tip = thrown(t, 0.14) * (1 - ramp(t, T * 0.22, T * 0.62));
      lean = g.lean * tip - 0.09 * swing(t - T * 0.55, 0.12, 0.3) * (1 - ramp(t, T * 0.85, T));
      lift = g.hop * arc(t / air);
      dist = thrown(t, 0.4) * (1 - ramp(t, T * 0.4, T));
      touch(air, 0, g.land);
    } else if (slam) {
      const air = T * g.air, b1 = 0.2 + g.bounce * 0.45, after = t - air;
      // Two flights. The first comes down on one edge still rolling, and the second, lower and
      // shorter, carries that roll on.
      const a1 = air * 0.6, a2 = air - a1, edge = TAU - 0.3;
      const steer = clamp(dx * this.shove * 0.6, -0.3, 0.3), total = TAU * g.turns;
      const over = 0.2 - (0.2 + Math.abs(steer)) * c01(Math.abs(steer) / 0.1), scrub = Math.min(0.5, (T - air) * 0.6);
      const tw = gather(t), fly = air - 0.05, vEnd = (total + over) / (fly * 1.15 + scrub / 2.4), ground = (vEnd * scrub) / 2.4, flown = total + over - ground;
      if (t < air) {
        const u = tw / fly, u2 = u * u, u3 = u2 * u, m1 = (vEnd * fly) / flown;
        yaw = flown * ((u3 - 2 * u2 + u) + (3 * u2 - 2 * u3) + (u3 - u2) * m1);
      } else if (after < scrub) yaw = flown + ground * easeOut(after / scrub, 2.4);
      else yaw = total + over * settle((after - scrub) / (T - air - scrub));
      yaw *= sd;
      const rolls = !this.upright, turnOver = (u: number) => 0.8 * u + 0.2 * (1 - (1 - u) * (1 - u));
      if (t < a1) {
        const u = t / a1;
        lean = rolls ? edge * turnOver(tw / (a1 - 0.05)) : 0.5 * Math.sin(u * Math.PI);
        lift = g.hop * arc(u);
      } else if (t < air) {
        const u = (t - a1) / a2;
        lean = rolls ? edge + (2 * TAU - 0.2 - edge) * turnOver(u) : 0.3 * Math.sin(u * Math.PI) - 0.2 * ramp(u, 0.7, 1);
        lift = g.hop * 0.3 * arc(u);
      } else {
        lean = -0.2 * Math.exp(-after * 5) * Math.cos(after * 13) * (1 - ramp(t, T * 0.85, T));
        lift = after < b1 ? g.bounce * arc(after / b1) : 0;
      }
      if (rolls) carry = yaw;
      touch(a1, 0, g.land);
      touch(air, 1, g.land * 0.7);
      touch(air + b1, 2, g.land * 0.35);
      dist = t < air ? 0.88 * (1 - Math.pow(1 - tw / fly, 2.4)) : 0.88 + 0.12 * thrown(after, b1);
      dist *= 1 - ramp(t, air + b1 * 0.3, T);
    } else {
      const air = T * g.air, b1 = 0.2 + g.bounce * 0.45;
      const after = t - air;
      // Turn in the air, then scrub the rest off on the road from the same rate.
      // The roll leads, so the opening of the tumble reads as a throw away from the hit.
      const total = TAU * g.turns, over = 0.24, scrub = Math.min(0.55, (T - air) * 0.62);
      const vEnd = (total + over) / (air * 1.25 + scrub / 2.4), ground = (vEnd * scrub) / 2.4, flown = total + over - ground;
      if (t < air) {
        const u = t / air, u2 = u * u, u3 = u2 * u, m1 = (vEnd * air) / flown;
        yaw = flown * ((u3 - 2 * u2 + u) * 0.75 + (3 * u2 - 2 * u3) + (u3 - u2) * m1);
      } else if (after < scrub) yaw = flown + ground * easeOut(after / scrub, 2.4);
      else yaw = total + over * settle((after - scrub) / (T - air - scrub));
      yaw *= sd;

      const roll = this.upright ? 0 : TAU * g.rolls;
      if (t < air) {
        const u = t / air;
        // Nearly steady in flight; lands a little short of flat so one side touches first.
        const e = 0.5 * u + 0.5 * (1 - (1 - u) * (1 - u));
        lean = roll ? (roll - 0.26) * e : 0.5 * Math.sin(u * Math.PI) - 0.26 * ramp(u, 0.7, 1);
        lift = g.hop * arc(u);
      } else {
        const s = after;
        lean = -0.26 * Math.exp(-s * 5) * Math.cos(s * 13) * (1 - ramp(t, T * 0.85, T));
        lift = s < b1 ? g.bounce * arc(s / b1) : 0;
      }
      // Roll about the body's own length, so the kart goes over sideways and never stands on end.
      if (roll) carry = yaw;
      touch(air, 0, g.land);
      touch(air + b1, 1, g.land * 0.4);
      dist = t < air ? 0.88 * (1 - Math.pow(1 - t / air, 2.4)) : 0.88 + 0.12 * thrown(after, b1);
      dist *= 1 - ramp(t, air + b1 * 0.3, T);
    }
    o.yaw = yaw; o.lift = lift;
    o.x = dx * dist * this.shove; o.z = dz * dist * this.shove;
    // Top tips toward (lx, lz): axis = up x dir.
    let ax = this.lx, az = this.lz;
    if (carry) { const c = Math.cos(carry), sn = Math.sin(carry); ax = this.lx * c + this.lz * sn; az = -this.lx * sn + this.lz * c; }
    o.tx = az * lean; o.tz = -ax * lean;
    return hit;
  }

  step(dt: number, i: DriveInput, d: Drive) {
    if (this.before) this.before();
    if (!this.live) return;
    const s = d.s, o = this.out, r = this.rest;
    this.stepRecoil(dt);
    const k = s.kart;
    if (i.mode === 'respawn') this.release();

    let yaw = 0, lift = 0, x = 0, z = 0, tx = 0, tz = 0, sx = 0, sz = 0;
    if (this.active) {
      this.t += dt;
      if (this.ending) this.fade = Math.max(0, this.fade - dt * 5);
      const hit = this.evalHit();
      if (hit > 0 && !this.ending && !i.airborne) { d.land(hit * 14); if (this.g.rolls > 1) { this.squash = 0; this.squashA = hit; } }
      // Back into the kart's current frame.
      const turn = this.fixed && k ? wrapAngle(k.heading - this.head0) : 0;
      const c = Math.cos(turn), sn = Math.sin(turn);
      let f = 1;
      if (this.ending) {
        f = this.fade;
        const a = Math.hypot(o.tx, o.tz), w = wrapAngle(a);
        o.yaw = wrapAngle(o.yaw);
        if (a > 1e-6) { o.tx *= w / a; o.tz *= w / a; }
      }
      yaw = o.yaw * f; lift = o.lift * f;
      x = (o.x * c - o.z * sn) * f; z = (o.x * sn + o.z * c) * f;
      tx = (o.tx * c - o.tz * sn) * f; tz = (o.tx * sn + o.tz * c) * f;
      if (this.t >= this.T || this.fade <= 0) { this.active = false; yaw = lift = x = z = tx = tz = 0; }
    }

    for (let n = this.jolts.length - 1; n >= 0; n--) {
      const j = this.jolts[n];
      j.t += dt;
      const end = 1 - ramp(j.t, 0.55, 0.85);
      if (end <= 0) { this.jolts.splice(n, 1); continue; }
      const jt = onset(j.t);
      const a = (j.calm ? pulse(jt, j.peak * 1.3) : swing(jt, j.peak, 0.3)) * end;
      const b = (j.calm ? pulse(jt, j.peak * 1.8) : swing(jt, j.peak * 1.5, 0.25)) * end;
      const p = thrown(jt, 0.18) * (1 - ramp(j.t, 0.15, 0.7));
      yaw += j.yaw * b;
      // Light knocks lean on the springs with the wheels planted.
      const l = j.lean * a, plant = 0.85 * (1 - ramp(j.amp, 0.55, 0.85)), whole = l * (1 - plant);
      tx += j.z * whole; tz -= j.x * whole;
      sx += j.z * l * plant; sz -= j.x * l * plant;
      x += j.x * j.shove * p; z += j.z * j.shove * p;
      if (j.hop) lift += j.hop * arc(jt / 0.26);
    }

    const keep = Math.exp(-dt * 9);
    r.yaw *= keep; r.lift *= keep; r.x *= keep; r.z *= keep; r.tx *= keep; r.tz *= keep;
    yaw += r.yaw; lift += r.lift; x += r.x; z += r.z; tx += r.tx; tz += r.tz;

    o.yaw = yaw; o.lift = lift; o.x = x; o.z = z; o.tx = tx; o.tz = tz;

    const busy = this.active || this.jolts.length > 0 || Math.abs(r.yaw) + r.lift + Math.abs(r.x) + Math.abs(r.z) + Math.abs(r.tx) + Math.abs(r.tz) > 2e-3;
    if (!busy) {
      r.yaw = r.lift = r.x = r.z = r.tx = r.tz = o.yaw = o.lift = o.x = o.z = o.tx = o.tz = 0;
      this.yaw = this.lift = this.x = this.z = this.tx = this.tz = 0;
      if (this.rT > this.rLen + 0.6) this.live = false;
      return;
    }

    // Stay above the road. Height the kart already has counts toward clearance.
    const above = k && i.airborne ? Math.max(0, num(k.pos.y - k.groundY)) : 0;
    const need = i.mode === 'wall' || i.mode === 'glide' || i.mode === 'rail' ? 0 : Math.max(0, this.clearance(tx, tz, yaw + d.yaw) - above);
    // Rides on rails and walls have no room to move.
    const pinned = i.mode === 'rail' || i.mode === 'wall' ? 0 : 1;
    this.yaw = yaw * (i.mode === 'rail' ? 0.3 : 1);
    this.x = x * pinned; this.z = z * pinned; this.tx = tx; this.tz = tz;
    if (this.active && this.g.rolls && !this.calm) {
      // A smooth envelope under the arc hides the corners of the hull.
      const a = Math.abs(wrapAngle(Math.hypot(tx, tz))), env = Math.max(0, 0.62 * Math.sin(a / 2) ** 0.8 * Math.min(1, a * 3) - above);
      lift = softMax(lift + env * (i.mode === 'glide' || i.mode === 'rail' ? 0 : 1), need);
    } else lift += need;
    this.lift = lift * (i.mode === 'wall' ? 0 : 1);

    d.spin = this.yaw;
    d.lift = Math.max(d.lift, this.lift);
    if (this.active) d.flip = 0;
    if (this.squash < 0.5) { this.squash += dt; s.heave = Math.max(-0.11, s.heave - 0.06 * this.squashA * swing(this.squash, 0.06, 0.3)); }
    // A share through the suspension, so wheels and body work against each other.
    if (Math.hypot(tx, tz) < 0.6) {
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      const bz = tx * sn + tz * c, bx = tx * c - tz * sn;
      s.roll = clamp(s.roll + bz * 0.25 + (sx * sn + sz * c) * 1.2, -0.35, 0.35);
      s.pitch = clamp(s.pitch + bx * 0.25 + (sx * c - sz * sn), -0.15, 0.15);
    }
  }

  /** Apply offset and tilt after the root has its yaw and the pivot its lift. */
  place(root: THREE.Object3D, pivot: THREE.Object3D, base: THREE.Quaternion, yaw: number) {
    if (!this.live) return;
    if (this.x || this.z) root.position.add(vA.set(this.x, 0, this.z).applyQuaternion(base));
    const a = Math.hypot(this.tx, this.tz);
    if (a > 1e-5) {
      qT.setFromAxisAngle(vA.set(this.tx / a, 0, this.tz / a), a);
      qY.setFromAxisAngle(UP, yaw);
      qI.copy(qY).invert().multiply(qT).multiply(qY);
      pivot.quaternion.premultiply(qI);
    }
  }
}

/** max(a, b) with a rounded join that never drops below either. */
function softMax(a: number, b: number): number {
  if (b <= 0) return a;
  const k = Math.min(0.25, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}

// ---------------------------------------------------------------- events

const STUN = new Set(['spinout', 'tumble', 'squashed', 'stunned', 'launch', 'noControl']);
const TIER: Record<string, number> = { nudge: 0, spin: 1, crash: 2, slam: 3 };
const NAMED: Record<string, [number, number]> = { light: [0, 0.8], medium: [1, 1.3], heavy: [2, 1.8], severe: [3, 2.2] };
/** Ticks a recorded contact may differ from its event. */
const FRESH = 6;

/** Grade and length for a hit, from its contact or else from what the event says. */
export function gradeOf(kind: string, left: number | undefined, tier: string | undefined, c?: HitContact): { level: number; seconds: number } {
  if (c) return { level: clamp(Math.round(num(c.level, 1)), 0, 3), seconds: num(c.seconds) > 0 ? c.seconds : left ?? 1.2 };
  const named = NAMED[kind];
  const seconds = left ?? named?.[1] ?? 1.1;
  if (tier !== undefined && tier in TIER) return { level: TIER[tier], seconds };
  if (named) return { level: named[0], seconds };
  if (kind === 'bump') return { level: 0, seconds };
  if (kind === 'tumble' || kind === 'launch') return { level: seconds >= 2.15 ? 3 : 2, seconds };
  if (kind === 'spinout' && seconds < 1) return { level: 0, seconds };
  return { level: 1, seconds };
}

interface View { drive: Drive; anchors?: KartAnchors }
interface Host { params?: { raw?: URLSearchParams }; services?: { get<T = any>(name: string): T | undefined } }

export class Impacts {
  private seen: (HitContact | undefined)[] = [];
  private bumped = new Map<number, number>();
  private osCalm = false;

  constructor(private sim: SimApi, private views: readonly View[], private host: Host = {}) {
    try { this.osCalm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* no media queries */ }
    views.forEach((v, i) => {
      const m = (v.drive.impact = new ImpactMotion(i));
      m.fit(v.anchors);
      m.before = this.flush;
      v.drive.s.recoil = m.recoil;
    });
  }

  get calm(): boolean {
    const ui = this.host.services?.get<{ reducedMotion?: boolean }>('uiSettings');
    return !!tuning.camera.reducedMotion || (ui ? !!ui.reducedMotion : this.osCalm);
  }

  private queue: TimedSimEvent[] = [];

  /**
   * Take an event. False leaves it to the caller. Events arrive mid-tick, before the stun and
   * knockback are in place, so they are resolved on the next frame.
   */
  on(e: TimedSimEvent): boolean {
    switch (e.type) {
      case 'hit': case 'bump': case 'wallHit':
        if (this.queue.length < 64) this.queue.push(e);
        return true;
      case 'respawn': case 'fall':
        if (this.queue.length < 64) this.queue.push(e);
        return false;
      default: return false;
    }
  }

  readonly flush = () => {
    const q = this.queue;
    if (!q.length) return;
    for (let i = 0; i < q.length; i++) {
      const e = q[i];
      switch (e.type) {
        case 'hit': this.hit(e); break;
        case 'bump':
          this.bump(e.kart, e.other, e.impact, e.tick);
          this.bump(e.other, e.kart, e.impact, e.tick);
          break;
        case 'wallHit': this.wall(e); break;
        case 'respawn': case 'fall': this.views[e.kart]?.drive.impact?.release(); break;
        default: break;
      }
    }
    q.length = 0;
  };

  private knock(k: KartState): { x: number; z: number } | undefined {
    return k.ext?.handling?.knock;
  }

  private frame(k: KartState, d: Drive, dx: number, dz: number): [number, number] {
    const h = k.heading + d.yaw, sn = Math.sin(h), cs = Math.cos(h);
    return [-sn * dx - cs * dz, -cs * dx + sn * dz];
  }

  private bump(id: number, other: number, impact: number, tick: number) {
    const v = this.views[id], k = this.sim.karts[id], o = this.sim.karts[other];
    const m = v?.drive.impact;
    if (!m || !k) return;
    const key = id * 64 + other;
    if (this.bumped.get(key) === tick) return;
    this.bumped.set(key, tick);
    const a = this.knock(k), b = o && this.knock(o);
    let dx = o ? k.pos.x - o.pos.x : 0, dz = o ? k.pos.z - o.pos.z : 0;
    const sa = a ? Math.hypot(a.x, a.z) : NaN, sb = b ? Math.hypot(b.x, b.z) : NaN;
    if (Math.hypot(dx, dz) < 1e-3 && a) { dx = a.x; dz = a.z; }
    const share = sa + sb > 0.1 ? sa / (sa + sb) : 0.5;
    const [f, l] = this.frame(k, v.drive, dx, dz);
    m.jolt(f, l, bumpStrength(impact, share), { calm: this.calm, hint: v.drive.s.lean, tight: k.mode === 'rail' || k.mode === 'wall' });
  }

  private wall(e: SimEventOf<'wallHit'>) {
    const v = this.views[e.kart], k = this.sim.karts[e.kart], m = v?.drive.impact;
    if (!m || !k) return;
    let dx = num(e.normal?.x), dz = num(e.normal?.z);
    if (Math.hypot(dx, dz) < 1e-3) {
      const a = this.knock(k);
      if (a && Math.hypot(a.x, a.z) > 0.2) { dx = a.x; dz = a.z; }
      else {
        // No normal: the wall is on the side of the road the kart is on.
        const at = this.sim.track?.sampleAt?.(k.s, k.route), h = at?.heading ?? k.heading, sg = k.lateral > 0 ? -1 : 1;
        dx = -Math.cos(h) * sg; dz = Math.sin(h) * sg;
      }
    }
    const [f, l] = this.frame(k, v.drive, dx, dz);
    m.jolt(f, l, wallStrength(e.impact), { calm: this.calm, hint: v.drive.s.lean, tight: k.mode === 'rail' || k.mode === 'wall' });
  }

  private hit(e: SimEventOf<'hit'>) {
    if (e.blocked) return;
    const v = this.views[e.kart], k = this.sim.karts[e.kart], m = v?.drive.impact;
    if (!m || !k) return;
    const d = v.drive;
    let c = lastContact(this.sim, e.kart);
    if (c && (c === this.seen[e.kart] || !(Math.abs(c.tick - e.tick) <= FRESH))) c = undefined;
    if (c) this.seen[e.kart] = c;
    const eff = k.effects.find((x) => STUN.has(x.kind));
    const tier = c ? undefined : (this.sim.services.items as any)?.racers?.[e.kart]?.effects?.find((x: any) => x.kind === 'stunned')?.tier;
    const { level, seconds } = gradeOf(e.kind, eff?.time, tier, c);
    const kn = this.knock(k), ks = kn ? Math.hypot(kn.x, kn.z) : 0;

    let dx = 0, dz = 0;
    if (c) { dx = num(c.dx); dz = num(c.dz); }
    else {
      const by = e.by !== undefined && e.by !== e.kart ? this.sim.karts[e.by] : undefined;
      if (kn && ks > 1) { dx = kn.x; dz = kn.z; }
      else if (by) { dx = k.pos.x - by.pos.x; dz = k.pos.z - by.pos.z; }
      else {
        const hz = this.sim.track?.hazardsAt?.(k.pos, 6, this.sim.time);
        const h = hz?.find((q) => q.hazard.id === e.source) ?? hz?.[0];
        if (h) { dx = k.pos.x - h.pos.x; dz = k.pos.z - h.pos.z; }
      }
    }
    const n = Math.hypot(dx, dz);
    const known = n > 1e-3;
    if (known) { dx /= n; dz /= n; }
    const [f, l] = known ? this.frame(k, d, dx, dz) : [e.kind === 'bump' ? -1 : 0.6, 0];
    const calm = this.calm;

    if (e.kind === 'bump' && !c) {
      m.jolt(f, l, 0.8, { calm, hint: d.s.lean, tight: k.mode === 'rail' || k.mode === 'wall' });
      d.trigger('hit', 0.8);
      return;
    }
    const ride = k.mode === 'glide' || k.mode === 'rail' || k.mode === 'wall';
    let room = 9, carried = 0;
    if (known && !ride) {
      const h = k.heading, lx = -Math.cos(h), lz = Math.sin(h), lat = dx * lx + dz * lz, sg = lat < 0 ? -1 : 1;
      if (c && kn) carried = Math.max(0, (kn.x * lx + kn.z * lz) * sg);
      const reach = GRADES[level].shove;
      const w = this.sim.track?.wallAt?.({ x: k.pos.x + lx * sg * reach, y: k.pos.y + 0.3, z: k.pos.z + lz * sg * reach }, 0.9);
      if (w) room = Math.max(0.1, reach - num(w.depth));
    }
    m.strike({
      forward: f, left: l, heading: k.heading + d.yaw, level, seconds, calm, room,
      soft: !!c?.soft || ride, upright: e.kind === 'launch',
      carried,
    }, d.s.lean || d.yaw);
    d.trigger('hit', Math.max(0.8, Math.min(seconds, GRADES[level].max)));
  }
}

/** Attach reactions to a race's vehicles. Null when switched off. */
export function attachImpacts(sim: SimApi, views: readonly View[], host: Host = {}): Impacts | null {
  return impactsOn(host.params?.raw) ? new Impacts(sim, views, host) : null;
}

/** Move a ground shadow with the thrown body. */
export function shadowShift<T extends { x: number; z: number }>(p: T, d: Drive, base: THREE.Quaternion): T {
  const m = d.impact;
  if (m && (m.x || m.z)) { vA.set(m.x, 0, m.z).applyQuaternion(base); p.x += vA.x; p.z += vA.z; }
  return p;
}
