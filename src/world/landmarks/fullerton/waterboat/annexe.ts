// Curved frameless glass annexe on the river side, with its roof terrace and stair.
import { pointInRing } from '../../_kit/kit';
import type { V } from '../plan';
import type { Vec3 } from '../../_kit/kit';
import { along3, bx, cb, even, on, shelf, skin, slab, type G } from './geo';
import { cafe } from './house';
import { ANN0, ANN1, ANNEXE, ANNEXE_RING, EAST, F, Y } from './layout';
import { M } from './look';
import { dining } from './parts3d';

const A = ANNEXE, FL = 0.3, CEIL = 4.6, DECK = Y.annexe, TOP = Y.annexeGlass;

/** Light positions inside the annexe. */
export const INSIDE: V[] = even(ANN0 + 4, ANN1 - 4, 4.5).map((s) => EAST.at(s, 2.6));

export function annexe(b: G) {
  const n = Math.round(A.L / 1.6), w = A.L / n;
  const ring: V[] = b.lod === 0 ? ANNEXE_RING : [...A.line(0, A.L, 0, 1.6), ...EAST.line(ANN0, ANN1, -0.1, 5).reverse()];
  b.extrude(M.plinth, ring, Y.foot, FL, { top: b.lod === 0 ? M.inFloor : false });
  const inner: V[] = [...A.line(0, A.L, -0.25, b.pick(0.8, 1.6)), ...EAST.line(ANN0, ANN1, -0.1, 3).reverse()];
  if (b.lod > 0) {
    skin(b, M.annexeFar, A, 0, A.L, FL, DECK, 0, { uv: [0, 0] });
    b.cap(M.boards, ring, DECK);
    skin(b, M.balustrade, A, 0, A.L, DECK, TOP, 0, { uv: [0, 0] });
    stair(b);
    return;
  }
  // faceted panes
  for (let i = 0; i < n; i++) {
    const st = [i * w, (i + 1) * w];
    skin(b, M.annexe, A, st[0], st[1], FL, 2.6, 0, { st, uv: [0, 0.2] });
    skin(b, M.annexe, A, st[0], st[1], 2.6, DECK, 0, { st, uv: [0, 0.2] });
    skin(b, M.balustrade, A, st[0], st[1], DECK, TOP, 0, { st, uv: [0, 0] });
  }
  b.extrude(M.inDark, inner, CEIL, DECK, { top: M.boards, bottom: M.inCeil });
  b.tube(M.steel, along3(A, 0, A.L, TOP, 0, 0.8), 0.03, { radial: 5, caps: false });
  // steel posts, spider fittings and transom
  for (let i = 1; i < n; i++) {
    const s = i * w;
    on(b, A, s, 0, -0.12, () => {
      bx(b, M.steel, -0.04, 0.04, FL, CEIL, -0.06, 0.04, 'flrk');
      for (const y of [2.6, 4.6]) {
        bx(b, M.steel, -0.16, 0.16, y - 0.015, y + 0.015, 0.04, 0.08, 'ft');
        for (const dx of [-0.13, 0.13]) for (const dy of [-0.13, 0.13]) bx(b, M.steel, dx - 0.04, dx + 0.04, y + dy - 0.04, y + dy + 0.04, 0.08, 0.14, 'f');
      }
    });
  }
  slab(b, M.steel, A, 0, A.L, 2.57, 2.63, -0.16, -0.1, 'ftbk');
  interior(b);
  // terrace
  for (const s of [ANN0 + 8, ANN0 + 12, ANN0 + 16]) on(b, EAST, s, DECK, 2.6, () => cafe(b));
  stair(b);
}

function interior(b: G) {
  b.shade({ ao: 0.7, glow: 1.1, phase: 0.65 }, () => {
    skin(b, M.inWall, EAST, ANN0, ANN1, FL, CEIL, 0.03, { step: 2 });
    // bar along the old wall
    const s0 = ANN0 + 5, s1 = ANN1 - 6;
    slab(b, M.inWood, EAST, s0, s1, FL, FL + 1.05, 1.0, 1.6, 'fek');
    slab(b, M.inTile, EAST, s0 - 0.05, s1 + 0.05, FL + 1.05, FL + 1.1, 0.95, 1.7, 'ftbe');
    skin(b, M.down, EAST, s0, s1, FL + 0.05, FL + 0.1, 1.61);
    slab(b, M.inWood, EAST, s0, s1, FL, FL + 1.0, 0, 0.45, 'fte');
    skin(b, M.inGoods, EAST, s0, s1, FL + 1.2, FL + 2.8, 0.08);
    for (const y of [1.2, 2.0, 2.8]) slab(b, M.down, EAST, s0, s1, FL + y, FL + y + 0.03, 0.05, 0.3, 'fb');
    // piers and prints on the old wall
    for (const s of even(ANN0 + 1.5, ANN1 - 1.5, 4.2)) {
      slab(b, M.inWood, EAST, s - 0.2, s + 0.2, FL, CEIL, 0, 0.3, 'fe');
      if (s < s0 - 2 || s > s1 + 0.5) on(b, EAST, s + 1.6, FL, 0.03, () => bx(b, M.inArt, -0.62, 0.62, 1.5, 2.34, 0, 0.04, 'f'));
    }
    // tables
    for (const s of even(ANN0 + 3.5, ANN1 - 5, 3)) {
      const q = EAST.at(s, 4.3);
      if (pointInRing(q[0], q[1], ANNEXE_RING) && pointInRing(...EAST.at(s, 5.4), ANNEXE_RING)) b.shade({ phase: 0.2 }, () => b.at(q[0], FL, q[1], F.rot, () => dining(b, 2.6)));
    }
    // roller blinds on some bays
    for (const [a, y] of [[8, 2.9], [11.2, 1.6], [17.6, 3.0], [22.4, 1.8], [24, 2.6]]) {
      b.shade({ phase: 0.1, glow: 0.6 }, () => skin(b, M.inBlind, A, a, a + 1.5, y, CEIL, -0.35, { step: 2 }));
    }
    for (const q of INSIDE) b.cylinder(M.down, q[0], CEIL - 0.03, q[1], 0.25, 0.03, 10, { bottom: true, top: false });
  });
}

/** Dog-leg stair against the south end of the annexe, with solid steel balustrades. */
function stair(b: G) {
  on(b, EAST, ANN0, 0, 0, () => {
    // x runs north along the wall, z away from it. The lower flight climbs outward, the upper one returns.
    const mid = DECK / 2, zA = 1.6, zB = 5.4, xa = -0.25, xm = -1.5, xb = -2.75;
    const both = (m: typeof M.steel, p: Vec3[]) => { b.quad(m, p[0], p[1], p[2], p[3]); b.quad(m, p[3], p[2], p[1], p[0]); };
    const flight = (za: number, zb: number, ya: number, yb: number, x0: number, x1: number) => {
      const xc = (x0 + x1) / 2;
      b.beam(M.steel, [xc, ya - 0.12, za], [xc, yb - 0.12, zb], x1 - x0, 0.16);
      if (b.lod === 0) for (let i = 0, k = 13; i < k; i++) {
        const z = za + ((zb - za) * (i + 0.5)) / k, y = ya + ((yb - ya) * (i + 1)) / k;
        cb(b, M.timber, xc, y - 0.08, z, x1 - x0 - 0.06, 0.08, Math.abs(zb - za) / k + 0.02, 'fkt');
      }
      for (const x of [x0, x1]) {
        both(M.steel, [[x, ya - 0.2, za], [x, yb - 0.2, zb], [x, yb + 0.1, zb], [x, ya + 0.1, za]]);
        both(M.mesh, [[x, ya + 0.1, za], [x, yb + 0.1, zb], [x, yb + 0.95, zb], [x, ya + 0.95, za]]);
        if (b.lod === 0) b.strut(M.steel, [x, ya + 1.05, za], [x, yb + 1.05, zb], 0.025, 4);
      }
    };
    flight(zA, zB, 0, mid, xb, xm);
    flight(zB, zA, mid, DECK, xm, xa);
    bx(b, M.steel, xb, xa, mid - 0.2, mid, zB, zB + 1.3, 'flrktb');
    bx(b, M.mesh, xb, xa, mid, mid + 0.95, zB + 1.25, zB + 1.3, 'flrkt');
    bx(b, M.mesh, xb, xb + 0.05, mid, mid + 0.95, zB, zB + 1.3, 'lrkt');
    bx(b, M.mesh, xa - 0.05, xa, mid, mid + 0.95, zB, zB + 1.3, 'lrkt');
    bx(b, M.steel, xm, 0.4, DECK - 0.2, DECK, 0.2, zA, 'flrktb');
    bx(b, M.mesh, xm, xm + 0.05, DECK, DECK + 0.95, 0.2, zA, 'lrt');
    if (b.lod === 0) for (const [x, z, h] of [[xb + 0.1, zB + 1.2, mid], [xa - 0.1, zB + 1.2, mid], [xm + 0.1, zA - 0.1, DECK]]) cb(b, M.steel, x, 0, z, 0.12, h, 0.12, 'flrk');
  });
}
