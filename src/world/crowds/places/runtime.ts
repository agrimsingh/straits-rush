/** Runtime additions for stations, venues and other places, driven by the crowds system. */
import type { FrameInfo, WorldContext } from '../../../core/world-types';
import type { WalkSpace } from '../../../explore/api';
import type { CrowdHost } from '../sim/host';

export interface PlacesRuntime { update?(f: FrameInfo): void; dispose?(): void }
interface ExploreLike { view?: string; world?: { spacesAt?(p: { x: number; y: number; z: number }): WalkSpace[] } }

/** Hands the simulation venue floors and the third-person camera. `?crowdPlaces=0` turns both off. */
export function startPlaces(ctx: WorldContext, host: CrowdHost): PlacesRuntime {
  if (ctx.params.raw.get('crowdPlaces') === '0') return {};
  const sim = host.sim, explore = () => ctx.services.get<ExploreLike>('explore');
  sim.spaces = (p) => { const w = explore()?.world; return typeof w?.spacesAt === 'function' ? w.spacesAt(p) : []; };
  return {
    update() {
      const b = sim.berth, c = ctx.camera.position;
      b.follow = explore()?.view === 'third';
      if (!b.follow) b.on = false;
      b.cam.x = c.x; b.cam.y = c.y; b.cam.z = c.z;
    },
    dispose() { sim.spaces = null; sim.berth.follow = sim.berth.on = false; },
  };
}
