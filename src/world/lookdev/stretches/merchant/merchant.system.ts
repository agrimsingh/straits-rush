import type { GameSystem } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import type { Stretch } from '../../stretch/build';
import { MERCHANT, SYSTEM, dressesMerchant } from './plan';

/** Eu Tong Sen Street and Merchant Road toward Clarke Quay. */
export default (): GameSystem => {
  let live: Stretch | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: SYSTEM, order: 30, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      if (race.track.def.id !== MERCHANT.track) return;
      const t = trackOf(race.track), my = gen;
      if (!t || !(await dressesMerchant(ctx))) return;
      try {
        // Loaded on demand so other routes never pay for it.
        const s = await (await import('./build')).buildMerchant(ctx, race, t);
        if (my !== gen) { s.dispose(); return; }
        live = s;
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); }
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
