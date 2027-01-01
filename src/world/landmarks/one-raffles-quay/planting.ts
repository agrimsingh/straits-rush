// Forecourt trees and beds for the vegetation system, in the landmark frame.
import type { Vec3 } from '../_kit/meta';
import { BEDS, FRAME, south } from './layout';

const tree = (species: string, x: number, z: number, height: number, crown: number) => ({ species, position: [x, 0.05, z] as Vec3, height, crown });
const sTree = (species: string, x: number, z: number, height: number, crown: number) => { const [a, b] = south(x, z); return tree(species, a, b, height, crown); };

export default {
  frame: FRAME,
  plants: [
    tree('bucida', -24, -23.4, 8, 5),
    tree('bucida', -14, -25, 8, 5),
    tree('bucida', 12, -30, 8, 5.5),
    tree('bucida', 19, -31, 8.5, 5.5),
    tree('tembusu', 28, -23, 11, 7),
    tree('sea-almond', -63, -11, 10, 7),
    tree('sea-almond', -71, -7.2, 10, 7),
    sTree('bucida', -6, -29.5, 8, 5),
    sTree('bucida', -18, -29.5, 8, 5),
    sTree('sea-almond', -34, 2, 10, 7),
    sTree('sea-almond', -34, 18, 11, 7),
    tree('tembusu', -33, 44, 11, 7),
    tree('yellow-flame', -42, 48, 10, 7),
  ],
  lines: BEDS.map(([ax, az, bx, bz]) => ({ species: 'bed-layered', points: [[ax, 0.4, az], [bx, 0.4, bz]] as Vec3[] })),
};
