import type { Vec3 } from '../../../../core/math';

export const VENUE_ID = 'chinatown-complex';
export const BUILDING = 'w47298646';

/**
 * Fixed local frame on Sago Lane, near the south-east corner of the podium. The doorway moves within it (front.ts).
 * +z runs into the building, +x runs west along Sago Lane, y = 0 is the ground floor.
 */
export const SITE = { x: -1075.0643, y: 4.15, z: 137.2336, heading: 2.632574 };
const C = Math.cos(SITE.heading), S = Math.sin(SITE.heading);

export const wx = (x: number, z: number) => SITE.x + x * C + z * S;
export const wz = (x: number, z: number) => SITE.z - x * S + z * C;
export const lx = (x: number, z: number) => (x - SITE.x) * C - (z - SITE.z) * S;
export const lz = (x: number, z: number) => (x - SITE.x) * S + (z - SITE.z) * C;
export const world = (x: number, y: number, z: number, base = SITE.y): Vec3 => ({ x: wx(x, z), y: base + y, z: wz(x, z) });
/** World heading of a local direction. */
export const heading = (dx: number, dz: number) => SITE.heading + Math.atan2(-dx, -dz);
