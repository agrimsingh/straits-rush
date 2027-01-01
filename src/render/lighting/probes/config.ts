import type { QualityTier } from '../shared';

export interface ProbeConfig {
  /** Edge of the world grid cell that holds one probe, in metres. */
  cell: number;
  /** How far ahead of the camera the active probes centre. */
  lead: number;
  /** Distance from that centre over which probes apply, and the width of the fade at its edge. */
  reach: number;
  fade: number;
  /** Camera height above ground at which probes start and finish fading out. */
  ceiling: [number, number];
}

export const PROBE_CONFIG: ProbeConfig = { cell: 90, lead: 45, reach: 260, fade: 80, ceiling: [140, 220] };

export interface ProbeTier {
  /** Probes blended at once. */
  count: number;
  /** Refinements of the depth-sized shell used for parallax. */
  steps: number;
  /** Rougher surfaces keep the global environment. */
  maxRough: number;
  /** Frames between pairs of captured faces during live play. */
  every: number;
}

export const PROBE_TIERS: Record<QualityTier, ProbeTier | null> = {
  low: null,
  medium: null, // too costly for the 60 fps target
  high: { count: 4, steps: 2, maxRough: 0.7, every: 3 },
  ultra: { count: 4, steps: 3, maxRough: 0.7, every: 3 },
};
