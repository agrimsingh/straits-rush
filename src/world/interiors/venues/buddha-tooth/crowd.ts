import { Rng } from '../../../../core/rng';
import type { CrowdGroup, CrowdSpot, VenueInstance } from '../../types';
import { heading, world } from './frame';
import * as L from './layout';

/** Visiting hours, roughly 7:00 to 17:00. */
export function occupancy(h: number) {
  if (h < 6.5 || h > 18.5) return 0;
  return Math.min(1, (h - 6.5) / 1.5, (18.5 - h) / 2);
}

export const CROWD_PREFIX = 'interiors:buddha-tooth-';
export interface Spot { x: number; z: number; y: number; pose: string; dx: number; dz: number; pinned: boolean }

/**
 * Stationary worshippers in local metres. All keep clear of the central aisle, the side aisles and the
 * cross passage before the altar, so the colliders that follow them never close a route.
 */
export function spots(): Spot[] {
  const r = new Rng('bt-crowd'), { ROWS } = L, out: Spot[] = [];
  const add = (x: number, z: number, pose: string, y = 0, dx = 0, dz = -1, pinned = false) => out.push({ x, z, y, pose, dx, dz, pinned });
  // A few kneelers are always present, inside the rows.
  const fixed = new Set(['0,-1,2', '1,1,1', '3,-1,3', '4,1,2']);
  for (let i = 0; i < ROWS.n; i++) for (const s of [-1, 1]) for (let k = 0; k < ROWS.seats; k++) {
    const pin = fixed.has(`${i},${s},${k}`);
    if (pin || r.chance(i < 4 ? 0.75 : 0.45)) add(L.seatX(s, k), ROWS.z0 + i * ROWS.step + 0.72, 'kneel', 0.11, 0, -1, pin);
  }
  // Standing visitors beside the altar table and against the cabinets.
  add(-2.3, -10.3, 'pray', 0, 0.25, -1, true); add(2.4, -10.4, 'pray', 0, -0.25, -1, true);
  add(-3.6, -10.6, 'pray', 0, 0.3); add(3.5, -10.8, 'look', 0, -0.3);
  add(7.85, 1.0, 'look', 0, 1, 0); add(-7.85, 3.6, 'pray', 0, -1, 0); add(7.85, 6.4, 'pray', 0, 1, 0); add(-7.85, -4.4, 'look', 0, -1, 0);
  add(3.4, 8.4, 'stand', 0, -0.2); add(-3.8, 8.8, 'look', 0, 0.2);
  return out;
}

export function crowds(base: number): NonNullable<VenueInstance['crowds']> {
  const W = (x: number, y: number, z: number) => world(x, y, z, base);
  const list: CrowdSpot[] = spots().map((s) => ({ pos: W(s.x, s.y, s.z), heading: heading(s.dx, s.dz), pose: s.pose, pinned: s.pinned }));
  const lighting = { indoor: 1, skyVis: 0, irradiance: [0.8, 0.66, 0.52] as [number, number, number] };
  const group = (id: string, count: number, g: Partial<CrowdGroup>) => ({ occupancy, group: { id: CROWD_PREFIX + id, owner: 'interiors', count, style: 'worship', indoor: true, radius: 70, lighting, ...g } });
  const path = (pts: [number, number][]) => ({ points: pts.map(([x, z]) => W(x, 0, z)), width: 0.8, both: true, speed: 0.7, kind: 'walk' as const });
  return [
    group('prayer', 50, { seed: 21, spots: list }),
    group('walk', 4, { seed: 22, paths: [-1, 1].map((s) => path([[s * 2.5, 15.5], [s * 2.5, 9.6], [s * 7, 8.0], [s * 7, -14], [s * 7.5, -16.5], [s * 7.5, -18.5]])) }),
  ];
}
