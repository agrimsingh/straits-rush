/** Which baked models exist and which one stands in for a request. */
import { DEFAULT_KART, KARTS, RACERS, liveryFor, racerInfo, type Livery } from '../../vehicles/core/catalog';
import { harmonise } from '../../vehicles/karts/breezeblock/livery';

export const RACER_IDS = RACERS.map((r) => r.id).sort();
export const KART_IDS = KARTS.map((k) => k.id).sort();

export function resolveRacer(id: string, slot = 0): string {
  return RACER_IDS.includes(id) ? id : RACER_IDS[Math.abs(slot) % RACER_IDS.length];
}
export function resolveKart(id: string, slot = 0): string {
  return KART_IDS.includes(id) ? id : KART_IDS[Math.abs(slot) % KART_IDS.length];
}
/** Fill in variety when the sim left the default grid untouched. */
export function pickIds(k: { id: number; racerId: string; kartId: string }, explicit: boolean) {
  if (explicit) return { racerId: k.racerId, kartId: k.kartId };
  const r = RACERS[k.id % RACERS.length], id = k.id >= 10 ? r.id : k.racerId;
  return { racerId: id, kartId: (racerInfo(id) ?? r).favoredKarts[0] ?? DEFAULT_KART };
}
export function liveryOf(kartId: string, racerId: string | null): Livery {
  const l = liveryFor(kartId, racerId);
  return kartId === 'breezeblock' ? harmonise(l) : l;
}

/** Rivals allowed the middle level of detail, and how far it reaches. */
export const NEAR_RIVALS = 4, NEAR_RANGE = 28;
export function rivalLod(rank: number, dist: number, cur: number): 1 | 2 {
  if (rank >= NEAR_RIVALS) return 2;
  return dist < NEAR_RANGE * (cur === 1 ? 1.1 : 0.9) ? 1 : 2;
}

/** Extra rim light for a rival: none by day, growing with distance after dusk. */
export function rivalEmphasis(night: number, dist: number): number {
  const n = Math.min(1, Math.max(0, (night - 0.2) / 0.5)), d = Math.min(1, Math.max(0, (dist - 6) / 24));
  return n * (0.35 + 0.65 * d);
}
