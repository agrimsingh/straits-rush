// The wall ride at the north end of Bayfront Bridge, partly glazed so The Helix, the shore trees and
// the towers show through it. `?mm.bay-wall=0` restores the opaque wall and `=dev` keeps both ready
// for live switching. `?mm.bay-wall-cues=0` leaves out the riding cues and `=dev` switches them live.

export type Mode = 'on' | 'dev';
/** Whether the open wall carries riding cues. */
export type Cues = 'cued' | 'plain';

export const FLAG = 'mm.bay-wall';
export const CUES_FLAG = 'mm.bay-wall-cues';
/** The wall ride this applies to. */
export const WALL = 'bay-wall';

export function modeOf(q: string | null | undefined): Mode | null {
  if (q === '0' || q === 'off') return null;
  return q === 'dev' ? q : 'on';
}

export function cuesOf(q: string | null | undefined): Cues | 'dev' {
  const m = modeOf(q);
  return m === 'on' ? 'cued' : m ?? 'plain';
}

/** Builds to prepare, the one shown first. */
export const cuesFor = (m: Cues | 'dev'): Cues[] => (m === 'dev' ? ['cued', 'plain'] : [m]);
