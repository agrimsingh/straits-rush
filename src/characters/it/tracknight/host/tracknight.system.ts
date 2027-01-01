// Dusk and night trackside spectators. `?tracknight=0` turns them off; `?tracknight=<url of a pack>` loads another pack.
import type { GameSystem, RaceSession, WorldContext } from '../../../../core/world-types';
import type { RenderSystem } from '../../../../render/lighting/shared';
import type { CrowdRenderer } from '../../../../world/crowds/shared/contract';
import { crowdRenderers } from '../../../../world/crowds/sim/host';

import { afterDusk, TRACKS } from './plan';

const ID = 'characters-tracknight';

export default (): GameSystem => {
  let gen = 0, live: { expose(): void; dispose(): void } | null = null, attach: ((r: CrowdRenderer) => NonNullable<typeof live>) | null = null;
  let sys: RenderSystem | null = null, list: RenderSystem[] | null = null;
  const stop = () => {
    gen++; attach = null; live?.dispose(); live = null;
    const i = sys && list ? list.indexOf(sys) : -1;
    if (i >= 0) list!.splice(i, 1);
    sys = list = null;
  };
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
    enabled: (ctx) => ctx.params.raw.get('tracknight') !== '0',
    async onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      if (ctx.quality.level < 1 || !TRACKS.includes(race.track.def.id) || !afterDusk(ctx.env.timeOfDay)) return;
      const my = gen;
      try {
        const { loadCrowd } = await import('./host');
        const a = await loadCrowd(ctx, race, ctx.params.raw.get('tracknight') ?? '');
        if (my !== gen || !a) return;
        attach = a; hook(ctx);
      } catch (e) { console.warn(`[${ID}] unavailable:`, e); }
    },
    update(_f, ctx) {
      if (attach) hook(ctx);
      // Stay behind systems added later, such as the circuit's grade. Other crowd layers may follow.
      else if (sys && list && list[list.length - 1] !== sys) {
        const i = list.indexOf(sys);
        if (i >= 0 && list.slice(i + 1).some((o) => !o.name?.startsWith('characters-'))) { list.splice(i, 1); list.push(sys); }
      }
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
