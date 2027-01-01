// Ground dressing shared by geometry and planting. Pure data.
import { SHAPES } from './shape';
import { SITES, type TreeSite } from './sites';

/** Planted islands [x, z, radius, index of the nearest tree]. Grove islands follow the aerial plan, kept off the road and the lanes. */
export const BEDS: readonly (readonly [number, number, number, number])[] = [
  [-36.3, 11.0, 6.5, 5],
  [-11.8, -34.2, 5.5, 4],
  [38.0, 34.3, 4.0, 6],
  [57.5, 6.5, 4.5, 9],
  [221.7, -21.8, 3.0, 12],
  [204.3, -15.6, 2.4, 12],
  [178.5, -54.4, 2.2, 13],
  [-36.3, -234.5, 2.6, 15],
  [-53.5, -243.4, 1.9, 15],
  [-35.8, -284.2, 2.6, 16],
];
export const BED_Y = 0.35;
export const RING_Y = 0.4;
/** Outer radius of the planter ring around a trunk, trimmed where the road passes close. */
export const ringR = (t: TreeSite) => SHAPES[t.h].foot + (t.id === 'observatory' ? 1.8 : t.id === 'grove-east-north' ? 1.3 : t.cluster === 'grove' ? (t.h >= 42 ? 2.6 : 1.9) : 1.6);
/** Outer radius of the ring of pale paving cells, a little inside the canopy rim. */
export const apronR = (t: TreeSite) => (t.cluster === 'grove' ? SHAPES[t.h].R * 0.85 : ringR(t) + (t.cluster === 'silver' && t.id !== 'silver-west' ? 9 : 6));

/** Small plain discs of pale paving set in the asphalt between the rings [x, z, radius]. */
export const DISCS: readonly (readonly [number, number, number])[] = [[27.5, 11.5, 3.2], [-2.6, 28.1, 2], [-23.5, 20.5, 1.6], [6.2, -27.5, 1.8], [-22.9, -30.3, 1.4], [23.5, -19.5, 1.2]];

/** Stretches of asphalt joining the rings [tree, tree, half width]. */
const LINKS: readonly (readonly [number, number, number])[] = [
  [0, 1, 16], [0, 2, 16], [0, 3, 12], [0, 4, 14], [0, 5, 12], [0, 6, 16], [0, 9, 16], [6, 9, 16], [2, 6, 14], [1, 9, 14],
  [1, 7, 8], [1, 8, 8], [1, 4, 8], [2, 11, 8], [2, 5, 7], [3, 4, 8], [3, 5, 8], [6, 10, 8], [9, 10, 8], [8, 9, 8],
];

/** Signed distance to the edge of the grove's asphalt plaza; negative inside. */
export function plazaDist(x: number, z: number): number {
  let d = Infinity;
  for (let i = 0; i < 12; i++) d = Math.min(d, Math.hypot(x - SITES[i].x, z - SITES[i].z) - apronR(SITES[i]) - 3.5);
  for (const [i, j, w] of LINKS) {
    const a = SITES[i], b = SITES[j], dx = b.x - a.x, dz = b.z - a.z;
    const f = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    d = Math.min(d, Math.hypot(x - a.x - dx * f, z - a.z - dz * f) - w);
  }
  return d;
}

/**
 * Compass bearing of the entrance in each large trunk. The skyway doors follow OSM nodes n2661565257 and n5503237344.
 * The observatory door faces east-south-east, read from the skyway and Marina Bay Sands behind it in visitor photos.
 */
const DOOR: Record<string, number> = { observatory: 108, 'grove-north': 106, 'grove-south': 157 };
/** Angle (counter-clockwise from +X) of the entrance in the large trunks. */
export const doorAngle = (t: TreeSite) => ((90 - (DOOR[t.id] ?? 90)) * Math.PI) / 180;
