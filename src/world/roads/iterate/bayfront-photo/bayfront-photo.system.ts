import type { GameSystem, RaceSession, WorldContext } from '../../../../core/world-types';
import { TRACK } from '../../../lookdev/trials/fixtures2/gate';
import { shared, type Shared } from '../../../lookdev/trials/fixtures2/share';
import type { Live } from './build';

/** Photographically textured streetscape beside Bayfront Avenue at night. `?roadsit.bayfront-photo=0` turns it off. */
export default (): GameSystem => {
  let race: RaceSession | null = null, live: Live | null = null, host: Shared | null = null;
  const stop = () => { live?.dispose(); live = null; host = null; };
  const end = () => { stop(); race = null; };
  const sync = (ctx: WorldContext): Promise<void> | undefined => {
    if (!race || host === shared.live) return;
    stop();
    const S = (host = shared.live); if (!S) return;
    const r = race, look = ctx.params.raw.get('roadsit.bayfront-photo') || 'one';
    // Loaded on demand so other routes never pay for it.
    return import('./build').then((m) => m.buildStreet(ctx, r, S, look)).then((b) => {
      if (host !== S || race !== r) { b?.dispose(); return; }
      live = b;
    }, (err) => console.warn('[bayfront-photo] unavailable', String(err?.stack ?? err)));
  };
  return {
    id: 'roads-it-bayfront-photo', order: 32, inSandbox: false,
    async onRaceStart(r, ctx) {
      end();
      if (r.track.def.id !== TRACK || !ctx.inCity || ctx.params.raw.get('roadsit.bayfront-photo') === '0') return;
      race = r;
      await sync(ctx);
    },
    lateUpdate(_f, ctx) {
      if (!race) return;
      const p = sync(ctx);
      if (p) void ctx.track(p);
      live?.update(ctx.camera);
    },
    onRaceEnd: end,
    dispose: end,
  };
};
