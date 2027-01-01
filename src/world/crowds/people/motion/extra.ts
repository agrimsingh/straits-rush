/** Remaining clips carried over from the first motion set. */
import { B, BIND, mix3, qmul, qx, qy, type V3 } from '../rig';
import { ch, gaze, idleBase, into, onThigh, phoneArm, PROP, sec, sitBase, wristHold, type Clips } from './body';
import { breath, bump, drift, env, keys, mix1, onTrunk, S, sm, TAU, type ArmSpec, type FootSpec, type Spec } from './core';
import { slouch } from './actions';
import { filmArms, filmOne } from './fans';

export const UMB_GRIP: V3 = [0.17, 1.13, -0.22];
// Fingers forward, thumb up, so the shaft runs through the fist.
const umbArm = (): ArmSpec => ch(...UMB_GRIP, { pole: [0.3, -1, 0.8], handQ: qmul(qy(0.25), qx(1.5)) });

/** Right hand around a cup, placing the near rim at `rim`. `tip` rolls the cup toward the drinker. */
const cup = (rim: V3, lift: number, tip: number): ArmSpec => ({ at: rim, tool: [-0.045, -0.08 + 0.03, -0.06], pole: [0.35 + 0.3 * lift, -1, 0.3 - 0.2 * lift], tw: 0.3 * tip, wr: 0.2 * tip, curl: 0.9, soft: 0.3 });
/** Lift, sip with the head tipping back, lower. */
function sip(s: Spec, t: number, at: number, rest: V3) {
  const lift = env(t, at, at + sec(0.9), at + sec(2.1), at + sec(3.1)), tip = env(t, at + sec(0.6), at + sec(1.5), at + sec(1.9), at + sec(2.6));
  const l = s.look!;
  s.look = [mix1(l[0], 0.08 - 0.4 * tip, lift), l[1] * (1 - lift), l[2] * (1 - lift)];
  s.chest![1] *= 1 - lift; s.spine![1] *= 1 - lift; s.chest![0] -= 0.06 * tip;
  const mouth = onTrunk(s, B.head, [0.01, 1.52, -0.13]);
  const c = mix3(onTrunk(s, B.chest, [rest[0], rest[1] + 0.06, rest[2] + 0.03]), mouth, lift);
  c[2] -= 0.04 * S(Math.PI * lift);
  s.arms[1] = cup(c, lift, tip);
  return s;
}
const held = (t: number, K: [number, number][]) => keys(t, K, sec(0.9));

export const EXTRA: Clips = {
  hunch: { dur: 5, frames: 32, fn: (t) => { // caught in the rain
    const s = idleBase(t, 0.8, 2); s.spine = [0.14, 0, s.spine![2]]; s.chest = [0.24, 0.1 * drift(t, 3), 0]; s.look = [0.3, 0.3 * drift(t, 4), 0];
    s.arms = [ch(0.12, 1.14, -0.18, { pole: [0.45, -1, 0.1], aim: [[-1, 0.1, 0.5], [0, -0.1, 1], 0.8], curl: 1 }), ch(0.08, 1.7, -0.14, { pole: [0.8, -0.3, -0.5], aim: [[-0.6, 0.3, -0.7], [0, -1, 0.2], 1], curl: 0.5 })]; return s;
  } },
  ride: { dur: 8, fn: (t) => { const s = idleBase(t, 0.3); s.arms[1] = ch(0.33, 1.0, -0.3, { pole: [0.4, -1, 0.5] }); s.look = [0.05, 0.15, 0]; return s; } },
  photo: { dur: 8, frames: 56, prop: PROP.phone, fn: (t) => { // frames a shot with both hands, checks it, reframes
    const s = idleBase(t, 0.5, 0), e = 1 - env(t, 0.6, 0.7, 0.84, 0.95), a = held(t, [[0.02, 0.2], [0.3, -0.15], [0.9, 0.05]]);
    s.spine![1] = a * 0.3; s.chest = [0.08 * (1 - e), a * 0.6, 0]; s.look = [mix1(0.55, -0.03, e), a * e, 0];
    s.arms = filmArms(e, 1.52 + 0.01 * drift(t, 2), -0.33); return s;
  } },
  photo2: { dur: 9, frames: 56, prop: PROP.phone, fn: (t) => { // a quick one-handed shot
    const s = idleBase(t, 0.7, 2), e = 1 - env(t, 0.62, 0.72, 0.86, 0.97), a = held(t, [[0.05, -0.2], [0.35, 0.15]]) * e;
    s.chest = [0.08 * (1 - e), a * 0.5, 0]; s.look = [mix1(0.55, -0.05, e), a, 0];
    s.arms[1] = filmOne(e, [0.08, 1.55, -0.36]); return s;
  } },
  photo3: { dur: 9, frames: 56, prop: PROP.phone, fn: (t) => { // held high in both hands, then lowered to check
    const s = idleBase(t, 0.6, 3), e = 1 - env(t, 0.55, 0.66, 0.84, 0.96), a = held(t, [[0.05, 0.3], [0.3, -0.1]]) * e;
    s.chest = [mix1(0.1, -0.04, e), a * 0.6, 0]; s.look = [mix1(0.55, -0.2, e), a, 0];
    s.arms = filmArms(e, 1.72, -0.38); return s;
  } },
  selfie: { dur: 8, frames: 56, prop: PROP.phone, fn: (t) => { // arm out and up, other hand at the cheek
    const s = idleBase(t, 0.6, 1), g = env(t, 0.15, 0.25, 0.6, 0.72), a = held(t, [[0.1, 0], [0.45, 1], [0.8, 0.3]]);
    s.spine![1] = -0.06; s.chest = [-0.03, -0.12 - 0.08 * a, 0.04]; s.look = [-0.15, -0.35 - 0.1 * a, 0.1 + 0.06 * a];
    s.arms = [into(s.arms[0], { at: [-0.1, 1.52, -0.1], bone: B.head, pole: [0.3, -1, 0], tw: 0.6, curl: 0.5 }, g), filmOne(1, [0.24 + 0.04 * a, 1.7, -0.46])]; return s;
  } },
  selfie2: { dur: 9, frames: 56, prop: PROP.phone, fn: (t) => { // takes one, checks it, tries another angle
    const s = idleBase(t, 0.6, 0), e = 1 - env(t, 0.5, 0.6, 0.75, 0.86), a = held(t, [[0.05, 0], [0.6, 1]]);
    s.chest = [mix1(0.08, -0.03, e), 0.1 * e, -0.04 * e]; s.look = [mix1(0.55, -0.1, e), -0.2 * e, -0.1 * e * (a - 0.5)];
    s.arms[1] = filmOne(e, [0.16 + 0.1 * a, 1.6 + 0.08 * a, -0.48]); return s;
  } },
  lean: { dur: 10, frames: 56, fn: (t) => {
    // Surface 0.25 m behind the origin; shoulders rest on it, feet step out.
    const br = breath(t, 3, 5) - 0.4, sh = keys(t, [[0.1, 1], [0.55, -0.8]], sec(1.2)), g = env(t, 0.62, 0.7, 0.8, 0.9);
    const w = wristHold(0.92).map((a): ArmSpec => ({ ...a, chest: false, bone: B.pelvis }));
    return { root: [0.02 * sh, 0.915, 0.06], pelvis: [-0.2, 0.05 * sh, 0.04 * sh], spine: [-0.02, 0, -0.03 * sh], chest: [0.1 - 0.03 * br, 0.05 * sh, 0], neck: 0.12,
      look: [0.1 + 0.3 * g, gaze(t, 0.6, 4) * (1 - g), 0.03 * sh],
      arms: [w[0], { ...w[1], at: [w[1].at![0] + 0.06 * g, w[1].at![1] + 0.03 * g, w[1].at![2]] }],
      feet: [{ x: -0.1, f: 0.24, yaw: 0.12 }, { x: 0.12, f: 0.17, yaw: -0.22 }] };
  } },
  pray: { dur: 10, fn: (t) => {
    const s = idleBase(t, 0.1); const bow = 0.12 * env(t, 0.3, 0.45, 0.6, 0.75);
    s.spine = [0.02 + bow * 0.5, 0, 0]; s.chest = [0.05 + bow * 0.5, 0, 0]; s.look = [0.25 + bow * 1.5, 0, 0];
    s.feet = [{ x: -0.09, f: 0, yaw: 0.08 }, { x: 0.09, f: 0, yaw: -0.08 }];
    s.arms = [ch(-0.025, 1.27, -0.22, { pole: [1, -0.8, 0.3], handQ: qmul(qy(0.1), qx(2.6)) }), ch(0.025, 1.27, -0.22, { pole: [1, -0.8, 0.3], handQ: qmul(qy(-0.1), qx(2.6)) })]; return s;
  } },
  browse: { dur: 10, frames: 60, fn: (t) => { // scans a shelf, reaches out and turns something over
    const s = idleBase(t, 0.7, 1), r = env(t, 0.35, 0.45, 0.65, 0.76), l = env(t, 0.32, 0.44, 0.66, 0.8), turn = bump(t, 0.48, 0.62);
    const K: [number, number][] = [[0.02, 0.45], [0.16, -0.1], [0.8, -0.45]], Y: [number, number][] = [[0.02, -0.1], [0.16, 0.3], [0.8, 0.1]];
    const a = held(t, K);
    s.look = [mix1(held(t, Y), 0.3, l), mix1(a, -0.15, l), 0]; s.spine![0] += 0.06 * l; s.chest = [0.06 + 0.08 * l, a * 0.3, 0];
    s.arms[1] = into(s.arms[1], { at: [0.14, 1.22 + 0.06 * turn, -0.5 + 0.12 * turn], pole: [0.35, -1, 0.3], world: true, aim: [[-0.3, 0.1, -1], mix3([-0.5, -1, 0], [-1, 0.3, 0], turn), 0.8], curl: 0.5 }, r); return s;
  } },
  drink: { dur: 8, frames: 60, seat: true, prop: PROP.cup, fn: (t) => sip(sitBase(t), t, 0.3, [0.12, 1.18, -0.3]) },
  drink2: { dur: 9, frames: 60, seat: true, prop: PROP.cup, fn: (t) => { // slouched back, cup low over the knee, turned aside
    const s = slouch(t, 1.2, -0.08); s.pelvis![1] = -0.12; s.spine![1] = -0.12; s.chest![1] = -0.15; s.look![1] = -0.6 + 0.3 * drift(t, 23);
    s.feet = s.feet.map((f, i) => ({ ...f, x: (i ? 1 : -1) * 0.22, f: f.f + 0.08, pole: [(i ? 1 : -1) * 0.45, 1, -0.6] as V3 })) as Spec['feet'];
    s.arms[0] = onThigh(-1, 0.3, 0.0);
    return sip(s, t, 0.45, [0.14, 1.08, -0.32]);
  } },
  drink3: { dur: 8, frames: 60, seat: true, prop: PROP.cup, fn: (t) => { // leaning forward, talking to the left between sips
    const s = slouch(t, 0.3, 0.08); s.spine![0] += 0.14; s.spine![1] = 0.15; s.chest![1] = 0.2;
    s.look = [0.08 + 0.07 * (bump(t, 0.6, 0.65) + bump(t, 0.68, 0.73)), 0.75 + 0.2 * drift(t, 27), 0.05];
    s.feet = s.feet.map((f, i) => ({ ...f, x: (i ? 1 : -1) * 0.1, f: f.f - 0.06 * i })) as Spec['feet'];
    s.arms[0] = onThigh(-1, 0.32, 0.04);
    return sip(s, t, 0.12, [0.08, 1.24, -0.34]);
  } },
  drinkStand: { dur: 8, frames: 60, prop: PROP.cup, fn: (t) => sip(idleBase(t, 0.8, 1), t, 0.3, [0.15, 1.12, -0.28]) },
  kneel: { dur: 12, fn: (t) => {
    // Upright kneeling, sitting slightly back toward the heels.
    const bow = env(t, 0.35, 0.5, 0.65, 0.8), br = S(TAU * 3 * t);
    const foot = (sx: number): FootSpec => ({ x: sx * 0.1, f: -0.36, pitch: -2.7, lift: 0.0, toe: -2.9, pole: [sx * 0.1, -0.3, -1] });
    return { root: [0, 0.52, -0.02], pelvis: [0.02 + 0.2 * bow, 0, 0], spine: [0.04 + 0.15 * bow, 0, 0], chest: [0.06 - 0.015 * br + 0.1 * bow, 0, 0], look: [0.3 + 0.3 * bow, 0, 0],
      arms: [ch(-0.025, 1.25, -0.22, { pole: [1, -0.8, 0.3], handQ: qx(2.6) }), ch(0.025, 1.25, -0.22, { pole: [1, -0.8, 0.3], handQ: qx(2.6) })], feet: [foot(-1), foot(1)] };
  } },
  sidestep: { dur: 0.8, frames: 32, once: true, fn: sidestep(-1) },
  sidestepR: { dur: 0.8, frames: 32, once: true, fn: sidestep(1) },
  // Overlays, stored relative to the chest.
  ovPhone: { dur: 1, frames: 2, fn: () => { const s = idleBase(0, 0); s.root = BIND[0]!; s.pelvis = s.spine = s.chest = [0, 0, 0]; s.arms[1] = phoneArm({ at: [0.08, 1.18, -0.29] }); return s; } },
  ovUmb: { dur: 1, frames: 2, fn: () => { const s = idleBase(0, 0); s.root = BIND[0]!; s.pelvis = s.spine = s.chest = [0, 0, 0]; s.arms[1] = umbArm(); return s; } },
  ovBag: { dur: 1, frames: 2, fn: () => { const s = idleBase(0, 0); s.root = BIND[0]!; s.pelvis = s.spine = s.chest = [0, 0, 0]; s.arms[0] = { sw: 0.0, ab: 0.2, el: 0.12, tw: 0 }; return s; } },
};

function sidestep(dir: number) {
  return (t: number): Spec => {
    const s = idleBase(0, 0);
    const e = env(t, 0, 0.3, 0.6, 1), hop = S(Math.PI * Math.min(1, t * 1.6));
    // Body shifts toward `dir`, lead foot steps out, head glances back the other way.
    s.root = [dir * 0.09 * e, 0.9 + 0.035 * (1 - e) , 0];
    s.spine = [0.06 * e, -dir * 0.2 * e, -dir * 0.08 * e]; s.chest = [0.05, -dir * 0.25 * e, 0];
    s.look = [0.05, -dir * 1.0 * e, 0];
    const li = dir < 0 ? 0 : 1;
    s.feet[li] = { x: dir * (0.11 + 0.2 * e), f: 0.02, lift: 0.07 * hop * e, yaw: -dir * 0.3 };
    s.feet[1 - li] = { x: -dir * 0.11 + dir * 0.06 * sm(0.3, 0.8, t) * e, f: 0, yaw: dir * 0.15 };
    s.arms = [{ sw: 0.25 * e, ab: 0.12 + 0.25 * e, el: 0.3 + 0.8 * e }, { sw: 0.25 * e, ab: 0.12 + 0.25 * e, el: 0.3 + 0.8 * e }];
    return s;
  };
}

