import type { GameSystem, RaceSession, WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import { trackOf, type Track } from '../../../sim/track';
import { liveDriver } from '../dense/gate';
import type { VegDriver } from '../runtime/driver';
import { StreetFit } from './fit';
import type { Plan } from './types';

export interface Fitted { readonly stats: object; refresh?(): void; dispose(): void }

export interface Fix<P> {
  /** Name of the fix. `?<name>=0` turns it off. */
  name: string;
  track: string;
  plan: P;
  make(p: P, ctx: WorldContext, d: VegDriver, t: Track, race: RaceSession): Fitted;
}

export const street = (p: Plan, ctx: WorldContext, d: VegDriver, t: Track) => new StreetFit(ctx, d, t, p);

/**
 * A game system that lays one hand-fitted stretch at race start. With `?vegdebug` or `?<name>=dev`,
 * `window.__sm[<name>].set(on)` switches it in the running page.
 */
export function fixSystem<P>(fix: Fix<P>): GameSystem {
  const ID = `vegetation-${fix.name}`;
  let live: Fitted | null = null, gen = 0, wait = 0;
  const win = (typeof window === 'undefined' ? {} : window) as { __sm?: Record<string, unknown> };
  const stop = () => { gen++; live?.dispose(); live = null; if (win.__sm) delete win.__sm[fix.name]; };
  return {
    id: ID,
    // After the race dressing, the authored stretches and the other planting layers.
    order: 94,
    inSandbox: false,
    onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      const { raw, without, only } = ctx.params, flag = raw.get(fix.name), debug = raw.has('vegdebug') || flag === 'dev', on = flag !== '0';
      if (race.track.def.id !== fix.track || !ctx.inCity || budgetTier(ctx.quality) === 'low' || typeof document === 'undefined') return;
      if (only || without.has(ID) || without.has('vegetation') || !ctx.services.get('vegetation')) return;
      const t = trackOf(race.track);
      if ((!on && !debug) || !t) return;
      const my = gen, hold = ctx.params.manual || raw.get('perf') === 'bench';
      const job = liveDriver(hold ? 15000 : 60000).then((d) => {
        if (my !== gen || !d?.view) return;
        const set = (p: P | boolean | null = true) => {
          live?.dispose();
          live = p ? fix.make(p === true ? fix.plan : p, ctx, d, t, race) : null;
          return live?.stats ?? null;
        };
        if (on) set();
        if (debug) (win.__sm ??= {})[fix.name] = { set, stats: () => live?.stats ?? null, plan: fix.plan };
      }).catch((e) => console.warn(`[${fix.name}] unavailable`, e));
      if (hold) return ctx.track(job);
    },
    update(f, ctx) {
      if (!live || ((wait -= f.dt) > 0 && !ctx.params.manual)) return;
      wait = 1;
      live.refresh?.();
    },
    onRaceEnd: stop,
    dispose: stop,
  };
}
