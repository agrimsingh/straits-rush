/** Allocation-free kinematics in rig space. */
import * as THREE from 'three';

const m4 = new THREE.Matrix4();
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
const d = new THREE.Vector3(), pl = new THREE.Vector3(), n = new THREE.Vector3(), bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3();
const mid = new THREE.Vector3(), end = new THREE.Vector3();

/** Second-order dynamics (semi-implicit, substepped). */
export class Spring {
  x = 0; v = 0;
  k: number; c: number;
  /** hz: natural frequency, zeta: damping ratio. */
  constructor(hz: number, zeta: number, tempo = 1) {
    const w = Math.PI * 2 * hz * tempo;
    this.k = w * w; this.c = 2 * zeta * w;
  }
  step(target: number, dt: number) {
    // Implicit damping keeps large steps stable.
    if (dt <= 0.02) {
      this.v = (this.v + (target - this.x) * this.k * dt) / (1 + (this.c + this.k * dt) * dt);
      this.x += this.v * dt;
    } else {
      const cnt = Math.ceil(dt / 0.017), h = dt / cnt, inv = 1 / (1 + (this.c + this.k * h) * h);
      for (let i = 0; i < cnt; i++) { this.v = (this.v + (target - this.x) * this.k * h) * inv; this.x += this.v * h; }
    }
    return this.x;
  }
}

/** Rotation from yaw (about Y), then pitch (rotation.x), then roll (rotation.z). */
export function ypr(out: THREE.Quaternion, pitch: number, yaw: number, roll: number): THREE.Quaternion {
  const c1 = Math.cos(pitch / 2), s1 = Math.sin(pitch / 2), c2 = Math.cos(yaw / 2), s2 = Math.sin(yaw / 2), c3 = Math.cos(roll / 2), s3 = Math.sin(roll / 2);
  // YXZ order
  return out.set(s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3);
}

/** Orientation whose +X is `a` and whose +Y leans toward `b`. */
export function basis(out: THREE.Quaternion, a: THREE.Vector3, b: THREE.Vector3): THREE.Quaternion {
  bx.copy(a).normalize();
  bz.crossVectors(bx, b);
  if (bz.lengthSq() < 1e-10) bz.set(bx.y, bx.z, bx.x);
  bz.normalize();
  by.crossVectors(bz, bx);
  return out.setFromRotationMatrix(m4.makeBasis(bx, by, bz));
}

/** Twist angle of q about unit axis. */
export function twistAngle(q: THREE.Quaternion, ax: THREE.Vector3): number {
  let w = q.w, s = q.x * ax.x + q.y * ax.y + q.z * ax.z;
  if (w < 0) { w = -w; s = -s; }
  return 2 * Math.atan2(s, w);
}

export class Node {
  readonly p = new THREE.Vector3();
  readonly q = new THREE.Quaternion();
  readonly rest = new THREE.Vector3();
  constructor(readonly bone: THREE.Bone, readonly parent: Node | null) { this.rest.copy(bone.position); }
  /** Forward kinematics. */
  fk() {
    const l = this.bone, par = this.parent;
    if (!par) { this.p.copy(l.position); this.q.copy(l.quaternion); return this; }
    this.p.copy(l.position).applyQuaternion(par.q).add(par.p);
    this.q.multiplyQuaternions(par.q, l.quaternion);
    return this;
  }
  /** Set orientation in rig space. */
  world(q: THREE.Quaternion) {
    this.q.copy(q);
    this.bone.quaternion.copy(this.parent!.q).invert().multiply(q);
    return this;
  }
}

/** Two-bone limb with a hinge-consistent twist. Reproduces the bind pose exactly. */
export class Limb {
  readonly l1: number; readonly l2: number; readonly reach: number;
  readonly dir1 = new THREE.Vector3(); readonly dir2 = new THREE.Vector3();
  readonly pole = new THREE.Vector3();
  readonly hinge = new THREE.Vector3();
  private inv1 = new THREE.Quaternion(); private inv2 = new THREE.Quaternion();
  readonly restTarget: THREE.Vector3;
  constructor(readonly upper: Node, readonly lower: Node, readonly tip: Node) {
    this.l1 = lower.rest.length(); this.l2 = tip.rest.length(); this.reach = this.l1 + this.l2;
    this.dir1.copy(lower.rest).normalize(); this.dir2.copy(tip.rest).normalize();
    this.restTarget = tip.p.clone();
    d.subVectors(tip.p, upper.p).normalize();
    this.pole.subVectors(lower.p, upper.p);
    this.pole.addScaledVector(d, -this.pole.dot(d)).normalize();
    this.hinge.crossVectors(d, this.pole).normalize();
    basis(this.inv1, this.dir1, this.hinge).invert();
    basis(this.inv2, this.dir2, this.hinge).invert();
  }
  solve(target: THREE.Vector3, pole: THREE.Vector3, tipQ: THREE.Quaternion, lowerTwist = 0) {
    const { upper, lower, tip, l1, l2 } = this;
    upper.p.copy(upper.bone.position).applyQuaternion(upper.parent!.q).add(upper.parent!.p);
    d.subVectors(target, upper.p);
    let dist = d.length();
    if (dist < 1e-6) { d.set(0, 0, -1); dist = 1e-6; }
    d.divideScalar(dist);
    // Soft limit so the elbow never snaps straight.
    const hard = this.reach * 0.998, soft = this.reach * 0.96;
    if (dist > soft) { const r = hard - soft; dist = soft + r * (1 - Math.exp(-(dist - soft) / r)); }
    const minD = Math.abs(l1 - l2) + 0.08;
    if (dist < minD) dist = minD;
    const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(1e-8, l1 * l1 - along * along));
    pl.copy(pole).addScaledVector(d, -pole.dot(d));
    if (pl.lengthSq() < 1e-8) pl.copy(this.pole).addScaledVector(d, -this.pole.dot(d));
    pl.normalize();
    n.crossVectors(d, pl);
    mid.copy(upper.p).addScaledVector(d, along).addScaledVector(pl, h);
    end.copy(upper.p).addScaledVector(d, dist);
    basis(qa, d.subVectors(mid, upper.p), n).multiply(this.inv1);
    upper.world(qa);
    lower.p.copy(mid);
    basis(qa, d.subVectors(end, mid), n).multiply(this.inv2);
    if (lowerTwist > 0) {
      qb.copy(qa).invert().multiply(tipQ);
      let a = twistAngle(qb, this.dir2);
      a = a > 1.6 ? 1.6 : a < -1.6 ? -1.6 : a;
      qa.multiply(qb.setFromAxisAngle(this.dir2, a * lowerTwist));
    }
    lower.world(qa);
    tip.p.copy(end);
    tip.world(tipQ);
  }
}
