import type { Vec3 } from '../../../../core/math';
import { landmarkIndex, type Anchor, type InteriorVolume } from '../../../landmarks/_kit/api';

/**
 * Local frame shared with the National Gallery landmark. +Z faces the Padang, +X runs toward
 * Coleman Street, y = 0 is street level. Kept small because def.ts loads it eagerly.
 */
export const VENUE_ID = 'national-gallery';
export const LANDMARK_ID = 'national-gallery';
export const INTERIOR_ID = 'main';

const meta = landmarkIndex.get(LANDMARK_ID);
export const VOLUME: InteriorVolume | undefined = meta?.interiors.find((i) => i.id === INTERIOR_ID);
/** True when the landmark shell with open atrium doorways surrounds this interior. */
export const LIVE = !!VOLUME;
const O = meta?.origin ?? [-164, 4, -805];
export const OX = O[0], OZ = O[2];
export const HEADING = meta?.rotationY ?? 1.0524;
const C = Math.cos(HEADING), S = Math.sin(HEADING);
/** Where the landmark's atrium floor sits in this frame, just under F0. */
export const SILL = 0.08;
export const baseFrom = (ground: (x: number, z: number) => number) => (VOLUME ? VOLUME.floorY - SILL : meta ? O[1] : ground(wx(-16.25, 0), wz(-16.25, 0)));

export const wx = (x: number, z: number) => OX + x * C + z * S;
export const wz = (x: number, z: number) => OZ - x * S + z * C;
export const lx = (x: number, z: number) => (x - OX) * C - (z - OZ) * S;
export const lz = (x: number, z: number) => (x - OX) * S + (z - OZ) * C;
export const world = (x: number, y: number, z: number, base: number): Vec3 => ({ x: wx(x, z), y: base + y, z: wz(x, z) });
/** World heading of a local direction. */
export const heading = (dx: number, dz: number) => HEADING + Math.atan2(-dx, -dz);

export const anchor = (id: string): Anchor | undefined => (VOLUME?.entrances?.includes(id) ? meta?.anchors.find((a) => a.id === id) : undefined);

/** Walking levels. */
export const FB = -5.9, F0 = 0.1, F1 = 9.4, F2 = 14.6;
export const ARRIVAL = { x: -16.5, z: 19.6, dx: 0, dz: -1 };
/** Footprint under which the street ground is opened for the sunken concourse and spine hall. */
export const DIG = [-21, 24, -27, 18.5];
