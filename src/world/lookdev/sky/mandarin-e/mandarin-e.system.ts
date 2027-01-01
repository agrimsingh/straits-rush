import type { GameSystem, WorldContext } from '../../../../core/world-types';
import type { BuildingIndex } from '../../../buildings/api';
import { build, type Live } from './build';
import { FLAG, SYSTEM } from './plan';

/** The hotel at 5 Raffles Avenue, drawn with a parallax facade. `?sky.mandarin-e=0` keeps the kit building. */
export default (): GameSystem => {
  let live: Live | null = null, tried = false;
  const start = (ctx: WorldContext) => {
    if (tried || typeof document === 'undefined') return;
    const idx = ctx.services.get('buildings') as BuildingIndex | undefined;
    if (!idx) return;
    tried = true;
    const v = ctx.params.raw.get(FLAG) ?? '1';
    if (v === '0') return;
    try { live = build(ctx, idx, v); } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); }
  };
  return {
    id: SYSTEM, order: 25, inSandbox: false,
    init: start,
    onCity(active, ctx) { if (active) start(ctx); },
    lateUpdate(_f, ctx) { if (!ctx.inCity) return; if (!tried) start(ctx); live?.update(); },
    dispose() { live?.dispose(); live = null; },
  };
};
