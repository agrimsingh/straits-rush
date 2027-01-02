import type { GameSystem } from '../../core/world-types';
import { startNear } from '../../perf/mem/crowds/near';
import { bootCrowds, type CrowdBoot } from './sim/boot';
import { startPlaces, type PlacesRuntime } from './places/runtime';

/**
 * Street crowds and the 'crowds' placement service.
 * Debug: `?mode=spectate&crowdAt=<hotspot>` (crowdAt needs mode=spectate), `?crowdDebug=1`,
 * `?crowdMap=1` (context overlay), `?crowdScale=<n>`.
 */
export default (): GameSystem => {
  let b: CrowdBoot, x: PlacesRuntime = {}, off: (() => void) | undefined;
  return {
    id: 'crowds', slot: 'crowds', order: -8, inSandbox: false,
    init(ctx) {
      b = bootCrowds(ctx); x = startPlaces(ctx, b.host);
      // After every system's onRaceEnd, so each layer can still undo its own hook.
      off = ctx.events.on('race:unloaded', () => b.host.sim.fans.clearHooks());
    },
    onRaceStart(r) { b.host.raceStart(r); startNear(b.host.ctx); return b.prepare(r); },
    onRaceEnd() { b?.host.raceEnd(); },
    onCity(on, ctx) { if (b && !ctx.race) b.city(on); },
    update(f) { x.update?.(f); b.update(f); },
    lateUpdate(f) { b.host.followCut(); b.host.draw(f.time, f.dt); },
    onQuality(q) { b.host.sim.setTier(q.level); b.host.renderer?.setQuality(q); },
    dispose() { off?.(); x.dispose?.(); b?.dispose(); },
  };
};
