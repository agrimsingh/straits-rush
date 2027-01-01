import type { Rect } from '../kit/types';

/** The hand-fitted Fullerton Road stretch. The scanned materials and decals cover the whole city. */
export const STRETCH: Rect | null = { minX: -130, maxX: 180, minZ: -480, maxZ: -160 };

export const inStretch = (x: number, z: number) => !!STRETCH && x >= STRETCH.minX && x < STRETCH.maxX && z >= STRETCH.minZ && z < STRETCH.maxZ;
