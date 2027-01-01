// The Shenton Way frontage of Downtown Gallery, laid out from measurements of street photographs:
// an unbroken silver curtain wall, the sign bay, a dark atrium over the drop-off, braced bays under
// Tower 2 and the tall ribbed wing beyond it.
import { frameOn } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { tenancy } from './depth';
import type { Tenant } from './depth';
import { art, BAY, PIER, SPITCH, tune, WBAY, WPIER } from './glaze';
import { across, at, block, bulb, DEEP, F, flat, GOLD, GRID, hash, M, OUT, post, shrub, side, slabY, tube } from './kit';
import type { K } from './kit';
import { glyph, glyphWidth, word } from './letters';
import { LAY } from './regions';

const coat = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough: 0.45, metal: 0.1, detail: 0.15, wear: 0.08, ...o });
const lift = (glow: number, glowColor: Hex = '#e4e8f0') => ({ glow, glowColor });
export const V = {
  pier: coat('#6e727a', lift(0.05)),
  pierSide: coat('#60646c', lift(0.04)),
  groove: coat('#2a2c30', { rough: 0.6 }),
  bar: coat('#3e4248', { rough: 0.4, metal: 0.2, photo: 'fine' }),
  transom: coat('#3c4046', { rough: 0.4, metal: 0.2 }),
  cove: { mat: 'emissive', tint: '#8a8c90', glow: 0.7, glowColor: '#ffdcb0' } as HeroSurface,
  line: { mat: 'emissive', tint: '#6e7278', glow: 0.45, glowColor: '#ffe0b8' } as HeroSurface,
  edge: coat('#4a4e54'),
  soffit: coat('#5e6064', { rough: 0.7, metal: 0, ...lift(0.15, '#ffdcb0') }),
  wood: { mat: 'timber', tint: '#8a725a', rough: 0.6, wear: 0.15, glow: 0.15, glowColor: '#ffd0a0' } as HeroSurface,
  pave: { mat: 'granite', tint: '#6e7072', rough: 0.6, wear: 0.3 } as HeroSurface,
  stone: { mat: 'granite', tint: '#4e5054', rough: 0.55, wear: 0.3 } as HeroSurface,
  dark: coat('#26282c', { rough: 0.8, metal: 0 }),
  ribs: art('ribs', { rough: 0.45, metal: 0.1, ...lift(0.05) }),
  panels: art('panels', { rough: 0.5, ...lift(0.03) }),
  gold: coat('#e8bc14', { metal: 0, rough: 0.4, detail: 0, indoor: tune('goldIn', 0.4), ...lift(0.5, '#ffd040') }),
  goldSide: coat('#b08a18', { metal: 0, rough: 0.4, detail: 0, indoor: 0.3, ...lift(0.2, '#ffc030') }),
  cream: coat('#e0d8c8', { metal: 0, indoor: 0.3, ...lift(0.7, '#fff0d8') }),
  creamSide: coat('#8a8478', { metal: 0 }),
  silver: coat('#84888e', { metal: 0.1, indoor: 0.1, ...lift(0.3) }),
  silverSide: coat('#55595f', { metal: 0.1 }),
  yellow: coat('#dcb020', { metal: 0, rough: 0.4, detail: 0, indoor: 0.3, ...lift(0.15, '#ffc840') }),
};

const REC = LAY.rec, RECT = LAY.recT, TOP_S = LAY.south[4], TOP_T = LAY.tower[5];
/** Where the atrium glass steps up to the underside of Tower 2. */
const STEP = 134.6;

interface Sheet { s0: number; s1: number; h0: number; h1: number; d: number; w: HeroWindow }
/** Part of one continuous glazed opening. */
function cut(k: K, f: HeroFrame, o: Sheet, a: number, y0: number, b: number, y1: number, w: Partial<HeroWindow> = {}) {
  const W = o.s1 - o.s0, H = o.h1 - o.h0;
  k.m.pane(f, a, k.g + y0, b, k.g + y1, o.d, { ...o.w, ...w, crop: [(a - o.s0) / W, (y0 - o.h0) / H, (b - o.s0) / W, (y1 - o.h0) / H] });
}
const win = (photo: string, o: Partial<HeroWindow> = {}): HeroWindow => ({ room: 'office-open', tint: '#6a737c', lit: 0.5, kelvin: 4000, reflect: 0.6, depth: 6, seed: 7, photo, ...o });
const lit = (i: number, j: number, share: number, level = 0.6) => (hash(i, j, 91) < share ? +(level * (0.7 + 0.5 * hash(i, j, 92))).toFixed(1) : 0.1);

/** Mullions and transoms standing off the glass. */
function grid(k: K, f: HeroFrame, a: number, b: number, rows: number[], n: number, d = 0, proud = 0.07, back = 0) {
  const { m, lod, g } = k, y0 = g + rows[0], y1 = g + rows[rows.length - 1];
  if (lod === 2) return;
  if (lod === 0) {
    m.use(V.bar);
    for (let i = 1; i < n; i++) { const s = a + ((b - a) * i) / n; m.box(f, s - 0.028, y0, d - back, s + 0.028, y1, d + proud, OUT); }
  }
  m.use(V.transom);
  for (let i = 1; i < rows.length - 1; i++) {
    const y = g + rows[i];
    if (lod === 0) m.box(f, a, y - 0.05, d - back, b, y + 0.05, d + 0.08, 1 | 16 | 32); else m.rect(f, a, y - 0.08, b, y + 0.08, d + 0.05);
  }
}

/** Paired grey pier with a recessed centre, standing free of the shopfronts below the overhang. */
function pier(k: K, f: HeroFrame, c: number, top: number, w: number, back = -0.6, front = 0.3) {
  const { m, lod, g } = k, y1 = g + top, ys = g + LAY.soffit, low = Math.max(back, -0.35);
  m.use(V.pier);
  if (lod > 0) { m.box(f, c - w / 2, g, back, c + w / 2, y1, front, lod === 1 ? OUT | 16 : 1); return; }
  m.use(V.groove); m.rect(f, c - 0.1, g, c + 0.1, y1, front - 0.14);
  m.use(V.line); m.rect(f, c - 0.03, g + 0.5, c + 0.03, y1 - 0.3, front - 0.12);
  for (const [a, b] of [[c - w / 2, c - 0.08], [c + 0.08, c + w / 2]]) {
    m.use(V.pierSide); m.box(f, a, ys, back, b, y1, front, 4 | 8 | 16); m.box(f, a, g, low, b, ys, front, 2 | 4 | 8);
    for (let y = g; y < y1 - 0.05; y += 3.6) {
      m.use(V.pier); m.rect(f, a, y + 0.02, b, Math.min(y1, y + 3.6), front);
      m.use(V.groove); m.rect(f, a, y, b, y + 0.02, front);
    }
  }
}

/** Covered walkway under the overhang. */
function walk(k: K, f: HeroFrame, a: number, b: number, rec: number, wood = false) {
  const { m, lod, g } = k, y0 = g + LAY.walk, y1 = g + LAY.soffit;
  m.use(wood ? V.wood : V.soffit); flat(m, f, a, b, -rec, 0, y1, true);
  m.use(V.pave); flat(m, f, a, b, -rec, 0.3, y0);
  m.use(V.stone); m.rect(f, a, g - 0.5, b, y0, 0.3);
  m.use(V.edge); m.box(f, a, y1 - 0.1, 0, b, y1 + 0.15, lod ? 0.05 : 0.14, lod ? 1 : 1 | 16 | 32);
  if (lod < 2) { m.use(V.cove); flat(m, f, a + 0.3, b - 0.3, -0.5, -0.38, y1 - 0.03, true); }
  if (lod === 0) { m.use(M.joint); for (let s = a + 3; s < b - 1; s += 3) flat(m, f, s - 0.03, s + 0.03, -rec, -0.6, y1 - 0.02, true); }
  if (lod === 0) { m.use(bulb('#ffe2c0', 0.8)); for (let s = a + 1.5; s < b - 1; s += 3) flat(m, f, s - 0.1, s + 0.1, -rec / 2 - 0.1, -rec / 2 + 0.1, y1 - 0.03, true); }
}

function coping(k: K, f: HeroFrame, a: number, b: number, top: number, back = -0.4) {
  const { m, lod, g } = k;
  m.use(V.edge); m.box(f, a, g + top - 0.1, back, b, g + top + 0.25, lod ? 0.05 : 0.15, lod === 2 ? 1 : 1 | 2 | 16 | 32);
}

function spill(k: K, f: HeroFrame, s: number, d = -0.3, live = false) {
  if (k.lod === 0) k.m.light({ pos: at(f, s, k.g + 4, d), color: '#ffe0c0', intensity: live ? 1.0 : 1.2, range: 14, ...(live ? { live: true } : {}) });
}

const SIGN_ROWS: [string, number, number][] = [['D', 0.1, 5], ['O', 0.02, 4], ['WN', 0, 3], ['T', 2.25, 2.45], ['O', 2.3, 1.45], ['WN', 2.25, 0.45]];
/** Stacked yellow DOWNTOWN with Gallery beside its foot. (s, y) is the bottom left. */
export function gallerySign(k: K, f: HeroFrame, s: number, y: number, L = 1.35) {
  const { m, lod } = k, d = 0.6, dp = 0.3, sd = lod === 0 ? V.goldSide : undefined;
  const rows = SIGN_ROWS;
  for (const [t, x, r] of rows) {
    let q = s + x * L;
    for (const c of t) { glyph(m, f, 'g' + c, q, y + r * L * 0.98, L, d, dp, V.gold, sd, 1.1); q += glyphWidth('g' + c, L, 1.1) + 0.02; }
  }
  const gs = s + 4.95 * L;
  glyph(m, f, 'Gallery', gs, y + 0.5 * L, L * 0.95, d - 0.1, 0.25, V.cream, lod === 0 ? V.creamSide : undefined);
  if (lod === 0) {
    m.use(V.groove);
    for (const [, x, r] of rows) m.box(f, s + x * L + 0.3, y + r * L + 0.4, 0, s + x * L + 0.4, y + r * L + 0.5, d - dp, 60);
  }
}

/** The OUE DOWNTOWN letters over the drop-off. */
function nameSign(k: K, f: HeroFrame, s: number, y: number) {
  const { m, lod } = k, h = 2.4, d = 0.7, dp = 0.35, w1 = 9.0, w2 = 19.0;
  word(m, f, ['oO', 'oU', 'oE'], s, y, w1, h, d, dp, V.cream, lod === 0 ? V.creamSide : undefined, 0.08);
  word(m, f, [...'DOWNTOWN'].map((c) => 'h' + c), s + w1 + 0.4, y, w2, h, d, dp, V.silver, lod === 0 ? V.silverSide : undefined, 0.03);
  if (lod === 0) { m.use(V.groove); for (const o of [0.5, 1.7]) m.box(f, s + 0.3, y + o, d - dp - 0.1, s + w1 + w2, y + o + 0.1, d - dp, 1 | 16 | 32); }
}

function cyclist(m: HeroMesh) {
  return m.module('cyclist', (q) => {
    q.use(V.yellow);
    const P = (x: number, y: number): Vec3 => [x, y, 0];
    const line = (pts: Vec2[]) => { for (let i = 0; i + 1 < pts.length; i++) tube(q, P(...pts[i]), P(...pts[i + 1]), 0.06, 6); };
    for (const x of [-0.6, 0.6]) {
      const arc: Vec3[] = [];
      for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI; arc.push([x + Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0.04]); }
      q.poly(arc); q.poly(arc.map(([a, b]) => [a, b, -0.04] as Vec3).reverse());
    }
    line([[-0.6, 0.3], [-0.1, 0.35], [0.4, 0.95], [-0.35, 0.9], [-0.6, 0.3]]);
    line([[0.6, 0.3], [0.4, 0.95], [0.5, 1.1]]);
    line([[-0.1, 0.35], [0.2, 0.7], [-0.35, 1.0], [0.15, 1.45], [0.5, 1.1]]);
    const head: Vec2[] = [];
    for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI * 2; head.push([0.35 + Math.cos(a) * 0.16, 1.65 + Math.sin(a) * 0.16]); }
    line(head);
  });
}
function cyclists(k: K, s0: number, n: number, d: number) {
  if (k.lod > 0) return;
  const { m, g } = k, f = GRID, gap = 1.9;
  m.use(V.stone); m.box(f, s0 - 0.9, g - 0.3, d - 0.3, s0 + (n - 1) * gap + 0.9, g + 0.35, d + 0.3, 31);
  for (let i = 0; i < n; i++) {
    const c = at(f, s0 + i * gap, 0, d), a = 0.35;
    const t: Vec2 = [f.t[0] * Math.cos(a) + f.n[0] * Math.sin(a), f.t[1] * Math.cos(a) + f.n[1] * Math.sin(a)];
    m.place(cyclist(m), frameOn([c[0], c[2]], [c[0] + t[0], c[2] + t[1]]), 0, g + 0.35, 0, { scale: [0.72, 0.72, 0.72] });
  }
}

/** Dark porte-cochère under the atrium. */
function dropOff(k: K, a: number, b: number) {
  const { m, lod, g } = k, f = GRID, y1 = g + LAY.soffit, D = 16, c = (a + b) / 2;
  m.use({ mat: 'concrete', tint: '#55575a', wear: 0.4 }); flat(m, f, a, b, -D, 0.3, g + 0.05);
  m.use(V.dark); flat(m, f, a, b, -D, 0, y1, true);
  m.use(V.stone); side(m, f, a, g, y1, -D, -REC, 1); side(m, f, b, g, y1, -D, -1.9, -1);
  // The far wall faces traffic coming up Shenton Way.
  m.pane(across(f, b - 0.05, -D, -1), 0.5, g + 0.05, D - 2.4, y1, 0, win('recess', { room: 'lobby', tint: '#4a4e52', lit: 0.6, kelvin: 3400, seed: 8 }));
  m.use(art('lobby', { rough: 0.6, indoor: 0.6, glow: 0.5, glowColor: '#ffe8cc' })); m.rect(f, a, g, (a + b) / 2, y1, -D); m.rect(f, (a + b) / 2, g, b, y1, -D);
  m.use(V.edge); m.box(f, a, y1 - 0.1, 0, b, y1 + 0.15, lod ? 0.05 : 0.14, lod ? 1 : 1 | 16 | 32);
  if (lod === 2) return;
  m.use(V.stone); for (const s of [a + 6, c + 1, b - 6]) post(m, f, s, -6, 0.9, 0.9, g, y1, 0);
  if (lod > 0) return;
  m.use(V.pave); m.box(f, a, g, -D, b, g + 0.2, -D + 2.5, 1 | 16);
  m.use(V.stone); for (const s of [a + 6, c + 1, b - 6]) post(m, f, s, -11, 0.9, 0.9, g, y1, 0);
  m.use(bulb('#ffe0b8', 0.9)); for (let q = -2.5; q > -D + 1; q -= 4) for (let s = a + 2; s < b - 1; s += 4) flat(m, f, s - 0.3, s + 0.3, q - 0.08, q + 0.08, y1 - 0.03, true);
  m.use(M.steel); for (let s = a + 1.5; s < b - 1; s += 2.5) post(m, f, s, -D + 2.2, 0.16, 0.16, g + 0.2, g + 1.0, 0, true);
  // Directory totem facing oncoming traffic.
  const t = across(f, b - 1.5, -3.2, -1);
  m.use(V.groove); m.box(t, 0, g, -0.3, 1.2, g + 3, 0, 63);
  m.use(art('totem', { glow: 0.6, glowColor: '#ffffff' })); m.rect(t, 0.02, g + 0.02, 1.18, g + 2.98, 0.02);
  m.light({ pos: at(f, c, y1 - 0.7, -9), color: '#ffe0b8', intensity: 0.9, range: 12, spill: false });
  spill(k, f, c, -1, true);
}

/** Low freestanding name in the planting beside the drive. */
function lowSign(k: K, s: number, d: number) {
  const { m, lod, g } = k, f = GRID, h = 0.85, w1 = 3.1, w2 = 7.4, w = w1 + 0.3 + w2, sd = lod === 0 ? V.silverSide : undefined;
  m.use(V.stone); m.box(f, s - 0.4, g - 0.3, d - 0.8, s + w + 0.4, g + 0.75, d + 0.3, 31);
  word(m, f, ['oO', 'oU', 'oE'], s, g + 0.8, w1, h, d + 0.1, 0.25, V.cream, sd, 0.08);
  word(m, f, [...'DOWNTOWN'].map((c) => 'h' + c), s + w1 + 0.3, g + 0.8, w2, h, d + 0.1, 0.25, V.cream, sd, 0.03);
  if (lod === 0) for (let x = s; x < s + w; x += 1.0) shrub(m, at(f, x, g + 0.7, d - 0.5), 0.6, 8, 900 + Math.round(x));
}

/** Glazed end wall in the same language as the frontage. */
export function endWall(k: K, f: HeroFrame, a: number, b: number, seed: number) {
  const { m, lod, g } = k, rows = LAY.south, n = Math.round((b - a) / 1.5);
  walk(k, f, a, b, REC);
  m.pane(f, a, g + LAY.walk, b, g + LAY.soffit, -REC, win('groundN', { room: 'shop', lit: 0.6, kelvin: 3400, seed }));
  const o: Sheet = { s0: a, s1: b, h0: rows[0], h1: rows[4], d: 0, w: win('south', { seed }) };
  if (lod === 2) cut(k, f, o, a, rows[0], b, rows[4]);
  else for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) cut(k, f, o, a + ((b - a) * j) / 3, rows[i], a + ((b - a) * (j + 1)) / 3, rows[i + 1], { lit: i ? lit(seed + j, i, 0.6) : 0.05 });
  grid(k, f, a, b, rows, n);
  coping(k, f, a, b, TOP_S);
}

const TENANTS: Tenant[] = [
  { r: 'resto', name: 'VENUE', board: '#2c2a28', serif: true },
  { r: 'bistro', name: 'Annalakshmi', board: '#3a302a', sign: '#f0dcc0', serif: true, ads: [0] },
  { r: 'shop', name: 'Le Petit Society', sign: '#f0e8e0', board: '#4a4044', serif: true, ads: [3, 2], lit: 0.8 },
  { r: 'dining', name: 'Katsu By Kyu', board: '#2a2624', sign: '#ecd8b0' },
  { r: 'home', name: 'Crane Living', board: '#3a4038', lit: 0.8 },
  { r: 'mall', name: 'Downtown Gallery', board: '#26282c', sign: GOLD, lit: 0.8 },
  { r: 'lobby', name: 'Dao by Dorsett', board: '#3a322c', sign: '#eadec8', serif: true, lit: 0.8 },
  { r: 'cafe', name: '3 Mins Coffee', board: '#7a2c2c', terrace: true, ads: [1] },
  { r: 'open', lit: 0.5, open: true },
];
export function southFront(k: K) {
  const { m, lod, g } = k, f = GRID, rows = LAY.south, { p1, p2 } = LAY;

  // Ground floor.
  walk(k, f, REC, p2, REC);
  m.use(V.edge); m.box(f, 0, g + LAY.soffit - 0.1, 0, REC, g + LAY.soffit + 0.15, lod ? 0.05 : 0.14, lod ? 1 : 1 | 16 | 32);
  const gs: Sheet = { s0: 0, s1: p2, h0: LAY.walk, h1: LAY.soffit, d: -REC, w: win('groundS', { room: 'shop', kelvin: 3600, lit: 0.6, seed: 11 }) };
  const cuts = [REC, 12, 24, 36, 48, 60, 72, 84, 96, p2];
  if (lod === 2) cut(k, f, gs, REC, gs.h0, p2, gs.h1);
  else if (lod === 1) for (let i = 0; i + 1 < cuts.length; i++) cut(k, f, gs, cuts[i], gs.h0, cuts[i + 1], gs.h1, { lit: i === 8 ? 0.3 : 0.7 });
  else {
    TENANTS.forEach((t, i) => tenancy(m, f, cuts[i], cuts[i + 1], g + LAY.walk, g + LAY.soffit, REC, t, 10 + i));
  }
  spill(k, f, 66, -0.3, true); spill(k, f, 18); spill(k, f, 42);

  // Unbroken curtain wall.
  const n = Math.round(p1 / SPITCH);
  const o: Sheet = { s0: 0, s1: p1, h0: rows[0], h1: rows[4], d: 0, w: win('south', { kelvin: 4200 }) };
  if (lod === 2) cut(k, f, o, 0, rows[0], p1, rows[4], { lit: 0.3 });
  else {
    const per = lod ? 16 : 8;
    for (let r = 0; r < 4; r++) {
      for (let i = 0, j = 0; i < n; i += per, j++) cut(k, f, o, i * SPITCH, rows[r], Math.min(n, i + per) * SPITCH, rows[r + 1], r === 1 ? { lit: lit(j, r, 0.55, 0.7) + 0.1, kelvin: 4000, room: 'shop' } : { lit: r ? lit(j, r, 0.3, 0.5) : 0.4, kelvin: 4000 });
    }
  }
  grid(k, f, 0, p1, rows, n, 0, 0.07);
  if (lod === 0) {
    m.use(V.bar);
    for (let r = 1; r < 4; r++) for (const y of [rows[r + 1] - 0.8]) m.box(f, 0, g + y - 0.025, 0, p1, g + y + 0.025, 0.04, 1 | 16 | 32);
  }

  // Sign bay.
  const sb: Sheet = { s0: p1, s1: p2, h0: rows[0], h1: rows[4], d: 0, w: win('south', { lit: 0.12, kelvin: 3800 }) };
  cut(k, f, sb, p1, rows[0], p2, rows[1], { lit: 0.6 }); cut(k, f, sb, p1, rows[1], p2, rows[4]);
  grid(k, f, p1, p2, rows, 10);
  gallerySign(k, f, p1 + 1.6, g + rows[1] - 0.2);
  pier(k, f, p1, TOP_S + 0.3, 1.4, -0.6, 0.45); pier(k, f, p2, TOP_S + 0.3, 1.4, -0.6, 0.45);
  coping(k, f, 0, STEP, TOP_S);
  m.use(V.edge); m.box(f, -0.1, g + rows[0], -0.1, 0.1, g + TOP_S, 0.12, lod === 2 ? 1 : 1 | 4);

  // Atrium over the drop-off.
  const tr = LAY.tower;
  const at_: Sheet = { s0: p2, s1: LAY.t0, h0: tr[0], h1: tr[5], d: 0, w: win('atrium', { lit: 0.4, kelvin: 3800 }) };
  cut(k, f, at_, p2, tr[0], LAY.t0, tr[1], { lit: 0.9, kelvin: 3200 });
  cut(k, f, at_, p2, tr[1], STEP, TOP_S); cut(k, f, at_, STEP, tr[1], LAY.t0, TOP_T);
  const na = Math.round((LAY.t0 - p2) / 1.5), pa = (LAY.t0 - p2) / na;
  if (lod === 0) { m.use(V.bar); for (let i = 1; i < na; i++) { const s = p2 + i * pa; m.box(f, s - 0.035, g + tr[0], 0, s + 0.035, g + (s < STEP ? TOP_S : TOP_T), 0.07, OUT); } }
  if (lod < 2) { m.use(V.transom); for (let i = 1; i < 5; i++) { const y = g + tr[i]; m.box(f, i === 4 ? STEP : p2, y - 0.06, 0, LAY.t0, y + 0.06, 0.08, lod ? 1 : 1 | 16 | 32); } }
  // Return where the glass steps up beside Tower 2.
  m.pane(F(STEP, -DEEP + 1, STEP, 0), 0, g + TOP_S - 0.4, DEEP - 1, g + TOP_T, 0, win('atrium', { room: 'office', tint: '#4a525a', lit: 0.2, kelvin: 4000, seed: 5 }));
  coping(k, f, STEP, LAY.t1, TOP_T, -1.2);
  m.use(V.edge); slabY(m, STEP, LAY.t1, -DEEP + 1, -1.2, g + TOP_T);
  m.use(M.paving); slabY(m, 133, STEP, -DEEP, -0.3, g + 18.8);
  m.use(M.clad); m.rect(F(STEP, -DEEP, 133, -DEEP), 0, g - 0.3, STEP - 133, g + 19.5, 0);
  dropOff(k, p2, STEP);
  nameSign(k, f, p2 + 3, g + tr[1] + 0.2);
  // Shallow dark recess carrying on to the first bay.
  walk(k, f, STEP, LAY.t0, 1.9);
  m.pane(f, STEP, g + LAY.walk, LAY.t0, g + LAY.soffit, -1.9, win('recess', { room: 'lobby', tint: '#4a4e52', lit: 0.6, kelvin: 3400, seed: 9 }));
  if (lod < 2) {
    lowSign(k, STEP + 2.0, 0.5);
    // Small gallery mark on the dark wall behind.
    const L = 0.24, x = STEP + 10.5, y = g + 2.5;
    for (const [t, u, r] of SIGN_ROWS) {
      let q = x + u * L;
      for (const c of t) { glyph(m, f, 'g' + c, q, y + r * L, L, -1.8, 0, V.gold, undefined, 1.1); q += glyphWidth('g' + c, L, 1.1); }
    }
    glyph(m, f, 'Gallery', x + 4.95 * L, y + 0.5 * L, L, -1.8, 0, V.cream);
  }
}

/** Shopfront under the north frontage: the pictured room sits a little behind modelled frames. */
function frontage(k: K, f: HeroFrame, o: Sheet, a: number, b: number, w: Partial<HeroWindow>) {
  const { m, lod, g } = k;
  if (lod > 0) { cut(k, f, o, a, o.h0, b, o.h1, w); return; }
  const d = o.d, e = d - 0.4, y0 = g + o.h0, y1 = g + o.h1, top = y1 - 0.6;
  cut(k, f, { ...o, d: e }, a, o.h0, b, o.h1 - 0.6, w);
  cut(k, f, o, a, o.h1 - 0.6, b, o.h1, w);
  m.use(V.dark); side(m, f, a, y0, top, e, d, 1); side(m, f, b, y0, top, e, d, -1); flat(m, f, a, b, e, d, top, true);
  m.use(V.pave); flat(m, f, a, b, e, d, y0);
  m.use(M.black);
  const n = Math.max(2, Math.round((b - a) / 2.2));
  for (let i = 1; i < n; i++) { const s = a + ((b - a) * i) / n; m.box(f, s - 0.035, y0, d - 0.06, s + 0.035, top, d + 0.04, OUT); }
  m.box(f, a, y0 + 3.0, d - 0.06, b, y0 + 3.07, d + 0.04, 1 | 16 | 32);
  m.box(f, a, y0, d - 0.06, b, y0 + 0.1, d + 0.04, 1 | 16);
  m.box(f, a, top - 0.06, d - 0.06, b, top + 0.02, d + 0.06, 1 | 32);
}

export function northFront(k: K) {
  const { m, lod, g } = k, f = GRID, tr = LAY.tower, wr = LAY.wing, { t0, t1, end } = LAY;
  const gn: Sheet = { s0: t0, s1: end, h0: LAY.walk, h1: LAY.soffit, d: -RECT, w: win('groundN', { room: 'restaurant', kelvin: 3400, lit: 0.8, seed: 13 }) };
  walk(k, f, t0, t1, RECT); walk(k, f, t1, end - RECT, RECT, true);
  m.use(V.edge); m.box(f, end - RECT, g + LAY.soffit - 0.1, 0, end, g + LAY.soffit + 0.15, lod ? 0.05 : 0.14, lod ? 1 : 1 | 16 | 32);

  // Braced bays under Tower 2.
  for (let i = 0; i < LAY.nb; i++) {
    const c = t0 + i * BAY, a = c + PIER / 2, b = c + BAY - PIER / 2;
    frontage(k, f, gn, c, c + BAY, { lit: i === 0 ? 0.7 : 0.85, kelvin: i % 3 ? 3300 : 4000 });
    const o: Sheet = { s0: a, s1: b, h0: tr[0], h1: tr[5], d: 0, w: win('tower', { seed: 20 + i }) };
    if (lod === 2) cut(k, f, o, a, tr[0], b, tr[5], { lit: 0.3 });
    else for (let r = 0; r < 5; r++) cut(k, f, o, a, tr[r], b, tr[r + 1], r === 1 || r === 2
      ? { lit: lit(i + 30, r, 0.55, 0.7) + 0.1, kelvin: 4000, room: 'shop' }
      : { lit: r ? lit(i + 30, r, 0.3, 0.6) : 0.6, kelvin: r ? 4400 : 3400 });
    grid(k, f, a, b, tr, 5);
    pier(k, f, c, TOP_T + 0.2, PIER, -0.6, 0.45);
    if (i === 2 || i === 4) spill(k, f, c + BAY / 2, 0.2, i === 2);
  }
  pier(k, f, t1, TOP_T + 0.2, PIER, -0.6, 0.45);
  cyclists(k, t0 + BAY * 1 + 2.6, 3, 0.3); cyclists(k, t0 + BAY * 3 + 2.6, 3, 0.3);

  // North wing.
  const top = LAY.top, c0 = wr[3], courses = 4;
  for (let i = 0; i < LAY.nw; i++) {
    const c = t1 + i * WBAY, a = c + (i ? WPIER : PIER) / 2, b = c + WBAY - WPIER / 2;
    frontage(k, f, gn, c, Math.min(c + WBAY, end - RECT), { lit: 0.8 });
    const o: Sheet = { s0: a, s1: b, h0: wr[0], h1: wr[3], d: 0, w: win('wing', { seed: 40 + i, kelvin: 3600 }) };
    if (lod === 2) cut(k, f, o, a, wr[0], b, wr[3], { lit: 0.4 });
    else { cut(k, f, o, a, wr[0], b, wr[2], { lit: 0.15 }); cut(k, f, o, a, wr[2], b, wr[3], { lit: lit(i + 50, 1, 0.8, 0.7) + 0.1, room: 'restaurant' }); }
    grid(k, f, a, b, wr, 5);
    m.use(V.ribs);
    const nc = lod === 2 ? 1 : courses;
    for (let j = 0; j < nc; j++) m.rect(f, a, g + c0 + ((top - c0) * j) / nc, b, g + c0 + ((top - c0) * (j + 1)) / nc, 0);
    if (lod < 2) { m.use(V.transom); m.box(f, a, g + c0 - 0.12, 0, b, g + c0 + 0.12, 0.14, lod ? 1 : 1 | 16 | 32); }
    if (i) pier(k, f, c, top + 0.3, WPIER, -0.6, 0.4);
    if (i < 3) {
      const key = 'o' + 'OUE'[i], h = Math.min(4.8, (b - a - 0.8) / glyphWidth(key, 1));
      glyph(m, f, key, (a + b) / 2 - glyphWidth(key, h) / 2, g + top - 3 - h, h, 0.9, 0.8, V.cream, lod < 2 ? V.silverSide : undefined);
    }
    if (i === 3) spill(k, f, c + WBAY / 2, 0.2, true);
  }
  pier(k, f, end - WPIER / 2, top + 0.3, WPIER, -0.6, 0.3);
  m.use(V.pier); m.box(f, t1 - PIER / 2, g + TOP_T, -0.6, t1 + PIER / 2, g + top + 0.3, 0.45, lod === 2 ? 1 : OUT | 16);
  coping(k, f, t1, end, top);
  if (lod < 2) { m.use(V.cove); m.rect(f, t1, g + top - 0.3, end, g + top - 0.15, 0.05); }

  // Ends, back and roof of the wing.
  const cladWall = (w: HeroFrame, y0: number, y1: number, s: HeroSurface) => {
    const nu = lod === 2 ? 1 : Math.max(1, Math.round(w.len / 8)), nv = lod === 2 ? 1 : Math.max(1, Math.round((y1 - y0) / 7));
    m.use(s);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) m.rect(w, (w.len * i) / nu, g + y0 + ((y1 - y0) * j) / nv, (w.len * (i + 1)) / nu, g + y0 + ((y1 - y0) * (j + 1)) / nv, 0);
  };
  const e1 = F(end, 0, end, -DEEP);
  walk(k, e1, 0, DEEP, RECT, true);
  m.pane(e1, RECT, g + LAY.walk, DEEP, g + LAY.soffit, -RECT, win('groundN', { room: 'cafe', lit: 0.6, kelvin: 3200, seed: 71 }));
  m.pane(e1, 0, g + wr[0], DEEP, g + wr[3], 0, win('wing', { lit: 0.4, kelvin: 3400, seed: 72 }));
  grid(k, e1, 0, DEEP, wr, 20);
  cladWall(e1, c0, top, V.panels);
  cladWall(F(end, -DEEP, t1, -DEEP), 19.4, top, V.panels);
  cladWall(F(t1, -DEEP, t1, 0), -0.3, top, V.panels);
  m.use(M.roof); slabY(m, t1, end, -DEEP, 0, g + top);
  if (lod < 2) for (let i = 0; i < 3; i++) { m.use(i % 2 ? M.plant : M.sheet); block(m, t1 + 10 + i * 14, t1 + 18 + i * 14, -20, -12, g + top, g + top + 2.5); }
}
