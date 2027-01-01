// The one place visuals read the edge shape from.
import { courseShape, liveBounds, plainShape, roamShape, worldSite } from '../../sim/race/edge/shape';
import type { EdgeService, EdgeShape } from '../../sim/race/edge/types';
import type { SimApi } from '../../sim/sim';
import { trackOf } from '../../sim/track/adapter';
import { world } from '../../sim/world';

export interface EdgeSource {
  /** The current shape. A new object or version means it changed. */
  read(): EdgeShape;
  readonly live: boolean;
}

/** Reads `sim.services.edge`. When a host runs without that service, the same generator is called directly. */
export function edgeSource(sim: Pick<SimApi, 'services' | 'track' | 'config'>): EdgeSource {
  const svc = (): EdgeService | undefined => sim.services.edge;
  let own: EdgeShape | null = null, version = 0;
  const build = (): EdgeShape => {
    const rt = sim.track, t = rt.def.layout === 'open' ? undefined : trackOf(rt);
    if (t) return (own ??= courseShape(t, !!rt.def.inCity, rt.def.inCity && world.services.has('roads') ? worldSite() : null));
    const b = liveBounds(rt, sim.config.options);
    if (!b) return (own ??= rt.def.layout === 'open' ? { mode: 'roam', version: 1, bounds: null, rings: [], spans: [] } : plainShape(rt));
    const o = own?.bounds;
    if (!o || o.minX !== b.minX || o.minZ !== b.minZ || o.maxX !== b.maxX || o.maxZ !== b.maxZ) own = roamShape(b, worldSite(), ++version);
    return own!;
  };
  return { read: () => svc()?.shape ?? build(), get live() { return !!svc(); } };
}
