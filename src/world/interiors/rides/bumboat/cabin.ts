/** Known cabin layouts of the two boat models, in hull space (bow toward -Z). Pure. */
import type { BoatData } from './types';

export interface Cabin {
  kind: 'traffic' | 'builtin';
  /** Bulkheads, half width, sill and ceiling. */
  z0: number; z1: number; w: number; sill: number; top: number; bays: number;
  fore: number; aft: number;
}

const TRAFFIC: Cabin = { kind: 'traffic', z0: -5.0, z1: 3.9, w: 1.76, sill: 1.2, top: 2.3, bays: 7, fore: 0.86, aft: 0.72 };
const BUILTIN: Cabin = { kind: 'builtin', z0: -4.3, z1: 4.1, w: 1.62, sill: 1.22, top: 2.6, bays: 7, fore: 0.85, aft: 0.92 };

/** The layout matching a model's boarding point, or null for a model this ride has not seen before. */
export function cabinOf(d: BoatData): Cabin | null {
  const b = d.boarding;
  if (!b || !d.seats?.length) return null;
  const near = (x: number, y: number, z: number) => Math.abs(b.x - x) < 0.02 && Math.abs(b.y - y) < 0.02 && Math.abs(b.z - z) < 0.02;
  return near(-1.75, 0.72, 4.4) ? TRAFFIC : near(-1.62, 0.92, 4.6) ? BUILTIN : null;
}

/** Half width of the traffic cabin, which tapers toward the bow. */
export function cabinHalf(c: Cabin, z: number) {
  if (c.kind !== 'traffic' || z >= -3.2) return c.w;
  return Math.min(c.w, 1.76 - Math.pow(Math.min(1, (-3.2 - z) / 3.8), 1.8));
}

export type P3 = [number, number, number];
/**
 * Waypoints in hull space that lead over the afterdeck, through the rear door and forward along the
 * aisle to the row of `seat`.
 */
export function boardingWay(c: Cabin, seat: P3): P3[] {
  const x = c.kind === 'traffic' ? -0.3 : 0, wall = c.z1, y = 1.75, deck = 6.8;
  return [
    [x, 2.45, deck + 0.9], [x, 2.25, deck - 0.6], [x, y + 0.05, wall + 0.9],
    [x, y, wall], [x * 0.5, y, wall - 0.8], [0, y, seat[2] + 0.7],
  ];
}
