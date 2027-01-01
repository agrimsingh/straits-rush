import type { Rect } from '../../kit/atlas';
import { Batch, PAT, type Surf } from '../../kit/batch';
import { foodOf, hungAt, inBowl, servedAt, shown, stockAt } from './food';
import { bbox, bcube } from './geo';
import { green, Rng, type Stall } from './layout';
import { CP as MP } from './patterns';
import { bed, bird, body, carry, clad, part, PH, pic, ps, relief as photoRelief, serving, sub, turned, wrap } from './photo';
import type { Decals, SignSet } from './signs';

// Stall fittings adapted from the Maxwell venue.

export const steel: Surf = { c: 0xb4b6b8, r: 0.36, m: 0.9, p: PAT.brushed };
const dull: Surf = { c: 0x8c8c8a, r: 0.45, m: 0.8, p: PAT.brushed };
const iron: Surf = { c: 0x26272a, r: 0.5, m: 0.4 };
const dark: Surf = { c: 0x3a3836, r: 0.55, m: 0.3 };
const white: Surf = { c: 0xd6d4cc, r: 0.35, p: MP.gloss };
const wallT: Surf = { c: 0xcfcabe, r: 0.28, p: PAT.walltile };
const pillar: Surf = { c: 0xb86a54, r: 0.6, p: MP.paint }, pillarG: Surf = { c: 0x3c7a50, r: 0.6, p: MP.paint };
const lampW: Surf = { c: 0xf4f8ff, e: 5, p: 0 };


const memo = new Map<string, Surf>();
export const pl = (c: number, r = 0.45, p = 1): Surf => { const k = `${c}/${r}/${p}`; let s = memo.get(k); if (!s) memo.set(k, (s = { c, r, p })); return s; };
type L4 = [number, number, number, number];

export const panel = (g: Batch, x0: number, y0: number, x1: number, y1: number, z: number, r: Rect, e = 1.6) =>
  g.use({ c: e > 0.6 ? 0x707070 : 0xc8c8c8, r: 0.35, e, p: 0 }).quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], r);

/** Uneven mound of food; the photo on top follows the same relief. */
const relief = (a: number, t: number, seed: number) => (1 - t * t) * (0.8 + 0.35 * Math.sin(a * 3 + seed) + 0.2 * Math.sin(a * 5 + seed * 2 + t * 4));
export function foodDisc(g: Batch, x: number, y: number, z: number, r: number, rect: Rect, dome = 0.03) {
  g.use(pl(0xb8b8b8, 0.45, 0));
  const n = 10, u = (rect[0] + rect[2]) / 2, v = (rect[1] + rect[3]) / 2, hu = (rect[2] - rect[0]) / 2.4, hv = (rect[3] - rect[1]) / 2.4, seed = x * 7 + z * 3;
  const c = g.vert(x, y + dome, z, 0, 1, 0, u, v);
  for (const t of [0.55, 1]) for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a), k = (t * dome) / r * 2;
    g.vert(x + cs * r * t, y + dome * relief(a, t, seed), z - sn * r * t, cs * k, 1, -sn * k, u + cs * hu * t, v + sn * hv * t);
  }
  for (let i = 0; i < n; i++) {
    const p = c + 1 + i, q = c + 1 + ((i + 1) % n);
    g.tri(c, p, q); g.tri(p, p + n, q + n); g.tri(p, q + n, q);
  }
}

const CERAMIC = [0xdcdcd2, 0xd8d8d0, 0xdcdcd2, 0xa83a2c, 0xd8c040, 0x8ab098];
const PLASTIC = [0x2c4a80, 0x8e2c28, 0x2e6444, 0xb8962a, 0x5a5e62, 0x8a8e92];
const FOODS = [0xa85a20, 0xc88a30, 0x5a7a30, 0x8a2a18, 0xd8b060, 0x6a3a1c, 0xe0d0a0];
const SAUCES = [0xb01c14, 0x1c1008, 0xd8a020, 0x6a2a10];

export function bowl(b: Batch, x: number, y: number, z: number, r: number, c: number) {
  b.use(pl(c, 0.25, MP.gloss)).lathe(x, y, z, [[r * 0.45, 0], [r * 0.85, r * 0.35], [r, r * 0.62], [r * 0.93, r * 0.62], [r * 0.75, r * 0.42], [0, r * 0.4]], 10, true);
}
function plate(b: Batch, x: number, y: number, z: number, r: number) {
  b.use(white).lathe(x, y, z, [[r * 0.6, 0], [r, r * 0.18], [r * 0.65, r * 0.08], [0, r * 0.08]], 10);
}
export function stack(b: Batch, x: number, y: number, z: number, c: number, h: number, r = 0.09, flat = false) {
  if (PH) {
    const red = c === 0xa83a2c || c === 0xb85a48, t = pic(red ? 'rimsRed' : 'rims').r;
    b.use(ps(0.35, 0.6)); c = red ? 0xa83a2c : 0xdcdcd2;
    wrap(b, sub(t, 0, 0, 1, Math.min(1, h / 0.3)), x, y, z, r * 0.8, r, h, 12);
    b.use(pl(c, 0.28, MP.gloss)).lathe(x, y, z, [[r, h], [r * 0.9, h], [r * 0.6, h - (flat ? 0.008 : 0.03)], [0, h - (flat ? 0.008 : 0.03)]], 12);
    return;
  }
  const prof: [number, number][] = [[r * 0.6, 0]];
  const n = Math.max(2, Math.min(8, Math.round(h / (flat ? 0.03 : 0.05))));
  for (let i = 0; i < n; i++) { const t = ((i + 1) / n) * h; prof.push([r, t - h / n / 3], [r * 0.88, t]); }
  prof.push([r * 0.6, h - 0.01], [0, h - 0.012]);
  b.use(pl(c, 0.28, MP.gloss)).lathe(x, y, z, prof, 8);
}
function bottle(b: Batch, x: number, y: number, z: number, c: number, h = 0.22, r = 0.035) {
  b.use(pl(c, 0.25, MP.gloss)).lathe(x, y, z, [[r, 0], [r, h * 0.7], [r * 0.4, h * 0.85], [r * 0.35, h], [0, h]], 6);
}
function pot(b: Batch, x: number, y: number, z: number, r: number, h: number, soup?: number) {
  const stock = PH && soup !== undefined ? stockAt(owner, pots++) : undefined;
  if (PH && stock === undefined) soup = undefined;
  if (PH) { wrap(b.use(ps(0.4, 0.6)), pic('pot').r, x, y, z, r * 0.98, r, h, 14); b.use(steel).lathe(x, y, z, [[r, h], [r + 0.012, h], [r - 0.01, h], [r - 0.01, h - 0.05]], 14); }
  else b.use(steel).lathe(x, y, z, [[r * 0.98, 0], [r, h], [r + 0.012, h], [r - 0.01, h], [r - 0.01, h - 0.05]], 12);
  b.cube(x - r - 0.03, y + h - 0.07, z, 0.06, 0.02, 0.1).cube(x + r + 0.03, y + h - 0.07, z, 0.06, 0.02, 0.1);
  if (soup === undefined) b.lathe(x, y + h, z, [[r + 0.01, 0], [r * 0.5, 0.04], [0.03, 0.05], [0.03, 0.08], [0, 0.08]], 12);
  else if (PH) { serving(b.use(ps(0.3, 0.7)), `dish${stock}`, x, y + h - 0.05, z, r - 0.01, () => 0, 0.01, 2, 14, x * 3, 0.72); b.use(steel).tube([x + r * 0.3, y + h - 0.05, z], [x + r + 0.08, y + h + 0.2, z + 0.05], 0.008, 4); }
  else { b.use(pl(soup, 0.15, MP.food)).lathe(x, y + h - 0.05, z, [[r - 0.01, 0], [0, 0]], 12); b.use(steel).tube([x + r * 0.3, y + h - 0.05, z], [x + r + 0.08, y + h + 0.2, z + 0.05], 0.008, 4); }
}
export function bin(b: Batch, x: number, z: number, c: number, r = 0.2, h = 0.5, y = 0) {
  b.use(pl(c, 0.5)).lathe(x, y, z, [[r * 0.8, 0], [r, h], [r + 0.015, h], [r - 0.015, h], [r * 0.82, h * 0.5]], 12);
  b.use(pl(0x2a2a2c, 0.6)).lathe(x, y + h * 0.5, z, [[r * 0.82, 0], [0, 0.02]], 8);
}
export function crate(b: Batch, x: number, y: number, z: number, c: number, w = 0.42, h = 0.28, d = 0.32) {
  if (PH) {
    clad(b.use(ps(0.55, 0.6)), pic(((c >> 16) & 255) > (c & 255) ? 'crateRed' : 'crateBlue').r, x, y, z, w, h, d);
    b.use(pl(0x24242a, 0.8)).floor(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y + h - 0.04, 2);
    b.use(pl(((c >> 16) & 255) > (c & 255) ? 0x8e2c28 : 0x2c4a80, 0.5)).box(x - w / 2 - 0.006, y + h - 0.025, z - d / 2 - 0.006, x + w / 2 + 0.006, y + h, z + d / 2 + 0.006, 'yY');
    return;
  }
  b.use(pl(c, 0.5, MP.crate)).box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, 'yY');
  b.use(pl(c, 0.5)).box(x - w / 2 - 0.008, y + h - 0.03, z - d / 2 - 0.008, x + w / 2 + 0.008, y + h, z + d / 2 + 0.008, 'yY');
  b.use(pl(0x24242a, 0.8)).floor(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y + h - 0.06, 2);
  b.use(pl(c, 0.6)).quad([x - w / 2, y + h - 0.08, z - d / 2 + 0.005], [x + w / 2, y + h - 0.08, z - d / 2 + 0.005], [x + w / 2, y + h, z - d / 2 + 0.005], [x - w / 2, y + h, z - d / 2 + 0.005]);
}
function carton(b: Batch, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0) {
  if (PH) { const t = pic('carton').r; b.at(x, y, z, ry, () => clad(b.use(ps(0.85, 0.6)), t, 0, 0, 0, w, h, d, t)); return; }
  b.at(x, y, z, ry, () => { bcube(b.use(pl(0xa07c50, 0.85, MP.card)), 0, 0, 0, w, h, d, 0.012); b.use(pl(0xb89a70, 0.5)).cube(0, h, 0, w, 0.003, 0.06, 'y'); });
}
function stool(b: Batch, x: number, z: number, c: number, h = 0.45) {
  b.use(pl(c, 0.4, MP.gloss)).cube(x, h - 0.03, z, 0.28, 0.03, 0.28);
  for (const i of [-1, 1]) for (const j of [-1, 1]) b.beam([x + i * 0.11, h - 0.03, z + j * 0.11], [x + i * 0.15, 0, z + j * 0.15], 0.035);
}
export function steelTable(b: Batch, x: number, z: number, w: number, d: number, h = 0.85, shelf = true) {
  bcube(b.use(steel), x, h - 0.04, z, w, 0.04, d, 0.012, true);
  if (shelf) b.use(dull).cube(x, 0.18, z, w - 0.05, 0.025, d - 0.05);
  b.use(steel);
  for (const i of [-1, 1]) for (const j of [-1, 1]) { const px = x + i * (w / 2 - 0.03), pz = z + j * (d / 2 - 0.03); b.tube([px, 0, pz], [px, h - 0.04, pz], 0.018, 5); }
}
function heap(b: Batch, x: number, y: number, z: number, rx: number, rz: number, hgt: number, c: number) {
  b.push(x, y, z, 0, 0, 0, [rx, hgt, rz]).use(pl(c, 0.4, MP.food)).lathe(0, 0, 0, [[1, 0], [0.9, 0.5], [0.55, 0.9], [0, 1]], 8, true).pop();
}
/** Stall being built, for choosing photographed food. */
let owner: Stall, served = 0, pots = 0;
/** Shallow steel tray holding food. */
function tray(b: Batch, g: Batch, x: number, y: number, z: number, w: number, d: number, r: Rng, cells?: Rect[]) {
  if (PH) {
    const k = served++, f = shown(owner, k), flip = r.next() < 0.5;
    if (!f) return;
    if ('dish' in f) {
      const n = d > 0.4 ? 2 : 1, rr = Math.min(0.12, w / 2 - 0.02, d / n / 2 - 0.005);
      for (let i = 0; i < n; i++) dish(b, f.dish, x, y, z + (i - (n - 1) / 2) * (d / n), rr, k * 2 + i);
      return;
    }
    b.use(steel).box(x - w / 2, y, z - d / 2, x + w / 2, y + 0.05, z + d / 2, 'yY').box(x - w / 2 - 0.01, y + 0.04, z - d / 2 - 0.01, x + w / 2 + 0.01, y + 0.05, z + d / 2 + 0.01, 'yY');
    // Keep the picture's proportions.
    const q = Math.min(w, d) / Math.max(w, d), o = (1 - q) * ((k * 0.37) % 1), win: Rect = w < d ? [o, 0, o + q, 1] : [0, o, 1, o + q];
    bed(b.use(ps(0.4, 0.75)), `tray${f.tray}`, x, y + 0.035, z, w, d, 0.04, 0.04, flip ? win : [win[2], win[3], win[0], win[1]], 5);
    return;
  }
  b.use(steel).box(x - w / 2, y, z - d / 2, x + w / 2, y + 0.05, z + d / 2, 'yY').box(x - w / 2 - 0.01, y + 0.04, z - d / 2 - 0.01, x + w / 2 + 0.01, y + 0.05, z + d / 2 + 0.01, 'yY');
  b.use(dull).floor(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y + 0.02, 2);
  if (cells?.length && r.next() < 0.75) {
    // Lumpy bed of food under the photograph.
    const [u0, v0, u1, v1] = r.pick(cells), n = 5, k = g.count, ph = r.next() * 9;
    g.use(pl(0xb0b0b0, 0.4, 0));
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const s = i / n, t = j / n, e = Math.sin(s * Math.PI) * Math.sin(t * Math.PI), w1 = Math.sin(s * 9 + ph) * Math.cos(t * 8 + ph);
      g.vert(x + (s - 0.5) * w, y + 0.03 + e * (0.045 + 0.02 * w1), z + (0.5 - t) * d, (s - 0.5) * 0.8 + w1 * 0.3, 1, (0.5 - t) * 0.8, u0 + (u1 - u0) * s, v0 + (v1 - v0) * t);
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = k + j * (n + 1) + i; g.tri(a, a + 1, a + n + 2); g.tri(a, a + n + 2, a + n + 1); }
  } else {
    const c = r.pick(FOODS);
    heap(b, x, y + 0.02, z, w * 0.48, d * 0.48, 0.06, c);
    for (let i = 0; i < 4; i++) heap(b, x + r.range(-0.25, 0.25) * w, y + 0.05, z + r.range(-0.25, 0.25) * d, w * 0.14, w * 0.14, 0.035, i ? c : r.pick(FOODS));
  }
}
/** Bunch of leaf-wrapped rice dumplings on a string. */
function dumplings(b: Batch, x: number, y: number, z: number, r: Rng, n = 6) {
  b.use(pl(r.pick([0xc82a2a, 0xd8c8a0, 0x3a8a5a]))).tube([x, y, z], [x, y - 0.3, z], 0.006, 3);
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, o = 0.03 + (i % 3) * 0.025;
    b.push(x + Math.cos(a) * o, y - 0.3 - (i % 4) * 0.07 - r.next() * 0.03, z + Math.sin(a) * o, a, 0.3, 0.2, 1.25).use(pl(i % 2 ? 0x8a8458 : 0x6e7448, 0.7, MP.cloth)).lathe(0, 0, 0, [[0, -0.05], [0.055, -0.03], [0, 0.06]], 4).pop();
  }
}
/** Loose, rounded bunch of small rice dumplings on one string, its knot `drop` below y. */
function bunch(b: Batch, x: number, y: number, z: number, drop: number, n: number, v: number, r: Rng) {
  const ky = y - drop, rad = 0.06 + n * 0.0035;
  b.use(pl([0x5a86b0, 0xc04a5a, 0x6a9a5a, 0xc8c0a8][v % 4], 0.8));
  b.tube([x, y, 0.05], [x, ky, z], 0.006, 3).tube([x + 0.012, y, 0.05], [x, ky, z], 0.005, 3);
  b.ball(x, ky, z, 0.016, 1, 5);
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + v; b.tube([x, ky, z], [x + Math.cos(a) * rad * 0.8, ky - rad, z + Math.sin(a) * rad * 0.8], 0.004, 3); }
  b.use(ps(0.75, 0.8));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, a = i * 2.4 + v, e = 0.5 + t * 2.2, o = rad * Math.sin(e) * r.range(0.75, 1.05);
    b.push(x + Math.cos(a) * o, ky - rad * 1.2 + Math.cos(e) * rad * 0.8, z + Math.sin(a) * o, -a + 1.57 + r.range(-0.6, 0.6), -0.25 - (1 - t) * 0.3, r.range(-0.6, 0.6));
    body(b, `chang${i % 5 === 4 ? (v + 3) % 4 : v % 4}`, 0, -0.05, 0, 0.1 + r.next() * 0.015, 0.85, 6, 1, 1);
    b.pop();
  }
}
/** Hanging bundle of carrier bags, its top at y. */
function carriers(b: Batch, x: number, y: number, z: number, k: number, h = 0.38) {
  b.at(x, y - h, z, (k % 3 - 1) * 0.5, () => carry(b, k % 2 ? 'carriersRed' : 'carriers', 0, 0, 0, h, 0.5, 8));
}
/** Basket of separate squeeze bottles, or a caddy of chopsticks and spoons. */
function basket(b: Batch, x: number, y: number, z: number, h: number, v: number, caddy = false) {
  const n = caddy ? 'caddy' : 'sauces', tint = [0xffffff, 0xc8b0a8, 0xe0c8b8][v % 3];
  const [, , bh, w] = part(b.use(ps(0.5, 0.7, tint)), n, x, y - pic(n).o![1] * h, z, h, 0.65, 8, 0.4);
  if (caddy) {
    b.use(pl(0xc8a878, 0.7));
    for (let i = 0; i < 7; i++) { const cx = x - w * 0.25 + ((i % 4) - 1.5) * 0.014, cz = z + (i >> 2) * 0.02 - 0.01; b.tube([cx, y + bh - 0.03, cz], [cx + (cx - x + w * 0.25) * 0.8, y + h, cz], 0.006, 3); }
    b.use(white);
    for (let i = 0; i < 3; i++) { const cx = x + w * 0.15 + i * w * 0.1; b.tube([cx, y + bh - 0.03, z], [cx + 0.01, y + h * 0.8, z], 0.006, 3).ball(cx + 0.012, y + h * 0.84, z, 0.018, 1.4, 5); }
    return;
  }
  const cols = [[0xb02a20, 0xd0a020, 0xd8d4c8, 0x5a2a18], [0x2a1810, 0xb02a20, 0x2a1810, 0xc85a20], [0xb02a20, 0x6a3a18, 0xc8c0a0, 0xb02a20]][v % 3];
  for (let i = 0; i < 4; i++) {
    const bx = x + (i - 1.5) * w * 0.21, bz = z + (i % 2 ? 0.02 : -0.02), rr = w * 0.1, t = h * (0.92 + ((i + v) % 3) * 0.05) - bh;
    b.use(pl(cols[i], 0.35, MP.gloss)).lathe(bx, y + bh - 0.02, bz, [[rr, 0], [rr, t * 0.65], [rr * 0.7, t * 0.75], [rr * 0.7, t * 0.85], [0, t + 0.02]], 7);
  }
}
/** A served dish: modelled crockery under a photographed top. */
export function dish(b: Batch, i: number, x: number, y: number, z: number, r: number, rot = 0) {
  const n = `dish${i}`;
  if (inBowl(i)) {
    const c = i === 14 || i === 15 || i === 27 ? 0x3a2a20 : 0xdcdcd2, h = r * 0.6;
    b.use(pl(c, 0.25, MP.gloss)).lathe(x, y, z, [[r * 0.5, 0], [r * 0.85, h * 0.5], [r, h], [r * 0.96, h]], 14, true);
    serving(b.use(ps(0.3, 0.75)), n, x, y + h, z, r * 0.97, (t) => (t > 0.9 ? 0 : -0.012), 0.014, 4, 14, rot);
  } else {
    b.use(pl(i === 8 ? 0xa8844c : i === 3 || i === 30 || i === 32 ? 0x55585c : 0xdcdcd2, 0.25, MP.gloss)).lathe(x, y, z, [[r * 0.65, 0], [r, r * 0.16]], 14);
    serving(b.use(ps(0.4, 0.75)), n, x, y + r * 0.1, z, r, (t) => r * 0.06 * t * t, r * 0.3, 4, 14, rot);
  }
}

/** Back wall of a stall folded over a counter, a splashback and a hood. */
function kitchen(b: Batch, n: string, hw: number, D: number, mirror: boolean) {
  const [c, hood] = { wok: [0.3, 0.84], noodle: [0.27, 0.84], prep: [0.35, 1], drinks: [0.35, 1] }[n] as number[];
  const x0 = -hw + 0.08, x1 = hw - 0.08, zb = -D + 0.12, zf = -D + 0.62, top = 0.88, y1 = hood < 1 ? 2.05 : 2.6;
  const U = (v0: number, v1: number): Rect => (mirror ? [1, v0, 0, v1] : [0, v0, 1, v1]);
  b.use(ps(0.6, 0.85));
  photoRelief(b, n, x0, 0, x1, top, zf, 0.03, U(0, c), 14, 4);
  photoRelief(b, n, x0, top, x1, y1, zb, 0.07, U(c, hood), 20, 10);
  if (hood < 1) {
    photoRelief(b, n, x0, y1, x1, 2.6, zf + 0.1, 0, U(hood, 1));
    b.use(dark).floor(x0, zb, x1, zf + 0.1, y1, 4, true);
    b.use({ c: 0xfff0d8, e: 2.5, p: 0 }).cube(0, y1 - 0.03, zb + 0.3, 1.0, 0.03, 0.08);
  }
  b.use(steel).floor(x0, zb, x1, zf, top, 4);
}

/** Rail of hanging utensils. */
function utensils(b: Batch, x0: number, x1: number, y: number, z: number, r: Rng) {
  b.use(steel).tube([x0, y, z], [x1, y, z], 0.01, 4);
  for (let x = x0 + 0.08; x < x1 - 0.05; x += r.range(0.1, 0.16)) {
    const l = r.range(0.25, 0.4);
    b.use(r.next() < 0.3 ? pl(0x7a5a38) : steel).tube([x, y, z], [x, y - l, z], 0.007, 3);
    if (r.next() < 0.5) b.use(steel).ball(x, y - l, z + 0.02, 0.045, 0.7, 6); else b.use(dull).cube(x, y - l - 0.08, z, 0.08, 0.1, 0.01);
  }
}
/** Loaded service trolley. */
function cart(b: Batch, x: number, z: number, r: Rng) {
  b.use(steel);
  for (const y of [0.15, 0.5, 0.85]) b.cube(x, y, z, 0.7, 0.025, 0.42);
  for (const i of [-1, 1]) for (const j of [-1, 1]) b.cube(x + i * 0.33, 0, z + j * 0.19, 0.025, 0.95, 0.025, 'yY');
  crate(b, x, 0.175, z, r.pick(PLASTIC)); stack(b, x - 0.15, 0.525, z, r.pick(CERAMIC), 0.22); pot(b, x + 0.12, 0.875, z, 0.15, 0.2);
  stack(b, x - 0.2, 0.875, z, 0xdcdcd2, 0.15, 0.1, true);
}
function wallFan(b: Batch, y: number) {
  b.use(white).cube(0, y - 0.1, 0.05, 0.08, 0.2, 0.1);
  b.push(0, y, 0.2, 0, 1.9).use(pl(0x6a7078, 0.5)).lathe(0, 0, 0, [[0, -0.06], [0.2, 0], [0, 0.07]], 12).pop();
}

/** Header light box, leaning out over the aisle by `lean` radians. */
function sign(b: Batch, g: Batch, w: number, h: number, y: number, z: number, rect: Rect, lean: number, lit: boolean, gain: number, frame = 0x3a3a3e) {
  const e = frame === 0x3a3a3e ? 0.03 : 0.07;
  b.push(0, y, z, 0, lean);
  bbox(b.use(pl(frame, 0.55, MP.paint)), -w / 2 - e, -e, -0.22, w / 2 + e, h + e, 0, 0.015, true).pop();
  g.push(0, y, z, 0, lean);
  if (lit) g.light = [0.25, 1, 0.8, 0.6];
  g.use({ c: lit ? 0x909090 : 0xb8b8b8, r: 0.45, e: lit ? 1.2 * gain : 0, p: 0 }).quad([-w / 2, 0, 0.008], [w / 2, 0, 0.008], [w / 2, h, 0.008], [-w / 2, h, 0.008], rect);
  g.light = null;
  g.pop();
}

/** Stall in its own frame: front edge on z = 0, facing +z, depth running to -z. */
export function* stall(b: Batch, g: Batch, glass: Batch, s: Stall, S: SignSet, decals: Decals) {
  const r = new Rng(s.n * 104729), W = s.w, hw = W / 2, D = s.d, TOP = 2.4;
  owner = s; served = 0; pots = 0;
  const ry = s.rot;
  const lit = (l: L4 | null) => { b.light = g.light = l; };
  b.push(s.x, s.y, s.z, ry); g.push(s.x, s.y, s.z, ry); glass.push(s.x, s.y, s.z, ry);
  const done = () => { lit(null); b.pop(); g.pop(); glass.pop(); };

  const gz = green(s.x, s.z);
  b.use(gz ? pillarG : pillar);
  for (const x of [-hw, hw - 0.09]) b.box(x, 0, -0.12, x + 0.09, 3.35, 0.06, 'yY');
  b.use(pl(gz ? 0xd2c8b0 : s.open ? 0xcfcac2 : 0xc46a4c, 0.8, PAT.plaster)).box(-hw, TOP, -0.14, hw, 3.35, 0.04, 'xX');
  for (const x of [-1.1, 1.1]) b.use(dull).tube([x, 3.3, 0.3], [x, 4.15, 0.3], 0.006, 3);
  b.use(pl(0x5e5850, 0.85)).box(-hw, 3.0, -D, hw, 3.12, -0.14, 'xXz');
  b.use(dull).box(-hw + 0.09, TOP - 0.06, -0.2, hw - 0.09, TOP, -0.02);
  for (const x of [-hw + 0.11, hw - 0.11]) b.cube(x, 0, -0.03, 0.04, TOP, 0.06, 'yY');
  // Shuttered units in the red zone show a plain painted fascia.
  if (s.open || gz) sign(b, g, W - 0.2, 0.8, TOP + 0.03, 0.24, S.head, S.lean, s.open, S.gain, s.look === 'fifties' ? 0x2f7a44 : s.look === 'jiaji' ? 0xb01c1c : undefined);

  if (!s.open) {
    b.use({ c: gz ? 0xc8bca4 : [0xa8a8a6, 0xb0aeaa][s.n % 2], r: 0.55, m: 0.2, p: PAT.shutter }).quad([-hw + 0.1, 0, -0.03], [hw - 0.1, 0, -0.03], [hw - 0.1, TOP, -0.03], [-hw + 0.1, TOP, -0.03], [s.n, 0, s.n + W, TOP], 1, 3);
    b.use(dull).box(-hw + 0.1, 0, -0.03, hw - 0.1, 0.07, 0.01);
    if (!gz) b.use({ c: 0x8a3a32, r: 0.55, p: PAT.shutter }).quad([-hw + 0.1, 0.8, -0.02], [hw - 0.1, 0.8, -0.02], [hw - 0.1, 1.05, -0.02], [-hw + 0.1, 1.05, -0.02]);
    for (const x of [-0.9, 0.9]) b.use({ c: 0xa88a38, r: 0.4, m: 0.8 }).cube(x, 0.07, 0.01, 0.05, 0.06, 0.03);
    if (r.next() < 0.6) panel(g, -0.15, 1.4, 0.15, 1.8, -0.015, decals.notices[4], 0.1);
    return done();
  }

  const flip = r.next() < 0.5 || s.look ? 1 : -1, X = (x: number) => x * flip;
  const bx = (x: number, y: number, z: number, w: number, h: number, d: number) => bcube(b, X(x), y, z, w, h, d, 0.012);
  const kind = s.kind, cells = S.pics, drinks = kind === 'drink' || kind === 'dessert';
  lit([0.1, 0.95, 1.9, s.look === 'fifties' ? 0 : 1]);
  b.use(r.next() < 0.2 ? pl(0xd8c8a0, 0.3, PAT.walltile) : wallT);
  b.box(-hw, 0, -D, -hw + 0.08, 3.0, -0.1, 'zZyx');
  b.box(hw - 0.08, 0, -D, hw, 3.0, -0.1, 'zZyX');
  b.quad([-hw, 0, -D + 0.05], [hw, 0, -D + 0.05], [hw, 3, -D + 0.05], [-hw, 3, -D + 0.05]);
  b.use(pl(0x8a847a, 0.7)).floor(-hw, -D, hw, 0, 2.95, 4, true);
  b.use(pl(0x6e6254, 0.4, PAT.tile)).floor(-hw, -D, hw, 0, 0.01, 4);
  b.use(lampW).cube(-0.6, 2.88, -1.5, 0.1, 0.06, 1.3).cube(0.7, 2.88, -0.9, 1.2, 0.06, 0.1).cube(0, TOP - 0.12, -0.3, 1.3, 0.05, 0.06);

  // Back of house.
  const bz = -D + 0.38;
  if (PH) {
    const kn = s.look === 'jiaji' ? 'prep' : drinks ? 'drinks' : kind === 'rice' || kind === 'spice' ? (s.i % 3 === 1 ? 'prep' : 'wok') : kind === 'noodle' || kind === 'soup' ? (s.i % 4 === 1 ? 'wok' : 'noodle') : 'prep';
    kitchen(b, kn, hw, D, s.i % 2 === 1);
    if (!drinks && s.i % 2 === 0) pot(b, X(0.9), 0.88, -D + 0.4, 0.2, 0.32, 0xc8a070);
  } else if (drinks) {
    for (let i = 0; i < 2; i++) {
      const x = X(-1.0 + i * 0.8);
      bcube(b.use(dark), x, 0, bz - 0.05, 0.76, 2.05, 0.55, 0.02);
      panel(g, x - 0.32, 0.22, x + 0.32, 1.82, bz + 0.235, decals.fridges[(s.n + i) % 2], 1.1);
      b.use({ c: r.pick([0xc02828, 0x2848a8, 0x2a8a50]), e: 1, p: 0 }).cube(x, 1.85, bz + 0.23, 0.7, 0.16, 0.02);
      b.use(steel).cube(x + 0.3, 0.9, bz + 0.27, 0.02, 0.5, 0.03);
    }
    b.use(steel); bx(0.85, 0, bz, 1.1, 0.88, 0.6);
    for (let k = 0; k < 2; k++) { b.use(steel).lathe(X(0.6 + k * 0.45), 0.88, bz, [[0.17, 0], [0.17, 0.55], [0.1, 0.62], [0, 0.64]], 10); b.use(iron).cube(X(0.6 + k * 0.45), 1.0, bz + 0.19, 0.04, 0.08, 0.06); }
    b.use(steel).cube(X(0.85), 1.75, -D + 0.2, 1.1, 0.03, 0.3);
    for (let k = 0; k < 6; k++) bottle(b, X(0.42 + k * 0.17), 1.78, -D + 0.2, r.pick(FOODS), 0.28, 0.05);
    carton(b, X(-1.0), 2.05, bz, 0.5, 0.35, 0.4, 0.1); crate(b, X(-0.2), 2.05, bz, r.pick(PLASTIC));
  } else {
    b.use(dull); bx(0, 0, bz, W - 0.25, 0.82, 0.62);
    b.use(steel); bx(0, 0.82, bz, W - 0.22, 0.04, 0.66);
    b.use(dull); bx(0, 0.86, -D + 0.07, W - 0.25, 1.2, 0.02);
    for (let k = 0; k < 4; k++) { b.use(k % 2 ? dark : steel); bx(-1.05 + k * 0.7, 0.15, bz + 0.31, 0.62, 0.55, 0.015); }
    b.use(dull).quad([-hw + 0.2, 2.0, -D + 0.95], [hw - 0.2, 2.0, -D + 0.95], [hw - 0.2, 2.25, -D + 0.95], [-hw + 0.2, 2.25, -D + 0.95]).quad([-hw + 0.2, 2.25, -D + 0.95], [hw - 0.2, 2.25, -D + 0.95], [hw - 0.5, 2.95, -D + 0.4], [-hw + 0.5, 2.95, -D + 0.4]);
    b.use(dark).floor(-hw + 0.2, -D + 0.05, hw - 0.2, -D + 0.95, 2.05, 4, true);
    b.use({ c: 0xffe8c0, e: 3, p: 0 }).cube(0, 2.02, -D + 0.5, 0.8, 0.03, 0.1);
    for (let k = 0; k < 3; k++) {
      const x = -0.95 + k * 0.95;
      if (kind === 'rice' && k !== 1) {
        b.use(dark).cyl(x, 0.86, bz, 0.2, 0.12, 10);
        b.use({ c: 0xff7a20, e: 3, p: 0 }).lathe(x, 0.97, bz, [[0.21, 0], [0.24, 0.06]], 10);
        b.use({ c: 0x2a2826, r: 0.35, m: 0.8 }).lathe(x, 1.0, bz, [[0.1, 0], [0.27, 0.08], [0.36, 0.18], [0.35, 0.18], [0.25, 0.1], [0, 0.03]], 12, true);
        b.use(pl(0x6a4a2a)).tube([x, 1.15, bz + 0.33], [x, 1.22, bz + 0.5], 0.02, 5);
        heap(b, x, 1.04, bz, 0.18, 0.18, 0.08, r.pick(FOODS));
      } else pot(b, x, 0.86, bz, r.range(0.2, 0.3), r.range(0.3, 0.55), r.next() < 0.4 ? r.pick([0xc8a070, 0x8a5a30]) : undefined);
    }
    b.use(steel).cube(0.55, 1.6, -D + 0.22, 1.5, 0.03, 0.26);
    for (let k = 0; k < 10; k++) bottle(b, -0.1 + k * 0.145, 1.63, -D + 0.22 + r.range(-0.05, 0.05), r.pick([0xd8c020, 0xa01c18, 0x2a180c, 0x2a6a3a, 0xe0dcd0, 0x8a5a20]), r.range(0.18, 0.32), r.range(0.03, 0.05));
    b.use(steel).tube([-1.3, 1.85, -D + 0.15], [-0.4, 1.85, -D + 0.15], 0.01, 4);
    for (let k = 0; k < 5; k++) { const x = -1.22 + k * 0.18; b.tube([x, 1.85, -D + 0.16], [x, 1.45, -D + 0.16], 0.008, 3).ball(x, 1.42, -D + 0.18, 0.055, 0.8, 6); }
  }
  yield;
  // Prep bench on one side with loaded shelves above.
  lit([0.12, 0.92, 1.8, s.look === 'fifties' ? 0 : 1]);
  const sxp = X(-hw + 0.38);
  steelTable(b, sxp, -1.55, 0.52, 1.3, 0.88);
  for (let k = 0; k < 2; k++) crate(b, sxp, 0.205, -1.85 + k * 0.6, r.pick(PLASTIC), 0.36, 0.3, 0.45);
  if (PH) { served = 1; tray(b, g, sxp, 0.88, -1.95, 0.34, 0.4, r); served = 0; }
  else tray(b, g, sxp, 0.88, -1.95, 0.34, 0.4, r, drinks ? undefined : cells);
  b.use(pl(0x9a7048, 0.6, PAT.wood)).cyl(sxp, 0.88, -1.48, 0.2, 0.1, 12);
  stack(b, sxp, 0.88, -1.1, r.pick(CERAMIC), 0.35);
  if (PH) {
    // Shelving along the side wall, standing proud of it.
    const sx = X(-hw + 0.3), o = (s.i % 3) * 0.1;
    b.at(sx, 0, -1.5, flip * (Math.PI / 2), () => {
      photoRelief(b.use(ps(0.6, 0.85)), 'shelves', -0.75, 1.3, 0.75, 2.35, 0, 0.05, [o, 0.3, o + 0.8, 1], 12, 8);
      b.use(dull).box(-0.75, 1.28, -0.22, 0.75, 2.37, 0, 'Zz');
    });
  } else for (const yy of [1.55, 2.0]) {
    b.use(steel); bx(-hw + 0.27, yy, -1.5, 0.36, 0.03, 1.5);
    for (let z = -2.12; z < -0.85; z += r.range(0.24, 0.32)) {
      const q = r.next(), x = X(-hw + 0.28);
      if (q < 0.35) stack(b, x, yy + 0.03, z, r.pick(CERAMIC), r.range(0.15, 0.32), 0.1, q < 0.15);
      else if (q < 0.75) b.at(x, yy + 0.03, z, r.range(-0.15, 0.15), () => bcube(b.use(pl(r.pick([0xc8c0b0, ...PLASTIC]), 0.4)), 0, 0, 0, 0.26, r.range(0.12, 0.3), 0.2, 0.015));
      else { bottle(b, x, yy + 0.03, z - 0.05, r.pick(FOODS), 0.3, 0.05); bottle(b, x + 0.06, yy + 0.03, z + 0.06, r.pick(FOODS), 0.26, 0.05); }
    }
  }
  // Opposite wall.
  const ox = X(hw - 0.3);
  b.use(dull); for (let k = 0; k < 4; k++) b.cube(ox, 0.1 + k * 0.5, -1.85, 0.4, 0.02, 0.7);
  for (const z of [-2.2, -1.5]) b.cube(ox - flip * 0.19, 0, z, 0.03, 1.7, 0.03);
  carton(b, ox, 0.12, -1.85, 0.36, 0.35, 0.5); crate(b, ox, 0.62, -1.85, r.pick(PLASTIC), 0.34, 0.28, 0.5);
  if (PH) { stack(b, ox, 1.12, -2.0, 0xdcdcd2, 0.3, 0.11); turned(b.use(ps(0.6, 0.7)), 'steamer', ox, 1.12, -1.7, 0.32); }
  else for (let k = 0; k < 3; k++) b.use(pl(r.pick([0xc02820, 0xd8b030, 0xd0d0c8, 0x3060a0]), 0.4)).cyl(ox, 1.12, -2.07 + k * 0.22, 0.09, 0.22, 8);
  carton(b, ox, 1.62, -1.85, 0.34, 0.3, 0.5);
  if (PH) {
    // A low shelf of crockery under the notices.
    b.at(X(hw - 0.3), 0, -1.05, -flip * (Math.PI / 2), () => {
      photoRelief(b.use(ps(0.6, 0.85)), 'shelves', -0.4, 0.75, 0.4, 1.15, 0, 0.03, [0.05, 0.02, 0.6, 0.36], 6, 3);
      b.use(dull).box(-0.4, 0.73, -0.22, 0.4, 1.17, 0, 'Zz');
    });
  }
  b.at(X(hw - 0.09), 0, -0.9, -flip * (Math.PI / 2), () => wallFan(b, 2.45));
  g.at(X(hw - 0.09), 0, -1.0, -flip * (Math.PI / 2), () => {
    if (S.side) panel(g, -0.23, 1.2, 0.23, 2.1, 0.015, S.side, 1.3);
    else { panel(g, -0.3, 1.4, -0.05, 1.75, 0.015, decals.notices[5], 0.2); panel(g, 0.02, 1.5, 0.27, 1.85, 0.015, decals.notices[r.pick([0, 7, 3])], 0.2); }
  });

  yield;
  // Front counter leaving a passage on one side.
  lit([0.2, 1, 1.7, s.look === 'fifties' ? 0 : 0.85]);
  const cw = W - 1.05, cx = X(-0.43), top = 0.88, L = cx - cw / 2, Rr = cx + cw / 2;
  const closed = s.look ? s.look !== 'liji' && s.look !== 'jiaji' : r.next() < 0.5;
  steelTable(b, cx, -0.18, cw, 0.85, top, !closed);
  if (closed && PH && s.look !== 'fifties') {
    for (let k = 0; k < 3; k++) photoRelief(b.use(ps(0.4, 0.7)), 'cabinet', L + 0.02 + (k * (cw - 0.04)) / 3, 0.06, L + 0.02 + ((k + 1) * (cw - 0.04)) / 3, top - 0.04, 0.215, 0);
    if (r.next() < 0.25 && !s.look) panel(g, L + 0.08, 0.2, Rr - 0.08, 0.8, 0.23, S.banner, 0.35);
  } else if (!closed && PH) {
    photoRelief(b.use(ps(0.7, 0.8)), 'under', L + 0.04, 0.205, Rr - 0.04, top - 0.04, 0.05, 0.06, flip > 0 ? [0, 0, 1, 1] : [1, 0, 0, 1], 16, 5);
    b.use(dark).box(L + 0.04, 0.205, -0.5, Rr - 0.04, top - 0.04, 0.05, 'ZyY');
  } else if (closed) {
    b.use(s.look === 'fifties' ? pl(0x5a3020, 0.6, PAT.wood) : steel).cube(cx, 0.06, 0.2, cw - 0.04, top - 0.1, 0.03, 'y');
    if (r.next() < 0.25 && !s.look) panel(g, L + 0.08, 0.2, Rr - 0.08, 0.8, 0.23, S.banner, 0.35);
  } else for (let k = 0; k < 4; k++) {
    const x = L + 0.3 + k * 0.48, q = r.next();
    if (q < 0.4) bin(b, x, -0.15, r.pick([0x2a4aa0, 0xb02828, 0x8a8c8c, 0x2a2a2c]), 0.2, 0.5, 0.205);
    else if (q < 0.75) { const c = r.pick(PLASTIC); crate(b, x, 0.205, -0.12, c, 0.42, 0.27, 0.5); crate(b, x, 0.475, -0.12, c, 0.42, 0.27, 0.5); }
    else carton(b, x, 0.205, -0.12, 0.4, 0.36, 0.45, r.range(-0.1, 0.1));
  }
  const px = X(0.33);
  const condiments = (x: number, z: number) => {
    if (PH) { basket(b, x, top, z, 0.26, s.i); return; }
    b.use(pl(r.pick(PLASTIC), 0.5, MP.crate)).cube(x, top, z, 0.3, 0.1, 0.2, 'y');
    for (let k = 0; k < 4; k++) bottle(b, x - 0.1 + k * 0.068, top + 0.05, z, SAUCES[k], 0.2, 0.03);
  };

  if (s.look === 'fifties' || s.look === 'mingfa') {
    if (s.look === 'fifties') {
      // A row of pendant lamps over the coffee counter.
      for (let k = 0; k < 5; k++) {
        const x = -1.15 + k * 0.58;
        b.use(iron).tube([x, 1.72, -0.25], [x, 2.4, -0.25], 0.006, 3);
        b.use({ c: 0xf0b050, e: 2.4, p: 0 }).lathe(x, 1.5, -0.25, [[0.05, 0], [0.11, 0.14], [0.04, 0.22]], 8);
        b.use(iron).cyl(x, 1.71, -0.25, 0.05, 0.04, 8);
      }
      if (PH) { turned(b.use(ps(0.5, 0.75)), 'cups', -0.45, top, -0.35, 0.3, 0.75); basket(b, -0.2, top, -0.35, 0.26, 0, true); }
      else for (let k = 0; k < 5; k++) b.use(white).cyl(-0.45 + k * 0.1, top, -0.35, 0.035, 0.09, 8, 0.045);
      pot(b, 0.4, top, -0.35, 0.14, 0.3); stack(b, -1.25, top, 0.1, 0xdcdcd2, 0.2, 0.09, true);
      for (let k = 0; k < 3; k++) b.use(pl(0x8a1c18, 0.5)).cube(-0.1, top + k * 0.07, 0.05, 0.42, 0.06, 0.32, 'y');
      b.use(pl(0x8a5a30, 0.6, PAT.wood)).cube(-1.0, top, -0.3, 0.6, 0.4, 0.4, 'y');
    } else {
      if (PH) for (let k = 0; k < 3; k++) carriers(b, -1.32 + k * 0.16, 1.75 - (k % 2) * 0.2, -0.55 - k * 0.05, 0);
      else for (let k = 0; k < 6; k++) b.use(pl(0xe4e4e0, 0.6)).lathe(-1.3 + (k % 3) * 0.14, 1.35 - Math.floor(k / 3) * 0.25, -0.5, [[0, 0], [0.08, 0.06], [0.03, 0.24]], 6);
      panel(g, 0.0, top + 0.05, 0.5, top + 1.0, -0.3, S.side!, 1.3);
      b.use(dark).box(-0.02, top, -0.36, 0.52, top + 1.02, -0.31);
      for (let k = 0; k < 4; k++) { const x = -1.4 + (k % 2) * 0.3, y = 1.3 + (k >> 1) * 0.28; panel(g, x, y, x + 0.28, y + 0.26, -0.2, decals.dishes[[13, 11, 16, 14][k]], 1.2); }
      b.use(dark).box(-1.42, 1.28, -0.24, -0.8, 1.86, -0.21);
      pot(b, -0.3, top, -0.35, 0.18, 0.32, 0xc8a878);
      cart(b, 1.05, -0.75, r);
      if (PH) for (let k = 0; k < 4; k++) dish(b, servedAt(s, k)!, -1.2 + k * 0.28, top, 0.05, 0.1, k);
      else for (let k = 0; k < 4; k++) { bowl(b, -1.2 + k * 0.28, top, 0.05, 0.1, 0xdcdcd2); foodDisc(g, -1.2 + k * 0.28, top + 0.05, 0.05, 0.086, S.pics[k % S.pics.length]); }
    }
    if (PH && s.look === 'fifties') for (let k = 0; k < 2; k++) dish(b, foodOf(s.menu[2])!.dish, -0.9 + k * 0.26, top, 0.1, 0.11, k);
    else condiments(-0.75, s.look === 'fifties' ? 0.1 : -0.3);
  } else if (s.look === 'jiaji') {
    // Bunches of rice dumplings either side of a pink photo board.
    b.use(steel).tube([-hw + 0.1, 2.3, 0.05], [hw - 0.1, 2.3, 0.05], 0.012, 4);
    if (PH) [[-1.33, 0.1, 0.16, 14, 0], [-1.07, 0.06, 0.27, 15, 1], [-0.81, 0.1, 0.2, 13, 2], [-1.3, -0.14, 0.56, 10, 3], [0.82, 0.08, 0.2, 14, 0], [1.08, 0.1, 0.28, 15, 1], [1.33, 0.06, 0.15, 13, 3]].forEach(([x, z, dr, n, v]) => bunch(b, x, 2.3, z, dr, n, v, r));
    else for (const x of [-1.3, -1.08, -0.86, -0.66, 0.7, 0.92, 1.12, 1.32]) for (const z of [0.08, -0.15]) dumplings(b, x + (z < 0 ? 0.08 : 0), 2.3 - r.next() * 0.1, z, r, 7);
    if (!PH) dumplings(b, -1.3, 1.75, -0.1, r, 5);
    b.use(dark).box(-0.62, 1.62, 0.1, 0.62, 2.3, 0.14); panel(g, -0.6, 1.64, 0.6, 2.28, 0.15, decals.board!, 1.3);
    glass.quad([-0.6, top, -0.4], [0.6, top, -0.4], [0.6, 1.7, -0.4], [-0.6, 1.7, -0.4]);
    if (PH) { carriers(b, -1.38, 1.4, 0.1, 1); carriers(b, -1.36, 1.45, -0.15, 1); tray(b, g, -0.15, top, 0.05, 0.36, 0.28, r); served = 3; tray(b, g, -0.52, top, 0.02, 0.32, 0.28, r); served = 1; }
    else for (let k = 0; k < 3; k++) b.use(pl(r.pick([0xd84a3a, 0xe08a30]), 0.6)).lathe(-1.38, 1.0 + k * 0.08, 0.1 - k * 0.1, [[0, 0], [0.07, 0.08], [0.02, 0.3]], 6);
    tray(b, g, -0.9, top, 0, 0.4, 0.3, r, cells); pot(b, 0.3, top, -0.3, 0.18, 0.25); stack(b, -0.2, top, -0.35, 0xdcdcd2, 0.25);
    condiments(0.35, 0.1);
  } else if (kind === 'chicken' || kind === 'rice' || kind === 'noodle' || kind === 'snack') {
    const hen = kind === 'chicken', dw = 1.4, dx = cx - flip * 0.3, H = hen ? 0.88 : 0.72, z0 = -0.45, z1 = 0.2;
    b.use(steel);
    for (const a of [-1, 1]) { b.cube(dx + (a * dw) / 2, top, z0, 0.03, H, 0.03); b.beam([dx + (a * dw) / 2, top, z1], [dx + (a * dw) / 2, top + H, z1 - 0.1], 0.03); }
    b.cube(dx, top + H, (z0 + z1 - 0.1) / 2, dw + 0.05, 0.05, z1 - z0 - 0.05);
    b.use({ c: 0xffd090, e: 5, p: 0 }).cube(dx, top + H - 0.03, 0.04, dw - 0.2, 0.03, 0.08);
    glass.quad([dx - dw / 2, top, z1], [dx + dw / 2, top, z1], [dx + dw / 2, top + H, z1 - 0.1], [dx - dw / 2, top + H, z1 - 0.1]);
    for (const a of [-1, 1]) { const x = dx + (a * dw) / 2; glass.quad([x, top, z0], [x, top, z1], [x, top + H, z1 - 0.1], [x, top + H, z0]); }
    const keep = b.light as L4; lit([0.2, 1, 2.5, 0.3]);
    if (hen) {
      for (const [zz, off] of [[-0.06, 0], [-0.34, 0.08]]) {
        b.use(steel).tube([dx - dw / 2, top + 0.82, zz], [dx + dw / 2, top + 0.82, zz], 0.01, 4);
        for (let k = 0; k < 7; k++) {
          const x = dx - 0.6 + off + k * 0.185, y = top + 0.54 + (k % 2) * 0.04;
          b.use(steel).tube([x, top + 0.82, zz], [x, y + 0.15, zz], 0.005, 3);
          if (PH) {
            const n = hungAt(s, k, !!off), slab = n === 'charSiew' || n === 'belly';
            b.at(x, y - 0.15, zz, r.range(-0.3, 0.3), () => { b.use(ps(0.35, 0.8)); if (slab) body(b, n, 0, 0, 0, 0.31, 0.5, 8, 0.6, 4); else bird(b, n, -0.02, 0.28); });
            continue;
          }
          if (off) { b.use(pl(k % 2 ? 0xa8281c : 0xd8b080, 0.3, MP.food)).cube(x, y - 0.12, zz, 0.09, 0.27, 0.035); continue; }
          b.use(pl(s.menu[0][3] === 'duck' ? 0x6a3014 : s.menu[0][3] === 'soy' ? 0x8a4416 : k % 3 === 2 || (s.n % 2 && k > 3) ? 0x9a4c18 : 0xd8c090, 0.25, MP.gloss));
          b.push(x, y, zz, r.range(-0.4, 0.4), 0, 0, [0.9, 1.55, 1.05]).lathe(0, 0, 0, [[0, -0.09], [0.05, -0.075], [0.075, -0.03], [0.072, 0.03], [0.05, 0.07], [0, 0.09]], 10, true).pop();
          b.tube([x, y + 0.11, zz], [x + 0.02, y + 0.19, zz + 0.02], 0.018, 5);
          for (const sd of [-1, 1]) b.push(x + sd * 0.06, y - 0.1, zz + 0.03, 0, 0, sd * 0.3).ball(0, 0, 0, 0.03, 2.3, 6).pop();
        }
      }
      for (let k = 0; k < 4; k++) tray(b, g, dx - 0.51 + k * 0.34, top, -0.12, 0.32, 0.45, r, cells);
    } else {
      b.use(steel).cube(dx, top + 0.34, -0.17, dw, 0.02, 0.52);
      for (const [yy, zz] of [[top, -0.12], [top + 0.36, -0.17]]) for (let k = 0; k < 4; k++) {
        const x = dx - 0.51 + k * 0.34;
        if (PH && kind === 'noodle' && yy === top) for (const o of [-0.13, 0.13]) dish(b, servedAt(s, k * 2 + (o > 0 ? 0 : 1))!, x, yy, zz + o, 0.12, k * 2 + o);
        else if (kind === 'noodle' && yy === top) for (const o of [-0.13, 0.13]) { bowl(b, x, yy, zz + o, 0.125, r.pick(CERAMIC)); heap(b, x, yy + 0.05, zz + o, 0.105, 0.105, 0.08, r.pick([0xe0b040, 0xe8e4d8, 0x4a7a30, 0xc08070])); }
        else tray(b, g, x, yy, zz, 0.32, 0.46, r, cells);
      }
    }
    lit(keep);
    panel(g, dx - 0.5, top + 0.06, dx - 0.38, top + 0.22, z1 + 0.005, decals.notices[1 + (s.n % 2)], 0.5);
    stack(b, px + flip * 0.12, top, 0.1, r.pick(CERAMIC), r.range(0.25, 0.45), 0.1);
    stack(b, px - flip * 0.08, top, 0.12, r.pick(CERAMIC), r.range(0.12, 0.25), 0.08);
    stack(b, px + flip * 0.08, top, -0.3, 0xdcdcd2, 0.25, 0.12, true);
  } else if (drinks) {
    if (PH && kind === 'dessert') for (let k = 0; k < 3; k++) pot(b, X(-1.22 + k * 0.42), top, -0.25, 0.18, 0.28, k ? 0xe0d8c0 : 0xc8a070);
    else for (let k = 0; k < 3; k++) {
      const x = X(-1.22 + k * 0.42), c = [0xe89020, 0x7a4020, 0xb03030, 0xd8d080, 0x6a9a40, 0xd8c8a8][(k + s.n) % 6];
      bcube(b.use(steel), x, top, -0.25, 0.28, 0.16, 0.3, 0.015);
      b.use(pl(c, 0.2, MP.gloss)).lathe(x, top + 0.16, -0.25, [[0.1, 0], [0.12, 0.05], [0.12, 0.28]], 12, true);
      b.use(dark).cyl(x, top + 0.44, -0.25, 0.125, 0.03, 12).cube(x, top + 0.18, -0.11, 0.03, 0.05, 0.06);
    }
    if (kind === 'drink') for (let k = 0; k < 6; k++) b.use(white).cyl(X(-1.3 + k * 0.2), top, 0.12, 0.035, 0.09, 8, 0.045);
    else if (PH) for (let k = 0; k < 5; k++) dish(b, foodOf(s.menu[k % s.menu.length])!.dish, X(-1.3 + k * 0.26), top, 0.12, 0.09, k);
    else for (let k = 0; k < 5; k++) { const x = X(-1.3 + k * 0.26); bowl(b, x, top, 0.12, 0.09, r.pick(CERAMIC)); foodDisc(g, x, top + 0.045, 0.12, 0.077, S.pics[k % S.pics.length], 0.03); }
    if (PH) for (let k = 0; k < 3; k++) turned(b.use(ps(0.5, 0.75)), 'cups', px + flip * 0.08 - 0.1 + k * 0.12, top, -0.3 - (k % 2) * 0.1, 0.3, 0.75);
    else for (let k = 0; k < 4; k++) b.use(pl(0xd0d4d0, 0.3)).lathe(px + flip * 0.08 - 0.07 + (k % 2) * 0.14, top, k > 1 ? -0.4 : -0.25, [[0.04, 0], [0.05, 0.3 + k * 0.05], [0, 0.3 + k * 0.05]], 8);
    if (PH) basket(b, px + flip * 0.08, top, 0.12, 0.24, s.i, true); else condiments(px + flip * 0.08, 0.12);
  } else {
    for (let k = 0; k < 3; k++) {
      const x = X(-1.2 + k * 0.48);
      if (kind === 'spice') { tray(b, g, x, top, -0.33, 0.44, 0.4, r, cells); tray(b, g, x, top, 0.05, 0.42, 0.28, r, cells); continue; }
      pot(b, x, top, -0.33, 0.2, 0.36, kind === 'porridge' ? r.pick([0xe0d8c0, 0xd0c0a0]) : r.pick([0xc8a878, 0x8a5a30]));
      if (PH && k < 2) { r.next(); dish(b, servedAt(s, k)!, x - 0.11, top, 0.1, 0.1, k); dish(b, servedAt(s, k + 2)!, x + 0.11, top, 0.1, 0.1, k + 2); }
      else stack(b, x, top, 0.1, r.pick(CERAMIC), r.range(0.2, 0.4), 0.1);
    }
    if (kind === 'spice') {
      const m = X(-0.72);
      b.use(steel).cube(m, top + 0.55, -0.2, 1.48, 0.03, 0.75);
      for (const a of [-0.72, 0.72]) b.cube(m + a, top, 0.15, 0.03, 0.55, 0.03);
      glass.quad([m - 0.73, top, 0.22], [m + 0.73, top, 0.22], [m + 0.73, top + 0.55, 0.17], [m - 0.73, top + 0.55, 0.17]);
    }
    condiments(px + flip * 0.08, 0.12);
    stack(b, px + flip * 0.08, top, -0.3, r.pick(CERAMIC), 0.4, 0.1);
  }
  // Clutter above and around the counter.
  if (!s.look && kind !== 'drink') {
    const q = r.next();
    if (q < 0.3 && !PH) for (let k = 0; k < 4; k++) dumplings(b, X(-1.3 + k * 0.24), TOP - 0.08, -0.05, r, 5);
    else if (q < 0.7) utensils(b, Math.min(X(-0.2), X(1.3)), Math.max(X(-0.2), X(1.3)), 2.25, -0.7, r);
    else if (PH) { b.use(steel).tube([X(-1.45), 2.3, -0.15], [X(-0.4), 2.3, -0.15], 0.01, 4); for (let k = 0; k < 4; k++) carriers(b, X(-1.3 + k * 0.25), 2.31, -0.15, k + s.i); }
    else for (let k = 0; k < 5; k++) b.use(pl(r.pick([0xe0e0dc, 0xd88a8a, 0xc84a3a, 0x6a8ac0]), 0.6)).lathe(X(-1.3 + k * 0.2), 1.95, -0.05, [[0, 0], [0.07, 0.08], [0.02, 0.3]], 6);
    if (kind === 'soup' || kind === 'noodle' || r.next() < 0.4) pot(b, X(1.1), 0, -0.5, 0.24, 0.6, r.next() < 0.5 ? 0xb08a58 : undefined);
    else cart(b, X(1.05), -0.6, r);
    // Extra things on the counter top beside the display.
    if (PH && kind !== 'soup' && kind !== 'spice' && kind !== 'dessert') basket(b, cx + flip * 0.1, top + (kind === 'chicken' ? 0.93 : 0.77), -0.15, 0.22, s.i, s.i % 2 === 0);
    panel(g, X(-1.0) - 0.12, 0.45, X(-1.0) + 0.12, 0.77, 0.26, decals.notices[r.pick([0, 1, 2, 3, 5])], 0.3);
  }
  lit(null);
  if (s.look !== 'jiaji') {
    const my = 1.9;
    lit([0.25, 1, 0.8, 0.6]);
    b.use(dark).box(-hw + 0.12, my - 0.02, 0.22, hw - 0.12, TOP - 0.02, 0.27);
    panel(g, -hw + 0.14, my, hw - 0.14, TOP - 0.045, 0.285, S.menu, 1.25);
    lit(null);
  }
  if (s.look === 'jiaji') { bcube(b.use(pl(0xc8c8c4, 0.6)), 1.0, 0, 0.5, 0.5, 0.45, 0.36, 0.03); bin(b, -1.25, 0.48, 0x2a2a2c, 0.18, 0.55); }
  else if (s.look === 'fifties') cart(b, -1.05, 0.5, r);
  else if (s.look === 'mingfa') { bin(b, -1.25, 0.5, 0x24306a, 0.2, 0.6); bcube(b.use(pl(0xa8a8a4, 0.6)), 0.75, 0, 0.5, 0.45, 0.6, 0.36, 0.03); }
  else if (!s.look) {
    const q = r.next(), x = X(-1.1);
    if (q < 0.22) { const c = r.pick(PLASTIC); for (let k = 0, n = 2 + Math.floor(r.next() * 2); k < n; k++) crate(b, x, k * 0.28, 0.48, c); }
    else if (q < 0.42) { bin(b, x, 0.5, r.pick([0x2a50a0, 0x7a7c7e, 0xa82a26]), 0.21, 0.6); bin(b, x + flip * 0.45, 0.48, 0x8a8c8c, 0.17, 0.45); }
    else if (q < 0.55) stool(b, X(-0.4), 0.5, r.pick(PLASTIC));
    else if (q < 0.75) cart(b, x + flip * 0.1, 0.5, r);
    else if (q < 0.9) { carton(b, x, 0, 0.48, 0.45, 0.35, 0.35, 0.15); carton(b, x, 0.35, 0.48, 0.4, 0.3, 0.3, -0.1); }
  }
  if (kind !== 'drink' && (s.look === 'jiaji' || r.next() < 0.4) && PH) for (let k = 0; k < 3; k++) carriers(b, X(1.33), 1.85 + k * 0.05, -0.3 - k * 0.22, k + s.i);
  else if (kind !== 'drink' && !PH && (s.look === 'jiaji' || r.next() < 0.4)) for (let k = 0; k < 3; k++) b.use(pl(r.pick([0xe0e0dc, 0xd88a8a, 0x6a8ac0]), 0.6)).lathe(X(1.35), 1.5 + k * 0.05, -0.3 - k * 0.2, [[0, 0], [0.07, 0.08], [0.02, 0.3]], 6);
  if (r.next() < 0.6) b.use(pl(0xa89e88, 0.9, MP.cloth)).cyl(X(1.2), 0, -1.0, 0.22, 0.45, 8, 0.18);
  return done();
}
