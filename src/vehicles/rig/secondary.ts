/** Secondary motion for named extra bones: spring chains, face and appendages. */
import * as THREE from 'three';
import { FIT, type V3 } from '../core/fit';
import type { Rig } from '../core/types';
import { CLAW, CREST, EARBACK, EFFORT, JOY, BROW, RETRACT, SPREAD, EXCITE } from './pose';
import { Spring, ypr } from './solve';

export interface BoneOptions {
  /** Rotation axis and angle at drive = 1. */
  axis?: V3; angle?: number;
  /** Translation at drive = 1. */
  move?: V3;
  /** Scale at drive = 1. */
  scale?: V3 | number;
  rest?: number;
  off?: boolean;
  /** Chains. */
  dir?: V3; stiffness?: number; damping?: number; amount?: number; maxAngle?: number; wind?: number;
  /** Spinners. */
  speed?: number; idle?: number;
}

export function configureBone(rig: Rig, name: string, opts: BoneOptions) {
  const b = rig.extra[name];
  if (b) b.userData.rig = { ...b.userData.rig, ...opts };
}

/** Inputs the animator feeds the secondary system each frame. */
export interface SecondaryInput {
  dt: number; time: number; cheap: boolean;
  pose: Float64Array;
  /** Acceleration felt at the body in m/s²-ish units. */
  ax: number; ay: number; az: number;
  /** Angular velocity of the head. */
  hwx: number; hwy: number;
  speed: number; air: number;
  blink: number; jaw: number; gazeX: number; gazeY: number;
  open: Float64Array; point: Float64Array; thumb: Float64Array;
  rnd: () => number;
}

interface Family { hz: number; zeta: number; gain: number; max: number; wind: number; flutter: number; wag: number; dir: V3; lift: number }
const FAM: Record<string, Family> = {
  tail: { hz: 2.4, zeta: 0.35, gain: 0.03, max: 0.22, wind: 0.02, flutter: 0.015, wag: 0.14, dir: [0, 0, 1], lift: 0.07 },
  plume: { hz: 3.0, zeta: 0.28, gain: 0.04, max: 0.25, wind: 0.06, flutter: 0.035, wag: 0.1, dir: [0, 0.4, 1], lift: 0.08 },
  feather: { hz: 4, zeta: 0.3, gain: 0.05, max: 0.3, wind: 0.12, flutter: 0.06, wag: 0.06, dir: [0, 0, 1], lift: 0.06 },
  cloth: { hz: 3.2, zeta: 0.3, gain: 0.06, max: 0.45, wind: 0.35, flutter: 0.09, wag: 0, dir: [0, -0.6, 0.8], lift: 0.12 },
  hair: { hz: 2.8, zeta: 0.3, gain: 0.06, max: 0.4, wind: 0.3, flutter: 0.05, wag: 0, dir: [0, -1, 0.2], lift: 0.15 },
  antenna: { hz: 3.6, zeta: 0.14, gain: 0.07, max: 0.45, wind: 0.12, flutter: 0.05, wag: 0.15, dir: [0, 1, 0], lift: 0.1 },
  cable: { hz: 2.6, zeta: 0.2, gain: 0.04, max: 0.25, wind: 0.03, flutter: 0.02, wag: 0, dir: [0, -1, 0], lift: 0.05 },
  ear: { hz: 5, zeta: 0.3, gain: 0.05, max: 0.5, wind: 0.2, flutter: 0.03, wag: 0.1, dir: [0, 1, 0.2], lift: 0.1 },
  jiggle: { hz: 4.5, zeta: 0.3, gain: 0.025, max: 0.12, wind: 0, flutter: 0.005, wag: 0.03, dir: [0, -1, 0], lift: 0.03 },
};

const optsOf = (b: THREE.Object3D): BoneOptions => b.userData.rig ?? {};
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();

interface Seg { bone: THREE.Bone; rest: THREE.Vector3; lat: THREE.Vector3; up: THREE.Vector3; sx: Spring; sy: Spring; flat: THREE.Quaternion | null }
interface Chain { fam: Family; segs: Seg[]; amount: number; max: number; wind: number; phase: number; onHead: boolean; ear: boolean; twitch: number; nextTwitch: number }

function onHead(b: THREE.Object3D) { for (let o = b.parent; o; o = o.parent) if (o.name === 'head' || o.name === 'neck') return true; return false; }

/** Rotation axis that swings `dir` toward `to`. */
function swingAxis(dir: THREE.Vector3, to: THREE.Vector3) {
  const a = new THREE.Vector3().crossVectors(dir, to);
  if (a.lengthSq() < 0.02) a.crossVectors(dir, Math.abs(to.y) > 0.5 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0));
  return a.normalize();
}
const RIGHT = new THREE.Vector3(1, 0, 0), UP = new THREE.Vector3(0, 1, 0), BACK = new THREE.Vector3(0, 0, 1), DOWN = new THREE.Vector3(0, -1, 0);

type Source = (i: SecondaryInput) => number;
interface Driven { bone: THREE.Bone; rest: THREE.Vector3; src: Source; bias: number; axis: THREE.Vector3 | null; angle: number; move: THREE.Vector3 | null; scale: THREE.Vector3 | null; fine: boolean }

const clim = (v: number, m: number) => (v > m ? m : v < -m ? -m : v);
const ch = (c: number): Source => (i) => i.pose[c];
const RIM = new THREE.Vector3().crossVectors(new THREE.Vector3(...FIT.wheelAxis), RIGHT).normalize();

function drivenDef(name: string): { src: Source; def: BoneOptions; fine?: boolean } | null {
  const m = /^([a-zA-Z]+?)([LR])?(\d*)$/.exec(name);
  if (!m) return null;
  const fam = m[1], side = m[2], k = side === 'L' ? -1 : 1, si = side === 'L' ? 0 : 1;
  const X: V3 = [1, 0, 0];
  const rim: V3 = [0, -RIM.y * k, -RIM.z * k];
  switch (fam) {
    case 'jaw': return { src: (i) => i.jaw, def: { angle: -0.3, axis: X } };
    case 'lid': case 'eyelid': return { src: (i) => i.blink, def: { angle: -1.2, axis: X }, fine: true };
    case 'lidLow': return { src: (i) => Math.max(i.pose[JOY] * 0.6, i.blink * 0.8), def: { angle: 0.5, axis: X }, fine: true };
    case 'brow': return { src: ch(BROW), def: { move: [0, 0.01, 0] }, fine: true };
    case 'crest': case 'comb': return { src: ch(CREST), def: { angle: 0.3, axis: X } };
    case 'membrane': case 'wing': case 'fin': return { src: ch(SPREAD), def: { angle: 0.8 * k, axis: [0, 0, 1] } };
    case 'stalk': return { src: ch(RETRACT), def: { scale: 0.4 } };
    case 'piston': return { src: (i) => Math.max(i.pose[EFFORT], i.pose[CLAW] * 0.5 * i.pose[JOY]), def: { move: [0, 0.02, 0] } };
    case 'fingers': return { src: (i) => i.open[si], def: { angle: 1.1, axis: rim }, fine: true };
    case 'index': return { src: (i) => Math.max(i.open[si], i.point[si]), def: { angle: 1.1, axis: rim }, fine: true };
    case 'thumb': return { src: (i) => Math.max(i.open[si] * 0.6, i.thumb[si]), def: { angle: 0.6, axis: [k * 0.8, 0, -0.6] }, fine: true };
  }
  if (fam.startsWith('claw')) return { src: ch(CLAW), def: { angle: 0.45, axis: X } };
  return null;
}

export class Secondary {
  readonly chains: Chain[] = [];
  readonly driven: Driven[] = [];
  private eyes: { bone: THREE.Bone; rest: THREE.Vector3; max: number }[] = [];
  private spinners: { bone: THREE.Bone; rest: THREE.Vector3; axis: THREE.Vector3; speed: number; idle: number; a: number; v: number }[] = [];
  private asleep = false;
  readonly empty: boolean;

  constructor(rig: Rig, amount: number, tempo: number) {
    const groups: { fam: string; bones: THREE.Bone[] }[] = [];
    const groupOf = new Map<THREE.Object3D, number>();
    let idx = 0;
    for (const name of Object.keys(rig.extra)) {
      const b = rig.extra[name], o = optsOf(b);
      if (o.off || b.userData.manual) continue;
      const cm = /^(tail|plume|feather|cloth|hair|antenna|cable|ear|jiggle)([A-Za-z]*?)(\d*)$/.exec(name);
      if (cm && !(o.axis || o.move || o.scale)) {
        if (amount <= 0) continue;
        const gi = b.parent ? groupOf.get(b.parent) : undefined;
        if (gi !== undefined && groups[gi].bones[groups[gi].bones.length - 1] === b.parent && groups[gi].fam === cm[1]) { groups[gi].bones.push(b); groupOf.set(b, gi); }
        else { groupOf.set(b, groups.length); groups.push({ fam: cm[1], bones: [b] }); }
        continue;
      }
      if (/^eye[LR]?$/.test(name)) { this.eyes.push({ bone: b, rest: b.position.clone(), max: o.maxAngle ?? 0.35 }); continue; }
      if (/^spin/.test(name)) { this.spinners.push({ bone: b, rest: b.position.clone(), axis: new THREE.Vector3(...(o.axis ?? [1, 0, 0])).normalize(), speed: o.speed ?? 12, idle: o.idle ?? 0, a: 0, v: 0 }); continue; }
      const dd = cm ? { src: ch(EARBACK), def: {} as BoneOptions } : drivenDef(name);
      if (!dd) continue;
      const custom = o.axis || o.angle !== undefined || o.move || o.scale !== undefined ? o : dd.def;
      const sc = custom.scale;
      this.driven.push({
        bone: b, rest: b.position.clone(), src: dd.src, bias: o.rest ?? 0, fine: !!dd.fine,
        axis: custom.angle ? new THREE.Vector3(...(custom.axis ?? [1, 0, 0])).normalize() : null, angle: custom.angle ?? 0,
        move: custom.move ? new THREE.Vector3(...custom.move) : null,
        scale: sc === undefined ? null : typeof sc === 'number' ? new THREE.Vector3(sc, sc, sc) : new THREE.Vector3(...sc),
      });
    }
    for (const g of groups) {
      const f = FAM[g.fam], o = optsOf(g.bones[0]);
      const hz = f.hz * (o.stiffness ?? 1) * tempo, zeta = f.zeta * (o.damping ?? 1);
      const dir = new THREE.Vector3(...(o.dir ?? f.dir)).normalize();
      const many = g.bones.length > 2 ? 1.6 / g.bones.length : 1;
      const segs = g.bones.map((b, i) => {
        if (!o.dir && i < g.bones.length - 1 && g.bones[i + 1].position.lengthSq() > 1e-8) dir.copy(g.bones[i + 1].position).normalize();
        const seg: Seg = {
          bone: b, rest: b.position.clone(), lat: swingAxis(dir, RIGHT),
          up: swingAxis(dir, g.fam === 'cloth' || g.fam === 'hair' || g.fam === 'antenna' || g.fam === 'ear' ? BACK : g.fam === 'jiggle' || g.fam === 'cable' ? DOWN : UP),
          sx: new Spring(hz * (1 - i * 0.04), zeta), sy: new Spring(hz * (1 - i * 0.04), zeta),
          flat: g.fam === 'ear' ? new THREE.Quaternion().setFromAxisAngle(swingAxis(dir, BACK), 0.6 * many) : null,
        };
        return seg;
      });
      this.chains.push({ fam: f, segs, amount: amount * (o.amount ?? 1) * many, max: o.maxAngle ?? f.max * (o.amount ?? 1), wind: o.wind ?? 1, phase: idx++ * 1.7, onHead: onHead(g.bones[0]), ear: g.fam === 'ear', twitch: 0, nextTwitch: 1.5 + idx });
    }
    this.empty = !this.chains.length && !this.driven.length && !this.eyes.length && !this.spinners.length;
  }

  /** Put everything back at rest (LOD2). */
  sleep() {
    if (this.asleep) return;
    this.asleep = true;
    const r = (x: { bone: THREE.Bone; rest: THREE.Vector3 }) => { x.bone.position.copy(x.rest); x.bone.quaternion.identity(); x.bone.scale.set(1, 1, 1); };
    for (const c of this.chains) for (const s of c.segs) { r(s); s.sx.x = s.sx.v = s.sy.x = s.sy.v = 0; }
    this.driven.forEach(r); this.eyes.forEach(r); this.spinners.forEach(r);
  }

  update(i: SecondaryInput) {
    this.asleep = false;
    const { dt, time: t, pose } = i;
    const joy = pose[JOY], exc = pose[EXCITE], sp = Math.min(1.4, i.speed);
    for (let c = 0; c < this.chains.length; c++) {
      const C = this.chains[c], f = C.fam, A = C.amount;
      // Inputs are the inertial push on loose parts: x right, y up, z back.
      const trailing = f === FAM.tail || f === FAM.plume || f === FAM.feather;
      const G0 = f.gain * A;
      let push = i.ax * G0;
      let lift = (trailing ? i.ay + i.az * 0.4 : f === FAM.jiggle || f === FAM.cable ? -i.ay : i.az - i.ay) * G0;
      if (C.onHead) { push += i.hwy * 0.03 * A; lift += i.hwx * 0.03 * A; }
      lift += (f.wind * sp * C.wind + f.lift * i.air) * A + joy * 0.05 * A;
      const wagF = f === FAM.antenna ? 16 : 11;
      const wag = f.wag * (f === FAM.antenna ? exc : joy) * A;
      const fl = f.flutter * sp * A * C.wind;
      const idleSway = (trailing ? 0.025 : 0.008) * A;
      let flat = 0;
      if (C.ear) {
        flat = pose[EARBACK] > 1.2 ? 1.2 : pose[EARBACK];
        if ((C.nextTwitch -= dt) < 0) { C.twitch = 1; C.nextTwitch = 2 + i.rnd() * 5; }
        C.twitch *= Math.exp(-dt * 10);
        push += C.twitch * 0.35 * A;
      }
      const nseg = C.segs.length;
      for (let s = 0; s < nseg; s++) {
        const g = C.segs[s], ph = C.phase + s * 0.9;
        // Successive segments lag, which carries a wave down the chain.
        const lag = s / Math.max(1, nseg - 1);
        let tx = push * (0.7 + 0.6 * lag) + idleSway * Math.sin(t * 1.3 - ph);
        let ty = lift * (0.7 + 0.6 * lag);
        if (wag > 0.001) tx += wag * Math.sin(t * wagF - ph);
        if (fl > 0.0005 && !i.cheap) { tx += fl * Math.sin(t * 17 - ph * 1.4 + Math.sin(t * 3.1)); ty += fl * Math.sin(t * 13.3 - ph * 1.2); }
        const mx = C.max;
        tx = tx > mx ? mx : tx < -mx ? -mx : tx; ty = ty > mx ? mx : ty < -mx ? -mx : ty;
        const x = g.sx.step(tx, dt), y = g.sy.step(ty, dt);
        q1.setFromAxisAngle(g.lat, x); q2.setFromAxisAngle(g.up, y);
        g.bone.quaternion.multiplyQuaternions(q1, q2);
        if (g.flat && flat > 0.001) { q1.identity().slerp(g.flat, flat > 1 ? 1 : flat); g.bone.quaternion.multiply(q1); }
        g.bone.position.copy(g.rest); g.bone.scale.set(1, 1, 1);
      }
    }
    for (let n = 0; n < this.driven.length; n++) {
      const D = this.driven[n], b = D.bone;
      let a = D.bias;
      if (!(i.cheap && D.fine)) { a += D.src(i); if (a > 1.3) a = 1.3; else if (a < -1.2) a = -1.2; }
      if (D.axis) b.quaternion.setFromAxisAngle(D.axis, D.angle * a); else b.quaternion.identity();
      b.position.copy(D.rest); if (D.move) b.position.addScaledVector(D.move, a);
      const sc = D.scale;
      if (sc) b.scale.set(Math.max(0.01, 1 + (sc.x - 1) * a), Math.max(0.01, 1 + (sc.y - 1) * a), Math.max(0.01, 1 + (sc.z - 1) * a)); else b.scale.set(1, 1, 1);
    }
    for (let n = 0; n < this.eyes.length; n++) {
      const e = this.eyes[n];
      if (i.cheap) e.bone.quaternion.identity(); else ypr(e.bone.quaternion, -clim(i.gazeY, e.max), clim(i.gazeX, e.max), 0);
      e.bone.position.copy(e.rest); e.bone.scale.set(1, 1, 1);
    }
    for (let n = 0; n < this.spinners.length; n++) {
      const s = this.spinners[n], target = s.idle + s.speed * Math.max(joy, pose[EFFORT] * 0.5);
      s.v += (target - s.v) * (1 - Math.exp(-dt * 4));
      s.a = (s.a + s.v * dt) % (Math.PI * 2);
      s.bone.quaternion.setFromAxisAngle(s.axis, s.a);
      s.bone.position.copy(s.rest); s.bone.scale.set(1, 1, 1);
    }
  }
}
