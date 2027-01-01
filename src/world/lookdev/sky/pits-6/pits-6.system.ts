import type { GameSystem, WorldContext } from '../../../../core/world-types';
import { buildPits } from './build';
import type { Pits } from './build';

const FLAG = 'sky.pits-6';

/** Procedural pit building and paddock. `?sky.pits-6=0` keeps the kit buildings. */
export default (): GameSystem => {
  let live: Pits | null = null, started = false, dead = false;
  const start = (ctx: WorldContext) => {
    if (started || !ctx.services.get('buildingsRuntime')) return;
    started = true;
    const flag = ctx.params.raw.get(FLAG) ?? undefined;
    const lod = ctx.params.raw.get(FLAG + '.lod');
    void ctx.track(buildPits(ctx, flag, lod === null ? {} : { lod: Number(lod) }).then((n) => {
      if (dead) n?.dispose(); else live = n;
    }).catch((e) => console.warn('[pits-6] disabled:', String(e))));
  };
  return {
    id: 'lookdev-sky-pits-6', order: 20, inSandbox: false,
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
