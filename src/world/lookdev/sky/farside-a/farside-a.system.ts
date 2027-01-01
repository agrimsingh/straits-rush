import type { GameSystem, WorldContext } from '../../../../core/world-types';
import { farsideOn } from './flag';
import { CLUSTERS, FarsideScene } from './scene';
import type { Tune } from './shader';

interface Buildings {
  getBuilding(id: string): { groundY: number; excluded: boolean } | undefined;
  setBuildingOverride(id: string, s: { hideVisual?: boolean } | null): void;
}

export default (): GameSystem => {
  let scene: FarsideScene | null = null, blds: Buildings | undefined, hidden: string[] = [], done = false;
  const start = (ctx: WorldContext) => {
    if (done) return;
    blds = (ctx.services.get('buildings') ?? ctx.world.services.get('buildings')) as Buildings | undefined;
    if (!blds?.getBuilding || !ctx.services.get('render')) return;
    done = true;
    const ids = CLUSTERS.flatMap((c) => c.ids), first = blds.getBuilding(ids[0]);
    if (!first) return;
    const raw = ctx.params.raw, t = raw.get('farsideTune')?.split(',').map(Number), f = raw.get('farsideLod');
    scene = new FarsideScene(first.groundY, t?.length === 4 ? (t as Tune) : undefined, f ? Number(f) : -1, ctx.quality.level <= 0 ? 1 : 0);
    for (const id of ids) {
      const b = blds.getBuilding(id);
      if (b && !b.excluded) { blds.setBuildingOverride(id, { hideVisual: true }); hidden.push(id); }
    }
    scene.update(ctx.camera.position, ctx.camera.far);
    ctx.cityRoot.add(scene.root);
    (globalThis as { __farside?: unknown }).__farside = scene;
  };
  return {
    id: 'lookdev-sky-farside-a', order: 21, inSandbox: false,
    enabled: (ctx) => typeof document !== 'undefined' && farsideOn(ctx.params.raw),
    onCity(active, ctx) { if (active) start(ctx); },
    lateUpdate(_f, ctx) {
      if (!ctx.inCity) return;
      if (!scene) { start(ctx); return; }
      scene.update(ctx.camera.position, ctx.camera.far);
    },
    dispose() {
      for (const id of hidden) blds?.setBuildingOverride(id, null);
      hidden = []; scene?.dispose(); scene = null; done = false;
    },
  };
};
