// 20 Collyer Quay (former Tung Centre, 1985)..
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { inset, orient } from '../../../core/geom';
import { roofDetail } from './detail';
import { FINISH } from './finish';
import { PTOP, REFLECT, SOFFIT, SPANDREL_REFLECT, TOP, y } from './kit';
import { ground, groundSolids } from './street';
import { PODIUM, podium } from './podium';
import { tower, towerRing } from './tower';

export const SITE: HeroBuilding[] = [
  defineHero({
    id: 'cq20',
    replaces: ['w46595385'],
    finish: FINISH,
    // The source outline traces only the tower and blocks the colonnade.
    collision: () => ({
      mode: 'replace',
      prisms: [
        ...groundSolids().map((ring) => ({ ring, y0: y(-3), y1: y(SOFFIT) })),
        { ring: PODIUM, y0: y(SOFFIT), y1: y(PTOP) },
        { ring: towerRing(2), y0: y(PTOP), y1: y(TOP) },
      ],
    }),
    build(c) { ground(c); podium(c); tower(c); roofDetail(c, inset(orient(towerRing(2)), 1.2));
      // LOD2 keeps the stock glass, so tint it toward the finished look.
      if (c.lod === 2) c.m.wins.forEach((w, i) => { if (w.reflect === REFLECT || w.reflect === SPANDREL_REFLECT) c.m.wins[i] = { ...w, reflect: 0.35, tint: '#22546a' }; });
    },
  }),
];
