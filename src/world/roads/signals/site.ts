// Placement rules: finding free ground beside the carriageway.
import type { City } from '../kit/city';
import type { Clearance } from '../kit/clearance';
import { footwayAt, roadside, surfaceY, verge, type Spot } from '../kit/footway';
import { clamp, frameAt, Grid, inRing, offX, offZ, ringDist } from '../kit/geom';
import { KERB_HEIGHT, type RoadEdge, type RoadKind } from '../kit/types';

export const RANK: Record<RoadKind, number> = { service: 0, minor: 1, tertiary: 2, secondary: 3, primary: 4, trunk: 5, motorway: 6 };
export const lanesOf = (e: RoadEdge, dir: 1 | -1) => (dir === 1 ? e.fwd : e.bwd);

export interface Hull { ring: number[]; y: number; id: number }

function convexHull(p: [number, number][]): number[] {
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: [number, number][]) => {
    const h: [number, number][] = [];
    for (const q of list) { while (h.length >= 2 && cr(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); }
    h.pop(); return h;
  };
  return [...half(p), ...half([...p].reverse())].flat();
}

interface Index { hulls: Grid<Hull>; things: Grid<{ x: number; z: number; r: number }>; hasLand: boolean }

const THING_R: Record<string, number> = { lamp: 0.45, cabinet: 0.9, bollard: 0.4, hydrant: 0.6, bin: 0.5, bench: 1.1, lift: 2.5, tree: 0.8, busStop: 1.2, mirror: 0.5, postBox: 0.6, bikeParking: 1.2 };

function index(city: City): Index {
  return city.memo('signals:index', () => {
    const hulls = new Grid<Hull>(64), things = new Grid<{ x: number; z: number; r: number }>(16);
    for (const j of city.data.junctions) {
      const pts: [number, number][] = [];
      for (const a of j.arms) {
        const e = city.edge(a.edge), f = frameAt(e.pts, e.cum, a.s), h = e.width / 2;
        pts.push([offX(f, h), offZ(f, h)], [offX(f, -h), offZ(f, -h)]);
      }
      const ring = j.outline?.length ? j.outline : convexHull(pts);
      if (ring.length < 6) continue;
      const xs = ring.filter((_, i) => !(i & 1)), zs = ring.filter((_, i) => i & 1);
      hulls.insert({ minX: Math.min(...xs) - 2, maxX: Math.max(...xs) + 2, minZ: Math.min(...zs) - 2, maxZ: Math.max(...zs) + 2 }, { ring, y: j.y, id: j.id });
    }
    for (const f of city.data.features) {
      const r = THING_R[f.kind];
      if (r && !f.pts) things.insert({ minX: f.x - r - 1, maxX: f.x + r + 1, minZ: f.z - r - 1, maxZ: f.z + r + 1 }, { x: f.x, z: f.z, r });
    }
    return { hulls, things, hasLand: city.data.land.length > 0 };
  });
}

/** True when (x, z) is on a carriageway or junction at about height y. */
export function onRoad(city: City, x: number, z: number, y: number, margin = 0.3): boolean {
  const g = footwayAt(city, x, z);
  if (g && Math.abs(g.y - y) < 1.5) {
    // the generated surface is authoritative at grade
    if (g.kind === 'road') return true;
    const d = Math.min(margin, 0.5);
    return d > 0 && [[d, 0], [-d, 0], [0, d], [0, -d]].some(([a, b]) => footwayAt(city, x + a, z + b)?.kind === 'road');
  }
  for (const h of city.nearEdges(x, z, 22 + margin)) {
    if (Math.abs(h.y - y) > 3.5) continue;
    if (h.dist < h.edge.width / 2 + margin) return true;
  }
  for (const q of index(city).hulls.cell(x, z)) {
    if (Math.abs(q.y - y) > 3.5) continue;
    if (inRing(q.ring, x, z) || (margin > 0 && ringDist(q.ring, x, z) < margin)) return true;
  }
  return false;
}

export function crowded(city: City, x: number, z: number, r: number): boolean {
  for (const t of index(city).things.cell(x, z)) if (Math.hypot(t.x - x, t.z - z) < t.r + r) return true;
  return false;
}

/** Lowest obstruction above (x, z): underside of a deck crossing over height y, or Infinity. */
export function headroom(city: City, x: number, z: number, y: number, margin = 2): number {
  let top = Infinity;
  const depth = city.data.meta?.deckDepth ?? 1.2;
  for (const h of city.nearEdges(x, z, 24)) if (h.y > y + 3.5 && h.dist < h.edge.width / 2 + margin) top = Math.min(top, h.y - depth - y);
  for (const w of city.walksIn({ minX: x, minZ: z, maxX: x, maxZ: z }, 4)) {
    if (w.grade !== 'elevated') continue;
    const p = w.pts;
    for (let i = 0; i + 5 < p.length; i += 3) {
      const ex = p[i + 3] - p[i], ez = p[i + 5] - p[i + 2], t = clamp(((x - p[i]) * ex + (z - p[i + 2]) * ez) / (ex * ex + ez * ez || 1), 0, 1);
      const wy = p[i + 1] + (p[i + 4] - p[i + 1]) * t;
      if (wy > y + 3 && Math.hypot(x - p[i] - ex * t, z - p[i + 2] - ez * t) < w.width / 2 + margin) top = Math.min(top, wy - 1 - y);
    }
  }
  return top;
}

export const isCovered = (e: RoadEdge) => e.grade === 'tunnel' || e.inBuilding;

/** Is this edge's roadside carried on a deck or in a cutting rather than on terrain? */
function carried(city: City, e: RoadEdge, x: number, y: number, z: number) {
  return e.grade === 'elevated' || e.grade === 'trench' || (e.grade === 'ramp' && Math.abs(y - city.ground(x, z)) > 1);
}

export interface Site extends Spot { s: number; side: 1 | -1; out: number }

/** A spot `out` metres beyond the kerb, or null when nothing can stand there. */
export function kerbSite(city: City, e: RoadEdge, s: number, side: 1 | -1, out: number, r = 0.2, ignoreBuildings = false): Site | null {
  const v = verge(city, e, s, side), f = frameAt(e.pts, e.cum, s);
  const depth = v.outer - v.kerb;
  if (depth > 0.5 && out > depth - r - 0.15 && depth < 6) {
    // A bounded strip (median or narrow footway) keeps small posts inside it.
    const probe = roadside(city, e, s, side, depth + 0.6);
    if (carried(city, e, probe.x, f.y, probe.z) || onRoad(city, probe.x, probe.z, f.y, 0.2) || city.buildingAt(probe.x, probe.z)) {
      if (depth < r * 2 + 0.3) return null;
      out = depth - r - 0.15;
    }
  }
  const p = roadside(city, e, s, side, out);
  if (carried(city, e, p.x, f.y, p.z)) {
    if (out > depth - 0.25) return null;
    return onRoad(city, p.x, p.z, f.y, r * 0.6) ? null : { ...p, s, side, out };
  }
  const ix = index(city);
  if (ix.hasLand && out > depth && !city.isLand(p.x, p.z)) return null;
  if (!ignoreBuildings && city.buildingAt(p.x, p.z)) return null;
  if (onRoad(city, p.x, p.z, f.y, Math.max(0.3, r))) return null;
  const g = footwayAt(city, p.x, p.z);
  if (g && Math.abs(g.y - f.y) < 2) return { x: p.x, y: g.y, z: p.z, s, side, out };
  let y = out < depth - 0.05 ? v.top : surfaceY(city, p.x, p.z);
  if (out > depth - 0.6 && out > 0.7) { const sy = surfaceY(city, p.x, p.z); if (Math.abs(sy - y) < 0.6) y = sy; }
  // medians inferred from twins are kerbed even when the verge says nothing
  if (depth <= 0 && side === -1 && e.twin >= 0 && e.median > 0.8 && e.grade === 'ground') y = Math.max(y, f.y + KERB_HEIGHT);
  if (Math.abs(y - f.y) > 2.5) return null;
  return { x: p.x, y, z: p.z, s, side, out };
}

/** Mount on the edge of a deck, ramp or cutting when there is no footway. */
function deckSite(city: City, e: RoadEdge, s: number, side: 1 | -1, out: number): Site | null {
  const v = verge(city, e, s, side), f = frameAt(e.pts, e.cum, s), l = side * (v.kerb + out);
  const x = offX(f, l), z = offZ(f, l);
  if (e.grade === 'ground' || onRoad(city, x, z, f.y, 0.25)) return null;
  return { x, y: Math.max(v.top, f.y + KERB_HEIGHT), z, s, side, out };
}

/** Spot for heavy roadside structure, accepting deck edges. */
export function pierSite(city: City, e: RoadEdge, s: number, side: 1 | -1, out = 1.1, r = 0.4): Site | null {
  const v = verge(city, e, s, side), depth = v.outer - v.kerb;
  for (const o of depth > 0.9 && depth < 3 ? [depth / 2, out, 0.6] : [out, out + 1, 0.7, out + 2.5]) {
    const p = kerbSite(city, e, s, side, o, r);
    if (p) return p;
  }
  return deckSite(city, e, s, side, 0.6);
}

/** For surveyed structures: cross a parallel carriageway and stand on its far side. */
export function spanSite(city: City, e: RoadEdge, s: number, side: 1 | -1): Site | null {
  const p = pierSite(city, e, s, side);
  if (p) return p;
  const f = frameAt(e.pts, e.cum, s);
  const v = verge(city, e, s, side);
  for (let o = 0.5; o < 30; o += 0.5) {
    const l = side * (e.width / 2 + o), x = offX(f, l), z = offZ(f, l);
    if (onRoad(city, x, z, f.y, 0.4)) continue;
    if (e.grade === 'ground') {
      const g = footwayAt(city, x, z);
      if (!g && city.buildingAt(x, z)) continue;
      if (!g && city.data.land.length && !city.isLand(x, z)) return null;
      return { x, y: g ? g.y : city.ground(x, z), z, s, side, out: o };
    }
    return { x, y: Math.max(v.top, f.y), z, s, side, out: o };
  }
  return null;
}

/** Search around s along the kerb for a usable spot. `shifts` are tried in order. */
export function findSite(city: City, e: RoadEdge, s: number, side: 1 | -1, shifts: number[], out = 0.7, r = 0.2, ok?: (p: Site) => boolean, loose = false): Site | null {
  let fallback: Site | null = null;
  const [s0, s1] = city.strip(e);
  for (const d of shifts) {
    const q = s + d;
    if (q < Math.max(0, s0 - 0.01) || q > Math.min(e.length, s1 + 0.01)) continue;
    for (const o of [out, out + 0.5]) {
      const p = kerbSite(city, e, q, side, o, r);
      if (!p || (ok && !ok(p))) continue;
      if (!crowded(city, p.x, p.z, r)) return p;
      fallback ??= p;
      break;
    }
  }
  if (fallback || !loose) return fallback;
  // Overlapping data: accept a spot just at the kerb inside a footprint that also covers the road.
  for (const d of shifts) {
    const q = clamp(s + d, 0, e.length), p = kerbSite(city, e, q, side, 0.5, 0.1, true);
    if (p && (!ok || ok(p))) return p;
  }
  return e.grade !== 'ground' && s >= s0 && s <= s1 ? deckSite(city, e, s, side, 0.5) : null;
}

export function blockedAt(clear: Clearance, p: Spot, h: number, r = 0.4): boolean {
  return !clear.empty && (clear.blocked('props', p.x, p.z, r, p.y, p.y + h) || clear.blocked('cut', p.x, p.z, r, p.y, p.y + h));
}

/** Whether an overhead member between a and b spanning [y0, y1] intrudes into a cleared zone. */
export function spanBlocked(clear: Clearance, ax: number, az: number, bx: number, bz: number, y0: number, y1: number): boolean {
  if (clear.empty) return false;
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2));
  for (let i = 0; i <= n; i++) {
    const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n;
    if (clear.blocked('props', x, z, 0.5, y0, y1)) return true;
  }
  return false;
}

/** Raise an overhead member just above a track's headroom, if that is close. Returns the extra lift or null. */
export function liftOver(clear: Clearance, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, max = 2.6): number | null {
  for (let d = 0; d <= max; d += 0.2) if (!spanBlocked(clear, ax, az, bx, bz, y0 + d, y1 + d)) return d;
  return null;
}

/** True if the raised kerb here was flattened by a clearance zone. */
export function seatY(city: City, clear: Clearance, p: Spot): number {
  if (clear.empty || !clear.blocked('edges', p.x, p.z, 0, p.y - 0.2, p.y + 0.2)) return p.y;
  const h = city.roadAt(p.x, p.z, 6, p.y);
  return h && p.y > h.y && p.y - h.y < 0.4 ? h.y : p.y;
}

export const replaced = (clear: Clearance, e: RoadEdge) => !clear.empty && e.geo.some((g) => clear.isReplaced(g));
