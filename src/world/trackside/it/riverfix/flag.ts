// Opens the Singapore River on river-run: low course marks in place of the stunt layers' jetties,
// stands and towers, and a quieter grind rail. `?it.riverfix=0` restores the earlier dressing,
// `?it.riverfix=<variant>` picks another build and `?it.riverfix=dev` keeps every build switchable.

export const SYSTEM = 'tracks-it-riverfix';
/** `floats` strings moulded floats between squat buoys; `buoys` spaces separate low buoys along a thin line. */
export const VARIANTS = ['floats', 'buoys'] as const;
export type Fix = (typeof VARIANTS)[number];

export const isFix = (v: string | null | undefined): v is Fix => (VARIANTS as readonly string[]).includes(v ?? '');

/** The build in use on a track, 'dev', or null when off. */
export function fixMode(track: string, q?: URLSearchParams): Fix | 'dev' | null {
  if (track !== 'river-run') return null;
  const params = q ?? (typeof location === 'undefined' ? null : new URLSearchParams(location.search));
  if (!params) return null;
  const v = params.get('it.riverfix');
  if (v === '0') return null;
  if (v === 'dev') return 'dev';
  return isFix(v) ? v : VARIANTS[0];
}

/** The build a layer starts with. */
export const firstFix = (m: Fix | 'dev' | null): Fix | null => (m === 'dev' ? VARIANTS[0] : m);

/** Layers that can switch builds in dev mode. */
export const switches = new Map<string, (f: Fix | null) => unknown>();
