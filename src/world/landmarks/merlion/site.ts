// Placement of plaza furniture and planting, kept clear of the drive corridors. Pure data.
import type { Vec2 } from '../_kit/pure';
import { CUB, shoreX } from './layout';

/** Rotation that aligns furniture with the river edge. */
export const GRID = 0.343;

export interface Tree { x: number; z: number; species: string; height: number; crown: number; pit: number }
export const TREES: Tree[] = [
  { x: -17.6, z: -7.4, species: 'sea-almond', height: 10.5, crown: 8, pit: 1.5 },
  { x: -18.4, z: 5.2, species: 'sea-almond', height: 9.5, crown: 7.5, pit: 1.8 },
  { x: -36.2, z: -3.5, species: 'angsana', height: 13, crown: 12, pit: 2.4 },
  { x: -36.5, z: 7, species: 'sea-almond', height: 11, crown: 9.5, pit: 2.2 },
  { x: -37.5, z: 16.5, species: 'angsana', height: 14, crown: 13, pit: 2.4 },
  { x: -28.5, z: 18.5, species: 'sea-almond', height: 11.5, crown: 10, pit: 2.2 },
  { x: -19.5, z: 21.5, species: 'yellow-flame', height: 12, crown: 11, pit: 2.4 },
  { x: -2.5, z: 18.5, species: 'sea-almond', height: 10, crown: 8.5, pit: 2 },
];

/** Oriented footprint: centre, size along local x and z, rotationY. */
export interface Pad { x: number; z: number; w: number; d: number; rot: number }
export const pad = (x: number, z: number, w: number, d: number, rot = GRID): Pad => ({ x, z, w, d, rot });
export function padAt(p: Pad, a: number, c: number): Vec2 {
  const cs = Math.cos(p.rot), sn = Math.sin(p.rot);
  return [p.x + a * cs + c * sn, p.z - a * sn + c * cs];
}
export const padRing = (p: Pad, grow = 0): Vec2[] => {
  const a = p.w / 2 + grow, c = p.d / 2 + grow;
  return [padAt(p, -a, -c), padAt(p, a, -c), padAt(p, a, c), padAt(p, -a, c)];
};

/** Raised granite planters with timber seats on their +z side. */
export const PLANTER_H = 0.5;
export const PLANTERS: Pad[] = [
  pad(-32.3, -12.6, 6, 1.2),
  pad(-39.6, 11.6, 5, 1.3, Math.PI / 2 - 0.09),
  pad(-33.2, 21.6, 6, 1.5, -0.335 + Math.PI),
  pad(-24.3, 24.3, 6, 1.5, -0.21 + Math.PI),
];

/** Tall lamp masts with a flat canopy head. */
export const MAST_H = 8.5;
export const MASTS: Vec2[] = [[-4.4, 13], [-17.4, 1.8], [-32.8, 12.5], [-36.8, -8.6]];

/** Low bollard lights along the head of the north steps. */
export const BOLLARD_H = 0.9;
export const BOLLARDS: Vec2[] = [-18.6, -14.6, -10.6].map((z): Vec2 => [shoreX(z) - 1.2, z]);

/** Planted beds along the west edge, with a gap left open for walkers. */
export const EDGE_BED_H = 0.32;
const westX = (z: number) => -39.5 - ((z + 12) * 3) / 32.5;
const westBed = (z0: number, z1: number) => pad(westX((z0 + z1) / 2) + 0.85, (z0 + z1) / 2, z1 - z0, 1.4, Math.PI / 2 - Math.atan(3 / 32.5));
export const EDGE_BEDS: Pad[] = [westBed(-10.6, 2.6), westBed(6.2, 19.2)];

/** Litter bins. */
export const BINS: Vec2[] = [[-28.2, -15.4], [-16.2, 24.2], [-33.6, 2], [-1.5, 15.5]];

/** Wayfinding totem: position and the heading it faces. */
export const TOTEM = { x: -16.4, z: 17.6, rot: Math.PI / 2 };

/** Floodlights on the bastion rim: [x, z]. */
export const FLOODS: Vec2[] = [[1.9, 2.75], [-1.9, 2.5], [1.9, -2.75], [-1.9, -2.5], [4.9, 0]];

/** Small potted shrubs behind the cub basin. */
export const POTS: Vec2[] = Array.from({ length: 9 }, (_, i) => {
  const a = ((i - 4) / 4) * 1.25;
  return [CUB[0] + Math.cos(a) * 2.75, CUB[2] + Math.sin(a) * 2.75];
});
