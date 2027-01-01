// Furnished interiors behind the clear glass of Downtown Gallery.
import { LOCAL } from '../../api';
import type { HeroFrame, HeroMat, HeroMesh, HeroRoom, HeroSurface } from '../../api';
import type { Hex } from '../../../core/types';
import { ALL, at, BOX, bulb, cyl, face, flat, GOLD, hash, I, M, OUT, shrub, side, strut } from './kit';

export type Kind = 'food' | 'kopi' | 'cafe' | 'bar' | 'shop' | 'home' | 'lobby' | 'hotel' | 'gym' | 'office' | 'void';
/** `front`: how the shopfront is dressed. `board` 'none' puts the letters straight on the glass. */
export interface Unit { kind: Kind; name?: string; wall?: Hex; accent?: Hex; glow?: Hex; sign?: Hex; board?: Hex | 'none'; lit?: number; open?: -1 | 1; serif?: boolean; front?: 'slats' | 'portal' | 'open' | 'noren';
  /** Short name on a projecting sign across the walkway. */
  blade?: string;
  /** Finishes of the shell and the feature wall behind the counter. */
  shell?: HeroMat; floor?: [HeroMat, Hex]; feature?: [HeroMat, Hex];
}

const ROOM: Record<Kind, HeroRoom> = { food: 'restaurant', kopi: 'kopitiam', cafe: 'cafe', bar: 'restaurant', shop: 'shop', home: 'home', lobby: 'lobby', hotel: 'lobby', gym: 'shop', office: 'office-open', void: 'lobby' };
export const roomOf = (k: Kind) => ROOM[k];
export const kelvinOf = (k: Kind) => ({ food: 2900, kopi: 3600, cafe: 3000, bar: 2800, shop: 3800, home: 3200, lobby: 3300, hotel: 2900, gym: 4500, office: 4000, void: 3500 })[k];
const GLOW: Record<Kind, Hex> = { food: '#ffd0a0', kopi: '#ffe4c4', cafe: '#ffd8ac', bar: '#ffc48c', shop: '#ffe8cc', home: '#ffdcb4', lobby: '#ffe0bc', hotel: '#ffd2a4', gym: '#eef2ff', office: '#fff0dc', void: '#ffe8cc' };
export const glowOf = (u: Unit) => u.glow ?? GLOW[u.kind];
const GOODS: Hex[] = ['#8e5a50', '#b49c72', '#5e6e7a', '#d2ccc0', '#707c68', '#a68c8a', '#3e4248', '#a47e62'];
const MUTED: Hex[] = ['#8c8478', '#7a6a5a', '#6e767a', '#a39a8a', '#5e625c'];

const WALLS: Hex[] = ['#c4c0b8', '#bcbab4', '#c8c2b6', '#b8bcbc'], UPPER_WALLS: Hex[] = ['#a9aaa8', '#a2a4a6', '#aeaaa2', '#a6a8a2'];
const WARM: Hex[] = ['#b8a088', '#ae9a86', '#bfae98', '#a89a8c'];

const f0 = LOCAL;
const tableSet = (m: HeroMesh) => m.module('table', (q) => {
  q.use(I('timber', '#a07a54')); q.box(f0, -0.45, 0.72, -0.4, 0.45, 0.76, 0.4, ALL);
  q.use(I('paint', '#2a2a2a')); q.box(f0, -0.04, 0, -0.04, 0.04, 0.72, 0.04, 15); q.box(f0, -0.25, 0, -0.25, 0.25, 0.03, 0.25, 29);
  for (const o of [-1, 1]) {
    const c = o * 0.75;
    q.use(I('fabric', '#7a4a38')); q.box(f0, c - 0.21, 0.42, -0.21, c + 0.21, 0.48, 0.21, ALL); q.box(f0, c + o * 0.19 - 0.03, 0.48, -0.21, c + o * 0.19 + 0.03, 0.88, 0.21, 31);
    q.use(I('paint', '#2a2a2a')); for (const z of [-0.17, 0.17]) q.box(f0, c - 0.18, 0, z - 0.02, c + 0.18, 0.42, z + 0.02, 3);
  }
});
const pendant = (m: HeroMesh) => m.module('pendant', (q) => {
  q.use(I('paint', '#222222')); q.box(f0, -0.01, 0.2, -0.01, 0.01, 1.6, 0.01, 5);
  q.use(I('bronze', '#a07a50')); cyl(q, f0, 0, 0, 0.24, 0, 0.25, 8, 0.06, false);
  q.use(bulb('#ffc890', 2)); q.box(f0, -0.14, -0.02, -0.14, 0.14, 0.06, 0.14, 47);
});
const desk = (m: HeroMesh) => m.module('desk', (q) => {
  q.use(I('paint', '#e2e0da')); q.box(f0, -1.4, 0.72, -0.7, 1.4, 0.76, 0.7, ALL);
  q.use(I('paint', '#55585c')); for (const x of [-1.3, 1.3]) q.box(f0, x - 0.03, 0, -0.6, x + 0.03, 0.72, 0.6, 15);
  q.use(I('fabric', '#6f8a8c')); q.box(f0, -1.4, 0.76, -0.02, 1.4, 1.15, 0.02, 31);
  for (const x of [-0.7, 0.7]) for (const z of [-1, 1]) {
    q.use(I('paint', '#1e2024')); q.box(f0, x - 0.28, 0.86, z * 0.2 - 0.02, x + 0.28, 1.2, z * 0.2 + 0.02, 31);
    q.use(I('fabric', '#3a3e46')); q.box(f0, x - 0.24, 0.42, z - 0.24, x + 0.24, 0.5, z + 0.24, 31); q.box(f0, x - 0.22, 0.5, z * 1.22 - 0.03, x + 0.22, 1.0, z * 1.22 + 0.03, 31);
    q.box(f0, x - 0.04, 0, z - 0.04, x + 0.04, 0.42, z + 0.04, 15);
  }
});
const rack = (m: HeroMesh, v: number) => m.module(`rack${v}`, (q) => {
  q.use(I('steel-brushed', '#b0b4b6')); q.box(f0, -1, 1.6, -0.02, 1, 1.64, 0.02, ALL);
  for (const x of [-1, 1]) q.box(f0, x - 0.02, 0, -0.02, x + 0.02, 1.6, 0.02, 15);
  for (let i = 0; i < 9; i++) { q.use(I('fabric', GOODS[Math.floor(hash(v, i >> 1, 3) * 8)])); const x = -0.9 + i * 0.2; q.box(f0, x, 0.6 + hash(v, i) * 0.3, -0.25, x + 0.14, 1.55, 0.25, 31); }
});
const mannequin = (m: HeroMesh) => m.module('mannequin', (q) => {
  q.use(I('paint', '#e8e4dc')); q.box(f0, -0.25, 0, -0.25, 0.25, 0.15, 0.25, 29);
  q.use(I('fabric', '#30343c')); for (const x of [-0.1, 0.1]) q.box(f0, x - 0.07, 0.15, -0.08, x + 0.07, 1.0, 0.08, 15);
  q.use(I('fabric', '#b8402e')); q.box(f0, -0.2, 1.0, -0.12, 0.2, 1.6, 0.12, 31); for (const x of [-0.26, 0.26]) q.box(f0, x - 0.05, 1.0, -0.06, x + 0.05, 1.58, 0.06, 31);
  q.use(I('paint', '#e8e4dc')); cyl(q, f0, 0, 0, 0.09, 1.62, 1.86, 6);
});
const sofa = (m: HeroMesh) => m.module('sofa', (q) => {
  q.use(I('fabric', '#8a7c68')); q.box(f0, -1.1, 0.1, -0.45, 1.1, 0.42, 0.45, ALL); q.box(f0, -1.1, 0.42, -0.45, 1.1, 0.85, -0.22, 31);
  for (const x of [-1.1, 0.92]) q.box(f0, x, 0.42, -0.22, x + 0.18, 0.62, 0.45, 29);
});
const pot = (m: HeroMesh) => m.module('pot', (q) => {
  q.use(I('concrete', '#4a4846')); cyl(q, f0, 0, 0, 0.25, 0, 0.55, 8, 0.32);
  shrub(q, [0, 0.5, 0], 0.8, 14, 7, 1.5, true);
});
const reformer = (m: HeroMesh) => m.module('reformer', (q) => {
  q.use(I('paint', '#e8e8e8')); q.box(f0, -0.35, 0.15, -1.2, 0.35, 0.35, 1.2, ALL);
  q.use(I('fabric', '#222428')); q.box(f0, -0.3, 0.35, -0.6, 0.3, 0.45, 0.4, 31);
  q.use(I('steel-brushed', '#aaaaaa')); q.box(f0, -0.35, 0.35, 0.9, 0.35, 0.75, 0.95, 31);
});
const display = (m: HeroMesh, v: number) => m.module(`display${v}`, (q) => {
  // Freestanding gondola seen end-on from the street.
  q.use(I('timber-painted', '#cfc8bc')); q.box(f0, -0.9, 0, -0.3, 0.9, 0.3, 0.3, 29); q.box(f0, -0.9, 0.3, -0.03, 0.9, 1.5, 0.03, 31);
  for (let r = 0; r < 3; r++) {
    const y = 0.3 + r * 0.42;
    q.use(I('timber-painted', '#cfc8bc')); q.box(f0, -0.9, y, 0.03, 0.9, y + 0.03, 0.3, 1 | 16 | 32);
    for (let i = 0; i < 5; i++) { q.use(I('paint', GOODS[Math.floor(hash(v, i, r + 5) * 8)])); q.box(f0, -0.82 + i * 0.34, y + 0.03, 0.08, -0.58 + i * 0.34, y + 0.2 + hash(v, r, i) * 0.14, 0.26, OUT | 16); }
  }
});
const cabinet = (m: HeroMesh) => m.module('cabinet', (q) => {
  q.use(I('paint', '#b8b8b4')); q.box(f0, -1.2, 0, -0.25, 1.2, 0.9, 0.25, 29);
  q.use(I('paint', '#55585c')); for (const x of [-0.6, 0, 0.6]) q.rect(f0, x - 0.01, 0.05, x + 0.01, 0.85, 0.26);
  q.use(I('fabric', '#7a6a5a')); q.box(f0, -0.9, 0.9, -0.15, -0.5, 1.2, 0.15, 29);
});
const recolor = (tint: Hex) => (s: HeroSurface) => (s.mat === 'fabric' ? { tint } : undefined);

function shelfWall(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h: number, d: number, rows: number, seed: number, gap = 0.3) {
  for (let r = 0; r < rows; r++) {
    const y = h + r * 0.5;
    m.use(I('timber', '#8a6444')); m.box(f, s0, y, d, s1, y + 0.04, d + 0.35, 1 | 16 | 32);
    for (let s = s0 + 0.1, i = 0; s < s1 - 0.3; s += gap + hash(seed, i, r) * 0.25, i++) {
      m.use(I('paint', GOODS[Math.floor(hash(seed, i, r + 20) * 8)]));
      m.box(f, s, y + 0.04, d + 0.08, s + gap * 0.7, y + 0.2 + hash(seed, r, i) * 0.18, d + 0.3, OUT | 16);
    }
  }
}

/** Room shell with furniture. `rich` adds the close-range detail of the ground floor. */
export function interior(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, depth: number, u: Unit, seed: number, rich = true) {
  const e = d - depth, W = s1 - s0, c = (s0 + s1) / 2, glow = glowOf(u), lit = u.lit ?? 1;
  const accent = u.accent ?? (rich ? GOODS[seed % 8] : MUTED[seed % 5]), food = u.kind === 'food' || u.kind === 'kopi' || u.kind === 'cafe' || u.kind === 'bar';
  const wall = u.wall ?? (food ? WARM[seed % 4] : u.kind === 'gym' ? '#44464a' : (rich ? WALLS : UPPER_WALLS)[seed % 4]);
  const fill = (rich ? 0.06 : 0.07) * lit;
  m.use(I(u.shell ?? (food ? 'plaster' : 'paint'), wall, fill));
  m.rect(f, s0, h0, s1, h1, e); if (u.open !== -1) side(m, f, s0, h0, h1, e, d, 1); if (u.open !== 1) side(m, f, s1, h0, h1, e, d, -1);
  const polished = u.kind === 'hotel' || u.kind === 'lobby';
  if (u.floor) m.use(I(...u.floor));
  else if (polished) m.use({ ...I(u.kind === 'hotel' ? 'granite-polished' : 'marble', u.kind === 'hotel' ? '#6e6860' : '#b4aea4'), rough: 0.16 });
  else m.use(I(food || u.kind === 'home' ? 'timber' : u.kind === 'office' ? 'fabric' : 'limestone', food ? '#7a6452' : u.kind === 'home' ? '#9a846e' : u.kind === 'office' ? '#6a6c70' : '#b4aea4'));
  flat(m, f, s0, s1, e, d, h0);
  m.use(I(food ? 'timber' : 'paint', food ? '#6a5444' : u.kind === 'gym' ? '#34363a' : '#bcbcb8', fill));
  flat(m, f, s0, s1, e, d, h1, true);

  // Ceiling lights.
  if (lit > 0) {
    m.use(bulb(glow, (rich ? 1.4 : 1.3) * lit));
    for (let q = d - 1.5; q > e + 0.8; q -= 2.6) {
      if (food || u.kind === 'hotel') for (let s = s0 + 1.2; s < s1 - 0.8; s += 2.4) flat(m, f, s - 0.12, s + 0.12, q - 0.12, q + 0.12, h1 - 0.03, true);
      else for (let s = s0 + 0.8; s < s1 - 2.5; s += 3.6) m.box(f, s, h1 - 0.12, q - 0.06, s + 2.4, h1 - 0.06, q + 0.06, 1 | 32);
    }
    const n = rich ? 2 : 1;
    for (let i = 0; i < n; i++) m.light({ pos: at(f, s0 + (W * (i + 0.5)) / n, h1 - 0.8, d - depth * 0.45), color: glow, intensity: (rich ? 0.8 : 0.65) * lit, range: Math.max(9, W), spill: false });
  }

  const door = c + (hash(seed, 1) - 0.5) * W * 0.3;
  if (food) {
    const bw = Math.min(W - 2, 6.5);
    m.use(u.feature ? I(u.feature[0], u.feature[1], fill) : I(rich ? 'tile' : 'paint', accent, fill)); m.rect(f, c - bw / 2 - 0.4, h0, c + bw / 2 + 0.4, h1, e + 0.04);
    if (rich && u.open !== 1) {
      // Timber ceiling battens and framed pictures on the side wall.
      m.use(I('timber', '#4e3828')); for (let s = s0 + 0.6; s < s1 - 0.3; s += 0.6) m.box(f, s, h1 - 0.25, e + 0.3, s + 0.06, h1, d - 0.3, 4 | 8 | 32);
      for (let q = d - 2, i = 0; q > e + 2.5; q -= 2.2, i++) {
        m.use(I('paint', '#2a2420')); m.box(f, s1 - 0.05, h0 + 1.3, q - 0.5, s1, h0 + 2.3, q + 0.5, 4);
        m.use(I('fabric', GOODS[(seed + i) % 8])); m.box(f, s1 - 0.07, h0 + 1.4, q - 0.4, s1 - 0.05, h0 + 2.2, q + 0.4, 4);
      }
    }
    m.use(rich && seed % 2 ? I('timber-painted', accent) : I('timber', '#5e4a3c')); m.box(f, c - bw / 2, h0, e + 1.2, c + bw / 2, h0 + 1.0, e + 1.9, OUT);
    m.use(I('marble', '#dcd4c8')); m.box(f, c - bw / 2 - 0.05, h0 + 1.0, e + 1.15, c + bw / 2 + 0.05, h0 + 1.06, e + 2, 31);
    if (rich) {
      shelfWall(m, f, c - bw / 2, c + bw / 2, h0 + 1.4, e + 0.05, u.kind === 'bar' ? 3 : 2, seed, 0.35);
      m.use(bulb(glow, 1.2)); m.box(f, c - bw / 2, h0 + 0.9, e + 1.9, c + bw / 2, h0 + 0.95, e + 1.93, 1);
      m.use(I('paint', '#1c1c1e')); m.box(f, c - 1.6, h1 - 1.3, e + 1.5, c + 1.6, h1 - 0.6, e + 1.55, BOX);
      m.use(bulb('#e8c8a0', 0.35)); for (let i = 0; i < 3; i++) for (let r = 0; r < 4; r++) m.rect(f, c - 1.45 + i * 1.02, h1 - 1.18 + r * 0.12, c - 0.75 - hash(seed, i, r) * 0.3 + i * 1.02, h1 - 1.14 + r * 0.12, e + 1.57);
      if (u.kind === 'cafe') { m.use(I('steel-brushed', '#c0c4c6')); m.box(f, c - 1.5, h0 + 1.06, e + 1.3, c - 0.6, h0 + 1.55, e + 1.8, 31); m.use(M.glass); m.box(f, c + 0.4, h0 + 1.06, e + 1.3, c + 2.4, h0 + 1.6, e + 1.9, 29); }
    }
    if (!rich) {
      shelfWall(m, f, c - bw / 2, c + bw / 2, h0 + 1.5, e + 0.05, 2, seed, 0.7);
      // Timber screen partway into the room.
      m.use(I('timber', '#6a5444')); for (let q = e + 2.6; q < d - 3; q += 0.3) m.box(f, c + bw / 2 + 0.6, h0, q, c + bw / 2 + 0.7, h1, q + 0.08, OUT);
    }
    if (u.open !== -1) { m.use(I('fabric', accent)); m.box(f, s0, h0, e + 2.4, s0 + 0.6, h0 + 0.45, d - 0.8, 1 | 8 | 16); m.box(f, s0, h0 + 0.45, e + 2.4, s0 + 0.15, h0 + 1.15, d - 0.8, 1 | 8 | 16); }
    for (let q = d - 1.5; q > e + 3; q -= rich ? 2.2 : 2.8) for (let s = s0 + 2; s < s1 - 1.3; s += 2.9) {
      if (rich && Math.abs(s - door) < 1.4 && q > d - 2) continue;
      m.place(tableSet(m), f, s, h0, q, { surf: recolor(accent) });
      if (rich || lit > 0) m.place(pendant(m), f, s, h0 + 2.3, q, { surf: (x) => (x.mat === 'emissive' ? { glowColor: glow, glow: +(1.3 * lit).toFixed(2) } : undefined) });
    }
  } else if (u.kind === 'shop') {
    shelfWall(m, f, s0 + 1, s1 - 1, h0 + 0.5, e + 0.02, 4, seed, rich ? 0.5 : 0.9);
    for (let s = s0 + 1.8, i = 0; s < s1 - 1.5; s += 3, i++) {
      m.place(rack(m, (seed + i) % 4), f, s, h0, e + 2.2);
      if (Math.abs(s - door) > 1.8 && s > s0 + 4) m.place(display(m, (seed + i) % 3), f, s, h0, d - 3.2);
      if (Math.abs(s - door) > 1.5 && (i + seed) % 2 === 0) m.place(mannequin(m), f, s, h0, d - 1, { surf: (x) => (x.tint === '#b8402e' ? { tint: GOODS[(seed + i * 3) % 8] } : undefined) });
    }
    if (u.open !== -1) for (let q = d - 1.5; q > e + 3; q -= 2.6) {
      // Wall bays of folded stock.
      m.use(I('timber-painted', '#bdb6aa')); m.box(f, s0, h0, q - 1.8, s0 + 0.4, h0 + 2.2, q - 1.75, 1 | 8); m.box(f, s0, h0, q - 0.05, s0 + 0.4, h0 + 2.2, q, 1 | 8);
      for (let r = 0; r < 4; r++) { m.use(I('fabric', GOODS[(seed + r * 3 + Math.round(q)) & 7])); m.box(f, s0, h0 + 0.4 + r * 0.45, q - 1.7, s0 + 0.35, h0 + 0.6 + r * 0.45, q - 0.1, 1 | 8 | 16); }
    }
    m.use(I('timber-painted', '#d8d2c8')); m.box(f, s0 + 0.8, h0, d - 3.4, s0 + 2.8, h0 + 0.8, d - 2.5, 31);
    m.use(I('fabric', accent)); m.box(f, s0 + 1.1, h0 + 0.8, d - 3.2, s0 + 1.7, h0 + 1.0, d - 2.7, 31); m.box(f, s0 + 2, h0 + 0.8, d - 3.2, s0 + 2.5, h0 + 0.95, d - 2.7, 31);
  } else if (u.kind === 'home') {
    // Living-room vignettes.
    shelfWall(m, f, s0 + 1, c - 0.5, h0 + 0.6, e + 0.02, 4, seed, 0.8);
    m.use(I(seed % 2 ? 'timber-painted' : 'timber', seed % 2 ? accent : '#94806a', fill)); m.rect(f, c, h0, s1 - 0.5, h1, e + 0.04);
    for (let s = s0 + 2.2, i = 0; s < s1 - 1.8; s += 4.2, i++) {
      if (Math.abs(s - door) < 2) continue;
      const q = d - 2.6 - (i % 2) * 1.2;
      m.use(I('fabric', '#cfc4b0')); flat(m, f, s - 1.6, s + 1.6, q - 1.2, q + 1.4, h0 + 0.02);
      m.place(sofa(m), f, s, h0, q - 0.6, { surf: recolor(i % 2 ? accent : '#b8ae9c') });
      m.use(I('timber', '#6a4a34')); cyl(m, f, s, q + 0.7, 0.45, h0 + 0.36, h0 + 0.42, 10); cyl(m, f, s, q + 0.7, 0.12, h0, h0 + 0.36, 6);
      m.use(I('paint', '#222222')); m.box(f, s + 1.35, h0, q - 0.8, s + 1.39, h0 + 1.5, q - 0.76, 15);
      m.use(bulb(glow, 1.0 * lit)); cyl(m, f, s + 1.37, q - 0.78, 0.22, h0 + 1.45, h0 + 1.8, 8, 0.16);
      m.place(pendant(m), f, s, h0 + 2.5, q);
    }
    m.place(pot(m), f, s1 - 0.8, h0, d - 0.9);
  } else if (u.kind === 'hotel') {
    // Lift lobby: dark stone, bronze-framed lifts, a slatted timber screen and a backlit feature wall.
    m.use({ ...I('granite-polished', '#44423f', fill), rough: 0.15 }); m.rect(f, s0, h0, s1, h1, e + 0.04);
    const n = Math.max(2, Math.floor((W - 5) / 2.6));
    for (let i = 0; i < n; i++) {
      const x = s0 + 4.5 + i * ((W - 6) / Math.max(1, n - 1));
      m.use(I('bronze', '#9a7a54')); m.box(f, x - 0.85, h0, e, x + 0.85, h0 + 2.9, e + 0.12, OUT);
      m.use(I('steel-brushed', '#b4aca0')); m.box(f, x - 0.7, h0, e, x + 0.7, h0 + 2.7, e + 0.15, OUT);
      m.use(I('paint', '#222222')); m.rect(f, x - 0.01, h0, x + 0.01, h0 + 2.7, e + 0.17);
      m.use(bulb(glow, 1.2)); m.rect(f, x - 0.2, h0 + 3.05, x + 0.2, h0 + 3.2, e + 0.08);
    }
    m.use(bulb('#ffd8a8', 0.45)); m.box(f, s0, h0 + 0.4, e + 1, s0 + 0.06, h1 - 0.6, d - 2.5, 8);
    m.use(I('timber', '#6e5038')); for (let q = e + 1; q < d - 2.5; q += 0.35) m.box(f, s0 + 0.1, h0, q, s0 + 0.3, h1, q + 0.08, 1 | 8);
    m.use(I('marble', '#2e2c2a')); m.box(f, s0 + 1.2, h0, e + 3, s0 + 3.8, h0 + 1.05, e + 3.7, 31);
    m.use(bulb(glow, 1.0)); m.rect(f, s0 + 1.3, h0 + 0.1, s0 + 3.7, h0 + 0.16, e + 3.72);
    m.use(bulb(glow, 1.0)); for (let q = d - 2; q > e + 1; q -= 2) m.box(f, c - 2.5, h1 - 0.35, q, c + 2.5, h1 - 0.3, q + 0.08, 1 | 32);
    m.place(pot(m), f, s1 - 0.9, h0, d - 1.2); m.place(sofa(m), f, s1 - 2.4, h0, d - 3.4, { surf: recolor('#5a4a3e') });
  } else if (u.kind === 'lobby') {
    // Mall entrance with an escalator and a directory totem.
    m.use(I('limestone', '#cfc8bc', fill)); m.rect(f, s0 + 0.5, h0, s1 - 0.5, h1, e + 0.04);
    m.use(bulb(glow, 1.1)); for (let s = s0 + 1; s < s1 - 0.5; s += 1.5) m.box(f, s, h1 - 0.5, e + 0.5, s + 0.08, h1 - 0.42, d - 0.8, 4 | 8 | 32);
    m.use(I('paint', '#2a2c30')); m.box(f, s0 + 1, h0, d - 2.6, s0 + 2, h0 + 2.3, d - 2.4, 31);
    m.use(bulb(GOLD, 0.8)); m.rect(f, s0 + 1.1, h0 + 1.8, s0 + 1.9, h0 + 2.2, d - 2.38);
    m.use(bulb('#dfe6ee', 0.5)); for (let r = 0; r < 6; r++) m.rect(f, s0 + 1.15, h0 + 0.8 + r * 0.15, s0 + 1.85, h0 + 0.86 + r * 0.15, d - 2.38);
    m.place(pot(m), f, s1 - 0.8, h0, d - 1);
    m.use(I('paint', '#e8e4dc')); m.box(f, s0 + 0.8, h0, e + 0.1, s0 + 3.2, h0 + 3, e + 0.2, OUT);
    m.use(bulb('#ffe8c0', 0.5)); m.rect(f, s0 + 1, h0 + 0.5, s0 + 3, h0 + 2.8, e + 0.22);
    // Escalators rising across the back of the hall, with landings, steps and balustrades.
    const a = s0 + Math.min(4, W * 0.3), b = Math.min(s1 - 1.6, a + 5.5), q = e + 2.2, lo = h0 + 0.35, hi = h1 - 1.15;
    for (const o of depth > 7 ? [0, 1.7] : [0]) {
      const z = q + o;
      m.use(I('steel-brushed', '#8e9296'));
      strut(m, f, a, lo - 0.1, b, hi - 0.1, z, 0.7, 1.3, true);
      m.box(f, a - 1, h0, z - 0.65, a + 0.2, lo + 0.2, z + 0.65, 31); m.box(f, b - 0.2, hi - 0.45, z - 0.65, s1, hi + 0.25, z + 0.65, BOX);
      m.use(I('paint', '#3a3c40'));
      for (let i = 0; i < 14; i++) { const t = (i + 0.5) / 14, x = a + (b - a) * t, y = lo + (hi - lo) * t + 0.25; m.box(f, x - 0.2, y - 0.2, z - 0.45, x + 0.2, y + 0.05, z + 0.45, 1 | 4 | 16); }
      for (const k of [-0.58, 0.58]) {
        m.use({ ...M.glass, frost: 0.15 });
        face(m, at(f, a - 0.6, lo + 0.2, z + k), at(f, b + 0.4, hi + 0.2, z + k), at(f, b + 0.4, hi + 1.0, z + k), at(f, a - 0.6, lo + 1.1, z + k), [f.n[0] * k, 0, f.n[1] * k]);
        m.use(I('paint', '#1e1e1e')); strut(m, f, a - 0.6, lo + 1.1, b + 0.4, hi + 1.0, z + k, 0.08, 0.1);
      }
    }
  } else if (u.kind === 'gym') {
    for (let s = s0 + 1.2; s < s1 - 1; s += 1.6) m.place(reformer(m), f, s, h0, d - 2.6);
    m.use(I('spandrel', '#8a949c')); m.rect(f, s0 + 0.5, h0 + 0.3, s1 - 0.5, h0 + 2.6, e + 0.04);
    m.use(bulb('#e0a0c0', 1.0 * lit)); m.rect(f, s0 + 0.5, h0 + 2.7, s1 - 0.5, h0 + 2.8, e + 0.05);
  } else if (u.kind === 'office') {
    for (let s = s0 + 2.2; s < s1 - 1.8; s += 3.8) for (let q = d - 2.2; q > e + 1.8; q -= 3.4) m.place(desk(m), f, s, h0, q);
    m.use(I('timber', '#8a6e56', fill)); m.rect(f, c - 2.5, h0, c + 2.5, h1, e + 0.04);
    m.place(pot(m), f, s1 - 0.7, h0, d - 0.8);
    for (let s = s0 + 1.6; s < s1 - 1.4; s += 2.6) if (Math.abs(s - c) > 3.8) m.place(cabinet(m), f, s, h0, e + 0.3);
  } else {
    m.use(I('paint', '#c8c6c0', fill)); for (let s = s0 + 4; s < s1 - 2; s += 6) m.box(f, s - 0.4, h0, d - 4.4, s + 0.4, h1, d - 3.6, 15);
    m.use(I('timber', '#7a5e48', fill)); m.rect(f, c - W * 0.25, h0, c + W * 0.25, h1, e + 0.04);
  }
  return door;
}

/** Shopfront glazing with a pair of doors and the tenant's sign. */
export function shopfront(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, door: number, u: Unit) {
  const n = Math.max(2, Math.round((s1 - s0) / 2.6)), w = (s1 - s0) / n, tr = h0 + 3.1, open = u.front === 'open';
  m.use(M.glass);
  if (open) { m.rect(f, s0, h0, door - 1.15, h1, d); m.rect(f, door + 1.15, h0, s1, h1, d); m.rect(f, door - 1.15, tr, door + 1.15, h1, d); }
  else m.rect(f, s0, h0, s1, h1, d);
  m.use(u.kind === 'hotel' ? M.bronze : M.black);
  for (let i = 0; i <= n; i++) { const s = s0 + i * w; if (Math.abs(s - door) > 1.3) m.box(f, s - 0.025, h0, d - 0.1, s + 0.025, h1, d + 0.03, OUT); }
  if (open) { m.box(f, s0, h0, d - 0.06, door - 1.15, h0 + 0.1, d + 0.05, 1 | 16); m.box(f, door + 1.15, h0, d - 0.06, s1, h0 + 0.1, d + 0.05, 1 | 16); }
  else m.box(f, s0, h0, d - 0.06, s1, h0 + 0.1, d + 0.05, 1 | 16);
  m.box(f, s0, tr, d - 0.08, s1, tr + 0.06, d + 0.04, 1 | 16 | 32);
  m.box(f, s0, h1 - 0.1, d - 0.08, s1, h1, d + 0.06, 1 | 32);
  for (const o of [-1.15, 1.15]) m.box(f, door + o - 0.03, h0, d - 0.06, door + o + 0.03, tr, d + 0.05, OUT);
  if (!open) {
    m.box(f, door - 0.012, h0, d - 0.03, door + 0.012, tr, d + 0.03, 1);
    m.box(f, door - 1.15, h0 + 0.1, d - 0.05, door + 1.15, h0 + 0.2, d + 0.06, 1 | 16);
    m.use(M.steel);
    for (const o of [-0.15, 0.15]) {
      m.box(f, door + o - 0.02, h0 + 0.7, d + 0.12, door + o + 0.02, h0 + 1.8, d + 0.16, ALL);
      for (const h of [0.85, 1.65]) m.box(f, door + o - 0.015, h0 + h, d, door + o + 0.015, h0 + h + 0.03, d + 0.12, 60);
    }
  }
  if (u.front === 'slats') {
    // Timber battens over the outer thirds of the front.
    m.use(u.kind === 'home' ? { mat: 'timber-painted', tint: u.accent ?? '#6a5a50', wear: 0.25 } : { mat: 'timber', tint: '#7a6250', wear: 0.25 });
    for (let s = s0 + 0.2; s < s1 - 0.1; s += 0.22) if ((s < s0 + 2.2 || s > s1 - 2.2) && Math.abs(s - door) > 1.6) m.box(f, s, h0, d + 0.08, s + 0.07, tr, d + 0.2, OUT);
  } else if (u.front === 'portal') {
    m.use({ mat: 'timber-painted', tint: u.accent ?? '#3a3a3a', rough: 0.5, wear: 0.3 });
    for (const o of [-1.5, 1.2]) m.box(f, door + o, h0, d, door + o + 0.3, tr, d + 0.35, OUT);
    m.box(f, door - 1.5, tr - 0.25, d, door + 1.5, tr + 0.05, d + 0.35, BOX);
    // Frosted manifestation band beside the entrance.
    m.use({ ...M.glass, frost: 0.6 });
    if (door - 1.6 > s0 + 0.2) m.rect(f, s0 + 0.1, h0 + 1.0, door - 1.6, h0 + 1.25, d + 0.02);
    if (door + 1.6 < s1 - 0.2) m.rect(f, door + 1.6, h0 + 1.0, s1 - 0.1, h0 + 1.25, d + 0.02);
  } else if (u.front === 'noren') {
    m.use({ mat: 'fabric', tint: u.accent ?? '#2e3a4a' });
    for (let i = 0; i < 4; i++) m.box(f, door - 1.1 + i * 0.56, tr - 0.85, d + 0.1, door - 0.58 + i * 0.56, tr - 0.05, d + 0.12, 3);
  }
  if (u.name) {
    const sw = Math.min(s1 - s0 - 1.4, Math.max(3, u.name.length * 0.3)), c = Math.min(s1 - sw / 2 - 0.3, Math.max(s0 + sw / 2 + 0.3, door));
    if (u.board !== 'none') { m.use({ mat: 'paint', tint: u.board ?? '#232427', rough: 0.5 }); m.box(f, c - sw / 2 - 0.2, tr + 0.15, d, c + sw / 2 + 0.2, h1 - 0.15, d + 0.12, BOX); }
    m.sign(f, c - sw / 2, tr + 0.27, c + sw / 2, h1 - 0.27, d + (u.board === 'none' ? 0.08 : 0.17), { text: u.name, color: u.sign ?? '#f4ead8', glow: 0.7, font: u.serif ? 'serif' : 'sans', weight: 600 });
  }
}

/** Roller blinds just inside the glass. */
export function blinds(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, n: number, cover: number, seed: number) {
  const w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    m.use((i >> 1) % 2 ? M.blind2 : M.blind);
    const c = Math.min(1, cover + (hash(seed, i >> 1) - 0.5) * 0.25);
    if (c > 0.05) m.rect(f, s0 + i * w + 0.02, h1 - (h1 - h0) * c, s0 + (i + 1) * w - 0.02, h1, d);
  }
}

export const FURNITURE = { tableSet, pendant, desk, rack, mannequin, sofa, pot, reformer, display, cabinet, recolor };
