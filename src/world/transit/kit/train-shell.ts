/** Car cross-section, shared materials and the livery layout of each stock type. */
import { P, type Surf } from './mesh';
import { lerp, smooth, type V2 } from './train-geo';
import { CAR, CEIL, DOORS, DOOR_H, DOOR_W, HALF_W, IN_W } from './stock';

/** Door leaves slide in a cavity centred on |x| = 1.52. */
export const CAV_IN = 1.495, CAV_OUT = 1.548;
export const SKIRT = -0.34, EAVE = DOOR_H + 0.07, ROOF = 2.6;
/** z of the gangway end wall and of the plane where cab shaping begins. */
export const END_Z = CAR / 2 - 0.25, CAB_Z = CAR / 2 - 1.05;
export const GANG_W = 0.85, GANG_H = 2.02;
export const WIN_Y0 = 0.97, WIN_Y1 = 1.86;
/** Half width of the clear glazing between doors; leaves 0.8 m of pocket on each side. */
export const WIN_HALF = (DOORS[1] - DOORS[0] - DOOR_W) / 2 - (DOOR_W / 2 + 0.06);

const ROOF_K: V2[] = [[EAVE, HALF_W - 0.03], [2.14, HALF_W - 0.055], [2.28, HALF_W - 0.12], [2.4, 1.37], [2.5, 1.18], [2.56, 0.9], [2.59, 0.5], [ROOF, 0]];

/** Outer half width of the body at height y. Upright over the door cavity. */
export function outX(y: number) {
  if (y <= EAVE) return HALF_W - 0.012 - 0.018 * smooth(1.2, EAVE, y) - Math.max(0, 0.12 - y) * 0.16;
  for (let i = 1; i < ROOF_K.length; i++) if (y <= ROOF_K[i][0]) return lerp(ROOF_K[i - 1][1], ROOF_K[i][1], (y - ROOF_K[i - 1][0]) / (ROOF_K[i][0] - ROOF_K[i - 1][0]));
  return 0;
}
/** Half of the roof outline from eave to crown. */
export const roofHalf = (): V2[] => ROOF_K.map(([y, x]) => [x, y]);

/** Lining behind the benches; door-pocket pillars stand a little proud of it. */
export const BAY_X = IN_W + 0.005, PIL_X = IN_W - 0.05;

export const CEIL_Y = CEIL + 0.08;

export const mat = {
  steel: { c: 0xb2b4b6, p: P.brushed, r: 0.32, m: 0.85 } as Surf,
  rubber: { c: 0x1a1b1c, r: 0.7 } as Surf,
  black: { c: 0x1b1d20, r: 0.45 } as Surf,
  gasket: { c: 0x101112, p: P.glassDark, r: 0.14 } as Surf,
  seam: { c: 0x55585b, r: 0.6 } as Surf,
  yellow: { c: 0xd2a632, r: 0.45 } as Surf,
  green: { c: 0x2f7f50, r: 0.4 } as Surf,
  red: { c: 0xa8322a, r: 0.38 } as Surf,
  under: { c: 0x2c2c2c, p: P.concrete, r: 0.75, m: 0.2 } as Surf,
  paper: { c: 0xd2d0ca, p: P.sign, r: 0.5 } as Surf,
};
export const litSurf = (e = 0.9, c = 0xffffff): Surf => ({ c, p: P.sign, r: 0.3, e });
export const glazing = (c: number, op: number): Surf => ({ c, r: 0.05, m: 0, e: op * 8 });
