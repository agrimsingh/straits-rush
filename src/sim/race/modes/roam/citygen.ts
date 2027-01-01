// Connects the city generator to the loaded world.
import type { CollisionProvider, TrackDef } from '../../../trackTypes';
import { world } from '../../../world';
import { generateCity, type EntrySeed, type Generated, type GenerateOptions } from './generate';
import { Network, type RoadsSource } from './network';

/** Obstacles and ground from the world's colliders, so previews and sessions agree. */
export function worldProbe(cols: Iterable<CollisionProvider> = world.colliders) {
  const list = [...cols], walls = list.filter((c) => c.wallAt), floors = list.filter((c) => c.groundAt), excl = list.filter((c) => c.exclusiveAt);
  const p = { x: 0, y: 0, z: 0 };
  return {
    wall(x: number, y: number, z: number, r: number) {
      p.x = x; p.y = y + 0.3; p.z = z;
      for (const c of walls) if (c.wallAt!(p, r)) return true;
      return false;
    },
    ground(x: number, y: number, z: number): number | null {
      p.x = x; p.y = y; p.z = z;
      const only = excl.find((c) => c.exclusiveAt!(p) && c.groundAt);
      let best: number | null = null, water = false;
      for (const c of only ? [only] : floors) {
        const h = c.groundAt!(p, 1.2);
        if (h && (best === null || h.y > best)) { best = h.y; water = h.surface === 'water' || h.surface === 'void'; }
      }
      return water ? null : best;
    },
  };
}

export const cityRoads = (): RoadsSource | null => {
  const r = world.services.get('roads');
  return r && typeof r.edge === 'function' && r.laneGraph?.lanes?.length ? r : null;
};

let cached: { roads: RoadsSource; n: number; b: string; net: Network; probe: ReturnType<typeof worldProbe> } | null = null;
/** The network over the loaded world, built once. */
export function cityNetwork() {
  const roads = cityRoads();
  if (!roads) return null;
  const b = JSON.stringify(world.bounds);
  if (!cached || cached.roads !== roads || cached.n !== world.colliders.size || cached.b !== b) {
    const probe = worldProbe();
    cached = { roads, b, n: world.colliders.size, net: new Network(roads, probe.wall), probe };
  }
  return cached;
}

export function generateFromWorld(o: GenerateOptions): Generated | null {
  const c = cityNetwork();
  return c ? generateCity(c.net, { landmarks: world.services.get('landmarks'), ground: c.probe.ground, ...o }) : null;
}

/** Where a course wants its entry: its authored marker, else its start. */
export function entrySeed(def: TrackDef): EntrySeed | null {
  if (!def.inCity || def.layout === 'open' || def.stub || def.params?.hidden) return null;
  try {
    const P = def.params ?? {}, m = P.entry ?? P.track?.entry, q = m?.pos ?? m ?? def.spawn?.[0]?.pos ?? def.main?.points?.[0];
    return q && Number.isFinite(q.x) && Number.isFinite(q.z) ? { trackId: def.id, name: def.name, x: q.x, y: q.y, z: q.z, ...(P.area ? { area: String(P.area) } : {}) } : null;
  } catch (err) { console.warn(`[modes] no entry point for ${def.id}`, err); return null; }
}
