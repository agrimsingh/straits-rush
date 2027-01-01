/**
 * Hand-composed trees and palms on Maxwell Road, chinatown-sprint s 1065–1190 (corridor survey cs-08): an open
 * junction, palms, tall trees over the staked young trees before Maxwell Food Centre, a tree by the crossing signs
 * and a spreading tree at the URA Centre corner. `e` is metres outside the barrier; side 1 is left. Pure data.
 */
import type { SpeciesId } from '../core/catalog';

export const S0 = 1064, S1 = 1204;
export type Side = 1 | -1;

/** [s, e, species, variant, height, crown, turn in degrees from leaning toward the road, fill light] */
export type Tree = [number, number, SpeciesId, number, number, number, number, number?];
/** [s0, s1, side, e0, e1] */
export type Area = [number, number, Side, number, number];

export interface Plan {
  left: Tree[];
  /** Where standing trees give way. Staked young trees stay unless one of these trunks stands within `gap` metres. */
  clear: Area[];
  gap: number;
}

const SPREAD: SpeciesId = 'hero-spreading-tree', FLAME: SpeciesId = 'yellow-flame', PALM: SpeciesId = 'alexandra-palm';

export const PLAN: Plan = {
  left: [
    // A moderate tree on the island keeps the skyline over the junction open.
    [1067.4, 7.3, FLAME, 1, 11, 9, 30],
    // Palms before the food centre.
    [1090, 7.4, PALM, 0, 11, 5.8, 0, 0.25],
    [1092.2, 8.4, PALM, 1, 9.5, 5.4, 120, 0.25],
    // Three tall trees before the food centre, rising away from the junction.
    [1106, 3.7, FLAME, 1, 15, 11.5, 0],
    [1123, 3.7, SPREAD, 1, 16, 12.5, 0],
    [1137, 3.7, FLAME, 1, 16.5, 13, 60],
    // A smaller tree at the end of the verge.
    [1150, 7.5, FLAME, 1, 13, 10.5, 0],
    // The tree by the crossing signs, and the spreading tree at the URA Centre corner.
    [1164.9, 3.6, SPREAD, 1, 9.5, 7.5, -40, 0.25],
    [1183.5, 2.4, SPREAD, 1, 12, 9, 0, 0.375],
  ],
  clear: [[1065, 1090, 1, -1, 10], [1095, 1170, 1, -1, 12], [1170, 1190, 1, -1, 14]],
  gap: 3.5,
};

/** Height of the soil above the road where the streetscape laid beds, or null elsewhere. */
export function soilAt(s: number, side: Side, e: number): number | null {
  if (side < 0) return null;
  if (s >= 1084 && s <= 1157 && e >= 0.3 && e <= 4.2) return 0.14;
  if (s >= 1086 && s <= 1154 && e >= 6.3 && e <= 9.7) return 0.3;
  if (s >= 1179 && s <= 1200 && e >= 0.3 && e <= 2.7) return 0.3;
  return null;
}
