import type * as THREE from 'three';
import type { GameSystem, RaceSession, WorldContext } from '../../../../core/world-types';
import { SPAN, enabled } from '../../stretches/esplanade/plan';
import { isNight } from '../fixtures/gate';
import type { NightRoad } from './road';

const SYSTEM = 'lookdev-trial-night-esplanade';

/** Carries the shared floodlit asphalt and road light onto the Esplanade stretch after dark. `?night-esplanade=0` turns it off. */
export default (): GameSystem => {
  let race: RaceSession | null = null, live: NightRoad | null = null, busy = false, failed = false, frames = 0;
  const stop = () => { live?.dispose(); live = null; };
  const end = () => { stop(); race = null; busy = failed = false; };
  const wanted = (ctx: WorldContext) => isNight(ctx.env.timeOfDay, ctx.services.get<{ env?: { dayOfYear?: number } }>('render')?.env?.dayOfYear);
  const sync = (ctx: WorldContext): Promise<void> | undefined => {
    if (!race || failed) return;
    if (live && !live.attached()) stop();
    if (!wanted(ctx)) { stop(); return; }
    if (live || busy) return;
    const mesh = race.root.getObjectByName('esplanade-road') as THREE.Mesh | undefined;
    if (!mesh) return;
    const r = race;
    busy = true;
    // Loaded on demand so other routes never pay for it.
    return import('./road').then((m) => {
      if (race !== r) return;
      busy = false;
      live = m.attach(ctx, mesh);
      if (!live) failed = true;
      else if (!wanted(ctx)) stop();
    }, (e) => { if (race === r) { busy = false; failed = true; } console.warn(`[${SYSTEM}] unavailable:`, e); });
  };
  return {
    id: SYSTEM, order: 32, inSandbox: false,
    async onRaceStart(r, ctx) {
      end();
      if (r.track.def.id !== SPAN.track || !ctx.inCity || !enabled(ctx) || ctx.params.raw.get('night-esplanade') === '0') return;
      race = r; frames = 0;
      await sync(ctx);
    },
    lateUpdate(_f, ctx) {
      if (!race) return;
      if (!live && !busy && frames++ % 10 !== 0) return;
      const p = sync(ctx);
      if (p) void ctx.track(p);
    },
    onRaceEnd: end,
    dispose: end,
  };
};
