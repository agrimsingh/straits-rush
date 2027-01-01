// The Robinson Road wall ride and its starter ramp, dressed to match the site hoarding in front of Robinson Point.
// `?it.wallfix=0` restores the timber build, `?it.wallfix=<variant>` picks another and `?it.wallfix=dev` keeps every build switchable.

import { calmMode, isCalm, type Calm } from '../robinson-hoarding/flag';

/** `hoard` is grey metal hoarding over a concrete foot, `precast` a cast concrete wall under metal cladding, `earlier` the stretch's own dressing. */
export const FIXES = ['hoard', 'precast', 'earlier'] as const;
export type Fix = (typeof FIXES)[number] | Calm;
export const isFix = (v: string): v is Fix => (FIXES as readonly string[]).includes(v) || isCalm(v);
/** The build shown when none is asked for. */
export const firstFix = (): Fix => { const c = calmMode(); return c === 'dev' ? 'hoard' : c ?? FIXES[0]; };
export const TRACK = 'chinatown-sprint';
const WALL = 'rob-wall';

/** The build in use on a track, 'dev', or null when off. */
export function fixMode(track: string): Fix | 'dev' | null {
  if (track !== TRACK || typeof location === 'undefined') return null;
  const v = new URLSearchParams(location.search).get('it.wallfix');
  if (v === null) return calmMode() ?? FIXES[0];
  if (v === '0' || v === 'off') return null;
  return v === 'dev' ? 'dev' : (FIXES as readonly string[]).includes(v) ? (v as Fix) : FIXES[0];
}
export const fixes = (id: unknown) => String(id).startsWith(WALL);
