// Columns, spindle ends, cable stays and the lattice-supported boarding deck.
import type { MeshBuilder, Vec3 } from '../_kit/kit';
import { BOARD_Y, COLUMN_R, COLUMN_Z, DECK_HALF, DECK_IN, LEVELS, DECK_OUT, deckSpan, STAYS, stayAnchor, stayHead } from './layout';
import { M } from './palette';
import { bench } from './facade';
import { blk, cube, hoop, rect, rod } from './shapes';
import { HUB_Y, RIM_R } from './wheel';

/** The six cables of one stay, fanning out toward the anchor. */
function stayCables(sx: number, sz: number, count: number): [Vec3, Vec3][] {
  const h = stayHead(sx, sz), f = stayAnchor(sx, sz);
  const dx = f[0] - h[0], dz = f[2] - h[2], l = Math.hypot(dx, dz);
  const ux = dx / l, uz = dz / l;
  const off = (p: Vec3, k: number, spread: number): Vec3 => {
    const a = (k / Math.max(1, count - 1) - 0.5) * spread * (count > 1 ? 1 : 0), o = count > 3 ? ((k % 2) - 0.5) * spread * 0.3 : 0;
    return [p[0] - uz * a + ux * o, p[1] + a * 0.5, p[2] + ux * a + uz * o];
  };
  const end: Vec3 = [f[0], f[1] + 1.8, f[2]];
  return Array.from({ length: count }, (_, k) => [off(h, k, 1.6), off(end, k, 3.6)]);
}

export function addStays(c: { add(a: Vec3, b: Vec3, width: number, moving: boolean, color: number, gain?: number): void }) {
  for (const [sx, sz] of STAYS) for (const [a, b] of stayCables(sx, sz, 6)) c.add(a, b, 0.12, false, 0x38383a, 1.4);
}

/** Lattice tower of four chords with zigzag bracing. */
function tower(b: MeshBuilder, x: number, z: number, y0: number, y1: number, w: number) {
  const q = b.lod === 0 ? 6 : 3;
  const P = (k: number, f: number): Vec3 => {
    const s = (w / 2) * (1.35 - 0.35 * f);
    return [x + (k === 0 || k === 3 ? -s : s), y0 + (y1 - y0) * f, z + (k < 2 ? -s : s)];
  };
  for (let k = 0; k < 4; k++) rod(b, M.deckBar, P(k, 0), P(k, 1), 0.2, q);
  const bays = b.lod === 0 ? 3 : 2;
  for (let j = 0; j < bays; j++) for (let k = 0; k < 4; k++) {
    const f0 = j / bays, f1 = (j + 1) / bays, m = (k + 1) % 4;
    rod(b, M.deckBar, P(k, f1), P(m, f1), 0.12, q === 6 ? 5 : 3);
    if (b.lod === 0 || k % 2 === 0) rod(b, M.deckBar, j % 2 ? P(m, f0) : P(k, f0), j % 2 ? P(k, f1) : P(m, f1), 0.12, q === 6 ? 4 : 3);
  }
}

export function buildSupports(b: MeshBuilder) {
  const lod = b.lod;
  for (const s of [-1, 1]) {
    const z = s * COLUMN_Z;
    const seg = b.pick(32, 12, 6);
    b.shade({ ao: (_x, y) => Math.min(1, 0.55 + Math.max(0, y) / 40) }, () =>
      b.lathe(M.column, lod === 0 ? [[COLUMN_R + 0.5, -3], [COLUMN_R + 0.5, 1.2], [COLUMN_R, 2.2], [COLUMN_R, 12], [COLUMN_R, 25], [COLUMN_R, HUB_Y - 3]] : [[COLUMN_R * (lod === 2 ? 1.15 : 1), -3], [COLUMN_R * (lod === 2 ? 1.15 : 1), HUB_Y - 3]], 0, 0, z, seg, { crease: true }));
    // Bearing housing on the column head.
    b.block(M.steel, 0, HUB_Y - 3.2, z + s * 0.2, 3.3, 5.2, 4.4, { bottom: true, bevel: 0.5 });
    rod(b, M.steel, [0, HUB_Y, s * 9.8], [0, HUB_Y, s * 11.5], 1.9, b.pick(20, 10, 6), 2.1, lod < 2);
    if (lod < 2) {
      b.block(M.galv, 0, HUB_Y - 4.4, z + s * 0.4, 5.4, 0.25, 5.6, { bottom: true });
      b.block(M.steel, 0, HUB_Y + 2.3, z, 2, 0.8, 2.4, { bevel: 0.2 });
    }
    if (lod === 0) {
      const rail = (k: number, h = 0): Vec3 => [[-2.6, 2.6, 2.6, -2.6][k % 4], HUB_Y - 3.2 + h, z + s * (k % 4 < 2 ? -2.3 : 3.1)];
      for (let k = 0; k < 4; k++) {
        rod(b, M.rail, rail(k), rail(k + 1), 0.04, 4); rod(b, M.rail, rail(k, -0.5), rail(k + 1, -0.5), 0.03, 4);
        rod(b, M.rail, rail(k, -1), rail(k), 0.04, 4);
        rod(b, M.steel, [0, HUB_Y - 7, z], rail(k, -1.2), 0.12, 5);
      }
      // Flange collars and an access ladder.
      for (let y = 7; y < 85; y += 12) b.lathe(M.column, [[COLUMN_R, y], [COLUMN_R + 0.05, y + 0.03], [COLUMN_R + 0.05, y + 0.15], [COLUMN_R, y + 0.18]], 0, 0, z, 24, { crease: true });
      for (const x of [-0.25, 0.25]) rod(b, M.galv, [x, 2, z + s * (COLUMN_R + 0.25)], [x, HUB_Y - 4.4, z + s * (COLUMN_R + 0.25)], 0.03, 3);
      for (let y = 2.5; y < HUB_Y - 5; y += 0.6) cube(b, M.galv, -0.25, y, z + s * (COLUMN_R + 0.23), 0.25, y + 0.04, z + s * (COLUMN_R + 0.27), 'lr');
      for (let k = 0; k < 12; k++) b.at(0, 0, z, (k / 12) * Math.PI * 2, () => cube(b, M.steel, -0.05, 1.2, COLUMN_R - 0.05, 0.05, 2.6, COLUMN_R + 0.4, 'bk'));
      // Bearing stiffeners.
      for (const e of [-1, 1]) for (const k of [-1.2, 0, 1.2]) cube(b, M.steel, e * 1.6, HUB_Y - 2.6, z + k - 0.06, e * 1.85, HUB_Y + 1.4, z + k + 0.06, '');
    }
  }

  for (const [sx, sz] of STAYS) {
    const [x, y, z] = stayAnchor(sx, sz);
    const h = stayHead(sx, sz), yaw = Math.atan2(h[0] - x, h[2] - z);
    if (lod === 2) continue;
    b.at(x, 0, z, yaw, () => {
      b.block(M.concrete, 0, y - 4, 0, 4.6, 5.2, 3.4, { bevel: 0.3 });
      b.block(M.steel, 0, y + 1.1, 0, 4.2, 1.3, 1.8, { bevel: 0.15 });
      if (lod === 0) for (let k = -1.8; k <= 1.9; k += 0.72) cube(b, M.galv, k - 0.06, y + 1.2, -1.1, k + 0.06, y + 2.7, 1.1);
    });
    if (lod === 0) for (const [a, e] of stayCables(sx, sz, 6)) {
      const k = (f: number): Vec3 => [a[0] + (e[0] - a[0]) * f, a[1] + (e[1] - a[1]) * f, a[2] + (e[2] - a[2]) * f];
      rod(b, M.galv, k(0.955), k(1.005), 0.13, 6, 0.17);
      rod(b, M.galv, k(0), k(0.025), 0.16, 6, 0.11);
    }
  }
  buildDeck(b);
}

/** Height on the wheel's lower arc at x for radius r. */
const arc = (x: number, r: number) => HUB_Y - Math.sqrt(r * r - x * x);

function buildDeck(b: MeshBuilder) {
  const lod = b.lod;
  const under = BOARD_Y - 1;
  for (const s of [-1, 1]) {
    const [x0, x1] = deckSpan(s), zi = s * DECK_IN, zo = s * DECK_OUT, za = Math.min(zi, zo), zb = Math.max(zi, zo);
    if (lod === 2) b.box(M.deckSteel, [x0, under, za], [x1, BOARD_Y, zb], { top: M.grating, bottom: false });
    else {
      // The south-west end is cut back to follow the courtyard wall.
      const ring: [number, number][] = [[x0, zi], [x1, zi], [x1, zo], [s > 0 ? -29 : x0, zo]];
      b.extrude(M.deckSteel, ring, under, BOARD_Y, { top: M.grating, bottom: true });
    }
    // Drive girder following the rim.
    const dA = 0.48, g0 = s * 3.6, g1 = s * 4.6;
    hoop(b, M.deckSteel, RIM_R, rect(-0.6, 1.2, Math.min(g0, g1), Math.max(g0, g1)), b.pick(24, 12, 6), { a0: -Math.PI / 2 - dA, a1: -Math.PI / 2 + dA, cy: HUB_Y });
    if (lod === 2) continue;
    for (const e of [-1, 1]) { b.save().translate(0, HUB_Y, 0).rotateZ(-Math.PI / 2 + e * dA); b.box(M.deckBar, [RIM_R - 0.65, -0.15, Math.min(g0, g1)], [RIM_R + 1.25, 0.15, Math.max(g0, g1)], { bottom: true }); b.restore(); }
    const q = lod === 0 ? 6 : 3;
    // Truss under the outer edge.
    const low = under - 2.6, tz = s * (DECK_OUT - 0.6), nb = lod === 0 ? 12 : 8, tx0 = s > 0 ? -24 : -14, tx1 = 32;
    rod(b, M.deckBar, [tx0, low, tz], [tx1, low, tz], 0.22, q);
    for (let i = 0; i < nb; i++) {
      const a = tx0 + ((tx1 - tx0) * i) / nb, c = tx0 + ((tx1 - tx0) * (i + 1)) / nb;
      rod(b, M.deckBar, [a, low, tz], [(a + c) / 2, under, tz], 0.15, 4);
      rod(b, M.deckBar, [(a + c) / 2, under, tz], [c, low, tz], 0.15, 4);
    }
    // Posts on the inboard edge of the deck carry the drive girder and leave the platform clear.
    for (let x = -28; x <= 28; x += lod === 0 ? 7 : 14) {
      if (Math.abs(x) < 10) continue;
      const yt = arc(x, RIM_R + 1), pz = s * 4.15;
      rod(b, M.deckBar, [x, under, pz], [x, yt, pz], 0.25, q);
      const xb = x - Math.sign(x) * 4;
      rod(b, M.deckBar, [xb, BOARD_Y, pz], [x, yt, pz], 0.14, 4);
    }
    for (const x of s > 0 ? [-18, -8, 10, 24] : [-12, 10, 24]) {
      tower(b, x, s * 7.4, -0.5, low + 0.2, 2.6);
      b.box(M.deckBar, [x - 0.4, low, za], [x + 0.4, under, zb], { bottom: true });
    }
    access(b, s);
    // Canopy over the waiting area.
    b.block(M.deckSteel, 0, BOARD_Y + 3.6, s * 8.4, DECK_HALF * 1.6, 0.3, 3.6, { bottom: M.deckSteel, bevel: 0.1 });
    if (lod === 0) {
      // Inner screen beyond the boarding zone and an outer balustrade.
      for (const e of [-1, 1]) {
        const ra = e * 10, rb = e * 26;
        railing(b, [Math.min(ra, rb), s * 4.5], [Math.max(ra, rb), s * 4.5], BOARD_Y);
      }
      for (const [ra, rb] of s > 0 ? [[-26, 12], [15, x1 - 4]] : [[x0 + 8, 20], [23, x1 - 4]]) railing(b, [ra, zo], [rb, zo], BOARD_Y);
      // Tactile edge strip at the boarding zone.
      b.cap(M.edgeDark, [[-10, s * 4.2], [10, s * 4.2], [10, s * 4.6], [-10, s * 4.6]], BOARD_Y + 0.01);
      // Drive units gripping the rim.
      for (const x of [-12, -4, 4, 12]) {
        b.block(M.dark, x, arc(x, RIM_R) - 0.8, s * 4.75, 2.4, 1.6, 0.9, { bottom: true, bevel: 0.12 });
        for (const k of [-0.6, 0.6]) rod(b, M.dark, [x + k, arc(x + k, RIM_R), s * 3.7], [x + k, arc(x + k, RIM_R), s * 3.3], 0.45, 10, 0.45, true);
      }
      b.shade({ glow: 0.5 }, () => { for (let x = -DECK_HALF; x <= DECK_HALF; x += 5) b.cylinder(M.lampCool, x, under - 0.06, s * 7.2, 0.25, 0.06, 6, { top: false, bottom: true }); });
      for (let x = -15; x <= 15; x += 5) b.cap(M.lamp, [[x - 1, s * 8.3], [x + 1, s * 8.3], [x + 1, s * 8.5], [x - 1, s * 8.5]], BOARD_Y + 3.58, true);
      for (let x = -15; x <= 15; x += 7.5) {
        rod(b, M.deckBar, [x, BOARD_Y, s * 9.8], [x, BOARD_Y + 3.6, s * 9.8], 0.12, 8);
        rod(b, M.deckBar, [x, BOARD_Y + 2.6, s * 9.8], [x, BOARD_Y + 3.6, s * 7.6], 0.07, 5);
        cube(b, M.deckBar, x - 0.08, BOARD_Y + 3.35, s * 6.7, x + 0.08, BOARD_Y + 3.6, s * 10.1, 't');
      }
      // Panel joints, a blue band on the fascia and cross beams underneath.
      for (const zz of [za - 0.03, zb + 0.03]) cube(b, M.stripe, s > 0 && zz > 5 ? -29 : x0, under + 0.3, zz - 0.03, x1, under + 0.55, zz + 0.03, '');
      for (let x = -26; x <= 34; x += 3) cube(b, M.deckBar, x - 0.1, under - 0.35, za + 0.1, x + 0.1, under, zb - 0.1, 't');
      for (let x = -30; x <= 30; x += 3) {
        b.save().translate(0, HUB_Y, 0).rotateZ(-Math.PI / 2 + Math.asin(x / RIM_R));
        cube(b, M.deckBar, RIM_R - 0.65, -0.05, s * 4.6, RIM_R + 1.25, 0.05, s * 4.72, '');
        b.restore();
      }
      // Queue posts and benches in the waiting area.
      for (let x = -9; x <= 9; x += 1.5) { rod(b, M.rail, [x, BOARD_Y, s * 6.2], [x, BOARD_Y + 1, s * 6.2], 0.03, 5, 0.03, true); }
      for (const [a, c] of [[-9, -1.5], [1.5, 9]]) rod(b, M.rail, [a, BOARD_Y + 0.95, s * 6.2], [c, BOARD_Y + 0.95, s * 6.2], 0.025, 4);
      for (const x of [-11.25, -3.75, 3.75]) b.at(x, BOARD_Y, s * 9.6, s > 0 ? Math.PI : 0, () => bench(b, 2.4));
      blk(b, M.deckBar, 11, BOARD_Y, s * 8.6, 1.2, 1.1, 0.7);
      b.shade({ glow: 0.3 }, () => blk(b, M.lampCool, 11, BOARD_Y + 1.1, s * 8.6, 0.6, 0.4, 0.05, ''));
    }
  }
  if (lod < 2) for (const x of [-14, -6, 8, 22]) rod(b, M.deckBar, [x, under - 2.6, -DECK_IN], [x, under - 2.6, DECK_IN], 0.25, 5);
}

function railing(b: MeshBuilder, a: readonly [number, number], c: readonly [number, number], y: number) {
  const l = Math.hypot(c[0] - a[0], c[1] - a[1]), n = Math.max(1, Math.round(l / 2.5));
  for (const h of [0.55, 1.1]) rod(b, M.rail, [a[0], y + h, a[1]], [c[0], y + h, c[1]], 0.035, 4);
  for (let i = 0; i <= n; i++) {
    const x = a[0] + ((c[0] - a[0]) * i) / n, z = a[1] + ((c[1] - a[1]) * i) / n;
    rod(b, M.rail, [x, y, z], [x, y + 1.1, z], 0.035, 3);
  }
}

/** Straight steel stair rising from a to c (both at tread level). */
function stair(b: MeshBuilder, a: Vec3, c: Vec3, w: number) {
  const dx = c[0] - a[0], dz = c[2] - a[2], l = Math.hypot(dx, dz), rise = c[1] - a[1];
  const P = (k: number, o: number, h = 0): Vec3 => [a[0] + dx * k - (dz / l) * o, a[1] + rise * k + h, a[2] + dz * k + (dx / l) * o];
  for (const o of [-w / 2, w / 2]) {
    b.beam(M.deckBar, P(0, o, -0.15), P(1, o, -0.15), 0.15, 0.5, true);
    if (b.lod === 0) {
      rod(b, M.rail, P(0, o, 1.1), P(1, o, 1.1), 0.04, 4);
      for (let k = 0; k <= 4; k++) rod(b, M.rail, P(k / 4, o), P(k / 4, o, 1.1), 0.035, 3);
    }
  }
  if (b.lod > 0) { b.beam(M.grating, P(0, 0, -0.1), P(1, 0, -0.1), w, 0.2); return; }
  const n = Math.round(Math.abs(rise) / 0.18), yaw = -Math.atan2(dz, dx);
  for (let i = 0; i < n; i++) { const p = P((i + 0.5) / n, 0); b.block(M.grating, p[0], p[1] - 0.06, p[2], l / n, 0.08, w, { rotY: yaw, bottom: true }); }
}

/** Stairs from the platforms to the roof garden. */
function access(b: MeshBuilder, s: number) {
  const land = (x0: number, x1: number, z0: number, z1: number, y: number) => {
    const za = Math.min(s * z0, s * z1), zb = Math.max(s * z0, s * z1);
    b.box(M.deckSteel, [x0, y - 0.6, za], [x1, y, zb], { top: M.grating, bottom: true });
  };
  if (s > 0) {
    // Bridge toward the south wing with a stair up to the roof garden.
    land(12, 15, DECK_OUT, 13.5, BOARD_Y);
    stair(b, [13.5, BOARD_Y, 13.5], [15, LEVELS[2] + 0.05, 24], 3);
    land(13.5, 16.5, 24, 37, LEVELS[2] + 0.05);
    for (const x of [13.8, 16.2]) rod(b, M.deckBar, [x, 0, 24.5], [x, LEVELS[2] - 0.5, 24.5], 0.25, b.lod ? 4 : 8);
    if (b.lod === 0) for (const x of [13.5, 16.5]) railing(b, [x, 24], [x, 35], LEVELS[2] + 0.05);
  } else {
    land(20, 23, DECK_OUT, 13, BOARD_Y);
    stair(b, [21.5, BOARD_Y, 13], [21.5, LEVELS[2] + 0.05, 21], 3);
    land(20, 23, 21, 25, LEVELS[2] + 0.05);
  }
}
