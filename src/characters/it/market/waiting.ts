/** Relaxed stances for people waiting in queues, carried over from the hawker halls. Each holds an uneven, occupied pose
 * for most of its loop, so a still frame catches weight on one leg, a turned trunk or busy hands. */
import { ch, gaze, hang, into, onHip, phonePair, PROP, sec, type ClipDef } from '../../../world/crowds/people/motion/body';
import { breath, bump, drift, env, keys, mix1, reachY, S, TAU, type A3, type ArmSpec, type FootSpec, type Spec } from '../../../world/crowds/people/motion/core';
import { B, eul, mix3, type V3 } from '../../../world/crowds/people/rig';

export const ges = (t: number, a: number, c: number, up = 0.7, down = 0.8) => env(t, a, a + sec(up), c, c + sec(down));
export const beats = (t: number, at: number[]) => at.reduce((m, a, i) => m + (0.65 + 0.35 * ((i * 0.618) % 1)) * bump(t, a, a + sec(0.4)), 0);

export interface Stance {
  /** Leg carrying the weight: 1 right, -1 left. */
  on: 1 | -1;
  /** Where the free foot rests: out from the middle, forward, and how far its heel lifts. */
  out?: number; fwd?: number; heel?: number;
  /** Absolute chest pitch, yaw and extra roll. */
  lean?: number; yaw?: number; roll?: number;
  /** How far the hips sit over the loaded leg. */
  hip?: number;
  /** Head forward. */
  neck?: number;
  /** Sideways shift of the hips. */
  shift?: number;
}

/** Weight on one leg, the other knee soft, hips and shoulders tilted against each other. Trunk angles are absolute. */
export function lounge(t: number, o: Stance, seed: number): Spec {
  const { on, heel = 0.12, yaw = 0, neck = 0.08 } = o;
  const out = Math.min(0.18, (o.out ?? 0.16) * 0.95), fwd = (o.fwd ?? 0.13) * 0.95, hip = Math.min(1.2, o.hip ?? 1);
  // Kept short of theatrical: most people waiting lean only a little.
  const lean = (o.lean ?? 0.06) * 0.85, roll = (o.roll ?? 0) * 0.8, shift = (o.shift ?? 0) * 0.8;
  const sway = drift(t, seed, 1), br = breath(t, 2, seed) - 0.4;
  const k = 0.9 * hip * (0.85 + 0.15 * keys(t, [[0.1, 1], [0.6, -0.6]], sec(1.4)));
  const loaded: FootSpec = { x: on * 0.07, f: -0.03, yaw: -on * 0.12 };
  const free: FootSpec = { x: -on * out, f: fwd, yaw: on * 0.25, pitch: -heel * 0.7, pole: [on * (fwd < 0 ? 0.1 : -0.05), 0.05, -1] };
  const feet: [FootSpec, FootSpec] = on > 0 ? [free, loaded] : [loaded, free];
  const pel: A3 = [lean * 0.35 - 0.03, yaw * 0.45 + on * 0.1, on * 0.13 * k];
  const r: V3 = [on * 0.075 * k + 0.012 * sway + shift, 0, 0.02 + Math.max(0, lean) * 0.22];
  const q = eul(...pel);
  r[1] = Math.min(0.95, reachY(r, q, feet[0], 0, 0.998), reachY(r, q, feet[1], 1, 0.998)) - 0.002;
  const tilt = -on * 0.07 * k + roll;
  const d1 = drift(t, seed + 3, 2), d2 = drift(t, seed + 7, 2);
  return {
    root: r, abs: true, pelvis: pel,
    spine: [lean * 0.75, yaw * 0.75 + on * 0.04, on * 0.02 * k + roll * 0.6],
    chest: [lean + 0.06 - 0.03 * br, yaw, tilt],
    neck, look: [0.06 + 0.05 * d1, yaw + 0.3 * gaze(t, 1, 3, seed), tilt * 0.6],
    arms: [{ ...hang(0.04 + 0.05 * d1, 0.32 + 0.08 * d2, 0.1), hang: 0.8 }, { ...hang(0.08 + 0.05 * d2, 0.38 + 0.08 * d1, 0.1, 0.5), hang: 0.8 }],
    feet,
  };
}

/** Sets one arm by side. */
const arm = (s: Spec, sx: number, a: ArmSpec) => { s.arms[sx > 0 ? 1 : 0] = a; };
const armOf = (s: Spec, sx: number) => s.arms[sx > 0 ? 1 : 0];

// Hand placements, `sx` being the side of the arm.
export const hipHand = (sx: number): ArmSpec => ({ ...onHip(sx), at: [sx * 0.185, 0.97, -0.01], pole: [0.7, -0.4, 0.8] });
/** Forearm across the belly. */
export const across = (sx: number, y = 1.08, z = -0.2): ArmSpec => ch(-sx * 0.1, y, z, { pole: [0.4, -1, 0.2], aim: [[-1, 0.05, 0.15], [0, -0.3, 1], 0.8], curl: 0.5, soft: 0.3 });
/** Hand holding the opposite upper arm. */
export const hug = (sx: number): ArmSpec => ch(-sx * 0.08, 1.1, -0.19, { pole: [0.3, -1, 0], aim: [[-1, 0.2, 0.4], [0, 0, 1], 0.8], curl: 0.6, soft: 0.3 });
export const folded = (): [ArmSpec, ArmSpec] => [
  ch(0.12, 1.14, -0.22, { pole: [0.5, -1, 0.1], aim: [[-1, 0.15, 0.1], [0, -0.2, 1], 0.8], curl: 0.5, soft: 0.3 }),
  ch(-0.12, 1.18, -0.25, { pole: [0.5, -1, 0.1], aim: [[-1, 0.2, 0.1], [0, -0.3, 1], 0.8], curl: 0.5, soft: 0.3 }),
];
export const chin = (sx: number): ArmSpec => ({ at: [sx * 0.03, 1.5, -0.13], bone: B.head, pole: [0.1, -1, -0.3], aim: [[-0.3, 1, 0.2], [-0.2, 0, 1], 0.9], curl: 0.7 });
/** Hand on the back of the hip. */
export const backHand = (sx: number): ArmSpec => ({ at: [sx * 0.15, 0.99, 0.11], bone: B.spine, pole: [0.8, -0.5, 0.6], aim: [[-0.6, -0.6, 0.3], [-0.6, 0, -0.8], 0.6], curl: 0.5, soft: 0.5 });
/** Thumb hooked at the front pocket. */
export const pocketHand = (sx: number): ArmSpec => ({ at: [sx * 0.16, 0.9, -0.1], bone: B.pelvis, pole: [0.5, -0.6, 0.8], aim: [[-0.4, -0.9, -0.1], [-0.6, 0, 0.8], 0.7], curl: 0.6, soft: 0.4 });
/** Hands loosely together in front of the waist. */
export const clasp = (sx: number): ArmSpec => ch(sx * 0.04, 0.98 + sx * 0.01, -0.2, { pole: [0.4, -0.6, 0.8], aim: [[-0.8, -0.5, -0.2], [-0.3, 0, 1], 0.7], curl: 0.6, soft: 0.3 });
export const gesture = (sx: number, x: number, y: number, z: number, b = 0): ArmSpec => ch(sx * (x + 0.03 * b), y - 0.05 * b, z - 0.03 * b, { pole: [0.3, -0.8, 0.8], aim: [[-0.3, 0.3 - 0.25 * b, -1], [-0.7, 0.7, 0], 1], curl: 0.35 });
/** Phone in the right hand alone. */
export const phoneOne = (x = 0.08, y = 1.18, z = -0.3, tap = 0): ArmSpec => ch(x, y + 0.01 * tap, z, { pole: [0.3, -1, 0.5], aim: [[-0.4, 0.4, -0.8], [-0.4, 0.8, 0.4], 0.8], curl: 0.6 });

function slouchPhone(on: 1 | -1, seed: number, dur: number, one: boolean): ClipDef {
  return { dur, frames: 60, prop: PROP.phone, fn: (t) => {
    const up = ges(t, 0.62, 0.8), a = beats(t, [0.1, 0.16, 0.3, 0.45, 0.92]);
    const s = lounge(t, { on, fwd: one ? 0.2 : 0.1, out: one ? 0.14 : 0.2, heel: one ? 0.05 : 0.25, lean: 0.1 - 0.05 * up, yaw: -on * 0.25, neck: 0.3 - 0.18 * up, hip: 1.2 }, seed);
    s.look = [mix1(0.62, 0.02, up), -on * 0.2 + on * 0.5 * up, -on * 0.05];
    if (one) { s.arms[1] = phoneOne(0.1, 1.2 - 0.08 * up, -0.3, a); s.arms[0] = across(-1, 1.07, -0.21); }
    else s.arms = phonePair(on * 0.04, 1.16 - 0.07 * up + 0.01 * drift(t, seed), -0.3, 0, a);
    return s;
  } };
}

/** Turned toward a companion on side `to` (1 right), talking through most of the loop. */
function chat(to: 1 | -1, seed: number, dur: number, listen: boolean): ClipDef {
  return { dur, frames: 64, fn: (t) => {
    const away = ges(t, 0.7, 0.86), g = ges(t, 0.08, 0.55), b = beats(t, [0.16, 0.24, 0.33, 0.45]), nod = beats(t, [0.2, 0.27, 0.42]);
    const yaw = -to * 0.55 * (1 - 0.7 * away);
    const s = lounge(t, { on: to, fwd: 0.12, out: 0.18, lean: listen ? 0.04 : 0.1, yaw, roll: -to * 0.03 * (1 - away), hip: 1.1 }, seed);
    s.look = [0.06 + (listen ? 0.1 * nod : 0.05 * b), -to * 1.05 * (1 - away) + to * 0.1 * away, -to * 0.08];
    if (listen) { s.arms = folded(); }
    else { arm(s, -to, into(armOf(s, -to), gesture(-to, 0.12, 1.12, -0.3, b), g)); arm(s, to, to > 0 ? pocketHand(to) : armOf(s, to)); }
    return s;
  } };
}

export const WAITING: Record<string, ClipDef> = {
  slouch: slouchPhone(1, 3, 10, false),
  slouch2: slouchPhone(-1, 8, 9, true),
  chatL: chat(-1, 5, 10, false),
  chatR: chat(1, 12, 11, true),
  chatR2: chat(1, 17, 9, false),
  chatL2: chat(-1, 21, 10, true),

  ponder: { dur: 10, frames: 60, fn: (t) => { // chin in hand, deciding from the board
    const e = 1 - ges(t, 0.72, 0.86, 0.8, 0.9), a = keys(t, [[0.05, 0.25], [0.35, -0.2], [0.55, 0.05]], sec(0.8));
    const s = lounge(t, { on: -1, out: 0.16, fwd: 0.16, lean: 0.0, yaw: a * 0.4, roll: 0.03 }, 4);
    s.look = [-0.2, a, 0.08];
    s.arms = [across(-1, 1.1, -0.22), into(s.arms[1], chin(1), e)];
    return s;
  } },
  akimbo: { dur: 10, frames: 60, fn: (t) => { // hand on hip, hip thrown out, scanning the board
    const a = keys(t, [[0.1, -0.35], [0.45, 0.3], [0.75, 0]], sec(0.8)), e = ges(t, 0.5, 0.7);
    const s = lounge(t, { on: 1, out: 0.22, fwd: 0.06, heel: 0.1, lean: -0.02, yaw: a * 0.4 + 0.15, hip: 1.3 }, 6);
    s.look = [-0.18 + 0.25 * e, a + 0.1, -0.06];
    s.arms = [into(s.arms[0], gesture(-1, 0.16, 1.08, -0.28), e * 0.8), hipHand(1)];
    return s;
  } },
  pockets: { dur: 11, frames: 60, fn: (t) => { // hands at the pockets, one foot forward
    const a = keys(t, [[0.15, 0.4], [0.6, -0.25]], sec(0.9));
    const s = lounge(t, { on: -1, out: 0.15, fwd: 0.2, heel: 0, lean: 0.02, yaw: a * 0.5 - 0.1, hip: 1.1 }, 9);
    s.look = [0.0, a, 0.05];
    s.arms = [pocketHand(-1), pocketHand(1)];
    return s;
  } },
  board: { dur: 10, frames: 60, fn: (t) => { // reads the board above the stall, one arm loose across the body
    const a = keys(t, [[0.1, 0.3], [0.4, -0.3], [0.7, 0.05]], sec(0.8)), e = ges(t, 0.6, 0.8);
    const s = lounge(t, { on: 1, out: 0.18, fwd: 0.1, heel: 0.15, lean: -0.02, yaw: a * 0.5 - 0.15, hip: 1.1 }, 45);
    s.look = [-0.22 + 0.3 * e, a, -0.04];
    s.arms = [{ ...s.arms[0], sw: 0.08, el: 0.5 }, pocketHand(1)];
    return s;
  } },
  crane: { dur: 10, frames: 60, fn: (t) => { // leans out sideways to see past the person ahead
    const e = 0.35 + 0.65 * ges(t, 0.1, 0.62, 0.9, 1);
    const s = lounge(t, { on: 1, out: 0.16, fwd: 0.06, heel: 0.1, lean: 0.1 * e, yaw: 0.15 * e, roll: -0.13 * e, shift: 0.04 * e, neck: 0.15 }, 11);
    s.look = [-0.05, -0.1 * e, -0.1 * e];
    s.arms = [pocketHand(-1), { ...s.arms[1], ab: 0.12 + 0.08 * e, el: 0.4 }];
    return s;
  } },
  crane2: { dur: 9, frames: 60, fn: (t) => { // up on the toes, peering over the queue
    const e = 0.3 + 0.7 * ges(t, 0.2, 0.7, 0.8, 0.9);
    const s = lounge(t, { on: -1, out: 0.13, fwd: 0.05, heel: 0.2 * e, lean: 0.12 * e, yaw: -0.2, roll: 0.1 * e, shift: -0.03 * e, neck: 0.18 }, 13);
    s.look = [0.02, 0.15, 0.08 * e];
    s.arms = [hug(-1), { ...s.arms[1], sw: 0.1, el: 0.5 }];
    return s;
  } },
  hugArm: { dur: 10, frames: 60, fn: (t) => { // holds the other arm, weight well over, glancing back
    const e = ges(t, 0.4, 0.65, 0.8, 0.9);
    const s = lounge(t, { on: 1, out: 0.14, fwd: 0.16, heel: 0.15, lean: 0.08, yaw: -0.25 + 0.6 * e, hip: 1.2 }, 15);
    s.look = [0.12 - 0.1 * e, -0.2 + 1.2 * e, -0.07];
    s.arms = [{ ...s.arms[0], sw: 0.12, el: 0.45 }, hug(1)];
    return s;
  } },
  foldLean: { dur: 11, frames: 60, fn: (t) => { // arms folded, rocked back on one leg
    const a = keys(t, [[0.2, 0.5], [0.55, -0.1], [0.8, -0.4]], sec(0.9));
    const s = lounge(t, { on: -1, out: 0.18, fwd: 0.24, heel: 0, lean: -0.06, yaw: a * 0.4, hip: 1.2 }, 23);
    s.look = [-0.04, a, 0.06];
    s.arms = folded();
    return s;
  } },
  foldLean2: { dur: 10, frames: 60, fn: (t) => { // arms folded low, shoulders rounded, watching the counter
    const e = ges(t, 0.45, 0.7, 0.8, 0.9);
    const s = lounge(t, { on: 1, out: 0.2, fwd: 0.08, heel: 0.2, lean: 0.14, yaw: -0.3 + 0.3 * e, neck: 0.2 }, 25);
    s.look = [0.25 - 0.3 * e, -0.2 + 0.3 * e, -0.05];
    s.arms = folded().map((f) => ({ ...f, at: [f.at![0], f.at![1] - 0.06, f.at![2]] as V3 })) as [ArmSpec, ArmSpec];
    return s;
  } },
  clasp: { dur: 10, frames: 60, fn: (t) => { // hands together in front, waiting patiently
    const a = keys(t, [[0.1, -0.5], [0.5, 0.2]], sec(0.8));
    const s = lounge(t, { on: 1, out: 0.18, fwd: 0.15, lean: 0.03, yaw: a * 0.5, hip: 1.2 }, 27);
    s.look = [-0.1, a, -0.05];
    s.arms = [clasp(-1), clasp(1)];
    return s;
  } },
  onCall: { dur: 10, frames: 60, prop: PROP.phone, fn: (t) => { // on a call, turned half away
    const nod = beats(t, [0.2, 0.26, 0.6]), e = ges(t, 0.35, 0.6);
    const s = lounge(t, { on: -1, out: 0.16, fwd: 0.15, heel: 0.15, lean: 0.1, yaw: 0.5 - 0.3 * e, neck: 0.15 }, 29);
    s.look = [0.25 + 0.08 * nod, 0.55 - 0.4 * e, -0.1];
    s.arms = [across(-1, 1.08, -0.2), { at: [0.1, 1.58, -0.03], bone: B.head, pole: [0.4, -1, -0.3], aim: [[0, 1, 0.4], [-1, 0, 0], 0.9], curl: 0.6 }];
    return s;
  } },
  smallBack: { dur: 11, frames: 60, fn: (t) => { // an older customer, hand on the small of the back
    const a = keys(t, [[0.2, 0.3], [0.65, -0.25]], sec(1));
    const s = lounge(t, { on: 1, out: 0.17, fwd: 0.08, heel: 0, lean: 0.16, yaw: a * 0.4, neck: 0.25, hip: 0.8 }, 31);
    s.look = [0.05, a, 0];
    s.arms = [backHand(-1), { ...s.arms[1], sw: 0.12, el: 0.45 }];
    return s;
  } },
  smallBack2: { dur: 10, frames: 60, fn: (t) => { // an older customer leaning in to watch the cooking
    const e = ges(t, 0.3, 0.7, 1, 1);
    const s = lounge(t, { on: -1, out: 0.18, fwd: 0.1, heel: 0, lean: 0.14 + 0.1 * e, yaw: -0.2, neck: 0.25, hip: 0.8 }, 33);
    s.look = [0.2 + 0.15 * e, -0.15, 0.04];
    s.arms = [across(-1, 1.02, -0.21), { ...s.arms[1], sw: 0.15, el: 0.5 }];
    return s;
  } },

  // At the counter.
  peer: { dur: 9, frames: 60, fn: (t) => { // bends to look into the display
    const e = 0.55 + 0.45 * ges(t, 0.1, 0.6, 0.9, 1), a = keys(t, [[0.15, 0.25], [0.45, -0.2]], sec(0.7));
    const s = lounge(t, { on: 1, out: 0.16, fwd: 0.08, heel: 0.1, lean: 0.3 * e, yaw: a * 0.5, neck: 0.2, hip: 0.9 }, 35);
    s.look = [0.4 * e, a, 0];
    s.arms = [across(-1, 1.06, -0.21), into(s.arms[1], ch(0.14, 1.08, -0.36, { pole: [0.4, -1, 0.3], curl: 0.6 }), ges(t, 0.3, 0.55))];
    return s;
  } },
  order2: { dur: 9, frames: 64, fn: (t) => { // leans in on one side and orders with an open hand
    const g = 0.4 + 0.6 * ges(t, 0.08, 0.7), b = beats(t, [0.18, 0.26, 0.36, 0.5, 0.6]);
    const s = lounge(t, { on: -1, out: 0.16, fwd: 0.12, heel: 0.1, lean: 0.2, yaw: 0.15, roll: 0.04, neck: 0.15 }, 37);
    s.look = [0.1 + 0.06 * b, 0.05, 0.05];
    s.arms = [pocketHand(-1), into(s.arms[1], gesture(1, 0.14, 1.14, -0.36, b), g)];
    return s;
  } },
  choose: { dur: 10, frames: 64, fn: (t) => { // reads the board overhead and points out a dish
    const e = ges(t, 0.25, 0.6, 0.7, 0.8), a = keys(t, [[0.05, 0.3], [0.7, -0.25]], sec(0.7));
    const s = lounge(t, { on: 1, out: 0.18, fwd: 0.12, lean: -0.03 + 0.08 * e, yaw: a * 0.4, hip: 1.1 }, 39);
    s.look = [-0.25 + 0.3 * e, a * (1 - e) - 0.1 * e, -0.04];
    const r = gesture(1, 0.16, 1.25, -0.4);
    s.arms = [across(-1, 1.06, -0.2), into(s.arms[1], { ...r, at: mix3([0.16, 1.1, -0.3], [0.16, 1.28, -0.42], e) }, 0.5 + 0.5 * e)];
    return s;
  } },

  // Between tables.
  seek: { dur: 10, frames: 60, fn: (t) => { // looking for a free table, turning the shoulders
    const a = keys(t, [[0.05, 0.7], [0.4, -0.6], [0.75, 0.1]], sec(0.9)), l = keys(t - sec(0.3), [[0.05, 0.7], [0.4, -0.6], [0.75, 0.1]], sec(1.2));
    const s = lounge(t, { on: -1, out: 0.16, fwd: 0.2, heel: 0.1, lean: 0.06, yaw: l * 0.6 }, 41);
    s.look = [0.12, a * 1.2, 0.04 * S(TAU * t)];
    s.arms = [pocketHand(-1), { ...s.arms[1], sw: 0.1, el: 0.6 }];
    return s;
  } },
  greet: { dur: 9, frames: 60, fn: (t) => { // bends toward someone seated to talk
    const g = ges(t, 0.1, 0.6), b = beats(t, [0.2, 0.28, 0.4, 0.5]), nod = beats(t, [0.75, 0.82]);
    const s = lounge(t, { on: 1, out: 0.16, fwd: 0.1, heel: 0.1, lean: 0.18, yaw: -0.1, neck: 0.12 }, 43);
    s.look = [0.4 + 0.08 * nod, -0.05, -0.05];
    s.arms = [pocketHand(-1), into(s.arms[1], gesture(1, 0.15, 1.08, -0.32, b), g)];
    return s;
  } },
  greet2: { dur: 10, frames: 60, fn: (t) => { // arms folded, listening to someone seated
    const nod = beats(t, [0.2, 0.27, 0.6, 0.67]), e = ges(t, 0.4, 0.52);
    const s = lounge(t, { on: -1, out: 0.17, fwd: 0.12, heel: 0.1, lean: 0.1, yaw: 0.15, neck: 0.1 }, 47);
    s.look = [0.38 - 0.3 * e + 0.08 * nod, 0.1 + 0.6 * e, 0.05];
    s.arms = folded();
    return s;
  } },
};
