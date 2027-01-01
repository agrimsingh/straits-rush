// The folded roof: a faceted soffit rising from the wall head to a thin eave, under a raised lawn.
import type { Vec2, Vec3 } from '../../../core/types';
import type { Kit } from './kit';
import { F } from './kit';
import * as L from './look';

const mix = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const DOWN: Vec3 = [0, -1, 0];

/** Band of quads between two rings with matching corners. */
function band(k: Kit, A: Vec2[], ha: number, B: Vec2[], hb: number, i: number, up: number) {
  const j = (i + 1) % A.length;
  k.quadT(k.wp(A[i], ha), k.wp(A[j], ha), k.wp(B[j], hb), k.wp(B[i], hb), [0, up, 0]);
}

export function roof(k: Kit) {
  const { WALL, EAVE, CROWN, SPRING, LIP, DECK, TOP } = L;
  const n = WALL.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, lit = L.glazed(i);
    if (k.far) { k.use(L.soffit(0, 0.1)); band(k, WALL, SPRING, EAVE, LIP, i, -1); }
    else {
      // large triangular folds; every other inner point drops a little so each facet catches light differently
      const f = L.FACES[i], m = Math.max(1, Math.round(f.len / 4.2));
      const inner = (q: number) => k.wp(mix(WALL[i], WALL[j], q / m), SPRING - (q % 2 && q < m ? 0.28 : 0)), outer = (t: number) => k.wp(mix(EAVE[i], EAVE[j], t), LIP);
      for (let q = 0; q < m; q++) {
        const a = inner(q), b = inner(q + 1), c = outer((q + 1) / m), d = outer(q / m), o = outer((q + 0.5) / m);
        const g = lit ? [0.14, 0.08, 0.11][(q + i) % 3] : 0.04;
        k.use(L.soffit(q + i, g)).tri(a, b, o, DOWN);
        k.use(L.soffit(q + i + 1, g * 0.6)).tri(a, o, d, DOWN);
        k.use(L.soffit(q + i + 2, g * 0.75)).tri(b, c, o, DOWN);
      }
    }
    const e = F(EAVE[i], EAVE[j]);
    k.use(L.TRIM).rect(e, 0, LIP, e.len, DECK);
    k.use(L.DECKS); band(k, EAVE, DECK, CROWN, DECK + 0.08, i, 1);
  }
  k.use(L.CLAD_UP).prism(CROWN, DECK, TOP, false);
  k.use(L.LAWN).cap(CROWN, TOP - (k.near ? 0.12 : 0));
  if (!k.near) return;
  // coping around the lawn
  for (let i = 0; i < n; i++) {
    const f = F(CROWN[i], CROWN[(i + 1) % n]);
    k.use(L.TRIM).box(f, -0.05, TOP - 0.14, -0.3, f.len + 0.05, TOP + 0.04, 0.04, 51);
  }
}
