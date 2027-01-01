// Shapes of the reserved lane and of trailed items, shared with renderers and AI.
import type { KartState, Vec3 } from '../race/kart';
import data from './tuning/tuning.json';
import type { ItemFamily } from './types';

/** Reserved lane around the owner's kart centre, in the kart's heading frame (metres). */
export const GUARD_LANE = {
  halfWidth: data.guard.halfWidth,
  ahead: data.guard.ahead,
  behind: data.guard.behind,
  height: data.guard.height,
} as const;

/** Local offset [forward, left] of trailed charge `i` of `count`. Index 0 is nearest the kart. */
export function trailOffset(item: ItemFamily, i: number, count: number, out = { forward: 0, left: 0, height: 0 }) {
  const t = data.trail;
  if (item === 'homing_kite') {
    const a = (i - (count - 1) / 2) * t.fanStepDeg * (Math.PI / 180);
    const r = count > 1 ? t.fanRadius : t.behind;
    out.forward = -Math.cos(a) * r;
    out.left = Math.sin(a) * r;
    out.height = 1.0;
  } else {
    out.forward = -(t.behind + i * t.spacing);
    out.left = 0;
    out.height = item === 'durian_trap' ? data.trap.height : data.shot.height;
  }
  return out;
}

const tmp = { forward: 0, left: 0, height: 0 };
/** World position of trailed charge `i`. */
export function trailPos(k: Pick<KartState, 'pos' | 'heading'>, item: ItemFamily, i: number, count: number, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
  const o = trailOffset(item, i, count, tmp);
  const sn = Math.sin(k.heading), cs = Math.cos(k.heading);
  out.x = k.pos.x - sn * o.forward - cs * o.left;
  out.y = k.pos.y + o.height;
  out.z = k.pos.z - cs * o.forward + sn * o.left;
  return out;
}
