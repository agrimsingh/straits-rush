import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import type {} from '../../reflections';
import { TUNE } from './facade';
import { buildGround } from './ground';
import { buildPodium } from './podium';
import { buildTower } from './tower';

/** 21 Collyer Quay: ribbon-windowed tower over a frosted-glass podium and colonnade. */
export const SITE: HeroBuilding[] = [defineHero({
  id: 'cq21',
  replaces: ['w46595384'],
  // Filtered panel joints, fill on the shaded faces and ceiling falloff in lit rooms. No probe of its own.
  finish: { preset: 'new', probes: [], weather: 0.3, clear: 1,
    glass: { gain: TUNE.gain, hue: 0.6, distort: 0.3, grime: 0.1, blinds: 0, see: TUNE.see, sat: 0.7, vary: 0.25, contrast: 0.7, falloff: TUNE.falloff } },
  build({ lod, m, b }) {
    const G = b[0]?.groundY ?? 4;
    buildGround(m, lod, G);
    buildPodium(m, lod, G);
    buildTower(m, lod, G);
  },
})];
