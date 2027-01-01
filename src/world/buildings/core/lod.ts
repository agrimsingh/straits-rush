// Shared LOD policy for the runtime and the preview's `gameLod` mode.
import type { BuildingIndex } from './index-impl';
import type { Lod } from './types';

/** LOD0 and reference LOD1 distances at scale 1, measured to the nearest edge of a 256 m tile. */
export const LOD_NEAR = 140, LOD_MID = 480;
/** `distanceScale` of the medium quality tier. */
export const MEDIUM_SCALE = 0.85;

/** Size classes: [minimum apparent size in metres, multiplier on the reference LOD1 distance]. */
const TIERS: readonly (readonly [number, number])[] = [[0, 0.6], [28, 0.9], [75, 1.8], [140, 3]];
export const TIER_COUNT = TIERS.length;
/** Tiers from here up outlive their tile's own mesh and stream in shared regions. */
export const SKYLINE_TIER = 2;

/** Apparent size: height dominates, broad masses count for a little more. */
export const apparentSize = (h: number, footprint: number) => h + Math.min(25, Math.sqrt(Math.max(0, footprint)) * 0.2) * Math.min(1, h / 20);

export function tierOf(index: BuildingIndex, id: string): number {
  const s = index.entries.get(id)!.src, o = index.overrides.get(id);
  let h = o?.h ?? s.h + (o?.addH ?? 0);
  if (o?.parts) for (const k in o.parts) h = Math.max(h, o.parts[k].h ?? 0);
  if (o?.mass) for (const m of o.mass) h = Math.max(h, m.y1 ?? 0);
  const a = apparentSize(h, s.area);
  let t = 0; while (t + 1 < TIERS.length && a >= TIERS[t + 1][0]) t++;
  return t;
}

/** Distance out to which a tier keeps LOD1. */
export const midReach = (tier: number, mid = LOD_MID) => mid * TIERS[tier][1];
/** Hysteresis grows with reach so traffic near a boundary doesn't flip back and forth. */
export const hysteresis = (reach: number) => 25 + reach * 0.05;
export const rangeKey = (tile: string, tier: number) => (tier ? `${tile}:${tier}` : tile);

/** Distance from a focus to a tile of the given size. */
export function tileDist(x: number, y: number, z: number, tx: number, tz: number, size = 256) {
  const dx = Math.max(tx - x, 0, x - tx - size), dz = Math.max(tz - z, 0, z - tz - size);
  return Math.hypot(dx, dz) + Math.max(0, y - 250) * 0.8;
}

export function lodAt(d: number, tier: number, near = LOD_NEAR, mid = LOD_MID): Lod {
  return d < near ? 0 : d < midReach(tier, mid) ? 1 : 2;
}

export function buildingLod(index: BuildingIndex, id: string, x: number, y: number, z: number): Lod {
  const [tx, tz] = index.entries.get(id)!.src.tile.split('_').map(Number);
  return lodAt(tileDist(x, y, z, tx * 256, tz * 256), tierOf(index, id), LOD_NEAR * MEDIUM_SCALE, LOD_MID * MEDIUM_SCALE);
}
