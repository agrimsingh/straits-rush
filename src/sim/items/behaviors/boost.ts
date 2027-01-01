import type { Behavior } from '../ctx';
import { itemBoost } from './shared';

export const boostItem: Behavior = {
  use(c, s) {
    itemBoost(c, s, 'kopi_boost', c.T.boost.duration, c.T.boost.mult);
    return null;
  },
};
