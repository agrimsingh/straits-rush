/**
 * Seats the promenade visitors. Each new body is bent from one the set already holds and shares its
 * topology and texture. Body space: +Y up, the face looks along +Z, side 0 (right) at -X. Node-safe.
 */
import { rnd } from '../promenade/cast';
import type { BodyInfo, Decoded, Manifest, V3 } from '../promenade/data';

type M3 = number[];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const rx = (a: number): M3 => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const ry = (a: number): M3 => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rz = (a: number): M3 => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
const ap = (m: M3, v: V3): V3 => [m[0]! * v[0] + m[1]! * v[1] + m[2]! * v[2], m[3]! * v[0] + m[4]! * v[1] + m[5]! * v[2], m[6]! * v[0] + m[7]! * v[1] + m[8]! * v[2]];
const mm = (a: M3, b: M3): M3 => Array.from({ length: 9 }, (_, i) => { const r = i - (i % 3), c = i % 3; return a[r]! * b[c]! + a[r + 1]! * b[c + 3]! + a[r + 2]! * b[c + 6]!; });

/** Rotation taking direction a onto b. */
function turn(a0: V3, b0: V3): M3 {
  const a = unit(a0), b = unit(b0), v = cross(a, b), c = dot(a, b);
  if (c < -0.999) return rx(Math.PI);
  const k = 1 / (1 + c), [x, y, z] = v;
  return [1 - k * (y * y + z * z), -z + k * x * y, y + k * x * z, z + k * x * y, 1 - k * (x * x + z * z), -x + k * y * z, -y + k * x * z, x + k * y * z, 1 - k * (x * x + y * y)];
}

function ik(a: V3, goal: V3, l1: number, l2: number, pole: V3): [V3, V3] {
  const d = sub(goal, a), u = unit(d), n = Math.min((l1 + l2) * 0.985, Math.max(Math.abs(l1 - l2) + 0.05, len(d)));
  const x = (l1 * l1 - l2 * l2 + n * n) / (2 * n), h = Math.sqrt(Math.max(l1 * l1 - x * x, 0));
  const p = unit(sub(pole, mul(u, dot(pole, u))));
  return [add(add(a, mul(u, x)), mul(p, h)), add(a, mul(u, n))];
}

/** A rigid move: q = R (p - from) + to. */
interface Xf { R: M3; from: V3; to: V3 }
const xf = (X: Xf, p: V3): V3 => add(ap(X.R, sub(p, X.from)), X.to);

function chain(a: V3, b: V3, c: V3, A: V3, B: V3, C: V3, R0: M3, soft: number) {
  const R1 = mm(turn(ap(R0, sub(b, a)), sub(B, A)), R0), R2 = mm(turn(ap(R1, sub(c, b)), sub(C, B)), R1);
  const ax = unit(add(unit(sub(b, a)), unit(sub(c, b))));
  const U: Xf = { R: R1, from: a, to: A }, L: Xf = { R: R2, from: b, to: B };
  return {
    U, L,
    p: (q: V3) => { const f = ss(-soft, soft, dot(sub(q, b), ax)); return f <= 0 ? xf(U, q) : f >= 1 ? xf(L, q) : mix(xf(U, q), xf(L, q), f); },
    n: (q: V3, n: V3) => ap(dot(sub(q, b), ax) > 0 ? R2 : R1, n),
  };
}

interface Arm { el: V3; hand: V3 }
interface Figure {
  rest: BodyInfo; n: number;
  /** 0 trunk and legs, 1 right arm, 2 left arm, 3 prop. */
  part: Uint8Array;
  along: Float32Array;
  hip: [V3, V3]; knee: [V3, V3]; ank: [V3, V3];
  skirt: boolean;
}

const P3 = (D: Decoded, v: number): V3 => [D.pos[v * 3]!, D.pos[v * 3 + 1]!, D.pos[v * 3 + 2]!];

function armOf(D: Decoded, b: BodyInfo, F: Figure, s: number): Arm {
  const o = b.v[0], sh = b.sh[s]!;
  const at = (lo: number, hi: number): V3 | null => {
    let x = 0, y = 0, z = 0, c = 0;
    for (let i = 0; i < F.n; i++) if (F.part[i] === s + 1 && F.along[i]! >= lo && F.along[i]! <= hi) { x += D.pos[(o + i) * 3]!; y += D.pos[(o + i) * 3 + 1]!; z += D.pos[(o + i) * 3 + 2]!; c++; }
    return c ? [x / c, y / c, z / c] : null;
  };
  const k = b.h / 1.7, el = at(0.42, 0.58) ?? add(sh, [0, -0.28 * k, 0]);
  const tip = at(0.85, 2) ?? add(el, [0, -0.25 * k, 0]);
  return { el, hand: add(el, mul(unit(sub(tip, el)), Math.min(0.28 * k, Math.max(0.22 * k, len(sub(tip, el)))))) };
}

function figure(D: Decoded, set: BodyInfo[]): Figure | null {
  const rest = set.find((b) => b.pose === 'walk' || b.pose === 'walkphone');
  if (!rest) return null;
  const [f, c] = rest.lods[rest.lods.length - 1]!;
  let n = 0; for (let i = 0; i < c; i++) n = Math.max(n, D.idx[f + i]! + 1);
  const part = new Uint8Array(n), along = new Float32Array(n);
  for (const s of [0, 1]) {
    let best: BodyInfo | null = null, top = 0;
    for (const b of set) { let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, D.w[(b.v[0] + i) * 4 + 1 + s]!); if (m > top) { top = m; best = b; } }
    if (!best) return null;
    for (let i = 0; i < n; i++) { const w = D.w[(best.v[0] + i) * 4 + 1 + s]!; if (w > 0) { part[i] = s + 1; along[i] = w / top; } }
  }
  const o = rest.v[0], [cx, hy] = rest.hip, ky = hy * 0.56;
  let mid = 0;
  const centre = (s: number, y: number): V3 => {
    let x = 0, z = 0, q = 0;
    for (let i = 0; i < n; i++) {
      if (part[i]) continue;
      const p = (o + i) * 3;
      if (Math.abs(D.pos[p + 1]! - y) < 0.06 && (D.pos[p]! - cx) * (s ? 1 : -1) > 0.01) { x += D.pos[p]!; z += D.pos[p + 2]!; q++; }
    }
    return q ? [x / q, y, z / q] : [cx + (s ? 0.09 : -0.09), y, 0];
  };
  for (let i = 0; i < n; i++) { const p = (o + i) * 3; if (!part[i] && D.pos[p + 1]! > 0.3 && D.pos[p + 1]! < 0.6 && Math.abs(D.pos[p]! - cx) < 0.02) mid++; }
  const skirt = mid > 10;
  const knee = [centre(0, ky), centre(1, ky)] as [V3, V3], ank = [centre(0, 0.15), centre(1, 0.15)] as [V3, V3];
  for (const s of [0, 1]) {
    const g = s ? 1 : -1;
    ank[s]![1] = 0.09;
    if (skirt) { knee[s]![0] = cx + g * 0.09; ank[s]![0] = cx + g * 0.09; }
  }
  const hip = [0, 1].map((s) => [cx + (s ? 1 : -1) * 0.09 * (rest.h / 1.7), hy - 0.02, knee[s]![2]] as V3) as [V3, V3];
  return { rest, n, part, along, hip, knee, ank, skirt };
}

interface Spec {
  pose: string;
  /** Height of the pelvis. */
  y: number;
  lean: number; twist?: number; roll?: number; nod?: number; yaw?: number;
  /** Ankle goals relative to the hip joint of that side, x outward, y absolute. */
  feet: [V3, V3];
  /** Knee pole, x outward. */
  pole?: [V3, V3];
  /** Hand goals in the posed frame, given the posed knees and shoulders; null keeps the source's arms. */
  hands?: ((s: number, knee: V3, sh: V3, ank: V3) => [V3, V3] | null);
  look?: number; move?: number;
  /** Keep the feet flat. */
  flat?: [boolean, boolean];
  /** Which way of sitting this is. */
  style?: number;
}

function bend(D: Decoded, F: Figure, src: BodyInfo, S: Spec, O: Decoded, at: number): Seated {
  const [o, n] = src.v, r0 = F.rest.v[0], k = src.h / 1.7;
  const piv = src.hip, to: V3 = [0, S.y, 0];
  const Rt = mm(ry(S.twist ?? 0), mm(rx(S.lean), rz(S.roll ?? 0)));
  const T: Xf = { R: Rt, from: piv, to }, Pv: Xf = { R: mm(ry((S.twist ?? 0) * 0.3), rx(S.lean * 0.4)), from: piv, to };
  const neck = xf(T, src.neck), H: Xf = { R: mm(Rt, mm(ry(S.yaw ?? 0), rx(S.nod ?? 0))), from: src.neck, to: neck };
  const legs = [0, 1].map((s) => {
    const g = s ? 1 : -1, a = F.hip[s]!, b = F.knee[s]!, c = F.ank[s]!;
    const A = xf(Pv, add(sub(a, F.rest.hip), piv)), f = S.feet[s]!;
    const goal: V3 = [A[0] + g * f[0] * k, f[1], A[2] + f[2] * k], pl = S.pole?.[s] ?? [0.25, 1, 0.6];
    const [B, C] = ik(A, goal, len(sub(b, a)), len(sub(c, b)), [g * pl[0], pl[1], pl[2]]);
    return { ch: chain(a, b, c, A, B, C, Pv.R, 0.07), B, C, c, flat: S.flat?.[s] ?? true };
  });
  const sh = [xf(T, src.sh[0]), xf(T, src.sh[1])] as [V3, V3];
  const arms = [0, 1].map((s) => {
    const g = s ? 1 : -1, want = S.hands?.(s, legs[s]!.B, sh[s]!, legs[s]!.C);
    if (!want) return null;
    const { el, hand } = armOf(D, src, F, s), a = src.sh[s]!;
    const [B, C] = ik(sh[s]!, want[0], len(sub(el, a)), len(sub(hand, el)), [g * want[1][0], want[1][1], want[1][2]]);
    return chain(a, el, hand, sh[s]!, B, C, Rt, 0.05);
  });
  const hy = F.rest.hip[1], cx = F.rest.hip[0];
  // How far each vertex may sink to bring the seat down onto the floor: all of the way at the hips, none at the feet.
  const sink = new Float32Array(n).fill(1), under: number[] = [];
  for (let i = 0; i < n; i++) {
    const v = o + i, q = P3(D, v), nn: V3 = [D.nrm[v * 4]! / 127, D.nrm[v * 4 + 1]! / 127, D.nrm[v * 4 + 2]! / 127];
    const part = i < F.n ? F.part[i]! : 3;
    let p: V3, m: V3;
    const hw = D.w[v * 4]! / 127;
    if (part === 1 || part === 2) {
      const A = arms[part - 1];
      if (A) { p = A.p(q); m = A.n(q, nn); } else { p = xf(T, q); m = ap(Rt, nn); }
    } else if (part === 3) { p = xf(T, q); m = ap(Rt, nn); }
    else {
      const r = P3(D, r0 + i), wt = ss(hy - 0.02, hy + 0.28 * k, r[1]);
      p = wt >= 1 ? xf(T, q) : mix(xf(Pv, q), xf(T, q), wt); m = ap(wt > 0.5 ? Rt : Pv.R, nn);
      if (hw > 0) { p = mix(p, xf(H, q), hw); if (hw > 0.5) m = ap(H.R, nn); }
      const wl = ss(hy + 0.08, hy - 0.16, r[1]);
      if (wl > 0) {
        const side = ss(-0.04, 0.04, r[0] - cx);
        const one = (s: number) => {
          const L = legs[s]!, e = L.ch.p(r);
          return L.flat ? mix(e, add(r, sub(L.C, L.c)), ss(0.15, 0.07, r[1])) : e;
        };
        const ky = F.knee[0]![1], hold = (s: number) => (legs[s]!.flat ? ss(ky + 0.1, 0.12, r[1]) : ss(hy - 0.05, ky, r[1]));
        sink[i] = 1 - wl * (hold(0) + (hold(1) - hold(0)) * side);
        const L = side <= 0 ? one(0) : side >= 1 ? one(1) : mix(one(0), one(1), side);
        p = mix(p, L, wl);
        if (wl > 0.5) {
          const w = r0 + i, G = legs[side > 0.5 ? 1 : 0]!;
          m = [D.nrm[w * 4]! / 127, D.nrm[w * 4 + 1]! / 127, D.nrm[w * 4 + 2]! / 127];
          if (!(G.flat && r[1] < 0.1)) m = G.ch.n(r, m);
        }
      }
    }
    const d = at + i;
    O.pos[d * 3] = p[0]; O.pos[d * 3 + 1] = p[1]; O.pos[d * 3 + 2] = p[2];
    if (!part && Math.abs(p[0]) < 0.14 && Math.abs(p[2]) < 0.12) under.push(p[1]);
    m = unit(m);
    O.nrm[d * 4] = Math.round(m[0] * 127); O.nrm[d * 4 + 1] = Math.round(m[1] * 127); O.nrm[d * 4 + 2] = Math.round(m[2] * 127); O.nrm[d * 4 + 3] = D.nrm[v * 4 + 3]!;
    O.w[d * 4] = D.w[v * 4]!;
    for (const s of [1, 2]) O.w[d * 4 + s] = arms[s - 1] ? Math.round(127 * (part === s ? F.along[i]! : 0) * (S.move ?? 0.1)) : D.w[v * 4 + s]!;
    O.w[d * 4 + 3] = 0;
  }
  under.sort((a, b) => a - b);
  const drop = under.length ? Math.max(0, Math.min(0.16, under[Math.floor(under.length * 0.04)]! - 0.015)) : 0;
  for (let i = 0; i < n; i++) { const d = (at + i) * 3 + 1; O.pos[d] = Math.max(0.005, O.pos[d]! - drop * sink[i]!); }
  const low = (q: V3): V3 => [q[0], q[1] - drop, q[2]];
  return { ...src, style: S.style, pose: S.pose, v: [at, n], neck: low(neck), sh: [low(sh[0]), low(sh[1])], hip: low(to), look: S.look ?? src.look, sway: 0.3 };
}

/** A body with the way it sits. */
export type Seated = BodyInfo & { style?: number };

/** Adds seated bodies for every visitor. */
export function repose(M: Manifest, D: Decoded): { M: Manifest; D: Decoded } {
  const sets = new Map<string, BodyInfo[]>();
  for (const b of M.bodies) (sets.get(b.person) ?? sets.set(b.person, []).get(b.person)!).push(b);
  const jobs: [Figure, BodyInfo, Spec][] = [];
  let j = 0, free = 0, clad = 0, busyN = 0;
  for (const set of sets.values()) {
    const F = figure(D, set), id = j++;
    if (!F) continue;
    const u = (s: number, a: number, b: number) => a + (b - a) * rnd(id * 31 + 7, s);
    const find = (...names: string[]) => { for (const nm of names) { const b = set.find((q) => q.pose === nm); if (b) return b; } return undefined; };
    const plain = find('gaze', 'listen', 'talk', 'pose') ?? set[0]!;
    const k = F.rest.h / 1.7, seat = 0.13 * k, side = u(1, 0, 1) < 0.5 ? 0 : 1;
    const up = (s: number, far = 0.42): V3 => [u(10 + s, 0.0, 0.07) * (F.skirt ? 0.2 : 1), 0.09, far + u(12 + s, -0.04, 0.05)];
    // Cross-legged: each ankle rests under the other knee.
    const folded = (s: number): V3 => [-0.13 - 0.03 * s, 0.1 + 0.03 * s, 0.3 + 0.07 * s];
    const kneesPole: [V3, V3] = F.skirt ? [[0.05, 1, 0.5], [0.05, 1, 0.5]] : [[0.3, 1, 0.5], [0.3, 1, 0.5]];
    const widePole: [V3, V3] = [[1, 0.25, 0.5], [1, 0.25, 0.5]];
    const onKnees = (s: number, knee: V3): [V3, V3] => { const g = s ? 1 : -1; return [add(knee, [-g * 0.07, 0.02, 0.1]), [0.8, -0.4, 0]]; };
    const onLap = (s: number, knee: V3, sh: V3): [V3, V3] => { const g = s ? 1 : -1; return [[g * 0.08, Math.max(0.28, knee[1] * 0.75), Math.min(knee[2], sh[2] + 0.3)], [0.6, -1, -0.2]]; };
    const beside = (s: number): V3 => [(s ? 1 : -1) * 0.3, 0.16, -0.12];
    const behind: V3 = [0.4, 0, -1];

    // Ways of sitting on the floor. Each person has two of them.
    const pair = <T,>(a: T, b: T, sd = side): [T, T] => (sd ? [b, a] : [a, b]);
    const g0 = (s: number) => (s ? 1 : -1);
    const out: V3 = [0.1, 0.08, 0.66];
    const floorSit = (kind: number, sd: number): Spec => {
      const P2 = <T,>(a: T, b: T) => pair(a, b, sd), sg = sd ? 1 : -1, base = { pose: 'sit', y: seat, look: 0.9, style: kind };
      switch (kind) {
        case 0: // Hugging the knees.
          return { ...base, lean: u(2, 0.2, 0.34), twist: u(3, -0.1, 0.1), nod: -0.25, feet: [up(0, 0.4), up(1, 0.4)], pole: kneesPole, hands: onKnees };
        case 1: // Cross-legged, hands on the knees.
          return { ...base, lean: u(2, 0.06, 0.2), twist: u(3, -0.12, 0.12), nod: -0.12, feet: [folded(0), folded(1)], pole: widePole, flat: [false, false],
            hands: (s, knee) => [add(knee, [-g0(s) * 0.08, 0.08, 0.02]), [0.8, -0.5, -0.3]] };
        case 2: // One hand on the floor behind, leaning back a little.
          return { ...base, lean: u(2, -0.16, -0.08), roll: sg * 0.06, nod: 0.1, feet: [up(0, 0.52), up(1, 0.48)], pole: kneesPole,
            hands: (s, knee, sh) => (s === sd ? [beside(s), behind] : onLap(s, knee, sh)) };
        case 3: // Knees up, hands in the lap.
          return { ...base, lean: u(2, 0.05, 0.18), twist: u(3, -0.15, 0.15), nod: -0.1, feet: [up(0, 0.46), up(1, 0.5)], pole: kneesPole, hands: onLap };
        case 4: // One knee up, the other leg stretched out loosely.
          return { ...base, lean: u(2, 0.05, 0.22), twist: u(3, -0.15, 0.15), nod: -0.12, feet: P2(up(0, 0.45), out), pole: P2<V3>([0.3, 1, 0.5], [0.8, 0.6, 0.4]),
            hands: (s, knee, sh) => (s === sd ? onKnees(s, knee) : onLap(s, knee, sh)) };
        case 5: // Knees up and apart, forearms resting over them.
          return { ...base, lean: u(2, 0.3, 0.4), twist: u(3, -0.2, 0.2), nod: -0.3, feet: [[0.1, 0.09, 0.5], [0.08, 0.09, 0.46]], pole: [[0.6, 1, 0.5], [0.6, 1, 0.5]],
            hands: (s, knee) => [add(knee, [-g0(s) * 0.1, -0.04, 0.16]), [0.5, -0.2, 0.2]] };
        case 6: // Knees low and loose, one hand propped behind.
          return { ...base, lean: u(2, -0.12, -0.05), roll: -sg * 0.05, nod: 0.08, feet: P2<V3>([0.06, 0.08, 0.6], [0.03, 0.08, 0.54]), pole: P2<V3>([0.5, 1, 0.4], [0.3, 1, 0.4]),
            hands: (s, knee, sh) => (s === sd ? [[g0(s) * 0.27, 0.16, -0.14], behind] : onLap(s, knee, sh)) };
        case 7: { // Knees together and tipped to one side, leaning on the other hand.
          const to = (s: number, d: number) => g0(s) * sg * d;
          return { ...base, lean: u(2, 0.02, 0.12), roll: -sg * 0.1, twist: sg * 0.15, nod: -0.05,
            feet: [[to(0, -0.08), 0.09, 0.42], [to(1, -0.08), 0.09, 0.46]], pole: [[to(0, 1), 0.7, 0.5], [to(1, 1), 0.7, 0.5]],
            hands: (s, knee, sh) => (s === sd ? [[g0(s) * 0.3, 0.15, 0.0], [0.6, 0, -1]] : onLap(s, knee, sh)) };
        }
        case 8: // Cross-legged, hunched forward over the elbows.
          return { ...base, lean: u(2, 0.32, 0.42), twist: u(3, -0.15, 0.15), nod: -0.35, feet: [folded(0), folded(1)], pole: widePole, flat: [false, false],
            hands: (s, knee) => [[g0(s) * 0.07, 0.3, knee[2]], [0.6, -0.8, 0.1]] };
        default: // One knee up and one leg folded flat, an arm hooked over the knee.
          return { ...base, lean: u(2, 0.1, 0.25), twist: sg * 0.2, roll: -sg * 0.05, nod: -0.15, feet: P2(up(0, 0.42), folded(1)), pole: P2<V3>([0.3, 1, 0.5], [1, 0.25, 0.5]), flat: P2(true, false),
            hands: (s, knee) => (s === sd ? [add(knee, [-g0(s) * 0.08, -0.06, 0.14]), [0.6, -0.2, 0.2]] : [add(knee, [-g0(s) * 0.06, 0.1, 0]), [0.8, -0.5, -0.3]]) };
      }
    };
    // Two unlike ways each: one with the knees up and one lower or lopsided.
    const q = F.skirt ? clad++ : free++;
    const kinds = F.skirt ? [[0, 3, 2][q % 3]!, [7, 6][q % 2]!] : [[0, 5, 3, 2][q % 4]!, [1, 6, 9, 8, 4, 7][q % 6]!];
    jobs.push([F, plain, floorSit(kinds[0]!, side)]);
    jobs.push([F, plain, floorSit(kinds[1]!, 1 - side)]);

    // Sitting with a phone, or talking.
    const busy = id % 4 === 0 ? find('photo', 'photo1') : id % 2 ? find('phone', 'talk', 'photo1', 'photo') : find('talk', 'phone', 'photo1', 'photo');
    if (busy) {
      const talk = busy.pose === 'talk', film = busy.pose.startsWith('photo');
      const legs = F.skirt ? [3, 7, 6, 0][q % 4]! : [1, 4, 9, 6, 5, 7][busyN++ % 6]!, L = floorSit(legs, side);
      // A hand left hanging comes to rest on the knee.
      const idle = [0, 1].map((s) => armOf(D, busy, F, s).hand[1] < busy.hip[1] + 0.22 * k);
      jobs.push([F, busy, { pose: film ? 'sitfilm' : talk ? 'sittalk' : 'sitphone', style: legs, y: seat, lean: film ? 0.02 : u(6, 0.04, 0.2), twist: talk ? 0.25 : u(7, -0.1, 0.1),
        feet: L.feet, pole: L.pole, flat: L.flat,
        hands: (s, knee, sh) => (idle[s] ? onLap(s, knee, sh) : null) }]);
    }
  }
  let total = D.vertices; for (const [, b] of jobs) total += b.v[1];
  const O: Decoded = { ...D, pos: new Float32Array(total * 3), nrm: new Int8Array(total * 4), w: new Int8Array(total * 4), vertices: total };
  O.pos.set(D.pos); O.nrm.set(D.nrm); O.w.set(D.w);
  const bodies = M.bodies.slice();
  let at = D.vertices;
  for (const [F, b, S] of jobs) { bodies.push(bend(D, F, b, S, O, at)); at += b.v[1]; }
  return { M: { ...M, bodies }, D: O };
}
