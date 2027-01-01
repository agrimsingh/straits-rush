import type { GameSystem, WorldContext } from '../../../core/world-types';
import type { ExploreService, Release } from '../../../explore/api';
import { Clearance } from '../kit/clearance';
import { activeEngine } from '../runtime/engine';
import { clearanceFromMasks } from '../runtime/masks';
import { layoutOf } from './layout';
import { pierSpaces } from './pier-walk';

/** Lets walkers onto the piers and jetties in free roam. */
export default (): GameSystem => {
  let offs: Release[] = [], live: WorldContext | null = null;
  const stop = () => { for (const o of offs) o(); offs = []; live = null; };
  const start = (ctx: WorldContext) => {
    const world = activeEngine?.world, ex = ctx.services.get<ExploreService>('explore');
    if (!world || !ex) return;
    live = null;
    if (!ex.active || typeof ex.addSpace !== 'function') return;
    const idx = ctx.world.services.get('landmarks') as { list?(): { id: string }[] } | undefined;
    const clear = new Clearance(clearanceFromMasks(ctx.exclusions.all(), 'roads', idx?.list?.().map((l) => l.id) ?? []));
    offs = pierSpaces(layoutOf(world.city), clear).map((s) => ex.addSpace(s));
  };
  return {
    id: 'roads-piers', order: 1, inSandbox: false,
    onRaceStart(race, ctx) { stop(); if (race.track.def.inCity && race.track.def.layout === 'open') { live = ctx; start(ctx); } },
    update(f) { if (live && f.frame % 30 === 0) start(live); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
