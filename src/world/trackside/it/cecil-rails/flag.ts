// Open boundary along Cecil Street on chinatown-sprint. Safe to import anywhere.
// `?it.cecil-rails=0` restores the barred railing on the kerb, `=dev` keeps both switchable.

export const FLAG = 'it.cecil-rails';
export const LOOKS = ['posts', 'rail'] as const;
export type Look = (typeof LOOKS)[number];

export const openOf = (flag: string | null): Look | 'dev' | null => (flag === '0' ? null : flag === 'dev' ? 'dev' : LOOKS.find((l) => l === flag) ?? LOOKS[0]);

/** Key of the geometry that the park shortcut keeps apart in `dev` mode. */
export const APART = 900000;

/**
 * State shared with the dressing of the park shortcut, which leaves its rail off the nose where it rejoins
 * Cecil Street. `apply` shows or hides that rail in `dev` mode.
 */
export const nose: { mode: 'keep' | 'open' | 'dev'; open: boolean; apply: ((open: boolean) => void) | null } = { mode: 'keep', open: false, apply: null };
export function openNose(open: boolean) { nose.open = open; nose.apply?.(open); }
