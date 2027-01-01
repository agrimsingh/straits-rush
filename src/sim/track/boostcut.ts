// Evens out boost cuts across speed classes. Off-road braking is a fixed rate and boosts last a
// fixed time, so a faster class loses less and carries further over the same stretch. On these
// branches both are rescaled to cover the distance they cover in the standard class.
import type { SimApi } from '../sim';
import type { KartState } from '../types';
import { CLASS_SCALE, clamp, REF_SPEED } from './math';

const pierces = (src: string) => src === 'item' || src === 'pad' || src === 'glide';

/** Speed class scale of a kart, 1 in the standard class. */
export function classScale(sim: SimApi, k: KartState): number {
  const s = sim.services.handling?.state?.(k.id)?.speedScale;
  return typeof s === 'number' && s > 0 ? s : (CLASS_SCALE[sim.config.speedClass] ?? 1);
}

/**
 * Call after the controller stepped a kart on the slow surface of a boost cut.
 * `before` is its speed ahead of that step; `slow` the surface's speed factor.
 */
export function evenOutCut(sim: SimApi, k: KartState, before: number, slow: number, dt: number) {
  const c = classScale(sim, k);
  if (Math.abs(c - 1) < 0.01 || k.airborne) return;
  const h = sim.services.handling, hs = h?.state?.(k.id), O = h?.tuning?.offroad;
  if (!hs || !O || typeof hs.boostTime !== 'number' || hs.mode !== 'ground') return;

  // Boosts that cross off-road run down per metre covered.
  if (hs.boostTime > 0) {
    const list: { source: string; time: number }[] = Array.isArray(hs.boosts) ? hs.boosts : [];
    const adj = (1 - c) * dt;
    let any = false;
    for (const b of list) if (pierces(b.source)) {
      any = true;
      if (b === list[0] && pierces(hs.boostSource)) hs.boostTime = Math.max(1e-4, hs.boostTime + adj);
      else b.time = Math.max(1e-4, b.time + adj);
    }
    if (!list.length && pierces(hs.boostSource)) { any = true; hs.boostTime = Math.max(1e-4, hs.boostTime + adj); }
    if (any) { k.boost.time = hs.boostTime; return; }
  }
  if (hs.invulnTime > 0 || slow >= 0.9) return;

  // Braking distance grows with speed squared at a fixed rate, so scale the rate the same way.
  const lost = before - k.speed;
  const rate = O.decel * (hs.boostTime > 0 && hs.boostSource !== 'coin' ? (O.boostDecelScale ?? 1) : 1);
  if (lost < rate * dt * 0.5) return;
  const top = (sim.controller.topSpeed?.(k, sim) ?? REF_SPEED * c);
  const cap = top * clamp(1 - (1 - slow) * k.mods.offroad, 0.05, 1);
  const extra = rate * (c * c - 1) * dt;
  if (extra > 0 && k.speed > cap) k.speed = Math.max(cap, k.speed - extra);
  else if (extra < 0 && k.speed > cap + 0.05) k.speed = Math.min(before, k.speed - extra);
}
