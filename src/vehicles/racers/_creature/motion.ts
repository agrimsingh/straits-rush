/**
 * Species-minded adjustments layered over the shared animator:
 * tails stay over the deck, and raised arms in celebrations stay lower, bent and staggered.
 */
import * as THREE from 'three';
import { FIT, SKELETON } from '../../core/fit';
import type { BoneOptions, MotionSignals, RigStyle } from '../../rig';
import { Limb, Node, Spring, twistAngle } from '../../rig/solve';
import type { DriveState, RacerEmote, Rig } from '../../core/types';

export interface CreatureMotionOpts {
  /** Largest sideways travel of the tail tip in metres. 0 pins the tail; Infinity leaves it alone. */
  tailSway?: number;
  /** Largest lift of the tail tip in metres. */
  tailLift?: number;
  /** 0..1. 0 restores the animator's untouched arm poses. */
  softArms?: number;
  /** Highest a free wrist goes in celebrations, metres above the shoulder. */
  armRise?: number;
  /** Metres to move raised wrists outward, to keep broad paws clear of the face. */
  armOut?: number;
  /** Emotes whose arm poses are softened. */
  softEmotes?: RacerEmote[];
  /** Partly open `fingersL/R` whenever a hand is raised in a softened emote. */
  openPaws?: number;
  /** Soft limit, in radians, on how far the head dips below level. Helps long snouts clear the chest. */
  headDip?: number;
  /** 0..1 share of the animator's torso bend to keep. Below 1 suits stiff, heavy bodies. */
  torsoBend?: number;
  /** Extra jaw openings per emote, for gestures that keep the mouth shut. */
  chirps?: Partial<Record<RacerEmote, Chirp>>;
}

export interface Chirp {
  /** Seconds into the gesture. */ at: number;
  /** Openings in the burst (default 2) and seconds each (default 0.28). */ count?: number; each?: number;
  /** 0..1 of the jaw's full opening (default 0.8). */ amount?: number;
  /** Repeat period in seconds for looping gestures. */ every?: number;
}

/** 0..1 opening of a chirp burst at gesture time t. */
export function chirpAt(c: Chirp, t: number): number {
  if (c.every) t %= c.every;
  const each = c.each ?? 0.28, u = (t - c.at) / each;
  if (u <= 0 || u >= (c.count ?? 2)) return 0;
  return Math.sin((u % 1) * Math.PI) ** 1.5 * (c.amount ?? 0.8);
}

const DEFAULT_SOFT: RacerEmote[] = ['cheer', 'win', 'select'];
const WINGED = new Set(['wingsOut', 'crow', 'slowBlink']);
const IDENT = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0);
const tgt = new THREE.Vector3(), pole = new THREE.Vector3(), d = new THREE.Vector3(), tipV = new THREE.Vector3();
const qTip = new THREE.Quaternion(), qInv = new THREE.Quaternion(), qA = new THREE.Quaternion(), qSave = new THREE.Quaternion(), qHips = new THREE.Quaternion();
const RIM = new THREE.Vector3().crossVectors(new THREE.Vector3(...FIT.wheelAxis), new THREE.Vector3(1, 0, 0)).normalize();

interface Tail { bones: THREE.Bone[]; raw: THREE.Quaternion[]; out: THREE.Quaternion[]; end: THREE.Vector3; rest: THREE.Vector3; root: THREE.Object3D | null }
interface Arm { i: number; k: number; limb: Limb; sp: Spring[]; blend: number; live: boolean; fingers: THREE.Bone | null; fAxis: THREE.Vector3; fAngle: number; twist: THREE.Bone | null; sh: THREE.Bone | null; el: THREE.Bone | null; keep: THREE.Vector3; keepQ: THREE.Quaternion; keepPole: THREE.Vector3 }

function helpers(A: Arm, lod: number) {
  if (lod >= 2) return;
  const L = A.limb;
  if (A.twist) A.twist.quaternion.setFromAxisAngle(L.dir2, THREE.MathUtils.clamp(twistAngle(L.tip.bone.quaternion, L.dir2), -2.2, 2.2) * 0.65);
  A.sh?.quaternion.slerpQuaternions(IDENT, L.upper.bone.quaternion, 0.5);
  A.el?.quaternion.slerpQuaternions(IDENT, L.lower.bone.quaternion, 0.5);
}

export function createCreatureMotion(rig: Rig, style: RigStyle | undefined, o: CreatureMotionOpts, chainOpts: Record<string, Record<string, unknown>>) {
  const sway = o.tailSway ?? 0.07, lift = o.tailLift ?? 0.08, soft = o.softArms ?? 1, rise = o.armRise ?? 0.13, openPaws = o.openPaws ?? 0.6;
  const softSet = new Set<RacerEmote>(o.softEmotes ?? DEFAULT_SOFT);

  // Forward kinematics mirror of the standard bones.
  const by: Record<string, Node> = {}, nodes: Node[] = [];
  const animOpts = (n: string): BoneOptions => (chainOpts[n] ?? {}) as BoneOptions;
  for (const s of SKELETON) {
    const n = new Node(rig.bones[s.name], s.parent ? by[s.parent] : null);
    n.rest.copy(rig.bind[s.name]); if (s.parent) n.rest.sub(rig.bind[s.parent]);
    n.p.copy(rig.bind[s.name]);
    by[s.name] = n; nodes.push(n);
  }

  const tails: Tail[] = [];
  for (const [name, b] of Object.entries(rig.extra)) {
    if (!/^tail[A-Za-z]*\d*$/.test(name) || animOpts(name).off || (b.parent && /^tail/.test(b.parent.name))) continue;
    const bones = [b];
    for (let c = b.children.find((x) => /^tail/.test(x.name)); c; c = c.children.find((x) => /^tail/.test(x.name))) bones.push(c as THREE.Bone);
    const last = bones[bones.length - 1];
    const end = bones.length > 1 ? last.position.clone() : new THREE.Vector3(...(animOpts(name).dir ?? [0, 0, 1])).normalize().multiplyScalar(0.4);
    const rest = rig.bind[last.name].clone().add(end).sub(rig.bind[name]);
    tails.push({ bones, raw: bones.map(() => new THREE.Quaternion()), out: bones.map(() => new THREE.Quaternion().set(0, 0, 0, 0)), end, rest, root: b.parent });
  }
  const tipOf = (t: Tail, out: THREE.Vector3) => {
    out.set(0, 0, 0); qA.identity();
    for (let i = 0; i < t.bones.length; i++) {
      if (i) out.add(d.copy(t.bones[i].position).applyQuaternion(qA));
      qA.multiply(t.bones[i].quaternion);
    }
    return out.add(d.copy(t.end).applyQuaternion(qA));
  };

  const arms: Arm[] = [];
  for (const [i, s] of (['L', 'R'] as const).entries()) {
    const k = i ? 1 : -1, f = rig.extra[`fingers${s}`] ?? null, fo = animOpts(`fingers${s}`);
    // The trailing paw follows a beat later.
    const hz = i ? 1.7 : 1.3;
    arms.push({
      i, k, limb: new Limb(by[`upperArm${s}`], by[`foreArm${s}`], by[`hand${s}`]), blend: 0, live: false,
      sp: [0, 1, 2].map(() => new Spring(hz, 0.62, style?.tempo ?? 1)),
      fingers: f && !fo.off ? f : null,
      fAxis: fo.axis ? new THREE.Vector3(...fo.axis).normalize() : new THREE.Vector3(0, -RIM.y * k, -RIM.z * k), fAngle: fo.angle ?? 1.1,
      twist: rig.extra[`twist${s}`] ?? null, sh: rig.extra[`shoulderHelper${s}`] ?? null, el: rig.extra[`elbowHelper${s}`] ?? null,
      keep: new THREE.Vector3(), keepQ: new THREE.Quaternion(), keepPole: new THREE.Vector3(),
    });
  }

  const jo = animOpts('jaw'), jaw = o.chirps && rig.extra.jaw && !jo.off ? rig.extra.jaw : null;
  const jAxis = new THREE.Vector3(...(jo.axis ?? [1, 0, 0])).normalize(), jAngle = jo.angle ?? -0.3;

  return (dt: number, s: DriveState, sig: Readonly<MotionSignals>) => {
    const lod = s.lod ?? 0;
    const chirp = jaw && lod < 2 ? o.chirps![sig.emote] : undefined;
    if (chirp) {
      const a = chirpAt(chirp, sig.time) * sig.weight;
      if (a > sig.jaw) jaw!.quaternion.setFromAxisAngle(jAxis, jAngle * a);
    }
    if (tails.length && sway !== Infinity && lod < 2) {
      qHips.multiplyQuaternions(rig.bones.root.quaternion, rig.bones.hips.quaternion);
      for (const t of tails) {
        // LOD1 replays frames; never filter our own output twice.
        for (let i = 0; i < t.bones.length; i++) {
          const q = t.bones[i].quaternion;
          if (q.equals(t.out[i])) q.copy(t.raw[i]); else t.raw[i].copy(q);
        }
        const onHips = t.root === rig.bones.hips;
        // Undo body roll and yaw so the root stays centred in the seat opening.
        if (onHips) t.bones[0].quaternion.premultiply(qInv.copy(qHips).invert());
        tipOf(t, tipV).sub(t.rest);
        const kx = Math.abs(tipV.x) / Math.max(sway, 1e-4), ky = Math.abs(tipV.y) / Math.max(tipV.y < 0 ? 0.02 : lift, 1e-4);
        const m = Math.max(kx, ky);
        if (m > 1e-3) {
          const g = Math.tanh(m) / m;
          if (onHips) t.bones[0].quaternion.slerpQuaternions(qInv, qSave.copy(t.bones[0].quaternion), g);
          else t.bones[0].quaternion.slerp(IDENT, 1 - g);
          for (let i = 1; i < t.bones.length; i++) t.bones[i].quaternion.slerp(IDENT, 1 - g);
        }
        for (let i = 0; i < t.bones.length; i++) t.out[i].copy(t.bones[i].quaternion);
      }
    }

    let synced = false;
    const bend = o.torsoBend ?? 1;
    if (bend < 1) {
      for (const n of nodes) n.fk();
      synced = true;
      for (const A of arms) { A.keep.copy(A.limb.tip.p); A.keepQ.copy(A.limb.tip.q); A.keepPole.subVectors(A.limb.lower.p, A.limb.upper.p); }
      by.spine.bone.quaternion.slerp(IDENT, 1 - bend); by.chest.bone.quaternion.slerp(IDENT, 1 - bend);
      for (const n of nodes) n.fk();
      for (const A of arms) {
        const L = A.limb;
        L.solve(A.keep, A.keepPole.normalize(), A.keepQ, A.twist || lod ? 0 : 0.3);
        helpers(A, lod);
      }
    }
    if (o.headDip !== undefined) {
      for (let i = 0; i < 6; i++) nodes[i].fk();
      const head = by.head;
      d.set(0, 0, -1).applyQuaternion(head.q);
      const dip = Math.asin(THREE.MathUtils.clamp(-d.y, -1, 1)), lim = o.headDip, knee = lim * 0.5;
      if (dip > knee) {
        const eased = knee + knee * Math.tanh((dip - knee) / knee);
        head.world(qA.copy(head.q).multiply(qSave.setFromAxisAngle(X, dip - eased)));
      }
    }

    if (soft <= 0) return;
    const on = softSet.has(sig.emote) && !WINGED.has(sig.gesture);
    for (const A of arms) {
      const w = A.i ? sig.handR : sig.handL;
      const want = on && w > 0.001 ? soft : 0;
      // Ease out on the way down, and release fully before the paw grips again.
      A.blend = want > A.blend ? want : Math.max(want, A.blend - dt * 2.5);
      if (w <= 0.001) { A.blend = 0; A.live = false; continue; }
      const g = A.blend * Math.min(1, w * 3);
      if (g <= 0) { A.live = false; continue; }
      if (!synced) { for (const n of nodes) n.fk(); synced = true; }
      const L = A.limb;
      d.subVectors(L.tip.p, L.upper.p).normalize();
      pole.subVectors(L.lower.p, L.upper.p);
      pole.addScaledVector(d, -pole.dot(d)).normalize();
      qTip.copy(L.tip.q);

      tgt.copy(L.tip.p);
      const cap = L.upper.p.y + rise - (A.i ? 0 : 0.035);
      if (tgt.y > cap - 0.06) tgt.y = cap - 0.06 + 0.08 * Math.tanh((tgt.y - cap + 0.06) / 0.2);
      tgt.z -= Math.min(0.07, Math.max(0, tgt.y - L.upper.p.y) * 0.5);
      // Only paws already outside the shoulder move out, so gestures across the chest keep their place.
      if (o.armOut) tgt.x += A.k * o.armOut * THREE.MathUtils.smoothstep((tgt.x - L.upper.p.x) * A.k, 0, 0.08);
      d.subVectors(tgt, L.upper.p);
      const len = d.length(), maxLen = L.reach * 0.78;
      if (len > maxLen) tgt.copy(L.upper.p).addScaledVector(d, maxLen / len);

      for (let c = 0; c < 3; c++) {
        const sp = A.sp[c];
        if (!A.live) { sp.v = 0; sp.x = L.tip.p.getComponent(c); }
        tgt.setComponent(c, lod === 2 ? tgt.getComponent(c) : sp.step(tgt.getComponent(c), Math.min(dt, 0.1)));
      }
      A.live = true;
      tgt.lerpVectors(L.tip.p, tgt, g);
      // Elbows hang outward and down.
      pole.lerp(d.set(A.k * 0.8, -0.6, 0.1), 0.4 * g).normalize();
      L.solve(tgt, pole, qTip);
      // Straighten kinked wrists toward their bind relation with the forearm.
      qTip.slerp(L.lower.q, 0.4 * g);
      L.solve(tgt, pole, qTip, A.twist || lod ? 0 : 0.5);
      helpers(A, lod);
      if (A.fingers && lod === 0 && openPaws > 0) {
        qA.setFromAxisAngle(A.fAxis, A.fAngle * openPaws * g);
        if (Math.abs(A.fingers.quaternion.w) > Math.abs(qA.w)) A.fingers.quaternion.copy(qA);
      }
    }
  };
}
