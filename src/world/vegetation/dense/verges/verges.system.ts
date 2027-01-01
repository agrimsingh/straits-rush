import { bootTrace } from '../../../../core/bootTrace';
import type { GameSystem, RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { denseHolds, denseWanted, liveDriver } from '../gate';
import type { LayoutInput } from '../layout';
import type { Verges } from './index';
import { LOOKS, vergeLook, type Look } from './look';

const ID = 'vegetation-verges';

/** Roadside hedges and flower beds on skyline-glide and river-run. `?verges=0` turns them off. */
export default (): GameSystem => {
  let live: Verges | null = null, gen = 0, later: (() => void) | null = null;
  const win = (typeof window === 'undefined' ? {} : window) as { __verges?: unknown };
  const drop = () => { live?.dispose(); live = null; };
  const stop = () => { gen++; later = null; drop(); delete win.__verges; };
  return {
    id: ID,
    order: 90,
    inSandbox: false,
    onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      const { raw, without, only } = ctx.params, track = race.track.def.id, debug = raw.has('vegdebug');
      const look = vergeLook(raw.get('verges'), track);
      if (!ctx.inCity || typeof document === 'undefined' || budgetTier(ctx.quality) === 'low' || !denseWanted(raw)) return;
      if ((!look && !(debug && vergeLook('1', track))) || only || without.has(ID) || without.has('vegetation')) return;
      const my = gen, hold = denseHolds(ctx.params);
      const begin = async () => {
        try {
          const d = await liveDriver(hold ? 30000 : 60000);
          if (my !== gen || !d?.view) return;
          // Loaded on demand so other routes never pay for it.
          const { startVerges } = await import('./index');
          const set = async (l: Look | null, given?: LayoutInput) => {
            drop();
            if (!l) return null;
            const v = await startVerges(ctx, race, d, l, () => my === gen, given);
            if (my !== gen) { v?.dispose(); return null; }
            live = v;
            return v?.stats() ?? null;
          };
          if (look) await set(look);
          if (debug && my === gen) win.__verges = {
            set: (name: string | Partial<Look>, given?: LayoutInput) => set(typeof name === 'string' ? LOOKS[name] ?? null : { ...LOOKS['1'], ...name }, given),
            show: (on: boolean) => live?.setActive(on), stats: () => live?.stats() ?? null, tune: (t: Look['day']) => live?.tune(t),
          };
        } catch (e) { console.warn(`[${ID}] disabled:`, e); }
      };
      if (hold) return ctx.track(begin());
      // The pack is larger than the allowance before play, so live play fetches it once boot is over.
      later = () => { void ctx.track(begin()); };
    },
    lateUpdate() { if (later && !bootTrace.on) { const go = later; later = null; go(); } },
    onRaceEnd: stop,
    dispose: stop,
  };
};
