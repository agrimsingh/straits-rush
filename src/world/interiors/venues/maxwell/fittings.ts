import type { Rect } from '../../kit/atlas';
import { Batch, PAT, type Surf } from '../../kit/batch';
import { backpack, cable, carrier, drinksCart, hangingBags, napkin, notice, phone, pl, plasticStool, rag, sack, shopTrolley, tote, tubs, umbrella, waterBottle } from './clutter';
import { AISLES, hash, Rng, type Stall, type Table } from './layout';
import { LOOKS } from './looks';
import { seating } from './plan';
import { MP, ZONE } from './shade';
import { curtain, HOOD, SETBACK, shutterFrame, stow } from './shutters';
import { DISHES, meal, pan } from './food';
import { served } from '../../../crowds/shared/served';
import { dishesOf, dishNear, hungOf, traysOf } from './fare';
import { pic, PH, ps, relief, wrap } from './photo';
import { broth, cabinetFront, cartonBox, cups, dish, display, fridge, item, kitchen, openCrate, rack, rail, rims, shelfOfFood, steamer, stockFor, underStock, wallShelves } from './stocked';
import { foot, radialUv, SoftBatch } from './soft';
import type { Decals, SignSet } from './signs';

export const steel: Surf = { c: 0xaeb0b2, r: 0.3, m: 0.92, p: PAT.brushed };
const dull: Surf = { c: 0x8c8c8a, r: 0.45, m: 0.8, p: PAT.brushed };
const iron: Surf = { c: 0x26272a, r: 0.6, m: 0.15, p: MP.iron };
const dark: Surf = { c: 0x3a3836, r: 0.55, m: 0.3 };
const white: Surf = { c: 0xd6d4cc, r: 0.35, p: MP.gloss };
const wallT: Surf = { c: 0xdcd8ce, r: 0.28, p: PAT.walltile };
const pillar: Surf = { c: 0xa39580, r: 0.4, p: PAT.walltile };
const lampW: Surf = { c: 0xf4f8ff, e: 4, p: 0 };
const fascia: Surf = { c: 0x55524e, r: 0.8, p: PAT.plaster };
const plinth: Surf = { c: 0x8a8478, r: 0.85, p: PAT.plaster };

export { pl };
type L4 = [number, number, number, number];

let decals: Decals;
export function useDecals(d: Decals) { decals = d; }

export const panel = (g: Batch, x0: number, y0: number, x1: number, y1: number, z: number, r: Rect, e = 1.6) =>
  g.use({ c: e > 0.6 ? 0x707070 : 0xc8c8c8, r: 0.35, e, p: 0 }).quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], r);

/** Flat round decal. */
function disc(g: Batch, x: number, y: number, z: number, r: number, rect: Rect, turn: number) {
  g.use(pl(0xb0b0b0, 0.5, 0));
  const n = 16, u = (rect[0] + rect[2]) / 2, v = (rect[1] + rect[3]) / 2, hu = (rect[2] - rect[0]) / 2, hv = (rect[3] - rect[1]) / 2;
  const c = g.vert(x, y, z, 0, 1, 0, u, v);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, t = a + turn;
    g.vert(x + Math.cos(t) * r, y, z - Math.sin(t) * r, 0, 1, 0, u + Math.cos(a) * hu, v + Math.sin(a) * hv);
  }
  for (let i = 0; i < n; i++) g.tri(c, c + 1 + i, c + 1 + ((i + 1) % n));
}
const far = (b: Batch) => b instanceof SoftBatch && b.coarse > 0;

const CERAMIC = [0xd8d8d0, 0xd4d4cc, 0x7aa090, 0xc08068, 0x8aa0b8, 0xc8b070];
const PLASTIC = [0x2c4a80, 0x8e2c28, 0x2e6444, 0xb8962a, 0x5a5e62, 0x8a8e92];
const FOODS = [0xa85a20, 0xc88a30, 0x5a7a30, 0x8a2a18, 0xd8b060, 0x6a3a1c, 0xe0d0a0];
const SAUCES = [0xb01c14, 0x1c1008, 0xd8a020, 0x6a2a10];

export function bowl(b: Batch, x: number, y: number, z: number, r: number, c: number) {
  b.use(pl(c, 0.25, MP.gloss)).lathe(x, y, z, [[r * 0.45, 0], [r * 0.85, r * 0.35], [r, r * 0.62], [r * 0.93, r * 0.62], [r * 0.75, r * 0.42], [0, r * 0.4]], 10, true);
}
function stack(b: Batch, x: number, y: number, z: number, c: number, h: number, r = 0.09, flat = false) {
  if (PH) {
    const red = c === 0xc08068 || c === 0xc83a50;
    wrap(b.use(ps(0.4, 0.7, red || c === 0xd8d8d0 || c === 0xd4d4cc || c === 0xdcdcd2 ? 0xffffff : c)), rims(red, h), x, y, z, r * 0.8, r, h, 12);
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
  if (PH) { wrap(b.use(ps(0.5, 0.7)), pic('pot').r, x, y, z, r * 0.98, r, h, 14); b.use(steel).lathe(x, y, z, [[r, h], [r + 0.012, h], [r - 0.01, h], [r - 0.01, h - 0.05]], 14); }
  else b.use(steel).lathe(x, y, z, [[r * 0.98, 0], [r, h], [r + 0.012, h], [r - 0.01, h], [r - 0.01, h - 0.05]], 12);
  b.cube(x - r - 0.03, y + h - 0.07, z, 0.06, 0.02, 0.1).cube(x + r + 0.03, y + h - 0.07, z, 0.06, 0.02, 0.1);
  if (soup === undefined) b.lathe(x, y + h, z, [[r + 0.01, 0], [r * 0.5, 0.04], [0.03, 0.05], [0.03, 0.08], [0, 0.08]], 12);
  else if (PH) { broth(b, x, y + h - 0.05, z, r - 0.01); b.use(steel).tube([x + r * 0.3, y + h - 0.05, z], [x + r + 0.08, y + h + 0.2, z + 0.05], 0.008, 4); }
  else { b.use(pl(soup, 0.15, MP.food)).lathe(x, y + h - 0.05, z, [[r - 0.01, 0], [0, 0]], 12); b.use(steel).tube([x + r * 0.3, y + h - 0.05, z], [x + r + 0.08, y + h + 0.2, z + 0.05], 0.008, 4); }
}
export function bin(b: Batch, x: number, z: number, c: number, r = 0.2, h = 0.5, y = 0) {
  if (PH && y === 0 && hash(x * 3.1 + z) < 0.7) { const blue = (c & 255) > ((c >> 16) & 255) + 40; item(b, blue ? 'bucket' : 'wheelie', x, 0, z, blue ? Math.min(h, 0.45) : Math.min(0.8, h * 1.3), hash(z) - 0.5); foot(b, x, z, r * 0.6, r * 0.6); return; }
  b.use(pl(c, 0.5)).lathe(x, y, z, [[r * 0.8, 0], [r, h], [r + 0.015, h], [r - 0.015, h], [r * 0.82, h * 0.5]], 12);
  b.use(pl(0x2a2a2c, 0.6)).lathe(x, y + h * 0.5, z, [[r * 0.82, 0], [0, 0.02]], 8);
  if (y === 0) foot(b, x, z, r * 0.6, r * 0.6);
}
export function crate(b: Batch, x: number, y: number, z: number, c: number, w = 0.42, h = 0.28, d = 0.32) {
  if (y === 0) foot(b, x, z, w / 2, d / 2);
  if (PH) { openCrate(b, x, y, z, c, w, h, d, pl(c, 0.5)); return; }
  b.use(pl(c, 0.5, MP.crate)).box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, 'yY');
  b.use(pl(c, 0.5)).box(x - w / 2 - 0.008, y + h - 0.03, z - d / 2 - 0.008, x + w / 2 + 0.008, y + h, z + d / 2 + 0.008, 'yY');
  b.use(pl(0x24242a, 0.8)).floor(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y + h - 0.06, 2);
  b.use(pl(c, 0.6)).quad([x - w / 2, y + h - 0.08, z - d / 2 + 0.005], [x + w / 2, y + h - 0.08, z - d / 2 + 0.005], [x + w / 2, y + h, z - d / 2 + 0.005], [x - w / 2, y + h, z - d / 2 + 0.005]);
}
function carton(b: Batch, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0) {
  if (y === 0) foot(b, x, z, w / 2, d / 2);
  if (PH) { b.at(x, y, z, ry, () => cartonBox(b, w, h, d)); return; }
  b.at(x, y, z, ry, () => b.use(pl(0xa07c50, 0.85, MP.card)).cube(0, 0, 0, w, h, d, 'y'));
}
export function steelTable(b: Batch, x: number, z: number, w: number, d: number, h = 0.85, shelf = true) {
  b.use(steel).cube(x, h - 0.04, z, w, 0.04, d);
  if (shelf) b.use(dull).cube(x, 0.18, z, w - 0.05, 0.025, d - 0.05);
  b.use(steel);
  for (const i of [-1, 1]) for (const j of [-1, 1]) { const px = x + i * (w / 2 - 0.03), pz = z + j * (d / 2 - 0.03); b.tube([px, 0, pz], [px, h - 0.04, pz], 0.018, 5); }
}
function heap(b: Batch, x: number, y: number, z: number, rx: number, rz: number, hgt: number, c: number) {
  b.push(x, y, z, 0, 0, 0, [rx, hgt, rz]).use(pl(c, 0.4, MP.food)).lathe(0, 0, 0, [[1, 0], [0.9, 0.5], [0.55, 0.9], [0, 1]], 8, true).pop();
}
/** Shallow steel pan holding food. */
function tray(b: Batch, g: Batch, x: number, y: number, z: number, w: number, d: number, r: Rng, kind: number) {
  if (PH) { display(b, x, y, z, w, d); return; }
  b.use(steel).box(x - w / 2, y, z - d / 2, x + w / 2, y + 0.05, z + d / 2, 'yY');
  if (!far(b)) b.box(x - w / 2 - 0.01, y + 0.045, z - d / 2 - 0.01, x + w / 2 + 0.01, y + 0.055, z + d / 2 + 0.01, 'yY');
  pan(b, g, x, y + 0.01, z, w - 0.01, d - 0.01, kind, new Rng(Math.floor(r.next() * 1e6)), decals.dishes);
}
const PANS: Record<string, number[]> = { chicken: [1, 3, 6, 7], rice: [0, 2, 3, 5, 6, 1, 4, 9], noodle: [5, 7, 3, 0], snack: [8, 5, 3, 8, 6], spice: [4, 1, 9, 0, 3, 6], soup: [7, 3, 9, 5], porridge: [7, 3, 0, 8], dessert: [7, 9, 5, 6] };

/** Upright drinks chiller facing +z. */
function chiller(b: Batch, g: Batch, x: number, z: number, w: number, i: number, c: number) {
  b.use(dark).cube(x, 0, z, w, 1.95, 0.55, 'y');
  panel(g, x - w / 2 + 0.06, 0.25, x + w / 2 - 0.06, 1.72, z + 0.285, decals.fridges[i % 2], 1.1);
  b.use({ c, e: 0.8, p: 0 }).cube(x, 1.76, z + 0.28, w - 0.06, 0.15, 0.02);
  b.use(steel).cube(x + w / 2 - 0.08, 0.9, z + 0.32, 0.02, 0.5, 0.03);
}
function wallFan(b: Batch, y: number) {
  b.use(white).cube(0, y - 0.1, 0.05, 0.08, 0.2, 0.1);
  b.push(0, y, 0.2, 0, 1.9).use(pl(0x6a7078, 0.5)).lathe(0, 0, 0, [[0, -0.06], [0.2, 0], [0, 0.07]], 12).pop();
}

export function table(b: Batch, g: Batch, t: Table, r: Rng) {
  const a = AISLES[t.aisle], taken = seating.get(t) ?? [];
  // Straight iron post on a square concrete plinth, braced in a Y under the top.
  b.use(plinth).cube(t.x, 0, t.z, 0.24, 0.05, 0.24, 'y');
  b.use(iron).lathe(t.x, 0.05, t.z, [[0.1, 0], [0.1, 0.015], [0.06, 0.04], [0.055, 0.66]], 10);
  for (let k = 0; k < 4; k++) {
    const ang = (k * Math.PI) / 2 + Math.PI / 4, c = Math.cos(ang) * t.r * 0.7, s = Math.sin(ang) * t.r * 0.7;
    b.beam([t.x, 0.42, t.z], [t.x + c, 0.71, t.z + s], 0.035, 0.05);
  }
  let from = b.count;
  b.use(pl(t.color, 0.2, MP.top)).lathe(t.x, 0.705, t.z, [[0, 0.005], [t.r - 0.03, 0], [t.r, 0.015], [t.r + 0.004, 0.035], [t.r - 0.012, 0.055], [t.r - 0.03, 0.055], [0, 0.055]], 32, true);
  radialUv(b, from, t.x, t.z, t.r);
  const seat = pl(a.stool, 0.4, MP.top);
  for (const [sx, sz] of t.seats) {
    b.use(iron).lathe(sx, 0, sz, [[0.08, 0], [0.08, 0.015], [0.04, 0.03], [0.038, 0.39], [0.09, 0.42]], 8);
    from = b.count;
    b.use(seat).lathe(sx, 0.415, sz, [[0.09, 0], [0.16, 0.005], [0.17, 0.02], [0.16, 0.04], [0.12, 0.045], [0, 0.04]], 14, true);
    radialUv(b, from, sx, sz, 0.17);
  }
  const y = 0.76, seed = Math.floor(r.next() * 1e6), q = new Rng(seed);
  if (t.bare) {
    // The close reference view: fishball soup on a dark tray, seen from the near edge.
    const rot = Math.atan2(-0.35, -0.85), cx = t.x - 0.38 * 0.36 - 0.02, cz = t.z - 0.925 * 0.36;
    disc(g, t.x + 0.02, y + 0.002, t.z + 0.08, 0.1, decals.sticker, rot);
    b.push(cx, y, cz, rot); g.push(cx, y, cz, rot);
    meal(b, g, 0, q, decals.liners, true);
    b.pop(); g.pop();
    return;
  }
  disc(g, t.x, y + 0.002, t.z, 0.1, decals.sticker, q.next() * 6.3);
  if (q.next() < 0.3) b.at(t.x + q.range(-0.15, 0.15), y, t.z + 0.14, q.next() * 3, () => b.use(pl(q.pick([0xd8d0c0, 0x8aa8c0, 0xc8a0a0]), 0.6)).cube(0, 0, 0, 0.08, 0.025, 0.05, 'y'));
  // Belongings on free stools and under the table.
  if (taken.length) for (let k = 0; k < 4; k++) {
    const [sx, sz] = t.seats[k], dx = (sx - t.x) / (t.r + 0.3), dz = (sz - t.z) / (t.r + 0.3), p = q.next();
    if (!taken.includes(k)) {
      if (p < 0.18) backpack(b, sx, 0.455, sz, q.next() * 6, q);
      else if (p < 0.34) tote(b, sx, 0.455, sz, q.next() * 6, q);
      else if (p < 0.44) carrier(b, sx, 0.455, sz, 1, q);
      else if (p < 0.5) umbrella(b, sx, 0.455, sz, q.next() * 6, q);
    } else if (p < 0.22) {
      const bx = t.x + dx * 0.42 - dz * 0.3, bz = t.z + dz * 0.42 + dx * 0.3;
      backpack(b, bx, 0, bz, Math.atan2(dx, dz), q, -0.15); foot(b, bx, bz, 0.1, 0.1, 0.35, 0.6);
    }
  }
  if (taken.length && q.next() < 0.4) waterBottle(b, t.x + q.range(-0.08, 0.08), y, t.z + 0.04, q);
  // Some empty tables still hold used crockery.
  const places = taken.length ? taken : q.next() < 0.4 ? [Math.floor(q.next() * 4)] : [];
  const first = Math.floor(q.next() * DISHES);
  places.forEach((k, i) => {
    const [sx, sz] = t.seats[k], dx = (sx - t.x) / (t.r + 0.3), dz = (sz - t.z) / (t.r + 0.3);
    const rot = Math.atan2(dx, dz) + q.range(-0.25, 0.25), cx = t.x + dx * t.r * 0.58, cz = t.z + dz * t.r * 0.58;
    b.push(cx, y, cz, rot); g.push(cx, y, cz, rot);
    if (!(taken.length && served.elsewhere)) meal(b, g, (first + i * 3) % DISHES, new Rng(seed + i * 31 + 1), decals.liners, false, PH ? dishNear(t, i) : undefined);
    if (q.next() < 0.35) napkin(b, -0.24, 0, 0.05, q);
    if (taken.length && q.next() < 0.3) phone(b, 0.25, 0, 0.02, q.range(-0.6, 0.6));
    b.pop(); g.pop();
  });
}

function sign(b: Batch, g: Batch, w: number, h: number, y: number, z: number, rect: Rect, arch: boolean, lit: boolean) {
  const pts: [number, number][] = [[-w / 2, 0], [w / 2, 0]];
  const map = (x: number, yy: number): [number, number] => [rect[0] + (x / w + 0.5) * (rect[2] - rect[0]), rect[1] + (yy / h) * (rect[3] - rect[1])];
  if (arch) for (let i = 0; i <= 12; i++) { const u = 1 - i / 6; pts.push([(u * w) / 2, h * (0.6 + 0.4 * Math.sqrt(Math.max(0, 1 - u ** 4)))]); }
  else pts.push([w / 2, h], [-w / 2, h]);
  const rim = pts.map(([x, yy]): [number, number] => [x * 1.015, yy * 1.06 - 0.025]);
  b.push(0, y, z);
  b.use(pl(0x34343a, 0.5)).extrude(rim, -0.2, 0, true).pop();
  g.push(0, y, z + 0.012);
  g.light = [0.1, 1, 1.2, ZONE.stall];
  g.use({ c: lit ? 0x909090 : 0xb8b8b8, r: 0.3, e: lit ? 1.6 : 0.1, p: 0 }).poly(pts, 0, map);
  g.light = null;
  g.pop();
}

/** Stall in its own frame: front edge on z = 0, facing +z, depth running to -z. */
export function stall(b: Batch, g: Batch, glass: Batch, s: Stall, S: SignSet, fg: Batch = g) {
  const r = new Rng(s.n * 104729), W = s.w, hw = W / 2, D = s.d, TOP = 2.4;
  const ry = s.face > 0 ? Math.PI / 2 : -Math.PI / 2;
  const dim = s.n === 53 ? 0.85 : PH && s.n === 54 ? 0.8 : 1;
  const lit = (l: L4 | null) => { b.light = g.light = fg.light = l && l[3] === ZONE.stall ? [l[0], l[1], l[2] * dim, l[3]] : l; };
  const all = fg === g ? [b, g, glass] : [b, g, glass, fg];
  for (const o of all) o.push(s.x, 0, s.z, ry);
  const back = () => { for (const o of all) o.push(0, 0, -SETBACK); }, forth = () => { for (const o of all) o.pop(); };
  const done = () => { lit(null); for (const o of all) o.pop(); };

  b.use(pillar);
  for (const x of [-hw, hw - 0.09]) b.box(x, 0, -0.12, x + 0.09, 3.35, 0.06, 'yY');
  b.use(fascia).box(-hw, TOP, -0.14, hw, 3.35, 0.04, 'xX');
  b.use(pl(0x5e5850, 0.85)).box(-hw, 3.0, -D, hw, 3.12, -0.14, 'xXz');
  shutterFrame(b, s, far(b));
  sign(b, g, W - 0.2, 0.86, TOP, 0.26, S.head, S.arch, s.open);

  const look = LOOKS.get(s.n), has = (f: string) => !!look?.has(f);
  if (!s.open) {
    curtain(b, s, far(b) ? 1 : 0);
    if (r.next() < 0.6) panel(g, 0.25, 1.4, 0.55, 1.8, 0.05, decals.notices[4], 0.1);
    return done();
  }

  const flip0 = r.next() < 0.5 ? 1 : -1, flip = has('f') ? -1 : has('b') || [53, 54].includes(s.n) ? 1 : flip0, X = (x: number) => x * flip;
  const bx = (x: number, y: number, z: number, w: number, h: number, d: number) => b.cube(X(x), y, z, w, h, d, 'y');
  const kind = s.kind, pans = PANS[kind] ?? PANS.rice, P = (i: number) => pans[(i + s.n) % pans.length], drinks = kind === 'drink' || kind === 'dessert';
  const juice = kind === 'drink' && !S.board && /juice|菓汁|果汁/i.test(s.en + s.zh);
  stockFor(s);
  lit([0.1, 0.95, 1.9, ZONE.stall]);
  const wt = r.next() < 0.2 ? pl(0xd8c8a0, 0.3, PAT.walltile) : wallT;
  b.use(s.n === 53 ? pl(0xa88a68, 0.4, PAT.walltile) : wt);
  b.box(-hw, 0, -D, -hw + 0.08, 3.0, -0.1, 'zZyx');
  b.box(hw - 0.08, 0, -D, hw, 3.0, -0.1, 'zZyX');
  b.quad([-hw, 0, -D + 0.05], [hw, 0, -D + 0.05], [hw, 3, -D + 0.05], [-hw, 3, -D + 0.05]);
  b.use(pl(0x8a847a, 0.7)).floor(-hw, -D, hw, 0, 2.95, 4, true);
  b.use(pl(0x6e6254, 0.4, PAT.tile)).floor(-hw, -D, hw, 0, 0.01, 4);
  b.use(lampW).cube(-0.6, 2.88, -1.5, 0.1, 0.06, 1.3).cube(0.7, 2.88, -0.9, 1.2, 0.06, 0.1).cube(0, TOP - 0.12, -0.4, 1.3, 0.05, 0.06);

  // Back of house.
  const bz = -D + 0.38;
  if (PH) {
    kitchen(b, s);
    if (kind === 'drink') fridge(b, glass, X(-1.05), bz + 0.25, 0.7, s.n, [0xa83a30, 0x34508c, 0x3a7a50][s.n % 3]);
    else {
      pot(b, X(0.55), 0.88, bz + 0.02, 0.2, 0.34, s.n % 2 ? undefined : 0xc8a070);
      if (s.n % 3) item(b, 'cooker', X(-0.3), 0.88, bz, 0.34); else pot(b, X(-0.3), 0.88, bz, 0.22, 0.4);
      // A real shelf stands in front of the photographed wall.
      b.at(X(0.1), 0, -D + 0.2, 0, () => wallShelves(b, s.n + 300, 1.2, [1.62], 0.26));
    }
  } else if (drinks) {
    for (let i = 0; i < 2; i++) {
      const x = X(-1.0 + i * 0.8);
      b.use(dark).cube(x, 0, bz - 0.05, 0.76, 2.05, 0.55, 'y');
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
  // Prep bench on one side with loaded shelves above.
  lit([0.12, 0.92, 1.8, ZONE.stall]);
  const sxp = X(-hw + 0.38);
  steelTable(b, sxp, -1.62, 0.52, 1.2, 0.88);
  for (let k = 0; k < 2; k++) crate(b, sxp, 0.205, -1.9 + k * 0.56, r.pick(PLASTIC), 0.36, 0.3, 0.45);
  tray(b, fg, sxp, 0.88, -1.98, 0.34, 0.4, r, drinks ? 5 : P(0));
  b.use(pl(0x9a7048, 0.6, PAT.wood)).cyl(sxp, 0.88, -1.53, 0.2, 0.1, 12);
  stack(b, sxp, 0.88, -1.18, r.pick(CERAMIC), 0.35);
  if (PH) {
    b.at(X(-hw + 0.09), 0, -1.62, flip * (Math.PI / 2), () => wallShelves(b, s.n, 1.3, [1.55, 2.0], 0.34));
    // The front of this wall, seen down the aisle.
    b.at(X(-hw + 0.09), 0, -0.6, flip * (Math.PI / 2), () => rail(b, s.n, 0.7, 2.15));
    stockFor(s);
  } else for (const yy of [1.55, 2.0]) {
    b.use(steel); bx(-hw + 0.27, yy, -1.62, 0.36, 0.03, 1.26);
    for (let z = -2.12; z < -0.85; z += r.range(0.24, 0.32)) {
      const q = r.next(), x = X(-hw + 0.28);
      if (z > -1.1) { r.next(); r.next(); continue; }
      if (q < 0.35) stack(b, x, yy + 0.03, z, r.pick(CERAMIC), r.range(0.15, 0.32), 0.1, q < 0.15);
      else if (q < 0.75) b.use(pl(r.pick([0xc8c0b0, ...PLASTIC]), 0.4)).cube(x, yy + 0.03, z, 0.26, r.range(0.12, 0.3), 0.2, 'y');
      else { bottle(b, x, yy + 0.03, z - 0.05, r.pick(FOODS), 0.3, 0.05); bottle(b, x + 0.06, yy + 0.03, z + 0.06, r.pick(FOODS), 0.26, 0.05); }
    }
  }
  // Opposite wall.
  const ox = X(hw - 0.3);
  if (PH && !drinks && (s.n === 46 || (!look && s.n % 3 === 0))) fridge(b, glass, X(hw - 0.42), -1.95, 0.64, s.n, [0xa83a30, 0x34508c, 0x3a7a50][s.n % 3]);
  else if (PH) b.at(X(hw - 0.09), 0, -1.9, -flip * (Math.PI / 2), () => rack(b, s.n, 0.8, [0.12, 0.62, 1.12, 1.62, 2.05]));
  else if (!drinks && (s.n === 46 || (!look && s.n % 3 === 0))) chiller(b, g, X(hw - 0.42), -1.9, 0.64, s.n, [0xa83a30, 0x34508c, 0x3a7a50][s.n % 3]);
  else {
    b.use(dull); for (let k = 0; k < 4; k++) b.cube(ox, 0.1 + k * 0.5, -1.85, 0.4, 0.02, 0.7);
    for (const z of [-2.2, -1.5]) b.cube(ox - flip * 0.19, 0, z, 0.03, 1.7, 0.03);
    carton(b, ox, 0.12, -1.85, 0.36, 0.35, 0.5); crate(b, ox, 0.62, -1.85, r.pick(PLASTIC), 0.34, 0.28, 0.5);
    for (let k = 0; k < 3; k++) b.use(pl(r.pick([0xa83a30, 0xc0a048, 0xc8c8c0, 0x3a5a8a]), 0.4)).cyl(ox, 1.12, -2.07 + k * 0.22, 0.09, 0.22, 8);
    carton(b, ox, 1.62, -1.85, 0.34, 0.3, 0.5);
  }
  b.at(X(hw - 0.09), 0, -0.9, -flip * (Math.PI / 2), () => wallFan(b, 2.45));
  if (PH) b.at(X(hw - 0.09), 0, S.side ? -0.58 : -0.85, -flip * (Math.PI / 2), () => {
    // Dress the wall beside the passage, which faces people walking down the aisle.
    const w = S.side ? 0.75 : 1.2;
    if (s.n % 3 === 1) { rail(b, s.n + 100, w, 2.0); wallShelves(b, s.n + 200, w, [1.1], 0.26); }
    else wallShelves(b, s.n + 200, w, [1.15, 1.6, 2.05], 0.28);
  });
  g.at(X(hw - 0.09), 0, -1.22, -flip * (Math.PI / 2), () => {
    if (S.side) panel(g, -0.23, 1.2, 0.23, 2.1, 0.015, S.side, 1.3);
    else if (!PH) { panel(g, -0.3, 1.4, -0.05, 1.75, 0.015, decals.notices[5], 0.2); panel(g, 0.02, 1.5, 0.27, 1.85, 0.015, decals.notices[r.pick([0, 7, 3])], 0.2); }
  });

  // Front counter leaving a passage on one side, set back behind the shutter line.
  back();
  lit([0.2, 1, 1.7, ZONE.stall]);
  const cw = W - 1.05, cx = X(-0.43), top = 0.88, L = cx - cw / 2, Rr = cx + cw / 2;
  const closed0 = !S.board && r.next() < 0.5, closed = look ? has('c') || has('g') || (!has('o') && closed0) : closed0;
  steelTable(b, cx, -0.18, cw, 0.85, top, !closed);
  foot(b, cx, -0.15, cw / 2, 0.38, 0.6, 0.55);
  if (PH && closed) {
    cabinetFront(b, L + 0.02, Rr - 0.02, 0.06, top - 0.04, 0.215);
    if (S.banner) panel(g, L + 0.08, 0.2, Rr - 0.08, 0.8, 0.23, S.banner, 0.35);
  } else if (PH && s.n !== 46 && s.n % 3 !== 0) underStock(b, s.n, L + 0.04, Rr - 0.04, 0.205, top - 0.04, 0.08);
  else if (closed) {
    b.use(dark).cube(cx, 0, 0.17, cw - 0.06, 0.08, 0.03, 'y');
    b.use(!look && r.next() < 0.2 ? pl(r.pick([0x8a2a22, 0x2a4a70, 0x3a6a48, 0xb8b0a0]), 0.5) : steel).cube(cx, 0.06, 0.2, cw - 0.04, top - 0.1, 0.03, 'y');
    if (S.banner) panel(g, L + 0.08, 0.2, Rr - 0.08, 0.8, 0.23, S.banner, 0.35);
  } else for (let k = 0; k < 4; k++) {
    const x = L + 0.3 + k * 0.48, q = r.next();
    if (s.n === 46) { const c = k === 3 ? 0x2448a0 : 0x2a2a2c; crate(b, x, 0.205, -0.12, c, 0.44, 0.26, 0.5); crate(b, x, 0.465, -0.12, c, 0.44, 0.26, 0.5); continue; }
    if (q < 0.4) bin(b, x, -0.15, r.pick([0x2a4aa0, 0xb02828, 0x8a8c8c, 0x2a2a2c]), 0.2, 0.5, 0.205);
    else if (q < 0.75) { const c = r.pick(PLASTIC); crate(b, x, 0.205, -0.12, c, 0.42, 0.27, 0.5); crate(b, x, 0.475, -0.12, c, 0.42, 0.27, 0.5); }
    else if (q < 0.88) carton(b, x, 0.205, -0.12, 0.4, 0.36, 0.45, r.range(-0.1, 0.1));
    else sack(b, x, 0.205, -0.12, r.range(-0.3, 0.3), r);
  }
  const px = X(0.33), tint = [0xffffff, 0xd8b890, 0xa8a8a8][s.n % 3];
  const condiments = (x: number, z: number) => {
    if (PH) { item(b, s.n % 2 ? 'sauces' : 'jars', x, top, z, 0.22, 0.2 * flip, tint); return; }
    b.use(pl(r.pick(PLASTIC), 0.5, MP.crate)).cube(x, top, z, 0.3, 0.1, 0.2, 'y');
    for (let k = 0; k < 4; k++) bottle(b, x - 0.1 + k * 0.068, top + 0.05, z, SAUCES[k], 0.2, 0.03);
  };

  if (S.board) {
    const bw = look ? 0.45 : 0.62, x = cx - flip * (cw / 2 - bw);
    b.use(dark).box(x - bw, top, 0.1, x + bw, HOOD - 0.02, 0.2, 'y');
    panel(g, x - bw + 0.03, top + 0.03, x + bw - 0.03, HOOD - 0.05, 0.215, S.board, s.n === 46 ? 1.7 : 1.4);
    const fx = cx + flip * (bw + 0.02);
    if (s.n === 46) {
      for (let k = 0; k < 3; k++) crate(b, -0.3, top + k * 0.16, 0.05, 0xc8a040, 0.4, 0.16, 0.3);
      pot(b, 0.1, top, -0.3, 0.2, 0.4, 0xc8b890);
      condiments(0.2, 0.12);
      for (let k = 0; k < 2; k++) tray(b, fg, 0.45, top, -0.35 + k * 0.25, 0.2, 0.22, r, P(k));
      stack(b, 0.45, top, 0.14, 0xd8d8d0, 0.25, 0.08);
      if (PH) { item(b, 'boxes', -0.3, top + 0.48, 0.05, 0.26); item(b, 'caddy', -0.3, top, -0.4, 0.24); }
    } else {
      tray(b, fg, fx - flip * 0.25, top, 0.02, 0.4, 0.36, r, P(0)); tray(b, fg, fx + flip * 0.18, top, 0.02, 0.4, 0.36, r, P(1));
      stack(b, fx - flip * 0.3, top, -0.38, r.pick(CERAMIC), 0.36); stack(b, fx - flip * 0.08, top, -0.38, r.pick(CERAMIC), 0.26);
      condiments(fx + flip * 0.25, -0.38);
    }
  } else if (kind === 'chicken' || kind === 'rice' || kind === 'noodle' || kind === 'snack' || kind === 'spice') {
    const hung = PH ? hungOf(s) : [], hen = kind === 'chicken' || hung.length > 0, dw = 1.4, dx = cx - flip * 0.3, H = hen ? 0.88 : 0.72, z0 = -0.45, z1 = 0.2;
    b.use(steel);
    for (const a of [-1, 1]) { b.cube(dx + (a * dw) / 2, top, z0, 0.03, H, 0.03); b.beam([dx + (a * dw) / 2, top, z1], [dx + (a * dw) / 2, top + H, z1 - 0.1], 0.03); }
    b.cube(dx, top + H, (z0 + z1 - 0.1) / 2, dw + 0.05, 0.05, z1 - z0 - 0.05);
    b.use({ c: 0xffd8a0, e: 4, p: 0 }).cube(dx, top + H - 0.03, 0.04, dw - 0.2, 0.03, 0.08);
    if (has('g')) { b.use(dark).cube(dx, top, z1, dw, 0.42, 0.02); panel(g, dx - dw / 2, top + 0.02, dx + dw / 2, top + 0.4, z1 + 0.02, S.menu!, s.n === 53 ? 2.0 : 1.2); }
    glass.quad([dx - dw / 2, top, z1], [dx + dw / 2, top, z1], [dx + dw / 2, top + H, z1 - 0.1], [dx - dw / 2, top + H, z1 - 0.1]);
    for (const a of [-1, 1]) { const x = dx + (a * dw) / 2; glass.quad([x, top, z0], [x, top, z1], [x, top + H, z1 - 0.1], [x, top + H, z0]); }
    const keep = b.light as L4; lit([0.2, 1, 2.5, ZONE.lit]);
    if (hen) {
      for (const [zz, off] of [[-0.06, 0], [-0.34, 0.08]]) {
        b.use(steel).tube([dx - dw / 2, top + 0.82, zz], [dx + dw / 2, top + 0.82, zz], 0.01, 4);
        for (let k = 0; k < 7; k++) {
          const x = dx - 0.6 + off + k * 0.185, y = top + 0.54 + (k % 2) * 0.04;
          if (PH) {
            // Only what this stall sells, the signature in front, hung at uneven heights.
            const n = off && hung.length > 1 ? hung[1 + (k % (hung.length - 1))] : k % 4 === 3 && hung.length > 1 ? hung[1] : hung[0];
            const hh = n === 'duck' ? 0.34 : n === 'belly' ? 0.24 : 0.28 + r.range(-0.01, 0.02), hy = top + 0.78 - r.range(0, 0.07) - (off ? 0.03 : 0), hx = x + r.range(-0.02, 0.02);
            b.use(steel).tube([hx, top + 0.82, zz], [hx, hy - 0.02, zz], 0.005, 3); item(b, n, hx, hy - hh, zz, hh, r.range(-0.5, 0.5)); continue;
          }
          b.use(steel).tube([x, top + 0.82, zz], [x, y + 0.15, zz], 0.005, 3);
          if (off) { b.use(pl(k % 2 ? 0xa8281c : 0xd8b080, 0.3, MP.food)).cube(x, y - 0.12, zz, 0.09, 0.27, 0.035); continue; }
          b.use(pl(k % 3 === 2 || (s.n % 2 && k > 3) ? 0x9a4c18 : 0xd8c090, 0.25, MP.gloss));
          b.push(x, y, zz, r.range(-0.4, 0.4), 0, 0, [0.9, 1.55, 1.05]).lathe(0, 0, 0, [[0, -0.09], [0.05, -0.075], [0.075, -0.03], [0.072, 0.03], [0.05, 0.07], [0, 0.09]], 10, true).pop();
          b.tube([x, y + 0.11, zz], [x + 0.02, y + 0.19, zz + 0.02], 0.018, 5);
          for (const sd of [-1, 1]) b.push(x + sd * 0.06, y - 0.1, zz + 0.03, 0, 0, sd * 0.3).ball(0, 0, 0, 0.03, 2.3, 6).pop();
        }
      }
      if (PH) shelfOfFood(b, dx - 0.67, dx + 0.67, top, -0.12, 0.46);
      else for (let k = 0; k < 4; k++) tray(b, fg, dx - 0.51 + k * 0.34, top, -0.12, 0.32, 0.45, r, P(k));
    } else {
      b.use(steel).cube(dx, top + 0.34, -0.17, dw, 0.02, 0.52);
      if (PH) { shelfOfFood(b, dx - 0.67, dx + 0.67, top, -0.12, 0.47); shelfOfFood(b, dx - 0.67, dx + 0.67, top + 0.36, -0.17, 0.47); }
      else for (const [yy, zz] of [[top, -0.12], [top + 0.36, -0.17]]) for (let k = 0; k < 4; k++) {
        const x = dx - 0.51 + k * 0.34;
        if (!PH && kind === 'noodle' && yy === top) for (const o of [-0.13, 0.13]) { bowl(b, x, yy, zz + o, 0.125, r.pick(CERAMIC)); heap(b, x, yy + 0.05, zz + o, 0.105, 0.105, 0.06, r.pick([0xc8a050, 0xd8d4c8, 0x4a7a30, 0xb08070])); }
        else tray(b, fg, x, yy, zz, 0.32, 0.46, r, P(k + (yy > top ? 2 : 0)));
      }
    }
    lit(keep);
    if (!has('g')) panel(g, dx - 0.5, top + 0.06, dx - 0.38, top + 0.22, z1 + 0.005, decals.notices[1 + (s.n % 2)], 0.5);
    stack(b, px + flip * 0.12, top, 0.1, r.pick(CERAMIC), r.range(0.25, 0.45), 0.1);
    if (PH) item(b, ['sauces', 'caddy', 'jars'][s.n % 3], px - flip * 0.1, top, 0.1, 0.22, 0, tint);
    else if (s.n % 2) { b.use(pl(r.pick(PLASTIC), 0.5, MP.crate)).cube(px - flip * 0.1, top, 0.12, 0.18, 0.1, 0.18, 'y'); for (let k = 0; k < 3; k++) bottle(b, px - flip * 0.1 + (k - 1) * 0.055, top + 0.05, 0.12, SAUCES[k], 0.2, 0.026); }
    else stack(b, px - flip * 0.08, top, 0.12, r.pick(CERAMIC), r.range(0.12, 0.25), 0.08);
    stack(b, px + flip * 0.08, top, -0.3, 0xdcdcd2, 0.25, 0.12, true);
  } else if (drinks) {
    const own = PH ? dishesOf(s).filter((d) => d !== 'kayaToast') : [];
    for (let k = 0; k < 3; k++) {
      const x = X(-1.22 + k * 0.42), c = [0xe89020, 0x7a4020, 0xb03030, 0xd8d080, 0x6a9a40, 0xd8c8a8][(k + s.n) % 6];
      if (own.length && s.n === 57) { pot(b, x, top, -0.3, 0.18, 0.32, c); continue; }
      if (own.length && (k > 0 || kind === 'dessert')) { display(b, x, top, -0.25, 0.4, 0.4); continue; }
      b.use(steel).cube(x, top, -0.25, 0.28, 0.16, 0.3, 'y');
      b.use(pl(c, 0.2, MP.gloss)).lathe(x, top + 0.16, -0.25, [[0.1, 0], [0.12, 0.05], [0.12, 0.28]], 12, true);
      b.use(dark).cyl(x, top + 0.44, -0.25, 0.125, 0.03, 12).cube(x, top + 0.18, -0.11, 0.03, 0.05, 0.06);
    }
    if (PH && own.length) shelfOfFood(b, Math.min(X(-1.42), X(-0.2)), Math.max(X(-1.42), X(-0.2)), top, 0.1, 0.24);
    else if (PH) { if (juice) item(b, 'oranges', X(-1.15), top, 0.1, 0.2); else if (dishesOf(s).includes('kayaToast')) for (let k = 0; k < 3; k++) dish(b, 'kayaToast', X(-1.25 + k * 0.4), top, 0.1, k * 2); }
    else if (kind === 'drink' && s.n !== 33) for (let k = 0; k < 13; k++) b.use(pl(k < 8 ? 0xe08018 : k < 11 ? 0x5a8a28 : 0xd8c030, 0.4)).ball(X(-1.35 + (k % 7) * 0.09 + (k > 6 ? 0.045 : 0)), top + 0.04, k > 6 ? 0.06 : 0.14, 0.042, 1, 8);
    else for (let k = 0; k < 5; k++) { const x = X(-1.3 + k * 0.26); bowl(b, x, top, 0.12, 0.09, r.pick(CERAMIC)); heap(b, x, top + 0.04, 0.12, 0.075, 0.075, 0.04, [0xd8d0b8, 0x6a2a20, 0x8aa060, 0xd0a040, 0x4a3030][k]); }
    if (PH && s.n === 57) for (let k = 0; k < 2; k++) stack(b, px + flip * 0.08, top, -0.22 - k * 0.22, k ? 0xd8d8d0 : 0xc08068, 0.3);
    else if (PH) for (let k = 0; k < 3; k++) cups(b, px + flip * 0.08 - 0.1 + k * 0.11, top, -0.3 - (k % 2) * 0.12, 0.32);
    else for (let k = 0; k < 4; k++) b.use(pl(0xd0d4d0, 0.3)).lathe(px + flip * 0.08 - 0.07 + (k % 2) * 0.14, top, k > 1 ? -0.4 : -0.25, [[0.04, 0], [0.05, 0.3 + k * 0.05], [0, 0.3 + k * 0.05]], 8);
    condiments(px + flip * 0.08, 0.12);
  } else {
    for (let k = 0; k < 3; k++) {
      const x = X(-1.2 + k * 0.48);
      pot(b, x, top, -0.33, 0.2, 0.36, kind === 'porridge' ? r.pick([0xd8d0b8, 0xc8b898]) : r.pick([0xc0a078, 0x8a5a30]));
      if (s.n !== 54) tray(b, fg, x, top, 0.08, 0.42, 0.28, r, P(k));
    }
    if (s.n !== 54) {
      // Lit sneeze guard over the ingredient pans.
      const m = X(-0.72);
      b.use(steel).cube(m, top + 0.62, -0.15, 1.46, 0.03, 0.7);
      for (const a of [-0.72, 0.72]) b.cube(m + a, top, 0.18, 0.03, 0.62, 0.03);
      b.use({ c: 0xffe0b0, e: 4, p: 0 }).cube(m, top + 0.6, 0.1, 1.2, 0.02, 0.06);
      glass.quad([m - 0.72, top, 0.24], [m + 0.72, top, 0.24], [m + 0.72, top + 0.62, 0.19], [m - 0.72, top + 0.62, 0.19]);
    }
    if (s.n === 54) {
      b.use(dark).cube(-0.5, top, 0.2, 0.5, 0.62, 0.02); panel(g, -0.74, top + 0.01, -0.26, top + 0.61, 0.225, decals.self, 0.6);
      tray(b, fg, -1.15, top, 0.08, 0.5, 0.28, r, 8);
      for (let k = 0; k < 3; k++) stack(b, 0.05 + k * 0.2, top, 0.1, [0xc83a50, 0xd8b020, 0x3a6ab0][k], 0.3, 0.09);
    } else condiments(px + flip * 0.08, 0.12);
    stack(b, px + flip * 0.08, top, -0.3, r.pick(CERAMIC), 0.4, 0.1);
  }
  if (PH) {
    // Extra stock crowding the counter.
    const disp = !S.board && ['chicken', 'rice', 'noodle', 'snack', 'spice'].includes(kind);
    if (disp) {
      const dx = cx - flip * 0.3, ty = top + (kind === 'chicken' ? 0.93 : 0.77);
      if (kind !== 'chicken' && !hungOf(s).length) { item(b, ['boxes', 'caddy', 'boxes'][s.n % 3], dx - 0.4, ty, -0.25, 0.2); if (s.n % 2) cups(b, dx + 0.3, ty, -0.3, 0.2); else item(b, 'jars', dx + 0.3, ty, -0.3, 0.2); }
    }
    if ([62, 72, 92].includes(s.n)) steamer(b, X(-hw + 0.38), 0.98, -1.53 + SETBACK, 0.3);
  }
  forth(); lit(null);
  if (S.menu && !has('l') && (!S.board || has('t') || has('b'))) {
    // Menu strip hung under the housing, inside the shutter line.
    const my = 1.86, mt = HOOD - 0.02, m0 = S.board ? -hw + 1.05 : -hw + 0.2, m1 = hw - 0.2;
    lit([0.1, 1, 1.2, ZONE.stall]);
    b.use(dark).box(m0 - 0.02, my - 0.02, -0.1, m1 + 0.02, HOOD, -0.06);
    panel(g, m0, my, m1, mt, -0.05, S.menu, s.n === 46 ? 1.7 : 1.4);
    lit(null);
  }
  if (has('l')) {
    lit([0.1, 1, 1.2, ZONE.stall]);
    for (let k = 0; k < 8; k++) {
      const lx = -hw + 0.35 + k * ((W - 0.7) / 7);
      b.use(dark).cube(lx, HOOD - 0.12, -0.1, 0.03, 0.12, 0.03);
      b.use({ c: 0xffc070, e: 5, p: 0 }).ball(lx, HOOD - 0.16, -0.1, 0.045, 1.2, 6);
    }
    lit(null);
  }
  const loose = b.count;
  const q2 = new Rng(s.n * 7717 + 5);
  if (s.n === 46) {
    if (PH) item(b, 'tubs', -1.15, 0, 0.5, 0.75); else for (let k = 0; k < 2; k++) b.use(pl(0xc4c6c0, 0.4, MP.gloss)).cube(-1.15, k * 0.3, 0.5, 0.55, 0.28, 0.4, 'y');
    bin(b, -0.55, 0.52, 0x34508c, 0.2, 0.55); carton(b, 0.0, 0, 0.5, 0.45, 0.4, 0.35, 0.1);
    foot(b, -1.15, 0.5, 0.27, 0.2);
    shopTrolley(b, 1.0, 0.5, 0.3, new Rng(3));
  } else if (s.n === 53 || s.n === 54) {
    for (let k = 0; k < (s.n === 53 ? 2 : 1); k++) {
      const x = s.n === 53 ? 0.5 + k * 0.5 : -1.1;
      if (PH) { item(b, 'wheelie', x, 0, 0.52, 0.62, k * 0.2); foot(b, x, 0.52, 0.2, 0.18); continue; }
      b.use(pl(0x8e9092, 0.5)).cube(x, 0, 0.52, 0.4, 0.55, 0.36, 'y'); b.use(pl(0x74767a, 0.5)).cube(x, 0.55, 0.52, 0.42, 0.05, 0.38, 'y'); foot(b, x, 0.52, 0.2, 0.18);
    }
  } else if (s.n === 66) {
    // Rack of teal trays beside the passage.
    if (PH) { for (const y of [0.22, 0.77, 1.32]) { b.use(steel).cube(-0.6, y - 0.02, 0.5, 0.6, 0.02, 0.42); item(b, 'trayStack', -0.6, y, 0.5, 0.24); } } else for (const y of [0.2, 0.75, 1.3]) { b.use(steel).cube(-0.6, y, 0.5, 0.6, 0.02, 0.42); for (let k = 0; k < 8; k++) b.use(pl(k % 2 ? 0x1c9a8a : 0x188a7c, 0.4, MP.gloss)).cube(-0.6, y + 0.02 + k * 0.03, 0.5, 0.42, 0.028, 0.32, 'y'); }
    b.use(steel); for (const i of [-1, 1]) for (const j of [-1, 1]) b.cube(-0.6 + i * 0.29, 0, 0.5 + j * 0.2, 0.02, 1.3, 0.02);
    foot(b, -0.6, 0.5, 0.3, 0.2);
    bin(b, 0.0, 0.52, 0x34508c, 0.2, 0.55); crate(b, 0.5, 0, 0.5, 0x8a8c8c);
  } else if (juice) {
    // Coconuts and sugar cane beside the juice stalls.
    crate(b, X(-1.0), 0, 0.5, 0x3a6a3a, 0.62, 0.3, 0.4);
    for (let k = 0; k < 6; k++) b.use(pl(0x6a8a34, 0.4, MP.gloss)).ball(X(-1.2 + (k % 3) * 0.2), 0.34, 0.41 + Math.floor(k / 3) * 0.18, 0.1, 1.15, 8);
    bin(b, X(-0.3), 0.5, 0x55585a, 0.18, 0.45);
    for (let k = 0; k < 10; k++) { const a = k * 2.4, d = 0.04 + (k % 3) * 0.04; b.use(pl(k % 2 ? 0x8a8448 : 0x6a4a3a, 0.5, MP.cane)).tube([X(-0.3) + Math.cos(a) * d, 0.2, 0.5 + Math.sin(a) * d], [X(-0.3) + Math.cos(a) * d * 1.8, 1.3 + r.next() * 0.3, 0.4 + Math.sin(a) * 0.06], 0.016, 5); }
  } else {
    // Tubs, buckets and boxes crowded against the counter.
    const zc = 0.5;
    if ((PH ? kind === 'drink' : drinks) && q2.next() < 0.6) drinksCart(b, X(-1.05), 0.52, 0, q2);
    else for (let k = 0, n = 2 + (q2.next() < 0.45 ? 1 : 0); k < n; k++) {
      const x = X(-1.2 + k * 0.52), q = q2.next();
      if (q < 0.2) { const c = q2.pick(PLASTIC); b.at(x, 0, zc, q2.range(-0.2, 0.2), () => { for (let j = 0, m = 1 + Math.floor(q2.next() * 3); j < m; j++) crate(b, j * 0.015, j * 0.28, 0, c); }); }
      else if (q < 0.4) bin(b, x, zc, q2.pick([0x34508c, 0x7a7c7e, 0x983a30, 0x3a6a50]), q2.range(0.18, 0.22), q2.range(0.4, 0.65));
      else if (q < 0.55) { carton(b, x, 0, zc, 0.45, 0.35, 0.35, q2.range(-0.2, 0.2)); if (q2.next() < 0.6) carton(b, x, 0.35, zc, 0.4, 0.3, 0.3, -0.1); }
      else if (q < 0.72) { tubs(b, x, 0, zc, 1 + Math.floor(q2.next() * 3), q2); foot(b, x, zc, 0.22, 0.16); }
      else if (q < 0.82) { sack(b, x, 0, zc, 0.2, q2, true); sack(b, x, 0.16, zc, -0.1, q2, true); foot(b, x, zc, 0.25, 0.16); }
      else if (q < 0.9) shopTrolley(b, x, zc, q2.range(-0.6, 0.6), q2);
      else if (PH) { item(b, q < 0.95 ? 'wheelie' : 'trayStack', x, 0, zc, 0.7, q2.range(-0.3, 0.3)); foot(b, x, zc, 0.2, 0.18); }
      else { b.use(pl(0x8e9092, 0.5)).cube(x, 0, zc, 0.4, 0.55, 0.36, 'y'); b.use(pl(0x74767a, 0.5)).cube(x, 0.55, zc, 0.42, 0.05, 0.38, 'y'); foot(b, x, zc, 0.2, 0.18); }
    }
    if (q2.next() < 0.35) plasticStool(b, X(1.3), 0.55, q2.pick(PLASTIC), q2.next() * 3);
  }
  stow(b, s, loose);
  if (r.next() < 0.6) sack(b, X(1.2), 0, -1.2, 1.4, q2);
  // Working clutter: bags on hooks, rags, cables, notices and a small lantern at each end of the sign.
  lit([0.15, 1, 1.5, ZONE.stall]);
  if (!S.board && !look && q2.next() < 0.55) for (let k = 0; k < 3; k++) {
    const lx = cx - 0.7 + k * 0.7;
    b.use(pl(0x1c1c1c, 0.6)).tube([lx, 2.9, -0.55], [lx, 1.98, -0.55], 0.005, 3);
    b.use({ c: 0xffe2b0, e: 5, p: 0 }).ball(lx, 1.94, -0.55, 0.04, 1.2, 6);
  }
  if (q2.next() < 0.8 && !PH) hangingBags(b, X(hw - 0.25), 1.75, -0.45, q2);
  back();
  if (q2.next() < 0.5) rag(b, cx - flip * q2.range(0.0, 0.8), top, 0.25, q2);
  if (q2.next() < 0.5) carrier(b, X(0.75), 0, -0.85, 1.3, q2);
  b.use(pl(0x1c1c1c, 0.6));
  cable(b, [-hw + 0.1, 2.75, -0.6], [hw - 0.1, 2.8, -0.9 - q2.next()], 0.25);
  cable(b, [X(hw - 0.1), 2.4, -0.9], [X(hw - 0.1), 1.1, -1.35], 0.08, 0.006, 3);
  b.use(pl(0xd0cec6, 0.5)).cube(X(hw - 0.1), 1.05, -1.35, 0.03, 0.09, 0.14);
  if (PH) item(b, 'caddy', cx + flip * (cw / 2 - 0.1), top, -0.08, 0.22, 0, tint);
  else if (q2.next() < 0.6) { // Cutlery caddy.
    const kx = cx + flip * (cw / 2 - 0.07), kz = -0.08;
    b.use(pl(q2.pick(PLASTIC), 0.5)).cyl(kx, top, kz, 0.045, 0.12, 8);
    b.use(pl(0x6a8a70, 0.5)); for (let k = 0; k < 5; k++) b.tube([kx, top + 0.1, kz], [kx + Math.cos(k * 1.3) * 0.045, top + 0.24, kz + Math.sin(k * 1.3) * 0.045], 0.006, 3);
  }
  lit(null);
  if (q2.next() < 0.6 && !look) {
    // Notices clipped to the end of the counter.
    const nx = cx + flip * (cw / 2 - 0.16);
    b.use(dull).cube(nx, 0.5, 0.25, 0.3, 0.36, 0.01);
    notice(g, nx - 0.06, 0.7, 0.258, 0.15, 0.2, decals.notices[q2.pick([0, 1, 2, 3, 6])], q2.range(-0.06, 0.06));
    notice(g, nx + 0.08, 0.64, 0.261, 0.12, 0.16, decals.notices[7], q2.range(-0.08, 0.08));
  }
  forth();
  if (hash(s.n * 2.3) < 0.6) for (const k of [-1, 1]) { b.use(dark).cube(k * (hw - 0.06), 2.39, 0.33, 0.02, 0.02, 0.16); lantern(b, k * (hw - 0.06), 2.27, 0.4, 0.3, 2.4); }
  return done();
}

/** Coarse stand-in for a distant stall. Its sign and menu stay in the shared sign mesh. */
export function stallProxy(b: Batch, s: Stall) {
  b.at(s.x, 0, s.z, s.face > 0 ? Math.PI / 2 : -Math.PI / 2, () => {
    const hw = s.w / 2;
    b.use(fascia).box(-hw, 2.4, -s.d, hw, 3.35, 0.25, 'xXz');
    if (s.open) {
      b.light = [0.1, 0.9, 1.7, ZONE.stall];
      const l = -hw + 0.05, zb = -s.d + 0.1;
      b.use(wallT).quad([l, 0, 0], [l, 0, zb], [l, 2.4, zb], [l, 2.4, 0]).quad([-l, 0, zb], [-l, 0, 0], [-l, 2.4, 0], [-l, 2.4, zb]);
      if (PH) {
        kitchen(b, s, true);
        b.at(l, 0, -1.4, Math.PI / 2, () => relief(b, 'shelfA', -1.1, 0.9, 1.1, 2.3, 0.05, 0));
        b.at(-l, 0, -1.4, -Math.PI / 2, () => relief(b, 'shelfB', -1.1, 0.6, 1.1, 2.3, 0.05, 0));
        relief(b, 'under', -hw + 0.1, 0, hw - 0.9, 0.9, 0.2 - SETBACK, 0);
        const t = traysOf(s)[0];
        if (t) for (let k = 0; k < 3; k++) relief(b, `t_${t}`, -hw + 0.2 + k * 0.45, 0.9, -hw + 0.6 + k * 0.45, 1.1, 0.1 - SETBACK, 0, [0, 0.2, 1, 0.7]);
      } else {
        b.quad([-hw, 0, -s.d + 0.1], [hw, 0, -s.d + 0.1], [hw, 2.4, -s.d + 0.1], [-hw, 2.4, -s.d + 0.1]);
        b.use(dull).box(-hw + 0.1, 0, -s.d + 0.1, hw - 0.1, 1.2, -s.d + 0.7, 'yz');
        b.use(steel).box(-hw + 0.1, 0, -0.6 - SETBACK, hw - 0.9, 0.9, 0.2 - SETBACK, 'yz');
        b.use(pl(0x8a6a48, 0.6)).box(-hw + 0.2, 0.9, -0.4 - SETBACK, hw - 1.6, 1.05, 0.1 - SETBACK, 'yz');
      }
      b.light = null;
    }
    curtain(b, s, 2);
  });
}

const L_BODY: Surf = { c: 0xc8281c, r: 0.7, e: 0.9, p: MP.lantern }, L_GOLD: Surf = { c: 0xd0a030, r: 0.5, e: 0.4, p: 0 }, L_CORD: Surf = { c: 0x300000 };
export function lantern(b: Batch, x: number, y: number, z: number, s = 1, hang: number = y + 0.9) {
  b.use(L_CORD).tube([x, y + 0.2 * s, z], [x, hang, z], 0.006, 3);
  const n = s < 0.5 ? 3 : 5, prof: [number, number][] = [];
  for (let i = 0; i <= n; i++) { const t = -1.2 + (i / n) * 2.4; prof.push([Math.cos(t) * 0.26 * s, Math.sin(t) * 0.22 * s]); }
  b.use(L_BODY).lathe(x, y, z, prof, s < 0.5 ? 6 : 10, true);
  b.use(L_GOLD).lathe(x, y - 0.24 * s, z, [[0, 0], [0.1 * s, 0], [0.1 * s, 0.05 * s]], 6).lathe(x, y + 0.19 * s, z, [[0.1 * s, 0], [0.1 * s, 0.05 * s], [0, 0.05 * s]], 6);
  b.lathe(x, y - 0.5 * s, z, [[0.035 * s, 0], [0.012 * s, 0.26 * s]], 4);
}
