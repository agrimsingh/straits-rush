import type { GameSystem, WorldContext } from '../../../../core/world-types';
import type { BuildingIndex } from '../../../buildings/api';
import { install, type Host } from './host';

/** Modelled Suntec City towers. `?sky.suntec-a=0` keeps the kit buildings. */
export default (): GameSystem => {
  let host: Host | null = null;
  const start = (ctx: WorldContext) => {
    if (host || !ctx.inCity) return;
    const index = ctx.services.get('buildings') as BuildingIndex | undefined;
    if (!index) return;
    try { host = install(ctx, index); } catch (e) { console.warn('[lookdev-sky-suntec-a] disabled:', e); }
    if (ctx.params.raw.has('suntecDev')) (window as unknown as Record<string, unknown>).__suntecA = host;
  };
  return {
    id: 'lookdev-sky-suntec-a', order: 25, inSandbox: false,
    enabled: (ctx) => ctx.params.raw.get('sky.suntec-a') !== '0',
    init: start, onCity(active, ctx) { if (active) start(ctx); }, onRaceStart(_r, ctx) { start(ctx); },
    lateUpdate(_f, ctx) { if (host) host.update(); else start(ctx); },
    dispose() { host?.dispose(); host = null; },
  };
};
