// Speed humps shared by the surface and markings generators.
import type { City } from '../kit/city';

export interface Hump { s: number; len: number; h: number; table: boolean }
const humpCache = new WeakMap<City, Map<number, Hump[]>>();

export function humpsOn(city: City, edge: number): Hump[] {
  let map = humpCache.get(city);
  if (!map) {
    map = new Map();
    const add = (id: number, h: Hump) => { const l = map!.get(id); if (l) { if (l.every((q) => Math.abs(q.s - h.s) > 12)) l.push(h); } else map!.set(id, [h]); };
    const feats = city.featureKinds.get('hump') ?? [];
    for (const f of feats) {
      let id = f.at?.edge ?? -1, s = f.at?.s ?? 0;
      if (id < 0) { const n = city.roadAt(f.x, f.z, 2); if (!n) continue; id = n.edge.id; s = n.s; }
      const e = city.data.edges[id];
      if (!e || e.length < 8 || s < 3 || s > e.length - 3) continue;
      if ((city.crossingsByEdge.get(id) ?? []).some((c) => c.kind !== 'informal' && Math.abs(c.at.s - s) < 4)) continue;
      const kind = String(f.props?.subtype ?? f.props?.traffic_calming ?? f.props?.type ?? 'hump');
      if (/rumble|island|chicane|choker/.test(kind)) continue;
      const table = /table/.test(kind);
      add(id, { s, len: table ? 7 : 3.7, h: 0.08, table });
    }
    humpCache.set(city, map);
  }
  return map.get(edge) ?? NONE;
}
const NONE: Hump[] = [];

