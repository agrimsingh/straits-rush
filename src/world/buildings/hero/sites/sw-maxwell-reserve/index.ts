import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { bays } from './bays';
import { corner } from './corner';
import { ground } from './ground';
import { Kit } from './kit';
import { reseed } from './parts';
import { REGIONS } from './regions';
import { rear, roof } from './roof';

/** Maxwell Reserve, the 1929 Murray Terrace block on Cook Street. */
export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-maxwell-reserve',
  replaces: ['w172892207'],
  shadowInset: 0.12,
  atlas: { albedo: 'r1/albedo.ktx2', regions: REGIONS, maxSize: 1536, fallback: '#8a7a6a' },
  finish: { glass: { gain: 1.2, see: 1.3, falloff: 0.6, blinds: 0.2, grime: 0.3 }, clear: 1.0, clearShade: 0.4, weather: 0.45 },
  build(c) {
    const k = new Kit(c);
    reseed();
    corner(k); bays(k); roof(k); rear(k); ground(k);
  },
})];
