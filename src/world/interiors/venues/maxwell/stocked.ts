/** Fittings built from the baked photographs: kitchens, shelving, chillers, dishes and loose stock. */
import type { Rect } from '../../kit/atlas';
import type { Batch, Surf, V3 } from '../../kit/batch';
import { fareOf, RADIUS, vessel } from './fare';
import { hash, Rng, type Stall } from './layout';
import { bed, body, clad, drape, drinksRow, lathed, pic, pouch, ps, relief, serving, sub, wrap } from './photo';
import { SoftBatch } from './soft';

const steel: Surf = { c: 0xaeb0b2, r: 0.3, m: 0.92, p: 6 };
const dull: Surf = { c: 0x8c8c8a, r: 0.45, m: 0.8, p: 6 };
const dark: Surf = { c: 0x34322f, r: 0.6, m: 0.2 };
const inner: Surf = { c: 0xc0c4c8, r: 0.4, e: 0.25, p: 0 };
const memo = new Map<number, Surf>();
const col = (c: number): Surf => { let s = memo.get(c); if (!s) memo.set(c, (s = { c, r: 0.45, p: 24 })); return s; };
const lo = (b: Batch) => b instanceof SoftBatch && b.coarse > 0;

const skin = (b: Batch, tint = 0xffffff, rough = 0.6) => b.use(ps(rough, 0.75, tint));
export const rims = (red: boolean, h: number) => sub(pic(red ? 'rimsRed' : 'rims').r, 0, 0, 1, Math.min(1, h / 0.3));
/** Box wearing one skin on every side. */
function block(b: Batch, n: string, x: number, y: number, z: number, w: number, h: number, d: number, tint = 0xffffff) {
  const r = pic(n).r;
  clad(skin(b, tint), r, x, y, z, w, h, d, sub(r, 0.2, 0.3, 0.8, 0.7));
}
/** Loop handle rising from y. */
function arc(b: Batch, c: number, x: number, y: number, z: number, rx: number, ry: number, rad = 0.008, n = 5) {
  if (lo(b)) return;
  b.use(col(c));
  const p = (i: number): V3 => { const a = (i / n) * Math.PI; return [x + Math.cos(a) * rx, y + Math.sin(a) * ry, z]; };
  for (let i = 0; i < n; i++) b.tube(p(i), p(i + 1), rad, 3);
}
function squeeze(b: Batch, x: number, y: number, z: number, c: number, h = 0.2) {
  b.use(col(c)).lathe(x, y, z, [[0.03, 0], [0.03, h * 0.72], [0.012, h * 0.8], [0.004, h]], 7);
}
function jar(b: Batch, x: number, y: number, z: number, r = 0.045, h = 0.13, tint = 0xffffff) {
  lathed(skin(b, tint), pic('jar').r, x, y, z, [[r, 0], [r, h * 0.82]], 8);
  b.use(col(0x2a2624)).lathe(x, y + h * 0.82, z, [[r * 1.04, 0], [r * 1.04, h * 0.18], [0, h * 0.18]], 8);
}
function sauceBottle(b: Batch, x: number, y: number, z: number, c: number, h = 0.26) {
  b.use(col(c)).lathe(x, y, z, [[0.036, 0], [0.036, h * 0.62], [0.015, h * 0.82], [0.015, h], [0, h]], 7);
}

/** Share of a bird's height taken by its legs, and where the legs sit across its body. */
const BIRD: Record<string, [number, number]> = { hen: [0.24, 0.3], soyHen: [0.27, 0.33], duck: [0.22, 0.43] };

/** One object standing on y, about h tall. Gaps between its parts stay open. */
export function item(b: Batch, n: string, x: number, y: number, z: number, h: number, ry = 0, tint = 0xffffff) {
  b.push(x, y, z, ry);
  switch (n) {
    case 'hen': case 'soyHen': case 'duck': {
      // Body, legs and tail are separate pieces, so the gaps between them stay open.
      const [share, off] = BIRD[n], y0 = h * share, hb = h - y0, w = hb * pic(n).a!, leg = n + 'Leg', tail = n + 'Tail';
      b.use(ps(0.5, 0.8, tint));
      body(b, n, 0, y0, 0, hb, 0.8, 10, 1, 1);
      const th = Math.min(y0, (w * 0.42) / pic(tail).a!) + 0.015;
      body(b, tail, 0, y0 + 0.015 - th, -0.01, th, 0.6, 6);
      body(b, leg, -w * off, 0, 0.01, y0 + 0.02, 0.9, 6);
      b.at(w * off, 0, 0.01, Math.PI, () => body(b, leg, 0, 0, 0, y0 + 0.02, 0.9, 6));
      break;
    }
    case 'charSiew': body(b.use(ps(0.5, 0.8)), n, 0, 0, 0, h, 0.7, 8, 0.7, 1); break;
    case 'belly': {
      // Crackling on the face, layered meat on the edges.
      const w = h * 0.4;
      b.use(col(0x9a7458)).cube(0, 0, 0, w, h, 0.035);
      b.use(ps(0.5, 0.8, 0xc8c0b8)).quad([-w / 2, 0, 0.019], [w / 2, 0, 0.019], [w / 2, h, 0.019], [-w / 2, h, 0.019], pic(n).r);
      break;
    }
    case 'sack': body(skin(b, tint, 0.85), n, 0, 0, 0, h, 0.55, 10, 0.6, 1); break;
    case 'pack': body(skin(b, tint, 0.85), n, 0, 0, 0, h, 0.6, 10, 0.6, 1); arc(b, 0x1c2436, 0, h - 0.01, -0.04, 0.04, 0.04, 0.01, 3); break;
    case 'tote':
      pouch(skin(b, tint, 0.85), pic(n).r, 0, 0, 0, 0.16, 0.28, 0.07, 0.25, x, 4);
      for (const s of [-1, 1]) arc(b, tint === 0xffffff ? 0xb8a888 : 0x5a5048, 0, 0.25, s * 0.03, 0.07, 0.14, 0.009);
      break;
    case 'trolley':
      block(b, n, 0, 0.1, 0, 0.34, 0.54, 0.24, tint);
      b.use(dark);
      for (const s of [-1, 1]) b.tube([s * 0.1, 0.08, -0.13], [s * 0.1, 0.92, -0.13], 0.01, 4);
      b.tube([-0.1, 0.92, -0.13], [0.1, 0.92, -0.13], 0.014, 4);
      for (const s of [-1, 1]) b.push(s * 0.15, 0.06, -0.1, 0, 0, Math.PI / 2).cyl(0, -0.015, 0, 0.06, 0.03, 8).pop();
      break;
    case 'carriers': case 'carriersRed': {
      // A bunch of bags: soft bodies hanging apart, each on its own loop.
      const c = n === 'carriers' ? 0xc8c8c4 : 0xc06078, m = lo(b) ? 1 : 2, hb = h * 0.72;
      for (let i = 0; i < m; i++) {
        const o = m === 1 ? 0 : i * 2 - 1;
        b.at(o * h * 0.1, i * 0.015, o * 0.03, o * 0.4, () => {
          pouch(skin(b, 0xe0e0e0, 0.5), pic(n).r, 0, 0, 0, h * 0.24, hb, h * 0.1, 0.9, i + x);
          arc(b, c, 0, hb - 0.02, 0, h * 0.09, h - hb + 0.02, 0.01, 4);
        });
      }
      break;
    }
    case 'bag': case 'bagRed': {
      // A filled carrier bag tied at the neck.
      const red = n === 'bagRed', hb = h * 0.8;
      pouch(skin(b, 0xe8e8e8, 0.5), pic(red ? 'carriersRed' : 'carriers').r, 0, 0, 0, h * 0.42, hb, h * 0.34, 1.0, z);
      for (const s of [-1, 1]) b.at(s * h * 0.06, 0, 0, s * 0.5, () => arc(b, red ? 0xc06078 : 0xc8c8c4, 0, hb - 0.02, 0, h * 0.08, h - hb + 0.02, 0.012, 4));
      break;
    }
    case 'tubs': {
      const m = Math.max(1, Math.round(h / 0.25));
      for (let i = 0; i < m; i++) {
        const o = (hash(x + i * 3.3) - 0.5) * 0.03;
        block(b, 'tub', o, i * 0.25, 0, 0.46, 0.225, 0.34, tint);
        b.use(col(0xcfd0cc)).cube(o, i * 0.25 + 0.225, 0, 0.49, 0.025, 0.37, 'y');
      }
      break;
    }
    case 'wheelie':
      block(b, n, 0, 0, 0, 0.4, h - 0.05, 0.38, tint);
      b.use(col(0x6e7074)).cube(0, h - 0.05, 0, 0.44, 0.05, 0.42, 'y');
      break;
    case 'trayStack':
      clad(skin(b, tint), sub(pic(n).r, 0, 0, 1, Math.min(1, h / 0.6)), 0, 0, 0, 0.44, h, 0.34);
      b.use(col(0x1c6a50)).floor(-0.22, -0.17, 0.22, 0.17, h - 0.01, 1);
      break;
    case 'bucket':
      wrap(skin(b, tint), pic(n).r, 0, 0, 0, h * 0.32, h * 0.4, h * 0.92, 12);
      b.use(col(0x2a5aa8)).lathe(0, h * 0.92, 0, [[h * 0.42, 0], [h * 0.42, h * 0.08], [0, h * 0.08]], 12);
      break;
    case 'boxes': block(b, n, 0, 0, 0, 0.2, h, 0.16, tint); break;
    case 'cooker': {
      const r = h * 0.55;
      wrap(skin(b), pic(n).r, 0, 0, 0, r * 0.92, r, h * 0.7, 14);
      b.use(steel).lathe(0, h * 0.7, 0, [[r * 1.03, 0], [r * 0.7, h * 0.14], [0, h * 0.2]], 14, true);
      b.use(dark).cyl(0, h * 0.88, 0, 0.025, h * 0.1, 6);
      for (const s of [-1, 1]) b.cube(s * (r + 0.02), h * 0.5, 0, 0.05, 0.025, 0.08);
      break;
    }
    case 'sauces': {
      clad(skin(b, tint), pic('basket').r, 0, 0, 0, 0.26, 0.1, 0.16);
      b.use(dark).floor(-0.13, -0.08, 0.13, 0.08, 0.06, 1);
      [0xb01c14, 0xd8a820, 0xd8d4c8, 0x5a2a14].forEach((c, i) => squeeze(b, -0.09 + i * 0.06, 0.02, (i % 2) * 0.03 - 0.015, c, h - 0.02));
      break;
    }
    case 'jars':
      squeeze(b, -0.1, 0, 0, 0xb01c14, h); squeeze(b, -0.03, 0, 0.02, 0xc87018, h * 0.85);
      jar(b, 0.06, 0, 0);
      break;
    case 'caddy': {
      block(b, n, 0, 0, 0, 0.15, 0.11, 0.09, tint);
      if (lo(b)) break;
      b.use(col(0xc8a878));
      for (let i = 0; i < 6; i++) b.tube([-0.05 + (i % 3) * 0.015, 0.1, i < 3 ? -0.015 : 0.015], [-0.065 + (i % 3) * 0.03, h, i < 3 ? -0.03 : 0.03], 0.005, 3);
      b.use(col(0xdcdcd6));
      for (let i = 0; i < 3; i++) { const sx = 0.03 + i * 0.012; b.tube([0.04, 0.1, 0], [sx, h - 0.05, (i - 1) * 0.02], 0.005, 3).ball(sx, h - 0.035, (i - 1) * 0.02, 0.014, 1.4, 5); }
      break;
    }
    case 'oranges':
      clad(skin(b), pic('basketY').r, 0, 0, 0, 0.32, 0.1, 0.24);
      b.use(col(0xd87a14));
      for (let i = 0; i < 7; i++) b.ball(-0.11 + (i % 4) * 0.073 + (i > 3 ? 0.036 : 0), i > 3 ? 0.16 : 0.11, i > 3 ? 0 : i % 2 ? 0.05 : -0.05, 0.04, 1, 7);
      break;
  }
  b.pop();
}
export function cups(b: Batch, x: number, y: number, z: number, h = 0.3) {
  lathed(skin(b), pic('cups').r, x, y, z, [[0.035, 0], [0.045, h], [0, h]], 10);
}
export function steamer(b: Batch, x: number, y: number, z: number, h = 0.3) {
  lathed(skin(b), pic('steamer').r, x, y, z, [[0.14, 0], [0.14, h], [0.1, h + 0.02], [0, h + 0.03]], 14);
}

/** One piece of shelf stock standing on y. Returns the width it takes. */
function goods(b: Batch, r: Rng, x: number, y: number, z: number, d: number, room: number) {
  const q = r.next(), dd = Math.min(d, 0.26), H = (h: number) => Math.min(room, h);
  if (q < 0.14) { const w = r.range(0.24, 0.34); block(b, 'carton', x + w / 2, y, z, w, H(r.range(0.18, 0.3)), dd); return w; }
  if (q < 0.34) { const w = 0.28, k = Math.floor(r.next() * 4); block(b, k === 3 ? 'basket' : k ? 'crateY' : 'crateG', x + w / 2, y, z, w, H(0.2), dd, k === 2 ? 0xe08070 : 0xffffff); return w; }
  if (q < 0.46) { const m = r.next() < 0.5 || room < 0.3 ? 1 : 2; for (let i = 0; i < m; i++) block(b, 'tub', x + 0.14, y + i * 0.15, z, 0.28, 0.14, dd); return 0.28; }
  if (q < 0.56) { block(b, 'boxes', x + 0.09, y, z, 0.18, H(0.26), 0.15); return 0.18; }
  if (q < 0.74) {
    const red = r.next() < 0.25, h = H(r.range(0.16, 0.3)), t = red ? 0xffffff : r.pick([0xffffff, 0x9cc8b0, 0xe8c070, 0x90a8d0, 0xe0a080]);
    for (const o of [0.09, 0.28]) lathed(skin(b, t), rims(red, h), x + o, y, z, [[0.07, 0], [0.09, h], [0, h - 0.01]], 8);
    return 0.37;
  }
  if (q < 0.88) { for (let i = 0; i < 3; i++) jar(b, x + 0.05 + i * 0.1, y, z, 0.045, 0.15, [0xffffff, 0xe0b080, 0xa0a080][i]); return 0.3; }
  const c = r.pick([0x3a1c0c, 0xa82a18, 0xc8a030, 0x5a6a2a]);
  for (let i = 0; i < 3; i++) sauceBottle(b, x + 0.04 + i * 0.085, y, z, c, H(0.26));
  return 0.26;
}
/** Fill a shelf running along x in the current frame. */
function stocked(b: Batch, r: Rng, x0: number, x1: number, y: number, z: number, d: number, room: number) {
  let x = x0 + 0.02;
  while (x < x1 - 0.36) x += goods(b, r, x, y, z, d, room) + r.range(0.02, 0.06);
  if (x < x1 - 0.2) block(b, 'boxes', x + 0.09, y, z, 0.18, Math.min(room, 0.24), 0.15);
  else if (x < x1 - 0.1) jar(b, x + 0.05, y, z, 0.045, 0.15);
}
/** Open steel rack in the current frame, its back on z = 0, with modelled shelves and goods. */
export function rack(b: Batch, seed: number, w: number, levels: number[], d = 0.36) {
  const r = new Rng(seed * 131 + 7), top = levels[levels.length - 1];
  b.use(dull);
  for (const y of levels) b.cube(0, y - 0.025, d / 2, w, 0.025, d);
  b.use(steel);
  for (const s of [-1, 1]) for (const z of [0.02, d - 0.02]) b.box(s * (w / 2) - 0.02, 0, z - 0.02, s * (w / 2) + 0.02, top, z + 0.02, 'yY');
  levels.forEach((y, i) => stocked(b, r, -w / 2, w / 2, y, d / 2, d - 0.06, (levels[i + 1] ?? y + 0.4) - y - 0.08));
}
/** Wall shelves on brackets, back on z = 0. */
export function wallShelves(b: Batch, seed: number, w: number, levels: number[], d = 0.32) {
  const r = new Rng(seed * 71 + 3);
  levels.forEach((y, i) => {
    b.use(steel).cube(0, y - 0.03, d / 2, w, 0.03, d);
    for (const s of [-0.35, 0.35]) b.cube(s * w, y - 0.2, 0.02, 0.03, 0.18, 0.04);
    stocked(b, r, -w / 2, w / 2, y, d / 2, d - 0.04, (levels[i + 1] ?? y + 0.4) - y - 0.08);
  });
}
/** Rail of hanging utensils, cloths and bags on a wall at z = 0. */
export function rail(b: Batch, seed: number, w: number, y: number) {
  const r = new Rng(seed * 53 + 1);
  b.use(steel).tube([-w / 2, y, 0.06], [w / 2, y, 0.06], 0.012, 4);
  for (const s of [-1, 1]) b.cube(s * w * 0.45, y - 0.02, 0.03, 0.03, 0.04, 0.06);
  for (let x = -w / 2 + 0.16; x < w / 2 - 0.12; x += 0.27) {
    const q = r.next();
    if (q < 0.3) item(b, r.next() < 0.65 ? 'carriers' : 'carriersRed', x, y - 0.42, 0.1, 0.42);
    else if (q < 0.6) drape(skin(b, r.pick([0xffffff, 0x9a8068, 0x8098b0, 0xb06858, 0x90a888]), 0.85), pic('tote').r, x, y - 0.45, 0.07, 0.24, 0.45, x * 9);
    else if (!lo(b)) {
      b.use(steel).tube([x - 0.05, y, 0.07], [x - 0.05, y - 0.3, 0.07], 0.007, 3).ball(x - 0.05, y - 0.33, 0.08, 0.045, 0.9, 6);
      b.tube([x + 0.07, y, 0.07], [x + 0.07, y - 0.26, 0.07], 0.007, 3).cube(x + 0.07, y - 0.36, 0.07, 0.08, 0.1, 0.01);
    }
  }
}

const KITCHEN: Record<string, string> = { chicken: 'chicken', rice: 'wok', noodle: 'noodle', soup: 'noodle', porridge: 'noodle', spice: 'curry', snack: 'wok', drink: 'drinks', dessert: 'dessert' };
const OWN_KITCHEN: Record<number, string> = { 4: 'curry', 31: 'dessert', 43: 'chicken', 71: 'chicken', 93: 'chicken', 41: 'wok', 87: 'wok', 99: 'curry', 48: 'dessert', 16: 'dessert', 62: 'noodle', 72: 'noodle', 46: 'wok' };
const kitchenOf = (s: Stall) => OWN_KITCHEN[s.n] ?? KITCHEN[s.kind] ?? 'wok';
/** Height of the counter line and of the hood's lower edge in each kitchen picture. */
const LINES: Record<string, [number, number]> = { chicken: [0.3, 0.85], wok: [0.28, 0.82], noodle: [0.27, 0.85], curry: [0.3, 0.88], drinks: [0.33, 1], dessert: [0.32, 1] };

/** Back of the stall: one kitchen picture folded over a counter, a splashback and an exhaust hood. */
export function kitchen(b: Batch, s: Stall, flat = false) {
  const n = kitchenOf(s), [c, hood] = LINES[n], hw = s.w / 2 - 0.08, zb = -s.d + 0.14, zf = -s.d + 0.66, top = 0.88, y1 = hood < 1 ? 2.05 : 2.6;
  const U = (v0: number, v1: number): Rect => (s.n % 2 ? [1, v0, 0, v1] : [0, v0, 1, v1]);
  b.use(ps(0.6, 0.9));
  if (flat) { relief(b, n, -hw, 0, hw, 2.5, -s.d + 0.4, 0, U(0, 1)); return; }
  relief(b, n, -hw, 0, hw, top, zf, 0.04, U(0, c), 14, 4);
  relief(b, n, -hw, top, hw, y1, zb, 0.1, U(c, hood), 16, 8);
  if (hood < 1) {
    relief(b, n, -hw, y1, hw, 2.6, zf + 0.1, 0, U(hood, 1));
    b.use(dark).floor(-hw, zb, hw, zf + 0.1, y1, 4, true);
    b.use({ c: 0xfff0d8, e: 2.5, p: 0 }).cube(0, y1 - 0.03, zb + 0.35, 1.2, 0.03, 0.08);
  }
  b.use(steel).floor(-hw, zb, hw, zf, top, 4);
}

/** Drinks chiller facing +z: an open cabinet with shelves, rows of drinks and a glass door. */
export function fridge(b: Batch, glass: Batch, x: number, z: number, w: number, i: number, c: number, h = 1.95) {
  const d = 0.55, x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y0 = 0.22, y1 = h - 0.24, t = 0.05;
  b.use(dark).box(x0, 0, z0, x1, y0, z1, 'y').box(x0, y1, z0, x1, h, z1).box(x0, y0, z0, x0 + t, y1, z1, 'yY').box(x1 - t, y0, z0, x1, y1, z1, 'yY').box(x0, y0, z0, x1, y1, z0 + 0.04, 'xXyY');
  b.use({ c, e: 0.6, p: 0 }).cube(x, y1 + 0.04, z1 + 0.005, w - 0.08, 0.15, 0.02);
  b.use(inner).quad([x0 + t + 0.002, y0, z1], [x0 + t + 0.002, y0, z0], [x0 + t + 0.002, y1, z0], [x0 + t + 0.002, y1, z1]).quad([x1 - t - 0.002, y0, z0], [x1 - t - 0.002, y0, z1], [x1 - t - 0.002, y1, z1], [x1 - t - 0.002, y1, z0]);
  const n = i % 2 ? 'chillB' : 'chillA', a = x0 + t, e = x1 - t, rh = (y1 - y0) / 5;
  relief(b.use(ps(0.5, 0.9, 0x808080, 0.25)), n, a, y0, e, y1, z0 + 0.06, 0);
  for (let k = 0; k < 5; k++) {
    const y = y1 - (k + 1) * rh;
    drinksRow(b.use(ps(0.5, 0.9, 0xd8d8d8, 0.35)), n, (k + (i >> 1)) % 5, a, e, y + 0.015, y + rh - 0.01, z1 - 0.12);
    b.use(inner).cube(x, y, z - 0.02, w - 2 * t, 0.018, d - 0.1);
  }
  b.use(steel).cube(x1 - 0.07, 0.9, z1 + 0.03, 0.02, 0.5, 0.03);
  glass.quad([a, y0, z1], [e, y0, z1], [e, y1, z1], [a, y1, z1]);
}

/** Open-topped crate: slatted walls around a hollow, with a photographed skin set back inside. */
export function openCrate(b: Batch, x: number, y: number, z: number, c: number, w: number, h: number, d: number, rim: Surf) {
  const warm = ((c >> 16) & 255) > (c & 255) + 20, r = pic(warm ? 'crateY' : 'crateG').r;
  const tint = warm && ((c >> 8) & 255) < 0x70 ? 0xe08070 : c === 0x2a2a2c ? 0x707070 : 0xffffff;
  clad(b.use(ps(0.55, 0.7, tint)), r, x, y, z, w - 0.02, h, d - 0.02);
  b.use(rim).box(x - w / 2, y + h - 0.03, z - d / 2, x + w / 2, y + h, z + d / 2, 'yY');
  if (!lo(b)) {
    b.box(x - w / 2, y, z - d / 2, x + w / 2, y + 0.025, z + d / 2, 'yY');
    for (const i of [-1, 1]) for (const j of [-1, 1]) b.cube(x + i * (w / 2 - 0.012), y, z + j * (d / 2 - 0.012), 0.03, h, 0.03, 'yY');
    // Inner faces so the crate reads as hollow.
    const a = x - w / 2 + 0.015, e = x + w / 2 - 0.015, p = z - d / 2 + 0.015, q = z + d / 2 - 0.015, f = y + 0.04, u = y + h;
    b.quad([a, f, p], [e, f, p], [e, u, p], [a, u, p]).quad([e, f, q], [a, f, q], [a, u, q], [e, u, q]).quad([a, f, q], [a, f, p], [a, u, p], [a, u, q]).quad([e, f, p], [e, f, q], [e, u, q], [e, u, p]);
  }
  b.use(dark).floor(x - w / 2 + 0.01, z - d / 2 + 0.01, x + w / 2 - 0.01, z + d / 2 - 0.01, y + 0.04, 2);
}
export function cartonBox(b: Batch, w: number, h: number, d: number) { const r = pic('carton').r; clad(b.use(ps(0.85, 0.7)), r, 0, 0, 0, w, h, d, r); }

export function cabinetFront(b: Batch, x0: number, x1: number, y0: number, y1: number, z: number) {
  b.use(ps(0.5, 0.7));
  for (let k = 0; k < 3; k++) relief(b, 'cabinet', x0 + (k * (x1 - x0)) / 3, y0, x0 + ((k + 1) * (x1 - x0)) / 3, y1, z, 0, k % 2 ? [1, 0, 0, 1] : [0, 0, 1, 1]);
}
/** Stock under an open counter: a crowded back row with modelled goods standing in front. */
export function underStock(b: Batch, seed: number, x0: number, x1: number, y0: number, y1: number, z: number) {
  relief(b.use(ps(0.7, 0.85, 0xa0a0a0)), 'under', x0, y0, x1, y1, z - 0.3, 0.04, seed % 2 ? [1, 0, 0, 1] : [0, 0, 1, 1], 12, 4);
  const r = new Rng(seed * 17 + 9);
  for (let x = x0 + 0.2; x < x1 - 0.18; x += 0.4) {
    const q = r.next();
    if (q < 0.3) { const n = r.next() < 0.4 ? 'crateY' : 'crateG'; for (let i = 0; i < 2; i++) block(b, n, x, y0 + i * 0.26, z - 0.1, 0.36, 0.25, 0.3); }
    else if (q < 0.5) for (let i = 0; i < 2; i++) block(b, 'tub', x, y0 + i * 0.22, z - 0.1, 0.36, 0.21, 0.28);
    else if (q < 0.7) block(b, 'carton', x, y0, z - 0.1, 0.36, 0.32, 0.3);
    else if (q < 0.85) item(b, 'sack', x, y0, z - 0.1, 0.48);
  }
}

// Food.
const glaze: Surf = { c: 0xdcdcd2, r: 0.25, p: 24 }, clay: Surf = { c: 0x3a2a20, r: 0.3, p: 24 }, cane: Surf = { c: 0xa8844c, r: 0.6, p: 24 };
/** One serving at its real size. Returns the height of its surface. */
export function dish(b: Batch, name: string, x: number, y: number, z: number, rot = 0) {
  const v = vessel(name), r = RADIUS[v], n = `d_${name}`;
  if (v === 'plate') {
    b.use(glaze).lathe(x, y, z, [[r * 0.65, 0], [r, r * 0.16]], 12);
    serving(b.use(ps(0.5, 0.85)), n, x, y + r * 0.1, z, r, (t) => r * 0.06 * t * t + (t < 0.8 ? r * 0.14 * (1 - t) : 0), r * 0.16, 3, 12, rot);
    return y + r * 0.2;
  }
  const flat = v === 'basket', h = r * (flat ? 0.45 : 0.62);
  b.use(flat ? cane : v === 'clay' ? clay : glaze).lathe(x, y, z, [[r * (flat ? 1 : 0.5), 0], [r * (flat ? 1 : 0.85), h * 0.5], [r, h], [r * 0.96, h]], 12, true);
  const mound = name === 'iceKachang' ? r * 0.7 : 0;
  serving(b.use(ps(0.5, 0.85)), n, x, y + h, z, r * 0.97, (t) => (t > 0.9 ? 0 : -0.008 + mound * (1 - t * t)), 0.01, 3, 12, rot);
  return y + h;
}

const FLAT = new Set(['tapioca', 'kueh', 'waKueh', 'satay']);
/** Heaped food in a counter pan. Each picture spans 0.3 m, so larger pans repeat it at the same scale. */
function heaped(b: Batch, name: string, x: number, y: number, z: number, w: number, d: number, k: number) {
  const nx = Math.max(1, Math.ceil(w / 0.34)), nz = Math.max(1, Math.ceil(d / 0.34)), cw = w / nx, cd = d / nz;
  const dome = name === 'curry' ? 0.012 : FLAT.has(name) ? 0.02 : 0.045;
  b.use(ps(0.5, 0.85));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const u = Math.min(1, cw / 0.3), v = Math.min(1, cd / 0.3), o = (k + i + j) % 2 ? 1 - u : 0;
    const win: Rect = (k + i * 2 + j) % 3 === 1 ? [o + u, v, o, 0] : [o, 0, o + u, v];
    bed(b, `t_${name}`, x - w / 2 + (i + 0.5) * cw, y + 0.035, z - d / 2 + (j + 0.5) * cd, cw, cd, dome, FLAT.has(name) ? 0.02 : 0.05, win, nx * nz > 1 ? 4 : 6);
  }
}

interface Slot { tray?: string; dish?: string }
let slots: Slot[] = [], served = 0, soups: string[] = [];
/** Choose the food shown at one stall from its own menu, signature first. */
export function stockFor(s: Stall) {
  const seen = new Set<string>();
  slots = []; soups = []; served = 0;
  for (const f of fareOf(s)) {
    const key = f.tray ?? f.dish!;
    if (seen.has(key)) continue;
    seen.add(key);
    slots.push({ tray: f.tray, dish: f.dish });
    if (f.dish && (['bowl', 'small'].includes(vessel(f.dish)) || f.dish === 'ribSoup')) soups.push(f.dish);
  }
  // A short menu alternates its trays with plated servings of the same food.
  if (slots.length < 4) for (const sl of [...slots]) if (sl.tray && sl.dish) slots.push({ dish: sl.dish });
  if (slots.length) slots.push(slots[0]);
}
function pan(b: Batch, name: string, x: number, y: number, z: number, w: number, d: number, k: number) {
  b.use(steel).box(x - w / 2, y, z - d / 2, x + w / 2, y + 0.05, z + d / 2, 'yY');
  if (!lo(b)) b.box(x - w / 2 - 0.01, y + 0.045, z - d / 2 - 0.01, x + w / 2 + 0.01, y + 0.055, z + d / 2 + 0.01, 'yY');
  heaped(b, name, x, y, z, w - 0.01, d - 0.01, k);
}
/** Fill one display slot with the stall's food. Slots stay empty when the stall has nothing to show. */
export function display(b: Batch, x: number, y: number, z: number, w: number, d: number) {
  if (!slots.length) return;
  const k = served++, sl = slots[k % slots.length];
  if (sl.tray) { pan(b, sl.tray, x, y, z, w, d, k); return; }
  const r = RADIUS[vessel(sl.dish!)], n = Math.max(1, Math.floor((d + 0.02) / (r * 2))), m = Math.max(1, Math.floor((w + 0.02) / (r * 2)));
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) dish(b, sl.dish!, x + (i - (m - 1) / 2) * (w / m), y, z + (j - (n - 1) / 2) * (d / n), k * 2.1 + i + j * 3);
}
/** Fill a whole shelf of a display case, packing trays and servings side by side. */
export function shelfOfFood(b: Batch, x0: number, x1: number, y: number, z: number, d: number) {
  if (!slots.length) return;
  let x = x0;
  for (;;) {
    const sl = slots[served % slots.length];
    const w = sl.tray ? 0.32 : RADIUS[vessel(sl.dish!)] * 2 + 0.012;
    if (x + w > x1 + 0.01) break;
    display(b, x + w / 2, y, z, sl.tray ? w - 0.02 : w - 0.012, d);
    x += w;
  }
}
/** Surface of a stockpot, tinted like the stall's own soup. Nothing from a single serving is enlarged to fill it. */
export function broth(b: Batch, x: number, y: number, z: number, r: number) {
  const name = soups.length ? soups[Math.floor(Math.abs(x * 7 + z * 3)) % soups.length] : undefined;
  const c = name ? pic(`d_${name}`).c ?? 0xc8b088 : 0xc8b088;
  // Lift the mean colour, which includes the darker garnish.
  const up = (v: number) => Math.min(255, Math.round(v * 1.6));
  serving(b.use(ps(0.4, 0.85, (up(c >> 16) << 16) | (up((c >> 8) & 255) << 8) | up(c & 255))), 'stock', x, y, z, r, () => 0, 0, 1, 14, x * 3, 0.95);
}
export const liner = (b: Batch, w: number, d: number, y: number) => b.use(ps(0.6, 0.7)).quad([-w / 2, y, d / 2], [w / 2, y, d / 2], [w / 2, y, -d / 2], [-w / 2, y, -d / 2], pic('liner').r);
