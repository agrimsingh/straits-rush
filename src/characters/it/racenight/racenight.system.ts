// Fills the curved grandstand and bleachers around the carousel of marina-night. `?it.racenight=0` keeps the sparse crowd.
import type { GameSystem, RaceSession, WorldContext } from '../../../core/world-types';

const ID = 'characters-it-racenight';

export default (): GameSystem => {
  let gen = 0, live: { sync(): void; dispose(): void } | null = null;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: ID, order: 96, inSandbox: false,
    enabled: (ctx) => ctx.params.raw.get('it.racenight') !== '0' && ctx.params.raw.get('stands') !== '0' && typeof document !== 'undefined',
    onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      if (ctx.quality.level < 1 || race.track.def.id !== 'marina-night') return;
      const my = gen;
      // Loaded apart so other tracks never fetch it.
      ctx.track(import('./layer').then((m) => { if (my === gen) live = m.loadLayer(ctx, race, ctx.params.raw.get('it.racenight') === 'dev'); }).catch((e) => console.warn(`[${ID}] unavailable:`, e)));
    },
    update() { live?.sync(); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
