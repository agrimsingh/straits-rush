// Small fittings of a working market: bins, tray racks, A-boards, stock, downpipes, cables and column uplights.
import { N_SIGNS, ownMenuUV, serviceUV, tagUV } from './atlas';
import type { Geo, P3 } from './geo';
import { heroLoose } from './hero';
import { FIXTURES, type Fixture } from './hallmap';
import type { Look } from './look';
import { A, BAYS, CARTS, CEIL, COLLINE, COLUMNS, E, GATES, R, T, colU, edgeDist, faceRot, isRoute, onPaving, roofY, toPlan } from './plan';
import { jit, stallRand } from './stalls';
import { BEAR0, FRAME_POSTS } from './support';

function fixture(g: Geo, L: Look, f: Fixture) {
  const R0 = stallRand(4000 + f.seed);
  g.at(f.x, f.z, f.rot, () => {
    g.set(1.2);
    switch (f.kind) {
      case 'bin':
        g.lathe(L.steelDark, [[0.22, 0], [0.25, 0.8], [0.26, 0.82]], 0, 0, 0, 10);
        g.lathe(L.black, [[0.26, 0.82], [0.2, 0.95], [0, 1.0]], 0, 0, 0, 10);
        g.rectZ(L.dark, -0.12, 0.12, 0.84, 0.93, 0.25);
        break;
      case 'trays': // wheeled tray-return station with a printed header
        g.bevel(L.steel, -0.6, 0.1, -0.3, 0.6, 1.0, 0.3, 0.02);
        g.rectZ(L.dark, -0.5, 0.5, 0.62, 0.94, 0.305);
        g.rectZ(L.red, -0.58, 0.58, 0.12, 0.6, 0.303);
        g.rectZ(L.print, -0.56, -0.12, 0.14, 0.58, 0.306, serviceUV('thanks'));
        g.rectZ(L.print, -0.06, 0.56, 0.26, 0.467, 0.306, serviceUV('trays'));
        for (const x of [-0.58, 0.58]) for (const z of [-0.27, 0.27]) g.blk(L.steel, x, 1.0, z, 0.04, 0.5, 0.04, 'yY');
        g.soft(L.steel, -0.58, 1.25, -0.28, 0.58, 1.28, 0.28, '');
        g.lump(L.trays[f.seed % 4], -0.28, 1.0, 0, 0.42, 0.06 + R0() * 0.12, 0.32, 0.1);
        g.lump(L.trays[2], 0.28, 1.28, -0.05, 0.42, 0.04 + R0() * 0.1, 0.32, -0.08);
        heroLoose(g, L, 'tissue', 0.28, 1.0, 0.05, R0); g.set(1.2);
        g.box(L.red, -0.62, 1.48, -0.32, 0.62, 1.9, 0.32, 'zZ');
        g.rectZ(L.print, -0.62, 0.62, 1.48, 1.9, 0.32, serviceUV('trays'));
        g.card(L.print, [0.62, 1.48, -0.32], [-0.62, 1.48, -0.32], [-0.62, 1.9, -0.32], [0.62, 1.9, -0.32], serviceUV('trays'));
        break;
      case 'board':
        for (const s of [1, -1]) g.at(0, 0, s > 0 ? 0 : Math.PI, () => {
          g.opoly(L.walnut, [[-0.3, 0, 0.24], [0.3, 0, 0.24], [0.3, 1.0, 0], [-0.3, 1.0, 0]], [0, 0.2, 1]);
          g.set(1.4); g.card(L.print, [-0.25, 0.3, 0.18], [0.25, 0.3, 0.18], [0.25, 0.93, 0.03], [-0.25, 0.93, 0.03], ownMenuUV(f.seed % N_SIGNS, s > 0 ? 0 : 1));
          g.set(1.2);
        });
        break;
      case 'crates':
        heroLoose(g, L, 'stock', 0, 0, 0, R0);
        break;
      case 'wet':
        for (const s of [0, Math.PI]) g.at(0, 0, s, () => g.opoly(L.goods[5], [[-0.15, 0, 0.15], [0.15, 0, 0.15], [0.13, 0.62, 0], [-0.13, 0.62, 0]], [0, 0.2, 1]));
        break;
    }
  }, f.y);
}

/** Uplight clamped to a column, with its conduit. */
function uplight(g: Geo, L: Look, x: number, z: number, rot: number, y: number, r: number) {
  g.at(x, z, rot, () => {
    g.set(1.1);
    g.blk(L.black, 0, y, r + 0.08, 0.06, 0.05, 0.2, '');
    g.lathe(L.black, [[0.07, 0], [0.11, 0.2]], 0, y, r + 0.2, 7);
    g.set(0.3); g.lathe(L.bulb, [[0.1, 0.19], [0, 0.2]], 0, y, r + 0.2, 7);
    g.set(1); g.blk(L.dark, 0, 1.3, r + 0.01, 0.03, y - 1.3, 0.03, 'yY');
  });
}

export function buildFixtures(g: Geo, L: Look) {
  if (g.lod > 0) return;
  for (const f of FIXTURES) fixture(g, L, f);
  COLUMNS.forEach((c, i) => {
    if (c.hung || edgeDist(c.x, c.z) < 1.3) return;
    const inward = Math.atan2(-c.x, -c.z);
    const cap = Math.min(c.top - 1.3, E - 0.9);
    if (c.tall || edgeDist(c.x, c.z) < 16 || (BAYS.includes(c.d) && i % 2 === 0)) uplight(g, L, c.x, c.z, inward, c.tall ? 4.6 : cap + 0.74, c.tall ? 0.22 : 0.12);
    if (c.tall) g.at(c.x, c.z, inward + 0.8, () => { // wayfinding blades
      g.set(1.3);
      for (const [y, t] of [[3.3, 0], [3.0, 2.4]]) g.at(0, 0, t, () => {
        g.box(L.dark, 0.2, y, -0.015, 1.0, y + 0.26, 0.015, 'xX');
        g.rectZ(L.print, 0.2, 1.0, y, y + 0.26, 0.02, serviceUV('way0'));
        g.card(L.print, [1.0, y, -0.02], [0.2, y, -0.02], [0.2, y + 0.26, -0.02], [1.0, y + 0.26, -0.02], serviceUV('way0'));
      });
    });
    else if (BAYS.includes(c.d) && c.d < 30 && c.u > 0) g.at(c.x, c.z, faceRot(c.k) - Math.PI / 2, () => { // aisle number on the shaft
      g.set(1.3); g.disc(L.print, 0, 3.6, 0.21, 0.22, 12, tagUV(c.k));
    });
    if (!(c.tall || (BAYS.includes(c.d) && i % 2 === 0)) && i % 5 === 1 && c.d < 30) g.at(c.x, c.z, inward + 1.2, () => { // extinguisher strapped to the pedestal
      g.set(1.2); g.lathe(L.red, [[0.07, 0], [0.07, 0.4], [0.025, 0.47], [0.025, 0.54]], 0, 1.3, 0.27, 7);
    });
  });
  FRAME_POSTS.forEach(([x, z]) => uplight(g, L, x, z, Math.atan2(-x, -z) + (edgeDist(x * 1.05, z * 1.05) > edgeDist(x, z) ? Math.PI : 0), BEAR0 - 1.75, 0.19));

  for (let k = 0; k < 8; k++) g.at(0, 0, faceRot(k), () => {
    for (const s of [-1, 1]) {
      // downpipe from the gutter back to a column and down its outer face
      const u = isRoute(k) ? GATES[k][s < 0 ? 0 : 1] : s * 8.4;
      const [x, z] = toPlan(k, u, COLLINE + 0.4);
      if (edgeDist(x, z) > 1.2 && edgeDist(...toPlan(k, u, A)) > 1.0) {
        g.set(1.1);
        const o = u + s * 0.12, d = COLLINE + 0.3;
        g.tube(L.iron, [[o, E - 0.1, A + 0.1], [o, E - 0.35, A + 0.05], [o, E - 0.6, d + 0.1], [o, E - 0.8, d], [o, 0.15, d], [o, 0.05, d + 0.12]], 0.05, 6);
        for (const y of [1.6, 3.2, 4.8]) g.blk(L.iron, o - s * 0.05, y, d - 0.08, 0.14, 0.04, 0.26, '');
      }
      // conduit along the purlin with junction boxes
      const q = 3.2, y = roofY(q) - 0.3;
      g.set(1);
      g.rod(L.grey, [s * q, y, 15], [s * q, y, R - q], 0.025);
      g.rod(L.grey, [s * q, y, R + q], [s * (R + q) * T, y, R + q], 0.025);
      for (const d of [19, 24]) g.blk(L.grey, s * q, y - 0.06, d, 0.12, 0.1, 0.16, '');
      // slack cable between two columns of the aisle
      if (!isRoute(k) && jit(k * 2 + s) < 0.6) {
        const cu = s * (colU(k) + 0.1), d0 = BAYS[1], d1 = BAYS[2];
        if (edgeDist(...toPlan(k, cu, (d0 + d1) / 2)) > 3) g.tube(L.black, [0, 0.25, 0.5, 0.75, 1].map((t): P3 => [cu, E - 0.55 - 0.18 * Math.sin(t * Math.PI), d0 + (d1 - d0) * t]), 0.015, 3);
      }
    }
    // gable floodlights on the sill
    const sill = isRoute(k) ? CEIL + 1.2 : E - 0.75;
    for (const u of [-2.4, 0, 2.4]) { g.set(1); g.soft(L.black, u - 0.15, sill + 0.04, COLLINE + 0.06, u + 0.15, sill + 0.16, COLLINE + 0.2, 'y'); }
  });
  // stock and a bin beside the carts
  CARTS.forEach((c, i) => g.at(c.x, c.z, c.rot, () => {
    const x = g.wx(-1.6, -0.2), z = g.wz(-1.6, -0.2);
    if (edgeDist(x, z) < 1.2 || !onPaving(x, z, 0.4)) return;
    g.set(1.3);
    if (i % 2) { g.soft(L.accents[3], -1.88, 0.08, -0.5, -1.32, 0.98, 0.1, 'y'); g.soft(L.accents[3], -1.91, 0.98, -0.53, -1.29, 1.04, 0.13, ''); }
    else { g.lump(L.card, -1.6, 0, -0.2, 0.5, 0.4, 0.4, 0.2); g.lump(L.bag, -1.6, 0.4, -0.2, 0.42, 0.28, 0.34, -0.15); }
  }));
}
