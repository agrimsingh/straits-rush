/** Pose over the shared rig plus helper bones. Node-safe. */
import { BIND, NB, PARENT, type Q4, type V3, qmul, qrot, add, sub } from '../../world/crowds/people/rig';
import { HELPER, HELPER_PARENT, LANDMARKS } from '../shared/format';

export const NBONES = 36;
const L = LANDMARKS;

/** Bind pivots of every bone. Props (19..21) ride the hands. */
export const PIVOT: V3[] = [
  ...BIND,
  BIND[10]!, BIND[7]!, BIND[10]!,
  [-0.03, 1.41, -0.01], [0.03, 1.41, -0.01],
  [-0.178, 0.975, 0.012], [0.178, 0.975, 0.012],
  [-0.178, 0.758, 0.012], [0.178, 0.758, 0.012],
  [-0.172, 0.825, -0.012], [0.172, 0.825, -0.012],
  [0, 1.565, -0.005],
  [-L.eyeX, L.eyeY, L.eyeZ], [L.eyeX, L.eyeY, L.eyeZ],
  [-L.eyeX, L.eyeY, L.eyeZ], [L.eyeX, L.eyeY, L.eyeZ],
  [0, 1.66, 0.01],
];
export const PAR: number[] = [...PARENT, 10, 7, 10, ...HELPER_PARENT];

/** Absolute model-space transforms. */
export class Rig {
  q: Q4[] = PIVOT.map(() => [0, 0, 0, 1]);
  p: V3[] = PIVOT.map((v): V3 => [v[0], v[1], v[2]]);
  /** Secondary motion offset for cloth, model space metres. */
  sway: V3 = [0, 0, 0];
  /** Leg swing for cloth folds: x is -1..1 (positive with the left leg forward), y is 0..1 how much the body moves. */
  stride: [number, number] = [0, 0];
}

export const carryPt = (r: Rig, i: number, v: V3): V3 => add(r.p[i]!, qrot(r.q[i]!, sub(v, PIVOT[i]!)));
export const jointAt = (r: Rig, i: number, par = PAR[i]!): V3 => carryPt(r, par, PIVOT[i]!);
export function fk(r: Rig, i: number, local: Q4, par = PAR[i]!) {
  r.p[i] = jointAt(r, i, par);
  r.q[i] = qmul(r.q[par]!, local);
}
export const ID: Q4 = [0, 0, 0, 1];
export { HELPER, NB };
