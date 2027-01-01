import type { SpeciesId } from '../core/catalog';

/** 1 left of travel, -1 right. */
export type Side = 1 | -1;

/** One tree or palm set by hand beside the route. */
export interface Tree {
  /** Metres along the route, side and metres outside the barrier. */
  s: number; side: Side; e: number;
  /** World position, for ground off the route. `s` and `side` then give the direction it is seen from. */
  xz?: [number, number];
  sp: SpeciesId;
  /** Model variant. */
  v: number;
  /** Height and crown width in metres. */
  h: number; c: number;
  /** Direction the crown leans, in degrees from straight ahead toward the road. Default 70. */
  lean?: number;
  /** Metres above the road the trunk stands. Default: the ground there. */
  up?: number;
  /** Take the grown model inside a stretch that keeps the earlier ones. */
  grown?: boolean;
  /** Furthest the trunk may step to keep clear of spectators. Default 2. */
  give?: number;
  /** Fill light, as `PlantSpec.indoor`. */
  glow?: number;
}

/** Ground where standing trees give way: [s0, s1, side, e0, e1]. */
export type Area = [number, number, Side, number, number];

export interface Plan {
  /** Stretch of route the plan covers. */
  span: [number, number];
  /** City trees inside these areas give way. */
  clear: Area[];
  /** Whether trees other layers planted give way inside `clear` too. */
  owned?: boolean;
  /** Single trees taken out, by world position. */
  drop?: [number, number][];
  /** Single trees inside `clear` that stay, by world position. */
  keep?: [number, number][];
  trees: Tree[];
  /** Spectators surveyed beside the stretch as [s, side, e], for groups that load after the race starts. */
  fans?: [number, Side, number][];
}
