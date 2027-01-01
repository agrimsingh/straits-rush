// Garden ramps on supertree-loop in place of the timber decks of `stunts2`.
// `?it.rampfix=0` brings the timber decks back; `?it.rampfix=path|paved|earlier` picks a variant.

export type GardenLook = 'path' | 'paved';
export type RampLook = GardenLook | 'earlier';
const DEFAULT: RampLook = 'paved';

export function rampLook(track: string): RampLook | null {
  if (track !== 'supertree-loop' || typeof location === 'undefined') return null;
  const q = new URLSearchParams(location.search), v = q.get('it.rampfix');
  // An explicit `stunts2` choice keeps that layer in charge.
  if (v === '0' || (v === null && q.has('it.stunts2'))) return null;
  return v === 'path' || v === 'paved' || v === 'earlier' ? v : DEFAULT;
}

export const SYSTEM = 'it-rampfix';

/** One bank beside a ramp. `at(a, y, h)` is `a` metres out from the kerb and `y` metres up the rise; `outer(y)` is its width there. */
export interface Bank { side: number; width: number; at(a: number, y: number, h: number): [number, number, number]; outer(y: number): number }
export interface Bed { id: string; seed: number; look: GardenLook; length: number; centre: [number, number, number]; banks: Bank[]; lights: [number, number, number][] }

/** Banks of the ramps built last, which the ground cover dresses. */
export const beds: { list: Bed[] } = { list: [] };
