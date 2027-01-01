/** Skeletons and skin weights for one-body spectators. Node-safe. Space: metres, +Y up, facing +Z, arm 0 at -X. */
import { Vector3 } from 'three';
import { BIND } from '../../../../world/crowds/people/rig';
import { HELPER_PARENT } from '../../../shared/format';
import { SKELETONS } from '../../../trial/motion/skeletons';

export type V3 = [number, number, number];
export type Pair = [V3, V3];
export const ACTS = ['cheer', 'fist', 'wave', 'clap', 'film', 'bob', 'snap', 'stick'] as const;
export type Act = (typeof ACTS)[number];

/** What a body's manifest carries under `skeleton`. */
export interface SkeletonSpec {
  pose: string;
  act?: string;
  h: number;
  pelvis: V3; head: V3; neck?: V3;
  sh: Pair; el: Pair; hand: Pair;
  hip?: Pair; knee?: Pair; ankle?: Pair;
  free?: [number, number];
  seated?: boolean; senior?: boolean;
}

export interface Arm {
  sh: Vector3; el: Vector3; wr: Vector3; up: number; fore: number; sg: number;
  raised: boolean; bent: boolean;
  /** 0..1 how far the arm may travel. */
  free: number;
}
export interface Body {
  pose: string; act: Act;
  h: number; pelvis: Vector3; neck: Vector3; head: Vector3; chest: Vector3; knee: number;
  arms: [Arm, Arm];
  rail: boolean; seated: boolean; senior: boolean;
  /** Hands fused together. */
  joined: boolean;
  /** Bound in the canonical rest pose, so arms have full range. */
  rigged: boolean;
  /** `free` came from the manifest. */
  pinned: boolean;
  /** Depth of the front of the chest, when measured. */
  front?: number;
}

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const V = (a: ArrayLike<number>) => new Vector3(a[0], a[1], a[2]);
const mid = (p: Pair): V3 => [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2, (p[0][2] + p[1][2]) / 2];

const LIVELY: Record<string, Act> = { cheer: 'cheer', fist: 'fist', wave: 'wave', clap: 'clap', film: 'film', leanCheer: 'wave', leanFilm: 'film', flag: 'wave' };
export const lively = (pose: string) => pose in LIVELY;
const FIXED = new Set(['fold', 'hips', 'pockets', 'lean']);

export function body(s: SkeletonSpec, rigged = false): Body {
  const chest = V(mid(s.sh)), pelvis = V(s.pelvis), head = V(s.head);
  const neck = s.neck ? V(s.neck) : new Vector3((chest.x + head.x) / 2, chest.y + 0.06, (chest.z + head.z) / 2);
  const arm = (a: number): Arm => {
    const sh = V(s.sh[a]!), el = V(s.el[a]!), wr = V(s.hand[a]!);
    const raised = wr.y > sh.y + 0.08;
    const free = s.free ? clamp(s.free[a]!, 0, 1) : FIXED.has(s.pose) ? 0 : 1;
    return { sh, el, wr, up: Math.max(0.05, sh.distanceTo(el)), fore: Math.max(0.05, el.distanceTo(wr)), sg: a ? 1 : -1, raised, bent: !raised && wr.y > el.y - 0.12, free };
  };
  const arms: [Arm, Arm] = [arm(0), arm(1)];
  let act: Act = (ACTS as readonly string[]).includes(s.act ?? '') ? (s.act as Act) : LIVELY[s.act ?? ''] ?? LIVELY[s.pose] ?? (rigged ? 'cheer' : 'clap');
  // Seated arms resting on the thighs are bent, yet free to rise when the manifest says so.
  const lap = !!s.seated && !!s.free && s.free[0] >= 0.99 && s.free[1] >= 0.99;
  if (!rigged && !lively(s.pose) && (FIXED.has(s.pose) || s.pose === 'drink' || arms.some((a) => (a.bent && !lap) || a.raised))) act = 'bob';
  return {
    pose: s.pose, act, h: s.h, pelvis, neck, head, chest, arms,
    knee: s.knee ? mid(s.knee)[1] : pelvis.y * 0.55,
    rail: s.pose.startsWith('lean'), seated: !!s.seated, senior: !!s.senior, joined: false, rigged, pinned: !!s.free,
  };
}

/** A `cast-volume` v2 mesh as a skeleton spec. */
export function legacySpec(id: string, pose: string, M: { sh: number[][]; hand: number[][]; h: number }, senior = false, seated = false): SkeletonSpec {
  if (seated) {
    const sh = M.sh as Pair, hand = M.hand as Pair, c = mid(sh), k = (M.h - c[1]) / 0.31;
    const pelvis: V3 = [c[0], c[1] - 0.44 * k, c[2] - 0.03];
    const el = (a: number): V3 => {
      const s = sh[a]!, w = hand[a]!, sg = a ? 1 : -1;
      return w[1] > s[1] ? [(s[0] + w[0]) / 2 + sg * 0.05, (s[1] + w[1]) / 2 - 0.03, (s[2] + w[2]) / 2] : [s[0] + sg * 0.05, s[1] - 0.25 * k, s[2] + Math.max(0, (w[2] - s[2]) * 0.3)];
    };
    return { pose, h: M.h, pelvis, head: [c[0], c[1] + 0.2 * k, c[2] + 0.03], sh, hand, el: [el(0), el(1)], knee: [[-0.12, pelvis[1], 0.4], [0.12, pelvis[1], 0.4]], seated: true, senior };
  }
  const J = SKELETONS[`${id}:${pose}`], j = (o: number): V3 => [J![o]! / 100, J![o + 1]! / 100, J![o + 2]! / 100];
  const sh = M.sh as Pair, hand = M.hand as Pair, c = mid(sh);
  const pelvis: V3 = J ? j(6) : [c[0], c[1] * 0.66, c[2]];
  const el = (a: number): V3 => (J ? j(a * 3) : [(sh[a]![0] + hand[a]![0]) / 2 + (a ? 0.06 : -0.06), (sh[a]![1] + hand[a]![1]) / 2 - 0.04, (sh[a]![2] + hand[a]![2]) / 2]);
  const k: V3 = J ? j(9) : [pelvis[0], pelvis[1] * 0.55, pelvis[2]];
  return { pose, h: M.h, pelvis, head: J ? j(12) : [c[0], c[1] + 0.2, c[2] + 0.03], sh, hand, el: [el(0), el(1)], knee: [k, k], senior };
}

/** Which mesh of a `cast-volume` pair a person keeps: 0 calm, 1 lively. Fixed for that person. */
export function keepLively(calm: string, hot: string, keen: number): 0 | 1 {
  if (calm === 'film' || calm === 'leanFilm') return 0;
  return keen < (hot === 'film' ? 0.5 : 0.7) ? 1 : 0;
}

/** The canonical rig in this space. */
export function riggedBody(act: Act = 'cheer', senior = false): Body {
  const p = (i: number): V3 => [-BIND[i]![0], BIND[i]![1], -BIND[i]![2]];
  return body({ pose: 'watch', act, h: 1.7, pelvis: p(0), neck: p(3), head: [0, 1.59, 0.01], sh: [p(8), p(5)], el: [p(9), p(6)], hand: [p(10), p(7)], hip: [p(15), p(11)], knee: [p(16), p(12)], ankle: [p(17), p(13)], free: [1, 1], senior }, true);
}

/** Geometry of one level of detail. `pos` holds xyz at `stride` floats apart from vertex `v0`. */
export interface SkinMesh {
  pos: ArrayLike<number>; stride: number; v0?: number; count: number;
  index: ArrayLike<number>; i0?: number; ni?: number;
  /** Signed arm weight per vertex, or its offset in `pos`. */
  arm?: ArrayLike<number> | number;
}

function along(p: Vector3, a: Vector3, b: Vector3, out: number[]) {
  const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z;
  const t = clamp(((p.x - a.x) * bx + (p.y - a.y) * by + (p.z - a.z) * bz) / Math.max(1e-9, bx * bx + by * by + bz * bz), 0, 1);
  out[0] = Math.hypot(p.x - a.x - bx * t, p.y - a.y - by * t, p.z - a.z - bz * t); out[1] = t;
}

/**
 * Skin weights (side, arm, forearm, head) of a fitted mesh. With `measure`, also lowers each arm's `free`
 * where its forearm is fused to the trunk. Measure on the finest level only.
 */
export function skinFitted(S: Body, M: SkinMesh, measure = true): Float32Array {
  const { pos, stride } = M, v0 = M.v0 ?? 0, n = M.count, i0 = M.i0 ?? 0, ni = M.ni ?? M.index.length - i0;
  const out = new Float32Array(n * 4), p = new Vector3(), u = [0, 0], f = [0, 0];
  const at = (i: number) => { const o = (v0 + i) * stride; return p.set(pos[o]!, pos[o + 1]!, pos[o + 2]!); };
  const tips = S.arms.map((A) => A.wr.clone().sub(A.el).normalize().multiplyScalar(0.16).add(A.wr));
  const weight = (i: number) => (typeof M.arm === 'number' ? pos[(v0 + i) * stride + M.arm]! : M.arm![i]!);
  let graded = false, front = -1;
  if (S.pinned && M.arm !== undefined) for (let i = 0; i < n; i++) {
    const w = Math.abs(weight(i));
    if (w > 0.2 && w < 0.8) graded = true;
    at(i);
    if (w === 0 && Math.abs(p.x - S.chest.x) < 0.08 && p.y < S.chest.y - 0.05 && p.y > S.chest.y - 0.35) front = Math.max(front, p.z);
  }
  if (measure && front > S.chest.z) S.front = front;
  for (let i = 0; i < n; i++) {
    at(i);
    let w: number;
    if (M.arm === undefined) {
      // No arm channel: take what lies near a forearm and clear of the trunk.
      w = 0;
      let best = 0.09;
      S.arms.forEach((A, a) => {
        along(p, A.sh, A.el, u); along(p, A.el, tips[a]!, f);
        const d = Math.min(u[1]! > 0.3 ? u[0]! : 1, f[0]!);
        if (d < best && (Math.abs(p.x - S.chest.x) > Math.abs(A.sh.x - S.chest.x) + 0.02 || p.z > S.chest.z + 0.16 || p.y > A.sh.y + 0.1)) { best = d; w = A.sg; }
      });
    } else w = typeof M.arm === 'number' ? pos[(v0 + i) * stride + M.arm]! : M.arm[i]!;
    if (w !== 0) {
      const a = w < 0 ? 0 : 1, A = S.arms[a]!;
      along(p, A.sh, A.el, u); along(p, A.el, tips[a]!, f);
      const s = f[0]! < u[0]! ? f[1]! * (A.fore + 0.16) : (u[1]! - 1) * A.up;
      out[i * 4] = A.sg;
      // Bodies with their own graded shoulder weights keep them.
      out[i * 4 + 1] = graded ? Math.abs(w) : smooth(-A.up + 0.04, -A.up + 0.16, s);
      out[i * 4 + 2] = smooth(-0.07, 0.06, s);
    } else {
      const r = Math.hypot(p.x - S.neck.x, p.z - S.neck.z);
      out[i * 4 + 3] = smooth(S.neck.y - 0.02, S.neck.y + 0.09, p.y) * (1 - smooth(0.13, 0.2, r));
    }
  }
  // Texture seams split vertices, so work on one copy of each position.
  const ids = new Map<number, number>(), W = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    at(i);
    const key = (Math.round(p.x * 500) + 2000) * 16e6 + (Math.round(p.y * 500) + 2000) * 4000 + Math.round(p.z * 500) + 2000;
    let j = ids.get(key); if (j === undefined) ids.set(key, (j = i));
    W[i] = j;
  }
  const fused = [0, 0], total = [0, 0], touch = new Uint8Array(n), E = new Int32Array(ni * 2);
  for (let i = 0; i < n; i++) if (W[i] === i && out[i * 4 + 2]! > 0.5) total[out[i * 4]! < 0 ? 0 : 1]!++;
  for (let k = 0, e = 0; k < ni; k++) { E[e++] = W[M.index[i0 + k]!]!; E[e++] = W[M.index[i0 + k - (k % 3) + ((k + 1) % 3)]!]!; }
  let joined = S.joined;
  for (let k = 0; k < E.length; k += 2) for (let d = 0; d < 2; d++) {
    const a = E[k + d]!, b = E[k + 1 - d]!;
    if (out[a * 4] !== out[b * 4] && out[a * 4 + 2]! > 0.3 && !touch[a]) { if (out[b * 4] !== 0) joined = true; touch[a] = 1; fused[out[a * 4]! < 0 ? 0 : 1]!++; }
  }
  if (measure) {
    S.joined = joined;
    if (!S.pinned) for (let a = 0; a < 2; a++) {
      const A = S.arms[a]!;
      A.free = total[a]! < 12 || Math.min(A.up, A.fore) < 0.12 ? 0 : A.free * (1 - 0.6 * smooth(0.1, 0.4, fused[a]! / total[a]!));
    }
    // Hands held against the body cannot come up to clap.
    if (!lively(S.pose) && (joined || Math.min(S.arms[0].free, S.arms[1].free) < 0.75)) S.act = 'bob';
  }
  const acc = new Float32Array(n * 3);
  for (let pass = 0; pass < 2; pass++) {
    acc.fill(0);
    for (let k = 0; k < E.length; k++) {
      const a = E[k]!, b = E[k ^ 1]!, same = out[a * 4] === out[b * 4] || (joined && out[b * 4] !== 0);
      if (same) { acc[a * 3] += out[b * 4 + 1]!; acc[a * 3 + 1] += out[b * 4 + 2]!; }
      acc[a * 3 + 2]++;
    }
    for (let i = 0; i < n; i++) if (W[i] === i && out[i * 4] !== 0 && acc[i * 3 + 2]! > 0) {
      out[i * 4 + 1] = 0.5 * out[i * 4 + 1]! + (0.5 * acc[i * 3]!) / acc[i * 3 + 2]!;
      out[i * 4 + 2] = 0.5 * out[i * 4 + 2]! + (0.5 * acc[i * 3 + 1]!) / acc[i * 3 + 2]!;
    }
  }
  for (let i = 0; i < n; i++) if (W[i] !== i) out.copyWithin(i * 4, W[i]! * 4, W[i]! * 4 + 4);
  return out;
}

/**
 * Folds canonical rig weights into (side, arm, forearm, head). Positions and normals of the mesh must be
 * turned half a turn about Y (negate x and z) to enter this space.
 */
export function skinRigged(joints: ArrayLike<number>, weights: ArrayLike<number>, count = joints.length / 4): Float32Array {
  const out = new Float32Array(count * 4), w = [0, 0, 0, 0, 0];
  for (let i = 0; i < count; i++) {
    w.fill(0);
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      let b = joints[i * 4 + k]!;
      const x = weights[i * 4 + k]!;
      if (!x) continue;
      sum += x;
      if (b === 22 || b === 23) { w[b === 23 ? 1 : 3]! += x * 0.3; continue; }
      if (b >= 22) b = HELPER_PARENT[b - 22] ?? 2;
      if (b === 21) b = 10; else if (b === 20) b = 7;
      if (b === 4) w[0]! += x; else if (b === 3) w[0]! += x * 0.5;
      else if (b === 8) w[1]! += x; else if (b === 9 || b === 10) { w[1]! += x; w[2]! += x; }
      else if (b === 5) w[3]! += x; else if (b === 6 || b === 7) { w[3]! += x; w[4]! += x; }
    }
    sum ||= 1;
    const a = w[1]! >= w[3]! ? 1 : 3;
    out[i * 4 + 3] = w[0]! / sum;
    if (w[a]! > 0) { out[i * 4] = a === 1 ? -1 : 1; out[i * 4 + 1] = w[a]! / sum; out[i * 4 + 2] = w[a + 1]! / w[a]!; }
  }
  return out;
}
