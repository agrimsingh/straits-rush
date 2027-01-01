import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { trackOf } from '../../../../sim/track';
import { modeFor } from '../stunts-c/flag';
import { bankCrowd } from './banks';
import { SYSTEM, firstFix, fixMode, isFix, switches } from './flag';

/**
 * Opens river-run's water course. The stunt layers build the low marks and leave out their set pieces;
 * this moves the spectators of those set pieces onto the banks.
 */
export default (): GameSystem => {
  const w = (typeof window === 'undefined' ? {} : window) as unknown as Record<string, unknown>;
  let crowd: ReturnType<typeof bankCrowd> = null;
  const stop = () => { crowd?.show(false); crowd = null; switches.delete('banks'); delete w.__riverfix; };
  return {
    id: SYSTEM, order: 41, inSandbox: false,
    onRaceStart(race, ctx) {
      stop();
      const id = race.track.def.id, q = ctx.params.raw, mode = fixMode(id, q);
      if (!mode || !ctx.inCity || typeof document === 'undefined') return;
      if (budgetTier(ctx.quality) === 'low' || ctx.params.only || ctx.params.without.has(SYSTEM) || !ctx.services.get('render')) return;
      const t = trackOf(race.track), stands = modeFor(id, q);
      try {
        if (t && stands && stands !== 'dev' && q.get('it.stunts') !== '0' && q.get('it.stunts-c.crowd') !== '0') crowd = bankCrowd(ctx, t);
      } catch (e) { console.warn(`[${SYSTEM}] spectators disabled:`, e); }
      crowd?.show(!!firstFix(mode));
      if (mode !== 'dev') { w.__riverfix = { mode, people: crowd?.people ?? 0 }; return; }
      switches.set('banks', (f) => { crowd?.show(!!f); return { people: f ? crowd?.people ?? 0 : 0 }; });
      w.__riverfix = { show: (v: string) => Object.fromEntries([...switches].map(([k, f]) => [k, f(isFix(v) ? v : null)])) };
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
