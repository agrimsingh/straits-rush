// Purpose-built worlds for measurements. Conventions: karts start at the origin facing -Z,
// and `d = -z` is the distance travelled down the lane.
import { flatWorld } from '../../../src/sim/kart/test-world';
import type { CoinSpot, GroundHit, KartWorld, Pose, SurfaceKind, WallHit } from '../../../src/sim/kart/types';

export interface WallSpec {
  /** A point on the wall line. */
  x: number;
  z: number;
  /** Unit normal pointing to the free side. */
  nx: number;
  nz: number;
  rideable?: boolean;
}

export interface SegmentSpec {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  rideable?: boolean;
}

export interface WorldSpec {
  /** Fill `g` for (x, z) and return true, or return false for void. `g` arrives as flat road. */
  ground?: (x: number, z: number, g: GroundHit) => boolean | void;
  /** Infinite one-sided walls. */
  walls?: WallSpec[];
  /** Zero-thickness two-sided walls. */
  segments?: SegmentSpec[];
  coins?: CoinSpot[];
  killY?: number;
  spawn?: Pose;
}

export const ORIGIN: Pose = { x: 0, y: 0, z: 0, heading: 0 };

export function makeWorld(spec: WorldSpec = {}): KartWorld {
  const spawn = spec.spawn ?? ORIGIN;
  const write = (out: WallHit[], n: number, nx: number, nz: number, depth: number, rideable = false): number => {
    if (depth <= 0 || n >= out.length) return n;
    const o = out[n];
    o.nx = nx;
    o.nz = nz;
    o.depth = depth;
    o.rideable = rideable;
    return n + 1;
  };
  const world: KartWorld = {
    killY: spec.killY ?? -60,
    ground(x, y, z, maxUp, out) {
      out.y = 0;
      out.normal.x = 0;
      out.normal.y = 1;
      out.normal.z = 0;
      out.surface = 'road';
      out.ramp = false;
      out.launch = 0;
      if (spec.ground && spec.ground(x, z, out) === false) return null;
      return out.y <= y + maxUp ? out : null;
    },
    walls(x, _y, z, r, out) {
      let n = 0;
      for (const w of spec.walls ?? []) n = write(out, n, w.nx, w.nz, r - ((x - w.x) * w.nx + (z - w.z) * w.nz), w.rideable);
      for (const s of spec.segments ?? []) {
        const ex = s.x1 - s.x0;
        const ez = s.z1 - s.z0;
        const u = Math.max(0, Math.min(1, ((x - s.x0) * ex + (z - s.z0) * ez) / (ex * ex + ez * ez)));
        const dx = x - (s.x0 + ex * u);
        const dz = z - (s.z0 + ez * u);
        const dist = Math.hypot(dx, dz);
        if (dist >= r || dist < 1e-9) continue;
        n = write(out, n, dx / dist, dz / dist, r - dist, s.rideable);
      }
      return n;
    },
    respawn: () => ({ ...spawn }),
  };
  if (spec.coins) world.coins = spec.coins;
  return world;
}

/** Infinite plane of one surface, optionally starting `from` metres down the lane. */
export function surfaceWorld(surface: SurfaceKind, from = -Infinity, to = Infinity): KartWorld {
  return makeWorld({ ground: (_x, z, g) => void (g.surface = -z >= from && -z < to ? surface : 'road') });
}

/** Raised platform that ends in a drop to y = 0 (or to void). */
export function ledgeWorld(height: number, at = 10, floor: number | null = 0): KartWorld {
  return makeWorld({
    spawn: { x: 0, y: height, z: 0, heading: 0 },
    ground: (_x, z, g) => {
      if (-z < at) g.y = height;
      else if (floor === null) return false;
      else g.y = floor;
    },
  });
}

export interface RampSpec {
  at: number;
  length: number;
  height: number;
  launch?: number;
  /** Height of the landing area relative to the ramp foot. */
  landing?: number;
}

export function rampWorld(r: RampSpec): KartWorld {
  const slope = r.height / r.length;
  const inv = 1 / Math.hypot(1, slope);
  return makeWorld({
    ground: (_x, z, g) => {
      const d = -z - r.at;
      if (d < 0) return;
      if (d < r.length) {
        g.y = d * slope;
        g.normal.y = inv;
        g.normal.z = slope * inv;
        g.ramp = true;
        g.launch = r.launch ?? 0;
      } else g.y = r.landing ?? 0;
    },
  });
}

export const STANDARD_RAMP: RampSpec = { at: 20, length: 10, height: 2, launch: 8 };

/** Wall across the lane `dist` metres ahead. `angleDeg` is between the direction of travel (-Z) and the wall. */
export function wallAhead(angleDeg: number, dist = 12): KartWorld {
  const a = (angleDeg * Math.PI) / 180;
  // The wall runs up and to the left; the kart hits it with the wall on its right.
  return makeWorld({ walls: [{ x: 0, z: -dist, nx: -Math.cos(a), nz: Math.sin(a) }] });
}

export function coinLine(n: number, start = 10, gap = 4): KartWorld {
  return makeWorld({ coins: Array.from({ length: n }, (_, i) => ({ id: i, x: 0, y: 0.6, z: -(start + i * gap) })) });
}

/** Mixed terrain for fuzzing: walls, ramps, off-road, ledges, a pit and coins. */
export function obstacleWorld(): KartWorld {
  const b = 60;
  return makeWorld({
    killY: -30,
    ground: (x, z, g) => {
      if (x < -35 && z < -35) return false;
      if (x > 15 && z > -40 && z < -10) {
        // Gentle crest: up from z = -10 to z = -25 and down again.
        const slope = z > -25 ? 0.15 : -0.15;
        const inv = 1 / Math.hypot(1, slope);
        g.y = 2.25 - Math.abs(z + 25) * 0.15;
        g.normal.y = inv;
        g.normal.z = slope * inv;
      }
      if (x > -8 && x < 12 && z > -48 && z < -40) {
        // Shallow launch ramp that stays within step height.
        g.y = (-40 - z) * 0.09;
        g.normal.y = 0.996;
        g.normal.z = 0.0896;
        g.ramp = true;
        g.launch = 9;
      }
      if (x > -30 && x < -10) g.surface = z < 0 ? 'grass' : 'sand';
      if (x > 40) g.surface = 'dirt';
      if (Math.abs(x) < 5 && z > -30 && z < -24) g.surface = 'boostPad';
      if (z > 35) g.surface = 'water';
    },
    walls: [
      { x: b, z: 0, nx: -1, nz: 0 },
      { x: -b, z: 0, nx: 1, nz: 0 },
      { x: 0, z: b, nx: 0, nz: -1 },
      { x: 0, z: -b, nx: 0, nz: 1 },
    ],
    segments: [{ x0: -5, z0: 20, x1: 15, z1: 20 }],
    coins: Array.from({ length: 8 }, (_, i) => ({ id: i, x: (i % 2) * 3, y: 0.6, z: -6 - i * 2 })),
  });
}

/** Named fixtures usable as `Replay.world`. */
export const fixtures: Record<string, () => KartWorld> = {
  flat: () => flatWorld(),
  ramp: () => rampWorld(STANDARD_RAMP),
  ledge: () => ledgeWorld(6, 20),
  cliff: () => ledgeWorld(0, 30, null),
  grass: () => surfaceWorld('grass', 30, 120),
  pad: () => surfaceWorld('boostPad', 20, 26),
  'wall-glance': () => wallAhead(15, 30),
  'wall-headon': () => wallAhead(90, 30),
  coins: () => coinLine(12),
  obstacles: obstacleWorld,
};

export function registerFixture(name: string, make: () => KartWorld): void {
  fixtures[name] = make;
}
