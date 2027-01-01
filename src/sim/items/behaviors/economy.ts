import { boost, giveCoins } from '../kart-link';
import { emit, type Behavior } from '../ctx';

export const economyItem: Behavior = {
  use(c, s) {
    const k = s.r.kart, E = c.T.economy, before = k.coins;
    giveCoins(c, k, E.coins);
    boost(c, k, E.duration, E.mult);
    emit(c, 'coins', s.id, 'guli_tin', k.pos, k.coins - before);
    return null;
  },
};
