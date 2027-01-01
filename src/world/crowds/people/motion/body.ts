/** Standing and seated bases, and the hand placements clips share. */
import { B, eul, type V3 } from '../rig';
import { breath, drift, ease, hash, keys, reachY, S, sm, track, type ArmSpec, type FootSpec, type Spec } from './core';

/** State of the clip being baked. */
export const ctx = { seat: 0.45, dur: 8, seed: 0 };
export const breaths = () => Math.max(1, Math.round(ctx.dur / 4));
/** Seconds as a fraction of the current loop. */
export const sec = (s: number) => s / ctx.dur;

/** Held props. Ids above 2 are ignored by renderers that don't draw them; see ./props for grip frames. */
export const PROP = { none: 0, phone: 1, cup: 2, chopsticks: 3, spoon: 4, cleaver: 5, ladle: 6, cloth: 7, lapBag: 8 } as const;
export interface ClipDef { dur: number; frames?: number; prop?: number; once?: boolean; seat?: boolean; fn: (t: number) => Spec }
export type Clips = Record<string, ClipDef>;

export type Stance = 0 | 1 | 2 | 3;
/** Arm hanging relaxed. */
export const hang = (sw = 0.02, el = 0.26, ab = 0.075, tw = 0.4): ArmSpec => ({ sw, el, ab, tw, curl: 0.4, hang: 0.7, wf: 0.1 });
/** Move from the relaxed arm `rest` into an IK placement. */
export const into = (rest: ArmSpec, on: ArmSpec, e: number): ArmSpec => ({ ...on, from: rest, mix: Math.min(1, Math.max(0, e)) });

/** Uneven glances. */
export const gaze = (t: number, amp = 0.75, n = 4, off = 0) => keys(t, track(ctx.seed + off, n, amp), Math.min(0.2, sec(0.6)));
const F = (x: number, f: number, yaw: number): FootSpec => ({ x, f, yaw });
// Stance layouts and the weight each favours (+ = right leg).
const FEET: [number, number, number, number, number, number][] = [
  [-0.13, 0.08, 0.26, 0.11, -0.02, -0.18],
  [-0.17, 0.17, 0.4, 0.06, -0.01, -0.12],
  [-0.13, 0.12, 0.3, 0.1, -0.04, -0.24],
  [-0.1, -0.04, 0.18, 0.15, 0.1, -0.32],
];
const LOAD: [number, number][] = [[1, -0.95], [1, 0.75], [1, -0.9], [-1, 0.9]];
/** Each stance stands turned off square. */
const TURN = [0.22, -0.24, 0.3, -0.3];

/** Weight on the right (+) or left (-) leg: long rests joined by unhurried shifts. */
export function load(t: number, st: number) {
  const [a, b] = LOAD[st]!, o = hash(ctx.seed * 1.9), hold = 0.3 + 0.2 * hash(ctx.seed * 2.3);
  const m = Math.min(0.25, sec(1.0));
  return keys(t + o, [[0, a], [1 - hold - m, b]], m) + 0.14 * drift(t, ctx.seed + 4, 3);
}

export function idleBase(t: number, w = 1, stance: Stance | 'a' | 'b' = 0): Spec {
  const st = stance === 'a' ? 0 : stance === 'b' ? 1 : stance;
  const br = breath(t, breaths(), ctx.seed) - 0.4;
  const sh = load(t, st) * w, late = load(t - sec(0.25), st) * w;
  const q = FEET[st]!;
  const feet: [FootSpec, FootSpec] = [F(q[0], q[1], q[2]), F(q[3], q[4], q[5])];
  // The free knee turns slightly inward.
  feet[0].pole = [-0.15 - 0.15 * Math.max(0, -sh) + 0.2 * Math.max(0, sh), 0.05, -1];
  feet[1].pole = [0.15 + 0.15 * Math.max(0, sh) - 0.2 * Math.max(0, -sh), 0.05, -1];
  const gz = gaze(t) * Math.min(1, w), lag = gaze(t - sec(0.3)) * Math.min(1, w);
  const pelvis: [number, number, number] = [0.02, (TURN[st]! * 0.7 + 0.14 * sh) * Math.min(1, w * 1.2) + 0.08 * lag, 0.14 * sh];
  const rx = 0.095 * sh + (q[0] + q[3]) * 0.5, rz = 0.016 * drift(t, ctx.seed + 8, 2) * w;
  const qp = eul(...pelvis), r: V3 = [rx, 0, rz];
  // The loaded leg is nearly straight; the other carries a soft knee.
  // The free heel may rise a little so the loaded leg can stay straight.
  const y0 = reachY(r, qp, feet[0], 0, 0.999), y1 = reachY(r, qp, feet[1], 1, 0.999);
  const free = sh > 0 ? 0 : 1, gap = free ? y0 - y1 : y1 - y0, give = Math.max(0, Math.min(0.025, gap)) * sm(0.2, 0.8, Math.abs(sh));
  if (give > 0) feet[free].pitch = -give * 7;
  const y = Math.min(0.95, reachY(r, qp, feet[0], 0, 0.999), reachY(r, qp, feet[1], 1, 0.999)) - 0.001;
  const lift: V3 = [0, 0.008 * br, 0.003 * br];
  const d1 = drift(t, ctx.seed + 11, 2), d2 = drift(t, ctx.seed + 17, 2);
  return {
    root: [rx, y, rz], pelvis,
    spine: [0.0 + 0.02 * br, 0.16 * lag - 0.05 * sh + 0.3 * TURN[st]! * w, -0.16 * late],
    chest: [0.04 - 0.04 * br, 0.26 * lag - 0.06 * sh + 0.3 * TURN[st]! * w, -0.08 * late],
    look: [0.05 + 0.08 * drift(t, ctx.seed + 3, 2), gz, 0.04 * late + 0.03 * d1],
    neck: 0.05,
    arms: [{ ...hang(0.03 + 0.08 * late + 0.05 * d1, 0.24 + 0.12 * late + 0.08 * d2, 0.075), sh: lift }, { ...hang(0.06 - 0.07 * late + 0.05 * d2, 0.3 - 0.12 * late + 0.08 * d1, 0.08, 0.5), sh: lift }],
    feet,
  };
}

export function sitBase(t: number): Spec {
  const H = ctx.seat, br = breath(t, breaths(), ctx.seed) - 0.4, sh = keys(t, [[0.1, 1], [0.58, -0.9]], Math.min(0.25, sec(1.2))) + 0.2 * drift(t, ctx.seed + 2, 2);
  const gz = gaze(t, 0.65, 4), lag = gaze(t - sec(0.3), 0.65, 4);
  const back = Math.max(0, H - 0.45) * 0.5, lift = Math.max(0, H - 0.5), pitch = -0.4 * sm(0.5, 0.62, H);
  return {
    root: [0.012 * sh, H + 0.135, 0.02], pelvis: [-0.2, 0.03 * sh, 0.03 * sh],
    spine: [0.2 + 0.025 * br, 0.05 * sh + 0.1 * lag, -0.03 * sh], chest: [0.15 - 0.035 * br, 0.07 * sh + 0.16 * lag, -0.02 * sh],
    look: [0.1 + 0.06 * drift(t, ctx.seed + 5), gz, 0.04 * sh], neck: 0.1,
    arms: [onThigh(-1, 0.2, 0.06), onThigh(1, 0.24, 0.05)],
    feet: [{ x: -0.11, f: 0.36 - back, lift, pitch, yaw: 0.12, pole: [-0.15, 1, -0.6] }, { x: 0.17, f: 0.52 - back, lift, pitch, yaw: -0.26, pole: [0.36, 1, -0.6] }],
  };
}
/** Palm resting on the thigh, `d` metres from the hip. */
export const onThigh = (sx: number, d: number, inward = 0): ArmSpec => ({
  at: [sx * (0.09 - inward), 0.9 - d, -0.1], bone: sx > 0 ? B.thighR : B.thighL, pole: [0.25, -0.6, 0.7], aim: [[-0.55, -0.15, -1], [-0.2, -1, 0], 0.8], curl: 0.45,
});

export const ch = (x: number, y: number, z: number, o: Partial<ArmSpec> = {}): ArmSpec => ({ at: [x, y, z], chest: true, ...o });
export const gripStrap = (x: number, y: number, z: number): ArmSpec => ({ at: [x, y, z], chest: true, pole: [0.25, -1, 0.15], aim: [[-0.35, 1, 0.1], [-0.4, 0, 1], 0.6], curl: 0.9 });
export const pocket = (sx: number): ArmSpec => ({ at: [sx * 0.112, 0.815, -0.04], bone: B.pelvis, tuck: true, pole: [0.55, -0.4, 1], soft: 0.4 });
/** Hand resting on the crest of the hip, elbow angled back. */
export const onHip = (sx: number): ArmSpec => ({ at: [sx * 0.18, 0.93, -0.03], bone: B.pelvis, pole: [0.5, -0.6, 0.9], aim: [[-0.25, -0.75, -0.6], [-1, 0, 0.1], 0.85], curl: 0.35, soft: 0.6, sh: [0, 0.004, 0.006] });
export const phoneArm = (o: Partial<ArmSpec> = {}): ArmSpec => ch(0.06, 1.17, -0.28, { pole: [0.3, -1, 0.6], ...o });
/** Phone held in both hands in front of the lower chest, elbows by the ribs. */
export const phonePair = (x = 0.02, y = 1.2, z = -0.3, tapL = 0, tapR = 0): [ArmSpec, ArmSpec] => [
  ch(x - 0.035, y - 0.012 + 0.008 * tapL, z + 0.005, { pole: [0.2, -1, 0.5], aim: [[-0.5, 0.35, -0.8], [-0.5, 0.8, 0.3], 0.8], curl: 0.6 }),
  ch(x + 0.035, y + 0.01 * tapR, z + 0.005 * tapR, { pole: [0.2, -1, 0.5], aim: [[-0.5, 0.35, -0.8], [-0.5, 0.8, 0.3], 0.8], curl: 0.6 }),
];
/** One hand loosely holding the other wrist low in front. */
export const wristHold = (y = 0.88): [ArmSpec, ArmSpec] => [
  ch(-0.03, y, -0.17, { pole: [0.3, -0.5, 1], aim: [[-0.6, -0.8, 0], [0, 0, 1], 0.8], curl: 0.5 }),
  ch(0.0, y + 0.03, -0.195, { pole: [0.3, -0.5, 1], aim: [[-0.7, -0.7, 0], [0, 0, 1], 0.8], curl: 0.6 }),
];
/** Hands joined loosely behind the back. */
export const behind = (): [ArmSpec, ArmSpec] => [
  { at: [-0.05, 0.94, 0.165], bone: B.spine, pole: [0.15, -0.6, 1], aim: [[-1, -0.4, 0], [0, 0, -1], 0.8], curl: 0.6, soft: 0.5 },
  { at: [0.05, 0.955, 0.185], bone: B.spine, pole: [0.15, -0.6, 1], aim: [[-1, -0.4, 0], [0, 0, -1], 0.8], curl: 0.6, soft: 0.5 },
];

/** One foot lifts and is set down elsewhere, then returns. Never slides. */
export function shuffle(f: FootSpec, t: number, a: number, b: number, dx: number, df: number): FootSpec {
  const m = sec(0.45), u1 = (t - a) / m, u2 = (t - b) / m;
  const e = ease(0, 1, u1) - ease(0, 1, u2);
  const u = u1 > 0 && u1 < 1 ? u1 : u2 > 0 && u2 < 1 ? u2 : 0;
  return { ...f, x: f.x + dx * e, f: f.f + df * e, lift: 0.04 * S(Math.PI * u) };
}
