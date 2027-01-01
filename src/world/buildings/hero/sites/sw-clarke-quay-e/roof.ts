// Pitched clay roofs, party fins and gable ends, built in a facade frame.
import type { Hex, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Kit } from './kit';
import { DARK_WOOD, DECK, RIDGE_T, clay, dark, paint, plaster, slopeArt } from './look';

export type Prof = (q: number) => number;

/** One slope between depths q0 (lower) and q1. */
export function slope(k: Kit, f: HeroFrame, s0: number, s1: number, q0: number, q1: number, P: Prof) {
  const a = (s: number, q: number) => k.p(f, s, P(q), -q);
  if (q1 > q0 && k.m.current.atlas) {
    const A = a(s0, q0), B = a(s1, q0), C = a(s1, q1), D = a(s0, q1);
    if (!k.near) { k.quad(A, B, C, D); return; }
    const L = (p: Vec3, q: Vec3, t: number): Vec3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
    k.grid(Math.max(1, Math.round((s1 - s0) / 1.4)), Math.max(1, Math.round((q1 - q0) / 1.6)), (i, j) => L(L(A, B, i), L(D, C, i), j));
  } else if (q1 > q0) k.panel(a(s0, q0), a(s1, q0), a(s1, q1), a(s0, q1), 1.8);
  else k.quad(a(s1, q0), a(s0, q0), a(s0, q1), a(s1, q1));
}

const longSlope = (ridge: number, over: number) => ridge + over > 7;

/** Gabled range over [s0,s1] from the eave at -over back to `back`. */
export function range(k: Kit, f: HeroFrame, s0: number, s1: number, ridge: number, back: number, P: Prof, i: number, col: Hex, over = 0.7, soffit = 0) {
  k.use(longSlope(ridge, over) ? slopeArt(i) : clay(i)); slope(k, f, s0, s1, -over, ridge, P); k.use(clay(i)); slope(k, f, s0, s1, back, ridge, P);
  const y = P(-over) - 0.12, yb = P(soffit) - 0.12;
  k.use(DECK); k.quad(k.p(f, s0, yb, -soffit), k.p(f, s1, yb, -soffit), k.p(f, s1, y, over), k.p(f, s0, y, over));
  if (k.far) return;
  k.use(RIDGE_T); k.box(f, s0, P(ridge) - 0.08, -ridge - 0.14, s1, P(ridge) + 0.1, -ridge + 0.14, 19);
  k.use(paint(dark(col, 0.9))); k.box(f, s0, y - 0.06, over - 0.06, s1, y + 0.14, over + 0.04, k.near ? 51 : 1);
  if (!k.near) return;
  k.use(paint(dark(col, 0.78))); k.box(f, s0, y - 0.02, over + 0.04, s1, y + 0.1, over + 0.16, 49);
  k.use(DARK_WOOD);
  for (let x = s0 + 0.35; x < s1 - 0.2; x += 0.6) {
    const q = over - 0.1, yq = P(-q) - 0.12;
    k.quad(k.p(f, x - 0.04, yb - 0.12, -soffit), k.p(f, x + 0.04, yb - 0.12, -soffit), k.p(f, x + 0.04, yq - 0.12, q), k.p(f, x - 0.04, yq - 0.12, q));
    k.quad(k.p(f, x - 0.04, yb - 0.12, -soffit), k.p(f, x - 0.04, yq - 0.12, q), k.p(f, x - 0.04, yq, q), k.p(f, x - 0.04, yb, -soffit));
    k.quad(k.p(f, x + 0.04, yq - 0.12, q), k.p(f, x + 0.04, yb - 0.12, -soffit), k.p(f, x + 0.04, yb, -soffit), k.p(f, x + 0.04, yq, q));
  }
}

/** Raised party wall following the roof. */
export function fin(k: Kit, f: HeroFrame, s: number, ridge: number, back: number, P: Prof, col: Hex, up = 0.32, w = 0.24, q = -0.3) {
  if (k.far) return;
  k.use({ ...plaster(col, 0.45), glow: 0.4, glowColor: '#ff9c48' });
  const a = s - w / 2, b = s + w / 2, qs = [q, ridge, back];
  const at = (x: number, q: number, e: number) => k.p(f, x, P(q) + e, -q);
  for (let i = 0; i < 2; i++) {
    const q0 = qs[i], q1 = qs[i + 1];
    k.quad(at(a, q0, up), at(b, q0, up), at(b, q1, up), at(a, q1, up));
    k.quad(at(a, q1, -0.3), at(a, q0, -0.3), at(a, q0, up), at(a, q1, up));
    k.quad(at(b, q0, -0.3), at(b, q1, -0.3), at(b, q1, up), at(b, q0, up));
  }
  k.quad(at(a, q, -0.3), at(b, q, -0.3), at(b, q, up), at(a, q, up));
  if (k.near && q < 0) k.light(k.p(f, s + 0.5, P(1) + 0.5, -1), '#ffb060', 1.3, 10, [-f.n[0], 0.45, -f.n[1]], 0.9);
}

/** Warm uplight grazing the front slope from the eave. */
export function eaveLight(k: Kit, f: HeroFrame, s: number, P: Prof, power = 0.9) {
  k.light(k.p(f, s, P(0.2) + 0.6, -0.2), '#ffa860', power, 9, [-f.n[0], 0.4, -f.n[1]], 1.0);
}

/** End wall at s under the roof profile, facing dir. */
export function endWall(k: Kit, f: HeroFrame, s: number, q0: number, ridge: number, back: number, h0: number, P: Prof, dir: 1 | -1, surf: HeroSurface, up = 0) {
  const n: Vec3 = [f.t[0] * dir, 0, f.t[1] * dir], at = (q: number, h: number) => k.p(f, s, h, -q);
  k.use(surf);
  const lo = Math.max(h0, Math.min(P(q0), P(back)) + up - 0.01);
  if (lo > h0 + 0.01) k.side(f, s, h0, lo, -back, -q0, dir);
  k.polyT([at(q0, lo), at(back, lo), at(back, Math.max(lo, P(back) + up)), at(ridge, P(ridge) + up), at(q0, Math.max(lo, P(q0) + up))].filter((p, i, A) => i === 0 || Math.hypot(p[0] - A[i - 1][0], p[1] - A[i - 1][1], p[2] - A[i - 1][2]) > 1e-3), n);
}
