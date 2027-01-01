/** Camera response for one daytime lighting condition. Levels are display luma 0..1. */
export interface Profile {
  /** Median p5, p50, p95 and p99 of the reference photos. */
  p5: number; p50: number; p95: number; p99: number;
  /** Half width of the band around each target in which a frame is left alone. */
  z5: number; z50: number; z95: number; z99: number;
  /** How far the excess outside that band is corrected. */
  k5: number; k50: number; k95: number; k99: number;
  /** Largest anchor shift, and the bounds on the curve's slope. */
  shift: number; expand: number; squeeze: number;
  /** Local contrast on the meter and its pull. */
  local: number; kLocal: number;
  /** Dimming of shaded midtones, highlight rolloff, taming of strong colour, cooling and foliage darkening. */
  dim: number; rolloff: number; tame: number; cool: number; leaf: number;
  /**
   * Ground metering. gLit is the level of lit asphalt; gHold and gLift pull it down or up, with lifts
   * capped at gMax. gSplit separates sun from shade.
   */
  gLit: number; gSplit: number; gHold: number; gLift: number; gMax: number;
  gShade: number; gShadeK: number; gSpread: number; gSpreadK: number;
  /** Warmth of lit asphalt, coolness of shaded asphalt, chroma above which ground is left alone, lift of contact shadows. */
  gWarm: number; gCool: number; gChroma: number; gToe: number;
}

const L = (v: number) => +(v / 255).toFixed(4);

/**
 * Targets are medians over reference photos of each condition, excluding every photo used by the
 * lap and review views: 139 clear, 85 overcast, 80 dusk. Bands are about half the distance from the
 * median to the 20th and 80th percentiles. Asphalt levels and tints come from measured road photos;
 * dusk has none, so its ground is only lifted gently.
 */
export const PROFILES: Record<Condition, Profile> = {
  clear: { p5: L(24), p50: L(125), p95: L(224), p99: L(240), z5: L(0), z50: L(12), z95: L(4), z99: L(6), k5: 0.8, k50: 0.3, k95: 0.9, k99: 0.8, shift: 0.2, expand: 1.7, squeeze: 0.95,
    local: 0.088, kLocal: 0.6, dim: 0.12, rolloff: 1, tame: 0.22, cool: 0.006, leaf: 0,
    gLit: L(168), gSplit: 1, gHold: 1.0, gLift: 0.9, gMax: 0.22, gShade: L(73), gShadeK: 1.0, gSpread: L(30), gSpreadK: 0.3, gWarm: 0.008, gCool: 0.04, gChroma: 6, gToe: 0.12 },
  overcast: { p5: L(20), p50: L(120), p95: L(234), p99: L(248), z5: L(0), z50: L(12), z95: L(4), z99: L(6), k5: 0.95, k50: 0.4, k95: 0.9, k99: 0.85, shift: 0.24, expand: 2.0, squeeze: 0.95,
    local: 0.085, kLocal: 0.7, dim: 0.04, rolloff: 1, tame: 0.18, cool: 0.01, leaf: 0.1,
    gLit: L(128), gSplit: 0, gHold: 0.6, gLift: 0.9, gMax: 0.18, gShade: L(100), gShadeK: 0, gSpread: L(30), gSpreadK: 0.3, gWarm: 0.004, gCool: 0, gChroma: 6, gToe: 0.2 },
  dusk: { p5: L(22), p50: L(100), p95: L(210), p99: L(232), z5: L(2), z50: L(18), z95: L(8), z99: L(10), k5: 0.6, k50: 0.3, k95: 0.8, k99: 0.7, shift: 0.18, expand: 1.7, squeeze: 0.95,
    local: 0.073, kLocal: 0.6, dim: 0.04, rolloff: 1, tame: 0.2, cool: 0.035, leaf: 0.04,
    gLit: L(112), gSplit: 0, gHold: 0, gLift: 0.7, gMax: 0.1, gShade: L(80), gShadeK: 0, gSpread: L(40), gSpreadK: 0, gWarm: 0, gCool: 0, gChroma: 7, gToe: 0.12 },
};

export type Condition = 'clear' | 'overcast' | 'dusk';
export const CONDITIONS: Condition[] = ['clear', 'overcast', 'dusk'];
const KEYS = Object.keys(PROFILES.clear) as (keyof Profile)[];

const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How much of the response applies: 1 by day, fading to 0 after sunset. */
export const daylight = (sunY: number) => sm(-0.08, 0.02, sunY);

/** Weights of the three conditions for a sun height and cloud gloom. */
export function conditionWeights(sunY: number, gloom: number): Record<Condition, number> {
  const grey = sm(0.1, 0.4, gloom), dusk = sm(0.25, 0.06, sunY), day = 1 - dusk;
  return { clear: day * (1 - grey), overcast: day * grey, dusk };
}

export function blendProfile(w: Record<Condition, number>, out: Profile, set: Record<Condition, Profile> = PROFILES): Profile {
  for (const k of KEYS) { let v = 0; for (const c of CONDITIONS) v += set[c][k] * w[c]; out[k] = v; }
  return out;
}
