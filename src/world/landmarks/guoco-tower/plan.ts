import type { Vec2, Vec3 } from '../_kit/meta';

/** Local frame: +x along Wallich Street (bearing 84°), +z toward Tanjong Pagar Park. */
export const ORIGIN: Vec3 = [-813.71, 4, 659.49];
export const ROT = 0.1026;

export const TOP = 283.7;
export const OF = 4.3; // office floor height
export const RF = 3.5; // residential floor height
export const Y = {
  base: 30,
  mid0: 30 + 18 * OF, // 107.4 recessed band on the north face
  mid1: 113.4,
  plant: 113.4 + 13 * OF, // 169.3 top of office glazing
  office: 176, // roof of the office block
  pergola: 181.5,
  res0: 181.5,
  brk0: 181.5 + 12 * RF, // 223.5
  brk1: 228.5,
  res1: 228.5 + 9 * RF, // 260
  deck: 272, // cantilevered penthouse terrace
  roof: 281,
};

export const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [[x0, z0], [x0, z1], [x1, z1], [x1, z0]];

const mix = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));

/** Half length of the tower; the end walls lean in slightly. */
export const hw = (y: number) => mix(30.9, 29.8, y / TOP);
/** North glass line; also leans in with height. */
export const zn = (y: number) => mix(-26, -22.8, (y - 20) / (TOP - 20));
/** South glass line of the residential slab. */
export const ZS = -2;
/** North edge of the south office block. */
export const ZO = 7.6;
/** Leaning south face of the office block. */
export const zo = (y: number) => mix(26.2, 23.6, (y - 20) / (Y.office - 20));
export const SLOT_IN = 4.5;

export const PODIUM = { x0: -82, x1: 32, z0: -26.5, z1: 27, top: 29.5, low: 24 };
export const HOTEL = { x0: -73, x1: -32.6, z0: -25.6, z1: -1.2, y0: 29.5, top: 105.3, f: 3.6 };
/** City Room canopy: 78 × 38.5 m, about the 3,000 m² SOM publishes. */
export const CANOPY = { x0: -54, x1: 24, z0: 28, z1: 66.5, clear: 15, top: 17.8 };
/** Feet of the canopy's V columns. */
export const TREES: Vec2[] = [[-44, 38.5], [-44, 58], [-20, 38.5], [-20, 58], [14, 38.5], [14, 58]];
/** Glass café pavilion inside the City Room (#01-19/20). */
export const CAFE = { x0: -12, x1: 5, z0: 34.5, z1: 41, h: 4.2 };
/** Lowered court east of the canopy, flanked by two faceted pavilions. */
export const COURT = { x0: 30, x1: 66, z0: 49.5, z1: 59, h: 4.2, stair: 56, bridge: 45 };
export const PAV_N = { x0: 37, x1: 62, z0: 41.5, z1: 49.5, h: 5.4 };
export const PAV_S = { x0: 8, x1: 64, z0: 59, z1: 70, h: 6.2 };
export const RUN_Z = 48;
/** Centreline of city-room-run: straight between the columns, then out past the north pavilion. */
export const RUN: Vec3[] = [[CANOPY.x0 - 8, 0, RUN_Z], [CANOPY.x0, 0.08, RUN_Z], [12, 0.08, RUN_Z], [34, 0, 35.5], [66, 0, 35]];
export const LAUNCH = { z: -12, half: 4.5, x0: -22, x1: 30.5, y1: TOP + 0.2 };

/** Podium mosaic module: a strict grid of cells, five courses to a storey. */
export const MOSAIC = { bay: 2.1, storey: 4.6, band: 0.4, y0: 6, rows: 5 };
/** Height of the shopfront zone. */
export const SHOP_H = 6;
/** Wallich Street: panelled wall up to `wall`, glass band up to `top`. */
export const NORTH = { wall: 5.2, top: 7.6 };
/** Mosaic of the south-west block runs down behind the low rust-clad front. */
export const SOUTH_LOW = 2.4;
export const ANNEX = { x0: -81, x1: -57, z1: 33, h: 5 };
/** East lobby opening along z. */
export const LOBBY = { z0: -18, z1: 12, h: 12, d: 17 };
/** Upright slat frame on the north front. */
export const SLATS = { x0: -49, x1: -31, y0: 9.6, y1: 30.8, th: 1.3, rows: 6 };
