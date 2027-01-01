import type { MaskDef } from '../../../core/masks';
import type { CollisionProvider } from '../../../sim/trackTypes';
import { landmarkCollider } from './collision';
import { toWorldMeta, type LandmarkMeta, type WorldLandmarkMeta } from './pure';

export * from './pure';

/** Authored fields plus the fields the engine reads from meta.ts (see src/sim/world.ts). */
export type EngineMeta = LandmarkMeta & {
  masks: MaskDef[];
  collisions: CollisionProvider[];
  /** The same gameplay data in world coordinates. */
  world: WorldLandmarkMeta;
};

/** Wrap authored data and `export default` it from meta.ts. */
export function defineMeta(m: LandmarkMeta): EngineMeta {
  const world = toWorldMeta(m);
  return {
    ...m,
    world,
    masks: world.exclusion.map((e) => ({ ring: e.ring, appliesTo: [...(e.layers ?? [])], minY: e.y0, maxY: e.y1, flags: ['landmark'] })),
    collisions: [landmarkCollider(world)],
  };
}
