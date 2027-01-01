/** Lays a driver's awareness (see core/awareness.ts) over the pose the shared animator built. */
import * as THREE from 'three';
import type { AwareState } from '../core/awareness';
import type { RacerInfo } from '../core/catalog';
import { FIT, SKELETON, type BoneName } from '../core/fit';
import type { DriveState, RacerEmote, RacerInstance } from '../core/types';
import * as P from './pose';
import { Limb, Node, ypr } from './solve';

const { clamp01, mix } = P;

/** Shape of the glance and the brace for one kind of body. Radians and metres at full strength. */
export interface AwareShape {
  /** Largest head yaw and scale on the requested yaw. */
  maxYaw: number; yaw: number;
  /** Scale on shoulder twist and its limit. */
  twist: number; maxTwist: number;
  /** Torso roll toward what is looked at, per radian of twist. */
  lean: number;
  /** Share of torso motion taken by hips, spine and chest. */
  split: [number, number, number];
  hunch: number; duck: number;
  /** Metres the shoulders rise and come forward, the chest settles and the head sinks. */
  shrug: number; round: number; settle: number; sink: number;
  /** How far the elbows draw in, in the animator's elbow units. */
  tuck: number;
  /** Turning and leaning away from the hit at full brace. */
  flinch: number; shy: number;
  /** Metres the whole body drops. */
  drop: number;
  /** Metres of extra reach the racer's own motion makes up for. */
  slack: number;
}

export const AWARE_SHAPES: Record<'human' | 'animal' | 'rigid' | 'wide', AwareShape> = {
  human: { maxYaw: 2.1, yaw: 1, twist: 1.0, maxTwist: 0.7, lean: 0.08, split: [0.08, 0.4, 0.52], hunch: 0.52, duck: 0.2, shrug: 0.08, round: 0.03, settle: 0.03, sink: 0.04, tuck: 1.0, flinch: 0.42, shy: 0.11, drop: 0, slack: 0 },
  animal: { maxYaw: 1.95, yaw: 1, twist: 1.0, maxTwist: 0.62, lean: 0.08, split: [0.05, 0.42, 0.53], hunch: 0.46, duck: 0.18, shrug: 0.075, round: 0.025, settle: 0.03, sink: 0.04, tuck: 1.0, flinch: 0.4, shy: 0.1, drop: 0, slack: 0 },
  rigid: { maxYaw: 2.0, yaw: 1, twist: 0.85, maxTwist: 0.5, lean: 0.06, split: [0.6, 0.4, 0], hunch: 0.26, duck: 0.14, shrug: 0.06, round: 0.02, settle: 0, sink: 0.04, tuck: 1.0, flinch: 0.35, shy: 0.08, drop: 0, slack: 0 },
  wide: { maxYaw: 1.3, yaw: 0.9, twist: 1.4, maxTwist: 0.55, lean: 0.15, split: [1, 0, 0], hunch: 0.26, duck: 0.2, shrug: 0.035, round: 0.02, settle: 0, sink: 0, tuck: 1.0, flinch: 0.5, shy: 0.12, drop: 0.04, slack: 0.06 },
};

/** Per-racer adjustments for long beaks, heavy bodies and membranes. */
const PER_RACER: Record<string, Partial<AwareShape>> = {
  // Boro's own motion keeps only part of the torso bend.
  boro: { twist: 1.5, maxTwist: 0.85, hunch: 0.64, lean: 0.12, shy: 0.15 },
  vela: { duck: 0.14, hunch: 0.4 },
  kip: { sink: 0.045, hunch: 0.4 },
  lumi: { twist: 1.1, tuck: 0.8, hunch: 0.54, shrug: 0.06, sink: 0.04 },
};

const AXIS = new THREE.Vector3(...FIT.wheelAxis), CENTER = new THREE.Vector3(...FIT.wheelCenter);
const IDENT = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), qn = new THREE.Quaternion();
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qh = new THREE.Quaternion(), qg = new THREE.Quaternion();
const va = new THREE.Vector3(), eul = new THREE.Euler();
const lim = (v: number, m: number) => (v > m ? m : v < -m ? -m : v);
const yawOf = (q: THREE.Quaternion) => { va.set(0, 0, -1).applyQuaternion(q); return Math.atan2(-va.x, -va.z); };
const damp = (x: number, t: number, r: number, dt: number) => x + (t - x) * (1 - Math.exp(-r * dt));

/** The animator's own skeleton, so its arm solver and held poses see this layer. */
export interface AwareArm { k: number; clav: Node; limb: Limb; grip: THREE.Vector3 }

interface Arm {
  src: AwareArm; leg: Limb;
  at: THREE.Vector3; foot: THREE.Vector3; footQ: THREE.Quaternion; knee: THREE.Vector3;
  base: THREE.Quaternion; basePos: THREE.Vector3; limit: number; free: number;
}

/** Share of the brace that survives under a gesture. Glances always give way. */
function keeps(e: RacerEmote): number {
  switch (e) {
    case 'none': return 1;
    // A boost flourish keeps both hands on the wheel, so most of the brace carries through it.
    case 'boost': return 0.7;
    case 'select': case 'cheer': case 'win': case 'lose': case 'hit': case 'trick': case 'throw': case 'throwBack': return 0;
    default: { const never: never = e; void never; return 0; }
  }
}

export class AwarePose {
  readonly shape: AwareShape;
  private by = {} as Record<BoneName, Node>;
  private arms: Arm[] = []; private chain: Node[];
  private saved = new Float64Array(P.NPOSE);
  private dirty = false;
  private base = [0, 1, 2].map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion() }));
  private lookW = 1; private braceW = 1;
  private look = 0; private focus = 0; private twist = 0; private pitch = 0; private brace = 0; private flinch = 0; private from = 0;
  private reach = 1;
  private live = false; private last: RacerEmote = 'none';
  private soft: boolean;
  private amp: number;

  constructor(racer: RacerInstance, info: RacerInfo | null, kind: 'biped' | 'rigid' | 'wide', nodes: readonly Node[], arms: readonly AwareArm[], legs: readonly Limb[]) {
    const st = racer.style ?? {};
    const fam = kind === 'biped' ? (info?.kind === 'animal' ? 'animal' : 'human') : kind;
    this.shape = { ...AWARE_SHAPES[fam], ...(info ? PER_RACER[info.id] : undefined) };
    this.soft = kind === 'biped';
    // Keep each racer's temperament without letting quiet ones go unreadable.
    this.amp = 0.6 + 0.4 * Math.min(1.3, Math.max(0.6, st.energy ?? 1));
    this.shape.yaw *= 0.7 + 0.3 * Math.min(1.2, Math.max(0.6, st.headTurn ?? 1));
    SKELETON.forEach((sp, i) => { this.by[sp.name] = nodes[i]; });
    this.chain = [this.by.hips, this.by.spine, this.by.chest];
    arms.forEach((src, i) => this.arms.push({
      src, leg: legs[i], at: new THREE.Vector3(), foot: new THREE.Vector3(), footQ: new THREE.Quaternion(), knee: new THREE.Vector3(),
      base: new THREE.Quaternion(), basePos: new THREE.Vector3(), limit: 0, free: 0,
    }));
  }

  /** Call before the gesture step: take back what the last frame added. */
  restore(c: Float64Array) { if (this.dirty) { c.set(this.saved); this.dirty = false; } }

  /** Call after the gesture step. Adds face and appendage channels to the pose. */
  step(dt: number, s: DriveState, c: Float64Array, emote: RacerEmote, weight: number) {
    const a: AwareState | undefined = s.aware;
    if (!a) { this.live = false; return; }
    const hit = emote === 'hit' || s.emote === 'hit' || s.hit > 0.5;
    const g = hit ? 1 : clamp01(weight * 1.5);
    const wl = 1 - g, wb = 1 - g * (1 - (hit ? 0 : keeps(emote === 'none' ? this.last : emote)));
    if (emote !== 'none') this.last = emote;
    a.busy = hit || emote !== 'none' || weight > 0.3;
    this.lookW = damp(this.lookW, wl, wl < this.lookW ? 14 : 5, dt);
    this.braceW = damp(this.braceW, wb, wb < this.braceW ? 16 : 6, dt);

    const gain = a.gain * this.amp, S = this.shape;
    this.look = lim(a.aim * S.yaw * Math.min(1.15, a.gain), S.maxYaw);
    this.focus = a.focus * this.lookW;
    this.twist = lim(a.twist * S.twist * gain, S.maxTwist) * this.lookW;
    this.pitch = a.pitch * this.lookW * Math.min(1, a.gain);
    this.brace = a.brace * this.braceW * gain;
    this.flinch = a.flinch * this.braceW * Math.min(1.2, gain);
    this.from = a.from;
    this.live = this.focus > 0.002 || Math.abs(this.twist) > 0.002 || this.brace > 0.002 || this.flinch > 0.002;
    if (!this.live) { this.reach = 1; return; }

    const b = Math.min(1, this.brace);
    if (b > 0.01) {
      this.saved.set(c); this.dirty = true;
      c[P.ELBOWOUT] -= S.tuck * this.brace;
      c[P.SQUINT] += 0.25 * b + 0.4 * this.flinch;
      c[P.EARBACK] += 0.9 * b;
      c[P.BROW] += 0.4 * b;
      c[P.CREST] -= 0.6 * b;
      c[P.RETRACT] += 0.7 * b;
      c[P.CLAW] -= 0.25 * b;
      c[P.FEAR] = Math.max(c[P.FEAR], 0.7 * b);
      c[P.EFFORT] = Math.max(c[P.EFFORT], b);
      c[P.EXCITE] = Math.max(c[P.EXCITE], 0.5 * b);
      // Fingers close tighter on the rim.
      c[P.ARML + P.OPEN] -= 0.2 * b; c[P.ARMR + P.OPEN] -= 0.2 * b;
    }
  }

  /** Call once the torso and head are posed, before the arms are solved. */
  apply(dt: number, s: DriveState, c: Float64Array) {
    if (!this.live) return;
    const S = this.shape, { chest, neck, head } = this.by;
    qh.copy(head.q);
    const headYaw = yawOf(qh);

    // While looking round, the brace stays light so the head is free to turn.
    const b = this.brace * (1 - 0.6 * this.focus), late = this.flinch;
    // The lean away begins with the brace and finishes in the flinch.
    const away = 0.5 * Math.min(1, b) + 0.5 * late;
    // Look at the target outright; otherwise turn the face away from the coming hit.
    const shyYaw = -this.from * S.flinch * late;
    const wantYaw = mix(headYaw + shyYaw, this.look, this.focus);
    const twist = this.twist + shyYaw * 0.5 * (1 - this.focus);
    const roll = lim(this.twist * S.lean, this.soft ? 0.05 : 0.08) - this.from * S.shy * away;
    const fwd = S.hunch * (0.8 * b + 0.2 * late);

    for (let i = 0; i < 3; i++) { const n = this.chain[i].bone; this.base[i].p.copy(n.position); this.base[i].q.copy(n.quaternion); }
    for (let i = 0; i < 2; i++) {
      const A = this.arms[i], { clav, limb: L, grip } = A.src, G = A.leg;
      A.free = clamp01(c[i ? P.ARMR : P.ARML]);
      A.at.copy(grip).applyQuaternion(qg.setFromAxisAngle(AXIS, s.wheelTurn)).add(CENTER);
      A.base.copy(clav.bone.quaternion); A.basePos.copy(clav.bone.position);
      clav.fk(); L.upper.fk();
      A.limit = Math.max(L.reach * 0.975, L.upper.p.distanceTo(A.at)) + S.slack;
      G.upper.fk(); G.lower.fk(); G.tip.fk();
      A.foot.copy(G.tip.p); A.footQ.copy(G.tip.q); A.knee.subVectors(G.lower.p, G.upper.p);
    }

    // Give up torso motion before letting a hand leave the wheel.
    // Shoulders come up early and jump the rest of the way in the flinch.
    const sh = 0.8 * Math.min(1.2, b * 1.25) + 0.2 * late;
    let k = Math.min(1, this.reach + dt * 1.5);
    this.torso(fwd * k, twist * k, roll * k, sh);
    if (this.over() > 0.002) {
      let lo = 0, hi = k;
      for (let n = 0; n < 5; n++) { const m = (lo + hi) / 2; this.torso(fwd * m, twist * m, roll * m, sh); if (this.over() > 0.002) hi = m; else lo = m; }
      k = lo;
      this.torso(fwd * k, twist * k, roll * k, sh);
    }
    this.reach = k;

    const now = yawOf(chest.q);
    const yaw = now + lim(wantYaw - now, 1.4);
    eul.setFromQuaternion(qh, 'YXZ');
    const down = this.pitch + S.duck * (0.6 * b + 0.4 * late) + fwd * k * 0.2;
    // A turned head stays level.
    ypr(qg, mix(eul.x, eul.x * 0.5, this.focus) - down, yaw, eul.z * (1 - 0.6 * this.focus) - this.from * S.shy * 0.5 * late);
    const sink = S.sink * (0.75 * b + 0.25 * late);
    if (S.sink) { neck.bone.position.y -= sink * 0.6; head.bone.position.y -= sink * 0.4; }
    // The neck takes part of the turn about the vertical, which keeps the head over it.
    qb.copy(chest.q).invert().multiply(qg);
    qa.slerpQuaternions(IDENT, qb, this.soft ? 0.45 : 0.25);
    if (this.soft) {
      const share = (yaw - now) * 0.4;
      qn.setFromAxisAngle(UP, now + share).premultiply(qb.copy(chest.q).invert());
      qa.slerp(qn, this.focus);
    }
    neck.bone.quaternion.slerp(qa, clamp01(Math.abs(yaw - headYaw) * 4 + Math.abs(down) * 6));
    neck.fk(); head.fk(); head.world(qg);
    // Keep the feet planted where the animator left them.
    for (let i = 0; i < 2; i++) { const A = this.arms[i]; A.leg.solve(A.foot, A.knee, A.footQ); }
  }

  private over() {
    let o = 0;
    for (let i = 0; i < 2; i++) { const A = this.arms[i]; if (A.free < 0.5) o = Math.max(o, A.src.limb.upper.p.distanceTo(A.at) - A.limit); }
    return o;
  }

  private torso(fwd: number, twist: number, roll: number, b: number) {
    const S = this.shape;
    for (let i = 0; i < 3; i++) {
      const n = this.chain[i], w = S.split[i], bone = n.bone;
      bone.position.copy(this.base[i].p); bone.quaternion.copy(this.base[i].q);
      if (i === 0) bone.position.y -= S.drop * b;
      if (i === 2) bone.position.y -= S.settle * b;
      // Round the upper back more than the lower.
      const f = this.soft ? (i === 0 ? 0.05 : i === 1 ? 0.4 : 0.55) : w;
      if (w || f) {
        bone.quaternion.premultiply(ypr(qa, -fwd * f, 0, roll * w));
        // Twist about the vertical so a leaning back keeps its shoulders level.
        if (w) { va.copy(UP).applyQuaternion(qb.copy(n.parent!.q).invert()); bone.quaternion.premultiply(qa.setFromAxisAngle(va, twist * w)); }
      }
      n.fk();
    }
    for (let i = 0; i < 2; i++) {
      const A = this.arms[i], { k, clav, limb } = A.src, bone = clav.bone;
      bone.position.copy(A.basePos); bone.quaternion.copy(A.base);
      // The shoulder that swings back reaches forward to stay on the wheel.
      const reachOn = Math.min(0.04, Math.max(0, -k * twist) * 0.07);
      if (this.soft) {
        const len = Math.max(0.08, limb.upper.rest.length());
        // Part of the rise lifts the whole shoulder girdle, which reads from behind.
        const up = S.shrug * b;
        bone.position.y += up * 0.45;
        bone.quaternion.multiply(ypr(qa, 0, k * ((S.round * b + reachOn) / len), k * ((up * 0.55 - reachOn * 0.3) / len)));
      } else {
        bone.position.y += S.shrug * b; bone.position.z -= S.round * b + reachOn * 0.6;
      }
      clav.fk(); limb.upper.fk();
    }
  }
}
