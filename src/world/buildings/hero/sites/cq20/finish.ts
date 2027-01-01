// Site reflections and weathering for 20 Collyer Quay, graded against the street and bay photos.
import type { HeroFinish } from '../../reflections';
import { CAPPING } from './curtain';
import { NL } from './night';
import { P, PTOP, S, SOFFIT, STREET, TUNE, y } from './kit';

export const FINISH: HeroFinish = {
  probes: [
    // In front of the tower, above the trees. Seen from the bay the glass is deep and even.
    { pos: P(STREET, 26, 55, 6), heights: [y(SOFFIT + 0.05), y(200)], reach: 220, near: 1, upright: true, gain: 0.15, contrast: 0.45 },
    // In front of the podium, where sky and street trees show brightly in the glass.
    { pos: P(STREET, 28, 16, 1.5), heights: [y(SOFFIT + 0.05), y(PTOP + 0.5)], facing: STREET.n, reach: 45, near: 1, upright: true, gain: 2.4, farGain: 0.4, contrast: 1 },
    // Under the colonnade, including the building itself.
    { pos: P(STREET, 17.3, 2.2, -2.2), heights: [y(-5), y(SOFFIT + 0.05)], self: true, reach: 12, near: 0.3,
      box: { axis: STREET.n, front: 40, back: 2.4, side: 45, down: 2.08, up: 60, canopy: [2.6, 2.0] } },
  ],
  glass: { gain: TUNE.gain, hue: 0.8, distort: 0.15, grime: 0.15, blinds: 0.08, see: TUNE.see, sat: 0.6, vary: TUNE.vary, contrast: TUNE.contrast, coat: 1, falloff: NL.falloff },
  mullions: { width: CAPPING * TUNE.capw, color: S.capping.tint, glow: NL.grid, glowColor: NL.gridc },
  clear: 2.0,
  clearShade: 0.75,
  weather: 0.8,
};
