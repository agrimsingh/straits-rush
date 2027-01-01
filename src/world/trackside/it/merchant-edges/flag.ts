// Merchant Road on river-run, dressed after photos of the street. `?it.merchant-edges=0` restores the earlier
// look and `=dev` keeps it switchable.
export const SYSTEM = 'it-merchant-edges';
export const TRACK = 'river-run';

export type Mode = 'on' | 'dev';

export function modeOf(track: string, q: { get(k: string): string | null } | null): Mode | null {
  if (track !== TRACK || !q) return null;
  const v = q.get('it.merchant-edges');
  if (v === '0' || v === 'off') return null;
  return v === 'dev' ? 'dev' : 'on';
}

/** Stretches each side takes over from the street-race kit. */
export const LEFT: [number, number] = [693, 807], RIGHT: [number, number] = [644.5, 792];
export const takes = (s: number, side: number) => { const [a, b] = side > 0 ? LEFT : RIGHT; return s >= a && s < b; };
