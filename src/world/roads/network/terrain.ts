import { sampleHeight } from '../kit/geom';
import { DEFAULT_GROUND_Y, type Heightfield, type Rect } from '../kit/types';

/** Flat street-level grid used only until the shared geo terrain is published. */
export function flatTerrain(c: Rect): Heightfield {
  const step = 16, nx = Math.ceil((c.maxX - c.minX) / step) + 1, nz = Math.ceil((c.maxZ - c.minZ) / step) + 1;
  return { x0: c.minX, z0: c.minZ, step, nx, nz, heights: new Float32Array(nx * nz).fill(DEFAULT_GROUND_Y) };
}
export const sampler = (h: Heightfield) => (x: number, z: number) => sampleHeight(h, x, z);
