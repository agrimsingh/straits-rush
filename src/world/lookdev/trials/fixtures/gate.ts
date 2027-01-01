// Where and when the floodlit circuit applies.
import type { WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { sunPosition } from '../../../../render/sky/astro';

export const SYSTEM = 'lookdev-trial-fixtures';
export interface Span { s0: number; s1: number }
export interface Side extends Span { side: number }
export interface RunDef extends Span {
  /** Stretches kept free of tall planting so a landmark stays in view. */
  vistas?: Side[];
  /** Metres of road surface laid before and after the run to meet a neighbouring surface. */
  meet?: [number, number];
}
/** Runs dressed by this system, per track. */
export const RUNS: Record<string, RunDef> = {
  // The Fullerton's colonnade stands open behind the approach from Esplanade Bridge.
  'marina-night': { s0: 782, s1: 1293, vistas: [{ s0: 1000, s1: 1110, side: -1 }], meet: [2, 1] },
};

/** `?fixtures=0` turns the system off. The low tier keeps the game's own dressing. */
export const enabled = (ctx: Pick<WorldContext, 'params' | 'quality'>) => typeof document !== 'undefined' && ctx.params.raw.get('fixtures') !== '0' && budgetTier(ctx.quality) !== 'low' && !ctx.params.only;

/** Sun height below which the shared night look is fully in. */
export const DARK = -0.14;
/** Read from the clock, which is set before the sky has caught up. 363 is the render clock's default day. */
export const isNight = (hours: number, dayOfYear = 363) => sunPosition(hours, dayOfYear).y < DARK;

/** Metres outside each end over which exposure and grade ease in. */
export const BLEND = 70;
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Share of the circuit's exposure at a point `s` along the route and `outside` metres off the road. */
export const weight = (r: Span, s: number, outside: number) => (1 - ss(0, BLEND, Math.max(r.s0 - s, s - r.s1))) * (1 - ss(50, 90, outside));
