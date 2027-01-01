// The real lane layout under a race route, for anything that paints street markings on a race surface.
// Import lazily: it builds the markings plan.
import type { City } from '../kit/city';
import { bbox, laneCenter } from '../kit/geom';
import type { Turn } from '../kit/types';
import { boxOf, reserveBoxes } from './junction-paint';
import { Plan, type Bus, type Dir } from './plan';
import { PAINT_SITES } from './sites';
import { kerbAt, streetLayout } from './street-layout';

export interface RoutePoint { x: number; y: number; z: number; /** metres along the route */ s: number }

/** The street under one route point. Offsets are metres left of the route. */
export interface RouteLanes {
  edge: number;
  name: string | null;
  /** true when traffic on this carriageway runs with the route */
  withTraffic: boolean;
  /** lanes running with the route, or against it on a one-way street driven backwards */
  lanes: number;
  /** lanes of oncoming traffic on a two-way street */
  oncoming: number;
  laneWidth: number;
  /** offset of the street centreline */
  centre: number;
  /** offsets of lane centres, leftmost in the direction of traffic first */
  centres: number[];
  turns: Turn[][];
  /** bus lane in the leftmost lane of traffic */
  bus: Bus;
  /** the bus line is broken here */
  busBroken: boolean;
  /** kerb paint on the left and right of the route */
  left: 'doubleYellow' | 'white' | 'none';
  right: 'doubleYellow' | 'white' | 'none';
  /** offsets of the built kerbs on the left and right of the route */
  kerbLeft: number;
  kerbRight: number;
}

/** A straight-sided yellow box in world space. */
export interface RouteBox { s: number; corners: { x: number; y: number; z: number }[] }

export const planFor = (c: City) => c.memo('markings:route', () => new Plan(c));

/** Street layout at a point travelling along (dx, dz), or null off the painted streets. */
export function lanesAt(c: City, x: number, y: number, z: number, dx: number, dz: number, reach = 3): RouteLanes | null {
  const pl = planFor(c);
  let best: { id: number; s: number; lat: number; dot: number; cost: number } | null = null;
  for (const h of c.nearEdges(x, z, 24)) {
    const e = h.edge;
    if (h.dist > e.width / 2 + reach || Math.abs(h.y - y) > 2.5 || !pl.edge(e.id)) continue;
    const f = c.at(e.id, h.s), dot = f.dx * dx + f.dz * dz;
    if (Math.abs(dot) < 0.8) continue;
    const cost = h.dist / (e.width / 2 + 1) + (dot < 0 && !e.bwd.length ? 0.5 : 0);
    if (!best || cost < best.cost) best = { id: e.id, s: h.s, lat: h.lat, dot, cost };
  }
  if (!best) return null;
  const g = pl.edge(best.id)!, e = g.e, k = best.dot > 0 ? 1 : -1, s = best.s, lat0 = best.lat;
  const dir: Dir = k > 0 || !e.bwd.length ? 1 : -1, a = g.app.find((q) => q.dir === dir) ?? g.app[0];
  const off = (lat: number) => (lat - lat0) * k, zone = PAINT_SITES[e.geo[0]]?.stopZone;
  const bus = zone && s < zone.until ? 'none' : a.bus;
  const L = streetLayout(pl, g), [kl, kr] = k > 0 ? L.kerbs : [L.kerbs[1], L.kerbs[0]];
  const kerb = ({ side, line }: typeof kl): RouteLanes['left'] => {
    if (e.parking?.some((p) => p.side === side && s > p.s0 && s < p.s1)) return 'none';
    return line === 'yellow' ? 'doubleYellow' : line === 'wideWhite' ? 'white' : line;
  };
  return {
    edge: e.id, name: e.name, withTraffic: a.dir === k, lanes: a.lanes.length,
    oncoming: g.app.find((q) => q !== a)?.lanes.length ?? 0, laneWidth: e.laneWidth, centre: off(0),
    centres: a.lanes.map((_, i) => off(laneCenter(e, a.dir, i))), turns: a.lanes.map((l) => l.turns),
    bus, busBroken: bus !== 'none' && (L.bus.find((b) => b.dir === a.dir)?.broken ?? g.breaks).some(([p, q]) => s >= p && s <= q),
    left: kerb(kl), right: kerb(kr), kerbLeft: off(kerbAt(kl, s)), kerbRight: off(kerbAt(kr, s)),
  };
}

/** Layout under each route point and the yellow boxes the route crosses. */
export function routeLayout(c: City, route: readonly RoutePoint[]): { lanes: (RouteLanes | null)[]; boxes: RouteBox[] } {
  const pl = planFor(c), n = route.length, boxes: RouteBox[] = [];
  const lanes = route.map((p, i) => {
    const a = route[Math.max(0, i - 1)], b = route[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return lanesAt(c, p.x, p.y, p.z, (b.x - a.x) / l, (b.z - a.z) / l);
  });
  if (!n) return { lanes, boxes };
  const r = bbox(route.flatMap((p) => [p.x, p.z]));
  reserveBoxes(pl, r);
  const add = (corners: RouteBox['corners']) => {
    const x = corners.reduce((t, q) => t + q.x, 0) / 4, z = corners.reduce((t, q) => t + q.z, 0) / 4;
    const size = Math.hypot(corners[0].x - x, corners[0].z - z);
    let near: RoutePoint | null = null, d = size;
    for (const p of route) { const q = Math.hypot(p.x - x, p.z - z); if (q < d && Math.abs(p.y - corners[0].y) < 3) { d = q; near = p; } }
    if (near) boxes.push({ s: near.s, corners: corners.map((q) => ({ x: q.x, y: q.y, z: q.z })) });
  };
  for (const j of c.junctionsIn(r, 40)) { const q = boxOf(pl, j); if (q) add(q); }
  for (const id of new Set(lanes.flatMap((q) => (q ? [q.edge] : [])))) {
    const g = pl.edge(id)!;
    for (const b of g.boxes) add([g.t.pt(b.s0, b.l0), g.t.pt(b.s1, b.l0), g.t.pt(b.s1, b.l1), g.t.pt(b.s0, b.l1)]);
  }
  return { lanes, boxes: boxes.sort((p, q) => p.s - q.s) };
}
