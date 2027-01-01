/** What passengers and crew do aboard a river boat, authored on the crowd's rig for the fitted bodies. Node-safe. */
import { ch, ctx, hang, idleBase, into, onThigh, phonePair, sec, sitBase, type Stance } from '../../../world/crowds/people/motion/body';
import { breath, bump, drift, env, keys, mix1, reachY, S, TAU, type A3, type ArmSpec, type FootSpec, type Spec } from '../../../world/crowds/people/motion/core';
import { filmOne } from '../../../world/crowds/people/motion/fans';
import { B, eul, mix3, type V3 } from '../../../world/crowds/people/rig';
import { COMMUTE, type Commute, type CommuteName } from '../commuters/acts';
import { ACTS, bakeAct, type Act, type ActName, type Baked } from '../pedfit/acts';

export interface Ride extends Act {
  /** Looks mostly to the right; mirrored, to the left. */
  sided?: boolean;
  /** A bag on the lap. */
  lap?: boolean;
  /** Touches the boat, so it is drawn at the size it was baked for. */
  fitted?: boolean;
}

/** Seat height every seated act is baked for. */
export const SEAT = 0.45;
/** The cabin sill beside a window seat, from the hips: out to the right and up from the seat. */
export const SILL = { x: 0.36, y: 0.3 };
/** The top of a deck rail ahead of someone standing at it. */
export const RAIL = { f: 0.36, y: 1.02 };

const ges = (t: number, a: number, c: number) => env(t, a, a + sec(0.6), c, c + sec(0.75));
const held = (t: number, K: [number, number][], s = 0.8) => keys(t, K, sec(s));
const taps = (t: number, at: number[]) => at.reduce((m, a, i) => m + bump(t, a, a + sec(0.35 + 0.1 * (i % 3))), 0);

function seated(t: number, lean: number, round: number, twist = 0, roll = 0, spread = 0.13, dl = 0, dr = 0): Spec {
  const s = sitBase(t), br = (s.spine![0] - 0.2) * 0.8;
  const foot = (sx: number, o: number): FootSpec => ({ x: sx * spread, f: 0.45 + o, yaw: -sx * (0.08 + spread), pole: [sx * spread * 2, 1, -0.6] });
  s.abs = true; s.root = [s.root[0] * 0.6 - roll * 0.1, s.root[1] - 0.01, 0.02];
  s.pelvis = [lean * 0.6 - 0.1 - round * 0.6, twist * 0.25, roll * 0.3];
  s.spine = [lean - round * 0.2 + br, twist * 0.65, roll * 0.7];
  s.chest = [lean + 0.06 + round * 0.55 - br, twist, roll];
  s.neck = 0.05 + round * 0.3;
  s.feet = [foot(-1, dl), foot(1, dr)];
  return s;
}
/** A steady stance on a moving deck. */
function stand(t: number, w: number, lean = 0, turn = 0, wide = 0.14, back = 0): Spec {
  const br = breath(t, Math.max(1, Math.round(ctx.dur / 4)), ctx.seed) - 0.4, sh = w + 0.15 * drift(t, ctx.seed + 3, 2);
  const feet: [FootSpec, FootSpec] = [
    { x: -wide, f: w > 0 ? 0.06 : -0.03, yaw: 0.2, pole: [-0.15, 0.05, -1] },
    { x: wide, f: w > 0 ? -0.03 : 0.06, yaw: -0.2, pole: [0.15, 0.05, -1] },
  ];
  const pelvis: A3 = [lean * 0.6, turn * 0.3, 0.08 * sh], r: V3 = [0.05 * sh, 0, back], q = eul(...pelvis);
  r[1] = Math.min(0.95, reachY(r, q, feet[0], 0, 0.997), reachY(r, q, feet[1], 1, 0.997)) - 0.004;
  return {
    abs: true, root: r, pelvis, spine: [lean + 0.02 * br, turn * 0.7, -0.04 * sh], chest: [lean * 1.1 + 0.05 - 0.03 * br, turn, -0.02 * sh],
    look: [0.05, turn, 0], neck: 0.04, arms: [hang(0.04, 0.26, 0.09), hang(0.06, 0.3, 0.09, 0.5)], feet,
  };
}
const idle = (t: number, st: Stance) => idleBase(t, 0.8, st);

/** Watching the bank go by on the right, with a look ahead now and then. */
function watch(t: number, far = 0.9, off = 0): [number, number] {
  const K: [number, number][] = [[0.03, -far], [0.25, -far * 0.7], [0.42, -0.1], [0.62, -far * 0.9], [0.84, -far * 0.4]];
  return [held(t + off, K, 1), held(t + off - sec(0.35), K, 1.3)];
}
const scan = (t: number, a = 0.5, off = 0) => held(t + off, [[0.05, a], [0.35, -a * 0.4], [0.6, -a], [0.82, a * 0.3]], 1.1);

const wide = (e: number, y = 1.52, z = -0.36, x = 0.02): [ArmSpec, ArmSpec] => {
  const lo = phonePair(x);
  return [0, 1].map((i) => {
    const l = lo[i]!, hi: V3 = [x + (i ? 0.1 : -0.1), y, z];
    return ch(...mix3(l.at!, hi, e), { pole: mix3(l.pole!, [0.7, -1, 0.2], e), aim: [mix3(l.aim![0], [-0.6, 0.6, -0.5], e), mix3(l.aim![1], [-0.8, 0, 0.5], e), 0.8], curl: 0.7, soft: 0.5 });
  }) as [ArmSpec, ArmSpec];
};
const pointing = (x: number, y: number, z: number): ArmSpec => ch(x, y, z, { pole: [0.4, -1, 0.2], curl: 0.6, soft: 0.5 });
const folded = (): [ArmSpec, ArmSpec] => [
  ch(0.1, 1.17, -0.2, { pole: [0.5, -1, 0.2], aim: [[-1, 0.15, 0.4], [0, 0, 1], 0.8], curl: 0.6, soft: 0.5 }),
  ch(-0.1, 1.21, -0.23, { pole: [0.5, -1, 0.2], aim: [[-1, 0.1, 0.4], [0, 0, 1], 0.8], curl: 0.6, soft: 0.5 }),
];
const shade: ArmSpec = { at: [0.04, 1.67, -0.15], bone: B.head, pole: [0.6, -1, -0.2], aim: [[-1, 0.1, -0.3], [0, -1, 0.2], 0.9], curl: 0.2, soft: 0.5 };
/** Right forearm along the sill, the hand hanging a little over its edge. */
const onSill = (h: number, f = 0.26, over = 0.04): ArmSpec => ({
  at: [SILL.x + over, h + SILL.y + 0.02, -f], elbow: [SILL.x - 0.02, h + SILL.y + 0.02, 0.02], world: true,
  aim: [[0.25, -0.35, -1], [0, -1, 0.2], 0.7], curl: 0.5, soft: 0.4,
});
/** A hand on the rail ahead. */
const onRail = (sx: number, x = 0.24): ArmSpec => ({ at: [sx * x, RAIL.y + 0.02, -RAIL.f - 0.02], pole: [0.4, -0.6, 0.8], world: true, aim: [[-0.1, -0.3, -1], [0, -1, 0.3], 0.8], curl: 0.8, soft: 0.4 });
/** Forearm laid along the rail. */
const acrossRail = (sx: number, x = 0.04, dy = 0): ArmSpec => ({ at: [sx * x, RAIL.y + 0.04 + dy, -RAIL.f - 0.03], elbow: [sx * 0.32, RAIL.y + 0.02, -RAIL.f + 0.02], world: true, aim: [[-1, -0.05, -0.2], [-0.2, -1, 0], 0.8], curl: 0.6 });

const theirs = (n: ActName, o: Partial<Ride> = {}): Ride => ({ ...ACTS[n], ...o });
function commute(n: CommuteName): Ride {
  const c: Commute = COMMUTE[n];
  return { dur: c.dur, seat: c.seat, flip: c.flip, sync: c.sync, fn: c.fn, sided: c.sided, lap: c.worn === 'lap', right: c.hold === 'wide' ? 'phoneWide' : c.hold ? 'phone' : c.right };
}

export const RIDES = {
  // ---- by a window, the bank on the right
  watch: { dur: 14, seat: true, flip: true, sided: true, fn: (t) => {
    const [a, b] = watch(t), s = seated(t, 0.08, 0.25, 0.35 * b, -0.04, 0.13, 0.05, -0.02);
    s.look = [0.02 + 0.06 * drift(t, 4, 2), a, -0.03]; return s;
  } },
  sill: { dur: 14, seat: true, flip: true, sided: true, fitted: true, fn: (t, h) => {
    const [a, b] = watch(t, 1.05, 0.2), s = seated(t, 0.1, 0.22, -0.15 + 0.25 * b, -0.1, 0.14, 0.04, 0);
    s.root[0] += 0.03; s.look = [0.04, a, -0.06];
    s.arms = [onThigh(-1, 0.24, 0.08), onSill(h)]; return s;
  } },
  photo: { dur: 12, seat: true, sided: true, right: 'phoneWide', fn: (t) => {
    const e = 1 - env(t, 0.66, 0.76, 0.88, 0.98), y = (-0.7 + 0.25 * held(t, [[0.05, 1], [0.4, -1]], 2)) * (0.4 + 0.6 * e);
    const s = seated(t, 0.1, 0.2, y * 0.75, 0, 0.14, 0.03, 0);
    s.look = [mix1(0.5, -0.05, e), y, 0]; s.arms = wide(e, 1.52, -0.36); return s;
  } },
  photoUp: { dur: 11, seat: true, sided: true, right: 'phone', fn: (t) => {
    const e = 1 - env(t, 0.55, 0.65, 0.8, 0.92), y = -0.6 + 0.2 * drift(t, 3);
    const s = seated(t, 0.06, 0.2, y * 0.7, 0, 0.13);
    s.look = [mix1(0.5, -0.18, e), y, 0];
    s.arms = [onThigh(-1, 0.24, 0.05), filmOne(e, [0.14, 1.6, -0.4])]; return s;
  } },
  point: { dur: 12, seat: true, flip: true, sided: true, fn: (t) => {
    const e = ges(t, 0.08, 0.55), back = ges(t, 0.4, 0.7), s = seated(t, 0.14, 0.22, -0.3 * e + 0.1, 0, 0.14);
    s.look = [mix1(-0.1, 0.05, back), mix1(-0.9, 0.7, back), 0];
    s.arms = [onThigh(-1, 0.24, 0.05), into(s.arms[1], pointing(0.36, 1.5 + 0.03 * drift(t, 4, 2), -0.48), e)]; return s;
  } },
  selfie: { dur: 12, seat: true, right: 'phone', fn: (t) => {
    // Back to the window on the right, phone up on the left.
    const e = 1 - env(t, 0.6, 0.7, 0.85, 0.96), s = seated(t, 0.04, 0.2, 0.35 * e, 0.06 * e, 0.13);
    s.look = [mix1(0.5, -0.1, e), 0.45 * e, 0.1 * e];
    s.arms = [onThigh(-1, 0.22, 0.06), { ...filmOne(e, [0.05, 1.6, -0.46]), pole: [0.6, -0.9, 0.1] }]; return s;
  } },
  wave: { dur: 12, seat: true, flip: true, sided: true, fn: (t) => {
    const e = ges(t, 0.2, 0.45), k = S(TAU * 16 * t) * e, s = seated(t, 0.1, 0.22, -0.35, 0, 0.14);
    s.look = [0.02, -0.95 + 0.3 * ges(t, 0.65, 0.85), 0];
    s.arms[1] = into(s.arms[1], ch(0.3 + 0.05 * k, 1.55, -0.26, { pole: [0.6, -1, 0.1], aim: [[0.1 + 0.3 * k, 1, -0.1], [-0.2, 0, -1], 0.9], curl: 0.3, soft: 0.5 }), e); return s;
  } },
  fan: { dur: 8, seat: true, right: 'fan', fn: (t) => {
    const k = S(TAU * 18 * t), e = 1 - env(t, 0.7, 0.8, 0.88, 0.98), s = seated(t, 0.02, 0.28, 0.1, 0.03, 0.14, 0.06, 0);
    s.look = [0.04, scan(t, 0.6), 0];
    s.arms[1] = ch(0.16, mix1(1.08, 1.4, e), -0.26, { pole: [0.4, -1, 0.3], aim: [[-0.4 + 0.5 * k * e, 1, 0], [-1, 0, 0.3], 0.9], curl: 0.9, soft: 0.4 }); return s;
  } },
  ahead: { dur: 13, seat: true, flip: true, fn: (t) => {
    // Looks down the aisle, then out to either side.
    const a = held(t, [[0.05, 0.1], [0.3, -0.8], [0.55, 0], [0.72, 0.75]], 1), b = held(t - sec(0.35), [[0.05, 0.1], [0.3, -0.8], [0.55, 0], [0.72, 0.75]], 1.3);
    const s = seated(t, 0.05, 0.28, 0.3 * b, 0.03, 0.14, 0.08, 0); s.look = [0.04, a, 0.03]; s.arms = folded(); return s;
  } },
  slouch: { dur: 14, seat: true, flip: true, sided: true, fn: (t) => {
    // Slumped back against the bench, one shoulder lower.
    const [a, b] = watch(t, 0.7, 0.5), s = seated(t, -0.1, 0.4, 0.25 * b, 0.12, 0.17, 0.1, -0.04);
    s.root[1] -= 0.02; s.look = [0.06, a, 0.1]; s.arms = [onThigh(-1, 0.3, 0.02), onThigh(1, 0.16, 0.1)]; return s;
  } },
  peer: { dur: 12, seat: true, flip: true, sided: true, fn: (t) => {
    // Leans forward to see past the person in front.
    const e = 0.6 + 0.4 * ges(t, 0.1, 0.7), s = seated(t, 0.3 * e, 0.25, -0.4 * e, -0.14 * e, 0.15, 0.02, -0.06);
    s.look = [0.0, -0.75 * e + 0.2 * drift(t, 8), -0.08 * e]; s.arms = [onThigh(-1, 0.3, 0.06), onThigh(1, 0.28, 0.02)]; return s;
  } },
  turnBack: { dur: 14, seat: true, flip: true, fn: (t) => {
    // Half turned to someone in the row behind, on the right.
    const e = 0.5 + 0.5 * ges(t, 0.05, 0.75), s = seated(t, 0.04, 0.25, -0.6 * e, -0.05, 0.14, 0.05, -0.05);
    s.look = [0.08 + 0.06 * taps(t, [0.3, 0.36, 0.5]), -1.35 * e, 0]; return s;
  } },
  easy: commute('sEasy'), upright: commute('sUpright'), lean: commute('sLean'), cross: commute('sCross'), bag: commute('sBag'),
  phone: commute('sPhone'), scroll: commute('sScroll'), chat: commute('sChat'), listen: commute('sListen'),
  drink: theirs('restDrink'),

  // ---- crew
  helm: { dur: 12, seat: true, fitted: true, fn: (t, h) => {
    // Hands on a wheel 0.35 m ahead and 0.35 m above the seat.
    const k = 0.35 * drift(t, 5), s = seated(t, 0.14, 0.2, 0.05 * k, 0, 0.17);
    s.look = [0.05, held(t, [[0.1, 0], [0.4, -0.6], [0.55, 0.05], [0.8, 0.5]], 1), 0];
    const grip = (sx: number): ArmSpec => { const an = 0.5 + sx * k; return { at: [sx * 0.17 * Math.cos(an), h + 0.35 + 0.17 * Math.sin(an), -0.33], pole: [0.5, -1, 0.3], world: true, aim: [[-0.3, 0.5, -0.8], [-1, 0, 0], 0.7], curl: 1 }; };
    s.arms = [grip(-1), grip(1)]; return s;
  } },
  deckhand: { dur: 12, flip: true, fn: (t) => {
    const s = idle(t, 1); s.look = [0.06, scan(t, 0.8), 0]; s.arms = folded(); return s;
  } },
  handRail: { dur: 12, flip: true, fitted: true, fn: (t) => {
    // One hand resting on the rail, the other on the hip.
    const s = stand(t, -1, 0.06, -0.15); s.look = [0.08, scan(t, 0.6, 0.3) - 0.3, 0];
    s.arms = [{ at: [-0.2, 0.97, -0.02], bone: B.pelvis, pole: [0.9, -0.3, 0.5], aim: [[-0.25, -0.75, -0.6], [-1, 0, 0.1], 0.85], curl: 0.35, soft: 0.6 }, onRail(1, 0.2)]; return s;
  } },

  // ---- standing on the open deck
  rail: { dur: 13, flip: true, fitted: true, fn: (t) => {
    const a = scan(t, 0.6), s = stand(t, 1.1, 0.16, 0.25 * a - 0.1);
    s.feet[0].f = 0.12; s.chest![2] += 0.05;
    s.look = [0.1, a, 0.05]; s.arms = [onRail(-1, 0.3), onRail(1, 0.16)]; return s;
  } },
  railLean: { dur: 14, flip: true, fitted: true, fn: (t) => {
    const a = scan(t, 0.55, 0.4), s = stand(t, -0.5, 0.3, 0.15 * a, 0.15, 0.06);
    s.look = [0.1, a, 0]; s.arms = [acrossRail(-1, 0.02), acrossRail(1, 0.06, 0.03)]; return s;
  } },
  railChat: { dur: 12, flip: true, fitted: true, fn: (t) => {
    // One hand on the rail, talking to the friend on the right.
    const g = ges(t, 0.3, 0.7), k = taps(t, [0.42, 0.5, 0.58]), s = stand(t, 0.5, 0.08, -0.35 * g);
    s.look = [0.06 + 0.05 * k, mix1(0.2, -1.0, g), 0]; s.arms = [onRail(-1, 0.22), into(onRail(1, 0.2), ch(0.18, 1.14, -0.3, { pole: [0.3, -0.8, 0.8], aim: [[-0.3, 0.3 - 0.25 * k, -1], [-0.7, 0.7, 0], 1], curl: 0.35 }), g)]; return s;
  } },
  railPhoto: { dur: 12, fitted: true, right: 'phone', fn: (t) => {
    const e = 1 - env(t, 0.6, 0.7, 0.85, 0.96), a = 0.25 * scan(t, 1) * e, s = stand(t, 0.4, 0.08, a * 0.6);
    s.look = [mix1(0.5, -0.05, e), a, 0]; s.arms = [onRail(-1, 0.24), filmOne(e, [0.12, 1.5, -0.42])]; return s;
  } },
  railShade: { dur: 12, flip: true, fitted: true, fn: (t) => {
    const s = stand(t, -0.5, 0.06); s.look = [-0.05, scan(t, 0.4), 0];
    s.arms = [onRail(-1, 0.24), into(onRail(1), shade, 1 - env(t, 0.6, 0.7, 0.85, 0.96))]; return s;
  } },
  view: theirs('view', { sync: false }), viewHigh: theirs('viewHigh'), pointUp: theirs('point'), follow: theirs('follow'),
  gaze: theirs('gaze'), gazeFold: theirs('gazeFold'), talk: theirs('chat'), hear: theirs('listen'),
  selfieLead: theirs('selfieLead'), selfieJoin: theirs('selfieJoin'), selfieCalm: theirs('selfieCalm'),
} satisfies Record<string, Ride>;
export type RideName = keyof typeof RIDES;
export const ride = (n: RideName): Ride => RIDES[n];

const turned = new Map<RideName, Act>();
/** The same act turned the other way, for those whose hands rule out a mirror. */
function otherWay(n: RideName): Act {
  let a = turned.get(n);
  if (!a) {
    const c: Ride = RIDES[n];
    a = { ...c, fn: (t, h, f) => {
      const s = c.fn(t, h, f);
      for (const k of ['look', 'pelvis', 'spine', 'chest'] as const) { const v = s[k]; if (v) s[k] = [v[0], -v[1], -v[2]]; }
      return s;
    } };
    turned.set(n, a);
  }
  return a;
}
/** `flip` mirrors the act, or only its turn when the hands are full. */
export function bakeRide(n: RideName, flip: boolean): Baked {
  const c: Ride = RIDES[n];
  if (flip && !c.flip && c.sided) return bakeAct('r:' + n + '~', otherWay(n), false, SEAT, 0.44, 20);
  return bakeAct('r:' + n, c, flip, SEAT, 0.44, 20);
}
