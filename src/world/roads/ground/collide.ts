import type { CollideDef } from '../kit/layer';
import type { Collider } from '../kit/types';
import { layoutOf } from './layout';

/** Outlines of the large wharf and breakwaters. Shoreline walls come from network. */
const collide: CollideDef = (city) => {
  const out: Collider[] = [];
  for (const p of layoutOf(city).piers) {
    if (p.kind !== 'wharf' && p.kind !== 'rocks') continue;
    out.push({ pts: [...p.ring, p.ring[0], p.ring[1]], y0: p.wy - 1, y1: p.deck + 0.5, layer: 'ground' });
  }
  return out;
};
export default collide;
