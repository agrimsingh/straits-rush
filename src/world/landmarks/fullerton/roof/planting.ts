// Potted palms on the north terrace, drawn by the vegetation system. The clipped hedges stay modelled:
// understory plants are culled at the distances the roof is seen from.
import type { Vec3 } from '../../_kit/meta';
import { ORIGIN, northF } from '../plan';
import { POTS, Y } from './layout';

const plants = POTS.map(([s, o]) => {
  const p = northF.at(s, o);
  return { species: 'golden-cane-palm', position: [p[0], Y.floor + 0.45, p[1]] as Vec3, height: 2.6, crown: 2 };
});

export default { frame: { origin: ORIGIN, rotationY: 0 }, plants };
