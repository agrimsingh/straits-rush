// 228-234 South Bridge Road: a white three-storey 1920s block between Masjid Jamae and Pagoda Street.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { body } from './body';
import { front } from './front';
import { Kit, ROW } from './kit';
import { WALL } from './look';
import { mid } from './plan';
import { shops } from './shops';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-south-bridge-228',
  replaces: ['w479156287'],
  sculpt: 'c-r2/sculpt.json',
  atlas: { fallback: WALL, maxSize: 2048 },
  finish: { preset: 'kept', combine: true, weather: 0.5, clear: 0.9, clearShade: 0.3 },
  shadowInset: 0.6,
  relief: false,
  build(c) {
    const k = new Kit(c);
    front(k); shops(k); body(k);
    k.spill(ROW, mid(0), 2.8, '#ffd0a0', 0.6);
    k.spill(ROW, mid(2), 3.0, '#e8f0ff', 0.9, true);
    k.spill(ROW, mid(3), 3.0, '#d8e8ff', 1.0, true);
  },
})];
