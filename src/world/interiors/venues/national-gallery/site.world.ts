import type { WorldData } from '../../../../sim/world';
import { DIG, LIVE, wx, wz } from './frame';

/** Opens the ground beneath the landmark's atrium paving so the concourse can sink below the street. */
const [x0, x1, z0, z1] = DIG;
export default {
  id: 'interiors:national-gallery', order: 24,
  masks: LIVE ? [{ ring: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => [wx(x, z), wz(x, z)] as [number, number]), appliesTo: ['ground'], flags: ['cut'] }] : [],
} satisfies WorldData;
