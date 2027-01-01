import type { GameSystem } from '../../../../core/world-types';
import { comboSwitches } from './flag';

/** Lets a capture session switch the three river layers together. Each layer reads the shared switch itself. */
export default (): GameSystem => {
  const w = (typeof window === 'undefined' ? {} : window) as unknown as Record<string, unknown>;
  const stop = () => { delete w.__rivercombo; };
  return {
    id: 'it-rivercombo', order: 61, inSandbox: false,
    onRaceStart(race, ctx) {
      if (race.track.def.id !== 'river-run' || ctx.params.raw.get('it.rivercombo') !== 'dev') return;
      let cur = true, stats: Record<string, unknown> = {};
      // Switching rebuilds the crowds, so repeating the current state does nothing.
      w.__rivercombo = { show(v: string) {
        const on = v !== '0';
        if (on !== cur || !Object.keys(stats).length) { cur = on; stats = Object.fromEntries([...comboSwitches].map(([k, f]) => [k, f(on)])); }
        return stats;
      } };
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
