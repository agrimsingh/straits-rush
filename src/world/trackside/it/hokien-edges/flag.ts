// Upper Hokien Street on river-run, edged by one slim rail. `?it.hokien-edges=0` restores the earlier look
// and `=dev` keeps it switchable.
export const SYSTEM = 'it-hokien-edges';
export const TRACK = 'river-run';
export const RAIL = 'hokien-rail';
/** The stretch between the turn off South Bridge Road and the approach to New Bridge Road. */
export const FROM = 300, TO = 420;

export type Mode = 'on' | 'dev';

export function modeOf(track: string, q: { get(k: string): string | null } | null): Mode | null {
  if (track !== TRACK || !q) return null;
  const v = q.get('it.hokien-edges');
  if (v === '0' || v === 'off') return null;
  return v === 'dev' ? 'dev' : 'on';
}
