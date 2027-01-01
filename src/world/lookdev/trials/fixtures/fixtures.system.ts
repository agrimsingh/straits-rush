import type { GameSystem, RaceSession, WorldContext } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import { SYSTEM, enabled, isNight } from './gate';
import type { Trial } from './install';
import { runsFor } from './registry';

/** Circuit runs dressed and lit by placed floodlights, at night only. */
export default (): GameSystem => {
  let race: RaceSession | null = null, live: Trial | null = null, busy = false, failed = false, back: (() => void) | null = null;
  const wanted = (ctx: WorldContext) => !!race && !failed && ctx.inCity && enabled(ctx) && isNight(ctx.env.timeOfDay, ctx.services.get<{ env?: { dayOfYear?: number } }>('render')?.env?.dayOfYear);
  const stop = (restore = false) => { if (live) { const r = live.dispose(restore); if (restore) back = r; } live = null; };
  const end = () => { stop(); back?.(); back = null; race = null; busy = failed = false; };
  const sync = (ctx: WorldContext): Promise<void> | undefined => {
    const on = wanted(ctx);
    if (!on) { stop(true); return; }
    if (live || busy || !race) return;
    const r = race, run = runsFor(r.track.def.id, ctx), t = trackOf(r.track);
    if (!t) return;
    busy = true;
    // Loaded on demand so other routes never pay for it.
    return import('./install').then((m) => m.buildTrial(ctx, r, t, run)).then((built) => {
      if (race !== r) { built?.dispose(); return; }
      busy = false;
      if (!built) { failed = true; return; }
      back?.(); back = null; live = built;
      if (!wanted(ctx)) stop(true);
    }, (err) => { if (race === r) { busy = false; failed = true; } console.warn('[fixtures] unavailable', err); });
  };
  return {
    id: SYSTEM, order: 31, inSandbox: false,
    async onRaceStart(r, ctx) {
      end();
      if (!runsFor(r.track.def.id, ctx).length || !ctx.inCity) return;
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
