// Follow-up to riverfix on river-run's water course: a built deck at the jetty shortcut with a float line
// leading into it, and quay detail on the bank before Coleman Bridge. The course edge stays riverfix's.
// `?it.riverfix2=0` restores riverfix's dressing, `?it.riverfix2=<variant>` picks another build and
// `?it.riverfix2=dev` keeps every build switchable.

import { comboFlag } from '../rivercombo/flag';

export const SYSTEM = 'tracks-it-riverfix2';
/** `timber` decks the jetty in boards and moors a covered landing off a rubble wall; `stone` paves the jetty and steps the bank in granite. */
export const LOOKS = ['stone', 'timber'] as const;
export type Look = (typeof LOOKS)[number];

export const isLook = (v: string | null | undefined): v is Look => (LOOKS as readonly string[]).includes(v ?? '');

/** The build in use on a track, 'dev', or null when off. */
export function lookMode(track: string, q?: URLSearchParams): Look | 'dev' | null {
  if (track !== 'river-run') return null;
  const params = q ?? (typeof location === 'undefined' ? null : new URLSearchParams(location.search));
  if (!params) return null;
  const v = comboFlag('it.riverfix2', params);
  if (v === '0' || params.get('it.riverfix') === '0') return null;
  if (v === 'dev') return 'dev';
  return isLook(v) ? v : LOOKS[0];
}

export const firstLook = (m: Look | 'dev' | null): Look | null => (m === 'dev' ? LOOKS[0] : m);

/** Parts that can switch builds in dev mode. */
export const lookSwitches = new Map<string, (l: Look | null) => unknown>();
