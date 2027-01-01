// Ground-floor tenancies. A few have modelled interiors; the rest use interior-mapped glazing.
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroRoom, HeroSurface } from '../../api';
import { litArt, skin, trect, win } from './glaze';
import { Kit } from './kit';
import { I, lamp, M, S, tone } from './look';
import { menuBoard, pendant, potPlant, stool, table } from './props';

export type Kind = 'cafe' | 'food' | 'shop' | 'lobby';
/** `room` gives the tenancy a modelled interior; `open` leaves the middle of its front unglazed. */
export interface Tenant { name: string; kind: Kind; bg: Hex; fg: Hex; accent: Hex; room?: boolean; open?: boolean; font?: 'sans' | 'serif' | 'condensed'; style?: 'board' | 'letters' | 'slats' | 'glass' | 'none' }
const T = (name: string, kind: Kind, bg: Hex, fg: Hex, accent: Hex, o: Partial<Tenant> = {}): Tenant => ({ name, kind, bg, fg, accent, ...o });

export const TENANTS: Record<string, Tenant> = {
  sque: T('sQue', 'food', '#3a322c', '#3a3e3e', '#84543e', { room: true, style: 'glass' }),
  tsujiri: T('TSUJIRI', 'cafe', '#4a3e34', '#e6e8ea', '#72845a', { style: 'slats' }),
  changer: T('MONEY CHANGER', 'shop', '#b8643a', '#ece6da', '#a86a48', { font: 'condensed' }),
  yoshi: T('YOSHI SUSHI', 'food', '#6a5440', '#e6dac2', '#8e7054', { room: true, open: true, style: 'slats' }),
  starbucks: T('STARBUCKS', 'cafe', '#2c2e2e', '#e8e8e4', '#3f5c4c', { room: true }),
  craftsmen: T('CRAFTSMEN', 'cafe', '#2e2c2c', '#ece8e0', '#6a5446', { font: 'condensed' }),
  subway: T('SUBWAY', 'food', '#3a5a48', '#d8c470', '#5a7458'),
  burger: T('BURGER KING', 'food', '#6e3430', '#ece6dc', '#94644a'),
  cheers: T('Cheers', 'shop', '#44587a', '#e8e8e4', '#5a6c8a'),
  mookata: T('SIAM SQUARE MOOKATA', 'food', '#4a3a30', '#e0c8a0', '#8a6448', { font: 'condensed' }),
  tsuiwah: T('TSUI WAH', 'food', '#2e2c2a', '#ecd8a8', '#7a6448', { style: 'letters' }),
  unit: T('', 'cafe', '#8c8e8a', '#e0e0e0', '#7a7064', { style: 'none' }),
  mall: T('clarke quay central', 'lobby', '#4a4c4e', '#e0a868', '#8a7c6c'),
  office: T('THE CENTRAL', 'lobby', '#5a5e62', '#e8e8e8', '#70767c', { style: 'letters' }),
};

const ROOM: Record<Kind, HeroRoom> = { cafe: 'cafe', food: 'restaurant', shop: 'shop', lobby: 'lobby' };
/** Drawn fascia art and its aspect. */
const ART: Record<string, [string, number]> = { TSUJIRI: ['s_tsuj', 5.3], 'MONEY CHANGER': ['s_mc', 5.3], 'clarke quay central': ['s_mall', 8], 'THE CENTRAL': ['s_off', 5.3] };

/** Photographed back wall of a modelled room. */
function backdrop(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, region: string, aspect: number, glow: Hex, seed: number) {
  const tw = (h1 - h0) * aspect, n = Math.max(1, Math.round((s1 - s0) / tw)), w = (s1 - s0) / n;
  k.use(skin(true, { indoor: 1, glow: 0.5, glowColor: glow }));
  for (let i = 0; i < n; i++) {
    const span = Math.min(1, w / tw), u = ((seed + i * 3) % 5) / 4 * (1 - span), flip = (seed + i) % 2 === 1;
    trect(k, f, s0 + i * w, h0, s0 + (i + 1) * w, h1, d, region, flip ? u + span : u, 0, flip ? u : u + span, 1);
  }
}

function frames(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, door: number, frame: HeroSurface) {
  const n = Math.max(1, Math.round((s1 - s0) / 2)), w = (s1 - s0) / n;
  k.use(frame);
  for (let i = 0; i <= n; i++) { const x = s0 + i * w; if (Math.abs(x - door) > 1.2) k.box(f, x - 0.05, h0, d - 0.04, x + 0.05, h1, d + 0.07, 13); }
  k.box(f, s0, h0, d - 0.04, s1, h0 + 0.12, d + 0.06, 17);
  k.box(f, s0, h0 + 2.7, d - 0.04, s1, h0 + 2.8, d + 0.06, 49);
  for (const o of [-1, 0, 1]) k.box(f, door + o - 0.05, h0, d - 0.04, door + o + 0.05, h0 + 2.7, d + 0.09, 13);
  k.use(M.steel); for (const o of [-0.14, 0.14]) k.box(f, door + o - 0.025, h0 + 0.8, d + 0.1, door + o + 0.025, h0 + 1.8, d + 0.15, 13);
}

function fascia(k: Kit, f: HeroFrame, s0: number, s1: number, head: number, h1: number, d: number, t: Tenant, r: Rng) {
  const W = s1 - s0, style = t.style ?? 'board';
  const sw = Math.min(W - 1.6, t.name.length * 0.4 + 0.6), c = (s0 + s1) / 2 + (t.kind === 'lobby' ? 0 : r.range(-0.12, 0.12) * (W - sw));
  const neutral = S('panel', '#b9bab6', { rough: 0.6, wear: 0.2 });
  if (style === 'none') { k.use(S('panel', t.bg, { rough: 0.6, wear: 0.2 })); k.box(f, s0, head, d - 0.1, s1, h1, d + 0.1, k.near ? 33 : 1); return; }
  if (style === 'glass') {
    // frameless glazing runs to the soffit; the name sits on a frosted band
    k.use(S('panel', '#5a5650', { rough: 0.6 })); k.rect(f, s0, head, s1, h1, d);
    return;
  }
  const drawn = ART[t.name];
  if (drawn) {
    k.use(S('panel', t.bg, { rough: 0.55, wear: 0.15 })); k.box(f, s0, head, d - 0.1, s1, h1, d + 0.12, k.near ? 33 : 1);
    if (k.far) return;
    const hh = h1 - head - 0.16, ww = Math.min(W - 0.8, hh * drawn[1]), m = (s0 + s1) / 2;
    k.use(litArt(drawn[0], 0.6, '#ffffff')); k.box(f, m - ww / 2, head + 0.08, d + 0.1, m + ww / 2, head + 0.08 + hh, d + 0.2, k.near ? 61 : 1);
    return;
  }
  if (style === 'letters') {
    k.use(neutral); k.box(f, s0, head, d - 0.1, s1, h1, d + 0.1, k.near ? 33 : 1);
    k.use(S('panel', t.bg, { rough: 0.55, wear: 0.15 })); k.bevel(f, c - sw / 2 - 0.3, head + 0.08, d + 0.1, c + sw / 2 + 0.3, h1 - 0.1, d + 0.28, 0.04, 61);
    if (!k.far) k.sign(f, c - sw / 2, head + 0.2, c + sw / 2, h1 - 0.22, d + 0.31, t.name, t.fg, 0.4, t.font ?? 'sans');
    return;
  }
  k.use(style === 'slats' ? S('timber-painted', t.bg, { rough: 0.65, wear: 0.2 }) : S('panel', t.bg, { rough: 0.55, wear: 0.15 }));
  k.box(f, s0, head, d - 0.1, s1, h1, d + 0.15, k.near ? 61 : 1);
  if (k.near && style === 'board') { k.use(S('panel', tone(t.bg, 0.8), { rough: 0.6 })); k.box(f, s0, head - 0.06, d, s1, head, d + 0.2, 33); }
  if (!k.far) k.sign(f, c - sw / 2, head + 0.17, c + sw / 2, h1 - 0.17, d + 0.18, t.name, t.fg, 0.4, t.font ?? 'sans');
}

function dining(k: Kit, f: HeroFrame, a: number, b: number, h0: number, head: number, d: number, e: number, door: number, t: Tenant, glow: Hex, seed: number, r: Rng) {
  const W = b - a, cw = Math.min(W - 3, 5.5), c = a + cw / 2 + r.range(1.2, W - cw - 1.2), cz = e + 1.6;
  // counter
  k.use(I('timber-painted', t.accent)); k.bevel(f, c - cw / 2, h0, cz - 0.6, c + cw / 2, h0 + 1.0, cz, 0.05, 13);
  k.use(I('marble', '#cfc8bc', { rough: 0.4 })); k.box(f, c - cw / 2 - 0.06, h0 + 1.0, cz - 0.65, c + cw / 2 + 0.06, h0 + 1.06, cz + 0.1, 63);
  k.use(lamp(glow, 0.35, '#c8b8a0', 1)); k.rect(f, c - cw / 2 + 0.1, h0 + 0.06, c + cw / 2 - 0.1, h0 + 0.1, cz + 0.01);
  k.use(I('steel-brushed', '#a0a2a2')); k.box(f, c - cw / 2 + 0.4, h0 + 1.06, cz - 0.55, c - cw / 2 + 1.2, h0 + 1.5, cz - 0.15, 31);
  k.use(I('paint', '#2e2e2e')); k.box(f, c + 0.6, h0 + 1.06, cz - 0.4, c + 1.0, h0 + 1.4, cz - 0.3, 31);
    for (let x = c - cw / 2 + 0.8; x < c + cw / 2 - 0.5; x += 1.3) { pendant(k, f, x, h0 + 2.4, head, cz - 0.2, glow, t.style === 'glass' ? 9 : seed); if (t.kind === 'cafe') stool(k, f, x, h0, cz + 0.5); }
  // wall panelling and framed prints on both sides
  if (t.style === 'glass') {
    // brick pier behind the glazing
    k.use(I('brick', '#8a6c5c', { scale: 0.7 })); k.box(f, a + 7.6, h0, d - 3.6, a + 10, head, d - 3.0, 15);
  }
  backdrop(k, f, a, h0, b, head, e + 0.02, 'bd_food', 6, glow, seed);
  for (const g of [k.side(f, a, e, d, 1), k.side(f, b, e, d, -1)]) backdrop(k, g, 0, h0, g.len, head, 0.02, 'bd_food', 6, glow, seed + 1);
  // banquette
  k.use(I('fabric', tone(t.accent, 0.9))); k.bevel(f, a + 0.05, h0, e + 2.6, a + 0.6, h0 + 0.45, d - 1, 0.05, 29); k.box(f, a + 0.05, h0 + 0.45, e + 2.6, a + 0.2, h0 + 1.05, d - 1, 25);
  let n = 0;
  for (let q = d - (t.style === 'glass' ? 1.2 : 1.5); q > cz + (t.style === 'glass' ? 1.0 : 1.3); q -= 2.5) for (let x = a + 1.6; x < b - 1.2; x += 2.9) {
    if (t.style === 'glass' ? x > a + 6.6 && x < a + 11 && q > d - 4.6 && q < d - 2 : Math.abs(x - door) < 1.5) continue;
    const xx = x + r.range(-0.2, 0.2), qq = q + r.range(-0.2, 0.2);
    table(k, f, xx, h0, qq, t.style === 'glass' ? 4 : seed + (n++ % 3 === 2 ? 1 : 0), true, r.range(-0.15, 0.15)); n++;
    pendant(k, f, xx, h0 + 2.2 + r.range(0, 0.2), head, qq, glow, t.style === 'glass' ? 9 : seed);
  }
  potPlant(k, f, b - 0.5, h0, d - 0.6, seed, true);
  // slatted ceiling raft
  if (t.style !== 'glass') { k.use(I('timber', '#7a5e48')); for (let x = a + 0.4; x < b - 0.3; x += 1.0) k.box(f, x, head - 0.35, e + 0.4, x + 0.1, head - 0.15, d - 0.6, 44); }
}

function concourse(k: Kit, f: HeroFrame, a: number, b: number, h0: number, head: number, d: number, e: number, glow: Hex, seed: number) {
  const W = b - a, c = (a + b) / 2;
  backdrop(k, f, a, h0, b, head, e + 0.03, 'bd_lobby', 3, glow, seed);
  for (const g of [k.side(f, a, e, d, 1), k.side(f, b, e, d, -1)]) k.pane(g, 1, h0, g.len - 2.5, h0 + 3.0, 0.05, win('mall', { room: 'shop', lit: 0.8, kelvin: 4000, seed: seed + Math.floor(g.o[0]), reflect: 0, depth: 5, cell: [4, 3], litShare: 1 }));
  // floor inlay
  k.use(I('granite-polished', '#8a847c', { rough: 0.4 })); for (let q = d - 2; q > e + 1; q -= 3) k.flat(f, a, q, b, q + 0.4, h0 + 0.02);
  if (W > 9) for (const x of [a + W * 0.2, b - W * 0.2]) {
    k.use(I('limestone', '#c4bcae')); k.post(f, x, (d + e) / 2, 0.45, h0, head, 10);
    potPlant(k, f, x + (x < c ? 1.1 : -1.1), h0, (d + e) / 2, 2, true, 1.3);
  }
  // directory stand
  k.use(I('paint', '#4a4c4e')); k.box(f, c + 1.6, h0, d - 3, c + 2.6, h0 + 2, d - 2.8, 31);
  k.use(lamp('#e8f0ff', 0.5, '#c8ccd0', 1)); k.rect(f, c + 1.7, h0 + 0.6, c + 2.5, h0 + 1.9, d - 2.78);
  k.use(lamp(glow, 0.7, '#f4ecdc', 1)); for (let q = d - 1.5; q > e + 1; q -= 2.5) k.flat(f, a + 1, q, b - 1, q + 0.15, head - 0.03, true);
}

/** One tenancy on frame f, its front at depth d. */
export function shop(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, t: Tenant, seed: number, depth = 6, modelled = !!t.room) {
  const r = new Rng(seed), W = s1 - s0, c = (s0 + s1) / 2, head = h1 - (t.style === 'glass' && k.near && modelled ? 0.12 : 0.9);
  const kelvin = t.kind === 'shop' ? 4200 : t.kind === 'lobby' ? 3600 : r.pick([2900, 3200, 3500]);
  const glow: Hex = kelvin > 4000 ? '#fff0dc' : kelvin > 3400 ? '#ffdcb0' : '#ffc890';
  const lvl = Math.round(r.range(0.4, 0.6) * 100) / 100, door = c + (W > 8 && t.kind !== 'lobby' ? r.range(-1.5, 1.5) : 0);
  fascia(k, f, s0, s1, head, h1, d, t, r);
  const a = s0 + 0.3, b = s1 - 0.3;
  if (!k.near || !modelled) {
    const n = Math.max(1, Math.round(W / 6));
    k.pane(f, s0, h0, s1, head, d, win(t.kind === 'lobby' ? 'lobby' : 'shop', { room: ROOM[t.kind], lit: lvl + 0.3, kelvin: kelvin + 600, depth, seed, tint: '#98a4a2', reflect: 0.3, ...(n > 1 ? { cell: [W / n, head - h0] as [number, number], litShare: 1 } : {}) }));
    if (!k.near) return;
    k.use(M.graniteDark); k.bevel(f, s0, h0, d - 0.1, a, head, d + 0.14, 0.04, 13); k.bevel(f, b, h0, d - 0.1, s1, head, d + 0.14, 0.04, 13);
    frames(k, f, a, b, h0, head, d, door, t.kind === 'lobby' ? M.steel : M.dark);
    if (t.kind !== 'lobby' && r.chance(0.5)) menuBoard(k, f, door + 1.8, h0, d + 0.8, seed, r.range(-0.4, 0.4));
    return;
  }

  const e = d - depth;
  k.use(M.graniteDark); k.bevel(f, s0, h0, d - 0.2, a, head, d + 0.14, 0.04, 13); k.bevel(f, b, h0, d - 0.2, s1, head, d + 0.14, 0.04, 13);
  if (t.open) {
    // folding front: glazed ends, open middle
    const o0 = c - W * 0.27, o1 = c + W * 0.27;
    k.use(M.clear); k.rect(f, a, h0, o0, head, d); k.rect(f, o1, h0, b, head, d);
    k.use(M.dark); for (const x of [a, (a + o0) / 2, o0, o1, (o1 + b) / 2, b]) k.box(f, x - 0.05, h0, d - 0.06, x + 0.05, head, d + 0.06, 13);
    k.box(f, a, h0 + 2.9, d - 0.08, b, h0 + 3.02, d + 0.06, 49);
    k.use(M.clear); k.rect(f, o0, h0 + 3.02, o1, head, d);
  } else if (t.style === 'glass') {
    // opaque, so the lettering in front of it stays legible
    const frost = S('paint', '#9fb0ac', { rough: 0.4, detail: 0.1, wear: 0.03 });
    k.use(M.clear); k.rect(f, a, h0 + 1.1, b, head, d); k.rect(f, a, h0, b, h0 + 0.7, d);
    k.use(frost); k.rect(f, a, h0 + 0.7, b, h0 + 1.1, d);
    const bays = Math.max(1, Math.round((b - a) / 8)), bw = (b - a) / bays;
    for (let i = 0; i < bays; i++) {
      const x0 = a + i * bw;
      if (i) { k.use(S('timber', '#a87850', { rough: 0.65, wear: 0.2 })); k.bevel(f, x0 - 0.45, h0, d, x0 + 0.45, h1, d + 0.14, 0.04, 13); }
      const m = Math.max(1, Math.floor((bw - 1) / 2));
      for (let j = 0; j < m; j++) { const x = x0 + 0.5 + ((j + 0.5) * (bw - 1)) / m; k.sign(f, x - 0.7, h0 + 0.76, x + 0.7, h0 + 1.04, d + 0.03, t.name, t.fg, 0.1, 'sans', 500); }
    }
  } else { k.use(M.clear); k.rect(f, a, h0, b, head, d); frames(k, f, a, b, h0, head, d, door, t.kind === 'lobby' ? M.steel : M.dark); }

  const wall = t.style === 'glass' ? I('brick', '#7a6458', { glow: 0.03, glowColor: glow, scale: 0.7 }) : I('plaster', t.kind === 'lobby' ? '#c8c2b8' : r.pick(['#c4b49c', '#b4a48e', '#c8c0b0']), { glow: 0.03, glowColor: glow });
  k.use(wall); k.box(f, a - 0.1, h0, e, a, head, d, 8); k.box(f, b, h0, e, b + 0.1, head, d, 4); k.rect(f, a, h0, b, head, e);
  k.use(t.kind === 'food' ? I('timber', '#7a5e48', { rough: 0.6 }) : I('marble', '#b4aca0', { rough: 0.4 })); k.flat(f, a, e, b, d, h0 + 0.01);
  k.use(I('plaster', t.kind === 'lobby' || t.style === 'glass' ? '#c8c2b8' : '#6a625a', { glow: 0.04, glowColor: glow })); k.flat(f, a, e, b, d, head, true);
  if (t.kind === 'lobby') concourse(k, f, a, b, h0, head, d, e, glow, seed);
  else { dining(k, f, a, b, h0, head, d, e, t.open ? c : door, t, glow, seed, r); menuBoard(k, f, c + W * 0.33, h0, d + 0.9, seed, 0.3); }
  const nl = Math.max(1, Math.round(W / 5));
  for (let i = 0; i < nl; i++) k.light(k.p(f, s0 + (W * (i + 0.5)) / nl, head - 0.8, d - depth * 0.45), glow, t.style === 'glass' ? 0.6 : 1.2, Math.max(8, depth * 1.4));
}
