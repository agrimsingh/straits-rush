// Seated diners as modelled 3D bodies with meals. `?dinefit=0` keeps the stock crowd.
import type { GameSystem, WorldContext } from '../../../core/world-types';
import { served } from '../../../world/crowds/shared/served';
import { crowdRenderers } from '../../../world/crowds/sim/host';
import { loadLayer } from './layer';

export default (): GameSystem => {
  let live: { dispose(): void } | null = null, attach: Awaited<ReturnType<typeof loadLayer>> = null, dead = false;
  const hook = (ctx: WorldContext) => {
    const r = attach && crowdRenderers.get(ctx);
    if (r) { live = attach!(r); attach = null; }
  };
  return {
    id: 'characters-dinefit', order: 95, inSandbox: false,
    enabled: (ctx) => ctx.params.raw.get('dinefit') !== '0' && ctx.quality.level >= 1,
    async init(ctx) {
      try {
        const a = await loadLayer(ctx);
        if (!dead) { attach = a; served.elsewhere = !!a; hook(ctx); }
      } catch (e) { served.elsewhere = false; console.warn('[dinefit] unavailable:', e); }
    },
    update(_f, ctx) { if (attach) hook(ctx); },
    dispose() { dead = true; served.elsewhere = false; attach = null; live?.dispose(); live = null; },
  };
};
