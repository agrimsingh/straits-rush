// Civic District skyline: High Street Plaza and The Treasury, and the towers around Coleman Street.
// Tile detail derives from photographs by Terence Ong (CC BY 2.5), Choo Yut Shing (CC BY 2.0) and Chainwit. (CC BY 4.0), Wikimedia Commons.
import { defineHero } from '../../api';
import type { HeroBuilding, HeroCtx } from '../../api';
import { coleman } from './coleman';
import { highStreet } from './highstreet';
import { DATA, Kit, TUNE } from './kit';
import { treasury } from './treasury';

export const site = (data = DATA, tune: Partial<typeof TUNE> = {}): HeroBuilding[] => {
  const base = { ...TUNE }, kit = (c: HeroCtx) => { Object.assign(TUNE, base, tune); return new Kit(c); };
  return [
    defineHero({
      id: 'sw-civic-skyline-high-street', replaces: ['w243430556', 'w46594826', 'w699168479'],
      sculpt: `${data}/high/sculpt.json`, relief: false, shadowInset: 0.3,
      build(c) { const k = kit(c); highStreet(k); treasury(k); },
    }),
    defineHero({
      id: 'sw-civic-skyline-coleman', replaces: ['w46594832', 'w334127049', 'w44414530', 'w46594831', 'w103110146'],
      sculpt: `${data}/coleman/sculpt.json`, relief: false, shadowInset: 0.3,
      build(c) { coleman(kit(c)); },
    }),
  ];
};
export const SITE: HeroBuilding[] = site();
