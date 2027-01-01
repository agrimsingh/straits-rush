import { dressed } from '../../finishmats/group';
import { defineHero, type HeroBuilding } from '../../api';
import { crown } from './crown';
import { ground } from './ground';
import type { K } from './kit';
import { FINISH } from './look';
import { shaft } from './tower';

/** CapitaGreen, 138 Market Street: double-skin tower with planted bays, sky terraces and a petal wind scoop. */
export const SITE: HeroBuilding[] = [dressed(defineHero({
  id: 'capitagreen',
  replaces: ['w393100853'],
  finish: FINISH,
  build({ lod, m, b }) {
    const k: K = { m, lod, g: b[0]?.groundY ?? 4 };
    ground(k); shaft(k); crown(k);
  },
}))];
