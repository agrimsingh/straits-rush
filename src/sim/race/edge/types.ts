// Shared contract for the playable edge: simulation, map, HUD and world visuals.
import type { Rect2 } from '../../../core/geo';
import type { Vec3 } from '../../../core/math';

export type EdgeKind = 'road' | 'ground' | 'water' | 'air';

/** One stretch of the collision edge. */
export interface EdgeSpan {
  id: string;
  /** Base polyline on the collision line. */
  points: Vec3[];
  /** Unit XZ normal pointing into the playable side, one per point. */
  inward: { x: number; z: number }[];
  kind: EdgeKind;
  /** True when the span crosses a road or side street. */
  crossing: boolean;
  /** True when something visible already stands on this collision. */
  dressed: boolean;
  /** Width of the crossed road, when known. */
  width?: number;
}

export interface EdgeShape {
  mode: 'roam' | 'race';
  /** Changes whenever the shape is rebuilt. */
  version: number;
  bounds: Rect2 | null;
  /** Closed XZ rings of playable area for maps, as flat [x0, z0, x1, z1, ...]. */
  rings: number[][];
  spans: EdgeSpan[];
}

export interface EdgeWarning {
  /** 0 clear .. 1 at the edge. */
  level: number;
  /** Metres to the edge, negative outside. */
  distance: number;
  /** Unit XZ direction back inside. */
  inward: { x: number; z: number };
  /** True while the player is being turned back. */
  turning: boolean;
  context: 'drive' | 'walk' | 'air';
  message: string;
}

/** `sim.services.edge`. */
export interface EdgeService {
  shape: EdgeShape;
  /** Warning for a kart, or null when clear. */
  warning(kart: number): EdgeWarning | null;
  /** Signed distance to the edge, positive inside. */
  distance(x: number, y: number, z: number): number;
  /** The nearest point safely inside the edge, for waypoints. */
  keepInside?(x: number, z: number, inset?: number): { x: number; z: number };
  /** Set while the player is out of the kart on foot or flying; `warning` then returns `w`. */
  report?(away: boolean, w?: EdgeWarning | null): void;
}
