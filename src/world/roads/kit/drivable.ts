// Drivable surface and lane centres as the simulation reports them, for layers that place obstacles.
import { Roads } from '../sim/api';
import type { SurfaceHit } from '../sim/surface';
import type { City } from './city';

const roadsOf = (c: City) => c.memo('kit.drivable', () => ({ live: new Roads(c), rough: new Roads(c, { baked: null }), hit: {} as SurfaceHit }));
const road = (h: SurfaceHit | null, y: number) => !!h && (h.kind === 'road' || h.kind === 'junction') && Math.abs(h.y - y) < 2.5;

/** True where `roads.surfaceAt` reports carriageway or junction near height y. `exact` includes the generated layout. */
export function drivableAt(c: City, x: number, z: number, y: number, exact = false) {
  const r = roadsOf(c);
  return road(r.rough.surfaceAt(x, z, y, r.hit), y) || (exact && road(r.live.surfaceAt(x, z, y, r.hit), y));
}

/** True within `d` metres of any lane or connector centreline near height y. */
export function nearLane(c: City, x: number, z: number, y: number, d: number) {
  const g = roadsOf(c).rough.laneGraph, h = g.nearest(x, z, { maxDist: d, y, connectors: true });
  return !!h && Math.abs(h.y - y) < 2.5;
}
