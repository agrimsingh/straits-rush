/** Chooses the pedestrians' layer once the first session's time of day is known. */
import type { QualitySettings } from '../../../core/quality';
import type { WorldContext } from '../../../core/world-types';
import type { NearLayer } from '../../../characters/shared/seam';
import { deferring, waiting } from './defer';
import { noteBootHour } from './peds';

const starters = new WeakMap<object, () => Promise<void>>();
/** Settles once the pedestrians' layer of this world is chosen. */
export const nearChosen = (ctx: object): Promise<void> | undefined => starters.get(ctx)?.();

/** Starts whatever waited for this world's first session. */
export function startNear(ctx: WorldContext) { const p = starters.get(ctx)?.(); if (p) void ctx.track(p); }

export async function nearAtStart(ctx: WorldContext, make: () => Promise<NearLayer | null>): Promise<NearLayer | null> {
  if (!deferring(ctx) || ctx.race || ctx.inCity) return make();
  let cur: NearLayer | null = null, job: Promise<void> | null = null, gone = false, quality: QualitySettings | null = null;
  noteBootHour(ctx, ctx.env?.timeOfDay ?? 12);
  waiting.pedestrians = 'waiting';
  (globalThis as { __crowdWait?: unknown }).__crowdWait = waiting;
  const start = () => (job ??= (async () => {
    waiting.pedestrians = 'loading';
    const l = await make().catch((err) => { console.warn('[characters] near layer unavailable', err); return null; });
    waiting.pedestrians = 'loaded';
    if (gone) { l?.dispose(); return; }
    cur = l; if (quality) l?.setQuality(quality);
  })());
  starters.set(ctx, start);
  return {
    get maxLod() { return cur?.maxLod ?? 1; },
    get ownShadow() { return !!cur?.ownShadow; },
    get keepTo() { return cur?.keepTo ?? 0; },
    keep: (uid, slot, d) => cur?.keep?.(uid, slot, d) ?? false,
    assign: (L) => cur?.assign?.(L) ?? null,
    begin(f) {
      if (!job && ctx.race) void ctx.track(start());
      cur?.begin(f);
    },
    dress: (uid, L, d, fresh) => cur?.dress?.(uid, L, d, fresh) ?? null,
    adjust: (g) => cur?.adjust?.(g),
    offer: (g) => (cur ? cur.offer(g) : -1),
    end: () => cur?.end() ?? 0,
    setQuality(s) { quality = s; cur?.setQuality(s); },
    dispose() { gone = true; starters.delete(ctx); cur?.dispose(); },
  };
}
