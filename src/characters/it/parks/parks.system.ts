// People at leisure in parks by day. `?parks=0` turns them off.
import type { GameSystem, WorldContext } from '../../../core/world-types';
import { crowdRenderers } from '../../../world/crowds/sim/host';

type Renderer = NonNullable<ReturnType<typeof crowdRenderers.get>>;

export default (): GameSystem => {
  let live: { dispose(): void } | null = null, attach: ((r: Renderer) => { dispose(): void }) | null = null, dead = false;
  const hook = (ctx: WorldContext) => {
    const r = attach && crowdRenderers.get(ctx);
    if (r) { live = attach!(r); attach = null; }
  };
  return {
    id: 'characters-parks', order: 95, inSandbox: false,
    enabled: (ctx) => ctx.params.raw.get('parks') !== '0' && ctx.quality.level >= 1,
    async init(ctx) {
      try {
        const a = await (await import('./layer')).loadLayer(ctx);
        if (!dead) { attach = a; hook(ctx); }
      } catch (e) { console.warn('[characters-parks] unavailable:', e); }
    },
    update(_f, ctx) { if (attach) hook(ctx); },
    dispose() { dead = true; attach = null; live?.dispose(); live = null; },
  };
};
