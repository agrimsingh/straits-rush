/** What commuters do while they wait, queue and sit, authored on the crowd's rig for the fitted pedestrians. Node-safe. */
import { ch, ctx, gaze, gripStrap, idleBase, onThigh, phonePair, pocket, sec, sitBase, wristHold, type ClipDef, type Stance } from '../../../world/crowds/people/motion/body';
import { bump, drift, env, keys, mix1, type ArmSpec, type FootSpec, type Spec } from '../../../world/crowds/people/motion/core';
import { IDLES } from '../../../world/crowds/people/motion/idle';
import { LAP_BAG } from '../../../world/crowds/people/motion/props';
import { B } from '../../../world/crowds/people/rig';
import { ACTS, bakeAct, type Act, type ActName, type Baked } from '../pedfit/acts';
import { HANDLE } from './props';

/** Something carried besides what the hands hold. */
export type Worn = 'pack' | 'hug' | 'suit' | 'floor' | 'lap';
export interface Commute extends Act {
  /** In the right hand. */
  hold?: 'phone' | 'wide' | 'book';
  /** In the left hand. */
  carry?: 'case' | 'handbag' | 'bag' | 'kraft';
  worn?: Worn;
  /** Looks mostly to the right; mirrored, to the left. */
  sided?: boolean;
}

const ges = (t: number, a: number, c: number) => env(t, a, a + sec(0.6), c, c + sec(0.75));
const held = (t: number, K: [number, number][], s = 0.7) => keys(t, K, sec(s));
const taps = (t: number, at: number[]) => at.reduce((m, a, i) => m + bump(t, a, a + sec(0.35 + 0.1 * (i % 3))), 0);
const turn = (s: Spec, yaw: number, pitch = 0) => { s.spine![1] += yaw * 0.4; s.chest![1] += yaw * 0.6; s.spine![0] += pitch * 0.5; s.chest![0] += pitch * 0.5; };

/** Head turned to the right for most of the loop, as when watching for a bus. */
function watchRight(s: Spec, t: number, pitch = 0.02, far = 0.85) {
  const K: [number, number][] = [[0.04, -far], [0.42, -0.1], [0.55, -far * 0.9], [0.8, 0.35], [0.9, -0.3]];
  const a = held(t, K), b = held(t - sec(0.25), K, 1);
  s.look = [pitch + 0.04 * drift(t, 7), a, 0.03 * b];
  s.spine![1] = b * 0.2; s.chest![1] = b * 0.3;
  return b;
}
function overPhone(s: Spec, up: number, yaw = -0.5) {
  s.spine![0] += 0.03; s.spine![1] *= 0.3; s.chest![0] = 0.1 - 0.06 * up; s.chest![1] *= 0.3; s.neck = 0.16 - 0.1 * up;
  s.look = [mix1(0.6, 0.06, up), yaw * up - 0.04, 0.03];
}
const oneHand = (x = 0.08, y = 1.2, z = -0.3, tap = 0): ArmSpec => ch(x, y + 0.01 * tap, z, { pole: [0.3, -1, 0.5], aim: [[-0.4, 0.4, -0.8], [-0.5, 0.8, 0.3], 0.8], curl: 0.6 });
const folded = (): [ArmSpec, ArmSpec] => [
  ch(0.1, 1.17, -0.2, { pole: [0.5, -1, 0.2], aim: [[-1, 0.15, 0.4], [0, 0, 1], 0.8], curl: 0.6, soft: 0.5 }),
  ch(-0.1, 1.21, -0.23, { pole: [0.5, -1, 0.2], aim: [[-1, 0.1, 0.4], [0, 0, 1], 0.8], curl: 0.6, soft: 0.5 }),
];
const bagArm = (sw = 0): ArmSpec => ({ sw: sw + 0.03, ab: 0.17, el: 0.16, tw: 0.05, hang: 0.9, wf: 0, curl: 1 });
/** Left forearm forward, a handbag hanging from the hand. */
const crook: ArmSpec = ch(-0.21, 1.08, -0.27, { pole: [0.2, -1, 0.6], aim: [[-0.2, 0.1, -1], [-1, 0, 0], 0.8], curl: 0.9 });
const onHandle: ArmSpec = { at: [HANDLE[0], HANDLE[1] + 0.01, HANDLE[2]], pole: [0.4, -0.6, 0.8], world: true, aim: [[0.3, -0.5, -0.8], [0, -1, 0], 0.8], curl: 0.9 };
/** Forearms wrapped around a backpack worn on the chest. */
const hugArms = (d = 0): [ArmSpec, ArmSpec] => [
  ch(0.05, 1.07 + d, -0.27, { pole: [0.7, -1, 0.1], aim: [[-1, 0.1, 0.1], [0, 0, 1], 0.8], curl: 0.5, soft: 0.5 }),
  ch(-0.05, 1.15 + d, -0.27, { pole: [0.7, -1, 0.1], aim: [[-1, 0, 0.1], [0, 0, 1], 0.8], curl: 0.5, soft: 0.5 }),
];
const pair = (x: number, y: number, z: number, gap: number): [ArmSpec, ArmSpec] => [-1, 1].map((sx) =>
  ch(x + sx * gap, y, z, { pole: [0.4, -1, 0.3], aim: [[-0.5, 0.5, -0.7], [-0.5, 0.6, 0.6], 0.8], curl: 0.6, soft: 0.4 })) as [ArmSpec, ArmSpec];
const ear: ArmSpec = { at: [0.115, 1.55, -0.04], bone: B.head, pole: [0.35, -1, -0.3], aim: [[0, 0.8, 0.6], [-1, 0, 0], 0.9], curl: 0.7, soft: 0.5 };
const stand = (t: number, st: Stance, w = 0.85) => idleBase(t, w, st);

/** Seated trunk from absolute angles. Fitted bodies carry some curve of their own, so these stay fairly upright. */
function seated(t: number, lean: number, round: number, twist = 0, roll = 0, spread = 0.13, dl = 0, dr = 0): Spec {
  const s = sitBase(t), br = (s.spine![0] - 0.2) * 0.8;
  const foot = (sx: number, o: number): FootSpec => ({ x: sx * spread, f: 0.45 + o, yaw: -sx * (0.08 + spread), pole: [sx * spread * 2, 1, -0.6] });
  s.abs = true; s.root = [s.root[0] * 0.6 - roll * 0.1, s.root[1] - 0.01, 0.02];
  s.pelvis = [lean * 0.6 - 0.1 - round * 0.6, twist * 0.25, roll * 0.3];
  s.spine = [lean - round * 0.2 + br, twist * 0.65, roll * 0.7];
  s.chest = [lean + 0.06 + round * 0.55 - br, twist, roll];
  s.neck = 0.06 + round * 0.3;
  s.feet = [foot(-1, dl), foot(1, dr)];
  return s;
}
function crossLeg(s: Spec) {
  s.feet = [{ x: -0.07, f: 0.4, yaw: 0.1, pole: [0, 1, -0.6] }, { x: -0.18, f: 0.56, lift: 0.22, pitch: -0.5, toe: -0.5, yaw: 0.4, pole: [-0.5, 1, -0.5] }];
}
const onCross = (x: number, y: number): ArmSpec => ({ at: [x, y, -0.11], bone: B.thighR, pole: [0.3, -0.6, 0.7], aim: [[-0.6, -0.2, -1], [-0.2, -1, 0], 0.8], curl: 0.5 });
const lapHands = (): [ArmSpec, ArmSpec] => [onThigh(-1, 0.2, 0.07), onThigh(1, 0.22, 0.07)];
/** Head over something held in the lap, lifted by `up`. */
function read(s: Spec, up: number, yaw = -0.5) { s.neck = 0.18 - 0.1 * up; s.look = [mix1(0.55, 0.08, up), yaw * up, 0.02]; }
/** Glances mostly to the right, and the same trailing for the trunk. */
function glance(t: number, far = 0.8): [number, number] {
  const K: [number, number][] = [[0.05, -far], [0.4, 0], [0.55, -far * 0.85], [0.82, 0.3]];
  return [held(t, K), held(t - sec(0.3), K, 1)];
}

const stock = (c: ClipDef | undefined, o: Partial<Commute> = {}): Commute => ({ dur: c!.dur, seat: c!.seat, flip: !o.hold && !o.carry && !o.worn, fn: (t) => c!.fn(t), ...o });
const theirs = (n: ActName, o: Partial<Commute> = {}): Commute => ({ ...ACTS[n], ...o });

export const COMMUTE = {
  // ---- on the phone
  text: { dur: 10, hold: 'phone', sided: true, fn: (t) => {
    const s = stand(t, 1), up = ges(t, 0.62, 0.76);
    overPhone(s, up, -0.6); s.arms = phonePair(0.02, 1.2 - 0.05 * up + 0.01 * drift(t, 5), -0.3, taps(t, [0.2, 0.4]), taps(t, [0.08, 0.14, 0.3, 0.47, 0.9])); return s;
  } },
  text2: { dur: 9, hold: 'phone', sided: true, fn: (t) => {
    // Held a little higher and to one side.
    const s = stand(t, 0), up = ges(t, 0.3, 0.42);
    overPhone(s, up, -0.6); s.chest![1] = -0.06; s.arms = phonePair(0.05, 1.24 - 0.06 * up + 0.012 * drift(t, 15), -0.31, taps(t, [0.05, 0.7]), taps(t, [0.1, 0.17, 0.6, 0.85])); return s;
  } },
  scroll: { dur: 10, hold: 'phone', sided: true, fn: (t) => {
    const s = stand(t, 2), up = ges(t, 0.55, 0.72);
    overPhone(s, up, -0.8); s.arms = [pocket(-1), oneHand(0.09, 1.21 - 0.06 * up, -0.3, taps(t, [0.1, 0.16, 0.32, 0.85]))]; return s;
  } },
  scrollLow: { dur: 11, hold: 'phone', sided: true, fn: (t) => {
    // Phone low in one hand, the other arm across the waist under it.
    const s = stand(t, 1), up = ges(t, 0.3, 0.45);
    overPhone(s, up, -0.7); s.look![0] += 0.1 * (1 - up);
    s.arms = [ch(0.08, 1.08, -0.2, { pole: [0.5, -1, 0.3], aim: [[-1, 0.2, 0.2], [0, 0.3, 1], 0.8], curl: 0.5, soft: 0.5 }), oneHand(0.05, 1.14 - 0.03 * up, -0.28, taps(t, [0.1, 0.6, 0.66, 0.8]))]; return s;
  } },
  video: { dur: 10, hold: 'wide', fn: (t) => {
    const s = stand(t, 0, 0.7), up = ges(t, 0.7, 0.8);
    overPhone(s, up, 0.4); s.look![0] -= 0.1; s.arms = pair(0.02, 1.27 - 0.05 * up, -0.32, 0.085); return s;
  } },
  call: theirs('call', { right: undefined, hold: 'phone' }),

  // ---- waiting
  watch: stock(IDLES.stand1),
  pockets: { dur: 10, flip: true, sided: true, fn: (t) => { const s = stand(t, 3); watchRight(s, t); s.arms = [pocket(-1), pocket(1)]; return s; } },
  fold: { dur: 11, flip: true, sided: true, fn: (t) => { const s = stand(t, 2); watchRight(s, t, 0.03); s.arms = folded(); return s; } },
  behind: stock(IDLES.stand4),
  clasp: { dur: 10, flip: true, sided: true, fn: (t) => { const s = stand(t, 0, 0.7); watchRight(s, t, 0.05, 0.7); s.arms = wristHold(0.9); return s; } },
  neck: stock(IDLES.stand7),
  board: { dur: 10, flip: true, fn: (t) => {
    // Reads the arrival board overhead.
    const s = stand(t, 1), up = held(t, [[0.05, -0.32], [0.4, 0.05], [0.55, -0.28], [0.8, 0.15]]);
    s.look = [up, 0.35 * gaze(t, 0.6), 0.02]; turn(s, 0, up * 0.15); s.arms = [pocket(-1), s.arms[1]]; return s;
  } },
  straps: { dur: 10, worn: 'pack', sided: true, fn: (t) => {
    const s = stand(t, 2, 0.7), k = bump(t, 0.45, 0.55); watchRight(s, t, 0.03, 0.75);
    s.arms = [gripStrap(-0.11, 1.24 + 0.03 * k, -0.11), gripStrap(0.11, 1.22 + 0.03 * k, -0.11)]; return s;
  } },
  strapPhone: { dur: 10, worn: 'pack', hold: 'phone', sided: true, fn: (t) => {
    const s = stand(t, 0, 0.7), up = ges(t, 0.5, 0.68); overPhone(s, up, -0.8);
    s.arms = [gripStrap(-0.11, 1.22, -0.11), oneHand(0.09, 1.2 - 0.06 * up, -0.3, taps(t, [0.15, 0.3, 0.85]))]; return s;
  } },
  hug: { dur: 11, worn: 'hug', sided: true, fn: (t) => { const s = stand(t, 0, 0.6); watchRight(s, t, 0.05, 0.7); s.arms = hugArms(0.01 * drift(t, 4)); return s; } },
  hugPhone: { dur: 10, worn: 'hug', hold: 'phone', fn: (t) => {
    const s = stand(t, 3, 0.6), up = ges(t, 0.6, 0.75); overPhone(s, up, 0.5);
    s.arms = phonePair(0.02, 1.33 - 0.03 * up, -0.36, 0, taps(t, [0.1, 0.3, 0.4]));
    for (const a of s.arms) a.pole = [0.8, -1, 0.1];
    return s;
  } },
  caseWait: { dur: 10, carry: 'case', sided: true, fn: (t) => {
    const s = stand(t, 1, 0.7), b = watchRight(s, t); s.chest![2] -= 0.04;
    s.arms = [bagArm(0.03 * b), pocket(1)]; return s;
  } },
  casePhone: { dur: 10, carry: 'case', hold: 'phone', sided: true, fn: (t) => {
    const s = stand(t, 0, 0.7), up = ges(t, 0.6, 0.75); overPhone(s, up, -0.7); s.chest![2] -= 0.04;
    s.arms = [bagArm(), oneHand(0.08, 1.2 - 0.05 * up, -0.3, taps(t, [0.12, 0.3, 0.36]))]; return s;
  } },
  handbag: { dur: 10, carry: 'handbag', sided: true, fn: (t) => {
    const s = stand(t, 1, 0.8); watchRight(s, t, 0.05, 0.7);
    s.arms = [crook, ch(-0.12, 1.1, -0.28, { pole: [0.4, -1, 0.4], aim: [[-1, -0.1, -0.2], [0, -1, 0.2], 0.8], curl: 0.5, soft: 0.5 })]; return s;
  } },
  handbagPhone: { dur: 10, carry: 'handbag', hold: 'phone', sided: true, fn: (t) => {
    const s = stand(t, 3, 0.8), up = ges(t, 0.4, 0.55); overPhone(s, up, -0.7);
    s.arms = [crook, oneHand(0.08, 1.22 - 0.05 * up, -0.3, taps(t, [0.1, 0.7, 0.76]))]; return s;
  } },
  shopper: { dur: 10, carry: 'kraft', sided: true, fn: (t) => {
    const s = stand(t, 3, 0.7), b = watchRight(s, t, 0.05, 0.7); s.chest![2] -= 0.04;
    s.arms = [bagArm(0.03 * b), s.arms[1]]; return s;
  } },
  shopPhone: { dur: 10, carry: 'bag', hold: 'phone', fn: (t) => {
    const s = stand(t, 2, 0.7), up = ges(t, 0.6, 0.75); overPhone(s, up, 0.5); s.chest![2] -= 0.04;
    s.arms = [bagArm(), oneHand(0.08, 1.2 - 0.05 * up, -0.3, taps(t, [0.2, 0.4]))]; return s;
  } },
  luggage: { dur: 11, worn: 'suit', sided: true, fn: (t) => {
    const s = stand(t, 0, 0.5); watchRight(s, t, 0.0, 0.7); s.arms = [onHandle, s.arms[1]]; return s;
  } },
  luggagePhone: { dur: 10, worn: 'suit', hold: 'phone', fn: (t) => {
    const s = stand(t, 0, 0.5), up = ges(t, 0.55, 0.72); overPhone(s, up, -0.6);
    s.arms = [onHandle, oneHand(0.08, 1.2 - 0.05 * up, -0.3, taps(t, [0.15, 0.35]))]; return s;
  } },
  coffee: theirs('coffee'),
  takeaway: theirs('takeaway'),
  fan: theirs('fan'),

  // ---- in a queue
  peek: stock(IDLES.queue),
  qReady: { dur: 10, hold: 'phone', fn: (t) => {
    // Phone held low in both hands, checked now and then.
    const s = stand(t, 0, 0.7), e = ges(t, 0.2, 0.6);
    s.spine![1] *= 0.4; s.chest![1] *= 0.4; s.chest![0] += 0.08 * e; s.neck = 0.06 + 0.1 * e;
    s.look = [mix1(0.05, 0.58, e), 0.4 * gaze(t, 0.6) * (1 - e), 0];
    s.arms = phonePair(0.02, mix1(1.04, 1.2, e), mix1(-0.25, -0.3, e), 0, taps(t, [0.35, 0.45])); return s;
  } },
  qFold: { dur: 10, flip: true, fn: (t) => {
    const s = stand(t, 1, 0.6), e = ges(t, 0.5, 0.7);
    s.spine![1] *= 0.4; s.chest![1] *= 0.4; s.spine![2] -= 0.06 * e; s.chest![2] -= 0.05 * e;
    s.look = [mix1(held(t, [[0.05, -0.15], [0.3, 0.1]]), -0.05, e), mix1(0.5 * gaze(t, 0.6), -0.3, e), -0.06 * e];
    s.arms = folded(); return s;
  } },
  qBehind: stock(IDLES.queue2),

  // ---- together
  chat: theirs('chat'),
  chat2: theirs('chat2'),
  listen: theirs('listen'),
  listen2: theirs('listen2'),
  showPhone: theirs('showPhone', { right: undefined, hold: 'phone' }),
  seePhone: theirs('seePhone'),

  // ---- seated
  sPhone: { dur: 10, seat: true, hold: 'phone', sided: true, fn: (t) => {
    const up = ges(t, 0.62, 0.76), s = seated(t, 0.14 - 0.04 * up, 0.32, 0, 0.03, 0.12, 0.07, -0.03);
    read(s, up); s.arms = phonePair(0.02, 1.22 - 0.05 * up, -0.32, taps(t, [0.3, 0.36]), taps(t, [0.1, 0.16, 0.45, 0.9])); return s;
  } },
  sPhoneCross: { dur: 11, seat: true, hold: 'phone', sided: true, fn: (t) => {
    // Legs crossed, the phone in one hand.
    const up = ges(t, 0.4, 0.55), s = seated(t, 0.02, 0.28, -0.08, -0.05);
    crossLeg(s); read(s, up);
    s.arms = [onCross(0.14, 0.6), oneHand(0.07, 1.23 - 0.06 * up, -0.31, taps(t, [0.1, 0.16, 0.75, 0.85]))]; return s;
  } },
  sPhoneLow: { dur: 10, seat: true, hold: 'phone', fn: (t) => {
    // Leaning in a little, forearms toward the thighs.
    const up = ges(t, 0.5, 0.65), s = seated(t, 0.34 - 0.06 * up, 0.25, 0.08, 0, 0.19, 0.03, -0.03);
    read(s, up, 0.5); s.neck = 0.1;
    const y = ctx.seat + 0.42;
    s.arms = phonePair(0.02, 0, 0, taps(t, [0.25]), taps(t, [0.12, 0.18, 0.85])).map((q): ArmSpec => ({ ...q, chest: false, world: true, at: [q.at![0], y + q.at![1] - 1.2, -0.42], pole: [0.4, -1, 0.2] })) as Spec['arms']; return s;
  } },
  sPhoneBag: { dur: 10, seat: true, hold: 'phone', worn: 'floor', sided: true, fn: (t) => {
    const up = ges(t, 0.6, 0.75), s = seated(t, 0.14 - 0.05 * up, 0.28, 0, 0, 0.23);
    read(s, up); s.arms = phonePair(0.02, 1.21 - 0.04 * up, -0.32, 0, taps(t, [0.15, 0.35, 0.9])); return s;
  } },
  sScroll: { dur: 11, seat: true, hold: 'phone', sided: true, fn: (t) => {
    // One hand on the phone, the other on the thigh.
    const up = ges(t, 0.3, 0.45), s = seated(t, 0.04, 0.3, -0.06, 0.04, 0.13, -0.02, 0.06);
    read(s, up); s.arms = [onThigh(-1, 0.24, 0.03), oneHand(0.06, 1.2 - 0.05 * up, -0.31, taps(t, [0.1, 0.6, 0.66, 0.85]))]; return s;
  } },
  sVideo: { dur: 10, seat: true, hold: 'wide', fn: (t) => {
    const up = ges(t, 0.75, 0.85), s = seated(t, 0.03, 0.3, 0.05, 0.04, 0.14, 0.08, 0);
    read(s, up, 0.5); s.look![0] -= 0.08; s.arms = pair(0.02, 1.27 - 0.04 * up, -0.33, 0.085); return s;
  } },
  sBook: { dur: 12, seat: true, hold: 'book', fn: (t) => {
    const up = ges(t, 0.7, 0.82), s = seated(t, 0.08, 0.28, 0, 0, 0.11);
    read(s, up, 0.5); s.look![1] += 0.08 * drift(t, 3, 3) * (1 - up);
    s.arms = pair(0, 1.2 - 0.04 * up, -0.34, 0.13); return s;
  } },
  sCall: { dur: 10, seat: true, hold: 'phone', fn: (t) => {
    const s = seated(t, 0.12, 0.25, -0.1, 0, 0.15, 0.03, -0.02);
    s.look = [0.12 + 0.06 * taps(t, [0.2, 0.26, 0.6]), 0.4 * drift(t, 11), -0.1]; s.arms = [onThigh(-1, 0.26, 0.03), ear]; return s;
  } },
  sCross: { dur: 11, seat: true, flip: true, sided: true, fn: (t) => {
    const [a, b] = glance(t), s = seated(t, 0.1, 0.35, 0.2 * b, 0.05);
    crossLeg(s); s.look = [0.14, a, 0.04]; s.arms = [onCross(0.14, 0.56), onCross(0.04, 0.6)]; return s;
  } },
  sLean: { dur: 10, seat: true, flip: true, sided: true, fn: (t) => {
    // Forearms on the thighs, hands loosely together.
    const [a, b] = glance(t, 0.6), s = seated(t, 0.42 + 0.03 * drift(t, 6), 0.25, 0.2 * b, 0, 0.2, 0.02, -0.03);
    s.look = [0.1, a, 0];
    const y = ctx.seat + 0.24;
    s.arms = [-1, 1].map((sx): ArmSpec => ({ at: [sx * 0.05, y + (sx > 0 ? 0.015 : 0), -0.47], pole: [0.5, -1, 0.1], world: true, aim: [[-0.5, -0.5, -0.7], [-0.8, -0.3, 0], 0.8], curl: 0.6 })) as Spec['arms']; return s;
  } },
  sBag: { dur: 11, seat: true, worn: 'lap', sided: true, fn: (t) => {
    // Both forearms resting over a bag on the lap.
    const [a, b] = glance(t, 0.7), s = seated(t, 0.1, 0.3, 0.15 * b, 0, 0.12, 0.06, -0.02);
    s.pelvis = [-0.1, 0, 0]; s.look = [0.08, a, 0.03];
    const [x, y, z] = LAP_BAG.at, h = LAP_BAG.half;
    s.arms = [
      { at: [x + 0.02, y + 0.02, z - h[2] - 0.045], bone: B.pelvis, pole: [0.6, -0.8, 0.2], aim: [[-1, -0.1, 0.1], [0, 0, 1], 0.8], curl: 0.5 },
      { at: [x - 0.02, y + h[1] + 0.025, z - 0.01], bone: B.pelvis, pole: [0.6, -0.8, 0.2], aim: [[-1, -0.2, -0.3], [0, -1, 0.2], 0.8], curl: 0.5 },
    ]; return s;
  } },
  sUpright: { dur: 11, seat: true, flip: true, sided: true, fn: (t) => {
    const [a, b] = glance(t), s = seated(t, 0.12, 0.3, 0.25 * b, 0.03, 0.11, 0.06, -0.02);
    s.look = [0.1, a, 0.03]; s.arms = lapHands(); return s;
  } },
  sEasy: { dur: 12, seat: true, flip: true, sided: true, fn: (t) => {
    // Sitting back, one foot out, a hand on each thigh.
    const [a, b] = glance(t, 0.7), s = seated(t, -0.06, 0.32, 0.2 * b, 0.05, 0.16, 0.12, 0.02);
    s.look = [0.05, a, 0.04]; s.arms = [onThigh(-1, 0.28, 0.01), onThigh(1, 0.2, 0.05)]; return s;
  } },
  sFold: { dur: 11, seat: true, flip: true, sided: true, fn: (t) => {
    const [a, b] = glance(t), s = seated(t, 0, 0.3, 0.2 * b, 0.03, 0.15, 0.1, 0.06);
    s.look = [0.06, a, 0.03]; s.arms = folded(); return s;
  } },
  sChat: { dur: 10, seat: true, flip: true, sync: true, fn: (t) => {
    // Turned a little to the neighbour on the right, one hand lifting from the lap now and then.
    const g = ges(t, 0.15, 0.45), k = taps(t, [0.25, 0.33]), s = seated(t, 0.14, 0.3, -0.18, 0, 0.13, 0.07, -0.02);
    s.look = [0.1 + 0.05 * k, mix1(-0.25, -0.75, ges(t, 0.05, 0.8)), -0.03];
    const rest = onThigh(-1, 0.22, 0.05), lift = onThigh(-1, 0.26, 0.02);
    s.arms = [{ ...rest, at: [rest.at![0], mix1(rest.at![1], lift.at![1], g), mix1(-0.1, -0.2 - 0.02 * k, g)], aim: [[-0.5, mix1(-0.15, 0.2, g), -1], [mix1(-0.2, -0.9, g), mix1(-1, 0.4, g), 0], 0.8] }, onThigh(1, 0.24, 0.04)];
    return s;
  } },
  sListen: { dur: 10, seat: true, flip: true, sync: true, fn: (t) => {
    const s = seated(t, 0.16, 0.32, -0.15, 0.03, 0.12, -0.02, 0.08);
    s.look = [0.14 + 0.08 * taps(t, [0.3, 0.36, 0.6]), mix1(-0.7, -0.25, ges(t, 0.8, 0.9)), -0.03];
    s.arms = [onThigh(-1, 0.3, 0.02), onThigh(1, 0.2, 0.08)]; return s;
  } },
  sDrink: theirs('restDrink'),
} satisfies Record<string, Commute>;
export type CommuteName = keyof typeof COMMUTE;

export const commuteAct = (n: CommuteName): Commute => COMMUTE[n];
const turned = new Map<CommuteName, Act>();
/** The same act looking the other way, for those whose hands rule out a mirror. */
function otherWay(n: CommuteName): Act {
  let a = turned.get(n);
  if (!a) {
    const c: Commute = COMMUTE[n];
    a = { ...c, fn: (t, h, f) => {
      const s = c.fn(t, h, f);
      if (s.look) s.look = [s.look[0], -s.look[1], -s.look[2]];
      if (s.spine) s.spine = [s.spine[0], -s.spine[1], s.spine[2]];
      if (s.chest) s.chest = [s.chest[0], -s.chest[1], s.chest[2]];
      return s;
    } };
    turned.set(n, a);
  }
  return a;
}
/** `h` is the seat height in the body's own units. `flip` mirrors the act, or only its gaze when the hands are full. */
export function bakeCommute(n: CommuteName, flip: boolean, h: number): Baked {
  const c: Commute = COMMUTE[n];
  if (flip && !c.flip && c.sided) return bakeAct('c:' + n + '~', otherWay(n), false, h, 0.44, 20);
  return bakeAct('c:' + n, c, flip, h, 0.44, 20);
}
export const seatOf = (h: number) => Math.round(Math.min(0.6, Math.max(0.15, h)) * 20) / 20;
