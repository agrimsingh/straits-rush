/** Keeps fitted bodies upright and their shoes in proportion. Node-safe. */
import { B, BIND } from '../../../world/crowds/people/rig';
import type { Geometry, Manifest } from './format';

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

/**
 * Eases the bind meshes once after loading: a head carried ahead of the hips comes back over them,
 * and shoes lose a little length and bulk. Returns how far each head sat ahead, in metres.
 */
export function tailor(m: Manifest, g: Geometry): number[] {
  const P = g.pos, K = g.skin;
  return m.people.map((p) => {
    const [v0, n] = p.v;
    let h0 = 9, h1 = -9, w0 = 9, w1 = -9;
    for (let i = v0; i < v0 + n; i++) {
      const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
      if (K[i * 3]! > B.head) continue;
      if (y > 1.56 && y < 1.66) { h0 = Math.min(h0, z); h1 = Math.max(h1, z); }
      else if (y > 1.0 && y < 1.12 && Math.abs(x) < 0.12) { w0 = Math.min(w0, z); w1 = Math.max(w1, z); }
    }
    // A backpack hides where the waist ends, so the rig's own axis stands in for it.
    const waist = p.extras.includes('pack') ? 0.01 : (w0 + w1) / 2;
    const ahead = h1 > h0 && w1 > w0 ? waist - (h0 + h1) / 2 : 0;
    const back = clamp(ahead * (p.kind === 'senior' ? 0.5 : 0.85), 0, 0.05);
    const len = p.sex === 'f' ? 0.86 : 0.91, bulk = p.sex === 'f' ? 0.88 : 0.93;
    for (let i = v0; i < v0 + n; i++) {
      const o = i * 3, x = P[o]!, y = P[o + 1]!, z = P[o + 2]!, b = K[i * 3]!;
      if (y > 1.05 && b <= B.handR) {
        // Hands keep to their joints so that what they hold stays in them.
        const arm = b >= B.armL ? ss(0.95, 1.35, y) : 1;
        P[o + 2] = z + back * ss(1.05, 1.55, y) * arm;
      } else if (y < 0.16 && b >= B.thighL && b <= B.toeR) {
        const k = ss(0.16, 0.07, y), cx = x < 0 ? -0.09 : 0.09;
        P[o + 2] = z * (1 - (1 - len) * k * (z < 0 ? 1 : 0.6));
        P[o] = cx + (x - cx) * (1 - (1 - bulk) * k);
        if (y > 0) P[o + 1] = y * (1 - 0.12 * k);
      }
    }
    return ahead;
  });
}

// ---- straightening a solved pose
const q = new Float64Array(4), t = new Float64Array(3), c = new Float64Array(3);
function rot(Q: ArrayLike<number>, o: number, x: number, y: number, z: number, out: Float64Array) {
  const a = Q[o]!, b = Q[o + 1]!, d = Q[o + 2]!, w = Q[o + 3]!;
  const cx = 2 * (b * z - d * y), cy = 2 * (d * x - a * z), cz = 2 * (a * y - b * x);
  out[0] = x + w * cx + b * cz - d * cy; out[1] = y + w * cy + d * cx - a * cz; out[2] = z + w * cz + a * cy - b * cx;
}
function joint(P: Float32Array, b: number, out: Float64Array) {
  const v = BIND[b]!, o = b * 8; rot(P, o, v[0], v[1], v[2], out);
  out[0] += P[o + 4]!; out[1] += P[o + 5]!; out[2] += P[o + 6]!;
}
/** How far a bone tips forward, in radians. */
export function tip(P: Float32Array, b: number) { rot(P, b * 8, 0, 1, 0, t); return Math.atan2(-t[2]!, t[1]!); }
/** Tips bone b back about c by the rotation in q. */
function about(P: Float32Array, b: number) {
  const o = b * 8, ax = q[0]!, aw = q[3]!, x = P[o]!, y = P[o + 1]!, z = P[o + 2]!, w = P[o + 3]!;
  P[o] = aw * x + ax * w; P[o + 1] = aw * y - ax * z; P[o + 2] = aw * z + ax * y; P[o + 3] = aw * w - ax * x;
  rot(q, 0, P[o + 4]! - c[0]!, P[o + 5]! - c[1]!, P[o + 6]! - c[2]!, t);
  P[o + 4] = t[0]! + c[0]!; P[o + 5] = t[1]! + c[1]!; P[o + 6] = t[2]! + c[2]!;
}
function lift(P: Float32Array, from: number, a: number, arms: boolean) {
  if (Math.abs(a) < 1e-4) return;
  q[0] = Math.sin(a / 2); q[3] = Math.cos(a / 2);
  joint(P, from, c);
  for (let b = from; b <= (arms ? B.handR : B.head); b++) about(P, b);
}
const L0 = new Float64Array(3), R0 = new Float64Array(3), L1 = new Float64Array(3), R1 = new Float64Array(3);

/**
 * Takes `share` of the forward tip out of the trunk and neck of a walking pose, leaving the head level.
 * Whatever the hands hold moves with them.
 */
export function straighten(P: Float32Array, share: number) {
  if (share <= 0) return;
  const a = clamp(tip(P, B.chest) - 0.02, 0, 0.2) * share, head = tip(P, B.head);
  joint(P, B.handL, L0); joint(P, B.handR, R0);
  lift(P, B.spine, a * 0.4, true);
  lift(P, B.chest, a * 0.6, true);
  lift(P, B.neck, clamp(tip(P, B.neck) - 0.02, 0, 0.2) * share, false);
  // The head stays level, or comes up a little.
  lift(P, B.head, tip(P, B.head) - (head > 0 ? head * (1 - 0.5 * share) : head), false);
  joint(P, B.handL, L1); joint(P, B.handR, R1);
  for (let j = 0; j < 3; j++) {
    const l = L1[j]! - L0[j]!, r = R1[j]! - R0[j]!;
    P[20 * 8 + 4 + j] = P[20 * 8 + 4 + j]! + l;
    P[19 * 8 + 4 + j] = P[19 * 8 + 4 + j]! + r; P[21 * 8 + 4 + j] = P[21 * 8 + 4 + j]! + r;
  }
}
