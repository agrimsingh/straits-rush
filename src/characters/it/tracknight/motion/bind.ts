/** Repacks skin weights as a blend of two solved bones, so a vertex reads at most four texels. Node-safe. */
import { smooth, type Body } from './skeleton';

/** Solved bones: 0 ground, 1 torso, 2 head, then upper arm and forearm of each side. */
export const BONES = 7;

/**
 * From (side, arm, forearm, head) to (bone a, bone b, weight of b, knee).
 * Without `S` (rigged bodies, whose posture is unknown here) the legs are left to the shader: knee < 0.
 */
export function bind(skin: Float32Array, pos?: ArrayLike<number>, S?: Body): Float32Array {
  const n = skin.length / 4, out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const o = i * 4, side = skin[o]!, arm = skin[o + 1]!, fore = skin[o + 2]!, head = skin[o + 3]!;
    let a = 1, b = 1, w = 0, knee = 0;
    if (side !== 0 && arm > 0.02) {
      const up = side < 0 ? 3 : 5;
      if (arm < 0.98 && fore < 0.5) { b = up; w = arm; }
      else { a = up; b = up + 1; w = fore; }
    } else if (head > 0.02) { b = 2; w = head; }
    else if (S && pos) {
      const h = pos[i * 3 + 1]!, hip = S.pelvis.y, kn = Math.min(S.knee, hip - 0.1);
      a = 0; b = 1;
      if (S.seated) w = smooth(hip - 0.02, hip + 0.3, h);
      else {
        w = 0.5 * (Math.min(1, Math.max(0, (h - 0.08) / (hip - 0.08))) + smooth(0.06, hip + 0.08, h));
        knee = Math.max(0, Math.min(1, h < kn ? (h - 0.08) / (kn - 0.08) : (hip - h) / (hip - kn)));
      }
    } else knee = -1;
    if (w > 0.98) { a = b; w = 0; } else if (w < 0.02) { b = a; w = 0; }
    out[o] = a; out[o + 1] = b; out[o + 2] = w; out[o + 3] = knee;
  }
  return out;
}
