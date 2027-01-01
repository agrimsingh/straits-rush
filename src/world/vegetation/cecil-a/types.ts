import type { SpeciesId } from '../core/catalog';

/** A spot beside the route: metres along it, side (1 left, -1 right) and metres outside the barrier. */
export interface Spot {
  s: number; side: 1 | -1; e: number;
  /** World position, for ground off the route such as the far side of a junction. */
  xz?: [number, number];
}

export interface Tree extends Spot {
  sp: SpeciesId;
  /** Model variant. */
  v: number;
  /** Height and crown width in metres. */
  h: number;
  c: number;
  /** Direction the crown leans, in degrees from straight ahead toward the road. */
  lean?: number;
  /** Metres above the road surface the trunk stands. */
  up?: number;
  /** Index into `drop` of the standing tree this one replaces. It stands only while that tree would. */
  from?: number;
  /** Furthest the trunk may step along the route to keep clear of spectators. Default 2. */
  give?: number;
}

/** A standing tree or palm taken out. */
export interface Drop extends Spot {
  /** Whether another authored layer planted it, so it is only taken out while that layer runs. */
  own?: boolean;
}

export interface Plan {
  drop: Drop[];
  trees: Tree[];
}
