// MAS Building and OUE Downtown 2.
import { defineHero } from '../../api';
import type { HeroBuilding, HeroCtx } from '../../api';
import type { K } from './kit';
import { LOOK } from './look';
import { mas, MAS_GRID, MAS_PLAN, MAS_TOP } from './mas';
import { oue, OUE_GRID, OUE_PLAN, OUE_TOP } from './oue';

const ctx = ({ lod, m, b }: HeroCtx): K => ({ m, lod, g: b[0]?.groundY ?? 4 });
const O = OUE_PLAN, A = MAS_PLAN;

export const SITE: HeroBuilding[] = [
  defineHero({
    id: 'sw-mas-oue2-oue', replaces: ['w172915341'], finish: LOOK.oue.finish, shadowInset: 0.5,
    collision: (b) => ({ mode: 'replace', prisms: [{ ring: OUE_GRID.ring(O.s0, O.s1, O.d0, O.d1), y0: b[0].groundY - 2, y1: b[0].groundY + OUE_TOP }] }),
    build: (c) => oue(ctx(c)),
  }),
  defineHero({
    id: 'sw-mas-oue2-mas', replaces: ['w43755573'], finish: LOOK.mas.finish, shadowInset: 1.5,
    collision: (b) => ({ mode: 'replace', prisms: [{ ring: MAS_GRID.ring(A.s0, A.s1, A.d0, A.d1), y0: b[0].groundY - 2, y1: b[0].groundY + MAS_TOP }] }),
    build: (c) => mas(ctx(c)),
  }),
];
