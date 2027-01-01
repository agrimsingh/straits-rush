import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import { at } from '../../api';
import type { HeroFrame, HeroRoom, HeroSurface } from '../../api';
import { ALL, beam, bollards, coat, downlights, farFront, front, lamp, ledge, lit, panels, planter, rectRing, shell, shop, tree, xz } from './kit';
import type { K, ShopKind } from './kit';
import { F, FLOOR, L0, M, PODIUM, ring, SOFFIT, WARM } from './plan';

type Kind = ShopKind | 'lobby' | 'bikes' | 'ramp' | 'service';
interface Unit { w: number; kind: Kind; name?: string; ink?: Hex; accent?: Hex; model?: boolean; depth?: number; rec?: number }

// Ground-floor faces: SW, S, SE, NE, NW, W.
const SIDES = PODIUM.map((a, i) => F(a, PODIUM[(i + 1) % 6]));
const UNITS: Unit[][] = [
  [
    { w: 11, kind: 'cafe', name: 'Frizzy', accent: '#b07a48', model: true },
    { w: 15, kind: 'lobby', model: true, rec: 2.6 },
    { w: 11, kind: 'shop', name: 'ALLY', accent: '#3a6a8a', model: true },
  ],
  [{ w: 10, kind: 'office', model: true, depth: 4.5, accent: '#56625c' }],
  [
    { w: 12.5, kind: 'cafe', accent: '#7a4a34', model: true },
    { w: 13, kind: 'lobby', model: true, rec: 2.2 },
    { w: 13.5, kind: 'shop', model: true, depth: 5 },
    { w: 14, kind: 'ramp' },
  ],
  [
    { w: 13, kind: 'service' }, { w: 12, kind: 'ramp' }, { w: 13, kind: 'service' }, { w: 13, kind: 'cafe' },
  ],
  [
    { w: 10, kind: 'cafe', name: 'TOAST BOX', accent: '#8a5a34', model: true, rec: 0.6 },
    { w: 9, kind: 'office', model: true, rec: 0.6, accent: '#4a5a50' },
    { w: 8.5, kind: 'shop', model: true, rec: 0.6, accent: '#7a6a58' },
    { w: 13, kind: 'lobby', model: true, rec: 2.2 },
    { w: 12.5, kind: 'office', name: 'Ultimate Performance', accent: '#2a2c30', model: true },
  ],
  [{ w: 10, kind: 'bikes', name: 'TREK', model: true, depth: 4.5 }],
];
const ROOM: Record<Kind, HeroRoom> = { shop: 'shop', cafe: 'cafe', office: 'office', restaurant: 'restaurant', lobby: 'lobby', bikes: 'shop', ramp: 'dark', service: 'dark' };
const DARK = coat('#2e3033', 0.45);

/** Cream limestone lobby: a reception hall leading past turnstiles into a narrower lift hall. */
function lobby(k: K, f: HeroFrame, a: number, b: number, y: number, h: number, d: number, D: number) {
  const m = k.m, c = (a + b) / 2, back = d - D, hall = d - 6.5, hw = 3.4;
  const cream: HeroSurface = { mat: 'limestone', tint: '#d6c8ae', indoor: 1, wear: 0, detail: 0.3 };
  const cream2: HeroSurface = { ...cream, tint: '#cbbda4' };
  const black = coat('#26282a', 0.45, 1), steel = lit('steel-brushed', '#c8cacc');
  shell(k, f, a, b, y, h, d, D, cream, { ...lit('marble', '#d8d2c6'), detail: 0.4 }, coat('#ece8e0', 0.8, 1));
  front(k, f, a, b, y, h, d, c, { mat: 'steel-brushed', tint: '#c8cacc' }, 2.2);
  // Lift hall walls with recessed dark lift bays.
  for (const sd of [-1, 1]) {
    const o = sd < 0 ? a : b, i = c + sd * hw, lo = Math.min(o, i), hi = Math.max(o, i);
    const inward = sd < 0 ? 8 : 4, X = (p: number, q: number): [number, number] => (sd < 0 ? [i - q, i - p] : [i + p, i + q]);
    m.use(cream); m.rect(f, lo, y, hi, y + h, hall);
    const [p0, p1] = X(0, 0.4);
    m.box(f, p0, y + 3.0, back, p1, y + h, hall, inward | 32);
    const n = 2, seg = (hall - back) / n;
    for (let j = 0; j < n; j++) {
      const z0 = hall - (j + 1) * seg, zc = z0 + seg / 2;
      m.use(cream); m.box(f, p0, y, z0, p1, y + 3.0, zc - 0.8, inward | 3); m.box(f, p0, y, zc + 0.8, p1, y + 3.0, z0 + seg, inward | 3);
      const [q0, q1] = X(0.3, 0.4), [r0, r1] = X(0.26, 0.3);
      m.use(black); m.box(f, q0, y, zc - 0.8, q1, y + 3.0, zc + 0.8, inward);
      m.use({ ...coat('#44474c', 0.35, 1), metal: 0.4 });
      m.box(f, r0, y, zc - 0.62, r1, y + 2.5, zc - 0.02, inward); m.box(f, r0, y, zc + 0.02, r1, y + 2.5, zc + 0.62, inward);
      m.use(lamp('#e8f4ff', 1, 1)); m.box(f, r0, y + 2.65, zc - 0.2, r1, y + 2.78, zc + 0.2, inward);
    }
    // Dark feature panel on the front of each hall wall.
    const fc = (lo + hi) / 2;
    m.use(black); m.box(f, fc - 1.1, y, hall, fc + 1.1, y + 3.2, hall + 0.06, 29);
    m.use(lamp('#ffe2bc', 0.8, 1)); m.rect(f, fc - 1.1, y + 3.2, fc + 1.1, y + 3.28, hall + 0.07);
  }
  m.use(black); m.rect(f, c - hw, y, c + hw, y + h, back + 0.03);
  m.use(cream2); m.box(f, c - 1.8, y, back, c + 1.8, y + 3.2, back + 0.15, 29);
  m.use({ ...coat('#0d6a48', 0.5, 1), glow: 0.3, glowColor: '#30c080' });
  for (let j = 0; j < 3; j++) {
    const s = c - 0.75 + j * 0.52;
    m.quad(at(f, s, y + 1.5, back + 0.18), at(f, s + 0.32, y + 1.5, back + 0.18), at(f, s + 0.5, y + 2.5, back + 0.18), at(f, s + 0.18, y + 2.5, back + 0.18));
  }
  // Dark carpet in the lift hall and an entrance mat.
  m.use(lit('fabric', '#3a3c44')); m.cap(rectRing(f, c - hw, back, c + hw, hall + 0.3), y + 0.02);
  m.use(lit('fabric', '#4a4a4c')); m.cap(rectRing(f, c - 1.8, d - 2.4, c + 1.8, d - 0.1), y + 0.02);
  // Coffered ceiling: dropped perimeter with a cove, dark slots across the middle.
  m.use(coat('#e2ded6', 0.8, 1));
  m.box(f, a, y + h - 0.5, hall, a + 1.2, y + h, d, 40); m.box(f, b - 1.2, y + h - 0.5, hall, b, y + h, d, 36);
  m.box(f, a + 1.2, y + h - 0.5, hall, b - 1.2, y + h, hall + 0.8, 33);
  m.use(lamp('#ffe2bc', 1.0, 1));
  m.box(f, a + 1.2, y + h - 0.12, hall + 0.8, a + 1.3, y + h - 0.02, d - 0.2, 40); m.box(f, b - 1.3, y + h - 0.12, hall + 0.8, b - 1.2, y + h - 0.02, d - 0.2, 36);
  m.box(f, a + 1.3, y + h - 0.12, hall + 0.8, b - 1.3, y + h - 0.02, hall + 0.9, 33);
  for (let z = d - 1.2; z > back + 0.6; z -= 1.8) {
    const w = z > hall ? (b - a) / 2 - 1.8 : hw - 0.6;
    m.use(black); m.box(f, c - w, y + h - 0.02, z - 0.12, c + w, y + h, z + 0.12, 32);
    m.use(lamp('#ffe8cc', 1.6, 1)); for (let s = c - w + 0.5; s < c + w - 0.3; s += 1.3) m.box(f, s - 0.1, y + h - 0.04, z - 0.08, s + 0.1, y + h, z + 0.08, 32);
  }
  // Jointed limestone on the side walls.
  for (let z = d - 1.3; z > hall + 0.3; z -= 1.3) {
    m.use(coat('#a89c86', 0.7, 1));
    m.box(f, a, y, z - 0.015, a + 0.01, y + h - 0.5, z + 0.015, 8); m.box(f, b - 0.01, y, z - 0.015, b, y + h - 0.5, z + 0.015, 4);
  }
  for (let i = -2; i <= 2; i++) {
    const s = c + i * 1.15;
    m.use(steel); m.box(f, s - 0.1, y, hall + 0.4, s + 0.1, y + 1, hall + 1.8, 31);
    m.use(black); m.box(f, s - 0.1, y + 1, hall + 0.4, s + 0.1, y + 1.04, hall + 1.8, 31);
    if (i < 2) { m.use({ mat: 'glass-clear', tint: '#c9d6d8', frost: 0.3 }); m.rect(f, s + 0.1, y + 0.45, s + 1.05, y + 1.2, hall + 1.1); }
  }
  m.use(steel); m.box(f, a, y + 0.95, hall + 1.08, c - 2.4, y + 1.0, hall + 1.12, ALL); m.box(f, c + 2.4, y + 0.95, hall + 1.08, b, y + 1.0, hall + 1.12, ALL);
  // Reception desk with a lit plinth.
  m.use(black); m.box(f, a + 0.7, y, d - 3.9, a + 3.5, y + 1.05, d - 3.2, 31);
  m.use({ ...lit('marble', '#e6e0d4'), detail: 0.4 }); m.box(f, a + 0.65, y + 0.15, d - 3.95, a + 3.55, y + 1.1, d - 3.15, ALL);
  m.use(lamp('#ffd9a8', 0.8, 1)); m.rect(f, a + 0.75, y + 0.04, a + 3.45, y + 0.12, d - 3.18);
  m.use(black); m.box(f, a + 1.8, y + 1.1, d - 3.7, a + 2.4, y + 1.45, d - 3.66, ALL);
  // Lounge seating and a low table.
  for (const z of [d - 4.0, d - 2.0]) {
    m.use(lit('fabric', '#7a6c5c')); m.box(f, b - 1.5, y, z - 0.45, b - 0.6, y + 0.45, z + 0.45, 31); m.box(f, b - 0.8, y, z - 0.45, b - 0.6, y + 0.85, z + 0.45, 31);
  }
  const t = xz(f, b - 2.3, d - 3.0); m.use(black); m.cyl(t[0], t[1], 0.45, y, y + 0.4, 14);
  const r = new Rng(8);
  for (const s of [a + 0.7, b - 0.7]) { const p = xz(f, s, d - 0.9); m.use(coat('#3a3a3c', 0.5, 1)); m.cyl(p[0], p[1], 0.35, y, y + 0.6, 12, 0.4); tree(k, p[0], y + 0.6, p[1], 2.2, r); }
  for (const o of [-3, 3]) m.light({ pos: at(f, c + o, y + h - 0.9, d - 3), color: '#ffe6c8', intensity: 0.6, range: 10 });
  m.light({ pos: at(f, c, y + h - 0.9, (hall + back) / 2), color: '#ffe6c8', intensity: 0.6, range: 9 });
}

function bike(m: K['m'], f: HeroFrame, s: number, y: number, d: number, col: Hex) {
  m.use(coat('#1c1c1e', 0.6, 1));
  for (const o of [-0.52, 0.52]) for (let i = 0; i < 10; i++) {
    const t0 = (i / 10) * Math.PI * 2, t1 = ((i + 1) / 10) * Math.PI * 2;
    beam(m, at(f, s + o + Math.cos(t0) * 0.33, y + 0.35 + Math.sin(t0) * 0.33, d), at(f, s + o + Math.cos(t1) * 0.33, y + 0.35 + Math.sin(t1) * 0.33, d), 0.04);
  }
  m.use(coat(col, 0.35, 1));
  const Q = (u: number, v: number) => at(f, s + u, y + v, d);
  const pts: [number, number, number, number][] = [[-0.52, 0.35, -0.08, 0.32], [-0.08, 0.32, -0.22, 0.85], [-0.22, 0.85, -0.52, 0.35], [-0.22, 0.82, 0.36, 0.85], [-0.08, 0.32, 0.4, 0.72], [0.36, 0.95, 0.52, 0.35]];
  for (const [p, q, u, v] of pts) beam(m, Q(p, q), Q(u, v), 0.045);
  m.use(coat('#1c1c1e', 0.6, 1)); m.box(f, s - 0.36, y + 0.95, d - 0.06, s - 0.1, y + 1.0, d + 0.06, ALL); m.box(f, s + 0.34, y + 0.95, d - 0.25, s + 0.4, y + 1.0, d + 0.25, ALL);
}

function bikes(k: K, f: HeroFrame, a: number, b: number, y: number, h: number, d: number, D: number) {
  const m = k.m, back = d - D;
  shell(k, f, a, b, y, h, d, D, coat('#c8c8c4', 0.6, 1), lit('concrete', '#8a8a88'), coat('#3a3a3c', 0.8, 1));
  front(k, f, a, b, y, h, d, a + 1.6, DARK);
  downlights(k, f, a, b, y + h, back, d, 2, '#f4f6ff', true, 1);
  m.use(coat('#1e1f22', 0.5, 1)); m.rect(f, a, y, b, y + h, back + 0.03);
  const cols: Hex[] = ['#c0282c', '#2a6ab0', '#e0e0dc', '#d88a20'];
  cols.forEach((c, i) => bike(m, f, a + 1.4 + (i % 2) * 3.2 + (i > 1 ? 0.6 : 0), y + (i > 1 ? 2.0 : 0.7), back + 0.3, c));
  m.use(coat('#e0e0dc', 0.5, 1)); m.box(f, b - 3, y, d - 2.2, b - 0.6, y + 0.3, d - 1.2, 31);
  bike(m, f, b - 1.8, y + 0.3, d - 1.7, '#c0282c');
  for (const s of [a + 1.8, b - 1.8]) m.light({ pos: at(f, s, y + h - 0.6, d - 2), color: '#f4f6ff', intensity: 0.6, range: 9 });
}

function unit(k: K, f: HeroFrame, u: Unit, a: number, b: number, seed: number) {
  const { m, lod, g } = k, y = g + FLOOR, top = g + SOFFIT, rec = u.rec ?? 1.4, d = lod ? 0 : -rec, c = (a + b) / 2, H = top - y;
  if (!lod) {
    m.use(M.stoneIn);
    m.box(f, a - 0.1, y, d, a, top, 0, 8); m.box(f, b, y, d, b + 0.1, top, 0, 4);
    m.use(M.stripe); m.box(f, a, g + 1.0, d, a + 0.01, g + 1.15, 0, 8); m.box(f, b - 0.01, g + 1.0, d, b, g + 1.15, 0, 4);
    m.use(M.soffit); m.cap(rectRing(f, a, d, b, 0), top, true);
    downlights(k, f, a, b, top, d + 0.2, -0.2, 2.5, WARM);
    m.light({ pos: at(f, c, top - 0.5, d / 2), color: WARM, intensity: 0.35, range: 8, spill: u.kind === 'lobby' });
  }
  if (u.kind === 'service' || u.kind === 'ramp') {
    m.use(u.kind === 'ramp' ? M.void : { mat: 'louvre', tint: '#5a5652' }); m.rect(f, a, y, b, top, d);
    if (u.kind === 'ramp' && !lod) {
      m.use(coat('#d8a020')); m.box(f, a + 0.5, y + 2.4, d, b - 0.5, y + 2.6, d + 0.1, 49);
      m.use(DARK); m.rect(f, a, y + 2.8, b, top, d + 0.02);
      m.sign(f, c - 1.5, y + 3.2, c + 1.5, y + 3.8, d + 0.06, { text: 'CAR PARK', color: '#ffffff', glow: 0.8, weight: 600 });
    }
    return;
  }
  const named = !!u.name, h = named ? 3.7 : H - 0.3;
  if (u.model && !lod) {
    if (u.kind === 'lobby') lobby(k, f, a, b, y, h, d, 11);
    else if (u.kind === 'bikes') bikes(k, f, a, b, y, h, d, u.depth ?? 5);
    else shop(k, f, a, b, y, d, u.kind, { h, depth: u.depth ?? 7, fascia: DARK, frame: DARK, accent: u.accent, seed });
  } else farFront(k, f, a, b, y, h, d, ROOM[u.kind], u.kind === 'cafe' ? 3000 : u.kind === 'lobby' ? 3400 : 4200, seed, 0.6);
  m.use(DARK); m.rect(f, a, y + h, b, top, d + 0.02);
  if (u.name && lod < 2) {
    const w = Math.min(b - a - 1.2, u.name.length * 0.42);
    m.sign(f, c - w / 2, y + h + 0.3, c + w / 2, y + h + 0.9, d + 0.2, { text: u.name, color: u.ink ?? '#ffffff', glow: 1.2, weight: 700 });
  }
}

function column(k: K, a: HeroFrame, s0: number, s1: number) {
  const { m, lod, g } = k, y0 = g - 0.5, y1 = g + SOFFIT;
  if (lod) { m.use(M.stone); m.rect(a, s0, y0, s1, y1); return; }
  panels(k, a, s0, y0, s1, g + 1.0, 0, 0.75, 0.75, M.stone, M.stone3);
  m.use(M.stripe); m.rect(a, s0, g + 1.0, s1, g + 1.15, -0.015);
  m.use(coat('#6a6460', 0.5)); m.box(a, s0, y0, 0, s1, g + 0.35, 0.03, 29);
  panels(k, a, s0, g + 1.15, s1, y1, 0, 0.75, 0.85, M.stone, M.stone3);
}

/** Suspended aluminium canopy over the Telok Ayer entrance. */
function canopy(k: K, f: HeroFrame, a: number, b: number) {
  const { m, lod, g } = k, y = g + 4.3, R = 3.4;
  if (lod === 2) return;
  m.use(M.canopy);
  ledge(k, f, a, y, -2.2, b, y + 0.6, R, 0.08);
  if (lod) return;
  m.use(M.soffit); m.cap(rectRing(f, a + 0.3, -2, b - 0.3, R - 0.3), y - 0.02, true);
  downlights(k, f, a + 0.5, b - 0.5, y - 0.02, 0.2, R - 0.4, 2.2, WARM);
  m.use({ mat: 'steel-brushed', tint: '#c0c2c4' });
  for (let s = a + 1; s <= b - 0.9; s += (b - a - 2) / 4) beam(m, at(f, s, y + 0.6, R - 0.5), at(f, s, y + 2.4, 0), 0.07);
  m.light({ pos: at(f, (a + b) / 2, y - 0.4, 1.5), color: WARM, intensity: 0.6, range: 10, live: true });
}

/** Covered linkway along the carpark wing. */
function linkway(k: K, f: HeroFrame, a: number, b: number) {
  const { m, lod, g } = k, y = g + 3.3, d0 = 1.2, d1 = 3.8;
  if (lod === 2) return;
  m.use(coat('#8e9498', 0.5)); m.box(f, a, y, d0, b, y + 0.15, d1, 63);
  m.use({ mat: 'steel-brushed', tint: '#b0b4b6' });
  const n = Math.round((b - a) / 5);
  for (let i = 0; i <= n; i++) {
    const p = xz(f, a + 0.3 + (i * (b - a - 0.6)) / n, d1 - 0.4);
    m.cyl(p[0], p[1], 0.08, g - 0.2, y, lod ? 4 : 10, 0.08, false);
  }
  if (lod) return;
  downlights(k, f, a, b, y, d0 + 0.5, d1 - 0.5, 3, '#f0f4ff', true);
  m.use({ mat: 'steel-brushed', tint: '#b0b4b6' });
  beam(m, at(f, a, g + 1.0, d1 - 0.4), at(f, b - 6, g + 1.0, d1 - 0.4), 0.06);
  beam(m, at(f, a, g + 0.55, d1 - 0.4), at(f, b - 6, g + 0.55, d1 - 0.4), 0.04);
}

export function ground(k: K) {
  const { m, lod, g } = k, r = new Rng(1999);
  m.use({ mat: 'granite', tint: '#a8a298', wear: 0.05, detail: 0.5 });
  if (!lod) {
    m.cap(ring(PODIUM), g + FLOOR - 0.04);
    for (const f of SIDES) m.rect(f, 0, g - 0.5, f.len, g + FLOOR - 0.04);
  }
  SIDES.forEach((f, fi) => {
    panels(k, f, 0, g + SOFFIT, f.len, g + L0, 0, 1.3, 0.9, M.stone, M.stone3);
    const U = UNITS[fi], tot = U.reduce((s, u) => s + u.w, 0), pw = 1.5;
    let s = 0;
    column(k, f, 0, pw);
    U.forEach((u, i) => {
      const e = s + (u.w / tot) * f.len, a = s + (i ? pw / 2 : pw), b = e - (i < U.length - 1 ? pw / 2 : pw);
      unit(k, f, u, a, b, fi * 100 + i * 10 + 1);
      column(k, f, b, i < U.length - 1 ? e + pw / 2 : f.len);
      if (u.kind === 'lobby') {
        if (fi === 4) canopy(k, f, a - 0.5, b + 0.5);
        if (fi === 2 && !lod) m.light({ pos: at(f, (a + b) / 2, g + 4, 0.5), color: WARM, intensity: 0.5, range: 10 });
        if (fi === 0 && !lod) { bollards(k, f, a + 1, b - 1, -0.5, g + FLOOR); m.light({ pos: at(f, (a + b) / 2, g + 4, 0.5), color: WARM, intensity: 0.6, range: 12, live: true }); }
      } else if (fi === 0 || (fi === 2 && i === 0)) planter(k, f, a + 0.3, 1.2, b - 3.5, 2.4, g + FLOOR, r, { mat: 'granite', tint: '#a8a298', detail: 0.4 }, 0.45);
      s = e;
    });
    if ((fi === 1 || fi === 5) && lod < 2) {
      const c = f.len / 2;
      m.sign(f, c - 2.6, g + SOFFIT + 0.5, c + 2.6, g + SOFFIT + 1.3, 0.06, { text: 'Manulife Tower', color: '#2a2624', glow: 0.15, weight: 700 });
      if (!lod) m.light({ pos: at(f, c, g + SOFFIT + 0.2, 1.6), color: WARM, intensity: 0.3, range: 6, spill: false });
    }
  });
  linkway(k, SIDES[4], 1, 26);
}
