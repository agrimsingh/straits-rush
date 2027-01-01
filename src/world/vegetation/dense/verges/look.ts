// Switch and tuning of the roadside clumps. Light enough to load before play.
import type { KitLook } from '../hedges/material';
import type { DenseLayout } from '../types';

export const VERGE_PACK = 'vegetation/dense/verges.pack.bin';
export const VERGE_TRACKS: readonly string[] = ['skyline-glide', 'river-run'];

/** `grow` scales the height of every row. */
export interface Look { grow: number; day: Partial<KitLook> }
const SUN: Partial<KitLook> = { gain: 1.0, sun: 0.95, sky: 1.3, top: 0.17, thru: 0.4, deep: 0.09, ao: 0.24 };
export const LOOKS: Record<string, Look> = {
  '1': { grow: 1, day: SUN },
};

/** Lets a layer built earlier in the race re-lay the beds beside its own stretch. */
export const vergeHook = {
  relay: null as ((l: DenseLayout) => DenseLayout) | null,
  /** Set by a layer that switches beds while running. Receives a function that redraws those beds `keep` accepts. */
  live: null as ((redraw: (keep: (id: string) => boolean) => void) => void) | null,
};

/** `?verges=0` keeps the stock verges. */
export function vergeLook(flag: string | null, track: string): Look | null {
  if (!VERGE_TRACKS.includes(track) || flag === '0' || flag === 'off') return null;
  return LOOKS[flag ?? '1'] ?? LOOKS['1'];
}
