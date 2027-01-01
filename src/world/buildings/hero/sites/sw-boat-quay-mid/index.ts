import type { Vec2 } from '../../../core/types';
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { Kit } from './kit';
import { Lot } from './lot';
import { reseed } from './parts';
import { REGIONS } from './regions';
import { BAYS, wedge } from './terrace';
import { u68, u69, u70, u71, u72, u73, u74, u75 } from './units';

const IDS = ['w126012577', 'w126012591', 'w126012537', 'w126012545', 'w126012589', 'w126012565', 'w126012604', 'w126012558'];

/** Lot corners: front-left, front-right, back-right, back-left. */
const LOTS: Vec2[][] = [
  [[-408.8, -533.4], [-408.1, -538.8], [-427.8, -534.5], [-427.9, -529.1]],
  [[-408.1, -538.8], [-407.6, -544.5], [-427.5, -539.3], [-427.8, -534.5]],
  [[-407.6, -544.5], [-406, -550.1], [-428.9, -544.2], [-427.5, -539.3]],
  [[-406, -550.1], [-405.5, -555.1], [-429.5, -548.4], [-428.9, -544.2]],
  [[-405.5, -555.1], [-405, -561], [-431, -553.9], [-429.5, -548.4]],
  [[-405, -561], [-405.9, -566.3], [-432.3, -559.8], [-431, -553.9]],
  [[-405.9, -566.3], [-407.2, -571], [-433.4, -564.2], [-432.3, -559.8]],
  [[-407.2, -571], [-408.5, -576], [-434.8, -569.4], [-433.4, -564.2]],
];
const UNITS = [u68, u69, u70, u71, u72, u73, u74, u75];

/** 68-75 Boat Quay, the middle of the riverside shophouse crescent. */
export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-boat-quay-mid',
  replaces: IDS,
  // Keeps the shadow proxy behind the recessed windows.
  shadowInset: 0.8,
  // Pre-encoded as UASTC so the dark sign grounds keep their hue.
  atlas: { albedo: 'r2/albedo.ktx2', regions: REGIONS, maxSize: 2048, fallback: '#8a7a6a' },
  finish: { glass: { gain: 1.25, see: 1.4, falloff: 0.6, blinds: 0.2, grime: 0.4 }, clear: 1.2, weather: 0.55 },
  collision: (b) => ({ mode: 'add', prisms: BAYS.map((ring) => ({ ring, y0: b[0].groundY - 2, y1: b[0].groundY + 4 })) }),
  build(c) {
    const k = new Kit(c);
    reseed();
    const lots = LOTS.map((q, i) => new Lot(68 + i, q));
    lots.forEach((L, i) => UNITS[i](k, L));
    wedge(k);
  },
})];
