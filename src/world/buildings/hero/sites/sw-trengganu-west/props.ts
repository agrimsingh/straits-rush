// Shop stock, furniture and street clutter.
import { Rng } from '../../../core/geom';
import type { Hex, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { dir, turn, type Kit } from './kit';
import { board, BRASS, cloth, DARK, lamp, paint, shade, STEEL, surf, TEAK } from './look';

const KEY: Hex = '#ff00ff';
const recolour = (s: HeroSurface) => (q: HeroSurface) => (q.tint === KEY ? s : undefined);
const mod = (k: Kit, key: string, build: (q: Kit, g: HeroFrame) => void) => k.mod(`${key}@${k.indoor}`, build);

export function disc(k: Kit, f: HeroFrame, s: number, h: number, r: number, d: number, n = 16) {
  k.shape(f, Array.from({ length: n }, (_, i) => [s + Math.cos((i / n) * 6.2832) * r, h + Math.sin((i / n) * 6.2832) * r] as [number, number]), d);
}

// ---------- stock ----------
type Stock = 'jars' | 'bottles' | 'tins' | 'vases' | 'packs';
/** One 1.2 m run of goods on a shelf, origin at the back left of the shelf top. */
function stock(k: Kit, kind: Stock, v: number) {
  return mod(k, `stock-${kind}${v}`, (q, g) => {
    const r = new Rng(v * 31 + kind.length * 7);
    let x = 0.04;
    while (x < 1.05) {
      const n = r.int(3, 6);
      if (kind === 'bottles') {
        const c = r.pick<Hex>(['#d8d0c4', '#b89a98', '#8a6e74', '#3e3c42', '#c4ae8a', '#9aa4a8']), hh = r.range(0.13, 0.22), w = r.range(0.07, 0.1);
        for (let i = 0; i < n && x < 1.1; i++, x += w + 0.025) {
          q.use(paint(c, 0.4)); q.post(g, x + w / 2, 0.24, w / 2, 0, hh, 5, w / 2, false);
          q.use(paint(v % 2 ? '#2e2c2e' : '#b8a070', 0.4)); q.rect(g, x + w * 0.25, hh, x + w * 0.75, hh + 0.05, 0.26);
        }
      } else if (kind === 'jars') {
        const c = r.pick<Hex>(['#8a6a44', '#a8885a', '#6e5a40', '#9a5a40', '#7a7a50']), hh = r.range(0.18, 0.26), w = 0.15;
        for (let i = 0; i < Math.min(n, 4) && x < 1.02; i++, x += w + 0.03) {
          q.use(paint(c, 0.35)); q.post(g, x + w / 2, 0.22, w / 2, 0, hh, 6, w / 2, false);
          q.use(paint('#d8d0bc')); q.rect(g, x + 0.03, hh * 0.3, x + w - 0.03, hh * 0.65, 0.3);
          q.use(paint(v % 2 ? '#7a3a30' : '#a08a5e', 0.4)); q.post(g, x + w / 2, 0.22, w * 0.52, hh, hh + 0.04, 6);
        }
      } else if (kind === 'tins') {
        const c = r.pick<Hex>(['#7e3a34', '#3e5448', '#a88c58', '#34404e', '#b8ae9a']), hh = r.range(0.16, 0.24), w = r.range(0.1, 0.14);
        for (let i = 0; i < n && x < 1.02; i++, x += w + 0.02) {
          q.use(paint(c, 0.45)); q.box(g, x, 0, 0.12, x + w, hh, 0.28, 29);
          q.use(paint('#c8b080', 0.45)); q.rect(g, x + 0.025, hh * 0.35, x + w - 0.025, hh * 0.7, 0.285);
        }
      } else if (kind === 'vases') {
        const c = r.pick<Hex>(['#d4d6d4', '#8a9aa8', '#7e9484', '#6a4a3a', '#c8bca0']), hh = r.range(0.2, 0.32), w = r.range(0.07, 0.1);
        q.use(paint(c, 0.3)); q.turnery(g, x + w, 0.2, [[w * 0.6, 0], [w, hh * 0.5], [w * 0.45, hh * 0.85], [w * 0.55, hh]], 7);
        x += w * 2 + r.range(0.06, 0.14);
      } else {
        const c = r.pick<Hex>(['#a44a40', '#c4a04a', '#4a6a8a', '#c8c0b0', '#5e8a5a', '#b87a4a']), hh = r.range(0.16, 0.26), w = r.range(0.12, 0.18);
        for (let i = 0; i < n && x < 1.0; i++, x += w + 0.015) {
          q.use(paint(c)); q.box(g, x, 0, 0.1, x + w, hh, 0.28, 29);
          q.use(paint('#dcd6c8')); q.rect(g, x + 0.02, hh * 0.55, x + w - 0.02, hh * 0.8, 0.285);
        }
      }
      x += r.range(0.02, 0.08);
    }
  });
}

/** Shelving filled with runs of stock. */
export function shelves(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d: number, rows: number, r: Rng, kinds: Stock[], frame: HeroSurface = TEAK, gap = 0.45) {
  const n = Math.max(1, Math.round((s1 - s0 - 0.1) / 1.2)), w = (s1 - s0 - 0.1) / n, top = h + rows * gap + 0.1;
  k.use({ ...frame, tint: shade(frame.tint ?? '#6e4e38', 0.7) }); k.rect(f, s0, h, s1, top, d + 0.02);
  k.use(frame);
  for (const s of [s0, s1 - 0.05]) k.box(f, s, h, d, s + 0.05, top, d + 0.38, 13);
  k.box(f, s0, top, d, s1, top + 0.05, d + 0.4, 61);
  for (let i = 0; i < rows; i++) {
    const y = h + 0.1 + i * gap;
    k.use(frame); k.box(f, s0, y - 0.04, d, s1, y, d + 0.36, 49);
    for (let j = 0; j < n; j++) k.put(stock(k, r.pick(kinds), r.int(0, 2)), f, s0 + 0.05 + j * w, y, d + 0.02, { scale: [w / 1.2, 1, 1] });
  }
}

/** T-shirt on a hanger, hanging from the origin. */
function shirt(k: Kit, f: HeroFrame, s: number, h: number, d: number, c: Hex, print = false) {
  const m = mod(k, `shirt${print}`, (q, g) => {
    q.use(cloth(KEY));
    q.box(g, -0.22, -0.68, -0.015, 0.22, -0.08, 0.015, 15);
    q.shape(g, [[-0.22, -0.08], [0.22, -0.08], [0.08, -0.02], [-0.08, -0.02]], 0.015);
    for (const sg of [-1, 1]) {
      const sl: [number, number][] = [[sg * 0.2, -0.08], [sg * 0.34, -0.24], [sg * 0.27, -0.32], [sg * 0.2, -0.26]];
      q.shape(g, sl, 0.01); q.polyT(sl.map(([a, b]) => q.p(g, a, b, -0.01)), dir(g, 0, 0, -1));
    }
    q.use(DARK); q.box(g, -0.01, -0.04, -0.01, 0.01, 0.03, 0.01, 5);
    if (print) { q.use(cloth('#d8d0c0')); q.rect(g, -0.11, -0.4, 0.11, -0.22, 0.02); }
  });
  k.put(m, f, s, h, d, { surf: recolour(cloth(c)) });
}
const TEES: Hex[] = ['#d6d2c8', '#34363a', '#a03c3c', '#3e5a84', '#c4a04a', '#5a8a70', '#b86a7a'];

/** Clothes rail with garments hung edge-on. */
export function rack(k: Kit, f: HeroFrame, s: number, h: number, d: number, w: number, r: Rng) {
  k.use(STEEL); k.rod(k.p(f, s, h + 1.6, d), k.p(f, s + w, h + 1.6, d), 0.015, 4);
  for (const x of [s, s + w]) { k.rod(k.p(f, x, h, d), k.p(f, x, h + 1.6, d), 0.015, 4); k.box(f, x - 0.02, h, d - 0.25, x + 0.02, h + 0.04, d + 0.25, 29); }
  let c = r.pick(TEES);
  for (let x = s + 0.08; x < s + w - 0.05; x += 0.09) {
    if (r.chance(0.25)) c = r.pick(TEES);
    shirt(k, turn(f, x, d, 90 + r.range(-8, 8)), 0, h + 1.6, 0, c);
  }
}
/** Rotating stand of postcards and magnets. */
export function spinner(k: Kit, f: HeroFrame, s: number, h: number, d: number, v: number) {
  const m = mod(k, `spinner${v % 2}`, (q, g) => {
    const r = new Rng(5 + (v % 2));
    q.use(paint('#8e8c88', 0.5)); q.box(g, -0.2, 0.25, -0.2, 0.2, 1.75, 0.2, 31);
    q.use(DARK); q.post(g, 0, 0, 0.22, 0, 0.05, 8); q.post(g, 0, 0, 0.03, 0, 0.25, 4, 0.03, false);
    const pal: Hex[] = v % 2 ? ['#b0403a', '#c8a048', '#3e6a98', '#ccc6ba', '#5a8a58'] : ['#4a74a0', '#c8a850', '#b85a44', '#ccc8c0', '#5e9064'];
    for (let i = 0; i < 4; i++) {
      const face = turn(g, 0, 0, i * 90);
      for (let row = 0; row < 8; row++) for (let col = 0; col < 3; col++) {
        const x = -0.18 + col * 0.125 + r.range(-0.01, 0.01), y = 0.35 + row * 0.17, c = r.pick(pal);
        q.use(paint(c, 0.5)); q.rect(face, x, y, x + 0.11, y + 0.14, 0.215);
        q.use(paint(shade(c, 0.72), 0.5)); q.rect(face, x, y, x + 0.11, y + r.range(0.03, 0.07), 0.22);
      }
    }
  });
  k.put(m, turn(f, s, d, v * 37), 0, h, 0);
}

/** Strings of red knot ornaments. */
export function knots(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d: number, r: Rng) {
  const m = mod(k, 'knots', (q, g) => {
    q.use(cloth('#8e3a32')); q.box(g, -0.01, -1.0, -0.01, 0.01, 0, 0.01, 5);
    for (let i = 0; i < 4; i++) {
      const y = -0.15 - i * 0.24;
      q.use(cloth(i % 2 ? '#b03e34' : '#9e342e')); const dm: [number, number][] = [[0, y - 0.1], [0.09, y], [0, y + 0.1], [-0.09, y]]; q.shape(g, dm, 0.015); q.polyT(dm.map(([p, t]) => q.p(g, p, t, 0.01)), dir(g, 0, 0, -1));
      q.use(cloth('#b89a5a')); q.shape(g, [[0, y - 0.04], [0.035, y], [0, y + 0.04], [-0.035, y]], 0.02);
    }
  });
  k.use(DARK); k.rod(k.p(f, s0, h, d), k.p(f, s1, h, d), 0.012, 3);
  for (let x = s0 + 0.1; x < s1; x += 0.22) k.put(m, turn(f, x, d + r.range(-0.05, 0.05), r.range(-25, 25)), 0, h, 0, { scale: [1, r.range(0.75, 1.15), 1] });
}

// ---------- furniture ----------
export function counter(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d: number, body: HeroSurface, top: HeroSurface, t = 1.0) {
  k.use(body); k.bevel(f, s0, h, d - 0.6, s1, h + t, d, 0.03, 13); k.box(f, s0, h, d - 0.6, s1, h + t, d, 2);
  k.use({ ...body, tint: shade(body.tint ?? '#6e4e38', 0.75) }); k.rect(f, s0 + 0.1, h + 0.15, s1 - 0.1, h + t - 0.12, d + 0.005);
  k.use(top); k.ledge(f, s0 - 0.04, h + t, d - 0.64, s1 + 0.04, h + t + 0.05, d + 0.05, 0.015);
}
/** Glazed display case. */
export function vitrine(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d: number, body: HeroSurface, r: Rng, kind: Stock = 'vases') {
  k.use(body); k.box(f, s0, h, d - 0.55, s1, h + 0.6, d, 31);
  k.put(stock(k, kind, r.int(0, 2)), f, s0 + 0.05, h + 0.6, d - 0.5, { scale: [(s1 - s0 - 0.1) / 1.2, 0.9, 1] });
  k.use({ mat: 'glass-clear', tint: '#c0c8c6', rough: 0.08 }); k.box(f, s0, h + 0.6, d - 0.55, s1, h + 1.0, d, 31);
  k.use(BRASS); k.box(f, s0, h + 0.98, d - 0.03, s1, h + 1.01, d + 0.01, 49);
  for (const x of [s0, s1 - 0.03]) k.box(f, x, h + 0.6, d - 0.03, x + 0.03, h + 1.0, d + 0.01, 13);
}
export function stool(k: Kit, f: HeroFrame, s: number, h: number, d: number, c: Hex = '#6e4e38') {
  const m = mod(k, 'stool', (q, g) => {
    q.use(paint(KEY)); q.post(g, 0, 0, 0.17, 0.42, 0.46, 10);
    for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.78; q.rod([Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17], [Math.cos(a) * 0.11, 0.42, Math.sin(a) * 0.11], 0.018, 4); }
  });
  k.put(m, f, s, h, d, { surf: recolour(paint(c)) });
}
/** Folding trestle table. */
export function trestle(k: Kit, f: HeroFrame, s: number, h: number, d: number, w = 1.6, c: Hex = '#a08462') {
  k.use(paint(c, 0.6)); k.ledge(f, s - w / 2, h + 0.72, d - 0.35, s + w / 2, h + 0.76, d + 0.35, 0.012);
  k.use(DARK);
  for (const x of [s - w / 2 + 0.2, s + w / 2 - 0.2]) for (const sg of [-1, 1]) k.rod(k.p(f, x, h, d + sg * 0.3), k.p(f, x, h + 0.72, d - sg * 0.25), 0.015, 4);
}
export function pendant(k: Kit, f: HeroFrame, s: number, d: number, top: number, drop: number, col: Hex, c: Hex = '#2e2e30') {
  const m = mod(k, `pendant${col}`, (q, g) => {
    q.use(DARK); q.rod([0, 0, 0], [0, -1, 0], 0.01, 3);
    q.use(paint(KEY, 0.5)); q.turnery(g, 0, 0, [[0.2, -1.2], [0.17, -1.1], [0.08, -1.02], [0.03, -0.98]], 10);
    q.use(lamp(col, 0.9)); q.blob([0, -1.2, 0], 0.09, 0.07, 0.09, 8);
  });
  k.put(m, f, s, top, d, { scale: [1, drop, 1], surf: recolour(paint(c, 0.5)) });
}
/** Framed calligraphy on a wall. */
export function scroll(k: Kit, f: HeroFrame, s: number, h: number, d: number, text: string, w = 0.5, t = 1.3) {
  k.use(surf('timber', '#3e2c22')); k.box(f, s, h, d, s + w, h + t, d + 0.04, 61);
  k.use(cloth('#8a7a60')); k.rect(f, s + 0.04, h + 0.04, s + w - 0.04, h + t - 0.04, d + 0.045);
  k.use(paint('#d4cab4')); k.rect(f, s + 0.1, h + 0.12, s + w - 0.1, h + t - 0.12, d + 0.05);
  k.sign(f, s + 0.14, h + 0.18, s + w - 0.14, h + t - 0.18, d + 0.06, text, '#2a2624', 0.1, 'serif', 700, t > w);
}

// ---------- clutter ----------
/** Stack of plastic crates. */
export function crates(k: Kit, f: HeroFrame, s: number, h: number, d: number, n: number, r: Rng, cols: Hex[] = ['#2a2a2c', '#2e2e30', '#3e5a4a']) {
  const m = mod(k, 'crate', (q, g) => {
    q.use(paint(KEY, 0.6)); q.box(g, 0.02, 0, 0.02, 0.53, 0.24, 0.38, 15); q.box(g, 0, 0.24, 0, 0.55, 0.29, 0.4, 63);
    q.use(paint('#1a1a1a')); q.rect(g, 0.18, 0.15, 0.37, 0.2, 0.385);
  });
  const c = r.pick(cols);
  for (let i = 0; i < n; i++) k.put(m, turn(f, s + r.range(-0.03, 0.03), d, r.range(-5, 5)), 0, h + i * 0.29, 0, { surf: recolour(paint(c, 0.6)) });
}
export function cartons(k: Kit, f: HeroFrame, s: number, h: number, d: number, n: number, r: Rng, c: Hex = '#d8d6d0') {
  for (let i = 0; i < n; i++) {
    const g = turn(f, s + r.range(-0.04, 0.04), d + r.range(-0.03, 0.03), r.range(-6, 6));
    k.use(paint(c, 0.8)); k.box(g, 0, h + i * 0.32, 0, 0.6, h + i * 0.32 + 0.31, 0.42, 31);
    k.use(paint('#b8a888')); k.rect(g, 0, h + i * 0.32 + 0.22, 0.6, h + i * 0.32 + 0.26, 0.425);
  }
}
export function bin(k: Kit, f: HeroFrame, s: number, h: number, d: number, c: Hex = '#3e5a48') {
  k.use(paint(c, 0.6)); k.bevel(f, s, h + 0.1, d, s + 0.6, h + 0.95, d + 0.65, 0.05, 13); k.box(f, s, h + 0.1, d, s + 0.6, h + 0.95, d + 0.65, 2);
  k.use(paint(shade(c, 0.85), 0.6)); k.ledge(f, s - 0.03, h + 0.95, d - 0.03, s + 0.63, h + 1.03, d + 0.7, 0.03);
  k.use(DARK); for (const x of [s + 0.05, s + 0.5]) k.rod(k.p(f, x, h + 0.1, d + 0.1), k.p(f, x + 0.05, h + 0.1, d + 0.1), 0.1, 8);
  k.box(f, s + 0.1, h, d + 0.45, s + 0.5, h + 0.1, d + 0.55, 13);
}
export function vending(k: Kit, f: HeroFrame, s: number, h: number, d: number, c: Hex, label: string, ink: Hex = '#ece6da') {
  k.use(paint(c, 0.45)); k.bevel(f, s, h, d, s + 0.9, h + 1.85, d + 0.75, 0.03, 29); k.box(f, s, h, d, s + 0.9, h + 1.85, d + 0.75, 2);
  k.use(lamp('#eef2f4', 0.45, '#b4b8b8')); k.rect(f, s + 0.08, h + 0.95, s + 0.66, h + 1.72, d + 0.755);
  const pal: Hex[] = ['#8a4a40', '#b89a50', '#5a7a8a', '#6a8a5a'];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) { k.use(paint(pal[(i + j * 2) % 4], 0.4)); k.rect(f, s + 0.11 + i * 0.09, h + 1.0 + j * 0.24, s + 0.17 + i * 0.09, h + 1.17 + j * 0.24, d + 0.76); }
  k.use(DARK); k.rect(f, s + 0.7, h + 1.1, s + 0.84, h + 1.5, d + 0.755); k.rect(f, s + 0.12, h + 0.2, s + 0.66, h + 0.4, d + 0.755);
  if (label) k.sign(f, s + 0.1, h + 0.6, s + 0.8, h + 0.82, d + 0.765, label, ink, 0.3);
}
export function cctv(k: Kit, f: HeroFrame, s: number, h: number, d = 0) {
  const m = mod(k, 'cctv', (q, g) => {
    q.use(paint('#d0cec8', 0.5)); q.box(g, -0.02, -0.02, 0, 0.02, 0.02, 0.12, 60);
    q.ext(g, -0.05, 0.05, [[0.08, -0.02], [0.3, -0.1], [0.33, -0.01], [0.11, 0.07]]);
    q.use(DARK); q.rect(g, -0.03, -0.09, 0.03, -0.03, 0.335);
  });
  k.put(m, f, s, h, d);
}
/** Air-con condenser on brackets, origin at its lower left on the wall. */
export function ac(k: Kit, f: HeroFrame, s: number, h: number, c: Hex = '#c8c6c0') {
  const m = mod(k, 'ac', (q, g) => {
    q.use(paint(KEY)); q.bevel(g, 0, 0, 0.12, 0.9, 0.62, 0.45, 0.03, 61); q.box(g, 0, 0, 0.12, 0.9, 0.62, 0.45, 2);
    q.use({ mat: 'louvre', tint: '#6a6a68', metal: 0.2, scale: 0.5 }); disc(q, g, 0.36, 0.31, 0.25, 0.46, 12);
    q.use(DARK);
    for (const o of [0.12, 0.74]) { q.box(g, o, -0.05, 0, o + 0.05, 0, 0.5, 44); q.beam(q.p(g, o + 0.025, -0.4, 0), q.p(g, o + 0.025, -0.03, 0.45), 0.04); }
    q.use(paint('#b8b6b0')); q.rod(q.p(g, 0.9, 0.15, 0.25), q.p(g, 1.05, 0.15, 0.05), 0.03, 4); q.rod(q.p(g, 1.05, 0.15, 0.05), q.p(g, 1.05, -0.6, 0.05), 0.03, 4);
  });
  k.put(m, f, s, h, 0, { surf: recolour({ ...paint(c, 0.6), wear: 0.5 }) });
}
export function meter(k: Kit, f: HeroFrame, s: number, h: number, w = 0.6, t = 0.8) {
  k.use(surf('aluminium', '#9a9c9a', { metal: 0.4, wear: 0.5, rough: 0.55 })); k.bevel(f, s, h, 0, s + w, h + t, 0.18, 0.02, 61);
  k.use(DARK); k.rect(f, s + w - 0.1, h + t / 2 - 0.05, s + w - 0.07, h + t / 2 + 0.05, 0.185);
  k.use(paint('#b0a060')); k.shape(f, [[s + w / 2 - 0.08, h + t * 0.6], [s + w / 2 + 0.08, h + t * 0.6], [s + w / 2, h + t * 0.6 + 0.14]], 0.185);
  k.use(paint('#a8a8a4')); for (const o of [0.15, w - 0.15]) k.rod(k.p(f, s + o, h + t, 0.05), k.p(f, s + o, h + t + 1.6, 0.05), 0.02, 4);
}

/** Stepped fruit stall of mangoes and other fruit. */
export function stall(k: Kit, f: HeroFrame, s: number, h: number, q: number, w: number, r: Rng, body: Hex = '#7a5a40', draped = false) {
  const FR: [Hex, number][] = [['#c89a3a', 0.055], ['#c4a040', 0.06], ['#b8863a', 0.055], ['#8a8e48', 0.06], ['#9a4a40', 0.045], ['#5e6e40', 0.1]];
  k.use(draped ? cloth(body) : surf('timber', body, { rough: 0.7 })); k.box(f, s - w / 2, h, q - 0.45, s + w / 2, h + 0.7, q + 0.45, 15);
  const n = Math.max(2, Math.round(w / 0.6)), cw = w / n;
  for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) {
    const x = s - w / 2 + i * cw, y = h + 0.7 + j * 0.18, z = q + 0.43 - j * 0.44, [c, rad] = r.pick(FR);
    k.use(paint(r.pick<Hex>(['#9a3434', '#3a4e6a', '#2e2e30']), 0.6)); k.box(f, x + 0.02, h + 0.7, z - 0.42, x + cw - 0.02, y + 0.12, z, 13);
    k.use(paint(shade(c, 0.7))); k.flat(f, x + 0.02, z - 0.42, x + cw - 0.02, z, y + 0.08);
    const pts: Vec3[] = [], nx = Math.floor((cw - 0.06) / (rad * 2)), nz = Math.floor(0.4 / (rad * 2));
    for (let u = 0; u < nx; u++) for (let v = 0; v < nz; v++) pts.push(k.p(f, x + 0.04 + rad + u * rad * 2 + r.range(-0.01, 0.01), y + 0.1 + rad * 0.5, z - rad - 0.01 - v * rad * 2));
    for (let u = 0; u < nx - 1; u++) pts.push(k.p(f, x + 0.04 + rad * 2 + u * rad * 2, y + 0.1 + rad * 1.8, z - 0.21 + r.range(-0.05, 0.05)));
    k.use(paint(c, 0.5)); k.heap(pts, rad);
  }
}
/** Durians heaped on black crates. */
export function durians(k: Kit, f: HeroFrame, s: number, h: number, d: number, n: number, r: Rng) {
  const pts: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const x = s + i * 0.58, lv = 2 - (i % 3 === 2 ? 1 : 0);
    crates(k, f, x, h, d, lv, r, ['#2a2a2c']);
    const y = h + lv * 0.29 + 0.08;
    for (const [a, b] of [[0.14, 0.12], [0.4, 0.12], [0.14, 0.3], [0.4, 0.3]]) pts.push(k.p(f, x + a + r.range(-0.02, 0.02), y, d + b));
    pts.push(k.p(f, x + 0.27, y + 0.15, d + 0.2)); if (i % 2 === 0) pts.push(k.p(f, x + 0.25, y + 0.3, d + 0.2));
  }
  k.use({ mat: 'plaster-rough', tint: '#9a9458', scale: 0.3, rough: 0.9, detail: 1 }); k.heap(pts, 0.12, 1.15, 7);
}
/** Small red shrine on a stand. */
export function shrine(k: Kit, f: HeroFrame, s: number, h: number, d: number) {
  const red = paint('#8a2e2c', 0.5);
  k.use(red); k.box(f, s - 0.35, h, d - 0.25, s + 0.35, h + 0.8, d + 0.25, 15);
  k.use(DARK); k.rect(f, s - 0.25, h + 0.85, s + 0.25, h + 1.3, d - 0.2);
  k.use(red); for (const x of [s - 0.35, s + 0.25]) k.box(f, x, h + 0.8, d - 0.25, x + 0.1, h + 1.35, d + 0.22, 13);
  k.box(f, s - 0.5, h + 1.35, d - 0.35, s + 0.5, h + 1.43, d + 0.38, 63);
  k.slab(f, [[s - 0.45, h + 1.43], [s + 0.45, h + 1.43], [s + 0.25, h + 1.62], [s - 0.25, h + 1.62]], d - 0.2, d + 0.2);
  k.use(BRASS); k.rect(f, s - 0.3, h + 1.28, s + 0.3, h + 1.34, d + 0.23); k.rect(f, s - 0.25, h + 1.62, s + 0.25, h + 1.67, d);
  k.use(lamp('#ff8a50', 0.5, '#c08050')); k.rect(f, s - 0.08, h + 0.9, s + 0.08, h + 1.15, d - 0.1);
}
