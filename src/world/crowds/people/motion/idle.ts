/** Standing idles, after people waiting on MRT platforms and in hawker queues. */
import { B } from '../rig';
import { behind, ch, gaze, gripStrap, idleBase, into, onHip, phonePair, pocket, PROP, sec, shuffle, wristHold, type Clips } from './body';
import { bump, clamp01, drift, keys, mix1, settle, type ArmSpec, type Spec } from './core';

/** Gesture envelope and the same envelope trailing by `lag` seconds. */
const g2 = (t: number, a: number, c: number, up = 0.6, down = 0.75, lag = 0.15): [number, number] => {
  const f = (x: number) => settle(x, a, a + sec(up), c, c + sec(down), 0.04);
  return [f(t), f(t - sec(lag))];
};
const addLook = (s: Spec, p: number, y: number, r: number, e: number) => { const l = s.look!, k = clamp01(e); s.look = [mix1(l[0], p, k), mix1(l[1], y, k), mix1(l[2], r, k)]; };
const turn = (s: Spec, yaw: number, pitch = 0) => { s.spine![1] += yaw * 0.4; s.chest![1] += yaw * 0.6; s.spine![0] += pitch * 0.5; s.chest![0] += pitch * 0.5; };
/** A loose arm that answers a movement elsewhere a moment later. */
const loose = (s: Spec, side: 0 | 1, sw = 0, el = 0, tw = 0): ArmSpec => { const a = s.arms[side]; return { ...a, sw: a.sw! + sw, el: a.el! + el, tw: a.tw! + tw }; };
/** Head turns through held headings with the trunk following. */
function scan(s: Spec, t: number, K: [number, number][], pitch: number, follow = 0.5) {
  const a = keys(t, K, sec(0.6)), b = keys(t - sec(0.25), K, sec(0.9));
  s.look = [pitch + 0.04 * drift(t, K[0]![1] * 10), a, 0.03 * b];
  s.spine![1] = b * follow * 0.4; s.chest![1] = b * follow * 0.6;
  return b;
}
const watchArm: ArmSpec = ch(-0.02, 1.19, -0.28, { pole: [0.45, -1, 0.3], aim: [[-1, -0.1, -0.25], [0, -1, 0.3], 1], curl: 0.6 });
const chinArm: ArmSpec = { at: [-0.03, 1.49, -0.12], bone: B.head, pole: [0.2, -1, -0.1], aim: [[-0.3, 1, 0.2], [-0.2, 0, 1], 0.9], curl: 0.7 };
const hairArm = (d = 0): ArmSpec => ({ at: [0.125, 1.6 + d, 0.01], bone: B.head, pole: [0.7, -1, -0.1], aim: [[-0.2, 1, 0.3], [-1, 0, 0], 0.9], curl: 0.4, soft: 0.4 });
const neckArm = (d = 0): ArmSpec => ({ at: [0.1 + d, 1.5, 0.06], bone: B.neck, pole: [1, -0.9, -0.3], aim: [[-0.5, 0.8, 0.3], [-0.5, 0, -1], 0.5], curl: 0.5, soft: 0.5 });

/** Bursts of thumb scrolling at uneven intervals. */
const scroll = (t: number, at: number[]) => at.reduce((m, a, i) => m + bump(t, a, a + sec(0.35 + 0.1 * (i % 3))), 0);
function phoneBody(s: Spec, u: number, yaw: number) {
  s.spine![0] += 0.05; s.spine![1] *= 0.3; s.chest![0] = 0.14 - 0.06 * u; s.chest![1] *= 0.3; s.neck = 0.25 - 0.15 * u;
  s.look = [mix1(0.62, 0.08, u), yaw * u - 0.05, 0.03];
}

export const IDLES: Clips = {
  stand: { dur: 8, frames: 60, fn: (t) => { // loose arms; glances down at one hand, later rolls a shoulder
    const s = idleBase(t, 1, 0), [e, e2] = g2(t, 0.12, 0.36), [f, f2] = g2(t, 0.6, 0.78);
    s.arms = [{ ...loose(s, 0, 0.1 * f, 0.7 * f, 0.3 * f), wf: 0.1 - 0.25 * f2 }, { ...loose(s, 1, 0.14 * e, 0.95 * e, -0.5 * e2), wf: 0.1 - 0.3 * e2, curl: 0.4 - 0.3 * clamp01(e2) }];
    addLook(s, 0.45, -0.25, 0, e2); turn(s, -0.08 * e2 + 0.1 * f, 0.05 * e2); return s;
  } },
  stand1: { dur: 8, frames: 60, fn: (t) => { // checks a wristwatch twice
    const s = idleBase(t, 1, 1), [a, a2] = g2(t, 0.1, 0.32), [b, b2] = g2(t, 0.62, 0.78), e = a + b, e2 = a2 + b2;
    s.arms = [into(s.arms[0], watchArm, e), loose(s, 1, 0.06 * e2, 0.3 * e2)];
    addLook(s, 0.55, 0.12, 0.03, e2); turn(s, 0.06 * e2, 0.06 * e2); return s;
  } },
  stand2: { dur: 9, frames: 60, fn: (t) => { // one hand in a pocket, the other touches the chin
    const s = idleBase(t, 1, 1), [e, e2] = g2(t, 0.3, 0.58, 0.7, 0.8), [f] = g2(t, 0.75, 0.85);
    s.arms = [into(loose(s, 0, 0.08 * f, 0.5 * f), chinArm, e), pocket(1)];
    addLook(s, 0.1, 0.3, 0.07, e2); return s;
  } },
  stand3: { dur: 8, frames: 60, fn: (t) => { // holds one wrist low in front, lets go and looks around
    const s = idleBase(t, 1, 2), [e, e2] = g2(t, 0.4, 0.78, 0.7, 0.8, 0.2), w = wristHold();
    s.arms = [into(loose(s, 0, 0.05, 0.25 * e2), w[0], 1 - e2), into(loose(s, 1, 0.08 * e, 0.45 * e), w[1], 1 - e)]; return s;
  } },
  stand4: { dur: 9, frames: 60, fn: (t) => { // unhurried, hands behind the back, rocking gently
    const s = idleBase(t, 1, 0), r = drift(t, 21, 2), [e] = g2(t, 0.5, 0.7, 0.8, 0.9);
    s.arms = behind(); s.root = [s.root[0], s.root[1] - 0.004, s.root[2] + 0.015 * r];
    turn(s, 0.1 * e, 0.03 * r + 0.08 * e); addLook(s, 0.3, -0.3, 0, e); return s;
  } },
  stand5: { dur: 9, frames: 60, fn: (t) => { // brushes hair back, then shifts and looks the other way
    const s = idleBase(t, 1, 1), [e, e2] = g2(t, 0.15, 0.4, 0.7, 0.8), [f] = g2(t, 0.62, 0.8);
    s.arms = [loose(s, 0, 0.1 * f, 0.6 * f, 0.2 * f), into(s.arms[1], hairArm(-0.05 * bump(t, 0.24, 0.4)), e)];
    addLook(s, 0.12, 0.2, 0.08, e2); turn(s, 0.15 * f); return s;
  } },
  stand6: { dur: 8, frames: 56, fn: (t) => { // both hands in pockets
    const s = idleBase(t, 1, 3), b = scan(s, t, [[0.05, 0.5], [0.35, -0.1], [0.55, -0.6], [0.85, 0.1]], 0.05);
    turn(s, -0.08, -0.03 + 0.03 * b); s.arms = [pocket(-1), pocket(1)]; return s;
  } },
  stand7: { dur: 9, frames: 60, fn: (t) => { // rubs the back of the neck
    const s = idleBase(t, 1, 3), [e, e2] = g2(t, 0.2, 0.52, 0.7, 0.8), r = 0.02 * (bump(t, 0.3, 0.38) + 0.8 * bump(t, 0.4, 0.5));
    s.arms = [loose(s, 0, 0.06 * e2, 0.3 * e2), into(s.arms[1], neckArm(r), e)];
    addLook(s, 0.3, 0.15, 0.1, e2); turn(s, 0.06 * e2, 0.06 * e2); return s;
  } },
  stand8: { dur: 8, frames: 60, fn: (t) => { // turns the upper body to take in the surroundings
    const s = idleBase(t, 1, 1), b = scan(s, t, [[0, 0.05], [0.15, 0.8], [0.45, 0.2], [0.62, -0.7]], 0.0, 0.6), [e] = g2(t, 0.2, 0.4);
    s.arms = [loose(s, 0, -0.12 * b, 0.15 + 0.2 * Math.abs(b)), { ...loose(s, 1, 0.12 * b + 0.12 * e, 0.2 + 0.8 * e, -0.4 * e), ab: 0.08 + 0.08 * e }]; return s;
  } },
  stand9: { dur: 8, frames: 60, fn: (t) => { // arms hanging; a glance down and a small stretch of each hand
    const s = idleBase(t, 1, 0), [e, e2] = g2(t, 0.55, 0.72), [f] = g2(t, 0.15, 0.3);
    s.arms = [loose(s, 0, 0.05 * e2 + 0.1 * f, 0.15 * e2 + 0.6 * f), { ...loose(s, 1, 0.14 * e, 0.8 * e, 0.3 * e), wf: 0.1 - 0.25 * e2 }];
    addLook(s, 0.4, -0.2, 0, e); return s;
  } },
  standHip: { dur: 9, frames: 56, fn: (t) => { // rarely: one hand low on the hip for a while
    const s = idleBase(t, 1, 1), [e] = g2(t, 0.2, 0.6, 0.8, 0.9);
    s.arms = [loose(s, 0, 0.04, 0.1), into(s.arms[1], onHip(1), e)]; return s;
  } },
  standKid: { dur: 7, frames: 56, fn: (t) => { // a child who can't quite keep still
    const s = idleBase(t, 0.9, 0), a = gaze(t, 0.8, 5, 3), b = gaze(t - sec(0.25), 0.8, 5, 3), [e, e2] = g2(t, 0.4, 0.6, 0.5, 0.6, 0.12);
    s.look = [0.0 + 0.1 * drift(t, 7), a, 0.05 * b]; s.spine![1] = b * 0.2; s.chest![1] = b * 0.3;
    s.arms = [{ ...loose(s, 0, 0.25 * b + 0.1 * e2, 0.2 * e2), ab: 0.1 }, { ...loose(s, 1, -0.2 * b + 0.2 * e, 0.6 * e), ab: 0.11 }]; return s;
  } },
  standBag: { dur: 9, frames: 48, fn: (t) => { // bag in the left hand
    const s = idleBase(t, 0.8, 1), [e] = g2(t, 0.35, 0.55);
    s.chest![2] -= 0.04; s.spine![2] -= 0.02;
    s.arms = [{ sw: 0.02 * drift(t, 3), ab: 0.18, el: 0.1, tw: 0.05, hang: 0.9, wf: 0, curl: 1, sh: [0, -0.01, 0] }, loose(s, 1, 0.1 * e, 0.6 * e)]; return s;
  } },
  standBag2: { dur: 8, frames: 48, fn: (t) => { // bag in the left hand, turned a little aside
    const s = idleBase(t, 1, 3), b = scan(s, t, [[0.05, -0.5], [0.4, 0.1], [0.6, 0.55]], 0.05), [e] = g2(t, 0.6, 0.78);
    s.chest![2] -= 0.04;
    s.arms = [{ sw: 0.03 * b, ab: 0.18, el: 0.1, tw: 0.05, hang: 0.9, wf: 0, curl: 1, sh: [0, -0.01, 0] }, loose(s, 1, 0.14 * e, 0.8 * e, 0.3 * e)]; return s;
  } },
  standStrap: { dur: 9, frames: 56, fn: (t) => { const s = idleBase(t, 1, 2), [e] = g2(t, 0.3, 0.5); s.arms = [loose(s, 0, 0.08 * e, 0.5 * e), gripStrap(0.115, 1.25 + 0.02 * bump(t, 0.7, 0.8), -0.16)]; return s; } },
  standTote: { dur: 9, frames: 56, fn: (t) => { const s = idleBase(t, 1, 1), [e] = g2(t, 0.5, 0.7); s.arms = [loose(s, 0, 0.08 * e, 0.5 * e), { ...gripStrap(0.15, 1.22, -0.16), sh: [0, 0.008, 0] }]; return s; } },
  calm: { dur: 12, fn: (t) => { const s = idleBase(t, 0.4, 0); s.spine![1] *= 0.3; s.chest![1] *= 0.3; s.look = [0.12, 0.1 * drift(t, 2), 0]; s.arms = wristHold(0.92); return s; } },

  queue: { dur: 8, frames: 60, fn: (t) => { // leans out to see past the person ahead, resetting one foot
    const s = idleBase(t, 1, 1), [e, e2] = g2(t, 0.3, 0.58, 0.7, 0.9, 0.2), [f] = g2(t, 0.02, 0.16), [h] = g2(t, 0.74, 0.88);
    s.root = [s.root[0] - 0.06 * e2, s.root[1] - 0.012 * e2, s.root[2]];
    s.spine![2] += 0.08 * e2; s.chest![2] += 0.06 * e2; turn(s, 0.25 * h - 0.15 * f, 0.05 * e2);
    s.look = [0.0, 0.8 * s.look![1] + 0.5 * h, 0.05 * e2]; addLook(s, -0.08, 0.2, 0.08, e); addLook(s, 0.45, 0.1, 0, f);
    s.feet[0] = shuffle(s.feet[0], t, 0.25, 0.78, -0.05, 0.06);
    s.arms = [into({ ...loose(s, 0, 0.1 * e2 + 0.1 * h, 0.3 * e2 + 0.5 * h), ab: 0.1 + 0.06 * e2 }, watchArm, f), loose(s, 1, 0.1 * e2 - 0.08 * h, 0.5 * e2 + 0.3 * h, 0.2 * e2)]; return s;
  } },
  queue2: { dur: 9, frames: 56, fn: (t) => { // hands behind the back, reading the menu board
    const s = idleBase(t, 1, 2), up = keys(t, [[0.05, -0.2], [0.4, 0.12], [0.58, -0.15], [0.85, 0.25]], sec(0.6));
    s.look = [up, 0.8 * s.look![1], 0.02]; s.arms = behind(); return s;
  } },
  wait: { dur: 8, frames: 60, fn: (t) => { // looks down the road both ways, checks the time
    const s = idleBase(t, 1, 1), [e, e2] = g2(t, 0.42, 0.58);
    scan(s, t, [[0.06, 0.8], [0.36, 0.05], [0.66, -0.65], [0.9, 0]], 0.02);
    s.arms = [into(s.arms[0], watchArm, e), loose(s, 1, 0.06 * e2, 0.35 * e2)];
    addLook(s, 0.55, 0.1, 0, e2); return s;
  } },
  phone: { dur: 9, frames: 60, prop: PROP.phone, fn: (t) => { // two thumbs; looks up once
    const s = idleBase(t, 0.9, 1), [up, up2] = g2(t, 0.62, 0.76), a = scroll(t, [0.08, 0.14, 0.3, 0.47, 0.9]), b = scroll(t, [0.2, 0.24, 0.4, 0.52]);
    const u = clamp01(up), v = clamp01(up2);
    phoneBody(s, u, 0.45);
    s.arms = phonePair(0.02, 1.2 - 0.05 * v + 0.01 * drift(t, 5), -0.3, b, a); return s;
  } },
  phone2: { dur: 8, frames: 60, prop: PROP.phone, fn: (t) => { // two hands, held a little higher and to one side
    const s = idleBase(t, 0.9, 0), [up, up2] = g2(t, 0.3, 0.42), a = scroll(t, [0.1, 0.17, 0.6, 0.66, 0.85]), b = scroll(t, [0.05, 0.7, 0.78]), u = clamp01(up), v = clamp01(up2);
    phoneBody(s, u, -0.5); s.chest![1] = -0.06;
    s.arms = phonePair(0.05, 1.24 - 0.06 * v + 0.012 * drift(t, 15), -0.31, b, a); return s;
  } },
  look: { dur: 8, frames: 60, fn: (t) => {
    const s = idleBase(t, 1), b = scan(s, t, [[0.02, 0.65], [0.3, 0.1], [0.45, -0.65], [0.8, -0.1]], -0.14, 0.55), [e] = g2(t, 0.5, 0.7);
    s.arms = [{ ...loose(s, 0, 0.15 * e, 0.9 * e, -0.5 * e), ab: 0.08 + 0.06 * e }, loose(s, 1, 0.1 * b, 0.15)]; return s;
  } },
  look2: { dur: 9, frames: 60, fn: (t) => { // shades the eyes while looking up
    const s = idleBase(t, 1, 2), [e, e2] = g2(t, 0.15, 0.55, 0.7, 0.8);
    scan(s, t, [[0.05, -0.5], [0.33, 0.2], [0.5, 0.6], [0.82, 0]], -0.1, 0.6);
    s.arms = [loose(s, 0, 0.05 * e2, 0.3 * e2), into(s.arms[1], { at: [0.04, 1.66, -0.14], bone: B.head, pole: [0.6, -1, -0.2], aim: [[-1, 0.1, -0.3], [0, -1, 0.2], 0.9], curl: 0.2, soft: 0.4 }, e)]; return s;
  } },
  look3: { dur: 8, frames: 60, fn: (t) => { // looks, then points something out
    const s = idleBase(t, 1, 3), [l] = g2(t, 0.15, 0.7), [e, e2] = g2(t, 0.22, 0.6, 0.6, 0.8, 0.2);
    addLook(s, -0.12, -0.35, 0, l); turn(s, -0.18 * e2);
    s.arms = [loose(s, 0, -0.05 * e2, 0.2), into(s.arms[1], ch(0.3, 1.48, -0.56, { pole: [0.4, -1, 0.2], curl: 0.6 }), e)]; return s;
  } },
};
