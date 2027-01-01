// Supporter groups, flags and staggered reactions in the grandstands of the night circuit. `?standrig=0` leaves the crowd as it is.
import type { GameSystem, RaceSession, WorldContext } from '../../../core/world-types';

const ID = 'characters-standrig';

export default (): GameSystem => {
  let gen = 0, live: { dispose(): void } | null = null;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: ID, order: 94, inSandbox: false,
    enabled: (ctx) => ctx.params.raw.get('standrig') !== '0' && ctx.params.raw.get('stands') !== '0' && typeof document !== 'undefined',
    onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      if (ctx.quality.level < 1 || race.track.def.id !== 'marina-night') return;
      const my = gen;
      // Loaded apart so other tracks never fetch it.
      ctx.track(import('./layer').then((m) => { if (my === gen) live = m.loadLayer(race); }).catch((e) => console.warn(`[${ID}] unavailable:`, e)));
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
