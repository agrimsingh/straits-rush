/** Plan of the interior in station coordinates. */
import type { V3 } from '../../kit/mesh';
import type { Rect } from '../../walk';
import { B1, B2, B3, B4, SLOPE } from './site';

export const TX = 9.8, E = TX - 1.82, HALF = 72, TUNNEL = 400;
/** Clear heights. */
export const HP = 3.5, HC = 3.6, HM = 3.3;
export const C1 = B1 + HM, C2 = B2 + HC;
export const FX = 2.75, CX = 4.45, VX = 3.75;
export const RUN_T = (B3 - B4) / SLOPE, RUN_C = (B2 - B3) / SLOPE, RUN_D = (B2 - B4) / SLOPE, RUN_M = (B1 - B2) / SLOPE;

/** Where each transfer pair tops out on B3 and the central flight to B2 begins. */
export const NZ = -30, SZ = 26;
/** Foot of the direct escalators from B4 to B2, rising north. */
export const DZ = 8, DT = DZ - RUN_D;
/** Openings between B2 and B3: one over each central flight and a broad well over the direct escalators. */
export const VOIDS: Rect[] = [[-2.1, NZ - RUN_C, 2.1, NZ - 1.5], [-VX, DT, VX, DZ - 1], [-2.1, SZ + 1.5, 2.1, SZ + RUN_C]];
export const LIFT = 50;
export const COLS = [-62, -50, -41.5, -31.2, -19, -8, 4, 14, 27.2, 37.5, 46, 60];

/** Concourse. */
export const WEST = -26, GX = -13.5, EAST = 8.5, ZN = -50, ZS = 60;
export const PAID: [number, number] = [-45, 55];
export const MX = -22.2, MN = -24, MS = 26;
export const GATE_Z = [-27, -9, 13, 31];

/** B1 spine and halls. */
export const SW = -18, SE = -10.5, SN = -46, SS = 68;

export interface Shop { name: string; bg: string; fg: string; kind: 'food' | 'goods' | 'salon' | 'cafe'; /** side of the spine (-1 west, 1 east) and centre */ side: -1 | 1; z: number }
const SHOP_LIST: [string, string, string, Shop['kind']][] = [
  ['Mr Bean', '#6a3a1a', '#ffe8b0', 'cafe'], ['7-Eleven', '#f4f4f0', '#0b7a4b', 'goods'],
  ['EC House', '#2a2a30', '#f0e0d0', 'salon'], ['Good Old Taste', '#7a1f1f', '#fff0d0', 'cafe'],
  ['Japan Home', '#c8202a', '#ffffff', 'goods'], ['Umi Sushi', '#1c2c44', '#f4f4f4', 'food'],
  ['Miniso', '#e0202a', '#ffffff', 'goods'], ['Fun Toast', '#e88a1a', '#ffffff', 'cafe'],
  ['Guardian', '#f07a10', '#ffffff', 'goods'], ['The Grill Knife', '#202020', '#e8c070', 'food'],
  ['Levure Naturelle', '#3a4a2a', '#f4ecd8', 'cafe'],
];
export const WEST_Z = [-18, -10, 6, 14, 22], EAST_Z = [-20, -12, 12, 20, 28, 36];
export const SHOPS: Shop[] = SHOP_LIST.map(([name, bg, fg, kind], i) => ({ name, bg, fg, kind, side: i < 5 ? -1 : 1, z: [...WEST_Z, ...EAST_Z][i] }));
/** Tall lit panels on the linkway walls: [side, z, colour]. */
export const GLOWS: [-1 | 1, number, V3][] = [[-1, 46.5, [1, 0.75, 0.25]], [-1, 54.8, [0.15, 0.3, 1]], [1, 47.4, [1, 0.35, 0.6]], [1, 41.2, [0.15, 0.3, 1]], [1, -45.0, [0.15, 0.3, 1]]];
/** Light each shopfront throws into the corridor. */
export const spill = (s: Shop): V3 => (s.kind === 'cafe' || s.kind === 'food' ? [1, 0.72, 0.42] : s.kind === 'salon' ? [1, 0.8, 0.78] : [0.8, 0.9, 1]);
