// Where roadside objects stand. Implemented by surface/footway.ts once available, with simple fallbacks.
//

import { footwayImpl } from '../surface/footway';
import type { City } from './city';
import { forecourtRise } from './fullerton';
import { frameAt, offX, offZ } from './geom';
import { KERB_HEIGHT, type Flat2, type Rect, type RoadEdge } from './types';

export interface Spot { x: number; y: number; z: number }
/** Extent of the paving beside an edge at s, as distances outward from the centreline. width 0 = none. */
export interface Verge { kerb: number; outer: number; top: number }

export function verge(city: City, e: RoadEdge, s: number, side: 1 | -1): Verge {
  if (footwayImpl.verge) return footwayImpl.verge(city, e, s, side);
  const w = side === 1 ? e.walkL : e.walkR, f = frameAt(e.pts, e.cum, s);
  return { kerb: e.width / 2, outer: e.width / 2 + w, top: f.y + (w ? KERB_HEIGHT : 0) };
}

/** Point `out` metres beyond the kerb on the left (+1) or right (-1) of travel a->b. */
export function roadside(city: City, e: RoadEdge, s: number, side: 1 | -1, out = 0.6): Spot {
  const v = verge(city, e, s, side), f = frameAt(e.pts, e.cum, s), l = side * (v.kerb + out);
  return { x: offX(f, l), y: v.top, z: offZ(f, l) };
}

/** Height of the visible walking/driving surface at (x, z) near at-grade level. */
export function surfaceY(city: City, x: number, z: number): number {
  const rise = forecourtRise(city.data, x, z);
  if (rise) return Math.max(city.ground(x, z) + rise, footwayImpl.surfaceY?.(city, x, z) ?? -Infinity);
  if (footwayImpl.surfaceY) return footwayImpl.surfaceY(city, x, z);
  const h = city.roadAt(x, z, 3, undefined, (e) => e.grade === 'ground' || e.grade === 'ramp');
  if (!h) return city.ground(x, z);
  const d = h.dist - h.edge.width / 2;
  if (d <= 0) return h.y;
  return d < (h.lat > 0 ? h.edge.walkL : h.edge.walkR) ? h.y + KERB_HEIGHT : city.ground(x, z);
}

/** Absolute s along the edge of the stop line for traffic entering the junction at end b (or a). */
export function stopLineS(city: City, e: RoadEdge, enteringAtB: boolean): number {
  if (footwayImpl.stopLineS) return footwayImpl.stopLineS(city, e, enteringAtB);
  const near = (city.crossingsByEdge.get(e.id) ?? []).map((c) => c.at.s + (enteringAtB ? -1 : 1) * (c.width / 2 + 1.5)).filter((s) => (enteringAtB ? e.length - s : s) < 45);
  if (near.length) return enteringAtB ? Math.max(0, Math.min(...near)) : Math.min(e.length, Math.max(...near));
  return enteringAtB ? Math.max(0, e.length - e.trimB - 1) : Math.min(e.length, e.trimA + 1);
}

/** Planted beds (grass verges and medians) generated beside carriageways in a rect. */
export function plantingStrips(city: City, rect: Rect) { return footwayImpl.strips?.(city, rect) ?? []; }
/** Height of the generated carriageway at (x, z) on the level near y (decks and tunnels included), or null off it. */
export function asphaltAt(city: City, x: number, z: number, y: number): number | null {
  if (footwayImpl.asphalt) return footwayImpl.asphalt(city, x, z, y);
  return city.roadAt(x, z, 0, y)?.y ?? null;
}
/** Baked raster class of the generated ground at (x, z); -1 when unavailable. */
export function footClassAt(city: City, x: number, z: number) { return footwayImpl.cls?.(city, x, z) ?? -1; }
/** Kind and height of the generated ground-level surface at (x, z), or null. */
export function footwayAt(city: City, x: number, z: number) { return footwayImpl.at?.(city, x, z) ?? null; }
/** Outlines of the generated ground-level surface touching `rect`. */
export function footwayOutlines(city: City, rect: Rect): Flat2[] { return footwayImpl.outlines?.(city, rect) ?? []; }
/** Convex pieces of the generated ground-level surface touching `rect`, topmost first, as x, z, y triples. */
export function footwayPieces(city: City, rect: Rect): { kind: string; pts: number[] }[] { return footwayImpl.pieces?.(city, rect) ?? []; }
