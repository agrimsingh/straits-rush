// The Central Telephone Exchange on South Canal Road and the Pickering Operations Complex behind it.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { DATA } from './baked';
import { body } from './body';
import { ground } from './ground';
import { Kit } from './kit';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [
  defineHero({
    id: 'sw-pickering-skyline-exchange',
    replaces: ['w171999350'],
    sculpt: `${DATA}/exchange/sculpt.json`,
    atlas: { fallback: '#d6d9dc' },
    relief: false,
    shadowInset: 0.6,
    build(c) { const k = new Kit(c, c.b[0].groundY); body(k); ground(k); },
  }),
  defineHero({
    id: 'sw-pickering-skyline-tower',
    replaces: ['w126520582'],
    sculpt: `${DATA}/tower/sculpt.json`,
    atlas: { fallback: '#d8dbe0' },
    relief: false,
    shadowInset: 1.6,
    build(c) { tower(new Kit(c, c.b[0].groundY)); },
  }),
];
