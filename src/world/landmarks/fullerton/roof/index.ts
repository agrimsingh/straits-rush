import type { Part } from '../parts';
import bake from './bake';
import { deck } from './deck';
import { facade } from './facade';
import { far } from './far';
import { lighthouse } from './lighthouse';
import { lower } from './lower';
import { roofDetail, roofUltra } from './detail';

export const part: Part = {
  build(b, lod) {
    if (lod === 2) return far(b);
    return b.bakePart('roof', bake, () => { lower(b); facade(b); deck(b); lighthouse(b); b.detail('high', roofDetail); b.detail('ultra', roofUltra); });
  },
};
