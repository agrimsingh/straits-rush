// The wall ride on Esplanade Bridge, rebuilt in clear panels so the Fullerton shows through it.
// `?it.fullerton-wall=0` restores the opaque wall, `=<variant>` picks a build and `=dev` keeps them all for switching.

/** `marked` carries riding cues on framed glazing. */
export const BUILDS = ['marked'] as const;
export type Build = (typeof BUILDS)[number];
export type Mode = Build | 'dev';

/** The wall ride this applies to. */
export const WALL = 'esp-wall';

export const isBuild = (q: string | null | undefined): q is Build => BUILDS.some((b) => b === q);

export function modeOf(q: string | null | undefined): Mode | null {
  if (q === '0' || q === 'off') return null;
  return q === 'dev' || isBuild(q) ? q : BUILDS[0];
}
