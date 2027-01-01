import { drivableAt, nearLane } from '../kit/drivable';
import type { CollideDef } from '../kit/layer';
import type { Collider } from '../kit/types';
import { layoutOf, SHAPES, toWorld, type HeroKind } from './layout';

const SOLID = new Set<HeroKind>(['shelter', 'totem', 'picket', 'trough']);

const collide: CollideDef = (city) => {
  const out: Collider[] = [];
  for (const p of layoutOf(city)) {
    if (!SOLID.has(p.k)) continue;
    const [hx, hz, ht] = SHAPES[p.k], r = p.k === 'shelter' ? 0.5 : Math.min(hx, hz), a = p.k === 'shelter' ? 3 : Math.max(0.1, hx - r);
    const A = toWorld(p.x, p.z, p.h, -a, 0), B = toWorld(p.x, p.z, p.h, a, 0), gap = r + 1.2;
    let ok = true;
    for (let i = 0; i <= 6 && ok; i++) {
      const x = A[0] + ((B[0] - A[0]) * i) / 6, z = A[1] + ((B[1] - A[1]) * i) / 6;
      if (nearLane(city, x, z, p.y, gap + 1)) ok = false;
      for (let k = 0; k < 8 && ok; k++) if (drivableAt(city, x + Math.cos(k * 0.785) * gap, z + Math.sin(k * 0.785) * gap, p.y, true)) ok = false;
    }
    if (ok) out.push({ pts: [...A, ...B], y0: p.y - 1, y1: p.y + Math.min(ht, 2.5), r, layer: 'furniture' });
  }
  return out;
};
export default collide;
