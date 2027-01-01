// Open-fronted shops of the kind under the Chinatown Complex wing, each with its own stock and light.
import { M, S, scaleHex, type G } from '../../stretch/dress/geo';
import { card, deck, flank, inside, lantern, mark, outside, photo, print, relight, sheet, tile, tube, type Ctx } from './kit';

export type Trade = 'lanterns' | 'luggage' | 'perfume' | 'textile' | 'gifts' | 'tea' | 'toys' | 'fashion' | 'shut' | 'passage';

interface Kind { sign: number[]; stock: string; side?: string; lamp: number; gain: number; wall: number; room: number }
const KIND: Record<Trade, Kind> = {
  perfume: { sign: [0], stock: 'cosmetic', lamp: 0xffe8d0, gain: 1.0, wall: 0xd8d2c8, room: 16 },
  luggage: { sign: [1], stock: 'cases', lamp: 0xf0f2ff, gain: 0.95, wall: 0xb8b4ac, room: 17 },
  toys: { sign: [12], stock: 'toys', side: 'gift', lamp: 0xffe4c4, gain: 1.05, wall: 0xc8b8a0, room: 17 },
  fashion: { sign: [13], stock: 'clothes', side: 'garments', lamp: 0xffe8d0, gain: 1.05, wall: 0xd0c8bc, room: 19 },
  lanterns: { sign: [2, 14], stock: 'festive', lamp: 0xffc898, gain: 1.3, wall: 0x8a6a58, room: 18 },
  textile: { sign: [3], stock: 'garments', side: 'clothes', lamp: 0xffdcb4, gain: 1.0, wall: 0xc8b8a0, room: 19 },
  gifts: { sign: [4, 15], stock: 'gift', side: 'toys', lamp: 0xffe8cc, gain: 1.0, wall: 0xc8c0b0, room: 16 },
  tea: { sign: [5, 6, 7], stock: 'tea', side: 'k2', lamp: 0xffd4a4, gain: 1.15, wall: 0xb09a80, room: 18 },
  passage: { sign: [8, 10], stock: 'gift', lamp: 0xfff0dc, gain: 0.8, wall: 0xc0b8a8, room: 14 },
  shut: { sign: [9], stock: 'gift', lamp: 0xffe0c0, gain: 0, wall: 0x888888, room: 36 },
};

export function signboard(c: Ctx, t: Trade, i: number, x0: number, x1: number, y0: number, y1: number, z: number) {
  const g = c.g, s = KIND[t].sign, w = Math.min(x1 - x0, (y1 - y0) * 5), m = (x0 + x1) / 2, h = w / 5;
  g.m(M['steel-dark'], 0x3a3a3a).bx(m - w / 2 - 0.04, y0 - 0.04, z - 0.12, m + w / 2 + 0.04, y0 + h + 0.04, z, 32 | 4);
  print(c, `sign${s[i % s.length]}`, m - w / 2, y0, m + w / 2, y0 + h, z + 0.01, t === 'shut' ? 0 : c.look.sign * ([1, 3, 7, 13, 15].includes(s[i % s.length]) ? 0.6 : 1), 0xffffff, t === 'shut' ? S.atlas : S.screen);
}

const SILK = [0xc82a14, 0xd8341a, 0xb82010, 0xd88a20, 0xc82a14, 0xd85a18];
const CASES = [0x7c8088, 0x2c3446, 0x7a3036, 0x3e6a78, 0xb0909a, 0x2a2a2e, 0xa8a090];

export function suitcase(g: G, x: number, y: number, z: number, h: number, hex: number) {
  const w = h * 0.66, d = h * 0.36;
  g.m(M.paint, hex, 0, 0.35).box(x, y + 0.05, z, w, h, d, 8, 0.7);
  g.flat(scaleHex(hex, 0.7), 0.5).panel(x - w * 0.2, y + 0.1, x - w * 0.12, y + h, z + d / 2 + 0.005);
  g.panel(x + w * 0.12, y + 0.1, x + w * 0.2, y + h, z + d / 2 + 0.005);
  g.flat(0x1a1a1a).panel(x - w * 0.2, y + h + 0.05, x + w * 0.2, y + h + 0.12, z);
}

/** Wall of stock facing +z in the current frame, tiled from the atlas. */
function stock(c: Ctx, key: string, x0: number, x1: number, y0: number, y1: number, z: number) { tile(c, key, x0, x1, y0, y1, z, 0.2); }

/** Blade sign standing out from the wall. */
export function blade(c: Ctx, x: number, y: number, z: number, i: number, s = 1) {
  const g = c.g, w = 0.55 * s, h = 1.25 * s;
  g.m(M['steel-dark'], 0x3a3a3a).bx(x - 0.02, y + h + 0.04, z, x + 0.02, y + h + 0.08, z + w + 0.25, 0);
  g.in(g.f.at(x, y, z + 0.2 + w / 2, Math.PI / 2), () => {
    g.m(M['steel-dark'], 0x3a3a3a).bx(-w / 2 - 0.03, -0.03, -0.05, w / 2 + 0.03, h + 0.03, 0.05, 0);
    print(c, `blade${i % 5}`, -w / 2, 0, w / 2, h, 0.06, c.look.sign, 0xffffff, S.screen); c.p.back(-w / 2, 0, w / 2, h, -0.06);
  });
}

/** Freestanding poster board, as propped along the railings. */
export function poster(c: Ctx, x: number, y: number, z: number, i: number, yaw = 0, s = 1) {
  const g = c.g;
  g.in(g.f.at(x, y, z, yaw).tilt(0, 0, 0, -0.1), () => {
    g.m(M.aluminium, 0x8a8c8c).bx(-0.4 * s, 0, -0.05, 0.4 * s, 1.6 * s, 0, 8);
    print(c, `poster${i % 5}`, -0.37 * s, 0.06 * s, 0.37 * s, 1.56 * s, 0.01, 0.08);
  });
}

/** Rack of clothes on the walkway or in a shop mouth. */
function rack(c: Ctx, x0: number, x1: number, y: number, z: number) {
  const { g, r } = c;
  g.metal(0x9a9c9e).bx(x0, y + 1.6, z - 0.015, x1, y + 1.63, z + 0.015, 32 | 8);
  for (const x of [x0, x1]) g.panel(x - 0.015, y, x + 0.015, y + 1.6, z);
  let k = r.i(8);
  for (let x = x0 + 0.1, i = 0; x < x1 - 0.05; x += c.hi ? 0.14 : 0.22, i++) {
    if (i % 4 === 0) k = r.i(8);
    const l = 0.7 + (k % 3) * 0.15;
    g.in(g.f.at(x, y + 1.58, z, 1.1 + r.r(-0.3, 0.3)), () => g.img(c.img('garment', k), 0, S.atlas, 0xc8c0b8).quad2([-0.22, -l, 0], [0.22, -l, 0], [0.24, 0, 0], [-0.24, 0, 0]));
  }
}

function table(c: Ctx, x: number, y: number, z: number, w: number, cloth: number, key: string) {
  const g = c.g;
  g.m(S.cloth, cloth).box(x, y, z, w, 0.8, 0.7, 8, 0.6);
  g.m(M.timber, 0x5a3a24).box(x, y + 0.8, z - 0.12, w - 0.15, 0.4, 0.3, 8);
  photo(c, key, x - w / 2 + 0.08, y + 0.8, x + w / 2 - 0.08, y + 1.2, z + 0.04, 0.08, 2, 1, [0, 0.4, 1, 0.75]);
  // Goods laid out on the cloth.
  for (let q = 0; q < Math.floor(w / 0.3); q++) g.m(M.paint, c.r.pick([0xb03a2a, 0xd8a040, 0x3a6a8a, 0xd8d0c0, 0x5a8a6a, 0x8a4a6a]), 0, 0.5).box(x - w / 2 + 0.2 + q * 0.3, y + 0.8, z + 0.2, 0.22, c.r.r(0.06, 0.2), 0.2, 8 | 32);
}

/**
 * One shop in the current frame: opening x0..x1, floor y, height h, front at z, running `d` back.
 * `lite` drops the modelled stock for shops seen only from afar.
 */
export function shop(c: Ctx, t: Trade, i: number, x0: number, x1: number, y: number, h: number, z: number, d: number, lite = false) {
  const { g, r, look } = c, K = KIND[t], w = x1 - x0, m = (x0 + x1) / 2, b = z - d, top = y + h;
  const k = look.shop * K.gain * r.r(0.85, 1.15);
  if (t === 'shut') {
    inside(g, K.lamp, look.shop * 0.25);
    g.m(S.roller, 0x8e9090).panel(x0, y, x1, top, z - 0.2);
    g.m(M.paint, 0x7a7a76).bx(x0, top - 0.3, z - 0.2, x1, top, z, 32 | 4);
    g.quad([x0, y, z], [x0, y, z - 0.2], [x0, top, z - 0.2], [x0, top, z]); g.quad([x1, y, z - 0.2], [x1, y, z], [x1, top, z], [x1, top, z - 0.2]);
    outside(g);
    return;
  }
  if (c.lod > 0 || lite) {
    g.m(S.room, K.lamp, k * 0.9, K.room + 0.7).panel(x0, y, x1, top, z - 0.3);
    if (!c.lod) {
      inside(g, K.lamp, k * 0.4);
      g.m(M.plaster, K.wall).quad([x0, y, z], [x0, y, z - 0.3], [x0, top, z - 0.3], [x0, top, z]);
      g.quad([x1, y, z - 0.3], [x1, y, z], [x1, top, z], [x1, top, z - 0.3]); g.under(x0, z - 0.3, x1, z, top);
      g.m(M['steel-dark'], 0x3a3a3a).bx(m - 0.04, y, z - 0.3, m + 0.04, top, z - 0.22, 12 | 32);
      outside(g);
    }
    return;
  }

  inside(g, K.lamp, k);
  const from = mark(c);
  g.m(M.tile, 0x9a9286); deck(g, x0, b, x1, z, y + 0.01, false, 2, 3);
  g.m(M.plaster, 0xb8b2a8); deck(g, x0, b, x1, z, top, true, 2, 3);
  g.m(M.plaster, K.wall);
  flank(g, x0, y, top, b, z, 1, 3, 2); flank(g, x1, y, top, b, z, -1, 3, 2);
  sheet(g, x0, y, x1, top, b, 3, 2);
  const L = g.f.at(x0, 0, 0, Math.PI / 2), R = g.f.at(x1, 0, 0, -Math.PI / 2);
  // In L local x = -z; in R local x = z.
  const sides = (fn: (a: number, e: number, s: number) => void) => { g.in(L, () => fn(-z + 0.4, -b - 0.1, -1)); g.in(R, () => fn(b + 0.1, z - 0.4, 1)); };

  if (t === 'passage') {
    // A way through into the market hall, lined with stalls.
    sides((a, e, s) => {
      const n = 2, q = (e - a) / n;
      for (let j = 0; j < n; j++) {
        tile(c, ['toys', 'gift', 'festive', 'clothes', 'cases', 'tea'][(j + i + s + 6) % 6], a + j * q + 0.2, a + (j + 1) * q - 0.2, y + 0.1, y + 2.4, 0.04, 0.2);
        print(c, `sign${(i * 3 + j * 5 + s + 12) % 8}`, a + j * q + q / 2 - 1.05, y + 2.42, a + j * q + q / 2 + 1.05, y + 2.84, 0.05, look.sign * 0.8);
      }
    });
    if (d > 5) photo(c, 'rowGreen', x0 + 0.2, y, x1 - 0.2, top - 0.4, b + 0.04, 0.55, 2, 1, [0.1, 0, 1, 1]);
    else { const q = (x1 - x0) / 2; for (let j = 0; j < 2; j++) photo(c, `k${(i + j) % 3}`, x0 + j * q + 0.1, y + 0.5, x0 + (j + 1) * q - 0.1, y + 2.4, b + 0.04, 0.4, 2, 1); }
    g.m(M.concrete, 0x9a968e);
    for (let q = 1; q < 3; q++) g.bx(x0, top - 0.45, z - (d * q) / 3, x1, top, z - (d * q) / 3 + 0.35, 4 | 3);
  } else {
    sides((a, e) => {
      g.m(M.timber, 0x4a3424).bx(a, y, 0, e, y + 2.5, 0.25, 32 | 8 | 16);
      stock(c, K.side ?? K.stock, a, e, y + 0.15, y + 2.45, 0.26);
    });
    stock(c, K.stock, x0 + 0.1, x1 - 0.1, y + 0.1, y + 2.6, b + 0.06);
    if (t === 'textile' || t === 'fashion' || t === 'gifts' || t === 'toys') card(c, t === 'gifts' || t === 'toys' ? 'hang1' : 'hang0', x0 + 0.4, top - 0.95, x1 - 0.4, top - 0.28, z - 0.35, 0.1);
    // A cross beam partway in gives the room a second plane.
    g.m(M.plaster, scaleHex(K.wall, 0.8)).bx(x0, top - 0.4, z - d * 0.55, x1, top, z - d * 0.55 + 0.3, 4 | 3);
  }

  switch (t) {
    case 'lanterns': {
      for (let row = 0; row < 3; row++) for (let x = x0 + 0.35 + (row % 2) * 0.25; x < x1 - 0.3; x += c.hi ? 0.45 : 0.6) {
        lantern(g, x, top - 0.5 - row * 0.42 + r.r(-0.05, 0.05), z - 0.5 - row * 0.7, r.r(0.16, 0.21), r.pick(SILK), r.r(0.5, 1.3), r.p(0.25));
      }
      table(c, m + 0.6, y, z - 2.4, 1.8, 0x7a1c18, 'festive');
      break;
    }
    case 'luggage': {
      for (let q = 0; q < 2; q++) for (let x = x0 + 0.45 + q * 0.25; x < x1 - 0.4; x += 0.62) if (Math.abs(x - m) > 0.6 || q) suitcase(g, x, y, z - 0.5 - q * 0.8, r.r(0.6, 0.85), r.pick(CASES));
      break;
    }
    case 'perfume': {
      g.m(M.paint, 0xd8d2c8, 0, 0.4).box(m, y, z - 1.8, Math.min(2, w - 2), 0.95, 0.7, 8, 0.7);
      g.m(M.paint, 0x8e1f1c).panel(m - 0.9, y + 0.55, m + 0.9, y + 0.85, z - 1.44);
      print(c, 'cosmetic', m - 0.8, y + 0.95, m + 0.8, y + 1.35, z - 1.9, 0.05);
      break;
    }
    case 'fashion':
    case 'textile': {
      rack(c, x0 + 0.3, m - 0.2, y, z - 0.6);
      table(c, m + 1.0, y, z - 1.4, 1.4, 0x4a3a5a, 'garments');
      break;
    }
    case 'toys':
    case 'gifts': {
      for (const s of [-1, 1]) {
        const x = m + s * (w / 2 - 0.8);
        g.in(g.f.at(x, y, z - 0.6, s * 0.5), () => { g.metal(0xaaaaaa).box(0, 0, 0, 0.05, 0.5, 0.05); g.img(c.img('cards', 0), 0.05, S.atlas, 0xd0c8c0).box(0, 0.5, 0, 0.5, 1.3, 0.5, 8); });
      }
      table(c, m, y, z - 2.0, 1.8, t === 'toys' ? 0x2a4a7a : 0x6a2420, K.stock);
      break;
    }
    case 'tea': {
      table(c, m, y, z - 1.6, w - 2, 0x5a3420, 'tea');
      for (let q = 0; q < 3; q++) g.img(c.img('cardboard', 0)).box(x0 + 0.6 + (q % 2) * 0.55, y + (q >> 1) * 0.4, z - 0.5, 0.5, 0.4, 0.4);
      break;
    }
  }
  const bulbs = [];
  for (let q = z - 1.0; q > b + 0.5; q -= 1.8) {
    bulbs.push({ at: [m, top - 0.6, q] as [number, number, number], k: 1.25, r: 3.6 });
    tube(g, m, top - 0.05, q, Math.min(1.3, w - 1), K.lamp, 3);
  }
  // Rolled-up shutter box; some shops keep the shutter part way down.
  const drop = i % 4 === 3 ? 0.55 : 0.25;
  g.m(M.paint, 0x7e7e7a).bx(x0, top - 0.25, z - 0.25, x1, top, z, 4 | 32);
  if (drop > 0.3) g.m(S.roller, 0x8e9090).panel(x0, top - drop, x1, top - 0.25, z - 0.15);
  relight(c, from, bulbs, 0.38);
  outside(g);
}
