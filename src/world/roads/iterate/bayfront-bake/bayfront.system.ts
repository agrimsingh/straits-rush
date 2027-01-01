import type { GameSystem } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import { hooks } from '../bayfront-photo/hook';
import type { Live } from './build';
import { VARIANTS, type Variant } from './layout';

const ID = 'roads-it-bayfront-bake';

/** Relit roofs, broader crowns and the stretch before s 2780, built into the photographic streetscape of Bayfront Avenue. `?roadsit.bayfront-bake=0` turns it off; `=full` or `=calm` picks a look. */
export default (): GameSystem => {
  let live: Live | null = null;
  const stop = () => { live?.dispose(); live = null; };
  // The streetscape asks for this while it builds, so it is registered up front.
  hooks.get = async (ctx, race) => {
    const flag = ctx.params.raw.get('roadsit.bayfront-bake'), t = trackOf(race.track);
    if (flag === '0' || !t) return null;
    const w = window as unknown as Record<string, unknown>;
    const variant = VARIANTS.includes(flag as Variant) ? (flag as Variant) : VARIANTS[0];
    try {
      // Loaded on demand so other routes never pay for it.
      const m = await import('./build');
      return await m.prepare(ctx, race, t, variant, (l) => { live = l; if (l) w.__bayfrontBake = l.stats; });
    } catch (e) { console.warn(`[${ID}] disabled:`, e); w.__bayfrontBake = { failed: String((e as Error)?.stack ?? e) }; return null; }
  };
  return {
    id: ID, order: 32, inSandbox: false,
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose() { stop(); hooks.get = null; },
  };
};
