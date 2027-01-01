// Where the added parts stand. Footprints follow the landed mandarin-e and marinactr-b builds; heights are metres above ground.
import { frame, type Frame, type V2 } from './kit';

export const SYSTEM = 'lookdev-sky-hotels-3';
export const FLAG = 'sky.hotels-3';
export const GROUND = 4;
export const HOST = 'lookdev-sky-mandarin-e', BAKED = 'lookdev-sky:marinactr-b';
/** Distances from the middle of the group at which LOD1 and LOD2 take over, and where drawing stops. */
export const CENTRE: V2 = [480, -920], LOD_AT = [380, 1150], HIDE = 2600;

// Mandarin Oriental: the two public wings.
export const WING_A = frame([542, -832.7], [602.8, -797]);
export const WING_B = frame([602.8, -797], [640.6, -860.7]);
export const M_TOP = 82, M_DECK = 80.6, M_CORE = 75.6, M_BOX = 82.8;
export const M_ROOFBOX: V2[] = [[588.2, -827.6], [591.3, -816], [605.5, -819.7], [602.4, -831.4]];
/** Roof of the wing under the pool deck, in the frame of wing B. */
export const EAST: V2[] = [[0, 0], [0.3, 19.3], [5.1, 19.5], [6.5, 83.3], [13.9, 89.5], [75.2, 52.9], [74.1, 0]];
export const EAST_Y = 10.75;
/** Roof of the taller east wing that square-7 builds over that deck, in world metres, starting at its south-west corner. */
export const WING_HOST = 'lookdev-sky-square-7', WING_FLAG = 'sky.square-7', WING_Y = 19.5;
export const WING_ROOF: V2[] = [[614.45, -792.13], [644.15, -782.07], [639.65, -768.81], [662.5, -767.93], [675.45, -769.12], [684.36, -778.59], [684.22, -826.69], [648.54, -849.33]];
/** Part of the lower deck given to the pool terrace. */
export const TERRACE: V2[] = [[1.2, 0.4], [1.4, 18.6], [6.2, 18.8], [7, 44], [30, 46], [56, 44], [73.6, 40], [73, 0.4]];

// Parkroyal: s along the spine, d toward the prow.
const T: V2 = (() => { const l = Math.hypot(0.866, 0.501); return [0.866 / l, 0.501 / l]; })();
export const PARK: Frame = { o: [444.44, -946.21], t: T, n: [-T[1], T[0]], len: 100 };
export const P_H0 = 25.2, P_H1 = 79.2, P_REACH = 62.5, P_HW = 11.5, P_PROW = 80.4, P_SPINE = 85.3;
export const P_WEST = 20.5, P_EAST = 18;
export function half(q: number, t: number) {
  const back = 37 + (21 - 37) * t, front = P_HW + 4.5 * (1 - t);
  return front + (back - front) * (1 - (1 - q) ** (1.35 - 0.3 * t));
}
export const P_DRUM: V2[] = [[-6.4, 12.7], [-4.1, 15.1], [-1.2, 16.3], [1.5, 16.5], [4.7, 15.8], [7.4, 14], [10, 11.1], [10.9, 8], [11, 0], [-8.3, 0.1], [-8.1, 8.4]];
export const P_WEST_WING: V2[] = [[-88, 35.2], [-25.7, 35], [-31.3, 17], [-34.1, 0.1], [-48.3, 0], [-48.3, -14.9], [-33.1, -14.9], [-32.9, -26.7], [-99.5, -25.6]];
export const P_EAST_WING: V2[] = [[19.4, 43], [46.5, 42.7], [47, 0], [34.7, 0.1], [30.4, 14.9], [25.7, 28.2]];
/** Pool terrace on the west garden wing. */
export const P_TERRACE: V2[] = [[-90, -14], [-54, -14], [-54, 8], [-90, 8]];

// One Raffles Link: s runs north along the east face, d east toward Marina Square.
export const LINK_E = frame([312.2, -920.5], [347, -1032.2]);
/** Ground floor, head of the west sun screen, head of the curtain wall and eave of the floating roof. */
export const L_BASE = 8, L_FLOOR = 5.2, L_HEAD = 34, L_GLASS = 37.6, L_EAVE = 40.8;
/** Depth of the west face at s. */
export const linkWest = (s: number) => -52.1 + ((s - 30.4) * 24) / 110.6;
