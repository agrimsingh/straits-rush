// Site-built edges for the grove, the Malay Garden and the lake crossing. `?it.garden2=0` turns them off; `?it.garden2=margin` picks the other variant.
import type * as THREE from 'three';
import type { GameSystem, RaceSession, WorldContext } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import { denseHolds } from '../../../vegetation/dense/gate';
import type { Built, Host } from './build';
import type { PlaceVariant as Variant } from './places';

const DEFAULT: Variant = 'court';

export default (): GameSystem => {
  let race: RaceSession | null = null, live: Built | null = null, host: Host | null = null, busy = false, failed = false;
  const stop = () => { live?.dispose(); live = null; host = null; };
  const end = () => { stop(); race = null; busy = failed = false; };
  const find = (r: RaceSession): Host | null => {
    const h = (window as unknown as { __gardenA?: Host }).__gardenA;
    return h?.root && (h.root as THREE.Object3D).parent === r.root ? h : null;
  };
  const sync = (ctx: WorldContext): Promise<void> | undefined => {
    if (!race || failed || busy) return;
    const h = find(race);
    if (h === host) return;
    stop();
    const t = trackOf(race.track);
    if (!h || !t) return;
    const r = race, v: Variant = ctx.params.raw.get('it.garden2') === 'margin' ? 'margin' : ctx.params.raw.get('it.garden2') === 'court' ? 'court' : DEFAULT;
    busy = true; host = h;
    return import('./places').then((m) => m.buildPlaces(ctx, r, t, h, v)).then((b) => {
      if (race !== r) { b?.dispose(); return; }
      busy = false;
      if (!b) { failed = true; return; }
      live = b;
      (window as unknown as Record<string, unknown>).__itGarden2 = b;
    }, (e) => { if (race === r) { busy = false; failed = true; } console.warn('[it-garden-places] unavailable', e); });
  };
  return {
    id: 'it-garden-places', order: 35, inSandbox: false,
    async onRaceStart(r, ctx) {
      end();
      if (r.track.def.id !== 'supertree-loop' || !ctx.inCity || typeof document === 'undefined' || ctx.params.raw.get('it.garden2') === '0' || ctx.params.raw.get('it.garden') === '0') return;
      race = r;
      const p = sync(ctx);
      if (p && denseHolds(ctx.params)) await p;
    },
    lateUpdate(_f, ctx) { const p = sync(ctx); if (p) void ctx.track(p); },
    onRaceEnd: end,
    dispose: end,
  };
};
