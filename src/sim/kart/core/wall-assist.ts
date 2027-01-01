import { K } from '../moves/traversal/state';
import { SIM_DT, SIM_HZ, makeWallHits, type KartState, type KartWorld } from '../types';

const buf = makeWallHits(6);
const PULL = 'coreWallPull';

/** Leaving a starter ramp while steering toward a nearby rideable wall draws the kart to it. */
export function wallAssist(k: KartState, fromRamp: boolean, steer: number, world: KartWorld, reach: number, pull: number): void {
  const e = k.ext;
  if (k.mode !== 'air' || reach <= 0 || e[K.wallLock] !== undefined || e[K.flight] !== undefined) {
    if (e[PULL] !== undefined) delete e[PULL];
    return;
  }
  if (!fromRamp) return;
  const lx = -Math.cos(k.heading), lz = Math.sin(k.heading);
  if (e[PULL] === undefined) {
    if (Math.abs(steer) < 0.4 || (k.tick % (SIM_HZ / 20)) !== 0) return;
    const side = Math.sign(steer);
    for (let d = 1; d <= reach; d += 1) {
      const n = world.walls(k.pos.x + lx * side * d, k.pos.y, k.pos.z + lz * side * d, 1, buf);
      if (!n) continue;
      for (let i = 0; i < n; i++) if (buf[i].rideable && -(buf[i].nx * lx + buf[i].nz * lz) * side > 0.7) e[PULL] = side;
      break;
    }
    if (e[PULL] === undefined) return;
  }
  const side = e[PULL];
  if (steer * side < -0.3) { delete e[PULL]; return; }
  const lat = (k.knock.x * lx + k.knock.z * lz) * side;
  // Applied each tick to hold the sideways drift near `pull` against knock decay.
  const add = Math.min(pull - lat, Math.max(60, 6 * pull) * SIM_DT);
  if (add > 0) { k.knock.x += lx * side * add; k.knock.z += lz * side * add; }
}
