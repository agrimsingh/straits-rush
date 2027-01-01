import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { comboSwitches } from '../rivercombo/flag';
import type { bankLayer } from './bank';
import { SYSTEM, firstLook, isLook, lookMode, lookSwitches } from './flag';

/** The stunt layer builds the course edge and jetty; this adds the quay dressing before Coleman Bridge. */
export default (): GameSystem => {
  const w = (typeof window === 'undefined' ? {} : window) as unknown as Record<string, unknown>;
  let bank: ReturnType<typeof bankLayer> = null, gen = 0;
  const stop = () => { gen++; bank?.dispose(); bank = null; lookSwitches.delete('bank'); comboSwitches.delete('course'); delete w.__riverfix2; };
  return {
    id: SYSTEM, order: 42, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      const mode = lookMode(race.track.def.id, ctx.params.raw);
      if (!mode || !ctx.inCity || typeof document === 'undefined') return;
      if (budgetTier(ctx.quality) === 'low' || ctx.params.only || ctx.params.without.has(SYSTEM) || !ctx.services.get('render')) return;
      const my = gen;
      try {
        // Loaded on demand so other tracks never fetch it.
        const { bankLayer: make } = await import('./bank');
        if (my !== gen) return;
        bank = make(ctx, race);
      } catch (e) { console.warn(`[${SYSTEM}] quay disabled:`, e); }
      const stats = bank?.show(firstLook(mode)) ?? null;
      if (mode !== 'dev') { w.__riverfix2 = { mode, bank: stats }; return; }
      lookSwitches.set('bank', (l) => bank?.show(l) ?? null);
      const show = (v: string) => Object.fromEntries([...lookSwitches].map(([k, f]) => [k, f(isLook(v) ? v : null)]));
      w.__riverfix2 = { show };
      comboSwitches.set('course', (on) => show(on ? firstLook(mode)! : '0'));
    },
    lateUpdate(f) { bank?.update(f.time); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
