// Drift planning and execution for one driver.
import type { KartState, Tuning } from '../race/kart';
import type { Rng } from '../race/rng';
import { DT, clamp, driftEntry, driftMultAt, gripYawAt, headingOf, hopStickMin, wrapAngle, type DriftCurve, type DriveInput, type Handling } from './handling';
import { dS, idxOf, sampleAngle, sampleArr, type Corner, type NavRoute } from './nav';
import { modeSpec } from './traversal';
import { AI_TUNING } from './tuning';
import type { SkillProfile } from './types';

const D = AI_TUNING.drift;

export class Drifter {
  phase: 'idle' | 'hop' | 'hold' = 'idle';
  corner: Corner | null = null;
  go = false;
  goal = 0;
  start = 0;
  bias = 0;
  time = 0;
  cool = 0;
  dir = 0;
  braking = false;
  /** Seconds of steady proportional steering, for response learning. */
  steady = 0;
  private modulate = false;
  private tight = false;
  private dwell = 0;
  private debt = 0;
  /** Heading deficit in radians accumulated while modulating. */
  private deficit = 0;
  private rate = 0.7;
  private done: Corner | null = null;
  private again = 0;
  /** Estimated charge into the current level, for controllers that do not report progress. */
  private est = 0;
  private lvl = 0;
  /** On water, where travel lags the chassis. */
  private wet = false;

  readonly curve: DriftCurve;
  constructor(private h: Handling, private rng: Rng, curve?: DriftCurve) { this.curve = curve ?? h.curve; }

  /** Stop any drift in progress. A drift merely planned survives when `keep`. */
  reset(keep = true) {
    if (this.phase !== 'idle') { this.cool = Math.max(this.cool, D.cooldown); this.go = false; }
    if (!keep) { this.done = null; this.corner = null; this.go = false; }
    this.phase = 'idle';
    this.debt = 0;
  }

  private plan(c: Corner, r: NavRoute, sk: SkillProfile, flair: number) {
    this.corner = c;
    this.go = false;
    // A drift dropped early may be taken up again in the same corner.
    const retry = c === this.done;
    if (!c.allowed || sk.maxDrift === 0 || (retry && this.again >= D.retries)) return;
    this.again = retry ? this.again + 1 : 0;
    const p = sk.drift >= 0.999 ? 1 : clamp(sk.drift + (flair - 0.5) * 0.15, 0, 1);
    this.go = c.forced || retry || (r.mouthDrift && c === r.corners[0]) || (c.level > 0 && this.rng.chance(p));
    if (!this.go) return;
    this.goal = Math.min(c.level, sk.maxDrift);
    this.modulate = this.goal > 0 && sk.skill >= D.pulseMinSkill;
    const spec = modeSpec(r.route.samples[idxOf(r, c.entry)].mode);
    const pre = D.preLead * c.speed;
    let start = c.entry - pre;
    if (this.goal > 0) {
      // Walk back from a comfortable release point to find the latest start that reaches the goal.
      const end = this.goal === c.level ? c.driftEnd - 0.25 * (c.driftEnd - c.exit) : c.exit;
      let acc = -0.12 * this.rate;
      for (let x = end; x >= Math.min(start, c.driftStart); x -= r.spacing) {
        const y = (sampleArr(r, r.curv, x) * c.dir * c.speed) / spec.driftGrip;
        acc += ((this.modulate ? this.h.chargeRate(Math.max(y, this.h.wideYaw)) : this.h.slowRate + 0.1) * spec.charge * 0.95 * r.spacing) / c.speed;
        start = x;
        if (acc >= this.h.thresholds[this.goal - 1] && x <= c.entry) break;
      }
      start = Math.min(start, c.entry - pre);
    }
    this.start = start - spec.driftEarly * c.speed + this.rng.range(-1, 1) * sk.jitter * c.speed;
    if (this.hard(c, c.speed)) this.start = Math.max(this.start, c.entry - D.hardLead * c.speed);
  }

  /** Whether grip alone is near its limit in this corner at speed `v`. */
  private hard(c: Corner, v: number): boolean {
    return c.forced || (!c.flow && v / c.radius > this.h.gripYaw * (this.wet ? D.wetHardYaw : D.hardYaw));
  }

  /** True when the corner at hand needs its drift at speed `v`. */
  needs(v: number): boolean {
    return !!this.corner && (this.go || this.phase !== 'idle') && this.hard(this.corner, v);
  }

  private candidate(r: NavRoute, s: number, v: number): Corner | null {
    const C = r.corners;
    // Between searches reuse the last answer for a few metres.
    if (this.lookR === r.index && Math.abs(s - this.lookS) < 2) return this.found;
    this.lookR = r.index; this.lookS = s;
    let best: Corner | null = null, bd = -Infinity;
    for (let i = 0; i < C.length; i++) {
      const c = C[i];
      if (!c.allowed) continue;
      const into = dS(r, c.entry, s);
      if (into < c.driftStart - c.entry - v * (D.decideTime + 0.4) || into > (c.exit - c.entry) * (c.forced || c === this.done ? 0.75 : 0.45)) continue;
      if (into > bd) { bd = into; best = c; }
    }
    this.found = best;
    return best;
  }
  private lookR = -1;
  private lookS = 0;
  private found: Corner | null = null;

  /** Direction of a hard corner whose drift is about to start, else 0. */
  approachDir(): number {
    return this.go && this.phase === 'idle' && this.corner && this.hard(this.corner, this.corner.speed) ? this.corner.dir : 0;
  }

  /** True outside a corner or beyond its apex. */
  pastApex(s: number, r: NavRoute): boolean {
    return !this.corner || this.corner.route !== r.index || dS(r, this.corner.apex, s) > 0;
  }

  /** Angle of travel left of the road direction. */
  private lean(k: KartState, r: NavRoute, s: number): number {
    const hd = k.vel.x !== 0 || k.vel.z !== 0 ? headingOf(k.vel.x, k.vel.z) : k.heading;
    return wrapAngle(hd - sampleAngle(r, r.heading, s));
  }

  /** A corner too tight for grip at full speed is being, or is about to be, drifted. */
  get mustDrift() { return !!this.corner?.forced && this.corner.speed < this.h.top * 0.97 && (this.go || this.phase !== 'idle'); }

  /** True while a gentle drift runs inside its line with room to spare. */
  cutsInside(err: number, off: number, lo: number, hi: number) {
    return this.phase === 'hold' && !!this.corner?.flow && err * this.dir < 0 && (this.dir > 0 ? hi - off : off - lo) > 2.5;
  }

  /** Whether the corner ahead will be drifted, for choosing the speed profile. */
  willDrift(r: NavRoute): boolean {
    return this.phase !== 'idle' || (this.go && this.corner?.route === r.index);
  }

  /**
   * Writes drift and steer and returns true when it owns steering this tick.
   * `yaw`: signed yaw rate wanted. `outside`: metres beyond the corridor. `escape`: outward
   * heading near a corridor edge. `roomL`/`roomR`: free metres on each side.
   */
  step(k: KartState, t: Tuning, r: NavRoute, s: number, yaw: number, outside: number, escape: number, roomL: number, roomR: number, sk: SkillProfile, flair: number, blocked: boolean, gain: number, prev: boolean, out: DriveInput): boolean {
    const v = Math.max(1, k.speed);
    this.wet = k.onWater;
    // Slip beyond what this turn stores on water will still swing the path, so take it off the demand.
    const lag = k.ext?.waterSlip || 0;
    if (lag !== 0 && this.phase === 'hold') yaw -= (lag - yaw * D.slipLag) * D.slipComp;
    if (this.cool > 0) this.cool -= DT;
    if (this.corner && this.corner.route !== r.index) this.reset(false);
    if (this.phase === 'idle') {
      if (this.done && Math.abs(dS(r, this.done.apex, s)) > this.done.exit - this.done.entry + 80) this.done = null;
      const c = this.candidate(r, s, v);
      if (!c) { this.corner = null; this.go = false; return false; }
      if (c !== this.corner || (c === this.done && !this.go && this.cool <= 0 && this.again < D.retries)) {
        this.plan(c, r, sk, flair);
        if (this.again > 0 && dS(r, s, c.exit) < v * D.retryLeft) { this.go = false; this.again = D.retries; }
      }
      const hard = this.hard(c, v);
      // Carried in faster than grip can hold: drift even if this corner was to be skipped.
      if (!this.go && hard && !c.forced && c.allowed && sk.maxDrift > 0 && this.cool <= 0 && v / c.radius > this.h.gripYaw && dS(r, s, c.exit) > v * D.retryLeft && (c !== this.done || this.again < D.retries)) {
        this.again = c === this.done ? this.again + 1 : 0;
        this.go = true; this.goal = Math.min(c.level, sk.maxDrift); this.start = c.entry; this.modulate = false;
      }
      // Carrying more speed than grip holds past an outside drop: drift whatever the plan was.
      if (!this.go && !blocked && this.cool <= 0 && r.exposed[idxOf(r, c.apex)] === c.dir && v > this.h.top * 1.05 && (v / c.radius) > this.h.gripYaw * AI_TUNING.drop.needYaw && dS(r, s, c.exit) > v * 0.8 && this.again < 2 && sk.maxDrift > 0) {
        if (c === this.done) this.again++; else this.again = 0;
        this.go = true; this.goal = Math.min(c.level, sk.maxDrift); this.start = Math.min(c.entry, s); this.modulate = false;
      } else if (this.go && r.exposed[idxOf(r, c.apex)] === c.dir && v > this.h.top * 1.1) this.start = Math.min(this.start, c.entry - v * 0.3);
      if (!this.go || blocked || prev || this.cool > 0) return false;
      if (dS(r, s, this.start) > v * this.h.hopTime) return false;
      const left = dS(r, s, c.driftEnd) / v - this.h.hopTime;
      if (!hard && left < this.h.thresholds[0] / (this.again > 0 ? 1 : 0.8)) { this.go = false; this.again = D.retries; return false; }
      const lean = this.lean(k, r, s) * c.dir, room = c.dir > 0 ? roomL : roomR;
      if (k.speed < driftEntry(k, t, this.h) * (1 + D.entryMargin) || k.onOffroad || k.hopping) return false;
      // Just past the inside edge but heading out again, a needed drift may still begin.
      if (outside > 0 && !(hard && room < 0 && lean < 0.03 && outside < D.innerHold)) return false;
      if (!this.h.canDriftBrake && c.speed < this.h.top * 0.98 && v > c.speed + 4) return false;
      // Wait for the turn to begin in case we arrived at an angle.
      if (hard) {
        // Engage only once the road turns, and not while already pointing well inside it.
        const into = dS(r, c.entry, s), ahead = s + v * this.h.hopTime;
        const bend = (wrapAngle(sampleAngle(r, r.heading, ahead + v * 0.3) - sampleAngle(r, r.heading, ahead)) * c.dir) / 0.3;
        if (into < (c.exit - c.entry) * 0.3) {
          if (bend < this.h.gripYaw * D.hardTurn && into < 0) return false;
          const excess = lean - Math.max(0, wrapAngle(sampleAngle(r, r.lineHeading, s) - sampleAngle(r, r.heading, s)) * c.dir) * 0.5;
          if (excess > D.hardAngle && (into < v * 0.15 || excess > D.hardAngle * 1.5)) return false;
        }
        if (yaw * c.dir < this.h.wideYaw * (this.again > 0 ? 1.5 : 0.5) && into < (c.exit - c.entry) * 0.4) return false;
      } else {
        if (room < (c.flow ? 3 : D.minInnerRoom)) return false;
        if (yaw * c.dir < this.h.wideYaw * D.startYaw) return false;
        // Ahead of the bend with little room inside, wait for the road to turn.
        if (dS(r, s, c.entry) > 0 && (c.dir > 0 ? roomL - roomR : roomR - roomL) < 0) return false;
      }
      if (this.again > 0 && yaw * c.dir < this.h.wideYaw * 1.5) return false;
      this.dir = c.dir; this.phase = 'hop'; this.time = 0; this.go = false; this.braking = false; this.done = c;
    }
    const c = this.corner!;
    this.time += DT;
    if (this.phase === 'hop') {
      if (k.driftDir !== 0) {
        this.phase = 'hold'; this.time = 0; this.tight = yaw * k.driftDir > this.h.neutralYaw; this.dwell = 0; this.deficit = 0; this.steady = 0; this.dir = k.driftDir; this.rate = 0.7; this.est = 0; this.lvl = 0;
      } else if (this.time > this.h.hopTime + 0.3) { this.reset(); return false; }
      else {
        out.drift = true;
        const want = (yaw * this.dir) / this.h.gripYaw;
        // Once the direction is latched the stick is free, so the hop adds no unneeded rotation.
        if (this.h.exact && k.hopping && k.driftIntent === this.dir && !c.flow) out.steer = this.dir * clamp(want, -0.5, 1);
        else out.steer = this.dir * clamp(Math.max(want, this.time < 0.02 ? D.hopStick : 0), hopStickMin(t), 1);
        return true;
      }
    }
    if (k.driftDir === 0) { this.reset(); return false; }

    const dir = this.dir, lvl = k.driftLevel, th = this.h.thresholds;
    const mult = driftMultAt(k, this.h) * gain;
    const w = yaw * dir;
    const wide = this.curve.yaw(-1) * mult, fast = this.h.fastStick, fastY = this.curve.yaw(fast) * mult;
    const toExit = dS(r, s, c.exit) / v;
    const toEnd = dS(r, s, c.driftEnd) / v;
    const remain = wrapAngle(c.exitHeading - k.heading) * dir;
    if (lvl !== this.lvl) { this.lvl = lvl; this.est = 0; }
    const cm = k.stats.charge || 1;
    let need = Infinity;
    if (lvl < 3) {
      const span = th[lvl] - (lvl ? th[lvl - 1] : 0);
      const frac = this.h.exact ? k.chargeFrac : clamp(this.est / span, 0, 0.95);
      need = ((1 - frac) * span) / Math.max(0.25, this.rate * cm);
    }
    const chase = lvl < 3 && (lvl < Math.max(1, this.goal) || (sk.skill >= D.greedSkill && lvl < sk.maxDrift && this.goal > 0));
    let release = false;
    if (toExit < 0.1 || (toExit < 0.7 && remain < D.exitAngle && w < this.h.neutralYaw * 0.7)) {
      release = !(chase && (lvl === 0 ? need < toEnd + 0.3 : (lvl < this.goal || need < D.maxStretch) && need < toEnd + 0.1));
    } else if (lvl > 0 && lvl >= this.goal && this.goal < c.level && !this.hard(c, v)) release = true;
    if (lvl >= 3 && toExit < 0.5) release = true;
    const inner = dir > 0 ? roomL : roomR, hard = this.hard(c, Math.max(v, c.speed));
    if (w < -D.wrongYaw * (c.flow ? 2 : 1) && !(c.flow && inner > 2.5)) { this.debt += DT; if (this.debt > (lvl > 0 || hard ? D.slackTime : D.slackTime * 2)) release = true; }
    else this.debt = Math.max(0, this.debt - DT);
    if (toEnd < -0.35) release = true;
    const sm = r.route.samples[idxOf(r, s)];
    const tol = c.flow && lvl === 0 ? D.flowSlack : lvl > 0 ? 0.5 * D.abortOut : r.danger[idxOf(r, s)] ? 0.6 * D.abortOut : (c.forced ? 1.8 : 1.2) * D.abortOut;
    if (hard) {
      const lean = this.lean(k, r, s) * dir;
      // Turned past the exit: stretching on only carries the kart across the road.
      if (toExit < 0.5 && remain < -D.overTurn && w < 0) release = true;
      if (inner < (dir > 0 ? roomR : roomL)) {
        // Judge the inside edge by where the kart is going. Holding a drift that is already
        // leaving that edge keeps the corner drivable.
        // Net sideways travel over the look-ahead, allowing for the road turning the same way
        // and for the cut the racing line itself makes.
        const road = wrapAngle(sampleAngle(r, r.heading, s + v * D.innerLook) - sampleAngle(r, r.heading, s)) * dir;
        const cut = Math.max(0, wrapAngle(sampleAngle(r, r.lineHeading, s) - sampleAngle(r, r.heading, s)) * dir);
        const close = lean - cut * 0.6 - (road - wide * D.innerLook) * 0.5;
        const soon = inner - Math.sin(close) * v * D.innerLook;
        if (close > 0.05 ? soon < -D.innerTol && w < wide && this.time > 0.2 : inner < -D.innerHold) release = true;
      } else if (outside > Math.max(tol, 1.8 * D.abortOut) && w < gripYawAt(k, this.h)) release = true;
    } else {
      const spare = lvl === 0 && inner < 0 && (dir > 0 ? sm.edgeL : sm.edgeR) === 'wall' ? D.innerSpare : 0;
      outside -= spare;
      if (outside > tol || (!c.forced && outside > 0 && escape > 0.3 && this.time > 0.3)) release = true;
    }
    if (blocked) release = true;
    if (release) { this.reset(); return false; }

    let bias = clamp(this.curve.bias(w / mult), -1, 1);
    this.dwell += DT;
    const charging = chase && (lvl < this.goal || need < toEnd + 0.3);
    if (this.modulate && charging && !(hard && inner < 2) && w < fastY && w > wide * (c.flow && lvl === 0 && inner > 4 ? D.flowMod : D.modFloor)) {
      // Swing between fast-charge and counter stick; the heading deficit sets the balance.
      const got = Number.isFinite(k.yawRate) ? k.yawRate * dir : w;
      this.deficit = clamp((this.deficit + (w - got) * DT) * (1 - D.leak * DT), -0.3, 0.3);
      if (this.dwell > D.dwell && (this.tight ? this.deficit < -D.band : this.deficit > D.band)) { this.tight = !this.tight; this.dwell = 0; }
      bias = this.tight ? fast : -1;
      this.steady = 0;
    } else {
      this.tight = bias >= fast; this.deficit = 0; this.dwell = 0;
      this.steady = Math.abs(bias - this.bias) < 0.05 ? this.steady + DT : 0;
    }
    const inst = bias >= fast - 0.01 ? 1 : this.h.exact ? this.h.slowRate : this.h.slowRate + (1 - this.h.slowRate) * Math.max(0, bias);
    this.est += inst * cm * DT;
    this.rate += (inst - this.rate) * 0.015;
    this.bias = bias;
    out.drift = true;
    out.steer = dir * bias;
    this.braking = this.h.canDriftBrake && (w > (this.curve.yaw(1) * mult * (this.braking ? 0.95 : 1.15))) && k.speed > driftEntry(k, t, this.h) * 1.1;
    if (this.braking) out.brake = 1;
    return true;
  }
}
