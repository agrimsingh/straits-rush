// Commuters waiting, queuing and sitting in MRT stations and at bus stops. `?commuters=0` turns them off.
import type { GameSystem } from '../../../core/world-types';
import { crowdRenderers } from '../../../world/crowds/sim/host';

export default (): GameSystem => {
  let live: { dispose(): void } | null = null, asked = false, dead = false;
  return {
    id: 'characters-commuters', order: 96, inSandbox: false,
    enabled: (ctx) => ctx.params.raw.get('commuters') !== '0' && ctx.quality.level >= 1 && typeof document !== 'undefined',
    update(_f, ctx) {
      if (asked || !crowdRenderers.get(ctx)) return;
      asked = true;
      ctx.track(import('./layer').then(({ attach }) => {
        const r = crowdRenderers.get(ctx);
        if (r && !dead) live = attach(ctx, r);
      }, (e) => console.warn('[commuters] unavailable:', e)));
    },
    dispose() { dead = true; live?.dispose(); live = null; },
  };
};
