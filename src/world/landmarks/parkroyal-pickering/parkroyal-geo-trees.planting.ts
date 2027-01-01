// Tall palms under the wings and on the sky terraces.
import type { Vec3 } from '../_kit/pure';
import { TREES } from './parkroyal-geo-garden';
import { FRAME } from './plan';

interface Plant { species: string; position: Vec3; height?: number }
const r2 = (v: number) => Math.round(v * 100) / 100;
const plants: Plant[] = TREES.map((t) => ({ species: t.species, position: [r2(t.x), r2(t.y), r2(t.z)], height: r2(t.h) }));

export default { frame: FRAME, plants };
