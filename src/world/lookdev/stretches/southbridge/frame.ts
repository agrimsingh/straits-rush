import { Xf, type V } from '../../stretch/dress/geo';

export const SYSTEM = 'lookdev-stretch-southbridge';
export const ASSETS = 'lookdev/southbridge/';
export const RANGE = { track: 'chinatown-sprint', s0: 390, s1: 690 };

/**
 * Street frame of South Bridge Road. `a` runs southwest with the traffic from the corner of No. 199,
 * `d` runs across the road toward the even-numbered side.
 */
const OX = -769.2, OZ = -48.1, L = Math.hypot(-113, 191);
export const FX = -113 / L, FZ = 191 / L;
/** Unit vector toward +d. */
export const RX = -FZ, RZ = FX;

export const along = (x: number, z: number) => (x - OX) * FX + (z - OZ) * FZ;
export const across = (x: number, z: number) => (x - OX) * RX + (z - OZ) * RZ;
export const at = (a: number, d: number, y = 4): V => [OX + FX * a + RX * d, y, OZ + FZ * a + RZ * d];
export const xz = (a: number, d: number): [number, number] => [OX + FX * a + RX * d, OZ + FZ * a + RZ * d];

/** Frame whose +z points along (da, dd) in the street frame. */
export const facing = (a: number, d: number, y: number, da: number, dd: number) => Xf.facing(at(a, d, y), FX * da + RX * dd, FZ * da + RZ * dd);

/** Extent of the resurfaced ground. */
export const A0 = -62, A1 = 250, D0 = -56, D1 = 40;
/** Cross Street centre line. */
export const CROSS = -20;

const lerpKeys = (k: [number, number][], a: number) => {
  if (a <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (a <= k[i][0]) { const [p, u] = k[i - 1], [q, v] = k[i]; return u + ((v - u) * (a - p)) / (q - p); }
  return k[k.length - 1][1];
};
/** Kerb lines, held just outside the race corridor. The road shader repeats this layout. */
export const kerbL = (a: number) => lerpKeys([[-62, 3.2], [-11, 3.2], [-9, -6], [0, 0.9], [6, 2.0], [250, 2.0]], a);
export const kerbR = (a: number) => lerpKeys([[-62, 17.2], [-12, 17.2], [0, 18.0], [22, 18.0], [50, 16.1], [150, 16.1], [250, 15.4]], a);
/** Centre of the four lanes. */
export const mid = (a: number) => lerpKeys([[-62, 10.2], [50, 9.0], [150, 9.0], [250, 8.7]], a);
export const LANE = 3.3;

/** Mouths of side streets: [a0, a1]. */
export const MOUTH_L: [number, number][] = [[-30.5, -9], [74.5, 78.3], [222.3, 228]];
export const MOUTH_R: [number, number][] = [[-30.5, -11], [29.5, 38.3], [94, 102.5], [156.5, 164.5], [203, 221.5]];
