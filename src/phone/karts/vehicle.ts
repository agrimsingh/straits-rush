/** One kart and driver in a single skinned draw. */
import * as THREE from 'three';
import { clamp, damp, lerp } from '../../core/math';
import { RACERS, racerInfo, type Livery } from '../../vehicles/core/catalog';
import { Drive } from '../../vehicles/core/drive';
import { FIT, type V3 } from '../../vehicles/core/fit';
import type { KartAnchors, Lod, RacerEmote, VehicleView } from '../../vehicles/core/types';
import { ATLAS_SIZE, DB, KB, POSES, tile, type DriverMeta, type KartMeta, type PoseName } from './format';
import { putBone, skinMaterial, type Shared } from './material';
import { level, mergeGeometry, poses, type Model, type Part } from './models';

const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const STEER = new THREE.Vector3(...FIT.wheelAxis).normalize(), WHEEL_C = new THREE.Vector3(...FIT.wheelCenter), PIVOT = new THREE.Vector3(0, 0.25, 0), ONE = new THREE.Vector3(1, 1, 1);
const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ');
const t4 = new THREE.Matrix4(), m4 = new THREE.Matrix4(), hub = new THREE.Matrix4(), ch = new THREE.Matrix4();
const v = new THREE.Vector3(), p = new THREE.Vector3(), s3 = new THREE.Vector3(), c3 = new THREE.Vector3(), top = new THREE.Vector3(), col = new THREE.Color();
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const about = (out: THREE.Matrix4, from: THREE.Vector3, r: THREE.Quaternion, to: THREE.Vector3, s = ONE) => out.compose(to, r, s).multiply(t4.makeTranslation(-from.x, -from.y, -from.z));

/** Paint albedo, as the desktop karts use it. */
export function paint(c: string, out: number[] | Float32Array, o = 0) {
  col.set(c);
  const { r, g, b } = col, l = 0.2126 * r + 0.7152 * g + 0.0722 * b, knee = 0.14, span = 0.4;
  const t = l <= knee ? l : knee + span * (1 - Math.exp(-(l - knee) / span));
  const k = (l > 1e-4 ? t / l : 1) * 0.9, m = Math.max(r, g, b) * k, c2 = k * (m > 0.7 ? 0.7 / m : 1);
  out[o] = r * c2 + 0.008; out[o + 1] = g * c2 + 0.008; out[o + 2] = b * c2 + 0.008;
}

const P = Object.fromEntries(POSES.map((n, i) => [n, i])) as Record<PoseName, number>;
const STRIDE = DB.count * 7;
const EMOTE: Partial<Record<RacerEmote, PoseName>> = { cheer: 'cheer', select: 'cheer', trick: 'cheer', win: 'win', lose: 'lose', hit: 'hit', throw: 'throw', throwBack: 'throwBack', boost: 'boost' };

/** Blend of baked poses: per bone a quaternion and an offset. */
export class PoseMix {
  readonly out = new Float32Array(STRIDE);
  constructor(readonly table: Float32Array) { this.reset(); }
  reset() { this.out.set(this.table.subarray(0, STRIDE)); }
  mix(name: PoseName | number, w: number) {
    if (w <= 0.002) return;
    const o = (typeof name === 'number' ? name : P[name]) * STRIDE, T = this.table, O = this.out;
    w = Math.min(1, w);
    for (let i = 0; i < STRIDE; i += 7) {
      const j = o + i, sg = O[i] * T[j] + O[i + 1] * T[j + 1] + O[i + 2] * T[j + 2] + O[i + 3] * T[j + 3] < 0 ? -1 : 1;
      let l = 0;
      for (let k = 0; k < 4; k++) { O[i + k] += (T[j + k] * sg - O[i + k]) * w; l += O[i + k] * O[i + k]; }
      l = 1 / Math.sqrt(l || 1);
      for (let k = 0; k < 4; k++) O[i + k] *= l;
      for (let k = 4; k < 7; k++) O[i + k] += (T[j + k] - O[i + k]) * w;
    }
  }
}

export class PhoneVehicle implements VehicleView {
  readonly root = new THREE.Group();
  readonly pivot = new THREE.Group();
  readonly body = new THREE.Group();
  readonly mesh: THREE.Mesh;
  readonly mat: ReturnType<typeof skinMaterial>;
  readonly drive: Drive;
  readonly carry = { active: false, lift: 0, sway: 0 };
  readonly basePos = new THREE.Vector3();
  readonly baseQuat = new THREE.Quaternion();
  readonly anchors: KartAnchors;
  lod: Lod = 0;
  fixedLod: Lod | null = null;
  /** Extra glow over the body, set by item effects. */
  glow = 0;
  /** 0..1 extra rim light that lifts a rival off the road after dark. */
  emphasis = 0;
  private geos: (THREE.BufferGeometry | undefined)[] = [];
  private mix: PoseMix | null = null;
  private cur = new Float32Array(STRIDE);
  private spin = 0; private lastSpin = NaN; private glide = 0; private brake = 0; private acc = 0; private frame = 0;
  private fill: boolean;
  private emoteW = 0; private emotePose = 0;
  private K: KartMeta; private D: DriverMeta | null;

  constructor(public id: number, readonly racerId: string, readonly kartId: string, readonly livery: Livery, kart: Model<KartMeta>, driver: Model<DriverMeta> | null, sh: Shared, levels: number[], ghost = false) {
    this.K = kart.meta; this.D = driver?.meta ?? null;
    this.anchors = kart.meta.anchors;
    this.drive = new Drive(id);
    this.drive.wheelRadius = this.anchors.wheelRadius;
    const r = racerInfo(racerId);
    this.fill = !!r && (r.kind === 'human' || r.kind === 'automaton' || r.rig === 'wide-mount');
    for (const l of levels) {
      const parts: Part[] = [level(kart, l)];
      if (driver) parts.push(level(driver, l));
      this.geos[l] = mergeGeometry(parts);
    }
    this.mat = skinMaterial(sh, ghost, levels[0] === 0 ? { kart: kart.hi?.maps ?? null, driver: driver?.hi?.maps ?? null } : undefined);
    this.setLivery(livery);
    const [x0, y0] = tile(0), [x, y] = tile(Math.max(0, r ? RACERS.indexOf(r) : 0));
    this.mat.uniforms.uInst.value.set((x - x0) / ATLAS_SIZE, (y - y0) / ATLAS_SIZE, 0, ghost ? 0.35 : 0);
    if (driver) { this.mix = new PoseMix(poses(driver)); this.cur.set(this.mix.out); }
    this.lod = levels[0] as Lod;
    this.mesh = new THREE.Mesh(this.geos[this.lod], this.mat);
    this.mesh.name = `kart-${kartId}`;
    this.root.name = `vehicle-${id}`;
    this.pivot.position.y = 0.5; this.body.position.y = -0.5;
    this.body.add(this.mesh); this.pivot.add(this.body); this.root.add(this.pivot);
    this.pose(0);
  }
  get state() { return this.drive.s; }
  get triangles() { const g = this.mesh.geometry; return Math.min(g.drawRange.count, g.userData.total) / 3; }

  setLivery(l: Livery) {
    const u = this.mat.uniforms, a = [0, 0, 0];
    paint(l.primary, a); u.uLiv1.value.setRGB(a[0], a[1], a[2]);
    paint(l.secondary, a); u.uLiv2.value.setRGB(a[0], a[1], a[2]);
    paint(l.trim, a); u.uLiv3.value.setRGB(a[0], a[1], a[2]);
  }
  toWorld(pt: V3 | THREE.Vector3Like, out: THREE.Vector3) {
    if ('x' in pt) out.set(pt.x, pt.y, pt.z); else out.set(pt[0], pt[1], pt[2]);
    return out.applyMatrix4(this.body.matrixWorld);
  }
  trigger(em: RacerEmote, d?: number) { this.drive.trigger(em, d); }
  setLod(l: Lod | null) { this.fixedLod = l; if (l !== null) this.applyLod(l); }
  applyLod(l: number) {
    let k = l;
    while (k < 2 && !this.geos[k]) k++;
    while (k > 0 && !this.geos[k]) k--;
    if (k === this.lod || !this.geos[k]) return;
    this.lod = k as Lod; this.state.lod = this.lod;
    this.mesh.geometry = this.geos[k]!;
    this.range();
  }
  private range() {
    const g = this.mesh.geometry, out = this.glide > 0.001 || this.state.glide > 0.001 || this.state.water > 0.05;
    g.setDrawRange(0, out ? g.userData.total : g.userData.stowed);
  }

  step(dt: number, animate = true) {
    const d = this.drive;
    d.step(dt);
    this.root.position.copy(this.basePos);
    this.root.quaternion.copy(this.baseQuat).multiply(q.setFromAxisAngle(Y, d.yaw + d.spin));
    if (d.movePitch || d.moveRoll || d.shift) {
      this.root.position.add(v.set(d.shift, 0, 0).applyQuaternion(this.root.quaternion));
      this.root.quaternion.multiply(q.setFromEuler(e.set(d.movePitch, 0, d.moveRoll)));
    }
    this.pivot.position.y = 0.5 + d.lift + (this.carry.active ? this.carry.lift : 0);
    this.pivot.quaternion.setFromAxisAngle(Z, d.flip + (this.carry.active ? this.carry.sway : 0));
    d.impact?.place(this.root, this.pivot, this.baseQuat, d.yaw + d.spin);
    this.acc += dt; this.frame++;
    const every = this.lod === 2 ? 3 : this.lod === 1 ? 2 : 1;
    if (animate && this.frame % every === 0) { this.pose(Math.min(this.acc, 0.1)); this.acc = 0; } else if (!animate) this.acc = 0;
    this.root.updateMatrixWorld(true);
  }

  pose(dt: number) {
    const s = this.state, K = this.K, B = this.mat.uniforms.uBones.value;
    q3.setFromEuler(e.set(s.pitch * K.gain, 0, s.roll * K.gain));
    about(ch, PIVOT, q3, v.set(0, PIVOT.y + s.heave, 0));
    putBone(B, KB.chassis, ch);
    if (this.fill) putBone(B, KB.fill, ch); else putBone(B, KB.fill, m4.makeScale(0, 0, 0).setPosition(0, 0.4, 0.35));
    putBone(B, KB.steer, about(m4, WHEEL_C, q.setFromAxisAngle(STEER, s.wheelTurn), WHEEL_C).premultiply(ch));

    const air = clamp(Math.max(s.air, s.glide), 0, 1), water = smooth(0, 1, s.water), tilt = 0.35 * water;
    const ds = Number.isNaN(this.lastSpin) ? 0 : s.wheelSpin - this.lastSpin; this.lastSpin = s.wheelSpin;
    const cap = Math.max(dt, 1 / 120) * 22;
    this.spin = (this.spin + clamp(ds, -cap, cap)) % (Math.PI * 200);
    for (let i = 0; i < 4; i++) {
      c3.fromArray(K.wheels[i]);
      const sg = Math.sign(c3.x);
      p.copy(c3); v.copy(c3).applyMatrix4(ch);
      p.y = v.y + clamp(p.y - v.y, -0.07, 0.07);
      v.y -= 0.035; p.lerp(v, air);
      p.y += 0.05 * water; p.x += sg * 0.06 * water;
      q.identity().slerp(q3, air);
      q.multiply(q2.setFromAxisAngle(Y, i > 1 ? 0 : s.steer * K.maxSteer * lerp(1, 0.6, clamp(s.speed01, 0, 1)))).multiply(q2.setFromAxisAngle(Z, -sg * tilt));
      about(hub, c3, q, p);
      putBone(B, KB.hub + i, hub);
      putBone(B, KB.wheel + i, about(m4, c3, q.multiply(q2.setFromAxisAngle(X, -this.spin * (K.wheels[0][1] / c3.y))), p));
      const ext = smooth(0.1, 0.6, s.water);
      putBone(B, KB.foil + i, about(m4, c3, q.identity(), c3, s3.setScalar(Math.max(1e-4, ext))).premultiply(hub));
    }

    const target = clamp(s.glide, 0, 1);
    this.glide = dt > 0 ? (target > this.glide ? Math.min(target, this.glide + dt / 0.4) : Math.max(target, this.glide - dt / 0.35)) : target;
    const rise = smooth(0, 0.5, this.glide), fwd = smooth(0.35, 0.8, this.glide), open = smooth(0.35, 1, this.glide);
    const flex = Math.sin(s.time * 9 + s.seed) * 0.012 * open, g = Math.max(1e-4, smooth(0.02, 0.4, s.glide));
    for (let k = 0; k < 2; k++) {
      const sg = k ? 1 : -1;
      top.set(K.top[0] * sg, K.top[1], K.top[2]);
      v.set(lerp(K.mount[0] * sg, top.x, rise), lerp(K.mount[1], top.y, rise), lerp(K.mount[2], top.z, top.z < K.mount[2] ? fwd : rise));
      putBone(B, KB.strut + k, about(m4, top, q.identity(), v).premultiply(ch));
      q.setFromAxisAngle(Y, -sg * (1 - open) * 1.45).multiply(q2.setFromAxisAngle(Z, sg * (flex + 0.3 * (1 - open))));
      putBone(B, KB.wing + k, about(m4, top, q, v, s3.set(g * lerp(0.3, 1, open), g * lerp(0.5, 1, open), g * lerp(0.45, 1, open))).premultiply(ch));
    }
    this.range();
    if (this.mix) this.poseDriver(dt, B);

    this.brake = damp(this.brake, clamp(s.brake, 0, 1), 30, dt);
    const n = clamp(s.night, 0, 1);
    this.mat.uniforms.uLamp.value.set(lerp(0.25, 2.2, n), (lerp(0.35, 1.8, n) + this.brake * 1.6) * (1 - 0.4 * this.emphasis), s.boost * 2.5, 0.6);
    const inst = this.mat.uniforms.uInst.value;
    inst.z = this.glow;
    if (inst.w <= 0) inst.w = -this.emphasis;
  }

  private poseDriver(dt: number, B: Float32Array) {
    const s = this.state, M = this.mix!, D = this.D!;
    M.reset();
    const lean = clamp(s.lean, -1, 1);
    M.mix(lean > 0 ? P.left : P.right, Math.abs(lean) * 1.3);
    if (s.driftDir) M.mix(s.driftDir > 0 ? P.driftL : P.driftR, s.drift);
    M.mix(P.boost, s.boost * 0.8);
    M.mix(P.air, Math.max(s.air, s.glide) * 0.8);
    if (s.look) M.mix(s.look > 0 ? P.lookL : P.lookR, Math.abs(s.look));
    const em = EMOTE[s.emote];
    if (em) this.emotePose = P[em];
    this.emoteW = dt > 0 ? damp(this.emoteW, em ? 1 : 0, em ? 12 : 6, dt) : em ? 1 : 0;
    M.mix(this.emotePose, this.emoteW);
    if (this.emotePose === P.win) M.mix(P.win2, this.emoteW * (0.5 + 0.5 * Math.sin(s.emoteTime * 4)));
    M.mix(P.hit, s.hit * (em && em !== 'hit' ? 0.3 : 0.8));

    const C = this.cur, O = M.out, k = dt > 0 ? 1 - Math.exp(-16 * dt) : 1;
    const rc = s.recoil, t = s.time + s.seed * 1.3, en = D.energy;
    const bob = Math.sin(t * 2.2) * 0.004 * s.idle + Math.sin(t * 17) * 0.0025 * Math.min(1, s.speed01);
    // A little more lean than the captured pose, so steering reads from the chase camera.
    const extra = (lean * 0.06 + s.driftDir * s.drift * 0.06) * (D.kindOf === 'biped' ? 1 : 0.5);
    c3.fromArray(D.pivots[DB.torso]);
    q3.setFromAxisAngle(Z, extra);
    for (let b = 0; b < DB.count; b++) {
      const i = b * 7, sg = C[i] * O[i] + C[i + 1] * O[i + 1] + C[i + 2] * O[i + 2] + C[i + 3] * O[i + 3] < 0 ? -1 : 1;
      for (let j = 0; j < 4; j++) C[i + j] += (O[i + j] * sg - C[i + j]) * k;
      for (let j = 4; j < 7; j++) C[i + j] += (O[i + j] - C[i + j]) * k;
      q.set(C[i], C[i + 1], C[i + 2], C[i + 3]).normalize();
      c3.fromArray(D.pivots[b]);
      v.set(c3.x + C[i + 4], c3.y + C[i + 5], c3.z + C[i + 6]);
      if (b !== DB.base) v.y += bob;
      if (b >= DB.head && b <= DB.foreR) {
        // Head and arms ride along with the extra torso lean, the hands less so.
        const f = b === DB.foreL || b === DB.foreR ? 0.3 : b === DB.head ? 1 : 0.7;
        top.fromArray(D.pivots[DB.torso]);
        p.subVectors(v, top).applyQuaternion(q3).add(top); v.lerp(p, f);
        q.premultiply(q2.identity().slerp(q3, f));
      }
      if (b === DB.head) q.premultiply(q2.setFromEuler(e.set(rc ? -rc.headFwd : 0, Math.sin(t * 0.7) * 0.25 * s.idle * en, rc ? rc.headLeft : 0)));
      else if (b === DB.torso) q.premultiply(q2.setFromEuler(e.set((rc ? -rc.fwd * 0.6 : 0) - s.impact * 0.12, rc ? rc.twist * 0.6 : 0, (rc ? rc.left * 0.6 : 0) + extra)));
      else if (b >= DB.tail0) q.premultiply(q2.setFromAxisAngle(Y, Math.sin(t * (3 + 5 * s.speed01) - b) * (0.05 + 0.06 * s.speed01) - lean * 0.12));
      putBone(B, KB.count + b, about(m4, c3, q, v).premultiply(ch));
    }
  }

  dispose() {
    this.root.removeFromParent();
    for (const g of this.geos) g?.dispose();
    this.geos = [];
    this.mat.dispose();
  }
}
