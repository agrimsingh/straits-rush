// 209-225 South Bridge Road, Chinatown: nine shophouses opposite Masjid Jamae.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { beat } from './beat';
import { corner } from './corner';
import { far } from './far';
import { Kit, ring } from './kit';
import { BACK, C0, CH, H209 } from './plan';
import { row } from './row';

const IDS = ['w172768857', 'w172768875', 'w172768876', 'w172768877', 'w172768879', 'w172768880', 'w172768913', 'w172768914', 'w172768916'];

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-south-bridge-209',
  replaces: IDS,
  // the strip of 209 that lies outside its OSM outline
  collision: (b) => ({ mode: 'add', prisms: [{ ring: ring([[C0, BACK], [C0, -CH], [C0 + CH, 0], [-3.4, 0], [-3.4, BACK]]), y0: b[0].groundY - 2, y1: b[0].groundY + H209.top }] }),
  sculpt: 'c-r2/sculpt.json',
  atlas: { fallback: '#c8c4bc', maxSize: 2048 },
  build(c) {
    const k = new Kit(c);
    if (c.lod > 0) { far(k); return; }
    corner(k); beat(k); row(k);
  },
})];
