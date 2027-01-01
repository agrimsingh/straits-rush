// Tanjong Pagar skyline seen south from Neil Road: Oasia Hotel Downtown, Icon Village, Tanjong Pagar Plaza and
// Keppel South Central share one atlas of facades painted from generated patterns, each with its own night lighting.
import type { Building } from '../../../core/types';
import { defineHero } from '../../api';
import type { HeroBuilding, HeroCtx } from '../../api';
import { icon } from './icon';
import { Kit } from './kit';
import { kretaAyer } from './kreta';
import { uraEast } from './near';
import { oasia } from './oasia';
import { keppel, plaza } from './west';

type Build = (k: Kit, b: Building) => void;
const group = (parts: Build[]) => (c: HeroCtx) => parts.forEach((fn, i) => { const k = new Kit(c, c.b[i]); fn(k, c.b[i]); k.flush(); });

export const SITE: HeroBuilding[] = [
  defineHero({
    id: 'sw-tanjong-pagar-skyline',
    replaces: ['w393100847', 'w152598430', 'w172814599', 'w1228196509'],
    traced: 'c-r8/b/traced.json',
    relief: false,
    build: group([oasia, icon, plaza, keppel]),
  }),
  defineHero({ id: 'sw-tanjong-pagar-skyline-kreta-ayer', replaces: ['w171985734'], traced: 'c-r2/kreta-b/traced.json', relief: false, build: group([kretaAyer]) }),
  defineHero({ id: 'sw-tanjong-pagar-skyline-ura-east', replaces: ['w171987820'], build: group([uraEast]) }),
];
