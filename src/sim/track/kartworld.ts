// Structural KartWorld (src/sim/kart/types.ts) without importing the kart code.
import { makeLoc, type Contact, type GroundOpts, type RailLoc, type SurfaceHit, type Track } from './track';
import type { Pose, Vec3 } from './types';

export interface KartWorldLike {
  ground(x: number, y: number, z: number, maxUp: number, out: SurfaceHit): SurfaceHit | null;
  walls(x: number, y: number, z: number, radius: number, out: Contact[]): number;
  killY: number;
  respawn(x: number, y: number, z: number): Pose;
  probe(x: number, y: number, z: number): { s: number; length: number; offset: number; halfWidth: number; heading: number; centre: Vec3 } | null;
  poseAt(s: number, offset: number): Pose;
  nearestRail(x: number, y: number, z: number, maxDist: number): RailLoc | null;
  railAt(id: number, s: number): RailLoc | null;
  coins: { id: number; x: number; y: number; z: number }[];
  track: Track;
}

/**
 * KartWorld view of a track. By default glide and rail-only spans get no carrier ground;
 * pass `carry` when the consumer has no traversal moves.
 */
export function toKartWorld(t: Track, o: GroundOpts = {}): KartWorldLike {
  const loc = makeLoc();
  const drive: GroundOpts = { ledges: true, ...o };
  return {
    track: t,
    killY: t.data.killY,
    ground: (x, y, z, up, out) => {
      const g = t.ground(x, y, z, up, out, drive);
      if (g && t.info.strip) g.surface = 'boostPad';
      return g;
    },
    walls: (x, y, z, r, out) => t.walls(x, y, z, r, out),
    respawn: (x, y, z) => t.respawnNear(x, y, z),
    probe: (x, y, z) => {
      const l = t.locate(x, y, z, null, loc);
      return { s: l.mainS, length: t.data.length, offset: l.offset, halfWidth: l.halfWidth, heading: l.heading, centre: t.pointAt(l.path, l.s) };
    },
    poseAt: (s, off) => t.poseAt(0, s, off),
    nearestRail: (x, y, z, d) => t.nearestRail(x, y, z, d),
    railAt: (id, s) => t.railAt(id, s),
    coins: t.data.coins.map(({ id, x, y, z }) => ({ id, x, y, z })),
  };
}
