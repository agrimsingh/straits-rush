// Passengers and crew of river boats as fitted 3D bodies. `?riders=0` keeps the stock figures.
import type { GameSystem, WorldContext } from '../../../core/world-types';
import type { loadLayer } from './layer';

type Live = NonNullable<Awaited<ReturnType<typeof loadLayer>>>;

export default (): GameSystem => {
  let live: Live | null = null, asked = false, dead = false, wait = 0;
  const load = (ctx: WorldContext) => {
    asked = true;
    void ctx.track(import('./layer').then((m) => m.loadLayer(ctx)).then((l) => {
      if (dead) l?.dispose(); else live = l;
    }).catch((e) => console.warn('[characters-riders] unavailable:', e)));
  };
  return {
    id: 'characters-riders', order: 97, inSandbox: false,
    enabled: (ctx) => {
      const q = ctx.params.raw;
      return q.get('riders') !== '0' && q.get('pedfit') !== '0' && ctx.quality.level >= 1 && typeof document !== 'undefined' && typeof DecompressionStream !== 'undefined';
    },
    lateUpdate(f, ctx) {
      if (live?.stale) { live.dispose(); live = null; asked = false; wait = 0; }
      if (live) { live.update(f); return; }
      if (asked || !ctx.inCity || (wait++ & 31) !== 0) return;
      // Nothing is fetched until a boat comes near.
      const t = ctx.services.get<{ near(x: number, z: number, r: number, kind?: string): unknown[] }>('traffic'), c = ctx.camera.position;
      if (t?.near(c.x, c.z, 220, 'boat').length || ctx.race?.track.def.id === 'river-run') load(ctx);
    },
    onQuality(q) { live?.setQuality(q); },
    dispose() { dead = true; live?.dispose(); live = null; },
  };
};
