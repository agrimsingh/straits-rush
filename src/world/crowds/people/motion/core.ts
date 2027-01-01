/** Pose description, solver and timing curves shared by every authored motion. Bake time only. */
import { rollAnkle } from '../gait';
import { B, BIND, FORE, Pose, SHIN, THIGH, UPPER, add, carry, child, cross, eul, fk, ID, ik, limbQ, mix3, mul, norm, qconj, qfrom, qmul, qnlerp, qrot, qx, qy, qz, sub, type Q4, type V3 } from '../rig';

export const TAU = Math.PI * 2;
export const S = Math.sin, C = Math.cos;
export const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
export const mix1 = (a: number, b: number, t: number) => a + (b - a) * t;
export const wrap = (t: number) => t - Math.floor(t);
export const sm = (a: number, b: number, t: number) => { t = clamp01((t - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Minimum-jerk ease, the profile of a relaxed human reach. */
export const ease = (a: number, b: number, t: number) => { t = clamp01((t - a) / (b - a)); return t * t * t * (10 + t * (6 * t - 15)); };
/** Raise-hold-lower envelope. */
export const env = (t: number, a: number, b: number, c: number, d: number) => ease(a, b, t) * (1 - ease(c, d, t));
/** Envelope that runs slightly past its target and settles, as a limb with momentum does. */
export const settle = (t: number, a: number, b: number, c: number, d: number, over = 0.06) => {
  const w = (b - a) * 0.9;
  return env(t, a, b, c, d) + over * bump(t, a + (b - a) * 0.55, b + w);
};
/** Smooth hump between a and b. */
export const bump = (t: number, a: number, b: number) => { if (t <= a || t >= b) return 0; const s = S((Math.PI * (t - a)) / (b - a)); return s * s; };
/** Periodic hump centred on c with half width w. */
export const pulseAt = (t: number, c: number, w: number) => { let d = wrap(t - c + 0.5) - 0.5; d /= w; return d <= -1 || d >= 1 ? 0 : 0.5 + 0.5 * C(Math.PI * d); };
/** Periodic cosine peaking at phase `at`. */
export const wave = (t: number, at = 0, n = 1) => C(TAU * n * (t - at));

export const hash = (n: number) => { const x = S(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
/** Looping irregular drift in about -1..1. */
export const drift = (t: number, seed: number, n = 1) =>
  0.55 * S(TAU * (n * t + hash(seed))) + 0.3 * S(TAU * ((n + 1) * t + hash(seed + 1.3))) + 0.15 * S(TAU * ((2 * n + 1) * t + hash(seed + 2.9)));

/**
 * Looping held keys at uneven times: [time, value]. Each value is held, then eased to the next over `move`.
 */
export function keys(t: number, k: readonly (readonly [number, number])[], move = 0.08) {
  t = wrap(t);
  const n = k.length;
  let i = n - 1;
  for (let j = 0; j < n; j++) if (k[j]![0] <= t) i = j;
  const cur = k[i]!, prev = k[(i + n - 1) % n]!;
  return mix1(prev[1], cur[1], ease(0, move, wrap(t - cur[0])));
}

/** Unevenly spaced keys drawn from a seed. */
const trackCache = new Map<number, [number, number][]>();
export function track(seed: number, n: number, amp: number, centre = 0): [number, number][] {
  const id = seed * 1000 + n * 10 + Math.round(amp * 100) * 0.001 + centre * 7.77;
  let k = trackCache.get(id);
  if (!k) {
    k = [];
    let side = hash(seed) < 0.5 ? -1 : 1;
    for (let i = 0; i < n; i++) {
      const at = (i + 0.15 + 0.6 * hash(seed * 3.1 + i)) / n;
      if (hash(seed * 5.7 + i) < 0.75) side = -side;
      k.push([at, centre + side * amp * (0.25 + 0.75 * hash(seed * 9.3 + i))]);
    }
    trackCache.set(id, k);
  }
  return k;
}

/** Breath in 0..1: quicker inhale, slower exhale, a short rest. `n` breaths per loop, slightly uneven. */
export function breath(t: number, n: number, seed = 0) {
  const x = wrap(t) * n + 0.12 * S(TAU * (t + hash(seed)));
  const u = wrap(x), depth = 0.8 + 0.2 * hash(seed + Math.floor(wrap(x / n) * n));
  return depth * (u < 0.38 ? sm(0, 0.38, u) : 1 - sm(0.38, 0.9, u));
}

/** Periodic Catmull-Rom through evenly spaced samples. */
export function curve(v: readonly number[], t: number) {
  const n = v.length, x = wrap(t) * n, i = Math.floor(x), u = x - i;
  const a = v[(i + n - 1) % n]!, b = v[i % n]!, c = v[(i + 1) % n]!, d = v[(i + 2) % n]!;
  return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
}

export function hermite(a: number, b: number, ma: number, mb: number, t: number) {
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * ma + (-2 * t3 + 3 * t2) * b + (t3 - t2) * mb;
}

// ------------------------------------------------------------------ pose

export interface ArmSpec {
  /** FK mode: swing forward, abduct, elbow flex, twist inward, wrist flex forward, wrist flex toward the palm. */
  sw?: number; ab?: number; el?: number; tw?: number; wr?: number; wf?: number;
  /** 0..1: how far the arm hangs with gravity instead of following chest pitch and roll. */ hang?: number;
  /** FK mode: swing along the line of travel whatever way the chest turns. `tw` then turns the hand without steering the forearm,
   * and `inward` is the forearm's sideways slope toward the body. */ line?: boolean; inward?: number;
  /** IK mode: grip target in model space, bind chest space (chest) or carried by `bone`. */
  at?: V3; chest?: boolean; bone?: number; tuck?: boolean; pole?: V3; handQ?: Q4;
  /** Hand aim in chest space, x mirrored per side: finger direction, palm normal, blend. */ aim?: [V3, V3, number];
  /** Extra finger curl 0..1. */ curl?: number;
  /** 0..1 share of the upper arm's axial twist handed to the forearm, easing shoulder deformation. */ soft?: number;
  /** Shoulder joint offset in chest space: out, up, back. */ sh?: V3;
  /** FK arm this IK arm blends from, by `mix` (0 = FK, 1 = IK). */ from?: ArmSpec; mix?: number;
  /** `aim` is given in model space instead of chest space. */ world?: boolean;
  /** Model-space point the elbow should rest near, such as a table top. */ elbow?: V3;
  /** Held tool: `at` is where this bind-space offset from the wrist lands, and the hand follows the forearm. */ tool?: V3;
}
export interface FootSpec { x: number; f: number; lift?: number; pitch?: number; yaw?: number; toe?: number; pole?: V3 }
export type A3 = [number, number, number];
export interface Spec {
  root: V3; pelvis?: A3; spine?: A3; chest?: A3; look?: A3;
  /** Trunk angles are absolute in the model frame instead of relative to the parent. */ abs?: boolean;
  /** Extra forward pitch of the neck, which carries the head forward. */ neck?: number;
  arms: [ArmSpec, ArmSpec]; feet: [FootSpec, FootSpec];
}

export const GRIP = 0.085;
export const nlerp = qnlerp;

function setArm(p: Pose, side: number, a: ArmSpec) {
  if (!a.from) return solveArm(p, side, a);
  const w = a.mix ?? 1;
  if (w <= 0.001) return solveArm(p, side, a.from);
  if (w >= 0.999) return solveArm(p, side, a);
  const i = side ? B.armR : B.armL;
  solveArm(p, side, a.from);
  // Blend joint by joint so elbow and wrist stay within a natural range on the way.
  const local = (j: number) => qmul(qconj(p.q[i + j - 1]!), p.q[i + j]!);
  const q0 = p.q[i]!, l1 = local(1), l2 = local(2), s0 = p.p[i]!, t0 = p.tuck[side]!;
  solveArm(p, side, a);
  const m1 = local(1), m2 = local(2);
  p.p[i] = mix3(s0, p.p[i]!, w);
  p.q[i] = nlerp(q0, p.q[i]!, w);
  fk(p, i + 1, nlerp(l1, m1, w)); fk(p, i + 2, nlerp(l2, m2, w));
  p.tuck[side] = mix1(t0, p.tuck[side]!, w);
}

function solveArm(p: Pose, side: number, a: ArmSpec) {
  const i = side ? B.armR : B.armL, sx = side ? 1 : -1;
  const qc = p.q[B.chest]!;
  let sh = child(p, i);
  if (a.sh) sh = add(sh, qrot(qc, [sx * a.sh[0], a.sh[1], a.sh[2]]));
  p.p[i] = sh;
  if (a.at) {
    const t = a.chest ? carry(p, B.chest, a.at) : a.bone !== undefined ? carry(p, a.bone, a.at) : a.at;
    p.tuck[side] = a.tuck ? 1 : 0.25 * (a.curl ?? 0);
    const pole = a.elbow ? norm(sub(a.elbow, mix3(sh, t, 0.5))) : qrot(qc, norm(a.pole ? [sx * a.pole[0], a.pole[1], a.pole[2]] : [sx * 0.5, -0.7, 0.5]));
    const dir0 = norm(sub(t, sh));
    let w = sub(t, mul(dir0, GRIP * 0.8));
    let r = ik(sh, w, UPPER, FORE, pole);
    if (a.tool) {
      // Hand in line with the forearm, rolled about it by `tw` and bent by `wr` and `wf`.
      const bendQ = qmul(qy(-sx * (a.tw ?? 0)), qmul(qx(a.wr ?? 0), qz(-sx * (a.wf ?? 0))));
      let hq = limbQ(dir0, [1, 0, 0]);
      for (let k = 0; k < 4; k++) {
        r = ik(sh, sub(t, qrot(hq, a.tool)), UPPER, FORE, pole);
        hq = qmul(limbQ(sub(r.end, r.mid), cross(r.bend, r.n)), bendQ);
      }
      r = ik(sh, sub(t, qrot(hq, a.tool)), UPPER, FORE, pole);
      const along = norm(sub(r.end, r.mid)), hg = cross(r.bend, r.n);
      p.q[i] = nlerp(limbQ(sub(r.mid, sh), hg), qmul(qfrom(qrot(qc, [0, -1, 0]), norm(sub(r.mid, sh))), qc), a.soft ?? 0);
      p.p[i + 1] = r.mid; p.q[i + 1] = nlerp(limbQ(along, hg), limbQ(along, qrot(hq, [1, 0, 0])), 0.6);
      p.p[i + 2] = r.end; p.q[i + 2] = hq;
      return;
    }
    let aim: Q4 | null = null;
    if (a.aim) {
      const [d, pn] = a.aim;
      aim = limbQ([sx * d[0], d[1], d[2]], mul([sx * pn[0], pn[1], pn[2]], -sx));
      if (!a.world) aim = qmul(qc, aim);
    }
    const fd = norm(sub(r.end, r.mid));
    w = sub(t, mul(aim ? norm(mix3(fd, qrot(aim, [0, -1, 0]), a.aim![2])) : fd, GRIP));
    r = ik(sh, w, UPPER, FORE, pole);
    const hinge = cross(r.bend, r.n);
    const ud = norm(sub(r.mid, sh));
    p.q[i] = limbQ(ud, hinge);
    if (a.soft) {
      // Least-twist orientation from hanging, so the deltoid isn't wrung.
      const rest = qmul(qfrom(qrot(qc, [0, -1, 0]), ud), qc);
      p.q[i] = nlerp(p.q[i]!, rest, a.soft);
    }
    p.p[i + 1] = r.mid;
    const fq = qmul(limbQ(sub(r.end, r.mid), hinge), qy(-sx * (a.tw ?? 0)));
    p.q[i + 1] = fq;
    p.p[i + 2] = r.end;
    if (aim) {
      const hq = nlerp(fq, aim, a.aim![2]);
      const along = norm(sub(r.end, r.mid));
      p.q[i + 1] = nlerp(fq, limbQ(along, qrot(hq, [1, 0, 0])), 0.5);
      p.q[i + 2] = hq;
    } else p.q[i + 2] = a.handQ ?? qmul(fq, qx(a.wr ?? 0));
    return;
  }
  p.tuck[side] = 0.25 * (a.curl ?? 0);
  if (a.line) {
    // Swing in a plane beside the body, so bending the elbow never carries the hand across the thigh.
    const sw = a.sw ?? 0, ab = a.ab ?? 0.06, fa = sw + (a.el ?? 0.25), inw = a.inward ?? 0, tw = sx * (a.tw ?? 0.1);
    const up: V3 = norm([sx * Math.sin(ab), -Math.cos(sw) * Math.cos(ab), -Math.sin(sw) * Math.cos(ab)]);
    const fo: V3 = norm([sx * (Math.sin(ab) - inw), -Math.cos(fa), -Math.sin(fa)]);
    const hinge: V3 = [1, sx * Math.tan(ab), 0];
    p.q[i] = qmul(limbQ(up, hinge), qy(tw * 0.4));
    p.p[i + 1] = add(sh, mul(up, UPPER));
    p.q[i + 1] = qmul(limbQ(fo, hinge), qy(tw));
    p.p[i + 2] = add(p.p[i + 1]!, mul(fo, FORE));
    p.q[i + 2] = qmul(p.q[i + 1]!, qmul(qx(a.wr ?? 0.03), qmul(qz(-sx * (a.wf ?? 0.03)), qy(-sx * 0.15))));
    return;
  }
  let frame = qc;
  if (a.hang) {
    const f = qrot(qc, [0, 0, -1]);
    frame = nlerp(qc, qy(Math.atan2(-f[0], -f[2])), a.hang);
  }
  p.q[i] = qmul(frame, qmul(qx(a.sw ?? 0), qmul(qz(sx * (a.ab ?? 0.09)), qy(sx * (a.tw ?? 0.25)))));
  fk(p, i + 1, qx(a.el ?? 0.25));
  fk(p, i + 2, qmul(qx(a.wr ?? 0.05), qmul(qz(-sx * (a.wf ?? 0.06)), qy(-sx * 0.15))));
}

export function footPose(f: FootSpec): { ankle: V3; q: Q4; tq: Q4 } {
  const pitch = f.pitch ?? 0, yaw = f.yaw ?? 0;
  const [df, dy] = rollAnkle(pitch);
  const qyaw = qy(yaw);
  const off = qrot(qyaw, [0, dy, -df]);
  return { ankle: [f.x + off[0], off[1] + (f.lift ?? 0), -f.f + off[2]], q: qmul(qyaw, qx(pitch)), tq: qmul(qyaw, qx(f.toe ?? Math.max(pitch, 0))) };
}

function setLeg(p: Pose, side: number, f: FootSpec) {
  const i = side ? B.thighR : B.thighL, sx = side ? 1 : -1;
  const hip = child(p, i);
  const fp = footPose(f);
  // By default the knee tracks over the toes.
  const pole = norm(f.pole ?? qrot(qy((f.yaw ?? 0) * 0.8), [sx * 0.06, 0.05, -1]));
  const r = ik(hip, fp.ankle, THIGH, SHIN, pole, 0.9996);
  const hinge = cross(r.n, r.bend);
  p.p[i] = hip; p.q[i] = limbQ(sub(r.mid, hip), hinge);
  p.p[i + 1] = r.mid; p.q[i + 1] = limbQ(sub(r.end, r.mid), hinge);
  p.p[i + 2] = r.end; p.q[i + 2] = fp.q;
  p.p[i + 3] = child(p, i + 3); p.q[i + 3] = fp.tq;
  if ((f.pitch ?? 0) < 0) {
    // The foot rolls about the ground under the ball; keep the sole of the toes on that same point.
    const o: V3 = [0, -BIND[i + 3]![1], 0];
    p.p[i + 3] = sub(add(p.p[i + 3]!, qrot(fp.q, o)), qrot(fp.tq, o));
  }
  p.air[side] = (f.lift ?? 0) > 0.001;
}

/** Highest root height at which leg `side` still reaches its foot with `reach` of full length. */
export function reachY(root: V3, qp: Q4, f: FootSpec, side: number, reach: number) {
  const hip = qrot(qp, sub(BIND[side ? B.thighR : B.thighL]!, BIND[0]!)), a = footPose(f).ankle;
  const h2 = (a[0] - root[0] - hip[0]) ** 2 + (a[2] - root[2] - hip[2]) ** 2, R = (THIGH + SHIN) * reach;
  return a[1] + Math.sqrt(Math.max(0.01, R * R - h2)) - hip[1];
}

export function trunk(s: Spec, p = new Pose()): Pose {
  p.p[0] = s.root;
  p.q[0] = eul(...(s.pelvis ?? [0, 0, 0]));
  const sp = eul(...(s.spine ?? [0.02, 0, 0])), ch = eul(...(s.chest ?? [0.03, 0, 0]));
  if (s.abs) { p.p[1] = child(p, 1); p.q[1] = sp; p.p[2] = child(p, 2); p.q[2] = ch; }
  else { fk(p, B.spine, sp); fk(p, B.chest, ch); }
  const target = eul(...(s.look ?? [0, 0, 0]));
  p.p[B.neck] = child(p, B.neck);
  let qn = nlerp(p.q[B.chest]!, target, 0.45);
  if (s.neck) qn = qmul(qn, qx(-s.neck));
  p.q[B.neck] = qn;
  p.p[B.head] = child(p, B.head);
  p.q[B.head] = target;
  return p;
}

/** A bind-space point carried by `bone` of the trunk this spec describes. */
export const onTrunk = (s: Spec, bone: number, v: V3): V3 => carry(trunk(s), bone, v);

export function build(s: Spec): Pose {
  const p = trunk(s);
  setLeg(p, 0, s.feet[0]); setLeg(p, 1, s.feet[1]);
  setArm(p, 0, s.arms[0]); setArm(p, 1, s.arms[1]);
  return p;
}
