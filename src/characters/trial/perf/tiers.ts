/** Tier choice with hysteresis and a short crossfade between tiers. */

export const TIER_FADE = 0.3;
/** Share of the reach on either side over which a figure keeps its tier. */
export const TIER_HOLD = 0.04;

export interface TierState { tier: number; from: number; mix: number }
export const newTier = (): TierState => ({ tier: -1, from: -1, mix: 1 });

/** Tier for distance `d`, given the tier held so far (-1 for none). `room(t)` says whether tier t has space. */
export function pickTier(d: number, held: number, reach: readonly number[], room: (t: number) => boolean): number {
  let t = 0;
  while (t < reach.length && d >= reach[t]! * (held < 0 ? 1 : held <= t ? 1 + TIER_HOLD : 1 - TIER_HOLD)) t++;
  while (t < reach.length && !room(t)) t++;
  return t;
}

/** Moves `s` toward tier `t`. Returns the outgoing tier while a crossfade runs, otherwise -1. */
export function stepTier(s: TierState, t: number, dt: number, snap: boolean): number {
  if (snap || s.tier < 0) { s.tier = t; s.from = -1; s.mix = 1; return -1; }
  if (t !== s.tier) {
    // Turning back mid-fade reverses it.
    if (t === s.from) s.mix = 1 - s.mix; else s.mix = 0;
    s.from = s.tier; s.tier = t;
  }
  if (s.from < 0) return -1;
  s.mix += Math.max(0, dt) / TIER_FADE;
  if (s.mix >= 1) { s.mix = 1; s.from = -1; }
  return s.from;
}

/** Dither window [lo, hi) packed into one float, as the r2 shader reads it. */
export const packWindow = (lo: number, hi: number) => Math.round(lo * 255) * 2 + (hi >= 0.999 ? 1.5 : hi);

/** Maps the windows of records [first, end) into the share [from, from + share) of `fade`. */
export function splitWindows(A: Float32Array, stride: number, first: number, end: number, fade: number, from: number, share: number) {
  for (let i = first; i < end; i++) {
    const o = i * stride + 7, w = A[o]!, q = Math.floor((w + 0.0005) / 2), lo = q / 255, hi = Math.min(fade, w - q * 2);
    A[o] = packWindow(fade * from + lo * share, Math.min(0.998, fade * from + hi * share));
  }
}
