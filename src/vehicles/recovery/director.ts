/** Stages rescues: pools Skips and choreographs each one around the kart's recovery. */
import * as THREE from 'three';
import { FIT, type V3 } from '../core/fit';
import type { VehicleEnv, VehicleView } from '../core/types';
import { isPhone } from '../../phone/mode';
import { SkipModel } from './index';

/** A recovery in progress. `t` and `duration` in seconds. */
export interface Carry {
  t: number; duration: number;
  /** Fraction of the duration at which the sim cuts to the drop point. */
  cut: number;
  /** Resting heights at pickup and drop; absent when the carry path is unknown. */
  fromY?: number; toY?: number;
  /** Horizontal jump test that is more exact than the clock. */
  moved?: boolean;
}
export interface RescueHost {
  env?: Partial<VehicleEnv>;
  max: number;
  /** Rivals farther than this from the camera get no Skip. */
  range: number;
  ground(p: THREE.Vector3): number | null;
  burst(p: THREE.Vector3, scale: number, kart: number): void;
  /** Phone version: builds a lighter tug. */
  model?(): RescueModel;
}
export type RescueModel = Pick<SkipModel, 'object' | 'mood' | 'phase' | 'setShadow' | 'stow' | 'rig' | 'update' | 'dispose'> & { readonly body: THREE.Object3D };
type View = VehicleView & { pivot?: THREE.Object3D };

const { clamp, smoothstep: ss, lerp } = THREE.MathUtils;
const UP = new THREE.Vector3(0, 1, 0), ZA = new THREE.Vector3(0, 0, 1);
const ORIGIN: V3 = [0, 0, 0];
const easeOut = (x: number) => 1 - (1 - clamp(x, 0, 1)) ** 3;
const ease = (x: number) => ss(x, 0, 1);
const bump = (x: number, a: number, b: number) => Math.sin(clamp((x - a) / (b - a), 0, 1) * Math.PI);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Spreader and hull heights above the kart. */
const FRAME_Y = 1.5, HULL_Y = 2.2;
/** The visible lift is lower than the sim's so that Skip stays inside the chase frame. */
const LIFT = 0.55;
const LATCH = 0.48, LEAVE = 1.5, INSTANT = 0.6;

const tmp = new THREE.Vector3(), kart = new THREE.Vector3(), hull = new THREE.Vector3(), off = new THREE.Vector3();
const q = new THREE.Quaternion(), qyaw = new THREE.Quaternion(), qk = new THREE.Quaternion();
const yawOf = (r: THREE.Quaternion) => { tmp.set(0, 0, -1).applyQuaternion(r); return Math.atan2(-tmp.x, -tmp.z); };

/** Sets carry and applies it this frame, since vehicles have usually stepped already. */
function setCarry(v: View, on: boolean, lift = 0, sway = 0) {
  const c = v.carry, l0 = c.active ? c.lift : 0, s0 = c.active ? c.sway : 0;
  c.active = on; c.lift = on ? lift : 0; c.sway = on ? sway : 0;
  const pv = v.pivot;
  if (pv && (c.lift !== l0 || c.sway !== s0)) {
    pv.position.y += c.lift - l0;
    pv.quaternion.multiply(q.setFromAxisAngle(ZA, c.sway - s0));
    pv.updateMatrixWorld(true);
  }
}

class Rescue {
  view!: View;
  slot = 0;
  /** Seconds since release, or -1. */
  after = -1;
  instant = false;
  private t = 0; private D = 2.3; private cutT = 0.92;
  private waggle = false; private side = 1; private owning = false; private moved = false; private snap = true;
  private yaw = 0; private hullYaw = 0; private wash = 0;
  /** Lowest height the pickup is drawn at, and the drop ground. */
  private fromY: number | undefined; private toY: number | undefined;
  private readonly anchor = new THREE.Vector3();
  private readonly hold = new THREE.Vector3();
  private readonly order = [0, 1, 2, 3];
  private readonly corners = [0, 1, 2, 3].map(() => new THREE.Vector3());
  private readonly clamps = [0, 1, 2, 3].map(() => new THREE.Vector3());
  private pts: readonly V3[] = FIT.liftPoints;
  constructor(readonly m: RescueModel) {}

  begin(v: View, slot: number, nth: number, c: Carry | null) {
    this.view = v; this.slot = slot; this.instant = !c; this.waggle = nth > 1;
    this.side = (nth + slot) % 2 ? 1 : -1;
    this.after = -1; this.t = c?.t ?? 0; this.wash = 0; this.snap = true; this.moved = false;
    this.m.phase = slot * 1.3 + nth;
    // Karts list lift points in any order; map onto FL, FR, RL, RR.
    const ord = (p: V3) => (p[0] > 0 ? 1 : 0) + (p[2] > 0 ? 2 : 0), l = v.anchors.liftPoints ?? [];
    this.pts = l.length === 4 && new Set(l.map(ord)).size === 4 ? l : FIT.liftPoints;
    this.pts.forEach((p, i) => { this.order[ord(p)] = i; });
    this.m.object.visible = true;
  }
  private carry(lift: number, sway: number) {
    if (!this.owning && this.view.carry.active) return;
    this.owning = true; setCarry(this.view, true, lift, sway);
  }
  release() { if (this.owning) { setCarry(this.view, false); this.owning = false; } }
  end() { this.release(); this.m.stow(); this.m.object.visible = false; }

  /** Returns false once Skip has left. */
  step(dt: number, now: number, c: Carry | null, host: RescueHost): boolean {
    const v = this.view, m = this.m, base = v.root.position;
    this.t += dt;
    if (c) {
      this.D = c.duration; this.cutT = c.cut * c.duration; this.fromY = c.fromY; this.toY = c.toY;
      // Follow the sim clock smoothly between ticks.
      this.t = Math.abs(this.t - c.t) > 0.12 || this.snap ? c.t : lerp(this.t, c.t, 0.15);
      if (!this.moved && (c.moved ?? this.t >= this.cutT)) { this.moved = true; this.snap = true; }
    }
    const t = this.t, rel = this.instant ? INSTANT : this.D - 0.14;

    // ---- visual offsets on the kart
    if (this.instant) {
      // Control is already back, so only a short settle and an early release once moving.
      if (this.after < 0 && t < rel && Math.abs(v.state.speed) < 4) this.carry(0.35 * (1 - ease(t / (rel - 0.1))), 0);
      else { this.release(); if (this.after < 0) this.t = Math.max(t, rel); }
    } else if (c) {
      let lift = 0;
      if (this.fromY !== undefined && this.toY !== undefined) {
        const want = this.moved ? this.toY + LIFT * (1 - ease((t - this.cutT) / ((rel - this.cutT) * 0.92)))
          : this.fromY + LIFT * clamp((t - LATCH) / (this.cutT - LATCH), 0, 1) ** 1.4;
        lift = want - base.y;
      }
      const hang = ss(t, LATCH, LATCH + 0.3) * (1 - ss(t, rel - 0.5, rel - 0.1));
      this.carry(lift, Math.sin(t * 5.5) * 0.06 * hang * this.side);
    } else this.release();

    if (this.after >= 0) this.after += dt;
    else if (this.t >= rel || (!c && !this.instant)) {
      this.after = 0;
      // An aborted carry lets go from where the kart was last drawn.
      if (c || this.instant || this.snap || this.anchor.distanceToSquared(base) > 25) this.anchor.copy(base);
    }
    const leaving = this.after >= 0, A = Math.max(0, this.after);

    // ---- flight
    if (leaving) kart.copy(this.anchor); else this.anchor.copy(v.toWorld(ORIGIN, kart));
    if (!leaving || this.snap) this.yaw = yawOf(v.root.quaternion);
    qyaw.setFromAxisAngle(UP, this.yaw);
    // Face back toward the chase camera so the bow lamps read.
    let face = -this.side * 2.8, pitch = 0, roll = 0.03 * Math.sin(now * 2.1);
    hull.copy(kart).add(off.set(this.side * 0.15, HULL_Y, -0.9).applyQuaternion(qyaw));
    if (leaving) {
      const wait = this.waggle ? 0.6 : 0.45, go = Math.max(0, A - wait), out = easeOut(A / 0.45);
      hull.add(off.set(this.side * (1.5 * out + go * go * 5 + go), 0.3 * out + go * go * 9 + go * 2, -0.6 * out - go * go * 6 - go * 2).applyQuaternion(qyaw));
      // Dip the bow in farewell.
      pitch = -0.1 - 0.35 * bump(A, 0.08, 0.55) - 0.2 * ss(go, 0.1, 0.5);
      face = lerp(face, this.side > 0 ? -5.5 : 5.5, ease(go / 0.6));
      roll -= this.side * 0.35 * ss(go, 0.05, 0.45);
      if (this.waggle) { pitch *= 0.5; roll += Math.sin(A * 17) * 0.38 * bump(A, 0, 0.9); }
    } else pitch = -0.1;
    if (!leaving && !this.instant && !this.moved) {
      const k = easeOut(t / 0.55);
      hull.add(off.set(this.side * 5 * (1 - k), 4 * (1 - k), -12 * (1 - k)).applyQuaternion(qyaw));
      pitch = -0.1 - 0.3 * (1 - k) + 0.25 * bump(t, 0.28, 0.62);
      roll += this.side * 0.4 * (1 - k);
      hull.y -= 0.1 * bump(t, LATCH - 0.04, LATCH + 0.3);
      face += this.side * 0.3 * (1 - k);
    }
    hull.y += Math.sin(now * 3.1 + this.slot) * 0.03;
    const want = this.yaw + face;
    this.hullYaw = this.snap ? want : this.hullYaw + wrap(want - this.hullYaw) * (1 - Math.exp(-dt * 10));
    this.snap = false;
    m.object.position.copy(hull);
    m.object.quaternion.setFromAxisAngle(UP, this.hullYaw);
    m.body.rotation.set(pitch, 0, roll, 'YXZ');

    // ---- expression
    const md = m.mood;
    md.wink = 0; md.gazeX = 0; md.gain = 1;
    if (leaving) {
      md.joy = 0.7; md.droop = 0; md.gazeY = 0; md.gain = 1.3; md.effort = A > 0.4 ? 1 : 0;
      md.wink = this.waggle && A > 0.2 && A < 0.55 ? 1 : 0;
    } else if (!this.instant && !this.moved && t < LATCH) { md.joy = 0.3; md.droop = 0; md.gazeY = -0.7; md.gain = 1.2; md.effort = 0.6; }
    else { md.joy = 0; md.droop = 0.35; md.gazeY = -0.5; md.gain = 1.3; md.gazeX = Math.sin(t * 2.5) * 0.5; md.effort = 0.8; }

    // ---- hoist
    const ext = leaving ? 1 - ease(A / 0.32) : this.instant || this.moved ? 1 : ease((t - 0.24) / 0.14);
    const reach = leaving ? 1 - ease(A / 0.2) : this.instant || this.moved ? 1 : ease((t - 0.34) / (LATCH - 0.34));
    if (leaving && A === 0) this.hold.copy(hull);
    if (ext <= 0.01) m.stow();
    else {
      const pv = v.pivot;
      if (leaving) qk.copy(qyaw); else qk.copy(pv ? pv.quaternion : q.identity()).premultiply(v.root.quaternion);
      tmp.subVectors(hull, this.hold);
      for (let i = 0; i < 4; i++) {
        const p = this.pts[this.order[i]], cn = this.corners[i], cl = this.clamps[i];
        // Keep the frame clear of the racer's shoulders.
        off.set(Math.sign(p[0]) * Math.max(Math.abs(p[0]), 0.62), FRAME_Y, clamp(p[2], -0.8, 0.8));
        if (leaving) {
          cn.copy(off).applyQuaternion(qyaw).add(kart).add(tmp);
          cl.set(cn.x, cn.y - FRAME_Y + p[1], cn.z);
        } else { v.toWorld(off, cn); v.toWorld(p, cl); }
        cl.lerpVectors(cn, cl, 0.25 + 0.75 * reach);
      }
      m.rig(this.corners, this.clamps, qk, ext);
    }

    // ---- downwash
    if ((this.wash -= dt) <= 0 && A < 0.8 && (this.instant || this.moved || t > 0.3)) {
      this.wash = 0.3;
      const g = host.ground(kart), h = g === null ? Infinity : hull.y - g;
      if (g !== null && h < 6) host.burst(tmp.set(hull.x, g, hull.z), clamp(1.4 - h / 6, 0.4, 1), this.slot);
    }
    m.update(dt, now);
    return A < LEAVE;
  }
}

export class RescueDirector {
  readonly root = new THREE.Group();
  private pool: Rescue[] = [];
  private active: Rescue[] = [];
  private counts = new Map<number, number>();
  /** Slots currently in a carried recovery, staged or not. */
  private carried = new Set<number>();
  private last = new Map<number, number>();
  private now = 0;
  private readonly cs: Carry = { t: 0, duration: 2.3, cut: 0.4 };

  constructor(private host: RescueHost) {
    this.root.name = 'recovery';
    this.root.userData.perfLayer = 'vehicles'; this.root.userData.noReflection = true;
    this.make();
  }
  get live() { return this.active.length; }
  rescued(slot: number) { return this.counts.get(slot) ?? 0; }

  private make() {
    const r = new Rescue(this.host.model && isPhone() ? this.host.model() : new SkipModel(this.host.env));
    r.m.object.visible = false; this.root.add(r.m.object); this.pool.push(r);
  }
  private find(slot: number) { return this.active.find((r) => r.slot === slot); }
  private drop(r: Rescue) { r.end(); this.active.splice(this.active.indexOf(r), 1); this.pool.push(r); }

  private start(v: VehicleView, slot: number, focus: boolean, cam: THREE.Vector3, at: { distanceTo(p: THREE.Vector3): number }, c: Carry | null) {
    const n = this.rescued(slot) + 1;
    this.counts.set(slot, n);
    const prev = this.find(slot); if (prev) this.drop(prev);
    if (!focus && at.distanceTo(cam) > this.host.range) return;
    if (this.active.length >= this.host.max) {
      const victim = this.active.find((r) => r.after >= 0 && !r.view.state.focus) ?? (focus ? this.active[0] : undefined);
      if (!victim) return;
      this.drop(victim);
    }
    if (!this.pool.length) this.make();
    const r = this.pool.pop()!;
    r.begin(v, slot, n, c); r.m.setShadow(focus);
    this.active.push(r);
  }

  private readonly at = new THREE.Vector3();
  /** Call with every `respawn` event before `update`. Only respawns without a carry get the short drop-in. */
  respawned(v: VehicleView | undefined, slot: number, focus: boolean, cam: THREE.Vector3, pos: THREE.Vector3Like) {
    const recent = this.now - (this.last.get(slot) ?? -1) < 0.3;
    this.last.set(slot, this.now);
    if (!v || recent || this.carried.has(slot)) return;
    this.start(v, slot, focus, cam, this.at.copy(pos), null);
  }

  update(dt: number, cam: THREE.Vector3, views: readonly VehicleView[], focus: number, read: (slot: number, out: Carry) => Carry | null) {
    this.now += dt;
    const cs = this.cs;
    for (let i = 0; i < views.length; i++) {
      const v = views[i]; if (!v) continue;
      const c = read(i, cs), was = this.carried.has(i);
      if (c && !was) { this.carried.add(i); this.start(v, i, i === focus, cam, v.root.position, c); }
      else if (!c && was) { this.carried.delete(i); this.last.set(i, this.now); }
    }
    for (let i = this.active.length - 1; i >= 0; i--) {
      const r = this.active[i], v = r.view;
      const gone = views[r.slot] !== v || (r.slot !== focus && v.root.position.distanceTo(cam) > this.host.range * 1.4);
      if (gone || !r.step(dt, this.now, r.instant ? null : read(r.slot, cs), this.host)) this.drop(r);
    }
  }

  dispose() {
    for (const r of [...this.active, ...this.pool]) { r.end(); r.m.dispose(); }
    this.active = []; this.pool = []; this.root.removeFromParent();
  }
}
