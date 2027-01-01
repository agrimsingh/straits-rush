// Roofs: the shallow pitched metal roof over the hall, the stair tower and plant.
import { centroid, inset, orient } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { Kit } from './kit';
import { M, paint, S, weathered } from './look';
import { ac, louvre } from './parts';
import { E, HALL, HTOP, LEDGE, SCREEN, SLAB0, W, PYLON } from './plan';

export function roof(k: Kit) {
  const R = orient(HALL), I = inset(R, 0.35), base = HTOP - 0.7;
  k.use(M.cream);
  for (let i = 0; i < R.length; i++) {
    const j = (i + 1) % R.length, f = frameOn(I[j], I[i]);
    k.rect(f, 0, base, f.len, HTOP);
    k.quadT([R[i][0], k.g + HTOP, R[i][1]], [R[j][0], k.g + HTOP, R[j][1]], [I[j][0], k.g + HTOP, I[j][1]], [I[i][0], k.g + HTOP, I[i][1]], [0, 1, 0]);
  }
  k.use(M.deck); k.cap(I, base);
  // Hipped roof with its ridge along the hall.
  const O = inset(I, 2.0), c = centroid(O), a = E(0), b = E(1), t: Vec2 = [b[0] - a[0], b[1] - a[1]];
  const r0: Vec3 = [c[0] - t[0] * 5, k.g + HTOP + 1.3, c[1] - t[1] * 5], r1: Vec3 = [c[0] + t[0] * 1.5, k.g + HTOP + 1.3, c[1] + t[1] * 1.5];
  const near = (p: Vec2) => ((p[0] - c[0]) * t[0] + (p[1] - c[1]) * t[1] < 0 ? r0 : r1);
  k.use(S('corrugated', '#a9b8b6', { rough: 0.55, metal: 0.35, wear: 0.35 }));
  for (let i = 0; i < O.length; i++) {
    const p = O[i], q = O[(i + 1) % O.length], A: Vec3 = [p[0], k.g + base + 0.3, p[1]], B: Vec3 = [q[0], k.g + base + 0.3, q[1]];
    if (near(p) === near(q)) k.polyT([A, B, near(p)], [0, 1, 0]); else k.quadT(A, B, near(q), near(p), [0, 1, 0]);
  }
  k.use(M.cream); k.prism(O, base, base + 0.3, false);

  // Stair tower behind the pylon.
  const y = SCREEN - 0.3, f = frameOn(W(PYLON + 1.5, 5), W(PYLON + 4.5, 5));
  k.use(weathered(M.cream, 0.15)); k.box(f, 0, y, -3.5, 3, 23.2, 0, 15);
  k.use(S('corrugated', '#8a8478', { rough: 0.6, metal: 0.3, wear: 0.4 })); k.box(f, -0.4, 23.2, -3.9, 3.4, 23.45, 0.4, 63);
  if (!k.far) {
    k.use(M.void); k.rect(f, 1.0, y, 2.0, y + 2.1, 0.02);
    k.use(louvre()); k.rect(f, 0.9, 21.6, 2.1, 22.4, 0.02); k.side(f, -0.02, -2.3, -1.2, 21.6, 22.4, -1);
  }
  // Water tanks and plant on the west deck.
  if (!k.far) {
    for (let i = 0; i < 4; i++) { const [x, z] = W(PYLON + 7 + i * 2.4, 5); k.use(paint('#d8d6d0', { wear: 0.4, rough: 0.6 })); k.cyl(x, z, 0.95, y, y + 2.3, k.near ? 12 : 6); }
    const g = frameOn(W(PYLON + 16, 6), W(PYLON + 21, 6));
    k.use(weathered(M.cream, 0.2)); k.box(g, 0, y, -4, 5, y + 2.6, 0, 31);
    k.use(louvre()); k.rect(g, 0.8, y + 0.8, 3.2, y + 2.0, 0.03);
    const h = frameOn(E(SLAB0 - 2, 6), E(SLAB0 - 2, 12));
    k.use(weathered(M.cream, 0.2)); k.box(h, 0, LEDGE + 0.6, -3, 5, LEDGE + 3.4, 0, 31);
    for (let i = 0; i < 4; i++) ac(k, h, 0.8 + i * 1.2, LEDGE + 0.6, 0.1);
  }
}
