import type { GameSystem } from '../../core/world-types';
import type { ExploreService } from '../../explore/api';

/** Visible player in third person. `?avatar=0` disables; `?look=a|b|c`, `?avatarSet=` and `?pace=` tune it. */
export default (): GameSystem => {
  let host: { dispose(): void } | null = null, gen = 0;
  const stop = () => { gen++; host?.dispose(); host = null; };
  return {
    id: 'characters-avatar',
    order: 5,
    inSandbox: false,
    enabled: (ctx) => ctx.params.raw.get('avatar') !== '0',
    onRaceStart(_race, ctx) {
      stop();
      const ex = ctx.services.get<ExploreService>('explore');
      if (!ex?.active || !ex.setViewRig) return;
      const my = gen;
      const job = import('./host').then((m) => m.attach(ctx, ex)).then((h) => {
        if (my !== gen) h?.dispose(); else host = h;
      }).catch((e) => console.warn('[avatar]', e));
      if (ctx.params.raw.get('pov') === 'third') ctx.track(job);
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
