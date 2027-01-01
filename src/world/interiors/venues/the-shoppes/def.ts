import type { VenueDef } from '../../types';
import { ARRIVAL, F0, HEADING, LANDMARK_ID, VENUE_ID, VOLUME, world, wx, wz } from './frame';

const def: VenueDef = {
  id: VENUE_ID,
  name: 'The Shoppes at Marina Bay Sands',
  kind: 'mall',
  center: { x: wx(0, 65), z: wz(0, 65) },
  radius: 62,
  loadDistance: 100,
  arrival: (y) => ({ pos: world(ARRIVAL.x, F0, ARRIVAL.z, y), heading: HEADING + Math.PI }),
  floorY: (ground) => VOLUME?.floorY ?? ground(wx(0, 65), wz(0, 65)),
  landmark: { id: LANDMARK_ID, interior: VENUE_ID },
  exposure: 1.5,
  load: () => import('./build'),
};
export default def;
