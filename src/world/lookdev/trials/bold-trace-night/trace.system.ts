import { assetIO } from '../../../../core/assets-io';
import type { GameSystem } from '../../../../core/world-types';
import { RUNS, enabled } from '../fixtures/gate';
import { registerRun, runsFor } from '../fixtures/registry';

const ID = 'bold-trace-night', SYSTEM = `lookdev-trial-${ID}`, S0 = 1037, S1 = 1293;

/** Fullerton Road under path-traced floodlight. Takes over the last 256 m of the floodlit run when its bake is present. */
export default (): GameSystem => {
  const host = RUNS['marina-night'], end = host.s1, meet = host.meet;
  let off: (() => void) | null = null;
  const stop = () => { off?.(); off = null; host.s1 = end; host.meet = meet; };
  return {
    id: SYSTEM, order: 30.5, inSandbox: false,
    async onRaceStart(r, ctx) {
      stop();
      if (r.track.def.id !== 'marina-night' || !enabled(ctx)) return;
      if (ctx.params.raw.get('traceExport') !== '1' && !(await assetIO.tryRead(`lookdev/trials/${ID}.pack.bin/meta.json`))) return;
      off = registerRun({
        id: ID, system: SYSTEM, debug: '__trace', s0: S0, s1: S1, meet: [0, 1],
        vistas: [{ s0: 1000, s1: 1110, side: -1 }], hooks: () => import('./build'),
      });
      if (!runsFor('marina-night', ctx).some((e) => e.id === ID)) { stop(); return; }
      host.s1 = S0; host.meet = [meet?.[0] ?? 0, 0];
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
