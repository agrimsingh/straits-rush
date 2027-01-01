// The corner from Straits View into Commerce Street on skyline-glide, opened up. `?it.commerce-corner=0` restores
// its grandstands, `=<variant>` picks another build and `=dev` keeps every build switchable.

/** `bank` stands the crowd on a raised lawn behind shrubs; `steps` on low stone terraces; `half` lowers the scaffold decks; `drop` clears the corner. */
export const LOOKS = ['bank', 'steps', 'half', 'drop'] as const;
export type Look = (typeof LOOKS)[number];

export function lookOf(q: URLSearchParams): Look | 'dev' | null {
  const v = q.get('it.commerce-corner');
  // An explicit `corners` choice keeps that layer in charge.
  if (v === '0' || v === 'off' || (v === null && q.has('it.corners'))) return null;
  return v === 'dev' ? 'dev' : LOOKS.find((l) => l === v) ?? LOOKS[0];
}
