import { currentGeoData, sharedGeoData } from '../../world/data';
import { rasterize, surfaceFromTris } from './field';
import type { FieldParams, FieldSurface, Rect } from './field';
import { PROFILES, waterKindFromGeo } from './profiles';

type Ring = readonly (readonly number[])[];
export interface MapWater { kind: string; name?: string | null; footprint: Ring; holes?: readonly Ring[]; triangles?: ArrayLike<number> }

/** Mapped water under the city-wide plane: kinds, shorelines and a coarse occupancy grid. */
export interface CityWater { level: number; coverage: Rect; surfaces: FieldSurface[]; cells: { x: number; z: number }[]; cell: number }

export function params(kind: keyof typeof PROFILES, flow: readonly [number, number] = [0, 0]): FieldParams {
  const p = PROFILES[kind] ?? PROFILES.bay;
  return { scatter: p.scatter, roughness: p.roughness, clarity: p.clarity, shoreFoam: p.shoreFoam, flow };
}

/** Local current along the principal axis of nearby banks, heading toward `sink`. */
function bankFlow(ring: Ring, sink: [number, number], speed: number): (x: number, z: number) => [number, number] {
  const segs: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    const dx = b[0]! - a[0]!, dz = b[1]! - a[1]!, l = Math.hypot(dx, dz);
    if (l < 1e-3) continue;
    for (let t = 0; t < l; t += 20) segs.push(a[0]! + (dx * t) / l, a[1]! + (dz * t) / l, dx / l, dz / l);
  }
  return (x, z) => {
    let xx = 0, xz = 0, zz = 0;
    for (let i = 0; i < segs.length; i += 4) {
      const d2 = (segs[i]! - x) ** 2 + (segs[i + 1]! - z) ** 2;
      if (d2 > 160 * 160) continue;
      const w = 1 / (400 + d2), ux = segs[i + 2]!, uz = segs[i + 3]!;
      xx += w * ux * ux; xz += w * ux * uz; zz += w * uz * uz;
    }
    if (xx + zz === 0) return [0, 0];
    const a = 0.5 * Math.atan2(2 * xz, xx - zz);
    let fx = Math.cos(a), fz = Math.sin(a);
    if (fx * (sink[0] - x) + fz * (sink[1] - z) < 0) { fx = -fx; fz = -fz; }
    return [fx * speed, fz * speed];
  };
}

export function cityWaterFrom(items: readonly MapWater[], coverage: Rect, level: number): CityWater | null {
  const surfaces: FieldSurface[] = [];
  const usable = items.filter((w) => w.triangles?.length && w.kind !== 'swimming_pool' && w.kind !== 'fountain');
  const rivers: [FieldSurface, Ring, number][] = [];
  let sink: [number, number] = [300, -200], best = 0;
  for (const w of usable) {
    const name = (w.name ?? '').toLowerCase();
    const kind = waterKindFromGeo(w.kind === 'water' && name.includes('canal') ? 'canal' : w.kind);
    const verts = [...w.footprint, ...(w.holes ?? []).flat()];
    const ix = w.triangles!;
    const tris = new Float32Array(ix.length * 2);
    for (let i = 0; i < ix.length; i++) { const v = verts[ix[i]!]!; tris[i * 2] = v[0]!; tris[i * 2 + 1] = v[1]!; }
    const s = surfaceFromTris(tris, params(kind));
    const size = (s.maxX - s.minX) * (s.maxZ - s.minZ);
    if (kind === 'bay' && size > best) { best = size; sink = [(s.minX + s.maxX) / 2, (s.minZ + s.maxZ) / 2]; }
    if (kind === 'river' || kind === 'canal') rivers.push([s, w.footprint, PROFILES[kind].flowSpeed]);
    surfaces.push(s);
  }
  if (!surfaces.length) return null;
  for (const [s, ring, sp] of rivers) s.flowAt = bankFlow(ring, sink, sp);
  const cell = 64;
  const cols = Math.ceil((coverage.maxX - coverage.minX) / cell), rows = Math.ceil((coverage.maxZ - coverage.minZ) / cell);
  const ids = new Uint16Array(cols * rows);
  for (const s of surfaces) rasterize(s.tris, 1, ids, cols, coverage.minX, coverage.minZ, cell, rows);
  const cells: CityWater['cells'] = [];
  for (let i = 0; i < ids.length; i++) if (ids[i]) cells.push({ x: coverage.minX + ((i % cols) + 0.5) * cell, z: coverage.minZ + (Math.floor(i / cols) + 0.5) * cell });
  return { level, coverage, surfaces, cells, cell };
}

export async function loadCityWater(): Promise<CityWater | null> {
  try {
    const geo = currentGeoData() ?? (await sharedGeoData());
    if (!geo) return null;
    const o = await geo.loadOverview();
    return cityWaterFrom(o.water, geo.coverage, geo.waterY);
  } catch {
    return null;
  }
}
