// Candid 3D visitors on the Marina Bay promenade at night. `?promenade=0` keeps the stock crowd.
import { deferring, Later, ROAM } from '../../../perf/mem/crowds/defer';
import type { GameSystem, WorldContext } from '../../../core/world-types';
import type { RenderSystem } from '../../../render/lighting/shared';
import { crowdRenderers } from '../../../world/crowds/sim/host';

const ID = 'characters-promenade';
type Live = { expose(): void; dispose(): void };

export default (): GameSystem => {
  let live: Live | null = null, attach: ((r: NonNullable<ReturnType<typeof crowdRenderers.get>>) => Live) | null = null, dead = false;
  let later: Later | null = null;
  let sys: RenderSystem | null = null, list: RenderSystem[] | null = null;
  const hook = (ctx: WorldContext) => {
    const r = attach && (later ? later.renderer() : crowdRenderers.get(ctx));
    if (!r) return;
    live = attach!(r); attach = null;
    list = ctx.services.get<{ pipeline: { systems: RenderSystem[] } }>('render')?.pipeline?.systems ?? null;
    sys = { name: ID, init() {}, update() {}, preRender: () => live?.expose() };
    list?.push(sys);
  };
  const load = async (ctx: WorldContext) => {
      try {
        const { loadLayer } = await import('./layer');
        const a = await loadLayer(ctx);
        if (dead) return;
        attach = a; hook(ctx);
      } catch (e) { console.warn(`[${ID}] unavailable:`, e); }
  };
  return {
    id: ID, order: 95, inSandbox: false,
    enabled: (ctx) => ctx.params.raw.get('promenade') !== '0' && ctx.quality.level >= 1,
    async init(ctx) {
      if (deferring(ctx)) { later = new Later(ctx, 'promenade', ROAM, () => load(ctx)); return; }
      await load(ctx);
    },
    onRaceStart(race) { return later?.start(race); },
    update(_f, ctx) {
      later?.update();
      if (attach) hook(ctx);
      else if (sys && list && list[list.length - 1] !== sys) { const i = list.indexOf(sys); if (i >= 0) { list.splice(i, 1); list.push(sys); } }
    },
    dispose() {
      dead = true; attach = null; live?.dispose(); live = null; later?.dispose();
      const i = sys && list ? list.indexOf(sys) : -1;
      if (i >= 0) list!.splice(i, 1);
      sys = list = null;
    },
  };
};
