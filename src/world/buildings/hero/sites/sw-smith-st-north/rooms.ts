// Furnished shop interiors. Walls carry generated photographs of each tenant's fit-out; floors and ceilings carry baked light pools.
import { glow, hash, lamp, mixHex } from './kit';
import type { Hex, HeroSurface, Pen } from './kit';
import { chair, IN, lantern } from './props';
import type { Shop } from './ground';

interface Look { wall: string; back?: string; floor: string; ceil: string; side: Hex; top: Hex; seat: Hex; body: Hex; g: number; kind: 'eat' | 'pot' | 'shop' | 'bar' | 'buffet' | 'hall'; lanterns?: boolean; menu?: string }
const LOOK: Record<string, Look> = {
  xiang: { wall: 'r_xiang', back: 'k_xiang', floor: 'f_wood', ceil: 'c_dark', side: '#4a2a22', top: '#4a2e22', seat: '#7a3428', body: '#3a221c', g: 0.9, kind: 'eat' },
  hunan: { wall: 'r_hunan', back: 'k_xiang', floor: 'f_wood', ceil: 'c_dark', side: '#5a2a26', top: '#5a3a2a', seat: '#4a2a26', body: '#3a1e1a', g: 0.85, kind: 'eat' },
  izakaya: { wall: 'r_izakaya', back: 'k_bar', floor: 'f_wood', ceil: 'c_dark', side: '#2e2a28', top: '#a87a50', seat: '#3a302a', body: '#2a2422', g: 1.0, kind: 'bar' },
  loklok: { wall: 'r_loklok', back: 'k_cafe', floor: 'f_wood', ceil: 'c_beam', side: '#8a6a50', top: '#8a5e3c', seat: '#a83a2a', body: '#4a3428', g: 0.95, kind: 'hall', menu: 'm_hang' },
  buffet: { wall: 'r_buffet', back: 'k_noodle', floor: 'f_tile', ceil: 'c_pale', side: '#9a8c7c', top: '#6a4a34', seat: '#a83a2a', body: '#6a6460', g: 0.8, kind: 'buffet' },
  hotpot: { wall: 'r_hotpot', back: 'k_hot', floor: 'f_wood', ceil: 'c_dark', side: '#4a2420', top: '#6a4a34', seat: '#7a2a24', body: '#3a201a', g: 1.1, kind: 'pot', lanterns: true },
  coco: { wall: 'r_coco', floor: 'f_tile', ceil: 'c_pale', side: '#c8b898', top: '#c8a47a', seat: '#4a6a4a', body: '#a88a60', g: 0.8, kind: 'pot' },
  gift: { wall: 'r_gift', floor: 'f_tile', ceil: 'c_pale', side: '#b8a898', top: '#a08060', seat: '#6a4a38', body: '#7a5a40', g: 0.85, kind: 'shop' },
  shelf: { wall: 'r_shelf', back: 'k_gift', floor: 'f_wood', ceil: 'c_beam', side: '#5a4030', top: '#7a5236', seat: '#4a2a20', body: '#4a3024', g: 0.95, kind: 'shop' },
  dining: { wall: 'r_dining', back: 'k_dine', floor: 'f_terra', ceil: 'c_beam', side: '#a89880', top: '#8a5e3c', seat: '#5a3a28', body: '#3e2c22', g: 0.95, kind: 'hall' },
  bbq: { wall: 'r_bbq', back: 'k_bar', floor: 'f_wood', ceil: 'c_dark', side: '#3a2e2a', top: '#7a5a40', seat: '#3a3a3a', body: '#2e2a28', g: 1.15, kind: 'bar', menu: 'm_hang2' },
  chengdu: { wall: 'r_chengdu', back: 'k_hot', floor: 'f_terra', ceil: 'c_beam', side: '#6a6058', top: '#7a5434', seat: '#5a3a28', body: '#4a3024', g: 1.05, kind: 'eat' },
};
/** Features of each fit-out photo that stand off the wall: [x0, top, x1, bottom, depth], in image fractions. */
const PROUD: Record<string, number[][]> = {
  xiang: [[0.2, 0.22, 0.81, 0.7, 0.08]],
  hunan: [[0.09, 0.1, 0.28, 0.64, 0.08], [0.72, 0.1, 0.91, 0.64, 0.08], [0, 0.68, 1, 0.98, 0.3]],
  izakaya: [[0.02, 0.1, 0.48, 0.56, 0.25], [0, 0.6, 1, 0.98, 0.45]],
  loklok: [[0, 0.6, 0.47, 0.98, 0.5], [0.15, 0.12, 0.23, 0.3, 0.04], [0.28, 0.23, 0.4, 0.39, 0.04]],
  buffet: [[0, 0.4, 0.3, 0.98, 0.35]],
  hotpot: [[0.24, 0.28, 0.36, 0.74, 0.3], [0.6, 0.28, 0.72, 0.74, 0.3], [0.72, 0.28, 0.8, 0.74, 0.3], [0, 0.74, 1, 0.98, 0.25]],
  coco: [[0.24, 0.32, 0.62, 0.52, 0.08], [0.78, 0.05, 0.99, 0.64, 0.3], [0.3, 0.03, 0.7, 0.66, 0.03]],
  gift: [[0, 0.02, 1, 0.16, 0.25], [0, 0.49, 0.78, 0.7, 0.3], [0.78, 0.49, 1, 0.98, 0.25]],
  shelf: [[0, 0.02, 1, 0.2, 0.25], [0.33, 0.2, 0.66, 0.98, 0.2]],
  dining: [[0.88, 0.28, 1, 0.72, 0.25], [0.24, 0.4, 0.38, 0.52, 0.2]],
  bbq: [[0.41, 0.24, 0.67, 0.56, 0.35], [0.66, 0.3, 1, 0.9, 0.45], [0.18, 0.2, 0.28, 0.62, 0.06], [0, 0.68, 0.26, 0.98, 0.4]],
  chengdu: [[0.11, 0.17, 0.235, 0.35, 0.06], [0.2, 0.36, 0.285, 0.56, 0.06], [0.38, 0.25, 0.52, 0.46, 0.06], [0.535, 0.27, 0.65, 0.42, 0.06], [0.67, 0.25, 0.8, 0.45, 0.06], [0.44, 0.5, 0.95, 0.6, 0.28], [0, 0.67, 1, 0.95, 0.12]],
};
export const lookTile = (look: string) => LOOK[look].wall;

const D = 5.4, H = 3.3;

/** Hanging lamp: cord and a rounded glowing shade. */
export function drop(k: Pen, x: number, c: number, z: number, len: number, col: Hex, r = 0.15) {
  k.use(IN('steel-dark', '#222222', 0.1)); k.box(x - 0.012, c - len, z - 0.012, x + 0.012, c, z + 0.012, 9);
  k.use(lamp(col, 1.4, { indoor: 0.8 })); k.lathe(x, c - len - r * 1.5, z, [[0.01, 0], [r * 0.7, r * 0.2], [r, r * 0.7], [r * 0.75, r * 1.2], [0.03, r * 1.55]], 10);
}

/**
 * One shop interior behind the opening s0..s1 at depth d0. Drivers approach from +s, so the left-hand wall
 * leans in toward the back and the fittings stand where that view lands.
 */
export function interior(k: Pen, sh: Shop, s0: number, s1: number, d0: number, y: number, head: number, seed: number) {
  const L = LOOK[sh.look ?? 'chengdu'], a = Math.max(0.15, s0 - 0.1), b = Math.min(k.w - 0.15, s1 + 0.25), d1 = d0 - D, c = Math.max(y + H, head + 0.05);
  const lean = Math.min(2.0, (b - a) * 0.4), aa = a + lean;
  const g = L.g * sh.power * 0.7, col = mixHex(sh.light, '#ffffff', 0.35);
  const z = (t: number) => d0 - t, lx = (t: number) => a + (lean * t) / D;
  const flip = L.kind === 'eat' || L.kind === 'pot' ? seed % 4 === 0 : false;
  k.use(glow(L.floor, g * 0.8, col)); k.uvq([a, y, d0], [b, y, d0], [b, y, d1], [aa, y, d1]);
  k.use(glow(L.ceil, g * 0.8, col)); k.uvq([aa, c, d1], [b, c, d1], [b, c, d0], [a, c, d0], [0, 1, 1, 0]);
  const wt = y + 3.0;
  k.use(glow(L.wall, g, col)); k.wallq(a, d0, aa, d1, y, wt, flip ? [1, 0.02, 0, 0.98] : [0, 0.02, 1, 0.98]);
  const span = Math.min(1, (b - aa) / 5.3), u0 = hash(seed, 1) * (1 - span);
  if (L.back) k.use(glow(L.back, g, col));
  k.crop(aa, y, b, wt, d1, [u0, 0.02, u0 + span, 0.98]);
  const F = (mat: HeroSurface['mat'], t: Hex, q = 2) => IN(mat, t, Math.round((0.35 - (q / D) * 0.15) * 20) / 20, { glowColor: col });
  k.use(F('plaster', L.side, 3)); k.side(b, y, c, d1, d0, -1); k.wallq(a, d0, aa, d1, wt, c); k.rect(aa, wt, b, c, d1);
  k.back(a, y, s0, c, d0 - 0.01); k.back(s1, y, b, c, d0 - 0.01); k.back(s0, head, s1, c, d0 - 0.01);
  k.use(F('timber', L.ceil === 'c_pale' ? '#a89c8c' : '#3e2e26', 2));
  for (let t = 1.2; t < D; t += 1.5) k.box(lx(t), c - 0.16, z(t) - 0.06, b, c, z(t) + 0.06, 35);

  const bulb = mixHex(sh.light, '#ffc080', 0.3), P = k.sub(a, d0, aa, d1);
  const table = (x: number, t: number, w = 0.7, l = 0.9) => {
    k.use(F('timber', L.top, t)); k.box(x - w / 2, y + 0.71, z(t) - l / 2, x + w / 2, y + 0.76, z(t) + l / 2, 61);
    k.use(F('steel-dark', '#2a2a2a', t)); k.box(x - 0.04, y, z(t) - 0.04, x + 0.04, y + 0.71, z(t) + 0.04, 13);
    if (L.kind === 'pot') {
      k.use(F('steel-brushed', '#b8b8b8', t)); k.cyl(x, z(t), 0.2, y + 0.76, y + 0.86, 10);
      k.use(IN('paint', sh.look === 'coco' ? '#e8e0c8' : '#b83a20', 0.5)); k.cyl(x, z(t), 0.17, y + 0.86, y + 0.865, 10);
    }
    k.use(F('paint', '#f0ece4', t)); k.cyl(x + 0.22, z(t) + 0.25, 0.07, y + 0.76, y + 0.82, 6); k.cyl(x - 0.2, z(t) - 0.28, 0.1, y + 0.76, y + 0.78, 6);
  };
  const seat = (x: number, t: number, ang: number) => chair(k, x, y, z(t), ang, L.seat, L.kind === 'pot' || L.kind === 'hall' || L.kind === 'buffet' ? 'wood' : 'soft');
  const counter = (x: number, t0: number, t1: number, dep = 0.6, h = 1.0) => {
    k.use(F('timber', L.body, t0)); k.box(x - dep, y, z(t1), x, y + h, z(t0), 11);
    k.use(F('timber', L.top, t0)); k.box(x - dep, y + h, z(t1), x + 0.04, y + h + 0.05, z(t0) + 0.04, 59);
    k.use(lamp(bulb, 0.8, { indoor: 0.7 })); k.box(x, y + h - 0.08, z(t1), x + 0.02, y + h - 0.04, z(t0), 8);
  };
  /** Display block whose photographed face looks toward oncoming drivers. */
  const show = (x: number, t0: number, t1: number, h: number, dep: number, tile: string) => {
    k.use(F('steel-dark', '#2a2a2a', t0)); k.box(x - dep, y, z(t1), x, y + h, z(t0), 23);
    k.use(glow(tile, g * 1.1, col)); k.wallq(x + 0.005, z(t0), x + 0.005, z(t1), y, y + h);
  };
  const mid = (s0 + s1) / 2;
  // modelled relief over the photographed wall
  const skin = glow(L.wall, g, col), edge = F('timber', L.ceil === 'c_pale' ? '#a89c8c' : '#4a362a', 2);
  for (const [x0, t0, x1, t1, e] of PROUD[sh.look ?? 'chengdu']) {
    const [p, q] = flip ? [1 - x1, 1 - x0] : [x0, x1], A = p * P.w, B = q * P.w;
    const h0 = y + ((1 - t1 - 0.02) / 0.96) * 3.0, h1 = y + ((1 - t0 - 0.02) / 0.96) * 3.0;
    P.use(edge); P.box(A, h0, 0, B, h1, e, 60);
    P.use(skin); P.crop(A, h0, B, h1, e, flip ? [x1, 1 - t1, x0, 1 - t0] : [x0, 1 - t1, x1, 1 - t0]);
  }
  // bulkhead over the entrance and a post dividing the room
  k.use(edge); k.box(a, c - 0.45, z(0.5), b, c, d0, 34);
  if (L.kind === 'eat' || L.kind === 'pot' || L.kind === 'bar') {
    const px = lx(3.2) + 2.1;
    if (px < b - 0.8) { k.box(px - 0.12, y, z(3.3), px + 0.12, c, z(3.06), 13); k.use(lamp(bulb, 1.0, { indoor: 0.8 })); k.box(px + 0.12, y + 1.8, z(3.24), px + 0.18, y + 2.1, z(3.12), 11); }
  }
  // cove light along the wall head
  P.use(lamp(bulb, 0.7, { indoor: 0.8 })); P.box(0.3, wt - 0.04, 0.02, P.w - 0.3, wt, 0.08, 33);
  if (L.kind === 'eat' || L.kind === 'pot') {
    P.use(F('fabric', L.seat, 3)); P.box(1.2, y, 0, P.w - 0.3, y + 0.45, 0.6, 29); P.box(1.2, y + 0.45, 0, P.w - 0.3, y + 0.95, 0.36, 29);
    // booth dividers
    P.use(edge); for (let i = 0; i < 4; i++) { const x = 1.2 + i * 1.38; if (x < P.w - 0.2) P.box(x, y, 0, x + 0.05, y + 1.25, 0.75, 13); }
    for (let i = 0; i < 3; i++) {
      const t = 1.8 + i * 1.3, x = lx(t) + 1.1;
      table(x, t); seat(x + 0.62, t, -1.5708);
      if (L.lanterns) lantern(k, x, c, z(t), 'round', '#e02a20', 0.17, 0.6); else drop(k, x, c, z(t), 0.8, bulb);
    }
    counter(a + 1.1, 0.3, 0.9, 0.8, 1.05);
    if (b - a > 4) for (let i = 0; i < 2; i++) { const t = 1.6 + i * 2.0, x = b - 0.8; table(x, t); seat(x, t - 0.7, Math.PI); seat(x, t + 0.7, 0); drop(k, x, c, z(t), 0.8, bulb); }
    drop(k, mid, c, z(0.8), 0.6, bulb, 0.17);
  } else if (L.kind === 'hall') {
    if (sh.look === 'loklok') {
      // timber dado, a bottle shelf and a skewer counter break up the bare wall
      P.use(F('timber', '#6a4430', 3)); P.box(0, y, 0, P.w, y + 1.2, 0.08, 17); P.box(0, y + 1.2, 0, P.w, y + 1.26, 0.14, 49);
      P.use(F('timber', '#5a3a28', 3)); for (const v of [1.55, 2.0, 2.45]) P.box(2.9, y + v, 0, P.w - 0.3, y + v + 0.05, 0.28, 49);
      const jars = ['#a83a24', '#c89a40', '#4a6a3a', '#e0d0b0'];
      for (let r = 0; r < 2; r++) for (let i = 0; i < 10; i++) { P.use(F('paint', jars[(i + r * 2) % 4], 3)); P.cyl(3.1 + i * ((P.w - 3.6) / 10), 0.14, 0.07, y + 1.6 + r * 0.45, y + 1.85 + r * 0.45, 6); }
    }
    // loose tables with stools, a fridge and a slatted screen
    for (const [t, off] of [[1.5, 1.3], [3.9, 1.2]]) {
      const x = lx(t) + off;
      table(x, t); seat(x + 0.62, t, -1.5708); seat(x, t - 0.75, 0); seat(x, t + 0.75, Math.PI); drop(k, x, c, z(t), 0.8, bulb, 0.18);
    }
    if (b - a > 4) { const x = b - 0.8; table(x, 2.4); seat(x, 1.65, 0); seat(x, 3.15, Math.PI); drop(k, x, c, z(2.4), 0.8, bulb); }
    show(b - 0.3, 4.0, 4.7, 1.8, 0.6, 'fridge');
    k.use(F('timber', L.body, 2.6)); for (let i = 0; i < 5; i++) { const x = lx(2.6) + 0.1 + i * 0.16; k.box(x, y, z(2.6) - 0.03, x + 0.06, c, z(2.6) + 0.03, 13); }
  } else if (L.kind === 'buffet') {
    const x = aa + 0.9;
    counter(x, 1.4, 4.0, 0.7, 0.85);
    k.use(glow('case', g * 1.1, col)); k.uvq([x, y + 0.91, z(1.45)], [x, y + 0.91, z(3.95)], [x - 0.6, y + 1.15, z(3.95)], [x - 0.6, y + 1.15, z(1.45)]);
    k.use(F('steel-brushed', '#b8b8b8', 2)); for (const t of [1.5, 3.9]) k.box(x - 0.3, y + 1, z(t) - 0.02, x - 0.26, y + 1.5, z(t) + 0.02, 13);
    k.use(lamp(bulb, 1.0, { indoor: 0.8 })); k.box(x - 0.32, y + 1.5, z(3.9), x - 0.24, y + 1.55, z(1.5), 63);
    show(b - 0.3, 4.2, 4.9, 1.8, 0.6, 'fridge');
    const tx = b - 0.9; table(tx, 1.5); seat(tx - 0.62, 1.5, 1.5708); seat(tx, 2.25, Math.PI);
    k.use(lamp(bulb, 1.0, { indoor: 0.8 })); for (let t = 1; t < D; t += 1.6) k.box(mid - 0.5, c - 0.2, z(t) - 0.05, mid + 0.5, c - 0.16, z(t) + 0.05, 45);
  } else if (L.kind === 'bar') {
    const x = aa + 1.0;
    counter(x, 1.2, 4.8, 0.6, 1.05);
    for (let i = 0; i < 4; i++) chair(k, x + 0.35, y, z(1.7 + i * 0.85), 0, L.seat, 'stool');
    k.use(F('steel-brushed', '#c0a060', 2)); for (let i = 0; i < 5; i++) k.cyl(x - 0.3, z(2.0 + i * 0.4), 0.04, y + 1.1, y + 1.4, 5);
    for (let i = 0; i < 3; i++) drop(k, x - 0.1, c, z(1.6 + i * 1.3), 0.8, bulb, 0.12);
    for (let i = 0; i < 2; i++) {
      const t = 1.2 + i * 2.0, tx = Math.min(b - 0.7, x + 1.5);
      k.use(F('timber', L.top, t)); k.cyl(tx, z(t), 0.32, y + 1.0, y + 1.04, 10);
      k.use(F('steel-dark', '#2a2a2a', t)); k.box(tx - 0.03, y, z(t) - 0.03, tx + 0.03, y + 1.0, z(t) + 0.03, 13);
      chair(k, tx, y, z(t + 0.55), 0, L.seat, 'stool'); chair(k, tx, y, z(t - 0.55), 0, L.seat, 'stool'); drop(k, tx, c, z(t), 0.8, bulb, 0.12);
    }
  } else {
    // shelf boards stand off the photographed stock
    P.use(F('timber', L.body, 2)); for (const v of [0.9, 1.6, 2.0, 2.5]) P.box(0.2, y + v, 0, P.w - 0.2, y + v + 0.04, 0.32, 49);
    for (let x = 0.2; x < P.w; x += 1.4) P.box(x, y, 0, x + 0.06, y + 2.6, 0.36, 13);
    for (const [t, h, u] of [[1.6, 1.3, 0.1], [3.4, 1.6, 0.55]]) {
      const x = Math.min(b - 0.6, lx(t) + 1.9);
      k.use(F('timber', L.body, t)); k.box(x - 0.5, y, z(t + 1.1), x, y + h, z(t), 17);
      k.use(glow(L.wall, g, col)); k.wallq(x + 0.005, z(t), x + 0.005, z(t + 1.1), y, y + h, [u, 0.1, u + 0.2, 0.5]);
    }
    if (L.ceil === 'c_pale') { k.use(lamp('#fff4e4', 1.2, { indoor: 0.8 })); for (let t = 1; t < D; t += 1.6) k.box(mid - 0.04, c - 0.1, z(t + 1), mid + 0.04, c - 0.05, z(t), 45); }
    else for (let t = 1.2; t < D; t += 1.5) drop(k, mid, c, z(t), 0.5, bulb, 0.14);
  }
  if (L.menu) {
    const t = 2.2, x0 = Math.max(lx(t) + 0.5, mid - 0.3), x1 = Math.min(b - 0.2, x0 + 1.4);
    k.use(F('steel-dark', '#222222')); k.box(x0 - 0.03, y + 2.22, z(t) - 0.06, x1 + 0.03, y + 2.98, z(t), 28);
    for (const x of [x0 + 0.2, x1 - 0.2]) k.box(x, y + 2.98, z(t) - 0.04, x + 0.02, c, z(t) - 0.02, 9);
    k.use(glow(L.menu, 0.9, col)); k.rect(x0, y + 2.25, x1, y + 2.95, z(t) + 0.005);
  }
}
