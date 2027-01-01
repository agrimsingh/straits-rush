// Openings and light fittings, shared by the geometry and the bake.
import type { Hole } from './geo';
import { BAY, DOOR, EAST, NOSE0, NOSE1, NORTH, Path, TOWER, TOWER_E, TIERS, WEST, Y, onBay } from './layout';

export interface Win extends Hole {
  p: Path; cols: number; rows: number; sill: number; lit: number; seed: number;
  /** Modelled room behind clear glass at LOD0. */
  room?: boolean; depth?: number; surround?: boolean; door?: boolean; deep?: number;
}
let n = 0;
const hash = (i: number) => { const x = Math.sin(i * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };
function win(p: Path, c: number, w: number, y0: number, y1: number, cols: number, rows: number, o: Partial<Win> = {}): Win {
  const seed = hash(++n), floor = y0 > 8 ? 8.2 : y0 > 4.5 ? Y.balcony : Y.floor;
  return { p, s0: c - w / 2, s1: c + w / 2, y0, y1, cols, rows, sill: y0 - floor, seed, lit: seed < 0.55 ? 0.6 + 0.6 * hash(n + 50) : 0.04, ...o };
}

export const UPPER = [1.75, 5.15, 8.25, 11.2, 14.15];
export const WEST_WINS: Win[] = [
  ...UPPER.map((c, i) => win(WEST, c, 1.9, i === 3 ? Y.balcony : 5.3, 6.95, 3, 3, i === 3 ? { door: true, lit: 1 } : {})),
  win(WEST, 16.95, 1.35, Y.balcony, 6.95, 2, 3, { door: true, lit: 0.9 }),
];
export const SHUTTER: Hole = { s0: 0.75, s1: 5.2, y0: 0.02, y1: 3.75 };

export const BAY_WINS: Win[] = [
  win(BAY, onBay(8.0), 1.6, 1.55, 3.2, 3, 2, { room: true, surround: true, lit: 1 }),
  win(BAY, onBay(14.6), 2.4, 1.55, 3.2, 4, 2, { room: true, surround: true, lit: 1 }),
];
export const ENTRY: Hole = { s0: DOOR - 1.1, s1: DOOR + 1.25, y0: 0.02, y1: 3.2 };

const tierLit = [1.0, 0.9, 0.05, 0.8, 1.0, 0.7];
export const TOWER_WINS: Win[] = TIERS.flatMap(([a, c], i) => [
  win(TOWER, (NOSE0 + NOSE1) / 2 + 0.05, NOSE1 - NOSE0 - 0.5, a, c, 5, 1, { lit: tierLit[i * 2], room: i === 0, deep: 1.5 }),
  win(TOWER, NOSE1 + 1.75, 2.6, a, c, 4, 1, { lit: tierLit[i * 2 + 1] }),
]);

export const EAST_UP = [4.4, 7.3, 11.4, 14.3, 17.2, 20.1, 23.0, 26.3];
export const EAST_WINS: Win[] = [
  ...EAST_UP.map((c, i) => (i % 3 === 1 || i === 7 ? win(EAST, c, 1.3, Y.annexe, 7.05, 2, 3, { door: true }) : win(EAST, c, 1.5, 5.6, 7.05, 2, 3))),
  win(EAST, 26.6, 1.1, 1.7, 3.2, 2, 2),
];
export const NORTH_WINS: Win[] = [
  ...[2.0, 4.2, 6.4, 8.6].map((c, i) => win(NORTH, c, 1.3, i === 0 ? Y.annexe : 5.4, 6.95, 2, 3, { door: i === 0, lit: i === 2 ? 0.7 : 0.04 })),
  ...[4.2, 6.4, 8.6].map((c) => win(NORTH, c, 1.2, 1.7, 3.2, 2, 2, { lit: 0.04 })),
];

/** Half-moon wall lamps. */
export interface Lamp { p: Path; s: number; y: number; up?: boolean }
export const LAMPS: Lamp[] = [
  ...UPPER.slice(0, 2).map((s) => ({ p: WEST, s, y: 4.85 })),
  { p: BAY, s: onBay(8.0), y: 0.75 }, { p: BAY, s: DOOR - 1.6, y: 0.75 }, { p: BAY, s: onBay(14.6), y: 0.75 },
  { p: TOWER, s: NOSE0 + 1.8, y: 0.75 }, { p: TOWER, s: NOSE1 + 1.75, y: 0.75 },
  ...TIERS.slice(0, 2).flatMap(([, c]) => [NOSE0 + 1.8, NOSE1 + 1.75].map((s) => ({ p: TOWER, s, y: c + 0.68, up: true }))),
  { p: TOWER, s: NOSE0 + 2.0, y: TIERS[2][1] + 0.68, up: true }, { p: TOWER, s: NOSE1 + 1.75, y: TIERS[2][1] + 0.68, up: true },
];

/** Projecting glazed lookout on the east of the tower. */
export const LOOK = { s0: 0.5, s1: TOWER_E - 0.3, out: 1.0, y0: 9.9, y1: 11.2, y2: 12.45 };
/** Downlights under the balcony. */
export const DOWNLIGHTS = [7.2, 9.6, 12.4, 14.8, 17.4];
