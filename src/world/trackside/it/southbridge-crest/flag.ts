// Opens the edges of the crest on South Bridge Road and the turn into Upper Hokien Street after it.
// `?it.southbridge-crest=0` restores the walled edges, `=dev` keeps both for switching.

export const BUILDS = ['kerb'] as const;
export type Build = (typeof BUILDS)[number];
export type Mode = Build | 'dev';

export const isBuild = (q: string | null | undefined): q is Build => BUILDS.some((b) => b === q);

export function modeOf(q: string | null | undefined): Mode | null {
  if (q === '0' || q === 'off') return null;
  return q === 'dev' || isBuild(q) ? q : BUILDS[0];
}

/** The crest deck, in metres along river-run. */
export const DECK: [number, number] = [183, 247];
/** Race dressing of the Upper Hokien stretch before this station is rebuilt. */
export const TURN_END = 300;
