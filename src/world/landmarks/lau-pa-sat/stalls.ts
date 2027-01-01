// Shared parts of a hawker stall front, built in a frame whose front faces +z.
import { rng, type Surface } from '../_kit/kit';
import { N_BLADES, N_SIGNS, backUV, bladeUV, menuFor, panelUV, priceUV, signUV, stripFor, stripUV, type UV } from './atlas';
import type { Geo, P3 } from './geo';
import type { Look } from './look';

export type Rand = () => number;
/** Stable 0..1 value for a number. */
export const jit = (v: number) => { const s = Math.sin(v * 12.9898 + 4.1) * 43758.5453; return s - Math.floor(s); };

/** Lit box sign with a dark casing. */
export function lightbox(g: Geo, L: Look, x0: number, x1: number, y0: number, y1: number, z: number, r: UV, glow = 1, depth = 0.12) {
  g.set(0.9);
  g.soft(L.black, x0 - 0.03, y0 - 0.03, z - depth, x1 + 0.03, y1 + 0.03, z, 'zZ');
  g.set(glow);
  g.rectZ(L.sign, x0 - 0.03, x1 + 0.03, y0 - 0.03, y1 + 0.03, z, r);
}

/** Lit name board at its true 4:1 aspect, fitted inside the given rectangle. */
export function nameBoard(g: Geo, L: Look, x0: number, x1: number, y0: number, y1: number, z: number, i: number, glow = 1, depth = 0.12) {
  const w = Math.min(x1 - x0, (y1 - y0) * 4) / 2, h = w / 4, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  lightbox(g, L, cx - w, cx + w, cy - h, cy + h, z, signUV(i), glow, depth);
}

/** Modelled counter front between x0 and x1, its face at z. */
export function counter(g: Geo, L: Look, x0: number, x1: number, z: number, id: number, rich: boolean, depth = 0.6) {
  const m = L.counters[id % L.counters.length], alt = L.counters[(id + 4) % L.counters.length], style = id % 4, w = x1 - x0;
  g.set(1.15);
  g.box(L.black, x0 + 0.02, 0, z - depth, x1 - 0.02, 0.14, z - 0.08, 'yz');
  g.box(m, x0, 0.12, z - depth, x1, 0.92, z - 0.03, 'yz');
  if (g.lod > 0) { g.box(L.topDark, x0, 0.92, z - depth, x1, 0.98, z + 0.08, 'z'); return; }
  const y0 = 0.16, y1 = 0.88;
  if (style === 0) { // vertical battens
    const step = rich ? 0.11 : 0.2;
    for (let x = x0 + 0.06; x < x1 - 0.05; x += step) { g.tint = 0.85 + 0.15 * jit(x * 7 + id); g.box(alt, x - 0.035, y0, z - 0.03, x + 0.035, y1, z + 0.01, 'yYz'); }
  } else if (style === 1) { // framed panels
    const n = Math.max(2, Math.round(w / 0.9)), pw = w / n;
    for (let i = 0; i < n; i++) {
      const a = x0 + i * pw + 0.07, b = a + pw - 0.14;
      g.tint = 0.88 + 0.12 * jit(i + id * 3);
      g.soft(alt, a, y0 + 0.05, z - 0.03, b, y1 - 0.05, z, 'z', 0.15);
      if (rich) g.box(m, a + 0.08, y0 + 0.13, z, b - 0.08, y1 - 0.13, z + 0.02, 'z');
    }
  } else if (style === 2) { // chevron boards
    const n = Math.max(3, Math.round(w / 0.6)), pw = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) {
      const a = x0 + i * pw, y = y0 + j * 0.15, s = i % 2 ? 0.12 : -0.12, o = s < 0 ? 0.12 : 0;
      g.tint = 0.8 + 0.2 * jit(i * 5 + j + id);
      g.opoly((i + j) % 2 ? L.counters[1] : L.counters[4], [[a, y + o, z], [a + pw, y + o + s, z], [a + pw, y + o + s + 0.13, z], [a, y + o + 0.13, z]], [0, 0, 1]);
    }
  } else { // horizontal slats
    for (let y = y0; y < y1 - 0.05; y += 0.12) { g.tint = 0.85 + 0.15 * jit(y * 9 + id); g.box(alt, x0 + 0.03, y, z - 0.03, x1 - 0.03, y + 0.09, z + 0.01, 'z'); }
  }
  g.tint = 1;
  g.set(1.1);
  const top = id % 5 === 1 ? L.topGrey : L.topDark;
  if (rich) g.bevel(top, x0, 0.92, z - depth - 0.05, x1, 0.98, z + 0.1, 0.02, true);
  else g.soft(top, x0, 0.92, z - depth - 0.05, x1, 0.98, z + 0.1, 'z', 0.2);
}

/** Food, pots and a till on the counter. */
export function counterTop(g: Geo, L: Look, x0: number, x1: number, z: number, id: number, R: Rand, rich: boolean) {
  const w = x1 - x0, y = 0.98, flip = id % 2 ? 1 : -1;
  const X = (o: number) => (flip > 0 ? x0 + o : x1 - o);
  const span = (a: number, b: number): [number, number] => [Math.min(X(a), X(b)), Math.max(X(a), X(b))];
  g.set(1.05);
  const n = Math.max(2, Math.min(3 + Math.floor(R() * 3), Math.floor((w - 1.4) / 0.36))), cw = n * 0.36;
  const [a, b] = span(0.15, 0.15 + cw);
  const kind = (id * 5) % N_SIGNS === 8 || (id * 5) % N_SIGNS === 18 || id % 7 === 2 ? 2 : id % 2;
  if (kind === 2) { // roast meats hung in a case
    g.box(L.steel, a, y, z - 0.55, b, y + 0.06, z - 0.1);
    for (let j = 0; j < n * 2; j++) {
      if (R() < 0.15) continue;
      const x = a + 0.1 + j * 0.18 + (R() - 0.5) * 0.05, l = 0.26 + R() * 0.08;
      g.lathe(L.food[R() < 0.65 ? 0 : 1], [[0, -l], [0.07, -l * 0.66], [0.06, -0.06], [0, 0]], x, y + 0.72, z - 0.32 + (R() - 0.5) * 0.08, 5);
    }
    g.box(L.steel, a, y + 0.72, z - 0.34, b, y + 0.74, z - 0.3, '');
  } else {
    g.box(L.steel, a, y, z - 0.55, b, y + 0.07, z - 0.1);
    for (let j = 0; j < n; j++) {
      const x = a + j * 0.36 + 0.18, m = L.food[Math.floor(R() * 4)], h = 0.03 + R() * 0.05;
      g.box(L.steelDark, x - 0.17, y + 0.07, z - 0.53, x + 0.17, y + 0.1, z - 0.11, 'y');
      g.lump(m, x, y + 0.1, z - 0.32, 0.3, h, 0.38);
      if (rich) for (let i = 0; i < 4; i++) g.lathe(i === 3 ? L.food[3] : m, [[0.07, 0], [0, 0.05]], x + (R() - 0.5) * 0.18, y + 0.1 + h, z - 0.32 + (R() - 0.5) * 0.26, 5);
    }
  }
  const ch = kind === 2 ? 0.8 : 0.55;
  for (const x of [a, b]) for (const zz of [z - 0.11, z - 0.54]) g.blk(L.steel, x, y + 0.06, zz, 0.03, ch - 0.06, 0.03, 'yY');
  g.box(L.steel, a - 0.02, y + ch, z - 0.56, b + 0.02, y + ch + 0.04, z - 0.09, '');
  if (rich) {
    g.set(0.6); g.rectZ(L.glass, a, b, y + 0.07, y + ch, z - 0.11); g.rectX(L.glass, z - 0.54, z - 0.11, y + 0.07, y + ch, a); g.rectX(L.glass, z - 0.54, z - 0.11, y + 0.07, y + ch, b);
    g.set(0.6); g.box(L.strip, a + 0.05, y + ch - 0.03, z - 0.2, b - 0.05, y + ch, z - 0.16, 'Y');
    g.set(1.05);
  }
  // pots or a steamer at the other end
  const px = X(w - 0.4);
  if (id % 4 === 1) g.lathe(L.woodLight, [[0.22, 0], [0.22, 0.12], [0.2, 0.13], [0.22, 0.14], [0.22, 0.26], [0.2, 0.27], [0.22, 0.28], [0.22, 0.4], [0, 0.44]], px, y, z - 0.32, 8);
  else g.lathe(L.steel, [[0.2, 0], [0.2, 0.34], [0.22, 0.35], [0, 0.41]], px, y, z - 0.32, 8);
  if (w - cw > 1.6) {
    const mx = X(w - 0.95);
    const h1 = 0.12 + R() * 0.16, h2 = 0.08 + R() * 0.12;
    g.lathe(L.china, [[0.1, 0], [0.14, h1], [0, h1 - 0.02]], mx, y, z - 0.3 - R() * 0.1, 7);
    g.lathe(R() < 0.5 ? L.china : L.steel, [[0.1, 0], [0.14, h2], [0, h2 - 0.02]], X(w - 1.25), y, z - 0.3 - R() * 0.12, 7);
    // stack of trays and a chopstick pot
    g.lump(L.trays[id % 4], mx, y, z - 0.06, 0.34, 0.04 + R() * 0.06, 0.24, (R() - 0.5) * 0.3);
  }
  // a lit menu strip along the front of the display, as many stalls carry
  if (kind !== 2 && id % 3 !== 0) {
    const sw = Math.min(cw, 1.8);
    lightbox(g, L, a, a + sw, y + 0.03, y + 0.03 + Math.max(0.24, sw / 6), z + 0.02, stripUV(stripFor((id * 5) % N_SIGNS)), 0.85, 0.06);
    g.set(1.05);
  } else if (R() < 0.7) { // printed menu propped on the counter
    const mx = X(cw + (rich ? 0.85 : 0.45)), lean = 0.1;
    if (cw + 1.3 < w) g.at(mx, z + 0.02, (R() - 0.5) * 0.4, () => {
      g.set(1.4); g.card(L.print, [-0.16, y, 0], [0.16, y, 0], [0.16, y + 0.36, -lean], [-0.16, y + 0.36, -lean], panelUV(menuFor((id * 5) % N_SIGNS, 1), 1));
      g.opoly(L.dark, [[-0.16, y, -0.01], [0.16, y, -0.01], [0.16, y + 0.36, -lean - 0.01], [-0.16, y + 0.36, -lean - 0.01]], [0, 0, -1]);
      g.set(1.05);
    });
  }
  if (rich) {
    // till and price card
    const tx = X(cw + 0.4);
    // carrier bags hung from the hood rail
    for (let j = 0; j < 2; j++) if (R() < 0.6) g.lump(L.bag, X(0.3 + j * (w - 0.7)), 1.78, z - 0.75, 0.2, 0.26, 0.03, (R() - 0.5) * 0.8, '');
    g.blk(L.black, tx, y, z - 0.25, 0.06, 0.15, 0.06, 'yY');
    g.lump(L.black, tx, y + 0.14, z - 0.25, 0.3, 0.22, 0.04, (R() - 0.5) * 0.6, '');
    g.set(0.7); g.rectZ(L.sign, a + 0.1, a + 0.46, y + ch + 0.04, y + ch + 0.22, z - 0.12, priceUV());
    g.set(1.05);
    for (let j = 0; j < 3; j++) { const h = 0.13 + R() * 0.08; g.lathe(j === 1 ? L.dark : L.food[(j + id) % 4], [[0.035, 0], [0.035, h], [0.015, h + 0.05]], X(w - 0.2) + (j - 1) * 0.09, y, z - 0.02 + (R() - 0.5) * 0.04, 5); }
  }
}

/** Kitchen behind the counter: back wall, bench, hood, shelving and equipment. */
export function kitchen(g: Geo, L: Look, x0: number, x1: number, zb: number, top: number, id: number, R: Rand, rich: boolean, drinks = false, front = zb) {
  const w = x1 - x0, cx = (x0 + x1) / 2;
  g.set(1);
  g.rectZ(L.back, x0, x1, 0.85, top, zb + 0.03, backUV(drinks ? 2 : [0, 1, 3][id % 3], w / (top - 0.85)));
  if (front > zb) { // the side walls are what a passing driver sees most
    const side = backUV(drinks ? 2 : [1, 3, 0][id % 3], (front - zb) / (top - 0.85), id % 2 ? 0.1 : 0.9);
    g.set(0.8);
    g.rectX(L.back, front, zb, 0.85, top, x0 + 0.04, side); g.rectX(L.back, zb, front, 0.85, top, x1 - 0.04, side);
  }
  g.set(0.75);
  g.soft(L.steelDark, x0 + 0.05, 0, zb + 0.04, x1 - 0.05, 0.9, zb + 0.65, 'yz', 0.12);
  if (drinks) {
    for (let j = 0; j < 3; j++) g.lathe(L.food[j], [[0.12, 0], [0.14, 0.4], [0, 0.42]], cx - 0.4 + j * 0.4, 0.9, zb + 0.35, 6);
    return;
  }
  // The photographed interior carries the clutter; a few modelled pieces in front of it give parallax.
  const ha = x0 + 0.25, hb = cx + w * 0.15;
  g.lathe(L.black, [[0.1, 0], [0.28, 0.14], [0.26, 0.15]], ha + 0.45, 0.9, zb + 0.38, 7);
  g.lathe(L.steelDark, [[0.2, 0], [0.2, 0.4], [0, 0.42]], hb - 0.4, 0.9, zb + 0.36, 7);
  if (!rich) return;
  const fx = id % 2 ? x1 - 0.75 : x0 + 0.08;
  if (id % 3 === 0) { g.soft(L.steelDark, fx, 0, zb + 0.3, fx + 0.65, 1.9, zb + 0.85, 'y', 0.15); g.blk(L.black, fx + 0.1, 1.0, zb + 0.87, 0.03, 0.4, 0.03, 'z'); }
  else for (let i = 0; i < 3; i++) g.lathe(i === 1 ? L.steelDark : L.china, [[0.09, 0], [0.12, 0.14 + R() * 0.16], [0, 0.14]], x1 - 0.3 - i * 0.28, 0.9, zb + 0.4, 7);
}

/** Double-sided sign projecting from a front at (x, z). */
export function blade(g: Geo, L: Look, x: number, y: number, z: number, size: number, id: number) {
  g.set(1);
  g.box(L.black, x - 0.02, y + size + 0.04, z, x + 0.02, y + size + 0.08, z + size + 0.2, '');
  g.box(L.black, x - 0.02, y - 0.08, z, x + 0.02, y - 0.04, z + 0.2, '');
  for (const o of [0.3, size]) g.blk(L.black, x, y + size, z + o, 0.02, 0.05, 0.02, 'yY');
  g.at(x, z + 0.15 + size / 2, Math.PI / 2, () => {
    const h = size / 2, r = bladeUV(id % N_BLADES);
    g.box(L.black, -h, y, -0.06, h, y + size, 0.06, 'zZ');
    g.set(0.8 + 0.25 * jit(id));
    g.rectZ(L.sign, -h, h, y, y + size, 0.06, r);
    g.card(L.sign, [h, y, -0.06], [-h, y, -0.06], [-h, y + size, -0.06], [h, y + size, -0.06], r);
  });
}

/** Sloping canvas awning from (y, z) out by `out`. */
export function awning(g: Geo, L: Look, x0: number, x1: number, y: number, z: number, out: number, drop: number, m: Surface = L.awning, topM: Surface = m) {
  // canvas sags a little between its ribs
  const n = g.lod === 0 ? Math.max(2, Math.round((x1 - x0) / 0.8)) * 2 : 1;
  const sag = (i: number) => (i % 2 ? 0.035 : 0);
  const at = (i: number, t: number, o: number): P3 => [x0 + ((x1 - x0) * i) / n, y - drop * t + o - sag(i) * (0.4 + t), z + out * t];
  for (let i = 0; i < n; i++) {
    const q = (o: number): P3[] => [at(i, 0, o), at(i + 1, 0, o), at(i + 1, 1, o), at(i, 1, o)];
    g.set(topM === m ? 1.1 : 0.05); g.opoly(topM, q(0.01), [0, 1, 0.5], (p) => [p[0], p[2]]);
    g.set(1.1); g.opoly(m, q(0), [0, -1, -0.5], (p) => [p[0], p[2]]);
    const a = at(i, 1, 0.01), b = at(i + 1, 1, 0.01);
    g.opoly(m, [[a[0], a[1] - 0.21, a[2]], [b[0], b[1] - 0.21, b[2]], b, a], [0, 0, 1]);
  }
  for (const x of [x0, x1]) g.opoly(m, [[x, y, z], [x, y - drop, z + out], [x, y - drop - 0.2, z + out], [x, y - drop - 0.2, z]], [x === x0 ? -1 : 1, 0, 0]);
  if (g.lod === 0) for (const x of [x0 + 0.1, x1 - 0.1]) g.rod(L.black, [x, y - drop - 0.5, z], [x, y - drop, z + out - 0.05], 0.02);
}

export const stallRand = (id: number): Rand => rng(100 + id * 7);
