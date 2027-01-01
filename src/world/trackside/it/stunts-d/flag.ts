// Built boost pads, grind rails and ramps. `?it.stunts-d=0` restores the earlier look,
// `?it.stunts-d=<variant>` picks another build and `?it.stunts-d=dev` keeps every build switchable.

export const VARIANTS = ['steel', 'works'] as const;
export type Variant = (typeof VARIANTS)[number];

const TRACKS = new Set(['marina-night', 'river-run', 'skyline-glide', 'chinatown-sprint', 'supertree-loop']);

/** The variant in use on a track, 'dev', or null when off. */
export function builtMode(track: string): Variant | 'dev' | null {
  if (typeof location === 'undefined' || !TRACKS.has(track)) return null;
  const v = new URLSearchParams(location.search).get('it.stunts-d') ?? VARIANTS[0];
  if (v === '0') return null;
  return v === 'dev' ? 'dev' : (VARIANTS as readonly string[]).includes(v) ? (v as Variant) : VARIANTS[0];
}
