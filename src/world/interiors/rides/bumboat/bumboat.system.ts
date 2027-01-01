import type { GameSystem } from '../../../../core/world-types';
import type { ExploreService } from '../../../../explore/api';
import type { BumboatRide } from './ride';

type Debug = ReturnType<BumboatRide['debug']>;

/** Rideable bumboat in free roam. Nothing is loaded outside it. */
export default (): GameSystem => {
  let ride: BumboatRide | null = null, gen = 0;
  const stop = () => { gen++; ride?.dispose(); ride = null; };
  return {
    id: 'bumboat', order: 5, inSandbox: false,
    init(ctx) { ctx.services.provide('bumboat', { get active() { return !!ride; }, debug: (): Debug | null => ride?.debug() ?? null }); },
    async onRaceStart(race, ctx) {
      stop();
      const mode = String(race.sim.config.mode ?? race.config.mode ?? '');
      if (!race.track.def.inCity || (mode !== 'freeroam' && mode !== 'lepak_cruise')) return;
      const ex = ctx.services.get<ExploreService>('explore');
      if (!ex?.active) return;
      const g = gen, { BumboatRide } = await import('./ride');
      if (g === gen) ride = new BumboatRide(ctx, ex, race);
    },
    update(f) { ride?.update(f); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
