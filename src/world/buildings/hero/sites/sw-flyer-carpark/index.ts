// Singapore Flyer Car Park, 30 Raffles Avenue.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { structures } from './cores';
import { decks } from './decks';
import { garden } from './garden';
import { Kit } from './kit';
import { C } from './look';
import { E } from './plan';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-flyer-carpark',
  replaces: ['w172474137'],
  sculpt: 'sculpt.json',
  finish: { preset: 'kept', glass: { blinds: 0, vary: 0.5 }, clear: 1.0, weather: 0.7 },
  shadowInset: 0.15,
  relief: false,
  build(c) {
    const k = new Kit(c);
    decks(k); structures(k); garden(k);
    // Light from the lower deck spilling out toward the approach.
    for (const u of [20.25, 44.75]) k.light(k.p(E, u, 2.9, -0.8), C.cool, 0.35, 9, [E.n[0], -1.4, E.n[1]], 0.9, true);
  },
})];
