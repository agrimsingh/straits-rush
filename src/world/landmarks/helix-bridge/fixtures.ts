// Light fittings shared by the geometry and the shader.
import { CANOPY_W, canopyF, fit, IN_H, innerAt, type Canopy } from './lattice';
import { at, CHORD_H, FRAME, type V3 } from './layout';

/** Spacing of the white deck downlights along the arc. */
export const LAMP_STEP = 4 * FRAME;
export const LAMP_E = 1.8, LAMP_H = 4.45;
export const lampSide = (k: number) => (((k % 2) + 2) % 2) * 2 - 1;
export const LAMPS = Array.from({ length: 26 }, (_, i) => {
  const k = i - 13, side = lampSide(k);
  return { s: (k + 0.5) * LAMP_STEP, side, e: side * LAMP_E };
});

/** Spacing of the LED points in the u coordinate of the outer tubes, one per frame. */
export const LED_PITCH = 3.2;
export const MAGENTA = 0xd85cc0, VIOLET = 0xb06ad0;

/** Step in the u coordinate of the canopies that numbers each ribbon. */
export const RIBBON_U = 20;
/** Gap between neighbouring ribbons in frames, and the share of the arch each slanted end cuts off. */
const GAP = 1, TIP = 0.3;

/** Point on a canopy ribbon. q runs across the arch between c.q0 and c.q1, t across the ribbon from 0 to 1.
 * Slanted ends turn each ribbon into a tapered sail. */
export function sailP(c: Canopy, q: number, t: number, drop = 0): V3 {
  const span = c.q1 - c.q0, lean = c.flip ? 1 - t : t;
  const a0 = TIP * lean, a1 = 1 - TIP * (1 - lean);
  const qq = c.q0 + span * (a0 + ((q - c.q0) / span) * (a1 - a0));
  const s = (canopyF(c, qq) + GAP / 2 + t * (CANOPY_W - GAP)) * FRAME, [e, h] = fit(s, innerAt(qq), CHORD_H + IN_H);
  return at(s, e * 0.985, h - 0.08 - drop);
}

/** Uplights under each ribbon: [q of the fitting, q it aims at, t]. */
export const canopyLights = (c: Canopy): [number, number, number][] => [
  [c.q0 + 0.012, c.q0 + (c.q1 - c.q0) * 0.3, 1 / 18],
  [c.q1 - 0.012, c.q1 - (c.q1 - c.q0) * 0.3, 1 / 2],
  [c.q0 + 0.012, c.q0 + (c.q1 - c.q0) * 0.3, 17 / 18],
];

/** Coloured light spilling from each group of canopies, as [s, strength]. */
export const ZONES: [number, number][] = [[-110, 0.6], [-40, 1], [46, 1], [84, 0.6]];
