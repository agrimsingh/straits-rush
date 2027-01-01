// Dresses bus stop 03151, which the Frasers Tower model carries in plain form, after
// mapillary-1957380844757346-f15 and kartaview-1880862569: a deeper chamfered fascia with the stop's
// name on its end, a lit soffit, lit route cases, an arrivals display and a cased stop pole.
// Model space is the building's Cecil Street frame: x along the street, z toward the road.
import { clamp, type Mesh, type V } from './mesh';
import { bin, bollard } from './props';
import { cell } from './signs';

const A = 30.7, B = 51.8, D0 = 1.45, D1 = 5.05, H0 = 3.2, H1 = 3.68, FL = 0.12;
/** People waiting under the roof: [x, z, pose]. */
export const WAITING: [number, number, string][] = [[32.6, 3.7, 'wait'], [33.4, 3.2, 'phone'], [39.6, 3.9, 'wait'], [40.4, 3.4, 'wait'], [45.6, 3.8, 'phone'], [49.9, 3.6, 'wait']];

export function stop(m: Mesh) {
  const far = m.far, n = 14, P = (B - A) / n;
  const under = (p: V) => 0.18 + 0.32 * clamp((p[1] - FL) / 3) * clamp(1.3 - Math.abs(p[2] - 3.3) / 2.2);

  // Fascia in separate panels with a chamfered nose.
  m.occ(0.95).lit(0.06);
  for (let i = 0; i < (far ? 1 : n); i++) {
    const x0 = far ? A : A + i * P + 0.01, x1 = far ? B : A + (i + 1) * P - 0.01;
    m.use('cfalu', 0.96 + ((i * 7) % 5) * 0.02);
    const prof: [number, number][] = [[D1 - 0.16, H0], [D1, H0 + 0.16], [D1, H1 - 0.04], [D1 - 0.04, H1], [D0, H1]];
    for (let k = 0; k + 1 < prof.length; k++) {
      const [za, ya] = prof[k]!, [zb, yb] = prof[k + 1]!;
      m.poly([[x0, ya, za], [x1, ya, za], [x1, yb, zb], [x0, yb, zb]], [0, za - zb, yb - ya]);
    }
  }
  m.use('dark').box(A + 0.02, H0 + 0.17, D1 - 0.03, B - 0.02, H1 - 0.03, D1 - 0.015, 'btklr');
  m.use('cfalu').box(A, H0, D0, B, H1, D1 - 0.16, 'tbk');
  // Name plate on the end facing up the street.
  m.sign(cell('blade'), [A - 0.008, (H0 + H1) / 2, 3.5], [0, 0, 1], 2.1, 0.38, 'lit');

  // Soffit washed by recessed downlights.
  m.occ(0.9).lit((p) => 0.75 - 0.12 * Math.abs(p[2] - 3.2));
  m.use('cfsoffit2').grid([A, H0, D0], [B, H0, D0], [B, H0, D1 - 0.16], [A, H0, D1 - 0.16], [0, -1, 0], far ? 4 : n, far ? 1 : 3);
  m.use('lampc').lit(0);
  for (let i = 0; i < n; i++) for (const z of [2.3, 4.2]) {
    if (far && i % 2) continue;
    const x = A + (i + 0.5) * P;
    m.box(x - 0.16, H0 - 0.015, z - 0.1, x + 0.16, H0, z + 0.1, 't');
  }

  // Columns, cantilever arms and benches over the existing ones.
  m.lit(under).occ((p) => 0.6 + 0.4 * clamp(p[1]));
  for (const x of [34, 41, 48.4]) {
    m.use('cfalu', 0.95).box(x - 0.13, FL, 2.57, x + 0.13, H0, 2.88, 'bt');
    m.box(x - 0.06, H0 - 0.12, D0 + 0.2, x + 0.06, H0, D1 - 0.4, 't');
    m.use('red').box(x - 0.135, 2.75, 2.565, x + 0.135, 2.98, 2.885, 'bt');
    const c = x + (x > 45 ? -1.8 : 1.8);
    m.use('steel').box(c - 1.22, 0.54, 2.06, c + 1.22, 0.61, 2.54, '');
    if (!far) { m.use('dark'); for (const k of [-0.9, 0.9]) m.box(c + k - 0.04, FL, 2.14, c + k + 0.04, 0.54, 2.46, 'bt'); }
  }
  for (const c of [37.6, 44.6]) {
    m.use('dark').box(c - 0.53, FL, 2.57, c + 0.53, 2.73, 2.83);
    m.sign(cell('info'), [c, 1.92, 2.836], [1, 0, 0], 0.88, 1.36, 'lit');
    m.sign(cell('info'), [c, 1.92, 2.564], [-1, 0, 0], 0.88, 1.36, 'lit');
  }
  // Arrivals display across the near end.
  m.use('dark').box(A + 1.5, 2.55, 3.3, A + 1.6, 3.05, 4.3, '');
  for (const z of [3.45, 4.15]) m.box(A + 1.53, 3.05, z - 0.02, A + 1.57, H0, z + 0.02, 'bt');
  m.sign(cell('arrive'), [A + 1.494, 2.8, 3.8], [0, 0, 1], 0.92, 0.44, 'lit');

  // Paving under the roof, lit from above.
  m.occ(1).lit((p) => 0.42 * clamp(1 - Math.max(0, A - p[0], p[0] - B) / 1.5) * clamp(1.15 - Math.abs(p[2] - 3.0) / 3.2));
  m.use('cfslab').grid([A - 1.5, 0.26, 0.6], [B + 1.5, 0.26, 0.6], [B + 1.5, 0.26, 5.4], [A - 1.5, 0.26, 5.4], [0, 1, 0], far ? 6 : 24, far ? 2 : 5);

  // The stop's pole, cased as a totem that reads from up the street.
  m.occ(0.9).lit(0.25);
  m.use('cftotem').box(29.6, FL, 4.5, 30.4, 4.56, 4.8);
  m.box(29.5, 1.5, 4.22, 29.6, 4.56, 5.08, '');
  m.sign(cell('stop'), [30, 2.95, 4.806], [1, 0, 0], 0.72, 3.0);
  m.sign(cell('stop'), [29.494, 3.03, 4.65], [0, 0, 1], 0.8, 2.95);

  // Chevron bollards over the existing row.
  for (let s = 30.8; s < 57; s += 3.5) { m.at(s, FL, 5.0); bollard(m, 0.108, 0.15); }
  m.at(21.2, FL, 4.6); bin(m, 1, true);
  m.home();
}
