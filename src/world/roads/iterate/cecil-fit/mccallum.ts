// The planted strip on the right of McCallum Street before Oxley Tower, after kartaview-1880846569-r71
// and kartaview-1877766233: strap-leaved clumps and two slim trees in front of a low concrete wall that
// holds up a railed terrace. The survey records a 12 m strip 1.4 m wide here (s 1802–1814).
// Model space: x along the route from MCC0, y up from the road, z out from the barrier line.
import { ASPECT, Rng, UP, clamp, norm, type Mesh, type V } from './mesh';
import type { TreeSpec } from './trees';

export const MCC0 = 1800, MCC1 = 1815.6;
const L = MCC1 - MCC0, FL = 0.2, Z0 = 0.72;
/** Columns of the colonnade, measured in the game: [x, z of the centre]. */
const COLS: [number, number][] = [[2.65, 1.75], [11.9, 2.4]];
const COLR = 0.6;
/** The terrace runs between the first column and the end of the strip. */
const T0 = 3.0, WZ = 2.5, TH = 1.1, STEP = 11.2;
const back = (x: number) => (x < 12.4 ? 3.75 : 4.4);
const bedBack = (x: number) => (x < T0 ? 1.15 : x > STEP - 0.2 ? 1.75 : 1.95);
const inCol = (x: number, z: number, pad = 0.1) => COLS.some(([a, b]) => Math.hypot(a - x, b - z) < COLR + pad);

/** Trees in the strip: [x, z, spec]. */
export const MCC_TREES: [number, number, TreeSpec][] = [
  [5.6, 1.35, { form: 'full', h: 6.8, w: 2.7, clear: 2.2, tint: 'cfgrass', cells: [5, 3, 5, 1, 0], fill: 0.7, lean: 0.15 }],
  [13.8, 1.3, { form: 'spire', h: 6.2, w: 2.1, clear: 1.9, tint: 'cffresh', cells: [5, 1, 3, 5, 2], fill: 0.75, lean: 0.2 }],
];

function clump(m: Mesh, R: Rng, c: V, h: number) {
  const nrm = (p: V): V => [(p[0] - c[0]) * 0.8, 1, (p[2] - c[2]) * 0.8 - 0.3];
  const ao = (p: V) => clamp(0.6 + (p[1] - c[1]) * 1.1);
  const a = R.r(0, 3.14), tint = R.pick(['cfgrass', 'cfgold', 'cfgrass', 'cffresh']);
  m.use(tint, R.r(1.0, 1.2));
  for (let i = 0; i < (m.far ? 2 : 3); i++) {
    const q = a + i * (m.far ? 1.57 : 1.05), k = R.pick([6, 7, 7, 9]);
    m.card(k, c, [Math.cos(q), 0, Math.sin(q)], norm([R.r(-0.15, 0.15), 1, R.r(-0.15, 0.15)]), h * ASPECT[k]! * 1.15, h, nrm, ao, true, R.f() < 0.5);
  }
}

/** Horizontal-bar steel railing along x. */
function rail(m: Mesh, a: V, b: V) {
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(len / 1.6));
  const P = (t: number, h: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + h, a[2] + (b[2] - a[2]) * t];
  m.use('steel');
  for (let i = 0; i <= n; i++) m.beam(P(i / n, 0), P(i / n, 1.05), 0.05, 0.05);
  m.beam(P(0, 1.05), P(1, 1.05), 0.06, 0.05);
  const bars = m.far ? 3 : 7;
  for (let j = 1; j <= bars; j++) m.beam(P(0, (j / (bars + 1)) * 1.0 + 0.03), P(1, (j / (bars + 1)) * 1.0 + 0.03), 0.02, m.far ? 0.05 : 0.025);
}

function stool(m: Mesh, x: number, y: number, z: number) {
  m.use('yellow');
  m.box(x - 0.17, y + 0.7, z - 0.17, x + 0.17, y + 0.75, z + 0.17, '');
  if (m.far) return;
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) m.beam([x + i * 0.2, y, z + j * 0.2], [x + i * 0.13, y + 0.7, z + j * 0.13], 0.035, 0.035);
}

export function mccallum(m: Mesh) {
  const R = new Rng(1802), far = m.far, n = far ? 6 : 16, dx = L / n;

  // Paving carried on under the colonnade, which the footway stops short of.
  m.occ(0.9).lit(0.05).use('cfslab');
  for (let i = 0; i < n; i++) {
    const a = i * dx, b = a + dx, zb = back(a + dx / 2);
    m.poly([[a, FL, 0.2], [b, FL, 0.2], [b, FL, zb], [a, FL, zb]], UP);
  }
  m.use('kerb').poly([[0, -0.3, 0.2], [0, -0.3, back(0)], [0, FL, back(0)], [0, FL, 0.2]], [-1, 0, 0]);

  // Soil bed with a low edging.
  for (let i = 0; i < n; i++) {
    const a = i * dx, b = a + dx, zb = bedBack(a + dx / 2);
    m.occ(0.8).lit(0).use('soil').poly([[a, FL + 0.08, Z0], [b, FL + 0.08, Z0], [b, FL + 0.1, zb], [a, FL + 0.1, zb]], UP);
    m.occ(0.85).lit(0.05).use('cfwall', R.r(0.92, 1.05));
    m.box(a + 0.005, FL - 0.1, Z0 - 0.1, b - 0.005, FL + 0.12, Z0);
    m.box(a + 0.005, FL - 0.1, zb, b - 0.005, FL + 0.14, zb + 0.1);
  }
  m.box(-0.1, FL - 0.1, Z0 - 0.1, 0, FL + 0.12, bedBack(0) + 0.1);
  m.box(L, FL - 0.1, Z0 - 0.1, L + 0.1, FL + 0.12, bedBack(L) + 0.1);

  // Retaining wall in cast bays, stepping down toward the corner.
  const bays: [number, number, number][] = [[T0, STEP, TH], [STEP, L, TH * 0.7]];
  for (const [x0, x1, h] of bays) {
    const top = FL + h, k = far ? 1 : Math.round((x1 - x0) / 2.0), w = (x1 - x0) / k;
    for (let i = 0; i < k; i++) {
      const a = x0 + i * w, b = a + w, zb = back(a + w / 2);
      m.occ((p) => 0.6 + 0.4 * clamp((p[1] - FL) / 0.6)).lit((p) => 0.1 + 0.12 * clamp((p[1] - FL) / h));
      m.use('cfwall', R.r(0.95, 1.04)).box(a + 0.008, FL - 0.2, WZ, b - 0.008, top, WZ + 0.2, 'bk');
      m.use('dark').box(a, FL, WZ + 0.02, b, top - 0.02, WZ + 0.05, 'btklr');
      m.occ(0.9).lit(0.12).use('slab').poly([[a, top - 0.05, WZ + 0.2], [b, top - 0.05, WZ + 0.2], [b, top - 0.05, zb], [a, top - 0.05, zb]], UP);
    }
    m.occ(0.85).lit(0.1).use('cfwall');
    m.box(x0, FL - 0.2, WZ + 0.2, x0 + 0.2, top, back(x0));
    m.box(x1 - 0.2, FL - 0.2, WZ + 0.2, x1, top, back(x1));
    m.occ(1).lit(0.1);
    rail(m, [x0 + 0.1, top, WZ + 0.1], [x1 - 0.1, top, WZ + 0.1]);
    if (x0 === T0) rail(m, [x0 + 0.1, top, WZ + 0.1], [x0 + 0.1, top, back(x0) - 0.1]);
    else rail(m, [x1 - 0.1, top, WZ + 0.1], [x1 - 0.1, top, back(x1) - 0.1]);
  }
  // Yellow stools along the cafe counter.
  m.occ(1).lit(0.25);
  for (const x of [4.2, 5.0, 6.6, 7.3, 8.9]) stool(m, x + R.r(-0.1, 0.1), FL + TH - 0.05, 3.2 + R.r(-0.08, 0.08));

  // Clumps of strap leaves.
  m.lit(0);
  for (let x = 0.35; x < L - 0.2; x += far ? 0.9 : 0.5) {
    const zb = bedBack(x), rows = zb - Z0 > 0.8 ? 2 : 1;
    for (let j = 0; j < rows; j++) {
      const cx = x + R.r(-0.12, 0.12) + j * 0.25, cz = Z0 + ((j + 0.5) / rows) * (zb - Z0) + R.r(-0.08, 0.08);
      if (inCol(cx, cz, 0.05) || MCC_TREES.some(([a, b]) => Math.hypot(a - cx, b - cz) < 0.3)) continue;
      clump(m, R, [cx, FL + 0.02, cz], R.r(0.7, 0.9) * (far ? 1.15 : 1));
    }
  }
}
