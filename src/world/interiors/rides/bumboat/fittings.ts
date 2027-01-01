/** Small fittings seen aboard the real boats, added to the ridden boat only. */
import { cabinHalf, type Cabin } from './cabin';
import { bbox, bend, frame, Geo, hash, MAT, puff, surf, sweep, torus } from './geo';
import { panel, plate, round, turned, type Kit } from './jetty';
import type { Signs } from './signs';

const wood = surf(0x6a3c24, 0.42, MAT.wood), wood2 = surf(0x4a2a1a, 0.5, MAT.wood), wood3 = surf(0x84502e, 0.35, MAT.wood), black = surf(0x1e1e1f, 0.5, MAT.gloss), steel = surf(0xa8aaab, 0.35, MAT.steel, 0.8);
const mat = surf(0x2e2c2a, 0.9, MAT.rubber), tassel = surf(0xa3201c, 0.85, MAT.fabric), gold = surf(0xb08a3a, 0.35, MAT.gloss, 0.7), card = surf(0xcfccc4, 0.6, 1), iron = surf(0x3a3a3c, 0.45, MAT.steel, 0.6);

/** Louvred transom in a moulded frame, +Z facing the cabin. */
function louvre(b: Geo, x0: number, x1: number, y0: number, y1: number) {
  b.use(wood2); frame(b, x0 + 0.02, y0, x1 - 0.02, y1, 0.03, -0.03, 0.035, '');
  b.use(wood3); b.box(x0 - 0.01, y0 - 0.045, 0.03, x1 + 0.01, y0 - 0.025, 0.05, 'z');
  b.use(wood);
  const n = Math.round((y1 - y0) / 0.04);
  for (let i = 0; i < n; i++) { b.push((x0 + x1) / 2, y0 + (i + 0.5) * ((y1 - y0) / n), 0, 0, 0.6); b.box(-(x1 - x0) / 2 + 0.02, -0.024, -0.007, (x1 - x0) / 2 - 0.02, 0.024, 0.007); b.pop(); }
}
function hanging(b: Geo, x: number, y: number, z: number) {
  b.use(tassel); b.tube([x, y, z], [x, y - 0.07, z], 0.004, 3);
  b.push(x, y - 0.1, z, 0.6, 0, 0.785); bbox(b, -0.025, -0.025, -0.01, 0.025, 0.025, 0.01, 0.006); b.pop();
  b.lathe(x, y - 0.28, z, [[0, 0.01], [0.022, 0], [0.018, 0.06], [0.01, 0.15], [0, 0.155]], 8, true);
  b.use(gold); b.cyl(x, y - 0.145, z, 0.014, 0.018, 8);
}
function bag(b: Geo, x: number, y: number, z: number, c: number, r: number) {
  b.push(x, y, z, r);
  b.use(surf(c, 0.9, MAT.fabric)); puff(b, 0, 0, 0, 0.32, 0.36, 0.2, 0.55, 12, 0.2);
  b.tint(c, 0.75); puff(b, 0, 0.03, 0.1, 0.22, 0.16, 0.09, 0.6, 10);
  for (const s of [-1, 1]) puff(b, s * 0.16, 0.04, 0, 0.05, 0.13, 0.12, 0.7, 8);
  b.use(black); sweep(b, bend([[-0.04, 0.34, 0], [-0.03, 0.39, 0], [0.03, 0.39, 0], [0.04, 0.34, 0]], 0.02, 2), 0.008, 4);
  sweep(b, [[-0.1, 0.15, 0.14], [0, 0.17, 0.148], [0.1, 0.15, 0.14]], 0.005, 3);
  for (const s of [-1, 1]) sweep(b, bend([[s * 0.07, 0.3, -0.08], [s * 0.09, 0.18, -0.14], [s * 0.11, 0.04, -0.09]], 0.05, 2), 0.016, 4);
  b.pop();
}
function bottle(b: Geo, x: number, y: number, z: number) {
  b.use(surf(0x9fb4bc, 0.15, MAT.gloss)); b.lathe(x, y, z, [[0, 0], [0.032, 0], [0.032, 0.05], [0.029, 0.06], [0.032, 0.07], [0.032, 0.15], [0.014, 0.19]], 10);
  b.use(surf(0x2c5aa0, 0.4)); b.cyl(x, y + 0.06, z, 0.0335, 0.05, 10); b.cyl(x, y + 0.19, z, 0.015, 0.02, 8);
}
/** Wall clock in a turned case. */
function clock(k: Kit, x: number, y: number, z: number, r: number) {
  const b = k.b;
  b.use(wood3); b.push(x, y, z, 0, Math.PI / 2); b.lathe(0, 0, 0, [[r * 1.1, 0], [r * 1.1, 0.03], [r, 0.045], [r * 0.95, 0.035]], 20); b.pop();
  round(k, 'clock', x, y, z + 0.036, r * 0.97, 0.5);
  b.use(gold); torus(b, [x, y, z + 0.04], r * 0.98, 0.007, 'z', 20, 4);
}
/** Cabinet door: stiles and rails around recessed louvres. */
function door(b: Geo, x0: number, y0: number, x1: number, y1: number, z: number) {
  b.use(surf(0x1e120c, 0.9, 1)); b.box(x0, y0, z, x1, y1, z + 0.004, 'z');
  b.use(wood3); frame(b, x0 + 0.045, y0 + 0.045, x1 - 0.045, y1 - 0.045, 0.045, z, z + 0.028);
  b.use(wood);
  for (let y = y0 + 0.065; y < y1 - 0.05; y += 0.04) { b.push(0, y, z + 0.014, 0, 0.7); b.box(x0 + 0.045, -0.005, -0.02, x1 - 0.045, 0.005, 0.02, 'zxX'); b.pop(); }
}
/** Rubber runner with raised ribs and a bound edge. */
function runner(b: Geo, z0: number, z1: number) {
  b.use(mat); b.box(-0.3, 0.4, z0, 0.3, 0.408, z1, 'y');
  b.use(surf(0x4a4642, 0.8, MAT.rubber)); for (const s of [-1, 1]) b.box(s * 0.3 - 0.015, 0.4, z0, s * 0.3 + 0.015, 0.414, z1, 'y');
  b.near(() => { b.use(surf(0x3a3734, 0.85, MAT.rubber)); for (let z = z0 + 0.05; z < z1 - 0.03; z += 0.12) b.box(-0.26, 0.408, z, 0.26, 0.414, z + 0.05, 'yxX'); });
}

/** Benches of the traffic cabin given over to belongings: x and row. */
export const BAGS = [[1.3, 0, 0x3d4a5c], [1.3, 1, 0x6b5a48], [-1.3, 4, 0x33363a]] as const;

export function buildFittings(s: Signs, c: Cabin, keepClear: { x: number; z: number }[]) {
  const k: Kit = { b: new Geo(), t: new Geo(), s }, b = k.b, bay = (c.z1 - c.z0) / c.bays, T = c.kind === 'traffic';
  const z0 = c.z0;
  const rows = T ? [1, 2, 3, 4, 5, 6].map((i) => z0 + (i + 0.55) * bay) : [-2.75, -1.65, -0.55, 0.55, 1.65, 2.75];
  if (T) {
    // Front transoms either side of the door, carrying the notices photographed aboard.
    turned(k, 0, 0, z0 + 0.01, 0, () => {
      const w = cabinHalf(c, z0) - 0.03;
      louvre(b, -w, -0.49, 1.98, 2.18); louvre(b, 0.39, w, 1.98, 2.18);
      plate(k, 'exit', -0.72, 2.08, 0.02, 0.3, 0.11, 0.03, surf(0x1d3a2a, 0.5, MAT.gloss), 1.2, 0.012);
      clock(k, 0.9, 2.1, 0.03, 0.095);
      plate(k, 'smoke', 0.9, 1.92, 0.03, 0.4, 0.1, 0.012, card);
      b.use(wood2); bbox(b, -0.41, 2.1, -0.03, 0.31, 2.18, 0.05, 0.01);
      // Mouldings on the door jambs and a sill under the windscreen.
      b.use(wood3); for (const x of [-0.45, 0.35]) b.box(x - 0.015, 0.9, 0.04, x + 0.015, 2.15, 0.055, 'z');
      for (const [a, e] of [[-w, -0.49], [0.39, w]]) bbox(b, a, 1.29, 0.02, e, 1.33, 0.08, 0.008);
    });
    // Commentary screen over the port cabinet.
    turned(k, -0.95, 1.5, z0 + 0.5, 0.15, () => {
      b.use(black); bbox(b, -0.27, -0.16, -0.03, 0.27, 0.16, 0.01, 0.01); frame(b, -0.25, -0.14, 0.25, 0.14, 0.02, 0.01, 0.022);
      panel(k, 'screen', 0, 0, 0.013, 0.5, 0.28, 1.6, 0.3);
    }, 0.1);
    b.use(black); b.tube([-0.95, 1.15, z0 + 0.3], [-0.95, 1.45, z0 + 0.46], 0.015, 6); b.cyl(-0.95, 1.18, z0 + 0.3, 0.06, 0.015, 10);
    // Cabinet: overhanging top, radio fascia, framed louvred doors.
    const cz = z0 + 0.415;
    b.use(wood3); bbox(b, -1.33, 1.14, z0 + 0.05, -0.57, 1.18, cz + 0.05, 0.01);
    b.use(wood); bbox(b, -1.3, 0.9, cz - 0.01, -0.6, 1.14, cz + 0.03, 0.006);
    b.use(wood2); b.dim(0.6, () => b.box(-1.29, 0.4, cz - 0.01, -0.61, 0.5, cz + 0.005, 'z'));
    door(b, -1.27, 0.51, -0.96, 0.89, cz); door(b, -0.94, 0.51, -0.63, 0.89, cz);
    b.use(steel); for (const x of [-0.985, -0.915]) sweep(b, bend([[x, 0.74, cz + 0.028], [x, 0.74, cz + 0.055], [x, 0.83, cz + 0.055], [x, 0.83, cz + 0.028]], 0.01, 2), 0.006, 5);
    plate(k, 'radio', -0.95, 1.02, cz + 0.03, 0.22, 0.095, 0.015, black, 0.4, 0.012);
    b.use(steel); for (const x of [-1.031, -0.869]) { b.push(x, 1.02, cz + 0.045, 0, Math.PI / 2); b.cyl(0, 0, 0, 0.016, 0.018, 10); b.pop(); }
    bottle(b, -0.68, 1.18, z0 + 0.3);
    b.push(-1.14, 1.18, z0 + 0.24, 0.3); b.use(surf(0x8a6a48, 0.9, MAT.fabric)); puff(b, 0, 0, 0, 0.28, 0.16, 0.18, 0.6, 10);
    b.use(black); sweep(b, bend([[-0.06, 0.14, 0], [-0.04, 0.2, 0], [0.04, 0.2, 0], [0.06, 0.14, 0]], 0.03, 2), 0.008, 4); b.pop();
    // Helm console panelling and throttle.
    b.use(wood3); frame(b, 0.62, 0.5, 1.23, 1.05, 0.05, z0 + 0.4, z0 + 0.425);
    b.push(0.55, 0, z0 + 0.22, -Math.PI / 2); frame(b, -0.1, 0.52, 0.1, 1.18, 0.04, 0, 0.02); b.pop();
    b.use(steel); b.box(0.6, 1.3, z0 + 0.3, 0.66, 1.36, z0 + 0.4); b.tube([0.63, 1.36, z0 + 0.35], [0.63, 1.5, z0 + 0.4], 0.008, 5);
    b.use(black); b.ball(0.63, 1.51, z0 + 0.4, 0.025, 1, 8);
    // Slatted back for the helm seat, carried on a widened bench.
    b.use(wood2); bbox(b, 0.62, 0.84, z0 + 0.64, 1.24, 0.905, z0 + 1.12, 0.01);
    for (const x of [0.7, 1.16]) { bbox(b, x - 0.02, 0.4, z0 + 1.07, x + 0.02, 1.36, z0 + 1.1, 0.006); b.box(x - 0.02, 0.4, z0 + 0.7, x + 0.02, 0.84, z0 + 0.74); }
    b.box(0.7, 0.55, z0 + 1.075, 1.16, 0.59, z0 + 1.095);
    b.use(wood3); for (let i = 0; i < 3; i++) bbox(b, 0.64, 1.0 + i * 0.12, z0 + 1.1, 1.22, 1.08 + i * 0.12, z0 + 1.13, 0.008);
    b.use(iron); for (const x of [0.7, 1.16]) for (let i = 0; i < 3; i++) b.box(x - 0.008, 1.032 + i * 0.12, z0 + 1.13, x + 0.008, 1.048 + i * 0.12, z0 + 1.136, 'z');
    // Grab rail beside the steps.
    b.use(steel); sweep(b, bend([[-0.45, 1.22, z0 + 0.05], [-0.45, 1.22, z0 + 0.13], [-0.45, 1.73, z0 + 0.13], [-0.45, 1.73, z0 + 0.05]], 0.03), 0.014, 8);
    // Non-slip treads with brass nosings, and an extinguisher.
    for (const [y, z] of [[0.7036, 0.25], [0.552, 0.5]]) {
      b.use(mat); for (let i = 0; i < 4; i++) b.box(-0.4, y, z0 + z - 0.2 + i * 0.045, 0.3, y + 0.008, z0 + z - 0.17 + i * 0.045, 'y');
      b.use(steel); b.box(-0.45, y - 0.02, z0 + z - 0.02, 0.35, y + 0.006, z0 + z + 0.006, 'y');
    }
    b.use(surf(0xa51c16, 0.3, MAT.gloss)); b.lathe(0.45, 0.6, z0 + 0.14, [[0, 0], [0.06, 0], [0.06, 0.34], [0.05, 0.38], [0.03, 0.4], [0, 0.41]], 12, true);
    b.use(card); b.cyl(0.45, 0.72, z0 + 0.14, 0.062, 0.12, 12);
    b.use(black); b.box(0.435, 1.0, z0 + 0.12, 0.465, 1.06, z0 + 0.16); b.beam([0.45, 1.06, z0 + 0.13], [0.45, 1.09, z0 + 0.24], 0.02, 0.012);
    sweep(b, bend([[0.45, 1.03, z0 + 0.13], [0.45, 1.02, z0 + 0.23], [0.45, 0.75, z0 + 0.22]], 0.05), 0.01, 5);
    runner(b, z0 + 0.6, c.z1 - 0.35);

    // Ceiling battens between the beams, with deeper beam soffits.
    b.near(() => {
      for (let i = 0; i < c.bays; i++) {
        const za = z0 + i * bay, w = cabinHalf(c, za) - 0.05;
        b.use(wood2); b.dim(0.6, () => b.floor(-w, za, w, za + bay, 2.296, 9, true));
        for (let x = -w; x < w - 0.1; x += 0.16) {
          if (i % 2 === 0 && Math.abs(x + 0.07) < 0.17) continue;
          b.use(surf(0xa88a6c, 0.6, MAT.wood)).tint(0xa88a6c, 0.85 + 0.25 * hash(x * 9 + i));
          b.box(x + 0.006, 2.285, za + 0.03, x + 0.154, 2.3, za + bay - 0.03, 'YzZxX'); b.dim(0.35, () => b.box(x + 0.006, 2.285, za + 0.03, x + 0.154, 2.3, za + bay - 0.03, 'yYzZ'));
        }
      }
    });
    b.use(wood2); for (let i = 1; i < c.bays; i++) { const z = z0 + i * bay, w = cabinHalf(c, z) - 0.03; b.box(-w, 2.2, z - 0.04, w, 2.3, z + 0.04, 'YxX'); }
    b.use(wood3); for (const x of [-0.6, 0.6]) b.box(x - 0.03, 2.25, z0 + 0.04, x + 0.03, 2.3, c.z1 - 0.04, 'Y');

    for (const sd of [-1, 1]) for (let i = 1; i < c.bays; i++) {
      const za = z0 + i * bay, zb = za + bay, xa = cabinHalf(c, za), xb = cabinHalf(c, zb), z = (za + zb) / 2, x = sd * (cabinHalf(c, z) - 0.035);
      // Projecting sill and knee braces under each beam.
      b.use(wood3); b.beam([sd * (xa - 0.05), 1.2, za], [sd * (xb - 0.05), 1.2, zb], 0.1, 0.035);
      b.use(wood2); b.beam([sd * (xa - 0.04), 1.15, za], [sd * (xb - 0.04), 1.15, zb], 0.04, 0.05);
      b.beam([sd * (xa - 0.03), 1.98, za], [sd * (xa - 0.25), 2.22, za], 0.04, 0.04, [0, 0, 1]);
      b.near(() => {
        // Lining boards below the sill.
        for (let j = 0; i > 1 && j < 4; j++) {
          const y = 0.48 + j * 0.15;
          b.use(wood).tint(0x6a3c24, 0.8 + 0.4 * hash(i * 7 + j + sd));
          b.box(sd > 0 ? 1.655 : -1.675, y, za + 0.005, sd > 0 ? 1.675 : -1.655, y + 0.135, zb - 0.005, sd > 0 ? 'X' : 'x');
        }
      });
      turned(k, x, 0, z, -sd * Math.PI / 2, () => {
        if (i % 2 === 0) louvre(b, -bay / 2 + 0.05, bay / 2 - 0.05, 2.08, 2.2);
        if (i % 2 === 1) plate(k, 'tag', -bay / 2 + 0.1, 2.13, 0, 0.06, 0.15, 0.008, card, 0.4);
        if (i === 2 && sd < 0) plate(k, 'attn', 0.1, 2.13, 0.03, 0.26, 0.17, 0.01, card);
        if (i === 2 && sd > 0) plate(k, 'food', -0.1, 2.13, 0.03, 0.13, 0.18, 0.01, card);
      });
    }
    // Iron straps and bolts on the bench backs, as on the real boats.
    b.near(() => {
      for (const z of rows) for (const sd of [-1, 1]) for (const x of [0.6, 1.4]) {
        b.use(iron); b.beam([sd * x, 0.82, z + 0.215], [sd * x, 1.29, z + 0.27], 0.035, 0.012, [0, 0, 1]);
        b.use(steel); for (let j = 0; j < 3; j++) b.box(sd * x - 0.008, 1.002 + j * 0.12, z + 0.235 + j * 0.015, sd * x + 0.008, 1.018 + j * 0.12, z + 0.245 + j * 0.015, 'z');
      }
    });
    for (let i = 1; i < c.bays; i += 2) for (const sd of [-1, 1]) hanging(b, sd * 0.95, 2.2, z0 + i * bay);
    // Rear notices facing the afterdeck.
    turned(k, 0, 0, c.z1 + 0.045, 0, () => { plate(k, 'attn', 0.95, 1.22, 0.005, 0.3, 0.2, 0.01, card); plate(k, 'food', -1.25, 1.12, 0, 0.24, 0.33, 0.01, card); louvre(b, -1.66, -0.87, 2.0, 2.15); louvre(b, 0.17, 1.66, 2.0, 2.15); });
  } else {
    turned(k, 0, 0, z0 + 0.06, 0, () => {
      plate(k, 'exit', -0.6, 2.52, 0, 0.34, 0.13, 0.03, surf(0x1d3a2a, 0.5, MAT.gloss), 1.2, 0.012); clock(k, 1.1, 2.53, 0, 0.1); plate(k, 'smoke', 0.2, 2.52, 0, 0.44, 0.11, 0.012, card);
    });
    for (let i = 1; i < c.bays; i += 2) for (const sd of [-1, 1]) hanging(b, sd * 0.95, 2.55, z0 + i * bay);
    runner(b, z0 + 0.6, c.z1 - 0.6);
  }
  // Belongings on a few benches away from the rider.
  BAGS.forEach(([x, r, col], i) => {
    const z = rows[r];
    if (keepClear.some((p) => Math.hypot(p.x - x, p.z - z) < 1.2)) return;
    bag(b, x, 0.85, z - 0.02, col, 2.6 + i);
    if (i === 0) bottle(b, x - 0.3, 0.85, z - 0.05);
  });
  const bake = (g: Geo) => {
    let i = 0;
    return g.build((p, n, o) => {
      const inside = p.z > c.z0 - 0.02 && p.z < c.z1 + 0.02, ax = Math.abs(p.x);
      o[0] = inside ? 0.45 + 0.25 * Math.min(1, Math.max(0, (ax - 0.8) / 0.9)) : 0.9;
      o[1] = g.occ[i++ * 2] * (p.y < 0.9 ? 0.6 + 0.4 * Math.max(0, (p.y - 0.4) / 0.5) : 1) * (n.y < -0.5 ? 0.8 : 1) * (inside && p.y > 2.27 ? 0.95 : 1);
      o[2] = inside ? 0.6 + 0.5 * Math.min(1, p.y / 2.3) : 0.4;
    });
  };
  return { body: bake(b), text: bake(k.t) };
}
