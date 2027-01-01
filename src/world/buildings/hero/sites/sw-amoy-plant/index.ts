// Colonnaded plant block at Amoy Street and Cross Street: a cream frame with dark louvres over a drive-through.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { block } from './block';
import { Kit } from './kit';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-amoy-plant',
  replaces: ['w738897381'],
  sculpt: 'a-r3/sculpt.json',
  atlas: { fallback: '#ddd6c4' },
  finish: { preset: 'kept', combine: true, weather: 0.2, clear: 0.4, clearShade: 0.1 },
  shadowInset: 0.3,
  build(c) { block(new Kit(c)); },
})];
