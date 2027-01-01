// Packed grandstand crowds on marina-night. `?stands=0` turns them off; `?stands=<look>` picks a look.
import type { GameSystem, RaceSession, WorldContext } from '../../../core/world-types';
import type { RenderSystem } from '../../../render/lighting/shared';
import type { CrowdSim } from '../../../world/crowds/sim/crowd';
import type { CrowdRenderer } from '../../../world/crowds/shared/contract';
import type { loadStands } from './host';

const ID = 'characters-it-stands';

export default (): GameSystem => {
  let gen = 0, live: { expose(): void; dispose(): void } | null = null, attach: Awaited<ReturnType<typeof loadStands>> | null = null;
  let sys: RenderSystem | null = null, list: RenderSystem[] | null = null, renderers: WeakMap<WorldContext, CrowdRenderer> | null = null;
  const stop = () => {
    gen++; attach = null; live?.dispose(); live = null;
    const i = sys && list ? list.indexOf(sys) : -1;
    if (i >= 0) list!.splice(i, 1);
    sys = list = null;
  };
  const hook = (ctx: WorldContext) => {
    const r = attach && renderers?.get(ctx), h = (globalThis as { __crowds?: { host?: { ctx: WorldContext; sim: CrowdSim } } }).__crowds?.host;
    if (!r || !h || h.ctx !== ctx) return;
    live = attach!(r, h.sim); attach = null;
    list = ctx.services.get<{ pipeline: { systems: RenderSystem[] } }>('render')?.pipeline?.systems ?? null;
    sys = { name: ID, init() {}, update() {}, preRender: () => live?.expose() };
    list?.push(sys);
  };
  return {
    id: ID, order: 95, inSandbox: false,
    enabled: (ctx) => ctx.params.raw.get('stands') !== '0',
    onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      if (ctx.quality.level < 1 || race.track.def.id !== 'marina-night') return;
      const my = gen;
      ctx.track((async () => {
        const [m, c] = await Promise.all([import('./host'), import('../../../world/crowds/sim/host')]);
        const a = await m.loadStands(ctx, race, ctx.params.raw.get('stands') ?? 'mass');
        if (my !== gen) return;
        renderers = c.crowdRenderers; attach = a; hook(ctx);
      })().catch((e) => console.warn('[stands] unavailable:', e)));
    },
    update(_f, ctx) {
      if (attach) hook(ctx);
      else if (sys && list && list[list.length - 1] !== sys) { const i = list.indexOf(sys); if (i >= 0) { list.splice(i, 1); list.push(sys); } }
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
