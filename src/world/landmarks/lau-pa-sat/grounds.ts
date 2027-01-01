// Forecourt: paving, a low plinth with steps and ramps, raised beds, carts and parasol seating.
import { N_MENUS, N_SIGNS, panelUV, serviceUV, signUV } from './atlas';
import type { Geo, P3 } from './geo';
import type { Look } from './look';
import { A, APRON_RING, APRON_Y, BEDS, CARTS, GATES, PARASOLS, PLINTH, PLINTH_D, PLINTH_IN, T, clearOf, edgeDist, faceRot, isRoute, onPaving, toPlan, type Rect } from './plan';
import { awning, jit, lightbox, stallRand } from './stalls';

export function buildGrounds(g: Geo, L: Look) {
  const y = APRON_Y;
  g.set(g.lod === 2 ? 0.05 : 0.15);
  g.opoly(L.pave, APRON_RING.map(([x, z]): P3 => [x, y, z]), [0, 1, 0]);
  APRON_RING.forEach((a, i) => {
    const b = APRON_RING[(i + 1) % APRON_RING.length];
    g.opoly(L.kerb, [[a[0], -2, a[1]], [b[0], -2, b[1]], [b[0], y, b[1]], [a[0], y, a[1]]], [a[0] + b[0], 0, a[1] + b[1]]);
  });
  if (g.lod === 2) return;
  for (const b of BEDS) g.at(b.x, b.z, b.rot, () => {
    const hw = b.w / 2, hd = b.d / 2;
    g.set(0.3);
    if (g.lod) { g.box(L.kerb, -hw, 0, -hd, hw, 0.5, hd); return; }
    g.bevel(L.stone, -hw, -0.2, -hd, hw, 0.45, hd, 0.04);
    g.bevel(L.stone, -hw - 0.05, 0.42, -hd - 0.05, hw + 0.05, 0.5, hd + 0.05, 0.02, true);
    g.set(0.1); g.rectY(L.soil, -hw + 0.12, hw - 0.12, -hd + 0.12, hd - 0.12, 0.51);
  });
  for (let k = 0; k < 8; k++) g.at(0, 0, faceRot(k), () => plinth(g, L, k));
  PARASOLS.forEach((p, i) => parasol(g, L, p, i));
  CARTS.forEach((c, i) => cart(g, L, c, i));
}

/** Raised stone edge of the hall. The race corridor stays level. */
function plinth(g: Geo, L: Look, k: number) {
  const h = PLINTH, d0 = PLINTH_IN, d1 = PLINTH_D, e0 = d0 * T, e1 = d1 * T;
  const slab = (a: number, b: number, a1 = a, b1 = b) => {
    g.set(0.2);
    g.opoly(L.stone, [[a, h, d0], [b, h, d0], [b1, h, d1], [a1, h, d1]], [0, 1, 0], (p) => [p[0], p[2]]);
    g.set(0.25);
    g.rectZ(L.kerb, a1, b1, -0.3, h, d1);
    g.card(L.kerb, [b, -0.1, d0], [a, -0.1, d0], [a, h, d0], [b, h, d0], [0, 0, b - a, h]);
    g.opoly(L.kerb, [[a, -0.1, d0], [a1, -0.1, d1], [a1, h, d1], [a, h, d0]], [-1, 0, 0]);
    g.opoly(L.kerb, [[b, -0.1, d0], [b1, -0.1, d1], [b1, h, d1], [b, h, d0]], [1, 0, 0]);
    if (g.lod === 0) { g.set(0.3); g.box(L.stone, a1, h - 0.06, d1, b1, h + 0.01, d1 + 0.04, 'z'); }
  };
  if (isRoute(k)) {
    const [u0, u1] = GATES[k];
    for (const s of [-1, 1]) {
      let u = Math.abs(s < 0 ? u0 : u1) + 0.6;
      const ok = (q: number) => clearOf([toPlan(k, s * q, d0), toPlan(k, s * q, d1 + 0.1)], 1.2);
      while (u < e0 && !ok(u)) u += 0.25;
      if (u > e0 - 1) continue;
      if (s > 0) slab(u, e0, u, e1); else slab(-e0, -u, -e1, -u);
    }
    return;
  }
  // gate: two steps out to the street, a ramp beside them and a ramp back down into the hall
  const sw = 2.6, rw = 4.4;
  g.set(0.25);
  g.opoly(L.stone, [[-sw, h, d0], [sw, h, d0], [sw, 0.02, d0 - 2.2], [-sw, 0.02, d0 - 2.2]], [0, 1, -0.1], (p) => [p[0], p[2]]);
  for (const x of [-sw, sw]) g.opoly(L.kerb, [[x, 0, d0], [x, 0, d0 - 2.2], [x, 0.02, d0 - 2.2], [x, h, d0]], [Math.sign(x), 0, 0]);
  if (!onPaving(...toPlan(k, rw, d1 + 2.4)) || !onPaving(...toPlan(k, -rw, d1 + 2.4))) {
    // tight against the street: steps and a side ramp are cut into the plinth
    const c = d1 - 0.9;
    slab(-e0, -rw, -e1, -rw); slab(sw, e0, sw, e1);
    g.set(0.2);
    g.box(L.stone, -rw, -0.2, d0, sw, h, c, 'y');
    g.box(L.stone, -sw, -0.2, c, sw, h / 2, c + 0.45, 'yz');
    g.opoly(L.stone, [[-sw, h, c], [-sw, h, d1], [-rw, 0.02, d1], [-rw, 0.02, c]], [-0.1, 1, 0], (p) => [p[0], p[2]]);
    g.opoly(L.kerb, [[-sw, -0.1, d1], [-rw, -0.1, d1], [-rw, 0.02, d1], [-sw, h, d1]], [0, 0, 1]);
    if (g.lod === 0) {
      g.set(1);
      g.rod(L.steel, [-sw, h + 0.9, c + 0.05], [-rw, 0.92, c + 0.05], 0.025);
      g.rod(L.steel, [-sw, h, c + 0.05], [-sw, h + 0.9, c + 0.05], 0.025); g.rod(L.steel, [-rw, 0, c + 0.05], [-rw, 0.92, c + 0.05], 0.025);
    }
    return;
  }
  slab(-e0, e0, -e1, e1);
  g.set(0.3);
  g.bevel(L.stone, -sw, -0.2, d1 - 0.05, sw, h / 2, d1 + 0.45, 0.02);
  g.box(L.stone, -sw, h / 2, d1, sw, h, d1 + 0.08, 'yz');
  if (g.lod === 0) { g.set(0.1); for (const [yy, zz] of [[h, d1 + 0.08], [h / 2, d1 + 0.45]]) g.rectY(L.grate, -sw, sw, zz - 0.06, zz, yy + 0.005); }
  g.set(0.25);
  const rl = 2.2;
  g.opoly(L.stone, [[sw, h, d1], [rw, h, d1], [rw, 0.02, d1 + rl], [sw, 0.02, d1 + rl]], [0, 1, 0.1], (p) => [p[0], p[2]]);
  for (const x of [sw, rw]) g.opoly(L.kerb, [[x, -0.1, d1], [x, -0.1, d1 + rl], [x, 0.02, d1 + rl], [x, h, d1]], [x === sw ? -1 : 1, 0, 0]);
  if (g.lod) return;
  g.set(1);
  // handrails
  for (const x of [sw + 0.05, rw - 0.05, -sw - 0.1]) {
    const len = x > 0 ? rl : 0.6, fall = x > 0 ? h - 0.02 : h / 2;
    g.rod(L.steel, [x, h + 0.9, d1 - 0.3], [x, h + 0.9, d1], 0.025); g.rod(L.steel, [x, h + 0.9, d1], [x, h + 0.9 - fall, d1 + len], 0.025);
    g.rod(L.steel, [x, h, d1 - 0.1], [x, h + 0.9, d1 - 0.1], 0.025); g.rod(L.steel, [x, h - fall, d1 + len - 0.1], [x, h + 0.9 - fall, d1 + len - 0.1], 0.025);
  }
  for (const u of [-4, 0]) {
    const [x, z] = toPlan(k, u, A + 2.6);
    if (edgeDist(x, z) < 2 || !onPaving(x, z, 0.5)) continue;
    g.lathe(L.iron, [[0.13, 0], [0.1, 0.15], [0.09, 0.75], [0.12, 0.8], [0, 0.92]], u, 0, A + 2.6, 8);
  }
}

function parasol(g: Geo, L: Look, p: Rect, i: number) {
  g.at(p.x, p.z, p.rot, () => {
    const m = L.parasol[i === 5 ? 2 : i % 2];
    g.set(1.3);
    g.band(m, 1.6, 2.35, 0.05, 2.95); g.band(m, 1.6, 2.2, 1.6, 2.35);
    if (g.lod) {
      g.blk(L.black, 0, 0, 0, 0.08, 2.9, 0.08, 'yY'); g.blk(L.walnut, 0, 0.72, 0, 0.9, 0.05, 0.9);
      for (const s of [-0.8, 0.8]) g.blk(L.wood, s, 0, 0, 0.4, 0.46, 0.4);
      return;
    }
    g.lathe(L.black, [[0.3, 0], [0.05, 0.1], [0.04, 3.05], [0, 3.1]], 0, 0, 0, 6);
    g.bevel(L.walnut, -0.45, 0.72, -0.45, 0.45, 0.77, 0.45, 0.015, true);
    for (let j = 0; j < 8; j++) { const a = ((j + 0.5) / 8) * 6.2832; g.rod(L.black, [0, 2.9, 0], [Math.sin(a) * 1.7, 2.33, Math.cos(a) * 1.7], 0.015); }
    const rnd = stallRand(5000 + i);
    for (let j = 0; j < 4; j++) g.at(0, 0, j * 1.5708 + 0.78 + (rnd() - 0.5) * 0.3, () => g.at((rnd() - 0.5) * 0.15, 0.8 + rnd() * 0.15, (rnd() - 0.5) * 0.5, () => {
      g.soft(L.wood, -0.22, 0.44, -0.21, 0.22, 0.48, 0.21, ''); g.soft(L.wood, -0.22, 0.6, 0.185, 0.22, 0.85, 0.215, '');
      for (const x of [-0.2, 0.2]) for (const z of [-0.18, 0.2]) g.blk(L.black, x, 0, z, 0.03, z > 0 ? 0.85 : 0.44, 0.03, 'yY');
    }));
    g.set(0.6); g.lathe(L.bulb, [[0, -0.08], [0.08, 0], [0, 0.08]], 0.15, 2.6, 0, 6);
  });
}

/** Satay cart: dark pitched canopy with a numbered board, open steel frame, foil-lined grill and bare bulbs. */
function cart(g: Geo, L: Look, c: Rect, i: number) {
  g.at(c.x, c.z, c.rot, () => {
    const hw = 1.15, hd = 0.55, satay = i % 3 !== 2, body = satay ? L.steelDark : L.counters[(i * 5) % L.counters.length];
    g.set(0.95);
    for (const x of [-hw, hw]) for (const z of [-hd, hd]) g.blk(L.keg, x, 0, z, 0.05, 2.4, 0.05, 'yY');
    g.soft(L.keg, -hw - 0.05, 0.95, -hd - 0.05, hw + 0.05, 1.0, hd + 0.1, '');
    awning(g, L, -hw - 0.2, hw + 0.2, 2.75, 0, 0.95, 0.3, L.awning, L.awningTop);
    g.at(0, 0, Math.PI, () => awning(g, L, -hw - 0.2, hw + 0.2, 2.75, 0, 0.8, 0.3, L.awning, L.awningTop));
    // numbered board over the canopy
    g.set(1.3); g.box(L.dark, -0.62, 2.4, 0.86, 0.62, 2.84, 0.96, 'Z');
    g.set(satay ? 1.4 : 0.9); g.rectZ(satay ? L.print : L.sign, -0.62, 0.62, 2.4, 2.84, 0.96, satay ? serviceUV(i % 2 ? 'satay8' : 'satay7') : signUV((i * 7) % N_SIGNS));
    g.set(0.95);
    if (g.lod) { g.box(body, -hw, 0.2, -hd, hw, 0.95, hd); g.rectZ(L.dark, -hw, hw, 1.0, 2.4, -hd); return; }
    // open frame below the top, with a cupboard, a low shelf and stock
    g.soft(body, -hw, 0.25, -hd, -0.15, 0.95, hd, '', 0.12);
    if (satay) {
      g.rectZ(L.dark, -0.66, -0.64, 0.3, 0.9, hd + 0.005);
      for (const x of [-0.72, -0.58]) g.blk(L.keg, x, 0.6, hd + 0.02, 0.02, 0.18, 0.03, 'z');
      g.rectZ(L.print, -1.1, -0.8, 0.5, 0.8, hd + 0.006, panelUV(i % N_MENUS));
    } else {
      for (let x = -hw + 0.08; x < -0.2; x += 0.14) { g.tint = 0.8 + 0.2 * jit(x * 5 + i); g.box(L.walnut, x - 0.04, 0.28, hd, x + 0.04, 0.9, hd + 0.03, 'yYz'); }
      g.tint = 1;
    }
    g.box(L.steelDark, -0.15, 0.2, -hd, hw, 0.23, hd, '');
    g.box(L.keg, -0.15, 0.85, hd - 0.03, hw, 0.95, hd, 'Y');
    g.lump(L.goods[2 + (i % 3)], 0.2, 0.23, 0.05, 0.5, 0.32, 0.4, 0.1);
    g.lump(L.card, 0.75, 0.23, -0.1, 0.45, 0.4, 0.4, -0.15);
    g.lathe(L.keg, [[0.16, 0], [0.16, 0.22], [0, 0.25]], 0.2, 0.55, 0.05, 8);
    for (const x of [-0.8, 0.8]) for (const z of [-hd, hd]) g.disc(L.black, x, 0.12, z + Math.sign(z) * 0.05, 0.12, 8);
    // shelving across the back
    g.rectZ(L.steelDark, -hw, hw, 1.0, 1.3, -hd);
    for (const y of [1.3, 1.75]) g.box(L.keg, -0.2, y, -hd, hw, y + 0.03, -hd + 0.3, '');
    for (let j = 0; j < 6; j++) {
      const x = -0.08 + j * 0.21, h = 0.12 + jit(i * 4 + j) * 0.16;
      if (j % 2) g.lathe(L.china, [[0.07, 0], [0.09, h], [0, h - 0.02]], x, 1.33, -hd + 0.15, 7);
      else g.lathe(j % 4 ? L.keg : L.food[1], [[0.06, 0], [0.06, h], [0.03, h + 0.04], [0, h + 0.05]], x, 1.33, -hd + 0.15, 7);
      if (j < 4 && j !== 2) g.lump(j === 1 ? L.trays[1] : L.card, x + 0.1, 1.78, -hd + 0.15, 0.3, 0.08 + h * 0.4, 0.22, (jit(j * 7 + i) - 0.5) * 0.3);
    }
    g.set(1.4);
    if (satay) { g.rectZ(L.print, -0.95, -0.4, 1.45, 2.0, -hd + 0.03, serviceUV(i % 2 ? 'best8' : 'best7')); g.rectZ(L.dark, -0.96, -0.39, 1.44, 2.01, -hd + 0.02); }
    else lightbox(g, L, -0.95, -0.35, 1.35, 1.95, -hd + 0.06, panelUV(i % N_MENUS), 0.8, 0.05);
    g.set(0.95);
    g.box(L.keg, -hw, 2.0, -hd - 0.01, hw, 2.03, -hd + 0.02, '');
    // grill heaped with skewers, trays of prepared satay and sauce tubs
    g.box(L.keg, -0.1, 1.0, -0.15, 1.05, 1.14, 0.35);
    g.rectY(L.black, -0.05, 1.0, -0.1, 0.3, 1.145);
    g.set(0.5); for (let j = 0; j < 5; j++) g.rectY(L.ember, 0.0 + j * 0.2, 0.14 + j * 0.2, -0.05, 0.25, 1.148);
    g.set(1.2);
    for (let j = 0; j < 20; j++) if (jit(i * 9 + j) > 0.15) g.at(0.0 + j * 0.05, 0.1 + (jit(j + i) - 0.5) * 0.06, (jit(j * 3 + i) - 0.5) * 0.2, () => {
      g.lump(L.food[j % 3 ? 1 : 0], 0, 1.15, -0.04, 0.035, 0.03, 0.18);
      g.rectY(L.woodLight, -0.006, 0.006, 0.05, 0.24, 1.16);
    });
    g.box(L.keg, -1.05, 1.0, -0.2, -0.3, 1.06, 0.3);
    for (let j = 0; j < 10; j++) g.lump(L.food[j % 4 ? 1 : 0], -0.98 + j * 0.045, 1.06 + (j % 2) * 0.015, 0.05, 0.04, 0.035, 0.3, (jit(i + j) - 0.5) * 0.3);
    for (let j = 0; j < 2; j++) { g.lathe(L.keg, [[0.09, 0], [0.1, 0.1]], -0.43, 1.06, -0.07 + j * 0.24, 8); g.lathe(L.food[j ? 2 : 1], [[0.1, 0.09], [0, 0.1]], -0.43, 1.06, -0.07 + j * 0.24, 8); }
    // carrier bags on a hook and two bare bulbs
    g.set(0.95);
    g.lump(L.bag, -1.02, 1.6, -hd + 0.1, 0.18, 0.3, 0.04, 0.5, '');
    for (const x of [-0.6, 0.6]) {
      g.set(1); g.blk(L.black, x, 2.2, 0.3, 0.015, 0.45, 0.015, 'yY');
      g.set(1); g.lathe(L.bulb, [[0, -0.06], [0.05, -0.03], [0.055, 0.02], [0.03, 0.08]], x, 2.12, 0.3, 8);
    }
    g.set(0.8); g.box(L.strip, -0.8, 2.4, hd - 0.2, 0.8, 2.44, hd - 0.14, 'Y');
    // gas bottle
    g.set(0.95); g.lathe(L.goods[i % 2 ? 3 : 2], [[0.16, 0], [0.16, 0.6], [0.06, 0.72], [0, 0.75]], hw + 0.3, 0, -0.2, 8);
  });
}
