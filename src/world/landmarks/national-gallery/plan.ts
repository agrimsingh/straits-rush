// Shared layout. Local +Z faces the Padang (bearing 119.7°), +X runs toward Coleman Street.
import { toWorld, type Vec2, type Vec3 } from '../_kit/meta';

export const ORIGIN: Vec3 = [-164, 4, -805];
export const ROT = 1.0524;
export const W = (x: number, y: number, z: number): Vec3 => {
  const [a, b, c] = toWorld({ origin: ORIGIN, rotationY: ROT }, [x, y, z]);
  const r = (v: number) => Math.round(v * 100) / 100;
  return [r(a), r(b), r(c)];
};
export const R = (x0: number, x1: number, z0: number, z1: number): Vec2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

export const FRONT = 28.6;
export const REAR = -33.2;
export const FLOOR = 0.18;

/** Former Supreme Court. */
export const SC = {
  x: -63.7, hw: 39.4, back: 8.6, domeZ: 18.4,
  base: 8.6, ionTop: 8.6 + 9.15, ionEnt: 20.3, colTop: 8.8 + 14.52, cornice: 26.6, ridge: 29.6,
  portico: 12.8, porticoZ: 33.0, porchZ: 36.4,
  wingTop: 20.6, // rear and side ranges
  // Skewed south range beside Parliament Place.
  s0: [-104.6, 8.6] as Vec2, s1: [-98.2, REAR] as Vec2,
  nInset: -29.2, nRear: -21.4,
  rotZ: -5.6, rotR: 6.4, rotY: 9.4,
};
export const SC_L = SC.x - SC.hw, SC_R = SC.x + SC.hw;
/** x of the skewed south wall at depth z. */
export const southX = (z: number) => SC.s0[0] + ((SC.s1[0] - SC.s0[0]) * (z - SC.s0[1])) / (SC.s1[1] - SC.s0[1]);

/** Former City Hall. */
export const CH = {
  x: 48.3, hw: 56.5, bay: 4.75, inner: 41.3,
  colZ: 26.4, wallZ: 22.6,
  base: 4.5, colTop: 4.5 + 12.65, soffit: 18.4, cornice: 19.6, parapet: 22.2, attic: 22.8, deck: 21.2,
};
export const CH_L = CH.x - CH.hw, CH_R = CH.x + CH.hw;
export const chCols = Array.from({ length: 18 }, (_, i) => CH.x + (i - 8.5) * CH.bay);
export const COLEMAN_DOOR = 13.2;

/** Metal and glass canopy. */
export const CAN = {
  hiX0: -92.5, hiX1: 1.5, hiZ0: -17.5, hiZ1: 8.4, glassZ0: -5.5, hiY: 27.6, hiDrop: 0.9,
  loY: 26.3, loX1: 99.5, frontZ0: 12.6, frontZ1: 25.2, rearZ0: -30.5,
  wellX0: 7, wellX1: 90,
  veilX0: SC_R + 0.15, veilX1: CH_L - 0.15, veilTop: 26.3, veilZ: 25.2, veilBot: 4.6, veilOut: 32.4,
  doorZ: 21.5,
};
export const ATRIUM = { x: (SC_R + CH_L) / 2, backZ: REAR + 3.5, doorW: 2.6, doorH: 3.2 };
export const hiY = (z: number) => CAN.hiY - (CAN.hiDrop * (CAN.hiZ1 - z)) / (CAN.hiZ1 - CAN.hiZ0);

/** Paved forecourt on St Andrew's Road. */
export const APRON: Vec2[] = [[SC_L - 4, FRONT - 1.6], [CH_R + 4.5, FRONT - 1.6], [CH_R + 4.5, 33], [CH_R + 1, 37.5], [CH_R - 5, 39.6], [-40, 41], [-84, 40.6], [SC_L - 1, 39.4], [SC_L - 4, 36]];
/** Planted beds [x0, x1, z0, z1, kerb height]. */
export const BEDS: readonly (readonly [number, number, number, number, number])[] = [
  [SC_L + 3, SC.x - 15.5, FRONT + 0.6, FRONT + 2.8, 0.25], [SC.x + 15.5, SC_R - 1, FRONT + 0.6, FRONT + 2.8, 0.25],
  [CH_L + 3, CH.x - 17, 30.6, 33.4, 0.5], [CH.x + 17, CH_R - 2, 30.6, 33.4, 0.5],
  [CH_R + 3.8, CH_R + 5.2, 18, 27, 0.2], [CH_R + 3.8, CH_R + 5.2, -30, -22.5, 0.2],
];
/** Freestanding letters on a plinth before the left City Hall bed, and the frosted sign wall. */
export const SIGN = { x0: CH_L + 6, x1: CH_L + 25, z: 33.75, wall: -5.2 };

/** Interior volume: atrium between the wings plus the two rotundas and the corridor joining them. */
const ax0 = SC_R + 0.5, ax1 = CH_L - 0.5, cx0 = SC.nInset + 0.5;
export const INTERIOR: Vec2[] = [
  [ax0, CAN.doorZ], [ax1, CAN.doorZ], [ax1, ATRIUM.backZ], [ax0, ATRIUM.backZ], [ax0, SC.nRear + 0.5], [cx0, SC.nRear + 0.5],
  [cx0, -9.5], [SC.x + 9, -9.5], [SC.x + 9, -14.5], [SC.x - 9, -14.5], [SC.x - 9, 3.2], [SC.x - 5, 3.2], [SC.x - 5, 10],
  [SC.x - 8.4, 10], [SC.x - 8.4, FRONT - 0.4], [SC.x + 8.4, FRONT - 0.4], [SC.x + 8.4, 10], [SC.x + 5, 10], [SC.x + 5, 3.2],
  [SC.x + 9, 3.2], [SC.x + 9, -2], [cx0, -2], [cx0, SC.back - 0.5], [ax0, SC.back - 0.5],
];

/** City Hall steps; depths run out from z0. */
export const STAIR = { hw: 7.2, cheek: 12.4, cheekOut: 4.4, mid: 2.2, out: 8.6, low: 9.4, z0: CH.colZ + 0.7 };
export const ZC = (CAN.hiZ0 + CAN.frontZ0) / 2 + 1;
/** Planter beds in the roof garden. */
export const BEDPOS = Array.from({ length: 10 }, (_, i) => [CAN.wellX0 + 8 + (i % 5) * 16.5, ZC + (i < 5 ? 11.8 : -10.8)] as const);

/** Clusters of palms in front of the colonnades [x, z, height]. */
export const PALMS: readonly (readonly [number, number, number])[] = [
  ...[-1, 1].flatMap((s) => [[-3.2, 0, 11.5], [-0.6, 0.4, 13], [2.2, -0.2, 12], [4.6, 0.3, 10.5]].map(([d, e, h]) => [SC.x + s * (25 + d), FRONT + 1.7 + e, h] as const)),
  ...[-1, 1].flatMap((s) => [[-6, 0, 12], [-2.5, 0.5, 13.5], [1.5, -0.3, 12.5], [5.5, 0.4, 13], [9, 0, 11]].map(([d, e, h]) => [CH.x + s * (29 + d), 31.8 + e, h] as const)),
];
