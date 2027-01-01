import type { GameSystem, RaceSession, WorldContext } from '../../../../core/world-types';
import { lent, type Lent } from '../../../roads/iterate/bayfront-photo/hook';
import { liveDriver } from '../../../vegetation/dense/gate';
import { nightboughOn } from '../../../vegetation/nightbough/gate';
import { TRACK, wanted } from '../../trials/fixtures2/gate';
import type { Verge } from './build';
import { FLAG, ID, vergeOn } from './gate';

const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

/** Hopea rows, palms and beds beside Bayfront Avenue past the link bridge. `?mm.bayfront-verge=0` turns it off. */
export default (): GameSystem => {
  let race: RaceSession | null = null, live: Verge | null = null, host: Lent | null = null, gen = 0;
  const win = (typeof window === 'undefined' ? {} : window) as { __bayfrontVerge?: unknown };
  const stop = () => { gen++; live?.dispose(); live = null; host = null; delete win.__bayfrontVerge; };
  const end = () => { stop(); race = null; };
  const sync = (ctx: WorldContext): Promise<void> | undefined => {
    if (!race || host === lent.live) return;
    stop();
    const H = (host = lent.live); if (!H) return;
    const my = gen, dev = ctx.params.raw.get(FLAG) === 'dev';
    // Loaded on demand so other routes never pay for it.
    return Promise.all([liveDriver(20000), import('./build')]).then(async ([d, m]) => {
      if (my !== gen || !d?.view) return;
      live = m.buildVerge(ctx, d, H);
      await live.ready;
      if (my !== gen) return;
      if (dev) win.__bayfrontVerge = live;
    }).catch((e) => console.warn(`[${ID}] unavailable`, String(e?.stack ?? e)));
  };
  return {
    id: ID, order: 90, inSandbox: false,
    async onRaceStart(r, ctx) {
      end();
      const { raw, without, only } = ctx.params;
      if (r.track.def.id !== TRACK || !ctx.inCity || typeof document === 'undefined' || !vergeOn(raw) || !wanted(ctx) || raw.get('roadsit.bayfront-photo') === '0') return;
      if (only || without.has(ID) || without.has('vegetation') || !nightboughOn(TRACK, raw, ctx.quality.level)) return;
      race = r;
      if (!ctx.params.manual && raw.get('perf') !== 'bench') return;
      for (let i = 0; i < 20 && race === r && !lent.live; i++) await sleep(250);
      await sync(ctx);
    },
    lateUpdate(_f, ctx) {
      if (!race) return;
      const p = sync(ctx);
      if (p) void ctx.track(p);
      live?.update();
    },
    onRaceEnd: end,
    dispose: end,
  };
};
