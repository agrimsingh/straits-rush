/** The part of the replanted night stretch that loads before play. `?nightformb=0` turns it off; `?nightformb=flyer` keeps only the Flyer stretch. */
import type { WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';

export const SYSTEM = 'vegetation-nightform-b';
export const TRACK = 'marina-night';
/** Route metres on the Flyer loop whose trees are replanted here. */
export const FLYER_SPAN: [number, number] = [4000, 4262];
/** Route metres beside War Memorial Park. */
export const RAFFLES_SPAN: [number, number] = [280, 450];

type V = [number, number, number];
/** What a dressed stretch hands over when it leaves its trees to this one. */
export interface Handover {
  lamps: { p: V; dir?: V; k: number }[];
  /** Free metres outside the barrier. */
  free(s: number, side: number): number;
  /** Height of the footway beside the barrier. */
  footY(s: number, side: number): number;
  /** Clear height under any deck near [a, b]. */
  headroom(a: number, b: number, pad?: number): number;
}
export const handover: { flyer: Handover | null } = { flyer: null };

/** Ground other layers take, where replanted trees give way. */
export const taken = { tests: new Set<(x: number, z: number) => boolean>(), version: 0 };
/** Keeps replanted trees off the ground `test` covers. Returns the undo. */
export function takeGround(test: (x: number, z: number) => boolean): () => void {
  taken.tests.add(test); taken.version++;
  return () => { taken.tests.delete(test); taken.version++; };
}

export const nightformBOn = (ctx: Pick<WorldContext, 'params' | 'quality'>) =>
  typeof document !== 'undefined' && !['0', 'off', 'false'].includes(ctx.params.raw.get('nightformb') ?? '') &&
  budgetTier(ctx.quality) !== 'low' && !ctx.params.only && !ctx.params.without?.has(SYSTEM) && !ctx.params.without?.has('vegetation');
