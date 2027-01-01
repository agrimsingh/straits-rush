// Three-storey podium: shopfronts on Banda Street under two railed galleries.
import type { HeroRoom } from '../../api';
import { art, BOT, FRONT, glowSign, hash, lamp, LEFT, M, mod, mute, paint, RIGHT, S, TOP } from './kit';
import type { Hex, HeroSurface, Pen } from './kit';
import { BACKF, BASE, BAY, col, DARKF, DECK, L2, L3, MESH, NB, NOTCH, P0, P1, PF, RAIL, REVEAL, SOFFIT, STACKS, TRIM, VOID, WALK, wall, WALL, WHITE } from './look';
import { acUnit, awning, bin, bollard, cabinet, cctv, counter, fan, IN, lantern, lit, meter, pipe, shrub, standee, tableSet } from './props';
import { E1, E2, E3, G0, G1 } from './tower';

/** Depths behind the column line. */
const GAL = -2.6, SHOP = -2.4, SLAB = 0.45, CW = 0.24;
const COOL: Hex = '#cfdcff';
const GWALL = wall('#b4b6b6', { fill: 0.08, ao: 0.7, wear: 0.2 });
const GCEIL = wall('#b6b8b8', { fill: 0.1, ao: 0.7, wear: 0.15 });
const FLOOR = S('concrete', '#9a968e', { wear: 0.4, rough: 0.8, fill: 0.1 });

type Kind = 'paint' | 'gold' | 'shop' | 'shut' | 'service' | 'kopi';
interface Bay {
  kind: Kind; aw?: Hex; top?: string; val?: string;
  /** Sign on the back wall of the second storey: tile, width, height, glow. */
  up?: [string, number, number, number];
  /** Banner on the railing: tile, width, offset. */
  ban?: [string, number, number];
  plants?: number;
}
const PAINT: Partial<Bay> = { kind: 'paint', aw: '#cc5a26', top: 'awpaint', val: 'vapaint' };
const KOPI: Partial<Bay> = { kind: 'kopi', aw: '#7a7a7c', top: 'awgrey', val: 'vagrey' };
const BAYS = [
  { kind: 'shut', aw: '#7e2a30', plants: 3 },
  { ...PAINT, up: ['longshan', 3.2, 0.6, 0.6], plants: 6 },
  { kind: 'shop', aw: '#d29c92', up: ['mirror2', 3.0, 0.6, 0.2], plants: 2 },
  { ...PAINT, up: ['xinsheng', 4.6, 0.8, 0.3], plants: 5 },
  { kind: 'gold', aw: '#c09a9a', top: 'awfaded', up: ['lee', 5.4, 0.9, 0.3], plants: 2 },
  { ...PAINT, up: ['lingxin', 3.2, 0.6, 2.2], ban: ['bcup', 4.2, 0.4] },
  { ...PAINT, up: ['yellow', 5.0, 0.6, 1.4] },
  { kind: 'shop', aw: '#c8667e', up: ['mirror', 3.1, 0.6, 0.3], plants: 2 },
  { kind: 'service', ban: ['bcup2', 3.0, 0.3] },
  { ...KOPI, ban: ['btrade', 5.2, 0.4] },
  { ...KOPI, ban: ['bhostel', 4.4, 0.2] },
  { ...KOPI, up: ['green', 3.8, 0.6, 1.4], ban: ['bblack', 4.4, 0.4], plants: 1 },
] as Bay[];

const ROOM: Record<Kind, HeroRoom> = { paint: 'shop', gold: 'shop', shop: 'shop', shut: 'dark', service: 'dark', kopi: 'kopitiam' };
const POWER: Record<Kind, number> = { paint: 0.08, gold: 0.2, shop: 0.3, shut: 0, service: 0.3, kopi: 1 };

function board(k: Pen, x: number, y: number, w: number, h: number, d: number, tile: string, glow: number) {
  k.use(paint('#4a4846')); k.box(x - w / 2, y, d, x + w / 2, y + h, d + 0.1, 60);
  k.use({ ...glowSign(tile, glow), fill: 0.12 }); k.rect(x - w / 2, y, x + w / 2, y + h, d + 0.1);
}
const banner = (k: Pen, a: number, y: number, w: number, h: number, d: number, tile: string) => { k.use(art(tile, { rough: 0.85, glow: 0.14, glowColor: '#e8ecff', fill: 0.1 })); k.rect(a, y, a + w, y + h, d); };
function diamond(k: Pen, x: number, y: number, d: number, r = 0.5) {
  k.use(paint('#f0f0ec', { glow: 0.06, glowColor: '#ffffff' })); k.shape([[x - r, y], [x, y - r], [x + r, y], [x, y + r]], d);
  banner(k, x - r / 2, y - r / 2, r, r, d + 0.01, 'cha');
}

/** White steel balustrade. */
function railing(k: Pen, a: number, b: number, y: number, d: number) {
  const w = b - a;
  if (k.lod) { k.use(MESH); k.rect(a, y, b, y + 1.05, d); return; }
  k.place(mod(k.m, 'rail', (q) => {
    const W = 6;
    q.use(RAIL);
    q.box(0, 1.0, -0.03, W, 1.06, 0.03, FRONT | TOP | BOT); q.box(0, 0.08, -0.02, W, 0.12, 0.02, FRONT | TOP);
    const n = 40;
    for (let i = 0; i <= n; i++) {
      const x = (i / n) * W, t = i % 10 === 0 ? 0.035 : 0.017;
      q.rect(x - t, i % 10 === 0 ? 0 : 0.1, x + t, 1.0, 0.01);
      q.side(x, 0.1, 1.0, -0.015, 0.015, 1);
    }
  }), a, y, d, { scale: [w / 6, 1, 1] });
}

function column(k: Pen, x: number, top: number) {
  k.use(wall(WHITE, { age: 0.12, wear: 0.18 }));
  if (k.lod) { k.box(x - CW, 0, -0.5, x + CW, top, 0.12, 13); return; }
  k.box(x - CW, WALK, -0.5, x + CW, top, 0.08, 14); k.bevel(x - CW, WALK, x + CW, top, 0.08, 0.12, 0.04);
  k.use(wall('#b8b6b0', { wear: 0.6 })); k.box(x - CW - 0.015, WALK, -0.515, x + CW + 0.015, WALK + 0.35, 0.135, 31);
  k.use(paint('#c8a840', { wear: 0.4 })); for (const e of [x - CW + 0.04, x + CW - 0.1]) k.rect(e, WALK + 0.35, e + 0.06, 1.9, 0.125);
}

/** Back wall of one gallery bay. */
function gallery(k: Pen, i: number, y: number, c: number, lvl: number) {
  const a = col(i) + CW, b = col(i + 1) - CW, B = BAYS[i], seed = i * 2 + lvl, mid = (a + b) / 2;
  const G = k.sub(0, GAL, 100, GAL);
  const flip = hash(seed, 5) < 0.5, dx = flip ? a + 0.8 : b - 1.8, wx0 = flip ? a + 2.4 : a + 0.6, wx1 = wx0 + 2.8;
  const door = [dx, y, dx + 1.0, y + 2.2], win = [wx0, y + 0.9, wx1, y + 2.1];
  G.use(GWALL); G.wall(col(i), y, col(i + 1), c, [door, win]);
  G.use(REVEAL); G.reveal(door[0], door[1], door[2], door[3], -0.15, 0); G.reveal(win[0], win[1], win[2], win[3], -0.15, 0);
  const on = lvl === 0 ? i === 1 || i === 5 || i === 11 : hash(seed, 6) < 0.12;
  G.pane(win[0], win[1], win[2], win[3], -0.15, { room: 'office', lit: on ? 0.5 : 0, kelvin: 4500, blind: 0.2 + hash(seed, 7) * 0.5, seed: 7000 + seed, tint: '#6a7078', reflect: 0.3, bars: [3, 1], frameColor: '#989a98', grade: { gain: 0.6 } });
  if (i === 6 && lvl === 0) { G.use(art('gate', { fill: 0.3 })); G.rect(door[0], door[1], door[2], door[3], -0.15); }
  else { G.use(paint(['#8a8478', '#6a7078', '#a8a49c', '#7a5a4a'][seed % 4], { fill: 0.3, wear: 0.3 })); G.rect(door[0], door[1], door[2], door[3], -0.15); }
  // services under the slab
  const pc = i >= 8 ? '#3a7a76' : '#a83a34';
  k.use(paint(pc, { fill: 0.2, wear: 0.3 })); k.tube([col(i), c - 0.25, -0.9], [col(i + 1), c - 0.25, -0.9], 0.06, 5);
  if (i % 3 !== 2) k.tube([col(i), c - 0.4, -1.9], [col(i + 1), c - 0.4, -1.9], 0.05, 5);
  k.use(lamp(COOL, 2.4)); k.box(mid - 0.6, c - 0.1, -1.9, mid + 0.6, c - 0.04, -1.78, 33);
  if (lvl === 1 || i % 2 === 0 || i > 8) k.light(mid, c - 0.6, -1.5, COOL, 1.6, 5.5);
  const n = Math.floor(hash(seed, 8) * 3);
  for (let j = 0; j < n; j++) acUnit(G, (flip ? b - 0.9 : a + 0.7) + (flip ? -1 : 1) * j * 1.1, y + ((lvl === 0 && B.up) || (lvl === 1 && i === 2) ? 0.15 : 2.2), 0);
  railing(k, a, b, y, -0.15);
  if (lvl === 0) {
    if (B.up) board(G, mid, y + (B.up[2] > 0.7 ? 2.05 : 2.2), B.up[1], B.up[2], 0.02, B.up[0], B.up[3]);
    if (B.ban) banner(k, a + B.ban[2], y + 0.08, B.ban[1], 1.0, -0.1, B.ban[0]);
    if (i === 11 && B.ban) { k.use(S('fabric', '#b87a50', { rough: 0.9 })); k.rect(a + B.ban[2] + B.ban[1] + 0.05, y + 0.1, b - 0.1, y + 1.05, -0.1); }
  }
  const np = (B.plants ?? 0) + (lvl && i < 4 ? 2 : 0);
  for (let j = 0; j < np; j++) shrub(k, a + 0.5 + ((b - a - 1) * (j + hash(seed, j, 9) * 0.6)) / np, y, -0.55 - hash(seed, j, 3) * 0.3, 1.2 + hash(seed, j, 4) * 0.6, i + j);
}

function extras(k: Pen) {
  const A = (i: number) => col(i) + CW, G = k.sub(0, GAL, 100, GAL);
  // Long Shan Ger
  diamond(k, A(1) + 1.9, L2 + 0.65, -0.1, 0.62); diamond(k, A(1) + 4.4, L2 + 0.65, -0.1, 0.62);
  banner(k, A(1) + 2.7, L2 + 0.2, 0.9, 0.9, -0.1, 'cha2');
  for (let j = 0; j < 4; j++) lantern(k, A(1) + 1.2 + j * 1.15, L3 - SLAB, -1.0);
  board(G, A(2) + 2.9, L3 + 2.2, 4.4, 0.45, 0.02, 'tea3', 0.3);
  // Lee Thim Kay's clutter
  banner(k, A(4) + 2.2, L2 + 0.1, 1.0, 1.0, -0.1, 'bcloth');
  k.use(S('fabric', '#d8d6d0', { rough: 0.95, fill: 0.3 })); k.q([A(4) + 0.6, L2 + 2.2, GAL], [A(4) + 2.4, L2 + 2.2, GAL], [A(4) + 2.4, L2 + 1.5, -1.2], [A(4) + 0.6, L2 + 1.5, -1.2], [0, 1, 1]);
  k.q([A(4) + 0.6, L2 + 2.2, GAL], [A(4) + 2.4, L2 + 2.2, GAL], [A(4) + 2.4, L2 + 1.5, -1.2], [A(4) + 0.6, L2 + 1.5, -1.2], [0, -1, -1]);
  k.use(S('fabric', '#c8c6c0', { rough: 0.95, fill: 0.3 })); k.box(A(4) + 3.6, L2, -1.0, A(4) + 5.2, L2 + 1.3, -0.3, 29);
  pipe(k, col(4) - 0.1, L2, L3 - 0.3, '#a8403a', 0.18, 0.04);
  banner(k, A(5) + 0.4, L3 - 0.42, 5.0, 0.4, 0.01, 'strip');
  k.use(art('five')); k.rect(col(7) - 0.4, L2 - 0.6, col(7) + 0.4, L2 + 0.1, 0.14);
  diamond(k, A(8) + 3.9, L2 + 0.6, -0.1); banner(k, A(8) + 4.4, L2 + 0.4, 1.4, 0.65, -0.1, 'bred');
  banner(k, A(10) + 0.3, L3 + 0.08, 3.6, 1.0, -0.1, 'bfood');
  board(k, 71.2, BASE + 0.2, 2.4, 0.7, 0, 'plaque', 0.25);
  // floodlights along the parapet
  k.use(DARKF);
  for (const [a, b] of STACKS.slice(2, 4)) for (const x of [a + 1.5, a + 3, b - 3, b - 1.5]) k.box(x - 0.1, BASE + 0.2, 0, x + 0.1, BASE + 0.35, 0.25);
  for (let j = 0; j < 5; j++) k.box(STACKS[4][0] + 1.3 + j * 1.3, BASE + 0.75, 0, STACKS[4][0] + 1.45 + j * 1.3, BASE + 0.9, 0.12, FRONT | BOT | LEFT | RIGHT);
}

// ---------- shops ----------
function shell(k: Pen, n: string, a: number, b: number, D: number, g: number, H = 3.0, day = 0.45) {
  const d0 = SHOP, d1 = d0 - D, y = WALK, c = y + H, t = (s: string, o: Partial<HeroSurface> = {}) => k.use(lit(n + s, g, { indoor: day, ...o }));
  t('F', { rough: 0.45 }).flat(a, b, d1, d0, y); t('C').flat(a, b, d1, d0, c, true);
  t('L').side(a, y, c, d1, d0, 1); t('R').side(b, y, c, d1, d0, -1); t('B').rect(a, y, b, c, d1);
  return { d0, d1, c, mid: (a + b) / 2, L: k.sub(a, d0, a, d1), R: k.sub(b, d1, b, d0) };
}
function glazing(k: Pen, a: number, b: number, h1: number, d: number, fr: HeroSurface) {
  k.use(M.glass); k.rect(a, WALK, b, h1, d);
  k.use(fr);
  const n = Math.max(1, Math.round((b - a) / 1.2));
  for (let i = 0; i <= n; i++) { const x = a + ((b - a) * i) / n; k.box(x - 0.035, WALK, d - 0.04, x + 0.035, h1, d + 0.04, 13); }
  k.box(a, h1 - 0.08, d - 0.04, b, h1, d + 0.04, FRONT | BOT); k.box(a, WALK, d - 0.04, b, WALK + 0.1, d + 0.04, FRONT | TOP);
  k.box(a, WALK + 2.3, d - 0.04, b, WALK + 2.36, d + 0.04, FRONT | BOT | TOP);
}
function tubes(k: Pen, x: number, c: number, d0: number, D: number, colr: Hex, g: number) {
  k.use(lamp(colr, g, { indoor: 0.8 }));
  for (let z = d0 - 1.2; z > d0 - D; z -= 1.8) k.flat(x - 0.7, x + 0.7, z - 0.06, z + 0.06, c - 0.01, true);
}

function shop(k: Pen, i: number) {
  const B = BAYS[i], x0 = col(i), x1 = col(i + 1), a = x0 + 0.3, b = x1 - 0.3, c = L2 - SLAB, top = WALK + 3.0, mid = (a + b) / 2;
  const F = k.sub(0, SHOP, 100, SHOP);
  const fascia: Hex = B.kind === 'paint' ? '#8a3a30' : B.kind === 'gold' ? '#7a2a2c' : '#cfcfc8';
  F.use(wall(fascia, { fill: 0.3, wear: 0.3 }));
  if (B.kind === 'service') { service(k, F, x0, x1, c); return; }
  F.rect(x0, top, x1, c); F.rect(x0, WALK, a, top); F.rect(b, WALK, x1, top);
  if (B.kind === 'shut') {
    F.use(art('roller', { tint: '#8a8c8c', fill: 0.3 })); F.reveal(a, WALK, b, top, -0.1, 0); F.rect(a, WALK, b, top, -0.1);
    F.use(paint('#6a6c6c', { fill: 0.3 })); F.box(a, top - 0.35, 0, b, top, 0.3);
    bin(k, b - 0.6, WALK, SHOP + 0.6, 0.2, '#4e6a58');
    return;
  }
  const g = 0.1 + 0.6 * POWER[B.kind];
  const r = shell(k, B.kind === 'paint' ? 'p' : B.kind === 'gold' ? 'g' : 's', a, b, 6, g, 3.0, i === 7 ? 0.25 : 0.45);
  tubes(k, mid, r.c, r.d0, 6, '#f0f0e8', 0.2 + POWER[B.kind]);
  const body = IN('paint', '#6a6660', g);
  if (B.kind === 'paint') {
    cabinet(r.L, 0.8, WALK, 2.8, WALK + 2.2, 0, 0.5, 'tins', body, g); cabinet(r.R, 2.5, WALK, 4.5, WALK + 2.2, 0, 0.5, 'tins', body, g);
    cabinet(k, mid - 0.6, WALK, mid + 1.4, WALK + 1.3, r.d0 - 3.6, r.d0 - 3.0, 'tins', body, g);
    if (i % 2) cabinet(k, a + 0.9 + (i % 3) * 0.5, WALK, a + 1.9 + (i % 3) * 0.5, WALK + 1.6, r.d0 - 1.6, r.d0 - 1.3, 'chart', IN('paint', '#3a4a6a', g), g);
    F.use(paint('#6a6c6c', { fill: 0.3 })); F.box(a, top - 0.3, -0.3, b, top, 0, FRONT | BOT);
    F.use(paint('#8a3a30', { fill: 0.3 })); F.box(mid + 1.2, WALK, -0.1, mid + 1.35, top, 0.05, 13);
    glazing(k, mid + 1.35, b, top - 0.3, SHOP, paint('#8a3a30', { fill: 0.3 }));
    // stacked pails by the door
    for (let j = 0; j < 3; j++) { k.use(paint(['#d8d8d4', '#c8c0b0', '#5a6a8a'][j], { fill: 0.3 })); k.cyl(a + 0.4 + (j % 2) * 0.4, SHOP + 0.4, 0.17, WALK + (j > 1 ? 0.4 : 0), WALK + 0.38 + (j > 1 ? 0.4 : 0), 8); }
    if (i === 5) bin(k, a + 0.2, WALK, SHOP + 1.0, -0.3, '#4e6a58');
  } else if (B.kind === 'gold') {
    glazing(k, a, mid + 0.8, top, SHOP, paint('#7a2a2c', { fill: 0.3 }));
    F.use(art('gate', { fill: 0.3 })); F.rect(mid + 0.8, WALK, mid + 1.85, top, 0.06); F.rect(mid + 1.85, WALK, b, top, 0.06);
    board(F, mid, top + 0.05, 5.2, 0.4, 0, 'gold', 0.5);
    for (const x of [a + 0.3, mid - 0.6, b - 1.9]) cabinet(k, x, WALK, x + 1.6, WALK + 0.9, r.d0 - 2.4, r.d0 - 1.8, 'jewel', IN('paint', '#5a2420', g), g + 0.3);
  } else {
    glazing(k, a, mid + 0.5, top, SHOP, M.steel);
    counter(k, a + 0.6, mid + 0.4, WALK, r.d0 - 2.6, '#b8946c', '#e0dcd4', i === 7 ? 'slats2' : 'slats', g, i === 7 ? 0.25 : 0.45);
    cabinet(r.R, 1.5, WALK, 3.1, WALK + 1.2, 0, 0.5, 'stock', body, g);
    if (i === 2) {
      board(F, a + 1.6, top + 0.0, 3.0, 0.5, 0, 'mochi', 0.6);
      standee(k, a + 0.8, WALK, SHOP + 0.5, 'menu4', -0.3);
      for (let j = 0; j < 6; j++) shrub(k, b - 0.4 - (j % 3) * 0.6, WALK, SHOP + 0.5 + Math.floor(j / 3) * 0.6, 1.7 + (j % 2) * 0.4, j, false);
    } else cabinet(k, b - 1.8, WALK, b - 0.2, WALK + 1.2, SHOP + 0.1, SHOP + 0.6, 'stock', body, g, 0.25);
    k.light(mid, 2.4, SHOP + 0.5, '#fff0dc', 0.4, 5, { dir: [0, -0.5, 1], cone: 1.1 });
  }
}

/** Entrance to the upper floors in bay 8. */
function service(k: Pen, F: Pen, x0: number, x1: number, c: number) {
  const st = [x0 + 0.5, WALK, x0 + 2.3, WALK + 2.8], hi = [x0 + 2.9, WALK + 2.0, x0 + 5.2, WALK + 2.8];
  F.use(GWALL); F.wall(x0, WALK, x1, c, [st, hi]);
  F.use({ ...REVEAL, fill: 0.3 }); F.reveal(hi[0], hi[1], hi[2], hi[3], -0.2, 0);
  F.use(VOID); F.rect(hi[0], hi[1], hi[2], hi[3], -0.2);
  const inner = wall('#b4b2ac', { fill: 0.15, ao: 0.7 });
  F.use(inner); F.reveal(st[0], st[1], st[2], st[3] + 1.5, -5, 0); F.rect(st[0], st[1], st[2], st[3] + 1.5, -5);
  F.use(FLOOR); for (let j = 0; j < 12; j++) F.box(st[0], WALK, -5, st[2], WALK + 0.17 * (j + 1), -1.2 - j * 0.28, FRONT | TOP);
  F.use(lamp(COOL, 1.2)); F.rect(st[0] + 0.4, st[3] + 0.8, st[2] - 0.4, st[3] + 0.9, -4.95);
  F.light(st[0] + 0.9, 3.4, -3.8, COOL, 0.5, 4);
  F.use(paint('#b03a34', { fill: 0.3 })); F.box(st[0] - 0.4, 1.2, 0, st[0] - 0.1, 1.8, 0.2); F.box(x0 + 5.5, 1.2, 0, x0 + 5.9, 1.7, 0.15);
  pipe(F, x0 + 5.7, 1.7, c, '#a8403a', 0.08, 0.04);
  F.use(art('board', { fill: 0.3 })); F.rect(x0 + 3.1, 1.0, x0 + 4.3, 1.9, 0.02);
  meter(F, x0 + 2.65, 1.2, 2.6);
  F.use(paint('#8a8c8e', { wear: 0.3 })); F.rect(x0 + 4.5, WALK, x0 + 5.4, WALK + 2.1, 0.02);
}

/** K88 Kopitiam across the last three bays. */
function kopitiam(k: Pen) {
  const x0 = col(9), x1 = col(12), D = 9, H = 3.3, d0 = -1.2, d1 = d0 - D, c = WALK + H, g = 2.8;
  const t = (s: string, o: Partial<HeroSurface> = {}) => k.use(lit('k' + s, g, { indoor: 0.1, glowColor: '#fff6ec', ...o }));
  for (let i = 9; i < 12; i++) { t('F', { rough: 0.45 }).flat(col(i), col(i + 1), d1, d0, WALK); t('C').flat(col(i), col(i + 1), d1, d0, c, true); t('B').rect(col(i), WALK, col(i + 1), c, d1); }
  t('L').side(x0, WALK, c, d1, d0, 1); t('R').side(x1, WALK, c, d1, d0, -1);
  const pier = wall('#a8a29a', { fill: 0.05, glow: 0.35, glowColor: '#fff4e8' });
  k.use(pier); k.side(x0, WALK, L2 - SLAB, SHOP, d0, -1); k.side(x1, WALK, L2 - SLAB, SHOP, d0, 1); k.rect(x0, c, x1, L2 - SLAB, d0);
  for (let i = 9; i <= 12; i++) {
    const x = Math.min(x1 - 0.25, Math.max(x0 + 0.25, col(i)));
    k.use(pier); k.box(x - 0.25, WALK, d0 - 0.5, x + 0.25, c, d0, 13); k.box(x - 0.25, WALK, d0 - 5, x + 0.25, c, d0 - 4.5, 15);
  }
  k.use(paint('#2e2a2a', { fill: 0.1 })); k.box(x0, c - 0.95, d0 - 0.1, x1, c, d0 + 0.02, FRONT | BOT);
  k.use({ ...glowSign('k88', 1.6, '#ffc0b0'), fill: 0.15 }); k.rect(col(10) + 0.8, c - 0.92, col(10) + 5.2, c - 0.32, d0 + 0.03);
  const st = ['st2', 'st4', 'st3', 'st1'];
  [col(9) + 1.8, col(9) + 4.6, col(11) + 1.6, col(11) + 4.6].forEach((x, j) => board(k, x, WALK + 2.0, 2.0, 0.6, d0 - 1.0, st[j], 1.0));
  // stalls along the back
  const body = IN('paint', '#8a8074', 1.4, { indoor: 0.15 });
  for (let i = 9; i < 12; i++) {
    const a = col(i);
    counter(k, a + 0.5, a + 5.9, WALK, d1 + 1.6, '#6a4a3a', '#b0aca6', 'slats2', 1.6, 0.15);
    cabinet(k, a + 0.8, WALK + 1.0, a + 2.4, WALK + 1.6, d1 + 1.1, d1 + 1.55, 'trays', IN('steel-brushed', '#b0b0b0', 1.2, { indoor: 0.2 }), 1.6, 0.25);
    k.use(lit(i % 2 ? 'menu1' : 'menu2', 2.0, { indoor: 0.25 })); k.rect(a + 3.4, WALK + 1.15, a + 5.0, WALK + 2.1, d1 + 0.05);
    k.use(lamp('#fff6ec', 3.0, { indoor: 0.5 }));
    for (const z of [1.5, 4.5, 7.5]) for (const o of [1.6, 4.8]) k.flat(a + o - 0.6, a + o + 0.6, d0 - z - 0.07, d0 - z + 0.07, c - 0.01, true);
    for (let j = 0; j < 4; j++) tableSet(k, a + 1.6 + (j % 2) * 3.2 + (hash(i, j) - 0.5) * 0.3, WALK, d0 - 2.6 - Math.floor(j / 2) * 3.4, (i + j) % 2 === 0, false);
    fan(k, a + 3.2, c, d0 - 3.5, i);
    k.light(a + 3.2, 2.4, d0 + 0.4, '#fff4e8', 2.6, 8, { dir: [0, -0.5, 1], cone: 1.2 });
    for (let j = 0; j < 3; j++) bollard(k, a + 1.4 + j * 1.8, WALK, 0.5);
  }
  cabinet(k, x0 + 0.3, WALK, x0 + 1.5, WALK + 1.9, d0 - 1.6, d0 - 0.9, 'fridge', body, 1.6, 0.3);
  standee(k, col(9) + 0.6, WALK, -0.6, 'menu3', -0.4);
  k.light(col(10) + 3.2, 3.2, 1.5, '#fff0e0', 3.6, 18, { live: true, dir: [0, -1, 0.8], cone: 1.2 });
}

// ---------- ends and rear ----------
function ends(R: Pen) {
  const lod = R.lod, top = BASE + 1.3;
  // northeast: the last stack stands over an open void on one tall column
  const s5 = STACKS[5][1];
  R.use(wall('#b0b3b6', { fill: 0.1, ao: 0.75 })); R.flat(P1, s5, NOTCH, 0, BASE, true); R.flat(P1, E1, G0 - 3, NOTCH, BASE, true);
  R.use(WALL); R.box(s5 - 0.8, -0.5, -0.6, s5, BASE, 0.2, 15); R.box(E1 - 0.7, -0.5, NOTCH - 0.7, E1, BASE, NOTCH, 13);
  R.use(WALL); R.rect(P1, BASE, s5, top, PF); R.use(TRIM); R.flat(P1, s5, 0, PF, top); R.use(SOFFIT); R.flat(P1, s5, 0, PF, BASE, true); R.use(WALL); R.side(s5, BASE, top, 0, PF, 1);
  const back = G0 - 3;
  const V = R.sub(P1, back, E1, back);
  const VW = wall('#b4b7ba', { fill: 0.08, ao: 0.75, wear: 0.2 });
  V.use(VW); V.rect(0, -0.5, V.w, BASE);
  R.use(VW); R.side(E1, -0.5, BASE, back, NOTCH, -1);
  R.use(FLOOR); R.flat(P1 + 0.3, E1, back, 0.5, WALK); R.flat(P1, P1 + 0.3, back, -0.9, WALK);
  // side of the podium
  const E = R.sub(P1, PF, P1, back), ew = E.w;
  E.use(WALL); E.rect(0, BASE - SLAB, PF - GAL, BASE);
  E.rect(0, L3 - SLAB, 3.2, L3); E.rect(0, L2 - SLAB, 3.2, L2);
  E.use(VW); E.rect(PF - GAL, L2 - SLAB, ew, BASE); E.rect(PF - SHOP, -0.5, ew, L2 - SLAB);
  E.use(SOFFIT); E.flat(0, 3.2, -0.3, 0.6, L3 - SLAB, true); E.flat(0, 3.2, -0.3, 0.6, L2 - SLAB, true);
  E.use(WALL); E.rect(0, L3 - SLAB, 3.2, L3, 0.6); E.rect(0, L2 - SLAB, 3.2, L2, 0.6);
  E.use(FLOOR); E.flat(0, 3.2, 0, 0.6, L3); E.flat(0, 3.2, 0, 0.6, L2);
  if (lod < 2) {
    railing(E, 0.2, 3.2, L3, 0.5); railing(E, 0.2, 3.2, L2, 0.5);
    banner(E, 0.6, L2 + 0.08, 1.6, 1.0, 0.56, 'bside');
    E.use(art('five')); E.rect(4.2, L2 + 0.3, 4.9, L2 + 0.9, 0.02);
    // covered linkway across the void
    R.use(S('corrugated', '#a8aaa8', { metal: 0.2, wear: 0.3 })); R.box(P1, 3.0, -2.6, E1, 3.1, 0.0, 63);
    R.use(M.steel); for (const x of [P1 + 1.8, E1 - 0.2]) R.box(x - 0.05, 0, -0.2, x + 0.05, 3.0, -0.1, 15);
  }
  if (!lod) {
    E.use(paint('#c8c8c4', { wear: 0.4, fill: 0.3 }));
    for (let j = 0; j < 3; j++) E.tube([3.6, 5.6 + j * 0.25, 0.1], [ew, 5.6 + j * 0.25, 0.1], 0.06, 6);
    E.use(paint('#6a7078', { fill: 0.3 })); E.rect(5, WALK, 6.2, 2.4, 0.02);
    // stair rising at the back of the void
    V.use(VW);
    for (let j = 0; j < 3; j++) {
      const y = L2 + j * 2.2, [p, q] = j % 2 ? [5.5, 1.5] : [1.5, 5.5];
      V.q([p, y, 1.4], [q, y + 2.2, 1.4], [q, y + 3.2, 1.4], [p, y + 1.0, 1.4], [0, 0, 1]);
      V.q([p, y, 0], [q, y + 2.2, 0], [q, y + 2.2, 1.4], [p, y, 1.4], [0, -1, 0]);
    }
    V.light(3, 6.5, 2.5, COOL, 0.35, 6);
    cctv(R.sub(col(12) - 0.5, PF + 0.12, col(12) + 0.5, PF + 0.12), 0.5, 3.0);
  }
  // base under the gable
  const RB = R.sub(E3, G1, E1, G1);
  if (lod) { R.use(WALL); R.back(E1, -0.5, E3, BASE, G1); } else {
    // continue the gable's window rhythm round the corner
    const O = [5.4, 8.2].flatMap((y) => [1.2, 4.2].map((x) => [x, y + 1.2, x + 1.1, y + 2.3]));
    RB.use(WALL); RB.wall(0, -0.5, RB.w, BASE, O);
    O.forEach((o, i) => {
      RB.use(REVEAL); RB.reveal(o[0], o[1], o[2], o[3], -0.2, 0);
      RB.pane(o[0], o[1], o[2], o[3], -0.2, { room: 'office', lit: i === 1 ? 0.5 : 0, kelvin: 4500, seed: 8800 + i, tint: '#6a7078', bars: [2, 1], frameColor: '#8a8c8c', grade: { gain: 0.7 } });
      RB.use(TRIM); RB.box(o[0] - 0.2, o[3] + 0.05, 0, o[2] + 0.2, o[3] + 0.18, 0.4);
    });
    RB.use(TRIM); RB.box(0, 4.6, 0, RB.w, 4.85, 0.3, FRONT | TOP | BOT);
    RB.use(paint('#6e7274', { wear: 0.4 })); RB.rect(1.2, 0, 2.4, 2.3, 0.03);
    RB.use(M.acGrill); RB.rect(3.6, 2.4, 5.4, 3.6, 0.03);
    RB.use(wall('#c8c8c6', { wear: 0.5 })); RB.box(2.6, -0.5, 0, RB.w, 1.0, 0.05, 29);
  }
  R.use(WALL); R.side(E1, -0.5, BASE, G1, back, -1);
  const G = R.sub(E3, G0, E3, G1);
  G.use(TRIM); G.box(-0.1, 4.6, 0, G.w + 0.1, 4.85, 0.35);
  if (!lod) {
    G.use(wall('#c8c6c0', { wear: 0.5, age: 0.3 })); G.box(2.4, -0.5, 0, G.w, 1.0, 0.05, 29);
    G.use(TRIM); for (const x of [0, 3.0, 6.0, G.w - 0.4]) G.box(x, 1.0, 0, x + 0.4, 4.6, 0.2, 13);
    G.use(paint('#6e7274', { wear: 0.4 })); G.rect(1.1, 0, 2.3, 2.3, 0.03); G.use(TRIM); G.box(0.8, 2.6, 0, 2.6, 2.72, 0.7);
    G.use(M.acGrill); G.rect(3.7, 2.6, 5.7, 3.8, 0.03); G.rect(6.7, 2.6, 8.3, 3.8, 0.03);
    G.use(paint('#8a8c8a', { wear: 0.4 })); G.box(3.9, 1.0, 0, 5.5, 2.3, 0.25, 29);
    G.use(TRIM);
    for (const [a, y0, b, y1] of [[1.1, 0, 2.3, 2.3], [3.7, 2.6, 5.7, 3.8], [6.7, 2.6, 8.3, 3.8]]) {
      G.box(a - 0.1, y0, 0, a, y1, 0.14, FRONT | LEFT | RIGHT); G.box(b, y0, 0, b + 0.1, y1, 0.14, FRONT | LEFT | RIGHT);
      G.box(a - 0.1, y1, 0, b + 0.1, y1 + 0.1, 0.14, FRONT | TOP | BOT | LEFT | RIGHT);
      if (y0) G.box(a - 0.1, y0 - 0.1, 0, b + 0.1, y0, 0.18, FRONT | TOP | BOT | LEFT | RIGHT);
    }
    pipe(G, 6.5, 0, 4.6, '#a8a8a4', 0.1, 0.05);
    G.use(lamp('#ffe8cc', 1.4)); G.flat(1.4, 2.0, 0.3, 0.45, 2.59, true);
    G.light(1.7, 2.3, 1.0, '#ffe0c0', 0.6, 6, { dir: [0, -1, 0], cone: 1.1 });
  }

  // southwest end
  const W = R.sub(P0, BACKF, P0, PF);
  W.use(WALL); W.rect(0, -0.5, W.w - (PF - GAL), BASE);
  W.rect(W.w - (PF - GAL), BASE - SLAB, W.w, BASE); W.rect(W.w - (PF - GAL), L3 - SLAB, W.w, L3); W.rect(W.w - (PF - GAL), L2 - SLAB, W.w, L2);
  R.use(WALL); if (!lod) R.side(-6.2, -0.5, BASE, -10, NOTCH, -1); R.rect(-6.2, -0.5, 0, BASE, NOTCH); R.back(-6.2, -0.5, P0, BASE, -10);
  if (lod < 2) {
    railing(W, W.w - 2.8, W.w - 0.3, L3, -0.1); railing(W, W.w - 2.8, W.w - 0.3, L2, -0.1);
    board(W, W.w - 5, BASE - 1.4, 2.4, 0.7, 0, 'plaque', 0.25);
  }
  if (!lod) {
    const S2 = R.sub(-6.2, -10, -6.2, NOTCH);
    S2.use(paint('#a8403a', { wear: 0.3 })); S2.box(1.5, 1.0, 0, 2.2, 1.9, 0.2); S2.box(4.5, 1.2, 0, 4.9, 1.7, 0.15);
    S2.use(paint('#8a8478', { wear: 0.3 })); S2.rect(2.8, 0, 4.0, 2.3, 0.02);
  }
}

/** Rear of the podium: the same railed galleries, simplified. */
function rearBase(R: Pen) {
  const B = R.sub(E1, BACKF, P0, BACKF), n = 13, w = B.w / n, out = 0.5, g = -1.4;
  R.use(WALL); R.side(E1, -0.5, BASE, BACKF, G1, 1);
  if (R.lod) {
    B.pane(0, 0, B.w, BASE, 0, { room: 'shop', lit: 0.5, litShare: 0.4, kelvin: 4500, cell: [w, BASE / 3], frame: [0.15, 0.4], frameColor: WHITE, seed: 77 });
    return;
  }
  const red = paint('#a83a34', { fill: 0.2, wear: 0.3 });
  const lv: [number, number][] = [[WALK, L2 - SLAB], [L2, L3 - SLAB], [L3, BASE - SLAB]];
  const bay = (v: number) => mod(R.m, `rbase${v}`, (q) => {
    q.use(WALL); q.box(0, -0.5, out - 0.5, 0.5, BASE, out + 0.1, 15);
    q.use(paint('#c8a840', { wear: 0.4 })); q.rect(0.05, 0.5, 0.11, 1.9, out + 0.11); q.rect(0.39, 0.5, 0.45, 1.9, out + 0.11);
    lv.forEach(([y, c], l) => {
      const dx = v ? w - 2.0 : 1.0, wx = v ? 1.0 : 2.8;
      const door = [dx, y, dx + 1.1, y + 2.2], win = l ? [wx, y + 0.9, wx + 2.6, y + 2.1] : [wx, y + 2.2, wx + 2.0, y + 2.8];
      q.use(GWALL); q.wall(0, y, w, c, [door, win], g);
      q.use(REVEAL); q.reveal(door[0], door[1], door[2], door[3], g - 0.12, g); q.reveal(win[0], win[1], win[2], win[3], g - 0.12, g);
      q.use(paint(['#8a8478', '#7a3a34', '#6a7078'][(l + v) % 3], { fill: 0.2, wear: 0.3 })); q.rect(door[0], door[1], door[2], door[3], g - 0.12);
      if (l) q.pane(win[0], win[1], win[2], win[3], g - 0.12, { room: 'office', lit: 0, tint: '#7a8086', bars: [3, 1], frameColor: '#a8aaa8' });
      else { q.use(VOID); q.rect(win[0], win[1], win[2], win[3], g - 0.12); q.use(paint('#5a6e7a', { fill: 0.15 })); q.rect(wx - 0.2, y, wx + 2.4, y + 1.3, g + 0.01); }
      q.use(red); q.box(0, c - 0.3, -0.6, w, c - 0.2, -0.5, FRONT | BOT); q.box(0, c - 0.45, g + 0.2, w, c - 0.37, g + 0.28, FRONT | BOT);
      q.use(GCEIL); q.box(0.1, c - 0.35, g, 0.4, c, out - 0.5, LEFT | RIGHT | BOT);
      q.use(lamp(COOL, 2.0)); q.flat(w / 2 - 0.6, w / 2 + 0.6, -1.0, -0.9, c - 0.02, true);
      if ((l + v) % 2 === 0) { q.use(M.ac); q.box(dx + 0.1, y + 2.35, g, dx + 0.9, y + 2.9, g + 0.3, FRONT | BOT | LEFT | RIGHT); q.use(M.acGrill); q.rect(dx + 0.18, y + 2.43, dx + 0.6, y + 2.82, g + 0.31); }
      if (l) {
        q.use(RAIL); q.box(0.5, y + 1.0, out - 0.2, w, y + 1.06, out - 0.14, FRONT | TOP | BOT);
        for (let x = 0.65; x < w - 0.05; x += 0.18) { q.rect(x - 0.02, y, x + 0.02, y + 1.0, out - 0.17); q.side(x, y, y + 1.0, out - 0.19, out - 0.15, -1); }
      }
    });
  });
  for (let i = 0; i < n; i++) {
    const a = i * w;
    B.place(bay(i % 3 === 1 ? 1 : 0), a, 0, 0, { win: (_w, j) => ({ lit: hash(i, j, 31) < 0.2 ? 0.5 : 0, kelvin: 4500, seed: 8000 + i * 3 + j, blind: hash(i, j, 32) * 0.6 }) });
    if (i % 3 === 0) B.light(a + w / 2, L3 - 1.0, -0.4, COOL, 1.2, 6);
    if (i % 3 === 1) B.light(a + w / 2, L2 - 1.0, -0.4, COOL, 1.0, 6);
    if (i === 3 || i === 8) banner(B, a + 1.0, L2 + 0.08, 4.4, 1.0, out - 0.1, 'bhostel');
    if (i === 5) banner(B, a + 1.2, L2 + 0.08, 4.2, 1.0, out - 0.1, 'bcup');
  }
  B.use(WALL); B.box(B.w - 0.5, -0.5, g, B.w, BASE, out + 0.1, 13); B.side(0, -0.5, BASE, g, out, 1); B.side(-0.01, -0.5, BASE, g, out, -1);
  B.use(FLOOR); B.flat(0, B.w, g, out, WALK); B.use(S('concrete', '#8e8a84', { wear: 0.5 })); B.rect(0, -0.5, B.w, WALK, out);
  for (const y of [L2, L3]) { B.use(WALL); B.rect(0, y - SLAB, B.w, y, out); B.use(FLOOR); B.flat(0, B.w, g, out, y); B.use(GCEIL); B.flat(0, B.w, g, out, y - SLAB, true); }
  B.use(GCEIL); B.flat(0, B.w, g, out, BASE - SLAB, true);
  B.use(WALL); B.box(0, BASE - SLAB, 0, B.w, BASE + 1.0, out, 63);
}

export function podium(R: Pen) {
  const k = R.sub(0, PF, 100, PF), lod = R.lod, top = BASE + 1.3, c3 = BASE - SLAB;
  // roof deck of the podium
  R.use(DECK); R.flat(P0, P1, BACKF, PF, BASE); R.flat(P1, E1, BACKF, G0 - 3, BASE);
  k.use(WALL); k.rect(P0 - CW, c3, P1 + CW, BASE + 0.2); k.back(P0, BASE, P1, BASE + 0.2, -0.25);
  k.use(TRIM); k.flat(P0 - CW, P1 + CW, -0.25, 0, BASE + 0.2);
  // the parapet rises only under the stacks
  for (const [a, b] of STACKS) {
    const e = Math.min(b, P1);
    k.use(WALL); k.rect(a, BASE + 0.2, e, top); k.side(a, BASE, top, -PF, 0, -1); if (b < P1) k.side(b, BASE, top, -PF, 0, 1);
    k.use(TRIM); k.flat(a, e, -PF, 0, top);
  }
  // pavement out to the parking bays
  k.use(S('paving', '#9c9890', { wear: 0.4, rough: 0.85 })); k.flat(P0 - 0.3, col(9), SHOP, 2.0, WALK); k.flat(col(9), P1 + 0.3, lod ? SHOP : -1.2, 2.0, WALK);
  k.use(S('concrete', '#8e8a84', { wear: 0.5 })); k.rect(P0 - 0.3, -0.5, P1 + 0.3, WALK, 2.0); k.side(P0 - 0.3, -0.5, WALK, SHOP, 2.0, -1); k.side(P1 + 0.3, -0.5, WALK, 0.2, 2.0, 1);
  ends(R); rearBase(R);
  if (lod === 2) {
    k.pane(P0, 0, col(9), BASE, 0, { room: 'shop', lit: 0.5, litShare: 0.3, kelvin: 5000, cell: [BAY, BASE / 3], frame: [0.1, 0.4], frameColor: WHITE, seed: 5 });
    k.pane(col(9), 0, P1, L2, 0, { room: 'kopitiam', lit: 0.9, kelvin: 4000, cell: [BAY, L2], frame: [0.1, 0.05], frameColor: WHITE, seed: 6 });
    k.pane(col(9), L2, P1, BASE, 0, { room: 'office', lit: 0.5, litShare: 0.5, kelvin: 5500, cell: [BAY, (BASE - L2) / 2], frame: [0.1, 0.4], frameColor: WHITE, seed: 7 });
    BAYS.forEach((B, i) => { if (B.aw) { k.use(S('fabric', mute(B.aw, 0.1))); k.rect(col(i) + 0.3, 3.0, col(i + 1) - 0.3, 3.7, 0.3); } });
    return;
  }
  for (let i = 0; i <= NB; i++) column(k, col(i), STACKS.some(([a, b]) => col(i) > a - CW && col(i) < b + CW) ? top : BASE + 0.2);
  for (const y of [L2, L3]) {
    k.use(WALL); k.rect(P0, y - SLAB, P1, y); k.use(FLOOR); k.flat(P0, P1, GAL, 0, y);
    k.use(GCEIL); k.flat(P0, P1, GAL, 0, y - SLAB, true);
  }
  k.use(GCEIL); k.flat(P0, P1, GAL, 0, c3, true);
  BAYS.forEach((B, i) => {
    const a = col(i) + CW, b = col(i + 1) - CW;
    if (B.aw) awning(k, a + 0.02, b - 0.02, L2 - SLAB + 0.1, 2.0, B.aw, { drop: B.kind === 'kopi' ? 0.75 : 1.05, val: 0.32, d: 0.05, top: B.top, front: B.val, fill: 0.12, edge: B.kind === 'kopi' ? '#8a8a8c' : mute(B.aw, 0.2) });
    if (lod) {
      for (const [y, c] of [[L2, L3 - SLAB], [L3, c3]]) {
        k.pane(col(i), y, col(i + 1), c, GAL, { room: 'office', lit: 0.45, kelvin: 6000, seed: 7000 + i, tint: '#8a8e92', frame: [0.3, 0.3], frameColor: '#b8b8b4' });
        railing(k, a, b, y, -0.15);
      }
      if (B.ban) banner(k, a + B.ban[2], L2 + 0.08, B.ban[1], 1.0, -0.1, B.ban[0]);
      if (B.up) board(k, (a + b) / 2, L2 + 2.2, B.up[1], B.up[2], GAL, B.up[0], B.up[3]);
      if (B.kind === 'service' || B.kind === 'shut') { k.use(B.kind === 'shut' ? paint('#7a7c7c') : GWALL); k.rect(col(i), 0, col(i + 1), L2 - SLAB, SHOP); }
      else k.pane(col(i), 0, col(i + 1), L2 - SLAB, B.kind === 'kopi' ? -1.2 : SHOP, { room: ROOM[B.kind], lit: POWER[B.kind] * 0.9, kelvin: 4000, seed: 7500 + i, depth: 8, frame: [0.08, 0], frameColor: WHITE });
      return;
    }
    gallery(k, i, L2, L3 - SLAB, 0); gallery(k, i, L3, c3, 1);
    // downstand beams
    k.use(GCEIL);
    for (const c of [L2 - SLAB, L3 - SLAB, c3]) k.box(col(i) - 0.15, c - 0.35, c < L2 ? (i >= 9 ? -1.2 : SHOP) : GAL, col(i) + 0.15, c, -0.5, LEFT | RIGHT | BOT);
    if (B.kind !== 'kopi') {
      shop(k, i);
      if (B.kind === 'service') { k.use(lamp(COOL, 1.0)); k.flat(a + 2.4, a + 3.5, -1.3, -1.2, L2 - SLAB - 0.01, true); }
      if (B.kind === 'service') k.light(a + 3, 3.2, -1.2, COOL, 0.4, 4.5);
    }
  });
  if (lod) { board(k, 71.2, BASE + 0.2, 2.4, 0.7, 0, 'plaque', 0.25); return; }
  kopitiam(k); extras(k);
  k.light(col(5) + 3, 3.0, 1.0, COOL, 0.8, 12, { live: true, dir: [0, -1, 1], cone: 1.2 });
  k.light(col(2) + 3, 3.0, 1.0, '#f0e8e0', 0.8, 12, { live: true, dir: [0, -1, 1], cone: 1.2 });
}
