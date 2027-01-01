// Where asphalt lies. The only place the wear layer touches the surface queries in kit/footway.
import type { City } from '../kit/city';
import { footwayAt, stopLineS, verge } from '../kit/footway';
import { bbox, Grid, laneCenter } from '../kit/geom';
import { Clearance } from '../kit/clearance';
import type { Rect, RoadEdge } from '../kit/types';
import { RaceField } from '../race/field';
import { isSurfaceMask, raceOf } from '../race/spec';

export type Dir = 1 | -1;

export const lanes = (e: RoadEdge, d: Dir) => (d === 1 ? e.fwd : e.bwd);
export const centre = (e: RoadEdge, d: Dir, i: number) => laneCenter(e, d, i);

/** [min, max] lateral extent of every lane, kept inside the nominal carriageway. */
export function span(e: RoadEdge): [number, number] {
  const lo = e.split - e.bwd.length * e.laneWidth, hi = e.split + e.fwd.length * e.laneWidth, h = e.width / 2 - 0.1;
  return [Math.max(lo, -h), Math.min(hi, h)];
}

/**
 * Height of asphalt at (x, z) near y, or null when there is none.
 * Callers stay inside lanes. On the ground the point is also checked against the visible surface;
 * decks and cuttings have no query, so there the lane model is trusted.
 */
export function roadY(city: City, e: RoadEdge, x: number, z: number, y: number): number | null {
  if (e.grade !== 'ground') return y;
  const f = footwayAt(city, x, z);
  if (!f || f.kind !== 'road' || !f.surface.startsWith('asphalt') || Math.abs(f.y - y) > 1.5) return null;
  return f.y;
}

/** Lateral position of the gutter on one side, inside the outer lane, and whether a kerb stands there. */
export function gutter(city: City, e: RoadEdge, s: number, side: Dir): { lat: number; kerb: boolean } {
  const [lo, hi] = span(e), inner = side > 0 ? hi : -lo, v = verge(city, e, s, side);
  return { lat: side * Math.min(inner, v.kerb - 0.04), kerb: v.outer - v.kerb > 0.05 };
}

export function stopS(city: City, e: RoadEdge, atB: boolean): number {
  const [a, b] = city.strip(e), s = stopLineS(city, e, atB);
  return atB ? Math.min(Math.max(s, Math.min(a + 1, b)), b) : Math.max(Math.min(s, Math.max(b - 1, a)), a);
}

/** Kerb offset and outer edge of the roadside on one side, as distances from the centreline. */
export const roadside = (city: City, e: RoadEdge, s: number, side: Dir) => verge(city, e, s, side);

const PAVED: Record<string, number> = { granite: 0.22, graniteMixed: 0.22, graniteBuff: 0.24, graniteDark: 0.1, pavers: 0.22, paversRed: 0.13, concrete: 0.27, concreteSlab: 0.27, concreteWeathered: 0.21, tile: 0.25, cobble: 0.17, asphalt: 0.1, asphaltWorn: 0.12 };
/** Hard paving off the carriageway at (x, z): height and approximate albedo. */
export function pavedAt(city: City, x: number, z: number): { y: number; albedo: number; edge?: number } | null {
  const f = footwayAt(city, x, z);
  if (!f || f.kind === 'road') return null;
  const albedo = PAVED[f.surface];
  return albedo === undefined ? null : { y: f.y, albedo, edge: f.edge };
}
/** True when a kerb or other off-road ground really lies at (x, z). */
export function offRoad(city: City, x: number, z: number): boolean {
  const f = footwayAt(city, x, z);
  return !!f && f.kind !== 'road';
}
/** Heading of the road that owns the paving at (x, z), which its slab grid follows. */
export function gridHeading(city: City, x: number, z: number, fallback: number): number {
  const id = pavedAt(city, x, z)?.edge;
  if (id === undefined || id < 0) return fallback;
  const h = city.roadAt(x, z, 40, undefined, (q) => q.id === id);
  if (!h) return fallback;
  const f = city.at(id, h.s);
  return Math.atan2(f.dx, f.dz);
}
/** True on a planted bed beside the road. */
export function bedAt(city: City, x: number, z: number): boolean {
  const f = footwayAt(city, x, z);
  return !!f && /grass|oil/.test(f.surface);
}

export interface Standing { x: number; y: number; z: number; h: number; r: number; half: number }
const FOOT: [RegExp, number, number][] = [[/cabinet/i, 0.5, 0.3], [/bin|recycle|hydrant|postBox|fountain/i, 0.4, 0], [/bollard|Post|Pole|taxi|mirror/i, 0.2, 0], [/bike/i, 0.4, 0.8]];
const ELSEWHERE = /shelter|totem|chevron|lantern|heritage|planter|pots|bench|roadwork/i;
let index: { src: unknown; grid: Grid<Standing> } | null = null;
export function standingIn(city: City, r: Rect): Standing[] {
  const src = city.cache.get('furniture.plan');
  if (!src) return [];
  if (index?.src !== src) {
    const grid = new Grid<Standing>(64);
    for (const it of standing(city)) grid.insert({ minX: it.x, maxX: it.x, minZ: it.z, maxZ: it.z }, it);
    index = { src, grid };
  }
  return index.grid.query(r);
}

/**
 * Street objects the furniture layer has planned, read loosely from its cache so that
 * contact dirt follows them without depending on that layer's code.
 */
function standing(city: City): Standing[] {
  const plan = city.cache.get('furniture.plan') as { items?: { k?: string; x: number; y: number; z: number; h?: number; fixed?: boolean }[] } | undefined;
  if (!Array.isArray(plan?.items)) return [];
  const out: Standing[] = [];
  for (const it of plan.items) {
    if (it.fixed || typeof it.k !== 'string' || ELSEWHERE.test(it.k)) continue;
    const hit = FOOT.find(([re]) => re.test(it.k!));
    out.push({ x: it.x, y: it.y, z: it.z, h: it.h ?? 0, r: hit ? hit[1] : 0.3, half: hit ? hit[2] : 0 });
  }
  return out;
}

const fields = new WeakMap<object, RaceField>();
export function raceField(clear: Clearance): RaceField | null {
  const ribbons = raceOf(clear);
  if (!ribbons.length) return null;
  let f = fields.get(ribbons);
  if (!f) fields.set(ribbons, (f = new RaceField(ribbons)));
  return f;
}
const reaches = new WeakMap<Clearance, ((x: number, z: number) => boolean) | null>();
/** Whether (x, z) lies within about 50 m of the race route, or null outside a race. */
export function nearRace(clear: Clearance): ((x: number, z: number) => boolean) | null {
  const hit = reaches.get(clear);
  if (hit !== undefined) return hit;
  const C = 16, reach = 45, cells = new Set<number>(), key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
  const mark = (x0: number, z0: number, x1: number, z1: number, r: number) => {
    if (x1 - x0 > 400 || z1 - z0 > 400) return;
    for (let i = Math.floor((x0 - r) / C); i <= Math.floor((x1 + r) / C); i++) for (let j = Math.floor((z0 - r) / C); j <= Math.floor((z1 + r) / C); j++) cells.add(key(i, j));
  };
  const f = raceField(clear);
  if (f) for (let c = 0; c < f.cells.length; c += 3) { const b = f.cells[c].b; mark(b.minX, b.minZ, b.maxX, b.maxZ, reach); }
  for (const z of clear.zones) {
    if (z.source !== 'track') continue;
    if (z.ring) { const b = bbox(z.ring); mark(b.minX, b.minZ, b.maxX, b.maxZ, reach); }
    else if (z.path) for (let i = 0; i + 3 < z.path.length; i += 2) {
      const p = z.path, n = Math.max(1, Math.ceil(Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) / 16));
      for (let k = 0; k <= n; k++) { const x = p[i] + ((p[i + 2] - p[i]) * k) / n, w = p[i + 1] + ((p[i + 3] - p[i + 1]) * k) / n; mark(x, w, x, w, reach + (z.halfWidth ?? 0)); }
    }
  }
  const out = cells.size ? (x: number, z: number) => cells.has(key(Math.floor(x / C), Math.floor(z / C))) : null;
  reaches.set(clear, out);
  return out;
}
/**
 * Where the race replaces the city road near `box`, or null. Without ribbon data, trackside's
 * surface masks stand in for it.
 */
export function resurfaced(clear: Clearance, box: Rect): ((x: number, y: number, z: number) => boolean) | null {
  const field = raceField(clear);
  if (field) {
    return field.touches(box) ? (x, y, z) => field.heightAt(x, z, y, 3) !== null : null;
  }
  if (clear.empty) return null;
  const masks = clear.zonesIn(box, 'edges').filter((z) => isSurfaceMask(z.id.split('#')[0]));
  if (!masks.length) return null;
  const m = new Clearance({ zones: masks });
  return (x, y, z) => m.blocked('edges', x, z, 1, y - 0.5, y + 0.5);
}
