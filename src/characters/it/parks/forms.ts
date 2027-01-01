/** Tai chi forms, stretches and the running stride, authored on the crowd's rig. Node-safe. */
import { cycleLength } from '../../../world/crowds/people/gait';
import { ch, ctx, hang, onThigh } from '../../../world/crowds/people/motion/body';
import { build, C, drift, ease, mix1, reachY, S, TAU, type A3, type ArmSpec, type FootSpec, type Spec } from '../../../world/crowds/people/motion/core';
import { bakeGait } from '../../../world/crowds/people/motion/walk';
import { BIND, eul, mix3, NB, Pose, qrot, sub, type Q4, type V3 } from '../../../world/crowds/people/rig';
import type { Baked } from '../pedfit/acts';

/** A settled stance with soft knees. `turn` turns the trunk left, `drop` lowers the hips. */
function stance(feet: [FootSpec, FootSpec], x: number, z: number, drop: number, turn: number, lean = 0.04, roll = 0): Spec {
  const pelvis: A3 = [0.02 + lean * 0.3, turn * 0.45, roll * 0.3], r: V3 = [x, 0, z], q = eul(...pelvis);
  r[1] = Math.min(0.95, reachY(r, q, feet[0], 0, 0.995), reachY(r, q, feet[1], 1, 0.995)) - drop;
  return { root: r, pelvis, spine: [lean * 0.4, turn * 0.3, roll * 0.4], chest: [lean * 0.3, turn * 0.25, roll * 0.3], look: [0.04, turn * 1.1, roll * 0.5], neck: 0.02, arms: [hang(), hang()], feet };
}
/** Feet apart with the knees tracking over the toes. */
const wide = (w: number, lead = 0, out = 0.25): [FootSpec, FootSpec] => [
  { x: -w, f: lead, yaw: out, pole: [-0.1 - 0.6 * out, 0.05, -1] },
  { x: w, f: -lead, yaw: -out, pole: [0.1 + 0.6 * out, 0.05, -1] },
];
/** An open hand in chest space. `out` is measured outward from the middle for either side. */
const hand = (sx: number, out: number, y: number, fwd: number, fingers: V3, palm: V3, pole: V3 = [0.7, -1, 0.2]): ArmSpec =>
  ch(sx * out, y, -fwd, { pole, aim: [fingers, palm, 0.85], curl: 0.25, soft: 0.6 });
const both = (f: (sx: number) => ArmSpec): [ArmSpec, ArmSpec] => [f(-1), f(1)];

const hip = (sx: number): ArmSpec => ({ at: [sx * 0.2, 1.02, -0.01], bone: 0, pole: [0.9, -0.3, 0.5], aim: [[-0.3, -0.6, -0.7], [-1, 0, 0.1], 0.85], curl: 0.35, soft: 0.6 });
/** 0..1..0 over a loop, lingering at each end. */
const swing = (t: number) => { const u = 0.5 - 0.5 * C(TAU * t); return mix1(u, ease(0, 1, u), 0.6); };

interface Form { dur: number; fn: (t: number) => Spec }

export const FORMS = {
  // Cloud hands: weight and trunk travel side to side while the hands circle past each other.
  cloud: { dur: 10, fn: (t) => {
    const a = TAU * t, g = S(a), late = S(a - 0.5);
    const s = stance(wide(0.22, 0, 0.25), 0.09 * g, 0, 0.05 + 0.012 * C(2 * a), -0.5 * late);
    s.arms = both((sx) => {
      const p = a * sx, up = 0.5 + 0.5 * S(p), across = C(p);
      return hand(sx, 0.12 + 0.12 * across * (up - 0.5) * 2 + 0.04 * up, 1.0 + 0.42 * up, 0.3 + 0.1 * up,
        mix3([-0.6, -0.3, -0.7], [-0.35, 0.9, -0.2], up), mix3([0, -1, 0.1], [-0.2, 0, 1], up), [0.9, -0.8, 0.1]);
    });
    return s;
  } },
  // Grasp the sparrow's tail: draw back, then push forward over the front foot.
  push: { dur: 9, fn: (t) => {
    const e = swing(t), l = swing(t - 0.06);
    const s = stance([{ x: -0.14, f: 0.24, yaw: 0.1, pole: [-0.15, 0.05, -1] }, { x: 0.18, f: -0.2, yaw: -0.6, pole: [0.45, 0.05, -1] }],
      mix1(0.06, -0.05, e), mix1(0.1, -0.12, e), 0.04, mix1(-0.5, 0.15, e), 0.03 + 0.06 * e);
    s.arms = [
      hand(-1, mix1(0.02, 0.14, l), mix1(1.1, 1.34, l), mix1(0.26, 0.52, l), mix3([-0.8, 0.4, -0.4], [-0.1, 0.9, -0.4], l), mix3([0, 0.2, 1], [0, 0.2, -1], l), [0.7, -1, 0]),
      hand(1, mix1(0.22, 0.12, l), mix1(1.22, 1.32, l), mix1(0.18, 0.52, l), mix3([-0.6, 0.6, -0.5], [-0.1, 0.9, -0.4], l), mix3([-0.6, 0.3, -0.6], [0, 0.2, -1], l), [0.6, -1, 0.2]),
    ];
    return s;
  } },
  // Opening form: the arms float up and press down as the knees bend.
  raise: { dur: 8, fn: (t) => {
    const e = swing(t), press = S(TAU * t);
    const s = stance(wide(0.18, 0, 0.12), 0, 0, 0.02 + 0.05 * (1 - e), 0, 0.03);
    s.arms = both((sx) => hand(sx, 0.2 + 0.03 * e, 0.98 + 0.4 * e, 0.26 + 0.26 * e + 0.04 * press, [-0.1, mix1(-0.5, 0.05, e) + 0.2 * press, -1], [0, -1, 0.2], [0.8, -1, 0.1]));
    return s;
  } },
  // Single whip: one arm opens out to the side, the other holds a hook behind.
  whip: { dur: 10, fn: (t) => {
    const e = swing(t), l = swing(t - 0.05);
    const s = stance(wide(0.23, 0.08, 0.3), mix1(0.07, -0.09, e), 0, 0.05, mix1(-0.4, 0.45, e));
    s.arms = [
      hand(-1, mix1(-0.02, 0.52, l), mix1(1.22, 1.4, l), mix1(0.3, 0.3, l), [-0.2, 1, -0.1], mix3([0, 0, 1], [0.3, 0, -1], l), [0.7, -1, 0]),
      hand(1, mix1(0.05, 0.58, l), mix1(1.25, 1.38, l), mix1(0.32, 0.18, l), mix3([-0.5, 0.6, -0.5], [0.3, -0.8, -0.4], l), [-0.3, -0.2, 1], [0.6, -1, 0.1]),
    ];
    return s;
  } },

  // ---- stretches beside the path
  hips: { dur: 8, fn: (t) => {
    const br = S(TAU * 3 * t), d = drift(t, 5);
    const s = stance(wide(0.17, 0.05, 0.3), 0.03 * d, 0, 0.01, 0.15 * d, 0.02 + 0.03 * br);
    s.look = [0.05 + 0.1 * drift(t, 9), 0.6 * drift(t, 7), 0];
    s.arms = both((sx) => ({ ...hip(sx), sh: [0, 0.012 * br, 0] }));
    return s;
  } },
  over: { dur: 12, fn: (t) => {
    const g = S(TAU * t), k = 0.8 * Math.sign(g) * ease(0, 1, Math.abs(g));
    const s = stance(wide(0.2, 0, 0.2), -0.04 * k, 0, 0.02, 0, 0.02, 0.4 * k);
    s.look = [0.05, 0, 0.4 * k];
    s.arms = both((sx) => hand(sx, 0.04, 1.86, 0.06, [-1, 0.1, 0], [0, 1, 0], [1, 0.1, -0.1]));
    return s;
  } },
  lunge: { dur: 10, fn: (t) => {
    const e = 0.5 + 0.5 * S(TAU * 2 * t);
    const s = stance([{ x: -0.14, f: 0.34, yaw: 0.1, pole: [-0.15, 0.2, -1] }, { x: 0.16, f: -0.4, yaw: -0.3, pitch: -0.5, pole: [0.2, 0, -1] }], 0, -0.04 - 0.06 * e, 0.06 + 0.05 * e, 0, 0.12);
    s.arms = [onThigh(-1, 0.3, 0), hip(1)];
    return s;
  } },
  shoulder: { dur: 10, fn: (t) => {
    const e = 0.75 + 0.25 * S(TAU * t);
    const s = stance(wide(0.15, 0.04, 0.25), 0.02, 0, 0.01, 0.2 * e);
    s.look = [0.08, -0.3 * e, 0];
    s.arms = [hand(-1, -0.02, 1.3, 0.22, [-0.3, 0.9, -0.2], [-0.5, 0, 0.8], [0.3, -1, 0]), hand(1, -0.3 - 0.05 * e, 1.34, 0.2, [-1, 0, -0.2], [0, 0, 1], [0, -0.3, -1])];
    return s;
  } },
} satisfies Record<string, Form>;
export type FormName = keyof typeof FORMS;
export const CHI: FormName[] = ['cloud', 'push', 'raise', 'whip'];
export const STRETCH: FormName[] = ['hips', 'over', 'lunge', 'shoulder'];

const FR = NB * 8 + 2;

function mirror(p: Pose): Pose {
  const o = new Pose();
  o.tuck = [p.tuck[1], p.tuck[0]];
  const src = (b: number) => (b < 5 ? b : b < 8 ? b + 3 : b < 11 ? b - 3 : b < 15 ? b + 4 : b - 4);
  for (let b = 0; b < NB; b++) { const k = src(b), q = p.q[k]!, v = p.p[k]!; o.q[b] = [q[0], -q[1], -q[2], q[3]]; o.p[b] = [-v[0], v[1], v[2]]; }
  return o;
}

function pack(frames: Pose[], dur: number): Baked {
  const n = frames.length, data = new Float32Array(n * FR);
  frames.forEach((p, i) => {
    for (let k = 0; k < NB; k++) {
      const o = i * FR + k * 8; let q: Q4 = p.q[k]!;
      if (i && q[0] * data[o - FR]! + q[1] * data[o - FR + 1]! + q[2] * data[o - FR + 2]! + q[3] * data[o - FR + 3]! < 0) q = [-q[0], -q[1], -q[2], -q[3]];
      const t = sub(p.p[k]!, qrot(q, BIND[k]!));
      data.set(q, o); data[o + 4] = t[0]; data[o + 5] = t[1]; data[o + 6] = t[2];
    }
    data[i * FR + NB * 8] = p.tuck[0]; data[i * FR + NB * 8 + 1] = p.tuck[1];
  });
  return { act: { dur, sync: true, fn: () => ({ root: [0, 0, 0], arms: [{}, {}], feet: [{ x: 0, f: 0 }, { x: 0, f: 0 }] }) }, n, data };
}

const cache = new Map<string, Baked>();
export function form(name: FormName, flip = false): Baked {
  const key = name + (flip ? 'M' : '');
  let b = cache.get(key);
  if (b) return b;
  const F: Form = FORMS[name], n = F.dur * 6, was = { ...ctx };
  ctx.dur = F.dur; ctx.seed = 11;
  const frames = Array.from({ length: n }, (_, i) => { const p = build(F.fn(i / n)); return flip ? mirror(p) : p; });
  Object.assign(ctx, was);
  cache.set(key, (b = pack(frames, F.dur)));
  return b;
}

/** One stride of the crowd's run, lasting one second, and its length in metres. */
export function stride(pace: number, scale: number) {
  const L = cycleLength('run', pace, scale, 1), m = Math.round((L / scale) * 5) / 5, key = `run${m}`;
  let b = cache.get(key);
  if (!b) cache.set(key, (b = pack(bakeGait('run', m), 1)));
  return { baked: b, length: m * scale };
}
