// Draw order for the near LOD. Photo glazing keeps this hero out of the engine's depth prepass, so faces are
// emitted from the outside in and the river side first, where the route passes closest. Hidden faces then fail
// the depth test before they are shaded.
import { convexHull, distToRing, pointInPoly, simplify } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import type { HeroMesh } from '../../api';
import { W } from './kit';
import { Y } from './look';
import { ATRIUM_ROOF, bodyRing, DECK } from './plan';

export function outsideIn(m: HeroMesh, ground: number) {
  const plan = [...bodyRing(), ...DECK, ...ATRIUM_ROOF];
  const outline: Vec2[] = simplify(bodyRing(), 1), hull = convexHull(plan);
  const o = W(0, 0), a = W(1, 0), b = W(0, 1), U = [a[0] - o[0], a[1] - o[1]], V = [b[0] - o[0], b[1] - o[1]];
  const P = m.pos;
  const keyed = m.faces.map((f, i) => {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < f.count; k++) { const v = m.idx[f.start + k] * 3; x += P[v]; y += P[v + 1]; z += P[v + 2]; }
    x = x / f.count - o[0]; y = y / f.count - ground; z = z / f.count - o[1];
    const u = x * U[0] + z * U[1], v = x * V[0] + z * V[1];
    const s = f.surf >= 0 ? m.surfs[f.surf] : undefined;
    let key: number;
    if (y > Y.parapet + 1) key = v + u * 0.3 + 10;
    else {
      const d = distToRing(u, v, outline), inside = pointInPoly(u, v, outline) ? d : pointInPoly(u, v, hull) ? d * 0.5 : -d;
      // The route comes in from the west along the river front, so that corner leads.
      key = inside + Math.max(0, v) * 2 + u * 0.3;
    }
    if (s?.indoor && y < Y.roof) key += 20;
    return { f, i, key: Math.round(key * 4) };
  });
  keyed.sort((p, q) => p.key - q.key || p.i - q.i);
  m.faces.splice(0, m.faces.length, ...keyed.map((q) => q.f));
}
