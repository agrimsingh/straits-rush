// Switch and span of the rooftop and air-course race kit on skyline-glide.

export const SYSTEM = 'it-leap-c';
export const TRACK = 'skyline-glide';
/** Main-route metres this kit dresses: the rooftop deck, the glide and the landing on the water. */
export const FROM = 2100, TO = 3050;
export const VARIANTS = ['open', 'spar'] as const;
export type Variant = (typeof VARIANTS)[number];

/** `?it.leap-c=0` turns the kit off, a variant name picks a build and `dev` keeps every build switchable. */
export function modeOf(raw: URLSearchParams): Variant | 'dev' | null {
  const v = raw.get('it.leap-c');
  if (v === '0' || v === 'off') return null;
  if (v === 'dev') return 'dev';
  return (VARIANTS as readonly string[]).includes(v ?? '') ? (v as Variant) : VARIANTS[0];
}

/** Pieces of the launch infrastructure this kit takes over. While it is on they are built apart, and `lend` hides the named ones. */
export const LENT = ['cushions', 'fence', 'banners', 'ring'] as const;
export type Lent = (typeof LENT)[number];
export const lent = { lend: null as ((tags: readonly Lent[]) => void) | null };
