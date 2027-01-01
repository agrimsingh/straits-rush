// Main entrance in the west front: an open stone portal, red-carpeted steps up to a brass revolving door,
// dark marble piers and a band of backlit amber onyx.
import type { Surface, Vec3 } from '../../_kit/kit';
import { BASE, PORTAL, hash } from './layout';
import { Bk, F, Hz, b, box, cbox, poly, rod, turn, with_ } from './model';
import { CLEAR_IN, K } from './palette';
import { palm, sheet } from './rooms';

const G0 = 0.05, UP = G0 + PORTAL.rise, CEIL = 5.9, HEAD = UP + 2.95, HALF = 5.2;

/** Curved strip around a vertical axis, facing out (or in). Angles run from +x toward +z. */
function arc(s: Surface, x: number, z: number, r: number, y0: number, y1: number, a0: number, a1: number, n: number, inward = false) {
  for (let i = 0; i < n; i++) {
    const p = a0 + ((a1 - a0) * i) / n, q = a0 + ((a1 - a0) * (i + 1)) / n, m = (p + q) / 2, k = inward ? -1 : 1;
    const P = (a: number, y: number): Vec3 => [x + Math.cos(a) * r, y, z + Math.sin(a) * r];
    poly(s, [P(p, y0), P(q, y0), P(q, y1), P(p, y1)], [Math.cos(m) * k, 0, Math.sin(m) * k]);
  }
}

function revolving(x: number, z: number) {
  const r = 1.6, top = UP + 2.45;
  // Bronze drum canopy with brass bands.
  b.cylinder(K.drum, x, top, z, r + 0.08, HEAD + 0.1 - top, 24);
  b.cylinder(K.soffitIn, x, top, z, r + 0.08, 0.01, 16, { top: false, bottom: true });
  for (const y of [top + 0.06, HEAD]) arc(K.gilt, x, z, r + 0.09, y, y + 0.04, 0, Math.PI, 12);
  // Curved side screens.
  for (const c of [0, Math.PI]) {
    const a0 = c - 0.85, a1 = c + 0.85;
    arc(CLEAR_IN, x, z, r, UP, top, a0, a1, 6);
    for (const [y, h] of [[UP, 0.12], [top - 0.08, 0.08]]) { arc(K.gilt, x, z, r + 0.01, y, y + h, a0, a1, 6); arc(K.gilt, x, z, r - 0.02, y, y + h, a0, a1, 6, true); }
    for (const a of [a0, a1]) cbox(K.gilt, x + Math.cos(a) * r, UP, z + Math.sin(a) * r, 0.08, 2.45, 0.08, 'flrk');
  }
  // Four wings on a central post.
  b.cylinder(K.gilt, x, UP, z, 0.07, 2.45, 8, { top: false });
  for (let i = 0; i < 4; i++) turn(x, z, 0.5 + (i * Math.PI) / 2, () => {
    const w = r - 0.06;
    F(CLEAR_IN, 0.08, w, UP, top, 0);
    cbox(K.gilt, w, UP, 0, 0.06, 2.45, 0.06, 'flrk');
    for (const y of [UP, top - 0.08]) cbox(K.gilt, w / 2, y, 0, w, 0.08, 0.05, 'ftbk');
    cbox(K.gilt, w * 0.55, UP + 1.0, 0, w * 0.8, 0.04, 0.14, 'ftbk');
  });
}

/** Carpet runner: a tread and, where `drop` is set, the riser below its front edge. */
function runner(x: number, w: number, y: number, z0: number, z1: number, drop = 0) {
  Hz(K.carpet, x - w, x + w, z0, z1, y + 0.012);
  if (drop) { F(K.carpet, x - w, x + w, y - drop, y + 0.012, z1 + 0.03); Hz(K.carpet, x - w, x + w, z1, z1 + 0.03, y + 0.012); }
  for (const k of [-1, 1]) {
    const e = x + k * (w - 0.14);
    Hz(K.gilt, e - 0.025, e + 0.025, z0, z1, y + 0.018);
    if (drop) F(K.gilt, e - 0.025, e + 0.025, y - drop, y + 0.012, z1 + 0.036);
  }
}

function stanchion(x: number, y: number, z: number) {
  b.lathe(K.gilt, [[0.17, 0], [0.15, 0.04], [0.03, 0.08], [0.025, 0.92], [0.05, 0.96], [0, 1.01]], x, y, z, 8);
}

/** Smooth stone surround of the portal, with plaques and palms in gilt urns. */
function surround(cx: number) {
  const z = BASE.out, h = PORTAL.half, t = PORTAL.top, o = h + 0.85;
  for (const k of [-1, 1]) {
    const X = (a: number, c: number): [number, number] => (k < 0 ? [cx - c, cx - a] : [cx + a, cx + c]);
    box(K.baseTrim, ...X(h, o), G0, t, 0, z + 0.08, 'flr');
    box(K.baseTrim, ...X(h, h + 0.22), G0, t, z + 0.08, z + 0.16, 'flr');
    box(K.baseTrim, ...X(h, o + 0.08), G0, 0.8, z + 0.08, z + 0.24, 'flrt');
    box(K.baseTrim, ...X(h, o + 0.04), 0.8, 1.1, z + 0.08, z + 0.2, 'flrt');
    box(K.baseTrim, ...X(o - 0.22, o - 0.06), t - 1.0, t + 0.3, z + 0.08, z + 0.2);
    // Brass plaque.
    const p = cx + k * (h + 0.5);
    box(K.iron, p - 0.27, p + 0.27, 1.5, 2.04, z + 0.08, z + 0.1, 'flrtb');
    box(K.plaque, p - 0.24, p + 0.24, 1.53, 2.01, z + 0.1, z + 0.12, 'flrtb');
    // Palm in a gilt urn outside the side passage.
    const u = cx + k * (PORTAL.side + PORTAL.sideHalf + 1.0), uz = 0.95;
    b.lathe(K.plaque, [[0.28, 0], [0.46, 0.18], [0.54, 0.45], [0.52, 0.7], [0.42, 0.92], [0.45, 0.98], [0, 0.94]], u, 0, uz, 16);
    for (let i = 0; i < 5; i++) b.strut(K.leaf, [u + Math.cos(i * 1.3) * 0.1, 0.9, uz + Math.sin(i * 1.3) * 0.1], [u + Math.cos(i * 1.7) * 0.15, 2.3 + i * 0.12, uz + Math.sin(i * 1.7) * 0.12], 0.025, 3);
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4 + k, len = 1.1 + 0.5 * hash(i + k * 5), y = 1.9 + 0.9 * hash(i * 3 + k);
      const dx = Math.cos(a), dz = Math.sin(a) * (Math.sin(a) < 0 ? 0.45 : 1);
      const at = (v: number): Vec3 => [u + dx * len * v, y + len * (1.0 * v - 1.05 * v * v), uz + dz * len * v];
      // Leaflets hanging either side of the rib.
      for (let j = 1; j < 9; j++) {
        const v = j / 9, p = at(v), q = at(v + 0.1), l = 0.42 * Math.sin(Math.PI * (0.15 + v * 0.8));
        for (const s of [-1, 1]) {
          const tip: Vec3 = [p[0] + dx * l * 0.6 - dz * s * l, p[1] - l * 0.55, p[2] + dz * l * 0.6 + dx * s * l];
          poly(K.leaf, [p, q, tip], [0, 1, 0]); poly(K.leaf, [p, q, tip], [0, -1, 0]);
        }
      }
    }
  }
  box(K.baseTrim, cx - o, cx + o, t, t + 0.55, 0, z + 0.08, 'flr');
  box(K.baseTrim, cx - h - 0.22, cx + h + 0.22, t, t + 0.22, z + 0.08, z + 0.16, 'flrtb');
  box(K.baseTrim, cx - o - 0.15, cx + o + 0.15, t + 0.55, t + 0.8, 0, z + 0.36);
  box(K.baseTrim, cx - o - 0.3, cx + o + 0.3, t + 0.8, t + 1.0, 0, z + 0.46);
}

/** `zg` is the back of the reveals in the front wall. */
export function vestibule(cx: number, zg: number) {
  surround(cx);
  const x0 = cx - HALF, x1 = cx + HALF, W = 2 * HALF, zs = PORTAL.steps, zd = PORTAL.door, zh = PORTAL.hall;
  const n = 6, go = 0.36, up = PORTAL.rise / n, zl = zs - n * go;
  const light = (x: number, y: number, z: number) => {
    const onyx = 1.1 * Math.exp(-Math.abs(z - zd) / 3.2) * (0.6 + 0.4 * Math.min(1, y / 5));
    const down = 0.5 * Math.exp(-(((x - cx) / 4) ** 2) - (((z + 2.5) / 2.5) ** 2));
    return 0.18 + 0.7 * onyx + 0.5 * down;
  };
  const day = (_x: number, _y: number, z: number) => Math.max(0.1, 0.9 - (zg - z) / 7);
  // Carpet runs out through the portal.
  with_({ glow: 0.6, ao: 1 }, () => runner(cx, 1.6, G0, zg, 0.5));
  with_({ glow: light, ao: day }, () => {
    // Shell.
    sheet(K.marble, [x0, G0, zg], [W, 0, 0], [0, 0, zs - zg], [0, 1, 0], 5, 2);
    sheet(K.marble, [x0, UP, zl], [W, 0, 0], [0, 0, zh - zl], [0, 1, 0], 5, 4);
    sheet(K.soffitIn, [x0, CEIL, zg], [W, 0, 0], [0, 0, zh - zg], [0, -1, 0], 5, 6);
    sheet(K.hallWall, [x0, G0, zg], [0, 0, zh - zg], [0, CEIL - G0, 0], [1, 0, 0], 6, 3);
    sheet(K.hallWall, [x1, G0, zg], [0, 0, zh - zg], [0, CEIL - G0, 0], [-1, 0, 0], 6, 3);
    sheet(K.hallWall, [x0, UP, zh], [W, 0, 0], [0, CEIL - UP, 0], [0, 0, 1], 5, 3);
    Bk(K.limestone, x0, x1, G0, CEIL, zg - 0.02);
    // Lower ceiling over the approach, stepping up before the onyx.
    box(K.soffitIn, x0, x1, PORTAL.top + 0.1, CEIL, zs - 1.2, zg, 'kb');
    for (const k of [-1, 1]) box(K.soffitIn, Math.min(cx + k * 4.2, cx + k * HALF), Math.max(cx + k * 4.2, cx + k * HALF), CEIL - 0.25, CEIL, zd, zs - 1.2, 'lrb');

    // Steps.
    runner(cx, 1.6, G0, zs, zg);
    for (let i = 0; i < n; i++) {
      const z = zs - i * go, y = G0 + (i + 1) * up;
      F(K.marble, x0, x1, y - up, y, z);
      Hz(K.marble, x0, x1, z - go, z, y);
      runner(cx, 2.4, y, z - go, z, up);
    }
    runner(cx, 2.4, UP, zl - 0.5, zl);
    // Brass handrails either side.
    for (const k of [-1, 1]) {
      const x = cx + k * 2.75, a: Vec3 = [x, G0 + 0.95, zs + 0.2], c: Vec3 = [x, UP + 0.95, zl];
      b.tube(K.gilt, [[x, G0 + 0.95, zs + 0.5], a, c, [x, UP + 0.95, zl - 0.4]], 0.035, { radial: 5 });
      for (const d of [0.3, 0.6]) b.strut(K.iron, [x, a[1] - d, a[2]], [x, c[1] - d, c[2]], 0.015, 3);
      for (const [p, y] of [[a, G0], [c, UP]] as const) rod(K.iron, x, y, p[1], p[2], 0.05);
    }
    stanchion(cx, UP, zl - 0.7);
    stanchion(cx - 2.2, G0, zg - 0.6); stanchion(cx + 2.2, G0, zg - 0.6);

    // Dark marble piers with sconces.
    for (const k of [-1, 1]) {
      const p = cx + k * 2.05;
      cbox(K.nero, p, UP, zd, 0.75, CEIL - UP, 0.8, 'flrk');
      cbox(K.gilt, p, UP + 1.7, zd + 0.42, 0.26, 0.6, 0.04, 'flrtb');
      cbox(K.shadeIn, p, UP + 1.76, zd + 0.47, 0.18, 0.48, 0.08, 'flr');
      cbox(K.nero, cx + k * (HALF - 0.25), UP, zd, 0.5, CEIL - UP, 0.7, 'flr');
      // Glazed side door.
      const a = cx + k * 2.425, c = cx + k * (HALF - 0.5), l = Math.min(a, c), r = Math.max(a, c), m = (l + r) / 2;
      F(CLEAR_IN, l, r, UP, HEAD, zd);
      for (const e of [l + 0.04, m, r - 0.04]) cbox(K.gilt, e, UP, zd, 0.07, HEAD - UP, 0.08, 'flr');
      cbox(K.gilt, m, UP, zd, r - l, 0.12, 0.07, 'ft');
      for (const e of [-0.12, 0.12]) cbox(K.gilt, m + e, UP + 0.9, zd + 0.08, 0.03, 0.8, 0.03, 'flr');
      palm(cx + k * 4.4, UP, zd + 0.9, 1.2, 7 + k);
    }
    revolving(cx, zd);
    // Onyx band in a bronze grid.
    F(K.onyx, x0, x1, HEAD, CEIL, zd);
    for (const y of [HEAD, HEAD + 0.35, CEIL - 0.4]) box(K.bronzeIn, x0, x1, y, y + 0.08, zd, zd + 0.06, 'ftb');
    for (const e of [-3.9, -3.1, -1.25, 1.25, 3.1, 3.9]) box(K.bronzeIn, cx + e - 0.04, cx + e + 0.04, HEAD, CEIL, zd, zd + 0.06, 'flr');

    // Glimpse of the hall beyond: columns and a bronze-framed portal.
    for (const k of [-1, 1]) b.lathe(K.limestone, [[0.5, 0], [0.46, CEIL - UP]], cx + k * 3.3, UP, zh + 2.2, 12);
    for (let i = 0; i < 4; i++) {
      const w = 1.9 - i * 0.25, t = UP + 4.6 - i * 0.25, s = i % 2 ? K.gilt : K.nero;
      F(s, cx - w, cx + w, UP, t, zh + 0.05 + i * 0.05);
    }
    F(K.hallGlow, cx - 0.95, cx + 0.95, UP, UP + 3.65, zh + 0.26);
    F(K.nero, cx - 0.5, cx + 0.5, UP, UP + 2.6, zh + 0.3);
    Hz(K.nero, cx - 3, cx + 3, zh, zh + 3.5, UP + 0.01);
  });
  with_({ glow: 0.9 }, () => { for (const x of [-2.4, 0, 2.4]) { Hz(K.inLamp, cx + x - 0.1, cx + x + 0.1, -2.2, -2.0, PORTAL.top + 0.09, false); Hz(K.inLamp, cx + x - 0.1, cx + x + 0.1, zd + 1.9, zd + 2.1, CEIL - 0.01, false); } });
}
