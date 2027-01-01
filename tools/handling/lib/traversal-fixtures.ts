// Worlds for glide, rail and wall-ride measurements. Built only on the KartWorld contract so they
// load even where the traversal moves are absent. As elsewhere, travel is toward -Z and d = -z.
import type { KartWorld, RailHit, Vec3 } from '../../../src/sim/kart/types';
import { makeWorld, type WorldSpec } from './fixtures';

const up = (y: number) => ({ x: 0, y, z: 0, heading: 0 });

/** Raised pad ending in a drop at d = 12. */
export const GLIDE_LIP = 12;
export function glideWorld(height: number): KartWorld {
  return makeWorld({
    spawn: up(height),
    killY: -60,
    ground: (_x, z, g) => {
      if (-z >= GLIDE_LIP) return;
      g.y = height;
      if (-z > 2) g.surface = 'glidePad';
    },
  });
}

export interface RailLine {
  id: number;
  points: Vec3[];
}

/** Straight rail heading down the lane from d = `from`. */
export const straightRail = (id: number, x: number, y: number, from: number, length: number): RailLine => ({
  id, points: [{ x, y, z: -from }, { x, y, z: -from - length }],
});

/** Minimal open-polyline rails. */
export function withRails(world: KartWorld, rails: RailLine[]): KartWorld {
  const built = rails.map((r) => {
    const acc = [0];
    const seg = r.points.slice(1).map((b, i) => {
      const a = r.points[i];
      const l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      acc.push(acc[i] + l);
      return { a, l, dir: { x: (b.x - a.x) / l, y: (b.y - a.y) / l, z: (b.z - a.z) / l } };
    });
    return { id: r.id, acc, seg, length: acc[acc.length - 1] };
  });
  const at = (r: (typeof built)[number], s: number): RailHit => {
    s = Math.max(0, Math.min(r.length, s));
    let i = r.seg.findIndex((g, j) => s <= r.acc[j] + g.l);
    if (i < 0) i = r.seg.length - 1;
    const { a, dir } = r.seg[i];
    const u = s - r.acc[i];
    return { id: r.id, s, length: r.length, pos: { x: a.x + dir.x * u, y: a.y + dir.y * u, z: a.z + dir.z * u }, dir: { ...dir } };
  };
  world.railAt = (id, s) => {
    const r = built.find((b) => b.id === id);
    return r ? at(r, s) : null;
  };
  world.nearestRail = (x, y, z, maxDist) => {
    let best: RailHit | null = null;
    let bd = maxDist;
    for (const r of built) {
      r.seg.forEach(({ a, l, dir }, i) => {
        const u = Math.max(0, Math.min(l, (x - a.x) * dir.x + (y - a.y) * dir.y + (z - a.z) * dir.z));
        const d = Math.hypot(a.x + dir.x * u - x, a.y + dir.y * u - y, a.z + dir.z * u - z);
        if (d <= bd) {
          bd = d;
          best = at(r, r.acc[i] + u);
        }
      });
    }
    return best;
  };
  return world;
}

export const railWorld = (rails: RailLine[], spec: WorldSpec = {}) => withRails(makeWorld(spec), rails);

/**
 * A ramp whose lip is at d = 14, dropping 3 m to the floor, then a long rideable wall on the right
 * crossing the flight line `ahead` metres past the lip at `angleDeg` to the direction of travel.
 */
export const WALL_LIP = 14;
export const WALL_FLOOR = -3;
export function rideWallWorld(angleDeg: number, ahead = 6, length = 600, rideable = true): KartWorld {
  const a = (angleDeg * Math.PI) / 180;
  // Runs forward and to the left across the path.
  const tx = -Math.sin(a);
  const tz = -Math.cos(a);
  const slope = 0.1;
  const inv = 1 / Math.hypot(1, slope);
  return makeWorld({
    ground: (_x, z, g) => {
      const d = -z;
      if (d >= WALL_LIP) {
        g.y = WALL_FLOOR;
        return;
      }
      if (d < 4) return;
      g.y = (d - 4) * slope;
      g.normal.y = inv;
      g.normal.z = slope * inv;
      g.ramp = true;
      g.launch = 4;
    },
    segments: [{ x0: -tx * 30, z0: -(WALL_LIP + ahead) - tz * 30, x1: tx * length, z1: -(WALL_LIP + ahead) + tz * length, rideable }],
  });
}

export const traversalFixtures: Record<string, () => KartWorld> = {
  glide: () => glideWorld(25),
  rail: () => railWorld([straightRail(1, 0, 0.3, 10, 140), straightRail(2, -5, 0.3, 10, 160)]),
  'wall-ride': () => rideWallWorld(30),
};
