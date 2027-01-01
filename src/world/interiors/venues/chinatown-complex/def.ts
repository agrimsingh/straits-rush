import { getBuildingIndex, type Frontage } from '../../../buildings/api';
import type { VenueDef } from '../../types';
import { fallbackFront, fitFront, type Front } from './front';
import { BUILDING, heading, VENUE_ID, world, wx, wz } from './site';

let seen: Frontage[] | undefined, front = fallbackFront();
function live(): Front {
  const list = getBuildingIndex()?.frontages(BUILDING);
  if (list && list !== seen) { seen = list; front = fitFront(list) ?? fallbackFront(); }
  return front;
}

/** The podium stays the city's own building; the venue only opens one frontage while it is loaded. */
const def: VenueDef = {
  id: VENUE_ID,
  name: 'Chinatown Complex Food Centre',
  kind: 'hawker',
  center: { x: wx(6, 16), z: wz(6, 16) },
  radius: 24,
  loadDistance: 45,
  arrival: (y) => ({ pos: world(live().cx, -0.15, live().z - 6.5, y), heading: heading(0, 1) }),
  floorY: () => live().bay.floorY,
  exposure: 1.5,
  load: () => import('./build'),
};
export default def;
