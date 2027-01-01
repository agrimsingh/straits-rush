// A calmer Robinson Road wall ride: plain hoarding and cladding, and a starter ramp that reads as part of the road.
// `?it.robinson-hoarding=0` restores the marked `wallfix` build, `=<variant>` picks another and `=dev` keeps every build switchable.

/** `calm` marks the ramp like a speed hump with one lane arrow, `marked` with two slimmer chevrons. */
export const CALMS = ['calm', 'marked'] as const;
export type Calm = (typeof CALMS)[number];
export const isCalm = (v: unknown): v is Calm => (CALMS as readonly unknown[]).includes(v);

/** The build in use, 'dev', or null for the marked build. */
export function calmMode(): Calm | 'dev' | null {
  if (typeof location === 'undefined') return null;
  const v = new URLSearchParams(location.search).get('it.robinson-hoarding') ?? CALMS[0];
  if (v === '0' || v === 'off') return null;
  return v === 'dev' ? 'dev' : isCalm(v) ? v : CALMS[0];
}

/** Live switch for captures and cost checks. */
export function exposeCalm(show: (v: string) => unknown) {
  if (calmMode() !== 'dev') return;
  (window as unknown as Record<string, unknown>).__robinsonHoarding = { show, set: (on: boolean) => show(on ? CALMS[0] : 'hoard') };
}
