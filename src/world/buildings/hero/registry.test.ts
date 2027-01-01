import { expect, it } from 'vitest';
import { HERO_VERSION, mergeHeroes } from './format';
import type { HeroEntry } from './format';
import { SITES } from './registry';

const e = (site: string, id: string, r: string): HeroEntry => ({ site, id, replaces: [r], min: [0, 0, 0], max: [1, 1, 1], ground: 0, lods: [], lights: [] });

it('lets local bakes override published sites and replaces each building once', () => {
  const pub = { version: HERO_VERSION, buildings: [e('a', 'a1', 'w1'), e('b', 'b1', 'w2')] };
  const loc = { version: HERO_VERSION, site: 'a', buildings: [e('a', 'a2', 'w1'), e('a', 'a3', 'w2')] };
  expect(mergeHeroes([pub, null, loc]).map((x) => x.id)).toEqual(['a2', 'a3']);
  expect(Array.isArray(SITES)).toBe(true);
});
