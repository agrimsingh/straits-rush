import type { Vec3 } from '../../../../core/math';
import { landmarkIndex, type InteriorVolume } from '../../../landmarks/_kit/api';

/**
 * Local frame of the galleria, kept small because def.ts loads it eagerly.
 * +Z runs from the promenade entrance toward Bayfront Avenue, +X toward the casino side.
 * y = 0 is the floor of the landmark's interior volume.
 */
export const VENUE_ID = 'the-shoppes';
export const LANDMARK_ID = 'marina-bay-sands';
export const HEADING = 0.5648;
const C = Math.cos(HEADING), S = Math.sin(HEADING);

const meta = landmarkIndex.get(LANDMARK_ID);
export const VOLUME: InteriorVolume | undefined = meta?.interiors.find((i) => i.id === VENUE_ID);
const O = meta?.origin ?? [700, 4, -80];
/** Frame origin relative to the landmark origin. */
export const OX = O[0] - 64.6, OZ = O[2] - 21;

export const wx = (x: number, z: number) => OX + x * C + z * S;
export const wz = (x: number, z: number) => OZ - x * S + z * C;
export const lx = (x: number, z: number) => (x - OX) * C - (z - OZ) * S;
export const lz = (x: number, z: number) => (x - OX) * S + (z - OZ) * C;
export const world = (x: number, y: number, z: number, base: number): Vec3 => ({ x: wx(x, z), y: base + y, z: wz(x, z) });
/** World heading of a local direction. */
export const heading = (dx: number, dz: number) => HEADING + Math.atan2(-dx, -dz);

/** Walking heights. The lower floor clears the landmark plinth (0.3). */
export const F0 = 0.36, F1 = 4.86, TOP = 12.95;
/** Arrival spot on the lower floor. */
export const ARRIVAL = { x: -3.2, z: 46 };
