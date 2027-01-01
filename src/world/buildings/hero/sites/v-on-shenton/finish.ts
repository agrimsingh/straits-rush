// Site reflections and weathering for V on Shenton.
import type { HeroFinish } from '../../reflections';
import { NW, SE, SOFFIT, W } from './kit';

const G = 4, P = (u: number, h: number, v: number): [number, number, number] => { const [x, z] = W(u, v); return [x, G + h, z]; };
const street = NW(0, 1, 0).n, rear = SE(0, 1, 0).n;

export const FINISH: HeroFinish = {
  probes: [
    { pos: P(40, 140, 0), heights: [G + SOFFIT, G + 240], reach: 150, near: 1 },
    { pos: P(25, 3.5, -14.2), heights: [G - 5, G + SOFFIT], facing: street, self: true, reach: 12, near: 0.3,
      box: { axis: street, front: 40, back: 2, side: 45, down: 2.3, up: 60, canopy: [5.9, 1.6] } },
    { pos: P(22, 3.5, 12.5), heights: [G - 5, G + SOFFIT], facing: rear, self: true, reach: 12, near: 0.3,
      box: { axis: rear, front: 40, back: 3.2, side: 45, down: 3.4, up: 60, canopy: [5.9, 3.3] } },
  ],
  combine: true,
  glass: { gain: 1.1, hue: 0.65, distort: 0.25, grime: 0.2, blinds: 0.06, see: 0.6, vary: 0.4, falloff: 0.3, contrast: 0.85 },
  clear: 2.0,
  weather: 0.45,
};
