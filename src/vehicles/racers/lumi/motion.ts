/** Lumi's own motion on top of the shared animator: membrane poses and a shy, sleepy manner. */
import * as THREE from 'three';
import type { V3 } from '../../core/fit';
import type { DriveState, Rig } from '../../core/types';
import type { MotionSignals } from '../../rig';
import { back, ramp, win } from '../../rig/pose';
import { Limb, Node, Spring, basis, ypr } from '../../rig/solve';
import { Membrane, type SheetDef, type WebDrive } from './membrane';

export interface LumiDef { sheets: SheetDef[]; face: V3; hand: { fwd: V3; side: V3; joints: [string, number, number, number, number, number, number, number][] } }

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const damp = (x: number, t: number, r: number, dt: number) => x + (t - x) * (1 - Math.exp(-r * dt));
const S = Math.sin;
const IDENT = new THREE.Quaternion();

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), qh = new THREE.Quaternion();
const t = V(), f = V(), u = V(), pole = V(), grip = V(), dir = V(), foot = V();

interface Driven { b: THREE.Bone; ax: THREE.Vector3; a: number }
interface Arm {
  k: number; limb: Limb; leg: Limb; inv: THREE.Quaternion; w: number; goal: THREE.Vector3; aim: THREE.Vector3; thumb: THREE.Vector3; pole: THREE.Vector3;
  fingers: { b: THREE.Bone; q: THREE.Quaternion; p: THREE.Vector3; m: THREE.Vector3 }[]; hold: THREE.Vector3; holdQ: THREE.Quaternion;
}

function driven(rig: Rig, name: string): Driven | undefined {
  const b = rig.extra[name], o = b?.userData.rig;
  return o?.axis ? { b, ax: V(...(o.axis as V3)).normalize(), a: o.angle } : undefined;
}
const turn = (d: Driven | undefined, x: number) => d?.b.quaternion.setFromAxisAngle(d.ax, d.a * x);

export class LumiMotion {
  private nodes = new Map<string, Node>();
  private arms: Arm[] = [];
  private web: Membrane;
  private drive: WebDrive = { time: 0, speed: 0, sway: 0, lift: 0, billow: 0.04, flutter: 0, shield: 0 };
  private sway = new Spring(2.2, 0.3); private lift = new Spring(3, 0.3); private rise = new Spring(2.4, 0.55);
  private time = 0; private glide = 0; private doze = 0; private shut = 0; private jaw = 0; private shield = 0;
  private blinkIn = 2.5; blinkT = 1;
  private lids: (Driven | undefined)[]; private eyes: (THREE.Bone | undefined)[]; private jawB?: Driven;
  private tail: THREE.Bone | undefined; private tailRest = V();
  private faceOff: THREE.Vector3;

  constructor(rig: Rig, def: LumiDef) {
    for (const b of rig.list.slice(0, 20)) this.nodes.set(b.name, new Node(b, this.nodes.get(b.parent!.name) ?? null).fk());
    const H = def.hand;
    for (const s of ['L', 'R']) {
      const k = s === 'L' ? -1 : 1, N = (n: string) => this.nodes.get(n + s)!;
      this.arms.push({
        k, limb: new Limb(N('upperArm'), N('foreArm'), N('hand')), leg: new Limb(N('thigh'), N('shin'), N('foot')),
        inv: basis(new THREE.Quaternion(), V(H.fwd[0] * k, H.fwd[1], H.fwd[2]), V(H.side[0] * k, H.side[1], H.side[2])).invert(),
        w: 0, goal: V(0.6 * k, 0.9, 0.1), aim: V(0.6 * k, 0.9, 0.1), thumb: V(0, 1, 0), pole: V(0, -1, 0.3), hold: V(), holdQ: new THREE.Quaternion(),
        fingers: H.joints.map(([n, x, y, z, w, mx, my, mz]) => {
          const b = rig.extra[k > 0 ? n : n.replace(/R$/, 'L')];
          return { b, q: new THREE.Quaternion(x, y * k, z * k, w), p: b.position.clone(), m: V(mx * k, my, mz) };
        }),
      });
    }
    for (const A of this.arms) this.grip(A, 1, 1);
    this.lids = [driven(rig, 'lidL'), driven(rig, 'lidR')];
    this.eyes = [rig.extra.eyeL, rig.extra.eyeR];
    this.jawB = driven(rig, 'jaw');
    this.tail = rig.extra.tail0;
    if (this.tail) this.tailRest.copy(this.tail.position);
    this.faceOff = V(...def.face).sub(rig.bind.head);
    this.web = new Membrane(rig, def.sheets);
  }

  /** Close the fingers around the rim; the hands are modelled open. */
  private grip(A: Arm, bend: number, shift: number) {
    for (const j of A.fingers) { j.b.quaternion.slerpQuaternions(IDENT, j.q, bend); j.b.position.copy(j.p).addScaledVector(j.m, shift); }
  }

  private fk() { for (const n of this.nodes.values()) n.fk(); }

  update(dt: number, s: DriveState, sig: MotionSignals | undefined) {
    dt = Math.min(dt, 0.1);
    this.time += dt;
    const T = this.time, e = sig && sig.weight > 0.01 ? sig.emote : 'none', g = sig?.time ?? 0, gw = sig?.weight ?? 0;
    this.glide = damp(this.glide, s.glide, 5, dt);
    // Dozes off when left waiting.
    const nap = s.idle > 0.9 && e === 'none' && !s.waiting ? win(T % 16, 7, 9.5, 12.5, 12.8) : 0;
    this.doze = damp(this.doze, nap, nap > this.doze ? 2 : 8, dt);

    // pitch > 0 looks down. Shy on the ground: chin a little low, small curious tilts.
    const gl = this.glide;
    let pitch = 0.2 * this.doze + 0.04 * (1 - gl) - 0.3 * gl, yaw = 0, roll = 0.07 * S(T * 0.7) * s.idle + 0.14 * s.steer * gl;
    let lean = 0.38 * gl, lid = 0.85 * this.doze, jaw = 0.2 * gl, rise = 0, shield = 0, rate = 10, tuck = 0;
    // Wrist goal relative to the shoulder: out, up, back.
    let spread = gl, late = gl, ox = 0.6, oy = 0.06, oz = 0.16, flap = 0.025 * S(T * 3), drop = 0, curl = 0;

    if (e === 'select') {
      // Slow blink with a shy glance away, a short gather, then she opens and settles.
      const c = g % 4;
      lid = win(c, 0.1, 0.45, 0.7, 0.95) * gw;
      tuck = win(c, 0.85, 1.05, 1.08, 1.2) * gw;
      const o = back((c - 1.08) / 0.4) * (1 - ramp(c, 2.0, 2.45));
      yaw = (0.3 * win(c, 0.0, 0.35, 0.85, 1.1) - 0.3 * win(c, 1.1, 1.35, 2.0, 2.4)) * gw;
      pitch += 0.12 * lid + 0.1 * tuck - 0.08 * o * gw;
      spread = late = Math.max(gl, ramp(c, 1.05, 1.3) * (1 - ramp(c, 2.0, 2.45)) * gw);
      // Held forward and a little low, as if showing the web.
      ox = 0.25 + 0.2 * o; oy = -0.1 + 0.4 * o; oz = -0.2; flap = 0.008 * S(g * 6); drop = 0.2; rate = 18; curl = 0.1;
      jaw = 0.5 * win(c, 1.15, 1.3, 1.5, 1.7) * gw;
    } else if (e === 'win') {
      // Rise from the seat and lean out over the wheel with the arms high and wide.
      spread = Math.max(gl, ramp(g, 0.1, 0.5) * gw); late = Math.max(gl, ramp(g, 0.18, 0.58) * gw);
      rise = ramp(g, 0.05, 0.5) * gw; lean += 0.32 * rise;
      ox = 0.5; oy = 0.32; oz = -0.02; flap = 0.03 * S(g * 2.6); drop = 0.04;
      pitch -= 0.28 * gw; roll += 0.08 * S(g * 1.6) * gw;
      const c = (g + 0.3) % 2.4;
      jaw = gw * Math.max(win(c, 0.8, 0.9, 1.05, 1.2), 0.8 * win(c, 1.3, 1.38, 1.48, 1.62));
    } else if (e === 'cheer') {
      spread = Math.max(gl, ramp(g, 0.08, 0.4) * gw); late = gl;
      ox = 0.36; oy = 0.38; oz = -0.12; flap = 0.05 * S(g * 6.5); curl = 0.15;
      jaw = 0.6 * win(g % 1.6, 0.2, 0.3, 0.5, 0.7) * gw;
    } else if (e === 'trick') {
      spread = late = Math.max(gl, win(g, 0.05, 0.22, 0.62, 0.88)); ox = 0.55; oy = 0.18; oz = 0.05; flap = 0.04 * S(g * 12); rate = 16; jaw = 0.6 * gw;
    } else if (e === 'hit') {
      shield = ramp(g, 0, 0.14) * gw * (1 - ramp(g, 0.85, 1.2));
      yaw = -0.25 * shield; pitch += 0.3 * shield; lean += 0.12 * shield; lid = 0.7 * shield; rate = 16; curl = 0.35;
    } else if (e === 'lose') lid = 0.5 * gw;
    else if (e === 'none' && s.aware) lid = Math.max(lid, 0.6 * ramp(s.aware.brace * s.aware.gain, 0.4, 1));
    this.shield = damp(this.shield, shield, 14, dt);
    const up = Math.max(0, this.rise.step(rise, dt));

    this.fk();
    const N = (n: string) => this.nodes.get(n)!;
    const hips = N('hips'), spine = N('spine'), chest = N('chest'), neck = N('neck'), head = N('head');
    for (const A of this.arms) { A.hold.copy(A.limb.tip.p); A.holdQ.copy(A.limb.tip.q); }
    qh.copy(head.q);
    const moved = up > 0.001 || lean > 0.001;
    if (moved) {
      hips.bone.position.y += 0.1 * up; hips.bone.position.z -= 0.04 * up;
      spine.bone.quaternion.multiply(ypr(qa, -lean * 0.55, 0, 0));
      chest.bone.quaternion.multiply(ypr(qa, -lean * 0.45, 0, 0));
      neck.bone.quaternion.multiply(ypr(qa, lean * 0.4, 0, 0));
      this.fk();
      head.world(qh);
      for (const A of this.arms) {
        const L = A.leg;
        foot.copy(L.restTarget); foot.y += 0.06 * up; foot.z += 0.1 * up; foot.x += 0.02 * A.k * up;
        pole.copy(L.pole); pole.x += 1.0 * A.k * up;
        L.solve(foot, pole, IDENT);
      }
    }
    head.bone.quaternion.multiply(ypr(qa, -pitch, yaw, roll));
    this.fk();
    f.copy(this.faceOff).applyQuaternion(head.q).add(head.p);
    const fx = f.x, fy = f.y, fz = f.z;

    for (const A of this.arms) {
      const k = A.k, L = A.limb;
      let want = k > 0 ? spread : late;
      if (shield > 0.01 && k > 0) {
        want = shield;
        // One hand just before the brow, the web hanging from the forearm across her face.
        A.goal.set(fx - 0.02, fy + 0.05, fz - 0.09); A.thumb.set(0.2, 0.6, 0.8); A.pole.set(1, -0.6, -0.4);
      } else if (want > 0.01) {
        const low = k < 0 ? drop : 0, bank = 0.08 * s.steer * k * gl;
        A.goal.set(k * ox, oy - low + flap + bank, oz - low * 0.5).add(L.upper.p);
        A.thumb.set(-0.2 * k, 1, -0.5); A.pole.set(0.1 * k, -1, 0.5);
      }
      // Ease between poses when one emote interrupts another.
      if (A.w < 0.05) A.aim.copy(A.goal); else A.aim.lerp(A.goal, 1 - Math.exp(-dt * 18));
      A.w = damp(A.w, want, want > A.w ? rate : 9, dt);
      if (A.w < 0.002) {
        A.w = 0;
        this.grip(A, 1, 1);
        if (moved) L.solve(A.hold, L.pole, A.holdQ, 0.3);
        else if (tuck > 0.01) { pole.copy(L.pole); pole.x -= 0.8 * k * tuck; pole.y -= 0.3 * tuck; L.solve(A.hold, pole, A.holdQ, 0.3); }
        continue;
      }
      const w = A.w * A.w * (3 - 2 * A.w);
      grip.copy(A.hold); qc.copy(A.holdQ);
      t.lerpVectors(grip, A.aim, w);
      t.y += 0.05 * S(w * Math.PI);
      pole.copy(L.pole).lerp(A.pole, w);
      // The hand continues the line of the forearm.
      L.solve(t, pole, qc);
      dir.subVectors(L.tip.p, L.lower.p).normalize();
      basis(qa, dir, u.copy(A.thumb)).multiply(A.inv);
      qb.slerpQuaternions(qc, qa, w);
      L.solve(t, pole, qb, 0.6);
      this.grip(A, 1 - w * (1 - curl), 1 - w);
    }

    // Keep the tail in the seat opening while she rises.
    if (this.tail) {
      this.tail.position.set(0, -0.05 * up, 0.03 * up).applyQuaternion(qa.copy(hips.q).invert()).add(this.tailRest);
    }

    // Own blinks, so the shared squint never leaves her eyes half closed.
    if ((this.blinkIn -= dt) < 0) { this.blinkT = 0; this.blinkIn = 2.2 + 3 * Math.abs(S(T * 12.9898)); }
    this.blinkT += dt;
    this.shut = damp(this.shut, lid, 12, dt);
    const close = Math.max(this.shut, win(this.blinkT, 0, 0.07, 0.11, 0.24));
    for (const l of this.lids) turn(l, close);
    // Draw the eyeballs in under the closing lids.
    for (const b of this.eyes) b?.scale.setScalar(1 - 0.12 * ramp(close, 0.05, 0.5));
    this.jaw = damp(this.jaw, jaw, 20, dt);
    turn(this.jawB, this.jaw);

    const D = this.drive;
    D.time = T; D.speed = Math.min(1.2, s.speed01); D.shield = this.shield; D.flutter = gl;
    D.sway = this.sway.step(0.025 * s.lean, dt);
    D.lift = this.lift.step(0.02 * s.air - 0.03 * s.impact, dt);
    D.billow = 0.04 + 0.04 * gl + 0.01 * S(T * 5);
    this.web.update(dt, D);
  }
}
