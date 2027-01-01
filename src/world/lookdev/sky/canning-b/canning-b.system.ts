import type { GameSystem, WorldContext } from '../../../../core/world-types';
import type { Built } from './build';

const ID = 'canning-b';
type Build = typeof import('./build');

/** The CanningHill Piers towers, baked from detailed models. `?sky.canning-b=0` keeps the kit buildings. */
export default (): GameSystem => {
  let live: Built | null = null, gen = 0, started = false;
  const stop = () => { gen++; live?.dispose(); live = null; };
  const set = async (ctx: WorldContext, v: string | null, load: () => Promise<Build>) => {
    stop();
    if (v === '0' || v === 'off') return null;
    const my = gen;
    const b = await (await load()).build(ctx);
    if (!b) return null;
    if (my !== gen) { b.dispose(); return null; }
    live = b;
    return b.stats;
  };
  const start = (ctx: WorldContext) => {
    if (started || typeof document === 'undefined') return;
    started = true;
    if (!ctx.services.get('render') || !ctx.services.get('buildings')) return;
    // Lets a capture session swap variants in place.
    (window as unknown as Record<string, unknown>).__canningB = {
      set: (v: string, load?: () => Promise<Build>) => ctx.track(set(ctx, v, load ?? (() => import('./build')))),
      live: () => live,
    };
    const v = ctx.params.raw.get(`sky.${ID}`);
    void ctx.track(set(ctx, v, () => import('./build')).catch((e) => { console.warn(`[sky-${ID}] disabled:`, e); return null; }));
  };
  return {
    id: `lookdev-sky-${ID}`, order: 25, inSandbox: false,
    onCity(active, ctx) { if (active) start(ctx); },
    onRaceStart(_r, ctx) { if (ctx.inCity) start(ctx); },
    lateUpdate(_f, ctx) { if (!ctx.inCity) return; start(ctx); live?.update(ctx); },
    dispose() { stop(); started = false; },
  };
};
