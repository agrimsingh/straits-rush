/** Touch driving logic without any DOM: the stick, the buttons and what they feed the kart each sample. */
import type { KartInput } from '../../sim/kart/types';

export type Aim = -1 | 0 | 1;
export type TouchButton = 'drift' | 'item' | 'brake' | 'accel' | 'recover';

export const TOUCH = {
  /** Thumb travel in px for full lock, and the slack around the centre. */
  reach: 56, dead: 5,
  /** Travel past full lock before the centre follows the thumb. */
  slack: 10,
  /** > 1 calms small corrections. */
  curve: 1.2,
  /** Inside a drift the inner half of the travel matters most for charging. */
  driftCurve: 0.9,
  /** Steering rates in units per second. */
  rise: 9, fall: 12, reverse: 18,
  /** Vertical travel and slack for glide pitch. */
  pitchReach: 56, pitchDead: 16, pitchRate: 7,
  /** While a drift is being started, this much steer already commits to a side once it has held for `intentWait`. */
  driftIntent: 0.16, intentWait: 0.1,
  /** Thumb speed back towards the centre, px/s, that marks a reversal under way. */
  turning: 120,
  /** Seconds after a directionless hop in which a late steer still starts the drift. */
  lateDrift: 0.75,
  /** A press this long before a ramp's lip still earns the trick. */
  trickEarly: 0.7,
  /** Vertical swipe in px that aims an item. */
  swipe: 18,
  /** An aimable item fires on release or on a swipe; a thumb left resting this long throws anyway. */
  aimWait: 1.2, aimMoving: 2,
  /** Seconds the throttle carries on after Go is let go, and after an item is used in manual mode. */
  carry: 0.35, carryItem: 0.8,
  /** Seconds of trouble before recovery is offered, and how long the offer stays. */
  stuckAfter: 1.2, crawlAfter: 3.5, offerHold: 2.5,
  /** Seconds without progress before the kart is recovered unasked. */
  autoRecover: 8,
  /** Countdown seconds at which a jump start may begin, and at which one begun too early takes hold. */
  launchFrom: 1.88, launchEarly: 1.45,
};

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const toward = (v: number, to: number, step: number) => (Math.abs(to - v) <= step ? to : v + Math.sign(to - v) * step);

/** Thumb offset in px to a -1..1 deflection. */
export function shape(px: number, dead: number, reach: number, curve = 1): number {
  const m = clamp((Math.abs(px) - dead) / Math.max(1, reach - dead), 0, 1);
  return m === 0 ? 0 : Math.sign(px) * Math.pow(m, curve);
}

export function smoothSteer(v: number, to: number, dt: number): number {
  if (v === to) return v;
  const rate = to !== 0 && v * to < 0 ? TOUCH.reverse : Math.abs(to) > Math.abs(v) ? TOUCH.rise : TOUCH.fall;
  return toward(v, to, rate * dt);
}

/** Floating stick: the centre is wherever the thumb lands. Screen convention, +x right and +y down. */
export class Stick {
  down = false;
  ox = 0; oy = 0; x = 0; y = 0;
  /** Horizontal room to the left and right of the landing point, for thumbs that land near an edge. */
  private roomL = Infinity; private roomR = Infinity;
  private height = Infinity;
  /** Sideways thumb speed in px/s, refreshed by `track`. */
  vx = 0;
  private seenX = 0;

  press(x: number, y: number, roomL = Infinity, roomR = Infinity, height = Infinity) {
    this.down = true; this.ox = this.x = x; this.oy = this.y = y;
    this.roomL = roomL; this.roomR = roomR; this.height = height;
    this.vx = 0; this.seenX = x;
  }
  move(x: number, y: number) {
    if (!this.down) return;
    this.x = x; this.y = y;
    const dx = x - this.ox, lim = this.reachX(dx) + TOUCH.slack;
    if (Math.abs(dx) > lim) { const s = dx - Math.sign(dx) * lim; this.ox += s; this.roomL += s; this.roomR -= s; }
    const dy = y - this.oy, limY = this.reachY(dy) + TOUCH.slack;
    if (Math.abs(dy) > limY) this.oy = y - Math.sign(dy) * limY;
  }
  release() { this.down = false; this.vx = 0; }
  track(dt: number) {
    if (!this.down || dt <= 0) return;
    const v = (this.x - this.seenX) / dt;
    this.seenX = this.x;
    this.vx += (v - this.vx) * Math.min(1, dt * 30);
  }
  /** Take the thumb's current height as level. */
  level() { this.oy = this.y; }
  reachX(dx: number) { return clamp((dx < 0 ? this.roomL : this.roomR) - 6, 26, TOUCH.reach); }
  reachY(dy: number) { return clamp((dy < 0 ? this.oy : this.height - this.oy) - 8, 30, TOUCH.pitchReach); }
  get dx() { return this.down ? this.x - this.ox : 0; }
  get dy() { return this.down ? this.y - this.oy : 0; }
  /** -1 left .. 1 right. */
  steer(sens = 1, drifting = false) { const dx = this.dx; return shape(dx, TOUCH.dead, Math.max(20, this.reachX(dx) / Math.sqrt(sens)), (drifting ? TOUCH.driftCurve : TOUCH.curve) / sens); }
  /** -1 up .. 1 down. */
  pitch() {
    // A thumb sweeping sideways also arcs up or down, so hard steering widens the level band.
    const dy = this.dy, reach = this.reachY(dy), k = reach / TOUCH.pitchReach;
    const arc = Math.min(10, Math.abs(this.dx) * 0.18) * k;
    return shape(dy, TOUCH.pitchDead * k + arc, reach + arc * 0.5, 1);
  }
}

/** A button whose presses survive until the simulation has seen them. */
class Button {
  held = false;
  private queued = 0;
  private out = false;
  private since = -1;
  private fresh = false;

  press() { if (this.held) return; this.held = true; this.queued = Math.min(2, this.queued + 1); }
  release() { this.held = false; }
  tap() { this.queued = Math.min(2, this.queued + 1); }
  reset() { this.held = this.out = this.fresh = false; this.queued = 0; this.since = -1; }
  get pending() { return this.queued > 0; }
  get value() { return this.out; }

  /** `tick` is the simulation tick; a change is held until at least one tick has run. */
  take(tick: number): boolean {
    this.fresh = false;
    if (this.since >= 0 && tick === this.since) return this.out;
    let next = this.out;
    if (this.out) { if (!this.held || this.queued > 0) next = false; }
    else if (this.queued > 0) { this.queued--; next = true; this.fresh = true; }
    else if (this.held) next = true;
    if (next !== this.out) { this.out = next; this.since = tick; }
    return next;
  }
  /** True on the sample that starts a press. */
  get started() { return this.fresh; }
}

/** What the controls need to know about the kart. */
export interface DriveView {
  tick: number;
  phase: 'intro' | 'countdown' | 'racing' | 'finished';
  countdown: number;
  clock: number;
  /** Handling mode: ground, air, glide, rail, wall, recover, knocked. */
  mode: string;
  speed: number;
  /** Speed needed to start a drift. */
  driftSpeed: number;
  driftDir: number;
  hopping: boolean;
  /** A hop without direction is waiting for one. */
  armed: boolean;
  charging: boolean;
  onRamp: boolean;
  /** In the air with a trick still available. */
  canTrick: boolean;
  stalled: boolean;
  ghost: boolean;
  wrongWay: boolean;
  /** Race progress in metres; NaN in free roam. */
  progress: number;
  assist: boolean;
  /** Default throw of the held item when it can be aimed, else 0. */
  aimable: Aim;
  intent: number;
  /** Turn of the road ahead in radians, + left. */
  bend: number;
  charged: boolean;
}

export const driveView = (): DriveView => ({
  tick: 0, phase: 'racing', countdown: 0, clock: 0, mode: 'ground', speed: 0, driftSpeed: 15, driftDir: 0, hopping: false, armed: false,
  charging: false, onRamp: false, canTrick: false, stalled: false, ghost: false, wrongWay: false, progress: NaN, assist: false, aimable: 0, intent: 0.35, bend: 0, charged: false,
});

export interface DrivePrefs { autoAccel: boolean; focused: boolean; sensitivity: number; invertPitch: boolean }

export class TouchDrive {
  readonly stick = new Stick();
  private readonly b: Record<TouchButton, Button> = { drift: new Button(), item: new Button(), brake: new Button(), accel: new Button(), recover: new Button() };
  /** Smoothed output in kart convention (+ left, + forward). */
  steer = 0;
  pitch = 0;
  /** Aim chosen for the item being thrown, for display. */
  aim: Aim = 0;
  /** Whether recovery is on offer. */
  offerRecover = false;
  /** The drift button is charging a jump start. */
  launching = false;

  private itemWait = -1;
  private itemY = 0;
  private aimOut: Aim = 0;
  private driftAge = 0;
  private driftUsed = false;
  private sincePress = 9;
  private trickDone = false;
  private rampPress = false;
  private wasGlide = false;
  private wasCountdown = false;
  private launchHold = false;
  private launchAt = 0;
  private trouble = 0;
  private offer = 0;
  private mark = NaN;
  private markAge = 0;
  private autoDone = false;
  private lastProgress = NaN;
  private lean = 0; private leanAge = 0; private leanFrom = 0;
  private carry = 0; private manual = false; private itemDown = false; private swiping = false;
  /** Whether the last item thrown was aimed by a swipe. */
  aimed = false;

  press(k: TouchButton, v: DriveView, y = 0) {
    if (k === 'item') {
      this.itemY = y; this.itemDown = true; this.swiping = false;
      if (this.manual && this.carry > 0) this.carry = TOUCH.carryItem;
      if (v.aimable) { this.itemWait = 0; return; }
      this.fire(0);
      return;
    }
    if (k === 'drift' && v.phase === 'countdown') {
      // A thumb resting on the button early earns a modest start, never a stall.
      this.launchHold = true; this.launchAt = v.countdown > TOUCH.launchFrom ? TOUCH.launchEarly : Infinity;
      return;
    }
    if (k === 'recover') { this.b.recover.tap(); this.clearTrouble(); return; }
    this.b[k].press();
  }
  move(k: TouchButton, y: number) {
    if (k !== 'item' || this.itemWait < 0) return;
    const dy = y - this.itemY;
    if (Math.abs(dy) >= TOUCH.swipe) this.fire(dy > 0 ? -1 : 1);
    else if (Math.abs(dy) >= 6) this.swiping = true;
  }
  release(k: TouchButton, cancelled = false) {
    if (k === 'item') {
      this.itemDown = false;
      if (this.itemWait >= 0) { if (cancelled) this.itemWait = -1; else this.fire(0); }
      return;
    }
    if (k === 'drift') this.launchHold = false;
    this.b[k].release();
  }
  private fire(aim: Aim) { if (aim) this.aimed = true; this.itemWait = -1; this.aimOut = aim; this.aim = aim; this.b.item.tap(); }

  releaseAll() {
    this.stick.release();
    for (const k in this.b) this.b[k as TouchButton].reset();
    this.steer = this.pitch = 0;
    this.launchHold = this.launching = false;
    this.itemWait = -1; this.aim = this.aimOut = 0;
    this.driftAge = 0; this.sincePress = 9;
    this.lean = this.leanAge = this.carry = 0; this.itemDown = this.swiping = false;
  }
  reset() {
    this.releaseAll(); this.clearTrouble();
    this.wasGlide = this.wasCountdown = this.trickDone = this.driftUsed = this.aimed = false;
  }
  private clearTrouble() { this.trouble = this.offer = this.markAge = 0; this.mark = NaN; this.offerRecover = this.autoDone = false; }

  /** Merge touch intent into `out`, which already holds keys, pad and auto-accelerate. */
  feed(out: KartInput, dt: number, v: DriveView, p: DrivePrefs) {
    const b = this.b, glide = v.mode === 'glide', countdown = v.phase === 'countdown' || v.phase === 'intro';

    // ---- stick
    if (glide && !this.wasGlide) this.stick.level();
    this.wasGlide = glide;
    this.stick.track(dt);
    const raw = -this.stick.steer(p.sensitivity, !!v.driftDir);
    let want = raw;
    const starting = b.drift.held && v.mode === 'ground' && !v.driftDir && !v.charging && v.speed >= v.driftSpeed && this.driftAge < TOUCH.lateDrift + 0.4;
    const side = Math.abs(raw) >= TOUCH.driftIntent ? Math.sign(raw) : 0;
    if (side !== this.lean || !starting) { this.lean = side; this.leanAge = 0; this.leanFrom = Math.abs(raw); }
    else this.leanAge += dt;
    if (starting && side) {
      // Thumb speed towards the side it leans to.
      const outward = -this.stick.vx * side;
      const sure = v.intent + 0.05;
      if (outward < -TOUCH.turning) want = side * Math.min(Math.abs(raw), v.intent - 0.1);
      else if (Math.abs(raw) < sure) {
        // A slight lean may be the tail of the last correction, so let it settle before it picks the drift.
        const settled = this.leanAge >= TOUCH.intentWait || (this.leanAge >= 0.05 && Math.abs(raw) - this.leanFrom > 0.1);
        if (settled) want = side * sure;
      }
      if (Math.abs(want) >= v.intent) this.steer = want;
      else if (Math.abs(this.steer) >= v.intent || this.steer * want < 0) this.steer = want;
    }
    // The hop reads its direction from the first sample, so skip the ramp there.
    if (b.drift.pending && !b.drift.value && Math.abs(want) >= v.intent) this.steer = want;
    else if (starting && !side && Math.abs(this.steer) >= v.intent) this.steer = want;
    else this.steer = smoothSteer(this.steer, want, dt);
    const wantPitch = glide ? -this.stick.pitch() : 0;
    this.pitch = glide ? toward(this.pitch, wantPitch, TOUCH.pitchRate * dt) : 0;

    // ---- jump start
    if (this.wasCountdown && !countdown) this.launchHold = false;
    this.wasCountdown = countdown;
    this.launching = countdown && this.launchHold;

    // ---- drift and tricks
    const onGround = v.mode === 'ground';
    if (onGround && !v.onRamp) this.trickDone = false;
    if (b.drift.held) this.driftAge += dt; else if (!b.drift.pending) this.driftAge = 0;
    if (v.driftDir) this.driftUsed = true;
    if (b.drift.held && !this.driftUsed && onGround && !v.driftDir && !v.hopping && !v.armed && !b.drift.pending && b.drift.value
      && this.driftAge < TOUCH.lateDrift + 0.25 && Math.abs(want) >= v.intent && v.speed >= v.driftSpeed) {
      this.driftUsed = true;
      b.drift.tap();
    }
    if (v.canTrick && !this.trickDone) {
      const early = this.sincePress < TOUCH.trickEarly && (!v.driftDir || this.rampPress);
      const carried = b.drift.held && !v.driftDir;
      if (early || carried || (v.assist && !v.driftDir)) {
        this.trickDone = true;
        if (!b.drift.pending) b.drift.tap();
      }
    }
    const drift = b.drift.take(v.tick);
    if (b.drift.started) {
      if (onGround) { if (this.driftAge < 0.1) this.driftUsed = false; this.sincePress = 0; this.rampPress = v.onRamp; }
      if (v.canTrick) this.trickDone = true;
    } else this.sincePress += dt;

    // ---- item
    if (this.itemWait >= 0 && (this.itemWait += dt) >= (this.swiping ? TOUCH.aimMoving : TOUCH.aimWait)) this.fire(0);
    const item = b.item.take(v.tick);

    // ---- pedals
    const brake = b.brake.take(v.tick) && !glide;
    let accel = b.accel.take(v.tick);
    this.manual = !p.autoAccel;
    if (this.manual && !countdown) {
      // One thumb works every pedal: Drift drives too, and the throttle bridges the hop to another button.
      if (b.drift.held) accel = true;
      if (brake || b.brake.held) this.carry = 0;
      else if (accel) this.carry = Math.max(this.carry, TOUCH.carry);
      else if (this.carry > 0) {
        if (this.itemDown) this.carry = Math.max(this.carry, TOUCH.carry);
        this.carry -= dt; accel = true;
      }
    } else this.carry = 0;

    this.watch(dt, v, p, out.throttle > 0.5 || accel, brake || out.brake > 0.5);
    const recover = b.recover.take(v.tick);

    // ---- merge
    if (Math.abs(this.steer) > Math.abs(out.steer)) out.steer = this.steer;
    const pitch = p.invertPitch ? -this.pitch : this.pitch;
    if (Math.abs(pitch) > Math.abs(out.pitch)) out.pitch = pitch;
    if (drift) out.drift = true;
    if (item) { out.useItem = true; if (this.aimOut) out.itemAim = this.aimOut; }
    if (recover) out.recover = true;
    if (brake) { out.brake = 1; if (!accel) out.throttle = 0; }
    if (accel || (this.launching && v.countdown <= this.launchAt)) out.throttle = 1;
  }

  private watch(dt: number, v: DriveView, p: DrivePrefs, driving: boolean, braking: boolean) {
    if (v.phase !== 'racing' || v.mode === 'recover' || v.ghost) { if (this.trouble || this.offer || this.markAge) this.clearTrouble(); return; }
    const ground = v.mode === 'ground';
    const free = Number.isNaN(v.progress);
    const crawling = ground && (free || v.clock > 3) && !v.stalled && Math.abs(v.speed) < 4 && (driving || braking);
    if (crawling || (v.wrongWay && ground)) this.trouble += dt;
    else if (v.mode !== 'knocked') this.trouble = Math.max(0, this.trouble - dt * 1.5);

    if (!free && v.clock > 3) {
      // A jump in progress is a teleport, so start watching afresh.
      const jumped = Math.abs(v.progress - this.lastProgress) > 25;
      if (jumped) this.trouble = this.offer = 0;
      if (jumped || Number.isNaN(this.mark) || v.progress > this.mark + 8) { this.mark = v.progress; this.markAge = 0; this.autoDone = false; }
      else if (driving || braking) this.markAge += dt;
    }
    this.lastProgress = v.progress;
    const moving = Math.abs(v.speed) > 10 && !v.wrongWay;
    if (!moving && (this.trouble >= TOUCH.stuckAfter || this.markAge >= TOUCH.crawlAfter)) this.offer = TOUCH.offerHold;
    else this.offer = moving ? 0 : Math.max(0, this.offer - dt);
    this.offerRecover = this.offer > 0;
    if (!free && p.autoAccel && p.focused && !this.autoDone && ground && this.markAge >= TOUCH.autoRecover && Math.abs(v.speed) < 8) {
      this.autoDone = true;
      this.b.recover.tap();
    }
  }
}
