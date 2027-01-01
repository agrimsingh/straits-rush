// The corner from Park Street into Straits View on skyline-glide, opened up. `?it.straits-corner=0` restores its
// grandstands, `=<variant>` picks another build and `=dev` keeps every build switchable.

/** `steps` stands the crowd on low stone terraces behind planted beds; `half` lowers the scaffold decks; `drop` clears the corner. */
export const LOOKS = ['steps', 'half', 'drop'] as const;
export type Look = (typeof LOOKS)[number];
export const SITE = 'straits';

export function lookOf(q: URLSearchParams): Look | 'dev' | null {
  const v = q.get('it.straits-corner');
  // An explicit `corners` choice keeps that layer in charge.
  if (v === '0' || v === 'off' || (v === null && q.has('it.corners'))) return null;
  return v === 'dev' ? 'dev' : LOOKS.find((l) => l === v) ?? LOOKS[0];
}
