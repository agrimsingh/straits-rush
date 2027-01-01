import { dressed } from '../../finishmats/group';
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import type { HeroFinish } from '../../reflections';
import { lift } from './kit';
import { podium } from './podium';
import { tower } from './tower';

const Y = 4; // ground level at the site
const FINISH: HeroFinish = {
  probes: [],
  glass: { gain: 1.1, hue: 0.5, distort: 0.5, grime: 0.2, blinds: 0, see: 0.6, sat: 0.75, vary: 0.45, contrast: 0.7, falloff: 0.6 },
  mullions: { width: 0.08, color: '#5c626a', glow: 0.02, glowColor: '#d8dce4' },
  clear: 1.7,
  clearShade: 0.2,
  weather: 0.5,
  combine: true,
};

/** City House, 36 Robinson Road, between Cross Street, Cecil Street and Robinson Road. */
export const SITE: HeroBuilding[] = [
  dressed(defineHero({ id: 'city-house', replaces: ['w47345012'], finish: FINISH, sculpt: 'r2/sculpt.json', build({ lod, m, b }) { podium(m, lod); tower(m, lod); lift(m, b[0]?.groundY ?? Y); } })),
];
