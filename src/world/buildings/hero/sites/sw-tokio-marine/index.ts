// Tokio Marine Centre, 20 McCallum Street (2010): an office tower in a bamboo-like exoskeleton of concrete columns.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { base } from './base';
import { Kit } from './kit';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-tokio-marine',
  replaces: ['w171995558'],
  sculpt: 'r1/sculpt.json',
  atlas: { fallback: '#a8a59e' },
  finish: {
    preset: 'kept', combine: true,
    glass: { gain: 1.15, hue: 0.4, coat: 0.4, see: 0.7, falloff: 0.9, blinds: 0.1, grime: 0.2, vary: 0.25, distort: 0.3, contrast: 0.6 },
    mullions: { width: 0.08, color: '#2b2f34' },
    weather: 0.6, clear: 0.8, clearShade: 0.7,
  },
  shadowInset: 0.3,
  build(c) {
    const k = new Kit(c);
    tower(k); base(k);
  },
})];
