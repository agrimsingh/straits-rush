import type { Vec3 } from '../../../../core/math';
import { landmarkIndex, type InteriorVolume } from '../../../landmarks/_kit/api';

/** Local frame: the landmark's x/z, with y = 0 at the floor of its interior volume. Kept light for def.ts. */
export const VENUE_ID = 'flower-dome';
export const LANDMARK_ID = 'flower-dome-cloud-forest';

const meta = landmarkIndex.get(LANDMARK_ID);
export const VOLUME: InteriorVolume | undefined = meta?.interiors.find((i) => i.id === VENUE_ID);
const O = meta?.origin ?? [1360, 4, -130];
export const OX = O[0], OZ = O[2];
/** Height of the volume floor above the landmark origin. */
export const LIFT = VOLUME ? VOLUME.floorY - O[1] : 0.2;
export const TOP = VOLUME ? VOLUME.topY - VOLUME.floorY : 32.8;

export const world = (x: number, y: number, z: number, base: number): Vec3 => ({ x: OX + x, y: base + y, z: OZ + z });
export const heading = (dx: number, dz: number) => Math.atan2(-dx, -dz);

/** Main doorway. (nx, nz) points out toward The Canopy. */
const door = meta?.anchors.find((a) => a.id === (VOLUME?.entrances?.[0] ?? 'flower-dome-entrance'));
const dl = Math.hypot(0.45, 0.89);
export const DOOR = {
  x: door ? door.pos[0] - OX : 4, z: door ? door.pos[2] - OZ : -4.5,
  nx: 0.45 / dl, nz: 0.89 / dl,
  /** Half width of the clear passage. */
  half: 3.1,
};
/** Point `o` metres outside the doorway and `t` metres across it. */
export const doorAt = (o: number, t = 0): [number, number] => [DOOR.x + DOOR.nx * o + DOOR.nz * t, DOOR.z + DOOR.nz * o - DOOR.nx * t];
export const doorO = (x: number, z: number) => (x - DOOR.x) * DOOR.nx + (z - DOOR.z) * DOOR.nz;
export const doorT = (x: number, z: number) => (x - DOOR.x) * DOOR.nz - (z - DOOR.z) * DOOR.nx;

/** Walking surface of the ground floor, just above the landmark's slab. */
export const F0 = 0.04;
export const ARRIVAL: [number, number] = [-9, -17.5];
