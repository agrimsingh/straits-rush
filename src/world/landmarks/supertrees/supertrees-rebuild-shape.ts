// Profiles of the rebuilt Supertrees, measured off solved elevation photos (commons-60745403, commons-57664779).
// Colliders keep the profiles in shape.ts; these only drive what is drawn.

import type { TreeClass } from './sites';

type Q = readonly [number, number];

export interface Profile {
  /** Outer face of the planting at the foot and at the neck. */
  foot: number; neck: number;
  /** Top of the planting. */
  plant: number;
  /** Canopy meridian [r, y] from the neck to the tips. */
  canopy: readonly Q[];
  /** Core funnel [r, y] from its foot to the rim. */
  cone: readonly Q[];
  /** Radius of the bare core under the funnel. */
  core: number;
  /** Trunk columns, green ribs, main canopy limbs and tips per eighth of the rim. */
  cols: number; ribs: number; roots: number; tips: number;
  /** Width of a canopy member in metres. */
  bar: number;
}

export const PROFILES: Record<TreeClass, Profile> = {
  25: { foot: 2.4, neck: 1.6, plant: 16.4, core: 0.95, cols: 12, ribs: 12, roots: 2, tips: 10, bar: 0.1,
    canopy: [[1.6, 16.2], [1.75, 17.2], [2.3, 18.6], [3.6, 20.2], [5.8, 21.9], [8.0, 22.9], [11.0, 24.1], [12.0, 24.6]],
    cone: [[1.05, 17.0], [1.4, 18.4], [2.0, 19.8], [3.0, 21.2], [4.6, 23.0]] },
  30: { foot: 2.9, neck: 1.9, plant: 19.6, core: 1.1, cols: 12, ribs: 12, roots: 2, tips: 12, bar: 0.11,
    canopy: [[1.85, 19.4], [2.0, 20.5], [2.65, 22.2], [4.3, 24.2], [7.0, 26.2], [9.5, 27.3], [13.2, 28.8], [14.4, 29.4]],
    cone: [[1.2, 20.2], [1.65, 21.8], [2.4, 23.5], [3.6, 25.3], [5.6, 27.5]] },
  37: { foot: 3.6, neck: 2.35, plant: 22.0, core: 1.35, cols: 16, ribs: 12, roots: 2, tips: 13, bar: 0.125,
    canopy: [[2.2, 21.8], [2.3, 23.4], [3.2, 26.2], [4.8, 28.3], [7.5, 30.4], [11, 32.5], [15.4, 34.6], [17.2, 35.8]],
    cone: [[1.45, 23.6], [1.9, 25.7], [2.65, 27.9], [4.0, 30.6], [7.0, 34.2]] },
  42: { foot: 5.6, neck: 4.0, plant: 25.6, core: 2.3, cols: 16, ribs: 16, roots: 3, tips: 14, bar: 0.14,
    canopy: [[4.0, 25.4], [4.05, 27.2], [4.6, 30.2], [5.6, 32.2], [7.2, 34.3], [9.6, 36.3], [13, 38.3], [18.8, 40.4], [21.2, 41.8]],
    cone: [[2.4, 28.6], [2.75, 30.5], [3.3, 32.4], [4.6, 35.4], [8.0, 39.8]] },
  50: { foot: 6.9, neck: 4.8, plant: 31.0, core: 4.3, cols: 20, ribs: 16, roots: 3, tips: 15, bar: 0.16,
    canopy: [[4.9, 30.8], [5.0, 32.5], [5.3, 35.2], [6.5, 38.2], [7.9, 40.2], [9.9, 42.2], [12.6, 44.2], [16.6, 46.2], [21.5, 48.2], [24.6, 49.6]],
    cone: [[4.4, 33.0], [4.6, 35.5], [5.4, 38.2], [6.4, 40.2], [7.8, 42.0], [10.2, 43.3]] },
};

/** Planting radius at height y: a long gentle taper that swells toward the foot. */
export function trunkAt(p: Profile, y: number): number {
  const t = Math.min(1, Math.max(0, y / p.plant)), k = 1 - t;
  return p.neck + (p.foot - p.neck) * (0.3 * k + 0.7 * k * k * k * k);
}

/** Smooth curve through control points, sampled by arc length. */
export class Curve {
  readonly pts: [number, number][] = [];
  readonly acc: number[] = [0];
  readonly len: number;
  constructor(c: readonly Q[], per = 8) {
    const n = c.length, at = (i: number) => c[Math.max(0, Math.min(n - 1, i))];
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < per; j++) {
      const t = j / per, t2 = t * t, t3 = t2 * t, a = at(i - 1), b = at(i), d = at(i + 1), e = at(i + 2);
      const f = (k: 0 | 1) => 0.5 * (2 * b[k] + (d[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * d[k] - e[k]) * t2 + (3 * b[k] - a[k] - 3 * d[k] + e[k]) * t3);
      this.pts.push([f(0), f(1)]);
    }
    this.pts.push([c[n - 1][0], c[n - 1][1]]);
    for (let i = 1; i < this.pts.length; i++) this.acc.push(this.acc[i - 1] + Math.hypot(this.pts[i][0] - this.pts[i - 1][0], this.pts[i][1] - this.pts[i - 1][1]));
    this.len = this.acc[this.acc.length - 1];
  }
  /** [r, y] at fraction f of the length; continues straight past the end. */
  at(f: number): [number, number] {
    const n = this.pts.length - 1;
    if (f >= 1) {
      const a = this.pts[n - 3], b = this.pts[n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), o = (f - 1) * this.len;
      return [b[0] + ((b[0] - a[0]) / l) * o, b[1] + ((b[1] - a[1]) / l) * o];
    }
    const d = Math.max(0, f) * this.len;
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.acc[m] <= d) lo = m; else hi = m; }
    const u = (d - this.acc[lo]) / (this.acc[hi] - this.acc[lo] || 1), a = this.pts[lo], b = this.pts[hi];
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  }
  /** Outward unit normal [nr, ny]. */
  normal(f: number): [number, number] {
    const a = this.at(Math.max(0, f - 0.02)), b = this.at(f + 0.02), dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1;
    return [dy / l, -dr / l];
  }
}

const curves = new Map<TreeClass, { canopy: Curve; cone: Curve }>();
export function curvesOf(c: TreeClass) {
  let k = curves.get(c);
  if (!k) curves.set(c, (k = { canopy: new Curve(PROFILES[c].canopy), cone: new Curve(PROFILES[c].cone, 6) }));
  return k;
}
