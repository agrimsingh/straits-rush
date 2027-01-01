import type { GameSystem } from '../../../../core/world-types';
import type { Built } from './build';

const ID = 'lookdev-sky-quay-c';

/** Photo-fitted Chevron House, The Arcade and neighbours. `?sky.quay-c=0` turns it off. */
export default (): GameSystem => {
  let live: Built | null = null, gen = 0, started = false;
  const stop = () => { gen++; live?.dispose(); live = null; started = false; };
  return {
    id: ID, order: 33, inSandbox: false,
    async onRaceStart(_race, ctx) {
      stop();
      const v = ctx.params.raw.get('sky.quay-c');
      if (v === '0' || !ctx.inCity || typeof document === 'undefined' || ctx.params.without.has(ID) || ctx.params.only) return;
      started = true;
      const my = gen;
      try {
        const s = await ctx.track(import('./build').then((m) => m.build(ctx, v ?? '')));
        if (!s) return;
        if (my !== gen) { s.dispose(); return; }
        live = s;
        (window as unknown as Record<string, unknown>).__quayC = s;
      } catch (e) { console.warn(`[${ID}] disabled:`, e); }
    },
    lateUpdate(_f, ctx) { if (started) live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
