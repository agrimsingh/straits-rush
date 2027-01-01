// Lighter edges on South Bridge Road, chinatown-sprint s 390–690. Safe to import anywhere.
// `?it.southbridge-edges=0` restores the yellow barriers, banners and large chevron boards, `=rail` keeps the rail on the straight too, `=dev` keeps both switchable.

export const FLAG = 'it.southbridge-edges';
export const LOOKS = ['mixed', 'rail'] as const;
export type Look = (typeof LOOKS)[number];
export const openOf = (flag: string | null): Look | 'dev' | null => (flag === '0' ? null : flag === 'dev' ? 'dev' : LOOKS.find((l) => l === flag) ?? LOOKS[0]);
