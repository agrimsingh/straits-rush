import type { Vec2 } from '../../../core/types';
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { REGIONS } from './art';
import { Kit } from './kit';
import { Lot } from './lot';
import { u64, u65, u66, u67 } from './north';
import { reseed } from './parts';
import { quay } from './quay';
import { u60, u61, u62, u63 } from './south';

const IDS = ['w172775317', 'w126012601', 'w126012571', 'w126012600', 'w126012549', 'w126012575', 'w126012557', 'w126012578'];
/** Shared lot corners from south to north. */
const FRONT: Vec2[] = [[-409.3, -494], [-409.6, -498.5], [-410.1, -503.1], [-410.1, -507.2], [-410.2, -511.7], [-410.3, -516.7], [-410, -523.2], [-409.7, -528.4], [-408.8, -533.4]];
const REAR: Vec2[] = [[-428.3, -489.9], [-428.4, -494], [-428.3, -498.9], [-428.5, -503.8], [-428.8, -507.8], [-428.5, -512.7], [-428.4, -518.8], [-428.4, -524.1], [-427.9, -529.1]];
const UNITS: ((k: Kit, L: Lot) => void)[] = [u60, u61, u62, u63, u64, u65, u66, u67];

/** 60-67 Boat Quay, eight three-storey shophouses north of the side alley, with their riverside terraces. */
export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-boat-quay-south',
  replaces: IDS,
  atlas: { albedo: 'r2/albedo.jpg', regions: REGIONS, fallback: '#8a8078' },
  // Keeps the shadow proxy behind the recessed windows.
  shadowInset: 0.8,
  build(c) {
    const k = new Kit(c);
    reseed();
    UNITS.forEach((u, i) => { u(k, new Lot(60 + i, [FRONT[i], FRONT[i + 1], REAR[i + 1], REAR[i]])); k.flush(); });
    quay(k);
  },
})];
