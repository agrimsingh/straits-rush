// 227-245 South Bridge Road, Chinatown: ten shophouses from Mohamed Ali Lane, opposite Sri Mariamman Temple.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { bank } from './bank';
import { rear } from './common';
import { far } from './far';
import { heritage } from './heritage';
import { Kit, ROW } from './kit';
import { mid } from './plan';
import { row } from './row';

const IDS = ['w172768923', 'w172768928', 'w172768967', 'w172768969', 'w172768977', 'w172768980', 'w172768982', 'w172769010', 'w172769011', 'w172769012'];

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-south-bridge-227',
  replaces: IDS,
  shadowInset: 0.9,
  relief: false,
  sculpt: 'c-r2/sculpt.json',
  atlas: { fallback: '#c8c8c4', maxSize: 2048 },
  build(c) {
    const k = new Kit(c);
    if (c.lod > 0) far(k);
    else { heritage(k); row(k); bank(k); rear(k); }
    k.spill(ROW, mid(0), 2.9, '#ffcc98', 1.2, true);
    k.spill(ROW, mid(1), 2.9, '#ffd0a0', 0.9);
    k.spill(ROW, mid(2), 2.9, '#ffe4c8', 1.3);
    k.spill(ROW, mid(3), 3.2, '#fff0e0', 1.2, true);
    k.spill(ROW, mid(4), 3.1, '#e8d0f0', 1.1);
    k.spill(ROW, mid(6), 3.0, '#ffc088', 1.2);
    k.spill(ROW, mid(7) + 1, 3.0, '#ffc088', 1.1);
  },
})];
