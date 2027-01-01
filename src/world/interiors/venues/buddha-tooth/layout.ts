import { FRONT, LIVE, REAR, VOL } from './frame';

/** Inner faces of the outer walls. */
export const WX = 9.3, ZB = -19.4, ZF = 17.4;
export const CEIL = 8.1;
/** Gallery: soffit, fascia top (gallery floor), inner edge. */
export const SOFFIT = 3.85, GAL = 4.85, GX = 7.3, GZ0 = -15.6, GZ1 = 10.2;
/** Front wall of the tall hall; the vestibule lies beyond it under a lower ceiling. */
export const ZV = 11.8, VEST = 3.6, OPEN = 4.6;
/** Altar wall and the corridor behind it. */
export const ZA = -17.3, ZC = -17.6, CORR = 3.4;
/** Shrine block. */
export const SHRINE = 6.3, BACK = 4.75, BACK_Y0 = 1.5, BACK_Y1 = 7.0;
/** Stage. The front part is narrower to leave room for a stair on each side. */
export const DAIS = { x: 5.6, fx: 4.9, z: -12.6, step: -15.2, y: 1.15 };
export const SEAT = { y: 1.75, z: -16.0, s: 0.98 };
export const ATT = { x: 3.35, y: 1.9, z: -15.3, s: 0.95 };
export const PILLAR = { x: 5.3, z: -16.7, r: 0.5 };
export const ARCH = { x: 7.55, r: 0.95, h: 2.9 };
/** Wall cabinets: 25 columns a side in groups of 9, 9 and 7, the smallest nearest the entrance. */
export const CAB = 8.55, PITCH = 0.92;
export const COLS = [9, 9, 7];
export const BAYS: [number, number][] = [];
export const POSTS = [-15.6];
for (const n of COLS) { const z = POSTS[POSTS.length - 1] + 0.4; BAYS.push([z, z + n * PITCH]); POSTS.push(z + n * PITCH + 0.4); }
/** Coffer grid. */
export const COF = { x: 6.3, z0: -11.4, z1: 9.3, nx: 14, nz: 23 };
export const CANOPY = { x: 4.3, z0: -17.1, z1: -12.9, y: 7.7 };
/** Prayer rows. */
export const ROWS = { n: 7, z0: -6.6, step: 1.85, x0: 1.75, x1: 6.25, seats: 6 };
export const seatX = (s: number, k: number) => (s * (ROWS.x0 + ROWS.x1)) / 2 + ((k + 0.5) / ROWS.seats - 0.5) * (ROWS.x1 - ROWS.x0);
export const TABLE = { x: 1.5, z0: -11.9, z1: -10.7 };
/** Offering table in the central aisle. */
export const OFFER = { x: 0.7, z0: -7.2, z1: -5.6 };
/** Rear passage; the landmark asks for less than 3.2 m. */
export const DOWN = 1.8;
export const PASS = { x: 2.3, h: 3.1 };

export const rearEnd = REAR ? Math.min(REAR.z, ZB - 0.5) : ZB;
export const frontEnd = FRONT ? Math.max(FRONT.z, ZF) : ZF;

export function inside(x: number, z: number) {
  const ax = Math.abs(x);
  if (ax < VOL.x && z > VOL.z0 && z < VOL.z1) return true;
  if (!LIVE) return false;
  if (REAR && Math.abs(x - REAR.x) < VOL.link && z <= VOL.z0 && z > rearEnd) return true;
  if (FRONT && Math.abs(x - FRONT.x) < VOL.link && z >= VOL.z1 && z < frontEnd) return true;
  return false;
}
