import { footwayOutlines } from '../kit/footway';
import { bbox, rectsOverlap } from '../kit/geom';
import type { Planting, TileCtx } from '../kit/layer';
import { raceArea } from '../kit/race';
import type { Flat2, Rect } from '../kit/types';
import { addRing, corridorRings, decompose, gather, trapArea, type Edge, type Trap } from './clip';

export type Lawn = NonNullable<Planting['lawns']>[number];
type XZ = [number, number];

const extend = (side: XZ[], p: XZ) => {
  const n = side.length;
  if (n > 1) {
    const a = side[n - 2], b = side[n - 1], t = (b[1] - a[1]) / (p[1] - a[1]);
    if (Math.abs(a[0] + (p[0] - a[0]) * t - b[0]) < 0.01) { side[n - 1] = p; return; }
  }
  side.push(p);
};

/** Join stacked trapezoids into fewer outlines. */
export function lawnsFrom(traps: Trap[], y: number): Lawn[] {
  interface Chain { L: XZ[]; R: XZ[]; area: number }
  const out: Lawn[] = [], open = new Map<string, Chain>();
  const key = (z: number, l: number, r: number) => `${Math.round(z * 500)},${Math.round(l * 500)},${Math.round(r * 500)}`;
  const done = (c: Chain) => { if (c.area > 0.02) out.push({ polygon: [...c.L, ...c.R.reverse()], y }); };
  for (const t of [...traps].sort((a, b) => a.z0 - b.z0)) {
    if (t.z1 - t.z0 < 1e-4) continue;
    const k = key(t.z0, t.l0, t.r0);
    let c = open.get(k);
    if (c) open.delete(k); else c = { L: [[t.l0, t.z0]], R: [[t.r0, t.z0]], area: 0 };
    extend(c.L, [t.l1, t.z1]); extend(c.R, [t.r1, t.z1]);
    c.area += trapArea(t);
    const e = key(t.z1, t.l1, t.r1), o = open.get(e);
    if (o) done(o);
    open.set(e, c);
  }
  for (const c of open.values()) done(c);
  return out;
}

/** The part of a drawn lawn inside `b` left visible by roads, footways, the race surface and `covered`. */
export function visibleLawn(ctx: TileCtx, drawn: Edge[], b: Rect, height: (x: number, z: number) => number, covered: Flat2[]): Lawn[] {
  const r = { minX: Math.max(b.minX, ctx.rect.minX), maxX: Math.min(b.maxX, ctx.rect.maxX), minZ: Math.max(b.minZ, ctx.rect.minZ), maxZ: Math.min(b.maxZ, ctx.rect.maxZ) };
  if (r.minX >= r.maxX || r.minZ >= r.maxZ) return [];
  const y = height((r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2), ed = gather(drawn, r);
  const hide = (ring: Flat2) => { if (rectsOverlap(bbox(ring), r)) addRing(ed, ring, 1, 1); };
  footwayOutlines(ctx.city, r).forEach(hide);
  raceArea(ctx.clear)?.outlines(r, y).forEach(hide);
  covered.forEach(hide);
  // Registered lawns ignore vegetation clearances, so keep them off track corridors.
  if (!ctx.clear.empty) for (const z of ctx.clear.zonesIn(r, 'edges')) {
    if (z.source !== 'track' || (z.maxY !== undefined && y >= z.maxY) || (z.minY !== undefined && y <= z.minY)) continue;
    if (z.ring) hide(z.ring); else if (z.path) corridorRings(z.path, z.halfWidth ?? 0).forEach(hide);
  }
  return lawnsFrom(decompose(ed, r, [], true), y).map((l) => ({ ...l, y: height(l.polygon[0][0], l.polygon[0][1]) }));
}
