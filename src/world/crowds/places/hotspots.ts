/** Authored gathering places across the wider city. An entry replaces the one with the same id in sim/hotspots.ts. */
import type { Hotspot } from '../sim/hotspots';
import type { R2 } from '../sim/geom';

export const CITY_HOTSPOTS: Hotspot[] = [];
export const CITY_ANCHOR_FIXES: { landmark: string; id: string; keepOut: R2; ring: R2 }[] = [];
export const CITY_OBSTACLES: { landmark: string; rings: R2[]; inward: readonly [number, number] }[] = [];
