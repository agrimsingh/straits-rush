// Stunt set pieces. `?it.stunts-c=0` turns them off, `?it.stunts-c=<variant>` picks a build
// and `?it.stunts-c=dev` keeps every build switchable for captures.

export const SYSTEM = 'it-stunts-c';
/** `stands` fills the bay stands with baked spectators; `fleet` moors spectator boats and barges there. */
export const VARIANTS = ['stands', 'fleet'] as const;
export type Variant = (typeof VARIANTS)[number];
export type Mode = Variant | 'dev';

/** Ramp ids dressed on each track. Ramps inside stretches owned by others are left out. */
export const RAMPS: Record<string, string[]> = {
  'river-run': ['wake-1', 'pontoon-mid', 'wake-2'],
  'skyline-glide': ['wake-a', 'wake-b', 'plaza-hop'],
  'chinatown-sprint': ['cross-hop'],
};
export const RAILS: Record<string, string[]> = { 'river-run': ['riverwall-rail'] };

export function modeFor(track: string, q: URLSearchParams): Mode | null {
  if (!RAMPS[track]) return null;
  const v = q.get('it.stunts-c');
  if (v === '0') return null;
  if (v === 'dev') return 'dev';
  return (VARIANTS as readonly string[]).includes(v ?? '') ? (v as Variant) : VARIANTS[0];
}
