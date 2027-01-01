import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { drum } from './drum';
import { ground } from './ground';
import { hall } from './hall';
import { Kit } from './kit';
import { reseed } from './parts';
import { REGIONS } from './regions';
import { roof } from './roof';
import { slab } from './slab';
import { west } from './west';

/** Fairfield Methodist Church, the 1958 Jing Hwa (Metropole) Cinema at 1 Tanjong Pagar Road. */
export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-fairfield',
  replaces: ['w101215469'],
  shadowInset: 0.12,
  atlas: { albedo: 'r1/albedo.png', normal: 'r1/normal.png', ao: 'r1/ao.png', regions: REGIONS, maxSize: 2048, fallback: '#e6dfd4' },
  finish: { glass: { gain: 1.9, hue: 0.8, distort: 0.12, grime: 0.15, blinds: 0.03, see: 0.4, sat: 0.2, vary: 0.08, contrast: 0.4, coat: 0.9, falloff: 0.6 }, clear: 1.3, clearShade: 0.5, weather: 0.25 },
  build(c) {
    const k = new Kit(c);
    reseed();
    drum(k); slab(k); hall(k); west(k); roof(k); ground(k);
  },
})];
