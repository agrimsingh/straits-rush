import type { VenueDef } from '../../types';
import { ARRIVAL, HEADING, INTERIOR_ID, LANDMARK_ID, VENUE_ID, VOLUME, world, wx, wz } from './frame';

const def: VenueDef = {
  id: VENUE_ID,
  name: 'Buddha Tooth Relic Temple',
  kind: 'worship',
  center: { x: wx(0, -4), z: wz(0, -4) },
  radius: 40,
  loadDistance: 60,
  arrival: (y) => ({ pos: world(ARRIVAL.x, 0, ARRIVAL.z, y), heading: HEADING }),
  floorY: (ground) => VOLUME?.floorY ?? ground(wx(0, 0), wz(0, 0)) + 0.3,
  landmark: { id: LANDMARK_ID, interior: INTERIOR_ID },
  exposure: 1.5,
  load: () => import('./build'),
};
export default def;
