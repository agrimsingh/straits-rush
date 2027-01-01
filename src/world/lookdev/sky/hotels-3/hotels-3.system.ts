import type { GameSystem, WorldContext } from '../../../../core/world-types';
import type { BuildingIndex } from '../../../buildings/api';
import { build, type Live } from './build';
import { FLAG, SYSTEM } from './plan';

/** The missing One Raffles Link frontage, roof crowns, garden and pool terraces, entrances and lettering for the Marina Centre hotels. `?sky.hotels-3=0` turns them off. */
export default (): GameSystem => {
  let live: Live | null = null, tried = false;
  const start = (ctx: WorldContext) => {
    if (tried || typeof document === 'undefined') return;
    const idx = ctx.services.get('buildings') as BuildingIndex | undefined;
    if (!idx) return;
    tried = true;
    if (ctx.params.raw.get(FLAG) === '0') return;
    // These parts stand on the baked cluster's decks and replace its office block.
    if (ctx.params.raw.get('sky.marinactr-b') === '0') return;
    const b = idx.getBuilding('w46594816');
    if (!b || b.excluded) return;
    try { live = build(ctx); } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); }
  };
  return {
    // after the host systems, whose order is 25
    id: SYSTEM, order: 26, inSandbox: false,
    init: start,
    onCity(active, ctx) { if (active) start(ctx); },
    lateUpdate(_f, ctx) { if (!ctx.inCity) return; if (!tried) start(ctx); live?.update(); },
    dispose() { live?.dispose(); live = null; },
  };
};
