/**
 * Grip frames for utensils and tools. Every prop is rigid on `handR` and authored in bind space, like the cup.
 * `grip` is where the hand holds it, `axis` points from the grip to the working end, `face` is the working
 * side (spoon bowl opening, blade edge, cloth underside) and `reach` the distance from grip to working end.
 */
import { B, BIND, add, dot, mul, norm, sub, type V3 } from '../rig';
import { PROP } from './body';
import type { ArmSpec } from './core';

export interface PropGrip { id: number; name: string; bone: 'handR'; grip: V3; axis: V3; face: V3; reach: number; length: number }

const W = BIND[B.handR]!;
const at = (x: number, y: number, z: number): V3 => add(W, [x, y, z]);
const def = (id: number, name: string, grip: V3, axis: V3, face: V3, reach: number, length: number): PropGrip => {
  const a = norm(axis);
  return { id, name, bone: 'handR', grip, axis: a, face: norm(sub(face, mul(a, dot(face, a)))), reach, length };
};

export const PROP_GRIPS: Record<number, PropGrip> = {
  // Pencil grip: out between thumb and fingers, angled past the fingertips.
  [PROP.chopsticks]: def(PROP.chopsticks, 'chopsticks', at(-0.025, -0.09, -0.02), [-0.25, -0.9, -0.35], [0, -0.35, 0.9], 0.08, 0.22),
  [PROP.spoon]: def(PROP.spoon, 'spoon', at(-0.025, -0.09, -0.02), [-0.2, -0.85, -0.5], [0, 0.5, -0.85], 0.08, 0.15),
  // Hammer grip: handle through the fist toward the thumb, edge toward the fingers.
  [PROP.cleaver]: def(PROP.cleaver, 'cleaver', at(-0.03, -0.085, 0), [0, -0.64, -0.76], [0, -0.76, 0.64], 0.17, 0.3),
  [PROP.ladle]: def(PROP.ladle, 'ladle', at(-0.03, -0.085, 0), [0, -0.72, -0.7], [0, 0.7, -0.72], 0.3, 0.38),
  [PROP.cloth]: def(PROP.cloth, 'cloth', at(-0.03, -0.09, 0), [0.2, -0.98, 0], [-0.98, -0.2, 0], 0.08, 0.18),
};

/** A bag resting upright on a seated rider's lap, rigid on the pelvis. Centre and half size in bind space. */
export const LAP_BAG: { at: V3; half: V3 } = { at: [0, 1.14, -0.27], half: [0.15, 0.155, 0.075] };

/**
 * Right arm placing the working end of prop `id` at `tip`. The hand stays in line with the forearm; `tw` rolls
 * it about the forearm and `wr`, `wf` bend the wrist.
 */
export function wield(id: number, tip: V3, o: Partial<ArmSpec> = {}): ArmSpec {
  const g = PROP_GRIPS[id]!;
  return { curl: 0.9, soft: 0.3, ...o, at: tip, tool: sub(add(g.grip, mul(g.axis, g.reach)), W) };
}
