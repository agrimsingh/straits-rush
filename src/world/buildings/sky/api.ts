// Hand-fitted skyline models. Every file in `sky/towers/` and `sky/horizon/` registers itself through its default export.
// Generators run in workers: no DOM, no three.js, no Math.random.
import type { BuildCtx } from '../core/kit';
import type { Sink } from '../core/sink';
import type { Building, GroundPlan, Part } from '../core/types';

export interface TowerModel {
  /** Building ids this model draws. */
  ids: string[];
  /**
   * Draws `ctx.parts` at `ctx.lod` (0, 1 or 2). A building whose parts use several kits, or several grounded
   * parts, is drawn in more than one call. `base()` draws the same parts with the usual kit.
   */
  build(ctx: BuildCtx, base: () => void): void;
  /** Optional ground plan; collision and frontages follow it. */
  plan?(b: Building, part: Part): GroundPlan;
  /** Keep core's automatic close relief. Off by default. */
  autoRelief?: boolean;
}

/** One far-field block: [x, z, w, d, rot, h, residential]. */
export type FarRow = number[];

export interface HorizonSector {
  /** Whether this sector replaces the generic block for `row`. */
  owns(row: FarRow): boolean;
  /** Draws the owned rows of one quadrant of the horizon. Ground is y = 4; `g.groundY` is set to it. */
  build(g: Sink, rows: FarRow[]): void;
}

export const tower = (m: TowerModel) => m;
export const sector = (s: HorizonSector) => s;
