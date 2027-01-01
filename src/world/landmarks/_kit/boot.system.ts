// Starts landmark downloads and worker builds as soon as a race in the city begins loading.
import * as THREE from 'three';
import type { GameSystem, WorldContext } from '../../../core/world-types';
import { prepareLandmarks } from './register';

const seen = new WeakSet<object>();
function begin(ctx: WorldContext) {
  const race = ctx.race;
  if (!race || seen.has(race) || !ctx.inCity) return;
  seen.add(race);
  const app = ctx.game as unknown as { camOverride?: unknown; manual?: boolean } | undefined;
  const p = !app?.camOverride && !app?.manual ? race.pose(race.focus)?.pos : null;
  prepareLandmarks(ctx, p ? new THREE.Vector3(p.x, p.y + 2.5, p.z) : null);
}

const system: GameSystem = {
  id: 'landmarks-boot', order: -80, inSandbox: false,
  enabled: (ctx) => !ctx.params.manual && !ctx.params.without?.has('landmarks'),
  onCity(on, ctx) { if (on) begin(ctx); },
  // The city may already have been on.
  onRaceStart(_race, ctx) { begin(ctx); },
};
export default system;
