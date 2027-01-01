/** What vendors, shoppers and customers do at street markets, authored on the crowd's rig. Node-safe. */
import { behind, ch, ctx, gaze, hang, into, phonePair, PROP, sec, wristHold } from '../../../world/crowds/people/motion/body';
import { build, bump, drift, env, keys, mix1, onTrunk, reachY, S, TAU, trunk, wrap, type A3, type ArmSpec, type Spec } from '../../../world/crowds/people/motion/core';
import { add, B, BIND, cross, eul, mix3, mul, NB, norm, Pose, qbasis, qmul, qrot, qx, qy, qz, sub, type Q4, type V3 } from '../../../world/crowds/people/rig';
import { blendBone, type Baked } from '../pedfit/acts';
import { across, backHand, beats, chin, clasp, folded, ges, gesture, hipHand, hug, lounge, phoneOne, pocketHand, WAITING, type Stance } from './waiting';

/** What the right hand does: a tool fixed in the fist, a phone, something looked over, or a bag. */
export type Right = 'phone' | 'fan' | 'skewers' | 'bite' | 'trinket' | 'iced' | 'bag' | 'offer';
/** What the left hand holds, or both hands together. */
export type Left = 'bag' | 'plate';

export interface MarketAct {
  dur: number; fn: (t: number) => Spec;
  right?: Right;
  /** Always carried. */
  left?: Left;
  /** The left arm is free to carry a bag. */
  free?: boolean;
  /** May be mirrored when nothing is held. */
  flip?: boolean;
  /** Frames baked per second. */
  fps?: number;
}

const DOWN: [V3, V3, number] = [[-0.4, -0.1, -1], [0, -1, 0], 0.8];
const held = (t: number, K: [number, number][], s = 0.8) => keys(t, K, sec(s));
const bagArm = (sw = 0.02, ab = 0.22): ArmSpec => ({ sw, ab, el: 0.12, tw: 0.05, hang: 0.9, wf: 0, curl: 1 });
const look = (s: Spec, p: number, y: number, e: number, r = 0) => { const l = s.look!; s.look = [mix1(l[0], p, e), mix1(l[1], y, e), mix1(l[2], r, e)]; };
const yawOf = (q: Q4) => { const f = qrot(q, [0, 0, -1]); return Math.atan2(-f[0], -f[2]); };

/** Standing at a counter. `lean`, `yaw` and `roll` are absolute chest angles. */
function bench(t: number, lean: number, yaw: number, shift = 0, roll = 0, flip = 1): Spec {
  const feet: Spec['feet'] = [{ x: -0.14, f: 0.08 * flip, yaw: 0.2 }, { x: 0.13, f: -0.07 * flip, yaw: -0.25 }];
  const pel: A3 = [lean * 0.6, yaw * 0.3, -shift * 1.2], r: V3 = [shift, 0, 0.02 + lean * 0.1], q = eul(...pel);
  r[1] = Math.min(reachY(r, q, feet[0], 0, 0.999), reachY(r, q, feet[1], 1, 0.999)) - 0.004;
  return {
    root: r, abs: true, pelvis: pel, spine: [lean * 0.85, yaw * 0.65, roll * 0.6], chest: [lean, yaw, roll],
    neck: 0.1, look: [0.55, yaw * 1.2, 0], arms: [hang(), hang()], feet,
  };
}
const rest = (sx: number, x = 0.22, f = 0.4, y = 1.02): ArmSpec => ({ at: [sx * x, y, -f], pole: [0.4, -1, 0.4], world: true, aim: DOWN, curl: 0.4 });
/** Right fist around a tool, `back` metres behind its working end `tip` along `dir`. */
const tool = (back: number, tip: V3, dir: V3, o: Partial<ArmSpec> = {}): ArmSpec => ({ at: sub(tip, mul(norm(dir), back)), pole: [0.5, -1, 0.3], world: true, aim: [[-0.3, -0.2, -1], [-0.6, -0.8, 0], 0.7], curl: 1, soft: 0.4, ...o });
const FAN: V3 = [-0.2, -0.25, -1], SKEWER: V3 = [-0.15, -0.3, -1];
/** Both hands under the ends of something carried at `c`. */
const bothArms = (c: V3, yaw = 0, half = 0.18): [ArmSpec, ArmSpec] => [-1, 1].map((sx): ArmSpec => ({
  at: add(c, qrot(qy(yaw), [sx * half, -0.005, 0.01])), pole: [0.35, -1, 0.5], world: true, aim: [[-0.35, 0.05, -1], [-0.7, 0.7, 0], 0.85], curl: 0.5,
})) as [ArmSpec, ArmSpec];
/** Reaching for goods ahead, palm down. */
const reachFor = (sx: number, x: number, y: number, f: number, turn = 0): ArmSpec => ({
  at: [sx * x, y, -f], pole: [0.35, -1, 0.3], world: true, aim: [[-0.3, -0.2 + 0.4 * turn, -1], mix3([-0.4, -1, 0], [-1, 0.5, 0], turn), 0.8], curl: 0.5, soft: 0.4,
});
const cup = (rim: V3, lift = 0, tip = 0): ArmSpec => ({ at: rim, tool: [-0.045, -0.05, -0.06], pole: [0.35 + 0.3 * lift, -1, 0.3 - 0.2 * lift], tw: 0.3 * tip, wr: 0.2 * tip, curl: 0.9, soft: 0.3 });

const st = (t: number, o: Stance, seed: number) => lounge(t, o, seed);

/** Looks something over in the right hand, turning it. */
function inspect(on: 1 | -1, seed: number, dur: number, both: boolean): MarketAct {
  return { dur, right: 'trinket', free: !both, fn: (t) => {
    const back = ges(t, 0.74, 0.86, 0.7, 0.8), turn = S(TAU * 2 * t), up = ges(t, 0.3, 0.5);
    const s = st(t, { on, fwd: 0.12, out: 0.16, lean: 0.1 + 0.16 * back, yaw: 0.1 * drift(t, seed), neck: 0.2 - 0.08 * up }, seed);
    s.look = [mix1(0.5 - 0.2 * up, 0.45, back), 0.05 * turn, 0.06 * turn];
    const c = mix3(onTrunk(s, B.chest, [both ? 0.06 : 0.1, 1.2 + 0.1 * up, -0.33]), [0.1, 1.0, -0.48], back);
    s.arms[1] = { at: c, pole: [0.4, -1, 0.3], world: true, aim: [[-0.5, 0.3, -1], mix3([-0.6, 0.8, 0.2], [-1, 0.1, 0.4], 0.5 + 0.5 * turn), 0.85], curl: 0.7 };
    s.arms[0] = both ? { at: add(c, [-0.12, -0.01, 0.01]), pole: [0.4, -1, 0.3], world: true, aim: [[-0.5, 0.3, -1], [-0.7, 0.7, 0.2], 0.85], curl: 0.6 } : pocketHand(-1);
    return s;
  } };
}

/** Turns to the companion on side `to` while both look at the same shop. */
function confer(to: 1 | -1, seed: number, dur: number, listen: boolean): MarketAct {
  return { dur, free: true, flip: true, fn: (t) => {
    const away = ges(t, 0.62, 0.88), g = ges(t, 0.06, 0.5), b = beats(t, [0.14, 0.22, 0.32, 0.42]), nod = beats(t, [0.2, 0.27, 0.4]);
    const s = st(t, { on: to, fwd: 0.12, out: 0.17, lean: listen ? 0.04 : 0.08, yaw: -to * 0.45 * (1 - 0.8 * away), hip: 1.1 }, seed);
    s.look = [mix1(0.06 + (listen ? 0.1 * nod : 0.05 * b), 0.2, away), -to * 1.0 * (1 - away), -to * 0.07 * (1 - away)];
    s.arms = [pocketHand(-1), listen ? into(s.arms[1], hipHand(1), 1) : into(s.arms[1], gesture(1, 0.14, 1.14, -0.32, b), g)];
    return s;
  } };
}

function carrying(kind: Left, dur: number, o: Stance, seed: number): MarketAct {
  return { dur, left: kind, fn: (t) => {
    const down = ges(t, 0.55, 0.68), g = gaze(t, 0.8, 4), l = gaze(t - sec(0.3), 0.8, 4);
    const s = st(t, { ...o, yaw: 0.35 * l * (1 - down) }, seed);
    s.look = [0.08, g, 0]; look(s, 0.5, 0, down);
    s.arms = bothArms(onTrunk(s, B.chest, [0, 1.03, -0.33]), yawOf(trunk(s).q[B.chest]!));
    return s;
  } };
}

const queue = (n: string, free = false): MarketAct => {
  const c = WAITING[n]!;
  return c.prop === PROP.phone ? { dur: c.dur, fn: c.fn, right: 'phone', free } : { dur: c.dur, fn: c.fn, free, flip: true };
};

/** Acts that reach well out from the body, and what to do instead where there is no room. */
export const CLOSE: Record<string, string> = { stoop: 'scanBack', snap: 'slouch2', invite: 'mind', handOver: 'take', ask: 'pay', order: 'pay', choose: 'pay' };

export const ACTS: Record<string, MarketAct> = {
  // ---- shoppers at a front or a display
  scan: { dur: 10, free: true, flip: true, fn: (t) => { // eyes travel along the shelves
    const a = held(t, [[0.05, 0.4], [0.3, 0.05], [0.55, -0.35], [0.8, -0.1]]), y = held(t, [[0.05, -0.1], [0.3, 0.25], [0.55, 0.1], [0.8, 0.35]]);
    const s = st(t, { on: 1, fwd: 0.14, out: 0.17, lean: 0.06, yaw: a * 0.45, neck: 0.12 }, 51);
    s.look = [y, a, -0.04]; s.arms = [across(-1, 1.06, -0.21), pocketHand(1)]; return s;
  } },
  scanBack: { dur: 11, flip: true, fn: (t) => { // hands behind the back, leaning toward the window
    const a = held(t, [[0.1, -0.3], [0.45, 0.25], [0.75, 0]], 1), e = ges(t, 0.3, 0.7, 1, 1);
    const s = st(t, { on: -1, fwd: 0.1, out: 0.18, heel: 0, lean: 0.12 + 0.1 * e, yaw: a * 0.4, neck: 0.2, hip: 0.8 }, 53);
    s.look = [0.15 + 0.15 * e, a, 0.03]; s.arms = behind(); return s;
  } },
  scanFold: { dur: 10, flip: true, fn: (t) => {
    const a = held(t, [[0.1, 0.3], [0.5, -0.3]], 0.9), e = ges(t, 0.6, 0.8);
    const s = st(t, { on: 1, fwd: 0.18, out: 0.16, heel: 0.05, lean: 0.02, yaw: a * 0.4 - 0.15, hip: 1.2 }, 55);
    s.look = [0.12 + 0.2 * e, a, -0.06]; s.arms = folded(); return s;
  } },
  scanHip: { dur: 9, free: true, flip: true, fn: (t) => {
    const a = held(t, [[0.1, -0.3], [0.5, 0.3]]), e = ges(t, 0.55, 0.8);
    const s = st(t, { on: 1, fwd: 0.08, out: 0.22, heel: 0.1, lean: 0.04 + 0.1 * e, yaw: a * 0.4, hip: 1.3 }, 57);
    s.look = [0.1 + 0.25 * e, a, -0.08]; s.arms = [pocketHand(-1), hipHand(1)]; return s;
  } },
  scanChin: { dur: 10, flip: true, fn: (t) => { // chin in hand, making up their mind
    const e = 1 - ges(t, 0.75, 0.86, 0.8, 0.9), a = held(t, [[0.05, 0.2], [0.4, -0.2]]);
    const s = st(t, { on: -1, out: 0.16, fwd: 0.16, lean: 0.08, yaw: a * 0.4, roll: 0.03 }, 59);
    s.look = [0.25, a, 0.08]; s.arms = [across(-1, 1.1, -0.22), into(s.arms[1], chin(1), e)]; return s;
  } },
  touch: { dur: 10, free: true, flip: true, fn: (t) => { // reaches out and feels the goods
    const e = 1 - ges(t, 0.7, 0.84, 0.7, 0.8), m = held(t, [[0.1, 0], [0.4, 1]], 0.9), w = S(TAU * 5 * t) * 0.015;
    const s = st(t, { on: -1, fwd: 0.14, out: 0.16, lean: 0.1 + 0.12 * e, yaw: 0.1 * e + 0.1 * m, neck: 0.16 }, 61);
    s.look = [mix1(0.1, 0.42, e), mix1(0.4, 0.1 * m, e), 0];
    s.arms = [pocketHand(-1), into(s.arms[1], reachFor(1, 0.16 - 0.12 * m, 1.04 + 0.05 * m + w, 0.46, 0.4 * m), e)]; return s;
  } },
  stoop: { dur: 10, free: true, flip: true, fn: (t) => { // bends over a low display
    const e = 0.6 + 0.4 * ges(t, 0.1, 0.65, 1, 1), a = held(t, [[0.15, 0.25], [0.45, -0.2]]);
    const s = st(t, { on: 1, out: 0.18, fwd: 0.08, heel: 0.05, lean: 0.4 * e, yaw: a * 0.4, neck: 0.2, hip: 0.8 }, 65);
    s.look = [0.6 * e, a, 0];
    s.arms = [backHand(-1), into(s.arms[1], reachFor(1, 0.12, 0.95, 0.46), ges(t, 0.2, 0.6))]; return s;
  } },
  inspect: inspect(1, 67, 10, false),
  inspect2: inspect(-1, 69, 11, true),
  show: { dur: 9, free: true, flip: true, fn: (t) => { // gestures at something for the companion on the left
    const e = 1 - ges(t, 0.72, 0.88), back = ges(t, 0.4, 0.65);
    const s = st(t, { on: 1, fwd: 0.12, out: 0.16, lean: 0.08, yaw: 0.1 + 0.3 * back }, 71);
    s.look = [mix1(0.15, 0.08, back), mix1(-0.1, 0.9, back), 0.04];
    s.arms = [pocketHand(-1), into(s.arms[1], gesture(1, 0.14, 1.14 + 0.03 * drift(t, 4, 2), -0.3), e)]; return s;
  } },
  confer: confer(1, 73, 10, false),
  confer2: confer(1, 75, 10, true),
  conferL: confer(-1, 77, 9, false),
  conferL2: confer(-1, 79, 11, true),
  snap: { dur: 9, right: 'phone', free: true, fn: (t) => { // photographs something in the window
    const e = 1 - ges(t, 0.7, 0.86);
    const s = st(t, { on: -1, fwd: 0.12, out: 0.16, lean: 0.08, neck: 0.1 }, 81);
    s.look = [mix1(0.55, 0.2, e), 0, 0];
    s.arms = [pocketHand(-1), phoneOne(0.1, mix1(1.18, 1.42, e), mix1(-0.3, -0.4, e))]; return s;
  } },
  ask: queue('order2', true),
  pay: { dur: 9, right: 'phone', free: true, fn: (t) => { // pays by phone and looks up to confirm
    const up = ges(t, 0.5, 0.75), a = bump(t, 0.15, 0.2) + bump(t, 0.3, 0.35);
    const s = st(t, { on: 1, fwd: 0.12, out: 0.15, lean: 0.12 - 0.05 * up, neck: 0.22 - 0.15 * up }, 83);
    s.look = [mix1(0.58, 0.05, up) + 0.1 * beats(t, [0.6, 0.66]), 0.1 * up, 0.02];
    s.arms = [pocketHand(-1), phoneOne(0.08, 1.18 - 0.04 * up, -0.31 - 0.1 * up, a)]; return s;
  } },

  // ---- shopkeepers
  mind: { dur: 11, flip: true, fn: (t) => { // arms folded in the doorway, watching the street
    const a = held(t, [[0.1, 0.6], [0.45, -0.5], [0.75, 0.1]], 1);
    const s = st(t, { on: -1, out: 0.2, fwd: 0.12, heel: 0.05, lean: -0.04, yaw: a * 0.35, hip: 1.1 }, 85);
    s.look = [0.0, a, 0.04]; s.arms = folded(); return s;
  } },
  mind2: { dur: 10, flip: true, fn: (t) => { // hands behind the back
    const a = held(t, [[0.15, -0.6], [0.55, 0.5]], 1);
    const s = st(t, { on: 1, out: 0.18, fwd: 0.08, heel: 0, lean: 0.1, yaw: a * 0.35, neck: 0.2, hip: 0.8 }, 87);
    s.look = [0.05, a, 0]; s.arms = behind(); return s;
  } },
  mind3: { dur: 10, right: 'phone', fn: (t) => { // scrolls a phone between customers
    const up = ges(t, 0.55, 0.75), a = beats(t, [0.1, 0.25, 0.4]);
    const s = st(t, { on: 1, out: 0.18, fwd: 0.2, heel: 0, lean: 0.06, neck: 0.25 - 0.18 * up, hip: 1.2 }, 89);
    s.look = [mix1(0.6, 0.02, up), 0.5 * up, -0.04]; s.arms = phonePair(0.03, 1.15 - 0.06 * up, -0.3, 0, a); return s;
  } },
  invite: { dur: 8, flip: true, fps: 10, fn: (t) => { // waves passers-by in
    const e = ges(t, 0.1, 0.55), w = S(TAU * 14 * t) * e, k = ges(t, 0.7, 0.85);
    const s = st(t, { on: 1, out: 0.18, fwd: 0.1, lean: 0.06 * e, yaw: 0.15 * e - 0.2 * k }, 91);
    s.look = [0.02, 0.25 * e - 0.5 * k, 0];
    s.arms = [hipHand(-1), into(s.arms[1], ch(0.24, 1.3 + 0.05 * w, -0.36 - 0.06 * w, { pole: [0.4, -1, 0.2], aim: [[-0.2, 0.8, -0.6 - 0.5 * w], [-0.3, 0.3, 1], 0.8], curl: 0.4 }), e)]; return s;
  } },
  sell: { dur: 9, flip: true, fn: (t) => { // talks a customer through the goods
    const g = 0.3 + 0.7 * ges(t, 0.05, 0.7), b = beats(t, [0.14, 0.22, 0.32, 0.45, 0.58]), d = ges(t, 0.4, 0.6);
    const s = st(t, { on: -1, out: 0.17, fwd: 0.12, lean: 0.1 + 0.06 * d, yaw: -0.15 * d, neck: 0.1 }, 93);
    s.look = [0.06 + 0.05 * b + 0.35 * d, -0.25 * d, 0.05];
    s.arms = [into(s.arms[0], gesture(-1, 0.18, 1.08, -0.3, b), ges(t, 0.3, 0.6)), into(s.arms[1], gesture(1, 0.2, 1.14 - 0.08 * d, -0.34, b), g)]; return s;
  } },
  offer: { dur: 10, right: 'trinket', fn: (t) => { // holds something up for a customer
    const e = 1 - ges(t, 0.7, 0.85, 0.8, 0.8), b = beats(t, [0.2, 0.3, 0.45]);
    const s = st(t, { on: 1, out: 0.17, fwd: 0.12, lean: 0.08 * e, yaw: 0.12 * e }, 95);
    s.look = [mix1(0.45, 0.08, e) + 0.05 * b, 0, -0.04];
    s.arms = [into(s.arms[0], gesture(-1, 0.08, 1.12, -0.32, b), ges(t, 0.2, 0.55)),
      { at: onTrunk(s, B.chest, [0.12, mix1(1.08, 1.3, e), mix1(-0.3, -0.42, e)]), pole: [0.4, -1, 0.3], world: true, aim: [[-0.5, 0.3, -1], [-0.5, 0.8, 0], 0.85], curl: 0.7 }]; return s;
  } },
  tidy: { dur: 9, flip: true, fps: 8, fn: (t) => { // straightens goods on a table
    const u = wrap(t * 3), lift = bump(u, 0.1, 0.8), m = held(t, [[0.05, -0.12], [0.38, 0.1], [0.7, 0]], 1), up = ges(t, 0.78, 0.9);
    const s = bench(t, 0.38 - 0.25 * up, -m * 1.5, m * 0.3);
    s.look = [mix1(0.6, 0.05, up), -m * 1.5 + 0.4 * up, 0];
    s.arms = [reachFor(-1, 0.1 - m, 0.9 + 0.05 * lift * (1 - up), 0.42), reachFor(1, 0.1 + m, 0.9 + 0.05 * lift * (1 - up), 0.44)]; return s;
  } },

  // ---- at the satay grill
  grill: { dur: 8, right: 'fan', fps: 15, fn: (t) => { // fans the coals, then turns a few skewers
    const off = ges(t, 0.62, 0.9, 0.5, 0.5), w = S(TAU * 24 * t) * (1 - off), m = 0.1 * drift(t, 3);
    const s = bench(t, 0.28 + 0.1 * off, -0.1 + 0.25 * off, 0.03 * drift(t, 9), 0.03 * w);
    s.look = [0.55 - 0.3 * ges(t, 0.3, 0.42), 0.25 * off - m, 0];
    s.arms = [reachFor(-1, 0.16 - 0.08 * off, mix1(1.08, 1.14, off), mix1(0.36, 0.48, off), 0.5 * off * S(TAU * 12 * t)),
      tool(0.2, [0.12 + m + 0.1 * off, 1.2 + 0.05 * w - 0.04 * off, -0.6], FAN)]; return s;
  } },
  turn: { dur: 8, right: 'skewers', fps: 10, fn: (t) => { // lifts a handful of skewers, turns them and lays them back
    const u = wrap(t * 4), lift = env(u, 0.1, 0.35, 0.6, 0.85), roll = env(u, 0.3, 0.55, 0.9, 1), m = held(t, [[0, -0.1], [0.25, 0.05], [0.5, 0.15], [0.75, 0]], 0.6);
    const s = bench(t, 0.3 - 0.06 * lift, -m * 1.2, m * 0.3, 0, -1);
    s.look = [0.6, -m * 1.5, 0];
    s.arms = [rest(-1, 0.24, 0.36, 1.06), tool(0.18, [0.08 + m, 1.14 + 0.1 * lift, -0.62 + 0.06 * lift], SKEWER, { aim: [[-0.3, -0.2, -1], mix3([-0.6, -0.8, 0], [-1, 0.3, 0], roll * lift), 0.7] })]; return s;
  } },
  pack: { dur: 8, flip: true, fps: 10, fn: (t) => { // packs an order and ties the bag
    const u = wrap(t * 4), press = bump(u, 0.1, 0.5), tie = ges(t, 0.62, 0.86, 0.5, 0.6), w = S(TAU * 10 * t) * tie;
    const s = bench(t, 0.28 - 0.12 * tie, 0.12 * drift(t, 3) - 0.15 * tie, 0.03 * drift(t, 9));
    s.look = [0.6 - 0.15 * tie, -0.15 * tie, 0];
    const hand = (sx: number): ArmSpec => ({
      at: mix3([sx * (0.09 + 0.05 * (1 - press)), 1.08 + 0.05 * (1 - press), -0.44], [sx * 0.05 - 0.06, 1.2 + sx * 0.03 * w, -0.38], tie),
      pole: [0.5, -1, 0.4], world: true, aim: [[-0.6, -0.2, -1], mix3([0, -1, 0], [-1, 0, 0], tie), 0.8], curl: 0.6,
    });
    s.arms = [hand(-1), hand(1)]; return s;
  } },
  take: { dur: 9, flip: true, fn: (t) => { // takes an order, nods, turns aside to call it through
    const g = ges(t, 0.08, 0.4), call = ges(t, 0.5, 0.68, 0.6, 0.8), nod = beats(t, [0.14, 0.2, 0.3]), b = beats(t, [0.22, 0.27, 0.35]);
    const s = st(t, { on: 1, out: 0.17, fwd: 0.1, lean: 0.12 - 0.08 * call, yaw: 0.7 * call, neck: 0.1 }, 97);
    s.look = [0.08 + 0.12 * nod, 1.1 * call + 0.08 * drift(t, 2), 0.04 * g];
    s.arms = [clasp(-1), into(clasp(1), gesture(1, 0.16, 1.12, -0.34, b), g)]; return s;
  } },
  handOver: { dur: 9, right: 'offer', fn: (t) => { // holds out a packed order
    const out = ges(t, 0.15, 0.6, 0.8, 0.9), aside = ges(t, 0.75, 0.88);
    const s = st(t, { on: -1, out: 0.17, fwd: 0.12, lean: 0.06 + 0.12 * out, yaw: -0.4 * aside }, 99);
    s.look = [mix1(0.4, 0.05, out), -0.7 * aside, 0];
    s.arms = [hipHand(-1), { at: mix3([0.18, 1.0, -0.28], [0.1, 1.2, -0.5], out), pole: [0.4, -1, 0.3], world: true, aim: [[-0.3, 0, -1], [-1, 0, 0], 0.8], curl: 1 }]; return s;
  } },

  // ---- customers
  peer: queue('peer', true), order: queue('order2', true), choose: queue('choose', true),
  slouch: queue('slouch'), slouch2: queue('slouch2', true), onCall: queue('onCall', true),
  ponder: queue('ponder'), akimbo: queue('akimbo', true), pockets: queue('pockets', true), board: queue('board', true),
  chatL: queue('chatL', true), chatL2: queue('chatL2'), chatR: queue('chatR', true), chatR2: queue('chatR2', true),
  crane: queue('crane', true), crane2: queue('crane2', true), hugArm: queue('hugArm'), foldLean: queue('foldLean'), foldLean2: queue('foldLean2'),
  clasp: queue('clasp'), smallBack: queue('smallBack', true), smallBack2: queue('smallBack2', true), seek: queue('seek', true),

  // ---- talking
  talk: { dur: 9, free: true, flip: true, fn: (t) => {
    const g = ges(t, 0.05, 0.6), b = beats(t, [0.14, 0.22, 0.32, 0.45, 0.53]);
    const s = st(t, { on: 1, out: 0.18, fwd: 0.12, lean: 0.1, yaw: 0.15, hip: 1.1 }, 119);
    s.look = [0.05 + 0.05 * b, 0.05, -0.05];
    s.arms = [pocketHand(-1), into(s.arms[1], gesture(1, 0.18, 1.14, -0.32, b), g)]; return s;
  } },
  talk2: { dur: 10, free: true, flip: true, fn: (t) => {
    const g = 0.3 + 0.7 * ges(t, 0.2, 0.75), b = beats(t, [0.3, 0.38, 0.5, 0.62]);
    const s = st(t, { on: -1, out: 0.2, fwd: 0.16, heel: 0.05, lean: 0.02, yaw: -0.2, hip: 1.3 }, 121);
    s.look = [0.04 + 0.05 * b, 0, 0.07];
    s.arms = [hipHand(-1), into(s.arms[1], gesture(1, 0.24, 1.1, -0.3, b), g)]; return s;
  } },
  hear: { dur: 9, free: true, flip: true, fn: (t) => {
    const nod = beats(t, [0.2, 0.27, 0.6, 0.67]), e = ges(t, 0.75, 0.88);
    const s = st(t, { on: -1, out: 0.17, fwd: 0.16, lean: 0.04, yaw: 0.2 + 0.3 * e, hip: 1.2 }, 123);
    s.look = [0.06 + 0.1 * nod, 0.8 * e, 0.07];
    s.arms = [across(-1, 1.07, -0.21), pocketHand(1)]; return s;
  } },
  hear2: { dur: 10, flip: true, fn: (t) => {
    const nod = beats(t, [0.3, 0.37, 0.7]);
    const s = st(t, { on: 1, out: 0.18, fwd: 0.2, heel: 0, lean: -0.03, yaw: -0.2, hip: 1.2 }, 125);
    s.look = [0.04 + 0.1 * nod, 0, -0.06]; s.arms = folded(); return s;
  } },

  // ---- with their purchases
  laden: { dur: 10, left: 'bag', fn: (t) => { // waits with a bag, looking about
    const g = gaze(t, 0.9, 4), l = gaze(t - sec(0.3), 0.9, 4), down = ges(t, 0.55, 0.68);
    const s = st(t, { on: 1, out: 0.2, fwd: 0.1, lean: 0.03, roll: -0.04, yaw: 0.4 * l * (1 - down) }, 101);
    s.look = [0.08, g, -0.04]; look(s, 0.5, 0.3, down); s.arms = [bagArm(), hipHand(1)]; return s;
  } },
  laden2: { dur: 10, left: 'bag', right: 'bag', fn: (t) => { // a bag in each hand
    const g = gaze(t, 0.8, 3), l = gaze(t - sec(0.3), 0.8, 3);
    const s = st(t, { on: -1, out: 0.18, fwd: 0.14, lean: 0.02, yaw: 0.35 * l }, 103);
    s.look = [0.05, g, 0.04]; s.arms = [bagArm(), bagArm(0.04)]; return s;
  } },
  sip: { dur: 10, right: 'iced', free: true, fn: (t) => {
    const lift = env(t, 0.3, 0.39, 0.51, 0.61), tip = env(t, 0.36, 0.45, 0.49, 0.56), g = gaze(t, 0.6, 3);
    const s = st(t, { on: -1, out: 0.17, fwd: 0.16, lean: 0.02 - 0.06 * tip, yaw: 0.3 * g * (1 - lift), hip: 1.2 }, 105);
    s.look = [mix1(0.05, 0.08 - 0.3 * tip, lift), g * (1 - lift), 0];
    const c = mix3(onTrunk(s, B.chest, [0.15, 1.18, -0.26]), onTrunk(s, B.head, [0.01, 1.52, -0.14]), lift);
    c[2] -= 0.04 * S(Math.PI * lift);
    s.arms = [pocketHand(-1), cup(c, lift, tip)]; return s;
  } },
  nibble: { dur: 8, right: 'bite', free: true, fn: (t) => { // eats from a skewer
    const lift = Math.max(env(t, 0.1, 0.2, 0.32, 0.42), env(t, 0.6, 0.7, 0.8, 0.9)), g = gaze(t, 0.6, 3), chew = 0.012 * S(TAU * 12 * t) * (1 - lift);
    const s = st(t, { on: 1, out: 0.17, fwd: 0.14, lean: 0.04 + 0.08 * lift, yaw: 0.3 * g * (1 - lift) }, 107);
    s.look = [mix1(0.1, 0.25, lift) + chew, g * (1 - lift), 0];
    const tip = mix3(onTrunk(s, B.chest, [0.04, 1.36, -0.36]), onTrunk(s, B.head, [0, 1.53, -0.12]), lift);
    s.arms = [pocketHand(-1), tool(0.2, tip, mix3([-0.5, 0.8, -0.3], [-0.4, 0.7, 0.6], lift), { aim: [[-0.5, 0.3, -0.8], [-0.8, 0, 0.5], 0.7] })]; return s;
  } },
  plate: carrying('plate', 10, { on: 1, fwd: 0.16, lean: -0.03 }, 109),
  plate2: carrying('plate', 9, { on: -1, out: 0.2, fwd: 0.08, lean: 0, hip: 1.2 }, 111),
  claspWait: { dur: 10, flip: true, fn: (t) => {
    const a = gaze(t, 0.7, 3);
    const s = st(t, { on: -1, out: 0.16, fwd: 0.16, lean: 0.03, yaw: a * 0.4, hip: 1.2 }, 115);
    s.look = [0.02, a, 0.05]; s.arms = wristHold(0.92); return s;
  } },
  hugWait: { dur: 10, flip: true, fn: (t) => {
    const a = gaze(t, 0.7, 3);
    const s = st(t, { on: 1, out: 0.15, fwd: 0.18, lean: 0.05, yaw: a * 0.4, hip: 1.2 }, 117);
    s.look = [0.06, a, -0.05]; s.arms = [hug(-1), { ...s.arms[1], sw: 0.1, el: 0.5 }]; return s;
  } },
};

// ------------------------------------------------------------------ baking

const FR = NB * 8 + 2;
export interface Clip extends Baked { def: MarketAct; left?: Left }

function mirror(p: Pose): Pose {
  const o = new Pose();
  o.tuck = [p.tuck[1], p.tuck[0]];
  const src = (b: number) => (b < 5 ? b : b < 8 ? b + 3 : b < 11 ? b - 3 : b < 15 ? b + 4 : b - 4);
  for (let b = 0; b < NB; b++) { const k = src(b), q = p.q[k]!, v = p.p[k]!; o.q[b] = [q[0], -q[1], -q[2], q[3]]; o.p[b] = [-v[0], v[1], v[2]]; }
  return o;
}

const cache = new Map<string, Clip>();
const seeds = new Map(Object.keys(ACTS).map((k, i) => [k, 90 + i * 1.61]));

/** Bakes an act. With `bag`, a free left arm carries one. */
export function bake(name: string, flip = false, bag = false): Clip {
  const def = ACTS[name] ?? ACTS.scan!;
  const left: Left | undefined = def.left ?? (bag && def.free ? 'bag' : undefined);
  flip = flip && !!def.flip && !left;
  const key = `${name}${flip ? 'M' : ''}${left === 'bag' ? 'B' : ''}`;
  let c = cache.get(key);
  if (c) return c;
  const n = Math.round(def.dur * (def.fps ?? 5)), data = new Float32Array(n * FR), was = { ...ctx };
  ctx.dur = def.dur; ctx.seed = seeds.get(name) ?? 90; ctx.seat = 0.45;
  for (let i = 0; i < n; i++) {
    const s = def.fn(i / n);
    if (left === 'bag') s.arms = [bagArm(0.02 + 0.03 * drift(i / n, 8, 2)), s.arms[1]];
    let p = build(s);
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
  cache.set(key, (c = { act: { dur: def.dur, fn: def.fn }, n, data, def, left }));
  return c;
}

// ------------------------------------------------------------------ carrying while walking

export type Load = 'bagL' | 'bagR' | 'heavyL' | 'both' | 'cupR';
const LOADS: Record<Load, [ArmSpec | null, ArmSpec | null]> = {
  bagL: [bagArm(), null], bagR: [null, bagArm()], heavyL: [bagArm(0, 0.26), null],
  both: bothArms([0, 1.03, -0.33]), cupR: [null, cup([0.17, 1.16, -0.25])],
};
const loads = new Map<Load, Float32Array>();
const tmp = new Float64Array(8);

/** Lays carrying arms over a walking pose, following the chest. `swing` rocks a hanging bag a little. */
export function carry(load: Load, P: Float32Array, swing = 0) {
  const L = LOADS[load];
  let O = loads.get(load);
  if (!O) {
    const p = build({ root: BIND[0]!, pelvis: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], arms: [L[0] ?? hang(), L[1] ?? hang()], feet: [{ x: -0.1, f: 0 }, { x: 0.1, f: 0 }] });
    O = new Float32Array(48);
    for (let j = 0; j < 6; j++) { const b = B.armL + j, q = p.q[b]!; O.set(q, j * 8); O.set(sub(p.p[b]!, qrot(q, BIND[b]!)), j * 8 + 4); }
    loads.set(load, O);
  }
  const cq: Q4 = [P[16]!, P[17]!, P[18]!, P[19]!];
  // A hanging arm keeps to gravity while the chest turns with the stride.
  const frame = load === 'both' || load === 'cupR' ? cq : qmul(qy(yawOf(cq)), qx(swing));
  for (let side = 0; side < 2; side++) {
    if (!L[side]) continue;
    const a0 = side ? B.armR : B.armL, sh = BIND[a0]!;
    const at = add(qrot(cq, sh), [P[20]!, P[21]!, P[22]!]), off = sub(at, qrot(frame, sh));
    for (let j = 0; j < 3; j++) {
      const o = (side * 3 + j) * 8, t = add(qrot(frame, [O[o + 4]!, O[o + 5]!, O[o + 6]!]), off);
      tmp.set(qmul(frame, [O[o]!, O[o + 1]!, O[o + 2]!, O[o + 3]!]));
      tmp[4] = t[0]; tmp[5] = t[1]; tmp[6] = t[2];
      blendBone(P, a0 + j, tmp, 0, 1);
    }
  }
}

const at = (P: Float32Array, b: number, v: V3): V3 => { const o = b * 8; return add(qrot([P[o]!, P[o + 1]!, P[o + 2]!, P[o + 3]!], v), [P[o + 4]!, P[o + 5]!, P[o + 6]!]); };
const put = (P: Float32Array, b: number, q: Q4, p: V3) => { P.set(q, b * 8); P.set(p, b * 8 + 4); };
const grip = (P: Float32Array, side: number, x = 0.026, y = 0.09): V3 => { const b = side ? B.handR : B.handL, w = BIND[b]!; return at(P, b, [w[0] + (side ? -x : x), w[1] - y, w[2]]); };

/** Places what the hands hold: bone 20 for the left hand or both, 21 for the right. */
export function hold(P: Float32Array, right: Right | undefined, left: Left | undefined, swing = 0) {
  const yaw = yawOf([P[16]!, P[17]!, P[18]!, P[19]!]);
  if (right === 'phone') {
    const r = grip(P, 1, 0.03, 0.08), z = norm(sub(at(P, B.head, [0, 1.6, 0]), r)), x = norm([z[2], 0, -z[0]]), y = cross(z, x);
    put(P, 21, qbasis(x, y, z), add(add(r, mul(z, 0.02)), mul(y, -0.03)));
  } else if (right === 'fan' || right === 'skewers' || right === 'bite') {
    const g = grip(P, 1, 0.03, 0.085);
    let dir: V3;
    if (right === 'bite') {
      // Points at the mouth as it nears, and up and inward at rest.
      const to = sub(at(P, B.head, [0, 1.53, -0.12]), g), near = Math.min(1, Math.max(0, (0.4 - Math.hypot(...to)) / 0.15));
      dir = norm(mix3(qrot(qy(yaw), norm([-0.5, 0.8, -0.3])), norm(to), near));
    } else dir = qrot(qy(yaw), norm(right === 'fan' ? [FAN[0], FAN[1] + (g[1] - 1.25) * 3, FAN[2]] : SKEWER));
    const z = mul(dir, -1), x = norm(cross([0, 1, 0], z));
    put(P, 21, qbasis(x, cross(z, x), z), g);
  } else if (right === 'trinket') put(P, 21, qy(yaw + 0.4), add(grip(P, 1, 0.04), [0, 0.0, 0]));
  else if (right === 'bag' || right === 'offer') put(P, 21, qmul(qy(yaw * 0.6), qmul(qz(0.08), qx(swing))), grip(P, 1));
  if (left === 'bag') put(P, 20, qmul(qy(yaw * 0.6), qmul(qz(-0.08), qx(-swing))), grip(P, 0));
  else if (left) put(P, 20, qy(yaw), add(mix3(grip(P, 0, 0.02), grip(P, 1, 0.02), 0.5), [0, 0.01, -0.01]));
}
