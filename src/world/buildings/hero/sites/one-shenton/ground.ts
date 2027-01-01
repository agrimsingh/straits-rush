import { Rng } from '../../../core/geom';
import type { Hex, Vec2 } from '../../../core/types';
import { at, LOCAL } from '../../api';
import type { HeroFrame, HeroMesh, HeroRoom, HeroSurface } from '../../api';
import { ALL, beam, bollards, coat, downlights, face, farFront, front, greenColumn, ivy, lamp, lit, panels, planter, rectRing, shop, shrub, tree, xz } from './kit';
import type { K, ShopKind } from './kit';
import { box, DEP, F, FLOOR, G, LEN, M, P, PODIUM, ring, SOFFIT, W, WARM } from './plan';
import { logo } from './podium';

const DARK = coat('#34322f', 0.55);
const STONE: HeroSurface = { mat: 'plaster-rough', tint: '#b8b0a2', detail: 0.7 };
const WOOD: HeroSurface = { mat: 'timber', tint: '#8a6446', detail: 0.6, rough: 0.6, scale: 1.5 };
const STONE2: HeroSurface = { ...STONE, tint: '#b0a89a', wear: 0.2 };
const PALE: HeroSurface = { mat: 'timber', tint: '#b09a80', detail: 0.5, rough: 0.65 };
const GREY: HeroSurface = { mat: 'marble', tint: '#8e8e8c', detail: 0.9 };
const LEAF: HeroSurface = { mat: 'foliage', tint: '#34482a', ao: 1.3, rough: 0.9 };
const wood2: HeroSurface = { mat: 'timber', tint: '#6e5038', detail: 0.6 };

interface Unit { a: number; b: number; kind: ShopKind; name?: string; accent?: Hex; model?: boolean; depth?: number }
const ROOM: Record<ShopKind, HeroRoom> = { shop: 'shop', cafe: 'cafe', office: 'office', restaurant: 'restaurant' };
// Each tenant fits out its own frontage.
const FASCIAS: Hex[] = ['#34322f', '#5a4636', '#3c4640', '#6e665a', '#2e3238', '#5c3a30'];
const FRAMES: Hex[] = ['#2c2c2c', '#6a5440', '#8a8a86', '#3a4038'];
const SIGNS: Hex[] = ['#d8d0c0', '#c8b088', '#c4c8c4', '#d0b8a0'];
const LIGHTS: Hex[] = ['#ffc890', '#ffd8b0', '#ffbe80', '#ffe2c0'];

function unit(k: K, f: HeroFrame, u: Unit, d: number, seed: number) {
  const { m, lod, g } = k, y = g + FLOOR, top = g + SOFFIT, food = u.kind === 'cafe' || u.kind === 'restaurant';
  const v = (seed * 7) % 11, SH = [3.3, 3.6, 3.9][v % 3], fascia = coat(FASCIAS[v % 6], 0.6), frame = coat(FRAMES[v % 4], 0.55);
  if (u.model && !lod) shop(k, f, u.a + 0.2, u.b - 0.2, y, d, u.kind, { h: SH, depth: u.depth ?? 6.5, fascia, frame, accent: u.accent, seed, light: food ? LIGHTS[v % 4] : '#f4ecdc', wall: (['#a08a70', '#8c8478', '#b0a898', '#7c6c5c'] as Hex[])[v % 4] });
  else {
    farFront(k, f, u.a + 0.2, u.b - 0.2, y, SH, d, ROOM[u.kind], food ? 2900 + (v % 3) * 200 : 3800, seed, 0.5 + (v % 3) * 0.1);
    m.use(fascia); m.rect(f, u.a, y + SH, u.b, y + SH + 0.8, d + 0.05);
  }
  m.use(DARK); m.rect(f, u.a, y + SH, u.b, top, d);
  m.use(STONE); m.box(f, u.a - 0.2, y, d - 0.3, u.a + 0.2, top, d + 0.25, lod ? 1 : 13); m.box(f, u.b - 0.2, y, d - 0.3, u.b + 0.2, top, d + 0.25, lod ? 1 : 13);
  if (lod === 2) return;
  // Timber louvres above the shopfronts.
  m.use({ mat: 'louvre', tint: '#7e6048', scale: 2, metal: 0.1, rough: 0.7 }); m.rect(f, u.a + 0.2, y + SH + 1.1, u.b - 0.2, top - 0.2, d + 0.08);
  if (!lod && v % 3 === 0) { m.use(frame); m.box(f, u.a + 0.2, y, d, u.b - 0.2, y + 0.5, d + 0.1, 17); }
  if (!lod && v % 4 === 1) { m.use({ mat: 'fabric', tint: u.accent ?? '#6a6050' }); face(m, [at(f, u.a + 0.5, y + SH, d + 0.1), at(f, u.b - 0.5, y + SH, d + 0.1), at(f, u.b - 0.5, y + SH - 0.5, d + 1.3), at(f, u.a + 0.5, y + SH - 0.5, d + 1.3)], [0, 1, 0]); face(m, [at(f, u.a + 0.5, y + SH - 0.02, d + 0.1), at(f, u.b - 0.5, y + SH - 0.02, d + 0.1), at(f, u.b - 0.5, y + SH - 0.52, d + 1.3), at(f, u.a + 0.5, y + SH - 0.52, d + 1.3)], [0, -1, 0]); }
  if (u.name) {
    const w = Math.min(u.b - u.a - 1.6, u.name.length * 0.24), c = v % 3 === 2 ? u.a + 1 + w / 2 : (u.a + u.b) / 2;
    m.sign(f, c - w / 2, y + SH + 0.24, c + w / 2, y + SH + 0.58, d + 0.2, { text: u.name, color: SIGNS[v % 4], glow: 0.55, weight: 500, font: v % 2 ? 'serif' : 'sans' });
  }
}

/** Planted wall on frame f. */
function greenWall(k: K, f: HeroFrame, a: number, h0: number, b: number, h1: number, d: number, r: Rng, indoor = 0) {
  k.m.use(indoor ? { ...LEAF, indoor } : LEAF); k.m.rect(f, a, h0, b, h1, d);
  if (k.lod || indoor) return;
  for (let s = a + 0.6; s < b - 0.4; s += 1.1) for (let y = h0 + 0.5; y < h1 - 0.3; y += 0.9) ivy(k, f, s, y, d + 0.04, 0.7, r, 0.7);
}

const FRONT = -6.5, REAR = -20, L0 = 32, L1 = 41.5;

/** Grand lobby running through from Shenton Way to the arrival court. */
function lobby(k: K, r: Rng) {
  const { m, lod, g } = k, y = g + FLOOR, h = 5.2, top = g + SOFFIT, d0 = FRONT - 1, D = d0 - REAR;
  const f = F([L0, d0], [L1, d0]), back = F([L1, REAR], [L0, REAR]), Wd = L1 - L0, c = Wd / 2;
  m.use(DARK); m.rect(f, 0, y + h, Wd, top);
  m.rect(back, 0, y + h, Wd, top);
  if (lod) { farFront(k, f, 0, Wd, y, h, 0, 'lobby', 2900, 71, 0.8); farFront(k, back, 0, Wd, y, h, 0, 'lobby', 2900, 72, 0.8); return; }
  const wood: HeroSurface = { ...lit('timber', '#7a4a2c'), detail: 0.6 }, frame: HeroSurface = { ...coat('#4a4034', 0.45), metal: 0.4 };
  m.use(wood);
  m.quad(at(f, 0, y, 0), at(f, 0, y, -D), at(f, 0, y + h, -D), at(f, 0, y + h, 0));
  m.quad(at(f, Wd, y, -D), at(f, Wd, y, 0), at(f, Wd, y + h, 0), at(f, Wd, y + h, -D));
  m.use({ ...lit('granite', '#1c1a18'), detail: 0.5, rough: 0.8, ao: 0.5 }); m.cap(rectRing(f, 0, -D, Wd, 0), y + 0.01);
  m.use(coat('#9a8e7e', 0.8, 1)); m.cap(rectRing(f, 0, -D, Wd, 0), y + h, true);
  front(k, f, 0, Wd, y, h, 0, c, frame, 2);
  front(k, back, 0, Wd, y, h, 0, c, frame, 2);
  m.use(DARK); m.box(f, c + 1.3, y + 1.2, 0, c + 1.42, y + 1.4, 0.1, 61);

  // Concierge on the left wall: planting over pale panels behind a dark and pale desk.
  const s = F([L0, d0], [L0, REAR]);
  m.use({ ...lit('limestone', '#bcae94'), detail: 0.4 }); m.rect(s, 2, y, 9.5, y + h, 0.04);
  m.use(coat('#8c8070', 0.7, 1)); for (let u = 3.25; u < 9.4; u += 1.25) m.rect(s, u, y, u + 0.03, y + h, 0.05);
  m.use(coat('#6e6258', 0.7, 1)); for (const u of [4.5, 7]) m.rect(s, u, y + 1.2, u + 0.5, y + 2.6, 0.055);
  for (let u = 2.1; u < 9.3; u += 0.12) {
    const q = (u - 2.1) / 7.2, lo = y + 3.5 - 0.5 * Math.sin(q * 5) - 1.4 * q ** 3 + r.range(-0.12, 0.12), hi = Math.min(y + h - 0.1, y + 4.2 + 0.6 * q + 0.3 * Math.sin(q * 6 + 1) + r.range(-0.1, 0.1));
    m.use({ mat: 'foliage', tint: r.pick<Hex>(['#3e5a24', '#4c6a2c', '#34501f']), indoor: 1 }); m.box(s, u, lo, 0.05, u + 0.16, hi, 0.1 + r.range(0, 0.1), 61);
  }
  m.use({ ...lit('granite', '#1a1a1a'), detail: 0.5, rough: 0.8, ao: 0.5 }); m.box(s, 4.6, y + 0.15, 1.6, 8.6, y + 1.1, 2.4, ALL);
  m.use(coat('#c8bca8', 0.6, 1)); m.box(s, 2.8, y, 1.7, 4.6, y + 0.85, 2.4, 31);
  m.use(lamp(WARM, 0.8, 1)); m.rect(s, 4.7, y + 0.05, 8.5, y + 0.14, 2.3);
  m.sign(s, 2.95, y + 0.55, 4.4, y + 0.72, 2.42, { text: 'CONCIERGE', color: '#fff0d8', glow: 0.6, weight: 500 });
  m.use(lit('steel-dark', '#2a2c30')); m.box(s, 6.4, y + 1.1, 1.8, 7, y + 1.45, 1.84, 31);
  const fl = xz(s, 3.6, 2.05); m.use(coat('#d8d4cc', 0.6, 1)); m.cyl(fl[0], fl[1], 0.1, y + 0.85, y + 1.15, 8);
  m.use(coat('#8a5a78', 0.8, 1)); m.cyl(fl[0], fl[1], 0.1, y + 1.15, y + 1.6, 7, 0.25);

  // Timber columns and a lounge on the right.
  for (const z of [1.6, 10.6]) for (const u of [0.9, Wd - 0.9]) { const p = xz(f, u, -z); m.use(wood); m.cyl(p[0], p[1], 0.45, y, y + h, 14, 0.45, false); }
  m.use({ mat: 'foliage', tint: '#3e5228', indoor: 1 }); m.box(f, Wd - 0.15, y + 1.2, -8.5, Wd, y + 4, -4, 4 | 16 | 32);
  m.use(lit('fabric', '#8a5a3c')); m.box(f, Wd - 1.3, y, -8, Wd - 0.4, y + 0.45, -4.5, 31); m.box(f, Wd - 0.6, y + 0.45, -8, Wd - 0.4, y + 0.85, -4.5, 31);
  const t = xz(f, Wd - 2.3, -6.2); m.use(lit('marble', '#cfc8bc')); m.cyl(t[0], t[1], 0.55, y, y + 0.4, 12);
  m.use(lit('fabric', '#3a3632')); m.cap(rectRing(f, c - 1.5, -2.2, c + 1.5, -0.1), y + 0.03); m.cap(rectRing(f, c - 1.5, -D + 0.1, c + 1.5, -D + 2), y + 0.03);
  m.use(lamp(WARM, 0.9, 1)); m.box(f, Wd - 0.15, y + h - 0.4, -D + 0.3, Wd - 0.05, y + h - 0.3, -0.3, 36);
  downlights(k, f, 1, Wd - 1, y + h, -D + 0.5, -0.5, 2, WARM, false, 1);
  const p = xz(f, Wd - 1, -9.3);
  m.use(coat('#2a2a2a', 0.5, 1)); m.cyl(p[0], p[1], 0.35, y, y + 0.6, 10, 0.4); tree(k, p[0], y + 0.6, p[1], 2.2, r);
  for (const z of [2.5, 6.2, D - 2.5]) m.light({ pos: at(f, c, y + h - 1, -z), color: WARM, intensity: 0.4, range: 10 });
}

/** Table, chairs and parasol. */
function seating(m: HeroMesh, v: number) {
  return m.module(`seat${v}`, (q) => {
    const cloth: Hex = ['#cfc8b8', '#7e9070', '#b8b0a0'][v];
    q.use(DARK); q.cyl(0, 0, 0.04, 0, 2.5, 6, 0.04, false); q.cyl(0, 0, 0.25, 0, 0.08, 8);
    q.use({ mat: 'timber', tint: '#6a4c36' }); q.cyl(0, 0, 0.45, 0.72, 0.76, 10);
    q.use({ mat: 'fabric', tint: cloth }); q.cyl(0, 0, 1.5, 2.2, 2.65, 8, 0.05, false);
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * Math.PI * 2, a1 = ((i + 1) / 8) * Math.PI * 2;
      face(q, [[Math.cos(a0) * 1.5, 2.2, Math.sin(a0) * 1.5], [Math.cos(a1) * 1.5, 2.2, Math.sin(a1) * 1.5], [0, 2.63, 0]], [0, -1, 0]);
    }
    q.use(coat(v === 1 ? '#3e4a3a' : '#5a4636', 0.8));
    for (const o of [-0.8, 0.8]) {
      q.box(LOCAL, o - 0.22, 0.42, -0.22, o + 0.22, 0.47, 0.22, ALL); q.box(LOCAL, o + Math.sign(o) * 0.2 - 0.02, 0.47, -0.22, o + Math.sign(o) * 0.2 + 0.02, 0.9, 0.22, ALL);
      q.box(LOCAL, o - 0.03, 0, -0.03, o + 0.03, 0.42, 0.03, 15);
    }
  });
}

function column(k: K, s: number, d: number, green: boolean) {
  const { m, lod, g } = k, h = SOFFIT - FLOOR;
  if (lod === 2) return;
  if (green) { greenColumn(k, G, s, g + FLOOR, d, h); return; }
  const p = P(s, d);
  m.use(M.steel); m.cyl(p[0], p[1], 0.5, g + FLOOR, g + SOFFIT, lod ? 6 : 16, 0.5, false);
  if (!lod) { m.use(DARK); m.cyl(p[0], p[1], 0.53, g + FLOOR, g + FLOOR + 0.15, 16); }
}

function wall(k: K, f: HeroFrame, a: number, b: number, d: number, surf: HeroSurface = STONE) {
  if (surf === STONE) { panels(k, f, a, k.g + FLOOR, b, k.g + SOFFIT, d, 1.5, 1.0, STONE, STONE2); return; }
  k.m.use(surf); k.m.rect(f, a, k.g + FLOOR, b, k.g + SOFFIT, d);
}

const SHOPS: Unit[] = [
  { a: 7, b: 14, kind: 'cafe', name: 'Silvermalt', accent: '#8a6a48', model: true, depth: 5 },
  { a: 14, b: 19.5, kind: 'shop', name: 'Skinfitness', accent: '#a88a90', model: true, depth: 5 },
  { a: 19.5, b: 25.5, kind: 'restaurant', name: 'Doki Doki', accent: '#7a4438', model: true, depth: 5 },
  { a: 25.5, b: 32, kind: 'cafe', name: 'Hermitage', accent: '#5a6a58', model: true, depth: 5 },
  { a: 57, b: 62, kind: 'cafe', name: 'Jewel Coffee', accent: '#6a4a34', model: true },
  { a: 62, b: 67.5, kind: 'restaurant', name: 'Nyonya Next Door', accent: '#4a7a70', model: true },
  { a: 67.5, b: 72.5, kind: 'restaurant', name: 'Kebabs Factory', accent: '#8e6440', model: true },
  { a: 72.5, b: 78.5, kind: 'restaurant', name: 'Naughty Chef', accent: '#3a3a40', model: true },
  { a: 78.5, b: 84, kind: 'restaurant', name: 'Anglo Indian', accent: '#8a4a2a', model: true },
];

/** Curved black marble wall around the carpark ramp, with a grey stone planter at its foot. */
function rampWall(k: K, r: Rng) {
  const { m, lod, g } = k, y = g + FLOOR, n = lod ? 5 : 10, c = 49.25, hw = 7.75;
  const pt = (i: number): Vec2 => { const a = Math.PI * (i / n); return [c - hw * Math.cos(a), FRONT - 1 + 2.2 * Math.sin(a) ** 0.8]; };
  for (let i = 0; i < n; i++) {
    const f = F(pt(i), pt(i + 1));
    m.use(M.marble); m.rect(f, -0.02, y, f.len + 0.02, g + SOFFIT);
    if (lod === 2 || i === n - 1) continue;
    m.use(GREY); m.box(f, -0.1, y, 0, f.len + 0.1, y + 0.7, 0.9, 17);
    if (!lod) { const p = xz(f, f.len / 2, 0.45); shrub(k, p[0], y + 0.7, p[1], 0.6, r); }
  }
  if (lod < 2) logo(k, F([c - 3, FRONT + 1.2], [c + 3, FRONT + 1.2]), 3, y + 3.2, 1.7, 0.14, 0.8);
}

/** Arrival court on the rear lane. */
function arrival(k: K, r: Rng) {
  const { m, lod, g } = k, y = g + FLOOR, top = g + SOFFIT;
  const f = F([60, REAR], [20, REAR]), S = (s: number) => 60 - s;
  // Green wall over a dark portal.
  greenWall(k, f, S(L1), y + 3.4, S(L0), y + 5.3, 0.3, r);
  m.use(PALE); m.rect(f, S(L1), y + 5.3, S(L0), top, 0.3);
  m.use(DARK); m.box(f, S(L1), y + 3.1, 0, S(L0), y + 3.4, 0.6, 49);
  for (const s of [S(L1), S(L0) - 0.6]) m.box(f, s, y, 0, s + 0.6, y + 3.1, 0.6, 13);
  // Sign wall and timber cladding.
  m.use(M.marble); m.box(f, S(L0), y, 0, S(26), top, 0.5, 13);
  wall(k, f, S(26), S(18), 0, PALE);
  wall(k, f, S(52), S(L1), 0, PALE);
  m.use({ mat: 'granite', tint: '#6e6c68', detail: 0.7, wear: 0.2 }); m.cap(box(25, -DEP, 52, REAR - 0.5), y);
  if (lod === 2) return;
  logo(k, f, S((L0 + L1) / 2), y + 4.1, 0.95, 0.55, 0.8);
  logo(k, f, S(29), y + 2.6, 1.6, 0.62, 0.8);
  if (lod) return;
  m.use(coat('#8e7a64', 0.7));
  for (let s = S(26) + 0.6; s < S(18); s += 1.2) m.rect(f, s, y, s + 0.03, top, 0.02);
  for (let s = S(52) + 0.6; s < S(L1); s += 1.2) m.rect(f, s, y, s + 0.03, top, 0.02);
  wall(k, f, S(24), S(22), 0.03, wood2);
  bollards(k, f, S(44), S(42), 1.2, y, 1);
  m.use(wood2); m.box(f, S(45.5), y, 1.2, S(44.3), y + 1.1, 1.8, 31);
  m.use(DARK); m.box(f, S(45.55), y + 1.1, 1.15, S(44.25), y + 1.15, 1.85, 63);
  planter(k, f, S(51.5), 0.1, S(46.5), 1.1, y, r, { mat: 'granite', tint: '#5a5a58' }, 0.5);
  planter(k, f, S(25.5), 0.1, S(24.3), 1.1, y, r, { mat: 'granite', tint: '#5a5a58' }, 0.5);
}

export function ground(k: K) {
  const { m, lod, g } = k, y = g + FLOOR, top = g + SOFFIT, r = new Rng(31), R = ring(PODIUM);
  m.use(WOOD); m.cap(R, top, true);
  if (lod < 2) {
    m.use({ mat: 'granite', tint: '#8e8c88', detail: 0.6, wear: 0.15 }); m.cap(box(3, -DEP, LEN, 0.5), y - 0.03);
    m.rect(G, 3, g - 0.5, LEN, y - 0.03, 0.5);
  }
  // Shenton Way.
  SHOPS.forEach((u, i) => unit(k, G, u, FRONT, 10 + i * 7));
  lobby(k, r);
  rampWall(k, r);
  if (lod < 2) { m.use(M.marble); m.box(G, L0 - 0.2, y, FRONT - 1, L0 + 0.2, top, FRONT + 0.3, 13); }
  // Boon Tat end.
  const NE = F([7, REAR], [7, FRONT]);
  unit(k, NE, { a: 0, b: 7, kind: 'cafe', accent: '#6a5a48', model: true, depth: 3.8 }, 0, 120);
  // Corner unit: low stone wall under clerestory glazing and timber louvres.
  const lime: HeroSurface = { mat: 'limestone', tint: '#b0a088', detail: 0.6 };
  m.use(lime); m.rect(NE, 7, y, NE.len, y + 2.1);
  farFront(k, NE, 7, NE.len, y + 2.1, 2.1, 0, 'cafe', 3200, 125, 0.6);
  m.use({ mat: 'louvre', tint: '#7a5c44', scale: 2, metal: 0.1, rough: 0.7 }); m.rect(NE, 7, y + 4.2, NE.len, top, lod < 2 ? 0.1 : 0);
  if (!lod) {
    m.use(lime); m.box(NE, 7, y, 0, NE.len, y + 2.1, 0.12, 29); m.box(G, 10.6, y, FRONT, 13.8, y + 2.1, FRONT + 0.14, 29);
    m.use({ mat: 'timber', tint: '#8a6a4a', detail: 0.6 }); for (let s = 12.2; s < 13.8; s += 0.2) m.box(G, s, y + 2.1, FRONT + 0.08, s + 0.08, y + 3.6, FRONT + 0.16, 13);
  }
  // Rear.
  const SE = F([84, REAR], [7, REAR]), S = (s: number) => 84 - s;
  wall(k, SE, S(11), S(7), 0);
  unit(k, SE, { a: S(18), b: S(11), kind: 'shop', name: '7-ELEVEN', accent: '#3a7a50', model: true, depth: 6 }, 0, 131);
  arrival(k, r);
  wall(k, SE, S(60), S(52), 0);
  wall(k, SE, S(84), S(60), 0, PALE);
  // Carpark ramp mouth.
  m.use(M.void); m.rect(SE, S(59.5), y, S(52.5), y + 3.2, 0.05);
  // South-west end: textured stone wall facing the covered terrace.
  const SW = F([84, FRONT], [84, REAR]);
  wall(k, SW, 0, SW.len, 0, { mat: 'plaster-rough', tint: '#c4bcac', detail: 1, scale: 2.5 });
  if (lod === 2) return;
  m.use(coat('#a88c48', 0.7)); m.box(SE, S(59.3), y + 2.5, 0, S(52.7), y + 2.7, 0.3, 49);
  m.sign(SE, S(57.2), y + 3.6, S(54.8), y + 4, 0.1, { text: 'CAR PARK', color: '#d8d8d8', glow: 0.5, weight: 500 });

  // Colonnade.
  for (let s = 9, i = 0; s < LEN; s += 8.6, i++) { column(k, s, -1.3, i < 9); column(k, s, -DEP + 1.3, s < 60 || s > 84); }
  for (const d of [-9.5, -17, -24]) column(k, 3.2, d, d > -20);
  for (const d of [-11, -20]) column(k, 95, d, true);
  for (const d of [-9, -17.5]) column(k, 86.5, d, true);
  planter(k, SW, 0.4, 0.1, SW.len - 0.4, 1.1, y, r, { mat: 'timber', tint: '#9a7448' }, 0.9);
  if (lod) return;
  m.use(lamp(WARM, 0.7)); m.box(SW, 0.3, top - 0.12, 0, SW.len - 0.3, top - 0.04, 0.15, 33);

  // Service doors, vents and bins at the back.
  for (const s of [64, 72, 80]) {
    const f = F([s + 2, REAR], [s, REAR]);
    m.use(coat('#5a5650', 0.6)); m.box(f, 0, y, 0, 1.8, y + 2.3, 0.06, 13);
    m.use({ mat: 'louvre', tint: '#6a6a66' }); m.box(f, 0, y + 3.6, 0, 1.8, y + 4.8, 0.08, 61);
    m.use(lamp('#40c070', 0.8)); m.rect(f, 0.7, y + 2.45, 1.1, y + 2.62, 0.08);
  }
  for (const s of [66, 67.6, 75]) { m.use(coat(s > 70 ? '#3a5a7a' : '#3e5a40', 0.7)); m.box(G, s, y, REAR - 1.4, s + 1.3, y + 1.2, REAR - 0.5, 31); }
  m.use(DARK); beam(m, W(60, REAR - 0.15, y + 5.4), W(84, REAR - 0.15, y + 5.4), 0.12); beam(m, W(70, REAR - 0.15, y), W(70, REAR - 0.15, y + 5.4), 0.1);

  // Downlights under the soffit.
  downlights(k, G, 6, LEN, top, -5, -0.5, 3.2, WARM);
  downlights(k, G, 85, LEN, top, -28, -7, 3.5, WARM);
  downlights(k, G, 8, 84, top, -29, REAR - 1, 4, WARM);
  for (let s = 12; s < LEN; s += 14) m.light({ pos: W(s, -3.5, top - 0.8), color: WARM, intensity: 0.6, range: 11, spill: s > 30 && s < 60 });
  m.light({ pos: W(37, -4, top - 1), color: WARM, intensity: 0.8, range: 12, live: true });
  m.light({ pos: W(4, -14, top - 0.8), color: WARM, intensity: 0.7, range: 12 });
  m.light({ pos: W(91, -16, top - 0.8), color: WARM, intensity: 0.7, range: 14 });
  m.light({ pos: W(37, -25, top - 0.8), color: WARM, intensity: 0.8, range: 14 });
  m.light({ pos: W(15, -25, top - 0.8), color: WARM, intensity: 0.6, range: 12, spill: false });

  // Alfresco seating, menu boards and planters.
  const spots: Vec2[] = [[11, -3.6], [22, -3.8], [28.5, -3.5], [59.5, -3.6], [65, -3.8], [70, -3.5], [75.5, -3.7], [81, -3.6], [89.5, -9], [90, -14], [91.5, -19], [89, -23.5]];
  spots.forEach(([s, d], i) => {
    const a = r.range(-0.5, 0.5), c = Math.cos(a), e = Math.sin(a);
    m.place(seating(m, i % 3), F([s, d], [s + c, d + e]), 0, y, 0);
  });
  // Bins, hose reels and CCTV along the colonnade.
  for (const s of [20, 62.5, 78]) { const p = P(s, -5.6); m.use(M.steel); m.cyl(p[0], p[1], 0.22, y, y + 0.85, 10); m.use(DARK); m.cyl(p[0], p[1], 0.23, y + 0.85, y + 0.92, 10); }
  for (const s of [25.5, 67.5]) { m.use(coat('#8a4038', 0.6)); m.box(G, s - 0.18, y + 0.8, FRONT + 0.25, s + 0.18, y + 1.7, FRONT + 0.4, 61); }
  m.use(coat('#c8c8c4', 0.6)); for (let s = 15; s < 90; s += 21) m.box(G, s, top - 0.25, -1.1, s + 0.15, top, -0.9, 47);
  for (const s of [16, 60.5, 73.5]) {
    m.use(DARK); m.box(G, s, y, -5.4, s + 0.6, y + 1.1, -5.3, 31);
    m.use(lamp('#fff0d8', 0.25)); m.rect(G, s + 0.06, y + 0.4, s + 0.54, y + 1.04, -5.28);
    m.use(DARK); for (let j = 0; j < 5; j++) m.rect(G, s + 0.12, y + 0.5 + j * 0.1, s + 0.3 + r.range(0, 0.18), y + 0.53 + j * 0.1, -5.27);
  }
  for (const s of [13.3, 30.5, 64.9, 82.1]) planter(k, G, s - 2.6, -1.8, s + 2.6, -0.8, y, r, { mat: 'timber', tint: '#7a5a40' }, 0.6);
  planter(k, G, 85, -28.5, 93, -27.3, y, r, { mat: 'timber', tint: '#7a5a40' }, 0.7);
  // Illuminated directory at the corner.
  m.use(DARK); m.box(G, 11, y + 0.5, FRONT + 0.14, 11.8, y + 2.3, FRONT + 0.24, 61);
  m.use(lamp('#f4f0e8', 0.4)); m.rect(G, 11.08, y + 0.6, 11.72, y + 2.2, FRONT + 0.25);
  m.use(DARK); for (let j = 0; j < 8; j++) m.rect(G, 11.14, y + 0.8 + j * 0.16, 11.4 + r.range(0, 0.2), y + 0.85 + j * 0.16, FRONT + 0.26);
}
