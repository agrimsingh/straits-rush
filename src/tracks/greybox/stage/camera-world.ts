import { obstacleQueries, type ChaseCameraOptions, type Contact } from '../../../camera';
import { makeGroundHit, makeWallHits, tuning, type KartWorld } from '../../../sim/kart';

/** Default invisible guard above solid greybox walls (WorldOptions.wallGuard). */
const WALL_GUARD = 1.5;

/** Ground and occlusion queries for the chase camera. */
export function cameraWorldQueries(world: KartWorld): ChaseCameraOptions {
  const hit = makeGroundHit();
  const walls = makeWallHits(8);
  const contact: Contact = { nx: 0, nz: 0 };
  return {
    /** Surface nearest to y, including one a little above a probe that dipped under it. */
    groundAt(x, y, z) {
      const reach = tuning.stage.cameraGroundProbe;
      const below = world.ground(x, y, z, 0, hit)?.y ?? null;
      const above = world.ground(x, y, z, reach, hit)?.y ?? null;
      if (above === null || below === null) return above ?? below;
      return above - y < y - below ? above : below;
    },
    ...obstacleQueries({
      radius: () => tuning.stage.cameraRadius,
      ground: (x, y, z, up) => world.ground(x, y, z, up, hit)?.y ?? null,
      wall(x, y, z, r) {
        const n = world.walls(x, y, z, r, walls);
        if (n <= 0) return null;
        let w = walls[0];
        for (let i = 1; i < n; i++) if (walls[i].depth > w.depth) w = walls[i];
        contact.nx = w.nx;
        contact.nz = w.nz;
        contact.guard = w.rideable ? 0 : WALL_GUARD;
        return contact;
      },
    }),
  };
}
