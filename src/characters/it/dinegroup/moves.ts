/**
 * Authored motion for the people standing at tables. Clips share one loop with the diners, so a diner
 * answers the server. Bake time only.
 */
import { eul, mix3, type V3 } from '../../../world/crowds/people/rig';
import { ch, hang, idleBase, into, pocket } from '../../../world/crowds/people/motion/body';
import { drift, env, mix1, reachY, S, TAU, type A3, type ArmSpec, type Spec } from '../../../world/crowds/people/motion/core';
import { LOOP } from './groups';

export { LOOP };
export type Held = 'tray' | 'rtray' | 'dish' | 'stack' | 'cup' | 'bag' | 'used';
/** A prop in model space: origin, the direction of its +Y and of its -Z. */
export interface Hold { kind: Held; at: V3; up?: V3; fwd?: V3 }
export interface Move { frames?: number; fn: (t: number) => Spec & { hold?: Hold[] } }

function standing(t: number, lean: number, yaw = 0, shift = 0): Spec & { hold?: Hold[] } {
  const s = idleBase(t, 0.4, 0);
  s.feet = [{ x: -0.12, f: 0.08, yaw: 0.15 }, { x: 0.12, f: -0.06, yaw: -0.2 }];
  s.abs = true;
  const pel: A3 = [lean * 0.6, yaw * 0.3, -shift];
  const r: V3 = [shift, 0, 0.02 + lean * 0.14], q = eul(...pel);
  r[1] = Math.min(reachY(r, q, s.feet[0], 0, 0.999), reachY(r, q, s.feet[1], 1, 0.999)) - 0.01 - lean * 0.03;
  s.root = r; s.pelvis = pel; s.spine = [lean * 0.85, yaw * 0.65, 0]; s.chest = [lean, yaw, 0];
  s.neck = 0.1; s.look = [0.5, yaw, 0];
  return s;
}
/** Both hands under the sides of a tray centred at `c`. */
export const trayArms = (c: V3): [ArmSpec, ArmSpec] => [-1, 1].map((sx): ArmSpec => ({
  at: [c[0] + sx * 0.19, c[1] - 0.005, c[2] + 0.02], pole: [0.35, -1, 0.6], world: true, aim: [[-0.3, 0, -1], [-0.4, 1, 0], 0.9], curl: 0.6, soft: 0.3,
})) as [ArmSpec, ArmSpec];

const under = (c: V3): ArmSpec => ({ at: [c[0], c[1] - 0.03, c[2]], pole: [0.5, -1, 0.5], world: true, aim: [[-0.4, 0, -1], [0, 1, 0], 0.9], curl: 0.4, soft: 0.3 });
const both = (c: V3, w: number, dy: number): Spec['arms'] => [-1, 1].map((sx): ArmSpec => ({ at: [c[0] + sx * w, c[1] + dy, c[2] + 0.02], pole: [0.5, -1, 0.3], world: true, aim: [[-0.3, 0, -1], [-0.6, 0.7, 0], 0.8], curl: 0.6 })) as Spec['arms'];

export const MOVES: Record<string, Move> = {
  // Sets a dish down with both hands and straightens.
  serve: { fn: (t) => {
    const k = 0.5 + 0.5 * env(t, 0.12, 0.28, 0.6, 0.78);
    const s = standing(t, 0.12 + 0.36 * k, 0.18 * (1 - k), 0.05 * (1 - k));
    s.look = [0.4 + 0.2 * k, 0.3 * (1 - k), 0];
    const c = mix3([0, 1.02, -0.36], [0.02, 0.86, -0.56], k);
    s.arms = both(c, 0.15, 0.01);
    s.hold = [{ kind: 'dish', at: c }];
    return s;
  } },
  // Tray on the left forearm, lowers a dish with the right.
  serve2: { fn: (t) => {
    const k = 0.3 + 0.7 * env(t, 0.12, 0.28, 0.6, 0.78);
    const s = standing(t, 0.1 + 0.34 * k, -0.2 * k, -0.05 * (1 - k));
    s.look = [0.35 + 0.25 * k, 0.3 * (1 - k), 0];
    const tray: V3 = [-0.3, 1.08 - 0.04 * k, -0.28 - 0.06 * k], d = mix3([0.02, 1.06, -0.4], [0.1, 0.9, -0.56], k);
    s.arms = [under(tray), { at: [d[0] + 0.1, d[1] + 0.01, d[2] + 0.05], pole: [0.5, -1, 0.3], world: true, aim: [[-0.5, -0.1, -1], [-0.5, 0.8, 0], 0.8], curl: 0.6 }];
    s.hold = [{ kind: 'tray', at: tray }, { kind: 'dish', at: d }];
    return s;
  } },
  // Waiter with a round tray of drinks, setting one down.
  waiter: { fn: (t) => {
    const k = 0.25 + 0.75 * env(t, 0.12, 0.28, 0.6, 0.78);
    const s = standing(t, 0.08 + 0.32 * k, -0.22 * k, -0.06 * (1 - k));
    s.look = [0.3 + 0.25 * k, 0.3 * (1 - k), 0];
    const tray: V3 = [-0.3, 1.18 - 0.04 * k, -0.24 - 0.06 * k], d = mix3([-0.02, 1.1, -0.38], [0.1, 0.88, -0.56], k);
    s.arms = [under(tray), { at: [d[0] + 0.045, d[1] + 0.07, d[2] + 0.02], pole: [0.5, -1, 0.3], world: true, aim: [[-0.5, 0, -1], [-1, 0, 0], 0.9], curl: 0.9 }];
    s.hold = [{ kind: 'rtray', at: tray }, { kind: 'cup', at: d }];
    return s;
  } },
  // Clears a stack of crockery from the table.
  clear: { fn: (t) => {
    const k = 0.2 + 0.8 * env(t, 0.1, 0.28, 0.55, 0.75);
    const s = standing(t, 0.12 + 0.36 * k, 0.1 * (1 - k));
    s.look = [0.4 + 0.2 * k, 0.3 * (1 - k), 0];
    const c = mix3([0, 1.0, -0.36], [0, 0.84, -0.54], k);
    s.arms = both(c, 0.14, 0.05);
    s.hold = [{ kind: 'stack', at: c }];
    return s;
  } },
  // Waits with a loaded tray, looking for a seat.
  carry: { frames: 32, fn: (t) => {
    const s = idleBase(t, 1, 2) as Spec & { hold?: Hold[] };
    const c: V3 = [s.root[0] * 0.8 + 0.03, 0.97, -0.32];
    s.arms = trayArms(c); s.look = [0.12 + 0.3 * env(t, 0.6, 0.68, 0.8, 0.88), 0.9 * drift(t, 4, 2), 0];
    s.hold = [{ kind: 'tray', at: c}];
    return s;
  } },
  // Arrives with a tray and lowers it toward the table.
  arrive: { frames: 48, fn: (t) => {
    const k = env(t, 0.15, 0.32, 0.62, 0.8);
    const s = standing(t, 0.06 + 0.3 * k, 0.12 * (1 - k));
    s.look = [0.25 + 0.3 * k, 0.35 * (1 - k), 0];
    const c = mix3([0, 1.02, -0.36], [0, 0.86, -0.54], k);
    s.arms = trayArms(c);
    s.hold = [{ kind: 'tray', at: c }];
    return s;
  } },
  // Chats over a tray held at the waist.
  carry2: { frames: 32, fn: (t) => {
    const s = idleBase(t, 1, 1) as Spec & { hold?: Hold[] };
    const c: V3 = [s.root[0] * 0.8 - 0.03, 0.96, -0.32];
    s.arms = trayArms(c); s.look = [0.12 + 0.06 * S(TAU * 14 * t) * env(t, 0.2, 0.3, 0.5, 0.6), 0.25 * drift(t, 9, 2), 0];
    s.hold = [{ kind: 'tray', at: c }];
    return s;
  } },
  // Returns used crockery.
  used: { frames: 32, fn: (t) => {
    const s = idleBase(t, 0.5, 3) as Spec & { hold?: Hold[] };
    const c: V3 = [s.root[0] * 0.6, 1.0, -0.36];
    s.arms = trayArms(c); s.look = [0.15, 0.5 * drift(t, 6, 2), 0];
    s.hold = [{ kind: 'used', at: c }];
    return s;
  } },
  // Waits in a queue with a takeaway bag in one hand.
  bag: { frames: 32, fn: (t) => {
    const s = idleBase(t, 0.8, 1) as Spec & { hold?: Hold[] };
    const c: V3 = [0.27 + s.root[0] * 0.6, 0.8, -0.04];
    s.arms = [into(hang(), ch(-0.05, 1.18, -0.28, { pole: [0.3, -1, 0.6], curl: 0.6 }), env(t, 0.3, 0.4, 0.7, 0.8)), { at: c, pole: [0.3, -0.3, 1], world: true, aim: [[0, -1, -0.1], [-1, 0, 0], 0.8], curl: 1 }];
    s.look = [0.1 + 0.35 * env(t, 0.3, 0.4, 0.7, 0.8), s.look![1] * 0.6, 0];
    s.hold = [{ kind: 'bag', at: [c[0], c[1] - 0.4, c[2]], fwd: [1, 0, 0] }];
    return s;
  } },
  // Points out a dish on the menu board.
  point: { frames: 40, fn: (t) => {
    const s = idleBase(t, 0.8, 3), k = env(t, 0.2, 0.3, 0.6, 0.7);
    s.look = [-0.25, 0.3 * drift(t, 3, 2), 0];
    s.arms = [pocket(-1), into(hang(), ch(0.25 + 0.08 * S(TAU * 3 * t), 1.5, -0.5, { pole: [0.4, -1, 0.2], curl: 0.6 }), k)];
    return s;
  } },
  // Hawker at the counter hands an order across.
  hand: { fn: (t) => {
    const k = env(t, 0.2, 0.32, 0.6, 0.72), w = S(TAU * 10 * t) * (1 - k);
    const s = standing(t, 0.3 + 0.1 * k, 0.2 * (1 - k));
    s.look = [mix1(0.6, 0.1, k), 0.2 * (1 - k), 0];
    const c: V3 = [0.02 * w, 1.0 + 0.12 * k, -0.42 - 0.25 * k];
    s.arms = [-1, 1].map((sx): ArmSpec => ({ at: [c[0] + sx * 0.12, c[1] + 0.02, c[2] + 0.02], pole: [0.5, -1, 0.3], world: true, aim: [[-0.3, 0, -1], [-0.5, 0.8, 0], 0.8], curl: 0.6 })) as Spec['arms'];
    s.hold = [{ kind: 'dish', at: c }];
    return s;
  } },
};
