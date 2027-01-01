/** Shared procedural racer animation. */
import * as THREE from 'three';
import type { RacerInfo } from '../core/catalog';

import { BONE_POS, FIT, SKELETON, type BoneName } from '../core/fit';
import type { Animator, DriveState, MotionStyle, RacerEmote, RacerInstance, Rig } from '../core/types';
import { AwarePose } from './awarePose';
import { G, GESTURES, resolveGesture, type GestureCtx, type GestureDef } from './gestures';
import * as P from './pose';
import { recoilDir, recoilPose, yieldToRecoil } from './recoil';
import { Secondary, type SecondaryInput } from './secondary';
import { Limb, Node, Spring, basis, twistAngle, ypr } from './solve';

const { clamp01, ramp, smooth, win, mix, pulse } = P;

declare module '../core/types' {
  interface MotionStyle {
    /** Amplitude of spring chains; 0 disables them. */
    secondary?: number;
    /** Amplitude of idle glances and fidgets; 0 disables them. */
    idle?: number;
    useRosterDefaults?: boolean;
    /** Right-hand direction from wrist to knuckles and toward the thumb in the bind pose. */
    handForward?: readonly [number, number, number];
    handThumb?: readonly [number, number, number];
    /** Resting lean back into the seat, in radians, for bipeds. */
    recline?: number;
    /** Extra finger curl (negative opening, 0..1) when a hand is clenched off the wheel. */
    fist?: number;
  }
}

export type RigStyle = MotionStyle;

export interface MotionSignals {
  emote: RacerEmote; gesture: string; weight: number; time: number;
  joy: number; fear: number; sad: number; effort: number; excite: number;
  blink: number; jaw: number; spread: number; beat: number; handL: number; handR: number;
}

export const EMOTES: RacerEmote[] = ['select', 'cheer', 'win', 'lose', 'hit', 'trick', 'throw', 'throwBack', 'boost'];

const signals = new WeakMap<Rig, MotionSignals>();
export const motionSignals = (rig: Rig): Readonly<MotionSignals> | undefined => signals.get(rig);

const AXIS = new THREE.Vector3(...FIT.wheelAxis), CENTER = new THREE.Vector3(...FIT.wheelCenter);
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qw = new THREE.Quaternion(), qh = new THREE.Quaternion();
const va = new THREE.Vector3(), vb = new THREE.Vector3(), vt = new THREE.Vector3(), vp = new THREE.Vector3();
const IDENT = new THREE.Quaternion();

const lim = (v: number, m: number) => (v > m ? m : v < -m ? -m : v);
const damp = (x: number, t: number, r: number, dt: number) => x + (t - x) * (1 - Math.exp(-r * dt));
const noise = (t: number, s: number) => Math.sin(t + s) * 0.6 + Math.sin(t * 2.31 + s * 1.7) * 0.28 + Math.sin(t * 4.1 + s * 3.1) * 0.12;

interface Arm {
  k: number; limb: Limb; clav: Node; grip: THREE.Vector3; handInv: THREE.Quaternion; shift: THREE.Vector3;
  twist: THREE.Bone | null; shoulderH: THREE.Bone | null; elbowH: THREE.Bone | null;
  last: THREE.Vector3; lastQ: THREE.Quaternion; lag: boolean;
  twistRest: THREE.Vector3; shRest: THREE.Vector3; elRest: THREE.Vector3;
}

export class RacerAnimator implements Animator {
  private nodes: Node[] = [];
  private hips: Node; private spine: Node; private chest: Node; private neck: Node; private head: Node;
  private arms: Arm[] = []; private legs: Limb[] = [];
  private chestBindInv = new THREE.Vector3(); private headBind = new THREE.Vector3();

  private recline: number; private fist: number; private E: number; private T: number; private hunch: number; private headTurn: number; private idleAmt: number;
  private kind: 'biped' | 'rigid' | 'wide';
  private gest = {} as Record<RacerEmote, { def: GestureDef; name: string }>;

  // Gesture layers
  private g = new G();
  private ctx: GestureCtx = { t: 0, dir: 1, seed: 0, wide: false };
  private cur = new Float64Array(P.NPOSE); private from = new Float64Array(P.NPOSE); private tmp = new Float64Array(P.NPOSE);
  private pose = new Float64Array(P.NPOSE); // final secondary channels
  private emote: RacerEmote = 'none'; private prevEmoteTime = 0; private gt = 0; private fade = 1; private fadeRate = 4; private count = 0;
  private fromWeight = 0; private gWeight = 0;
  private sig: MotionSignals = { emote: 'none', gesture: 'none', weight: 0, time: 0, joy: 0, fear: 0, sad: 0, effort: 0, excite: 0, blink: 0, jaw: 0, spread: 0, beat: 0, handL: 0, handR: 0 };

  // Dynamics
  private sF: Spring; private sY: Spring; private sR: Spring;
  private hF: Spring; private hY: Spring; private hR: Spring;
  private bX: Spring; private bY: Spring; private bZ: Spring;
  private shL: Spring; private shR: Spring; private pro: Spring; private elb: Spring;

  // State tracking
  private started = false; private rng = 1; private seed = 0;
  private prevImpact = 0; private prevBoost = 0; private prevHeave = 0; private prevRoll = 0; private prevWait = false; private prevGlide = 0;
  private wait = 0; private time = 0; private acc = 0;
  private glance = 0; private glanceP = 0; private glanceIn = 1.5; private fid = -1; private fidT = 0; private fidIn = 5;
  private blinkT = -1; private blinkIn = 2; private gaze = 0; private gazeIn = 1;
  private prevHY = 0; private prevHF = 0; private prevR = 0; private prevF = 0;
  private joltT = 9; private landT = 9; private landA = 0; private boostT = 9; private lastRoll = 0; private crush = 0; private lead: Spring;
  private lod = 0; private shutRest = false;
  private sec: Secondary; private sin: SecondaryInput;
  private breath = 0;
  private aware: AwarePose;

  constructor(racer: RacerInstance, info: RacerInfo | null) {
    const rig = racer.rig, st: RigStyle = racer.style ?? {};
    this.kind = st.kind ?? (info?.kind === 'automaton' ? 'rigid' : info?.rig === 'wide-mount' ? 'wide' : 'biped');
    this.E = st.energy ?? 1; this.T = Math.min(2, Math.max(0.5, st.tempo ?? 1));
    this.recline = this.kind === 'biped' ? Math.min(0.15, Math.max(0, st.recline ?? 0)) : 0;
    this.hunch = st.hunch ?? 0; this.fist = st.fist ?? 0; this.headTurn = st.headTurn ?? 1; this.idleAmt = st.idle ?? 1;
    this.ctx.wide = this.kind === 'wide';
    const rid = st.useRosterDefaults === false ? null : info?.id ?? null;
    for (const e of EMOTES) { const name = resolveGesture(e, st.gestures?.[e], rid); this.gest[e] = { def: GESTURES[name], name }; }
    this.gest.none = { def: GESTURES.none, name: 'none' };

    // Build from bind data so a previously posed rig is fine.
    const by: Partial<Record<BoneName, Node>> = {};
    for (const sp of SKELETON) {
      const b = rig.bones[sp.name], par = sp.parent ? by[sp.parent]! : null;
      b.position.copy(rig.bind[sp.name]); if (sp.parent) b.position.sub(rig.bind[sp.parent]);
      b.quaternion.identity(); b.scale.set(1, 1, 1);
      const n = new Node(b, par).fk();
      by[sp.name] = n; this.nodes.push(n); this.held.push({ p: new THREE.Vector3(), q: new THREE.Quaternion() });
    }
    const N = by as Record<BoneName, Node>;
    this.hips = N.hips; this.spine = N.spine; this.chest = N.chest; this.neck = N.neck; this.head = N.head;
    this.chestBindInv.copy(N.chest.p); this.headBind.copy(N.head.p);
    const helper = (n: string) => (rig.extra[n] && !rig.extra[n].userData.rig?.off ? rig.extra[n] : null);
    for (const s of ['L', 'R'] as const) {
      const k = s === 'L' ? -1 : 1;
      const limb = new Limb(N[`upperArm${s}`], N[`foreArm${s}`], N[`hand${s}`]);
      const tw = helper(`twist${s}`), sh = helper(`shoulderHelper${s}`), el = helper(`elbowHelper${s}`);
      const F = new THREE.Vector3(...(st.handForward ?? [0, 0.45, -0.9])).setX((st.handForward?.[0] ?? 0) * k), U = new THREE.Vector3(...(st.handThumb ?? [0, 0.9, 0.45])).setX((st.handThumb?.[0] ?? 0) * k);
      const std = BONE_POS[`upperArm${s}`];
      this.arms.push({
        k, limb, clav: N[`clavicle${s}`], grip: limb.restTarget.clone().sub(CENTER), handInv: basis(new THREE.Quaternion(), F, U).invert(),
        shift: limb.upper.p.clone().sub(new THREE.Vector3(...std)),
        last: limb.restTarget.clone(), lastQ: new THREE.Quaternion(), lag: false,
        twist: tw, shoulderH: sh, elbowH: el,
        twistRest: tw?.position.clone() ?? new THREE.Vector3(), shRest: sh?.position.clone() ?? new THREE.Vector3(), elRest: el?.position.clone() ?? new THREE.Vector3(),
      });
      this.legs.push(new Limb(N[`thigh${s}`], N[`shin${s}`], N[`foot${s}`]));
    }

    const T = this.T, z = this.kind === 'biped' ? 0.62 : this.kind === 'rigid' ? 0.7 : 0.55;
    this.sF = new Spring(2.5, z * 0.85, T); this.sY = new Spring(2.6, 0.65, T); this.sR = new Spring(1.9, 0.55, T);
    this.hF = new Spring(2.3, 0.42, T); this.hY = new Spring(4.5, 0.68, T); this.hR = new Spring(1.9, 0.45, T); this.lead = new Spring(5, 0.9, T);
    this.bX = new Spring(2.5, 0.6, T); this.bY = new Spring(3.2, 0.45, T); this.bZ = new Spring(3, 0.6, T);
    this.shL = new Spring(3.5, 0.7, T); this.shR = new Spring(3.5, 0.7, T); this.pro = new Spring(3, 0.8, T); this.elb = new Spring(2.5, 0.7, T);
    P.clearPose(this.cur); P.clearPose(this.from); P.clearPose(this.tmp); P.clearPose(this.pose);
    this.sec = new Secondary(rig, st.secondary ?? 1, Math.sqrt(T));
    this.sin = { dt: 0, time: 0, cheap: false, pose: this.pose, ax: 0, ay: 0, az: 0, hwx: 0, hwy: 0, speed: 0, air: 0, blink: 0, jaw: 0, gazeX: 0, gazeY: 0,
      open: new Float64Array(2), point: new Float64Array(2), thumb: new Float64Array(2), rnd: () => this.rand() };
    signals.set(rig, this.sig);
    this.aware = new AwarePose(racer, info, this.kind, this.nodes, this.arms, this.legs);
  }

  private rand() { this.rng = (this.rng * 16807) % 2147483647; return this.rng / 2147483647; }

  update(dt: number, s: DriveState) {
    const lod = s.lod ?? 0;
    if (!this.started) {
      this.started = true;
      this.rng = 1 + ((Math.abs(s.seed) * 7919 + 104729) % 2147483000);
      this.seed = this.rand() * 50; this.ctx.seed = this.seed; this.time = this.seed;
      this.glanceIn = 1.2 + this.rand() * 2; this.fidIn = 4 + this.rand() * 5;
      this.prevImpact = s.impact; this.prevBoost = s.boost; this.prevWait = s.waiting; this.prevHeave = s.heave; this.prevRoll = s.roll;
      this.sF.x = this.hunch;
      dt = Math.max(dt, 1 / 60);
    }
    if (dt < 0) dt = 0;
    dt = Math.min(dt + this.acc, 0.1);
    // Cheaper refresh off the focus: rivals at LOD1 run at ~30 Hz, keeping the grip locked in between.
    if (lod === 1 && !s.focus && this.lod === 1 && dt < 1 / 32 && (s.emote === this.emote || s.emote === 'none')) {
      this.acc = dt;
      this.replay(s);
      return;
    }
    this.acc = 0; this.h = dt;
    this.time += dt;
    this.aware.restore(this.cur);
    this.stepGesture(dt, s);
    this.aware.step(dt, s, this.cur, this.emote, this.gWeight);
    if (lod === 2) this.far(dt, s); else this.near(dt, s, lod);
    if (lod === 1) for (let i = 0; i < this.nodes.length; i++) { const b = this.nodes[i].bone; this.held[i].p.copy(b.position); this.held[i].q.copy(b.quaternion); }
    this.lod = lod;
    const sig = this.sig, c = this.cur;
    sig.weight = this.gWeight; sig.time = this.gt;
    if (this.emote === 'none' && this.gWeight <= 0) { sig.emote = 'none'; sig.gesture = 'none'; }
    const pz = lod === 2 ? c : this.pose;
    sig.joy = clamp01(pz[P.JOY]); sig.fear = clamp01(pz[P.FEAR]); sig.sad = clamp01(pz[P.SAD]); sig.effort = clamp01(pz[P.EFFORT]); sig.excite = clamp01(pz[P.EXCITE]);
    sig.spread = clamp01(pz[P.SPREAD]); sig.beat = clamp01(pz[P.BEAT]); sig.handL = c[P.ARML]; sig.handR = c[P.ARMR];
  }

  private stepGesture(dt: number, s: DriveState) {
    let e = s.emote;
    if (!this.gest[e]) e = 'none';
    // A hit that outlasts its emote keeps a reaction going.
    const prolonged = e === 'none' && s.hit > 0.5 && this.emote === 'hit';
    if (prolonged) e = 'hit';
    // One-shots finish on their own after the emote expires, and a boost flourish keeps the shared kick.
    const L = this.gest[this.emote].def.len;
    const tail = e === 'none' && L > 0 && this.gt < L;
    if (tail) e = this.emote;
    if (e === 'boost' && this.emote !== 'boost' && this.boostT > 0.5) this.boostT = 0;
    if (e === 'hit' && this.emote !== 'hit') this.joltT = 0;
    this.joltT += dt;
    const restart = !prolonged && !tail && e !== 'none' && s.emoteTime + 1e-6 < this.prevEmoteTime;
    if (e !== this.emote || restart) {
      this.from.set(this.cur); this.fromWeight = this.gWeight; this.fade = 0;
      this.fadeRate = (e === 'none' ? 3.2 : e === 'hit' || e === 'throw' || e === 'throwBack' || e === 'trick' ? 5.5 : 4) * this.T;
      if (this.emote === 'none' && this.gWeight <= 0.001) this.fade = 1;
      this.emote = e; this.gt = prolonged ? this.gt : s.emoteTime * this.T;
      if (e !== 'none') { this.count++; this.ctx.dir = recoilDir(s, e, this.count % 2 ? 1 : -1); this.sig.emote = e; this.sig.gesture = this.gest[e].name; }
    } else this.gt += prolonged ? dt * 0.3 : dt * this.T;
    this.prevEmoteTime = s.emoteTime;
    if (this.emote === 'none' && this.fade >= 1) return;
    this.fade = Math.min(1, this.fade + dt * this.fadeRate);
    const G0 = this.gest[this.emote].def, tmp = this.tmp;
    P.clearPose(tmp);
    let w = 0;
    if (this.emote !== 'none' && this.sig.gesture !== 'none' && (G0.len === 0 || this.gt < G0.len)) {
      this.g.p = tmp; this.ctx.t = this.gt; G0.fn(this.g, this.ctx); w = 1;
      if (this.gest[this.emote].name === 'recoil' && s.kart) this.severity(tmp, s);
      yieldToRecoil(s, this.emote, tmp, this.sig.gesture);
    }
    if (this.fade < 1) { const k = smooth(this.fade); P.blendPose(this.cur, this.from, tmp, k); this.gWeight = mix(this.fromWeight, w, k); }
    else { this.cur.set(tmp); this.gWeight = w; }
  }

  /** Harder hits throw the default recoil wider. */
  private severity(p: Float64Array, s: DriveState) {
    const fx = s.kart!.effects;
    let big = 0;
    for (let i = 0; i < fx.length; i++) { const kd = fx[i].kind as string; if (kd === 'tumble' || kd === 'launch') big = 2; }
    if (big === 2) {
      const t = this.gt, e = ramp(t, 0, 0.12) * (1 - ramp(t, 0.9, 1.3)), gw = this.g;
      gw.p = p;
      for (let sd = -1; sd <= 1; sd += 2) gw.open(sd, e, 0.46, 1.02 + 0.1 * Math.sin(t * 13 + sd * 1.5), 0.02 + 0.08 * Math.cos(t * 13 + sd), 0.5);
    }
  }

  private resetBones() {
    const ns = this.nodes;
    for (let i = 0; i < ns.length; i++) { const n = ns[i], b = n.bone; b.position.copy(n.rest); b.scale.set(1, 1, 1); }
    ns[0].bone.quaternion.identity();
  }

  private near(dt: number, s: DriveState, lod: number) {
    const c = this.cur, E = this.E, t = this.time, sd = this.seed, fine = lod === 0;
    const sp = Math.min(1.3, s.speed01), acc = lim(s.accel, 20);
    const free = 1 - clamp01(this.gWeight); // how much base behaviour shows
    const occ = 1 - 0.6 * this.gWeight;

    // Impulses
    const dImp = s.impact - this.prevImpact; this.prevImpact = s.impact;
    if (dImp > 0.04 && (this.landT > 0.3 || dImp > this.landA)) { this.landA = Math.min(1, 0.35 + dImp * 0.8); this.landT = 0; }
    this.landT += dt;
    const lt = this.landT, la = this.landA * E;
    // Landing: drop and fold forward, then the head follows through.
    const land = la * win(lt, 0, 0.07, 0.2, 0.6), landH = la * win(lt, 0.06, 0.17, 0.28, 0.7);
    if (s.boost > 0.15 && this.prevBoost <= 0.15 && this.boostT > 0.5) this.boostT = 0;
    this.prevBoost = s.boost;
    if (this.prevWait && !s.waiting) this.boostT = 0;
    this.boostT += dt;
    const kick = E * win(this.boostT, 0, 0.08, 0.6, 1.15), kickH = E * win(this.boostT, 0.05, 0.15, 0.6, 1.15);
    // Chassis jolts from bumps and walls carry into the body.
    const rollRate = dt > 0 ? (s.roll - this.lastRoll) / dt : 0; this.lastRoll = s.roll;
    if (Math.abs(rollRate) > 0.8 && s.air < 0.5) { this.sR.v -= lim(rollRate, 3) * 0.25 * E; this.hR.v -= lim(rollRate, 3) * 0.4 * E; }
    this.prevWait = s.waiting;
    this.wait = damp(this.wait, s.waiting ? 1 : 0, (s.waiting ? 2.5 : 8) * this.T, dt);
    if (s.glide > this.prevGlide && this.prevGlide < 0.05) this.hF.v -= 3 * E;
    this.prevGlide = s.glide;
    const air = s.air * (1 - s.glide), gl = s.glide;
    const dd = s.driftDir * s.drift;

    // --- targets ---
    let tf = this.hunch + (0.06 * sp + 0.16 * s.boost - 0.006 * acc + 0.08 * s.brake - 0.1 * air - 0.06 * gl + 0.06 * s.drift + 0.14 * s.rail + 0.06 * s.water) * E - 0.4 * kick + 0.36 * land;
    let ty = (0.11 * s.steer * (0.4 + 0.6 * sp) + 0.16 * dd) * E;
    let tr = (0.17 * s.lean + 0.08 * dd + 0.03 * s.driftLevel * dd) * E;
    let hy = (s.look + 0.28 * s.steer * (0.3 + 0.7 * Math.min(1, sp * 2)) + 0.36 * dd) * this.headTurn, hr = (0.14 * s.lean + 0.05 * dd) * E - s.roll * 0.5;
    hy = this.lead.step(hy + 0.12 * lim(s.steer - s.lean, 1) * Math.min(1, sp * 3), dt);
    let hf = this.hunch * 0.25 - s.pitch * 0.5 + 0.34 * landH - 0.32 * kickH + (0.06 * s.boost - 0.006 * acc - 0.06 * air - 0.02 * gl) * E;
    let x = -0.018 * s.lean * E, y = 0.012 * air - 0.02 * land, z = (0.01 * s.boost + 0.0005 * acc) * E + 0.025 * kick;
    let crush = land + 0.2 * s.boost;
    let shl = 0.25 * s.boost + 1.0 * land - 0.5 * kick, shr = shl, pro = 0.3 * s.boost + 0.2 * sp + kick, elb = -0.4 * s.boost + kick - 0.2 * s.rail + 0.6 * air + 1.2 * land;
    hf += gl * (-0.04 + 0.1 * Math.max(0, noise(t * 0.5, sd + 3))); // peering down and ahead
    hy += gl * 0.35 * noise(t * 0.35, sd) * this.headTurn * free;
    tr += gl * 0.03 * noise(t * 0.8, sd + 1);

    // Water chop and rail balance
    if (s.water > 0.01) {
      const w = s.water * (0.5 + 0.7 * sp) * E, slap = pulse(t * 1.3);
      tf += w * (0.07 * Math.sin(t * 4.3) + 0.06 * slap); tr += w * 0.1 * Math.sin(t * 2.7 + sd); y += w * 0.012 * Math.sin(t * 5.1);
      hf += w * (0.1 * Math.sin(t * 4.3 - 0.9) + 0.08 * pulse(t * 1.3 - 0.1)); hr -= w * 0.08 * Math.sin(t * 2.7 + sd - 0.6);
      hy += w * 0.3 * noise(t * 0.4, sd + 7) * free; crush += w * 0.5 * slap; elb += w * (0.5 + 0.4 * slap); shl += w * 0.4 * slap; shr += w * 0.4 * slap;
    }
    if (s.rail > 0.01) { tr += s.rail * 0.05 * noise(t * 3, sd) * E; hr -= s.rail * 0.04 * noise(t * 3, sd); }

    // Road buzz
    const off = s.kart ? s.kart.offroad : 0;
    if ((fine || off > 0) && sp > 0.05) {
      const gnd = 1 - s.air, amp = (0.0025 * sp + 0.02 * off * Math.min(1, sp * 2)) * gnd;
      this.sF.v += (this.rand() - 0.5) * amp * 60 * dt * 10;
      if (off > 0) { this.sR.v += (this.rand() - 0.5) * amp * 800 * dt; this.bY.v += (this.rand() - 0.5) * amp * 160 * dt; elb += 0.5 * off; shl += 0.2 * off; shr += 0.2 * off; }
    }

    // Countdown: settle in, small revs of tension, eyes on the lights.
    const W = this.wait;
    if (W > 0.001) {
      const rev = 0.5 + 0.5 * Math.sin(t * 3.2), tense = W * E;
      tf += 0.22 * tense + 0.03 * rev * tense; hf -= 0.06 * tense;
      shl += (0.4 + 0.25 * rev * (0.3 + s.throttle)) * tense; shr += (0.4 + 0.25 * rev) * tense;
      pro += 0.6 * tense; elb += 0.35 * tense; ty += 0.02 * noise(t * 2, sd) * tense;
    }

    // Breathing
    const idle = s.idle * (1 - W) * this.idleAmt;
    let br = 0;
    if (this.kind === 'biped') {
      this.breath += dt * (1.7 + 0.8 * this.sig.excite + 0.5 * W);
      br = Math.sin(this.breath) * (0.5 + 0.5 * s.idle) * (0.6 + 0.4 * E);
      tf -= 0.014 * br; shl += 0.12 * br; shr += 0.12 * br;
    }

    // Idle glances and fidgets
    let fo0 = 0, fo1 = 0;
    if (this.idleAmt > 0) {
      if ((this.glanceIn -= dt * this.T) < 0) {
        const r = this.rand();
        if (this.glance !== 0 || r < 0.25) { this.glance = 0; this.glanceP = 0; this.glanceIn = 1.5 + this.rand() * 3; }
        else { this.glance = (r < 0.62 ? -1 : 1) * (0.35 + 0.7 * this.rand()); this.glanceP = (this.rand() - 0.4) * 0.2; this.glanceIn = 0.8 + this.rand() * 1.6; }
      }
      const gw = clamp01(idle) * free;
      hy += this.glance * gw * this.headTurn; hf += this.glanceP * gw; ty += this.glance * 0.12 * gw; hr += this.glance * 0.06 * gw;
      tr += 0.015 * noise(t * 0.3, sd + 11) * gw;
      if (fine) {
        if (this.fid < 0) {
          if (gw > 0.8 && (this.fidIn -= dt) < 0) { this.fid = Math.floor(this.rand() * 5); this.fidT = 0; }
        } else {
          const f = (this.fidT += dt * this.T), e = win(f, 0, 0.45, 1.6, 2.2) * gw * E;
          switch (this.fid) {
            case 0: hr += 0.28 * Math.sin(f * 3) * e; hf += 0.08 * e; break;                          // neck roll
            case 1: shl += 0.9 * Math.sin(f * 6) * e; shr -= 0.9 * Math.sin(f * 6) * e; pro += 0.7 * Math.cos(f * 6) * e; break; // shoulders
            case 2: hf += 0.3 * e; hy -= 0.25 * e; fo1 = 0.7 * e * (0.5 + 0.5 * pulse(f * 3)); break;   // regrip
            case 3: tf -= 0.1 * e; hf -= 0.15 * e; shl += 0.8 * e; shr += 0.8 * e; pro -= 0.8 * e; break; // stretch
            default: fo0 = 0.5 * win(f, 0, 0.15, 0.5, 0.7) * gw; fo1 = 0.5 * win(f, 0.8, 0.95, 1.3, 1.5) * gw; hf += 0.2 * e; ty += 0.08 * Math.sin(f * 4) * e;
          }
          if (f > 2.2 || gw <= 0.01) { this.fid = -1; this.fidIn = 4 + this.rand() * 7; }
        }
      }
    }

    // --- gesture ---
    const gE = 0.4 + 0.6 * E;
    const push = 0.36 * land - 0.4 * kick;
    tf = this.hunch + push + (tf - push - this.hunch) * occ + lim(c[P.TFWD], 0.7) * gE;
    ty = ty * occ + c[P.TYAW] * gE; tr = tr * occ + c[P.TROLL] * gE;
    hf = (hf - 0.34 * landH + 0.32 * kickH) * occ + 0.34 * landH - 0.32 * kickH + c[P.HFWD] * gE; hy = hy * (0.3 + 0.7 * free) + c[P.HYAW] * Math.max(0.5, Math.min(1.3, this.headTurn)); hr = hr * occ + c[P.HROLL] * gE;
    // Every hit variant gets some of the shared jolt.
    if (this.joltT < 1 && this.emote === 'hit' && this.sig.gesture !== 'none') {
      const nm = this.sig.gesture, amt = (nm === 'recoil' || nm === 'headShake' ? 0 : 0.6) * gE, k = amt * win(this.joltT, 0, 0.06, 0.16, 0.45), dr = this.ctx.dir;
      tr += 0.25 * k * dr; ty += 0.3 * k * dr; hr += 0.25 * k * dr; y += 0.025 * k; crush += amt * win(this.joltT, 0.25, 0.4, 0.5, 0.9);
    }
    x += c[P.HX]; y += c[P.HY]; z += c[P.HZ]; crush += c[P.CRUSH] * gE;
    shl += c[P.SHRUGL]; shr += c[P.SHRUGR]; pro += c[P.PROTRACT]; elb += c[P.ELBOWOUT];

    // Backward travel is limited by the seat and arm reach.
    if (tf < 0) tf = -0.19 * (1 - Math.exp(tf / 0.19));
    if (tf > 0.45) tf = 0.45 + (tf - 0.45) * 0.6;
    const rigid = this.kind === 'rigid', wide = this.kind === 'wide';
    if (rigid) { tf = this.hunch + (tf - this.hunch) * 0.5; ty *= 0.6; tr *= 0.55; }
    if (wide) { tf *= 0.4; ty *= 0.5; tr *= 0.9; }

    const F0 = this.sF.step(lim(tf, 0.7), dt), Y0 = this.sY.step(lim(ty, 0.85), dt), R0 = this.sR.step(lim(tr, 0.4), dt);
    // The head leads slightly in yaw; its spring lags in pitch for follow-through.
    if (dt > 0) {
      this.hF.v -= (F0 - this.prevF) * 4; this.hR.v -= (R0 - this.prevR) * 4;
    }
    this.prevF = F0; this.prevR = R0;
    const rk = recoilPose(s, E, this.kind), F = F0 + rk.fwd, Yw = Y0 + rk.yaw, R = R0 + rk.roll;
    const HF = this.hF.step(lim(hf, 0.8), dt) + rk.hfwd, HY = this.hY.step(lim(hy, wide ? 0.8 : 2.0), dt) + rk.hyaw, HR = this.hR.step(lim(hr, 0.5), dt) + rk.hroll;
    const bx = this.bX.step(x, dt) + rk.x, by = lim(this.bY.step(y, dt), 0.03), bz = lim(this.bZ.step(z, dt), 0.025);
    const sl = this.shL.step(lim(shl, 1.4), dt), sr = this.shR.step(lim(shr, 1.4), dt), pr = this.pro.step(lim(pro, 1.4), dt);
    this.elb.step(lim(elb, 1.8), dt);

    // --- skeleton ---
    this.resetBones();
    const { hips, spine, chest, neck, head } = this;
    hips.bone.position.x += bx; hips.bone.position.y += by; hips.bone.position.z += bz + this.recline * 0.15;
    // Recline pivots low in the back; further backward travel gives way to it.
    const rc = this.recline, Fr = F - rc * (F < 0 ? 1 + F * 2.5 : 1);
    const a = wide ? 1 : rigid ? 0.75 : 0.12, b = wide ? 0 : rigid ? 0.25 : 0.43, d = 1 - a - b;
    // Spine compression: the chest settles toward the hips.
    this.crush = damp(this.crush, clamp01(crush), 22, dt);
    if (this.kind === 'biped') { chest.bone.position.y -= 0.018 * this.crush; neck.bone.position.y -= 0.01 * this.crush; }
    const rr = F - Fr;
    ypr(hips.bone.quaternion, -F * a + rr * 0.2, Yw * a, R * a); hips.fk();
    ypr(spine.bone.quaternion, -F * b + rr * 0.75, Yw * b, R * b); spine.fk();
    ypr(chest.bone.quaternion, -F * d + rr * 0.05, Yw * d, R * d); chest.fk();

    // Head goal in kart space, carried partly by the chest.
    ypr(qh, -(HF + F * 0.45 - rr * 0.2), Yw + lim(HY + Yw * 0.2 - Yw, 1.15), HR + R * 0.4);
    qb.copy(chest.q).invert().multiply(qh);
    neck.bone.quaternion.slerpQuaternions(IDENT, qb, rigid ? 0.25 : 0.42); neck.fk();
    head.world(qh);

    for (let i = 0; i < 2; i++) {
      const A = this.arms[i], k = A.k, sh = i ? sr : sl, w = c[i ? P.ARMR : P.ARML];
      const lift = sh * 0.14 + w * clamp01((c[(i ? P.ARMR : P.ARML) + P.AY] - 0.85) * 3) * 0.3;
      if (this.kind === 'biped') ypr(A.clav.bone.quaternion, 0, k * (pr * 0.1 - w * 0.05 + Math.max(0, -k * s.steer) * 0.06) + k * (Math.max(0, -F) * 1.1 + rr * 0.6), k * (lift - rr * 0.5));
      else { A.clav.bone.quaternion.identity(); A.clav.bone.position.y += lift * 0.08; }
      A.clav.fk();
    }
    this.aware.apply(dt, s, c);
    qw.setFromAxisAngle(AXIS, s.wheelTurn);
    this.solveArm(0, lod); this.solveArm(1, lod);
    this.shutRest = false;
    // Inside knee lifts a touch in corners.
    for (let i = 0; i < 2; i++) {
      const L = this.legs[i];
      vp.copy(L.pole); vp.x += -0.12 * s.lean + (i ? -1 : 1) * 0.05 * W;
      L.solve(L.restTarget, vp, IDENT);
    }

    // --- secondary ---
    const pz = this.pose, rate = 1 - Math.exp(-dt * 14);
    for (let i = P.JAW; i < P.NB; i++) pz[i] += (c[i] - pz[i]) * (i === P.BEAT || i === P.CLAW || i === P.JAW ? 1 - Math.exp(-dt * 30) : rate);
    this.baseEar = damp(this.baseEar, Math.min(1, 0.5 * s.boost + 0.5 * s.hit * free), 6, dt);
    this.baseEff = damp(this.baseEff, Math.max(s.boost * 0.6, W * 0.5, s.drift * 0.2), 6, dt);
    const I = this.sin;
    // Blinks
    if (this.blinkT < 0 && (this.blinkIn -= dt) < 0) { this.blinkT = 0; this.blinkIn = this.rand() < 0.15 ? 0.25 : 2 + this.rand() * 4; }
    let bl = 0;
    if (this.blinkT >= 0) { this.blinkT += dt; bl = win(this.blinkT, 0, 0.06, 0.09, 0.2); if (this.blinkT > 0.2) this.blinkT = -1; }
    const sq = clamp01(pz[P.SQUINT] + 0.15 * sp * free + 0.15 * s.boost);
    bl = Math.max(bl, sq);
    const jaw = clamp01(pz[P.JAW]);
    this.sig.blink = bl; this.sig.jaw = jaw;
    if (this.sec.empty) return;
    const e0 = pz[P.EFFORT], r0 = pz[P.EARBACK];
    pz[P.EFFORT] = Math.max(e0, this.baseEff * 0.8); pz[P.EARBACK] = r0 + this.baseEar * 0.6;
    if (dt > 0) {
      const rv = (s.roll - this.prevRoll) / dt, hv = lim((s.heave - this.prevHeave) / dt, 1.5);
      I.ax = lim(s.lean * 6 * Math.min(1, sp * 1.5) + rv * 2 + this.sR.v * 4, 15);
      I.ay = lim(-hv * 10 - this.bY.v * 25 - dImp * 30, 20);
      I.az = lim(acc * 0.5 + this.sF.v * 5 + this.hF.v * 1.5, 15);
      I.hwx = lim((HF - this.prevHF) / dt, 8) * 0.5 + this.hF.v * 0.5; I.hwy = lim((HY - this.prevHY) / dt, 8);
    }
    this.prevRoll = s.roll; this.prevHeave = s.heave; this.prevHF = HF; this.prevHY = HY;
    if ((this.gazeIn -= dt) < 0) { this.gaze = (this.rand() - 0.5) * 0.25 * s.idle; this.gazeIn = 0.6 + this.rand() * 1.8; }
    I.dt = dt; I.time = t; I.cheap = !fine; I.speed = sp; I.air = s.air; I.blink = bl; I.jaw = jaw;
    I.gazeX = damp(I.gazeX, (hy - HY) * 1.5 + this.gaze + s.steer * 0.08, 25, dt); I.gazeY = (hf - HF) * 1.5;
    I.open[0] = Math.max(fo0, c[P.ARML + P.OPEN]); I.open[1] = Math.max(fo1, c[P.ARMR + P.OPEN]);
    I.point[0] = c[P.ARML + P.POINT]; I.point[1] = c[P.ARMR + P.POINT];
    I.thumb[0] = c[P.ARML + P.THUMB]; I.thumb[1] = c[P.ARMR + P.THUMB];
    if (this.fist) for (let i = 0; i < 2; i++) { const o = i ? P.ARMR : P.ARML; I.open[i] -= this.fist * c[o] * (1 - clamp01(I.open[i])); }
    this.sec.update(I);
    pz[P.EFFORT] = e0; pz[P.EARBACK] = r0;
  }
  private held: { p: THREE.Vector3; q: THREE.Quaternion }[] = [];
  /** Between LOD1 refreshes: restore the held pose and keep gripping hands on the wheel. */
  private replay(s: DriveState) {
    for (let i = 0; i < this.nodes.length; i++) { const b = this.nodes[i].bone, h = this.held[i]; b.position.copy(h.p); b.quaternion.copy(h.q); b.scale.set(1, 1, 1); }
    if (this.sig.handL < 0.001 || this.sig.handR < 0.001) {
      const h = this.h; this.h = 0.001;
      qw.setFromAxisAngle(AXIS, s.wheelTurn);
      if (this.sig.handL < 0.001) this.solveArm(0, 1);
      if (this.sig.handR < 0.001) this.solveArm(1, 1);
      this.h = h;
    }
  }
  private h = 0;
  private baseEff = 0; private baseEar = 0;

  /** Low-detail path: lean, pitch, head and the big arm motions. */
  private far(dt: number, s: DriveState) {
    const c = this.cur, E = this.E, k = this.kind === 'biped' ? 1 : 0.5, inv = this.kind === 'wide';
    this.resetBones();
    for (let i = 1; i < this.nodes.length; i++) this.nodes[i].bone.quaternion.identity();
    if (!this.shutRest) {
      for (const A of this.arms) { A.twist?.quaternion.identity(); A.shoulderH?.quaternion.identity(); A.elbowH?.quaternion.identity(); }
      this.sec.sleep();
      this.shutRest = true;
    }
    const dd = s.driftDir * s.drift, sp = Math.min(1, s.speed01);
    let tf = (this.hunch + (0.06 * sp + 0.16 * s.boost + 0.45 * s.impact + (s.waiting ? 0.2 : 0)) * E + c[P.TFWD] * E) * k;
    if (tf < -0.1) tf = -0.1;
    const rk = recoilPose(s, E, this.kind);
    const F = this.sF.step(lim(tf, 0.6), dt) + rk.fwd, Yw = this.sY.step(lim(((0.09 * s.steer + 0.13 * dd) + c[P.TYAW]) * E * k, 0.7), dt) + rk.yaw;
    const R = this.sR.step(lim((0.17 * s.lean + 0.15 * dd + c[P.TROLL]) * E * k, 0.4), dt) + rk.roll;
    const HF = this.hF.step(c[P.HFWD], dt), HY = this.hY.step(lim((s.look + 0.22 * s.steer + 0.3 * dd) * this.headTurn + c[P.HYAW], 1.8), dt);
    const root = inv ? this.hips : this.spine;
    ypr(root.bone.quaternion, this.recline - F, Yw, R);
    this.hips.fk(); this.spine.fk(); this.chest.fk(); this.neck.fk();
    ypr(this.head.bone.quaternion, -(HF - F * 0.65), HY - Yw * 0.7, c[P.HROLL]); this.head.fk();
    this.aware.apply(dt, s, c);
    this.elb.x = c[P.ELBOWOUT];
    qw.setFromAxisAngle(AXIS, s.wheelTurn);
    for (let i = 0; i < 2; i++) {
      this.arms[i].clav.fk();
      this.solveArm(i, 2);
      if (inv) this.legs[i].solve(this.legs[i].restTarget, this.legs[i].pole, IDENT);
    }
  }

  private solveArm(i: number, lod: number) {
    const A = this.arms[i], L = A.limb, c = this.cur, o = i ? P.ARMR : P.ARML, w = c[o];
    vt.copy(A.grip).applyQuaternion(qw).add(CENTER);
    // Driving elbow: flares as that hand rises on the wheel.
    vp.set(L.pole.x + A.k * (this.elb.x * 0.6 + (vt.y - L.restTarget.y) * 2.5), L.pole.y + this.elb.x * 0.35, L.pole.z);
    vp.applyQuaternion(this.chest.q);
    const stepMax = 9 * this.h;
    if (w <= 0.001) {
      let free = false;
      if (A.lag && this.h > 0) {
        va.subVectors(vt, A.last); const dist = va.length();
        if (dist > stepMax) { vt.copy(A.last).addScaledVector(va, stepMax / dist); free = true; }
      }
      A.lag = free; A.last.copy(vt);
      if (free) { A.lastQ.rotateTowards(qw, 30 * this.h); L.solve(vt, vp, A.lastQ, A.twist || lod ? 0 : 0.3); }
      else { A.lastQ.copy(qw); L.solve(vt, vp, qw, A.twist || lod ? 0 : 0.3); }
    } else {
      let tx = c[o + P.AX] + A.shift.x, ty = c[o + P.AY] + A.shift.y, tz = c[o + P.AZ] + A.shift.z;
      if (this.kind === 'wide' && c[o + P.AHEAD] < 0.5) { ty = mix(L.restTarget.y, ty, 0.5); tx = mix(L.restTarget.x, tx + A.k * 0.05, 0.8); tz += 0.03; }
      else if (this.kind === 'wide') tx += A.k * 0.1;
      va.set(tx, ty, tz).sub(this.chestBindInv).applyQuaternion(this.chest.q).add(this.chest.p);
      const hs = c[o + P.AHEAD];
      if (hs > 0) { vb.set(c[o + P.AX] + this.headBind.x - BONE_POS.head[0], c[o + P.AY] + this.headBind.y - BONE_POS.head[1], c[o + P.AZ] + this.headBind.z - BONE_POS.head[2]).sub(this.headBind).applyQuaternion(this.head.q).add(this.head.p); va.lerp(vb, hs); }
      const e = mix(w, smooth(w), 0.4);
      vt.lerp(va, e);
      // Lift clear of the rim on the way off.
      const arc = Math.sin(e * Math.PI);
      vt.y += 0.05 * arc; vt.z += 0.05 * arc; vt.x += A.k * 0.04 * arc;
      va.set(c[o + P.FX], c[o + P.FY], c[o + P.FZ]); vb.set(c[o + P.UX], c[o + P.UY], c[o + P.UZ]);
      basis(qa, va, vb).multiply(A.handInv);
      if (hs > 0) qb.slerpQuaternions(this.chest.q, this.head.q, hs); else qb.copy(this.chest.q);
      qa.premultiply(qb);
      qh.slerpQuaternions(qw, qa, e);
      va.set(c[o + P.PX], c[o + P.PY], c[o + P.PZ]).normalize().applyQuaternion(this.chest.q);
      vp.normalize().lerp(va, e);
      // Speed cap: no hand ever teleports, whatever the layers do.
      A.lag = true;
      if (lod < 2 && this.h > 0) {
        vb.subVectors(vt, A.last); const dist = vb.length();
        if (dist > stepMax) vt.copy(A.last).addScaledVector(vb, stepMax / dist);
        qh.copy(A.lastQ.rotateTowards(qh, 40 * this.h));
      }
      A.last.copy(vt); A.lastQ.copy(qh);
      L.solve(vt, vp, qh, A.twist || lod ? 0 : 0.3 + 0.15 * e);
    }
    if (lod < 2) {
      if (A.twist) {
        const ang = lim(twistAngle(L.tip.bone.quaternion, L.dir2), 2.2);
        A.twist.quaternion.setFromAxisAngle(L.dir2, ang * 0.65); A.twist.position.copy(A.twistRest);
      }
      if (A.shoulderH) { A.shoulderH.quaternion.slerpQuaternions(IDENT, L.upper.bone.quaternion, 0.5); A.shoulderH.position.copy(A.shRest); }
      if (A.elbowH) { A.elbowH.quaternion.slerpQuaternions(IDENT, L.lower.bone.quaternion, 0.5); A.elbowH.position.copy(A.elRest); }
    }
  }
}
