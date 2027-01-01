// Anderson Bridge layout in the local frame. -Z points to Empress Place (north-west), +X downstream to the Esplanade side.
import type { Vec3 } from '../_kit/meta';

/** Geo anchor and heading, used unchanged. */
export const FRAME = { origin: [0.73, 4, -473.34] as Vec3, rotationY: 0.9011 };
export const BED = -8, WATER = -3;
/** 204 ft riveted girders between bearing centres; 70 m overall. */
export const HALF = 31.1, END = 35.2;
export const PANELS = 20, PANEL = (2 * HALF) / PANELS;
export const nodeZ = (i: number) => -HALF + i * PANEL;
/** The three girder planes, the outer railings and the deck edge. */
export const GX = 9.2, GH = 0.36, RX = 11.4, EDGE = 11.55;
export const GIRDERS = [-GX, 0, GX];
/** Carriageway centres and clear half width. */
export const LANE = GX / 2, LANE_HALF = 3.95;
/** The upstream carriageway is paved in stone; the downstream one keeps its asphalt. */
export const STONE_SIDE = -1;
export const CAMBER = 1.2, DEPTH = 1.75, CAMBER_HALF = HALF + 1;
export const deckY = (z: number) => CAMBER * Math.max(0, 1 - (z / CAMBER_HALF) ** 2);
/** The understructure is shallow over the boat channel and deepens toward the bearings. */
export const CHANNEL = 13, CHANNEL_DEPTH = 0.85;
export const underDepth = (z: number) => {
  const t = Math.min(1, Math.max(0, (Math.abs(z) - CHANNEL) / (ABUT - CHANNEL)));
  return CHANNEL_DEPTH + (DEPTH - CHANNEL_DEPTH) * t * t;
};
/** Top of the upper chord above the deck. */
export const RISE = 6.7, END_RISE = 2.8, CHORD = 0.85;
export const topY = (z: number) => deckY(z) + END_RISE + (RISE - END_RISE) * (1 - (z / HALF) ** 2);
/** Lower chord centre. */
export const lowY = (z: number) => deckY(z) - 0.1;
/** Overhead transverse bracing at these panel points. */
export const BRACES = [6, 8, 10, 12, 14];
export const braceY = (z: number, t: number) => topY(z) - 1.6 + 2.45 * (1 - (2 * t - 1) ** 2);
export const LAMP_DROP = 1.3;

/** Masonry at each end. */
export const PZ = HALF + 1.9, PIER_TOP = 6.1, ARCH_TOP = 6.9;
export const ARCH_C = 10.95, ARCH_W = 5.3, ARCH_D = 1.9, OPEN = 2.8, SPRING = 3.55;
export const ARCH_IN = ARCH_C - ARCH_W / 2;
export const PIER_W = 1.3, PIER_D = 1.9;
/** River face of each abutment, measured outward from mid-span. */
export const ABUT = 28.6;
/** Outward reach of the paved apron at each end. */
export const apronEnd = (e: number) => (e > 0 ? 37.2 : 40.5);
/** Upstream and downstream limits of each paved forecourt. */
export const apronX = (e: number): [number, number] => (e > 0 ? [-14.5, 14.5] : [-14.2, 14.2]);
/** Kerbed planting beds beside the approaches: [x0, z0, x1, z1]. */
export const BEDS: [number, number, number, number][] = [
  [-14.6, -41.8, -11.2, -38.4],
  [15.2, -41.6, 19.2, -38.6],
  [-18.5, 30.6, -14.8, 33.4],
  [15.6, 29.6, 19.6, 32.6],
];
export const BED_H = 0.4;
