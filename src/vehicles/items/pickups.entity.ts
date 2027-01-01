import type { EntityVisual } from '../../core/world-types';
import { isPhone } from '../../phone/mode';
import type { SimEntity } from '../../sim/types';
import { PICKUP_TYPES, placeholder, session, trackPickup } from './session';

/** Guli and tingkats are drawn in batches by items.system; this only registers them. */
const vis: EntityVisual = {
  types: PICKUP_TYPES,
  create(e) { trackPickup(e); const o = placeholder(); o.userData.e = e; return o; },
  dispose(o) {
    const e = o.userData.e as SimEntity;
    if (session.ents.delete(e)) session.world?.removePickup(e.id);
  },
};
const hidden: EntityVisual = { types: PICKUP_TYPES, create: () => placeholder(), dispose() {} };
export default isPhone() ? hidden : vis;
