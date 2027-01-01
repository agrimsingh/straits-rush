import type { GameSystem, WorldContext } from '../../../../core/world-types';
import { build } from './build';
import { FLAG, SYSTEM } from './plan';

/** Marina Square and the Esplanade powerhouse along Raffles Avenue. `?sky.square-7=0` keeps the kit buildings. */
export default (): GameSystem => {
  let live: Awaited<ReturnType<typeof build>> = null, started = false, dead = false;
  const start = (ctx: WorldContext) => {
    if (started || !ctx.services.get('buildingsRuntime')) return;
    started = true;
    void ctx.track(build(ctx).then((b) => { if (dead) b?.dispose(); else live = b; }, (e) => console.warn(`[${SYSTEM}] disabled:`, e)));
  };
  return {
    id: SYSTEM, order: 26, inSandbox: false,
    enabled: (ctx) => ctx.params.raw.get(FLAG) !== '0' && typeof document !== 'undefined',
    onCity(active, ctx) { if (active) start(ctx); },
    lateUpdate(_f, ctx) {
      if (!ctx.inCity) return;
      if (!live) { start(ctx); return; }
      live.update(ctx.camera.position);
    },
    dispose() { dead = true; live?.dispose(); live = null; },
  };
};
