import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { block } from './block';
import { Kit } from './kit';
import { old } from './old';

/** Clarke Quay Block A, 3A River Valley Road: the three-storey godown at Read Bridge and the 1925 block beside it. */
export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-clarke-quay-a',
  replaces: ['w172597226', 'w172597225'],
  sculpt: 'sculpt.json',
  atlas: { fallback: '#b0a090' },
  // Keeps the shadow proxy behind the recessed windows.
  shadowInset: 0.8,
  build(c) {
    const k = new Kit(c);
    block(k); old(k);
  },
})];
