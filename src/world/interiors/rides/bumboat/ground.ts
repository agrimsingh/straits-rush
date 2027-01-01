import type { Vec3 } from '../../../../core/math';
import type { Floor } from '../../../../explore/api';
import type { TrackRuntime } from '../../../../sim/trackTypes';
import type { WorldShared } from '../../../../sim/world';
import type { Ground } from './landing';

interface RoadsLike { isWater?(x: number, z: number): boolean; isOnRoad?(x: number, z: number, y?: number, margin?: number): boolean }
interface VegLike { trunksNear?(x: number, z: number, r: number): { x: number; z: number; radius: number }[] }
interface BuildingsLike { buildingAt?(x: number, z: number, y?: number): { excluded?: boolean } | null | undefined }

/** Adapts the city to the landing search. Every map service is optional. */
export function cityGround(world: WorldShared, track: TrackRuntime | null, floor: (p: Vec3, s: number) => Floor | null, walled?: (p: Vec3, r: number) => boolean): Ground {
  const roads = world.services.get('roads') as RoadsLike | undefined, blds = world.services.get('buildings') as BuildingsLike | undefined;
  const stub = !track || (!!track.def.stub && !track.def.createRuntime);
  const cols = [...world.colliders];
  const veg = world.services.get('vegetation') as VegLike | undefined;
  let trees: { x: number; z: number; radius: number }[] = [], tx = Infinity, tz = 0;
  return {
    floor,
    terrain: (x, z) => world.groundHeight(x, z),
    wet: roads?.isWater ? (x, z) => roads.isWater!(x, z) : undefined,
    poor: roads?.isOnRoad ? (p) => roads.isOnRoad!(p.x, p.z, p.y, 0.8) : undefined,
    clutter(p, r) {
      if (!veg?.trunksNear) return false;
      if (Math.hypot(p.x - tx, p.z - tz) > 30) { tx = p.x; tz = p.z; try { trees = veg.trunksNear(tx, tz, 65); } catch { trees = []; } }
      return trees.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < t.radius + r + 0.3);
    },
    reset() { tx = Infinity; },
    solid(p) { const b = blds?.buildingAt?.(p.x, p.z, p.y); return !!b && !b.excluded; },
    blocked(p, r) {
      if (blds?.buildingAt) { const b = blds.buildingAt(p.x, p.z, p.y + 1); if (b && !b.excluded) return true; }
      // on decks over water the walker's own walls apply
      if (walled && roads?.isWater?.(p.x, p.z)) return walled(p, r);
      if (!stub) return !!track!.wallAt(p, r);
      for (const c of cols) if (c.exclusiveAt?.(p)) return !!c.wallAt?.(p, r);
      for (const c of cols) if (c.wallAt?.(p, r)) return true;
      return !!track?.wallAt(p, r);
    },
  };
}
