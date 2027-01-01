// Candid 3D visitors on the Marina Bay promenade at night. `?promenade=0` keeps the stock crowd.
import type { GameSystem, WorldContext } from '../../../core/world-types';
import type { RenderSystem } from '../../../render/lighting/shared';
import { crowdRenderers } from '../../../world/crowds/sim/host';

const ID = 'characters-promenade';
type Live = { expose(): void; dispose(): void };

export default (): GameSystem => {
  let live: Live | null = null, attach: ((r: NonNullable<ReturnType<typeof crowdRenderers.get>>) => Live) | null = null, dead = false;
  let sys: RenderSystem | null = null, list: RenderSystem[] | null = null;
  const hook = (ctx: WorldContext) => {
    const r = attach && crowdRenderers.get(ctx);
    if (!r) return;
    live = attach!(r); attach = null;
    list = ctx.services.get<{ pipeline: { systems: RenderSystem[] } }>('render')?.pipeline?.systems ?? null;
    sys = { name: ID, init() {}, update() {}, preRender: () => live?.expose() };
    list?.push(sys);
  };
  return {
    id: ID, order: 95, inSandbox: false,
    enabled: (ctx) => ctx.params.raw.get('promenade') !== '0' && ctx.quality.level >= 1,
    async init(ctx) {
      try {
        const { loadLayer } = await import('./layer');
        const a = await loadLayer(ctx);
        if (dead) return;
        attach = a; hook(ctx);
      } catch (e) { console.warn(`[${ID}] unavailable:`, e); }
    },
    update(_f, ctx) {
      if (attach) hook(ctx);
      else if (sys && list && list[list.length - 1] !== sys) { const i = list.indexOf(sys); if (i >= 0) { list.splice(i, 1); list.push(sys); } }
    },
    dispose() {
      dead = true; attach = null; live?.dispose(); live = null;
      const i = sys && list ? list.indexOf(sys) : -1;
      if (i >= 0) list!.splice(i, 1);
      sys = list = null;
    },
  };
};
