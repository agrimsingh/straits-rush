// Lighter edges on McCallum Street, chinatown-sprint s 1740–1860. Safe to import anywhere.
// `?it.mccallum-edges=0` restores the bannered barriers and large chevron boards, `=dev` keeps both switchable.

export const FLAG = 'it.mccallum-edges';
export const openOf = (flag: string | null): 'on' | 'dev' | null => (flag === '0' ? null : flag === 'dev' ? 'dev' : 'on');

/** The barriers and boards before this route position give way. It falls on a joint of the barriers. */
export const END = 1860;
