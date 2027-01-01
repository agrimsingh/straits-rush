/** Grows Hopea odorata street trees: one straight trunk forking into steep limbs under a tall, dense, egg-shaped crown. */
import type { Habit, V3 } from './types';

export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
export const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const UP: V3 = [0, 1, 0];

export class Rng {
  private s: number;
  constructor(seed: number) { this.s = (Math.imul(seed, 2654435761) + 12345) >>> 0; }
  f() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  r(a: number, b: number) { return a + (b - a) * this.f(); }
  g(s = 1) { return (this.f() + this.f() + this.f() + this.f() - 2) * 1.732 * s; }
  g3(s = 1): V3 { return [this.g(s), this.g(s), this.g(s)]; }
  pick<T>(a: readonly T[]) { return a[Math.floor(this.f() * a.length)]; }
}

interface Shape {
  /** Height in the crown where it is widest, width at its foot, and how blunt its top is. */
  wide: number; foot: number; blunt: number;
  limbs: [number, number];
  /** How far out and up the main limbs reach. */
  reach: number; rise: [number, number];
  /** Unevenness of the outline. */
  rough: number;
  /** Share of tufts missing low in the crown, where limbs show, and elsewhere. */
  open: number; gap: number;
  /** Metres the trunk forks below the foot of the crown. */
  fork: number;
}
const SHAPES: Record<Habit, Shape> = {
  egg: { wide: 0.3, foot: 0.7, blunt: 0.86, limbs: [3, 4], reach: 0.56, rise: [0.45, 0.75], rough: 0.16, open: 0.2, gap: 0.04, fork: 1.1 },
  spire: { wide: 0.22, foot: 0.8, blunt: 1.1, limbs: [3, 4], reach: 0.52, rise: [0.45, 0.8], rough: 0.14, open: 0.16, gap: 0.03, fork: 1.0 },
  vase: { wide: 0.42, foot: 0.55, blunt: 0.72, limbs: [3, 5], reach: 0.62, rise: [0.5, 0.78], rough: 0.16, open: 0.3, gap: 0.04, fork: 1.3 },
  broad: { wide: 0.38, foot: 0.7, blunt: 0.68, limbs: [4, 5], reach: 0.62, rise: [0.45, 0.72], rough: 0.17, open: 0.22, gap: 0.04, fork: 1.2 },
  open: { wide: 0.48, foot: 0.55, blunt: 0.68, limbs: [3, 4], reach: 0.62, rise: [0.55, 0.85], rough: 0.18, open: 0.7, gap: 0.16, fork: 1.6 },
};

export interface Limb { p: V3[]; r: number[]; level: number }
export interface Tuft { p: V3; r: number; out: V3; t: number; k: number }
export interface Grown { pos: V3; h: number; rad: number; clear: number; cen: V3; limbs: Limb[]; tufts: Tuft[]; dense: number; tint: V3; seed: number; cast: V3 }
export interface Spec { pos: V3; h: number; w: number; clear: number; habit: Habit; lean: V3; dense: number; seed: number; cast?: V3 }

/** Outline of the crown: share of its full radius at height t (0 foot, 1 top). */
function outline(S: Shape, t: number) {
  if (t < S.wide) { const u = 1 - t / S.wide; return S.foot + (1 - S.foot) * Math.sqrt(Math.max(0, 1 - u * u)); }
  const u = (t - S.wide) / (1 - S.wide);
  return Math.pow(Math.max(0, 1 - Math.pow(u, 1.45)), S.blunt);
}

const GREENS: V3[] = [[1.08, 1.0, 0.9], [0.96, 0.98, 1.06], [0.88, 0.94, 0.92], [1.14, 1.06, 0.9], [1.0, 1.0, 1.0]];

export function grow(q: Spec): Grown {
  const S = SHAPES[q.habit], R = new Rng(q.seed * 31 + 7);
  const rad = q.w / 2, ch = q.h - q.clear - 1.2, r0 = 0.0125 * q.h + 0.04;
  const axis = (t: number): V3 => add(add(q.pos, UP, q.clear + 0.5 + ch * t), q.lean, 0.3 + 0.7 * t);
  const ph = [R.r(0, 6.3), R.r(0, 6.3), R.r(0, 6.3), R.r(0, 6.3)], squash = R.r(0.88, 1.12), sa = R.r(0, 3.14);
  // Each crown grows a little more to one side, and carries a few masses that stand out from it.
  const lop = R.r(0.04, 0.14), la = R.r(0, 6.28);
  const lobes = Array.from({ length: 6 }, () => ({ a: R.r(0, 6.28), t: R.r(0.1, 0.85), k: R.r(-0.12, 0.16), s: R.r(0.14, 0.24) }));
  const bulge = (a: number, t: number) => {
    let b = 1 + S.rough * (Math.sin(a * 2 + ph[0] + t * 3) * 0.5 + Math.sin(a * 3 + ph[1] - t * 5) * 0.45 + Math.sin(t * 9 + ph[2] + a) * 0.35) + (squash - 1) * Math.cos(2 * (a - sa)) + lop * Math.cos(a - la);
    for (const l of lobes) { const da = Math.atan2(Math.sin(a - l.a), Math.cos(a - l.a)) * 0.45, dt = t - l.t; b += l.k * Math.exp(-(da * da + dt * dt) / (l.s * l.s)); }
    return b;
  };
  const at = (a: number, t: number, k: number): V3 => { const d = Math.max(0, rad - 0.6) * outline(S, t) * bulge(a, t) * k; return add(axis(t), [Math.cos(a) * d, 0, Math.sin(a) * d]); };
  // The underside of the crown hangs lower on some sides.
  const skirt = (a: number) => 0.05 * Math.sin(a * 2 + ph[3]) + 0.03 * Math.sin(a * 3 + ph[0]);

  const limbs: Limb[] = [], tufts: Tuft[] = [];
  const limb = (a: V3, b: V3, ra: number, rb: number, level: number, n: number, bow: number, wob: number) => {
    const L = len(sub(b, a)), p: V3[] = [], r: number[] = [], w = R.g3(1), w2 = R.g3(1);
    for (let i = 0; i <= n; i++) {
      const t = i / n, e = Math.sin(t * Math.PI), c = mix(a, b, t);
      // Limbs leave the trunk outward and then turn up.
      c[1] -= e * bow * L;
      p.push(add(add(c, w, e * wob * L), w2, Math.sin(t * 2 * Math.PI) * wob * 0.5 * L)); r.push(ra + (rb - ra) * Math.pow(t, 0.8));
    }
    limbs.push({ p, r, level });
    return p;
  };
  const fh = Math.max(2.2, q.clear - S.fork * R.r(0.8, 1.2));
  const fork = add(add(add(q.pos, UP, fh), q.lean, 0.2), [R.g(0.12), 0, R.g(0.12)]);
  const bowT: V3 = [R.g(0.1), 0, R.g(0.1)], up = (y: number) => add(mix(q.pos, fork, y / fh), bowT, Math.sin((Math.PI * y) / fh));
  limbs.push({ p: [add(q.pos, UP, -0.4), add(q.pos, UP, 0.15), up(0.6), up(fh * 0.45), up(fh * 0.75), fork], r: [r0 * 1.45, r0 * 1.2, r0, r0 * 0.95, r0 * 0.92, r0 * 0.9], level: 0 });

  const nl = S.limbs[0] + Math.floor(R.f() * (S.limbs[1] - S.limbs[0] + 1)), a0 = R.r(0, 6.28);
  const main: { a: number; p: V3[]; top: number }[] = [];
  // The leader carries on up the middle.
  const lead = limb(add(fork, UP, -0.3), at(a0 + 1, 0.9, 0.3), r0 * 0.72, 0.03, 1, 5, 0, 0.04);
  main.push({ a: a0 + 1, p: lead, top: 0.9 });
  for (let i = 0; i < nl; i++) {
    const a = a0 + (i / nl) * 6.28 + R.g(0.3), top = R.r(...S.rise), st = up(fh - R.r(0.05, 0.8));
    const p = limb(st, at(a, top, S.reach * R.r(0.85, 1.15)), r0 * R.r(0.6, 0.74), 0.035, 1, 6, 0.1, 0.05);
    main.push({ a, p, top });
  }
  const onMain = (a: number, t: number): V3 => {
    let best = main[0], bd = 9;
    for (const m of main.slice(1)) { const d = Math.abs(Math.atan2(Math.sin(a - m.a), Math.cos(a - m.a))); if (d < bd && t < m.top + 0.1) { bd = d; best = m; } }
    const y = q.pos[1] + q.clear + 0.5 + ch * Math.max(-0.05, t - 0.18);
    for (let i = 1; i < best.p.length; i++) if (best.p[i][1] >= y) { const u = (y - best.p[i - 1][1]) / (best.p[i][1] - best.p[i - 1][1] || 1); return mix(best.p[i - 1], best.p[i], Math.max(0, Math.min(1, u))); }
    return best.p[best.p.length - 1];
  };

  // Tufts spread over the shell of the crown, carried in threes on side branches.
  const area = Math.PI * rad * 1.7 * ch, n = Math.round(area / 3.3), tr = 1.35 * Math.min(1.15, Math.max(0.8, rad / 5));
  const cen = axis(S.wide + 0.05);
  const groups = Math.round(n / 3);
  for (let g = 0; g < groups; g++) {
    const a = g * 2.39996 + a0 + R.g(0.2), u = (g + R.f()) / groups, lo = 0.05 + skirt(a), t = lo + (0.97 - lo) * u;
    if (R.f() < S.open * Math.max(0, 1 - u * 3) + S.gap) continue;
    const k = R.r(0.7, 0.9), hub = at(a, Math.max(0, t), k);
    if (t < 0) hub[1] += t * ch;
    const from = onMain(a, t), tone = R.r(0.8, 1.2), sz = tr * (1.08 - 0.4 * Math.max(0, (t - 0.5) / 0.5));
    limb(from, hub, Math.max(0.045, r0 * 0.3 * (1.1 - u * 0.6)), 0.015, u < 0.3 && g % 2 === 0 ? 1.5 : 2, 3, 0.06, 0.06);
    for (let j = 0; j < 3; j++) {
      const tt = Math.min(0.98, t + R.g(0.06)), tc = Math.max(0, tt), aa = a + R.g(0.9 / Math.max(1.2, rad * outline(S, tc)));
      const p = at(aa, tc, k + R.r(-0.14, 0.1));
      if (tt < 0) p[1] += tt * ch;
      const o = sub(p, axis(Math.min(tc, 0.75) - 0.05));
      tufts.push({ p, r: sz * R.r(0.85, 1.15), out: norm(add(o, sub(p, hub), 1.2)), t: tc, k: tone });
    }
  }
  // A ring under the crown closes its underside.
  if (S.gap < 0.1) for (let i = 0; i < 7; i++) {
    const a = a0 + i * 0.9 + R.g(0.15), p = at(a, 0.1, R.r(0.35, 0.6));
    tufts.push({ p, r: tr * 0.95, out: norm(add(sub(p, axis(0.1)), UP, -0.6)), t: 0.1, k: 0.88 });
  }
  // A few inside, so the crown keeps a dark core.
  for (let i = 0; i < n * 0.16 * (1 - S.gap * 3); i++) {
    const t = R.r(0.15, 0.8), p = at(R.r(0, 6.28), t, R.r(0.15, 0.55));
    tufts.push({ p, r: tr * (1.1 - 0.4 * Math.max(0, t - 0.5)), out: norm(add(sub(p, cen), UP, 0.5)), t, k: 0.8 });
  }
  const g = R.pick(GREENS), kk = R.r(0.93, 1.07);
  return { pos: q.pos, h: q.h, rad, clear: q.clear, cen, limbs, tufts, dense: q.dense, tint: mul(g, kk), seed: q.seed, cast: q.cast ?? [0, 0, 0] };
}
