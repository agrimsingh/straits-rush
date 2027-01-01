// Parliament House, river-facing wings: the Front Hall and the Chamber.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { chamber, chamberSolids } from './chamber';
import { front, frontSolids } from './front';
import { Kit, rectR } from './kit';

export const SITE: HeroBuilding[] = [
  defineHero({
    id: 'sw-parliament',
    replaces: ['w474991675', 'w474991677'],
    build(c) { const k = new Kit(c); front(k); chamber(k); },
    collision: (b) => {
      const g = b[0]?.groundY ?? 4;
      return [...frontSolids(), ...chamberSolids()].map(([u0, v0, u1, v1, y0, y1]) => ({ ring: rectR(u0, v0, u1, v1), y0: g + y0, y1: g + y1 }));
    },
  }),
];
