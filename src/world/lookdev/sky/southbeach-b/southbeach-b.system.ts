// Baked South Beach towers in place of the kit buildings. `?sky.southbeach-b=0` keeps the originals.
import type { GameSystem, WorldContext } from '../../../../core/world-types';
import type { Towers } from './build';

interface Buildings { getBuilding(id: string): unknown; setBuildingOverride(id: string, o: { hideVisual?: boolean } | null): void }

export default (): GameSystem => {
  let live: Towers | null = null, started = false, dead = false, undo = () => {};
  const build = async (ctx: WorldContext) => {
    const b = (ctx.services.get('buildings') ?? ctx.world.services.get('buildings')) as Buildings | undefined;
    if (!b || !ctx.services.get('render')) return;
    const { buildTowers, REPLACED } = await import('./build');
    if (!REPLACED.every((id) => b.getBuilding(id))) return;
    const t = await buildTowers(ctx.renderer, ctx.params.raw.get('sky.southbeach-b') ?? '', ctx.quality.level < 1);
    if (dead) { t.dispose(); return; }
    live = t;
    for (const id of REPLACED) b.setBuildingOverride(id, { hideVisual: true });
    undo = () => { for (const id of REPLACED) b.setBuildingOverride(id, null); };
    t.update(ctx.camera.position);
    ctx.cityRoot.add(t.root);
  };
  const start = (ctx: WorldContext) => {
    if (started) return;
    started = true;
    void ctx.track(build(ctx).catch((e) => console.warn('[southbeach-b] unavailable:', String(e))));
  };
  return {
    id: 'lookdev-sky-southbeach-b', order: 25, inSandbox: false,
    enabled: (ctx) => typeof document !== 'undefined' && ctx.params.raw.get('sky.southbeach-b') !== '0',
    onCity(active, ctx) { if (active) start(ctx); },
    lateUpdate(_f, ctx) {
      if (!ctx.inCity) return;
      if (live) live.update(ctx.camera.position); else start(ctx);
    },
    dispose() { dead = true; undo(); live?.dispose(); live = null; },
  };
};
