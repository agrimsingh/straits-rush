// Short cinematic shots around the countdown and the finish. Driven by the race clock; never changes it.
import { tuning } from '../../sim/kart/tuning';
import { wrapAngle, type KartState, type Vec3 } from '../../sim/kart/types';
import { clamp, ease, finite, lerp, smoothstep } from '../spring';
import type { CameraPose, ChaseCameraOptions } from '../types';

export type ShotKind = 'none' | 'intro' | 'finish';

/** What the director needs to know about the race this frame. */
export interface ShotScene {
  phase: string;
  /** Seconds until GO. */
  toGo: number;
  mode: string;
  /** The followed kart has crossed the line. */
  finished: boolean;
  /** The followed kart belongs to the viewer. */
  own: boolean;
  calm: boolean;
  /** Other karts. */
  others: readonly Vec3[];
  /** Metres of road to the left and right of the kart. */
  roomLeft: number;
  roomRight: number;
  /** Results are due or open: keep the finish shot going. */
  hold?: boolean;
}

const DEG = Math.PI / 180;
const v3 = (): Vec3 => ({ x: 0, y: 0, z: 0 });
const put = (o: Vec3, x: number, y: number, z: number) => {
  o.x = x;
  o.y = y;
  o.z = z;
  return o;
};
const mix = (o: Vec3, a: Vec3, b: Vec3, t: number) => put(o, lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));

/** Starts already moving and comes to rest. */
const land = (u: number, lead: number) => {
  const x = clamp(u, 0, 1);
  const out = 1 - (1 - x) * (1 - x);
  return lerp(x * x * (3 - 2 * x), out, lead);
};

export class ShotDirector {
  readonly pose: CameraPose = { pos: v3(), target: v3(), up: { x: 0, y: 1, z: 0 }, fovDeg: 60, speedFx: 0, cut: false };
  kind: ShotKind = 'none';
  /** 0..1 through the current shot. */
  progress = 0;
  private id = -1;
  private fresh = true;
  private introFrom = 0;
  private introAt = 0;
  private sweep = 0;
  private introDone = false;
  private finishT = 0;
  private finishLen = 0;
  private finishDone = false;
  private wasFinished = false;
  private side = 1;
  private scale = 1;
  private reach = 1;
  private tight = false;
  private heading = 0;
  private readonly eye = v3();
  private readonly aim = v3();
  private readonly pivot = v3();

  constructor(private readonly opts: ChaseCameraOptions = {}) {}

  /** Forget the current shot, as after a respawn or a change of followed kart. */
  interrupt(): void {
    if (this.kind === 'intro') this.introDone = true;
    this.kind = 'none';
    this.progress = 0;
    this.fresh = true;
  }

  /** Point on a circle around the kart: angle 0 is behind, positive goes round the left. */
  private around(k: KartState, h: number, ang: number, r: number, up: number): Vec3 {
    const a = h + Math.PI - ang;
    return put(this.eye, k.pos.x - Math.sin(a) * r, k.pos.y + up, k.pos.z - Math.cos(a) * r);
  }

  /** Higher is clearer. */
  private score(k: KartState, s: ShotScene, side: number, from: number, to: number, r: number, up: number): number {
    const c = tuning.feelCam.shots;
    const room = side > 0 ? s.roomLeft : s.roomRight;
    let worst = 3;
    put(this.pivot, k.pos.x, k.pos.y + 1, k.pos.z);
    for (let i = 0; i <= 8; i++) {
      const ang = lerp(from, to, i / 8) * side;
      const e = this.around(k, k.heading, ang, r, up);
      worst = Math.min(worst, room - c.edgeMargin - Math.abs(Math.sin(ang)) * r + 1);
      if (this.opts.clearance && finite(this.opts.clearance(this.pivot, e), 1) < 1) worst -= 5;
      for (const o of s.others) worst = Math.min(worst, Math.hypot(o.x - e.x, o.z - e.z) - c.kartClear);
    }
    return worst;
  }

  private choose(k: KartState, s: ShotScene, from: number, to: number, r: number, up: number): boolean {
    // Prefer the open side of the road when both are clear.
    const pref = s.roomLeft >= s.roomRight ? 1 : -1;
    for (const scale of [1, 0.75]) {
      const a = this.score(k, s, pref, from, to, r * scale, up);
      const b = this.score(k, s, -pref, from, to, r * scale, up);
      if (Math.max(a, b) < 0 && scale === 1) continue;
      if (Math.max(a, b) < -0.5) return false;
      this.side = a >= b ? pref : -pref;
      this.scale = scale;
      return true;
    }
    return false;
  }

  private keepClear(k: KartState, e: Vec3, dt = -1) {
    const c = tuning.feelCam.shots;
    const g = this.opts.groundAt?.(e.x, Math.max(e.y, k.pos.y + 1), e.z);
    if (g !== null && g !== undefined && Number.isFinite(g)) e.y = Math.max(e.y, g + c.groundClear);
    if (dt < 0 || !this.opts.clearance) return;
    put(this.pivot, k.pos.x, k.pos.y + 1, k.pos.z);
    const f = clamp(finite(this.opts.clearance(this.pivot, e), 1), 0, 1);
    const want = f < 1 ? Math.max(0.4, f - 0.08) : 1;
    this.reach = this.pose.cut ? want : ease(this.reach, want, want < this.reach ? 0.06 : 0.3, dt);
    if (this.reach < 0.999) mix(e, this.pivot, e, this.reach);
  }

  private begin(k: KartState, s: ShotScene) {
    const c = tuning.feelCam.shots;
    const waiting = s.phase === 'intro' || s.phase === 'countdown';
    if (!this.introDone && this.kind === 'none') {
      // Be settled before the launch window opens. Short lead-ins get a shorter arc.
      this.introAt = Math.max(c.introLand, tuning.launch.earliest);
      const span = Math.min(c.introMax, s.toGo - this.introAt);
      this.sweep = Math.min(c.introSweepDeg, span * c.introDegPerSec) * DEG;
      if (waiting && s.own && !s.calm && span >= c.introMin && this.choose(k, s, this.sweep, 0, c.introRadius, c.introHeight)) {
        this.kind = 'intro';
        this.introFrom = this.introAt + span;
        this.pose.cut = true;
      }
      this.introDone = true;
    }
    if (s.finished && !this.wasFinished && !this.finishDone) {
      this.finishDone = true;
      const ok = s.own && !s.calm && s.mode !== 'freeroam' && (k.mode === 'ground' || k.mode === 'air');
      this.tight = false;
      let found = ok && this.choose(k, s, c.finishFromDeg * DEG, c.finishToDeg * DEG, c.finishRadius, c.finishHeight);
      if (ok && !found) {
        // In a crowd, stay close and nearly head-on.
        this.tight = true;
        found = this.choose(k, { ...s, others: [] }, c.finishTightFromDeg * DEG, c.finishTightToDeg * DEG, c.finishRadius * 0.8, c.finishHeight);
      }
      if (found) {
        this.kind = 'finish';
        this.finishT = 0;
        this.finishLen = s.mode === 'timetrial' ? c.finishTrialTime : c.finishTime;
        this.heading = k.heading;
        this.pose.cut = true;
      }
    }
    this.wasFinished = s.finished;
  }

  /** Pose `u` (0..1) of the way through the playing intro, leaving the shot as it was. 1 is the chase pose. */
  preview(chase: CameraPose, k: KartState, s: ShotScene, u: number): CameraPose {
    if (this.kind !== 'intro' || u >= 1) return chase;
    const { toGo } = s, { progress } = this, cut = this.pose.cut;
    s.toGo = lerp(this.introFrom, this.introAt, u);
    const p = this.update(chase, k, s, 0);
    s.toGo = toGo; this.progress = progress; this.pose.cut = cut;
    return p;
  }

  /** Returns the chase pose itself whenever no shot is playing. */
  update(chase: CameraPose, k: KartState, s: ShotScene, dtIn: number, lookBack = false): CameraPose {
    const c = tuning.feelCam.shots;
    const dt = clamp(finite(dtIn), 0, 0.25);
    const o = this.pose;
    o.cut = false;
    if (k.id !== this.id) {
      if (this.id >= 0) this.interrupt();
      this.id = k.id;
    }
    if (this.fresh) {
      // Joining after the line has been crossed plays nothing.
      this.wasFinished = s.finished;
      this.fresh = false;
    }
    const before = this.kind;
    if (!lookBack) this.begin(k, s);
    else this.wasFinished = s.finished;
    if (this.kind === 'none') return chase;
    const stop = (cut: boolean) => {
      this.kind = 'none';
      this.progress = 0;
      if (!cut || before === 'none') return chase;
      mix(o.pos, chase.pos, chase.pos, 0);
      mix(o.target, chase.target, chase.target, 0);
      mix(o.up, chase.up, chase.up, 0);
      o.fovDeg = chase.fovDeg;
      o.speedFx = chase.speedFx;
      o.cut = true;
      return o;
    };
    if (lookBack || s.calm || (chase.cut && before === 'finish')) return stop(true);

    let roll = 0;
    if (this.kind === 'intro') {
      const waiting = s.phase === 'intro' || s.phase === 'countdown';
      const u = (this.introFrom - s.toGo) / Math.max(0.1, this.introFrom - this.introAt);
      if (!waiting || u >= 1) return stop(false);
      this.progress = clamp(u, 0, 1);
      const e = land(u, c.introLead);
      // Measure the chase eye in the same polar frame so the sweep ends exactly on it.
      const dx = chase.pos.x - k.pos.x;
      const dz = chase.pos.z - k.pos.z;
      const endAng = wrapAngle(k.heading + Math.PI - Math.atan2(-dx, -dz));
      const ang = lerp(this.sweep * this.side, endAng, e);
      const r = lerp(c.introRadius * this.scale, Math.hypot(dx, dz), smoothstep(0.3, 1, e));
      const up = lerp(c.introHeight, chase.pos.y - k.pos.y, smoothstep(0.35, 1, e));
      const eye = this.around(k, k.heading, ang, r, up);
      this.keepClear(k, eye);
      mix(eye, eye, chase.pos, smoothstep(0.85, 1, e));
      put(o.pos, eye.x, eye.y, eye.z);
      put(this.aim, k.pos.x, k.pos.y + c.introAim, k.pos.z);
      mix(o.target, this.aim, chase.target, smoothstep(0.45, 1, e));
      o.fovDeg = lerp(c.introFovDeg, chase.fovDeg, smoothstep(0.2, 1, e));
      o.speedFx = 0;
      roll = c.introRollDeg * DEG * this.side * Math.sin(Math.PI * e) * clamp(finite(tuning.camera.rollScale, 1), 0, 1);
    } else {
      this.finishT += dt;
      const over = this.finishT >= this.finishLen;
      if ((over && (!s.hold || this.finishT >= c.finishHoldMax)) || k.mode === 'recover') return stop(true);
      const u = (this.progress = Math.min(1, this.finishT / this.finishLen));
      const e = u * (2 - u) * 0.6 + u * 0.4;
      this.heading = wrapAngle(this.heading + ease(0, wrapAngle(k.heading - this.heading), c.finishFollow, dt));
      const from = this.tight ? c.finishTightFromDeg : c.finishFromDeg, to = this.tight ? c.finishTightToDeg : c.finishToDeg;
      let ang = lerp(from, to, e);
      if (over) {
        // Carry on drifting at the speed the arc ended with, easing to a stop.
        const span = c.finishHoldDeg * (this.tight ? 0.5 : 1), rate = ((from - to) * 0.4) / this.finishLen;
        ang -= span * (1 - Math.exp((-(this.finishT - this.finishLen) * rate) / span));
      }
      const r = lerp(c.finishRadius, c.finishRadiusEnd, e) * this.scale * (this.tight ? 0.8 : 1);
      const eye = this.around(k, this.heading, ang * DEG * this.side, r, lerp(c.finishHeight, c.finishHeightEnd, e));
      this.keepClear(k, eye, dt);
      put(o.pos, eye.x, eye.y, eye.z);
      put(o.target, k.pos.x, k.pos.y + c.finishAim, k.pos.z);
      o.fovDeg = c.finishFovDeg;
      o.speedFx = 0;
    }
    if (roll !== 0) {
      const tx = o.target.x - o.pos.x;
      const tz = o.target.z - o.pos.z;
      const n = Math.hypot(tx, tz) || 1;
      put(o.up, (tz / n) * Math.sin(roll), Math.cos(roll), (-tx / n) * Math.sin(roll));
    } else put(o.up, 0, 1, 0);
    return o;
  }
}
