/** Secondary motion for Kilo: visor expressions, drum, antenna, actuator rams and lamps. */
import * as THREE from 'three';
import type { DriveState, Rig } from '../../core/types';
import * as rigApi from '../../rig';
import { BARREL, ROD_GAP, allRams } from './layout';

interface Signals { beat?: number; effort?: number }
/** Read the shared animator's signals when that animator provides them. */
const signalsOf = (rig: Rig): Signals | undefined => (rigApi as { motionSignals?: (r: Rig) => Signals }).motionSignals?.(rig);

const X = new THREE.Vector3(1, 0, 0), SIDES = ['L', 'R'] as const;
const { clamp, smoothstep } = THREE.MathUtils;
const ease = (v: number, t: number, k: number, dt: number) => v + (t - v) * (1 - Math.exp(-k * dt));
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** One light bar. x outward from centre; tilt raises the outer end; bend arches it upward. */
interface Eye { x: number; y: number; w: number; h: number; tilt: number; bend: number; lum: number }
const EYE_KEYS: (keyof Eye)[] = ['x', 'y', 'w', 'h', 'tilt', 'bend', 'lum'];
const REST: Eye = { x: 0.047, y: -0.002, w: 0.025, h: 0.0095, tilt: -0.03, bend: 0.2, lum: 1 };
const look = (o: Partial<Eye>): Eye => ({ ...REST, ...o });

const FACES = {
  rest: look({}),
  focus: look({ y: -0.004, w: 0.028, h: 0.006, tilt: 0.16, bend: 0 }),
  boost: look({ x: 0.046, y: -0.004, w: 0.029, h: 0.0048, tilt: 0.3, bend: -0.1, lum: 1.3 }),
  ready: look({ y: -0.003, w: 0.027, h: 0.0065, tilt: 0.2, bend: 0 }),
  wide: look({ x: 0.049, y: 0.003, w: 0.02, h: 0.0135, tilt: 0, bend: 0 }),
  joy: look({ x: 0.048, y: 0.003, w: 0.025, h: 0.006, tilt: 0.04, bend: 0.6, lum: 1.2 }),
  eager: look({ y: 0.005, w: 0.025, h: 0.011, tilt: -0.06, bend: 0.2, lum: 1.25 }),
  sad: look({ y: -0.012, w: 0.024, h: 0.0055, tilt: -0.38, bend: -0.25, lum: 0.55 }),
  hurt: look({ y: 0, w: 0.022, h: 0.006, tilt: -0.2, bend: 0, lum: 1.3 }),
  aim: look({ x: 0.045, y: -0.003, w: 0.027, h: 0.0055, tilt: 0.28, bend: 0, lum: 1.15 }),
};

class Spring {
  x = 0; v = 0;
  constructor(private k: number, private c: number) {}
  step(t: number, dt: number) {
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += ((t - this.x) * this.k - this.v * this.c) * h; this.x += this.v * h; }
    this.x = clamp(this.x, -0.7, 0.7);
    return this.x;
  }
}

const va = new THREE.Vector3(), vb = new THREE.Vector3(), vd = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qt = new THREE.Quaternion(), eul = new THREE.Euler();

/** Pose of a bone in the space of rig.root, independent of where the vehicle is. */
function chainPose(root: THREE.Object3D, b: THREE.Object3D, p: THREE.Vector3, q: THREE.Quaternion) {
  p.copy(b.position); q.copy(b.quaternion);
  for (let o = b.parent; o && o !== root; o = o.parent) { p.applyQuaternion(o.quaternion).add(o.position); q.premultiply(o.quaternion); }
}

/** Three data bones carried outside rig.list. */
export function dataBones() { return [0, 1, 2].map((i) => { const b = new THREE.Bone(); b.name = `kiloData${i}`; b.matrixWorld.elements.fill(0); return b; }); }

export class KiloMotion {
  private eyes: Eye[] = [{ ...REST }, { ...REST }];
  private saved: Eye[] = [{ ...REST }, { ...REST }];
  private jitter = 0; private glitch = 0; private red = 0;
  private drumA = 0; private drumV = 0;
  private ax = new Spring(160, 5); private az = new Spring(160, 5);
  private shrug = [new Spring(90, 9), new Spring(90, 9)];
  private lastEmote = 'none'; private lastHead = new THREE.Vector2(); private lastImpact = 0; private t = 0;
  private blinkDir = 0; private blinkHold = 0; private glance = 0;
  private rams: { bar: THREE.Bone; mouth: THREE.Bone; rod: THREE.Bone; tip: THREE.Bone; pa: THREE.Object3D; pb: THREE.Object3D; dir: THREE.Vector3; len: number }[];
  constructor(private rig: Rig, private data: THREE.Bone[]) {
    const by = rig.bones as Record<string, THREE.Bone>;
    this.rams = allRams().map((r) => {
      const bar = rig.extra[`${r.id}_barrel`], rod = rig.extra[`${r.id}_rod`], dir = new THREE.Vector3().subVectors(rig.bind[rod.name], rig.bind[bar.name]);
      return { bar, rod, tip: rig.extra[`${r.id}_tip`], pa: by[r.a], pb: by[r.b], mouth: rig.extra[`${r.id}_mouth`], len: dir.length(), dir: dir.normalize() };
    });
    this.writeEyes(0, 0);
  }

  private writeEyes(slide: number, split: number) {
    this.eyes.forEach((e, i) => {
      const m = this.data[1 + i].matrixWorld.elements;
      m[0] = e.x; m[1] = e.y; m[2] = e.w; m[3] = Math.max(0.0016, e.h); m[4] = e.tilt; m[5] = e.bend; m[6] = e.lum; m[7] = this.glitch + i;
    });
    const g = this.data[0].matrixWorld.elements;
    g[8] = this.jitter; g[9] = slide; g[10] = split; g[11] = this.red;
  }

  update(dt: number, s: DriveState) {
    dt = Math.min(Math.max(dt, 0), 0.1);
    this.t += dt;
    const t = s.time + s.seed * 3.1, E = this.rig.extra, et = s.emoteTime, em = s.hit > 0.4 && s.emote === 'none' ? 'hit' : s.emote;
    const fresh = em !== this.lastEmote; this.lastEmote = em;

    // ---- face
    let f: Eye = s.waiting ? FACES.ready : FACES.rest, extraW = 0, split = 0, slide = 0, snap = 14;
    let red = 0, jit = 0, asym = 0;
    const moving = clamp(s.speed01, 0, 1);
    switch (em) {
      case 'select': f = et < 0.25 ? FACES.wide : et < 1.3 ? FACES.eager : FACES.joy; break;
      case 'cheer': f = FACES.joy; break;
      case 'win': f = et % 5 < 3.6 ? FACES.joy : FACES.eager; break;
      case 'lose': f = FACES.sad; break;
      case 'trick': f = et < 0.3 ? FACES.wide : FACES.joy; break;
      case 'throw': case 'throwBack': f = FACES.aim; asym = 1; break;
      case 'boost': f = FACES.boost; break;
      case 'hit': {
        f = FACES.hurt; snap = 60; red = 0.8;
        const k = Math.floor(this.t * 16);
        slide = (hash(k) - 0.5) * 0.06; split = (hash(k + 9) - 0.5) * 0.016; extraW = (hash(k + 4) - 0.5) * 0.014;
        jit = et < 0.8 ? 0.7 : 0.25; this.glitch = k % 50;
        if (et > 0.8) { slide *= 0.5; snap = 25; }
        break;
      }
      case 'none':
        if ((s.aware?.brace ?? 0) > 0.25) f = s.aware!.brace > 0.6 ? FACES.hurt : FACES.wide;
        else if (s.boost > 0.3) f = FACES.boost;
        else if (s.air > 0.5) f = FACES.wide;
        else if (s.drift > 0.3) f = FACES.aim;
        else if (s.glide > 0.5) f = FACES.eager;
        else if (moving > 0.3) f = FACES.focus;
        break;
      default: { const never: never = em; void never; }
    }
    this.jitter = ease(this.jitter, jit, 20, dt); this.red = ease(this.red, red, 10, dt);
    // blinks and idle glances
    const per = 3.7, ph = (t % per) / per, cyc = Math.floor(t / per);
    const bt = ph * per - hash(cyc) * 2.5 - 0.4;
    const blink = em === 'none' || em === 'lose' ? 1 - 0.92 * clamp(1 - Math.abs(bt) / 0.11, 0, 1) : 1;
    this.glance = ease(this.glance, s.idle > 0.5 && em === 'none' ? (hash(Math.floor(t / 2.3)) - 0.5) * 0.014 : clamp(s.look + (s.aware?.look ?? 0) + s.steer * 0.5, -1, 1) * -0.008, 8, dt);
    const bob = em === 'win' || em === 'cheer' ? Math.abs(Math.sin(et * 7)) * 0.005 : 0;
    this.eyes.forEach((e, i) => {
      for (const k of EYE_KEYS) e[k] = ease(e[k], f[k] * (k === 'h' && asym && i === 0 ? 0.55 : 1), snap, dt);
    });
    this.eyes.forEach((e, i) => Object.assign(this.saved[i], e));
    this.eyes.forEach((e, i) => {
      // eyes[0] is the -x side of the visor, the driver's right
      e.x += (i === 0 ? -1 : 1) * this.glance; e.y += bob; e.w = Math.max(0.01, e.w + extraW); e.h = 0.0016 + (e.h - 0.0016) * blink;
      if (em === 'hit' && hash(Math.floor(this.t * 24) + i) < 0.2) e.lum *= 0.3;
      if (s.emote === 'select' && et < 0.3) e.lum *= et < 0.08 ? 0 : 1.4;
    });
    this.writeEyes(slide, split);
    this.eyes.forEach((e, i) => Object.assign(e, this.saved[i]));

    // ---- drum: idles with the throttle, pays out on boost, races on a win
    const spin = em === 'win' ? 11 + Math.sin(et * 3) * 3 : em === 'cheer' || em === 'trick' ? 7 : em === 'hit' ? -9 : em === 'select' ? 5 : em === 'lose' ? -0.3
      : s.waiting ? 4 * s.throttle : 0.25 + moving * 2.2 + s.boost * 9 + s.accel * 0.15;
    this.drumV = ease(this.drumV, spin, 4, dt);
    this.drumA = (this.drumA + this.drumV * dt) % (Math.PI * 2);
    E.drum.quaternion.setFromAxisAngle(X, this.drumA);

    // ---- antenna
    chainPose(this.rig.root, this.rig.bones.head, va, qa);
    eul.setFromQuaternion(qa, 'YXZ');
    if (dt > 0) {
      this.az.v -= clamp((eul.z - this.lastHead.x) / dt, -6, 6) * dt * 3;
      this.ax.v -= clamp((eul.x - this.lastHead.y) / dt, -6, 6) * dt * 3;
    }
    this.lastHead.set(eul.z, eul.x);
    if (s.impact > this.lastImpact + 0.1) this.ax.v -= 9 * s.impact;
    this.lastImpact = s.impact;
    if (fresh) { this.ax.v += em === 'select' ? -12 : 6; this.az.v += em === 'hit' ? 14 : 5; }
    if (em === 'select' && et > 1.3 && et - dt <= 1.3) this.az.v += 10;
    const buzz = Math.sin(t * 23) * 0.025 * moving + (em === 'win' ? Math.sin(et * 9) * 0.3 : 0);
    const ax = this.ax.step(0.22 * moving + s.boost * 0.15 - clamp(s.accel * 0.01, -0.2, 0.2) + (em === 'lose' ? -0.25 : 0), dt);
    const az = this.az.step(-s.lean * 0.3 + buzz, dt);
    E.ant0.rotation.set(ax * 0.5, 0, az * 0.5); E.ant1.rotation.set(ax * 0.8, 0, az * 0.8);

    // ---- pauldrons follow a share of the arm and pump on their actuators
    const sig = signalsOf(this.rig);
    const pump = em === 'win' || em === 'cheer' ? (sig?.beat !== undefined ? sig.beat * 2 - 1 : Math.sin(et * 8)) : 0;
    const base = (em === 'select' || em === 'cheer' || em === 'win' ? 0.5 : em === 'lose' ? -0.8 : em === 'hit' ? 1 : 0) + s.boost * -0.4 + (s.waiting ? Math.sin(t * 20) * 0.08 * s.throttle : Math.sin(t * 1.7) * 0.12) - s.impact * 1.2 + (sig?.effort ?? 0) * 0.4 + (em === 'none' ? (s.aware?.brace ?? 0) * 0.8 : 0);
    SIDES.forEach((sd, i) => {
      const k = i ? 1 : -1, v = this.shrug[i].step(clamp(base + pump * k * 0.6 + s.lean * k * 0.5, -1, 1) * 0.5, dt) * 2;
      const arm = this.rig.bones[`upperArm${sd}`].quaternion;
      const ang = 2 * Math.acos(Math.min(1, Math.abs(arm.w)));
      const share = Math.min(0.3, 0.45 / Math.max(ang, 1e-3));
      const p = E[`pauldron${sd}`];
      p.quaternion.identity().slerp(arm, share).premultiply(qt.setFromEuler(eul.set(0, 0, k * v * 0.09)));
      p.position.copy(this.rig.bind[p.name]).sub(this.rig.bind[`clavicle${sd}`]); p.position.y += v * 0.008;
    });

    // ---- lamps
    const g = this.data[0].matrixWorld.elements;
    // signal before an overtake and into committed turns
    const want = Math.abs(s.steer) > 0.45 && moving > 0.2 ? Math.sign(s.steer) : s.drift > 0.4 ? s.driftDir : 0;
    if (want) { this.blinkDir = want; this.blinkHold = 1.4; } else if ((this.blinkHold -= dt) <= 0) this.blinkDir = 0;
    const bp = (t * 1.8) % 1, on = smoothstep(bp, 0, 0.08) * (1 - smoothstep(bp, 0.5, 0.62));
    let l = this.blinkDir > 0 ? on : 0.04, r = this.blinkDir < 0 ? on : 0.04;
    if (em === 'cheer' || em === 'select') l = r = et < 1.8 ? (Math.floor(et * 5) % 2 ? 0.04 : 1) : 0.2;
    if (em === 'win' || em === 'hit') { const a = Math.floor(et * 4) % 2; l = em === 'hit' ? on : a; r = em === 'hit' ? on : 1 - a; }
    g[4] = l; g[5] = r;
    g[6] = em === 'lose' ? 0.1 : 0.25 + 0.75 * Math.pow(Math.max(0, Math.sin(t * (s.boost > 0.3 ? 9 : 2.4))), 6);
    const toot = em === 'win' ? et % 4 : em === 'cheer' ? et - 0.2 : -1;
    g[7] = (toot > 0.1 && toot < 0.45) || (toot > 0.6 && toot < 1.3) ? 1 : 0.03;
    g[3] = em === 'hit' ? on : 0.3 + 0.4 * s.boost + 0.15 * Math.sin(t * 2);

    this.solveRams();
    this.rig.root.updateMatrixWorld(true);
  }

  solveRams() {
    for (const r of this.rams) {
      chainPose(this.rig.root, r.pa, va, qa); va.add(vd.copy(r.bar.position).applyQuaternion(qa));
      chainPose(this.rig.root, r.pb, vb, qb); vb.add(vd.copy(r.rod.position).applyQuaternion(qb));
      const len = vd.subVectors(vb, va).length(); vd.divideScalar(len || 1);
      aim(r.bar, r.dir, vd, qa); aim(r.rod, r.dir, vd, qb);
      // Beyond the designed stroke the barrel shortens and the rod pays out, so the pair never parts.
      const bl = r.len * BARREL, barrel = Math.min(bl, len * 0.8);
      r.mouth.position.copy(r.dir).multiplyScalar(barrel - bl);
      const rest = r.len * (1 - ROD_GAP), want = len - barrel / 2;
      r.tip.position.copy(r.dir).multiplyScalar(rest - want);
    }
  }
}

const loc = new THREE.Vector3();
function aim(b: THREE.Bone, rest: THREE.Vector3, d: THREE.Vector3, parent: THREE.Quaternion) {
  loc.copy(d).applyQuaternion(qt.copy(parent).invert());
  b.quaternion.setFromUnitVectors(rest, loc);
}
