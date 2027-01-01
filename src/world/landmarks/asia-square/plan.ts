// Asia Square site plan. Local +x faces Marina View (bearing 122°), +z faces Park Street.
import type { Vec2, Vec3 } from '../_kit/meta';

export const FRAME = { origin: [-213.88, 4, 490.57] as Vec3, rotationY: (-32.07 * Math.PI) / 180 };
export const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
export const toWorld = (x: number, y: number, z: number): Vec3 => {
  const c = Math.cos(FRAME.rotationY), s = Math.sin(FRAME.rotationY);
  return [FRAME.origin[0] + x * c + z * s, y + 4, FRAME.origin[2] - x * s + z * c];
};

export interface Tower {
  id: 1 | 2;
  cz: number;
  floor: number;
  /** Storey index of the plant floor. */
  plant: number;
  /** Roof heights, rows north to south, columns west to east. */
  h: number[][];
}

export const HX = 32.4, HZ = 28.3;
/** Half width and depth of the dark slots between columns. */
export const GAP = 1.25, SLOT = 2.2;

export const TOWERS: Tower[] = [
  { id: 1, cz: -57.6, floor: 4.8, plant: 26, h: [[209, 205, 229], [224, 208, 200], [192, 222, 213]] },
  { id: 2, cz: 57.6, floor: 4.5, plant: 28, h: [[209, 180, 174], [217, 182, 177], [221.5, 218, 213]] },
];

export const cellX = (i: number) => -HX + (i * 2 * HX) / 3;
export const cellZ = (t: Tower, j: number) => t.cz - HZ + (j * 2 * HZ) / 3;

/** Shared base. */
export const X0 = -61.5, X1 = 49.5, Z0 = -92.5, Z1 = 94, CH = 6;
export const TOP = 20, SOFFIT = 7;
export const OUTLINE: Vec2[] = [[X0 + CH, Z0], [X1 - CH, Z0], [X1, Z0 + CH], [X1, Z1 - CH], [X1 - CH, Z1], [X0 + CH, Z1], [X0, Z1 - CH], [X0, Z0 + CH]];

/** Lower service podium along Shenton Lane. */
export const SVC = { x: -46, z0: -58, z1: 76, h: 9.5 };
/** Ground-floor glazing lines. */
export const GX = 33.5, GZ = 86.5;
/** The Cube, the covered court between the towers. */
export const CUBE = { back: -16, half: 26, y: 14.5, col: [32, 5] as Vec2 };
export const FOUNTAIN = { x: 6, z: 0, w: 10, d: 16 };
/** Column planters in the court: x, z. */
export const POTS: Vec2[] = [[20, -14], [20, 14], [36, -15], [36, 15], [-4, -15], [-4, 15], [40, 9], [40, -8]];
/** Lower entrance canopies under the east overhang: z0, z1. */
export const PORCHES: [number, number][] = [[-70, -44], [40, 66]];
export const BUS = { x0: -22, x1: 2, z: 96.5 };

/** Planting beds: x0, z0, x1, z1. */
export const BEDS: [number, number, number, number][] = [
  [53.2, -50, 55.8, -30],
  [53.2, -82, 55.8, -61],
  [53.2, 37, 55.8, 58],
  [53.2, 68, 55.8, 90],
  [-52, 97.4, -26, 99.2],
  [6, 97.4, 40, 99.2],
  [-40, -96, 36, -94.4],
];
export const TREES: Vec2[] = [
  ...[-46, -34, -76, -66, 42, 53, 72].map((z): Vec2 => [54.5, z]),
  ...[-34, -20, -6, 8, 22, 32].map((x): Vec2 => [x, -95.2]),
  ...[-46, -34, 12, 24, 35].map((x): Vec2 => [x, 98.3]),
];
