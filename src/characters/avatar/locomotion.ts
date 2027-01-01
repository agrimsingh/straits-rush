/**
 * Procedural locomotion for the on-foot player. Node-safe.
 *
 * Positions are in a support frame: world-oriented axes that travel with whatever carries the player
 * (train car, escalator), so planted feet never drift while riding. Feet are planted in that frame and
 * the legs are solved onto them, which keeps starts, stops, turns, strafing and stairs consistent.
 */
import { clamp, damp, headingFrom, lerp, wrapAngle, type Vec3 } from '../../core/math';
import { ANKLE_Y, B, BALL_F, HEEL_B, SHIN, THIGH, cross, eul, ik, limbQ, norm, qconj, qmul, qrot, qx, qy, qz, sub, type Q4, type V3 } from '../../world/crowds/people/rig';
import { HELPER as H, ID, Rig, fk, jointAt } from './skeleton';

const TAU = Math.PI * 2;
const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const frac = (x: number) => x - Math.floor(x);

// ------------------------------------------------------------------ gait table
export interface Gait {
  v: number; cycle: number; duty: number; lift: number; strike: number; push: number;
  width: number; drop: number; bob: number; lean: number; arm: number; elbow: number; twist: number; run: number;
}
const KEYS = ['v', 'cycle', 'duty', 'lift', 'strike', 'push', 'width', 'drop', 'bob', 'lean', 'arm', 'elbow', 'twist', 'run'] as const;
const row = (...a: number[]) => Object.fromEntries(KEYS.map((k, i) => [k, a[i]])) as unknown as Gait;
// `twist` is the pelvis turn each way in radians: about 10 degrees peak to peak when walking.
/**               v    cycle duty  lift  strike push width  drop  bob    lean  arm   elbow twist run */
export const GAIT_TABLE: Gait[] = [
  row(0.3, 0.62, 0.64, 0.035, 0.12, 0.35, 0.09, 0.008, 0.008, 0.02, 0.10, 0.20, 0.04, 0),
  row(0.9, 1.10, 0.62, 0.075, 0.25, 0.7, 0.08, 0.004, 0.014, 0.04, 0.22, 0.22, 0.06, 0),
  row(1.4, 1.46, 0.58, 0.095, 0.28, 0.8, 0.07, 0.006, 0.018, 0.055, 0.32, 0.24, 0.08, 0), // walk
  row(1.9, 1.76, 0.54, 0.105, 0.3, 0.9, 0.065, 0.012, 0.02, 0.07, 0.36, 0.32, 0.085, 0.15), // brisk
  row(2.4, 1.90, 0.42, 0.15, 0.22, 1.0, 0.055, 0.035, 0.030, 0.11, 0.48, 1.25, 0.1, 0.8), // easy jog
  row(3.2, 2.30, 0.35, 0.22, 0.16, 1.05, 0.05, 0.04, 0.032, 0.13, 0.62, 1.4, 0.12, 1), // jog
  row(5.2, 3.25, 0.27, 0.30, 0.10, 1.1, 0.045, 0.05, 0.034, 0.18, 0.85, 1.45, 0.12, 1), // run
  row(8.5, 4.10, 0.215, 0.40, 0.02, 1.15, 0.04, 0.06, 0.030, 0.26, 1.05, 1.4, 0.12, 1), // sprint
];
export const gaitName = (v: number) => (v < 0.15 ? 'idle' : v < 2.2 ? 'walk' : v < 4 ? 'jog' : v < 6.8 ? 'run' : 'sprint');

export function gaitAt(v: number, out: Gait = { ...GAIT_TABLE[0]! }): Gait {
  let i = 0;
  while (i < GAIT_TABLE.length - 2 && v > GAIT_TABLE[i + 1]!.v) i++;
  const a = GAIT_TABLE[i]!, b = GAIT_TABLE[i + 1]!, t = clamp((v - a.v) / (b.v - a.v), 0, 1);
  for (const k of KEYS) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
}

// ------------------------------------------------------------------ inputs
export interface LocoInput {
  /** Feet of the controller, support frame. */
  pos: Vec3;
  /** Own velocity relative to the support. */
  vel: Vec3;
  /** Where the player looks. */
  view: number;
  viewPitch: number;
  grounded: boolean;
  /** Acceleration of the support itself, for balance sway. */
  ride?: Vec3;
  /** Movement the player asks for (unit-ish vector), used to anticipate. */
  intent?: { x: number; z: number };
  /** Sidestep around other people: offset and its rate. */
  aside?: { x: number; z: number; vx: number; vz: number; throttle?: number };
}
/** Floor height near (x, y, z) in the support frame, or null. */
export type GroundFn = (x: number, y: number, z: number) => number | null;
export type Facing = 'travel' | 'strafe';

interface Foot {
  x: number; y: number; z: number; yaw: number; pitch: number; toe: number; slope: number;
  down: boolean;
  /** Swing progress 0..1 and duration. */
  u: number; dur: number;
  sx: number; sy: number; sz: number; syaw: number; spitch: number;
  tx: number; ty: number; tz: number; tyaw: number;
  /** Stance progress 0..1. */
  s: number; strike: number;
  lift: number; clear: number; climb: number; heel: number;
  /** Ground point currently drawn. */
  gx: number; gy: number; gz: number;
}
const newFoot = (): Foot => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, toe: 0, slope: 0, down: true, u: 0, dur: 0.3, sx: 0, sy: 0, sz: 0, syaw: 0, spitch: 0, tx: 0, ty: 0, tz: 0, tyaw: 0, s: 0.4, strike: 0, lift: 0, clear: 0, climb: 0, heel: 0, gx: 0, gy: 0, gz: 0 });

function nlerp(a: Q4, b: Q4, t: number): Q4 {
  const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  const x = a[0] + (b[0] * s - a[0]) * t, y = a[1] + (b[1] * s - a[1]) * t, z = a[2] + (b[2] * s - a[2]) * t, w = a[3] + (b[3] * s - a[3]) * t;
  const l = Math.hypot(x, y, z, w) || 1;
  return [x / l, y / l, z / l, w / l];
}

class Spring {
  x = 0; v = 0;
  step(target: number, w: number, dt: number, zeta = 1) {
    const n = Math.max(1, Math.ceil(dt / 0.01)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += ((target - this.x) * w * w - 2 * zeta * w * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
  set(x: number) { this.x = x; this.v = 0; }
}

export class Locomotion {
  readonly rig = new Rig();
  /** Model origin in the support frame and body heading. */
  readonly root: Vec3 = { x: 0, y: 0, z: 0 };
  yaw = 0;
  facing: Facing = 'travel';
  /** Uniform body scale. */
  scale = 1;
  readonly feet: [Foot, Foot] = [newFoot(), newFoot()];
  phase = 0;
  moving = false;
  speed = 0;
  steps = 0;
  onStep: ((side: number, speed: number) => void) | null = null;

  private g = gaitAt(1);
  private fresh = true;
  private t = 0;
  private move = 0; private air = 0; private airT = 0; private wasGround = true; private fallV = 0;
  private yawV = 0; private turning = false; private turnTo = 0;
  private dx = 0; private dz = -1;
  private grade = 0; private stairs = 0;
  private hipYaw = 0;
  private pvx = 0; private pvz = 0;
  private rootY = new Spring(); private drop = new Spring(); private crouch = new Spring();
  private leanF = new Spring(); private leanS = new Spring();
  private swayX = new Spring(); private swayY = new Spring(); private swayZ = new Spring();
  private lookYaw = 0; private lookPitch = 0; private glance = 0; private glanceT = 2;
  private eyeYaw = 0; private blink = 0; private blinkT = 2.5;
  private shift = 1; private shiftTo = 1; private shiftT = 5;
  private armS = [0, 0];
  private seed = 12345;
  private back = 0; private side = 0; private sup = 0; private over = 0;
  /** The body trails the controller a little, which gives starts and turns some weight. */
  private body = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, view: 0, viewPitch: 0, grounded: true } as LocoInput;
  private drawn = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, view: 0, viewPitch: 0, grounded: true } as LocoInput;
  private shuffle = false;
  private halt = 1e9;
  private push = 0; private brake = 0; private pivot = 0;
  /** Controller speed, recent top speed, and how much travel waits for a turn. */
  private want = 0; private pace = 0; private hold = 0;
  /** Speed the upper body has caught up with. */
  private effort = 0;
  private up = gaitAt(1);
  private catchK = -1; private stagger = -1;
  /** Lingers after a turn, keeping the next steps short. */
  private calm = 0; private yield = 0; private gather = 0;
  private idleT = 0; private turnDir = 1; private goal = 0;
  /** True where the body cannot stand. Keeps braking overshoot out of walls. */
  blocked: ((x: number, y: number, z: number) => boolean) | null = null;
  /** 0..1 while on or about to step onto a flight of stairs. */
  onStairs = 0;

  constructor(public ground: GroundFn = (_x, y) => y) {}

  private rnd() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }

  reset() { this.fresh = true; }

  /** Rotate stored state about a pivot (carrier turning). */
  rotate(a: number, cx: number, cz: number) {
    if (!a) return;
    const c = Math.cos(a), s = Math.sin(a);
    const rx = (x: number, z: number) => cx + (x - cx) * c + (z - cz) * s, rz = (x: number, z: number) => cz - (x - cx) * s + (z - cz) * c;
    for (const f of this.feet) {
      let x = rx(f.x, f.z); f.z = rz(f.x, f.z); f.x = x;
      x = rx(f.sx, f.sz); f.sz = rz(f.sx, f.sz); f.sx = x;
      x = rx(f.tx, f.tz); f.tz = rz(f.tx, f.tz); f.tx = x;
      x = rx(f.gx, f.gz); f.gz = rz(f.gx, f.gz); f.gx = x;
      f.yaw += a; f.syaw += a; f.tyaw += a;
    }
    const B_ = this.body; let bx = rx(B_.pos.x, B_.pos.z); B_.pos.z = rz(B_.pos.x, B_.pos.z); B_.pos.x = bx;
    bx = B_.vel.x * c + B_.vel.z * s; B_.vel.z = -B_.vel.x * s + B_.vel.z * c; B_.vel.x = bx;
    this.yaw += a; this.turnTo += a;
    let x = this.dx * c + this.dz * s; this.dz = -this.dx * s + this.dz * c; this.dx = x;
    x = this.pvx * c + this.pvz * s; this.pvz = -this.pvx * s + this.pvz * c; this.pvx = x;
  }

  private floor(x: number, y: number, z: number) {
    const h = this.ground(x, y, z);
    return h === null || !Number.isFinite(h) || Math.abs(h - y) > 0.7 ? y : h;
  }

  /** Rest offset of a foot in the support frame for heading `yaw`. */
  private restX(k: number, yaw: number, w: number) { return Math.cos(yaw) * (k ? w : -w) * this.scale; }
  private restZ(k: number, yaw: number, w: number) { return -Math.sin(yaw) * (k ? w : -w) * this.scale; }
  private toeOut(k: number) { return (k ? -1 : 1) * lerp(0.13, 0.04, this.g.run * this.move); }

  private plant(k: number, x: number, y: number, z: number, yaw: number) {
    const f = this.feet[k]!;
    f.x = f.gx = x; f.y = f.gy = y; f.z = f.gz = z; f.yaw = yaw; f.down = true; f.lift = 0;
    // Slope under the sole, ignored across a step edge.
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const a = this.floor(x + fx * 0.12, y, z + fz * 0.12), b = this.floor(x - fx * 0.05, y, z - fz * 0.05);
    const d = a - b;
    f.slope = Math.abs(d) < 0.07 ? Math.atan2(d, 0.17) : 0;
    f.y = f.gy = this.sole(x, y, z, yaw);
  }

  /** Height a sole rests at across a step edge. */
  private sole(x: number, y: number, z: number, yaw: number) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const a = this.floor(x + fx * 0.12, y, z + fz * 0.12), b = this.floor(x - fx * 0.05, y, z - fz * 0.05), hi = Math.max(a, b);
    return Math.abs(a - b) >= 0.07 && hi - y < 0.25 ? Math.max(y, hi) : y;
  }

  /** Eases the controller's near-instant velocity changes, staying within a short leash. */
  private ease(dt: number, inp: LocoInput): LocoInput {
    const o = this.body, P = inp.pos, V = inp.vel;
    o.view = inp.view; o.viewPitch = inp.viewPitch; o.grounded = inp.grounded; o.ride = inp.ride; o.intent = inp.intent;
    o.pos.y = P.y; o.vel.y = V.y;
    const sp = this.want = Math.hypot(V.x, V.z);
    // The controller has already moved this frame.
    const ex = P.x - V.x * dt - o.pos.x, ez = P.z - V.z * dt - o.pos.z;
    const err = Math.hypot(ex, ez);
    if (!inp.grounded || err > 2.5) { o.pos.x = P.x; o.pos.z = P.z; o.vel.x = V.x; o.vel.z = V.z; this.halt = 1e9; this.hold = 0; return o; }
    if (dt <= 0) return o;
    const cur = Math.hypot(o.vel.x, o.vel.z);
    const il = inp.intent ? Math.hypot(inp.intent.x, inp.intent.z) : 0;
    const stopping = inp.intent ? il < 0.2 : sp < 0.3;
    const ix = il > 0.2 ? inp.intent!.x / il : sp > 0.1 ? V.x / sp : 0, iz = il > 0.2 ? inp.intent!.z / il : sp > 0.1 ? V.z / sp : 0;
    const reversing = !stopping && cur > 0.6 && (o.vel.x * ix + o.vel.z * iz) / cur < -0.3;
    this.pace = Math.max(sp, cur, damp(this.pace, 0, 1.2, dt));
    const fast = sm(1.8, 5, this.pace);
    const slow = 1 - (inp.aside?.throttle ?? 1);
    this.yield = Math.max(slow, damp(this.yield, 0, 1.5, dt));
    const leash = (lerp(0.7, 0.9, fast) + this.yield * 1.6) * lerp(1, 0.5, this.stairs);
    const strain = sm(leash * 0.7, leash, err);

    // Hold back while the body comes round to a new heading, so the feet turn before they travel.
    const off = this.facing === 'travel' && !stopping && (ix || iz) ? Math.abs(wrapAngle(headingFrom(ix, iz) - this.yaw)) : 0;
    this.hold = damp(this.hold, sm(0.8, 1.8, off) * (1 - sm(leash * 0.6, leash, err)) * (1 - this.stairs), 14, dt);

    let wx: number, wz: number, lim: number;
    this.halt = 1e9;
    if (stopping || reversing) {
      // Brake into the point where the controller stops. A runner keeps some lag in hand for this.
      const ux = cur > 0.05 ? o.vel.x / cur : this.dx, uz = cur > 0.05 ? o.vel.z / cur : this.dz;
      const room = ex * ux + ez * uz + (stopping ? (sp * sp) / (2 * (20 + sp * 2.5)) : 0);
      const decel = Math.max(clamp((cur * cur) / (2 * Math.max(room, 0.02)), lerp(6, 10, fast), reversing ? lerp(18, 24, fast) : lerp(16, 20, fast)), (cur * cur) / (2 * Math.max(room + 0.3, 0.02)));
      this.halt = (cur * cur) / (2 * decel);
      wx = wz = 0; lim = decel * dt;
      // Small leftovers are taken up on the way; the body never walks back to the controller.
      if (cur > 0.4 && room > 0.05) {
        const lx = ex - ux * (ex * ux + ez * uz), lz = ez - uz * (ex * ux + ez * uz);
        wx = lx * 1.5; wz = lz * 1.5;
      }
      if (this.blocked && cur > 0.05 && this.halt > room + 0.03) {
        const past = this.halt + 0.05;
        if (this.blocked(o.pos.x + ux * past, P.y, o.pos.z + uz * past) || this.blocked(o.pos.x + ux * 0.15, P.y, o.pos.z + uz * 0.15)) {
          lim = Math.max(lim, ((cur * cur) / (2 * Math.max(room, 0.03))) * dt); this.halt = Math.min(this.halt, Math.max(room, 0));
        }
      }
    } else {
      // Run a little behind the controller, leaving room to brake.
      // Running pace is fixed by the controller, so the drawn body drops back to let someone cross.
      const lag = (0.45 * sm(2.5, 5.5, sp) + this.yield * lerp(0.4, 1.6, fast)) * (1 - this.stairs);
      const gx = ex - (sp > 0.1 ? V.x / sp : 0) * lag, gz = ez - (sp > 0.1 ? V.z / sp : 0) * lag, gl = Math.hypot(gx, gz);
      // Catch up gently after a turn, so the first steps out of it stay short.
      const close = gl > 1e-5 ? Math.min(gl * 3, 0.3 + 0.08 * sp + 2 * strain) * lerp(1, 0.35, this.calm * (1 - strain)) / gl : 0;
      const k = 1 - 0.85 * this.hold;
      wx = (V.x + gx * close) * k; wz = (V.z + gz * close) * k;
      const slowing = Math.hypot(wx, wz) < cur - 0.05;
      lim = ((slowing ? lerp(10, 14, fast) : lerp(7, 11, sm(1.5, 4.5, sp))) + 30 * strain + 20 * this.stairs) * dt;
    }
    let ax = wx - o.vel.x, az = wz - o.vel.z;
    const al = Math.hypot(ax, az);
    if (al > lim) { ax *= lim / al; az *= lim / al; }
    o.vel.x += ax; o.vel.z += az;
    o.pos.x += o.vel.x * dt; o.pos.z += o.vel.z * dt;
    const fx = o.pos.x - P.x, fz = o.pos.z - P.z, e2 = Math.hypot(fx, fz);
    if (e2 > leash) { o.pos.x = P.x + fx * leash / e2; o.pos.z = P.z + fz * leash / e2; }
    return o;
  }

  /** Where the body would be without sidestepping. */
  get path(): Readonly<Vec3> { return this.body.pos; }

  private sidestep(o: LocoInput, a: LocoInput['aside']): LocoInput {
    this.shuffle = false;
    if (!a) return o;
    const d = this.drawn;
    d.pos.x = o.pos.x + a.x; d.pos.y = o.pos.y; d.pos.z = o.pos.z + a.z;
    d.vel.x = o.vel.x + a.vx; d.vel.y = o.vel.y; d.vel.z = o.vel.z + a.vz;
    d.view = o.view; d.viewPitch = o.viewPitch; d.grounded = o.grounded; d.ride = o.ride; d.intent = o.intent;
    this.shuffle = Math.hypot(o.vel.x, o.vel.z) < 0.4 && Math.hypot(a.vx, a.vz) > 0.05;
    if (this.shuffle) this.halt = 1e9;
    return d;
  }

  update(dt: number, inp: LocoInput) {
    const P = inp.pos;
    if (!this.fresh && Math.hypot(P.x - this.root.x, P.z - this.root.z) > 4 + 20 * dt) this.fresh = true;
    if (!this.fresh && Math.abs(P.y - this.root.y) > 3) this.fresh = true;
    if (this.fresh) this.snap(inp);
    dt = Math.min(dt, 0.1);
    const E = this.sidestep(this.ease(dt, inp), inp.aside);
    if (dt > 0) this.advance(dt, E);
    this.root.x = E.pos.x; this.root.z = E.pos.z; this.root.y = this.rootY.x;
    this.pose(dt, E);
  }

  private snap(inp: LocoInput) {
    this.fresh = false;
    const P = inp.pos;
    this.yaw = this.turnTo = inp.view; this.yawV = 0; this.turning = false;
    this.moving = false; this.move = 0; this.air = 0; this.speed = 0; this.phase = 0; this.grade = this.stairs = this.onStairs = 0; this.hipYaw = 0;
    this.pvx = inp.vel.x; this.pvz = inp.vel.z; this.wasGround = inp.grounded;
    Object.assign(this.root, { x: P.x, y: P.y, z: P.z });
    Object.assign(this.body.pos, { x: P.x, y: P.y, z: P.z }); Object.assign(this.body.vel, { x: inp.vel.x, y: inp.vel.y, z: inp.vel.z });
    this.push = this.brake = this.pivot = this.over = this.hold = 0; this.catchK = this.stagger = -1; this.calm = this.yield = this.gather = 0;
    this.pace = this.effort = Math.hypot(inp.vel.x, inp.vel.z); this.idleT = 1; this.goal = this.yaw;
    for (const s of [this.drop, this.crouch, this.leanF, this.leanS, this.swayX, this.swayY, this.swayZ]) s.set(0);
    this.rootY.set(P.y);
    this.lookYaw = this.lookPitch = 0;
    for (let k = 0; k < 2; k++) {
      const f = this.feet[k]!, o = k ? 0.07 : -0.02, x = P.x + this.restX(k, this.yaw, 0.1) - Math.sin(this.yaw) * o, z = P.z + this.restZ(k, this.yaw, 0.1) - Math.cos(this.yaw) * o;
      this.plant(k, x, this.floor(x, P.y, z), z, this.yaw + this.toeOut(k));
      f.pitch = f.toe = f.heel = 0; f.s = 0.4; f.strike = 0;
    }
  }

  // ------------------------------------------------------------------ stepping
  private advance(dt: number, inp: LocoInput) {
    this.t += dt;
    const P = inp.pos, S = this.scale, vx = inp.vel.x, vz = inp.vel.z;
    const v = Math.hypot(vx, vz);
    const ax = (vx - this.pvx) / dt, az = (vz - this.pvz) / dt;
    this.pvx = vx; this.pvz = vz;
    this.speed = damp(this.speed, v, v > this.speed ? 10 : 7, dt);
    const intent = inp.intent ? Math.hypot(inp.intent.x, inp.intent.z) : 0;
    if (v > 0.05) {
      // Turn the heading by angle; blending opposite vectors would never leave the old one.
      const h = headingFrom(this.dx, this.dz), d = wrapAngle(headingFrom(vx, vz) - h);
      const nh = !this.moving || Math.abs(d) > 1.6 ? h + d : h + d * (1 - Math.exp(-14 * dt));
      this.dx = -Math.sin(nh); this.dz = -Math.cos(nh);
    }
    this.effort = damp(this.effort, v, v > this.effort ? 4.5 : 5, dt);

    // ---- facing
    const travel = headingFrom(this.dx, this.dz);
    let want = this.yaw, rate = 11;
    const going = v > 0.25 || (this.moving && v > 0.1);
    const aiming = this.facing === 'travel' && intent > 0.2 && this.want > 0.3;
    const aim = aiming ? headingFrom(inp.intent!.x, inp.intent!.z) : travel;
    this.idleT = going || aiming ? 0 : this.idleT + dt;
    if (going || aiming) {
      this.turning = false;
      if (this.facing === 'strafe') {
        // Hips open toward travel; beyond ~110 degrees the body backpedals.
        const rel = wrapAngle(travel - inp.view);
        const backpedal = Math.abs(rel) > (this.back > 0.5 ? 1.8 : 2.0);
        this.hipYaw = damp(this.hipYaw, backpedal ? wrapAngle(rel - Math.PI) * 0.5 : clamp(rel, -1.0, 1.0) * 0.75, 8, dt);
        want = inp.view + this.hipYaw;
      } else if (this.shuffle) {
        // Drifting aside must not stall a turn the player asked for.
        want = aiming ? aim : this.yaw; this.hipYaw = 0;
      } else {
        // Look to the new heading while still braking out of the old one.
        want = aiming && (!going || Math.abs(wrapAngle(aim - travel)) > 1.2) ? aim : travel; this.hipYaw = 0;
      }
      rate = lerp(7, 8, sm(2, 8, v));
    } else {
      const rel = wrapAngle(inp.view - this.yaw);
      const lim = this.facing === 'strafe' ? 0.7 : 1.35;
      // Let a stop settle, and keep facing the way the player pushes against an obstacle.
      const ready = this.facing === 'strafe' || (this.idleT > 0.35 && intent < 0.2);
      if (!this.turning && ready && Math.abs(rel) > lim && inp.grounded) this.turning = true;
      if (this.turning) {
        this.turnTo = inp.view - Math.sign(rel) * 0.15; want = this.turnTo; rate = 5;
        if (Math.abs(wrapAngle(want - this.yaw)) < 0.06) this.turning = false;
      }
    }
    this.goal = want;
    let err = wrapAngle(want - this.yaw);
    // Keep one direction through an about-turn.
    if (Math.abs(err) > 2.8) err = Math.abs(err) * this.turnDir; else if (Math.abs(err) > 0.2) this.turnDir = Math.sign(err);
    // A quarter turn takes a step or two.
    let maxRate = going || aiming ? lerp(4.6, 6, sm(2, 6, v)) : 3.6;
    if (!going && !aiming && this.turning) {
      // In place the feet lead: the hips wait until a foot has started round.
      const [a, b] = this.feet;
      const fa = wrapAngle(a.yaw - this.toeOut(0) - this.yaw), fb = wrapAngle(b.yaw - this.toeOut(1) - this.yaw);
      const lead = Math.max(fa * this.turnDir, fb * this.turnDir);
      maxRate *= lerp(0.35, 1, sm(-0.1, 0.25, lead));
    }
    // Shed most of the speed before coming about.
    if (aiming && want === aim && going && v > 1) maxRate *= lerp(1, 0.3, sm(1.2, 3.5, v));
    const target = clamp(err * rate * (1 + 0.5 * this.calm * sm(1.2, 0.4, Math.abs(err))), -maxRate, maxRate);
    this.yawV = damp(this.yawV, target, 8, dt);
    this.pivot = damp(this.pivot, going ? Math.max(sm(0.35, 1.2, Math.abs(err)), sm(2, 5, Math.abs(this.yawV))) : 0, 14, dt);
    const sharp = going || aiming ? sm(0.5, 1.1, Math.abs(err)) : 0;
    this.calm = sharp > this.calm ? damp(this.calm, sharp, 20, dt) : Math.max(0, this.calm - dt * 1.0);
    this.yaw = wrapAngle(this.yaw + this.yawV * dt);

    // ---- ground ahead
    if (v > 0.2 && inp.grounded) {
      const a = this.floor(P.x + this.dx * 0.45, P.y, P.z + this.dz * 0.45), b = this.floor(P.x - this.dx * 0.45, P.y, P.z - this.dz * 0.45);
      const m = this.floor(P.x + this.dx * 0.225, P.y, P.z + this.dz * 0.225), m2 = this.floor(P.x + this.dx * 0.27, P.y, P.z + this.dz * 0.27);
      const gr = clamp((a - b) / 0.9, -0.8, 0.8);
      this.grade = damp(this.grade, gr, 6, dt);
      const stepped = Math.abs(m2 - m) > 0.06 || Math.abs(gr) > 0.3 ? 1 : 0;
      this.stairs = damp(this.stairs, stepped, stepped ? 8 : 2.5, dt);
    } else if (!going) { this.grade = damp(this.grade, 0, 3, dt); this.stairs = damp(this.stairs, 0, 3, dt); }

    if (intent > 0.2 && inp.grounded) {
      const ix = inp.intent!.x / intent, iz = inp.intent!.z / intent;
      let rise = 0, prev = this.floor(P.x, P.y, P.z), jumps = 0;
      for (let n = 1; n <= 6; n++) { const h = this.floor(P.x + ix * n * 0.12, prev, P.z + iz * n * 0.12); if (Math.abs(h - prev) > 0.08) { jumps++; rise += h - prev; } prev = h; }
      this.onStairs = damp(this.onStairs, jumps > 1 || (jumps && Math.abs(rise) > 0.1 && this.stairs > 0.3) ? 1 : this.stairs > 0.5 ? 1 : 0, 8, dt);
    } else this.onStairs = damp(this.onStairs, 0, 3, dt);

    // ---- gait parameters
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const along = this.dx * fx + this.dz * fz;
    this.back = damp(this.back, going ? sm(-0.2, -0.7, along) : 0, 10, dt);
    this.side = damp(this.side, going ? 1 - Math.abs(along) : 0, 10, dt);
    const g = gaitAt(Math.max(this.speed, v * 0.85) / S, this.g);
    const odd = Math.max(this.back, this.side);
    g.cycle *= lerp(1, 0.72, odd) * lerp(1, 0.55, this.calm); g.drop *= 1 - 0.5 * this.calm; g.strike *= 1 - odd; g.push *= 1 - 0.6 * odd;
    if (this.back > 0.01) g.strike = lerp(g.strike, -0.25, this.back);
    const st = this.stairs;
    if (st > 0.01) {
      const up = this.grade > 0;
      // One tread per step at walking pace; faster travel takes two with a short flight.
      const hurry = sm(2.2, 3.2, v);
      g.cycle = lerp(g.cycle, lerp(0.6, 1.2, hurry), st);
      g.duty = lerp(g.duty, lerp(0.56, 0.36, hurry), st);
      g.strike = lerp(g.strike, up ? -0.05 : -0.3, st); g.push = lerp(g.push, up ? 0.5 : 0.4, st);
      g.lift = lerp(g.lift, 0.03, st); g.run = lerp(g.run, Math.min(g.run, 0.5), st);
      g.drop = lerp(g.drop, 0, st); g.bob *= 1 - st;
      g.lean = lerp(g.lean, up ? 0.2 : 0.03, st); g.arm = lerp(g.arm, Math.max(g.arm, 0.4), st);
    }
    const cycle = g.cycle * S;

    // ---- air
    if (!inp.grounded) {
      if (this.wasGround) { this.airT = 0; this.fallV = 0; }
      this.airT += dt; this.fallV = Math.max(this.fallV, -inp.vel.y);
    } else if (!this.wasGround) {
      if (this.airT > 0.12) {
        this.crouch.v += clamp(this.fallV * 0.32, 0.6, 2.6);
        this.swayY.v -= 0.3;
        for (let k = 0; k < 2; k++) {
          const f = this.feet[k]!, lead = (k ? -1 : 1) * Math.min(0.25, v * 0.06);
          const x = P.x + this.restX(k, this.yaw, 0.1) + this.dx * lead, z = P.z + this.restZ(k, this.yaw, 0.1) + this.dz * lead;
          this.plant(k, x, this.floor(x, P.y, z), z, this.yaw + this.toeOut(k));
          f.s = k ? 0.9 : 0.35; f.strike = 0; f.pitch = 0;
        }
        this.phase = v > 0.3 ? frac(g.duty - 0.5 + 0.02) : 0;
        this.moving = v > 0.3;
      }
    }
    this.wasGround = inp.grounded;
    const airborne = !inp.grounded && (this.airT > 0.1 || inp.vel.y > 1);
    this.air = damp(this.air, airborne ? 1 : 0, airborne ? 12 : 20, dt);
    this.crouch.step(0, 11, dt, 0.9);

    // ---- gait clock
    if (inp.grounded || !airborne) {
      if (!this.moving && (v > 0.3 || (intent > 0.2 && v > 0.12))) {
        this.moving = true;
        // Lead with the foot that is already up, else the one further behind.
        const [a, b] = this.feet;
        let k: number;
        if (!a.down || !b.down) k = !a.down ? 0 : 1;
        else {
          const da = (a.x - P.x) * this.dx + (a.z - P.z) * this.dz, db = (b.x - P.x) * this.dx + (b.z - P.z) * this.dz;
          k = Math.abs(da - db) > 0.05 ? (da < db ? 0 : 1) : this.steps % 2;
        }
        this.phase = frac(g.duty - k * 0.5 + 0.001);
        this.push = 1;
        this.feet[1 - k]!.s = 0.45;
        // The first step is short and quick.
        if (this.feet[k]!.down) this.lift(k, Math.min(this.swingTime(v), lerp(0.4, 0.26, sm(2, 4, this.want))));
      } else if (this.moving && v < 0.12 && intent < 0.2) this.moving = false;

      if (this.moving) {
        const cad = Math.max(v / cycle, 0.9) * (this.halt < 1.2 ? 1 + 0.3 * this.brake : 1);
        this.phase = frac(this.phase + cad * dt);
      }
      for (let k = 0; k < 2; k++) this.stepFoot(k, dt, inp, v, cycle);
    }
    this.push = Math.max(0, this.push - dt * 1.6);
    const gather = this.moving && this.halt < 1.6 && !this.shuffle && inp.intent ? sm(1.8, 4.2, Math.max(v, this.pace * 0.9)) : 0;
    this.gather = damp(this.gather, gather, gather > this.gather ? 16 : 6, dt) * (1 - this.stairs);
    const braking = this.moving && this.halt < 1e8 && !this.shuffle && inp.intent ? sm(1.8, 4.2, Math.max(v, this.pace * 0.9)) : 0;
    this.brake = damp(this.brake, braking, braking > this.brake ? 10 : 3.5, dt);
    if (!this.moving) this.pace = damp(this.pace, 0, 6, dt);
    if (this.halt > 1e8 || this.turning) this.stagger = -1;
    if (this.halt > 1e8 || this.brake < 0.15) this.catchK = -1;
    else if (this.catchK < 0 && braking > 0.3 && this.halt < 0.75 && this.stairs < 0.3) {
      const [a, b] = this.feet;
      this.catchK = this.stagger = !a.down && (b.down || a.u < b.u) ? 0 : !b.down ? 1 : 0;
    }
    this.move = damp(this.move, this.moving ? sm(0.1, 0.9, Math.max(v, this.speed)) : 0, this.moving ? 9 : 5, dt);
    gaitAt(this.effort / S, this.up);

    // ---- body height follows the feet
    let base = P.y;
    if (inp.grounded) {
      const [a, b] = this.feet;
      const ya = a.down ? a.y : lerp(a.sy, a.ty, sm(0.1, 0.9, a.u)), yb = b.down ? b.y : lerp(b.sy, b.ty, sm(0.1, 0.9, b.u));
      base = clamp(lerp((ya + yb) / 2, Math.max(ya, yb), 0.35 * this.stairs), P.y - 0.4, P.y + 0.4);
      if (this.stairs > 0.01 && this.moving) {
        // On stairs the hips follow the slope of the flight through the feet, which rises steadily.
        let sum = 0, wsum = 0;
        for (const f of this.feet) {
          const x = f.down ? f.x : f.tx, y = f.down ? f.y : f.ty, z = f.down ? f.z : f.tz;
          const w = f.down ? 1 : 0.3 + f.u;
          sum += (y - this.grade * ((x - P.x) * this.dx + (z - P.z) * this.dz)) * w; wsum += w;
        }
        base = lerp(base, clamp(sum / wsum + (this.grade > 0 ? 0.03 : -0.03) * S, P.y - 0.4, P.y + 0.4), this.stairs);
      }
      if (!this.moving) base = lerp(Math.min(ya, yb), (ya + yb) / 2, 0.3);
      this.rootY.step(base, lerp(16, 20, this.stairs), dt);
    } else this.rootY.step(P.y, 40, dt);

    // ---- lean from acceleration and turning
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const ride = inp.ride;
    const af = (ax * fx + az * fz) * 0.5 + (ride ? ride.x * fx + ride.z * fz : 0) * -3;
    const as = (ax * rx + az * rz) * 0.5 + (ride ? ride.x * rx + ride.z * rz : 0) * -3;
    this.leanF.step(clamp(af * 0.012, -0.06, 0.12), 7, dt, 0.8);
    this.leanS.step(clamp(-as * 0.01 + this.yawV * Math.min(v, 7) * 0.012, -0.25, 0.25), 7, dt, 0.9);
    this.swayX.step(clamp(-as * 0.0015, -0.02, 0.02), 14, dt, 0.35);
    this.swayZ.step(clamp(af * 0.0015 + v * 0.003, -0.03, 0.04), 14, dt, 0.35);
    this.swayY.step(clamp(-inp.vel.y * 0.006, -0.03, 0.03), 14, dt, 0.35);
    this.rig.sway = [this.swayX.x, this.swayY.x + 0.006 * Math.sin(this.phase * TAU * 2) * this.move * g.run, this.swayZ.x];
  }

  private swingTime(v: number) {
    const g = this.g, cad = Math.max(v / (g.cycle * this.scale), 0.9);
    return clamp((1 - g.duty) / cad, 0.12, 0.5);
  }

  private lift(k: number, dur: number) {
    const f = this.feet[k]!;
    f.down = false; f.u = 0; f.dur = dur;
    f.sx = f.x; f.sy = f.y; f.sz = f.z; f.syaw = f.yaw; f.spitch = f.pitch;
    f.tx = f.x; f.ty = f.y; f.tz = f.z; f.tyaw = f.yaw; f.clear = 0; f.climb = 0;
  }

  private stepFoot(k: number, dt: number, inp: LocoInput, v: number, cycle: number) {
    const f = this.feet[k]!, o = this.feet[1 - k]!, g = this.g, P = inp.pos, S = this.scale;
    const ph = frac(this.phase + k * 0.5);
    const w = this.moving ? lerp(g.width, 0.1, this.side) : this.turning ? 0.13 : 0.105;
    if (f.down) {
      const ox = f.x - (P.x + this.restX(k, this.yaw, w)), oz = f.z - (P.z + this.restZ(k, this.yaw, w));
      const d = Math.hypot(ox, oz) / S;
      const behind = -(ox * this.dx + oz * this.dz) / S;
      if (this.moving) {
        const half = (g.duty * cycle) / 2 / S;
        // Stance progress from where the foot really is, so a short first step still rolls off.
        const geo = lerp(0.5 + (behind / Math.max(half, 0.08)) * 0.5, Math.min(ph / g.duty, 1.2), this.stairs * 0.7);
        f.s = Math.max(f.s, clamp(Math.max(geo, ph < g.duty ? ph / g.duty : 0), 0, 1.2));
        if (this.catchK === k && this.halt < 0.4 && behind < 0.05 && d < 0.3) { f.s = Math.max(f.s, 0.2); f.pitch = damp(f.pitch, 0, 14, dt); f.toe = f.pitch; return; }
        const due = (ph >= g.duty && ph < g.duty + (1 - g.duty) * 0.6 && f.s > 0.3) || geo > 1.12;
        const over = d > Math.max(lerp(lerp(0.4, 0.24, this.calm), 0.3, this.stairs), lerp(half + 0.1, 0.22, Math.max(this.calm, this.gather)));
        if ((due && (o.down || g.duty < 0.5 || o.u > 0.6)) || (over && (o.down || o.u > lerp(0.35, 0.2, this.calm) || d > 0.7))) {
          if (ph < g.duty || ph > g.duty + 0.08) this.phase = frac(g.duty - k * 0.5);
          this.lift(k, this.swingTime(v));
        }
      } else {
        f.s = damp(f.s, 0.4, 10, dt); f.strike = damp(f.strike, 0, 14, dt);
        const twist = Math.abs(wrapAngle(f.yaw - (this.yaw + this.toeOut(k))));
        if (this.turning && o.down) {
          // The foot on the inside of the turn opens first, then the other follows it round.
          const left = (q: Foot, j: number) => Math.abs(wrapAngle(this.turnTo + this.toeOut(j) - q.yaw));
          const mine = left(f, k), theirs = left(o, 1 - k);
          const inner = (k === 0) === (this.turnDir > 0);
          if (mine > 0.25 && (mine > theirs + 0.15 || (inner && mine > theirs - 0.15))) this.lift(k, 0.3);
        } else if (o.down && (d > (this.stagger === k ? 0.18 : 0.12) || twist > 0.5)) {
          const od = Math.hypot(o.x - (P.x + this.restX(1 - k, this.yaw, w)), o.z - (P.z + this.restZ(1 - k, this.yaw, w))) / S;
          if (d >= od || od <= 0.12 || twist > 0.5) this.lift(k, clamp(0.26 + d * 0.3, 0.26, 0.4));
        }
      }
      if (f.down) {
        let p = 0;
        if (this.moving) {
          const s = f.s;
          if (s < 0.16 || (f.strike < 0 && s < 0.4)) p = f.strike * (1 - sm(0, f.strike < 0 ? 0.4 : 0.16, s));
          else if (s > 0.5) { const u = clamp((s - 0.5) / 0.5, 0, 1); p = -g.push * u * u * (1.6 - 0.6 * u) * sm(0.2, 0.8, v); }
          // On stairs the heel comes up early so the hips can keep rising.
          if (this.stairs > 0.01) p = Math.min(p, lerp(p, -g.push * sm(this.grade > 0 ? 0.25 : 0.6, 1, s), this.stairs));
          p -= 0.25 * this.push * sm(0.3, 0.8, s);
          f.pitch = damp(f.pitch, p, 40, dt);
        } else f.pitch = damp(f.pitch, 0, 14, dt);
        f.toe = f.pitch < 0 ? f.pitch * 0.35 : f.pitch;
        return;
      }
    }

    // ---- swing
    const far = Math.hypot(P.x - f.sx, P.z - f.sz) / S;
    const quick = Math.max(this.calm, this.gather);
    const dur = this.moving ? Math.min(f.dur, Math.max(Math.min(this.swingTime(v) * lerp(1, 0.7, sm(0.3, 0.6, far) * this.calm), lerp(0.5, 0.22, quick)), 0.12)) : Math.min(f.dur, 0.36);
    f.dur = damp(f.dur, dur, 12, dt);
    f.u = Math.min(1, f.u + dt / f.dur);
    const rem = (1 - f.u) * f.dur;
    let yawL = this.yaw + clamp(this.yawV * rem, -0.6, 0.6) * 0.7;
    // Turning feet land ahead of the hips.
    if (this.turning && !this.moving) yawL = this.yaw + clamp(wrapAngle(this.turnTo - this.yaw), -0.85, 0.85);
    else if (this.moving && this.pivot > 0.05) yawL = this.yaw + clamp(wrapAngle(this.goal - this.yaw), -0.45, 0.45) * 0.6 * this.pivot;
    let lead = this.moving ? g.duty * cycle * lerp(lerp(0.42, 0.3, g.run), 0.5, this.stairs) * sm(0.1, 0.6, v) : 0;
    // A braking step reaches out in front to catch the weight.
    lead = Math.min(lead, lerp(lerp(0.36, 0.28, g.run), 0.24, this.stairs) * S) * lerp(1, 0.45, this.calm) * lerp(1, lerp(0.8, 0.6, sm(2, 4, this.want)), this.push);
    let ahead = Math.min(v * rem, 1.6, this.halt);
    if (this.catchK === k) { ahead = Math.min(this.halt, 0.9, v * rem + 0.12 * S); lead = 0.08 * S * (1 - this.calm); }
    else if (this.halt < 1.2) lead = Math.min(lead, 0.06 * S);
    let tx = P.x + this.dx * (ahead + lead) + this.restX(k, yawL, w), tz = P.z + this.dz * (ahead + lead) + this.restZ(k, yawL, w);
    if (!this.moving && this.catchK !== k) { const st = (k ? 0.03 : -0.02) * S; tx -= Math.sin(yawL) * st; tz -= Math.cos(yawL) * st; }
    // Keep the feet from crossing through each other.
    if (o.down) {
      const rx = Math.cos(yawL), rz = -Math.sin(yawL), sg = k ? 1 : -1;
      const sep = ((tx - o.x) * rx + (tz - o.z) * rz) * sg, fw = Math.abs((tx - o.x) * rz - (tz - o.z) * rx);
      const min = 0.07 * S;
      if (sep < min && fw < 0.3 * S && this.side < 0.5) { const push = Math.min(min - sep, 0.12 * S); tx += rx * sg * push; tz += rz * sg * push; }
    }
    // Through turns and stops the feet stay under the hips.
    const tight = Math.max(this.calm, this.halt < 1.2 ? this.brake : 0) * (1 - this.stairs);
    if (tight > 0.01 && this.moving) {
      const cx = P.x + this.dx * ahead, cz = P.z + this.dz * ahead, r = Math.hypot(tx - cx, tz - cz), lim = lerp(0.6, 0.24, tight) * S;
      if (r > lim) { tx = cx + (tx - cx) * lim / r; tz = cz + (tz - cz) * lim / r; }
    }
    let ty = this.floor(tx, P.y, tz);
    if (this.stairs > 0.3 || Math.abs(ty - f.sy) > 0.08) {
      // Settle the sole onto one tread.
      const hx = -Math.sin(yawL), hz = -Math.cos(yawL);
      // Pick the nearest spot where the sole fits on one tread.
      let best = 0, cost = 1e9;
      for (let n = 0; n < 9; n++) {
        const o2 = (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 0.04, x = tx + hx * o2, z = tz + hz * o2, h = this.floor(x, P.y, z);
        const toe = this.floor(x + hx * 0.12, h, z + hz * 0.12), heel = this.floor(x - hx * 0.04, h, z - hz * 0.04);
        const c = Math.abs(o2) + (toe - h > 0.06 ? 1 : 0) + (Math.abs(heel - h) > 0.06 ? 0.3 : 0) + (Math.abs(h - f.sy) < 0.05 && this.moving && this.stairs > 0.6 && Math.abs(this.grade) > 0.35 ? 0.25 : 0);
        if (c < cost) { cost = c; best = o2; }
      }
      tx += hx * best; tz += hz * best; ty = this.floor(tx, P.y, tz);
    }
    ty = this.sole(tx, ty, tz, yawL + this.toeOut(k));
    const first = f.u <= dt / f.dur + 1e-6;
    // Commit to a tread early in the swing.
    if (!first && this.stairs > 0.5 && this.moving && f.u > 0.35) { tx = f.tx; tz = f.tz; ty = f.ty; }
    const follow = first ? 1 : 1 - Math.exp(-(this.halt < 1.2 ? 30 : lerp(30, 12, f.u)) * dt);
    f.tx += (tx - f.tx) * follow; f.tz += (tz - f.tz) * follow;
    // Tread changes mid-swing glide in, and the landing height always matches where the foot is.
    const at = this.floor(f.tx, ty, f.tz), goal = Math.abs(at - ty) > 0.05 ? this.sole(f.tx, at, f.tz, yawL + this.toeOut(k)) : ty;
    f.ty = first ? goal : lerp(damp(f.ty, goal, 22, dt), goal, sm(0.7, 1, f.u));
    f.climb = first ? sm(0.04, 0.12, f.ty - f.sy) : damp(f.climb, sm(0.04, 0.12, f.ty - f.sy), 15, dt);
    f.tyaw = yawL + this.toeOut(k);

    const u = f.u, rise = f.ty - f.sy;
    const run = this.moving ? Math.min(g.run, this.up.run + 0.25) : g.run * this.brake * 0.5;
    // Horizontal path: eased, with a little overshoot and pull-back when running.
    let e = u * u * (3 - 2 * u);
    if (run > 0) e = lerp(e, sm(0.0, 0.95, Math.pow(u, 1.25)) * 0.85 + 0.15 * u + 0.02 * Math.sin(Math.PI * sm(0.65, 1, u)), run);
    e = lerp(e, sm(0.05, 0.95, u), f.climb);
    // Bringing the feet in: the trailing foot comes forward early.
    const pull = Math.max(this.calm * (1 - this.stairs), this.gather);
    if (pull > 0.01) e = lerp(e, 1 - (1 - u) * (1 - u), pull);
    f.gx = lerp(f.sx, f.tx, e); f.gz = lerp(f.sz, f.tz, e);
    const ey = lerp(sm(0.2, 1, u), sm(0, 0.75, u), sm(-0.04, 0.04, rise));
    f.gy = lerp(f.sy, f.ty, ey);
    const dist = Math.hypot(f.tx - f.sx, f.tz - f.sz);
    const amp = (this.moving ? Math.min(g.lift, this.up.lift + 0.08) * sm(0.1, 0.8, v + 0.2) * lerp(1, 0.4, Math.max(this.calm, this.brake)) : lerp(this.turning ? 0.07 : 0.04, 0.08, this.brake)) * S * clamp(dist / (0.3 * S), this.turning ? 0.8 : 0.4, 1) + Math.max(0, rise) * 0.1;
    const shape = lerp(Math.sin(Math.PI * Math.pow(u, lerp(lerp(0.8, 0.55, this.moving ? 1 : 0), 0.7, run))), Math.sin(Math.PI * u) ** 1.5, this.stairs);
    let lift = amp * shape * (1 - lerp(this.moving ? 0.45 * (1 - this.stairs) : 0, 0.55, run) * sm(0.35, 0.85, u));
    // Clear anything under the swinging foot.
    const under = this.floor(f.gx, f.gy, f.gz) - f.gy;
    f.clear = damp(f.clear, clamp(under + 0.03, 0, 0.4) * Math.sin(Math.PI * u) ** 0.5, 25, dt);
    lift = Math.max(lift, f.clear);
    f.lift = lift;
    f.yaw = f.syaw + wrapAngle(f.tyaw - f.syaw) * sm(0, 0.8, u);
    const land = this.moving ? g.strike * sm(0.3, 1, v) : 0;
    f.pitch = lerp(f.spitch, land, sm(0, lerp(0.75, 1, this.stairs), u)) - 0.35 * run * Math.sin(Math.PI * Math.min(1, u * 1.3));
    f.toe = f.pitch < 0 ? f.pitch * sm(0, 0.3, u) : f.pitch;
    if (u >= 1) {
      this.plant(k, f.tx, this.floor(f.tx, f.ty, f.tz), f.tz, f.tyaw);
      f.s = 0; f.strike = land; f.pitch = land;
      this.steps++;
      this.swayY.v -= 0.05 + 0.1 * run;
      this.onStep?.(k, v);
    }
  }

  // ------------------------------------------------------------------ pose
  private toModel(x: number, y: number, z: number): V3 {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), dx = x - this.root.x, dz = z - this.root.z, S = this.scale;
    return [(dx * c - dz * s) / S, (y - this.root.y) / S, (dx * s + dz * c) / S];
  }

  private pose(dt: number, inp: LocoInput) {
    const r = this.rig, g = this.g, m = this.move, air = this.air, t = this.t, idle = 1 - m;
    const run = g.run * m;
    // Arms and trunk take a stride or two to come up to speed and to settle.
    const U = this.up, um = Math.max(m, sm(0.3, 1.5, this.effort)), urun = Math.min(U.run, Math.max(g.run, this.brake)) * um;

    // idle life
    if (dt > 0) {
      if ((this.shiftT -= dt) < 0) { this.shiftT = 4 + this.rnd() * 5; this.shiftTo = -this.shiftTo * (0.6 + 0.4 * this.rnd()); }
      this.shift = damp(this.shift, this.shiftTo, 1.6, dt);
      if ((this.glanceT -= dt) < 0) { this.glanceT = 2 + this.rnd() * 4; this.glance = this.rnd() < 0.4 ? 0 : (this.rnd() - 0.5) * 0.9; this.eyeYaw = (this.rnd() - 0.5) * 0.16; }
      if ((this.blinkT -= dt) < 0) { this.blink += dt / 0.16; if (this.blink >= 1) { this.blink = 0; this.blinkT = 2 + this.rnd() * 4; } }
    }
    const breath = Math.sin(t * lerp(1.6, 3.2, run));

    // Foot targets in model space.
    const ank: V3[] = [], fq: Q4[] = [], tq: Q4[] = [], fwd: number[] = [], gp: V3[] = [], gyaw: number[] = [], gpitch: number[] = [];
    for (let k = 0; k < 2; k++) {
      const f = this.feet[k]!, sx = k ? 1 : -1;
      let p = this.toModel(f.gx, f.gy + f.lift, f.gz);
      if (!f.down) {
        const hl = Math.hypot(p[0], p[2]), lim = 0.62;
        if (hl > lim) { const k2 = (lim + (hl - lim) * 0.3) / hl; p[0] *= k2; p[2] *= k2; }
      }
      let yaw = wrapAngle(f.yaw - this.yaw), pitch = f.pitch + f.slope * (f.down ? 1 : 0.5), toe = f.toe + f.slope * (f.down ? 1 : 0.5);
      if (air > 0.001) {
        const rise = clamp(inp.vel.y / 4, -1, 1), lead = k ? -1 : 1, str = sm(0.5, 3, this.speed);
        const ap: V3 = [sx * 0.1, 0.06 + 0.16 * Math.max(0, rise + 0.4) * (k ? 0.6 : 1) + 0.08 * str * (k ? 0 : 1), -lead * 0.28 * str + (k ? 0.06 : -0.04)];
        p = [lerp(p[0], ap[0], air), lerp(p[1], ap[1], air), lerp(p[2], ap[2], air)];
        yaw *= 1 - air; pitch = lerp(pitch, k ? -0.5 : -0.25, air); toe = lerp(toe, pitch, air);
      }
      const c = pitch > 0 ? -HEEL_B : BALL_F, co = Math.cos(pitch), si = Math.sin(pitch);
      const df = c - c * co - ANKLE_Y * si, dy = -c * si + ANKLE_Y * co;
      const qyaw = qy(yaw), off = qrot(qyaw, [0, dy, -df]);
      ank.push([p[0] + off[0], p[1] + off[1], p[2] + off[2]]);
      gp.push(p); gyaw.push(yaw); gpitch.push(pitch);
      fq.push(qmul(qyaw, qx(pitch))); tq.push(qmul(qyaw, qx(toe)));
      fwd.push(-p[2]);
    }

    // Pelvis rhythm is read from the feet so it never disagrees with them.
    const stride = clamp((fwd[0]! - fwd[1]!) / 0.6, -1.1, 1.1) * (1 - air * 0.5);
    const [a, b] = this.feet;
    const sup = ((a.down ? 1 : 0) - (b.down ? 1 : 0)) * (1 - air); // +1 on the left foot
    this.sup = dt > 0 ? damp(this.sup, sup, 10, dt) : this.sup;
    if (dt > 0) { r.stride[0] = damp(r.stride[0], clamp(stride, -1, 1), 9, dt); r.stride[1] = damp(r.stride[1], m * lerp(0.7, 1, run), 5, dt); }
    const twist = -g.twist * clamp(stride, -1, 1) * m;
    const walkRoll = -lerp(0.06, 0.04, run) * this.sup * m, restRoll = -0.1 * this.shift * idle, roll = walkRoll + restRoll;
    const swayX = -lerp(0.018, 0.01, run) * this.sup * m - 0.06 * this.shift * idle;
    const crouch = this.crouch.x;
    const drive = sm(0, 0.5, this.push) * sm(1.8, 4, Math.max(this.want, this.speed)) * (1 - this.stairs);
    const lean = g.lean * m * (1 - this.back * 1.3) * (1 - 0.7 * this.brake) + this.leanF.x + crouch * 1.2 + 0.015 * idle + 0.16 * drive - 0.12 * this.brake;
    const bank = this.leanS.x;
    const pq = eul(lean * 0.5, twist, roll + bank * 0.5);

    const bobPh = Math.cos(2 * TAU * (this.phase - g.duty / 2));
    const bob = g.bob * m * lerp(bobPh, -bobPh, g.run);
    let y = 0.95 - g.drop * m + bob - crouch + 0.03 * air - 0.035 * drive - 0.025 * this.brake - 0.012 * Math.abs(this.shift) * idle;
    // On stairs the hips ride over the feet.
    const mid = clamp((fwd[0]! + fwd[1]!) / 2, -0.25, 0.25);
    if (dt > 0) this.over = damp(this.over, (mid * 0.8 + (this.grade > 0 ? 0.05 : -0.03)) * this.stairs * m, 8, dt);
    const px = swayX, pz = -0.02 * run - this.over - 0.04 * drive + 0.05 * this.brake;

    // Lower the hips until both feet are reachable.
    let need = 0;
    const st = this.stairs * m * (1 - air);
    // Through starts, stops and turns a trailing heel lifts before the hips sink into a lunge.
    const give = Math.max(this.calm, this.pivot, this.brake, this.push) * (1 - st) * (1 - air);
    for (let k = 0; k < 2; k++) {
      const f = this.feet[k]!, hip = qrot(pq, [k ? 0.09 : -0.09, -0.05, 0]);
      const hx = px + hip[0] - ank[k]![0], hz = pz + hip[2] - ank[k]![2];
      const R = (THIGH + SHIN) * lerp(lerp(1.0, 0.995, m), 0.985, run);
      const maxY = ank[k]![1] + Math.sqrt(Math.max(0.05, R * R - hx * hx - hz * hz)) - hip[1];
      const wgt = f.down ? 1 : Math.max(sm(0.6, 1, f.u), 1 - sm(0, 0.25, f.u));
      // On stairs the heel takes up the first part of any shortfall.
      const spare = (0.09 + 0.06 * (f.down ? sm(0.6, 1, f.s) : 1 - sm(0.5, 1, f.u))) * st + 0.08 * give;
      need = Math.max(need, (y - maxY - spare) * wgt);
    }
    need = clamp(need, 0, lerp(0.25, 0.08, give)) * (1 - air);
    if (dt > 0) this.drop.step(need, need > this.drop.x ? 30 : 12, dt);
    y -= Math.max(this.drop.x, need * lerp(0.7, 0.3, st));
    for (let k = 0; k < 2; k++) {
      const f = this.feet[k]!, hip = qrot(pq, [k ? 0.09 : -0.09, -0.05, 0]), p = gp[k]!, qyaw = qy(gyaw[k]!);
      const H3: V3 = [px + hip[0], y + hip[1], pz + hip[2]], R = (THIGH + SHIN) * 0.995;
      const at = (pi: number): V3 => { const co = Math.cos(pi), si = Math.sin(pi), o = qrot(qyaw, [0, -BALL_F * si + ANKLE_Y * co, -(BALL_F - BALL_F * co - ANKLE_Y * si)]); return [p[0] + o[0], p[1] + o[1], p[2] + o[2]]; };
      const far = (q: V3) => Math.hypot(q[0] - H3[0], q[1] - H3[1], q[2] - H3[2]) - R;
      const p0 = Math.min(gpitch[k]!, 0);
      let want = 0;
      const hs = Math.max(st, give);
      if (hs > 0.01 && far(ank[k]!) > 0) {
        let lo = 0, hi = 0.9;
        for (let n = 0; n < 8; n++) { const mid = (lo + hi) / 2; if (far(at(p0 - mid)) > 0) lo = mid; else hi = mid; }
        want = Math.min(hi, Math.max(0, 0.95 + p0)) * hs;
      }
      if (dt > 0) f.heel = damp(f.heel, want, want > f.heel ? 40 : 14, dt);
      if (f.heel > 0.005) {
        const pi = p0 - f.heel;
        ank[k] = at(pi); fq[k] = qmul(qyaw, qx(pi)); tq[k] = qmul(qyaw, qx(pi * (f.down ? 0.4 : lerp(0.4, 1, sm(0, 0.3, f.u)) * (1 - 0.6 * sm(0.7, 1, f.u)))));
      }
    }

    r.p[0] = [px, y, pz]; r.q[0] = pq;
    const counter = this.facing === 'strafe' ? -this.hipYaw * 0.8 * m : clamp(this.yawV * 0.06, -0.35, 0.35);
    // The chest counters the pelvis: about 8 degrees peak to peak walking, 20 running.
    const ct = lerp(0.9, 1.2, run), cr = lerp(1.35, 1.4, run) * walkRoll;
    fk(r, B.spine, eul(lean * 0.35 + 0.01, -twist * ct + counter * 0.5, -cr * lerp(0.6, 0.64, run) - restRoll * 0.9 + bank * 0.3));
    fk(r, B.chest, eul(lean * 0.2 + 0.02 + breath * 0.008, -twist * ct + counter * 0.5, -cr * lerp(0.4, 0.36, run) - restRoll * 0.5 + bank * 0.2));

    // Gaze.
    let ly = wrapAngle(inp.view - this.yaw);
    const free = this.facing === 'travel';
    const into = clamp(wrapAngle(this.goal - this.yaw), -1.0, 1.0);
    if (free) ly = m > 0.5 ? lerp(clamp(ly, -0.8, 0.8) * 0.5 + clamp(this.yawV * 0.08, -0.4, 0.4), into, this.pivot) : (Math.abs(ly) > 2.4 && !this.turning ? 0 : clamp(ly, -1.1, 1.1));
    else ly = clamp(ly, -1.1, 1.1);
    ly += this.glance * idle * (Math.abs(ly) < 0.3 ? 1 : 0.3);
    const lp = clamp(-inp.viewPitch * 0.5, -0.35, 0.4) + 0.04 + (this.grade > 0 ? 0.06 : 0.16) * this.stairs * m + 0.03 * m;
    if (dt > 0) { this.lookYaw = damp(this.lookYaw, ly, 6, dt); this.lookPitch = damp(this.lookPitch, lp, 6, dt); }
    const hq = eul(this.lookPitch, this.lookYaw, bank * 0.4 + 0.02 * this.shift * idle);
    r.p[B.neck] = jointAt(r, B.neck); r.q[B.neck] = nlerp(r.q[B.chest]!, hq, 0.45);
    r.p[B.head] = jointAt(r, B.head); r.q[B.head] = hq;

    // Arms.
    for (let k = 0; k < 2; k++) {
      const sx = k ? 1 : -1, i = k ? B.armR : B.armL;
      const cyc = Math.cos(TAU * (this.phase - 0.02)) * (k ? 1 : -1) * (1 - 2 * this.back);
      const target = lerp(k ? stride : -stride, cyc, lerp(0.6, 0.9, this.stairs)) * m * (1 - this.side * 0.6);
      if (dt > 0) this.armS[k] = damp(this.armS[k]!, target, lerp(14, 24, urun), dt);
      const s = this.armS[k]!;
      const amp = lerp(g.arm, Math.min(g.arm, U.arm * 1.15), 1 - this.stairs) * (1 + 0.3 * this.stairs) * (s > 0 ? lerp(1.05, 0.8, urun) : lerp(0.9, 1.05, urun));
      // Running swings mostly behind the shoulder, so the hands stay beside the ribs.
      // Walking arms swing further back than forward.
      let sw = lerp(-0.05, 0.03, Math.max(urun, idle)) + amp * s + lean * lerp(0.6, 0.9, urun) - 0.22 * urun + 0.02 * Math.sin(t * 0.9 + k * 2) * idle + 0.25 * this.brake;
      let ab = 0.06 + 0.03 * um * lerp(0.3, 1, urun) + 0.02 * urun + 0.18 * this.brake + 0.01 * breath * idle + (k ? 0.01 : 0);
      let el = lerp(0.2 + 0.04 * k, U.elbow, um) + Math.max(0, s) * lerp(0.3, 0.15, urun) * m + Math.min(0, s) * 0.15 * urun + crouch * 2;
      sw = lerp(sw, 0.35 + (k ? -0.3 : 0.3) * sm(1, 4, this.speed), air); ab = lerp(ab, 0.45, air); el = lerp(el, 0.9, air);
      const cl = k ? H.clavR : H.clavL;
      fk(r, cl, qmul(qy(-sx * s * 0.08 * (0.5 + urun)), qz(sx * (0.012 * breath + 0.08 * air))));
      r.p[i] = jointAt(r, i, cl);
      // Undo most of the chest twist so the arms travel straight forward and back.
      const frame = qmul(r.q[B.chest]!, qy(twist * (2 * ct - 1) * lerp(0.8, 0.9, urun) - counter * urun * 0.5));
      const inward = sx * lerp(lerp(0.08, 0.02, um), -0.06, urun);
      // Open the arm until the wrist clears the torso and hips.
      for (let n = 0; n < 6; n++) {
        r.q[i] = qmul(frame, qmul(qx(sw), qmul(qz(sx * ab), qy(inward))));
        fk(r, i + 1, qx(el));
        const w = qrot(qconj(r.q[B.spine]!), sub(jointAt(r, i + 2), r.p[B.spine]!));
        const e = qrot(qconj(r.q[B.spine]!), sub(r.p[i + 1]!, r.p[B.spine]!));
        const gap = Math.min(w[0] * sx - lerp(0.2, lerp(0.13, 0.16, urun), sm(0.13, 0.24, Math.abs(w[2]))), e[0] * sx - 0.195);
        if (gap >= 0) break;
        ab += -gap * 2.2;
      }
      const tw = -sx * 0.15;
      fk(r, k ? H.twistR : H.twistL, qy(tw * 0.6));
      fk(r, i + 2, qmul(qy(tw), qx(0.08 + 0.08 * s)));
      fk(r, k ? H.fingersR : H.fingersL, qz(-sx * (0.1 + 0.3 * urun)));
      fk(r, k ? H.thumbR : H.thumbL, qz(-sx * 0.12 * urun));
    }

    // Legs.
    for (let k = 0; k < 2; k++) {
      const i = k ? B.thighR : B.thighL, sx = k ? 1 : -1;
      const hip = jointAt(r, i);
      const fyaw = wrapAngle(this.feet[k]!.yaw - this.yaw) * (1 - air);
      const pole = norm(qrot(qy(clamp(fyaw * 0.7, -lerp(1.5, 0.45, this.calm), lerp(1.5, 0.45, this.calm))), [sx * lerp(0.12, 0.05, this.calm), 0.05, -1]));
      // Ease into full extension so the knee never snaps straight.
      const to = sub(ank[k]!, hip), dl = Math.hypot(to[0], to[1], to[2]), full = THIGH + SHIN, soft = full * 0.988;
      let tgt = ank[k]!;
      if (dl > soft) { const span = full * 0.999 - soft, nd = soft + span * (1 - Math.exp(-(dl - soft) / span)); tgt = [hip[0] + to[0] * nd / dl, hip[1] + to[1] * nd / dl, hip[2] + to[2] * nd / dl]; }
      const s = ik(hip, tgt, THIGH, SHIN, pole);
      const hinge = cross(s.n, s.bend);
      r.p[i] = hip; r.q[i] = limbQ(sub(s.mid, hip), hinge);
      r.p[i + 1] = s.mid; r.q[i + 1] = limbQ(sub(s.end, s.mid), hinge);
      r.p[i + 2] = s.end; r.q[i + 2] = fq[k]!;
      r.p[i + 3] = jointAt(r, i + 3); r.q[i + 3] = tq[k]!;
    }

    // Face and props.
    for (const i of [19, 20, 21, H.jaw]) fk(r, i, ID);
    const eq = qy(this.eyeYaw * idle + clamp(ly - this.lookYaw, -0.3, 0.3));
    fk(r, H.eyeL, eq); fk(r, H.eyeR, eq);
    const lid = qx(-0.6 * Math.sin(Math.PI * this.blink));
    fk(r, H.lidL, lid); fk(r, H.lidR, lid);
    fk(r, H.hair, eul(-this.swayZ.x * 1.5, 0, this.swayX.x * 2));
  }
}
