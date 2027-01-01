// Paradox Singapore Merchant Court at Clarke Quay, 20 Merchant Road.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { Kit, ring } from './kit';
import { mainBlock } from './main';
import { box4, resetZones } from './mass';
import { POD } from './parts';
import { wings } from './wings';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-merchant-court',
  replaces: ['w459176084'],
  // the courtyard podium reaches about 4 m past the source outline
  collision: (b) => ({ mode: 'add', prisms: [{ ring: ring(box4(4.5, -4, 27.5, 0.5)), y0: b[0].groundY - 2, y1: b[0].groundY + POD }] }),
  build(c) { resetZones(); const k = new Kit(c); mainBlock(k); wings(k); },
})];
