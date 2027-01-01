/** Spectators: mostly calm watching, some filming, and cheers that run through the whole body. */
import { B, eul, mix3, type V3 } from '../rig';
import { behind, ch, ctx, idleBase, into, onThigh, phonePair, PROP, sec, sitBase, wristHold, type Clips, type Stance } from './body';
import { bump, clamp01, drift, ease, env, hash, mix1, reachY, S, sm, TAU, wrap, type ArmSpec, type Spec } from './core';

/** 0..1 beat whose tempo and strength wander over the loop. Peaks sharply. */
export function beat(t: number, n: number, seed: number) {
  const x = n * t + 0.3 * S(TAU * (t + hash(seed))) + 0.12 * S(TAU * (2 * t + hash(seed + 1)));
  const u = wrap(x), i = Math.floor(x - u + 0.5), amp = 0.7 + 0.3 * hash(((i % n) + n) % n + seed * 7);
  return amp * (u < 0.4 ? sm(0, 0.4, u) : 1 - sm(0.4, 1, u));
}
/** Clap opening 0 (contact) .. 1, fast in and slower out. */
function clapOpen(t: number, n: number, seed: number) {
  const x = n * t + 0.3 * S(TAU * (t + hash(seed)));
  const u = wrap(x), i = ((Math.floor(x - u + 0.5) % n) + n) % n, amp = 0.75 + 0.25 * hash(i + seed);
  // Palms stay together for a moment so baked frames catch the contact.
  return u > 0.86 ? 0 : amp * (u < 0.5 ? S((u / 0.5) * Math.PI * 0.5) : 1 - ((u - 0.5) / 0.36) ** 2);
}
/** Open palms, elbows by the ribs; one hand does most of the travelling. */
function clapArms(s: Spec, t: number, n: number, y: number, z: number, e: number, seed: number): [ArmSpec, ArmSpec] {
  const o = clapOpen(t, n, seed), cx = 0.02 + 0.02 * drift(t, seed), dy = 0.02 * drift(t, seed + 3);
  const arm = (side: 0 | 1, open: number): ArmSpec => {
    const sx = side ? 1 : -1;
    return into(s.arms[side], ch(cx + sx * open, y + dy + (side ? 0.01 : 0), z - (side ? 0.01 : 0), { pole: [0.25, -1, 0.3], aim: [[0, 0.7, -0.7], [-1, 0, 0], 1], curl: 0 }), e);
  };
  return [arm(0, 0.012 + 0.04 * o), arm(1, 0.012 + 0.09 * o)];
}

/**
 * Arm thrown up in a V with the palm open, as fans at the National Stadium do. `e` raises it from `rest`,
 * `spread` opens it sideways, `bend` folds the elbow and `fwd` tips it forward.
 */
function up(rest: ArmSpec, e: number, spread: number, bend: number, curl = 0.05, fwd = 0, tw = 1.0): ArmSpec {
  const k = clamp01(e);
  return { sw: mix1(rest.sw ?? 0.05, 2.8 - fwd, k), ab: mix1(rest.ab ?? 0.08, spread, k * k), el: mix1(rest.el ?? 0.3, bend, k) + 0.8 * S(Math.PI * k), tw: mix1(rest.tw ?? 0.4, tw, k), wr: 0, wf: 0, curl: mix1(0.4, curl, k), hang: 0.5, sh: [0, 0.025 * k, 0] };
}
/** Seated arm rising from the lap. */
const sitUp = (s: Spec, side: 0 | 1, e: number, spread: number, bend: number, curl = 0.05, fwd = 0.1, tw = 1.0): ArmSpec =>
  into(up({ sw: 0.3, ab: 0.1, el: 1.1, tw: 0.5 }, e, spread, bend, curl, fwd, tw), s.arms[side], 1 - sm(0, 0.3, e));

/** Standing fan. `dip` bends the knees, `side` shifts the hips, `twist` and `arch` move the trunk. */
function fanStand(t: number, st: Stance, dip: number, side: number, twist: number, arch: number, seed: number, tiptoe = 0): Spec {
  const s = idleBase(t, 0.5, st);
  if (tiptoe) s.feet = s.feet.map((f, i) => ({ ...f, pitch: -tiptoe * (i ? 0.85 : 1) })) as Spec['feet'];
  const pel: [number, number, number] = [0.03 + dip * 1.5 - arch * 0.3, twist * 0.35 + s.pelvis![1] * 0.5, -side * 1.2 + s.pelvis![2] * 0.5];
  const r: V3 = [s.root[0] * 0.6 + side, 0, 0.01 + dip * 0.6];
  const qp = eul(...pel);
  r[1] = Math.min(reachY(r, qp, s.feet[0], 0, 0.998), reachY(r, qp, s.feet[1], 1, 0.998)) - dip;
  s.root = r; s.pelvis = pel;
  s.spine = [dip * 1.2 - arch * 0.5, twist * 0.3, side * 1.5];
  s.chest = [0.02 + dip - arch * 0.6, twist * 0.5, side * 1.2];
  s.look = [0.05 - arch * 1.2, twist + 0.2 * drift(t, seed + 2), side];
  return s;
}
function fanSit(t: number, lean: number, twist: number, roll: number, seed: number): Spec {
  const s = sitBase(t);
  s.pelvis = [-0.1 + lean * 0.4, twist * 0.2, roll * 0.3];
  s.spine = [0.14 + lean * 0.4, twist * 0.4, roll * 0.5]; s.chest = [0.08 + lean * 0.3, twist * 0.5, roll * 0.5];
  s.look = [0.06 - 0.4 * Math.max(0, -lean), twist + 0.2 * drift(t, seed + 2), roll * 0.5];
  return s;
}
/** Following action along the track: one long sweep, then an unhurried return. */
const sweep = (t: number, amp: number, dir = 1) => { const u = wrap(t); return dir * amp * (2 * (ease(0.05, 0.55, u) - ease(0.68, 0.97, u)) - 1) + 0.05 * drift(u, amp * 31, 2); };
/** A calm watcher whose trunk trails the head. */
function watcher(t: number, st: Stance, amp: number, dir = 1, w = 1): [Spec, number] {
  const s = idleBase(t, w, st), a = sweep(t, amp, dir), b = sweep(t - sec(0.3), amp, dir);
  s.spine![1] = b * 0.2; s.chest![1] = b * 0.35; s.look = [0.07, a, 0.03 * b];
  return [s, a];
}

/** Phone held up in both hands, elbows in. `e` 0 lowers it to the chest to check the screen. */
export function filmArms(e: number, y = 1.52, z = -0.34, x = 0.02): [ArmSpec, ArmSpec] {
  const lo = phonePair(x);
  return [0, 1].map((i) => {
    const l = lo[i]!, hi: V3 = [x + (i ? 0.04 : -0.045), y, z];
    return ch(...mix3(l.at!, hi, e), { pole: mix3(l.pole!, [0.2, -1, 0.1], e), aim: [mix3(l.aim![0], [-0.3, 1, -0.2], e), mix3(l.aim![1], [-0.8, 0, 0.5], e), 0.8], curl: 0.6 });
  }) as [ArmSpec, ArmSpec];
}
/** Phone held up in the right hand only. */
export const filmOne = (e: number, hi: V3): ArmSpec => ch(...mix3([0.06, 1.18, -0.29], hi, e), { pole: [0.3, -1, 0.1], aim: [[-0.2, mix1(0.4, 1, e), mix1(-0.8, -0.2, e)], [-0.6, mix1(0.8, 0, e), 0.6], 0.8], curl: 0.6, soft: 0.4 });
const burst = (t: number, a: number, c: number, lag = 0) => env(t - sec(lag), a, a + sec(0.55), c, c + sec(0.7));
const openHand = (s: Spec, side: 0 | 1, y: number, e: number): ArmSpec => into(s.arms[side], ch((side ? 1 : -1) * 0.2, y, -0.3, { pole: [0.3, -0.8, 0.8], aim: [[-0.2, 0.3, -1], [-0.7, 0.7, 0], 1], curl: 0.35 }), e);

export const FANS: Clips = {
  cheer: { dur: 8, frames: 63, fn: (t) => { // both arms in a V in two bursts, bouncing through the knees
    const p = beat(t, 10, 1), q = beat(t - sec(0.1), 10, 1), w = S(TAU * 3 * t);
    const two = (lag: number) => burst(t, 0.03, 0.33, lag) + burst(t, 0.58, 0.78, lag), e = two(0), e2 = two(0.1);
    const s = fanStand(t, 0, 0.06 * (1 - p) * e, 0.03 * w * e, 0.15 * w * e, (0.08 + 0.1 * p) * e, 1, 0.25 * p * e);
    s.arms = [up(s.arms[0], e2, 0.4 + 0.15 * q, 0.1 + 0.35 * (1 - q)), up(s.arms[1], e, 0.45 + 0.15 * p, 0.1 + 0.35 * (1 - p))]; return s;
  } },
  cheer2: { dur: 6, frames: 63, fn: (t) => { // fist pumps, then the arm comes all the way down
    const p = beat(t, 9, 5), e = burst(t, 0.03, 0.55), b = burst(t, 0.02, 0.55);
    const s = fanStand(t, 3, 0.05 * (1 - p) * b, -0.02 * b, 0.3 * b * (0.4 + 0.6 * p), 0.1 * p * b - 0.08 * (1 - p) * b, 5, 0.15 * p * b);
    s.arms = [{ ...s.arms[0], sw: 0.05 + 0.15 * b, el: 0.3 + 0.8 * b, curl: 0.4 + 0.5 * b }, up(s.arms[1], e, 0.4, 0.2 + 1.0 * (1 - p), 1, 0.2 + 0.6 * (1 - p), 0.4)]; return s;
  } },
  cheer3: { dur: 6, frames: 63, fn: (t) => { // one-arm wave
    const w = S(TAU * (9 * t + 0.3 * S(TAU * t))), e = burst(t, 0.05, 0.55), l = burst(t, 0.05, 0.55, 0.1);
    const s = fanStand(t, 1, 0.015 * (0.5 + 0.5 * w) * l, -0.04 * l + 0.01 * w * l, 0.2 * l, 0.1 * l, 6, 0.12 * l);
    s.arms = [{ ...s.arms[0], ab: 0.08 + 0.1 * l, el: 0.3 + 0.3 * l }, up(s.arms[1], e, 0.35 + 0.3 * w, 0.35)]; return s;
  } },
  cheer4: { dur: 7, frames: 63, fn: (t) => { // both arms sway overhead with the whole trunk
    const w = S(TAU * (5 * t + 0.2 * S(TAU * t))), e = burst(t, 0.05, 0.55), e2 = burst(t, 0.05, 0.55, 0.12);
    const s = fanStand(t, 0, 0.02 * e, 0.06 * w * e, 0.1 * w * e, 0.1 * e, 7);
    s.spine![2] = -0.12 * w * e; s.chest![2] = -0.1 * w * e;
    s.arms = [up(s.arms[0], e2, 0.4 - 0.25 * w, 0.2), up(s.arms[1], e, 0.4 + 0.25 * w, 0.2)]; return s;
  } },
  cheer6: { dur: 6, frames: 63, fn: (t) => { // leans in and urges on with both fists
    const p = beat(t, 8, 8), q = beat(t + 0.05, 8, 9), e = burst(t, 0.05, 0.7);
    const s = fanStand(t, 3, (0.03 + 0.02 * p) * e, 0.02 * drift(t, 8, 2), 0.2 * (p - q) * e, -0.2 * e, 8);
    s.look![0] = 0.05;
    const fist = (side: 0 | 1, v: number): ArmSpec => into(s.arms[side], ch((side ? 1 : -1) * 0.17, 1.4 + 0.2 * v, -0.4 - 0.08 * v, { pole: [0.3, -1, 0.2], curl: 1 }), e);
    s.arms = [fist(0, p), fist(1, q)]; return s;
  } },
  clap: { dur: 4.5, frames: 63, fn: (t) => {
    const n = beat(t, 4, 3), s = fanStand(t, 2, 0.012 * n, 0.02 * drift(t, 3), 0.1 * drift(t, 4), 0.03, 3);
    s.arms = clapArms(s, t, 9, 1.24, -0.3, 1, 3); return s;
  } },
  clap2: { dur: 6, frames: 63, fn: (t) => {
    const e = burst(t, 0.03, 0.7), s = fanStand(t, 1, 0.01 * e, 0.02 * drift(t, 5), 0.1 * e, 0.06 * e, 4);
    s.arms = clapArms(s, t, 11, 1.36, -0.3, e, 4); return s;
  } },

  // ---- calm watching
  film: { dur: 9, frames: 56, prop: PROP.phone, fn: (t) => { // filming the race
    const e = 1 - env(t, 0.72, 0.8, 0.88, 0.97), [s, a] = watcher(t, 3, 0.4, 1, 0.5);
    s.chest = [0.08 * (1 - e), a * 0.6, 0]; s.look = [0.55 * (1 - e), a * e, 0];
    s.arms = filmArms(e); return s;
  } },
  film2: { dur: 8, frames: 56, prop: PROP.phone, fn: (t) => { // filming one-handed over the heads in front
    const e = 1 - env(t, 0.7, 0.8, 0.86, 0.97), [s, a] = watcher(t, 1, 0.35, -1, 0.6);
    s.chest = [0.06 * (1 - e) - 0.02, a * 0.5, 0]; s.look = [mix1(0.55, -0.1, e), a * e, 0];
    s.arms[1] = filmOne(e, [0.1, 1.78, -0.38]); return s;
  } },
  watch: { dur: 10, frames: 56, fn: (t) => watcher(t, 1, 0.6)[0] }, // arms loose, following the action
  watch2: { dur: 10, frames: 56, fn: (t) => { // leaning in, brief point
    const [s, a] = watcher(t, 3, 0.5, -1, 0.9), e = env(t, 0.4, 0.48, 0.62, 0.72);
    s.spine![0] = 0.1; s.chest![0] = 0.12; s.look![0] = 0.1;
    s.arms[1] = into(s.arms[1], ch(0.25 - a * 0.3, 1.45, -0.55, { pole: [0.4, -1, 0.2], curl: 0.6 }), e); return s;
  } },
  watch3: { dur: 11, frames: 56, fn: (t) => { // shades the eyes for a while
    const [s] = watcher(t, 2, 0.5, 1, 0.9), e = env(t, 0.2, 0.28, 0.5, 0.6);
    s.look![0] = 0.03;
    s.arms[1] = into(s.arms[1], { at: [0.04, 1.66, -0.14], bone: B.head, pole: [0.6, -1, -0.2], aim: [[-1, 0.1, -0.3], [0, -1, 0.2], 0.9], curl: 0.2, soft: 0.4 }, e); return s;
  } },
  watch4: { dur: 10, frames: 48, fn: (t) => { const [s] = watcher(t, 0, 0.55, -1); s.arms = behind(); return s; } },
  watch5: { dur: 9, frames: 56, fn: (t) => { // turns to say something to a neighbour
    const [s, a] = watcher(t, 2, 0.5), e = env(t, 0.55, 0.63, 0.8, 0.9), b = bump(t, 0.64, 0.69) + bump(t, 0.72, 0.77);
    s.chest![1] = mix1(s.chest![1]!, 0.35, e); s.chest![2] += 0.05 * e; s.look = [0.06, mix1(a, 1.0, e), 0.05 * e];
    s.arms[0] = openHand(s, 0, 1.15 - 0.04 * b, e); return s;
  } },
  watch6: { dur: 10, frames: 56, fn: (t) => { // tense: hand at the chin, the other arm across below it
    const [s] = watcher(t, 1, 0.4, 1, 0.8); s.look![2] = 0.04;
    s.arms = [ch(0.08, 1.1, -0.2, { pole: [0.3, -1, 0.3], aim: [[-1, 0, -0.1], [0, -0.5, 1], 0.8], curl: 0.5 }), { at: [0.03, 1.49, -0.12], bone: B.head, pole: [0.1, -1, -0.3], aim: [[-0.3, 1, 0.2], [-0.2, 0, 1], 0.9], curl: 0.7 }]; return s;
  } },
  watch7: { dur: 10, frames: 48, fn: (t) => { const [s] = watcher(t, 3, 0.55); s.arms = wristHold(); return s; } },

  // ---- seated
  sitCheer: { dur: 6, frames: 63, seat: true, fn: (t) => {
    const p = beat(t, 8, 11), q = beat(t - sec(0.08), 8, 11), e = burst(t, 0.03, 0.7), e2 = burst(t, 0.03, 0.7, 0.1), w = S(TAU * 2 * t);
    const s = fanSit(t, mix1(0.1, -0.15 - 0.1 * p, e), 0.2 * w * e, 0.08 * w * e, 11);
    s.arms = [sitUp(s, 0, e2, 0.4 + 0.1 * q, 0.2 + 0.5 * (1 - q)), sitUp(s, 1, e, 0.45 + 0.1 * p, 0.15 + 0.5 * (1 - p))]; return s;
  } },
  sitCheer2: { dur: 6, frames: 63, seat: true, fn: (t) => {
    const p = beat(t, 8, 13), e = burst(t, 0.03, 0.7), s = fanSit(t, mix1(0.12, -0.05 - 0.15 * p, e), 0.3 * e * (0.5 + 0.5 * p), 0.1 * e, 13);
    s.arms = [s.arms[0], sitUp(s, 1, e, 0.4, 0.2 + 1.0 * (1 - p), 1, 0.2 + 0.5 * (1 - p), 0.4)]; return s;
  } },
  sitClap: { dur: 6, frames: 63, seat: true, fn: (t) => {
    const e = burst(t, 0.03, 0.7), s = fanSit(t, 0.1 + 0.08 * e, 0.05, 0, 14);
    s.arms = clapArms(s, t, 11, 1.3, -0.32, e, 14); return s;
  } },
  sitFilm: { dur: 9, frames: 48, seat: true, prop: PROP.phone, fn: (t) => {
    const a = sweep(t, 0.35), e = 1 - env(t, 0.75, 0.83, 0.9, 0.98), s = fanSit(t, 0.1 + 0.1 * (1 - e), a * 0.6, 0, 15);
    s.look = [0.5 * (1 - e), a * e, 0];
    s.arms = filmArms(e, 1.5, -0.36); return s;
  } },
  sitLean: { dur: 10, frames: 44, seat: true, fn: (t) => { // elbows on knees
    const a = sweep(t, 0.45), s = fanSit(t, 0.5 + 0.06 * drift(t, 16), a * 0.3, 0, 16); s.root = [s.root[0], s.root[1], -0.03];
    s.look = [0.04, a, 0];
    s.feet = s.feet.map((f, i) => ({ ...f, x: (i ? 1 : -1) * 0.19, pole: [(i ? 1 : -1) * 0.4, 1, -0.6] as V3 })) as Spec['feet'];
    const y = ctx.seat + 0.24;
    s.arms = [{ at: [-0.05, y, -0.44], pole: [0.5, -1, 0], curl: 0.6 }, { at: [0.05, y + 0.01, -0.45], pole: [0.5, -1, 0], curl: 0.6 }]; return s;
  } },
  sitWatch: { dur: 10, frames: 44, seat: true, fn: (t) => { // upright and attentive
    const a = sweep(t, 0.55, -1), s = fanSit(t, 0.05 + 0.08 * drift(t, 17), a * 0.4, 0.03, 17); s.look = [0.08, a, 0];
    s.arms = [onThigh(-1, 0.3), onThigh(1, 0.22, 0.04)]; return s;
  } },
  sitTalk: { dur: 9, frames: 48, seat: true, fn: (t) => { // chatting with the next seat
    const e = env(t, 0.3, 0.4, 0.7, 0.8), b = bump(t, 0.45, 0.5) + bump(t, 0.56, 0.61), s = fanSit(t, 0.1, -0.45 * e, -0.06 * e, 18);
    s.look = [0.06, mix1(sweep(t, 0.3), -1.0, e), -0.05 * e];
    s.arms[1] = openHand(s, 1, 1.25 - 0.04 * b, e); return s;
  } },
  sitBack: { dur: 11, frames: 40, seat: true, fn: (t) => { // slouched back, legs stretched out
    const a = sweep(t, 0.4), s = fanSit(t, -0.2, a * 0.3, 0.05, 19); s.pelvis![0] = -0.3; s.chest![0] = 0.2; s.look = [0.05, a, 0.05];
    s.feet = s.feet.map((f, i) => ({ ...f, f: f.f + 0.12 + 0.04 * i })) as Spec['feet']; return s;
  } },
};
