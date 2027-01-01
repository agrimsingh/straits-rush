/**
 * Read-only facts the simulation shares with presentation: where the latest hit on each kart
 * came from, and the dive reserve of a guided glide. Nothing here changes race outcomes.
 */
import type { SimApi } from './sim';

export interface HitContact {
  /** Sim tick of the hit. */
  tick: number;
  /** Unit horizontal world direction the hit pushes the victim, from the source through the kart. */
  dx: number;
  dz: number;
  /** The same push in the victim's frame: + forward and + left. */
  forward: number;
  left: number;
  /** 0 nudge, 1 spin, 2 crash, 3 slam. */
  level: number;
  /** Item that struck. */
  item: string;
  /** Seconds the victim is stunned. */
  seconds: number;
  /** True when the hit only slowed a gliding or riding kart. */
  soft: boolean;
}

export interface GlideReserve {
  /** Share of the reserve left, 0..1. */
  fill: number;
  /** Current speed change from pitch: + while diving, - while climbing to refill. */
  surge: number;
  /** Whether climbing can still add to the reserve on this flight. */
  refillable: boolean;
}

/** Record the contact of a hit. Call before the `hit` event is emitted. */
export function recordContact(
  sim: SimApi, kart: number, heading: number, dx: number, dz: number,
  o: Pick<HitContact, 'level' | 'item' | 'seconds' | 'soft'>,
): HitContact {
  const sn = Math.sin(heading), cs = Math.cos(heading);
  let l = Math.hypot(dx, dz);
  if (!(l > 1e-3)) { dx = -sn; dz = -cs; l = 1; }
  dx /= l; dz /= l;
  const c: HitContact = { tick: sim.tick, dx, dz, forward: -sn * dx - cs * dz, left: -cs * dx + sn * dz, ...o };
  (sim.services.hitContacts ??= [])[kart] = c;
  return c;
}

/** Contact of the latest item hit on `kart`, if any. */
export const lastContact = (sim: SimApi, kart: number): HitContact | undefined => sim.services.hitContacts?.[kart];

/** Dive reserve of `kart` while it flies a guided glide, else null. */
export function glideReserve(sim: SimApi, kart: number): GlideReserve | null {
  const h = sim.services.handling, G = h?.tuning?.glideGuide, k = h?.state?.(kart), st = k?.core?.guide;
  if (!G || !st || k.mode !== 'glide') return null;
  const bank = st.bank ?? G.diveBank, earn = st.earn ?? G.diveEarn;
  return { fill: Math.max(0, Math.min(1, bank / G.bankMax)), surge: st.surge ?? 0, refillable: earn > 0 };
}
