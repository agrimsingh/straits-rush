// Cavenagh Bridge layout in the local frame. -Z points to the north (Empress Place) bank, +X downstream.
import type { Vec3 } from '../_kit/meta';

/** Geo anchor (-72.44, 4, -394.9) moved 2.1 m along its own axis to centre the span between the shores. */
export const FRAME = { origin: [-71.4, 4, -393.07] as Vec3, rotationY: 0.5173 };
export const WATER = -3, BED = -8;
/** Half of the 200 ft main span, between tower centres. */
export const HALF = 30.48;
/** Foot of the back stays; the 260 ft (79.25 m) overall length ends just beyond. */
export const ANCHOR = 39.3;
export const END = ANCHOR + 0.8;
export const BAYS = 30, BAY = (2 * HALF) / BAYS;
/** Tower and chain planes. */
export const TX = 3.5;
/** Cornice of the tower heads; the saddle sits just below. */
export const TOP = 8.8, SADDLE = 7.55;
/** Underside and top of the pierced cross girder. */
export const BEAM0 = 5.72, BEAM1 = 6.72;
/** Main girders (inside the chain plane), outer railing and cross-girder ends. */
export const GX = 3.3, RX = 4.5, EDGE = 4.72;
export const CLEAR = 2.75;
export const CAMBER = 0.8;
export const deckY = (z: number) => CAMBER * Math.max(0, 1 - (z / HALF) ** 2);
/** Rivets of the two straight stays per half side, in bays from the tower. */
export const STAYS = [7, 14];
export const GIRDER = 0.85;
