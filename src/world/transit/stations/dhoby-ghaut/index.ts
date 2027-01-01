import type { PartBuilders } from '../types';
import { buildCcl } from './ccl';
import { dressing, exteriorDressing } from './dress';
import { buildExterior } from './exterior';
import { buildNel } from './nel';
import { buildNsl } from './nsl';
import { CCL_KEY, ID, NEL_KEY } from './site';

export const builders: PartBuilders = {
  [ID]: { interior: buildNsl, exterior: buildExterior, dress: dressing, dressExterior: exteriorDressing },
  [NEL_KEY]: { interior: buildNel, dress: dressing },
  [CCL_KEY]: { interior: buildCcl, dress: dressing },
};
