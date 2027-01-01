// Low garden edges in place of the banner barriers of the Heritage Gardens on supertree-loop.
// They go up once the garden edges stand. `?it.gardenfix2=0` turns them off.
import type * as THREE from 'three';
import type { GameSystem, RaceSession, WorldContext } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import { denseHolds } from '../../../vegetation/dense/gate';
import type { Built, Host } from '../garden/build';
import { penLook, SYSTEM } from './flag';

export default (): GameSystem => {
  let race: RaceSession | null = null, live: Built | null = null, under: Built | null = null, busy = false, failed = false;
  const stop = () => { live?.dispose(); live = null; under = null; };
  const end = () => { stop(); race = null; busy = failed = false; };
  const sync = (ctx: WorldContext): Promise<void> | undefined => {
    if (!race || failed || busy) return;
    const w = window as unknown as { __gardenA?: Host; __itGarden?: Built };
    const host = w.__gardenA, e = w.__itGarden;
    const edges = host?.root && (host.root as THREE.Object3D).parent === race.root && e?.root.parent === race.root ? e : null;
    if (edges === under) return;
    stop();
    const t = trackOf(race.track), look = penLook(ctx.params.raw);
    if (!edges || !host || !t || !look) return;
    const r = race;
    busy = true; under = edges;
    return import('./build').then((m) => m.buildPenEdges(ctx, r, t, host, edges, look)).then((b) => {
      if (race !== r) { b?.dispose(); return; }
      busy = false;
      if (!b) { failed = true; return; }
      live = b;
      (window as unknown as Record<string, unknown>).__itGardenfix2 = b;
    }, (err) => { if (race === r) { busy = false; failed = true; } console.warn(`[${SYSTEM}] unavailable`, err); });
  };
  return {
    id: SYSTEM, order: 36, inSandbox: false,
    async onRaceStart(r, ctx) {
      end();
      if (r.track.def.id !== 'supertree-loop' || !ctx.inCity || typeof document === 'undefined' || !penLook(ctx.params.raw) || ctx.params.raw.get('it.garden') === '0') return;
      race = r;
      const p = sync(ctx);
      if (p && denseHolds(ctx.params)) await p;
    },
    lateUpdate(_f, ctx) { const p = sync(ctx); if (p) void ctx.track(p); },
    onRaceEnd: end,
    dispose: end,
  };
};
