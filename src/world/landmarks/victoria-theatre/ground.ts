// Paved forecourt and kerbed beds.
import { face, type B } from './geom';
import { BACK, BEDS, BED_H, CENTRE, COURT_Z, FRONT, HALL_BACK, HALL_X, HALL_Z, OUTER, PAV_Z, PORTICO_W, PORTICO_X, PORTICO_Z, THEATRE_X } from './layout';
import { S } from './look';

const Y = 0.06;
export function ground(b: B) {
  const slab = (x0: number, z0: number, x1: number, z1: number, s = S.pave, y = Y) => face(b, s, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, 1, 0]);
  const inner = PORTICO_X - PORTICO_W, outer = PORTICO_X + PORTICO_W;
  slab(-inner, COURT_Z, inner, FRONT);
  slab(-OUTER - 1, COURT_Z, -inner, PORTICO_Z);
  slab(inner, COURT_Z, OUTER + 1, PORTICO_Z);
  slab(-OUTER - 1, PORTICO_Z, -outer, FRONT);
  slab(outer, PORTICO_Z, OUTER + 1, FRONT);
  slab(-OUTER - 1, PAV_Z, HALL_X, HALL_Z);
  slab(-OUTER - 1, FRONT, -OUTER, HALL_BACK);
  slab(OUTER, FRONT, OUTER + 1, PAV_Z);
  slab(THEATRE_X, PAV_Z, OUTER + 1, BACK);
  if (b.lod === 2) return;
  // Darker bands and a threshold
  slab(-OUTER - 1, COURT_Z, OUTER + 1, COURT_Z + 0.5, S.paveDark, Y + 0.015);
  for (const k of [-1, 1]) slab(k * CENTRE - 0.25, COURT_Z + 0.5, k * CENTRE + 0.25, FRONT - 0.8, S.paveDark, Y + 0.015);
  b.box(S.paveDark, [-2.8, 0, FRONT - 2.2], [2.8, 0.12, FRONT - 0.8]);
  if (b.near) {
    for (const z of [-28, -32]) slab(-inner, z, inner, z + 0.3, S.paveDark, Y + 0.015);
    for (const k of [-1, 1]) slab(k * PORTICO_X - 6, PORTICO_Z - 0.9, k * PORTICO_X + 6, PORTICO_Z - 0.7, S.metal, Y + 0.02);
  }
  for (const [x0, z0, x1, z1] of BEDS) {
    b.box(S.paveDark, [x0, -0.2, z0], [x1, BED_H, z1], { top: S.soil });
  }
}
