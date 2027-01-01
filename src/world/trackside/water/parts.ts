// Small modelling helpers and the foam decals shared by the water models.
import { E, Frame, P, UP, add, cross, dot, len, mat, mul, norm, shade, sub, type Geo, type Mat, type V3 } from '../geo';

/** 0 plain, 1 medium, 2 high. */
export type Level = 0 | 1 | 2;
export const pick = <T>(l: Level, a: T, b: T, c: T) => (l === 0 ? a : l === 1 ? b : c);
export type Look = 'river' | 'bay' | 'night';

export const hash = (x: number, z: number) => ((Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1 + 1) % 1;

export const M = {
  white: mat(0xd8d5cc, { rough: 0.5 }),
  dark: mat(0x24272a, { rough: 0.6 }),
  rubber: mat(0x1c1c1d, { pat: P.rubber, rough: 0.8 }),
  steel: mat(0x9a9ea0, { pat: P.metal, metal: 0.5, rough: 0.45 }),
  iron: mat(0x3a3d40, { pat: P.metal, metal: 0.4, rough: 0.6 }),
  rope: mat(0x8c8470, { rough: 0.9 }),
  glass: mat(0x1e2a30, { pat: P.metal, rough: 0.15, metal: 0.3 }),
  orange: mat(0xd0601e, { rough: 0.55 }),
  timber: mat(0x7a5a40, { pat: P.wood, rough: 0.8 }),
  darkWood: mat(0x4a2e22, { pat: P.wood, rough: 0.6 }),
};
export const hull = (c: number, k = 1) => shade(mat(c, { pat: P.hull, rough: 0.5 }), k);
export const paint = (c: number, rough = 0.55) => mat(c, { rough });
export const lamp = (c: number, k = 1.8) => mat(c, { glow: k, mode: E.paper, rough: 0.4 });
export const lit = (c: number, k = 1.8) => mat(c, { glow: k, mode: E.night, rough: 0.4 });

/** Run `fn` with the water level that the hull pattern needs. */
export function afloat(g: Geo, y: number, fn: () => void) {
  const was = g.ext; g.ext = [y, 0, 0, 0]; fn(); g.ext = was;
}

/** Flat quad facing `n`. */
export function face(g: Geo, a: V3, b: V3, c: V3, d: V3, n: V3, m: Mat, ao = 1) {
  if (dot(cross(sub(b, a), sub(d, a)), n) < 0) g.quad(b, a, d, c, m, undefined, ao); else g.quad(a, b, c, d, m, undefined, ao);
}

/** Smooth grid surface over (u, v) in 0..1, facing `out` at its middle unless `two`. */
export function skin(g: Geo, nu: number, nv: number, fn: (u: number, v: number) => V3, m: Mat, out: V3 | 'two', size: [number, number] = [2, 2], ao?: (u: number, v: number) => number) {
  const e = 0.01;
  const nAt = (u: number, v: number) => norm(cross(sub(fn(Math.min(1, u + e), v), fn(Math.max(0, u - e), v)), sub(fn(u, Math.min(1, v + e)), fn(u, Math.max(0, v - e)))));
  for (const s of out === 'two' ? [1, -1] : [dot(nAt(0.5, 0.5), out) < 0 ? -1 : 1]) {
    const base = g.count;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv;
      g.vert(fn(u, v), mul(nAt(u, v), s), u * size[0], v * size[1], m, ao?.(u, v) ?? 1);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const k = base + j * (nu + 1) + i, w = nu + 1;
      if (s > 0) g.idx.push(k, k + 1, k + w + 1, k, k + w + 1, k + w); else g.idx.push(k, k + w + 1, k + 1, k, k + w, k + w + 1);
    }
  }
}

export type Band = [r0: number, y0: number, r1: number, y1: number, m: Mat];
/** Lathe whose bands keep crisp edges and colours. */
export function bands(g: Geo, f: Frame, list: Band[], seg: number, ao = 0.75) {
  list.forEach(([r0, y0, r1, y1, m], j) => {
    const base = g.count, dr = r1 - r0, dy = y1 - y0, L = Math.hypot(dr, dy);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = -Math.sin(a), n = f.d(c * dy, -dr, s * dy), u = (i / seg) * 3;
      g.vert(f.p(c * r0, y0, s * r0), n, u, y0, m, j ? 1 : ao);
      g.vert(f.p(c * r1, y1, s * r1), n, u, y0 + L, m);
    }
    for (let i = 0; i < seg; i++) { const k = base + i * 2; g.idx.push(k, k + 2, k + 3, k, k + 3, k + 1); }
  });
}

/** Ring standing in the frame's xy plane, such as a life ring or a tyre fender. */
export function ring(g: Geo, f: Frame, R: number, r: number, m: Mat, n = 8, alt?: Mat) {
  const at = (i: number): V3 => { const a = (i / n) * Math.PI * 2; return f.p(Math.cos(a) * R, Math.sin(a) * R, 0); };
  if (!alt) { g.sweepTube(Array.from({ length: n + 1 }, (_, i) => at(i)), r, m, 4); return; }
  for (let i = 0; i < n; i++) g.tube(at(i), at(i + 1), r, r, i % 2 ? alt : m, 4);
}

/** Cable lying on the water. */
export function cable(g: Geo, pts: V3[], r: number, m: Mat) {
  if (pts.length < 2) return;
  const base = g.count;
  pts.forEach((p, i) => {
    const side = norm(cross(sub(pts[Math.min(i + 1, pts.length - 1)]!, pts[Math.max(i - 1, 0)]!), UP));
    g.vert(add(p, side, -r), norm(add(UP, side, -0.6)), 0, i, m); g.vert(add(p, side, r), norm(add(UP, side, 0.6)), 1, i, m);
    if (i) { const a = base + (i - 1) * 2; g.idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  });
}

const FOAM: V3 = [0.7, 0.72, 0.7];
const LIFT = 0.05;

function quad(g: Geo, f: Frame, x0: number, x1: number, z0: number, z1: number, m: number[], e: number[]) {
  const i = g.raw(f.p(x0, LIFT, z1), UP, x0, z1, FOAM, m, e);
  g.raw(f.p(x1, LIFT, z1), UP, x1, z1, FOAM, m, e); g.raw(f.p(x1, LIFT, z0), UP, x1, z0, FOAM, m, e); g.raw(f.p(x0, LIFT, z0), UP, x0, z0, FOAM, m, e);
  g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  return i;
}

/** Contact foam and shade around a waterline of half extents (hx, hz) in an unscaled frame. */
export function contact(g: Geo, f: Frame, hx: number, hz: number, reach: number, k = 1, round = 1) {
  quad(g, f, -hx - reach, hx + reach, -hz - reach, hz + reach, [13, hx, hz, k], [reach, round, hash(f.o[0], f.o[2]), 0]);
}

/** Reflection streak of an upright object. Emit it before the foam so the foam lies over it. */
export function mirror(g: Geo, p: V3, r: number, h: number, c: V3, taper = 0.5, glow = 0.3, k = 1) {
  const o = add(p, UP, LIFT), m = [16, r, h, k], e = [taper, glow, hash(p[0], p[2]), 0];
  const i = g.raw(o, UP, -1, 0, c, m, e);
  g.raw(o, UP, 1, 0, c, m, e); g.raw(o, UP, 1, 1, c, m, e); g.raw(o, UP, -1, 1, c, m, e);
  g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  return i;
}

/** Froth along a line of floats. */
export function trail(g: Geo, pts: V3[], hw: number, reach: number, k = 1) {
  if (pts.length < 2) return;
  const base = g.count, W = hw + reach, m = [14, hw, reach, k], e = [0, 0, hash(pts[0]![0], pts[0]![2]), 0];
  let acc = 0;
  pts.forEach((p, i) => {
    if (i) acc += len(sub(p, pts[i - 1]!));
    const t = sub(pts[Math.min(i + 1, pts.length - 1)]!, pts[Math.max(i - 1, 0)]!), r = norm(cross(t, UP)), c = add(p, UP, LIFT);
    g.raw(add(c, r, -W), UP, -W, acc, FOAM, m, e); g.raw(add(c, r, W), UP, W, acc, FOAM, m, e);
    if (i) { const a = base + (i - 1) * 2; g.idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  });
}

/** Wake behind a hull whose bow points along -z. Returns the first vertex. */
export function wake(g: Geo, f: Frame, hw: number, hl: number, L: number, k = 1) {
  const W = hw * 0.6 + (L + hl * 1.8) * 0.4 + 0.4;
  return quad(g, f, -W, W, -hl - 0.3, hl + L, [15, hw, hl, k], [L, 1, 0, 0]);
}
