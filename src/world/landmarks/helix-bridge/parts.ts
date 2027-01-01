import type { MeshBuilder, Surf, Vec3 } from '../_kit/kit';
import type { Glare } from './glare';
import type { V3 } from './layout';
import type { Mats } from './look';
import type { Mesher } from './mesh';

export interface G { b: MeshBuilder; m: Mesher; M: Mats; lod: number; glare: Glare }

export const up = (p: Vec3, h: number): V3 => [p[0], p[1] + h, p[2]];
export const mix3 = (a: Vec3, b: Vec3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const len3 = (a: Vec3, b: Vec3) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
export const TAU = Math.PI * 2;

export function lengths(P: readonly Vec3[]): number[] {
  const len = [0];
  for (let i = 1; i < P.length; i++) len.push(len[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]));
  return len;
}

/** Ribbon between two edges. Faces up when `L` lies left of travel (increasing rows). */
export function strip({ m }: G, mat: Surf, L: readonly Vec3[], R: readonly Vec3[], w = 1, smooth = false, v0 = 0) {
  const len = lengths(L);
  m.sheet(mat, L.map((p, i) => [p, R[i]]), (i, j) => [len[i], v0 + j * w], true, smooth);
}

/** Slab: top, fascia and soffit between a left and right edge. */
export function slab(g: G, top: Surf, L: Vec3[], R: Vec3[], depth: (i: number) => number, o: { side?: Surf; v?: [number, number]; lit?: boolean } = {}) {
  const { b, m, M, lod } = g;
  const len = lengths(L), [v0, v1] = o.v ?? [0, 7];
  m.sheet(top, L.map((p, i) => [p, R[i]]), (i, j) => [len[i], j ? v1 : v0], true, true);
  const Lb = L.map((p, i) => up(p, -depth(i))), Rb = R.map((p, i) => up(p, -depth(i)));
  const side = o.side ?? M.fascia;
  if (lod === 0) {
    // Chamfer the lower arris so the edge catches light softly.
    const c = 0.05, inset = (P: Vec3[], Q: Vec3[]) => P.map((p, i) => mix3(p, Q[i], c / (len3(p, Q[i]) || 1)));
    const Lm = Lb.map((p) => up(p, c)), Rm = Rb.map((p) => up(p, c));
    strip(g, side, Lm, L, 0.45, true);
    strip(g, side, R, Rm, 0.45, true);
    strip(g, side, inset(Lb, Rb), Lm, 0.07, true);
    strip(g, side, Rm, inset(Rb, Lb), 0.07, true);
  } else {
    strip(g, side, Lb, L, 0.5, true);
    strip(g, side, R, Rb, 0.5, true);
  }
  if (lod < 2) b.shade({ ao: 0.6 }, () => strip(g, M.soffit, Rb, Lb, 7));
  if (o.lit && lod === 1) {
    const h = 0.12, out = (P: Vec3[], Q: Vec3[], y: number) => P.map((p, i) => { const q = mix3(p, Q[i], -0.02 / 7); q[1] = p[1] + y; return q; });
    strip(g, M.edge, out(L, R, -0.12 - h), out(L, R, -0.12));
    strip(g, M.edge, out(R, L, -0.12), out(R, L, -0.12 - h));
  }
}

/** Glass balustrade with steel posts along a floor-level polyline. */
export function balustrade(g: G, pts: Vec3[]) {
  const { b, m, M, lod } = g;
  if (pts.length < 2 || lod === 2) return;
  if (lod === 1) {
    // A thin lit handrail and a kerb line carry the deck edge at mid range.
    m.tube(M.trim, pts.map((p) => up(p, 1.05)), 0.07, 3);
    return;
  }
  const len = lengths(pts);
  m.sheet(M.glass, pts.map((p) => [up(p, 0.14), up(p, 1.08)]), (i, j) => [len[i], j * 0.94], true, false);
  m.tube(M.lower, pts.map((p) => up(p, 1.12)), 0.035, 6);
  m.tube(M.trim, pts.map((p) => up(p, 0.82)), 0.025, 4);
  const post = (p: Vec3) => m.rod(M.trim, p, up(p, 1.12), 0.035, 4);
  post(pts[0]);
  const total = len[len.length - 1], n = Math.max(1, Math.round(total / 1.354));
  let i = 1;
  for (let k = 1; k <= n; k++) {
    const d = (total * k) / n;
    while (i < len.length - 1 && len[i] < d) i++;
    post(mix3(pts[i - 1], pts[i], (d - len[i - 1]) / (len[i] - len[i - 1] || 1)));
  }
  b.sweep(M.trim, pts, [[0.1, 0], [0.1, 0.1], [0.06, 0.14], [-0.06, 0.14], [-0.1, 0.1], [-0.1, 0]], { open: true });
}
