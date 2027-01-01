/** What people do inside malls, museums, temples and conservatories, authored on the crowd's rig. Node-safe. */
import { behind, ch, ctx, gripStrap, hang, idleBase, into, onHip, onThigh, phonePair, pocket, sec, wristHold, type Stance } from '../../../world/crowds/people/motion/body';
import { breath, build, bump, drift, env, keys, mix1, onTrunk, reachY, S, TAU, type A3, type ArmSpec, type FootSpec, type Spec } from '../../../world/crowds/people/motion/core';
import { filmArms, filmOne } from '../../../world/crowds/people/motion/fans';
import { add, B, B_BAG, B_PHONE, B_UMBRELLA, BIND, child, cross, eul, limbQ, mix3, mul, NB, norm, Pose, qbasis, qmul, qrot, qx, qy, qz, SHIN, sub, THIGH, type Q4, type V3 } from '../../../world/crowds/people/rig';
import { ACTS as DAY, bake as bakeDay, blendBone, hold as holdDay, type Act, type ActName as DayAct, type Baked } from '../pedfit/acts';
import type { Held } from '../pedfit/props';
import type { CARRY2, MORE } from '../indoor2/acts';
import { gripOf, hangs, type Thing } from './props';

export interface IndoorAct {
  dur: number;
  /** Held in the right hand or in both, and carried in the left. */
  right?: Thing; left?: Thing;
  sync?: boolean; seat?: boolean; flip?: boolean;
  /** Kneels on a cushion: shins lie flat behind the knees. */
  kneel?: boolean;
  /** Holds `right` upright instead of facing the holder. */
  upright?: boolean;
  /** Frames baked per second. */
  fps?: number;
  fn: (t: number, h: number, f: number) => Spec;
}
export interface Played extends Baked { right?: Thing; left?: Thing; kneel?: boolean; upright?: boolean; name: string }

type Pair = [ArmSpec, ArmSpec];
const pair = (f: (sx: number, i: number) => ArmSpec): Pair => [f(-1, 0), f(1, 1)];
const held = (t: number, K: [number, number][], s = 0.9) => keys(t, K, sec(s));
const beats = (t: number, at: number[]) => at.reduce((m, a, i) => m + (0.7 + 0.3 * ((i * 0.618) % 1)) * bump(t, a, a + sec(0.4)), 0);
const ges = (t: number, a: number, c: number, r = 0.7) => env(t, a, a + sec(r), c, c + sec(r * 1.2));
const glance = (t: number, a = 0.5) => held(t, [[0.05, a * 0.8], [0.3, -a * 0.3], [0.55, -a], [0.8, a * 0.2]], 1.0);
const air = (t: number) => breath(t, Math.max(1, Math.round(ctx.dur / 4)), ctx.seed) - 0.4;

/** A settled stance: weight `w` on the right (+) or left (-) leg. */
function stand(t: number, w: number, turn = 0, wide = 0.12, lead = 0.06): Spec {
  const br = air(t), d = drift(t, ctx.seed + 3, 2), sh = w + 0.12 * d;
  const feet: [FootSpec, FootSpec] = [
    { x: -wide, f: w > 0 ? lead : -0.02, yaw: 0.2 + (w > 0 ? 0.1 : 0), pole: [-0.15, 0.05, -1] },
    { x: wide, f: w > 0 ? -0.02 : lead, yaw: -0.2 - (w > 0 ? 0 : 0.1), pole: [0.15, 0.05, -1] },
  ];
  const pelvis: A3 = [0.02, turn * 0.6 + 0.08 * sh, 0.1 * sh], r: V3 = [0.06 * sh, 0, 0.01 * drift(t, ctx.seed + 8)], q = eul(...pelvis);
  r[1] = Math.min(0.95, reachY(r, q, feet[0], 0, 0.998), reachY(r, q, feet[1], 1, 0.998)) - 0.002;
  const lift: V3 = [0, 0.007 * br, 0.003 * br];
  return {
    root: r, pelvis, spine: [0.02 * br, turn * 0.2, -0.12 * sh], chest: [0.02 - 0.04 * br, turn * 0.2, -0.06 * sh], look: [0.02, 0, 0.03 * sh], neck: 0.02,
    arms: [{ ...hang(0.04 + 0.04 * d, 0.26, 0.09), sh: lift }, { ...hang(0.06 - 0.04 * d, 0.3, 0.09, 0.5), sh: lift }], feet,
  };
}
const idle = (t: number, st: Stance, w = 0.8) => idleBase(t, w, st);
/** Bends the trunk forward by `a`, shared over the joints. */
function bend(s: Spec, a: number) { s.pelvis![0] += a * 0.45; s.spine![0] += a * 0.3; s.chest![0] += a * 0.25; return s; }

const hip = (sx: number): ArmSpec => ({ ...onHip(sx), at: [sx * 0.2, 0.97, -0.02], pole: [0.9, -0.3, 0.5] });
const folded = (): Pair => [
  ch(0.1, 1.17, -0.2, { pole: [0.5, -1, 0.2], aim: [[-1, 0.15, 0.4], [0, 0, 1], 0.8], curl: 0.6, soft: 0.5 }),
  ch(-0.1, 1.21, -0.23, { pole: [0.5, -1, 0.2], aim: [[-1, 0.1, 0.4], [0, 0, 1], 0.8], curl: 0.6, soft: 0.5 }),
];
const open = (sx: number, x: number, y: number, z: number, b = 0): ArmSpec =>
  ch(sx * (x + 0.03 * b), y - 0.05 * b, z - 0.03 * b, { pole: [0.3, -0.8, 0.8], aim: [[-0.3, 0.3 - 0.25 * b, -1], [-0.7, 0.7, 0], 1], curl: 0.35 });
const bagArm = (sw = 0): ArmSpec => ({ sw, ab: 0.24, el: 0.1, tw: 0.05, hang: 0.9, wf: 0, curl: 1 });
const strap = (sx: number) => gripStrap(sx * 0.11, 1.22, -0.15);
const ear: ArmSpec = { at: [0.115, 1.55, -0.04], bone: B.head, pole: [0.6, -1, -0.2], aim: [[0, 0.8, 0.6], [-1, 0, 0], 0.9], curl: 0.7, soft: 0.5 };
/** Chin resting on the right hand, its elbow propped on the left forearm. */
const ponder = (): Pair => [
  ch(0.06, 1.13, -0.22, { pole: [0.4, -1, 0.3], aim: [[-1, 0.1, 0.2], [0, 1, 0.2], 0.8], curl: 0.5, soft: 0.5 }),
  { at: [0.03, 1.47, -0.13], bone: B.head, pole: [0.1, -1, 0.1], aim: [[-0.3, 1, 0.1], [-0.6, 0, 0.8], 0.8], curl: 0.8, soft: 0.5 },
];
/** Palms together before the chest. */
const palms = (y = 1.27, z = -0.22): Pair => pair((sx) => ch(sx * 0.02, y + 0.02, z, { pole: [0.7, -1, 0.3], aim: [[0, 1, -0.3], [-1, 0, 0], 1], curl: 0, soft: 0.5 }));
/** Both hands at the edges of something held open. */
const holding = (w: number, y = 1.17, z = -0.3, x = 0.02): Pair => pair((sx) => ch(x + sx * w, y, z, { pole: [0.3, -1, 0.5], aim: [[-0.4, 0.5, -0.8], [-0.6, 0.7, 0.4], 0.8], curl: 0.6, soft: 0.4 }));
const inWorld = (a: Pair, y: number, z: number, from = 1.17): Pair => a.map((q): ArmSpec => ({ ...q, chest: false, world: true, at: [q.at![0], y + q.at![1] - from, z], pole: [0.4, -1, 0.2] })) as Pair;
/** Pointing with a bent elbow. */
const pointAt = (x: number, y: number, z: number): ArmSpec => ch(x, y, z, { pole: [0.4, -1, 0.3], aim: [[0.1, 0.1, -1], [-0.8, -0.5, 0], 0.8], curl: 0.6, soft: 0.5 });
const wide = (e: number, y = 1.5, z = -0.38): Pair => {
  const lo = phonePair(0.02);
  return pair((sx, i) => {
    const l = lo[i]!;
    return ch(...mix3(l.at!, [0.02 + sx * 0.1, y, z], e), { pole: mix3(l.pole!, [0.7, -1, 0.2], e), aim: [mix3(l.aim![0], [-0.6, 0.6, -0.5], e), mix3(l.aim![1], [-0.8, 0, 0.5], e), 0.8], curl: 0.7, soft: 0.5 });
  });
};
const camera = (e: number, y = 1.56): Pair => pair((sx) => ch(sx * 0.08, mix1(1.16, y, e), mix1(-0.27, -0.2, e), { pole: [0.3, -1, 0.15], aim: [[-0.4, 0.6, -0.7], [-1, 0.2, 0.2], 0.8], curl: 0.8, soft: 0.5 }));

/** Seated trunk. */
function sit(t: number, h: number, f: number, lean: number, round: number, twist = 0, roll = 0, spread = 0.14, dl = 0, dr = 0): Spec {
  const br = air(t) * 0.02, d = drift(t, ctx.seed + 2, 2) * 0.03;
  const foot = (sx: number, o: number): FootSpec => ({ x: sx * spread, f: Math.max(0.28, f + o), yaw: -sx * (0.08 + spread), pole: [sx * spread * 2, 1, -0.6] });
  return {
    abs: true, root: [-roll * 0.1, h + 0.125, 0],
    pelvis: [lean * 0.6 - 0.12 - round * 0.6, twist * 0.25, roll * 0.3],
    spine: [lean - round * 0.2 + br, twist * 0.65, roll * 0.7 + d], chest: [lean + 0.08 + round * 0.6 - br, twist, roll],
    look: [0.08, 0, 0], neck: 0.1 + round * 0.4,
    arms: [onThigh(-1, 0.24, 0.04), onThigh(1, 0.26, 0.04)], feet: [foot(-1, dl), foot(1, dr)],
  };
}
/** Kneeling. `back` 0 kneels upright, 1 sits back on the heels. The knees stay where they are. */
function kneel(t: number, back: number, lean: number, round = 0.1, twist = 0, roll = 0): Spec {
  const br = air(t) * 0.02, a = 0.15 + back * 0.95;
  const foot: FootSpec = { x: 0, f: 0 };
  return {
    abs: true, root: [0, 0.12 + THIGH * Math.cos(a), -0.12 + THIGH * Math.sin(a)],
    pelvis: [lean * 0.7 - round * 0.4, twist * 0.2, roll * 0.3], spine: [lean + br, twist * 0.6, roll * 0.7], chest: [lean + round * 0.5 - br, twist, roll],
    look: [0.25, 0, 0], neck: 0.06 + round * 0.3, arms: palms(), feet: [foot, foot],
  };
}
/** Hands resting one in the other in the lap. */
const lap = (y = 1.0, z = -0.17): Pair => pair((sx, i) => ch(sx * 0.04, y + i * 0.015, z, { pole: [0.5, -1, 0.4], aim: [[-1, 0, -0.3], [0, 1, 0.2], 0.9], curl: 0.4, soft: 0.5 }));
/** Three unhurried bows. */
const bows = (t: number, at: number, n = 3, len = 2.6) => { let m = 0; for (let i = 0; i < n; i++) { const a = at + sec(len) * i; m = Math.max(m, env(t, a, a + sec(len * 0.4), a + sec(len * 0.5), a + sec(len * 0.95))); } return m; };
/** Top of the prayer bench and its near edge, from the middle of the cushion. */
const DESK = 0.44, EDGE = 0.5;

export const INDOOR = {
  // ---- temple
  kneelPray: { dur: 14, kneel: true, fn: (t) => {
    const b = bows(t, 0.3), s = kneel(t, 0.35 - 0.2 * b, 0.06 + 0.4 * b, 0.12);
    s.look = [0.25 + 0.5 * b, 0, 0]; s.arms = palms(1.27 + 0.08 * b, -0.22); return s;
  } },
  kneelStill: { dur: 12, kneel: true, fn: (t) => {
    const s = kneel(t, 0.85, 0.04 + 0.02 * drift(t, 3), 0.15); s.look = [0.35 + 0.05 * drift(t, 5), 0.05 * drift(t, 7), 0]; s.arms = lap(1.02, -0.2); return s;
  } },
  kneelChant: { dur: 12, kneel: true, right: 'sutra', fn: (t) => {
    const up = ges(t, 0.7, 0.85, 1.2), s = kneel(t, 0.7, 0.12, 0.25, 0.03 * drift(t, 2));
    s.look = [mix1(0.55 + 0.03 * S(TAU * 8 * t), 0.0, up), 0, 0]; s.arms = holding(0.09, 1.14, -0.3); return s;
  } },
  kneelRead: { dur: 12, kneel: true, fn: (t) => {
    // Leans over the book on the bench and turns a page.
    const turn = bump(t, 0.55, 0.7), s = kneel(t, 0.5, 0.45, 0.3);
    s.look = [0.75, 0.08 * drift(t, 4, 2), 0];
    s.arms = pair((sx, i) => ({ at: [sx * (0.13 - (i ? 0.12 * turn : 0)), DESK + 0.01 + (i ? 0.08 * turn : 0), -(EDGE + 0.08)], pole: [0.4, -1, 0.3], world: true, aim: [[-0.3, -0.25, -1], [-0.2, -1, 0], 0.9], curl: 0.3 }));
    return s;
  } },
  kneelBow: { dur: 12, kneel: true, fn: (t) => {
    const b = bows(t, 0.25, 2, 3.6), s = kneel(t, 0.6 - 0.3 * b, 0.06 + 0.75 * b, 0.15);
    s.look = [0.3 + 0.75 * b, 0, 0]; s.arms = palms(1.25 + 0.2 * b, -0.22); return s;
  } },
  kneelLook: { dur: 12, kneel: true, flip: true, fn: (t) => {
    const a = held(t, [[0.1, 0], [0.5, 0.5], [0.75, 0.1]], 1.4), s = kneel(t, 0.75, 0.02, 0.3, a * 0.3, 0.04);
    s.look = [-0.15, a, 0.04];
    s.arms = pair((sx, i) => ({ ...onThigh(sx, 0.22 + 0.03 * i, 0.02), aim: [[-0.4, -0.4, -1], [-0.2, -1, 0.3], 0.7] })); return s;
  } },
  prayBow: { dur: 12, fn: (t) => {
    const b = bows(t, 0.25), s = bend(stand(t, 0.05, 0, 0.1, 0), 0.03 + 0.5 * b);
    s.look = [0.2 + 0.6 * b, 0, 0]; s.arms = palms(1.27 + 0.1 * b); return s;
  } },
  prayStill: { dur: 12, fn: (t) => {
    const b = bows(t, 0.6, 1, 3.5), s = bend(stand(t, -0.2, 0, 0.1, 0.02), 0.03 + 0.2 * b);
    s.look = [0.3 + 0.3 * b, 0, 0]; s.arms = palms(1.25, -0.21); return s;
  } },
  offer: { dur: 12, right: 'flowers', upright: true, fn: (t) => {
    const b = bows(t, 0.4, 1, 3.5), s = bend(stand(t, 0.1, 0, 0.1, 0), 0.04 + 0.3 * b);
    s.look = [0.2 + 0.4 * b, 0, 0]; s.arms = pair((sx, i) => ch(sx * 0.03, 1.15 + i * 0.05, -0.27, { pole: [0.5, -1, 0.3], aim: [[-0.5, 0.2, -0.8], [-1, 0, 0.2], 0.8], curl: 0.8 })); return s;
  } },
  revere: { dur: 12, flip: true, fn: (t) => {
    const s = stand(t, 0.5, 0.1, 0.11, 0.06); s.look = [held(t, [[0.1, -0.3], [0.5, -0.1], [0.8, -0.4]], 1.5), glance(t, 0.3), 0]; s.arms = wristHold(0.95); return s;
  } },

  // ---- museum
  study: { dur: 12, flip: true, fn: (t) => {
    const s = stand(t, 0.7, 0.1, 0.12, 0.08); s.look = [held(t, [[0.1, -0.05], [0.45, 0.08], [0.75, -0.1]], 1.4), held(t, [[0.1, 0.15], [0.45, -0.12], [0.75, 0.05]], 1.4), 0.1];
    s.arms = ponder(); return s;
  } },
  studyFold: { dur: 12, flip: true, fn: (t) => {
    const s = stand(t, -0.8, -0.15, 0.13, 0.1); s.chest![0] -= 0.04; s.look = [-0.06, held(t, [[0.2, -0.2], [0.6, 0.2]], 1.5), -0.08]; s.arms = folded(); return s;
  } },
  studyBack: { dur: 12, flip: true, fn: (t) => {
    // Hands behind the back, leaning in for a closer look.
    const e = ges(t, 0.3, 0.65, 1.4), s = bend(stand(t, 0.4, 0, 0.13, 0.08), 0.06 + 0.22 * e);
    s.look = [0.0 + 0.15 * e, glance(t, 0.2), 0]; s.arms = behind(); return s;
  } },
  label: { dur: 11, flip: true, fn: (t) => {
    const e = 1 - env(t, 0.6, 0.72, 0.85, 0.97), s = bend(stand(t, 0.5, -0.2, 0.12, 0.1), 0.04 + 0.16 * e);
    s.look = [mix1(-0.05, 0.35, e), mix1(0.25, -0.2, e), 0]; s.arms = [pocket(-1), hang(0.15 * e, 0.3)]; return s;
  } },
  audio: { dur: 12, right: 'phone', fn: (t) => {
    // Listens to an audio guide held to the ear.
    const s = stand(t, -0.6, 0.1, 0.12, 0.08); s.look = [-0.05, glance(t, 0.25), -0.06];
    s.arms = [folded()[0], ear]; return s;
  } },
  explain: { dur: 10, flip: true, fn: (t) => {
    // Points out a detail to the friend on the left.
    const e = ges(t, 0.1, 0.6), back = ges(t, 0.4, 0.75), s = stand(t, 0.5, 0.1, 0.12, 0.08);
    s.chest![1] += 0.15 * back; s.look = [0, mix1(-0.1, 0.8, back), 0];
    s.arms[1] = into(s.arms[1], pointAt(0.2, 1.34 + 0.03 * drift(t, 4, 2), -0.42), e); return s;
  } },
  attend: { dur: 10, flip: true, fn: (t) => {
    const back = ges(t, 0.5, 0.75), s = stand(t, -0.6, 0.1, 0.11, 0.08);
    s.look = [0.08 * beats(t, [0.6, 0.66]), mix1(0.2, 0.75, back), 0.05]; s.arms = folded(); return s;
  } },
  map: { dur: 11, right: 'leaflet', fn: (t) => {
    const up = ges(t, 0.5, 0.75, 0.9), s = stand(t, 0.5, 0, 0.12, 0.06);
    s.neck = 0.12; s.look = [mix1(0.6, -0.05, up), 0.6 * up, 0]; s.arms = holding(0.16, 1.16 - 0.05 * up, -0.32); return s;
  } },
  lookUp: { dur: 12, flip: true, fn: (t) => {
    const s = stand(t, 0.5, 0, 0.13, 0.08); s.spine![0] -= 0.05; s.chest![0] -= 0.08; s.neck = -0.1;
    s.look = [-0.6 + 0.1 * drift(t, 3), glance(t, 0.5), 0]; s.arms = [hip(-1), s.arms[1]]; return s;
  } },
  lookUp2: { dur: 12, flip: true, fn: (t) => {
    const s = stand(t, -0.5, 0.1, 0.12, 0.1); s.chest![0] -= 0.08; s.neck = -0.08; s.look = [-0.5, glance(t + 0.4, 0.5), 0.05]; s.arms = behind(); return s;
  } },
  read: { dur: 12, right: 'book', fn: (t) => {
    const up = ges(t, 0.75, 0.88, 1), s = stand(t, 0.6, 0.1, 0.11, 0.08);
    s.neck = 0.14; s.look = [mix1(0.6, 0.0, up), 0.4 * up, 0]; s.arms = holding(0.13, 1.18, -0.3); return s;
  } },
  shelf: { dur: 11, flip: true, fn: (t) => {
    const e = ges(t, 0.3, 0.6, 1), s = stand(t, 0.4, 0, 0.12, 0.08);
    s.look = [mix1(0.0, -0.25, e), mix1(glance(t, 0.4), -0.1, e), 0.15 * (1 - e)];
    s.arms[1] = into(s.arms[1], ch(0.15, 1.62, -0.45, { pole: [0.5, -1, 0.2], aim: [[0, 0.5, -1], [-1, 0, 0], 0.8], curl: 0.5, soft: 0.5 }), e); return s;
  } },
  guard: { dur: 12, flip: true, fn: (t) => {
    const s = stand(t, 0.3, 0, 0.15, 0.02); s.look = [0.02, glance(t, 0.8), 0]; s.arms = wristHold(0.93); return s;
  } },
  guard2: { dur: 12, flip: true, fn: (t) => {
    const s = stand(t, -0.3, 0, 0.16, 0.02); s.look = [0.02, glance(t + 0.5, 0.8), 0]; s.arms = behind(); return s;
  } },
  desk: { dur: 10, right: 'tablet', fn: (t) => {
    const up = ges(t, 0.4, 0.75), s = stand(t, 0.3, 0, 0.12, 0.05);
    s.look = [mix1(0.55, 0.02 + 0.06 * beats(t, [0.55, 0.62]), up), 0, 0]; s.arms = holding(0.12, 1.15, -0.3); return s;
  } },
  welcome: { dur: 10, flip: true, fn: (t) => {
    // Shows a visitor the way.
    const e = ges(t, 0.2, 0.6), s = stand(t, 0.4, 0, 0.13, 0.05);
    s.look = [0.05 + 0.06 * beats(t, [0.75, 0.82]), -0.5 * e, 0]; s.arms[1] = into(s.arms[1], open(1, 0.45, 1.2, -0.3), e); return s;
  } },
  sitStudy: { dur: 12, seat: true, flip: true, fn: (t, h, f) => {
    const s = sit(t, h, f, 0.12, 0.25, 0.1, 0, 0.14, 0.03, -0.03); s.look = [-0.05, glance(t, 0.35), 0.06]; return s;
  } },
  sitSketch: { dur: 10, seat: true, right: 'sketch', fn: (t, h, f) => {
    const up = ges(t, 0.55, 0.75), s = sit(t, h, f, 0.25, 0.3, 0, 0, 0.14), k = S(TAU * 14 * t) * (1 - up);
    s.look = [mix1(0.65, -0.05, up), 0, 0];
    const a = inWorld(holding(0.13), h + 0.3, -0.28);
    a[1] = { ...a[1], at: [0.06 + 0.03 * k, h + 0.36, -0.28], aim: [[-0.6, -0.5, -0.6], [-0.5, -0.8, 0], 0.8] }; s.arms = a; return s;
  } },
  sitRead: { dur: 12, seat: true, fn: (t, h, f) => {
    // Reads at a library desk, forearms on its top.
    const turn = bump(t, 0.5, 0.65), s = sit(t, h, f, 0.16, 0.22, 0, 0, 0.13);
    s.look = [0.5, 0.06 * drift(t, 4, 2), 0];
    s.arms = pair((sx, i) => ({ at: [sx * (0.14 - (i ? 0.1 * turn : 0)), 0.8 + (i ? 0.08 * turn : 0), -0.47], pole: [0.5, -1, 0.2], world: true, aim: [[-0.4, 0, -1], [-0.2, -1, 0], 0.8], curl: 0.4 }));
    return s;
  } },
  sitBook: { dur: 12, seat: true, right: 'book', fn: (t, h, f) => {
    const s = sit(t, h, f, 0.15, 0.35, 0, 0, 0.13, 0.04, 0); s.look = [0.6, 0, 0]; s.arms = inWorld(holding(0.13), h + 0.38, -0.3); return s;
  } },

  // ---- mall
  window: { dur: 11, flip: true, fn: (t) => {
    const s = idle(t, 1, 0.8); s.look = [held(t, [[0.1, 0.0], [0.4, 0.25], [0.7, -0.1]]), glance(t, 0.35), 0.06]; s.arms = [hip(-1), pocket(1)]; return s;
  } },
  windowBag: { dur: 11, left: 'shopper', fn: (t) => {
    const s = idle(t, 3, 0.7); s.chest![2] -= 0.04; s.look = [held(t, [[0.1, 0.15], [0.5, -0.05]]), glance(t, 0.35), 0]; s.arms = [bagArm(), pocket(1)]; return s;
  } },
  windowPoint: { dur: 10, left: 'shopperS', fn: (t) => {
    const e = ges(t, 0.15, 0.6), back = ges(t, 0.45, 0.75), s = stand(t, 0.5, 0.1, 0.12, 0.08);
    s.look = [0.15, mix1(-0.1, 0.8, back), 0]; s.arms = [bagArm(), into(s.arms[1], pointAt(0.2, 1.3, -0.5), e)]; return s;
  } },
  inspect: { dur: 10, right: 'goods', fn: (t) => {
    // Turns a purchase over in both hands.
    const k = held(t, [[0.1, -1], [0.45, 1], [0.75, 0]], 1), up = ges(t, 0.8, 0.9), s = bend(stand(t, 0.5, 0, 0.12, 0.08), 0.08);
    s.look = [mix1(0.5, 0.1, up), 0.4 * up, 0.08 * k];
    s.arms = pair((sx) => ch(sx * 0.1, 1.15 + sx * 0.03 * k, -0.32 + sx * 0.03 * k, { pole: [0.4, -1, 0.4], aim: [[-0.2, 0.3, -1], [-1, 0.2, 0], 0.8], curl: 0.6 })); return s;
  } },
  counter: { dur: 11, flip: true, fn: (t) => {
    // Bends over a display counter.
    const e = ges(t, 0.3, 0.6, 1), s = bend(stand(t, 0.3, 0, 0.13, 0.1), 0.3);
    s.look = [0.6, glance(t, 0.3), 0]; s.arms = [behind()[0], into(hang(0.2, 0.3), ch(0.12, 1.0, -0.42, { pole: [0.4, -1, 0.4], aim: [[-0.2, -0.4, -1], [-0.3, -1, 0], 0.8], curl: 0.5 }), e)]; return s;
  } },
  rack: { dur: 10, flip: true, fn: (t) => {
    // Slides hangers along a rail.
    const k = S(TAU * 3 * t) * ges(t, 0.1, 0.75), s = stand(t, 0.5, -0.1, 0.12, 0.08);
    s.look = [0.15, -0.1 + 0.1 * k, 0]; s.arms[1] = into(s.arms[1], ch(0.18 + 0.08 * k, 1.35, -0.45, { pole: [0.5, -1, 0.2], aim: [[0, 0.2, -1], [-1, 0, 0], 0.8], curl: 0.7, soft: 0.5 }), ges(t, 0.05, 0.8)); return s;
  } },
  bagChat: { dur: 9, left: 'shopper', fn: (t) => {
    const s = idle(t, 3, 0.8), g = ges(t, 0.1, 0.55), b = beats(t, [0.2, 0.3, 0.4]);
    s.chest![2] -= 0.04; s.look = [0.05 + 0.05 * b, 0.1 * drift(t, 8), 0.04]; s.arms = [bagArm(), into(s.arms[1], open(1, 0.2, 1.14, -0.32, b), g)]; return s;
  } },
  bagListen: { dur: 9, left: 'shopper', right: 'shopperS', fn: (t) => {
    const s = idle(t, 1, 0.6); s.look = [0.06 + 0.1 * beats(t, [0.15, 0.2, 0.6]), 0.15 * drift(t, 9), 0.06]; s.arms = [bagArm(), bagArm(0.05)]; return s;
  } },
  bagPhone: { dur: 9, right: 'phone', left: 'shopper', fn: (t) => {
    const s = idle(t, 1, 0.7), up = ges(t, 0.6, 0.75);
    s.chest![0] = 0.09; s.neck = 0.15; s.look = [mix1(0.6, 0.08, up), 0.4 * up, 0];
    s.arms = [bagArm(), ch(0.08, 1.2, -0.3, { pole: [0.3, -1, 0.5], aim: [[-0.4, 0.4, -0.8], [-0.5, 0.8, 0.3], 0.8], curl: 0.6 })]; return s;
  } },
  bagCall: { dur: 10, right: 'phone', left: 'shopperS', fn: (t) => {
    const s = idle(t, 2, 0.8); s.look = [0.15, 0.3 * drift(t, 11), -0.1]; s.arms = [bagArm(), ear]; return s;
  } },
  rail: { dur: 12, flip: true, fn: (t) => {
    // Forearms on a balustrade half a metre ahead, looking down.
    const s = bend(stand(t, 0.3, 0, 0.14, 0.05), 0.3); s.root = [s.root[0], s.root[1] - 0.01, s.root[2] + 0.03];
    s.look = [0.35, glance(t, 0.5), 0];
    s.arms = pair((sx) => ({ at: [sx * 0.12, 1.1, -0.55], pole: [0.8, -0.8, 0.2], world: true, aim: [[-0.6, 0, -0.8], [-0.3, -1, 0], 0.8], curl: 0.5 })); return s;
  } },
  rail2: { dur: 12, flip: true, fn: (t) => {
    const s = bend(stand(t, -0.5, 0.2, 0.13, 0.1), 0.15); s.look = [0.3, glance(t, 0.6), 0];
    s.arms[1] = { at: [0.2, 1.1, -0.55], pole: [0.5, -1, 0.4], world: true, aim: [[0, -0.1, -1], [0, -1, 0], 0.8], curl: 0.6 }; s.arms[0] = pocket(-1); return s;
  } },
  ride: { dur: 10, flip: true, fn: (t) => {
    const s = stand(t, 0.3, 0, 0.12, 0.06); s.look = [0.05, glance(t, 0.6), 0];
    s.arms[1] = { at: [0.36, 1.0, -0.25], pole: [0.4, -1, 0.5], world: true, aim: [[0, -0.1, -1], [0, -1, 0], 0.8], curl: 0.7 }; return s;
  } },
  rideBag: { dur: 10, left: 'shopper', right: 'phone', fn: (t) => {
    const s = stand(t, -0.3, 0, 0.12, 0.06), up = ges(t, 0.6, 0.8); s.neck = 0.12; s.look = [mix1(0.55, 0.05, up), 0.4 * up, 0];
    s.arms = [bagArm(), ch(0.08, 1.2, -0.3, { pole: [0.3, -1, 0.5], aim: [[-0.4, 0.4, -0.8], [-0.5, 0.8, 0.3], 0.8], curl: 0.6 })]; return s;
  } },
  rideLook: { dur: 10, flip: true, fn: (t) => {
    const a = held(t, [[0.1, 0.9], [0.6, 0.3]], 1.5), s = stand(t, 0.4, a * 0.3, 0.12, 0.06); s.look = [0.1, a, 0]; s.arms = [strap(-1), s.arms[1]]; return s;
  } },

  // ---- conservatory
  bloom: { dur: 10, right: 'phone', fn: (t) => {
    // Bends to photograph flowers.
    const e = 1 - env(t, 0.8, 0.87, 0.91, 0.99), s = bend(stand(t, 0.4, 0.1, 0.14, 0.14), 0.1 + 0.3 * e);
    s.look = [0.65, 0, 0]; s.arms = filmArms(e, 1.36, -0.44); return s;
  } },
  bloomSide: { dur: 11, right: 'phoneWide', fn: (t) => {
    // Leans in from the side with the phone held across.
    const e = 1 - env(t, 0.82, 0.89, 0.92, 0.99), s = bend(stand(t, -0.9, -0.3, 0.16, 0.16), 0.12 + 0.2 * e);
    s.chest![2] += 0.08; s.look = [mix1(0.55, 0.3, e), -0.15, -0.12 * e]; s.arms = wide(e, 1.36, -0.42); return s;
  } },
  film: { dur: 12, right: 'phone', fn: (t) => {
    // Films slowly across the planting.
    const a = held(t, [[0.05, 0.45], [0.5, -0.4]], 4), s = stand(t, 0.8, a * 0.5, 0.14, 0.12);
    s.look = [0.02, a, 0]; s.arms = [pocket(-1), { ...filmOne(1, [0.12, 1.44, -0.36]), pole: [0.3, -1, 0.25] }]; return s;
  } },
  check: { dur: 11, right: 'phone', fn: (t) => {
    // Looks over the photographs just taken, elbows tucked in.
    const up = ges(t, 0.55, 0.8, 1), s = stand(t, -0.7, 0.1, 0.12, 0.1);
    s.chest![0] += 0.06 * (1 - up); s.neck = 0.12 * (1 - up); s.look = [mix1(0.55, 0.05, up), 0.35 * up, 0];
    s.arms = phonePair(0.02, 1.2 - 0.04 * up, -0.28, 0.5 * S(TAU * 5 * t)); return s;
  } },
  glanceShot: { dur: 11, right: 'phone', fn: (t) => {
    // Takes a quick photograph with the elbows close to the body.
    const e = 1 - env(t, 0.75, 0.83, 0.9, 0.98), s = stand(t, 0.6, 0.05, 0.12, 0.1);
    s.look = [mix1(0.55, 0.15, e), 0, 0]; s.arms = filmArms(e, 1.42, -0.3); return s;
  } },
  admire2: { dur: 12, flip: true, fn: (t) => {
    // Looks the planting over with the hands held low.
    const s = bend(stand(t, 0.7, -0.15, 0.12, 0.1), 0.08); s.look = [held(t, [[0.1, 0.35], [0.45, -0.1], [0.75, 0.2]], 1.5), glance(t, 0.4), 0.06];
    s.arms = wristHold(0.94); return s;
  } },
  peer: { dur: 11, flip: true, fn: (t) => {
    // Stoops with hands on the thighs for a close look.
    const e = 0.75 + 0.25 * ges(t, 0.2, 0.7, 1.5), s = bend(stand(t, 0.3, 0.1, 0.15, 0.1), 0.55 * e);
    s.root = [s.root[0], s.root[1] - 0.03, s.root[2] + 0.08];
    s.look = [0.8, glance(t, 0.25), 0.08]; s.arms = [onThigh(-1, 0.26, -0.02), onThigh(1, 0.28, -0.02)]; return s;
  } },
  smell: { dur: 11, flip: true, fn: (t) => {
    // Leans toward a bloom, one hand near it.
    const e = 0.6 + 0.4 * ges(t, 0.15, 0.65, 1.4), s = bend(stand(t, 0.7, 0.15, 0.13, 0.14), 0.38 * e);
    s.look = [0.7, -0.1, 0.12];
    s.arms = [onThigh(-1, 0.2, -0.03), into(s.arms[1], ch(0.1, 1.22, -0.4, { pole: [0.4, -1, 0.3], aim: [[-0.2, 0.1, -1], [-0.4, 0.9, 0], 0.8], curl: 0.5, soft: 0.5 }), e)]; return s;
  } },
  show: { dur: 10, flip: true, fn: (t) => {
    // Points out a flower to the friend on the left.
    const e = 0.55 + 0.45 * ges(t, 0.05, 0.7), back = ges(t, 0.5, 0.8), s = bend(stand(t, 0.8, 0.25, 0.14, 0.16), 0.25);
    s.chest![1] += 0.15 * back; s.look = [mix1(0.5, 0.1, back), mix1(-0.1, 0.75, back), 0];
    s.arms = [hip(-1), into(s.arms[1], ch(0.16, 1.24, -0.42, { pole: [0.4, -1, 0.3], aim: [[0, -0.3, -1], [-0.8, -0.5, 0], 0.8], curl: 0.6, soft: 0.5 }), e)]; return s;
  } },
  heed: { dur: 10, flip: true, fn: (t) => {
    // Leans in to see what the friend on the left shows.
    const back = ges(t, 0.55, 0.8), s = bend(stand(t, -0.8, 0.35, 0.13, 0.14), 0.3 - 0.15 * back);
    s.look = [mix1(0.6, 0.1, back) + 0.06 * beats(t, [0.3, 0.36]), mix1(0.3, 0.75, back), 0.06]; s.arms = [pocket(-1), wristHold(0.98)[1]]; return s;
  } },
  wander: { dur: 12, flip: true, fn: (t) => {
    // Takes in the planting, weight on one leg.
    const s = idle(t, 1, 1); s.chest![0] -= 0.04; s.look = [held(t, [[0.1, 0.15], [0.5, -0.3], [0.8, 0.05]], 1.5), glance(t, 0.5), 0.08];
    s.arms = [hip(-1), pocket(1)]; return s;
  } },
  wander2: { dur: 12, flip: true, fn: (t) => {
    const s = idle(t, 3, 1); s.look = [held(t, [[0.1, 0.3], [0.55, -0.15]], 1.5), glance(t + 0.3, 0.45), -0.08]; s.arms = folded(); return s;
  } },
  crouch: { dur: 10, right: 'phoneWide', fn: (t) => {
    const e = 1 - env(t, 0.82, 0.89, 0.92, 0.99);
    const s: Spec = { root: [0, 0.56, 0.1], pelvis: [0.3, 0, 0], spine: [0.12 + 0.02 * air(t), 0, 0], chest: [0.1, 0, 0], look: [mix1(0.6, 0.2, e), 0.1 * drift(t, 3), 0], neck: 0.05,
      arms: wide(e, 1.42, -0.4), feet: [{ x: -0.14, f: 0.14, yaw: 0.25, pole: [-0.25, 0.4, -1] }, { x: 0.14, f: -0.12, yaw: -0.2, pitch: -0.7, pole: [0.2, 0, -1] }] };
    return s;
  } },
  snap: { dur: 10, right: 'camera', fn: (t) => {
    const e = 1 - env(t, 0.8, 0.87, 0.91, 0.99), s = stand(t, 0.7, 0.1, 0.17, 0.14), a = held(t, [[0.05, 0.2], [0.4, -0.2]], 1.5) * e;
    s.chest![1] += a * 0.6; s.look = [mix1(0.55, 0, e), a, 0]; s.arms = camera(e); return s;
  } },
  admire: { dur: 11, flip: true, fn: (t) => {
    const e = ges(t, 0.2, 0.6, 1.2), s = bend(stand(t, 0.8, 0.2, 0.13, 0.12), 0.15 + 0.2 * e);
    s.look = [0.45 + 0.25 * e, glance(t, 0.4), 0.05]; s.arms = behind(); return s;
  } },
  canopy: { dur: 11, flip: true, fn: (t) => {
    const s = stand(t, 0.9, 0.25, 0.14, 0.14); s.chest![0] -= 0.07; s.neck = -0.08; s.look = [-0.5, glance(t, 0.6), 0]; s.arms = [strap(-1), strap(1)]; return s;
  } },
  selfie: { dur: 9, right: 'phone', fn: (t) => {
    const e = 1 - env(t, 0.8, 0.87, 0.91, 0.99), s = stand(t, -0.9, 0.2, 0.11, 0.12);
    s.look = [mix1(0.55, -0.1, e), -0.35 * e, 0.1 * e]; s.arms[1] = { ...filmOne(e, [0.34, 1.6, -0.44]), pole: [0.7, -0.8, 0.1] }; return s;
  } },
} satisfies Record<string, IndoorAct>;

export type ActName = keyof typeof INDOOR | keyof typeof MORE | DayAct;

/** Arms laid over a walk, relative to the chest. */
const CARRY = {
  bagL: { side: 0, arm: (): ArmSpec => bagArm() },
  bagR: { side: 1, arm: (): ArmSpec => bagArm() },
  strapL: { side: 0, arm: (): ArmSpec => strap(-1) },
  strapR: { side: 1, arm: (): ArmSpec => strap(1) },
  call: { side: 1, arm: (): ArmSpec => ear },
  cup: { side: 1, arm: (s: Spec): ArmSpec => ({ at: onTrunk(s, B.chest, [0.17, 1.16, -0.25]), tool: [-0.045, -0.05, -0.06], pole: [0.35, -1, 0.3], tw: 0, wr: 0, curl: 0.9, soft: 0.3 }) },
  phone: { side: 1, arm: (): ArmSpec => ch(0.08, 1.2, -0.3, { pole: [0.3, -1, 0.5], aim: [[-0.4, 0.4, -0.8], [-0.5, 0.8, 0.3], 0.8], curl: 0.6 }) },
  // Both arms together.
  backL: { side: 0, arm: (): ArmSpec => ch(-0.06, 0.92, 0.15, { pole: [0.0, -1, 0.6], aim: [[-1, -0.4, 0], [0, 0, -1], 0.8], curl: 0.6, soft: 0.5 }) },
  backR: { side: 1, arm: (): ArmSpec => ch(0.06, 0.935, 0.17, { pole: [0.0, -1, 0.6], aim: [[-1, -0.4, 0], [0, 0, -1], 0.8], curl: 0.6, soft: 0.5 }) },
  frontL: { side: 0, arm: (): ArmSpec => wristHold(0.95)[0] },
  frontR: { side: 1, arm: (): ArmSpec => wristHold(0.95)[1] },
  filmL: { side: 0, arm: (): ArmSpec => holding(0.1, 1.36, -0.36)[0] },
  filmR: { side: 1, arm: (): ArmSpec => holding(0.1, 1.36, -0.36)[1] },
  parcelL: { side: 0, arm: (): ArmSpec => ch(-0.15, 1.06, -0.3, { pole: [0.3, -1, 0.6], aim: [[-0.2, 0.2, -1], [-1, 0.3, 0], 0.8], curl: 0.5, soft: 0.4 }) },
  parcelR: { side: 1, arm: (): ArmSpec => ch(0.15, 1.06, -0.3, { pole: [0.3, -1, 0.6], aim: [[-0.2, 0.2, -1], [-1, 0.3, 0], 0.8], curl: 0.5, soft: 0.4 }) },
  holdL: { side: 0, arm: (): ArmSpec => holding(0.12, 1.15, -0.28)[0] },
  holdR: { side: 1, arm: (): ArmSpec => holding(0.12, 1.15, -0.28)[1] },
} satisfies Record<string, { side: 0 | 1; arm: (s: Spec) => ArmSpec }>;
export type CarryName = keyof typeof CARRY | keyof typeof CARRY2;

/** Stances and grips shared with the acts of the second set. */
export const POSES = { stand, bend, folded, hip, open, bagArm, palms, holding, kneel, ges, beats, glance, pair };

// ------------------------------------------------------------------ baking

const FR = NB * 8 + 2;
function mirror(p: Pose): Pose {
  const o = new Pose();
  o.tuck = [p.tuck[1], p.tuck[0]];
  const src = (b: number) => (b < 5 ? b : b < 8 ? b + 3 : b < 11 ? b - 3 : b < 15 ? b + 4 : b - 4);
  for (let b = 0; b < NB; b++) { const k = src(b), q = p.q[k]!, v = p.p[k]!; o.q[b] = [q[0], -q[1], -q[2], q[3]]; o.p[b] = [-v[0], v[1], v[2]]; }
  return o;
}
/** Lays the shins flat behind knees that stay planted. */
function kneelLegs(p: Pose) {
  for (let side = 0; side < 2; side++) {
    const i = side ? B.thighR : B.thighL, sx = side ? 1 : -1, h = p.p[i]!;
    const kd = norm(sub([h[0] + sx * 0.04, 0.07, -0.12], h)), k = add(h, mul(kd, THIGH));
    const sd = norm([-sx * 0.12, 0.02, 1]), hinge: V3 = [1, 0, 0];
    p.q[i] = limbQ(kd, hinge); p.p[i + 1] = k; p.q[i + 1] = limbQ(sd, hinge); p.p[i + 2] = add(k, mul(sd, SHIN));
    p.q[i + 2] = qx(-2.75); p.p[i + 3] = child(p, i + 3); p.q[i + 3] = qx(-2.9);
  }
}

const cache = new Map<string, Played>();
const seeds = new Map<string, number>(Object.keys(INDOOR).map((k, i) => [k, 300 + i * 1.61]));
const ALL: Record<string, IndoorAct> = { ...INDOOR };
const ARMS: Record<string, { side: 0 | 1; arm: (s: Spec) => ArmSpec }> = { ...CARRY };
/** Adds the acts and carrying arms of the second set. */
export function extend(acts: Record<string, IndoorAct>, arms: Record<string, { side: 0 | 1; arm: (s: Spec) => ArmSpec }>) {
  Object.assign(ALL, acts); Object.assign(ARMS, arms);
  Object.keys(acts).forEach((k, i) => seeds.set(k, 700 + i * 1.37));
}
export const isIndoor = (n: ActName): n is keyof typeof INDOOR | keyof typeof MORE => n in ALL;
export const seatedAct = (n: ActName) => !!(isIndoor(n) ? ALL[n]!.seat : (DAY[n] as Act).seat);

export function bake(name: ActName, flip = false, h = 0.45, f = 0.42): Played {
  const own = isIndoor(name), act: IndoorAct = own ? ALL[name]! : (DAY[name] as unknown as IndoorAct);
  flip = flip && !!act.flip;
  h = act.seat ? Math.round(Math.min(0.6, Math.max(0.3, h)) * 20) / 20 : 0; f = act.seat ? f : 0;
  const key = `${name}${flip ? 'M' : ''}${h}`;
  let b = cache.get(key);
  if (b) return b;
  if (!own) {
    const d = bakeDay(name, flip, h || 0.4, f || 0.42);
    cache.set(key, (b = { ...d, right: d.act.right as Thing, left: d.act.left as Thing, name }));
    return b;
  }
  const n = Math.round(act.dur * (act.fps ?? 5)), data = new Float32Array(n * FR), was = { ...ctx };
  ctx.dur = act.dur; ctx.seed = seeds.get(name)!; ctx.seat = h || 0.45;
  for (let i = 0; i < n; i++) {
    let p = build(act.fn(i / n, h, f));
    if (act.kneel) kneelLegs(p);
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
  cache.set(key, (b = { act: act as unknown as Act, n, data, right: act.right, left: act.left, kneel: act.kneel, upright: act.upright, name }));
  return b;
}

const carried = new Map<CarryName, Float32Array>(), tmp = new Float64Array(8);
/** Lays a carrying arm over the pose, following the chest. */
export function carry(name: CarryName, P: Float32Array, w = 1) {
  const c = ARMS[name]!, a0 = c.side ? B.armR : B.armL;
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

/** Turns the head of a solved pose. */
export function turnHead(P: Float32Array, yaw: number, pitch: number) {
  const c = at(P, B.neck, BIND[B.neck]!);
  for (const [b, k] of [[B.neck, 0.45], [B.head, 1]] as const) {
    const q = qmul(qy(yaw * k), qx(-pitch * k)), o = b * 8;
    P.set(qmul(q, [P[o]!, P[o + 1]!, P[o + 2]!, P[o + 3]!]), o);
    P.set(add(qrot(q, sub([P[o + 4]!, P[o + 5]!, P[o + 6]!], c)), c), o + 4);
  }
}

/** Places what the hands hold. `sway` swings a carried bag. */
export function hold(P: Float32Array, right: Thing | undefined, left: Thing | undefined, upright = false, sway = 0) {
  if (left) put(P, B_BAG, qmul(qx(sway), qz(-0.06)), grip(P, 0, 0.026, 0.097));
  if (!right || right === 'cup' || right === 'iced') return;
  if (hangs(right)) { put(P, B_UMBRELLA, qmul(qx(-sway), qz(0.06)), grip(P, 1, 0.026, 0.097)); return; }
  if (right === 'phone' || right === 'phoneWide') { holdDay(P, right as Held, undefined); return; }
  const how = gripOf(right);
  if (how === 'tool') return;
  if (how === 'palm') { put(P, B_PHONE, [0, 0, 0, 1], add(grip(P, 1, 0.03), [0, 0.01, 0])); return; }
  if (how === 'both') { put(P, B_PHONE, [0, 0, 0, 1], add(mix3(grip(P, 1), grip(P, 0), 0.5), [0, 0.015, -0.02])); return; }
  const r = grip(P, 1, 0.03, 0.08), l = grip(P, 0, 0.03, 0.08), c = mix3(r, l, 0.5);
  if (right === 'parcel') { put(P, B_PHONE, [0, 0, 0, 1], add(c, [0, -0.01, 0])); return; }
  if (upright) { put(P, B_PHONE, [0, 0, 0, 1], add(c, [0, 0.04, -0.02])); return; }
  const face = at(P, B.head, [0, 1.62, -0.05]);
  let z = norm(sub(face, c));
  // A camera points where its holder looks.
  if (right === 'camera') z = norm([z[0], z[1] * 0.6, z[2]]);
  const x = norm([z[2], 0, -z[0]]), y = cross(z, x);
  put(P, B_PHONE, qbasis(x, y, z), add(c, mul(z, 0.02)));
}
