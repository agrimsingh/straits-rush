// Rooms with real depth behind the south frontage: pictured back and side walls, a lit ceiling
// and a few modelled fittings standing in front.
import type { HeroFrame, HeroMesh, HeroRect, HeroSurface } from '../../api';
import type { Hex } from '../../../core/types';
import { tune } from './glaze';
import { ALL, at, BOX, bulb, cyl, flat, hash, I, M, OUT, post, shrub, side } from './kit';
import { REGIONS } from './regions';
import { FURNITURE as FU } from './rooms';

export type Fit = 'food' | 'shop' | 'home' | 'lobby' | 'none';
export interface Room { pic: string; fit: Fit; ceil: Hex; floor: Hex; glow?: Hex; lit?: number; accent?: Hex }

const FOOD = { fit: 'food' as Fit, ceil: '#4a4038' as Hex, floor: '#6a5848' as Hex, glow: '#ffd8b0' as Hex };
const PALE = { ceil: '#6e7074' as Hex, floor: '#6e6e6c' as Hex, glow: '#fff0e0' as Hex };
export const ROOMS: Record<string, Room> = {
  cafe: { ...FOOD, pic: 'bcafe' }, resto: { ...FOOD, pic: 'resto' }, bistro: { ...FOOD, pic: 'bistro', accent: '#4e6a58' }, dining: { ...FOOD, pic: 'bdine', accent: '#7a3e38' },
  shop: { ...PALE, pic: 'shop', fit: 'shop' }, home: { ...PALE, pic: 'home', fit: 'home', floor: '#8a7660', glow: '#ffe0c0' },
  mall: { ...PALE, pic: 'mall', fit: 'lobby' }, lobby: { ...PALE, pic: 'blobby', fit: 'lobby', glow: '#ffe0c0' },
  open: { ...PALE, pic: 'mall', fit: 'none', ceil: '#3a3c40', floor: '#55565a' },
};

/** Part of an atlas region, in 0..1 across it. */
export const part = (n: string, u0: number, u1: number, v0 = 0, v1 = 1): HeroRect => {
  const [a, b, c, d] = REGIONS[n];
  return [a + (c - a) * u0, b + (d - b) * v0, a + (c - a) * u1, b + (d - b) * v1];
};
const pic = (r: HeroRect | string, glow: number, glowColor: Hex): HeroSurface => ({ mat: 'paint', atlas: { region: r, scan: 0 }, rough: 0.8, metal: 0, wear: 0, indoor: 1, glow: +glow.toFixed(3), glowColor });
const inn = (tint: Hex, glow: number, glowColor: Hex, mat: HeroSurface['mat'] = 'paint'): HeroSurface => ({ mat, tint, indoor: 1, glow: +glow.toFixed(3), glowColor, rough: 0.7, detail: 0.3 });

/** A poster or graphic fixed just inside the glass. */
export function poster(m: HeroMesh, f: HeroFrame, i: number, s0: number, h0: number, s1: number, h1: number, d: number, glow = 0.3) {
  m.use(pic(`ad${i % 4}`, glow * tune('pg', 1), '#fff4e8')); m.rect(f, s0, h0, s1, h1, d);
}

/** One room opening onto frame f at depth d. */
export function room(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, depth: number, R: Room, seed: number, gain = 1) {
  const e = d - depth, W = s1 - s0, H = h1 - h0, gc = R.glow ?? '#ffe8d0', lit = (R.lit ?? 1) * gain;
  const g = tune('rg', 0.16) * lit, n = 'r_' + R.pic, flip = hash(seed, 3) < 0.5;
  // Back wall.
  const k = Math.max(1, Math.round(W / (H * 2.1)));
  for (let i = 0; i < k; i++) {
    m.use(pic(n, g, gc));
    const a = s0 + (W * i) / k, b = s0 + (W * (i + 1)) / k;
    m.rect(f, a, h0, b, h1, e);
  }
  // Side walls carry the edges of the same picture.
  const sw = Math.min(1, depth / (H * 2.1));
  m.use(pic(part(n, flip ? 1 - sw : 0, flip ? 1 : sw), g * 0.9, gc)); side(m, f, s1, h0, h1, e, d, -1);
  m.use(pic(part(n, flip ? 0 : 1 - sw, flip ? sw : 1), g * 0.9, gc)); side(m, f, s0, h0, h1, e, d, 1);
  m.use(inn(R.floor, 0.06 * lit, gc)); flat(m, f, s0, s1, e, d, h0);
  m.use(inn(R.ceil, tune('cg', 0.06) * lit, gc)); flat(m, f, s0, s1, e, d, h1, true);
  // Ceiling fittings.
  if (lit > 0) {
    m.use(bulb(gc, 0.8 * Math.min(1.2, lit)));
    for (let q = d - 1.0; q > e + 0.5; q -= 2.0) {
      if (R.fit === 'food') for (let s = s0 + 1; s < s1 - 0.6; s += 2) flat(m, f, s - 0.15, s + 0.15, q - 0.15, q + 0.15, h1 - 0.03, true);
      else for (let s = s0 + 0.7; s < s1 - 2.2; s += 3.2) m.box(f, s, h1 - 0.1, q - 0.07, s + 2.2, h1 - 0.04, q + 0.07, 1 | 32);
    }
    m.light({ pos: at(f, (s0 + s1) / 2, h1 - 0.7, d - depth * 0.4), color: gc, intensity: +(tune('rl', 0.4) * lit).toFixed(2), range: Math.max(8, W), spill: false });
  }
  const acc = R.accent ?? (['#7a4a38', '#5e6e7a', '#707c68', '#8a7c68'] as Hex[])[seed % 4];
  const near = d - 1.4;
  switch (R.fit) {
    case 'food':
      for (let s = s0 + 1.6; s < s1 - 1.3; s += 2.8) {
        if (Math.abs(s - (s0 + s1) / 2) < 1.2) continue;
        m.place(FU.tableSet(m), f, s, h0, near - hash(seed, s | 0) * 0.8, { surf: FU.recolor(acc) });
        m.place(FU.pendant(m), f, s, h0 + 2.2, near, { surf: (x) => (x.mat === 'emissive' ? { glowColor: gc, glow: 0.9 } : undefined) });
      }
      break;
    case 'shop':
      for (let s = s0 + 1.5, i = 0; s < s1 - 1.2; s += 2.8, i++) {
        if (i % 2) m.place(FU.rack(m, (seed + i) % 4), f, s, h0, near - 0.8);
        else m.place(FU.mannequin(m), f, s, h0, near + 0.3, { surf: (x) => (x.tint === '#b8402e' ? { tint: (['#a8483c', '#3e5a7a', '#b08a40', '#5a7a5a'] as Hex[])[(seed + i) % 4] } : undefined) });
      }
      break;
    case 'home':
      for (let s = s0 + 2.2, i = 0; s < s1 - 1.8; s += 4.5, i++) {
        m.place(FU.sofa(m), f, s, h0, near - 0.8, { surf: FU.recolor(i % 2 ? acc : '#a89e8c') });
        m.use(I('paint', '#222222')); m.box(f, s + 1.5, h0, near - 1, s + 1.54, h0 + 1.5, near - 0.96, 15);
        m.use(bulb(gc, 0.9)); cyl(m, f, s + 1.52, near - 0.98, 0.24, h0 + 1.45, h0 + 1.85, 8, 0.17);
      }
      m.place(FU.pot(m), f, s1 - 0.8, h0, d - 0.9);
      break;
    case 'lobby':
      m.place(FU.pot(m), f, s1 - 0.9, h0, d - 1); m.place(FU.pot(m), f, s0 + 0.9, h0, d - 1);
      break;
    case 'none': break;
    default: { const x: never = R.fit; return x; }
  }
}

export interface Tenant { r: string; name?: string; sign?: Hex; board?: Hex; serif?: boolean; lit?: number; terrace?: boolean; ads?: number[]; open?: boolean }

/** Ground-floor tenancy set back under the overhang. */
export function tenancy(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, rec: number, t: Tenant, seed: number) {
  const d = -rec, top = h1 - 0.35, a = s0 + 0.5, tr = h0 + 3.0, c = (a + s1) / 2 + (hash(seed, 1) - 0.5) * 2;
  m.use(M.graniteFoot); m.box(f, s0, h0, d - 0.3, a, h0 + 1.0, d + 0.25, OUT);
  m.use(M.granite); m.box(f, s0, h0 + 1.0, d - 0.3, a, h1, d + 0.25, OUT);
  m.use(M.clad); m.rect(f, a, top, s1, h1, d);
  room(m, f, a, s1, h0, top, d, 5, { ...ROOMS[t.r], lit: t.lit ?? 1 }, seed, tune('gg', 0.9));
  if (t.open) {
    // Open, shaded frontage with a pair of columns.
    m.use(M.granite); for (const x of [a + (s1 - a) / 3, a + ((s1 - a) * 2) / 3]) post(m, f, x, d - 0.6, 0.6, 0.6, h0, top, 0.05);
    return;
  }
  m.use({ mat: 'glass-clear', tint: '#c8d2da', rough: 0.05, photo: 'front' }); m.rect(f, a, h0, s1, top, d);
  m.use(M.black);
  const n = Math.max(2, Math.round((s1 - a) / 2.4)), w = (s1 - a) / n;
  for (let i = 1; i < n; i++) { const s = a + i * w; if (Math.abs(s - c) > 1.3) m.box(f, s - 0.03, h0, d - 0.08, s + 0.03, top, d + 0.04, OUT); }
  m.box(f, a, h0, d - 0.06, s1, h0 + 0.12, d + 0.05, 1 | 16);
  m.box(f, a, tr, d - 0.08, s1, tr + 0.07, d + 0.05, 1 | 16 | 32);
  for (const o of [-1.1, 0, 1.1]) m.box(f, c + o - 0.03, h0, d - 0.06, c + o + 0.03, tr, d + 0.05, OUT);
  m.use(M.steel); for (const o of [-0.15, 0.15]) m.box(f, c + o - 0.02, h0 + 0.8, d + 0.08, c + o + 0.02, h0 + 1.7, d + 0.12, OUT);
  (t.ads ?? []).forEach((i, j) => {
    const x = j ? c + 1.8 : c - 3.6;
    if (x > a + 0.2 && x + 1.8 < s1 - 0.2) poster(m, f, i, x, h0 + 0.6, x + 1.8, h0 + 2.6, d - 0.15, 0.12);
  });
  if (t.name) {
    const sw = Math.min(s1 - a - 1.4, Math.max(2.6, t.name.length * 0.26)), x = Math.min(s1 - sw / 2 - 0.3, Math.max(a + sw / 2 + 0.3, c));
    if (t.board) { m.use({ mat: 'paint', tint: t.board, rough: 0.5 }); m.box(f, x - sw / 2 - 0.2, tr + 0.2, d, x + sw / 2 + 0.2, top - 0.15, d + 0.12, BOX); }
    m.sign(f, x - sw / 2, tr + 0.3, x + sw / 2, top - 0.25, d + 0.17, { text: t.name, color: t.sign ?? '#f0e6d4', glow: 0.6, font: t.serif ? 'serif' : 'sans', weight: 600 });
  }
  const q = d + 1.0;
  if (t.terrace) {
    for (let s = a + 1.2; s < s1 - 1; s += 2.6) {
      if (Math.abs(s - c) < 2) continue;
      m.use({ mat: 'marble', tint: '#b8b2a8', rough: 0.3 }); cyl(m, f, s, q, 0.35, h0 + 0.72, h0 + 0.76, 10);
      m.use(M.black); cyl(m, f, s, q, 0.04, h0, h0 + 0.72, 6, 0.04, false);
      for (const o of [-0.7, 0.7]) {
        m.use({ mat: 'timber', tint: '#846c56', wear: 0.3 }); m.box(f, s + o - 0.2, h0 + 0.42, q - 0.2, s + o + 0.2, h0 + 0.47, q + 0.2, ALL);
        m.box(f, s + o + Math.sign(o) * 0.2 - 0.02, h0 + 0.47, q - 0.2, s + o + Math.sign(o) * 0.2 + 0.02, h0 + 0.85, q + 0.2, 31);
        m.use(M.black); for (const z of [-0.17, 0.17]) m.box(f, s + o - 0.18, h0, q + z - 0.015, s + o + 0.18, h0 + 0.42, q + z + 0.015, 5);
      }
    }
  } else {
    for (const o of [-1.9, 1.9]) {
      const s = c + o;
      if (s < a + 0.5 || s > s1 - 0.5) continue;
      if (o > 0 && ROOMS[t.r].fit === 'food') {
        m.use(M.black); post(m, f, s, q, 0.08, 0.08, h0, h0 + 0.8, 0); m.box(f, s - 0.3, h0 + 0.8, q - 0.04, s + 0.3, h0 + 1.5, q + 0.04, ALL);
        poster(m, f, seed % 2, s - 0.25, h0 + 0.86, s + 0.25, h0 + 1.44, q + 0.06, 0.3);
        continue;
      }
      m.use({ mat: 'concrete', tint: '#6a6864', wear: 0.5 }); cyl(m, f, s, q - 0.3, 0.28, h0, h0 + 0.6, 8, 0.34);
      shrub(m, at(f, s, h0 + 0.58, q - 0.3), 0.65, 12, seed + o * 10, 1.4);
    }
  }
}
