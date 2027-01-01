// Proportions shared by the gameplay data and the geometry. Pure data.

import type { TreeClass } from './sites';

export interface TreeShape {
  /** Nominal top of the branch tips. */
  h: number;
  /** Outer radius of the planted trunk at the waist and at the foot. */
  r: number;
  foot: number;
  /** Radius of the flared branch canopy. */
  R: number;
  /** Height where the canopy starts to flare. */
  y0: number;
  /** Top of the living skin. */
  plant: number;
  /** Dish (core head) radius and rim height. */
  dishR: number;
  dishY: number;
  /** Radius of the core inside the ribs. */
  core: number;
  /** Photovoltaic panels on the dish. */
  pv: boolean;
}

export const SHAPES: Record<TreeClass, TreeShape> = {
  25: { h: 25, r: 1.65, foot: 2.4, R: 12.0, y0: 13.5, plant: 15.6, dishR: 4.6, dishY: 23.0, core: 0.8, pv: false },
  30: { h: 30, r: 1.95, foot: 2.9, R: 14.3, y0: 16.5, plant: 18.8, dishR: 5.7, dishY: 27.6, core: 0.95, pv: true },
  37: { h: 37, r: 2.5, foot: 3.6, R: 17.6, y0: 20.5, plant: 23.2, dishR: 7.0, dishY: 34.2, core: 1.25, pv: true },
  42: { h: 42.5, r: 3.9, foot: 5.4, R: 20.6, y0: 25.5, plant: 25.4, dishR: 8.4, dishY: 39.2, core: 2.6, pv: true },
  // The observatory deck stands above its branch tips.
  50: { h: 49.8, r: 4.9, foot: 6.7, R: 25.0, y0: 28, plant: 29.5, dishR: 12.0, dishY: 48.0, core: 3.8, pv: true },
};

/** Trunk radius at height y (outer face of the planting panels). */
export function trunkR(s: TreeShape, y: number): number {
  const t = Math.min(1, Math.max(0, y / (s.y0 * 0.55)));
  const k = 1 - t;
  return s.r + (s.foot - s.r) * k * k + s.r * 0.06 * Math.max(0, (y - s.y0 * 0.6) / (s.y0 * 0.4));
}

const RISE = 0.72;
/** Point on the canopy meridian: t = 0 at the neck, 1 at the rim. Returns [radius, y]. */
export function flare(s: TreeShape, t: number): [number, number] {
  const r0 = trunkR(s, s.y0) + 0.15;
  // Concave trumpet that opens into a shallow, nearly straight outer cone.
  const g = 0.1 * t + 0.9 * Math.pow(t, 1.75);
  const y = s.y0 + (s.h - s.y0) * (RISE * (1 - Math.pow(1 - t, 2.6)) + (1 - RISE) * t);
  return [r0 + (s.R - r0) * g, y];
}

/** Radius of the steel envelope at height y. */
export function envelopeR(s: TreeShape, y: number): number {
  if (y <= s.y0) return trunkR(s, y) + 0.15 * Math.max(0, 1 - (s.y0 - y) / 3);
  let lo = 0, hi = 1;
  for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (flare(s, m)[1] < y) lo = m; else hi = m; }
  return flare(s, (lo + hi) / 2)[0];
}

export const SKYWAY_Y = 22;
export const SKYWAY_W = 2.4;
export const RAIL_H = 1.15;
/** Height of the open roof deck of the observatory. */
export const DECK_Y = 49.4;
export const DECK_R = 7.6;

/** Offset a polyline sideways; positive is to the right of travel. */
export function offsetLine(pts: readonly (readonly [number, number])[], d: number): [number, number][] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return [p[0] - (dz / l) * d, p[1] + (dx / l) * d];
  });
}

/** Smoothed skyway centreline (two Chaikin passes, ends fixed). */
export function smoothLine(pts: readonly (readonly [number, number])[], passes = 2): [number, number][] {
  let c: [number, number][] = pts.map((p) => [p[0], p[1]]);
  for (let k = 0; k < passes; k++) {
    const o: [number, number][] = [c[0]];
    for (let i = 0; i < c.length - 1; i++) {
      const a = c[i], b = c[i + 1];
      o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    o.push(c[c.length - 1]);
    c = o;
  }
  return c;
}

/** Thin a polyline to points at least `step` apart, keeping both ends. */
export function thin(pts: readonly (readonly [number, number])[], step: number): [number, number][] {
  const o: [number, number][] = [[pts[0][0], pts[0][1]]];
  for (let i = 1; i < pts.length; i++) {
    const q = pts[i], p = o[o.length - 1], e = pts[pts.length - 1];
    if (Math.hypot(q[0] - p[0], q[1] - p[1]) >= step && Math.hypot(q[0] - e[0], q[1] - e[1]) >= step * 0.5) o.push([q[0], q[1]]);
  }
  o.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
  return o;
}

/** Circle ring. */
export function circle(x: number, z: number, r: number, n = 12): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [Math.round((x + Math.cos(a) * r) * 100) / 100, Math.round((z - Math.sin(a) * r) * 100) / 100] as [number, number];
  });
}

/** Resample a polyline into equal steps of at most `step` metres. */
export function resample(pts: readonly (readonly [number, number])[], step: number): [number, number][] {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = acc[acc.length - 1], n = Math.max(1, Math.ceil(total / step));
  const out: [number, number][] = [];
  for (let k = 0, i = 1; k <= n; k++) {
    const d = (total * k) / n;
    while (i < pts.length - 1 && acc[i] < d) i++;
    const f = Math.min(1, (d - acc[i - 1]) / (acc[i] - acc[i - 1] || 1));
    out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]);
  }
  return out;
}
