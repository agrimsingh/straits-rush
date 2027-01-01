// Look settings for the cluster.
import type { Vec3 } from '../../../core/types';

export const TUNE = {
  data: 'b-r1',
  /** Head-on reflectance of the Office Tower and One Upper Pickering glass. */
  f0: [0.17, 0.25, 0.34] as Vec3,
  pickF0: [0.14, 0.2, 0.28] as Vec3,
  envGain: 1.7,
  /** Night gain of the interior strips and share of office groups lit. */
  glow: 1.7,
  share: 0.52,
  /** Faint night light that keeps the pale frames readable. */
  frameGlow: 0.012,
  wallGlow: 0.012,
  homeGlow: 1.1,
  homeShare: 0.3,
  corrGlow: 2.0,
};
