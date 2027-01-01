// Measured massing of the three towers above their lobbies, in the frames of layout.ts.
// Heights and storeys from CTBUH, plans from the leasing floor plans, slopes and setbacks from photographs.
import type { Vec2 } from '../_kit/meta';
import { slope, T1, T2, T3 } from './layout';

/** Storey grid: `pitch` metres per floor, with a slab line at height `at`. */
export interface Grid { pitch: number; at: number }
export const floorY = (g: Grid, n: number, top: number) => g.at - (top - n) * g.pitch;

// Tower 1: 33 storeys, L33 at 149.3 m, plant on L30.
export const G1: Grid = { pitch: 4.3, at: 149.3 };
export const R1 = {
  core: T1.core,
  deck: 149.3, soffit: 156,
  // The low north-east end stands about 12 m above the soffit.
  roof: slope(0, 186.1, 4.5, 0.42, 0.35),
  terrace: T1.terrace, terraceBack: T1.terraceBack,
  plant: floorY(G1, 30, 33),
  annex0: T1.annex(0),
  annex1: T1.annex(0.9),
  annexRoof: slope(50.3, 132.5, 0, -0.15, -0.13),
};

// Tower 2: 50 storeys, L50 at 219.7 m, plant on L38.
export const G2: Grid = { pitch: 4.25, at: 219.7 };
export const R2 = {
  core: T2.core,
  roof: slope(52.8, 245, 3.4, -0.13, 0.07),
  crown: 219.7 + 4.25,
  plant: floorY(G2, 38, 50),
  upper0: T2.upper(0),
  // The upper wrap ends where the core's chamfer begins.
  upper1: [[-3, -3], [38, -3], [38, 0.2], [0.2, 0.2], [0.2, 30], [-3, 30]] as Vec2[],
  upperRoof: slope(-3, 205, -3, 0.09, -0.08),
  lower0: T2.lower(0),
  // The south wrap covers 85% of the length on L11 and 79% on L28.
  lower1: [[-9, 10.5], [-2.8, 10.5], [-2.8, 29.8], [0.2, 29.8], [0.2, 37.1], [15.5, 40.5], [36, 40.5], [36, 43.8], [-9, 43.8]] as Vec2[],
  lowerRoof: slope(-9, 162, 11, -0.08, -0.09),
};

// Tower 3: 46 storeys, L46 at 211.2 m, plant on L7 and L39. Outer faces 46.0 m at mid-rise, 44.0 m in the high zone.
export const G3: Grid = { pitch: 4.6, at: 211.2 };
const S = T3.size, I = T3.inner, REC = 1.8;
export const E3 = [50, 42.6] as const;
const wingA = (e: number): Vec2[] => [[0, 0], [e, 0], [e, REC + 0.4], [I, I * 0.6], [I, I], [I * 0.6, I], [REC + 0.4, e], [0, e]];
const wingB = (e: number): Vec2[] => { const q = S - e, i = I + 0.1; return [[S, S], [q, S], [q, S - REC - 0.4], [i, i], [S - REC - 0.4, q], [S, q]]; };
export const R3 = {
  size: S, rec: REC,
  crown: 211.2 + 4.6,
  plant: [floorY(G3, 7, 46), floorY(G3, 39, 46), 211.2 + 4.6],
  a0: wingA(E3[0]), a1: wingA(E3[1]),
  b0: wingB(E3[0]), b1: wingB(E3[1]),
  roofA: slope(0, 239.7, 0, 0.09, 0.1),
  roofB: slope(S, 235.5, S, -0.12, -0.11),
  ne: T3.infillNE, sw: T3.infillSW,
  deck: T3.launchY,
  // North wall of the north-east infill, carried up to the roof clear of the launch run.
  neScreen: [[40, REC], [S - REC, REC], [S - REC, 3.6], [40, 3.6]] as Vec2[],
  swRoof: slope(REC, 209, 44, 0.08, 0.08),
};
