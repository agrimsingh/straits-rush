// Modular stunt structures for the ramps and wall ride that `stunts` leaves alone.
// `?it.stunts2=0` restores the earlier look, `?it.stunts2=<variant>` picks another build and `?it.stunts2=dev` keeps every build switchable.

import { rampLook } from '../rampfix/flag';

export const VARIANTS = ['event', 'civic'] as const;
export type Variant = (typeof VARIANTS)[number];

/** The objects this layer builds on each track. */
export const SCOPE: Record<string, { ramps: string[]; walls?: string[] }> = {
  'supertree-loop': { ramps: ['shore-hop', 'grove-hop', 'home-hop'] },
  'marina-night': { ramps: ['wake'] },
  'skyline-glide': { ramps: ['meadow-hop', 'plaza-wall-starter'], walls: ['plaza-wall'] },
};

function asked(): string | null {
  return typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('it.stunts2') ?? VARIANTS[0];
}

export function modeOf(track: string): Variant | 'dev' | null {
  if (rampLook(track) === 'earlier') return null;
  const v = SCOPE[track] ? asked() : null;
  if (!v || v === '0') return null;
  return v === 'dev' ? 'dev' : (VARIANTS as readonly string[]).includes(v) ? (v as Variant) : VARIANTS[0];
}

/** Set while a built kit carries this layer. `dressed` turns on the fittings of a wall ride once its owner has built the face. */
export const carried: { on: boolean; dressed: (on: boolean) => void } = { on: false, dressed: () => {} };
/** Stock objects other owners keep apart in dev mode. */
export const stock: { visible: boolean }[] = [];

/** How another owner of a wall ride should treat its ramp: 'own' keeps drawing it, 'drop' leaves it out, 'apart' keeps it switchable. */
export function rideHandover(track: string, wall: string | undefined): 'own' | 'drop' | 'apart' {
  const m = carried.on && wall && SCOPE[track]?.walls?.includes(wall) ? modeOf(track) : null;
  return !m ? 'own' : m === 'dev' ? 'apart' : 'drop';
}
