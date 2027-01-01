// Photo-fitted replacement for Riverside Point on river-run. `?sky.riverside-1=0` restores the kit building.
import type { GameSystem } from '../../../../core/world-types';
import type { Live } from './build';

const ID = 'lookdev-sky-riverside-1';
/** The only route that passes the building. */
const TRACK = 'river-run';

export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: ID, order: 25, inSandbox: false,
    enabled: (ctx) => typeof document !== 'undefined' && ctx.params.raw.get('sky.riverside-1') !== '0',
    async onRaceStart(race, ctx) {
      stop();
      if (race.track.def.id !== TRACK || !ctx.inCity) return;
      const my = gen;
      try {
        // Loaded on demand so other routes never load or compile its shader.
        const { build } = await import('./build');
        if (my === gen) live = build(ctx, ID);
      } catch (e) { console.warn(`[${ID}] disabled:`, e); }
    },
    lateUpdate(_f, ctx) { live?.update(ctx); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
