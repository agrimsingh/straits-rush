import type { GameSystem, RaceSession, WorldContext } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import type { Trial } from './build';
import { SYSTEM, TRACK, wanted } from './gate';

/** Bayfront Avenue dressed and lit by floodlights placed from route data, at night only. */
export default (): GameSystem => {
  let race: RaceSession | null = null, live: Trial | null = null, busy = false, failed = false, back: (() => void) | null = null;
  const stop = (restore = false) => { if (live) { const r = live.dispose(restore); if (restore) back = r; } live = null; };
  const end = () => { stop(); back?.(); back = null; race = null; busy = failed = false; };
  const sync = (ctx: WorldContext): Promise<void> | undefined => {
    if (!race || failed) return;
    if (!wanted(ctx)) { stop(true); return; }
    if (live || busy) return;
    const r = race, t = trackOf(r.track);
    if (!t) return;
    busy = true;
    // Loaded on demand so other routes never pay for it.
    return import('./build').then((m) => m.buildTrial(ctx, r, t)).then((built) => {
      if (race !== r) { built?.dispose(); return; }
      busy = false;
      if (!built) { failed = true; return; }
      back?.(); back = null; live = built;
      if (!wanted(ctx)) stop(true);
    }, (err) => { if (race === r) { busy = false; failed = true; } console.warn('[fixtures2] unavailable', err); });
  };
  return {
    id: SYSTEM, order: 31, inSandbox: false,
    async onRaceStart(r, ctx) {
      end();
      if (r.track.def.id !== TRACK || !ctx.inCity) return;
      race = r;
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
