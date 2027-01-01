/** What hawkers and their customers do, and worshippers at an evening service. Node-safe. */
import { ACTIONS } from '../../../world/crowds/people/motion/actions';
import { behind, ch, idleBase, into, phonePair, pocket, PROP, sec, type ClipDef } from '../../../world/crowds/people/motion/body';
import { C, drift, env, keys, mix1, onTrunk, reachY, S, TAU, type A3, type ArmSpec, type Spec } from '../../../world/crowds/people/motion/core';
import { IDLES } from '../../../world/crowds/people/motion/idle';
import { wield } from '../../../world/crowds/people/motion/props';
import { B, eul, mix3, type V3 } from '../../../world/crowds/people/rig';
import { trayArms } from '../dinegroup/moves';
import { POSES, type IndoorAct } from '../indoor/acts';

const { stand, bend, folded, hip, open, bagArm, palms, holding, kneel, ges, beats, glance, pair } = POSES;
type Pair = [ArmSpec, ArmSpec];
const held = (t: number, K: [number, number][], s = 0.9) => keys(t, K, sec(s));
const stock = (c: ClipDef, o: Partial<IndoorAct> = {}): IndoorAct => ({ dur: c.dur, fps: 10, fn: c.fn, ...o });

/** Bent over a worktop. */
function worker(t: number, lean: number, yaw: number, shift = 0): Spec {
  const s = idleBase(t, 0.5, 0);
  s.feet = [{ x: -0.14, f: 0.1, yaw: 0.2 }, { x: 0.13, f: -0.08, yaw: -0.25 }];
  s.abs = true;
  const pel: A3 = [lean * 0.6, yaw * 0.3, -shift * 1.2], r: V3 = [shift, 0, 0.02 + lean * 0.1], q = eul(...pel);
  r[1] = Math.min(reachY(r, q, s.feet[0], 0, 0.999), reachY(r, q, s.feet[1], 1, 0.999)) - 0.004;
  s.root = r; s.pelvis = pel; s.spine = [lean * 0.85, yaw * 0.65, 0]; s.chest = [lean, yaw, 0];
  s.neck = 0.12; s.look = [0.6, yaw * 1.2, 0];
  return s;
}
const DOWN: [V3, V3, number] = [[-0.4, -0.1, -1], [0, -1, 0], 0.8];
const rest = (x: number, y = 0.96, z = -0.45): ArmSpec => ({ at: [x, y, z], pole: [0.4, -1, 0.4], world: true, aim: DOWN, curl: 0.4 });
const reach = (at: V3, curl = 0.6): ArmSpec => ({ at, pole: [0.45, -1, 0.4], world: true, aim: [[-0.4, -0.2, -1], [-0.4, -0.9, 0], 0.8], curl, soft: 0.4 });
/** Right palm up under a dish. */
const palm = (x: number, y: number, z: number): ArmSpec => ch(x, y, z, { pole: [0.3, -1, 0.5], aim: [[-0.5, 0, -1], [0, 1, 0], 0.9], curl: 0.4, soft: 0.3 });
const both = (c: V3, w: number): Pair => pair((sx) => ({ at: [c[0] + sx * w, c[1] + 0.01, c[2] + 0.02], pole: [0.5, -1, 0.3], world: true, aim: [[-0.3, 0, -1], [-0.6, 0.7, 0], 0.8], curl: 0.6, soft: 0.3 }));
const cup = (s: Spec, rim: V3): ArmSpec => ({ at: onTrunk(s, B.chest, rim), tool: [-0.045, -0.05, -0.06], pole: [0.35, -1, 0.3], tw: 0, wr: 0, curl: 0.9, soft: 0.3 });
const readPhone = (): ArmSpec => ch(0.08, 1.2, -0.3, { pole: [0.3, -1, 0.5], aim: [[-0.4, 0.4, -0.8], [-0.5, 0.8, 0.3], 0.8], curl: 0.6 });

export const MORE = {
  // ---- behind the counter
  chop: stock(ACTIONS.work!, { right: 'cleaver' }),
  stir: stock(ACTIONS.work2!, { right: 'ladle' }),
  wipe: stock(ACTIONS.work3!, { right: 'cloth' }),
  prep: stock(ACTIONS.work4!),
  ladle: { dur: 8, fps: 8, right: 'ladle', fn: (t) => {
    // Ladles soup from a pot on the left into bowls on the right.
    const u = (t * 2) % 1, over = env(u, 0.25, 0.5, 0.7, 0.95), lift = S(Math.PI * Math.min(1, Math.max(0, (u - 0.2) / 0.8)));
    const s = worker(t, 0.42, mix1(0.3, -0.3, over), mix1(-0.04, 0.04, over));
    s.look = [0.6, mix1(0.4, -0.35, over), 0];
    s.arms = [rest(-0.26, 1.0, -0.42), wield(PROP.ladle, [mix1(-0.18, 0.14, over), 0.95 + 0.2 * lift, -0.62], { pole: [0.6, -1, 0.4], tw: 0.9 * env(u, 0.5, 0.58, 0.65, 0.75), curl: 1 })];
    return s;
  } },
  pack: { dur: 8, fps: 8, fn: (t) => {
    // Folds a takeaway box and knots its bag.
    const u = TAU * 6 * t, up = env(t, 0.55, 0.65, 0.85, 0.95), s = worker(t, 0.38 - 0.25 * up, 0.1 * drift(t, 3));
    s.look = [mix1(0.65, 0.3, up), 0, 0];
    s.arms = [reach([-0.1, 0.98 + 0.2 * up, -0.45 + 0.08 * up]), reach([0.08 + 0.04 * C(u), 1.0 + 0.03 * S(u) + 0.24 * up, -0.46 + 0.08 * up], 0.8)];
    return s;
  } },
  handOver: { dur: 10, fps: 8, right: 'plate', fn: (t) => {
    // Finishes a plate and reaches it across the counter.
    const k = env(t, 0.3, 0.42, 0.62, 0.75), s = worker(t, 0.3 - 0.05 * k, 0.2 * (1 - k));
    s.look = [mix1(0.6, 0.1, k), 0.2 * (1 - k), 0];
    const c = mix3([-0.05, 1.0, -0.38], [0.05, 1.1, -0.62], k);
    s.arms = [reach([-0.12 - 0.1 * k, 1.02 + 0.02 * S(TAU * 12 * t) * (1 - k), -0.42]), { at: c, pole: [0.4, -1, 0.4], world: true, aim: [[-0.4, 0, -1], [0, 1, 0], 0.9], curl: 0.4, soft: 0.3 }];
    return s;
  } },
  takeOrder: { dur: 10, flip: true, fn: (t) => {
    // Listens to a customer, nods and answers.
    const g = ges(t, 0.45, 0.75), b = beats(t, [0.12, 0.2, 0.55, 0.62]), s = bend(stand(t, 0.4, 0, 0.13, 0.06), 0.12);
    s.look = [0.08 + 0.1 * b, 0.1 * drift(t, 5), 0.04];
    s.arms = [rest(-0.2, 1.0, -0.42), into(rest(0.2, 1.0, -0.42), open(1, 0.2, 1.18, -0.38, b), g)];
    return s;
  } },
  beckon: { dur: 9, flip: true, fn: (t) => {
    // Calls out to passers-by.
    const g = ges(t, 0.2, 0.55), w = S(TAU * 18 * t) * g, s = stand(t, 0.5, 0.15, 0.14, 0.06);
    s.look = [0.02, glance(t, 0.5) * (1 - g) - 0.2 * g, 0];
    s.arms = [hip(-1), into(s.arms[1], ch(0.28, 1.36 + 0.04 * w, -0.36, { pole: [0.5, -1, 0.2], aim: [[0, 1, -0.3 - 0.5 * w], [0, 0, 1], 0.8], curl: 0.4, soft: 0.5 }), g)];
    return s;
  } },
  leanOut: { dur: 11, flip: true, fn: (t) => {
    // Waits for the next customer, hands on the counter.
    const s = bend(stand(t, -0.5, 0.1, 0.14, 0.06), 0.2);
    s.look = [0.05, glance(t, 0.7), 0]; s.arms = [rest(-0.22, 1.0, -0.45), rest(0.2, 1.0, -0.46)];
    return s;
  } },
  till: { dur: 9, fn: (t) => {
    // Rings up an order and hands back change.
    const k = ges(t, 0.55, 0.8), tap = Math.abs(S(TAU * 10 * t)) * (1 - k), s = worker(t, 0.25 - 0.1 * k, -0.2 * (1 - k));
    s.look = [mix1(0.55, 0.1, k), -0.2 * (1 - k), 0];
    s.arms = [rest(-0.15, 1.0, -0.4), reach(mix3([0.15, 1.06 + 0.03 * tap, -0.42], [0.08, 1.1, -0.6], k), 0.7)];
    return s;
  } },

  // ---- at the counter and in the queue
  order: { dur: 10, flip: true, fn: (t) => {
    // Points out a dish and tells the hawker.
    const g = ges(t, 0.1, 0.5), h = ges(t, 0.6, 0.85), b = beats(t, [0.2, 0.3, 0.7]), s = bend(stand(t, 0.5, 0.05, 0.12, 0.1), 0.1);
    s.look = [mix1(0.05, 0.3, g) + 0.05 * b, 0.1 * drift(t, 4), 0];
    s.arms = [pocket(-1), into(into(s.arms[1], open(1, 0.2, 1.14, -0.34, b), h), ch(0.18, 1.15, -0.5, { pole: [0.4, -1, 0.3], aim: [[0, -0.3, -1], [-0.8, -0.5, 0], 0.8], curl: 0.7, soft: 0.5 }), g)];
    return s;
  } },
  pay: { dur: 10, right: 'phone', fn: (t) => {
    // Holds a phone out to scan and pay.
    const k = env(t, 0.25, 0.38, 0.65, 0.78), s = bend(stand(t, 0.4, 0, 0.12, 0.1), 0.05 + 0.12 * k);
    s.look = [mix1(0.55, 0.4, k), 0, 0];
    s.arms = [s.arms[0], ch(...mix3([0.08, 1.2, -0.3], [0.1, 1.18, -0.52], k), { pole: [0.3, -1, 0.5], aim: [[-0.3, 0.4, -0.9], [-0.5, 0.8, 0.3], 0.8], curl: 0.6 })];
    return s;
  } },
  collect: { dur: 10, fn: (t) => {
    // Reaches across for the order.
    const k = env(t, 0.3, 0.42, 0.6, 0.75), s = bend(stand(t, 0.3, 0, 0.13, 0.1), 0.06 + 0.18 * k);
    s.look = [mix1(0.15, 0.4, k), 0.2 * drift(t, 6) * (1 - k), 0];
    const a = both([0, 1.08, -0.58], 0.17);
    s.arms = [into(s.arms[0], a[0], k), into(s.arms[1], a[1], k)];
    return s;
  } },
  menu: { dur: 11, flip: true, fn: (t) => {
    // Reads the menu board above the stall.
    const s = stand(t, 0.7, 0.1, 0.12, 0.1); s.chest![0] -= 0.04;
    s.look = [held(t, [[0.1, -0.3], [0.5, -0.22], [0.75, 0.1]], 1.2), held(t, [[0.1, 0.25], [0.4, -0.2], [0.75, 0]], 1.2), 0.05];
    s.arms = folded(); return s;
  } },
  menu2: { dur: 11, flip: true, fn: (t) => {
    const s = idleBase(t, 0.9, 3); s.look = [held(t, [[0.05, -0.28], [0.55, -0.15], [0.8, 0.15]], 1.2), glance(t, 0.35), -0.05];
    s.arms = [hip(-1), pocket(1)]; return s;
  } },
  menuPoint: { dur: 10, flip: true, fn: (t) => {
    // Points at the board for the friend on the left.
    const e = ges(t, 0.1, 0.55), back = ges(t, 0.45, 0.75), s = stand(t, 0.5, 0.1, 0.12, 0.08);
    s.look = [mix1(-0.25, 0.05, back), mix1(-0.1, 0.8, back), 0];
    s.arms[1] = into(s.arms[1], ch(0.22, 1.45, -0.45, { pole: [0.4, -1, 0.3], aim: [[0.1, 0.4, -1], [-0.8, -0.5, 0], 0.8], curl: 0.7, soft: 0.5 }), e); return s;
  } },
  queue: stock(IDLES.queue!, { flip: true, fps: 6 }),
  queue2: stock(IDLES.queue2!, { flip: true, fps: 6 }),
  queue3: { dur: 10, flip: true, fn: (t) => {
    // Waits with both hands in the pockets, looking past the person ahead.
    const e = ges(t, 0.3, 0.6, 1), s = stand(t, -0.8, -0.1, 0.13, 0.1);
    s.chest![2] += 0.06 * e; s.look = [0.02, mix1(glance(t, 0.4), 0.3, e), 0.1 * e]; s.arms = [pocket(-1), pocket(1)]; return s;
  } },
  queue4: { dur: 10, right: 'phone', fn: (t) => {
    const up = ges(t, 0.5, 0.7), s = stand(t, 0.7, 0, 0.12, 0.1);
    s.chest![0] += 0.08 * (1 - up); s.neck = 0.14 * (1 - up); s.look = [mix1(0.6, -0.1, up), 0.2 * up, 0];
    s.arms = phonePair(0.02, 1.18 - 0.06 * up, -0.28, 0, beats(t, [0.1, 0.25, 0.85])); return s;
  } },
  queueBack: { dur: 12, flip: true, fn: (t) => {
    const s = bend(stand(t, 0.5, 0, 0.13, 0.06), 0.08); s.look = [0.05, glance(t, 0.5), 0]; s.arms = behind(); return s;
  } },
  queueBag: { dur: 10, left: 'dabao', fn: (t) => {
    const s = idleBase(t, 0.8, 1); s.chest![2] -= 0.04; s.look = [held(t, [[0.1, -0.15], [0.6, 0.1]]), glance(t, 0.45), 0]; s.arms = [bagArm(), pocket(1)]; return s;
  } },
  queueDrink: { dur: 10, left: 'drink', right: 'phone', fn: (t) => {
    const up = ges(t, 0.55, 0.75), s = idleBase(t, 0.7, 3);
    s.neck = 0.12; s.look = [mix1(0.55, 0.0, up), 0.3 * up, 0]; s.arms = [bagArm(), readPhone()]; return s;
  } },

  // ---- carrying food
  seek: { dur: 10, right: 'tray', fn: (t) => {
    // Looks around for a free table, tray in both hands.
    const a = held(t, [[0.05, 0.7], [0.4, -0.6], [0.75, 0.1]], 1.3), s = stand(t, 0.5, a * 0.3, 0.13, 0.06);
    s.look = [0.15, a, 0]; s.arms = trayArms([s.root[0] * 0.8, 1.0, -0.33]); return s;
  } },
  seek2: { dur: 10, right: 'tray2', fn: (t) => {
    const a = held(t, [[0.1, -0.6], [0.5, 0.5]], 1.3), s = stand(t, -0.5, a * 0.25, 0.13, 0.08);
    s.look = [held(t, [[0.1, 0.15], [0.8, 0.5]]), a, 0]; s.arms = trayArms([s.root[0] * 0.8, 0.98, -0.33]); return s;
  } },
  trayChat: { dur: 9, right: 'tray', fn: (t) => {
    const s = stand(t, 0.6, 0.1, 0.12, 0.08); s.look = [0.08 + 0.08 * beats(t, [0.2, 0.28, 0.6]), 0.15 * drift(t, 9), 0.05];
    s.arms = trayArms([s.root[0] * 0.8 - 0.02, 0.98, -0.33]); return s;
  } },
  bowlWait: { dur: 10, right: 'bowl', fn: (t) => {
    const s = idleBase(t, 0.8, 2); s.look = [held(t, [[0.1, 0.1], [0.6, 0.45], [0.8, 0.1]]), glance(t, 0.6), 0]; s.arms[1] = palm(0.14, 1.08, -0.3); return s;
  } },
  clearUp: { dur: 10, right: 'crockery', fn: (t) => {
    const s = bend(stand(t, 0.3, 0, 0.14, 0.06), 0.1); s.look = [0.3, glance(t, 0.6), 0]; s.arms = trayArms([0, 0.98, -0.35]); return s;
  } },
  sipWait: { dur: 10, right: 'iced', left: 'dabao', fn: (t) => {
    const s = idleBase(t, 0.8, 1); s.look = [0.05, glance(t, 0.5), 0]; s.arms = [bagArm(), cup(s, [0.15, 1.18, -0.25])]; return s;
  } },

  // ---- evening service in the temple
  chantRow: { dur: 12, sync: true, kneel: true, right: 'sutra', fn: (t) => {
    const b = env(t, 0.7, 0.78, 0.82, 0.92), s = kneel(t, 0.7, 0.14 + 0.2 * b, 0.25, 0.03 * drift(t, 2), 0.02 * drift(t, 5));
    s.look = [0.55 + 0.03 * S(TAU * 12 * t) + 0.2 * b, 0.05 * drift(t, 4), 0.03]; s.arms = holding(0.09, 1.14, -0.3); return s;
  } },
  bowRow: { dur: 12, sync: true, kneel: true, fn: (t) => {
    const b = env(t, 0.7, 0.78, 0.82, 0.92), s = kneel(t, 0.55 - 0.25 * b, 0.1 + 0.5 * b, 0.15, 0.02 * drift(t, 3), -0.02);
    s.look = [0.32 + 0.5 * b, 0.04 * drift(t, 6), 0]; s.arms = palms(1.27 + 0.1 * b); return s;
  } },
  chantStand: { dur: 12, right: 'sutra', fn: (t) => {
    const b = env(t, 0.7, 0.78, 0.82, 0.92), s = bend(stand(t, 0.1, 0, 0.1, 0.02), 0.04 + 0.25 * b);
    s.look = [0.5 + 0.2 * b, 0, 0]; s.arms = holding(0.09, 1.16, -0.3); return s;
  } },
} satisfies Record<string, IndoorAct>;

export const CARRY2 = {
  trayL: { side: 0, arm: (): ArmSpec => ({ ...trayArms([0, 1.04, -0.33])[0], chest: true, world: false }) },
  trayR: { side: 1, arm: (): ArmSpec => ({ ...trayArms([0, 1.04, -0.33])[1], chest: true, world: false }) },
  dish: { side: 1, arm: (): ArmSpec => palm(0.13, 1.08, -0.3) },
} satisfies Record<string, { side: 0 | 1; arm: (s: Spec) => ArmSpec }>;
