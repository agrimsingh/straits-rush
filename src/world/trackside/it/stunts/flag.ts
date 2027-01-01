// Engineered ramps, wall rides and water furniture. `?it.stunts=0` restores the earlier look,
// `?it.stunts=<variant>` picks another build and `?it.stunts=dev` keeps every build switchable.

import { fixMode } from '../wallfix/flag';

export const VARIANTS = ['timber', 'marine'] as const;
export type Variant = (typeof VARIANTS)[number];

const TRACKS = new Set(['river-run', 'skyline-glide', 'chinatown-sprint']);

function asked(): string | null {
  return typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('it.stunts') ?? VARIANTS[0];
}

/** The variant in use on a track, 'dev', or null when off. */
export function stuntsMode(track: string): Variant | 'dev' | null {
  const v = asked();
  if (!v || v === '0' || !TRACKS.has(track)) return null;
  return v === 'dev' ? 'dev' : (VARIANTS as readonly string[]).includes(v) ? (v as Variant) : VARIANTS[0];
}

/** Set while a built kit carries this layer, so other owners know their objects were replaced. */
export const carried = { on: false };

/** True when another owner of a stunt object should leave it to this layer. */
export const stuntsOwn = (track: string) => { const m = stuntsMode(track); return carried.on && !!m && m !== 'dev'; };
export const stuntsDev = (track: string) => carried.on && stuntsMode(track) === 'dev';

/** Stock objects other owners keep apart in dev mode, so captures can switch between old and new. */
export const stock: { visible: boolean }[] = [];

/** Whether the Robinson Road stretch keeps its own wall ride and ramp: 'keep', 'apart' for switching in captures, or null. */
export function fixStock(track: string): 'keep' | 'apart' | null {
  if (!stuntsOwn(track)) return null;
  const m = fixMode(track);
  return m === 'earlier' ? 'keep' : m === 'dev' ? 'apart' : null;
}
