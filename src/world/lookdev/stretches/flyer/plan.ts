// The Flyer loop of marina-night, from Republic Turn to the start of the home straight.
import type { WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';

export const SYSTEM = 'lookdev-stretch-flyer';
export const TRACK = 'marina-night';
export const ASSETS = 'lookdev/flyer/';
/** Starts just past the merge of the Temasek shortcut. */
export const S0 = 3934, S1 = 4350;
/** Metres over which the road surface fades in and out. */
export const FADE = 12;
/** Singapore Flyer Car Park, rebuilt on its own footprint. */
export const CARPARK = 'w172474137';
/** The lighting truss keeps to the inside of the bends, leaving the Flyer in view. */
export const TRUSS_SIDE = -1;
export const GANTRIES = [4132];
/** Trees the photographs show on the lawn before the car park, where the city planting has few: [s, metres outside the barrier]. */
export const VERGE_TREES: [number, number][] = [[4062, 6.6], [4084, 6.8], [4104, 7.2], [4126, 7.6], [4178, 9]];

export const enabled = (ctx: WorldContext) => typeof document !== 'undefined' && ctx.inCity && budgetTier(ctx.quality) !== 'low' && !ctx.params.without.has(SYSTEM) && !ctx.params.only;

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Weight of the stretch's exposure and grade for a camera at route distance s. */
export const gradeAt = (s: number, outside: number) => ss(S0 - 90, S0, s) * (1 - ss(S1, S1 + 90, s)) * (1 - ss(40, 100, outside));
