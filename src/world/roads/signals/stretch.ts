// The hand-fitted stretch where signals, signs and gantries use the detailed kit. Pure.
import type { City } from '../kit/city';
import type { Quality } from '../kit/layer';
import type { Clearing } from './draw-signs';
import type { Clearance } from '../kit/clearance';
import { FULLERTON_RECT } from '../kit/fullerton';
import type { Rect } from '../kit/types';
import { R_LEFT, R_LX, R_LZ, R_RIGHT, R_X, R_Y, R_Z, raceOf, ROW } from '../race/spec';

/** Tiers that carry denser dressing, finer geometry and costlier shading. */
export const rich = (q: Quality) => q === 'high' || q === 'ultra';

/** The one region the detailed kit applies to. Set to null to switch it off. */
export const STRETCH: Rect | null = FULLERTON_RECT;

/** Only the real city has this stretch; test fixtures reuse the same coordinates. */
export const live = (city: City) => city.memo('signals:stretch', () => !!STRETCH && city.data.edges.some((e) => e.geo?.[0] === 'w670664313:0'));
export const inStretch = (city: City, x: number, z: number) => !!STRETCH && x > STRETCH.minX && x < STRETCH.maxX && z > STRETCH.minZ && z < STRETCH.maxZ && live(city);

/** True when a race is running over (x, z). */
export function racing(clear: Clearance, x: number, z: number): boolean {
  if (clear.empty) return false;
  return raceOf(clear).length > 0 || clear.zonesIn({ minX: x - 5, maxX: x + 5, minZ: z - 5, maxZ: z + 5 }, 'props').some((q) => q.source === 'track');
}

/** True when (x, z) lies on or within `margin` metres of the race surface. */
export function onRace(clear: Clearance, x: number, z: number, y: number, margin = 1): boolean {
  for (const { rows: r } of raceOf(clear)) {
    for (let i = 0; i + ROW < r.length; i += ROW) {
      const ax = r[i + R_X], az = r[i + R_Z];
      if (Math.abs(ax - x) > 60 || Math.abs(az - z) > 60 || Math.abs(r[i + R_Y] - y) > 5) continue;
      const ex = r[i + ROW + R_X] - ax, ez = r[i + ROW + R_Z] - az, l2 = ex * ex + ez * ez || 1;
      const t = ((x - ax) * ex + (z - az) * ez) / l2;
      if (t < -0.05 || t > 1.05) continue;
      const lat = (x - ax - ex * t) * r[i + R_LX] + (z - az - ez * t) * r[i + R_LZ];
      if (lat < r[i + R_LEFT] + margin && -lat < r[i + R_RIGHT] + margin) return true;
    }
  }
  return false;
}

/**
 * The driver's sightline to a panel spanning local x0..x1, seen from local point (ex, ez).
 * Vegetation tests trunk positions only, so the wedge is padded by `reach` to hold off the densest part of a crown.
 */
export function sightline(at: (x: number, z: number) => [number, number], x0: number, x1: number, ex: number, ez: number, reach: number, yMin: number, yMax: number, eye = 1.5): Clearing {
  const near = ez * 0.6, k = 0.3;
  const ring = [[x0 - reach, 2], [x1 + reach, 2], [x1 + (ex + eye - x1) * k + reach, near], [ex + eye + reach * 0.6, ez], [ex - eye - reach * 0.6, ez], [x0 + (ex - eye - x0) * k - reach, near]];
  return { polygon: ring.map(([x, z]) => at(x, z)), affects: 'trees', yMin, yMax, margin: 0.2 };
}
