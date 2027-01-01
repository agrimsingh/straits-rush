// Site reflections and weathering for Marina Bay Suites.
import { at } from '../../api';
import type { HeroFinish } from '../../reflections';
import { FIT } from './fit';
import { A, H, KF, W } from './kit';

const G = 4;
export const TOWER_FINISH: HeroFinish = {
  probes: [
    // Curtain walls and the west face.
    { pos: at(W, 52, G + 120, -8), heights: [G + H.base, G + 240], reach: 200, near: 2, upright: true, gain: 1.0 },
    // Balconies. The facing leans north so that the south curtain wall stays with the first probe.
    { pos: at(W, 22, G + 130, -30), heights: [G + H.base, G + 240], facing: [-W.n[0] - 0.4 * W.t[0], -W.n[1] - 0.4 * W.t[1]], reach: 250, near: 2, upright: true, gain: 1.4, farGain: FIT.far, ...(FIT.contrast < 1 ? { contrast: FIT.contrast } : {}) },
  ],
  glass: { gain: 2.6, hue: 0.7, distort: 0.35, grime: 0.2, blinds: 0, see: 0.6, sat: 0.8, vary: 0.15, falloff: 0.8, ...(FIT.coat ? { coat: FIT.coat } : {}) },
  mullions: { width: 0.06, color: '#3a4650' },
  clear: 1.6,
  weather: 0.5,
};
export const PODIUM_FINISH: HeroFinish = {
  probes: [
    { pos: at(KF, 13, G + 2.2, 5), heights: [G - 5, G + 5.3], self: true, reach: 14, near: 0.3,
      box: { axis: KF.n, front: 40, back: 5, side: 25, down: 2.1, up: 60, canopy: [3, 2.5] } },
    { pos: at(A, 45, G + 2.2, -0.5), heights: [G - 5, G + H.gf + 0.1], facing: A.n, self: true, reach: 14, near: 0.3,
      box: { axis: A.n, front: 45, back: 3, side: 40, down: 2.1, up: 60, canopy: [3, 3] } },
  ],
  glass: { gain: 1.2, hue: 0.6, distort: 0.5, grime: 0.4, blinds: 0, see: 0.8, vary: 0.4 },
  clear: 2.2,
  clearShade: 0.6,
  weather: 0.6,
};
