// Clears the run of arches over Raffles Quay before the skyline-glide finish, so the towers stay in view.
// `?it.quay-finish-arches=0` restores the arches, `=<variant>` picks a build and `=dev` keeps them all for switching.

/** `drop` removes the arches; `posts` marks the same places with slim roadside masts. */
export const BUILDS = ['drop', 'posts'] as const;
export type Build = (typeof BUILDS)[number];
export type Mode = Build | 'dev';

export const isBuild = (q: string | null | undefined): q is Build => BUILDS.some((b) => b === q);

export function modeOf(q: string | null | undefined): Mode | null {
  if (q === '0' || q === 'off') return null;
  return q === 'dev' || isBuild(q) ? q : BUILDS[0];
}

/** Stations of the five arches, in metres before the finish line. */
export const BEFORE = [62, 50, 38, 26, 14];
