// The ground under the expressway viaducts on Raffles Avenue, opened up. `?it.viaduct-venues=0` restores its two
// roofed grandstands, `=<variant>` picks another build and `=dev` keeps every build switchable.

/** `walk` stands the crowd on a single low plinth; `steps` on low concrete terraces; `decks` on low open bleachers; `drop` clears the ground. */
export const LOOKS = ['walk', 'steps', 'decks', 'drop'] as const;
export type Look = (typeof LOOKS)[number];

export function lookOf(q: URLSearchParams): Look | 'dev' | null {
  const v = q.get('it.viaduct-venues');
  // An explicit `causeway-b` choice keeps that layer in charge.
  if (v === '0' || v === 'off' || (v === null && q.has('it.causeway-b'))) return null;
  return v === 'dev' ? 'dev' : LOOKS.find((l) => l === v) ?? LOOKS[0];
}
