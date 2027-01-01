import type { VenueDef } from '../../types';
import { ARRIVAL, F0, heading, LANDMARK_ID, OX, OZ, VENUE_ID, VOLUME, world } from './frame';

const def: VenueDef = {
  id: VENUE_ID,
  name: 'Flower Dome',
  kind: 'conservatory',
  center: { x: OX - 60, z: OZ - 40 },
  radius: 80,
  loadDistance: 60,
  arrival: (y) => ({ pos: world(ARRIVAL[0], F0, ARRIVAL[1], y), heading: heading(-1, -0.3) }),
  floorY: (ground) => VOLUME?.floorY ?? ground(OX - 60, OZ - 40) + 0.2,
  landmark: { id: LANDMARK_ID, interior: VENUE_ID },
  exposure: 1.3,
  load: () => import('./build'),
};
export default def;
