/** Kip's own motion: lagging tail plumes and comb, neck stretch, chest swell, quick glances and a shed feather. */
import * as THREE from 'three';
import { FIT } from '../../core/fit';
import type { DriveState, Rig } from '../../core/types';
import type { MotionSignals } from '../../rig';
import { ramp } from '../../rig/pose';
import { Limb, Node, Spring, ypr } from '../../rig/solve';
import { crowAt, puffAt, squawkAt } from './gestures';

const q = new THREE.Quaternion(), qh = new THREE.Quaternion(), hold = new THREE.Quaternion();
const v = new THREE.Vector3(), pole = new THREE.Vector3(), fwd = new THREE.Vector3();
const S = Math.sin;
const lim = (v: number, m: number) => m * Math.tanh(v / m);
const damp = (x: number, t: number, r: number, dt: number) => x + (t - x) * (1 - Math.exp(-r * dt));
const hash = (n: number) => { const x = S(n * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };

/** Per-joint limits in radians, root to tip. The root stays nearly still inside the seat port. */
const MAX_LIFT = [0.008, 0.03, 0.05, 0.06], MAX_SWAY = [0.006, 0.022, 0.04, 0.05];
/** Where the shed feather leaves the neck, in kart space. */
const SHED_FROM = new THREE.Vector3(0.07, 0.95, 0.2);

export class KipMotion {
  private plumes: THREE.Bone[][] = [];
  // Each joint chases the one before it, so a sway travels out along the plume.
  private sway = [0, 1, 2, 3].map((i) => new Spring(2.4 - i * 0.3, 0.25));
  private bob = [0, 1, 2, 3].map((i) => new Spring(3 - i * 0.3, 0.28));
  private combX = new Spring(3.5, 0.22); private combZ = new Spring(3.2, 0.22);
  private prevYaw = 0; private prevPitch = 0;
  private time = 0; private stretch = 0; private swell = 0; private recoil = 0;
  private yaw = 0; private roll = 0; private tYaw = 0; private tRoll = 0; private next = 1; private n = 0;
  private shed: THREE.Bone | undefined; private shedRest = new THREE.Vector3(); private shedT = 9; private wasHit = false;
  private comb: THREE.Bone | undefined; private puff: THREE.Bone | undefined; private puffRest = new THREE.Vector3();
  private nodes = new Map<string, Node>();
  private arms: { k: number; limb: Limb }[] = [];

  constructor(private rig: Rig) {
    for (const p of ['plumeA', 'plumeB', 'plumeC']) {
      const c: THREE.Bone[] = [];
      for (let i = 0; rig.extra[p + i]; i++) c.push(rig.extra[p + i]);
      if (c.length) this.plumes.push(c);
    }
    this.shed = rig.extra.shed;
    if (this.shed) this.shedRest.copy(this.shed.position);
    this.comb = rig.extra.comb;
    this.puff = rig.extra.puff;
    if (this.puff) this.puffRest.copy(this.puff.position);
    for (const b of rig.list.slice(0, 20)) this.nodes.set(b.name, new Node(b, this.nodes.get(b.parent!.name) ?? null).fk());
    const N = (n: string) => this.nodes.get(n)!;
    for (const s of ['L', 'R']) this.arms.push({ k: s === 'L' ? -1 : 1, limb: new Limb(N('upperArm' + s), N('foreArm' + s), N('hand' + s)) });
  }

  update(dt: number, s: DriveState, sig: MotionSignals | undefined) {
    dt = Math.min(dt, 0.1);
    const T = (this.time += dt), e = sig && sig.weight > 0.05 ? sig.emote : 'none';
    const joy = sig?.joy ?? 0, sp = Math.min(1.2, s.speed01), g = sig?.time ?? 0, gw = sig?.weight ?? 0;
    const drift = s.drift * s.driftDir;
    this.stretch = damp(this.stretch, e === 'win' ? crowAt(g) * gw : 0, 12, dt);
    this.swell = damp(this.swell, e === 'select' ? puffAt(g) * gw : 0, 10, dt);
    this.recoil = damp(this.recoil, e === 'hit' ? squawkAt(g) * gw : 0, 25, dt);

    // Plumes trail into corners, swing through drifts, bounce on landings and shiver when he is pleased.
    let sw = s.lean * 0.05 + drift * (0.05 + 0.05 * S(T * 5)) + joy * 0.04 * S(T * 7);
    let bb = -0.05 * s.impact + 0.03 * s.air + 0.02 * joy + 0.001 * s.accel + 0.03 * s.drift * S(T * 7) + 0.05 * this.recoil;
    for (let i = 0; i < 4; i++) {
      sw = this.sway[i].step(sw, dt); bb = this.bob[i].step(bb, dt);
      for (let k = 0; k < this.plumes.length; k++) {
        const b = this.plumes[k][i];
        if (!b) continue;
        const fl = (0.006 + 0.014 * sp) * S(T * (6 + 8 * sp) - i * 0.9 + k * 2.1) * (0.4 + i * 0.3);
        const gain = 0.8 + 0.25 * k;
        // Negative pitch raises a tail that points toward +Z.
        ypr(b.quaternion, -lim(bb * gain + fl, MAX_LIFT[i]), lim(sw * gain + fl * 0.6, MAX_SWAY[i]), 0);
      }
    }

    // Quick, held glances while idle.
    if ((this.next -= dt) < 0) {
      this.n++;
      this.next = 0.7 + 1.6 * hash(this.n);
      const home = hash(this.n + 50) < 0.35;
      this.tYaw = home ? 0 : (hash(this.n + 100) - 0.5) * 0.7;
      this.tRoll = home ? 0 : (hash(this.n + 150) - 0.5) * 0.3;
    }
    const free = s.idle * (1 - gw), r = 1 - Math.exp(-dt * 18);
    this.yaw += (this.tYaw * free - this.yaw) * r;
    this.roll += (this.tRoll * free - this.roll) * r;
    const { neck, head } = this.rig.bones;
    head.quaternion.multiply(ypr(q, 0, this.yaw, this.roll));

    // Stretch the neck for the crow, throw it back on a hit.
    const st = this.stretch, sw2 = this.swell, rc = this.recoil;
    if (st + sw2 + rc > 0.002) {
      neck.position.y += 0.02 * st + 0.008 * sw2;
      neck.position.z += -0.012 * st + 0.015 * rc;
      head.position.y += 0.03 * st + 0.008 * sw2 + 0.01 * rc;
      head.position.z += 0.012 * rc;
      neck.quaternion.multiply(ypr(q, -0.15 * st + 0.1 * rc, 0, 0));
      head.quaternion.multiply(ypr(q, 0.3 * st + 0.15 * rc + 0.08 * sw2, 0, 0));
    }
    if (this.puff) {
      const p = Math.max(sw2, 0.5 * st);
      this.puff.scale.set(1 + 0.1 * p, 1 + 0.06 * p, 1 + 0.16 * p);
      this.puff.position.copy(this.puffRest);
      this.puff.position.z -= 0.012 * p; this.puff.position.y += 0.012 * p;
    }

    for (const n of this.nodes.values()) n.fk();
    if (sw2 > 0.002) {
      // Draw the elbows out while the hands keep the wheel.
      for (const A of this.arms) {
        const L = A.limb;
        v.copy(L.tip.p); hold.copy(L.tip.q);
        pole.subVectors(L.lower.p, L.upper.p).normalize();
        pole.x += A.k * 1.2 * sw2; pole.y += 0.5 * sw2;
        L.solve(v, pole, hold, 0.3);
      }
    }

    if (this.comb) {
      // The comb lags behind head turns and leans out of corners.
      qh.copy(this.nodes.get('head')!.q);
      fwd.set(0, 0, -1).applyQuaternion(qh);
      const yaw = Math.atan2(-fwd.x, -fwd.z), pitch = Math.asin(Math.max(-1, Math.min(1, fwd.y)));
      if (dt > 0) {
        const wy = lim((yaw - this.prevYaw) / dt, 8), wp = lim((pitch - this.prevPitch) / dt, 8);
        this.combZ.v += wy * 0.6 * dt * 10; this.combX.v -= wp * 0.5 * dt * 10;
      }
      this.prevYaw = yaw; this.prevPitch = pitch;
      const cz = this.combZ.step(-0.12 * s.lean - 0.1 * drift + 0.08 * s.drift * S(T * 6), dt);
      const cx = this.combX.step(0.06 * sp + 0.1 * s.impact - 0.06 * joy, dt);
      ypr(this.comb.quaternion, lim(cx, 0.12), 0, lim(cz, 0.22));
    }

    if (this.shed) {
      const hit = e === 'hit';
      if (hit && !this.wasHit) this.shedT = 0;
      this.wasHit = hit;
      this.shedT += dt;
      const t = this.shedT, b = this.shed;
      if (t < 2.4) {
        // Leave the neck, arc out over the shoulder, then rock side to side on the way down.
        const out = 1 - Math.exp(-t * 3.5), fall = ramp(t, 0.25, 0.7);
        const ph = t * 6.5, rock = S(ph) * fall;
        const up = 0.22 * S(Math.min(t / 0.6, 1) * Math.PI * 0.5);
        const drop = Math.max(0, t - 0.3) * 0.26;
        b.position.set(SHED_FROM.x + 0.26 * out + 0.09 * rock, SHED_FROM.y + up - drop + 0.03 * Math.abs(rock), SHED_FROM.z + 0.05 * out + t * (0.12 + 0.3 * sp));
        b.position.x -= FIT.seat[0]; b.position.y -= FIT.seat[1]; b.position.z -= FIT.seat[2];
        ypr(b.quaternion, 0.9 * fall + 0.3 * S(ph * 2), -0.5 + 0.5 * rock, -1.2 * out + 0.8 * rock);
        b.scale.setScalar(Math.max(0.01, ramp(t, 0, 0.06) * (1 - ramp(t, 2.0, 2.4))));
      } else { b.position.copy(this.shedRest); b.scale.setScalar(0.01); }
    }
  }
}
