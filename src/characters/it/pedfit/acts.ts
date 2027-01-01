/** Candid daytime activity for fitted pedestrians, authored on the crowd's rig. Node-safe. */
import { behind, ch, ctx, hang, idleBase, into, onHip, onThigh, phonePair, sec, wristHold, type Stance } from '../../../world/crowds/people/motion/body';
import { breath, build, bump, drift, env, keys, mix1, onTrunk, reachY, S, TAU, type A3, type ArmSpec, type FootSpec, type Spec } from '../../../world/crowds/people/motion/core';
import { filmArms, filmOne } from '../../../world/crowds/people/motion/fans';
import { add, B, BIND, cross, eul, mix3, mul, NB, norm, Pose, qbasis, qmul, qrot, qx, qy, qz, sub, type Q4, type V3 } from '../../../world/crowds/people/rig';
import type { Held } from './props';

export interface Act {
  dur: number;
  /** Held in the right hand, and carried in the left. */
  right?: Held; left?: Held;
  /** Shares one clock with the rest of its party. */
  sync?: boolean;
  /** Sits on a seat; `h` is its height and `f` how far ahead the feet rest. */
  seat?: boolean;
  /** May be mirrored. */
  flip?: boolean;
  fn: (t: number, h: number, f: number) => Spec;
}

/** Seconds of one round of a group photograph. */
const SHOT = 12;
/** 1 while the group holds its pose for the photograph. */
const posing = (t: number) => env(t, 0.04, 0.12, 0.66, 0.75);
const held = (t: number, K: [number, number][], s = 0.8) => keys(t, K, sec(s));
const beats = (t: number, at: number[]) => at.reduce((m, a, i) => m + (0.7 + 0.3 * ((i * 0.618) % 1)) * bump(t, a, a + sec(0.4)), 0);
const ges = (t: number, a: number, c: number) => env(t, a, a + sec(0.55), c, c + sec(0.7));

/** A settled stance: weight `w` on the right (+) or left (-) leg, trunk squared by `turn`. */
function stand(t: number, w: number, turn = 0, wide = 0.12, lead = 0.06): Spec {
  const br = breath(t, Math.max(1, Math.round(ctx.dur / 4)), ctx.seed) - 0.4, d = drift(t, ctx.seed + 3, 2);
  const sh = w + 0.12 * d;
  const feet: [FootSpec, FootSpec] = [
    { x: -wide, f: w > 0 ? lead : -0.02, yaw: 0.22 + (w > 0 ? 0.12 : 0), pole: [-0.15, 0.05, -1] },
    { x: wide, f: w > 0 ? -0.02 : lead, yaw: -0.22 - (w > 0 ? 0 : 0.12), pole: [0.15, 0.05, -1] },
  ];
  const pelvis: A3 = [0.02, turn * 0.6 + 0.08 * sh, 0.1 * sh], r: V3 = [0.06 * sh, 0, 0.01 * drift(t, ctx.seed + 8)], q = eul(...pelvis);
  r[1] = Math.min(0.95, reachY(r, q, feet[0], 0, 0.998), reachY(r, q, feet[1], 1, 0.998)) - 0.002;
  const lift: V3 = [0, 0.007 * br, 0.003 * br];
  return {
    root: r, pelvis, spine: [0.0 + 0.02 * br, turn * 0.2, -0.12 * sh], chest: [0.02 - 0.04 * br, turn * 0.2, -0.06 * sh],
    look: [0.02, 0, 0.03 * sh], neck: 0.02,
    arms: [{ ...hang(0.04 + 0.04 * d, 0.26, 0.09), sh: lift }, { ...hang(0.06 - 0.04 * d, 0.3, 0.09, 0.5), sh: lift }], feet,
  };
}
const idle = (t: number, st: Stance, w = 0.9) => idleBase(t, w, st);

const hip = (sx: number): ArmSpec => ({ ...onHip(sx), at: [sx * 0.2, 0.97, -0.02], pole: [0.9, -0.3, 0.5] });
/** Hand raised beside the face, palm out. */
const wave = (sx: number, y = 1.55, x = 0.2, z = -0.16): ArmSpec => ch(sx * x, y, z, { pole: [0.6, -1, 0.1], aim: [[0.1, 1, -0.1], [-0.2, 0, -1], 0.9], curl: 0.3, soft: 0.5 });
const folded = (): [ArmSpec, ArmSpec] => [
  ch(0.1, 1.17, -0.2, { pole: [0.5, -1, 0.2], aim: [[-1, 0.15, 0.4], [0, 0, 1], 0.8], curl: 0.6, soft: 0.5 }),
  ch(-0.1, 1.21, -0.23, { pole: [0.5, -1, 0.2], aim: [[-1, 0.1, 0.4], [0, 0, 1], 0.8], curl: 0.6, soft: 0.5 }),
];
const open = (sx: number, x: number, y: number, z: number, b = 0): ArmSpec =>
  ch(sx * (x + 0.03 * b), y - 0.05 * b, z - 0.03 * b, { pole: [0.3, -0.8, 0.8], aim: [[-0.3, 0.3 - 0.25 * b, -1], [-0.7, 0.7, 0], 1], curl: 0.35 });
const talkArm = (s: Spec, side: 0 | 1, on: V3, e: number, b: number) => into(s.arms[side], open(side ? 1 : -1, on[0], on[1], on[2], b), e);
/** Arm around the shoulders of someone standing on the right. */
const around = (y = 1.4): ArmSpec => ch(0.6, y, 0.06, { pole: [0.2, -0.6, 1], aim: [[1, -0.2, -0.2], [0, -1, -0.3], 0.7], curl: 0.5, soft: 0.6 });
const bagArm = (sw = 0): ArmSpec => ({ sw, ab: 0.2, el: 0.1, tw: 0.05, hang: 0.9, wf: 0, curl: 1 });
const umbArm = (x = 0.16, y = 1.14, z = -0.22): ArmSpec => ch(x, y, z, { pole: [0.3, -1, 0.8], handQ: qmul(qy(0.25), qx(1.5)) });
const shade: ArmSpec = { at: [0.04, 1.67, -0.15], bone: B.head, pole: [0.6, -1, -0.2], aim: [[-1, 0.1, -0.3], [0, -1, 0.2], 0.9], curl: 0.2, soft: 0.5 };

/** Right hand around a cup, placing its near rim. */
const cup = (rim: V3, lift = 0, tip = 0): ArmSpec => ({ at: rim, tool: [-0.045, -0.05, -0.06], pole: [0.35 + 0.3 * lift, -1, 0.3 - 0.2 * lift], tw: 0.3 * tip, wr: 0.2 * tip, curl: 0.9, soft: 0.3 });
function sip(s: Spec, t: number, at: number, rest: V3) {
  const lift = env(t, at, at + sec(0.9), at + sec(2.1), at + sec(3.1)), tip = env(t, at + sec(0.6), at + sec(1.5), at + sec(1.9), at + sec(2.6));
  const l = s.look!;
  s.look = [mix1(l[0], 0.08 - 0.3 * tip, lift), l[1] * (1 - lift), l[2] * (1 - lift)];
  s.chest![0] -= 0.05 * tip;
  const c = mix3(onTrunk(s, B.chest, [rest[0], rest[1] + 0.06, rest[2] + 0.03]), onTrunk(s, B.head, [0.01, 1.52, -0.14]), lift);
  c[2] -= 0.04 * S(Math.PI * lift);
  s.arms[1] = cup(c, lift, tip);
  return s;
}
/** Phone at the right ear. */
const ear: ArmSpec = { at: [0.115, 1.55, -0.04], bone: B.head, pole: [0.35, -1, -0.3], aim: [[0, 0.8, 0.6], [-1, 0, 0], 0.9], curl: 0.7, soft: 0.5 };

/** Landscape phone in both hands. */
const wide = (e: number, y = 1.52, z = -0.36): [ArmSpec, ArmSpec] => {
  const lo = phonePair(0.02);
  return [0, 1].map((i) => {
    const l = lo[i]!, hi: V3 = [0.02 + (i ? 0.1 : -0.1), y, z];
    return ch(...mix3(l.at!, hi, e), { pole: mix3(l.pole!, [0.7, -1, 0.2], e), aim: [mix3(l.aim![0], [-0.6, 0.6, -0.5], e), mix3(l.aim![1], [-0.8, 0, 0.5], e), 0.8], curl: 0.7, soft: 0.5 });
  }) as [ArmSpec, ArmSpec];
};

/** Seated trunk. `lean` tips forward, `round` curls the back, `twist` turns left. */
function sit(t: number, h: number, f: number, lean: number, round: number, twist = 0, roll = 0, spread = 0.15, dl = 0, dr = 0): Spec {
  const br = (breath(t, Math.max(1, Math.round(ctx.dur / 4)), ctx.seed) - 0.4) * 0.02, d = drift(t, ctx.seed + 2, 2) * 0.03;
  const foot = (sx: number, o: number): FootSpec => ({ x: sx * spread, f: Math.max(0.28, f + o), yaw: -sx * (0.08 + spread), pole: [sx * spread * 2, 1, -0.6] });
  return {
    abs: true, root: [-roll * 0.1, h + 0.125, 0],
    pelvis: [lean * 0.6 - 0.12 - round * 0.6, twist * 0.25, roll * 0.3],
    spine: [lean - round * 0.2 + br, twist * 0.65, roll * 0.7 + d], chest: [lean + 0.08 + round * 0.6 - br, twist, roll],
    look: [0.08, 0, 0], neck: 0.1 + round * 0.4,
    arms: [onThigh(-1, 0.24, 0.04), onThigh(1, 0.26, 0.04)], feet: [foot(-1, dl), foot(1, dr)],
  };
}
/** Hands loosely together between the knees, forearms on the thighs. */
const knees = (h: number, f: number, y = 0.2): [ArmSpec, ArmSpec] => [-1, 1].map((sx): ArmSpec => ({
  at: [sx * 0.05, h + y + (sx > 0 ? 0.015 : 0), -(f + 0.04)], pole: [0.5, -1, 0.1], world: true, aim: [[-0.5, -0.5, -0.7], [-0.8, -0.3, 0], 0.8], curl: 0.6,
})) as [ArmSpec, ArmSpec];
const glance = (t: number, a = 0.5) => held(t, [[0.05, a * 0.8], [0.3, -a * 0.3], [0.55, -a], [0.8, a * 0.2]], 0.7);

export const ACTS = {
  // ---- a group photograph: one takes it, the others pose
  shoot: { dur: SHOT, sync: true, right: 'phoneWide', fn: (t) => {
    const e = posing(t), s = stand(t, 0.5, 0, 0.15, 0.1), k = held(t, [[0.1, 0], [0.4, 1]]);
    s.spine![0] += 0.04 * e; s.chest![0] += 0.05; s.look = [mix1(0.55, 0, e), 0.25 * (1 - e) * drift(t, 3), 0];
    s.arms = wide(e, 1.4 + 0.06 * k + 0.01 * drift(t, 2), -0.4); return s;
  } },
  shootTall: { dur: SHOT, sync: true, right: 'phone', fn: (t) => {
    const e = posing(t), s = stand(t, -0.6, 0.1, 0.13, 0.12), g = ges(t, 0.78, 0.92);
    s.chest![0] += 0.06; s.look = [mix1(0.5, 0, Math.max(e, g)), 0, 0];
    s.arms = [talkArm(s, 0, [0.22, 1.2, -0.32], g, beats(t, [0.83, 0.88])), filmOne(e, [0.1, 1.45, -0.42])]; return s;
  } },
  poseWave: { dur: SHOT, sync: true, flip: true, fn: (t) => {
    const e = posing(t), s = stand(t, 0.8, 0.25, 0.1, 0.1), k = held(t, [[0.1, 0], [0.38, 1]]);
    s.look = [mix1(0.1, 0, e), mix1(-0.7, 0, e), 0.12 * e * (k - 0.3)];
    s.arms = [into(s.arms[0], hip(-1), e), into(s.arms[1], wave(1, 1.52 + 0.05 * k, 0.27 + 0.04 * k, -0.2), e)]; return s;
  } },
  poseHip: { dur: SHOT, sync: true, flip: true, fn: (t) => {
    const e = posing(t), s = stand(t, -0.9, -0.3, 0.11, 0.12), k = held(t, [[0.1, 0], [0.42, 1]]);
    s.look = [mix1(0.15, -0.03, e), mix1(0.6, 0.05, e), -0.08 * e];
    s.arms = [into(s.arms[0], hip(-1), 0.4 + 0.6 * e), into(s.arms[1], hip(1), e * k)]; return s;
  } },
  poseAround: { dur: SHOT, sync: true, flip: true, fn: (t) => {
    const e = posing(t), s = stand(t, 0.6, -0.1, 0.12, 0.06);
    s.chest![2] -= 0.05 * e; s.look = [mix1(0.08, 0, e), mix1(-0.8, 0, e), -0.1 * e];
    s.arms = [into(s.arms[0], hip(-1), e), into(s.arms[1], around(), e)]; return s;
  } },
  poseLean: { dur: SHOT, sync: true, flip: true, fn: (t) => {
    // Leans in toward the friend on the right.
    const e = posing(t), s = stand(t, 0.7, -0.2, 0.1, 0.08), w = wristHold(0.95);
    s.spine![2] -= 0.06 * e; s.chest![2] -= 0.06 * e; s.look = [mix1(0.1, 0.02, e), mix1(-0.7, 0, e), -0.16 * e];
    s.arms = [into(s.arms[0], w[0], e), into(s.arms[1], w[1], e)]; return s;
  } },
  poseOpen: { dur: SHOT, sync: true, flip: true, fn: (t) => {
    // One arm flung out toward the view.
    const e = posing(t), s = stand(t, -0.7, 0.2, 0.14, 0.1), k = held(t, [[0.1, 1], [0.45, 0.4]]);
    s.chest![0] -= 0.06 * e; s.look = [mix1(0.1, -0.05, e), mix1(-0.6, 0, e), 0.06 * e];
    s.arms = [s.arms[0], into(s.arms[1], ch(0.5, 1.18 + 0.1 * k, -0.24, { pole: [0.3, -1, 0.4], aim: [[1, 0.2, -0.4], [0, 0.8, -0.6], 0.7], curl: 0.3, soft: 0.6 }), e)]; return s;
  } },
  poseEasy: { dur: SHOT, sync: true, flip: true, fn: (t) => {
    // Hands behind the back, weight on one leg.
    const e = posing(t), s = stand(t, -0.8, 0.3, 0.12, 0.12), b = behind();
    s.look = [mix1(0.12, -0.02, e), mix1(0.6, 0.05, e), 0.08 * e];
    s.arms = [into(s.arms[0], b[0], 0.5 + 0.5 * e), into(s.arms[1], b[1], 0.5 + 0.5 * e)]; return s;
  } },
  poseFold: { dur: SHOT, sync: true, flip: true, fn: (t) => {
    const e = posing(t), s = stand(t, 0.5, 0.15, 0.15, 0.05);
    s.look = [mix1(0.1, -0.04, e), mix1(0.7, 0, e), 0]; s.arms = folded(); return s;
  } },

  // ---- selfies together
  selfieLead: { dur: 10, sync: true, right: 'phone', fn: (t) => {
    const e = 1 - env(t, 0.62, 0.72, 0.86, 0.97), s = stand(t, -0.6, 0.1, 0.11, 0.08), a = held(t, [[0.05, 0], [0.35, 1]]);
    s.chest![2] += 0.05 * e; s.look = [mix1(0.55, -0.1, e), -0.35 * e, 0.1 * e];
    s.arms[1] = { ...filmOne(e, [0.3 + 0.05 * a, 1.6 + 0.05 * a, -0.46]), pole: [0.7, -0.8, 0.1] }; return s;
  } },
  selfieJoin: { dur: 10, sync: true, flip: true, fn: (t) => {
    // The phone is up and to the right.
    const e = 1 - env(t, 0.62, 0.72, 0.86, 0.97), s = stand(t, 0.8, -0.2, 0.1, 0.08);
    s.spine![2] -= 0.07 * e; s.chest![2] -= 0.07 * e; s.look = [mix1(0.45, -0.18, e), -0.4, -0.12 * e];
    s.arms[0] = into(s.arms[0], wave(-1, 1.48, 0.26, -0.22), e); return s;
  } },
  selfieCalm: { dur: 10, sync: true, flip: true, fn: (t) => {
    const e = 1 - env(t, 0.62, 0.72, 0.86, 0.97), s = stand(t, 0.6, -0.2, 0.11, 0.08), w = wristHold(0.93);
    s.spine![2] -= 0.06 * e; s.chest![2] -= 0.06 * e; s.look = [mix1(0.45, -0.12, e), -0.4, -0.12 * e];
    s.arms = [into(s.arms[0], w[0], e), into(s.arms[1], w[1], e)]; return s;
  } },

  // ---- taking in the view
  view: { dur: 10, right: 'phoneWide', fn: (t) => {
    const e = 1 - env(t, 0.68, 0.78, 0.88, 0.98), s = stand(t, 0.6, 0, 0.14, 0.08), a = held(t, [[0.05, 0.25], [0.35, -0.2]], 1.5) * e;
    s.spine![1] += a * 0.4; s.chest![1] += a * 0.6; s.chest![0] += 0.08 * (1 - e); s.look = [mix1(0.55, -0.08, e), a, 0];
    s.arms = wide(e, 1.48, -0.4); return s;
  } },
  viewHigh: { dur: 9, right: 'phone', fn: (t) => {
    const e = 1 - env(t, 0.7, 0.8, 0.88, 0.98), s = stand(t, -0.6, 0, 0.12, 0.1), a = held(t, [[0.05, -0.2], [0.4, 0.2]], 1.2) * e;
    s.chest![1] += a * 0.6; s.chest![0] -= 0.05 * e; s.look = [mix1(0.55, -0.25, e), a, 0];
    s.arms = filmArms(e, 1.7, -0.38); return s;
  } },
  point: { dur: 9, flip: true, fn: (t) => {
    const e = ges(t, 0.08, 0.62), s = stand(t, 0.6, 0, 0.13, 0.1), back = ges(t, 0.45, 0.75);
    s.chest![1] += 0.15 * back; s.look = [mix1(-0.15, 0.05, back), mix1(-0.2, 0.8, back), 0];
    s.arms[1] = into(s.arms[1], ch(0.32, 1.55 + 0.03 * drift(t, 4, 2), -0.55, { pole: [0.4, -1, 0.2], curl: 0.6, soft: 0.5 }), e); return s;
  } },
  follow: { dur: 9, flip: true, fn: (t) => {
    const s = stand(t, -0.7, 0.1, 0.11, 0.08), back = ges(t, 0.55, 0.8);
    s.look = [mix1(-0.18, 0.05, back), mix1(0.25, 0.8, back), 0]; s.arms = [hip(-1), into(s.arms[1], shade, ges(t, 0.05, 0.5))]; return s;
  } },
  shadeEyes: { dur: 10, flip: true, fn: (t) => {
    const s = idle(t, 2, 0.8), a = glance(t, 0.4);
    s.spine![1] = a * 0.3; s.chest![1] = a * 0.4; s.look = [-0.15, a, 0];
    s.arms[1] = into(s.arms[1], shade, 1 - env(t, 0.7, 0.8, 0.86, 0.97)); return s;
  } },
  gaze: { dur: 10, flip: true, fn: (t) => {
    const s = idle(t, 1); s.look = [-0.1, glance(t, 0.6), 0]; s.arms = behind(); return s;
  } },
  gazeFold: { dur: 10, flip: true, fn: (t) => {
    const s = idle(t, 3); s.look = [-0.05, glance(t + 0.3, 0.6), 0.04]; s.arms = folded(); return s;
  } },
  showPhone: { dur: 10, sync: true, right: 'phone', fn: (t) => {
    // Holds the screen out to the friend on the right.
    const s = stand(t, 0.5, -0.3, 0.12, 0.06), up = ges(t, 0.55, 0.75);
    s.neck = 0.14; s.chest![0] += 0.05; s.look = [mix1(0.55, 0.1, up), mix1(-0.3, -0.9, up), 0];
    s.arms[1] = ch(0.26, 1.22 + 0.01 * beats(t, [0.1, 0.2, 0.35]), -0.28, { pole: [0.3, -1, 0.5], aim: [[0.2, 0.35, -0.9], [-0.3, 0.9, 0.3], 0.8], curl: 0.6 }); return s;
  } },
  seePhone: { dur: 10, sync: true, fn: (t) => {
    const s = stand(t, -0.6, 0.35, 0.11, 0.06), up = ges(t, 0.58, 0.78);
    s.neck = 0.14; s.chest![0] += 0.07; s.chest![2] += 0.06; s.look = [mix1(0.55, 0.1, up) + 0.06 * beats(t, [0.3, 0.36]), mix1(0.5, 0.9, up), 0];
    s.arms[1] = hip(1); return s;
  } },

  // ---- conversation
  chat: { dur: 8, flip: true, fn: (t) => {
    const s = idle(t, 0), g = ges(t, 0.05, 0.5), h = ges(t, 0.3, 0.62), b = beats(t, [0.12, 0.2, 0.28, 0.4, 0.5]);
    s.chest![1] = 0.1 * g; s.look = [0.04 + 0.05 * b, 0.1 * drift(t, 6), 0.05 * h];
    s.arms = [talkArm(s, 0, [0.18, 1.12, -0.3], h, b), talkArm(s, 1, [0.2, 1.18, -0.34], g, b)]; return s;
  } },
  chat2: { dur: 9, flip: true, fn: (t) => {
    const s = idle(t, 2), g = ges(t, 0.2, 0.7), b = beats(t, [0.3, 0.38, 0.5, 0.58]);
    s.spine![0] += 0.05 * g; s.look = [0.05 + 0.05 * b, -0.1, -0.06 * g];
    s.arms = [hip(-1), talkArm(s, 1, [0.26, 1.15, -0.3], g, b)]; return s;
  } },
  listen: { dur: 9, flip: true, fn: (t) => {
    const s = idle(t, 1); s.look = [0.06 + 0.1 * beats(t, [0.15, 0.2, 0.6, 0.65]), 0.15 * drift(t, 9), 0.06]; s.arms = folded(); return s;
  } },
  listen2: { dur: 8, flip: true, fn: (t) => {
    const s = idle(t, 3); s.look = [0.05 + 0.08 * beats(t, [0.4, 0.46]), 0.2 * drift(t, 12), -0.06]; s.arms = wristHold(0.92); return s;
  } },
  laugh: { dur: 8, flip: true, fn: (t) => {
    const s = idle(t, 0), g = ges(t, 0.2, 0.45), k = S(TAU * 28 * t) * g;
    s.chest![0] -= 0.1 * g + 0.015 * k; s.look = [-0.2 * g + 0.05, 0.1, 0.08 * g];
    s.arms[1] = into(s.arms[1], { at: [0.03, 1.5, -0.15], bone: B.head, pole: [0.2, -1, 0], aim: [[-0.5, 1, 0], [0, 0, 1], 0.8], curl: 0.5 }, g);
    s.arms[0] = into(s.arms[0], ch(0.02, 1.05, -0.17, { pole: [0.4, -1, 0.3], aim: [[-1, 0, 0], [0, 0, 1], 0.8] }), 0.8); return s;
  } },
  fan: { dur: 6, right: 'fan', fn: (t) => {
    const s = idle(t, 1, 0.8), k = S(TAU * 16 * t), e = 1 - env(t, 0.7, 0.8, 0.88, 0.98);
    s.look = [0.02, 0.3 * drift(t, 5), 0];
    s.arms[1] = ch(0.16, mix1(1.05, 1.4, e), -0.26, { pole: [0.4, -1, 0.3], aim: [[-0.4 + 0.5 * k * e, 1, 0], [-1, 0, 0.3], 0.9], curl: 0.9, soft: 0.4 }); return s;
  } },

  // ---- under a parasol
  umb: { dur: 10, right: 'parasol', fn: (t) => {
    const s = idle(t, 1, 0.7); s.look = [0, glance(t, 0.6), 0]; s.arms[1] = umbArm(); return s;
  } },
  umbChat: { dur: 9, right: 'parasol', fn: (t) => {
    const s = idle(t, 0, 0.7), g = ges(t, 0.1, 0.55), b = beats(t, [0.2, 0.28, 0.4]);
    s.look = [0.05 + 0.05 * b, 0.1 * drift(t, 6), 0.04]; s.arms = [talkArm(s, 0, [0.2, 1.12, -0.32], g, b), umbArm()]; return s;
  } },
  umbShare: { dur: 10, right: 'parasol', fn: (t) => {
    // Held over the friend on the left as well.
    const s = stand(t, -0.4, 0.15, 0.11, 0.06); s.look = [0, mix1(0.1, 0.8, ges(t, 0.3, 0.6)), 0]; s.arms[1] = umbArm(0.04, 1.18, -0.24); return s;
  } },

  // ---- office workers on a break
  coffee: { dur: 10, right: 'cup', fn: (t) => { const s = idle(t, 1, 0.8); s.look = [0.05, glance(t, 0.5), 0]; return sip(s, t, 0.3, [0.15, 1.12, -0.28]); } },
  coffeeChat: { dur: 10, right: 'iced', fn: (t) => {
    const s = idle(t, 2, 0.8), g = ges(t, 0.55, 0.85), b = beats(t, [0.62, 0.7, 0.78]);
    s.look = [0.05 + 0.05 * b, 0.1 * drift(t, 7), 0]; s.arms[0] = talkArm(s, 0, [0.2, 1.12, -0.32], g, b); return sip(s, t, 0.1, [0.15, 1.1, -0.28]);
  } },
  takeaway: { dur: 9, right: 'cup', left: 'takeaway', fn: (t) => {
    const s = idle(t, 0, 0.7); s.chest![2] -= 0.04; s.look = [0.05, glance(t, 0.5), 0]; s.arms[0] = bagArm(); return sip(s, t, 0.4, [0.15, 1.1, -0.28]);
  } },
  takeawayChat: { dur: 8, left: 'takeaway', fn: (t) => {
    const s = idle(t, 3, 0.8), g = ges(t, 0.1, 0.55), b = beats(t, [0.2, 0.3, 0.4]);
    s.chest![2] -= 0.04; s.look = [0.05 + 0.05 * b, 0.1 * drift(t, 8), 0.04]; s.arms = [bagArm(), talkArm(s, 1, [0.2, 1.14, -0.32], g, b)]; return s;
  } },
  takeawayPhone: { dur: 9, right: 'phone', left: 'takeaway', fn: (t) => {
    const s = idle(t, 1, 0.7), up = ges(t, 0.6, 0.75);
    s.spine![0] += 0.03; s.chest![0] = 0.09; s.neck = 0.15; s.look = [mix1(0.6, 0.08, up), 0.4 * up, 0];
    s.arms = [bagArm(), ch(0.08, 1.2, -0.3, { pole: [0.3, -1, 0.5], aim: [[-0.4, 0.4, -0.8], [-0.5, 0.8, 0.3], 0.8], curl: 0.6 })]; return s;
  } },
  call: { dur: 10, right: 'phone', fn: (t) => {
    const s = idle(t, 2, 0.9), g = ges(t, 0.3, 0.6), b = beats(t, [0.38, 0.46]);
    s.look = [0.15, 0.3 * drift(t, 11), -0.1]; s.arms = [talkArm(s, 0, [0.22, 1.1, -0.3], g, b), ear]; return s;
  } },
  phone: { dur: 9, right: 'phone', fn: (t) => {
    const s = idle(t, 1, 0.9), up = ges(t, 0.62, 0.76), a = beats(t, [0.1, 0.3, 0.45]);
    s.spine![0] += 0.03; s.chest![0] = 0.1 - 0.06 * up; s.neck = 0.17 - 0.1 * up; s.look = [mix1(0.62, 0.08, up), 0.45 * up, 0.03];
    s.arms = phonePair(0.02, 1.2 - 0.05 * up, -0.3, 0, a); return s;
  } },

  // ---- resting on steps and ledges
  rest: { dur: 10, seat: true, flip: true, fn: (t, h, f) => {
    const a = glance(t, 0.6), s = sit(t, h, f, 0.38, 0.35, 0.25 * a, 0, 0.2, 0, -0.04);
    s.look = [0.1, a, 0]; s.arms = knees(h, f, 0.22 + Math.max(0, 0.4 - h) * 0.6); return s;
  } },
  restBack: { dur: 11, seat: true, flip: true, fn: (t, h, f) => {
    const a = glance(t + 0.4, 0.5), s = sit(t, h, f, -0.12, 0.4, 0.2 * a, 0.1, 0.17, 0.06, 0);
    s.look = [0.02, a, 0.08];
    s.arms = [{ at: [-0.28, h + 0.05, 0.08], pole: [0.1, -0.3, 1], world: true, aim: [[0.3, -0.2, -1], [0, -1, 0], 0.7], soft: 0.4 }, onThigh(1, 0.2, 0.06)]; return s;
  } },
  restPhone: { dur: 10, seat: true, right: 'phone', fn: (t, h, f) => {
    const up = ges(t, 0.6, 0.75), s = sit(t, h, f, 0.32 - 0.08 * up, 0.4, 0.05, 0, 0.18, 0.02, -0.03), a = beats(t, [0.15, 0.4]);
    s.look = [mix1(0.65, 0.1, up), 0.5 * up, 0];
    const y = h + 0.36 + Math.max(0, 0.4 - h) * 0.5;
    s.arms = phonePair(0.02, 0, 0, 0, a).map((q): ArmSpec => ({ ...q, chest: false, world: true, at: [q.at![0], y + q.at![1] - 1.2, -Math.min(0.42, f)], pole: [0.4, -1, 0.2] })) as Spec['arms']; return s;
  } },
  restChat: { dur: 9, seat: true, flip: true, fn: (t, h, f) => {
    // Turned to the neighbour on the right.
    const g = ges(t, 0.15, 0.55), b = beats(t, [0.25, 0.33, 0.42]), s = sit(t, h, f, 0.22, 0.4, -0.4, -0.06, 0.16, 0.03, -0.02);
    s.look = [0.08 + 0.06 * b, mix1(-0.5, -0.95, ges(t, 0.08, 0.8)), -0.05];
    s.arms[0] = into(s.arms[0], open(-1, 0.05, 1.22, -0.36, b), g); return s;
  } },
  restListen: { dur: 9, seat: true, flip: true, fn: (t, h, f) => {
    const s = sit(t, h, f, 0.35, 0.4, -0.3, 0, 0.17);
    s.look = [0.1 + 0.08 * beats(t, [0.6, 0.66]), mix1(-0.9, -0.2, ges(t, 0.75, 0.9)), 0];
    s.arms = knees(h, f, 0.22 + Math.max(0, 0.4 - h) * 0.6); return s;
  } },
  restDrink: { dur: 10, seat: true, right: 'iced', fn: (t, h, f) => {
    const s = sit(t, h, f, 0.2, 0.4, 0.1, 0.05, 0.17, 0.04, 0); s.look = [0.05, glance(t, 0.5), 0]; return sip(s, t, 0.25, [0.14, 1.12, -0.32]);
  } },
  restEat: { dur: 9, seat: true, right: 'spoon', left: 'box', fn: (t, h, f) => {
    const s = sit(t, h, f, 0.25, 0.3, 0, 0, 0.16), y = h + 0.3 + Math.max(0, 0.4 - h) * 0.5, z = -0.3;
    const lift = Math.max(env(t, 0.15, 0.27, 0.33, 0.45), env(t, 0.6, 0.72, 0.78, 0.9));
    s.look = [mix1(0.5, 0.3, lift), 0.3 * ges(t, 0.46, 0.55), 0];
    s.arms[0] = { at: [-0.06, y - 0.04, z], pole: [0.4, -1, 0.3], world: true, aim: [[-0.6, 0, -0.8], [0, 1, 0], 0.9], curl: 0.5 };
    const tip = mix3([0.0, y + 0.06, z], add(onTrunk(s, B.head, [0, 1.54, -0.11]), [0.01, -0.01, -0.03]), lift);
    s.arms[1] = { at: tip, tool: [-0.02, -0.2, -0.04], pole: [0.5, -1, 0.2], tw: -0.2, wr: -0.3, wf: 0.3, curl: 0.8 }; return s;
  } },
  restView: { dur: 10, seat: true, right: 'phoneWide', fn: (t, h, f) => {
    const e = 1 - env(t, 0.6, 0.7, 0.88, 0.98), s = sit(t, h, f, 0.12, 0.3, 0.1 * drift(t, 3), 0, 0.16);
    s.look = [mix1(0.5, 0, e), 0, 0]; s.arms = wide(e, 1.52, -0.36); return s;
  } },

  // ---- a guided tour
  guide: { dur: 10, right: 'flag', fn: (t) => {
    const s = stand(t, 0.5, 0.1, 0.13, 0.08), g = ges(t, 0.05, 0.6), p = ges(t, 0.7, 0.88), b = beats(t, [0.12, 0.2, 0.3, 0.45]);
    s.chest![1] += 0.25 * p; s.look = [0.02 + 0.04 * b, mix1(0.3 * drift(t, 4), 0.8, p), 0];
    s.arms = [talkArm(s, 0, [0.24, 1.22, -0.34], g, b), umbArm(0.24, 1.3, -0.2)]; return s;
  } },
  tourist: { dur: 10, right: 'phone', fn: (t) => {
    // Listens, then takes a picture past the guide.
    const e = env(t, 0.5, 0.6, 0.82, 0.92), s = stand(t, -0.6, 0, 0.12, 0.1);
    s.look = [0.04 + 0.08 * beats(t, [0.15, 0.22]), 0.3 * e, 0]; s.arms[1] = filmOne(e, [0.12, 1.5, -0.42]); return s;
  } },

  // ---- finding the way
  mapRead: { dur: 10, sync: true, right: 'map', fn: (t) => {
    const s = stand(t, 0.4, -0.2, 0.13, 0.06), up = ges(t, 0.55, 0.78);
    s.neck = 0.14; s.chest![0] += 0.06; s.look = [mix1(0.55, 0.02, up), mix1(-0.15, 0.7, up), 0];
    s.arms = [0, 1].map((i) => ch(0.1 + (i ? 0.17 : -0.17), 1.18, -0.34, { pole: [0.4, -1, 0.4], aim: [[-0.4, 0.5, -0.8], [-0.6, 0.7, 0.3], 0.8], curl: 0.6 })) as Spec['arms']; return s;
  } },
  mapPoint: { dur: 10, sync: true, fn: (t) => {
    // Looks at the map held on the left, then points the way.
    const s = stand(t, -0.6, 0.3, 0.12, 0.08), up = ges(t, 0.52, 0.8);
    s.neck = 0.12; s.chest![2] += 0.05 * (1 - up); s.look = [mix1(0.55, 0, up), mix1(0.55, -0.3, up), 0];
    s.arms[1] = into(s.arms[1], ch(0.3, 1.42, -0.5, { pole: [0.4, -1, 0.2], curl: 0.6, soft: 0.5 }), up); return s;
  } },

  // ---- a snack on the go
  snack: { dur: 9, right: 'snack', fn: (t) => {
    const s = idle(t, 0, 0.8), e = Math.max(env(t, 0.15, 0.27, 0.33, 0.45), env(t, 0.62, 0.74, 0.8, 0.92));
    s.look = [mix1(0.35, 0.15, e), 0.3 * ges(t, 0.46, 0.55), 0];
    s.arms = [ch(...mix3([0.04, 1.22, -0.3], [0.0, 1.5, -0.17], e), { pole: [0.4, -1, 0.3], curl: 0.8, soft: 0.5 }), ch(0.08, 1.12, -0.3, { pole: [0.3, -1, 0.5], aim: [[-0.5, 0, -1], [0, 1, 0], 0.9], curl: 0.5 })]; return s;
  } },
} satisfies Record<string, Act>;
export type ActName = keyof typeof ACTS;

/** Arms laid over a walk, relative to the chest. */
export const CARRY = {
  cup: { side: 1, arm: (s: Spec) => cup(onTrunk(s, B.chest, [0.17, 1.16, -0.25])) },
  box: { side: 1, arm: (): ArmSpec => ch(0.12, 1.08, -0.3, { pole: [0.3, -1, 0.5], aim: [[-0.5, 0, -1], [0, 1, 0], 0.9], curl: 0.4 }) },
  call: { side: 1, arm: (): ArmSpec => ear },
  bag: { side: 0, arm: (): ArmSpec => bagArm() },
  umb: { side: 1, arm: (): ArmSpec => umbArm() },
} satisfies Record<string, { side: 0 | 1; arm: (s: Spec) => ArmSpec }>;
export type CarryName = keyof typeof CARRY;

// ------------------------------------------------------------------ playback

/** Floats per frame: 19 bones of 8, then the tuck of each hand. */
const FR = NB * 8 + 2;
export interface Baked { act: Act; n: number; data: Float32Array }

function mirror(p: Pose): Pose {
  const o = new Pose();
  o.tuck = [p.tuck[1], p.tuck[0]];
  const src = (b: number) => (b < 5 ? b : b < 8 ? b + 3 : b < 11 ? b - 3 : b < 15 ? b + 4 : b - 4);
  for (let b = 0; b < NB; b++) { const k = src(b), q = p.q[k]!, v = p.p[k]!; o.q[b] = [q[0], -q[1], -q[2], q[3]]; o.p[b] = [-v[0], v[1], v[2]]; }
  return o;
}

const cache = new Map<string, Baked>();
const seeds = new Map<string, number>(Object.keys(ACTS).map((k, i) => [k, 40 + i * 1.37]));

export function bake(name: ActName, flip = false, h = 0.4, f = 0.42): Baked { return bakeAct(name, ACTS[name], flip, h, f); }

/** Bakes an act kept outside `ACTS`. `steps` sets how finely seat height and reach are rounded, per metre. */
export function bakeAct(name: string, act: Act, flip = false, h = 0.4, f = 0.42, steps = 10): Baked {
  if (!seeds.has(name)) seeds.set(name, 40 + seeds.size * 1.37);
  flip = flip && !!act.flip;
  h = act.seat ? Math.round(Math.min(0.6, Math.max(0.15, h)) * steps) / steps : 0; f = act.seat ? Math.round(Math.min(0.55, Math.max(0.3, f)) * steps) / steps : 0;
  const key = `${name}${flip ? 'M' : ''}${h}/${f}`;
  let b = cache.get(key);
  if (b) return b;
  const n = Math.round(act.dur * 4), data = new Float32Array(n * FR);
  const was = { ...ctx };
  ctx.dur = act.dur; ctx.seed = seeds.get(name)!; ctx.seat = h || 0.45;
  for (let i = 0; i < n; i++) {
    let p = build(act.fn(i / n, h, f));
    if (flip) p = mirror(p);
    for (let k = 0; k < NB; k++) {
      const o = i * FR + k * 8; let q = p.q[k]!;
      if (i && q[0] * data[o - FR]! + q[1] * data[o - FR + 1]! + q[2] * data[o - FR + 2]! + q[3] * data[o - FR + 3]! < 0) q = [-q[0], -q[1], -q[2], -q[3]];
      const t = sub(p.p[k]!, qrot(q, BIND[k]!));
      data.set(q, o); data[o + 4] = t[0]; data[o + 5] = t[1]; data[o + 6] = t[2];
    }
    data[i * FR + NB * 8] = p.tuck[0]; data[i * FR + NB * 8 + 1] = p.tuck[1];
  }
  Object.assign(ctx, was);
  cache.set(key, (b = { act, n, data }));
  return b;
}

const BINDF = new Float64Array(BIND.flat());

/** Blends bone k of `src` into `out` by w, keeping the joint in place. */
export function blendBone(out: Float32Array, k: number, src: ArrayLike<number>, o: number, w: number) {
  const d = k * 8;
  if (w >= 0.999) { for (let j = 0; j < 7; j++) out[d + j] = src[o + j]!; return; }
  mixBone(out, d, k, out, d, src, o, w);
}

function mixBone(out: Float32Array, d: number, k: number, P: Float32Array, p: number, Q: ArrayLike<number>, o: number, w: number) {
  const x = BINDF[k * 3]!, y = BINDF[k * 3 + 1]!, z = BINDF[k * 3 + 2]!;
  const ax = P[p]!, ay = P[p + 1]!, az = P[p + 2]!, aw = P[p + 3]!;
  let bx = Q[o]!, by = Q[o + 1]!, bz = Q[o + 2]!, bw = Q[o + 3]!;
  let cx = 2 * (ay * z - az * y), cy = 2 * (az * x - ax * z), cz = 2 * (ax * y - ay * x);
  const jx = x + aw * cx + ay * cz - az * cy + P[p + 4]!, jy = y + aw * cy + az * cx - ax * cz + P[p + 5]!, jz = z + aw * cz + ax * cy - ay * cx + P[p + 6]!;
  cx = 2 * (by * z - bz * y); cy = 2 * (bz * x - bx * z); cz = 2 * (bx * y - by * x);
  const kx = x + bw * cx + by * cz - bz * cy + Q[o + 4]!, ky = y + bw * cy + bz * cx - bx * cz + Q[o + 5]!, kz = z + bw * cz + bx * cy - by * cx + Q[o + 6]!;
  if (ax * bx + ay * by + az * bz + aw * bw < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; }
  let qx = ax + (bx - ax) * w, qy = ay + (by - ay) * w, qz = az + (bz - az) * w, qw = aw + (bw - aw) * w;
  const l = Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw) || 1;
  qx /= l; qy /= l; qz /= l; qw /= l;
  cx = 2 * (qy * z - qz * y); cy = 2 * (qz * x - qx * z); cz = 2 * (qx * y - qy * x);
  out[d] = qx; out[d + 1] = qy; out[d + 2] = qz; out[d + 3] = qw;
  out[d + 4] = jx + (kx - jx) * w - (x + qw * cx + qy * cz - qz * cy);
  out[d + 5] = jy + (ky - jy) * w - (y + qw * cy + qz * cx - qx * cz);
  out[d + 6] = jz + (kz - jz) * w - (z + qw * cz + qx * cy - qy * cx);
}
const tmp = new Float64Array(8);

/** Writes the pose at `time` seconds. Returns the tuck of both hands in `tuck`. */
export function sample(b: Baked, time: number, out: Float32Array, tuck: number[]) {
  let u = (time / b.act.dur) % 1; if (u < 0) u += 1;
  const x = u * b.n, i = Math.min(b.n - 1, Math.floor(x)), w = x - i, o0 = i * FR, o1 = ((i + 1) % b.n) * FR, D = b.data;
  if (w >= 0.999) for (let k = 0; k < NB * 8; k += 8) for (let j = 0; j < 7; j++) out[k + j] = D[o1 + k + j]!;
  else for (let k = 0; k < NB; k++) mixBone(out, k * 8, k, D, o0 + k * 8, D, o1 + k * 8, w);
  tuck[0] = D[o0 + NB * 8]!; tuck[1] = D[o0 + NB * 8 + 1]!;
}

const carried = new Map<CarryName, Float32Array>();
/** Lays a carrying arm over the pose, following the chest. */
export function carry(name: CarryName, P: Float32Array, w = 1) {
  const c = CARRY[name], a0 = c.side ? B.armR : B.armL;
  let O = carried.get(name);
  if (!O) {
    const s: Spec = { root: BIND[0]!, pelvis: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], arms: [hang(), hang()], feet: [{ x: -0.1, f: 0 }, { x: 0.1, f: 0 }] };
    s.arms[c.side] = c.arm(s);
    const p = build(s); O = new Float32Array(24);
    for (let j = 0; j < 3; j++) { const q = p.q[a0 + j]!; O.set(q, j * 8); O.set(sub(p.p[a0 + j]!, qrot(q, BIND[a0 + j]!)), j * 8 + 4); }
    carried.set(name, O);
  }
  const cq: Q4 = [P[16]!, P[17]!, P[18]!, P[19]!];
  for (let j = 0; j < 3; j++) {
    const o = j * 8, t = qrot(cq, [O[o + 4]!, O[o + 5]!, O[o + 6]!]);
    tmp.set(qmul(cq, [O[o]!, O[o + 1]!, O[o + 2]!, O[o + 3]!]));
    tmp[4] = t[0] + P[20]!; tmp[5] = t[1] + P[21]!; tmp[6] = t[2] + P[22]!;
    blendBone(P, a0 + j, tmp, 0, w);
  }
}

const at = (P: Float32Array, b: number, v: V3): V3 => { const o = b * 8; return add(qrot([P[o]!, P[o + 1]!, P[o + 2]!, P[o + 3]!], v), [P[o + 4]!, P[o + 5]!, P[o + 6]!]); };
const put = (P: Float32Array, b: number, q: Q4, p: V3) => { P.set(q, b * 8); P.set(p, b * 8 + 4); };
const grip = (P: Float32Array, side: number, x = 0.026, y = 0.085): V3 => { const b = side ? B.handR : B.handL, w = BIND[b]!; return at(P, b, [w[0] + (side ? -x : x), w[1] - y, w[2]]); };

/** Places what the hands hold. Bone 19 carries a parasol, 20 what the left hand holds, 21 a phone. */
export function hold(P: Float32Array, right: Held | undefined, left: Held | undefined, tilt = 0.1) {
  if (right === 'parasol') put(P, 19, qmul(qz(tilt), qx(-0.04)), grip(P, 1, 0.026, 0.097));
  else if (right === 'phone' || right === 'phoneWide') {
    const r = grip(P, 1, 0.03, 0.08), face = at(P, B.head, [0, 1.6, 0]);
    const c = right === 'phoneWide' ? mix3(r, grip(P, 0, 0.03, 0.08), 0.5) : r;
    const z = norm(sub(face, c)), x = norm([z[2], 0, -z[0]]), y = cross(z, x);
    let q = qbasis(x, y, z);
    if (right === 'phoneWide') { q = qmul(q, qz(Math.PI / 2)); put(P, 21, q, sub(c, qrot(q, [0, 0.04, 0]))); }
    else put(P, 21, q, add(add(c, mul(z, 0.02)), mul(y, -0.03)));
  } else if (right === 'box' || right === 'snack') put(P, 21, [0, 0, 0, 1], add(grip(P, 1, 0.03), [0, 0.01, 0]));
  else if (right === 'flag') put(P, 21, qz(-0.06), grip(P, 1, 0.026, 0.097));
  else if (right === 'map') put(P, 21, qx(-0.9), add(mix3(grip(P, 1, 0.03, 0.08), grip(P, 0, 0.03, 0.08), 0.5), [0, 0.04, -0.03]));
  if (left === 'box') put(P, 20, [0, 0, 0, 1], add(grip(P, 0, 0.03), [0.02, 0.01, 0]));
  else if (left) put(P, 20, qz(-0.08), grip(P, 0, 0.026, 0.097));
}
