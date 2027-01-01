import { defineHero } from '../../api';
import type { HeroBuilding, HeroCtx } from '../../api';
import { ATLAS, GLAZING, plainFar } from './glaze';
import type { K } from './kit';
import { north, south } from './podium';
import { tower } from './tower';

const entry = (id: string, replaces: string[], build: (k: K) => void, o: Partial<HeroBuilding> = {}) => defineHero({
  id, replaces, ...o, build: ({ lod, m, b }: HeroCtx) => build({ m, lod, g: b[0]?.groundY ?? 4 }),
});

/** OUE Downtown Tower 1 and the Downtown Gallery podium beneath both towers. */
export const SITE: HeroBuilding[] = [
  entry('sw-oue-downtown-1', ['w172915340'], tower),
  entry('sw-oue-downtown-1-gallery', ['w510901696', 'w47345027'], (k) => { if (k.lod === 2) plainFar(k.m); south(k); north(k); }, { atlas: ATLAS, photoGlaze: GLAZING, relief: false }),
];
