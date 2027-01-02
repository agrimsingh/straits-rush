// Candid 3D people out at night on the quays, in Chinatown and in the Gardens. `?nightwalk=0` keeps the stock crowd.
import { deferring, ROAM } from '../../../perf/mem/crowds/defer';
import type { GameSystem, WorldContext } from '../../../core/world-types';
import type { RenderSystem } from '../../../render/lighting/shared';
import { crowdRenderers } from '../../../world/crowds/sim/host';
import { duskgap } from '../duskgap/clock';
import { areaNear } from './areas';

const ID = 'characters-nightwalk';
type Live = { expose(): void; dispose(): void };

export default (): GameSystem => {
  let live: Live | null = null, attach: ((r: NonNullable<ReturnType<typeof crowdRenderers.get>>) => Live) | null = null, dead = false, asked = false, wait = 0;
  let sys: RenderSystem | null = null, list: RenderSystem[] | null = null;
  const hook = (ctx: WorldContext) => {
    const r = attach && crowdRenderers.get(ctx);
    if (!r) return;
    live = attach!(r); attach = null;
    list = ctx.services.get<{ pipeline: { systems: RenderSystem[] } }>('render')?.pipeline?.systems ?? null;
    sys = { name: ID, init() {}, update() {}, preRender: () => live?.expose() };
    list?.push(sys);
  };
  // The pack is fetched only once the camera comes near one of the areas.
  const fetchPack = async (ctx: WorldContext) => {
    asked = true;
    try {
      const { loadLayer } = await import('./layer');
      const a = await loadLayer(ctx);
      if (dead) return;
      attach = a; hook(ctx);
    } catch (e) { console.warn(`[${ID}] unavailable:`, e); }
  };
  return {
    id: ID, order: 95, inSandbox: false,
    enabled: (ctx) => ctx.params.raw.get('nightwalk') !== '0' && ctx.quality.level >= 1,
    update(_f, ctx) {
      if (!asked) {
        if (wait-- > 0) return;
        wait = 15;
        const e = ctx.camera.position;
        if (ctx.env.night > (duskgap.on ? 0.1 : 0.3) && areaNear(e.x, e.z, 400) && (!deferring(ctx) || ROAM.now!(ctx))) void fetchPack(ctx);
      } else if (attach) hook(ctx);
      else if (sys && list) {
        // Stay behind the other render systems, beside the promenade layer that wants the same.
        const n = list.length, tail = list[n - 1];
        if (tail !== sys && !(list[n - 2] === sys && tail?.name === 'characters-promenade')) { const i = list.indexOf(sys); if (i >= 0) { list.splice(i, 1); list.push(sys); } }
      }
    },
    dispose() {
      dead = true; attach = null; live?.dispose(); live = null;
      const i = sys && list ? list.indexOf(sys) : -1;
      if (i >= 0) list!.splice(i, 1);
      sys = list = null;
    },
  };
};
