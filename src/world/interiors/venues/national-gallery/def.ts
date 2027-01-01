import type { VenueDef } from '../../types';
import { ARRIVAL, baseFrom, F0, heading, INTERIOR_ID, LANDMARK_ID, VENUE_ID, world, wx, wz } from './frame';

const def: VenueDef = {
  id: VENUE_ID,
  name: 'National Gallery Singapore',
  kind: 'museum',
  center: { x: wx(-18, -2), z: wz(-18, -2) },
  radius: 62,
  loadDistance: 90,
  arrival: (y) => ({ pos: world(ARRIVAL.x, F0, ARRIVAL.z, y), heading: heading(ARRIVAL.dx, ARRIVAL.dz) }),
  floorY: baseFrom,
  landmark: { id: LANDMARK_ID, interior: INTERIOR_ID },
  exposure: 1.5,
  load: () => import('./build'),
};
export default def;
