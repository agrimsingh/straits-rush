/** Drives a body and its locomotion from controller state in world space. */
import * as THREE from 'three';
import { clamp, damp, wrapAngle, type Vec3 } from '../../core/math';
import type { Carrier } from '../../explore/api';
import type { AvatarBody, BodyLight } from './body';
import { Avoidance } from './avoid';
import { Locomotion, gaitName } from './locomotion';

export interface DriveState {
  pos: Vec3;
  /** Own velocity, without carrier or flow. */
  vel: Vec3;
  view: number; pitch: number; grounded: boolean; indoor: number;
  carrier: Carrier | null;
  flowX: number; flowZ: number;
  intentX: number; intentZ: number;
}

/** Floor height at or below p.y + up. */
export type FloorFn = (p: Vec3, up: number) => number | null;

/** Default walking pace in third person. */
export const PACE = 1.6;
/** Walking pace on stairs, about two and a half steps a second. */
export const STAIR_PACE = 0.8;

function blobTexture() {
  const n = 64, d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const r = Math.hypot((x + 0.5) / n * 2 - 1, (y + 0.5) / n * 2 - 1), a = Math.min(1, Math.max(0, 1 - r) * 1.5);
    d[(y * n + x) * 4 + 3] = Math.round(255 * a * a * (3 - 2 * a));
  }
  const t = new THREE.DataTexture(d, n, n); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export class Avatar {
  readonly object = new THREE.Group();
  readonly loco: Locomotion;
  /** Distance from head to camera. */
  boom = 0;
  readonly light: BodyLight = { indoor: 0, skyVis: 1, r: 0, g: 0, b: 0, wet: 0 };
  /** World = support + off. */
  private off: Vec3 = { x: 0, y: 0, z: 0 };
  private carrier: Carrier | null = null;
  private anchor: Vec3 = { x: 0, y: 0, z: 0 }; private anchorW: Vec3 = { x: 0, y: 0, z: 0 }; private cHead = 0;
  private cv: Vec3 = { x: 0, y: 0, z: 0 }; private ride: Vec3 = { x: 0, y: 0, z: 0 };
  private q: Vec3 = { x: 0, y: 0, z: 0 };
  private inp = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, view: 0, viewPitch: 0, grounded: true, ride: this.ride, intent: { x: 0, z: 0 }, aside: { x: 0, z: 0, vx: 0, vz: 0 } };
  /** Steps the drawn body around other people. */
  readonly avoid = new Avoidance();
  private blobs: THREE.InstancedMesh;
  private m4 = new THREE.Matrix4(); private qt = new THREE.Quaternion(); private sc = new THREE.Vector3(); private tr = new THREE.Vector3();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(public body: AvatarBody, private floor: FloorFn, scale = 1.01) {
    this.object.name = 'player-avatar';
    this.loco = new Locomotion((x, y, z) => {
      const q = this.q; q.x = x + this.off.x; q.y = y + this.off.y; q.z = z + this.off.z;
      const h = this.floor(q, 0.5);
      return h === null ? null : h - this.off.y;
    });
    this.loco.scale = scale;
    this.inp.aside = this.avoid;
    this.loco.blocked = (x, y, z) => this.isBlocked(x + this.off.x, y + this.off.y, z + this.off.z);
    this.avoid.blocked = (x, y, z) => this.isBlocked(x, y, z);
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ map: blobTexture(), color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    this.blobs = new THREE.InstancedMesh(geo, mat, 5);
    this.blobs.frustumCulled = false; this.blobs.renderOrder = 2; this.blobs.userData.noReflection = true;
    this.object.add(this.blobs);
    this.setBody(body);
  }

  /** Walls in world space. */
  wall: ((p: Vec3) => boolean) | null = null;
  private isBlocked(x: number, y: number, z: number) {
    if (!this.wall) return false;
    const q = this.q; q.x = x; q.y = y; q.z = z;
    const h = this.floor(q, 0.4);
    return h === null || Math.abs(h - y) > 0.4 || this.wall(q);
  }

  setBody(b: AvatarBody) {
    const old = this.body.object;
    b.object.position.copy(old.position); b.object.rotation.copy(old.rotation);
    if (this.body !== b) this.body.dispose();
    this.body = b; b.object.scale.setScalar(this.loco.scale); this.object.add(b.object);
    b.apply(this.loco.rig); b.setLight(this.light);
  }

  reset() { this.loco.reset(); this.avoid.reset(); this.carrier = null; this.off.x = this.off.y = this.off.z = 0; this.cv.x = this.cv.y = this.cv.z = 0; }

  private follow(dt: number, s: DriveState) {
    let mx = 0, my = 0, mz = 0;
    const c = s.carrier;
    if (c && this.carrier && c.id === this.carrier.id) {
      const w = c.toWorld(this.anchor, this.q);
      mx = w.x - this.anchorW.x; my = w.y - this.anchorW.y; mz = w.z - this.anchorW.z;
      const turn = wrapAngle((c.heading ?? 0) - this.cHead);
      this.loco.rotate(turn, this.anchorW.x - this.off.x, this.anchorW.z - this.off.z);
    }
    if (s.grounded) { mx += s.flowX * dt; mz += s.flowZ * dt; }
    this.off.x += mx; this.off.y += my; this.off.z += mz;
    if (dt > 0) {
      const vx = mx / dt, vz = mz / dt, k = 1 - Math.exp(-6 * dt);
      const ax = ((vx - this.cv.x) * k) / dt, az = ((vz - this.cv.z) * k) / dt;
      this.cv.x += (vx - this.cv.x) * k; this.cv.z += (vz - this.cv.z) * k;
      const on = c ? 1 : 0;
      this.ride.x = damp(this.ride.x, Math.max(-3, Math.min(3, ax)) * on, 5, dt);
      this.ride.z = damp(this.ride.z, Math.max(-3, Math.min(3, az)) * on, 5, dt);
    }
    if (c) {
      c.toLocal(s.pos, this.anchor); this.anchorW.x = s.pos.x; this.anchorW.y = s.pos.y; this.anchorW.z = s.pos.z; this.cHead = c.heading ?? 0;
    }
    this.carrier = c;
  }

  update(dt: number, s: DriveState) {
    this.follow(dt, s);
    const i = this.inp, o = this.off;
    i.pos.x = s.pos.x - o.x; i.pos.y = s.pos.y - o.y; i.pos.z = s.pos.z - o.z;
    i.vel = s.vel; i.view = s.view; i.viewPitch = s.pitch; i.grounded = s.grounded;
    i.intent.x = s.intentX; i.intent.z = s.intentZ;
    const path = this.loco.path;
    if (s.grounded && !s.carrier) this.avoid.update(dt, s.pos, s.vel, clamp(path.x + o.x - s.pos.x, -1, 1), clamp(path.z + o.z - s.pos.z, -1, 1), Math.hypot(s.intentX, s.intentZ) < 0.2);
    else this.avoid.reset();
    this.loco.update(dt, i);
    const L = this.loco, b = this.body.object;
    b.position.set(L.root.x + o.x, L.root.y + o.y, L.root.z + o.z);
    b.rotation.y = L.yaw;
    this.body.apply(L.rig);
    this.body.setLight(this.light);

    const S = L.scale;
    for (let k = 0; k < 2; k++) {
      const f = L.feet[k]!, gy = f.gy;
      const fade = s.grounded ? Math.max(0, 1 - f.lift * 6) : 0;
      this.tr.set(f.gx + o.x - Math.sin(f.yaw) * 0.07 * S, gy + o.y + 0.015, f.gz + o.z - Math.cos(f.yaw) * 0.07 * S);
      this.qt.setFromEuler(this.e.set(f.down ? f.slope : 0, f.yaw, 0));
      this.blobs.setMatrixAt(k, this.m4.compose(this.tr, this.qt, this.sc.set(0.3 * fade * S, 1, 0.5 * fade * S)));
      // Tighter, darker core right under the sole.
      const core = s.grounded ? Math.max(0, 1 - f.lift * 14) * S : 0;
      this.blobs.setMatrixAt(3 + k, this.m4.compose(this.tr, this.qt, this.sc.set(0.17 * core, 1, 0.38 * core)));
    }
    const [a, c] = L.feet;
    this.tr.set((a.gx + c.gx) / 2 + o.x, (a.gy + c.gy) / 2 + o.y + 0.01, (a.gz + c.gz) / 2 + o.z);
    (this.blobs.material as THREE.MeshBasicMaterial).opacity = 0.5;
    const w = s.grounded ? 0.7 * S : 0;
    this.blobs.setMatrixAt(2, this.m4.compose(this.tr, this.qt.identity(), this.sc.set(w, 1, w)));
    this.blobs.instanceMatrix.needsUpdate = true;
  }

  /** Fade the body out as walls push the camera toward the head. */
  setBoom(d: number) {
    this.boom = d;
    const a = clamp((d - 0.55) / 0.45, 0, 1);
    this.body.setFade(a); this.blobs.visible = a > 0.3;
  }

  /** Walking pace suited to the ground ahead. */
  pace(flat: number) { return (flat + (Math.min(flat, STAIR_PACE) - flat) * this.loco.onStairs) * Math.max(0.6, this.avoid.throttle); }

  stats() {
    return { gait: gaitName(this.loco.speed), speed: +this.loco.speed.toFixed(2), moving: this.loco.moving, steps: this.loco.steps, yaw: this.loco.yaw, facing: this.loco.facing,
      boom: +this.boom.toFixed(2), triangles: this.body.triangles, draws: this.body.draws + 1, light: { ...this.light } };
  }

  dispose() {
    this.body.dispose(); this.object.removeFromParent();
    const m = this.blobs.material as THREE.MeshBasicMaterial; m.map?.dispose(); m.dispose(); this.blobs.geometry.dispose();
  }
}
