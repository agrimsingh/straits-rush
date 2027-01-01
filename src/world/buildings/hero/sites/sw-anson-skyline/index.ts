// The Anson Road skyline seen down Maxwell Road: The Skywaters, CapitaSky, International Plaza and Springleaf Tower.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { internationalPlaza, springleaf } from './anson';
import { capitasky } from './capitasky';
import { ATLAS, GLAZING } from './kit';
import type { K } from './kit';
import { skywaters } from './skywaters';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-anson-skyline',
  replaces: ['w1455780795', 'w45098519', 'w117041257', 'w47345217'],
  atlas: ATLAS, photoGlaze: GLAZING,
  shadowInset: 1.5, relief: false,
  build({ m, lod, b }) {
    const k = (i: number): K => ({ m, lod, g: b[i].groundY });
    // keeps the light-box shader attached on this LOD
    m.use({ mat: 'paint', photo: 'keep' }).quad([-560, 3, 660], [-559, 3, 660], [-559, 3.5, 660], [-560, 3.5, 660]);
    skywaters(k(0)); capitasky(k(1)); internationalPlaza(k(2)); springleaf(k(3));
  },
})];
