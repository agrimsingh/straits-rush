// Raffles Avenue start straight. Light enough for the track view to import.
import type { WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Ctx } from '../../../trackside/ctx';
import type { DressingMeta } from '../../../trackside/types';
import type { Built } from './dress';

export const SYSTEM = 'lookdev-stretch-raffles';
export const TRACK = 'marina-night';
export const S0 = 0, S1 = 300;
/** The kit keeps its own walls and start gantry for the first metres. */
export const EDGE0 = 4;
/** Start of Raffles Bend: a guarded wall outside and a race kerb inside. */
export const GUARD0 = 246;

export function enabled(ctx: WorldContext) {
  return typeof document !== 'undefined' && budgetTier(ctx.quality) !== 'low' && !ctx.params.without.has(SYSTEM) && !ctx.params.only && !!ctx.services.get('render') && ctx.inCity;
}

/** Hand this stretch's edges, lighting and crowds over from the shared kit. */
export function clearFor(base: DressingMeta | undefined, meta: DressingMeta): DressingMeta {
  const atStart = (at: unknown) => typeof at === 'object' && at !== null && (at as { at?: unknown }).at === 'start';
  return {
    ...meta,
    // Replaced by an open stand further from the Marina Square canopy.
    stands: (meta.stands ?? base?.stands ?? []).filter((s) => !atStart(s.at)),
    spans: [
      ...(meta.spans ?? []),
      { from: S0, to: S1, lights: 'none', hidePaint: true, suppress: ['stands', 'crowd', 'flags', 'props'] },
      { from: EDGE0, to: S1, suppress: ['barriers', 'markers', 'signs', 'gantries'] },
      { from: EDGE0, to: S1, side: 'right', suppress: ['kerbs'] },
    ],
  };
}

/** What the track view built for the current race. */
export const handoff: { built: Built | null } = { built: null };

/** Prepare the generation-time part. Null when the stretch is off. */
export async function prepare(ctx: WorldContext, base: DressingMeta | undefined, meta: DressingMeta) {
  handoff.built = null;
  if (!enabled(ctx)) return null;
  const { dressRaffles } = await import('./dress');
  const rich = budgetTier(ctx.quality) !== 'medium';
  return {
    meta: clearFor(base, meta),
    span: [S0, S1] as [number, number],
    dress(c: Ctx, tree?: (x: number, z: number, r: number) => boolean) { handoff.built = dressRaffles(c, { rich, tree }); },
  };
}
