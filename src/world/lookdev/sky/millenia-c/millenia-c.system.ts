import type { GameSystem, WorldContext } from '../../../../core/world-types';
import { build } from './build';

/** Photo-fitted Millenia Tower and Centennial Tower. `?sky.millenia-c=0` keeps the kit buildings. */
export default (): GameSystem => {
  let live: Awaited<ReturnType<typeof build>> = null, started = false, dead = false;
  const start = (ctx: WorldContext) => {
    if (started || !ctx.services.get('buildingsRuntime')) return;
    started = true;
    void ctx.track(build(ctx).then((b) => { if (dead) b?.dispose(); else live = b; }, (e) => console.warn('[millenia-c] disabled:', e)));
  };
  return {
    id: 'lookdev-sky-millenia-c', order: 25, inSandbox: false,
    enabled: (ctx) => ctx.params.raw.get('sky.millenia-c') !== '0' && typeof document !== 'undefined',
    onCity(active, ctx) { if (active) start(ctx); },
    lateUpdate(_f, ctx) {
      if (!ctx.inCity) return;
      if (!live) { start(ctx); return; }
      const p = ctx.camera.position;
      live.update(p.x, p.z);
    },
    dispose() { dead = true; live?.dispose(); live = null; },
  };
};
