// Garden paths of supertree-loop after dusk: surveyed paving lit per pixel by placed garden fixtures.
import type { GameSystem, RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { sunPosition } from '../../../../render/sky/astro';
import { trackOf } from '../../../../sim/track';
import { denseHolds } from '../../../vegetation/dense/gate';
import { setDenseZone } from '../../../vegetation/dense/zones';
import type { Trial } from './install';
import type { GardenSpan } from './span';

export const SYSTEM = 'lookdev-trial-garden-a';
/** Tracks this system dresses over the whole lap, and the dense planting zones it turns on. */
const RUNS: Record<string, { zones: string[] }> = { 'supertree-loop': { zones: ['heritage'] } };

/** Spans other trials add. `?gardenSpans=0` leaves them out. */
const ADDED = Object.values(import.meta.glob<GardenSpan>(['../*/garden.span.ts', '../../../vegetation/dense/*/garden.span.ts', '../../../trackside/it/*/garden.span.ts'], { import: 'default' }));

/** `?gardenA=0` turns the system off. The low tier keeps the game's own look. */
const enabled = (ctx: WorldContext) => typeof document !== 'undefined' && ctx.params.raw.get('gardenA') !== '0' && budgetTier(ctx.quality) !== 'low' && !ctx.params.only;
/** Garden lamps are on from early dusk; at 19:36 the sun stands near -0.128. */
const dusk = (ctx: WorldContext) => sunPosition(ctx.env.timeOfDay, ctx.services.get<{ env?: { dayOfYear?: number } }>('render')?.env?.dayOfYear ?? 363).y < -0.06;

export default (): GameSystem => {
  let race: RaceSession | null = null, live: Trial | null = null, busy = false, failed = false, zoned = false, added: string[] = [];
  const zones = (on: boolean) => { if (race && on !== zoned) { zoned = on; for (const z of [...RUNS[race.track.def.id].zones, ...added]) setDenseZone(z, on ? true : null); } };
  const wanted = (ctx: WorldContext) => !!race && !failed && ctx.inCity && enabled(ctx) && dusk(ctx);
  const stop = () => { live?.dispose(); live = null; };
  const end = () => { stop(); zones(false); race = null; busy = failed = false; };
  const sync = (ctx: WorldContext): Promise<void> | undefined => {
    if (!race) return;
    const on = wanted(ctx);
    zones(on);
    if (!on) { stop(); return; }
    if (live || busy) return;
    const r = race, t = trackOf(r.track);
    if (!t) return;
    busy = true;
    const raw = ctx.params.raw;
    return Promise.all(raw.get('gardenSpans') === '0' ? [] : ADDED.map((f) => f())).then(async (all) => {
      const ext = all.filter((x) => x.enabled?.(raw) ?? true);
      added = ext.flatMap((x) => x.zones ?? []);
      if (race === r && zoned) for (const z of added) setDenseZone(z, true);
      return (await import('./install')).buildTrial(ctx, r, t, SYSTEM, ext);
    }).then((built) => {
      if (race !== r) { built?.dispose(); return; }
      busy = false;
      if (!built) { failed = true; return; }
      live = built;
      if (!wanted(ctx)) stop();
    }, (err) => { if (race === r) { busy = false; failed = true; } console.warn('[garden-a] unavailable', err); });
  };
  return {
    id: SYSTEM, order: 32, inSandbox: false,
    async onRaceStart(r, ctx) {
      end();
      if (!RUNS[r.track.def.id] || !ctx.inCity) return;
      race = r;
      // Captures wait for the build; in play it runs in slices behind the race.
      const p = sync(ctx);
      if (p && denseHolds(ctx.params)) await p;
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
