import type { GameSystem } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import type { Trackside } from '../../../trackside/types';
import type { Live } from './build';
import { SYSTEM, TRACK, enabled, handoff } from './plan';

/** Street surface, edges, floodlighting and kart grounding on the Raffles Avenue start straight. */
export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: SYSTEM, order: 31, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      if (race.track.def.id !== TRACK || !enabled(ctx)) return;
      const t = trackOf(race.track), kit = ctx.services.get('trackside') as Trackside | undefined, built = handoff.built;
      if (!t || !kit || !built) return;
      const my = gen;
      try {
        const s = await (await import('./build')).buildRaffles(ctx, race, t, kit, built);
        if (my !== gen) { s.dispose(); return; }
        live = s;
        (window as unknown as Record<string, unknown>).__raffles = s.stats;
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); }
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
