/** Modelled trays and hawker dishes for tabletops and counters. */
import type { Rect } from '../../kit/atlas';
import type { Batch, Surf } from '../../kit/batch';
import { pl } from './clutter';
import { Rng } from './layout';
import { vessel } from './fare';
import { lathed, leafSheet, PH, pic, ps, serving } from './photo';
import { MP } from './shade';
import { dish, liner as patterned } from './stocked';
import { SoftBatch } from './soft';

const coarse = (b: Batch) => b instanceof SoftBatch && b.coarse > 0;
const F = (c: number, r = 0.4) => pl(c, r, MP.food);
const G = (c: number, r = 0.25) => pl(c, r, MP.gloss);

/** Rounded rectangle outline in xz. */
function outline(w: number, d: number, r: number, n: number): [number, number][] {
  const p: [number, number][] = [];
  for (let q = 0; q < 4; q++) {
    const cx = (q === 0 || q === 3 ? 1 : -1) * (w / 2 - r), cz = (q < 2 ? 1 : -1) * (d / 2 - r);
    for (let i = 0; i <= n; i++) { const a = (q + i / n) * Math.PI / 2; p.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
  }
  return p;
}

/** Serving tray with rounded corners and a raised lip. Returns the height of its bed. */
export function servingTray(b: Batch, g: Batch, w: number, d: number, c: number, liner?: Rect) {
  b.use(G(c, 0.4));
  if (coarse(b)) { b.cube(0, 0, 0, w, 0.015, d, 'y'); return 0.015; }
  const O = outline(w, d, 0.045, 3), N = O.length;
  const ring = (k: number, y: number, ny: number, out: number) => {
    const o = b.count;
    for (const [x, z] of O) { const l = Math.hypot(x, z); b.vert(x * k, y, z * k, (x / l) * out, ny, (z / l) * out, x, z); }
    return o;
  };
  const rings = [ring(0.93, 0, 0, 1), ring(1, 0.022, 0.3, 1), ring(0.975, 0.024, 1, 0), ring(0.92, 0.006, 0.6, -1)];
  for (let j = 0; j < 3; j++) for (let i = 0; i < N; i++) {
    const a = rings[j] + i, e = rings[j] + ((i + 1) % N), f = a + N, h = e + N;
    b.tri(a, f, h); b.tri(a, h, e);
  }
  const bed = ring(0.92, 0.006, 1, 0), mid = b.vert(0, 0.006, 0, 0, 1, 0, 0, 0);
  for (let i = 0; i < N; i++) b.tri(mid, bed + ((i + 1) % N), bed + i);
  if (liner) {
    const x = w * 0.4, z = d * 0.36, y = 0.0075;
    g.use(pl(0xb4b4b4, 0.8, 0)).quad([-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z], liner);
  }
  return 0.008;
}

/** Deep noodle bowl. Returns the height of the soup line. */
export function deepBowl(b: Batch, x: number, y: number, z: number, r: number, c: number, seg = 14) {
  b.use(G(c)).lathe(x, y, z, [[r * 0.5, 0], [r * 0.52, r * 0.1], [r * 0.82, r * 0.32], [r, r * 0.68], [r * 0.95, r * 0.7], [r * 0.8, r * 0.4], [r * 0.5, r * 0.16], [0, r * 0.14]], seg, true);
  return y + r * 0.56;
}
export function dishPlate(b: Batch, x: number, y: number, z: number, r: number, c = 0xd8d8d0, seg = 14) {
  b.use(G(c)).lathe(x, y, z, [[r * 0.6, 0], [r * 0.85, r * 0.1], [r, r * 0.16], [r * 0.97, r * 0.18], [r * 0.7, r * 0.07], [0, r * 0.06]], seg, true);
  return y + r * 0.07;
}
const pool = (b: Batch, x: number, y: number, z: number, r: number, s: Surf, seg = 12) => b.use(s).lathe(x, y, z, [[r, 0], [0, 0]], seg);
function lump(b: Batch, x: number, y: number, z: number, rx: number, h: number, rz: number, s: Surf, ry = 0, seg = 7) {
  b.push(x, y, z, ry, 0, 0, [rx, h, rz]).use(s).lathe(0, 0, 0, [[1, 0], [0.85, 0.55], [0.45, 0.92], [0, 1]], seg, true).pop();
}
/** A curved leaf lying from (x,z) along angle a. */
function leaf(b: Batch, x: number, y: number, z: number, a: number, len: number, wid: number, lift: number, s: Surf) {
  const c = Math.cos(a), n = Math.sin(a), o = b.count, N = 4;
  b.use(s);
  for (let i = 0; i <= N; i++) {
    const t = i / N, w = wid * Math.sin(Math.PI * (0.08 + t * 0.9)), h = y + lift * Math.sin(t * 2.4);
    const px = x + c * len * t, pz = z + n * len * t;
    b.vert(px - n * w, h + w * 0.35, pz + c * w, n * 0.4, 1, -c * 0.4, t * len, 0);
    b.vert(px, h, pz, 0, 1, 0, t * len, wid);
    b.vert(px + n * w, h + w * 0.35, pz - c * w, -n * 0.4, 1, c * 0.4, t * len, wid * 2);
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < 2; j++) { const k = o + i * 3 + j; b.tri(k, k + 4, k + 1); b.tri(k, k + 3, k + 4); }
}
function spoon(b: Batch, x: number, y: number, z: number, a: number) {
  b.push(x, y, z, a, -0.22);
  b.use(G(0xdedcd4)).lathe(0, 0, 0, [[0.008, 0], [0.02, 0.01], [0, 0.004]], 8).beam([0, 0.008, 0.015], [0, 0.018, 0.1], 0.016, 0.005);
  b.pop();
}
function sticks(b: Batch, x: number, y: number, z: number, a: number, c = 0x3c6a50) {
  b.at(x, y, z, a, () => { b.use(pl(c, 0.4)); for (const o of [0, 0.014]) b.tube([o, 0, -0.11], [o + 0.006, 0.004, 0.11], 0.0035, 3); });
}
function saucer(b: Batch, x: number, y: number, z: number, c: number) {
  b.use(G(0xdcdad2)).lathe(x, y, z, [[0.02, 0], [0.035, 0.022], [0.032, 0.022], [0.026, 0.014]], 10);
  pool(b, x, y + 0.015, z, 0.027, G(c, 0.15), 10);
}
function cup(b: Batch, x: number, y: number, z: number, c: number) {
  b.use(G(c, 0.2)).lathe(x, y, z, [[0.03, 0], [0.04, 0.11], [0, 0.105]], 10);
  b.use(G(0xc8ccc8, 0.2)).lathe(x, y + 0.11, z, [[0.04, 0], [0.043, 0.03]], 10);
  b.use(pl(0xd8d4c8)).tube([x, y + 0.1, z], [x + 0.02, y + 0.19, z + 0.01], 0.004, 3);
}

/** Fishball soup with greens. `fine` adds the detail seen in close-up. */
export function fishballSoup(b: Batch, x: number, y: number, z: number, r: Rng, c = 0x8e1e18, fine = false) {
  const R = fine ? 0.11 : 0.1, s = deepBowl(b, x, y, z, R, c, fine ? 36 : 14);
  pool(b, x, s, z, R * 0.9, pl(0x8a7448, 0.12, MP.broth), fine ? 32 : 12);
  if (coarse(b)) return;
  lump(b, x - 0.01, s - 0.012, z, 0.06, 0.02, 0.055, pl(0xc8a860, 0.4, MP.noodle), 0, fine ? 14 : 7);
  const balls = fine ? 6 : 3;
  for (let i = 0; i < balls; i++) {
    const a = i * 1.3 + 0.4, d = (0.05 + (i % 2) * 0.018) * (R / 0.1);
    b.use(G(0xd6d0c0, 0.35)).ball(x + Math.cos(a) * d, s - 0.002, z + Math.sin(a) * d, 0.016, 1, fine ? 14 : 6);
  }
  const leaves = fine ? 16 : 4;
  for (let i = 0; i < leaves; i++) {
    const a = r.range(1.6, 5.4), d = r.range(0.0, 0.025);
    leaf(b, x + Math.cos(a) * d + 0.01, s + 0.004 + i * 0.0008, z + Math.sin(a) * d, a + r.range(-0.5, 0.5), r.range(0.06, 0.08), r.range(0.016, 0.024), r.range(0.006, 0.018), F(r.pick([0x6a9a30, 0x84aa3c, 0x5a8a2c]), 0.3));
  }
  if (fine) {
    for (let i = 0; i < 14; i++) { const a = r.next() * 6.3, d = r.range(0.03, 0.08); b.use(F(i % 3 ? 0x4a7a2a : 0x7a4a20)).cube(x + Math.cos(a) * d, s, z + Math.sin(a) * d, 0.006, 0.002, 0.005, 'y'); }
    for (let i = 0; i < 3; i++) lump(b, x + 0.03 - i * 0.03, s - 0.002, z + 0.06 - i * 0.01, 0.02, 0.008, 0.012, F(0xd8c8b0), i, 8);
  }
  spoon(b, x + 0.03, s - 0.002, z + 0.01, 1.4);
}

function dumpling(b: Batch, x: number, y: number, z: number, c: number, a: number) {
  b.push(x, y, z, a, 0, 0, [0.03, 0.026, 0.018]).use(F(c)).lathe(0, 0, 0, [[0.8, 0], [1, 0.35], [0.6, 0.8], [0.1, 1.05]], 7, true).pop();
}

export const DISHES = 8;

/** Close-up fishball soup laid out as in the reference photograph: lettuce heaped left of centre, fishballs around it, spoon to the right. */
function closeSoup(b: Batch, g: Batch, tc: number) {
  const y = servingTray(b, g, 0.42, 0.32, tc), x = -0.02, z = 0.03, R = 0.115, h = 0.078, s = y + h - 0.014;
  patterned(b, 0.37, 0.27, y);
  b.use(G(0xa8241c)).lathe(x, y, z, [[0.055, 0], [0.06, 0.01], [0.085, 0.028], [0.104, 0.05], [R, h - 0.004], [R - 0.002, h], [R - 0.007, h - 0.002], [R - 0.016, h - 0.022]], 72, true);
  serving(b.use(ps(0.3, 0.9)), 'broth', x, s, z, R - 0.011, () => 0, 0, 2, 48, 0.4, 0.95);
  const ball: [number, number][] = [];
  for (let i = 0; i <= 8; i++) { const a = -0.6 + (i / 8) * (Math.PI / 2 + 0.6); ball.push([Math.cos(a) * 0.019, Math.sin(a) * 0.016]); }
  b.use(ps(0.35, 0.7, 0xfff4e4));
  for (const [bx, bz] of [[-0.074, 0.022], [-0.025, 0.074], [0.05, 0.064], [0.07, 0.022], [0.012, -0.005], [0.03, -0.068], [-0.064, -0.045]]) lathed(b, pic('fishball').r, x + bx, s - 0.005, z + bz, ball, 20);
  // Lettuce spread over the left and front of the bowl, as in the photograph.
  const leaves: [string, number, number, number, number, number, number][] = [
    ['leafB', 0.0, -0.01, -2.6, 0.08, 0.002, 0.006], ['leafB', 0.0, 0.0, -2.0, 0.085, 0.003, 0.008], ['leafB', 0.01, -0.02, -3.0, 0.07, 0.003, 0.006],
    ['leafB', -0.02, 0.02, 0.7, 0.07, 0.004, 0.01], ['leafA', 0.0, 0.0, -1.2, 0.09, 0.005, 0.012],
    ['leafA', -0.02, -0.01, 0.45, 0.1, 0.008, 0.014], ['leafA', -0.01, 0.0, -0.45, 0.09, 0.009, 0.014],
    ['leafA', 0.015, 0.0, -1.6, 0.085, 0.012, 0.02], ['leafA', 0.01, 0.005, -0.9, 0.08, 0.014, 0.022],
  ];
  leaves.forEach(([n, lx, lz, a, len, up, lift], i) => {
    b.use(ps(0.4, 0.85)).at(x + lx, s + up, z + lz, a, () => leafSheet(b, n, len, len * 0.8, lift, 0.006, i * 1.7));
  });
  b.push(x + 0.05, s + 0.002, z - 0.03, 1.7, -0.12);
  b.use(G(0xdedcd4)).lathe(0, 0, 0, [[0.01, 0], [0.022, 0.01], [0.02, 0.011], [0, 0.005]], 20, true).beam([0, 0.008, 0.015], [0, 0.014, 0.095], 0.018, 0.005);
  b.pop();
}

function photoMeal(b: Batch, g: Batch, name: string, r: Rng, onTray: boolean, tc: number, liner: Rect | undefined) {
  const y = onTray ? servingTray(b, g, 0.4, 0.3, tc, liner) : 0, x = -0.06, v = vessel(name);
  const top = dish(b, name, x, y, 0, r.next() * 6.3);
  if (coarse(b)) return;
  if (name === 'chickenRice' || name === 'soyChickenRice') {
    saucer(b, 0.11, y, 0.08, 0xb02a14);
    const s = deepBowl(b, 0.12, y, -0.05, 0.05, 0xd8d6cc, 10); pool(b, 0.12, s, -0.05, 0.045, pl(0x9a8458, 0.12, MP.broth), 10);
    return;
  }
  if (v === 'plate') sticks(b, 0.075, y + 0.005, 0, 0.1); else if (v !== 'basket') spoon(b, x + 0.035, top - 0.006, 0.02, 1.2);
  if (v === 'small') return;
  if (r.next() < 0.7) cup(b, 0.135, y, -0.05, r.pick([0x8a5a34, 0x5a2e18, 0xc8b070, 0xc8842a, 0x3a1a10, 0xb8c8a0]));
  else saucer(b, 0.125, y, 0.07, r.pick([0xa82a14, 0x2a140a]));
}
export function meal(b: Batch, g: Batch, kind: number, r: Rng, liners: Rect[], fine = false, name?: string) {
  const trays = [0x2a2624, 0x5a3a2c, 0x3a6a4c, 0x8a342c, 0x4a3a5a, 0x2c4a6a];
  const onTray = kind !== 7 && (fine || r.next() < 0.8);
  const tc = fine ? 0x26262a : r.pick(trays), liner = !fine && r.next() < 0.6 ? r.pick(liners) : undefined;
  if (PH) { if (fine) closeSoup(b, g, tc); else if (name) photoMeal(b, g, name, r, onTray, tc, liner); return; }
  const y = onTray ? servingTray(b, g, 0.4, 0.3, tc, liner) : 0;
  const x = -0.06, drink = r.pick([0x8a5a34, 0x5a2e18, 0xc8b070, 0xc8842a, 0x3a1a10, 0xb8c8a0]);
  const far = coarse(b);
  switch (kind) {
    case 0: fishballSoup(b, fine ? -0.02 : x, y, fine ? 0.03 : 0, r, fine ? 0xa8241c : r.pick([0x8e1e18, 0xd8d6cc, 0x6a9a84]), fine); break;
    case 1: { // Chicken rice.
      const p = dishPlate(b, x, y, 0, 0.115, r.pick([0xd8d8d0, 0x8aa8c0]));
      lump(b, x - 0.035, p, -0.02, 0.045, 0.04, 0.045, pl(0xd8ccb0, 0.6, MP.grain));
      if (far) break;
      const meat = r.next() < 0.5 ? 0xd8c098 : 0x9a5424;
      for (let i = 0; i < 4; i++) b.push(x + 0.02 + i * 0.016, p + 0.012, 0.01, 0.3, 0, 0.5).use(F(meat, 0.3)).cube(0, 0, 0, 0.012, 0.022, 0.06).pop();
      for (let i = 0; i < 3; i++) b.use(F(0x7a9a50)).lathe(x - 0.04 + i * 0.022, p + 0.002, 0.055, [[0.016, 0], [0.016, 0.005], [0, 0.005]], 7);
      saucer(b, 0.11, y, 0.08, 0xb02a14);
      const s = deepBowl(b, 0.12, y, -0.05, 0.05, 0xd8d6cc, 10); pool(b, 0.12, s, -0.05, 0.045, pl(0x9a8458, 0.12, MP.broth), 10);
      return;
    }
    case 2: { // Fried noodles.
      const p = dishPlate(b, x, y, 0, 0.115);
      lump(b, x, p, 0, 0.08, 0.035, 0.075, pl(r.pick([0x6a4020, 0xb8842e, 0x8a5a2a]), 0.35, MP.noodle), r.next() * 3, 9);
      if (far) break;
      leaf(b, x - 0.03, p + 0.03, 0, 0.5, 0.06, 0.015, 0.004, F(0x3e6a28));
      leaf(b, x + 0.01, p + 0.03, 0.02, 2.5, 0.05, 0.013, 0.004, F(0x4e7a2c));
      lump(b, x + 0.07, p, 0.05, 0.014, 0.014, 0.014, F(0x6a8a2a), 0, 5);
      sticks(b, 0.07, y + 0.005, 0, 0.1);
      break;
    }
    case 3: { // Laksa or curry.
      const s = deepBowl(b, x, y, 0, 0.1, r.pick([0xd8d6cc, 0x2a2a2c]));
      pool(b, x, s, 0, 0.09, pl(0xb85a1e, 0.2, MP.broth));
      if (far) break;
      lump(b, x, s - 0.01, 0, 0.05, 0.018, 0.05, pl(0xd8b070, 0.4, MP.noodle));
      lump(b, x + 0.03, s, 0.02, 0.022, 0.014, 0.016, F(0xd8c8a0), 0.4);
      lump(b, x - 0.035, s, -0.02, 0.02, 0.015, 0.02, F(0xa8702a), 1);
      lump(b, x + 0.01, s, -0.045, 0.025, 0.012, 0.012, F(0xd86a40), 0.2);
      spoon(b, x + 0.04, s, 0.02, 1.2);
      break;
    }
    case 4: { // Bamboo steamer and dumplings.
      b.use(pl(0xb89a68, 0.7, 7)).lathe(x + 0.1, y, -0.01, [[0.085, 0], [0.085, 0.06], [0.078, 0.06], [0.078, 0.03], [0, 0.03]], 14);
      const p = dishPlate(b, x - 0.05, y, 0, 0.085);
      if (far) break;
      for (let i = 0; i < 5; i++) { const a = i * 1.57; lump(b, x + 0.1 + (i < 4 ? Math.cos(a) * 0.04 : 0), y + 0.03, -0.01 + (i < 4 ? Math.sin(a) * 0.04 : 0), 0.02, 0.026, 0.02, F(0xd8ccb4), a, 6); }
      for (let i = 0; i < 4; i++) dumpling(b, x - 0.08 + (i % 2) * 0.06, p, i < 2 ? -0.025 : 0.025, 0xb88440, i * 0.7);
      saucer(b, 0.15, y, 0.09, 0x2a140a);
      return;
    }
    case 5: { // Economy rice.
      const p = dishPlate(b, x, y, 0, 0.12, 0xd8d8d0);
      lump(b, x - 0.02, p, 0.02, 0.055, 0.035, 0.05, pl(0xdedad0, 0.6, MP.grain));
      if (far) break;
      lump(b, x + 0.045, p, -0.02, 0.035, 0.03, 0.035, F(r.pick([0x7a3a18, 0xa84a1c, 0x5a3018])));
      lump(b, x - 0.03, p, -0.05, 0.035, 0.025, 0.025, F(0x4a7028), 0.3);
      lump(b, x + 0.04, p, 0.05, 0.03, 0.015, 0.025, F(0xd0a040), 1);
      saucer(b, 0.11, y, 0.09, 0x9a2a14);
      break;
    }
    case 6: { // Porridge with dough fritters.
      const s = deepBowl(b, x, y, 0, 0.095, r.pick([0xc0a040, 0xb04a5a, 0x4a6a9a]));
      lump(b, x, s - 0.008, 0, 0.088, 0.016, 0.088, pl(0xd8d2c0, 0.5, MP.grain), 0, 10);
      if (far) break;
      for (let i = 0; i < 5; i++) b.use(F(i % 2 ? 0x4a7a2a : 0x8a5a2a)).cube(x + r.range(-0.04, 0.04), s + 0.006, r.range(-0.04, 0.04), 0.012, 0.004, 0.01, 'y');
      b.use(F(0xb8803a)).tube([0.08, y + 0.015, -0.08], [0.1, y + 0.015, 0.08], 0.015, 6).tube([0.105, y + 0.015, -0.08], [0.125, y + 0.015, 0.08], 0.015, 6);
      spoon(b, x + 0.03, s, 0.02, 0.8);
      return;
    }
    default: { // Kopi and toast.
      const p = dishPlate(b, x, y, 0.02, 0.09);
      b.at(x, p, 0.02, 0.4, () => { for (let i = 0; i < 2; i++) b.use(F(0xa87038, 0.6)).cube(i * 0.05 - 0.025, 0, 0, 0.045, 0.03, 0.09, 'y'); });
      b.use(G(0xd8d6cc)).lathe(0.1, y, -0.03, [[0.06, 0.004], [0, 0.008]], 10).lathe(0.1, y + 0.008, -0.03, [[0.025, 0], [0.038, 0.06], [0.034, 0.06]], 10);
      pool(b, 0.1, y + 0.06, -0.03, 0.034, G(0x7a4a28, 0.15), 10);
      return;
    }
  }
  if (!fine && r.next() < 0.7) cup(b, 0.13, y, -0.05, drink);
  else if (!fine) saucer(b, 0.12, y, 0.07, r.pick([0xa82a14, 0x2a140a]));
}

/** A heaped portion of cooked food filling a counter pan. The photographed surface is draped over a mound. */
export function pan(b: Batch, g: Batch, x: number, y: number, z: number, w: number, d: number, kind: number, r: Rng, photos: Rect[]) {
  const look: [number, number, number, number][] = [
    [0x7a3a1a, 2, 0x4a6a28, 0.06], [0xc8a868, 6, 0x6a8a30, 0.07], [0x5a3420, 4, 0xc8b080, 0.07], [0x4a6e2a, 15, 0xa82a18, 0.06],
    [0xb06a22, 20, 0x8a4a20, 0.01], [0xc89a40, 3, 0x4a7a2a, 0.07], [0xa83a1c, 5, 0xd0a040, 0.06], [0xd0c8b4, 21, 0x8a5a2a, 0.07],
    [0xb8803a, 24, 0xc89a50, 0.03], [0x6a2a18, 0, 0xc8b090, 0.04],
  ];
  const [c, cell, acc, rise] = look[kind % look.length], seed = r.next() * 10;
  if (coarse(b)) { b.use(F(c)).floor(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y + 0.035, 2); return; }
  const [u0, v0, u1, v1] = photos[cell], N = 5, o = g.count, flip = seed > 5;
  g.use(pl(0xc8c8c8, 0.45, 0));
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const s = i / N, t = j / N, u = s - 0.5, v = t - 0.5, edge = Math.max(Math.abs(u), Math.abs(v)) * 2;
    const h = 0.03 + (1 - edge * edge) * rise + (rise > 0.02 ? 0.01 * Math.sin(seed + i * 2.1 + j * 1.3) : 0);
    g.vert(x + u * w, y + h, z + v * d, u * 0.9, 1, v * 0.9, u0 + (u1 - u0) * (flip ? t : s), v0 + (v1 - v0) * (flip ? s : t));
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = o + j * (N + 1) + i; g.tri(k, k + N + 1, k + N + 2); g.tri(k, k + N + 2, k + 1); }
  const n = kind % 10 === 8 ? 7 : 4;
  for (let i = 0; i < n; i++) {
    const px = x + r.range(-0.3, 0.3) * w, pz = z + r.range(-0.3, 0.3) * d, a = r.next() * 3, py = y + 0.025 + rise * 0.8;
    if (kind % 10 === 8) b.push(px, py + 0.012, pz, a, 0, Math.PI / 2).use(F(i % 2 ? c : acc)).lathe(0, -0.05, 0, [[0, 0], [0.018, 0], [0.018, 0.1], [0, 0.1]], 6).pop();
    else lump(b, px, py, pz, r.range(0.018, 0.03), r.range(0.012, 0.022), r.range(0.015, 0.025), F(i % 2 ? c : acc), a, 5);
  }
}
