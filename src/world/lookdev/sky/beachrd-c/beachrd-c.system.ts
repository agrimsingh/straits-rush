// Photo-fitted Beach Road towers: Shaw Tower, Guoco Midtown, The Gateway, Duo and their neighbours. `?sky.beachrd-c=0` turns them off.
import type { GameSystem, WorldContext } from '../../../../core/world-types';
import { IDS } from './model';
import { Cluster, LOOKS } from './scene';

interface Buildings { getBuilding(id: string): { excluded: boolean } | undefined; setBuildingOverride(id: string, s: { hideVisual: boolean } | null): void }

export default (): GameSystem => {
  let c: Cluster | null = null, b: Buildings | undefined, ids: string[] = [], tried = false;
  const start = (ctx: WorldContext) => {
    if (tried || !ctx.inCity) return;
    b = ctx.services.get('buildings') as unknown as Buildings | undefined;
    if (!b) return;
    tried = true;
    const flag = ctx.params.raw.get('sky.beachrd-c') ?? '1';
    ids = IDS.filter((id) => { const i = b!.getBuilding(id); return i && !i.excluded; });
    if (!ids.length) return;
    const set = new Set(ids);
    try { c = new Cluster((id) => set.has(id), LOOKS[flag] ?? LOOKS['1']); } catch (e) { console.warn('[sky-beachrd-c] disabled:', e); ids = []; return; }
    for (const id of ids) b.setBuildingOverride(id, { hideVisual: true });
    ctx.cityRoot.add(c.mesh);
  };
  return {
    id: 'sky-beachrd-c', order: 20, inSandbox: false,
    enabled: (ctx) => ctx.params.raw.get('sky.beachrd-c') !== '0',
    init: start, onCity(active, ctx) { if (active) start(ctx); }, onRaceStart(_r, ctx) { start(ctx); },
    lateUpdate(_f, ctx) {
      if (!c) { if (!tried) start(ctx); return; }
      const p = ctx.camera.position;
      c.update(p.x, p.z, ctx.quality.distanceScale, ctx.quality.level < 1);
    },
    dispose() {
      for (const id of ids) b?.setBuildingOverride(id, null);
      ids = []; c?.dispose(); c = null;
    },
  };
};
