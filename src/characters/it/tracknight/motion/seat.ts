/** Sits a body bound in the canonical rig down, so rigged sets can fill seats. Node-safe. */
import { ANKLE_Y, BIND, HIP_Y, KNEE_Y, THIGH } from '../../../../world/crowds/people/rig';
import { HELPER_PARENT } from '../../../shared/format';
import type { SkeletonSpec } from './skeleton';

type V3 = [number, number, number];
/** How far the trunk drops, and the seat height that results. */
const DROP = 0.37;
export const SEAT = 0.44;
const TILT = 1.45, C = Math.cos(TILT), S = Math.sin(TILT);

/** Bone groups: 0 trunk and arms, 1 thigh, 2 shin and foot. */
const group = (b: number) => {
  if (b >= 22) b = HELPER_PARENT[b - 22] ?? 2;
  return b === 11 || b === 15 ? 1 : (b >= 12 && b <= 14) || (b >= 16 && b <= 18) ? 2 : 0;
};
// Knee after the thigh turns forward about the hip.
const KZ = THIGH * S, KY = HIP_Y - DROP - THIGH * C;

/** Moves positions and normals (facing +Z) into the seated pose. */
export function sitDown(pos: Float32Array, nrm: Float32Array, joints: ArrayLike<number>, weights: ArrayLike<number>) {
  const P = new Float32Array(pos.length), N = new Float32Array(nrm.length);
  for (let i = 0; i < pos.length / 3; i++) {
    let t = 0, s = 0, sum = 0;
    for (let k = 0; k < 4; k++) {
      const w = weights[i * 4 + k]!; if (!w) continue;
      const g = group(joints[i * 4 + k]!); sum += w;
      if (g === 1) t += w; else if (g === 2) s += w;
    }
    sum ||= 1; t /= sum; s /= sum;
    const u = 1 - t - s, o = i * 3, x = pos[o]!, y = pos[o + 1]!, z = pos[o + 2]!, dy = y - HIP_Y;
    const ty = HIP_Y - DROP + dy * C + z * S, tz = -dy * S + z * C;
    // Shins stretch a little to reach the ground.
    const sy = y < ANKLE_Y ? y : ANKLE_Y + ((y - ANKLE_Y) * (KY - ANKLE_Y)) / (KNEE_Y - ANKLE_Y);
    P[o] = x + Math.sign(x) * 0.03 * (s + t * Math.min(1, Math.max(0, -dy / THIGH)));
    P[o + 1] = u * (y - DROP) + t * ty + s * sy;
    P[o + 2] = u * z + t * tz + s * (z + KZ);
    const ny = nrm[o + 1]!, nz = nrm[o + 2]!;
    N[o] = nrm[o]!; N[o + 1] = (1 - t) * ny + t * (ny * C + nz * S); N[o + 2] = (1 - t) * nz + t * (-ny * S + nz * C);
  }
  return { pos: P, nrm: N };
}

/** The seated skeleton, arms still hanging so motion has their full range. */
export function seatedSpec(act: string, senior: boolean): SkeletonSpec {
  const p = (i: number): V3 => [-BIND[i]![0], BIND[i]![1] - DROP, -BIND[i]![2]];
  const leg = (y: number, z: number): [V3, V3] => [[-0.12, y, z], [0.12, y, z]];
  return { pose: 'watch', act, h: 1.7 - DROP, pelvis: p(0), neck: p(3), head: [0, 1.59 - DROP, 0.01], sh: [p(8), p(5)], el: [p(9), p(6)], hand: [p(10), p(7)], hip: [p(15), p(11)], knee: leg(KY, KZ), ankle: leg(ANKLE_Y, KZ), free: [1, 1], seated: true, senior };
}
