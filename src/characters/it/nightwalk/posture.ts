/** Mends the baked bodies as they load: straightens knees the pose solver bent, and finds elbows and hands so arms can move. Node-safe. */
import type { BodyInfo, Decoded, Manifest, V3 } from './data';

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
const mid = (a: V3, b: V3): V3 => mul(add(a, b), 0.5);
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** A turn about an axis: x y z, then radians. */
export type Turn = [number, number, number, number];
const NONE: Turn = [1, 0, 0, 0];

function turn(a: V3, b: V3, most: number): Turn {
  const u = unit(a), v = unit(b), k = cross(u, v), s = len(k);
  if (s < 1e-5) return NONE;
  const ax = mul(k, 1 / s);
  return [ax[0], ax[1], ax[2], Math.min(most, Math.atan2(s, dot(u, v)))];
}
function rot(p: V3, t: Turn): V3 {
  const k: V3 = [t[0], t[1], t[2]], c = Math.cos(t[3]), s = Math.sin(t[3]);
  return add(add(mul(p, c), cross(k, p), s), k, dot(k, p) * (1 - c));
}

/** Elbow and hand of an arm from `a` reaching for `goal`, the elbow toward `pole`. */
function ik(a: V3, goal: V3, l1: number, l2: number, pole: V3): [V3, V3] {
  const d = sub(goal, a), u = unit(d), n = Math.min((l1 + l2) * 0.985, Math.max(Math.abs(l1 - l2) + 0.03, len(d)));
  const x = (l1 * l1 - l2 * l2 + n * n) / (2 * n), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const p = unit(add(pole, u, -dot(pole, u)));
  return [add(add(a, u, x), p, h), add(a, u, n)];
}

/** Turns about the shoulder and the elbow that carry the hand to `goal`. The shoulder turns little, so its joint stays closed. */
function reach(S: V3, E: V3, H: V3, goal: V3, pole: V3): [Turn, Turn] {
  const l1 = len(sub(E, S)), l2 = len(sub(H, E)), [E1, H1] = ik(S, goal, l1, l2, pole);
  const up = turn(sub(E, S), sub(E1, S), 0.6);
  const E2 = add(S, rot(sub(E, S), up)), to = up[3] < 0.6 ? sub(H1, E1) : sub(goal, E2);
  return [up, turn(rot(sub(H, E), up), to, 1.6)];
}

/** Arm and body styles, shared with the shader in material.ts. */
const STILL = 0, HANG = 1, GESTURE = 2, SIP = 3, HOLD = 4, TAP = 5, PAN = 6, REACH = 7, DANCE = 8, TOAST = 9, WAVE = 10;
const EASY = 0, TALK = 1, LISTEN = 2, FILM = 3, BROWSE = 4, FIXED = 5, MUSIC = 6, POSED = 7, PHONE = 8, BOUND = 9;
const BODY: Record<string, number> = { talk: TALK, toast: TALK, point: TALK, listen: LISTEN, drink: LISTEN, snack: LISTEN, photo: FILM, photo1: FILM, filmup: FILM, selfie: FILM,
  browse: BROWSE, lean: FIXED, rail: FIXED, raildrink: FIXED, sway: MUSIC, pose: POSED, phone: PHONE, call: BOUND };

export interface Arm { el: V3; hand: V3; style: number; up: Turn; fore: Turn }
/** `sips`: 1 when the second pose sips, 2 when the baked pose does. */
export interface Idle { body: number; sips: number; arms: [Arm, Arm] }

/** Vertices of the figure itself. Props follow, each a run of vertices on one swatch. */
function own(b: BodyInfo, D: Decoded) {
  const [o, n] = b.v, uv = D.uv;
  let i = n;
  while (i > 0) {
    const e = (b.t + i - 1) * 2;
    let k = i - 1;
    while (k > 0 && uv[(b.t + k - 1) * 2] === uv[e] && uv[(b.t + k - 1) * 2 + 1] === uv[e + 1]) k--;
    if (i - k < 8 || Math.abs(D.nrm[(o + k) * 4 + 3]!) !== 127) break;
    i = k;
  }
  return i;
}

/**
 * The solver that baked these bodies kept every knee about 22° bent, pushing it forward. This draws each knee back
 * toward the line from hip to ankle. Dancers keep their bend.
 */
function straighten(b: BodyInfo, D: Decoded, n: number) {
  if (b.pose === 'sway' || b.pose === 'lean') return;
  const o = b.v[0], P = D.pos, L = b.hip[1] - 0.09, K = 0.53, amp = (b.sway === 0 ? 0.07 : 0.062) * L;
  for (let i = o; i < o + n; i++) {
    if (!D.w[i * 4 + 3]) continue;
    const t = (P[i * 3 + 1]! - 0.09) / L, f = t < K ? t / K : (0.97 - t) / (0.97 - K);
    if (f > 0) P[i * 3 + 2]! -= amp * f;
  }
}

interface Fit { S: V3; E: V3; H: V3; move: number; held: V3 | null }

/** Finds the elbow and hand of one arm from how far along it each vertex lies. */
function fit(b: BodyInfo, D: Decoded, n: number, side: number, k: number): Fit | null {
  const o = b.v[0], c = 1 + side, P = D.pos, W = D.w, S = b.sh[side]!;
  let most = 0;
  for (let i = 0; i < b.v[1]; i++) most = Math.max(most, W[(o + i) * 4 + c]!);
  if (most < 4) return null;
  // Centroids of the upper arm and of the near and far halves of the forearm.
  const acc = [0, 0, 0].map(() => ({ p: [0, 0, 0] as V3, t: 0, n: 0 }));
  for (let i = o; i < o + n; i++) {
    const w = W[i * 4 + c]!;
    if (w <= 0) continue;
    const a = w / most, q = a > 0.2 && a < 0.45 ? 0 : a >= 0.58 && a < 0.75 ? 1 : a >= 0.78 ? 2 : -1;
    if (q < 0) continue;
    const A = acc[q]!;
    A.p[0] += P[i * 3]!; A.p[1] += P[i * 3 + 1]!; A.p[2] += P[i * 3 + 2]!; A.t += a; A.n++;
  }
  if (acc.some((A) => A.n < 4)) return null;
  const [U, F1, F2] = acc.map((A) => ({ p: mul(A.p, 1 / A.n), t: A.t / A.n })) as [{ p: V3; t: number }, { p: V3; t: number }, { p: V3; t: number }];
  const l1 = 0.25 * k, l2 = 0.237 * k;
  const f = unit(sub(F2.p, F1.p));
  const Eu = add(S, unit(sub(U.p, S)), l1), Ef = add(F1.p, f, -(F1.t - 0.5) * 0.6);
  const E = add(S, unit(sub(add(mul(Eu, 0.4), Ef, 0.6), S)), l1);
  const H = add(E, unit(sub(F2.p, E)), l2);
  let m = 0;
  const sum: V3 = [0, 0, 0];
  for (let i = o + n; i < o + b.v[1]; i++) if (W[i * 4 + c]! > 0) { sum[0] += P[i * 3]!; sum[1] += P[i * 3 + 1]!; sum[2] += P[i * 3 + 2]!; m++; }
  return { S, E, H, move: most / 127, held: m ? mul(sum, 1 / m) : null };
}

function headOf(b: BodyInfo, D: Decoded, n: number): V3 {
  const sum: V3 = [0, 0, 0];
  let m = 0;
  for (let i = b.v[0]; i < b.v[0] + n; i++) if (D.w[i * 4]! > 120) { sum[0] += D.pos[i * 3]!; sum[1] += D.pos[i * 3 + 1]!; sum[2] += D.pos[i * 3 + 2]!; m++; }
  return m ? add(mul(sum, 1 / m), [0, -0.018, 0.006]) : add(b.neck, [0, 0.145, 0.02]);
}

/** How far below the lips the hand stops for a sip, by what it holds. */
function drop(pose: string, kind: number) {
  if (pose === 'drink') return [0.13, 0.17, 0.15, 0.13, 0.13][kind] ?? 0.13;
  if (pose === 'toast') return [0.13, 0.15, 0.17, 0.13][kind] ?? 0.13;
  if (pose === 'raildrink') return kind ? 0.17 : 0.13;
  return kind === 1 ? 0.17 : 0.1;
}

/** The ways of each pose in which one arm, or both, may hang free. */
const HANGS: Record<string, number[]> = { photo1: [1], selfie: [1], phone: [1], pose: [0, 1, 3], talk: [0, 3], listen: [3, 5], gaze: [3, 4, 6], drink: [1], browse: [1], lookup: [3], point: [0] };

/** Chooses how a body idles from its pose and the way of doing it, as laid out in tools/characters/it/nightwalk/fit/poses.py. */
function plan(b: BodyInfo, F: [Fit | null, Fit | null], head: V3, k: number): Idle {
  const name = b.pose, kind = b.kind ?? 0;
  let body = BODY[name] ?? EASY;
  if ((name === 'listen' && kind === 4) || (name === 'browse' && kind === 3)) body = BOUND;
  const pair = (name === 'drink' && kind === 4) || (name === 'snack' && kind === 2) || (name === 'browse' && kind === 2) || name === 'photo'
    || (name === 'filmup' && kind < 2) || (name === 'selfie' && kind === 1) || (name === 'phone' && kind === 0);
  const chest = mid(b.sh[0], b.sh[1]), both = F[0] && F[1] ? mid(F[0].H, F[1].H) : chest;
  let sips = 0;
  // Of two arms that could hang, where one hand is in a pocket, the one further out hangs.
  const hang = (i: number) => {
    const A = F[i];
    if (!A || A.held || !HANGS[name]?.includes(kind)) return -1;
    const d = sub(A.H, A.S), g = i ? 1 : -1;
    return -d[1] / k > 0.42 && d[2] / k < 0.14 ? (d[0] * g - d[1]) / k : -1;
  };
  const h0 = hang(0), h1 = hang(1), bothHang = name === 'gaze' && kind === 4;
  const arms = [0, 1].map((i): Arm => {
    const A = F[i];
    // A hand at the face stays there.
    if (!A || body === BOUND) return { el: b.sh[i]!, hand: b.sh[i]!, style: STILL, up: NONE, fore: NONE };
    const { S, E, H } = A, g = i ? 1 : -1;
    const held = pair ? !!F[0]?.held : !!A.held;
    const low = (S[1] - H[1]) / k, ahead = (H[2] - S[2]) / k, wide = ((H[0] - S[0]) * g) / k;
    const hangs = (i ? h1 : h0) >= 0 && (bothHang || (i ? h1 > h0 : h0 >= h1));
    const bag = held && !pair && ((name === 'browse' && kind === 4) || (name === 'snack' && kind === 1 && A.held![1] < H[1] - 0.08));
    const rel = (x: number, y: number, z: number): V3 => add(chest, [g * x, y, z], k);
    const by = (x: number, y: number, z: number): V3 => add(H, [g * x, y, z]);
    const lip = add(head, [g * 0.02, -0.1, 0.11], k);
    let style = STILL, goal: V3 | null = null, pole = add(sub(E, S), [g * 0.05, -0.05, 0]);
    if (bag || (!held && hangs)) {
      style = HANG;
      // A hanging hand comes up to talk.
      if (!bag && name === 'talk') { goal = rel(0.2, -0.4, 0.2); pole = [g * 0.4, -0.5, -1]; }
    } else if (held) {
      if (name === 'browse') style = HOLD;
      else if (name === 'snack' && (kind === 0 || kind === 3) && A.move < 0.3) style = HOLD;
      else if (body === FILM) { style = PAN; goal = add(H, [0, -0.12, -0.05], k * (name === 'selfie' ? 0.6 : 1)); }
      else if (body === PHONE) { style = TAP; goal = add(H, [0, -0.1, -0.03], k); }
      else if (name === 'talk') { style = GESTURE; goal = by(0.06, 0.08, 0.04); }
      else if (pair) { style = SIP; sips = 1; goal = add(H, sub(add(head, [0, -0.25, 0.2], k), both), 0.8); pole = [g * 0.5, -1, 0.2]; }
      else if (name === 'drink' || name === 'toast' || name === 'snack' || name === 'sway' || (name === 'raildrink' && kind === 1)) {
        pole = [g * 0.5, -1, 0.3];
        const skewer = name === 'snack' && kind !== 1;
        if (name === 'toast' && kind === 2) { style = TOAST; goal = by(-0.03, -0.16, -0.08); }
        else if (name === 'sway') { style = DANCE; goal = by(0.04, 0.1, 0.02); }
        else if ((name === 'drink' && kind === 3) || (name === 'snack' && kind === 0)) {
          // Caught mid-sip: lower the drink between sips.
          style = SIP; sips = 2; goal = skewer ? rel(0.06, -0.24, 0.32) : rel(0.12, -0.27, 0.3);
        } else { style = SIP; sips = 1; goal = add(lip, [g * 0.03, -drop(name, kind), skewer ? 0.12 : 0.07]); }
      }
    } else if (ahead > 0.1 && wide > -0.18) {
      if (name === 'pose' && kind === 0 && low < 0.15) { style = WAVE; goal = by(0.05, 0.06, 0.02); }
      else if (body === MUSIC) { style = DANCE; goal = by(0.06, 0.14, 0); }
      else if (body === BROWSE && (kind === 1 || kind === 4)) { style = REACH; goal = by(-0.08, 0.12, -0.06); }
      else if (name === 'point' && A.move > 0.3) { style = GESTURE; goal = by(0, -0.16, -0.06); }
      else if (A.move > 0.3) { style = GESTURE; goal = by(0.07, 0.08, 0.03); }
    }
    const [up, fore] = goal ? reach(S, E, H, goal, pole) : [NONE, NONE];
    return { el: E, hand: H, style, up, fore };
  }) as [Arm, Arm];
  return { body, sips, arms };
}

/** Rewrites an arm's weights: 0.05–0.4 down the upper arm, 0.4–0.6 across the elbow, 0.6–0.85 down the forearm, 1 for what the hand holds. */
function reweigh(b: BodyInfo, D: Decoded, n: number, side: number, A: Fit) {
  const o = b.v[0], c = 1 + side, P = D.pos, u1 = sub(A.E, A.S), u2 = sub(A.H, A.E), l1 = len(u1), l2 = len(u2);
  const d1 = mul(u1, 1 / l1), d2 = mul(u2, 1 / l2), ax = unit(add(d1, d2));
  for (let i = o; i < o + b.v[1]; i++) {
    if (D.w[i * 4 + c]! <= 0) continue;
    let w = 1;
    if (i < o + n) {
      const q: V3 = [P[i * 3]! - A.E[0], P[i * 3 + 1]! - A.E[1], P[i * 3 + 2]! - A.E[2]], x = dot(q, ax);
      w = x < -0.04 ? 0.05 + 0.35 * Math.min(1, Math.max(0, 1 + dot(q, d1) / l1)) : x < 0.04 ? 0.4 + 0.2 * ss(-0.04, 0.04, x) : 0.6 + 0.25 * Math.min(1, Math.max(0, dot(q, d2) / l2));
    }
    D.w[i * 4 + c] = Math.round(w * 127);
  }
}

/** Straightens the legs in `D`, rewrites the arm weights of standing bodies and returns how each body idles. */
export function mend(M: Manifest, D: Decoded): (Idle | null)[] {
  return M.bodies.map((b) => {
    const n = own(b, D), k = b.h / 1.7;
    straighten(b, D, n);
    if (b.sway === 0) return null;
    const F: [Fit | null, Fit | null] = [fit(b, D, n, 0, k), fit(b, D, n, 1, k)];
    const I = plan(b, F, headOf(b, D, n), k);
    F.forEach((A, i) => { if (A) reweigh(b, D, n, i, A); });
    return I;
  });
}
