// Shared world frame. Never change these constants.
export const LAT0 = 1.283;
export const LON0 = 103.853;
export const M_PER_DEG_LON = 111296.0;
export const M_PER_DEG_LAT = 110575.0;
export const TILE_SIZE = 256;
export const toX = (lon: number) => (lon - LON0) * M_PER_DEG_LON;
export const toZ = (lat: number) => -(lat - LAT0) * M_PER_DEG_LAT;
export const toLon = (x: number) => LON0 + x / M_PER_DEG_LON;
export const toLat = (z: number) => LAT0 - z / M_PER_DEG_LAT;
export const tileOf = (x: number, z: number): [number, number] => [Math.floor(x / TILE_SIZE), Math.floor(z / TILE_SIZE)];

// ---- Additive helpers (the constants above never change) ----
/** Default bay/river water surface height in metres. */
export const DEFAULT_WATER_Y = 1.0;
export interface Rect2 { minX: number; minZ: number; maxX: number; maxZ: number }
export const PLAY_AREA: Rect2 = { minX: -2200, minZ: -1600, maxX: 2000, maxZ: 2200 };
export const SLICE_AREA: Rect2 = { minX: -700, minZ: -1500, maxX: 1600, maxZ: 1100 };

export type TileId = string;
export const tileId = (tx: number, tz: number): TileId => `${tx}_${tz}`;
export const parseTileId = (id: TileId): [number, number] => {
  const [tx, tz] = id.split('_').map(Number);
  return [tx, tz];
};
export const tileBounds = (tx: number, tz: number, size = TILE_SIZE): Rect2 => ({
  minX: tx * size, minZ: tz * size, maxX: (tx + 1) * size, maxZ: (tz + 1) * size,
});
export const latLonToWorld = (lat: number, lon: number): [number, number] => [toX(lon), toZ(lat)];

/** Compass bearing (deg, clockwise from north) <-> heading (rad, CCW from north). */
export const bearingToHeading = (deg: number) => (-deg * Math.PI) / 180;
export const headingToBearing = (h: number) => ((((-h * 180) / Math.PI) % 360) + 360) % 360;

/** A 2D ring in world [x, z]. Not closed (first point is not repeated). */
export type Ring = ReadonlyArray<readonly [number, number]>;

export function pointInRing(x: number, z: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
export function ringBounds(ring: Ring): Rect2 {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const [x, z] of ring) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  return { minX, minZ, maxX, maxZ };
}
export const rectsOverlap = (a: Rect2, b: Rect2) => a.minX <= b.maxX && a.maxX >= b.minX && a.minZ <= b.maxZ && a.maxZ >= b.minZ;

/** Outermost extent the city may expand to. */
export const MAX_AREA: Rect2 = { minX: -6144, minZ: -4096, maxX: 6144, maxZ: 5120 };
export const unionRect = (a: Rect2, b: Rect2): Rect2 => ({ minX: Math.min(a.minX, b.minX), minZ: Math.min(a.minZ, b.minZ), maxX: Math.max(a.maxX, b.maxX), maxZ: Math.max(a.maxZ, b.maxZ) });
