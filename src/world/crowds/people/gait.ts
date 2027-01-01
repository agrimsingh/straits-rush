/** Gait timing shared by the baker, the renderer and tests. Lengths in canonical metres (scale 1). */
import { ANKLE_Y, BALL_F, HEEL_B } from './rig';

export interface GaitDef {
  /** Fraction of the cycle each foot is on the ground. */
  duty: number;
  /** Phase at which the flat ankle passes under the body centre. */
  mid: number;
  minL: number; maxL: number; levels: number;
  frames: number;
  strike: number;   // toe-up pitch at contact
  push: number;     // heel-up pitch at toe off
  flat0: number; flat1: number; // fractions of stance
}

const W = { duty: 0.59, mid: 0.235, minL: 0.3, maxL: 1.6, levels: 5, frames: 40, strike: 0.35, push: 1.05, flat0: 0.14, flat1: 0.6 };
const OLD = { duty: 0.61, mid: 0.245, minL: 0.3, maxL: 1.4, levels: 4, frames: 36, strike: 0.28, push: 0.98, flat0: 0.13, flat1: 0.59 };

/**
 * Walks: walk (even), walk2 (loose), walk3 (brisk), heavy (fuller build), child, bag (load in the left hand),
 * tote (shoulder bag on the right), pack (rucksack), stiff and stiff2 (older adults).
 * Most variants share stance timing.
 */
export const GAITS: Record<'walk' | 'walk2' | 'walk3' | 'heavy' | 'child' | 'bag' | 'tote' | 'pack' | 'hurry' | 'stiff' | 'stiff2' | 'run' | 'stairsUp' | 'stairsDown', GaitDef> = {
  walk: { ...W, levels: 6 },
  walk2: { ...W, levels: 6 },
  walk3: { ...W },
  heavy: { ...W, duty: 0.61, maxL: 1.5, strike: 0.29, push: 1.0 },
  child: { ...W, minL: 0.4, maxL: 1.7, strike: 0.29 },
  bag: { ...W },
  tote: { ...W },
  pack: { ...W },
  hurry: { ...W, levels: 4, frames: 32 },
  stiff: { ...OLD, levels: 5 },
  stiff2: { ...OLD },
  run: { duty: 0.3, mid: 0.09, minL: 0.9, maxL: 2.8, levels: 6, frames: 48, strike: 0.12, push: 0.95, flat0: 0.15, flat1: 0.4 },
  stairsUp: { duty: 0.64, mid: 0.3, minL: 0.45, maxL: 0.85, levels: 3, frames: 32, strike: 0, push: 0.4, flat0: 0.01, flat1: 0.7 },
  stairsDown: { duty: 0.64, mid: 0.36, minL: 0.45, maxL: 0.85, levels: 3, frames: 32, strike: -0.2, push: 0.35, flat0: 0.18, flat1: 0.72 },
};
export type GaitName = keyof typeof GAITS;
/** Gaits followed in the atlas by a second upper-body take on identical legs. */
export const VARYING: Partial<Record<GaitName, 1>> = { walk: 1, walk2: 1, walk3: 1, heavy: 1, stiff: 1 };

const sm = (t: number) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };

/** Foot pitch (toe up +) during stance, s in 0..1. Same for every stride level so lerped levels stay planted. */
export function stancePitch(g: GaitDef, s: number) {
  if (s < g.flat0) { const u = 1 - s / g.flat0; return g.strike * (1 - sm(1 - u)) * 0.5 + g.strike * 0.5 * u * u; }
  if (s > g.flat1) { const u = (s - g.flat1) / (1 - g.flat1); return -g.push * u * u * (g.duty > 0.5 ? 0.4 + 0.6 * u : 0.6 + 0.4 * u); }
  return 0;
}

/** Ankle offset (forward, up) from the ground point under the flat ankle. */
export function rollAnkle(pitch: number): [number, number] {
  const c = pitch > 0 ? -HEEL_B : BALL_F;
  const f = -c, y = ANKLE_Y, co = Math.cos(pitch), si = Math.sin(pitch);
  return [c + f * co - y * si, f * si + y * co];
}

/**
 * Cycle length in world metres. Adults walk about 1.47 m per cycle at 1.35 m/s, or 110 steps a minute.
 * Length grows with speed^0.6 and stature^0.55 (constant-Froude scaling).
 */
export function cycleLength(kind: GaitName, speed: number, scale: number, character: number) {
  const g = GAITS[kind];
  const v = Math.max(0.15, Math.abs(speed));
  const hs = Math.pow(scale, 0.55);
  let L: number;
  if (kind === 'run') L = 2.05 * Math.pow(v / 2.9, 0.7) * hs;
  // One foot per tread: two treads of about 0.28 m, whatever the walker's size or pace.
  else if (kind === 'stairsUp' || kind === 'stairsDown') { L = 0.56; character = 1; }
  else L = 1.47 * Math.pow(v / 1.35, 0.6) * hs * (kind === 'heavy' ? 0.98 : kind === 'stiff' || kind === 'stiff2' ? 1.02 : kind === 'bag' ? 0.99 : kind === 'hurry' ? 1.03 : 1);
  L *= character;
  // Past 1.52 m the rig's legs can only reach by dropping the hips.
  const most = kind !== 'run' && g.maxL > 1.52 ? 1.52 : g.maxL;
  return Math.min(most * scale, Math.max(g.minL * scale, L));
}
