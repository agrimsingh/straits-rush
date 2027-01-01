// Photo-fitted garden edges on supertree-loop at dusk. `?it.garden-c=0` turns them off, `?it.garden-c=fit` picks the set without the colonnade on the south carousel.
import type * as THREE from 'three';
import type { GameSystem, RaceSession, WorldContext } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import { denseHolds } from '../../../vegetation/dense/gate';
import { builds } from '../itperf/flag';
import type { Built, Host, Variant } from './build';

const FLAG = 'it.garden-c';
const w = globalThis as { __gardenA?: Host; __itGarden?: { root: THREE.Group }; __gardenC?: { live: Built | null; set(v: Variant | null): Promise<unknown> } };

export default (): GameSystem => {
  let race: RaceSession | null = null, live: Built | null = null, host: Host | null = null, garden: THREE.Group | null = null, since = 0, busy = false, variant: Variant | null = 'craft';
  const stop = () => { live?.dispose(); live = null; };
  const end = () => { stop(); race = host = garden = null; busy = false; since = 0; delete w.__gardenC; };
  const make = async (ctx: WorldContext) => {
    const r = race, h = host, t = r && trackOf(r.track);
    stop();
    if (!r || !h || !t || !variant) return null;
    busy = true;
    try {
      const b = await (await import('./build')).build(ctx, r, t, h, variant, garden);
      if (race !== r || host !== h) { b?.dispose(); return null; }
      live = b; return b;
    } catch (e) { console.error('[it-garden-c] unavailable', String((e as Error)?.stack ?? e)); return null; } finally { if (race === r) busy = false; }
  };
  const sync = (ctx: WorldContext) => {
    if (!race || busy) return;
    const g = w.__gardenA, h = g?.root?.parent === race.root ? g : null;
    const e = w.__itGarden?.root, edges = e?.parent === race.root ? e : null;
    if (h === host && edges === garden) return;
    // The `garden` edges load alongside these. Give them a moment so that both are built around once.
    if (h && !host && !edges && !denseHolds(ctx.params) && ctx.params.raw.get('it.garden') !== '0') { since ||= performance.now(); if (performance.now() - since < 8000 || builds.pending) return; }
    host = h; garden = edges;
    return make(ctx);
  };
  return {
    id: 'it-garden-c', order: 34.5, inSandbox: false,
    async onRaceStart(r, ctx) {
      end();
      const q = ctx.params.raw.get(FLAG);
      if (r.track.def.id !== 'supertree-loop' || !ctx.inCity || typeof document === 'undefined' || q === '0') return;
      race = r; variant = q === 'fit' ? 'fit' : 'craft';
      w.__gardenC = { get live() { return live; }, set: (v) => { variant = v; return make(ctx).then((b) => b?.stats); } };
      const p = sync(ctx);
      if (p && denseHolds(ctx.params)) await p;
    },
    lateUpdate(_f, ctx) { const p = sync(ctx); if (p) void ctx.track(p); },
    onRaceEnd: end,
    dispose: end,
  };
};
