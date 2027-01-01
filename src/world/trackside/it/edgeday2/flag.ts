// Switch and span of the open race edges on the run out of Marina Meadows to the launch ramp of skyline-glide.

export const SYSTEM = 'it-edgeday2';
export const TRACK = 'skyline-glide';
/** From where the meadows kit ends to the foot of the launch ramp, which keeps its own edges. */
export const S0 = 1312, S1 = 1723;
export const VARIANTS = ['railed', 'fenced'] as const;
export type Variant = (typeof VARIANTS)[number];

/** `?it.edgeday2=0` turns these edges off and a variant name picks a build. */
export function modeOf(raw: URLSearchParams): Variant | null {
  const v = raw.get('it.edgeday2');
  if (v === '0' || v === 'off') return null;
  return (VARIANTS as readonly string[]).includes(v ?? '') ? (v as Variant) : VARIANTS[0];
}

/**
 * What the launch infrastructure lends this layer. While this layer is on, its barriers before the ramp and the rigs
 * beside the corners are built apart, and `lend(true)` hides them.
 */
export const lent = {
  lend: null as ((on: boolean) => void) | null,
};
