import type { WorldShared } from '../../../sim/world';
import { sharedGeoData } from '../../data';
import { BusTracer, type BusRoute } from './buses';
import data from './data/city.json';
import { readDemand, type CityTraffic } from './demand';
import { fromGeo, type GeoGraph } from './fromGeo';
import { fromLanes, isLaneGraph, parkingFor, type RGraph } from './fromLanes';
import type { Bay } from './parking';
import { buildAsync, buildNetAsync, retireClashes, type Net } from './net';

const D = data as unknown as CityTraffic;
interface RSurface { surfaceAt?(x: number, z: number, y?: number, out?: object): { y: number; kind: string; edge: number } | null }
const graphs = new WeakMap<Net, { g: RGraph; roads?: RSurface }>();

/** Lay out kerbside bays. Call once, after tracing routes and before the first step. */
export function loadParking(net: Net, routes: BusRoute[]): Bay[] {
  const G = graphs.get(net);
  if (!G) return [];
  graphs.delete(net);
  const R = G.roads, hit = {};
  return parkingFor(G.g, net, new Set(routes.flatMap((r) => r.segs)), !R?.surfaceAt ? {} : {
    ground: (s, x, y, z) => { const h = R.surfaceAt!(x, z, y, hit); return h && h.kind === 'road' && h.edge === s.edge ? h.y : null; },
    mouth: (s, x, y, z) => { const h = R.surfaceAt!(x, z, y, hit); return !!h && (h.kind === 'junction' || (h.kind === 'road' && h.edge !== s.edge)); },
  });
}

/** Prefer the roads team's network, fall back to the geo graph. */
export async function loadNet(w: WorldShared, forceGeo = false): Promise<Net | null> {
  const demand = readDemand(D);
  if (!forceGeo) {
    try {
      const roads = w.services.get('roads') as (RSurface & { laneGraph?: unknown }) | undefined, g = roads?.laneGraph ?? w.services.get('laneGraph');
      if (isLaneGraph(g)) {
        const net = await buildAsync(fromLanes(g, demand)), it = retireClashes(net.segs, net.segsNear);
        for (let t0 = performance.now(); !it.next().done;) if (performance.now() - t0 > 8) { await new Promise((q) => setTimeout(q, 0)); t0 = performance.now(); }
        graphs.set(net, { g, roads });
        return net;
      }
    } catch (e) { console.warn('[traffic] lane graph rejected, using geo data', e); }
  }
  const geo = w.services.get('geo') ?? (await sharedGeoData());
  if (!geo) return null;
  const src = fromGeo((await geo.loadRoads()) as GeoGraph, (x, z) => w.groundHeight(x, z), demand);
  return src.edges.length ? buildNetAsync(src) : null;
}

export async function loadRoutes(net: Net): Promise<BusRoute[]> {
  const tr = new BusTracer(net, D), out: BusRoute[] = [];
  let t0 = performance.now();
  for (let i = 0; i < D.routes.length; i++) {
    const r = tr.trace(i);
    if (r) out.push(r);
    if (performance.now() - t0 > 8) { await new Promise((q) => setTimeout(q, 0)); t0 = performance.now(); }
  }
  return out;
}
