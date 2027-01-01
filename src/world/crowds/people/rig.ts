/** Canonical skeleton. Model space: metres at 1.70 m stature, facing -Z, left side at -X. */

export const HEIGHT = 1.7;

export const B = {
  pelvis: 0, spine: 1, chest: 2, neck: 3, head: 4,
  armL: 5, foreL: 6, handL: 7,
  armR: 8, foreR: 9, handR: 10,
  thighL: 11, shinL: 12, footL: 13, toeL: 14,
  thighR: 15, shinR: 16, footR: 17, toeR: 18,
} as const;
/** Baked bones. */
export const NB = 19;
/** Extra solved bones: umbrella frame and hand-bag frame. */
export const B_UMBRELLA = 19, B_BAG = 20, B_PHONE = 21, NSOLVED = 22;

export const HIP_X = 0.09, HIP_Y = 0.9, KNEE_Y = 0.49, ANKLE_Y = 0.08;
export const THIGH = HIP_Y - KNEE_Y, SHIN = KNEE_Y - ANKLE_Y;
/** Toe joint ahead of the ankle, heel contact behind it. */
export const BALL_Y = 0.028, BALL_F = 0.13, HEEL_B = 0.055;
export const SHO_X = 0.178, SHO_Y = 1.385, UPPER = 0.285, FORE = 0.25, SHO_Z = 0.012;

export type V3 = [number, number, number];
export type Q4 = [number, number, number, number];

export const BIND: V3[] = [
  [0, 0.95, 0], [0, 1.04, 0.005], [0, 1.2, 0.01], [0, 1.45, 0.018], [0, 1.535, 0.01],
  [-SHO_X, SHO_Y, SHO_Z], [-SHO_X, SHO_Y - UPPER, SHO_Z], [-SHO_X, SHO_Y - UPPER - FORE, SHO_Z],
  [SHO_X, SHO_Y, SHO_Z], [SHO_X, SHO_Y - UPPER, SHO_Z], [SHO_X, SHO_Y - UPPER - FORE, SHO_Z],
  [-HIP_X, HIP_Y, 0], [-HIP_X, KNEE_Y, 0], [-HIP_X, ANKLE_Y, 0], [-HIP_X, BALL_Y, -BALL_F],
  [HIP_X, HIP_Y, 0], [HIP_X, KNEE_Y, 0], [HIP_X, ANKLE_Y, 0], [HIP_X, BALL_Y, -BALL_F],
];
export const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 13, 0, 15, 16, 17];

// ---- small vector / quaternion helpers (bake time) ----
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const ID: Q4 = [0, 0, 0, 1];
export const qaxis = (ax: V3, a: number): Q4 => { const s = Math.sin(a / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(a / 2)]; };
export const qx = (a: number) => qaxis([1, 0, 0], a);
export const qy = (a: number) => qaxis([0, 1, 0], a);
export const qz = (a: number) => qaxis([0, 0, 1], a);
export const qmul = (a: Q4, b: Q4): Q4 => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qconj = (q: Q4): Q4 => [-q[0], -q[1], -q[2], q[3]];
export const qrot = (q: Q4, v: V3): V3 => {
  const x = q[0], y = q[1], z = q[2], w = q[3], a = v[0], b = v[1], c = v[2];
  const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a);
  return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx];
};
export const qnlerp = (a: Q4, b: Q4, t: number): Q4 => {
  const sg = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  const x = a[0] + (b[0] * sg - a[0]) * t, y = a[1] + (b[1] * sg - a[1]) * t, z = a[2] + (b[2] * sg - a[2]) * t, w = a[3] + (b[3] * sg - a[3]) * t;
  const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
  return [x * l, y * l, z * l, w * l];
};
/** Shortest rotation taking unit vector a to unit vector b. */
export const qfrom = (a: V3, b: V3): Q4 => {
  const c = cross(a, b), w = 1 + dot(a, b), l = Math.sqrt(c[0] * c[0] + c[1] * c[1] + c[2] * c[2] + w * w) || 1;
  return [c[0] / l, c[1] / l, c[2] / l, w / l];
};
/** Body-friendly angles. pitch>0 leans/looks forward (down); yaw>0 turns left; roll>0 tilts top to the left. */
export const eul = (pitch = 0, yaw = 0, roll = 0): Q4 => qmul(qy(yaw), qmul(qx(-pitch), qz(roll)));

/** Quaternion from an orthonormal basis (columns). */
export function qbasis(x: V3, y: V3, z: V3): Q4 {
  const m00 = x[0], m01 = y[0], m02 = z[0], m10 = x[1], m11 = y[1], m12 = z[1], m20 = x[2], m21 = y[2], m22 = z[2];
  const tr = m00 + m11 + m22;
  let q: Q4;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]; }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]; }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s]; }
  const l = Math.hypot(q[0], q[1], q[2], q[3]);
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

/** Orientation of a limb whose bind axis is -Y and whose bind hinge axis is +X. */
export function limbQ(dir: V3, hinge: V3): Q4 {
  const y = mul(norm(dir), -1);
  let x = sub(hinge, mul(y, dot(hinge, y)));
  if (len(x) < 1e-4) x = Math.abs(y[0]) < 0.9 ? sub([1, 0, 0], mul(y, y[0])) : sub([0, 0, 1], mul(y, y[2]));
  x = norm(x);
  return qbasis(x, y, cross(x, y));
}

/** Two-bone IK. Returns mid joint, reachable end and bend direction. */
export function ik(root: V3, target: V3, a: number, b: number, pole: V3, most = 0.998) {
  let d = sub(target, root);
  let l = len(d);
  const n = mul(d, 1 / (l || 1));
  l = Math.min(Math.max(l, Math.abs(a - b) + 0.05), (a + b) * most);
  const along = (a * a - b * b + l * l) / (2 * l);
  const h = Math.sqrt(Math.max(0, a * a - along * along));
  let p = sub(pole, mul(n, dot(pole, n)));
  if (len(p) < 1e-4) p = cross(n, [1, 0, 0]);
  p = norm(p);
  d = add(root, mul(n, l));
  return { mid: add(add(root, mul(n, along)), mul(p, h)), end: d, bend: p, n };
}

export class Pose {
  q: Q4[] = BIND.map(() => ID);
  p: V3[] = BIND.map((v) => v);
  /** Per side: 1 when the hand is tucked into a pocket; 0..0.25 curls the fingers. */
  tuck: [number, number] = [0, 0];
  /** Per side: the foot is deliberately off the ground. */
  air: [boolean, boolean] = [false, false];
}

export function child(pose: Pose, i: number): V3 {
  const par = PARENT[i]!;
  return add(pose.p[par]!, qrot(pose.q[par]!, sub(BIND[i]!, BIND[par]!)));
}
/** Point given in bind space, carried by bone i. */
export const carry = (pose: Pose, i: number, v: V3): V3 => add(pose.p[i]!, qrot(pose.q[i]!, sub(v, BIND[i]!)));
export function fk(pose: Pose, i: number, local: Q4) {
  pose.p[i] = child(pose, i);
  pose.q[i] = qmul(pose.q[PARENT[i]!]!, local);
}
