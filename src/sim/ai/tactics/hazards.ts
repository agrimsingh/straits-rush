import type { Race } from '../../race/types';

/**
 * An obstacle outside the item system, in course coordinates (traffic, boats, blockers).
 * `vs` and `vd` are speeds along the route and sideways (+ left), in m/s.
 */
export interface TacticsHazard {
  id: number;
  route: number;
  s: number;
  offset: number;
  /** Lateral half extent in metres. */
  radius: number;
  vs?: number;
  vd?: number;
  /** Never overlooked (holes, solid blockers). */
  solid?: boolean;
}

export type HazardSource = readonly TacticsHazard[] | ((race: Race) => readonly TacticsHazard[]);
