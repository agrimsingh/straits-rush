// Shopfronts and the modelled rooms behind them.
import { mixHex } from '../../../core/geom';
import type { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroFrame } from '../../api';
import { hinge } from './kit';
import type { Kit } from './kit';
import { GLASS, LAMP, STEEL, inner, paint, wood } from './look';
import type { Tenant } from './look';

const FL = 0.12;
const BOTTLES = ['#3a6a3a', '#a0602a', '#7a2a2a', '#c8b890', '#2a3a5a', '#d8d8c8'];

function chair(k: Kit, f: HeroFrame, s: number, d: number, dir: number, col: Hex, t: Tenant) {
  k.use(inner('timber', col, 0.08, t.warm));
  k.box(f, s - 0.21, FL + 0.42, d - 0.21, s + 0.21, FL + 0.48, d + 0.21, 31);
  const b = s + dir * 0.19;
  k.box(f, b - 0.025, FL + 0.48, d - 0.2, b + 0.025, FL + 0.92, d + 0.2, 28);
  k.use(inner('steel-dark', '#2a2a2a', 0.04));
  for (const o of [-0.17, 0.17]) for (const e of [-0.17, 0.17]) k.box(f, s + o - 0.02, FL, d + e - 0.02, s + o + 0.02, FL + 0.42, d + e + 0.02, 9);
}

function table(k: Kit, f: HeroFrame, s: number, d: number, t: Tenant, r: Rng, seat: Hex) {
  const top = r.chance(0.3) ? inner('marble', '#d8d2c8', 0.08, t.warm) : inner('timber', r.pick(['#8a5a36', '#6a4430', '#a07a50']), 0.08, t.warm);
  k.use(inner('steel-dark', '#2a2a2a', 0.04)); k.box(f, s - 0.04, FL, d - 0.04, s + 0.04, FL + 0.72, d + 0.04, 13);
  k.box(f, s - 0.25, FL, d - 0.25, s + 0.25, FL + 0.04, d + 0.25, 17);
  k.use(top); k.box(f, s - 0.4, FL + 0.72, d - 0.45, s + 0.4, FL + 0.77, d + 0.45, 31);
  chair(k, f, s - 0.68, d, -1, seat, t); chair(k, f, s + 0.68, d, 1, seat, t);
  k.use(LAMP); k.box(f, s - 0.04, FL + 0.77, d - 0.04, s + 0.04, FL + 0.87, d + 0.04, 29);
}

function pendant(k: Kit, f: HeroFrame, s: number, d: number, ceil: number, drop: number, col: Hex) {
  k.use(STEEL); k.box(f, s - 0.012, ceil - drop, d - 0.012, s + 0.012, ceil, d + 0.012, 5);
  const [x, , z] = k.p(f, s, 0, d);
  k.use({ mat: 'emissive', tint: '#f4e4c8', glow: 2.0, glowColor: col });
  k.cyl(x, z, 0.2, ceil - drop - 0.22, ceil - drop, 6, 0.06, false);
  k.flat(f, s - 0.14, s + 0.14, d - 0.14, d + 0.14, ceil - drop - 0.21, true);
}

function shelves(k: Kit, f: HeroFrame, a: number, b: number, back: number, t: Tenant, r: Rng) {
  k.use({ mat: 'emissive', tint: '#b89870', glow: 0.45, glowColor: t.warm }); k.rect(f, a, 1.3, b, 2.65, back + 0.03);
  for (let i = 0; i < 3; i++) {
    const y = 1.35 + i * 0.43;
    k.use(inner('timber', '#3a2618', 0.08)); k.box(f, a, y, back, b, y + 0.05, back + 0.3, 49);
    for (let x = a + 0.1; x < b - 0.15; x += r.range(0.16, 0.3)) {
      k.use(inner('paint', r.pick(BOTTLES), 0.25, t.warm));
      k.rect(f, x, y + 0.05, x + 0.09, y + r.range(0.24, 0.34), back + 0.2);
    }
  }
}

function counter(k: Kit, f: HeroFrame, a: number, b: number, d: number, t: Tenant, r: Rng) {
  k.use(inner(r.pick(['tile', 'timber', 'brick'] as const), r.pick(['#5a3a26', '#2e4a44', '#7a2e26', '#3a3a3c']), 0.1, t.warm));
  k.box(f, a, FL, d - 0.6, b, 1.05, d, 13);
  k.use(inner('marble', '#cfc6b8', 0.1, t.warm)); k.box(f, a - 0.05, 1.05, d - 0.65, b + 0.05, 1.11, d + 0.1, 31);
  k.use({ mat: 'emissive', tint: '#c8a070', glow: 0.8, glowColor: t.warm }); k.rect(f, a + 0.05, 0.96, b - 0.05, 1.01, d + 0.01);
  for (let x = a + 0.4; x < b - 0.2; x += 0.75) {
    k.use(inner('steel-dark', '#2a2a2a', 0.04)); k.box(f, x - 0.03, FL, d + 0.42, x + 0.03, 0.8, d + 0.48, 13);
    k.use(inner('fabric', '#6a2a20', 0.1, t.warm)); k.box(f, x - 0.18, 0.8, d + 0.27, x + 0.18, 0.88, d + 0.63, 31);
  }
}

function plant(k: Kit, f: HeroFrame, s: number, d: number) {
  const [x, , z] = k.p(f, s, 0, d);
  k.use(inner('plaster', '#b8a898', 0.08)); k.cyl(x, z, 0.2, FL, 0.6, 6, 0.26, false);
  k.use({ mat: 'foliage', indoor: 0.7, glow: 0.1 }); k.blob(k.p(f, s, 1.0, d), 0.32, 0.45, 0.32, 6, 0.5); k.blob(k.p(f, s + 0.08, 1.45, d), 0.24, 0.3, 0.24, 6, 0.5);
}

/** Room behind a shopfront. `d` is the shopfront plane. */
export function interior(k: Kit, f: HeroFrame, s0: number, s1: number, ceil: number, d: number, depth: number, t: Tenant, r: Rng, layout = r.int(0, 2)) {
  const b = d - depth, c = (s0 + s1) / 2, w = s1 - s0;
  const seat = r.pick(['#7a2a24', '#3a4a3a', '#5a4030', '#2a3448', '#8a6a3a']);
  const wall = layout === 2 && w > 3.6 && t.room !== 'lobby' ? inner('brick', '#9a6a54', 0.08, t.warm) : inner('plaster-rough', mixHex(t.inner, '#a8a49c', 0.35), 0.08, t.warm);
  k.use(wall); k.side(f, s0, FL, ceil, b, d, 1); k.side(f, s1, FL, ceil, b, d, -1);
  k.use(r.chance(0.5) ? inner('terracotta-floor', '#9a6a52', 0.06, t.warm) : inner('timber', r.pick(['#6e4a32', '#5a4a40', '#8a6a50']), 0.06, t.warm)); k.flat(f, s0, s1, b, d, FL);
  k.use(inner('plaster', r.pick(['#a89880', '#4a403a', '#b0a898']), 0.12, t.warm)); k.flat(f, s0, s1, b, d, ceil, true);
  k.use(inner('timber', '#3e2a1e', 0.08, t.warm));
  for (let q = d - 1.0; q > b + 0.5; q -= 1.6) k.box(f, s0, ceil - 0.22, q - 0.1, s1, ceil, q + 0.1, 35);
  k.use(inner('timber', t.joinery, 0.08, t.warm));
  k.box(f, s0, FL, b, s0 + 0.05, 1.1, d - 0.1, 24); k.box(f, s1 - 0.05, FL, b, s1, 1.1, d - 0.1, 20);

  // back wall: an opening onto a deeper dining room
  const deep = (a: number, z: number) => {
    k.use(wall); k.wall(f, s0, FL, s1, ceil, b, [[a, FL, z, 2.7]]);
    k.reveal(f, a, FL, z, 2.7, b - 0.4, b);
    k.pane(f, a, FL, z, 2.7, b - 0.4, { room: t.room === 'lobby' || t.room === 'kopitiam' ? t.room : 'restaurant', lit: 0.85, kelvin: r.pick([2500, 2700, 3000]), seed: r.int(1, 999), reflect: 0, depth: 6 });
    k.use(inner('timber', t.joinery, 0.08, t.warm)); k.box(f, a - 0.1, 2.7, b, z + 0.1, 2.85, b + 0.06, 33);
  };

  if (t.room === 'lobby') {
    deep(c - 0.9, c + 0.9);
    k.use({ mat: 'paint', tint: '#a81e24', indoor: 0.6, glow: 0.5, glowColor: '#ff3020' });
    k.rect(f, s0 + 0.4, 1.2, c - 1.2, 2.6, b + 0.03); k.rect(f, c + 1.2, 1.2, s1 - 0.4, 2.6, b + 0.03);
    k.sign(f, c - 0.9, 2.95, c + 0.9, 3.4, b + 0.04, t.name, '#c8202a', 1.0, 'sans', 700);
    k.use(inner('marble', '#d8d0c4', 0.1, t.warm)); k.box(f, s1 - 1.6, FL, d - 3.4, s1 - 0.9, 1.15, d - 1.8, 31);
    k.use(inner('fabric', '#8a2a24', 0.1, t.warm)); k.box(f, s0 + 0.1, FL, d - 4, s0 + 0.7, 0.58, d - 1.0, 27); k.box(f, s0 + 0.1, 0.58, d - 4, s0 + 0.3, 1.1, d - 1.0, 27);
    plant(k, f, s1 - 0.5, d - 0.8);
  } else if (w < 3.6) {
    deep(s0 + 0.5, s1 - 0.5);
    table(k, f, c, d - 1.8, t, r, seat);
  } else if (layout === 0) {
    k.use(wall); k.rect(f, s0, FL, s1, ceil, b);
    k.use(inner('timber', t.joinery, 0.08, t.warm)); k.rect(f, s0, FL, s1, 1.1, b + 0.02);
    const bw = Math.min(w - 1.0, 3.4);
    shelves(k, f, c - bw / 2, c + bw / 2, b, t, r); counter(k, f, c - bw / 2, c + bw / 2, b + 1.4, t, r);
    table(k, f, c - w * 0.24, d - 1.3, t, r, seat);
    if (depth > 5.5) table(k, f, c + w * 0.24, d - 2.7, t, r, seat);
  } else if (layout === 1) {
    deep(c - Math.min(w / 2 - 0.7, 2.6), c + Math.min(w / 2 - 0.7, 2.6));
    if (w > 7) { table(k, f, c, d - 1.6, t, r, seat); table(k, f, c + 0.4, d - 3.6, t, r, seat); }
    // banquette along one wall
    k.use(inner('fabric', seat, 0.1, t.warm));
    k.box(f, s0 + 0.05, FL, b + 0.6, s0 + 0.65, 0.58, d - 0.6, 27); k.box(f, s0 + 0.05, 0.58, b + 0.6, s0 + 0.25, 1.25, d - 0.6, 27);
    for (let q = d - 1.4; q > b + 1; q -= 1.7) {
      k.use(inner('timber', '#7a5236', 0.08, t.warm)); k.box(f, s0 + 0.8, 0.84, q - 0.4, s0 + 1.6, 0.89, q + 0.4, 31);
      k.use(inner('steel-dark', '#2a2a2a', 0.04)); k.box(f, s0 + 1.16, FL, q - 0.04, s0 + 1.24, 0.84, q + 0.04, 13);
      chair(k, f, s0 + 1.9, q, 1, '#4a3020', t);
    }
    table(k, f, s1 - 1.1, d - 2.2, t, r, seat);
    plant(k, f, s1 - 0.5, b + 0.6);
  } else {
    deep(Math.max(c + 0.2, s1 - 4.5), s1 - 0.4);
    shelves(k, f, s0 + 0.3, Math.min(c - 0.2, s0 + 3), b, t, r);
    if (w > 7) table(k, f, c + 0.8, d - 2.4, t, r, seat);
    // side bar
    k.use(inner('timber', '#4a3022', 0.1, t.warm)); k.box(f, s0 + 0.9, FL, b + 0.8, s0 + 1.5, 1.05, d - 1.6, 31);
    k.use(inner('marble', '#d0c8bc', 0.1, t.warm)); k.box(f, s0 + 0.85, 1.05, b + 0.75, s0 + 1.6, 1.11, d - 1.55, 31);
    for (let q = d - 2.0; q > b + 1; q -= 0.8) {
      k.use(inner('steel-dark', '#2a2a2a', 0.04)); k.box(f, s0 + 1.95, FL, q - 0.03, s0 + 2.01, 0.8, q + 0.03, 13);
      k.use(inner('fabric', seat, 0.1, t.warm)); k.box(f, s0 + 1.8, 0.8, q - 0.18, s0 + 2.16, 0.88, q + 0.18, 31);
    }
    table(k, f, s1 - 1.1, d - 1.5, t, r, seat);
  }
  // framed pictures
  for (const [x, dir] of [[s0 + 0.03, 1], [s1 - 0.03, -1]] as const) for (let q = d - 1.2; q > b + 1.2; q -= 2.2) {
    k.use(inner('timber', '#2a1e16', 0.06)); k.side(f, x, 1.5, 2.5, q - 0.9, q, dir);
    k.use(inner('paint', r.pick(['#c8b088', '#6a8a8a', '#a85a48', '#d8d0c0', '#4a5a6a']), 0.15, t.warm)); k.side(f, x + dir * 0.02, 1.6, 2.4, q - 0.8, q - 0.1, dir);
  }
  const drop = r.range(0.6, 1.0);
  const np = w < 3.6 ? 1 : Math.max(2, Math.round(w / 2.4)), warm = mixHex(t.warm, '#fff0e0', 0.3);
  for (let q = d - 1.3; q > b + 0.8; q -= 1.8) for (let j = 0; j < np; j++) pendant(k, f, s0 + ((j + 0.5) * w) / np, q, ceil, drop, t.warm);
  const nl = Math.max(1, Math.round(w / 5));
  for (let j = 0; j < nl; j++) k.light(k.p(f, s0 + ((j + 0.5) * w) / nl, ceil - 0.7, d - depth * 0.4), warm, r.range(1.0, 1.8), depth + 2.5);
}

/** Shopfront filling [s0,s1] x [0,top] at depth d. */
export function shopfront(k: Kit, f: HeroFrame, s0: number, s1: number, top: number, d: number, depth: number, t: Tenant, r: Rng, sign = true, layout?: number) {
  const head = sign ? top - 0.7 : top - 0.15, w = s1 - s0;
  interior(k, f, s0, s1, top - 0.1, d, depth, t, r, layout);
  const J = wood(t.joinery);
  // fascia and sign
  k.use(paint(t.board, 0.5)); k.box(f, s0, head, d - 0.1, s1, top, d + 0.12, 33);
  if (sign) {
    const sw = Math.min(w - 0.6, Math.max(1.8, t.name.length * 0.27)), c = (s0 + s1) / 2;
    k.sign(f, c - sw / 2, head + 0.14, c + sw / 2, top - 0.14, d + 0.14, t.name, t.ink, 1.1, t.font, 700);
  }
  k.use({ mat: 'granite', tint: '#77736c' }); k.box(f, s0, -0.3, d - 0.1, s1, FL, d + 0.3, 17);
  k.use(J);
  k.box(f, s0, FL, d - 0.1, s0 + 0.14, head, d + 0.06, 9); k.box(f, s1 - 0.14, FL, d - 0.1, s1, head, d + 0.06, 5);
  const a = s0 + 0.14, z = s1 - 0.14, n = Math.max(2, Math.round((z - a) / 1.15)), pw = (z - a) / n;
  const transom = head - 0.5;
  const glazed = (x0: number, x1: number, kick: number) => {
    k.use(GLASS); k.rect(f, x0, FL + kick, x1, head, d - 0.03);
    k.use(J);
    if (kick > 0) { k.box(f, x0, FL, d - 0.08, x1, FL + kick, d + 0.02, 17); k.box(f, x0 + 0.12, FL + 0.12, d + 0.02, x1 - 0.12, FL + kick - 0.12, d + 0.05, 29); }
    k.box(f, x0, transom, d - 0.07, x1, transom + 0.07, d + 0.02, 49);
  };
  if (t.front === 'open') {
    k.use(GLASS); k.rect(f, a, transom, z, head, d - 0.03);
    k.use(J); k.box(f, a, transom - 0.08, d - 0.1, z, transom, d + 0.04, 49);
    for (let i = 1; i < n; i++) k.box(f, a + i * pw - 0.03, transom, d - 0.07, a + i * pw + 0.03, head, d, 13);
    // folded leaves stacked at the jambs
    for (let i = 0; i < 3; i++) {
      k.box(f, a + i * 0.08, FL, d - 0.9, a + i * 0.08 + 0.05, transom - 0.1, d - 0.1, 13);
      k.box(f, z - i * 0.08 - 0.05, FL, d - 0.9, z - i * 0.08, transom - 0.1, d - 0.1, 13);
    }
    // low planter rail
    k.use({ mat: 'timber', tint: '#6a4a30' }); k.box(f, a + 0.4, FL, d + 0.1, a + 1.8, 0.6, d + 0.45, 29);
    k.use({ mat: 'foliage' }); for (let j = 0; j < 3; j++) k.blob(k.p(f, a + 0.65 + j * 0.45, 0.78, d + 0.28), 0.3, 0.26, 0.24, 6, 0.4);
  } else {
    const door = Math.floor(n / 2);
    for (let i = 0; i < n; i++) {
      const x0 = a + i * pw, x1 = x0 + pw;
      if (i > 0) { k.use(J); k.box(f, x0 - 0.05, FL, d - 0.1, x0 + 0.05, head, d + 0.05, 13); }
      if (i === door && t.front !== 'glass') {
        // open doorway with the leaf swung in
        k.use(J); k.box(f, x0, transom - 0.05, d - 0.1, x1, transom + 0.05, d + 0.04, 49);
        k.use(GLASS); k.rect(f, x0, transom, x1, head, d - 0.03);
        const g = hinge(f, x0 + 0.05, d - 0.1, -1.25);
        k.use(J); k.box(g, 0, FL, -0.03, 0.08, transom - 0.05, 0.03, 15); k.box(g, pw - 0.15, FL, -0.03, pw - 0.07, transom - 0.05, 0.03, 15);
        k.box(g, 0.08, FL, -0.03, pw - 0.15, 0.5, 0.03, 19);
        k.use(GLASS); k.rect(g, 0.08, 0.5, pw - 0.15, transom - 0.05, 0); k.quad(k.p(g, pw - 0.15, 0.5), k.p(g, 0.08, 0.5), k.p(g, 0.08, transom - 0.05), k.p(g, pw - 0.15, transom - 0.05));
        continue;
      }
      if (t.front === 'fold' && i === door + 1) { k.use(J); k.box(f, x0, transom - 0.05, d - 0.1, x1, transom + 0.05, d + 0.04, 49); k.use(GLASS); k.rect(f, x0, transom, x1, head, d - 0.03); continue; }
      glazed(x0, x1, i === door ? 0.15 : t.front === 'timber' ? 0.85 : 0.4);
      if (t.front === 'timber') { k.use(J); k.box(f, (x0 + x1) / 2 - 0.025, 1.0, d - 0.05, (x0 + x1) / 2 + 0.025, transom, d, 13); k.box(f, x0, 1.8, d - 0.05, x1, 1.85, d, 49); }
      if (i === door) { k.use({ mat: 'bronze', rough: 0.3 }); k.box(f, x1 - 0.2, 0.9, d, x1 - 0.16, 1.5, d + 0.08, 13); }
    }
  }
}

/** A-frame menu board. */
export function menuBoard(k: Kit, f: HeroFrame, s: number, d: number, t: Tenant) {
  const g = hinge(f, s, d, 0.35);
  k.use({ mat: 'timber', tint: '#5a3c28' }); k.box(g, -0.3, 0, -0.04, 0.3, 1.1, 0.04, 31);
  k.use(paint('#1e2220', 0.8)); k.rect(g, -0.25, 0.35, 0.25, 1.04, 0.05);
  k.sign(g, -0.22, 0.82, 0.22, 0.98, 0.06, 'MENU', t.ink, 0.4, 'sans', 700);
  k.use(paint('#b8b4a8')); for (let y = 0.45; y < 0.75; y += 0.08) k.rect(g, -0.18, y, 0.12, y + 0.025, 0.055);
}

/** Bistro set standing in the five-foot way. */
export function bistro(k: Kit, f: HeroFrame, s: number, d: number, col: Hex) {
  const [x, , z] = k.p(f, s, 0, d);
  k.use(STEEL); k.cyl(x, z, 0.03, 0, 0.74, 5, 0.03, false); k.cyl(x, z, 0.22, 0.02, 0.06, 8);
  k.use({ mat: 'marble', tint: '#d8d2c6', rough: 0.25 }); k.cyl(x, z, 0.36, 0.73, 0.77, 10);
  k.use({ mat: 'timber', tint: col });
  for (const o of [-1, 1]) {
    const q = s + o * 0.62;
    k.box(f, q - 0.2, 0.42, d - 0.2, q + 0.2, 0.47, d + 0.2, 63);
    k.box(f, q + o * 0.18 - 0.02, 0.47, d - 0.2, q + o * 0.18 + 0.02, 0.9, d + 0.2, 31);
    for (const e of [-0.17, 0.17]) for (const g of [-0.17, 0.17]) k.box(f, q + e - 0.02, 0, d + g - 0.02, q + e + 0.02, 0.42, d + g + 0.02, 13);
  }
}
