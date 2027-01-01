// Spreads long trackside builds over frames and warms late draws. `?it.itperf=0` builds in one go as before.

export function itperfOn(raw: { get(k: string): string | null } | null | undefined = typeof location === 'undefined' ? null : new URLSearchParams(location.search)): boolean {
  const v = raw?.get('it.itperf');
  return v !== '0' && v !== 'off';
}

/** Trackside builds waiting for or holding their turn. */
export const builds = { pending: 0 };
