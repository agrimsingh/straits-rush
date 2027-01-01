/** What people do in the rain, authored on the crowd's rig. Node-safe. */
import { ch, ctx, gripStrap, hang, idleBase, into, onHip, pocket, sec, wristHold, type Stance } from '../../../world/crowds/people/motion/body';
import { build, bump, drift, env, keys, mix1, S, TAU, wrap, type ArmSpec, type Spec } from '../../../world/crowds/people/motion/core';
import { beat, FANS, filmArms, filmOne } from '../../../world/crowds/people/motion/fans';
import { add, B, BIND, cross, mix3, mul, NB, norm, Pose, qbasis, qmul, qrot, qx, qy, qz, sub, type Q4, type V3 } from '../../../world/crowds/people/rig';
import { ACTS as DRY, blendBone, type Baked } from '../pedfit/acts';

/** `umb` is an open umbrella in the right hand; `phoneL` a phone in the left; */
export type Hold = 'umb' | 'phone' | 'phoneWide' | 'phoneL' | 'hang';
export interface RainAct { dur: number; fps?: number; right?: Hold; left?: Hold; flip?: boolean; /** How far left and forward of the head the umbrella's middle sits. */ tilt?: [number, number]; fn: (t: number) => Spec }

const held = (t: number, K: [number, number][], s = 0.8) => keys(t, K, sec(s));
const beats = (t: number, at: number[]) => at.reduce((m, a, i) => m + (0.7 + 0.3 * ((i * 0.618) % 1)) * bump(t, a, a + sec(0.4)), 0);
const ges = (t: number, a: number, c: number) => env(t, a, a + sec(0.55), c, c + sec(0.7));
const glance = (t: number, a = 0.5) => held(t, [[0.05, a * 0.8], [0.3, -a * 0.3], [0.55, -a], [0.8, a * 0.2]], 0.7);
const idle = (t: number, st: Stance, w = 0.7) => idleBase(t, w, st);

const umb = (x = 0.11, y = 1.2, z = -0.2): ArmSpec => ch(x, y, z, { pole: [0.3, -1, 0.8], handQ: qmul(qy(0.25), qx(1.5)) });
const folded = (): [ArmSpec, ArmSpec] => [
  ch(0.1, 1.17, -0.2, { pole: [0.5, -1, 0.2], aim: [[-1, 0.15, 0.4], [0, 0, 1], 0.8], curl: 0.6, soft: 0.5 }),
  ch(-0.1, 1.21, -0.23, { pole: [0.5, -1, 0.2], aim: [[-1, 0.1, 0.4], [0, 0, 1], 0.8], curl: 0.6, soft: 0.5 }),
];
const hug = (): [ArmSpec, ArmSpec] => [
  ch(0.15, 1.24, -0.17, { pole: [0.2, -1, -0.3], aim: [[-1, 0.3, 0.6], [0, 0, 1], 0.8], curl: 0.6, soft: 0.5 }),
  ch(-0.15, 1.2, -0.19, { pole: [0.2, -1, -0.3], aim: [[-1, 0.3, 0.6], [0, 0, 1], 0.8], curl: 0.6, soft: 0.5 }),
];
const across = (): ArmSpec => ch(0.08, 1.08, -0.2, { pole: [0.4, -1, 0.3], aim: [[-1, 0, -0.1], [0, -0.3, 1], 0.8], curl: 0.5 });
const talk = (s: Spec, side: 0 | 1, e: number, b: number): ArmSpec =>
  into(s.arms[side], ch((side ? 1 : -1) * (0.2 + 0.03 * b), 1.14 - 0.05 * b, -0.32, { pole: [0.3, -0.8, 0.8], aim: [[-0.3, 0.3 - 0.25 * b, -1], [-0.7, 0.7, 0], 1], curl: 0.35 }), e);
const phoneL = (e: number, hi: V3): ArmSpec => ch(...mix3([-0.06, 1.18, -0.29], hi, e), { pole: [0.3, -1, 0.1], aim: [[-0.2, mix1(0.4, 1, e), mix1(-0.8, -0.2, e)], [-0.6, mix1(0.8, 0, e), 0.6], 0.8], curl: 0.6, soft: 0.4 });
const hangL: ArmSpec = { sw: 0.02, ab: 0.14, el: 0.12, tw: 0.05, hang: 0.9, wf: 0, curl: 1 };
const hoodEdge = (sx: number): ArmSpec => ({ at: [sx * 0.07, 1.5, -0.13], bone: B.head, pole: [0.3, -1, -0.1], aim: [[-0.4, 1, 0], [0, 0, 1], 0.8], curl: 0.9, soft: 0.5 });
const hunch = (s: Spec, k = 1) => { s.spine![0] += 0.08 * k; s.chest![0] += 0.1 * k; s.neck = 0.12 * k; for (const a of s.arms) a.sh = [0, 0.02 * k, -0.01]; return s; };
const fist = (sx: number, y: number, z = -0.3, x = 0.24): ArmSpec => ch(sx * x, y, z, { pole: [0.5, -1, 0.1], curl: 1, soft: 0.5 });
const waveL = (w: number, y = 1.5): ArmSpec => ch(-0.26 - 0.06 * w, y, -0.3, { pole: [0.6, -1, 0.1], aim: [[0.2 + 0.4 * w, 1, -0.1], [-0.2, 0, -1], 0.9], curl: 0.2, soft: 0.5 });
const clap = (t: number, n: number, y: number): [ArmSpec, ArmSpec] => {
  const o = Math.sin(Math.PI * wrap(t * n)) ** 1.5;
  return [0, 1].map((i) => ch(0.02 + (i ? 1 : -1) * (0.015 + (i ? 0.09 : 0.04) * o), y, -0.32, { pole: [0.25, -1, 0.3], aim: [[0, 0.7, -0.7], [-1, 0, 0], 1], curl: 0 })) as [ArmSpec, ArmSpec];
};
const bounce = (s: Spec, k: number) => { s.root = [s.root[0], s.root[1] - 0.025 * k, s.root[2]]; return s; };
const fan = (name: string, right?: Hold): RainAct => ({ dur: FANS[name]!.dur, fps: FANS[name]!.frames! / FANS[name]!.dur, right, fn: FANS[name]!.fn });

export const ACTS = {
  // ---- waiting out the rain under cover
  waitFold: { dur: 10, flip: true, fn: (t) => { const s = idle(t, 3, 0.8); s.look = [mix1(0.02, -0.25, ges(t, 0.4, 0.6)), glance(t, 0.5), 0.03]; s.arms = folded(); return s; } },
  waitHug: { dur: 9, flip: true, fn: (t) => { const s = hunch(idle(t, 1, 0.6), 0.6); s.look = [0.08, glance(t + 0.4, 0.6), 0.05]; s.arms = hug(); return s; } },
  waitSky: { dur: 10, flip: true, fn: (t) => {
    // Looks up at the sky, then along the street.
    const s = idle(t, 2, 0.8), up = ges(t, 0.05, 0.5);
    s.chest![0] -= 0.06 * up; s.look = [mix1(0.05, -0.4, up), mix1(0.6, -0.1, up), 0]; s.arms = [onHip(-1), s.arms[1]]; return s;
  } },
  waitPalm: { dur: 9, flip: true, fn: (t) => {
    // Holds a palm out to feel whether the rain has eased.
    const s = idle(t, 0, 0.7), e = ges(t, 0.05, 0.65);
    s.spine![0] += 0.08 * e; s.chest![0] += 0.06 * e; s.look = [mix1(0, -0.2, e), 0.3 * (1 - e), 0];
    s.arms[1] = into(s.arms[1], ch(0.2, 1.2 + 0.01 * drift(t, 3, 2), -0.52, { pole: [0.4, -1, 0.3], aim: [[0, 0.1, -1], [0, 1, 0.1], 1], curl: 0.2, soft: 0.5 }), e); return s;
  } },
  waitPockets: { dur: 10, flip: true, fn: (t) => { const s = hunch(idle(t, 2, 0.8), 0.4); s.look = [0.05, glance(t, 0.7), 0]; s.arms = [pocket(-1), pocket(1)]; return s; } },
  waitFurled: { dur: 10, left: 'hang', fn: (t) => { const s = idle(t, 1, 0.7); s.look = [mix1(0.05, -0.2, ges(t, 0.2, 0.4)), glance(t, 0.5), 0]; s.arms[0] = hangL; return s; } },
  waitFurledPhone: { dur: 9, left: 'hang', right: 'phone', fn: (t) => {
    const s = idle(t, 3, 0.7), up = ges(t, 0.6, 0.78);
    s.chest![0] = 0.09; s.neck = 0.15; s.look = [mix1(0.6, 0.05, up), 0.4 * up, 0];
    s.arms = [hangL, ch(0.08, 1.2, -0.3, { pole: [0.3, -1, 0.5], aim: [[-0.4, 0.4, -0.8], [-0.5, 0.8, 0.3], 0.8], curl: 0.6 })]; return s;
  } },
  waitPeer: { dur: 9, flip: true, fn: (t) => {
    // Leans out to look for a ride.
    const s = idle(t, 0, 0.6), e = ges(t, 0.1, 0.6);
    s.spine![0] += 0.12 * e; s.chest![1] += 0.3 * e; s.look = [0.02, mix1(-0.2, 1.0, e), 0]; s.arms = [s.arms[0], gripStrap(0.13, 1.25, -0.15)]; return s;
  } },

  // ---- under an umbrella
  umbWait: { dur: 10, right: 'umb', tilt: [0.12, 0.05], fn: (t) => { const s = idle(t, 1); s.look = [0.05, glance(t, 0.6), 0]; s.arms = [pocket(-1), umb()]; return s; } },
  umbBoth: { dur: 10, right: 'umb', tilt: [0.06, 0.12], fn: (t) => {
    const s = hunch(idle(t, 2, 0.6), 0.5); s.look = [0.12, glance(t, 0.4), 0];
    s.arms = [ch(0.07, 1.08, -0.25, { pole: [0.4, -1, 0.5], curl: 1 }), umb(0.08, 1.2, -0.26)]; return s;
  } },
  umbPhone: { dur: 9, right: 'umb', left: 'phoneL', tilt: [0.1, 0.1], fn: (t) => {
    const s = idle(t, 3), up = ges(t, 0.62, 0.78);
    s.chest![0] = 0.08; s.neck = 0.15; s.look = [mix1(0.58, 0.05, up), 0.15 + 0.3 * up, 0]; s.arms = [phoneL(0, [0, 0, 0]), umb(0.16, 1.16)]; return s;
  } },
  umbFilm: { dur: 9, right: 'umb', left: 'phoneL', tilt: [0.05, -0.04], fn: (t) => {
    const s = idle(t, 0, 0.6), e = 1 - env(t, 0.7, 0.8, 0.88, 0.98), a = held(t, [[0.05, 0.2], [0.4, -0.15]], 1.5) * e;
    s.chest![1] = a * 0.6; s.look = [mix1(0.55, -0.05, e), a, 0]; s.arms = [phoneL(e, [-0.08, 1.5, -0.42]), umb(0.18, 1.2, -0.2)]; return s;
  } },
  umbChat: { dur: 9, right: 'umb', tilt: [0.12, 0.02], fn: (t) => {
    const s = idle(t, 0), g = ges(t, 0.1, 0.55), b = beats(t, [0.2, 0.28, 0.4]);
    s.look = [0.05 + 0.05 * b, 0.1 * drift(t, 6), 0.04]; s.arms = [talk(s, 0, g, b), umb()]; return s;
  } },
  umbShare: { dur: 10, right: 'umb', tilt: [0.23, 0.04], fn: (t) => {
    const s = idle(t, 2, 0.4); s.look = [0.05, mix1(0.1, 0.8, ges(t, 0.3, 0.65)), 0]; s.arms = [s.arms[0], umb(-0.08, 1.24, -0.24)]; return s;
  } },
  umbJoin: { dur: 10, fn: (t) => {
    // Tucked in beside the friend holding the umbrella on the right.
    const s = hunch(idle(t, 1, 0.5), 0.5); s.spine![2] -= 0.06; s.chest![2] -= 0.06;
    s.look = [0.05, mix1(-0.1, -0.8, ges(t, 0.32, 0.68)), -0.06]; s.arms = folded(); return s;
  } },
  umbBag: { dur: 10, right: 'umb', left: 'hang', tilt: [0.12, 0.06], fn: (t) => { const s = idle(t, 3); s.look = [0.05, glance(t, 0.5), 0]; s.arms = [hangL, umb()]; return s; } },

  // ---- in a poncho or jacket
  coatWait: { dur: 10, flip: true, fn: (t) => { const s = hunch(idle(t, 1), 0.5); s.look = [mix1(0.08, -0.15, ges(t, 0.3, 0.5)), glance(t, 0.35), 0]; s.arms = [pocket(-1), pocket(1)]; return s; } },
  coatFold: { dur: 10, flip: true, fn: (t) => { const s = hunch(idle(t, 3), 0.4); s.look = [0.06, glance(t, 0.35), 0]; s.arms = folded().map((a) => ({ ...a, at: [a.at![0], a.at![1], a.at![2] - 0.02] as V3 })) as Spec['arms']; return s; } },
  coatChat: { dur: 9, flip: true, fn: (t) => { const s = idle(t, 2), g = ges(t, 0.15, 0.65), b = beats(t, [0.3, 0.38, 0.5]); s.look = [0.06 + 0.05 * b, -0.1, 0]; s.arms[1] = talk(s, 1, g, b); return s; } },
  coatFilm: { dur: 9, right: 'phone', fn: (t) => { const s = idle(t, 0, 0.6), e = 1 - env(t, 0.7, 0.8, 0.88, 0.98); s.look = [mix1(0.55, -0.05, e), 0.15 * drift(t, 4) * e, 0]; s.arms = filmArms(e, 1.5, -0.38); return s; } },

  // ---- caught without cover
  caughtHug: { dur: 8, flip: true, fn: (t) => { const s = hunch(idle(t, 1, 0.6), 1.3); s.look = [0.25, glance(t, 0.4), 0]; s.arms = hug(); return s; } },

  // ---- spectators under umbrellas
  fanUmb: { dur: 10, right: 'umb', tilt: [0.1, 0.0], fn: (t) => { const s = FANS.watch!.fn(t); s.arms = [s.arms[0], umb(0.1, 1.2, -0.2)]; return s; } },
  fanUmb2: { dur: 10, right: 'umb', tilt: [0.15, 0.0], fn: (t) => { const s = FANS.watch5!.fn(t); s.arms[1] = umb(0.1, 1.22, -0.2); return s; } },
  fanUmbFilm: { dur: 8, right: 'umb', left: 'phoneL', tilt: [0.02, -0.05], fn: (t) => {
    const s = FANS.film2!.fn(t), e = 1 - env(t, 0.7, 0.8, 0.86, 0.97); s.arms = [phoneL(e, [-0.1, 1.5, -0.42]), umb(0.15, 1.22, -0.2)]; return s;
  } },
  fanUmbWave: { dur: 5, fps: 10, right: 'umb', tilt: [0.0, -0.03], fn: (t) => {
    const w = S(TAU * 7 * t), s = bounce(idle(t, 1, 0.4), 0.5 + 0.5 * w); s.look = [0, 0.15 * drift(t, 5), 0];
    s.arms = [waveL(w), umb(0.16, 1.24 + 0.02 * w)]; return s;
  } },
  fanUmbFist: { dur: 5, fps: 10, right: 'umb', tilt: [0.05, -0.03], fn: (t) => {
    const p = beat(t, 8, 5), s = bounce(idle(t, 3, 0.4), 1 - p); s.look = [0.02, 0.1 * drift(t, 6), 0]; s.chest![1] = -0.15 * p;
    s.arms = [fist(-1, 1.2 + 0.2 * p, -0.34), umb(0.15, 1.2 + 0.03 * p)]; return s;
  } },

  // ---- spectators in rainwear
  fanWatch: { ...fan('watch'), flip: true },
  fanWatch2: { ...fan('watch2'), flip: true },
  fanWatch5: { ...fan('watch5'), flip: true },
  fanWatch7: { ...fan('watch7'), fn: (t) => { const s = FANS.watch7!.fn(t); s.arms = wristHold(0.95).map((a) => ({ ...a, at: [a.at![0], a.at![1], -0.27] as V3 })) as Spec['arms']; return s; } },
  fanFilm: fan('film', 'phone'),
  fanFilm2: { ...fan('film2', 'phone'), fn: (t) => { const s = FANS.film2!.fn(t); s.arms[1] = filmOne(1 - env(t, 0.7, 0.8, 0.86, 0.97), [0.1, 1.62, -0.42]); return s; } },
  fanClap: { ...fan('clap'), fn: (t) => { const s = FANS.clap!.fn(t); s.arms = clap(t, 9, 1.24); return s; } },
  fanBob: { dur: 5, fps: 10, flip: true, fn: (t) => {
    // Bounces on the spot, one fist pumping low.
    const p = beat(t, 8, 4), s = bounce(idle(t, 1, 0.4), 1 - p); s.look = [0.02, 0.12 * drift(t, 3), 0]; s.chest![0] += 0.06;
    s.arms[1] = fist(1, 1.05 + 0.15 * p, -0.3, 0.24); return s;
  } },
  fanFist: { ...fan('cheer2'), flip: true },
  fanWave: { ...fan('cheer3'), flip: true },
  fanUrge: fan('cheer6'),
} satisfies Record<string, RainAct>;
export type RainActName = keyof typeof ACTS;

/** Arms laid over a walk. */
export const CARRY = {
  umb: { side: 1, arm: umb(0.09, 1.22, -0.19) },
  umbHigh: { side: 1, arm: umb(0.08, 1.27, -0.2) },
  umbShare: { side: 1, arm: umb(-0.08, 1.25, -0.25) },
  umbL: { side: 0, arm: ch(0.08, 1.13, -0.19, { pole: [0.4, -1, 0.5], curl: 1 }) },
  hang: { side: 0, arm: hangL },
  pocket: { side: 0, arm: pocket(-1) },
  across: { side: 0, arm: across() },
  strap: { side: 0, arm: gripStrap(-0.13, 1.25, -0.15) },
  hood: { side: 1, arm: hoodEdge(1) },
} satisfies Record<string, { side: 0 | 1; arm: ArmSpec }>;
export type CarryName = keyof typeof CARRY;

const FR = NB * 8 + 2;
export interface Loop extends Baked { rain?: RainAct }

function mirror(p: Pose): Pose {
  const o = new Pose();
  o.tuck = [p.tuck[1], p.tuck[0]];
  const src = (b: number) => (b < 5 ? b : b < 8 ? b + 3 : b < 11 ? b - 3 : b < 15 ? b + 4 : b - 4);
  for (let b = 0; b < NB; b++) { const k = src(b), q = p.q[k]!, v = p.p[k]!; o.q[b] = [q[0], -q[1], -q[2], q[3]]; o.p[b] = [-v[0], v[1], v[2]]; }
  return o;
}

const cache = new Map<string, Loop>();
const seeds = new Map<string, number>(Object.keys(ACTS).map((k, i) => [k, 90 + i * 1.61]));
export function bake(name: RainActName, flip = false): Loop {
  const act: RainAct = ACTS[name];
  flip = flip && !!act.flip;
  const key = name + (flip ? 'M' : '');
  let b = cache.get(key);
  if (b) return b;
  const n = Math.round(act.dur * (act.fps ?? 4)), data = new Float32Array(n * FR), was = { ...ctx };
  ctx.dur = act.dur; ctx.seed = seeds.get(name)!; ctx.seat = 0.45;
  for (let i = 0; i < n; i++) {
    let p = build(act.fn(i / n));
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
  cache.set(key, (b = { act: { dur: act.dur, fn: DRY.gaze.fn }, n, data, rain: act }));
  return b;
}

const carried = new Map<CarryName, Float32Array>(), tmp = new Float64Array(8);
export function carry(name: CarryName, P: Float32Array, w = 1) {
  const c = CARRY[name], a0 = c.side ? B.armR : B.armL;
  let O = carried.get(name);
  if (!O) {
    const s: Spec = { root: BIND[0]!, pelvis: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], arms: [hang(), hang()], feet: [{ x: -0.1, f: 0 }, { x: 0.1, f: 0 }] };
    s.arms[c.side] = c.arm;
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

/** Turns the head and neck by `yaw` about the vertical. */
export function turnHead(P: Float32Array, yaw: number) {
  if (Math.abs(yaw) < 0.01) return;
  for (const [b, k] of [[B.neck, 0.4], [B.head, 1]] as const) {
    const o = b * 8, c = at(P, b, BIND[b]!), q = qmul(qy(yaw * k), [P[o]!, P[o + 1]!, P[o + 2]!, P[o + 3]!]);
    put(P, b, q, sub(c, qrot(q, BIND[b]!)));
  }
}

function phone(P: Float32Array, c: V3, wide: boolean) {
  const z = norm(sub(at(P, B.head, [0, 1.6, 0]), c)), x = norm([z[2], 0, -z[0]]), y = cross(z, x);
  let q = qbasis(x, y, z);
  if (wide) { q = qmul(q, qz(Math.PI / 2)); put(P, 21, q, sub(c, qrot(q, [0, 0.04, 0]))); }
  else put(P, 21, q, add(add(c, mul(z, 0.02)), mul(y, -0.03)));
}

/** Places what the hands hold. An umbrella leans so its middle sits over the head, `lean` metres left and `fwd` forward of it. */
export function hold(P: Float32Array, right: Hold | undefined, left: Hold | undefined, lean = 0.03, fwd = 0.08) {
  if (right === 'umb') {
    const g = grip(P, 1, 0.026, 0.097), h = at(P, B.head, [0, 1.62, 0]);
    let dx = h[0] - lean - g[0], dz = h[2] - fwd - g[2];
    const l = Math.hypot(dx, dz), most = lean > 0.15 ? 0.22 : 0.15;
    if (l > most) { dx *= most / l; dz *= most / l; }
    const up = norm([dx, 0.75, dz]);
    const x = norm(cross(up, [0, 0, 1]));
    put(P, 19, qbasis(x, up, cross(x, up)), g);
  }
  else if (right === 'phone') phone(P, grip(P, 1, 0.03, 0.08), false);
  else if (right === 'phoneWide') phone(P, mix3(grip(P, 1, 0.03, 0.08), grip(P, 0, 0.03, 0.08), 0.5), true);
  if (left === 'phoneL') phone(P, grip(P, 0, 0.03, 0.08), false);
  else if (left === 'hang') put(P, 20, qz(-0.06), grip(P, 0, 0.026, 0.097));
}
