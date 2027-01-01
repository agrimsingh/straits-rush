import { Rng } from '../../../core/geom';
import type { Hex, Vec2 } from '../../../core/types';
import { at, LOCAL } from '../../api';
import type { HeroFrame, HeroRoom, HeroSurface } from '../../api';
import { ALL, bollards, coat, downlights, farFront, front, lamp, ledge, lit, planter, shell, shop, sweep, tree, xz } from './kit';
import type { K, ShopKind } from './kit';
import { F, FACES, FLOOR, GROUND, INSET, M, P, PODIUM, ring, SOFFIT, WARM } from './plan';

interface Unit { w: number; kind: ShopKind | 'lobby' | 'service'; name?: string; ink?: Hex; accent?: Hex; model?: boolean; depth?: number }
const HLF: Partial<Unit> = { name: 'HONG LEONG FINANCE LIMITED', ink: '#ffd040', accent: '#1f3f78' };
const UNITS: Unit[][] = [
  [{ w: 9, kind: 'cafe', name: 'PARIS BAGUETTE', accent: '#2c3e66', model: true }, { w: 8, kind: 'restaurant', name: 'THE BASEMENT', accent: '#7a3a2a', model: true }, { w: 8, kind: 'lobby', model: true }, { w: 10, kind: 'restaurant', name: 'AMEISING', accent: '#8a6a3a', model: true }, { w: 9, kind: 'shop', name: 'watsons', accent: '#1a9a9a', ink: '#7fe0e0', model: true, depth: 5 }],
  [{ w: 5.5, kind: 'shop', model: true, accent: '#1a9a9a', depth: 5 }, { w: 10.5, kind: 'lobby', model: true }, { w: 11, kind: 'cafe', name: 'STARBUCKS', accent: '#1e5a44', model: true }, { w: 8, kind: 'shop', accent: '#8a7a6a', model: true }, { w: 15, kind: 'office', ...HLF, model: true }],
  [{ w: 9, kind: 'office', ...HLF }, { w: 8, kind: 'service' }, { w: 10, kind: 'restaurant', name: 'THE UDANG CLAN', accent: '#a04a2a' }, { w: 9, kind: 'cafe', name: 'YA KUN KAYA TOAST', accent: '#7a2a24' }, { w: 8, kind: 'service' }],
  [{ w: 12, kind: 'office', ...HLF }, { w: 9, kind: 'service' }, { w: 8, kind: 'lobby' }, { w: 10, kind: 'restaurant', name: 'HA JUN', accent: '#5a3a2a' }, { w: 10, kind: 'cafe', accent: '#2c3e66' }],
];
const ROOM: Record<string, HeroRoom> = { shop: 'shop', cafe: 'cafe', restaurant: 'restaurant', office: 'office', lobby: 'lobby' };
const HEAD = 3.3, FASCIA = 4.1, LINE: HeroSurface = { mat: 'emissive', tint: '#e8dcc8', glow: 1.3, glowColor: '#ffc080' };
const bronze: HeroSurface = M.bronze;

/** Fluted bronze over one metre of shopfront. */
function flutes(k: K, f: HeroFrame, a: number, b: number, y: number, h: number, d: number, fine: boolean) {
  const m = k.m;
  m.use({ ...M.bronze, tint: '#5e4838' }); m.rect(f, a, y, b, y + h, d);
  if (k.lod || !fine) return;
  const mod = m.module('flute', (q) => {
    q.use({ ...M.bronze2, tint: '#8a6e52' });
    for (let i = 0; i < 4; i++) q.box(LOCAL, i * 0.25 + 0.08, 0, 0, i * 0.25 + 0.16, 1, 0.1, 13);
  });
  const n = Math.max(1, Math.round(b - a));
  for (let i = 0; i < n; i++) m.place(mod, f, a + (i * (b - a)) / n, y + 0.1, d, { scale: [(b - a) / n, h - 0.2, 1] });
}

/** Bronze portal pier edged with warm light lines that carry across the soffit. */
function portal(k: K, f: HeroFrame, s: number, d: number, reach: number) {
  const { m, lod, g } = k, y0 = g + FLOOR, y1 = g + SOFFIT, w = 0.4;
  if (lod === 2) { m.use({ ...LINE, glow: 1.2 }); m.rect(f, s - 0.15, y0, s + 0.15, y1, d + 0.1); return; }
  m.use(bronze); m.box(f, s - w, y0, d - 0.3, s + w, y1, d + 0.35, 13);
  m.use(LINE);
  for (const o of [-w + 0.06, w - 0.06]) {
    m.box(f, s + o - 0.03, y0, d + 0.35, s + o + 0.03, y1 - 0.1, d + 0.38, lod ? 1 : 13);
    if (!lod) m.box(f, s + o - 0.03, y1 - 0.14, d + 0.35, s + o + 0.03, y1 - 0.1, reach, 44);
  }
  if (!lod) { m.use(bronze); m.box(f, s - w, y1 - 0.1, d + 0.35, s + w, y1, reach, 44); }
}

/** Quarter-round cove between a wall at depth `e` and the ceiling `top`. */
function cove(k: K, f: HeroFrame, a: number, b: number, e: number, top: number, r: number) {
  const prof: Vec2[] = [];
  for (let i = 0; i <= 6; i++) { const t = (i / 6) * Math.PI / 2; prof.push([e + r * (1 - Math.cos(t)), top - r + r * Math.sin(t)]); }
  sweep(k.m, f, a, b, prof);
}

/** Recessed stone wall carrying the building name. */
function nameWall(k: K, f: HeroFrame, a: number, b: number, y: number, top: number, d: number, stone: HeroSurface) {
  const m = k.m, e = d - 0.5, c = (a + b) / 2, hw = (b - a) / 2;
  m.use(stone); m.reveal(f, a, y, b, top, e, d);
  m.use(coat('#a89e90', 0.5, 1)); m.rect(f, a, y, b, top, e);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) {
    const h0 = y + (j * (top - y)) / 4, h1 = h0 + (top - y) / 4;
    m.use(coat((i + j) % 2 ? '#d2c9bb' : '#cbc2b4', 0.4, 1));
    m.rect(f, a + i * hw + 0.01, h0 + 0.01, a + (i + 1) * hw - 0.01, h1 - 0.01, e + 0.01);
  }
  m.use(coat('#a89a88', 0.4, 1)); cove(k, f, a, b, e, top, 0.5);
  const o = { color: '#7a5c3c' as Hex, glow: 0.25, weight: 500 };
  m.sign(f, c - 0.75, y + 2.75, c + 0.75, y + 3.15, e + 0.05, { text: 'HONG', ...o });
  m.sign(f, c - 0.8, y + 2.3, c + 0.8, y + 2.7, e + 0.05, { text: 'LEONG', ...o });
  m.sign(f, c - 0.85, y + 1.95, c + 0.85, y + 2.25, e + 0.05, { text: 'BUILDING', ...o });
  m.sign(f, c - 0.8, y + 1.25, c + 0.8, y + 1.45, e + 0.05, { text: '16 RAFFLES QUAY', ...o });
  m.light({ pos: at(f, c, top - 0.8, d + 0.4), color: WARM, intensity: 0.6, range: 7 });
}

/** Beige stone entrance passage with a black marble floor, opening into the lift lobby. */
function entrance(k: K, f: HeroFrame, A: number, B: number, d: number, main: boolean) {
  const { m, g } = k, y = g + FLOOR, roof = g + SOFFIT, top = roof - 0.3, D = main ? 8.5 : 3.5, L = main ? 14 : 10;
  const stone: HeroSurface = coat('#c4b098', 0.4, 1), stone2: HeroSurface = coat('#bcaa92', 0.4, 1);
  const metal: HeroSurface = coat('#a89a88', 0.4, 1);
  const a = main ? A + 3.9 : A + 0.6, b = B - 0.6, c = (a + b) / 2, e = d - D;
  // Stone piers flanking the passage.
  m.use(stone);
  m.box(f, B - 0.6, y, d - 0.6, B, roof, d + 0.1, 13);
  m.box(f, a - 0.6, y, d - 0.6, a, roof, d + 0.1, 13);
  if (main) { m.box(f, A, y, d - 0.6, A + 0.4, roof, d + 0.1, 13); nameWall(k, f, A + 0.4, a - 0.6, y, top, d, stone); m.use(stone); m.rect(f, A + 0.4, top, a - 0.6, roof, d); }
  m.use(stone); m.rect(f, a, top, b, roof, d);
  m.use(coat('#121110', 0.6, 1)); m.box(f, a, y, e, b, y + 0.02, d + 0.1, 16);
  m.use(coat('#2a2826', 0.9, 1)); m.box(f, a + 0.2, y, d - 1.4, b - 0.2, y + 0.03, d - 0.1, 16);
  const n = Math.round(D / 1.2), rows = 4, ph = (top - y) / rows;
  for (const [s, sg] of [[a, 1], [b, -1]]) {
    const X = s - sg * 0.02;
    m.use(coat('#a8947c', 0.6, 1));
    if (sg > 0) m.quad(at(f, X, y, d - 0.5), at(f, X, y, e), at(f, X, top, e), at(f, X, top, d - 0.5));
    else m.quad(at(f, X, y, e), at(f, X, y, d - 0.5), at(f, X, top, d - 0.5), at(f, X, top, e));
    for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
      const z1 = d - 0.6 - (i * (D - 0.6)) / n, z0 = z1 - (D - 0.6) / n;
      m.use((i + j) % 3 ? stone : stone2);
      m.box(f, sg > 0 ? X : s, y + j * ph + 0.01, z0 + 0.01, sg > 0 ? s : X, y + (j + 1) * ph - 0.01, z1 - 0.01, sg > 0 ? 8 : 4);
    }
  }
  m.use(coat('#c2b4a0', 0.6, 1)); m.box(f, a, top, e, b, roof, d, 32);
  m.use(metal);
  cove(k, f, a, b, d - 1.2, top, 1.0);
  m.box(f, a, top - 1.0, d - 1.2, b, top, d - 1.2, 2);
  m.rect(f, a, y + 3.6, b, top, e); cove(k, f, a, b, e, top, 1.1);
  m.use(lamp('#ffd8a8', 0.7, 1)); m.rect(f, a, y + 4.3, b, y + 4.4, e + 0.02);
  m.use(lamp(WARM, 1.4, 1));
  for (let z = d - 2.6; z > e + 1.4; z -= 1.8) m.box(f, c - 0.08, top - 0.02, z - 0.08, c + 0.08, top, z + 0.08, 32);
  for (let z = d - 1.5; z > e; z -= 3) m.light({ pos: at(f, c, top - 1.4, z), color: '#ffdcb0', intensity: 0.5, range: 8 });
  m.light({ pos: at(f, c, top - 1.2, d + 1), color: WARM, intensity: 0.35, range: 9, live: main });
  // Lobby beyond the glass.
  const h = 3.6, l0 = main ? A - 0.5 : A, l1 = B + (main ? 2 : 0), back = e - L;
  const wall: HeroSurface = coat('#cbb89e', 0.4, 1);
  shell(k, f, l0, l1, y, h, e, L, wall, lit('marble', '#d6cfc2'), coat('#e6e0d4', 0.8, 1));
  m.use(wall);
  if (main) { m.rect(f, l0, y, a, y + h, e - 0.01); m.rect(f, b, y, l1, y + h, e - 0.01); }
  front(k, f, a, b, y, h, e, c, M.bronze2, 2.2);
  m.use(lamp('#ffe0b8', 1.3, 1));
  for (const s of [c - 2, c + 2]) m.box(f, s - 0.12, y + h - 0.03, back + 0.5, s + 0.12, y + h, e - 0.5, 32);
  m.box(f, c - 2, y + h - 0.03, back + 0.5, c + 2, y + h, back + 0.74, 32);
  for (let z = e - 5; z > back + 1.5; z -= 3) for (const [s, sg] of [[l0, 1], [l1, -1]]) {
    const X = (t: number) => s + sg * t, side = sg > 0 ? 11 : 7;
    const bx = (t: number, h0: number, h1: number, z0: number, z1: number) => m.box(f, Math.min(X(0), X(t)), h0, z0, Math.max(X(0), X(t)), h1, z1, side);
    m.use(lit('granite-polished', '#2a2624')); bx(0.08, y, y + h, z - 1.1, z + 1.1);
    m.use(lit('bronze', '#a88a68')); bx(0.12, y, y + 2.7, z - 0.65, z + 0.65);
    m.use(lamp(WARM, 0.8, 1)); bx(0.14, y + 2.8, y + 3.1, z - 0.65, z + 0.65);
  }
  m.use({ ...coat('#d8b890', 0.4, 1), glow: 0.2, glowColor: '#ffd0a0' }); m.rect(f, c - 2.8, y, c + 2.8, y + h, back + 0.05);
  m.use(coat('#8a6c50', 0.5, 1));
  for (let s = c - 2.7; s < c + 2.7; s += 0.3) if (Math.abs(s - c) > 1.3) m.box(f, s, y, back, s + 0.12, y + h, back + 0.12, 13);
  const ng = main ? 2 : 1;
  for (let i = -ng; i <= ng; i++) {
    const s = c + i * 1.1;
    m.use(lit('steel-brushed', '#c8cacc')); m.box(f, s - 0.1, y, e - 4.6, s + 0.1, y + 1, e - 3.2, 31);
    if (i < ng) { m.use({ mat: 'glass-clear', tint: '#c9d6d8' }); m.rect(f, s + 0.1, y + 0.5, s + 1.0, y + 1.2, e - 3.9); }
  }
  if (main) {
    m.use(lit('marble', '#e4ded2')); m.box(f, l0 + 0.8, y, e - 2.6, l0 + 3.4, y + 1.05, e - 1.9, 31);
    m.use(lit('bronze', '#a88a68')); m.box(f, l0 + 0.75, y + 1.05, e - 2.65, l0 + 3.45, y + 1.1, e - 1.85, ALL);
  }
  const r = new Rng(3), p = xz(f, l1 - 0.8, e - 1.6);
  m.use(lit('granite-polished', '#2a2624')); m.cyl(p[0], p[1], 0.4, y, y + 0.6, 12, 0.45); tree(k, p[0], y + 0.6, p[1], 2.4, r, 1);
  for (const z of [2.5, L / 2, L - 2.5]) m.light({ pos: at(f, c, y + h - 0.7, e - z), color: '#ffe0b8', intensity: 0.5, range: 12 });
}

function unit(k: K, f: HeroFrame, u: Unit, a: number, b: number, d: number, seed: number, main: boolean) {
  const { m, lod, g } = k, y = g + FLOOR, top = g + SOFFIT, c = (a + b) / 2;
  if (u.kind === 'lobby' && u.model && !lod) { entrance(k, f, a, b, d, main); return; }
  const head = u.kind === 'lobby' ? 4.4 : HEAD;
  if (u.kind === 'service') {
    m.use(bronze); m.rect(f, a, y, b, y + head, d);
    if (lod < 2) { m.use({ mat: 'louvre', tint: '#4e4640' }); m.rect(f, a + 1, y + 0.4, b - 1, y + head - 0.3, d + 0.03); }
  } else if (u.model && !lod) {
    shop(k, f, a, b, y, d, u.kind as ShopKind, { h: head, depth: u.depth ?? 7.5, fascia: bronze, frame: M.bronze, accent: u.accent, seed });
  } else farFront(k, f, a, b, y, head, d, ROOM[u.kind], u.kind === 'shop' ? 4500 : u.kind === 'office' ? 4000 : 3000, seed, 0.3);
  if (u.kind !== 'lobby') {
    if (!(u.model && !lod)) { m.use(bronze); if (lod) m.rect(f, a, y + head, b, y + FASCIA, d + 0.05); else ledge(k, f, a, y + head, d - 0.1, b, y + FASCIA, d + 0.15); }
    if (u.name && lod < 2) {
      const w = Math.min(b - a - 1, u.name.length * 0.36);
      m.sign(f, c - w / 2, y + head + 0.15, c + w / 2, y + FASCIA - 0.15, d + 0.18, { text: u.name, color: u.ink ?? '#ffffff', glow: 1.2, weight: 700 });
    }
  }
  const z = y + (u.kind === 'lobby' ? head : FASCIA);
  flutes(k, f, a, b, z, top - z, d + 0.05, seed < 200 || seed === 450);
}

export function ground(k: K) {
  const { m, lod, g } = k, r = new Rng(16), y = g + FLOOR, top = g + SOFFIT;
  const pave: HeroSurface = { mat: 'granite', tint: '#9c968c', wear: 0.05 };
  const R = ring(PODIUM), G = ring(GROUND);
  m.use(pave); m.cap(R, y, false, [G]);
  for (let i = 0; i < 16; i++) { const f = F(PODIUM[i], PODIUM[(i + 1) % 16]); m.rect(f, 0, g - 0.5, f.len, y); }
  FACES.forEach((f, fi) => {
    const d = -INSET[fi], U = UNITS[fi], tot = U.reduce((s, u) => s + u.w, 0);
    const along = (p: Vec2) => { const q = P(...p); return (q[0] - f.o[0]) * f.t[0] + (q[1] - f.o[1]) * f.t[1]; };
    const a0 = along(GROUND[fi * 2]), a1 = along(GROUND[fi * 2 + 1]), sc = (a1 - a0) / tot;
    let s = a0;
    portal(k, f, s, d, -0.6);
    U.forEach((u, i) => {
      const e = s + u.w * sc;
      unit(k, f, u, s + 0.4, e - 0.4, d, fi * 100 + i * 10, fi === 1);
      portal(k, f, e, d, -0.6);
      if (!lod) {
        m.light({ pos: at(f, (s + e) / 2, top - 0.6, d / 2), color: WARM, intensity: 0.2, range: 8 });
        if (u.kind === 'lobby') bollards(k, f, s + 1, e - 1, -0.4, y);
      }
      if (u.kind !== 'lobby' && fi !== 2) planter(k, f, s + 0.8, -1.1, e - 0.8, -0.15, y, r, { mat: 'granite', tint: '#a8a294' }, 0.55);
      s = e;
    });
    if (!lod) {
      m.use(LINE); m.box(f, a0, top - 0.16, -0.7, a1, top - 0.1, -0.62, 35);
      downlights(k, f, a0, a1, top, d + 0.8, -1.2, 3, WARM);
    }
  });
  for (let i = 1; i < 8; i += 2) {
    const f = F(GROUND[i], GROUND[(i + 1) % 8]);
    if (i === 1) {
      unit(k, f, { w: 5, kind: 'shop', model: true, accent: '#1a9a9a', depth: 4.5 }, 0, f.len, 0, 450, false);
      if (lod < 2) {
        m.use({ mat: 'emissive', tint: '#1a9aa0', glow: 0.9, glowColor: '#20c0c8' }); m.box(f, 0.8, y + HEAD + 0.1, 0.15, f.len - 0.8, y + FASCIA - 0.1, 0.25, 61);
        m.sign(f, 1.1, y + HEAD + 0.18, f.len - 1.1, y + FASCIA - 0.18, 0.28, { text: 'watsons', color: '#ffffff', glow: 1.2, weight: 700 });
      }
    } else unit(k, f, { w: 5, kind: 'service' }, 0, f.len, 0, 460, false);
  }
}
