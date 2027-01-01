// The Straits View wall ride on skyline-glide, rebuilt to sit in the real street.
// `?it.boulevard-wall=0` restores the earlier wall, `=<variant>` picks another build and `=dev` keeps every build switchable.

/** `low` adds a concrete bank and riding cues to `glass`, which sets the glazing in a pale steel grid; `clear` holds it with glass fins and few posts. */
export const LOOKS = ['low', 'glass', 'clear'] as const;
export type Look = (typeof LOOKS)[number];
export const FLAG = 'it.boulevard-wall';
/** `=0` restores the plain glazing and `=dev` exposes `__boulevardCues.set(on)`. */
export const CUES_FLAG = 'it.boulevard-wall-cues';
export const TRACK = 'skyline-glide', WALL = 'plaza-wall';

export function lookOf(track: string, q: URLSearchParams | null = typeof location === 'undefined' ? null : new URLSearchParams(location.search)): Look | 'dev' | null {
  if (track !== TRACK || !q) return null;
  const v = q.get(FLAG), c = q.get(CUES_FLAG);
  // An explicit `stunts2` choice keeps that layer in charge.
  if (v === '0' || v === 'off' || (v === null && q.has('it.stunts2'))) return null;
  if (v === 'dev' || c === 'dev') return 'dev';
  return LOOKS.find((l) => l === v) ?? (c === '0' || c === 'off' ? 'glass' : LOOKS[0]);
}

/** Whether `dev` mode compares the cued wall with the plain glazing. */
export const cuesDev = (q: URLSearchParams | null = typeof location === 'undefined' ? null : new URLSearchParams(location.search)) => q?.get(CUES_FLAG) === 'dev';

/** Metres above the road: top of the granite foot, and the hedge behind the glazing from `e0` to `e1` behind the riding face. */
export const FOOT = 0.6;
export const HEDGE = { e0: 0.6, e1: 2.2, y: 0.5, h: 0.9 };

/** What the owner of the earlier wall face hands over: `show` swaps its face and planting for a look, or back with null. */
export interface Host { shadows: boolean; show(look: Look | null): void }

/** Link between the layer that builds the wall and the stretch that drew its earlier face. */
export const link: { mode: Look | 'dev' | null; host(h: Host | null): void } = { mode: null, host: () => {} };
