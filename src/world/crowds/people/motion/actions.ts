/** Sitting, eating, working, travelling and talking. Timing of sitting, eating and working follows traces in ./seen. */
import { B, add, eul, mix3, type V3 } from '../rig';
import { ch, ctx, idleBase, into, onThigh, phonePair, PROP, sec, sitBase, type Clips } from './body';
import { bump, C, clamp01, drift, ease, env, mix1, onTrunk, reachY, S, settle, sm, TAU, wrap, type A3, type ArmSpec, type Spec } from './core';
import { LAP_BAG, wield } from './props';
import { once, SEEN, seen } from './seen';

const MOUTH: V3 = [0, 1.545, -0.105];
const DOWN: [V3, V3, number] = [[-0.4, -0.1, -1], [0, -1, 0], 0.8];

/** Table top in model units: 0.76 m at a 0.45 m seat. */
const tableY = () => Math.min(1.05, Math.max(ctx.seat + 0.24, 0.765 + (ctx.seat - 0.45) * 0.6));

/**
 * Seated trunk from absolute angles. `lean` is the hip-to-shoulder angle forward, `round` curls the upper back,
 * `twist` turns the chest (+ left) and `roll` tilts it (+ left).
 */
function seated(t: number, lean: number, round: number, twist: number, roll: number, fwd = 0.02): Spec {
  const s = sitBase(t), br = (s.spine![0] - 0.2) * 0.8;
  s.abs = true;
  s.root = [s.root[0] * 0.6 - roll * 0.1, s.root[1], -fwd];
  s.pelvis = [lean * 0.6 - 0.1 - round * 0.7, twist * 0.25, roll * 0.3];
  s.spine = [lean - round * 0.2 + br, twist * 0.65, roll * 0.7];
  s.chest = [lean + 0.08 + round * 0.6 - br, twist, roll];
  s.neck = 0.1 + round * 0.45;
  return s;
}

/** Mouthfuls shaped by the measured bite. `at` is the loop phase each starts on and `len` its length in seconds. */
function bites(t: number, list: [number, number][]) {
  let lift = 0, dip = 0, gather = 0, x = 0;
  for (const [a, l] of list) {
    const u = (wrap(t - a) * ctx.dur) / l;
    const g = ((wrap(t - a + 0.5) - 0.5) * ctx.dur);
    const gg = env(g, -1.1, -0.8, -0.1, 0.2);
    if (gg > gather) { gather = gg; x = g; }
    if (u >= 1) continue;
    const w = env(u, 0, 0.12, 0.9, 1);
    lift = Math.max(lift, sm(0.25, 0.85, once(SEEN.BITE.lift, u)) * w);
    dip = Math.max(dip, sm(0.3, 0.9, once(SEEN.BITE.dip, u + 0.08)) * w);
  }
  return { lift, dip: Math.max(dip, lift * 0.8), gather, x };
}
/** Forearm lying on the table edge, hand beside the bowl. */
const onTable = (sx: number, x: number, f: number, dy = 0): ArmSpec => ({ at: [sx * x, tableY() + 0.035 + dy, -f], pole: [0.55, -1, 0.1], world: true, aim: [[-0.6, -0.05, -0.8], [-0.3, -1, 0], 0.8], curl: 0.55 });
/** Forearm lying along the table edge in front of the body, elbow out to the side. */
const across = (sx: number, f = 0.4, x = 0.0, dy = 0): ArmSpec => ({ at: [sx * x, tableY() + 0.04 + dy, -f], elbow: [sx * 0.3, tableY() - 0.02, -f + 0.06], world: true, aim: [[-1, -0.05, -0.3], [-0.2, -1, 0], 0.8], curl: 0.6 });
function feed(id: number, s: Spec, lift: number, bowl: V3, low: number, high: number): ArmSpec {
  const tip = mix3(bowl, add(onTrunk(s, B.head, MOUTH), [0.01, -0.015, -0.02]), lift);
  tip[2] -= 0.03 * S(Math.PI * lift);
  // The elbow lifts out a little as the hand comes up, so the wrist stays easy.
  return wield(id, tip, { pole: mix3([0.4, -1, 0.2], [0.5, -1, 0], lift), tw: mix1(low, high, lift), wr: mix1(id === PROP.spoon ? -0.45 : -0.2, id === PROP.spoon ? -0.1 : 0.1, lift), wf: mix1(0.3, 0.45, lift), curl: 0.8 });
}
/** Hand rising from the table into an open gesture. */
const gesture = (sx: number, x: number, f: number, g: number, b = 0, out = 0.1): ArmSpec => ({
  at: [sx * (x + out * g), tableY() + 0.035 + 0.17 * g - 0.04 * b, -f - 0.04 * g], pole: [0.4, -1, 0.2], world: true,
  aim: [[-0.5 + 0.4 * g, mix1(-0.05, 0.25, g), -1], mix3([-0.3, -1, 0], [-0.8, 0.6, 0], g), 0.8], curl: 0.4,
});
/** A measured gesture held a little longer, so it reads at a distance. */
const held = (v: readonly number[], t: number) => sm(0.25, 0.6, Math.max(seen(v, t), seen(v, t - sec(0.6)), seen(v, t - sec(1.1))));
const legs = (s: Spec, spread: number, dl: number, dr: number) => {
  s.feet = s.feet.map((f, i) => { const sx = i ? 1 : -1; return { ...f, x: sx * spread, f: f.f + (i ? dr : dl), yaw: -sx * (0.1 + spread), pole: [sx * spread * 2, 1, -0.6] as V3 }; }) as Spec['feet'];
};

/** Relaxed seated posture: pelvis rolled back, upper back rounded. */
export function slouch(t: number, k: number, roll: number): Spec {
  const s = sitBase(t);
  s.pelvis![0] -= 0.16 * k; s.spine![0] += 0.08 * k; s.chest![0] += 0.14 * k; s.neck = 0.1 + 0.1 * k;
  s.pelvis![2] += roll * 0.3; s.spine![2] += roll * 0.4; s.chest![2] += roll * 0.4;
  return s;
}
/** Right leg crossed over the left knee. */
function crossLeg(s: Spec) {
  const H = ctx.seat, l = s.feet[0];
  s.feet = [{ ...l, x: -0.07, f: 0.4, yaw: 0.1, pole: [0, 1, -0.6] }, { x: -0.2, f: 0.62, lift: (l.lift ?? 0) + 0.26 + Math.max(0, 0.45 - H) * 0.3, pitch: -0.5, toe: -0.5, yaw: 0.4, pole: [-0.5, 1, -0.5] }];
}
const onCross = (x: number, y: number): ArmSpec => ({ at: [x, y, -0.11], bone: B.thighR, pole: [0.3, -0.6, 0.7], aim: [[-0.6, -0.2, -1], [-0.2, -1, 0], 0.8], curl: 0.5 });

/** Quick chopping strokes, about three a second as measured, in runs with short pauses. */
function chops(t: number, a: number, b: number, n: number) {
  if (t <= a || t >= b) return 0;
  const u = ((t - a) / (b - a)) * n, i = Math.floor(u), f = u - i;
  return (0.8 + 0.2 * S(i * 2.4)) * S(Math.PI * f) ** 1.5;
}
/** One turn of food in a wok, about 1.1 s: dig in, lift and turn over, drop. */
function toss(t: number, n: number) {
  const u = wrap(t * n);
  return { up: env(u, 0.2, 0.5, 0.55, 0.85), along: C(TAU * u), turn: env(u, 0.4, 0.6, 0.7, 0.95) };
}
/** Bent over the counter from the hips. `lean`, `yaw` and `roll` are absolute chest angles; `shift` moves the hips. */
function worker(t: number, lean: number, yaw: number, shift = 0, roll = 0): Spec {
  const s = idleBase(t, 0.5, 0);
  s.feet = [{ x: -0.14, f: 0.1, yaw: 0.2 }, { x: 0.13, f: -0.08, yaw: -0.25 }];
  s.abs = true;
  const pel: A3 = [lean * 0.6, yaw * 0.3, -shift * 1.2];
  const r: V3 = [shift, 0, 0.02 + lean * 0.1], q = eul(...pel);
  r[1] = Math.min(reachY(r, q, s.feet[0], 0, 0.999), reachY(r, q, s.feet[1], 1, 0.999)) - 0.004;
  s.root = r; s.pelvis = pel;
  s.spine = [lean * 0.85, yaw * 0.65, roll * 0.6]; s.chest = [lean, yaw, roll];
  s.neck = 0.12;
  s.look = [0.6, yaw * 1.2, 0];
  return s;
}

/** Sway of a moving carriage: slow drift with an occasional brake. */
const carriage = (t: number) => ({ side: 0.6 * drift(t, 31, 2) + 0.8 * bump(t, 0.55, 0.75) - 0.3 * bump(t, 0.7, 0.85), fore: 0.5 * drift(t, 37, 3) });
function rider(t: number): Spec {
  const s = idleBase(t, 0.8, 3), c = carriage(t), l = carriage(t - sec(0.3));
  s.feet = [{ x: -0.12, f: -0.02, yaw: 0.2 }, { x: 0.16, f: 0.1, yaw: -0.35 }];
  s.root = [s.root[0] + 0.025 * c.side, s.root[1] - 0.01 - 0.006 * Math.abs(c.side), 0.015 * c.fore];
  // Lean away from the grip so some weight hangs from the arm.
  s.root = [s.root[0] - 0.06, s.root[1], s.root[2] + 0.01];
  s.pelvis = [s.pelvis![0], s.pelvis![1] + 0.1, -0.06];
  s.spine = [0.02 + 0.03 * l.fore, 0.08 + s.spine![1] * 0.5, 0.11 + 0.04 * l.side]; s.chest = [0.04 + 0.02 * l.fore, 0.12 + s.chest![1] * 0.5, 0.1 + 0.03 * l.side];
  s.look![2] = 0.06;
  return s;
}
const RAIL: V3 = [0.36, 1.93, -0.1];
const railArm = (x = RAIL[0]): ArmSpec => ({ at: [x, RAIL[1], RAIL[2]], pole: [0.8, -0.3, -0.4], aim: [[-0.1, 1, -0.25], [0, 0.2, -1], 0.8], curl: 1, soft: 0.4, sh: [0, 0.025, 0] });

/** Speech beats: short strokes at uneven spacing. */
const beats = (t: number, at: number[]) => at.reduce((m, a, i) => m + (0.65 + 0.35 * ((i * 0.618) % 1)) * bump(t, a, a + sec(0.4)), 0);
const talkArm = (s: Spec, side: 0 | 1, on: V3, e: number, b: number, sway = 0): ArmSpec => {
  const sx = side ? 1 : -1;
  return into(s.arms[side], ch(sx * (on[0] + 0.03 * b + 0.03 * sway), on[1] - 0.05 * b, on[2] - 0.03 * b, { pole: [0.3, -0.8, 0.8], aim: [[-0.3, 0.3 - 0.25 * b, -1], [-0.7, 0.7, 0], 1], curl: 0.35 }), e);
};
const ges = (t: number, a: number, c: number) => clamp01(settle(t, a, a + sec(0.55), c, c + sec(0.7), 0.04));

export const ACTIONS: Clips = {
  sit: { dur: 10, frames: 48, seat: true, fn: (t) => { // rounded back, right leg crossed over the left knee
    const g = seen(SEEN.RIDE2.gaze, t), w = seen(SEEN.RIDE2.sway, t), e = env(t, 0.55, 0.63, 0.75, 0.84);
    const s = seated(t, 0.06 + 0.06 * e, 0.55, 0.2 * seen(SEEN.RIDE2.gaze, t - 0.04), 0.06 + 0.04 * w, -0.03);
    s.look = [0.18 + 0.08 * seen(SEEN.RIDE2.nod, t), 0.7 * g, 0.05];
    crossLeg(s);
    s.arms = [onCross(0.14, 0.56), onCross(0.04, 0.6 + 0.03 * e)]; return s;
  } },
  sit2: { dur: 10, frames: 44, seat: true, fn: (t) => { // slumped back and over onto one hand, legs stretched out
    const g = seen(SEEN.WAIT.gaze, t), l = seen(SEEN.WAIT.lean, t);
    const s = seated(t, -0.14 + 0.05 * l, 0.55, 0.15 + 0.2 * g, 0.18, -0.04);
    s.look = [0.08, 0.3 + 0.6 * g, 0.1];
    legs(s, 0.19, 0.1, 0.12);
    s.arms = [{ at: [-0.27, ctx.seat + 0.07, 0.1], pole: [0.1, -0.3, 1], aim: [[0.3, -0.2, -1], [0, -1, 0], 0.7], soft: 0.4 }, onThigh(1, 0.18, 0.07)];
    return s;
  } },
  sit3: { dur: 9, frames: 44, seat: true, fn: (t) => { // sitting well forward, forearms on the knees
    const g = seen(SEEN.WAIT.gaze, t + 0.4), l = seen(SEEN.WAIT.lean, t + 0.4);
    const s = seated(t, 0.5 + 0.06 * l, 0.4, 0.2 * g, 0, 0.02);
    s.look = [0.2, 0.7 * g, 0];
    legs(s, 0.2, 0, -0.1);
    const y = ctx.seat + 0.2;
    s.arms = [{ at: [-0.05, y, -0.52], pole: [0.5, -1, 0.1], aim: [[-0.5, -0.5, -0.7], [-0.8, -0.3, 0], 0.8], curl: 0.6 }, { at: [0.05, y + 0.015, -0.53], pole: [0.5, -1, 0.1], aim: [[-0.5, -0.5, -0.7], [-0.8, -0.3, 0], 0.8], curl: 0.6 }];
    return s;
  } },
  sit4: { dur: 10, frames: 44, seat: true, fn: (t) => { // dozing: head dropped to one side, knees together, hands in the lap
    const w = seen(SEEN.RIDE.sway, t), wake = sm(0.5, 0.95, seen(SEEN.RIDE.up, t));
    const s = seated(t, 0.1 - 0.08 * wake, 0.6, 0, -0.12 + 0.05 * w, -0.03);
    s.neck = 0.45 - 0.2 * wake; s.look = [mix1(0.7, 0.15, wake), -0.15 + 0.4 * wake, -0.3 * (1 - wake)];
    s.feet = s.feet.map((f, i) => ({ ...f, x: (i ? 1 : -1) * 0.06, f: f.f + (i ? -0.04 : 0.1), yaw: f.yaw! * 0.4, pole: [(i ? 1 : -1) * 0.1, 1, -0.6] as V3 })) as Spec['feet'];
    s.arms = [onThigh(-1, 0.2, 0.07), onThigh(1, 0.22, 0.07)]; return s;
  } },

  eat: { dur: 10, frames: 63, seat: true, prop: PROP.chopsticks, fn: (t) => { // low over the bowl with chopsticks, forearm along the table
    const b = bites(t, [[0.2, 3.6], [0.62, 3.0]]), n = seen(SEEN.NOODLES.lean, t), ty = tableY();
    const s = seated(t, 0.1 + 0.14 * n + 0.18 * b.dip, 0.2, 0.1 * b.lift, 0.1 * seen(SEEN.NOODLES.tilt, t), 0.06);
    s.neck = 0.2 + 0.15 * b.dip; s.look = [mix1(0.08 + 0.4 * n, 0.5, b.dip), 0.4 * seen(SEEN.NOODLES.gaze, t) * (1 - b.dip), 0.05];
    const pick = 0.02 * S(b.x * 12) * b.gather;
    s.arms = [across(-1, 0.4, -0.02), feed(PROP.chopsticks, s, b.lift, [0.05 + pick, ty + 0.08 - 0.03 * b.gather, -0.47], -0.7, -0.3)];
    return s;
  } },
  eat2: { dur: 10, frames: 63, seat: true, prop: PROP.spoon, fn: (t) => { // leans in for a spoonful, sits back and turns to talk
    const b = bites(t, [[0.1, 3.2]]), lean = seen(SEEN.TABLE.lean, t - 0.02), ty = tableY(), talk = 1 - sm(0.2, 0.7, lean);
    const g = seen(SEEN.CHAT2.gaze, t), h = talk * env(t, 0.45, 0.52, 0.8, 0.88), k = beats(t, [0.56, 0.63, 0.72]);
    const s = seated(t, 0.0 + 0.38 * Math.max(lean, b.dip) + 0.1 * h, 0.2, -0.22 * talk + 0.1 * g * talk, -0.08, 0.04);
    legs(s, 0.16, 0.08, -0.08);
    s.look = [mix1(0.5, 0.06 + 0.1 * seen(SEEN.CHAT2.nod, t), talk), mix1(0, -0.4 + 0.25 * g, talk), -0.05];
    const scoop = 0.04 * sm(-0.9, -0.1, b.x) * b.gather;
    s.arms = [gesture(-1, 0.1, 0.42, h, k), feed(PROP.spoon, s, b.lift, [0.05 - scoop, ty + 0.08 - 0.02 * b.gather, -0.46 + 0.04 * talk], -0.2, 0.1)];
    return s;
  } },
  eat3: { dur: 9, frames: 63, seat: true, prop: PROP.chopsticks, fn: (t) => { // two quick mouthfuls, then sits up to talk
    const b = bites(t, [[0.08, 2.4], [0.34, 2.4]]), ty = tableY(), talk = env(t, 0.56, 0.66, 0.92, 1.0);
    const s = seated(t, mix1(0.24, 0.12, talk) + 0.16 * b.dip, 0.2, 0.25 * talk, 0.08 * talk, 0.05);
    s.look = [mix1(0.5, 0.06 + 0.1 * beats(t, [0.7, 0.77, 0.85]), talk), 0.5 * talk, 0.06 * talk];
    s.arms = [across(-1, 0.4, 0.0), feed(PROP.chopsticks, s, b.lift, [0.03 + 0.02 * C(b.x * 10) * b.gather, ty + 0.08 - 0.02 * b.gather, -0.47], -0.7, -0.3)];
    return s;
  } },
  eat4: { dur: 11, frames: 60, seat: true, fn: (t) => { // forearms on the table, turning between two companions
    const g = seen(SEEN.CHAT.gaze, t), l = seen(SEEN.CHAT.gaze, t - 0.03), h = Math.max(held(SEEN.CHAT.hand, t), env(t, 0.68, 0.74, 0.86, 0.93));
    const s = seated(t, 0.22 + 0.1 * h, 0.2, 0.35 * l, 0.1 * seen(SEEN.CHAT.tilt, t), 0.06);
    legs(s, 0.17, 0.06, -0.06);
    s.look = [0.06 + 0.08 * beats(t, [0.38, 0.44, 0.78]), 0.7 * g, 0.07 * g];
    s.arms = [across(-1, 0.4, 0.02), gesture(1, 0.1, 0.44, h, beats(t, [0.4, 0.46, 0.77, 0.82]))];
    return s;
  } },
  eat5: { dur: 10, frames: 56, seat: true, fn: (t) => { // leaning sideways on one forearm, turned to listen, nod and answer
    const g = seen(SEEN.CHAT2.gaze, t), l = seen(SEEN.CHAT2.gaze, t - 0.04), n = seen(SEEN.CHAT2.nod, t), nod = beats(t, [0.15, 0.2, 0.7, 0.75]);
    const h = env(t, 0.4, 0.48, 0.62, 0.7), s = seated(t, 0.3 + 0.06 * n - 0.1 * h, 0.2, -0.15 + 0.25 * l, 0.22 - 0.08 * h, 0.06);
    legs(s, 0.15, -0.05, 0.08);
    s.look = [0.08 + 0.1 * n + 0.1 * nod, -0.3 + 0.45 * g, 0.14];
    s.arms = [across(-1, 0.42, -0.06), gesture(1, 0.14, 0.42, h, beats(t, [0.52, 0.58]))];
    return s;
  } },
  eat6: { dur: 10, frames: 56, seat: true, fn: (t) => { // reaches across the table, then settles back to listen
    const h = sm(0.3, 0.9, seen(SEEN.CHAT3.hand, t)), l = seen(SEEN.CHAT3.lean, t), r = seen(SEEN.CHAT3.tilt, t), ty = tableY();
    const s = seated(t, 0.02 + 0.4 * l, 0.2, 0.15 * r - 0.2 * (1 - h), 0.1 * r, 0.05);
    legs(s, 0.2, -0.04, 0.08);
    s.look = [mix1(0.06, 0.45, h), mix1(-0.45, 0.1, h), 0.05];
    s.arms = [onTable(-1, 0.14, 0.4), { at: [mix1(0.1, -0.02, h), ty + 0.04 + 0.1 * h, -mix1(0.4, 0.66, h)], pole: [0.5, -1, 0.1], world: true, aim: DOWN, curl: 0.6 }];
    return s;
  } },
  eat7: { dur: 11, frames: 56, seat: true, fn: (t) => { // finished eating: sits back, then leans in to make a point
    const g = seen(SEEN.CHAT.gaze, t + 0.5), h = Math.max(held(SEEN.CHAT.hand, t + 0.5), env(t, 0.2, 0.27, 0.45, 0.53)), b = beats(t, [0.3, 0.36, 0.41, 0.9, 0.95]);
    const s = seated(t, -0.1 + 0.36 * h, 0.35, 0.25 + 0.15 * g, -0.1 + 0.05 * seen(SEEN.CHAT.tilt, t + 0.5), 0);
    legs(s, 0.24, 0.1, 0.02);
    s.look = [0.05 + 0.06 * b, 0.4 + 0.35 * g, -0.05];
    s.arms = [into(onThigh(-1, 0.28, 0.02), ch(-0.26, 1.42 - 0.05 * b, -0.4, { pole: [0.3, -1, 0.4], aim: [[-0.3, 0.3, -1], [-0.7, 0.7, 0], 0.9], curl: 0.35 }), h), onTable(1, 0.2, 0.37)];
    return s;
  } },
  eat8: { dur: 10, frames: 63, seat: true, prop: PROP.spoon, fn: (t) => { // angled on the stool toward a neighbour, eating slowly
    const b = bites(t, [[0.2, 3.6]]), talk = 1 - env(t, 0.08, 0.18, 0.52, 0.64), ty = tableY();
    const s = seated(t, 0.14 + 0.24 * b.dip, 0.2, 0.15 + 0.25 * talk, -0.08, 0.04);
    s.pelvis![1] = 0.25;
    legs(s, 0.13, 0.1, -0.06);
    s.look = [mix1(0.5, 0.06 + 0.12 * seen(SEEN.CHAT2.nod, t + 0.3), talk), mix1(0, 0.7, talk), 0.05];
    s.arms = [across(-1, 0.4, 0.04), feed(PROP.spoon, s, b.lift, [0.04, ty + 0.08 - 0.02 * b.gather, -0.45], -0.2, 0.1)];
    return s;
  } },
  sitphone: { dur: 10, frames: 48, seat: true, prop: PROP.phone, fn: (t) => {
    const up = sm(0.3, 0.9, seen(SEEN.RIDE.up, t)), w = seen(SEEN.RIDE.sway, t), a = bump(t, 0.1, 0.16) + bump(t, 0.25, 0.3) + bump(t, 0.85, 0.9), b = bump(t, 0.18, 0.23) + bump(t, 0.72, 0.77);
    const s = seated(t, 0.14, 0.6 - 0.15 * up, 0, 0.05 * w, -0.03);
    s.neck = 0.4 - 0.15 * up; s.look = [mix1(0.65, 0.1, up), 0.4 * up, 0.03];
    s.feet = [{ ...s.feet[0], x: -0.08, f: s.feet[0].f + 0.22, pole: [-0.1, 1, -0.6] }, { ...s.feet[1], x: 0.12, f: s.feet[1].f - 0.16, pole: [0.25, 1, -0.6] }];
    s.arms = phonePair(0.02, 1.22 - 0.04 * up, -0.32, b, a); return s;
  } },
  sitphone2: { dur: 10, frames: 48, seat: true, prop: PROP.phone, fn: (t) => { // legs crossed, one hand on the phone
    const up = sm(0.5, 0.95, seen(SEEN.RIDE3.up, t)), a = bump(t, 0.1, 0.15) + bump(t, 0.75, 0.8) + bump(t, 0.85, 0.9);
    const s = seated(t, 0.04, 0.6, -0.1, -0.1 + 0.04 * seen(SEEN.RIDE3.sway, t), -0.03);
    crossLeg(s);
    s.neck = 0.4 - 0.15 * up; s.look = [mix1(0.6, 0.1, up), -0.1 - 0.5 * up, -0.05];
    s.arms = [onCross(0.14, 0.6), ch(0.07, 1.24 - 0.06 * up + 0.01 * a, -0.31, { pole: [0.25, -1, 0.5], aim: [[-0.4, 0.4, -0.8], [-0.5, 0.8, 0.3], 0.8], curl: 0.6 })]; return s;
  } },
  sitphone3: { dur: 9, frames: 48, seat: true, prop: PROP.phone, fn: (t) => { // hunched forward over the phone, knees apart
    const up = sm(0.3, 0.9, seen(SEEN.RIDE.up, t + 0.6)), a = bump(t, 0.15, 0.2) + bump(t, 0.4, 0.46), b = bump(t, 0.28, 0.33) + bump(t, 0.55, 0.6);
    const s = seated(t, 0.45 - 0.1 * up, 0.5, 0.1, 0.04 * seen(SEEN.RIDE.sway, t + 0.5), 0.02);
    s.look = [mix1(0.7, 0.12, up), -0.1 + 0.5 * up, 0];
    legs(s, 0.2, 0.06, -0.06);
    const y = ctx.seat + 0.36;
    s.arms = phonePair(0.02, 0, 0, b, a).map((q): ArmSpec => ({ ...q, chest: false, world: true, at: [q.at![0], y + q.at![1] - 1.2, -0.44], pole: [0.4, -1, 0.2] })) as Spec['arms']; return s;
  } },

  work: { dur: 6, frames: 63, prop: PROP.cleaver, fn: (t) => { // chops in quick runs, then sweeps the pieces aside
    const sweep = env(t, 0.62, 0.7, 0.88, 0.98), mv = ease(0.7, 0.86, t) * (1 - ease(0.88, 0.99, t));
    const c = chops(t, 0.02, 0.3, 6) + chops(t, 0.35, 0.6, 5);
    const along = 0.08 * sm(0.02, 0.6, t) * (1 - sm(0.62, 0.9, t));
    const s = worker(t, 0.6 + 0.08 * sweep + 0.03 * c, -0.15 + 0.45 * mv, 0.03 * seen(SEEN.BENCH.sway, t) - 0.05 * mv, 0.06 * seen(SEEN.BENCH.tilt, t));
    s.look = [0.7 - 0.1 * sweep, -0.15 + 0.6 * mv, 0];
    s.arms = [
      { at: [-0.1 + along - 0.22 * mv, 0.95 + 0.01 * c + 0.08 * S(Math.PI * mv), -0.48 - 0.03 * sweep], pole: [0.5, -1, 0.4], world: true, aim: [[-0.5, -0.3, -0.8], mix3([0, -1, 0], [-0.6, 0.8, 0], sweep), 0.8], curl: 0.8 },
      wield(PROP.cleaver, [0.03 + along - 0.22 * mv, 0.95 + 0.1 * c + 0.1 * S(Math.PI * mv), -0.54], { pole: [0.5, -1, 0.5], wr: 0.3 * c, tw: -0.8 * sweep, curl: 1 }),
    ]; return s;
  } },
  work2: { dur: 7.7, frames: 63, prop: PROP.ladle, fn: (t) => { // turns food in a wok, glancing up for a moment
    const up = sm(0.9, 0.99, seen(SEEN.STOVE.up, t)), on = 1 - 0.8 * up, k = toss(t, 7), lift = k.up * on;
    const s = worker(t, 0.58 - 0.3 * up - 0.08 * lift, 0.15 * k.along * on + 0.3 * seen(SEEN.STOVE.gaze, t) * up, 0.04 * seen(SEEN.STOVE.sway, t));
    s.look = [mix1(0.65, 0.1, up), 0.15 * k.along * on + 0.6 * seen(SEEN.STOVE.gaze, t) * up, 0];
    s.arms = [
      { at: [-0.22, 0.93, -0.46], pole: [0.4, -1, 0.4], world: true, aim: DOWN, curl: 0.4 },
      wield(PROP.ladle, [-0.04 + 0.08 * k.along * on, 0.93 + 0.16 * lift + 0.04 * up, -0.66 + 0.1 * lift], { pole: [0.6, -1, 0.4], tw: 0.8 * k.turn * on, wr: 0.2 * lift, curl: 1 }),
    ]; return s;
  } },
  work3: { dur: 7, frames: 60, prop: PROP.cloth, fn: (t) => { // wiping the counter, the whole trunk following the hand
    const wipe = env(t, 0.02, 0.1, 0.72, 0.82), up = env(t, 0.78, 0.85, 0.91, 0.98);
    const w = S(TAU * 6 * t) * wipe, s = worker(t, 0.35 + 0.35 * wipe, -0.25 * w, 0.06 * w, -0.08 * w);
    s.look = [mix1(0.65, 0.1, up), -0.3 * w, 0];
    s.arms = [
      { at: [-0.24, 0.93, -0.44], pole: [0.4, -1, 0.4], world: true, aim: DOWN, curl: 0.4 },
      wield(PROP.cloth, [0.08 + 0.2 * w, 0.91 + 0.03 * (1 - wipe), -0.6 + 0.06 * drift(t, 2, 3)], { pole: [0.4, -1, 0.4], tw: -1.4, wr: 0, wf: -0.2, curl: 0.3 }),
    ]; return s;
  } },
  work4: { dur: 7, frames: 56, fn: (t) => { // general bench work without a tool
    const x = seen(SEEN.PAN.x, t), y = seen(SEEN.PAN.y, t), s = worker(t, 0.5 - 0.08 * y, -0.3 * x, 0.05 * seen(SEEN.PAN.sway, t));
    s.arms = [{ at: [-0.14 + 0.08 * seen(SEEN.PAN.ox, t), 0.97, -0.44], pole: [0.4, -1, 0.4], curl: 0.6 }, { at: [0.1 + 0.16 * x, 1.02 + 0.08 * y, -0.48], pole: [0.4, -1, 0.4], curl: 0.6 }];
    return s;
  } },

  hold: { dur: 9, frames: 56, fn: (t) => { const s = rider(t); s.arms[1] = railArm(); s.arms[0] = { ...s.arms[0], sw: 0.05 + 0.06 * carriage(t - 0.04).fore, ab: 0.14, el: 0.4 }; return s; } },
  hold2: { dur: 9, frames: 56, fn: (t) => { // holding the rail, other hand resting on a bag in front
    const s = rider(t); s.arms = [ch(-0.08, 1.02, -0.2, { pole: [0.3, -1, 0.5], aim: [[-0.6, -0.6, -0.3], [0, -0.3, 1], 0.8], curl: 0.5 }), railArm(0.28)];
    s.look = [0.15, s.look![1] * 0.7, 0.03]; return s;
  } },

  talk: { dur: 7, frames: 63, fn: (t) => {
    const s = idleBase(t, 1), g = ges(t, 0.06, 0.45), h = ges(t, 0.5, 0.82), k = ges(t, 0.22, 0.4);
    const b = beats(t, [0.14, 0.21, 0.3, 0.37, 0.58, 0.66, 0.75]), w = drift(t, 6, 3);
    s.arms = [talkArm(s, 0, [0.16, 1.12, -0.3], Math.max(h, k * 0.9), b * 0.8, -w), talkArm(s, 1, [0.18, 1.15, -0.32], g, b, w)];
    s.chest![1] = 0.1 * g - 0.1 * h; s.spine![0] += 0.04 * g;
    s.look = [0.03 + 0.05 * b, 0.1 * drift(t, 6), 0.06 * h]; return s;
  } },
  talk2: { dur: 8, frames: 63, fn: (t) => {
    const s = idleBase(t, 0.9, 1), g = ges(t, 0.3, 0.72), h = ges(t, 0.33, 0.66), k = ges(t, 0.05, 0.16);
    const b = beats(t, [0.1, 0.4, 0.46, 0.55, 0.62]), nod = beats(t, [0.84, 0.9]);
    s.arms = [talkArm(s, 0, [0.15, 1.16, -0.3], h, b, drift(t, 2, 3)), talkArm(s, 1, [0.17, 1.1, -0.3], Math.max(g, k), b * 0.8)];
    s.chest![1] = -0.08 * g; s.look = [0.05 + 0.08 * nod, -0.1 * drift(t, 14), -0.05]; return s;
  } },
  talk3: { dur: 8, frames: 60, fn: (t) => { // listens and nods, then answers with an open hand
    const s = idleBase(t, 1, 2), g = ges(t, 0.4, 0.75), h = ges(t, 0.45, 0.7), nod = beats(t, [0.08, 0.14, 0.2, 0.3]), b = beats(t, [0.5, 0.58, 0.66]);
    s.arms = [talkArm(s, 0, [0.24, 1.08, -0.26], h, b), talkArm(s, 1, [0.24, 1.12, -0.28], g, b)];
    s.arms[1].sh = [0, 0.015 * g, 0];
    s.look = [0.05 + 0.1 * nod, 0.1 * g, 0.07 * g]; return s;
  } },
};

/** Baked after every older clip, so their seeds and atlas rows stay put. */
export const LATER: Clips = {
  sitBag: { dur: 10, frames: 44, seat: true, prop: PROP.lapBag, fn: (t) => { // both forearms resting over a bag on the lap
    const g = seen(SEEN.RIDE2.gaze, t + 0.3), w = seen(SEEN.RIDE3.sway, t);
    const s = seated(t, 0.08, 0.5, 0.1 + 0.1 * g, 0.04 * w, -0.03);
    s.pelvis = [-0.1, 0, 0];
    s.look = [0.12, 0.4 + 0.5 * g, 0.04];
    legs(s, 0.12, 0.04, -0.1);
    const [x, y, z] = LAP_BAG.at, h = LAP_BAG.half;
    s.arms = [
      { at: [x + 0.02, y + 0.02, z - h[2] - 0.045], bone: B.pelvis, pole: [0.6, -0.8, 0.2], aim: [[-1, -0.1, 0.1], [0, 0, 1], 0.8], curl: 0.5 },
      { at: [x - 0.02, y + h[1] + 0.025, z - 0.01], bone: B.pelvis, pole: [0.6, -0.8, 0.2], aim: [[-1, -0.2, -0.3], [0, -1, 0.2], 0.8], curl: 0.5 },
    ];
    return s;
  } },
};
