/** Seated gesture library. Every gesture writes additive body offsets and arm targets. */
import type { RacerEmote } from '../core/types';
import {
  AHEAD, ARML, ARMR, AW, AX, AY, AZ, BEAT, BROW, CLAW, CREST, CRUSH, EFFORT, ELBOWOUT, EARBACK, EXCITE, FEAR, FX, FY, FZ,
  HFWD, HROLL, HX, HY, HYAW, HZ, JAW, JOY, OPEN, POINT, PROTRACT, PX, PY, PZ, RETRACT, SAD,
  SHRUGL, SHRUGR, SPREAD, SQUINT, TFWD, THUMB, TROLL, TYAW, UX, UY, UZ, back, clamp01, easeOut, mix, pulse, ramp, smooth, win,
} from './pose';

export interface GestureCtx {
  /** Seconds into the gesture, scaled by tempo. */
  t: number;
  /** +1 alternates per trigger for variety. */
  dir: number;
  /** Phase offset per racer. */
  seed: number;
  /** True for a wide body. */
  wide: boolean;
}

export type GestureFn = (g: G, c: GestureCtx) => void;
export interface GestureDef { fn: GestureFn; /** One-shot length in seconds; 0 loops. */ len: number }

const TAU = Math.PI * 2;
const S = Math.sin, C = Math.cos;
/** Look toward the portrait camera, which sits to the driver's right. */
const CAM = -0.42;

/** Writer bound to one pose buffer. Arm arguments are always given for the right side. */
export class G {
  p!: Float64Array;
  private o = ARMR;
  private k = 1;
  body(fwd: number, yaw = 0, roll = 0) { this.p[TFWD] += fwd; this.p[TYAW] += yaw; this.p[TROLL] += roll; return this; }
  head(fwd: number, yaw = 0, roll = 0) { this.p[HFWD] += fwd; this.p[HYAW] += yaw; this.p[HROLL] += roll; return this; }
  hips(x: number, y: number, z: number) { this.p[HX] += x; this.p[HY] += y; this.p[HZ] += z; return this; }
  shrug(l: number, r = l) { this.p[SHRUGL] += l; this.p[SHRUGR] += r; return this; }
  set(ch: number, v: number) { this.p[ch] += v; return this; }
  mood(ch: number, v: number) { if (v > this.p[ch]) this.p[ch] = v; return this; }
  joy(v: number, beat: number) { this.p[JOY] = v; this.p[EXCITE] = v; this.p[BEAT] = beat; this.p[JAW] += 0.25 * v + 0.45 * beat * v; this.p[BROW] += 0.6 * v; this.p[CREST] += v; this.p[CLAW] += 0.3 + 0.7 * beat; this.p[SQUINT] += 0.15 * v; return this; }
  alarm(v: number) { this.p[FEAR] = v; this.p[EXCITE] = v; this.p[EARBACK] += v; this.p[SQUINT] += 0.55 * v; this.p[BROW] += 0.7 * v; this.p[JAW] += 0.7 * v; this.p[CLAW] += v; this.p[RETRACT] += v; this.p[CREST] -= 0.6 * v; return this; }
  gloom(v: number) { this.p[SAD] = v; this.p[EARBACK] += 0.7 * v; this.p[SQUINT] += 0.35 * v; this.p[BROW] -= 0.4 * v; this.p[CREST] -= v; return this; }
  arm(side: number, w: number, x: number, y: number, z: number) {
    this.o = side < 0 ? ARML : ARMR; this.k = side < 0 ? -1 : 1;
    const p = this.p, o = this.o;
    p[o + AW] = clamp01(w); p[o + AX] = x * this.k; p[o + AY] = y; p[o + AZ] = z;
    this.pole(0.7, -0.8, 0);
    return this;
  }
  hand(fx: number, fy: number, fz: number, ux: number, uy: number, uz: number) {
    const p = this.p, o = this.o, k = this.k;
    p[o + FX] = fx * k; p[o + FY] = fy; p[o + FZ] = fz; p[o + UX] = ux * k; p[o + UY] = uy; p[o + UZ] = uz;
    return this;
  }
  pole(x: number, y: number, z: number) { this.p[this.o + PX] = x * this.k; this.p[this.o + PY] = y; this.p[this.o + PZ] = z; return this; }
  fingers(open: number, point = 0, thumb = 0) { this.p[this.o + OPEN] = open; this.p[this.o + POINT] = point; this.p[this.o + THUMB] = thumb; return this; }
  onHead(k = 1) { this.p[this.o + AHEAD] = k; return this; }
  /** Raised fist, palm forward-in. */
  fist(side: number, w: number, x: number, y: number, z: number, tilt = 0) {
    return this.arm(side, w, x, y, z).hand(tilt, 1, -0.15, -1, 0, -0.1).pole(0.8, -0.7, -0.15);
  }
  /** Open hand up, palm forward. */
  open(side: number, w: number, x: number, y: number, z: number, tilt = 0.2) {
    return this.arm(side, w, x, y, z).hand(tilt, 1, -0.1, -1, tilt, 0).pole(1, -0.6, -0.1).fingers(w);
  }
  /** Standard wide spread for both arms. */
  spread(w: number, lift: number, flap = 0) {
    for (let s = -1; s <= 1; s += 2) this.arm(s, w, 0.62, 0.8 + lift + flap, 0.12).hand(1, 0.2 + lift * 2 + flap * 3, -0.1, 0, 0.2, -1).pole(0, -1, 0.4).fingers(w);
    this.p[SPREAD] += w;
    return this;
  }
}

/** Fast but eased throw stroke. */
const launch = (x: number) => smooth(1 - (1 - clamp01(x * 0.8)) ** 1.7);
const loop = (fn: GestureFn): GestureDef => ({ fn, len: 0 });
const once = (len: number, fn: GestureFn): GestureDef => ({ fn, len });
const anti = (t: number, d = 0.16) => S(clamp01(t / d) * Math.PI);

export const GESTURES: Record<string, GestureDef> = {
  none: loop(() => {}),

  // ---------- celebration ----------
  fistPump: loop((g, c) => {
    // One big pump, a quicker smaller one, then ease off.
    const t = c.t % 2.2, a = anti(t, 0.16), up = win(t, 0.05, 0.3, 1.6, 2.15);
    const b1 = win(t, 0.45, 0.6, 0.68, 0.98), b2 = win(t, 0.98, 1.08, 1.13, 1.45), b = Math.max(b1, 0.6 * b2);
    g.body(0.14 * a + (-0.25 + 0.4 * b) * up, 0.35 * up + 0.12 * b, 0.16 * up - 0.12 * b).head(-0.18 * up + 0.3 * b, -0.25 * up, 0.08 * up)
      .shrug(-0.4 * up, 1.4 * up - 1.2 * b).hips(-0.015 * up, 0.02 * up * (1 - b), 0).set(CRUSH, a + 0.6 * b);
    g.fist(1, up, 0.47, 1.15 - 0.18 * b1 - 0.1 * b2, 0.04, 0.35).pole(1, -0.5, -0.2);
    g.joy(up, b);
  }),
  smallFistPump: loop((g, c) => {
    // One restrained pump, then quiet holds when the emote persists.
    const t = c.t % 4.2, e = win(t, 0, 0.28, 1.3, 1.8), a = anti(t, 0.16), b = win(t, 0.55, 0.7, 0.9, 1.4);
    const n = win(t, 2.2, 2.4, 2.5, 2.9);
    g.body(0.1 * a - 0.2 * e + 0.32 * b, -0.2 * e + 0.4 * b, 0.12 * e - 0.06 * b).head(-0.14 * e + 0.3 * b + 0.2 * n, -0.35 * e, 0.08 * e)
      .shrug(-0.3 * e, 1.2 * e - 1.0 * b).hips(-0.01 * e, 0.015 * e * (1 - b), 0).set(CRUSH, 0.5 * b);
    // Held out beside the shoulder and pulled down toward the ribs.
    g.arm(1, e, 0.48 - 0.05 * b, 1.04 - 0.15 * b, -0.04 + 0.04 * b).hand(0.3 - 0.3 * b, 1, -0.3, -1, 0.2, 0).pole(1, -0.7, 0.2 * b - 0.1);
    g.joy(0.5 * e, b);
    g.mood(JOY, 0.4);
  }),
  doubleFistPump: loop((g, c) => {
    const t = c.t, a = anti(t), up = ramp(t, 0.04, 0.36), u = t % 2.2;
    const b = Math.max(win(u, 0.3, 0.45, 0.52, 0.9), 0.7 * win(u, 0.9, 1.0, 1.05, 1.4));
    g.body(0.14 * a - 0.14 + 0.26 * b, 0.12 * S(t * 1.1), S(t * 1.3) * 0.06).head(-0.2 + 0.32 * b).shrug(1.2 - 1.2 * b).hips(0, 0.025 * (1 - b), 0).set(CRUSH, 0.6 * b);
    for (let s = -1; s <= 1; s += 2) g.fist(s, up, 0.44 + 0.04 * b, 1.15 - 0.25 * b, 0.06 - 0.04 * b, 0.35);
    g.joy(smooth(t * 4), b);
  }),
  bothFistsUp: loop((g, c) => {
    const t = c.t, up = ramp(t, 0.05, 0.4), b = 0.5 + 0.5 * S(t * 7), sw = S(t * 2.2);
    g.body(0.1 * anti(t) - 0.12, 0.1 * sw, 0.07 * sw).head(-0.2 + 0.05 * b, 0.25 * sw).shrug(0.7);
    g.fist(-1, up, 0.4 + 0.03 * sw, 1.17 + 0.03 * b, 0.05, 0.4).fist(1, up, 0.4 - 0.03 * sw, 1.17 + 0.03 * b, 0.05, 0.4);
    g.joy(smooth(t * 4), b);
  }),
  fistRaise: loop((g, c) => {
    const t = c.t, up = ramp(t, 0.05, 0.38), b = win(t % 2, 0.6, 0.75, 0.85, 1.3), sw = S(t * 1.7);
    g.body(0.14 * anti(t, 0.2) - 0.16 + 0.12 * b, -0.25 + 0.1 * sw, 0.14).head(-0.2 + 0.15 * b, -0.35, 0.1).shrug(-0.5, 1.4).hips(-0.015, 0.025, 0);
    g.fist(1, up, 0.46, 1.17 - 0.06 * b, 0.1, 0.4);
    g.joy(smooth(t * 4), 0.5 + 0.4 * b);
  }),
  armsUp: loop((g, c) => {
    const t = c.t, up = ramp(t, 0.05, 0.4), b = pulse(t * 2.2), sw = S(t * 2.6);
    g.body(0.15 * anti(t) - 0.16 + 0.1 * b, 0.1 * S(t * 1.1), 0.13 * sw).head(-0.2 + 0.1 * b, 0.2 * S(t * 1.1), 0.12 * sw).shrug(1.2).hips(0, 0.02 * b, 0);
    g.open(-1, up, 0.46 + 0.04 * sw, 1.13 + 0.05 * b, 0.06, 0.55 + 0.2 * b).open(1, up, 0.46 - 0.04 * sw, 1.13 + 0.05 * b, 0.06, 0.55 + 0.2 * b);
    g.joy(smooth(t * 4), b).set(JAW, 0.3 * pulse(t * 5)).set(SPREAD, 0.7 * up);
  }),
  wave: loop((g, c) => {
    const t = c.t, up = ramp(t, 0.05, 0.4), w = S((t - 0.2) * 9);
    g.body(-0.08, -0.2, 0.1).head(-0.05, CAM * 0.8, -0.12).shrug(-0.3, 0.9);
    g.open(1, up, 0.47 + 0.07 * w, 1.08, 0.04, 0.3 + 0.45 * w);
    g.joy(smooth(t * 4), 0.5 + 0.4 * w);
  }),
  pointAhead: loop((g, c) => {
    const t = c.t, e = ramp(t, 0, 0.5), snap = back((t - 0.12) / 0.25), b = pulse(t * 2);
    g.body(0.05 * anti(t) + 0.1, 0.16, 0.03).head(-0.02 + 0.06 * b, -0.05).set(PROTRACT, 0.6);
    g.arm(1, e, 0.22, mix(0.75, 0.98, snap) + 0.02 * b, -0.28).hand(0.05, 0.35, -1, -0.3, 1, 0.3).pole(0.6, -1, 0).fingers(0, e);
    g.joy(e, b);
  }),
  thumbsUp: loop((g, c) => {
    const t = c.t % 4, e = win(t, 0, 0.35, 3, 3.5), b = pulse(t * 1.5) * (1 - ramp(t, 1.3, 1.5));
    g.body(0.02, -0.12 * e, 0.03 * e).head(0.1 * b, CAM * e, -0.08 * e);
    g.arm(1, e, 0.3, 0.86 + 0.04 * b, -0.12).hand(0.5, 0.1, -1, 0, 1, 0).pole(0.8, -1, 0).fingers(0, 0, e);
    g.joy(0.7 * e, b);
  }),
  nod: loop((g, c) => {
    const t = c.t % 2.6, e = ramp(c.t, 0, 0.3), b = pulse(t * 2.4) * (1 - ramp(t, 0.8, 0.85));
    g.head(0.26 * b, CAM * 0.6 * e).body(0.04 * b).mood(JOY, 0.5).set(BEAT, b);
  }),
  shout: loop((g, c) => {
    const t = c.t, e = back((t - 0.12) / 0.3), b = 0.5 + 0.5 * S(t * 14);
    g.body(0.1 * anti(t, 0.2) - 0.14, 0, 0).head(-0.32 * e).shrug(0.6).set(ELBOWOUT, 0.8);
    g.joy(1, b).set(JAW, 0.6);
  }),
  bow: loop((g, c) => {
    const t = c.t % 3.2, side = Math.floor(c.t / 3.2) % 2 ? 1 : -1;
    const bow = win(t, 0.45, 0.95, 1.45, 2.0), flair = win(t, 0, 0.4, 2.6, 3.1);
    g.body(0.6 * bow - 0.1 * (1 - bow) * flair, side * 0.45 * flair, 0).head(0.3 * bow - 0.15 * (1 - bow) * flair, side * 0.5 * flair, side * 0.08).set(PROTRACT, 0.4);
    // One hand on the belly, the other swept out to the crowd.
    g.arm(-side, flair, 0.02, 0.64, -0.04).hand(-1, -0.2, -0.2, 0, -0.3, -1).pole(1, -0.4, -0.2).fingers(0.7 * flair);
    g.arm(side, flair, 0.62, 0.92 + 0.12 * (1 - bow) - 0.05 * bow, -0.05).hand(1, 0.35 + 0.4 * (1 - bow), -0.3, 0, 0.6, 1).pole(0.2, -1, 0.2).fingers(flair);
    g.joy(1, (1 - bow) * flair * 0.8);
    g.p[JAW] *= 1 - bow;
  }),
  wingsOut: loop((g, c) => {
    const t = c.t, e = ramp(t, 0.1, 0.45), sw = S(t * 1.8);
    g.body(0.12 * anti(t, 0.22) - 0.1, 0.08 * sw, 0.16 * sw).head(-0.2, 0.2 * sw, 0.15 * sw);
    g.spread(clamp01(e), 0.08, 0.05 * S(t * 4));
    g.joy(1, 0.5 + 0.4 * S(t * 4));
  }),
  cackle: loop((g, c) => {
    const t = (c.t % 3.4), e = win(t, 0.05, 0.4, 2.3, 2.9), h = 0.5 + 0.5 * S(t * 26);
    g.body(0.1 * anti(t, 0.2) - 0.16 * e + 0.04 * h * e).head(-0.55 * e + 0.1 * h * e, 0.15 * S(c.t)).shrug(0.5 * h * e);
    g.joy(0.8, h * e); g.p[JAW] = e * (0.35 + 0.65 * h);
  }),
  crow: loop((g, c) => {
    const t = c.t % 3.6, a = win(t, 0, 0.3, 0.35, 0.6), e = win(t, 0.4, 0.7, 2.5, 3.1), f = S(t * 16);
    g.body(0.25 * a - 0.2 * e).head(0.2 * a - 0.6 * e, 0, 0.06 * f * e).shrug(0.6 * e).hips(0, 0.025 * e, 0);
    g.spread(e, 0.22, 0.06 * f);
    g.joy(0.8 + 0.2 * e, 0.5 + 0.5 * f); g.p[JAW] = e;
  }),
  shyPeek: loop((g, c) => {
    const t = c.t % 5, d = win(t, 0.1, 0.7, 1.9, 2.6), pk = win(t, 2.6, 3.2, 4.3, 4.95);
    g.body(0.4 * d + 0.08 * pk, 0, -0.04 * pk).head(0.5 * d - 0.08 * pk, -0.55 * pk, -0.15 * pk).shrug(0.7 * d).set(PROTRACT, 0.6 * d);
    for (let s = -1; s <= 1; s += 2) g.arm(s, d * 0.95, 0.13, 0.86, -0.06).hand(-0.3, 1, -0.1, -0.3, 0, 1).pole(0.4, -1, -0.3);
    g.open(1, pk, 0.36 + 0.03 * S(t * 8), 0.95, -0.05);
    if (d > 0) g.arm(1, d * 0.95, 0.13, 0.86, -0.06).hand(-0.3, 1, -0.1, -0.3, 0, 1).pole(0.4, -1, -0.3);
    g.mood(JOY, 0.5).set(SQUINT, 0.5 * d).set(CREST, pk).set(BEAT, pk * (0.5 + 0.5 * S(t * 8))).set(EXCITE, 0.4 * pk);
  }),
  rock: loop((g, c) => {
    const t = c.t, e = ramp(t, 0, 0.4), r = S(t * 4.5), k = pulse(t * 4);
    g.body(-0.06 * e, 0.1 * r * e, 0.22 * r * e).head(-0.1 * e, 0, 0.2 * r).hips(-0.03 * r * e, 0.01 * Math.abs(r) * e, 0);
    for (let s = -1; s <= 1; s += 2) g.fist(s, e, 0.48, 1.0 + 0.1 * r * s, -0.05, 0.5);
    g.joy(e, k); g.p[CLAW] = k;
  }),
  drumSpin: loop((g, c) => {
    const t = c.t, e = ramp(t, 0.05, 0.4), b = pulse(((t % 2.4)) * 1.25), sw = S(t * 3);
    g.body(0.08 * anti(t) - 0.08 * e + 0.06 * b, 0.12 * sw, 0.1 * sw).head(-0.3 * b, 0.25 * sw).shrug(b, b).hips(0, 0.02 * b, 0);
    for (let s = -1; s <= 1; s += 2) g.fist(s, e, 0.46, 1.05 + 0.1 * b, 0.0, 0.5);
    g.set(EFFORT, b * e).joy(e, b);
  }),
  flex: loop((g, c) => {
    const t = c.t % 4, e = win(t, 0.05, 0.45, 3.0, 3.6), b = pulse(t * 1.6);
    g.body(-0.12 * e, 0.25 * S(t * 2) * e).head(-0.08 * e, S(t * 2) * 0.4 * e).shrug(0.5 * b * e);
    for (let s = -1; s <= 1; s += 2) g.arm(s, e, 0.42 - 0.04 * b, 1.02, 0.1).hand(-0.2, 1, -0.2, 0, 0.2, 1).pole(1, -0.2, 0);
    g.set(EFFORT, e).joy(0.8 * e, b);
  }),

  // ---------- defeat ----------
  slump: loop((g, c) => {
    const t = c.t, e = ramp(t, 0.1, 1.0), sigh = pulse((t + c.seed) / 4), sh = S(t * 6) * 0.22 * win(t, 0.2, 0.4, 1.1, 1.5);
    g.body(0.3 * e - 0.04 * sigh * e, 0, 0.03 * e).head(0.42 * e - 0.1 * sigh * e, sh - 0.1 * e, 0.06 * e).shrug(-0.8 * e + 0.9 * sigh * e).set(PROTRACT, 0.8 * e).set(ELBOWOUT, -0.5 * e);
    g.gloom(e);
  }),
  wheelSlump: loop((g, c) => {
    const t = c.t, e = ramp(t, 0.1, 0.9), sob = pulse(t / 3.5);
    g.body(0.62 * e - 0.05 * sob).head(0.5 * e, 0.25 * e, 0.1).shrug(0.3 + 0.5 * sob);
    g.set(ELBOWOUT, 1.4 * e).set(PROTRACT, -0.8 * e);
    g.gloom(e);
  }),
  shrug: loop((g, c) => {
    const t = c.t % 4.5, e = win(t, 0.2, 0.7, 1.8, 2.5), rest = ramp(c.t, 0, 0.8);
    g.body(0.15 * rest - 0.15 * e).head(0.25 * rest - 0.3 * e, -0.3 * e + 0.2 * S(t * 7) * win(t, 2.6, 2.8, 3.4, 3.7), -0.15 * e).shrug(1.2 * e - 0.5 * rest);
    for (let s = -1; s <= 1; s += 2) g.arm(s, e, 0.42, 0.72, -0.1).hand(0.7, 0.3, -0.7, 0.6, 0, 0.7).pole(0.2, -1, 0.2).fingers(e);
    g.gloom(rest);
  }),
  sigh: loop((g, c) => {
    const t = c.t % 4, look = win(t, 0.1, 0.7, 1.3, 1.9), e = ramp(c.t, 0, 0.6);
    g.body(mix(0.25, -0.12, look) * e).head(mix(0.35, -0.5, look) * e, 0.15 * S(c.t * 0.8)).shrug(mix(-0.7, 0.8, look) * e);
    g.gloom(e).set(JAW, 0.4 * (1 - look) * win(t, 1.3, 1.6, 2.2, 2.8));
  }),
  headInHand: loop((g, c) => {
    const t = c.t, e = ramp(t, 0.1, 0.9);
    g.body(0.3 * e).head(0.35 * e, S(t * 2.2) * 0.12 * e).shrug(-0.5 * e, 0.3 * e);
    g.arm(1, e, 0.09, 0.94, -0.06).hand(-0.3, 1, 0.3, -1, 0, -0.2).pole(0.5, -1, -0.2).fingers(0.6 * e).onHead();
    g.gloom(e);
  }),

  // ---------- selection ----------
  visorTap: loop((g, c) => {
    // Elbow out level with the shoulder, two fingers in to the temple of the visor, then a small flick away.
    const t = c.t % 2.8, e = win(t, 0.03, 0.35, 1.6, 2.1);
    const tap = Math.max(win(t, 0.4, 0.52, 0.6, 0.74), win(t, 0.8, 0.9, 0.98, 1.1)), out = easeOut((t - 1.1) / 0.25);
    g.body(0.08 * anti(t, 0.18) - 0.12 * e, -0.22 * e, 0.07 * e).head(0.12 * tap - 0.04 * e, CAM * ramp(c.t, 0, 0.4), 0.06 * e - 0.1 * tap).shrug(-0.3 * e, 1.0 * e);
    const tx = mix(0.275 - 0.025 * tap, 0.4, out), ty = mix(0.93, 1.03, out), tz = mix(-0.06 + 0.015 * tap, -0.04, out);
    g.arm(1, e, tx, ty, tz).hand(mix(-0.8, 0.45, out), mix(0.6, 0.9, out), mix(0.3, -0.1, out), mix(-0.5, -1, out), mix(-0.6, 0.4, out), mix(0.1, -0.2, out))
      .pole(1, mix(0.05, -0.4, out), -0.1).fingers(0, e).onHead(mix(0.8, 0.2, out));
    g.mood(JOY, 0.5 * e).set(BEAT, tap).set(EXCITE, 0.4 * e);
  }),
  salute: loop((g, c) => {
    const t = c.t % 3, e = win(t, 0.15, 0.42, 2.0, 2.35), a = anti(t, 0.2);
    g.body(0.05 * a - 0.08 * e, -0.1 * e).head(0.08 * win(t, 0.5, 0.6, 0.7, 0.9), CAM * ramp(c.t, 0, 0.3)).shrug(0, 0.5 * e);
    g.arm(1, e, 0.24, 1.0, 0.0).hand(-0.85, 0.5, 0.1, 0, -0.3, -1).pole(1, -0.15, -0.1).fingers(e).onHead(0.8);
    g.set(EFFORT, win(t, 0.35, 0.45, 0.6, 1)).set(EXCITE, e).set(BEAT, win(t, 0.4, 0.5, 0.7, 1.2)).mood(JOY, 0.6 * e);
  }),
  shakeOff: loop((g, c) => {
    const t = c.t % 3.2, sh = win(t, 0.1, 0.3, 0.9, 1.25), r = S(t * 38) * sh, grin = win(t, 1.1, 1.4, 2.5, 3.1);
    g.body(0.12 * sh - 0.08 * grin, 0.22 * r, -0.12 * r).head(-0.1 * grin, -0.4 * r + CAM * grin, 0.35 * S(t * 38 - 1) * sh - 0.12 * grin).shrug(0.6 * sh, 0.6 * r);
    g.set(SQUINT, 0.8 * sh).set(EARBACK, sh).set(EXCITE, Math.max(sh, grin)).set(BEAT, grin);
    g.mood(JOY, grin).set(JAW, 0.45 * grin);
  }),
  tiltNod: loop((g, c) => {
    const t = c.t % 3.2, t1 = win(t, 0.15, 0.3, 0.75, 0.9), t2 = win(t, 0.85, 1.0, 1.45, 1.6), n = win(t, 1.75, 1.9, 2.0, 2.4);
    g.head(-0.05 + 0.4 * n, CAM * ramp(c.t, 0, 0.25), 0.35 * t1 - 0.35 * t2).body(0.08 * n - 0.04);
    g.set(BEAT, n).set(CREST, 0.5 * (t1 - t2) + n).set(BROW, t1);
  }),
  slowBlink: loop((g, c) => {
    const t = c.t % 3.6, bl = win(t, 0.3, 0.7, 1.0, 1.4), snap = win(t, 1.6, 1.75, 2.6, 3.3);
    g.body(0.15 * (1 - snap) * ramp(c.t, 0, 0.4) - 0.1 * snap).head(0.15 * bl - 0.15 * snap, CAM * 0.7);
    g.set(SQUINT, bl - 0.2 * snap).set(EARBACK, 0.5 * (1 - snap)).set(BROW, snap);
    g.spread(snap * (1 + 0.3 * win(t, 1.7, 1.8, 1.85, 2.1)), 0.05, 0.015 * S(t * 20));
    g.p[ARML + AW] = g.p[ARMR + AW] = snap; g.p[SPREAD] = snap;
    g.set(EXCITE, snap).set(BEAT, snap).mood(JOY, snap * 0.7);
  }),
  chestPuff: loop((g, c) => {
    const t = c.t % 3, a = win(t, 0, 0.2, 0.25, 0.4), e = win(t, 0.3, 0.55, 2.2, 2.9);
    g.body(0.12 * a - 0.22 * e, 0.15 * S(t * 3) * e).head(-0.35 * e + 0.08 * S(t * 12) * e, CAM * 0.8).shrug(0.8 * e).set(PROTRACT, -1 * e).set(ELBOWOUT, 1.6 * e).hips(0, 0.02 * e, 0);
    g.set(CREST, 1.3 * e).set(SPREAD, 0.35 * e).set(EFFORT, e);
    g.joy(e, win(t, 0.9, 1.0, 1.5, 1.7));
  }),
  pointCollar: loop((g, c) => {
    const t = c.t % 3.6, pt = win(t, 0.15, 0.4, 1.3, 1.65), col = win(t, 1.45, 1.85, 2.7, 3.2), snap = win(t, 0.35, 0.5, 0.6, 1.0), adj = pulse((t - 1.9) * 3) * (t > 1.9 && t < 2.57 ? 1 : 0);
    const look = ramp(c.t, 0, 0.35);
    g.body(0.1 * anti(t, 0.2) - 0.08 * pt - 0.05 * col, -0.05 * pt, -0.06 * pt).head(0.05 * snap - 0.15 * col, CAM * look + 0.3 * adj * col, -0.1 * pt);
    const tug = 0.03 * adj;
    g.arm(-1, col, 0.1, 0.7 + tug, 0.02).hand(-0.3, 1, 0.4, -0.2, -0.3, 1).pole(0.8, -1, -0.2);
    if (col > 0 || pt > 0) {
      const m = smooth((t - 1.4) / 0.4);
      g.arm(1, Math.max(pt, col, win(t, 1.2, 1.25, 1.8, 1.9)), mix(0.44, 0.12, m), mix(0.88 + 0.04 * snap, 0.72 + tug, m), mix(-0.18 - 0.06 * snap, 0.02, m))
        .hand(mix(0.6, -0.3, m), mix(0.2, 1, m), mix(-1, 0.4, m), mix(-0.3, -0.2, m), mix(1, -0.3, m), mix(0, 1, m)).pole(0.8, -1, -0.2).fingers(0, pt);
    }
    g.joy(0.8, Math.max(snap, adj));
  }),
  shoulderRoll: loop((g, c) => {
    const t = c.t % 3.2, e = win(t, 0.1, 0.35, 1.5, 1.8), ph = (t - 0.1) * 8, grip = win(t, 1.7, 2.0, 2.6, 3.1);
    g.body(-0.06 * e + 0.16 * grip, 0.1 * S(ph) * e, 0.05 * S(ph) * e).head(-0.05 * grip, CAM * (1 - 0.5 * grip) * ramp(c.t, 0, 0.3), -0.18 * C(ph * 0.5) * e);
    g.body(0.1 * C(ph) * e, 0.12 * S(ph) * e, 0.06 * S(ph) * e).shrug(1.6 * S(ph) * e, -1.6 * S(ph) * e).set(PROTRACT, 1.4 * C(ph) * e + 0.4 * grip).set(ELBOWOUT, 1.2 * grip + 0.6 * e).set(EFFORT, grip).set(BEAT, grip);
    g.p[ARMR + OPEN] = 0.6 * win(t, 1.55, 1.7, 1.75, 1.9); g.p[ARML + OPEN] = g.p[ARMR + OPEN];
  }),
  slowNod: loop((g, c) => {
    const t = c.t % 3.6, n = win(t, 0.6, 1.3, 1.5, 2.4);
    g.head(0.1 + 0.32 * n, CAM * 0.7 * ramp(c.t, 0, 0.8), -0.08).body(0.14 * n).shrug(0.3 * n).set(SQUINT, 0.5 * n).set(BEAT, n);
  }),
  clawClick: loop((g, c) => {
    const t = c.t % 3.4, e = win(t, 0.1, 0.6, 2.6, 3.3), k = pulse((t - 0.6) * 1.5);
    g.body(-0.05 * e, -0.12 * e, 0.05 * S(t * 4.7) * e).head(0, CAM * e).set(CLAW, (1 - k) * e).set(BEAT, k * e).set(EXCITE, 0.5 * e);
    for (let s = -1; s <= 1; s += 2) g.fist(s, e, 0.46, 0.98 + 0.04 * k, -0.08, -0.2);
  }),

  // ---------- hits ----------
  recoil: loop((g, c) => {
    const t = c.t, k = win(t, 0, 0.06, 0.22, 0.5), fw = win(t, 0.35, 0.52, 0.65, 1.15), wob = Math.exp(-t * 2.5);
    g.body(-0.4 * k + 0.4 * fw, 0.35 * k * c.dir - 0.15 * fw * c.dir, 0.25 * k * c.dir + 0.1 * S(t * 9) * wob * c.dir)
      .head(-0.55 * k + 0.5 * fw, 0.4 * k * c.dir + 0.3 * S(t * 14) * win(t, 0.55, 0.7, 0.9, 1.2), 0.2 * S(t * 9 - 1) * wob)
      .shrug(1.3 * k + 0.8 * fw).hips(0, 0.03 * k, 0.02 * k).set(CRUSH, fw).set(ELBOWOUT, 1.2 * k);
    g.alarm(1 - 0.6 * ramp(t, 0.4, 1.2)).set(EFFORT, k);
  }),
  headShake: loop((g, c) => {
    // Jolt sideways, fold over, then one deliberate shake.
    const t = c.t, k = win(t, 0, 0.06, 0.18, 0.38), fw = win(t, 0.26, 0.4, 0.46, 0.8), u = clamp01((t - 0.5) / 0.62), hold = win(t, 0.5, 0.6, 0.95, 1.2);
    g.body(-0.35 * k + 0.3 * fw + 0.08 * hold, 0.45 * k * c.dir + 0.1 * S(u * TAU), 0.3 * k * c.dir - 0.08 * fw * c.dir)
      .head(-0.45 * k + 0.3 * fw + 0.08 * hold, 0.3 * k * c.dir + 0.7 * S(u * TAU) * (1 - 0.25 * u), 0.3 * k * c.dir)
      .shrug(1.2 * k, 0.4 * k + fw).hips(-0.02 * k * c.dir, 0.03 * k, 0).set(CRUSH, fw).set(ELBOWOUT, fw);
    g.set(FEAR, k).set(EXCITE, Math.max(k, fw)).set(BEAT, u > 0 && u < 1 ? S(u * Math.PI) : 0);
  }),
  duck: loop((g, c) => {
    const t = c.t, e = ramp(t, 0, 0.1) * (1 - 0.5 * ramp(t, 0.8, 1.4));
    g.body(0.4 * e).head(0.3 * e, 0.2 * c.dir * e, 0.1 * c.dir).shrug(1.2 * e).set(PROTRACT, 0.8).set(ELBOWOUT, -0.4).hips(0, -0.01 * e, 0);
    g.alarm(e).set(EARBACK, 0.4).set(SQUINT, 0.3 * e);
  }),
  ruffle: loop((g, c) => {
    const t = c.t, k = win(t, 0, 0.06, 0.4, 1.0), sh = S(t * 45) * k;
    g.body(-0.15 * k, 0.12 * sh, 0.06 * sh).head(-0.25 * k, -0.3 * sh).shrug(1.3 * k).set(ELBOWOUT, 1.5 * k).hips(0, 0.02 * k, 0);
    g.alarm(k); g.p[CREST] = 1.5 * k; g.p[SPREAD] = 0.6 * k; g.p[SQUINT] = 0;
  }),
  disbelief: loop((g, c) => {
    const t = c.t, e = ramp(t, 0, 0.14) * (1 - ramp(t, 0.75, 1.15));
    g.body(-0.15 * e, 0.2 * c.dir * e).head(-0.25 * e, 0.5 * c.dir * e + 0.1 * S(t * 14) * e).shrug(e);
    for (let s = -1; s <= 1; s += 2) g.arm(s, e, 0.6, 0.9 + 0.03 * S(t * 12), -0.02).hand(0.6, 0.8, -0.2, 1, -0.6, 0.3).pole(0.3, -1, 0.3).fingers(e);
    g.alarm(e);
  }),
  flail: loop((g, c) => {
    const t = c.t, e = ramp(t, 0, 0.12);
    g.body(-0.1 * e, 0.15 * S(t * 9), 0.12 * S(t * 7)).head(-0.2, 0.3 * S(t * 8));
    for (let s = -1; s <= 1; s += 2) g.open(s, e, 0.45 + 0.06 * C(t * 13 + s), 1.05 + 0.1 * S(t * 13 + s * 1.5), 0.0 + 0.08 * C(t * 13 + s));
    g.alarm(e);
  }),
  wheelSlap: loop((g, c) => {
    const t = c.t, k = win(t, 0, 0.07, 0.15, 0.4), lift = win(t, 0.3, 0.55, 0.6, 0.72), hitw = win(t, 0.7, 0.75, 0.8, 1.1);
    g.body(-0.12 * k + 0.14 * hitw, 0.08 * hitw, -0.04 * hitw).head(-0.2 * k + 0.25 * (lift + hitw), -0.15 * lift).shrug(0, 0.6 * lift);
    g.arm(1, lift, 0.26, 0.86, -0.08).hand(-0.2, 0.6, -1, -1, 0, 0.2);
    g.set(EFFORT, hitw).set(FEAR, k).set(BROW, -1).set(BEAT, hitw).set(EXCITE, Math.max(k, hitw));
  }),
  curl: loop((g, c) => {
    const t = c.t, e = ramp(t, 0, 0.14);
    g.body(0.6 * e).head(0.75 * e, -0.3 * e).shrug(1.2 * e).set(PROTRACT, 1);
    g.arm(1, e, 0.02, 0.86, -0.1).hand(-1, 0.3, 0, 0, 1, 0).pole(1, 0.1, -0.4);
    g.alarm(e); g.p[SQUINT] = 0.95 * e; g.p[JAW] = 0;
  }),
  guard: loop((g, c) => {
    const t = c.t, e = ramp(t, 0, 0.12);
    g.body(0.35 * e, 0.3 * e, 0.08 * e).head(0.35 * e, 0.45 * e, 0.1);
    g.arm(1, e, -0.02, 1.02, -0.1).hand(-1, 0.3, 0, 0, 0.3, -1).pole(1, 0.2, -0.5).fingers(0.8 * e);
    g.alarm(e); g.p[SQUINT] = 0.9;
  }),
  retract: loop((g, c) => {
    const t = c.t, e = ramp(t, 0, 0.08);
    g.body(0.1 * e, 0, 0.08 * S(t * 30) * Math.exp(-t * 4)).head(0.3 * e).hips(0, -0.015 * e, 0).shrug(-1 * e).set(ELBOWOUT, -1);
    g.alarm(e); g.p[CLAW] = -0.2 * e; g.p[RETRACT] = e;
  }),
  squawk: loop((g, c) => {
    const t = c.t, k = win(t, 0, 0.11, 0.5, 1.1);
    g.body(-0.18 * k + 0.1 * win(t, 0.8, 1.0, 1.1, 1.4)).head(-0.45 * k, 0.3 * c.dir * k).hips(0, 0.025 * k * (1 - ramp(t, 0.2, 0.5)), 0).shrug(k);
    g.spread(0.8 * k, 0.15, 0.08 * S(t * 28));
    g.alarm(k); g.p[JAW] = k; g.p[CREST] = k; g.p[BEAT] = k;
  }),
  daze: loop((g, c) => {
    const t = c.t, k = win(t, 0, 0.07, 0.2, 0.6), d = ramp(t, 0.1, 0.4);
    g.body(-0.15 * k + 0.08 * S(t * 7) * d, 0.2 * S(t * 23) * k, 0.1 * C(t * 7) * d).head(-0.2 * k + 0.15 * S(t * 8) * d, 0.45 * S(t * 30) * k + 0.2 * S(t * 5) * d, 0.25 * C(t * 8) * d);
    g.shrug(0.8 * C(t * 20) * k, -0.8 * C(t * 20) * k).alarm(Math.max(k, 0.6 * d)).set(BEAT, 0.5 + 0.5 * S(t * 25)).set(EXCITE, 1);
  }),

  // ---------- tricks ----------
  trickSpread: once(0.9, (g, c) => {
    const t = c.t, e = win(t, 0.08, 0.24, 0.6, 0.88), a = anti(t, 0.16);
    g.body(0.3 * a - 0.25 * e, 0.3 * c.dir * e, 0.18 * c.dir * e).head(0.2 * a - 0.25 * e, 0.4 * c.dir * e).hips(0, 0.025 * e, 0).set(CRUSH, a);
    g.spread(e, 0.15, 0); g.joy(e, e);
  }),
  trickFist: once(0.9, (g, c) => {
    const t = c.t, e = win(t, 0.08, 0.24, 0.6, 0.88), a = anti(t, 0.16), k = c.dir;
    g.body(0.3 * a - 0.22 * e, 0.45 * k * e, 0.22 * k * e).head(0.2 * a - 0.2 * e, 0.5 * k * e, 0.1 * k).shrug(k < 0 ? 1.2 * e : 0, k > 0 ? 1.2 * e : 0).hips(0, 0.025 * e, 0).set(CRUSH, a);
    g.fist(k, e, 0.5, 1.1, 0.18, 0.5); g.joy(e, e);
  }),
  trickLean: once(0.9, (g, c) => {
    // Sit back and hang one arm out wide, twisting to look over that side.
    const t = c.t, e = win(t, 0.08, 0.26, 0.6, 0.88), a = anti(t, 0.16);
    g.body(0.3 * a - 0.2 * e, -0.55 * e, -0.28 * e).head(0.25 * a - 0.1 * e, -0.9 * e, -0.25 * e).hips(0.025 * e, 0.015 * e, 0).set(CRUSH, a);
    g.arm(1, e, 0.66, 0.74, 0.1).hand(1, -0.1, -0.2, 0, 0.2, -1).pole(0, -1, 0.4).fingers(e);
    g.joy(e, e);
  }),
  trickTuck: once(0.85, (g, c) => {
    const t = c.t, e = win(t, 0, 0.18, 0.5, 0.8);
    g.body(0.42 * e).head(0.35 * e).shrug(0.6 * e).set(ELBOWOUT, -0.8 * e).set(EFFORT, e).set(EXCITE, e).set(EARBACK, e);
  }),

  // ---------- throwing ----------
  overarm: once(0.75, (g, c) => {
    // Wind up beside the head and release out in front of the same shoulder.
    const t = c.t, e = win(t, 0, 0.1, 0.5, 0.75), thr = launch((t - 0.15) / 0.15), wind = win(t, 0, 0.13, 0.15, 0.24);
    const fol = ramp(t, 0.3, 0.5), th = thr * e;
    g.body(-0.25 * wind + 0.3 * th, -0.55 * wind + 0.5 * th, -0.1 * wind + 0.1 * th).head(-0.1 * wind + 0.05 * th);
    g.arm(1, e, mix(0.46, 0.34, thr) + 0.04 * S(thr * Math.PI), 0.98 + 0.1 * S(thr * Math.PI) - 0.1 * fol, mix(0.34, -0.26, thr))
      .hand(mix(0.2, 0.1, thr), mix(1, 0.35 - 0.5 * fol, thr), mix(0.5, -1, thr), mix(-0.5, -1, thr), 0.2, mix(0.7, 0, thr)).pole(1, mix(-0.2, -0.8, thr), mix(0.3, 0, thr)).fingers(th);
    g.set(EXCITE, e).set(BEAT, th).set(EFFORT, e);
  }),
  underarm: once(0.7, (g, c) => {
    const t = c.t, e = win(t, 0, 0.1, 0.46, 0.7), thr = launch((t - 0.14) / 0.16), wind = win(t, 0, 0.12, 0.14, 0.22);
    g.body(0.1 * wind + 0.18 * thr * e, -0.4 * wind + 0.35 * thr * e, -0.1 * e).head(0.05 * e);
    g.arm(1, e, mix(0.46, 0.34, thr), mix(0.56, 0.85, thr) - 0.12 * S(thr * Math.PI), mix(0.3, -0.26, thr))
      .hand(0, mix(-1, 0.4, thr), mix(0.3, -1, thr), mix(0.2, 1, thr), 0.2, -0.3).pole(0.5, -0.5, 1).fingers(thr * e);
    g.set(EXCITE, e).set(BEAT, thr * e);
  }),
  flick: once(0.55, (g, c) => {
    const t = c.t, e = win(t, 0, 0.1, 0.32, 0.55), thr = launch((t - 0.1) / 0.12);
    g.body(0.18 * thr * e, -0.2 * (1 - thr) * e + 0.3 * thr * e, 0.06 * e).head(-0.05 * e);
    g.arm(1, e, mix(0.38, 0.3, thr), mix(0.8, 0.95, thr), mix(-0.02, -0.3, thr)).hand(0, mix(1, 0.2, thr), mix(0.2, -1, thr), -1, 0, 0).pole(0.7, -1, 0).fingers(thr * e);
    g.set(EXCITE, 0.7 * e).set(BEAT, thr * e);
  }),
  lookBack: once(0.8, (g, c) => {
    // Twist the whole torso, keep the elbow high and let go out to the side and back.
    const t = c.t, e = win(t, 0, 0.18, 0.5, 0.8), thr = launch((t - 0.16) / 0.16);
    g.body(0.05 * e, -0.9 * e, 0.06 * e).head(-0.05 * e, -1.3 * e).shrug(0, 0.8 * e);
    g.arm(1, e, mix(0.36, 0.64, thr) + 0.05 * S(thr * Math.PI), mix(0.86, 0.95, thr), mix(-0.08, 0.3, thr)).hand(mix(0.4, 1, thr), 0.35, mix(-0.8, 0.3, thr), 0, 1, 0).pole(mix(0.5, 0, thr), -0.6, -0.3 + 0.5 * thr).fingers(thr * e);
    g.set(EXCITE, e).set(BEAT, thr * e);
  }),
  dropBack: once(0.6, (g, c) => {
    const t = c.t, e = win(t, 0, 0.12, 0.36, 0.6), thr = launch((t - 0.1) / 0.16);
    g.body(0, -0.45 * e, -0.1 * e).head(0, -1.1 * e);
    g.arm(1, e, mix(0.42, 0.6, thr), mix(0.72, 0.78, thr), mix(0.0, 0.36, thr)).hand(0.4, -0.8, 0.4, 0, 0.3, -1).pole(1, 0, 0.3).fingers(thr * e);
    g.set(EXCITE, 0.6 * e).set(BEAT, thr * e);
  }),

  // ---------- boost ----------
  brace: once(0.8, (g, c) => {
    const t = c.t, k = win(t, 0, 0.06, 0.18, 0.45), tk = win(t, 0.25, 0.5, 0.6, 0.8);
    g.body(-0.1 * k + 0.05 * tk).head(-0.15 * k).shrug(0.6 * k);
    g.set(EFFORT, Math.max(k, tk)).set(EXCITE, k).set(SQUINT, 0.4 * k).set(EARBACK, k).set(BEAT, k).set(JAW, 0.3 * k);
  }),
  tuck: once(1.3, (g, c) => {
    const t = c.t, e = win(t, 0.5, 0.8, 1.0, 1.3);
    g.body(0.15 * e).head(0.04 * e).set(ELBOWOUT, -0.6 * e).set(CRUSH, 0.4 * e).set(EFFORT, e).set(EXCITE, 0.6 * e).set(SQUINT, 0.3 * e);
  }),
  whoop: once(0.8, (g, c) => {
    const t = c.t, e = win(t, 0, 0.1, 0.5, 0.8);
    g.body(-0.18 * e).head(-0.35 * e).shrug(0.5 * e).set(ELBOWOUT, 0.6 * e);
    g.joy(e, 0.5 + 0.5 * S(t * 18)); g.p[JAW] = e;
  }),
};

/** Suggested names per emote; the first is the generic default. */
export const GESTURES_BY_EMOTE: Record<Exclude<RacerEmote, 'none'>, readonly string[]> = {
  cheer: ['fistPump', 'smallFistPump', 'fistRaise', 'wave', 'pointAhead', 'nod', 'shout'],
  win: ['armsUp', 'doubleFistPump', 'smallFistPump', 'bothFistsUp', 'wave', 'bow', 'wingsOut', 'cackle', 'crow', 'shyPeek', 'rock', 'drumSpin'],
  lose: ['slump', 'wheelSlump', 'shrug', 'sigh', 'headInHand'],
  select: ['wave', 'nod', 'visorTap', 'salute', 'shakeOff', 'tiltNod', 'slowBlink', 'chestPuff', 'pointCollar', 'shoulderRoll', 'slowNod', 'clawClick', 'thumbsUp', 'flex'],
  hit: ['recoil', 'headShake', 'duck', 'ruffle', 'disbelief', 'wheelSlap', 'curl', 'retract', 'squawk', 'guard', 'daze', 'flail'],
  trick: ['trickSpread', 'trickFist', 'trickLean', 'trickTuck'],
  throw: ['overarm', 'underarm', 'flick'],
  throwBack: ['lookBack', 'dropBack'],
  boost: ['brace', 'tuck', 'whoop'],
};

const R = (select: string, win: string, hit: string) => ({ select, win, hit });
export const ROSTER_GESTURES: Record<string, Partial<Record<RacerEmote, string>>> = {
  mika: R('shakeOff', 'armsUp', 'duck'),
  vela: R('tiltNod', 'cackle', 'ruffle'),
  nadia: R('visorTap', 'smallFistPump', 'headShake'),
  dev: R('pointCollar', 'bow', 'disbelief'),
  lumi: R('slowBlink', 'wingsOut', 'guard'),
  kip: R('chestPuff', 'crow', 'squawk'),
  shufen: R('shoulderRoll', 'doubleFistPump', 'wheelSlap'),
  boro: R('slowNod', 'shyPeek', 'curl'),
  brine: R('clawClick', 'rock', 'retract'),
  kilo: R('salute', 'drumSpin', 'daze'),
};

export function resolveGesture(emote: RacerEmote, wanted: string | undefined, racerId: string | null): string {
  if (emote === 'none') return 'none';
  if (wanted && Object.prototype.hasOwnProperty.call(GESTURES, wanted)) return wanted;
  return (racerId && ROSTER_GESTURES[racerId]?.[emote]) || GESTURES_BY_EMOTE[emote][0];
}
