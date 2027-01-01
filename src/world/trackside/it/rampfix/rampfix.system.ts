// Flush ground cover on the banks of the garden ramps on supertree-loop. It goes on once the garden edges
// stand and borrows their material; without them the banks stay plain grass.
import type * as THREE from 'three';
import type { GameSystem, RaceSession, WorldContext } from '../../../../core/world-types';
import { denseHolds } from '../../../vegetation/dense/gate';
import type { Built, Host } from '../garden/build';
import { beds, rampLook, SYSTEM } from './flag';

export default (): GameSystem => {
  let race: RaceSession | null = null, live: Built | null = null, under: Built | null = null, busy = false, failed = false;
  const stop = () => { live?.dispose(); live = null; under = null; };
  const end = () => { stop(); race = null; busy = failed = false; };
  const sync = (ctx: WorldContext): Promise<void> | undefined => {
    if (!race || failed || busy) return;
    const w = window as unknown as { __gardenA?: Host; __itGarden?: Built };
    const host = w.__gardenA, e = w.__itGarden;
    const edges = host?.root && (host.root as THREE.Object3D).parent === race.root && e?.root.parent === race.root && beds.list.length ? e : null;
    if (edges === under) return;
    stop();
    if (!edges || !host) return;
    const r = race;
    busy = true; under = edges;
    return import('./planting').then((m) => m.buildPlanting(ctx, r, host, edges)).then((b) => {
      if (race !== r) { b?.dispose(); return; }
      busy = false;
      if (!b) { failed = true; return; }
      live = b;
      (window as unknown as Record<string, unknown>).__itRampfix = b;
    }, (err) => { if (race === r) { busy = false; failed = true; } console.warn(`[${SYSTEM}] unavailable`, err); });
  };
  return {
    id: SYSTEM, order: 36, inSandbox: false,
    async onRaceStart(r, ctx) {
      end();
      const look = rampLook(r.track.def.id);
      if ((look !== 'path' && look !== 'paved') || !ctx.inCity || typeof document === 'undefined' || ctx.params.raw.get('it.garden') === '0') return;
      race = r;
      const p = sync(ctx);
      if (p && denseHolds(ctx.params)) await p;
    },
    lateUpdate(_f, ctx) { const p = sync(ctx); if (p) void ctx.track(p); },
    onRaceEnd: end,
    dispose: end,
  };
};
