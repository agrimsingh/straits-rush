// Ground floor: walkway, canopies, awnings, signs and shopfronts.
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { ALL, dir, turn, type Kit } from './kit';
import { board, CEIL, CLEAR, cloth, CORRUGATED, DARK, GRANITE, L2, LACQUER, lamp, paint, PIPE, RED, shade, STEEL, STEP, surf, TEAK, TERRACOTTA_FLOOR, TRIM, VAR, WALL, WALL_HEX, WAY, worn } from './look';
import { cartons, cctv, counter, crates, disc, durians, knots, pendant, rack, scroll, shelves, shrine, spinner, stall, stool, trestle, vending, vitrine } from './props';

export type Kind = 'souvenir' | 'antique' | 'dollar' | 'gifts' | 'mart' | 'stair' | 'cosmetics' | 'fruit' | 'dine' | 'hotel' | 'ramp';
export interface Shop {
  kind: Kind; name: string; sub?: string; board: Hex; ink: Hex; seed: number; serif?: boolean; condensed?: boolean;
  /** Where the name sits: on the beam face, over the opening inside the walkway, or nowhere. */
  sign?: 'beam' | 'in' | 'none';
  /** Width of a small plaque centred over the opening. */
  plaque?: number;
  awning?: Hex; stripe?: Hex; valance?: string; vink?: Hex; vbg?: Hex;
  /** Projection of the awning beyond the facade. */
  reach?: number;
  /** Run the awning across the piers. */
  run?: boolean;
  /** Width of one awning stripe. */
  band?: number;
  /** How far the awning starts in from the left end. */
  from?: number;
}

const ROOM: Record<Kind, [HeroRoom, number, number, Hex]> = {
  souvenir: ['shop', 3, 3600, '#ffe2bc'], antique: ['shop', 3, 3000, '#ffcc94'], dollar: ['shop', 2, 4800, '#f4f0e4'],
  gifts: ['shop', 0, 3400, '#ffdcb0'], mart: ['shop', 1, 5200, '#eef2fa'], stair: ['lobby', 0, 3000, '#ffcc94'],
  cosmetics: ['shop', 1, 4800, '#f4f0f4'], fruit: ['shop', 1, 4200, '#fff0d8'], dine: ['restaurant', 2, 3000, '#ffcc98'],
  hotel: ['lobby', 1, 3000, '#ffcc98'], ramp: ['lobby', 3, 3000, '#ffcc98'],
};
/** Kinds with a fully modelled room; the rest use interior-mapped glazing. */
const MODELLED = new Set<Kind>(['souvenir', 'dollar', 'stair', 'cosmetics', 'fruit', 'hotel']);

const OPEN = 3.0, BEAM = CEIL - 0.3, IN = 0.6, H = 3.6;
const OUTQ = -1.1;

/** Corrugated canopy over a run of shopfronts. */
export function canopy(k: Kit, f: HeroFrame, s0: number, s1: number, D = 0.5, tint: Hex = '#4c4e52', lift = 0) {
  const hi = BEAM + 0.12 + lift, lo = BEAM - 0.02 - D * 0.08 + lift;
  k.use({ ...CORRUGATED, tint, detail: 0.6 });
  k.slope(k.p(f, s0, lo, D), k.p(f, s1, lo, D), k.p(f, s1, hi, 0), k.p(f, s0, hi, 0));
  k.use({ ...CORRUGATED, tint: '#6a6a6a', ao: 1.2 });
  k.quadT(k.p(f, s0, lo - 0.03, D), k.p(f, s1, lo - 0.03, D), k.p(f, s1, hi - 0.03, 0), k.p(f, s0, hi - 0.03, 0), [0, -1, 0]);
  k.use(paint('#3e4042', 0.6)); k.box(f, s0, lo - 0.1, D - 0.04, s1, lo + 0.02, D, k.far ? 1 : 45);
  if (!k.near) return;
  k.use(DARK);
  for (let s = s0 + 0.2; s < s1; s += 3.1) {
    k.beam(k.p(f, s, hi - 0.07, -0.3), k.p(f, s, lo - 0.07, D - 0.04), 0.05, 0.07);
  }
}

/** Piers, floor and ceiling of the walkway. */
export function arcade(k: Kit, f: HeroFrame, piers: number[], o: { corner0?: boolean; corner1?: boolean; seed?: number } = {}) {
  const len = f.len, r = new Rng(o.seed ?? 3);
  if (k.far) { k.use(WALL); k.rect(f, 0, OPEN, len, L2); return; }
  const x0 = o.corner0 ? WAY : 0;
  k.use(TERRACOTTA_FLOOR); k.flat(f, x0, -WAY, len, 0, STEP);
  k.use(GRANITE); k.rect(f, 0, -0.6, len, STEP, 0);
  k.use(surf('plaster', '#d8d4cc', { wear: 0.35, ao: 1.15 })); k.flat(f, x0, -WAY, len, 0, CEIL, true);
  k.use(worn(WALL, 0.4)); k.wall(f, 0, BEAM, len, L2, 0, [], [L2 - 0.22]);
  k.use(worn(WALL, 0.4)); k.box(f, 0, BEAM, -0.4, len, CEIL, 0, 34);
  const list = [...piers];
  if (!o.corner0) list.unshift(0.28);
  list.push(len - 0.28);
  for (const c of list) {
    const w = 0.28, wall = { ...WALL, wear: r.pick([0.35, 0.45, 0.55]), tint: r.pick<Hex>(['#eceae6', '#e8e6e2', '#eeebe6']) };
    if (!k.near) { k.use(WALL); k.box(f, c - w, STEP, -0.5, c + w, BEAM, 0, 15); continue; }
    // Stepped plaster base and capital.
    k.use({ ...wall, tint: '#dcdad5', wear: 0.7 }); k.bevel(f, c - w - 0.04, STEP, -0.54, c + w + 0.04, STEP + 0.4, 0.03, 0.04, 29); k.box(f, c - w - 0.04, STEP, -0.54, c + w + 0.04, STEP + 0.4, 0.03, 2);
    k.use(wall); k.bevel(f, c - w, STEP + 0.4, -0.5, c + w, BEAM - 0.2, 0, 0.04, 13); k.box(f, c - w, STEP + 0.4, -0.5, c + w, BEAM - 0.2, 0, 2);
    k.use(TRIM); k.bevel(f, c - w - 0.04, BEAM - 0.2, -0.54, c + w + 0.04, BEAM, 0.03, 0.03, 45); k.box(f, c - w - 0.04, BEAM - 0.2, -0.54, c + w + 0.04, BEAM, 0.03, 2);
    k.box(f, c - w - 0.02, BEAM - 0.42, -0.52, c + w + 0.02, BEAM - 0.35, 0.02, 63);
    if (c > 1 && c < len - 1) { k.use(WALL); k.box(f, c - 0.15, CEIL - 0.25, -WAY, c + 0.15, CEIL, -0.5, 44); }
    if (r.chance(0.3)) cctv(k, f, c, BEAM - 0.6, 0);
  }
  if (!k.near) return;
  // Conduit along the ceiling.
  k.use(paint('#c4c2bc')); k.rod(k.p(f, 0.3, CEIL - 0.3, -WAY + 0.04), k.p(f, len - 0.3, CEIL - 0.3, -WAY + 0.04), 0.02, 4);
}

function glazing(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, frame: HeroSurface, door: number, o: { w?: number; kick?: number; glass?: boolean } = {}) {
  const w = o.w ?? 0.05, kick = o.kick ?? 0.12, half = 0.85;
  if (o.glass !== false) { k.use(CLEAR); k.rect(f, s0, STEP, s1, OPEN, d); }
  k.use(frame);
  const xs = [s0 + w, door - half, door, door + half, s1 - w];
  if (door - half - s0 > 1.8) xs.push((s0 + door - half) / 2);
  if (s1 - door - half > 1.8) xs.push((s1 + door + half) / 2);
  for (const x of xs) k.box(f, x - w, STEP, d - 0.05, x + w, OPEN, d + 0.05, 13);
  k.box(f, s0, STEP + 2.4, d - 0.05, s1, STEP + 2.5, d + 0.05, 49);
  k.box(f, s0, OPEN - 0.08, d - 0.05, s1, OPEN, d + 0.05, 33);
  for (const [a, b] of [[s0, door - half], [door + half, s1]]) k.box(f, a, STEP, d - 0.05, b, STEP + kick, d + 0.05, 17);
  k.use(STEEL); for (const q of [-0.14, 0.14]) k.rod(k.p(f, door + q, STEP + 0.8, d + 0.1), k.p(f, door + q, STEP + 1.6, d + 0.1), 0.02, 5);
}

/** Both faces of a projecting sign. */
function faces(f: HeroFrame, s: number, t: number, d0: number, w: number): HeroFrame[] {
  return [turn(f, s + t, d0 + w, 90, w), turn(f, s - t, d0, -90, w)];
}
/** Projecting sign perpendicular to the facade, lettered on both faces. */
export function blade(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, w: number, bg: Hex, ink: Hex, text: string, o: { d0?: number; sub?: string; edge?: Hex } = {}) {
  const d0 = o.d0 ?? 0.3, t = 0.07;
  k.use(paint(o.edge ?? '#34322f', 0.55)); k.box(f, s - t, h0, d0, s + t, h1, d0 + w, ALL);
  k.use(DARK);
  if (d0 > 0) for (const h of [h0 + 0.15, h1 - 0.15]) k.box(f, s - 0.025, h - 0.025, 0, s + 0.025, h + 0.025, d0, 60);
  const vertical = h1 - h0 > w * 1.6, cjk = /[\u3400-\u9fff]/.test(text), e = 0.05;
  for (const g of faces(f, s, t + 0.005, d0, w)) {
    k.use({ ...board(bg), glow: 0.15 }); k.rect(g, e, h0 + e, w - e, h1 - e);
    const lo = o.sub ? h0 + (h1 - h0) * 0.32 : h0 + 0.1;
    k.sign(g, 0.1, lo, w - 0.1, h1 - 0.1, 0.01, text, ink, 0.4, cjk ? 'serif' : 'sans', 700, vertical);
    if (o.sub) k.sign(g, 0.1, h0 + 0.1, w - 0.1, lo - 0.04, 0.01, o.sub, ink, 0.35, 'condensed');
  }
}

/** Tall Yum Cha blade sign. The white one carries the characters over a teapot emblem and an arrow. */
export function yumcha(k: Kit, f: HeroFrame, s: number, h0: number, red = false) {
  const w = 0.9, h1 = h0 + (red ? 3.6 : 3.9), d0 = 0.3, t = 0.08, bg: Hex = red ? RED : '#e6e3dc', ink: Hex = red ? '#ece4d8' : '#7a4440';
  k.use(board(bg)); k.box(f, s - t, h0, d0, s + t, h1, d0 + w, ALL);
  if (k.far) return;
  for (const g of faces(f, s, t + 0.005, d0, w)) {
    const c = w / 2, n = k.near ? 18 : 10;
    if (red) {
      k.use({ ...board(ink), glow: 0.2 }); disc(k, g, c, h1 - 0.62, 0.5, 0, n);
      k.sign(g, 0.1, h1 - 0.76, w - 0.1, h1 - 0.48, 0.01, 'Yum Cha', bg, 0.2, 'serif');
      k.sign(g, 0.2, h0 + 0.45, w - 0.2, h1 - 1.2, 0.01, '飲茶酒樓', ink, 0.45, 'serif', 700, true);
      k.sign(g, 0.18, h0 + 0.12, w - 0.18, h0 + 0.34, 0.01, 'Level 2', ink, 0.35);
    } else {
      k.sign(g, 0.18, h0 + 1.45, w - 0.18, h1 - 0.12, 0.01, '飲茶酒樓', ink, 0.4, 'serif', 700, true);
      const y = h0 + 0.95, em = { ...board('#9a5a5c'), glow: 0.15 };
      k.use(em); k.shape(g, [[c - 0.25, y - 0.38], [c + 0.25, y - 0.38], [c + 0.36, y - 0.27], [c + 0.36, y + 0.27], [c + 0.25, y + 0.38], [c - 0.25, y + 0.38], [c - 0.36, y + 0.27], [c - 0.36, y - 0.27]], 0);
      k.sign(g, 0.18, y + 0.1, w - 0.18, y + 0.28, 0.01, 'Yum Cha', '#ece4d8', 0.3, 'serif');
      if (k.near) {
        // Teapot.
        k.use({ ...board('#d8c8b0'), glow: 0.2 });
        k.shape(g, Array.from({ length: 12 }, (_, i) => [c + Math.cos(i * 0.5236) * 0.17, y - 0.14 + Math.sin(i * 0.5236) * 0.11] as [number, number]), 0.01);
        k.shape(g, [[c + 0.12, y - 0.2], [c + 0.27, y - 0.06], [c + 0.14, y - 0.1]], 0.01);
        k.rect(g, c - 0.06, y - 0.04, c + 0.06, y + 0.01, 0.01);
        k.use(em); k.rect(g, c - 0.2, h0 + 0.26, c + 0.05, h0 + 0.36, 0); k.shape(g, [[c + 0.05, h0 + 0.17], [c + 0.22, h0 + 0.31], [c + 0.05, h0 + 0.45]], 0);
      }
    }
  }
  if (k.near) { k.use(DARK); for (const h of [h0 + 0.3, h1 - 0.3]) k.box(f, s - 0.03, h - 0.03, 0, s + 0.03, h + 0.03, d0, 60); }
}

/** White Hotel 1888 Collection blade with the looped emblem. */
export function hotelBlade(k: Kit, f: HeroFrame, s: number, h0: number) {
  const w = 0.75, h1 = h0 + 3.0, d0 = 0.3, t = 0.07;
  k.use(board('#e6e4de')); k.box(f, s - t, h0, d0, s + t, h1, d0 + w, ALL);
  if (k.far) return;
  for (const g of faces(f, s, t + 0.005, d0, w)) {
    k.use(board('#2e2c2a'));
    const c = w / 2, y = h1 - 0.45;
    for (const [x, z] of [[0, 0.16], [0, -0.16], [-0.14, 0], [0.14, 0]]) k.shape(g, [[c + x, y + z - 0.12], [c + x + 0.09, y + z], [c + x, y + z + 0.12], [c + x - 0.09, y + z]], 0);
    k.use(board('#e6e4de'));
    for (const [x, z] of [[0, 0.16], [0, -0.16], [-0.14, 0], [0.14, 0]]) k.shape(g, [[c + x, y + z - 0.08], [c + x + 0.055, y + z], [c + x, y + z + 0.08], [c + x - 0.055, y + z]], 0.005);
    k.sign(g, c - 0.1, h0 + 0.15, c + 0.1, h1 - 0.85, 0.01, 'HOTEL 1888 COLLECTION', '#2e2c2a', 0.1, 'sans', 600, true);
  }
  if (k.near) { k.use(STEEL); for (const h of [h0 + 0.3, h1 - 0.3]) k.box(f, s - 0.03, h - 0.03, 0, s + 0.03, h + 0.03, d0, 60); }
}

/** Brown cloth banner hung in front of an upper window. */
export function banner(k: Kit, f: HeroFrame, s: number) {
  const y0 = L2 + 0.5, y1 = L2 + 2.9;
  k.use(cloth('#8a7a70')); k.box(f, s - 0.3, y0, 0.12, s + 0.3, y1, 0.15, 63);
  if (k.near) { k.use(DARK); k.box(f, s - 0.35, y1, 0, s + 0.35, y1 + 0.04, 0.17, 61); }
  k.sign(f, s - 0.18, y0 + 0.2, s + 0.18, y1 - 0.2, 0.165, '飲茶酒樓', '#3e302a', 0.1, 'serif', 600, true);
}

/** Downpipe carried sideways along the beam. */
export function beamPipe(k: Kit, f: HeroFrame, s0: number, s1: number) {
  if (!k.near) return;
  k.use(PIPE);
  k.rod(k.p(f, s1, L2 - 0.3, 0.22), k.p(f, s1, L2 - 0.55, 0.12), 0.055, 6);
  k.rod(k.p(f, s1, L2 - 0.55, 0.12), k.p(f, s0, L2 - 0.55, 0.12), 0.055, 6);
  k.rod(k.p(f, s0, L2 - 0.55, 0.12), k.p(f, s0, BEAM + 0.05, 0.12), 0.055, 6);
}

/** Retractable fabric awning with a slight sag. */
function awning(k: Kit, f: HeroFrame, s0: number, s1: number, u: Shop, r: Rng) {
  const D = u.reach ?? 0.48, y0 = BEAM + 0.05, y1 = u.run ? 3.2 : (u.stripe ? (D > 1 ? 2.85 : 3.0) : 3.15) + r.range(-0.04, 0.04), val = u.valance ? 0.5 : u.stripe ? 0.24 : 0.18, col = u.awning!;
  const A = surf('fabric', col, { scale: 2, wear: 0.4, rough: 0.95 }), B = surf('fabric', u.stripe ?? col, { scale: 2, wear: 0.4, rough: 0.95 });
  const n = u.stripe && k.near ? Math.round((s1 - s0) / (u.band ?? 0.22)) : 1, w = (s1 - s0) / n;
  const prof: [number, number][] = k.near ? [[-0.1, y0], [D * 0.45, y0 + (y1 - y0) * 0.62], [D, y1]] : [[-0.1, y0], [D, y1]];
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w, b = a + w;
    k.use(i % 2 ? B : A);
    for (const sg of k.near ? [1, -1] : [1]) {
      for (let j = 0; j + 1 < prof.length; j++) {
        const [da, ha] = prof[j], [db, hb] = prof[j + 1];
        k.quadT(k.p(f, a, hb, db), k.p(f, b, hb, db), k.p(f, b, ha, da), k.p(f, a, ha, da), dir(f, 0, sg, sg * 0.5));
      }
      if (!u.vbg) k.box(f, a, y1 - val, D - 0.02, b, y1, D, sg > 0 ? 1 : 2);
    }
  }
  if (u.vbg) { k.use(surf('fabric', u.vbg, { scale: 2, wear: 0.4, rough: 0.95 })); k.box(f, s0, y1 - val, D - 0.02, s1, y1, D, k.near ? 3 : 1); }
  if (u.valance) k.sign(f, s0 + 0.08, y1 - val + 0.04, s1 - 0.08, y1 - 0.04, D + 0.015, u.valance, u.vink ?? '#e8e4da', 0.25, 'condensed');
  if (!k.near) return;
  k.use(STEEL); k.rod(k.p(f, s0, y1, D - 0.03), k.p(f, s1, y1, D - 0.03), 0.025, 4);
  for (const s of [s0 + 0.3, s1 - 0.3]) k.beam(k.p(f, s, y0 - 0.1, -0.3), k.p(f, s, y1 - 0.02, D - 0.03), 0.03);
}

function fascia(k: Kit, f: HeroFrame, a: number, b: number, y0: number, y1: number, d: number, u: Shop, r: Rng) {
  const font = u.serif ? 'serif' : u.condensed ? 'condensed' : 'sans', t = y1 - y0, pad = u.plaque ? 0.12 : r.range(0.2, 0.4), z = d + 0.08;
  k.use(board(u.board, r.pick([0.45, 0.55, 0.65]))); k.box(f, a, y0, d, b, y1, z, k.near ? 63 : 1);
  if (k.near) { k.use(paint(u.plaque ? u.ink : shade(u.board, 0.6))); k.box(f, a - 0.03, y1, d, b + 0.03, y1 + 0.04, z + 0.02, 61); k.box(f, a - 0.03, y0 - 0.04, d, b + 0.03, y0, z + 0.02, 61); }
  if (u.kind === 'dine') {
    // Dim sum pictures on the left, name in the middle, red block on the right.
    const w = b - a, x0 = a + w * 0.44, x1 = a + w * 0.76;
    k.use({ ...board(RED), glow: 0.1 }); k.rect(f, x1, y0 + 0.04, b - 0.04, y1 - 0.04, z + 0.006);
    k.sign(f, x0, y0 + t * 0.38, x1 - 0.1, y1 - 0.06, z + 0.012, u.name, u.ink, 0.3, 'serif');
    if (!k.near) return;
    k.sign(f, x0 + 0.2, y0 + 0.06, x1 - 0.3, y0 + t * 0.32, z + 0.012, u.sub ?? '', u.ink, 0.25);
    k.sign(f, x1 + 0.1, y0 + t * 0.4, b - 0.14, y0 + t * 0.62, z + 0.015, '飲茶酒樓', '#e8dcd0', 0.3, 'serif');
    [[0.08, 0.6, 0.24], [0.2, 0.42, 0.27], [0.27, 0.68, 0.2], [0.36, 0.45, 0.27]].forEach(([q, h, rad], i) => {
      const x = a + w * q, y = y0 + t * h;
      k.use(board('#6e5a48')); disc(k, f, x, y, rad * 0.85, z + 0.006, 12);
      k.use(board(i % 2 ? '#c8a878' : '#b89a70')); disc(k, f, x, y, rad * 0.7, z + 0.01, 12);
      k.use(board('#e0d4bc')); for (let j = 0; j < 3; j++) disc(k, f, x + Math.cos(j * 2.1) * rad * 0.35, y + Math.sin(j * 2.1) * rad * 0.35, rad * 0.22, z + 0.014, 8);
    });
    return;
  }
  if (u.kind === 'mart') {
    k.use(board('#e4e2de')); k.rect(f, a, y0 + t * 0.3, b, y0 + t * 0.37, z + 0.006);
    k.use(board('#a83a3e')); k.rect(f, a, y0, b, y0 + t * 0.3, z + 0.006);
    const c = (a + b) / 2;
    k.use(board('#262a36')); k.box(f, c - 1.1, y0 - 0.02, z, c + 1.1, y1 + 0.04, z + 0.05, 61);
    k.sign(f, c - 0.95, y0 + t * 0.3, c + 0.95, y1 - 0.02, z + 0.06, u.name, u.ink, 0.5);
    if (k.near) k.sign(f, c - 0.9, y0 + 0.03, c + 0.9, y0 + t * 0.26, z + 0.06, u.sub ?? '', '#c8484c', 0.4);
    return;
  }
  if (u.sub && k.near) {
    k.sign(f, a + pad, y0 + t * 0.36, b - pad, y1 - 0.05, z + 0.012, u.name, u.ink, 0.4, font);
    k.sign(f, a + pad + 0.3, y0 + 0.05, b - pad - 0.3, y0 + t * 0.32, z + 0.012, u.sub, u.ink, 0.35);
  } else if (u.name) k.sign(f, a + pad, y0 + t * 0.16, b - pad, y1 - t * 0.16, z + 0.012, u.name, u.ink, 0.4, font);
}

const LOOK: Partial<Record<Kind, [Hex, Hex, Hex]>> = {
  souvenir: ['#a89e90', '#8a7e72', '#b4aea2'], dollar: ['#b0aaa4', '#948e88', '#b4b0aa'], stair: ['#b4aea6', '#8e8a84', '#b8b4ac'],
  cosmetics: ['#b8b0aa', '#9a948e', '#bcb6b0'], fruit: ['#a8a290', '#857c74', '#b8b4a8'], hotel: ['#c8c2b8', '#8a5e4e', '#c4beb4'],
};

export interface Fit { left?: number; right?: number; join?: boolean; openLeft?: number; depth?: number }

export function shop(k: Kit, f: HeroFrame, s0: number, s1: number, u: Shop, o: Fit = {}) {
  const [room, vr, kelvin, col] = ROOM[u.kind], c = (s0 + s1) / 2, r = new Rng(u.seed * 977);
  const win: HeroWindow = { room, lit: 0.4 + 0.08 * (u.seed % 3), kelvin, seed: VAR[vr][u.seed % 4], reflect: 0.3, depth: 6 };
  if (k.far) { k.pane(f, s0, 0, s1, OPEN, 0, { ...win, frame: [0.1, 0.05], frameColor: WALL_HEX }); return; }
  const d = -WAY, where = u.sign ?? 'in';
  if (u.awning) awning(k, f, u.run ? s0 : s0 + (u.from ?? 0.32), u.run ? s1 : s1 - 0.32, u, r);
  const inset = r.range(0.35, 0.7);
  if (where === 'beam') fascia(k, f, s0 + 0.3, s1 - 0.3, BEAM + 0.12, L2 - 0.27, 0, u, r);
  const fa = u.plaque ? c - u.plaque / 2 : s0 + inset + (o.left ?? 0) * 0.3, fb = u.plaque ? c + u.plaque / 2 : s1 - inset - (o.right ?? 0) * 0.6;
  if (!k.near) {
    k.pane(f, s0, STEP, s1, OPEN, d, { ...win, bars: [3, 1], frameColor: '#3a3634' });
    k.use(WALL); k.rect(f, s0, OPEN, s1, CEIL, d);
    if (where === 'in') fascia(k, f, fa, fb, OPEN + 0.08, CEIL - 0.12, d, u, r);
    return;
  }
  if (where === 'in') {
    // Under an awning the board hangs forward in the walkway so it stays readable.
    if (u.awning && !u.valance) { fascia(k, f, fa, fb, 2.62, 3.22, -1.0, u, r); k.use(DARK); for (const x of [fa + 0.3, fb - 0.3]) k.rod(k.p(f, x, 3.2, -0.96), k.p(f, x, CEIL, -0.96), 0.015, 3); }
    else fascia(k, f, fa, fb, OPEN + 0.08, CEIL - 0.14, d, u, r);
  }

  const a = s0 + (o.left ?? 0.2), b = s1 - (o.right ?? 0.2), m = (a + b) / 2, g0 = d - 0.2;
  k.use(worn(WALL, 0.55));
  if (!o.openLeft) { k.rect(f, s0, STEP, a, CEIL, d); k.side(f, a, STEP, OPEN, g0, d, 1); }
  if (!o.join) { k.rect(f, b, STEP, s1, CEIL, d); k.side(f, b, STEP, OPEN, g0, d, -1); }
  k.rect(f, a, OPEN, b, CEIL, d);
  k.flat(f, a, g0, b, d, OPEN, true);

  k.use(lamp(col, 0.7)); k.post(f, c, -1.2, 0.1, CEIL - 0.03, CEIL, 8, 0.1, false); k.flat(f, c - 0.08, -1.28, c + 0.08, -1.12, CEIL - 0.03, true);
  k.light(k.p(f, c, CEIL - 0.5, -1.1), col, 0.35 + 0.1 * (u.seed % 3), 5);

  const [wc, fc, cc] = LOOK[u.kind] ?? ['#b0aa9e', '#8a8278', '#b8b4aa'];
  const floor = u.kind === 'hotel' ? TERRACOTTA_FLOOR : surf('tile', fc, { scale: 1.5, rough: 0.5 });

  if (o.join) {
    // Second front of the corner shop: the room behind belongs to the other facade.
    k.indoor = IN;
    k.use(floor); k.flat(f, a, g0 - 0.3, b, g0, STEP);
    k.use(surf('plaster', wc)); k.box(f, a, OPEN, g0 - 0.01, b, H, g0, 2);
    k.indoor = 0;
    vending(k, f, a + 0.15, STEP, -WAY + 0.05, '#d8d6d0', '', '#5a5a5a');
    const x = a + 1.1;
    vending(k, f, x, STEP, -WAY + 0.05, '#d4cfc4', '', '#4a5a8a');
    k.use(paint('#c8a050', 0.5)); disc(k, f, x + 0.42, STEP + 0.5, 0.36, -WAY + 0.81, 14);
    k.use(board('#3a3440')); k.box(f, x, STEP + 1.85, -WAY + 0.6, x + 0.9, STEP + 2.3, -WAY + 0.8, 61);
    k.sign(f, x + 0.08, STEP + 1.94, x + 0.82, STEP + 2.22, -WAY + 0.815, 'VOOZ', '#c4ccec', 0.6);
    // The rest of the corner front is a glazed shop window.
    const x0 = x + 1.1;
    k.pane(f, x0, STEP, b, OPEN, g0, { ...win, seed: VAR[1][2], bars: [3, 1], frameColor: '#3a3634' });
    glazing(k, f, x0, b, d - 0.1, DARK, (x0 + b) / 2, { glass: false });
    spinner(k, f, b - 0.4, STEP, -0.8, 5);
    return;
  }

  if (!MODELLED.has(u.kind)) {
    // Glazed front over an interior-mapped room, with a little modelled depth in front.
    const back = u.kind === 'dine' || u.kind === 'ramp' ? 1.4 : 0.5, e = g0 - back;
    if (u.kind !== 'ramp') k.pane(f, a, STEP, b, OPEN, e, win);
    k.indoor = IN;
    k.use(floor); k.flat(f, a, e, b, g0, STEP);
    k.use(surf('plaster', cc)); k.flat(f, a, e, b, g0, OPEN, true);
    k.use(surf('plaster', wc)); k.side(f, a, STEP, OPEN, e, g0, 1); k.side(f, b, STEP, OPEN, e, g0, -1);
    const wood = surf('timber', '#4e3628', { rough: 0.6 });
    switch (u.kind) {
      case 'antique':
        for (const x of [a + 0.5, b - 0.5]) { k.use(wood); k.box(f, x - 0.2, STEP, e + 0.05, x + 0.2, STEP + 0.8, g0 - 0.05, 29); k.use(paint('#c8ccd0', 0.3)); k.turnery(f, x, e + 0.25, [[0.1, STEP + 0.8], [0.18, STEP + 1.1], [0.08, STEP + 1.35], [0.1, STEP + 1.45]], 10); }
        k.indoor = 0; glazing(k, f, a, b, d - 0.1, wood, m + 0.6, { kick: 0.5, glass: false });
        if (u.plaque) { awningInner(k, f, a, b, d); knots(k, f, a + 0.3, a + 1.8, OPEN - 0.5, d + 0.6, r); spinner(k, f, b - 0.7, STEP, OUTQ, 2); }
        else vitrine(k, f, a + 0.4, a + 1.8, STEP, -WAY + 0.7, wood, r);
        break;
      case 'gifts':
        k.indoor = 0; glazing(k, f, a, b, d - 0.1, TEAK, m - 0.5, { kick: 0.4, glass: false });
        knots(k, f, a + 0.2, a + 1.6, OPEN - 0.05, d + 0.15, r); rack(k, f, b - 1.8, STEP, -WAY + 0.45, 1.5, r);
        break;
      case 'mart':
        k.indoor = 0; glazing(k, f, a, b, d - 0.1, STEEL, m - 0.6, { glass: false });
        shelves(k, f, b - 1.5, b - 0.2, STEP, -WAY + 0.1, 4, r, ['packs', 'packs'], paint('#8e9094', 0.6), 0.38);
        crates(k, f, a + 0.3, STEP, -WAY + 0.2, 3, r, ['#3e5478']);
        break;
      case 'dine':
        trestle(k, f, m, STEP, e + 0.7, 1.8, '#8a3a36');
        for (const x of [-0.5, 0.5]) stool(k, f, m + x, STEP, e + 1.25, '#8a3a36');
        k.indoor = 0;
        for (const x of [a + 1.1, b - 1.2]) {
          trestle(k, f, x, STEP, -1.3, 1.2, '#8e3c38');
          for (const q of [-0.3, 0.3]) { stool(k, f, x + q, STEP, -0.7, '#8a3a36'); stool(k, f, x + q, STEP, -1.9, '#8a3a36'); }
        }
        break;
      default: {
        // Access ramp along a plain wall with a handrail.
        k.use(surf('plaster', '#d4d0c8')); k.rect(f, a, STEP, b, OPEN, e + 0.5); k.side(f, a + 1.3, STEP, OPEN, e, e + 0.5, -1);
        k.use(paint('#8e2c30', 0.5)); k.rect(f, a, STEP, a + 1.3, OPEN, e + 0.02);
        k.use(DARK); k.rect(f, a + 0.25, STEP, a + 1.05, STEP + 2.2, e + 0.03);
        k.use(board('#b8b4ae')); k.rect(f, a + 1.8, STEP + 1.3, a + 2.4, STEP + 2.1, e + 0.51);
        k.use(STEEL); k.rod(k.p(f, a + 1.5, STEP + 0.95, e + 0.6), k.p(f, b, STEP + 1.1, e + 0.6), 0.025, 5);
        for (const x of [a + 1.8, m + 0.6, b - 0.4]) k.rod(k.p(f, x, STEP + 1.0, e + 0.5), k.p(f, x, STEP + 1.0, e + 0.6), 0.015, 4);
        k.indoor = 0;
        k.use(TERRACOTTA_FLOOR); k.ext(f, a + 1.3, b, [[e + 0.5, STEP], [g0, STEP], [g0, STEP + 0.12], [e + 0.5, STEP + 0.12]]);
        k.use(STEEL); k.rod(k.p(f, a + 1.2, STEP + 0.9, -0.3), k.p(f, b - 0.2, STEP + 0.9, -0.3), 0.025, 5);
        for (const x of [a + 1.2, m + 0.5, b - 0.2]) k.rod(k.p(f, x, STEP, -0.3), k.p(f, x, STEP + 0.9, -0.3), 0.022, 4);
        // Round hanging sign.
        const g = turn(f, a + 0.9, -1.3, 90), h = turn(f, a + 0.84, -1.3, -90);
        k.use(board('#a8543a')); disc(k, g, 0, 2.95, 0.42, 0, 18); disc(k, h, 0, 2.95, 0.42, 0, 18);
        k.use(board('#c8a060')); disc(k, g, 0, 2.95, 0.32, 0.005, 18); disc(k, h, 0, 2.95, 0.32, 0.005, 18);
        for (const q of [g, h]) k.sign(q, -0.26, 2.86, 0.26, 3.04, 0.015, 'Yum Cha', '#6a2e28', 0.3, 'serif');
        k.use(DARK); k.rod(k.p(f, a + 0.87, 3.35, -1.3), k.p(f, a + 0.87, CEIL, -1.3), 0.015, 3);
        k.sign(f, s0 - 0.22, 2.5, s0 + 0.22, 2.8, 0.012, '20', '#4a4a4a', 0.05);
      }
    }
    k.indoor = 0;
    return;
  }

  const depth = o.depth ?? 5, e = d - depth;
  k.indoor = IN;
  k.use(floor); k.flat(f, a, e, b, g0, STEP);
  k.use(surf('plaster', cc)); k.flat(f, a, e, b, g0, H, true);
  k.use(surf('plaster', wc));
  k.side(f, a, STEP, H, e, o.openLeft ? -o.openLeft : g0, 1); k.side(f, b, STEP, H, e, g0, -1);
  k.rect(f, a, STEP, b, H, e);
  k.box(f, a, OPEN, g0 - 0.01, b, H, g0, 2);
  const Lw = turn(f, a, g0, 90, depth), Rw = turn(f, b, e, -90, depth);
  const strips = (n: number) => { k.use(lamp(col, 0.6)); for (let i = 0; i < n; i++) { const q = g0 - 0.9 - (i * (depth - 1.8)) / Math.max(1, n - 1); k.flat(f, a + 0.7, q - 0.05, b - 0.7, q + 0.05, H - 0.02, true); } };
  const beyond = (x0: number, x1: number, frame: HeroSurface = TEAK) => {
    k.pane(f, x0, STEP, x1, STEP + 2.7, e + 0.02, { ...win, reflect: 0 });
    k.use(frame); k.box(f, x0 - 0.12, STEP, e, x0, STEP + 2.82, e + 0.2, 13); k.box(f, x1, STEP, e, x1 + 0.12, STEP + 2.82, e + 0.2, 13); k.box(f, x0, STEP + 2.7, e, x1, STEP + 2.82, e + 0.2, 33);
  };
  const housing = () => { k.use(surf('aluminium', '#8e908e', { metal: 0.3, wear: 0.4, rough: 0.6 })); k.box(f, a, OPEN - 0.22, g0 - 0.2, b, OPEN, g0, 35); };

  switch (u.kind) {
    case 'souvenir': {
      strips(3);
      beyond(m - 1.2, m + 1.2);
      shelves(k, f, a + 0.3, m - 1.4, STEP + 0.1, e, 4, r, ['tins', 'vases']);
      shelves(k, f, m + 1.4, b - 0.3, STEP + 0.1, e, 4, r, ['vases', 'packs']);
      k.pane(Rw, 0.6, STEP, depth - 0.5, STEP + 2.8, 0.02, { ...win, seed: VAR[0][1], reflect: 0 });
      k.use(TEAK); for (const x of [0.5, depth / 2, depth - 0.6]) k.box(Rw, x, STEP, 0, x + 0.12, STEP + 2.9, 0.15, 13); k.box(Rw, 0.5, STEP + 2.8, 0, depth - 0.48, STEP + 2.95, 0.15, 33);
      vitrine(k, f, m - 0.2, m + 1.6, STEP, g0 - 2.4, TEAK, r, 'tins');
      rack(k, f, a + 0.5, STEP, g0 - 1.6, 1.5, r);
      vitrine(k, f, a + 0.4, a + 2.2, STEP, g0 - 3.4, TEAK, r, 'packs');
      scroll(k, f, a + 0.6, STEP + 2.5, e, '如意吉祥', 1.4, 0.6); scroll(k, f, b - 2.0, STEP + 2.5, e, '出入平安', 1.4, 0.6);
      k.indoor = 0; housing();
      knots(k, f, a + 0.2, a + 2.4, OPEN - 0.25, d - 0.3, r);
      spinner(k, f, b - 0.5, STEP, -0.75, 0); spinner(k, f, a + 0.1, STEP, -0.8, 1); spinner(k, f, m + 0.6, STEP, -0.75, 3);
      rack(k, f, a + 0.8, STEP, -WAY + 0.6, 1.8, r);
      break;
    }
    case 'dollar': {
      strips(3);
      beyond(m - 1.1, m + 1.1, STEEL);
      const white = paint('#c8c6c2', 0.55);
      shelves(k, Lw, 0.5, depth - 0.6, STEP + 0.1, 0, 4, r, ['packs', 'jars'], white);
      shelves(k, Rw, 0.5, depth - 0.6, STEP + 0.1, 0, 4, r, ['packs', 'tins'], white);
      shelves(k, f, m - 1.2, m + 1.2, STEP, g0 - 2.8, 3, r, ['packs'], white, 0.4);
      shelves(k, f, a + 0.6, a + 1.9, STEP, g0 - 1.6, 3, r, ['packs', 'bottles'], white, 0.4);
      // Money changer counter in the front corner.
      counter(k, f, b - 1.6, b - 0.1, STEP, g0 - 0.3, paint('#3a3a3c'), STEEL, 1.0);
      k.use(board('#1e2022')); k.box(f, b - 1.5, STEP + 1.9, g0 - 1.0, b - 0.2, STEP + 2.5, g0 - 0.95, 29);
      k.sign(f, b - 1.45, STEP + 2.1, b - 0.25, STEP + 2.3, g0 - 0.94, 'CHULIA', '#c8a860', 0.4, 'condensed');
      k.indoor = 0; housing();
      blade(k, f, b - 0.2, STEP + 0.5, STEP + 2.75, 0.42, '#26262a', '#c8a860', 'MONEY CHANGER', { d0: -1.3 });
      k.use(DARK); k.box(f, b - 0.23, STEP, -1.12, b - 0.17, STEP + 0.5, -1.06, 15);
      spinner(k, f, a + 0.6, STEP, OUTQ, 3);
      break;
    }
    case 'stair': {
      // Stair up to the restaurant floor.
      const x0 = a + 0.1, x1 = b - 0.1;
      k.use(surf('granite', '#8e8a84', { rough: 0.6 }));
      for (let i = 0; i < 14; i++) k.box(f, x0, STEP, g0 - 1.0 - i * 0.28, x1, STEP + 0.18 * (i + 1), g0 - 0.72 - i * 0.28, 21);
      k.use(STEEL); k.rod(k.p(f, x0 + 0.05, STEP + 1, g0 - 0.8), k.p(f, x0 + 0.05, STEP + 3.3, g0 - 4.4), 0.03, 5);
      for (const i of [0, 6, 12]) k.rod(k.p(f, x0 + 0.05, STEP + i * 0.18, g0 - 0.85 - i * 0.28), k.p(f, x0 + 0.05, STEP + 1.05 + i * 0.18, g0 - 0.85 - i * 0.28), 0.02, 4);
      k.use(LACQUER); disc(k, f, m, STEP + 3.05, 0.34, e + 0.02);
      k.sign(f, m - 0.28, STEP + 2.95, m + 0.28, STEP + 3.15, e + 0.03, 'Yum Cha', '#e8dcc8', 0.4, 'serif');
      scroll(k, Lw, 0.3, STEP + 1.0, 0, '歡迎光臨', 0.5, 1.4);
      pendant(k, f, m, g0 - 0.8, H, 0.5, col, '#4a3a30');
      k.indoor = 0;
      break;
    }
    case 'cosmetics': {
      strips(3);
      const white = paint('#c4c0bc', 0.5);
      beyond(m - 1.0, m + 1.0, white);
      shelves(k, Lw, 0.5, depth - 0.6, STEP + 0.2, 0, 4, r, ['bottles', 'jars'], white, 0.42);
      shelves(k, Rw, 1.2, depth - 0.7, STEP + 0.2, 0, 3, r, ['packs', 'bottles'], white, 0.42);
      vitrine(k, f, m - 0.8, m + 0.8, STEP, g0 - 1.8, white, r, 'bottles');
      k.indoor = 0; housing();
      // Red ice-cream machine with a green side panel.
      vending(k, f, b - 1.1, STEP, -WAY + 0.05, '#9a3434', '');
      k.use(paint('#5e8a4a', 0.5)); k.side(f, b - 1.105, STEP + 0.05, STEP + 1.8, -WAY + 0.1, -WAY + 0.75, -1);
      knots(k, f, a + 0.1, b - 1.3, OPEN - 0.05, d + 0.1, r);
      spinner(k, f, a + 0.45, STEP, -1.2, 4); spinner(k, f, a + 1.1, STEP, -1.6, 1);
      break;
    }
    case 'fruit': {
      strips(2);
      beyond(a + 0.4, b - 0.4, DARK);
      stall(k, f, m, STEP, g0 - 2.4, 3.0, r);
      crates(k, f, a + 0.2, STEP, g0 - 1.2, 3, r); cartons(k, f, b - 0.8, STEP, g0 - 1.3, 3, r);
      k.indoor = 0;
      vending(k, f, a - 1.5, STEP, -WAY + 0.05, '#a03434', '');
      stall(k, f, a + 0.6, STEP, -WAY + 0.6, 2.0, r, '#a83434', true);
      stall(k, f, b - 1.7, STEP, -WAY + 0.6, 3.2, r, '#8a6444');
      durians(k, f, s0 + 0.7, STEP, -0.95, 5, r);
      cartons(k, f, s0 + 3.9, STEP, -0.9, 3, r, '#e2e0da');
      crates(k, f, b - 2.6, STEP, -0.95, 2, r, ['#3a4e6a']); crates(k, f, b - 1.9, STEP, -0.95, 1, r, ['#3e7a4a']);
      break;
    }
    default: {
      // Hotel entrance with a red lift lobby and a small shrine.
      const red = paint('#8e2c30', 0.5);
      k.use(red); k.rect(f, a + 0.6, STEP, a + 2.6, OPEN, e + 1.6);
      k.use(surf('plaster', wc)); k.box(f, a + 0.6, STEP, e, a + 2.6, H, e + 1.59, 12); k.rect(f, a + 0.6, OPEN, a + 2.6, H, e + 1.6);
      k.use(DARK); k.rect(f, a + 1.1, STEP, a + 2.1, STEP + 2.2, e + 1.61);
      k.use(STEEL); k.rect(f, a + 1.59, STEP, a + 1.61, STEP + 2.2, e + 1.62);
      k.use(lamp('#ff6040', 0.5, '#a04040')); k.rect(f, a + 1.4, STEP + 2.4, a + 1.8, STEP + 2.55, e + 1.62);
      k.use(surf('plaster', wc)); k.rect(f, a + 2.6, STEP, b, H, e + 1.6);
      k.use(board('#d8ccb8')); k.rect(f, a + 3.0, STEP + 1.4, a + 3.8, STEP + 2.6, e + 1.62);
      k.sign(f, a + 3.1, STEP + 1.6, a + 3.7, STEP + 2.4, e + 1.63, '飲茶', '#5a3a30', 0.2, 'serif', 600, true);
      k.use(red); k.box(f, a, STEP + 0.2, g0 - 1.2, a + 0.15, STEP + 1.1, g0 - 0.6, 9);
      k.indoor = 0;
      shrine(k, f, b - 0.7, STEP, -WAY + 0.5);
      for (let i = 0; i < 20; i++) { const w = (b - a) / 20; k.use(cloth(i % 2 ? '#a8a29c' : '#3e3a3a')); k.box(f, a + i * w, OPEN - 0.25, d, a + (i + 1) * w, OPEN, d + 0.03, 1); }
    }
  }
  k.indoor = 0;
  const lvl = u.kind === 'cosmetics' ? 0.7 : 0.85;
  k.light(k.p(f, m, H - 0.6, g0 - 1.4), col, lvl, 7);
  k.light(k.p(f, m, H - 0.6, e + 1.5), col, lvl * 0.75, 6);
}

/** Short grey blind hung inside the walkway. */
function awningInner(k: Kit, f: HeroFrame, a: number, b: number, d: number) {
  k.use(cloth('#b4b0a8'));
  for (const sg of [1, -1]) k.quadT(k.p(f, a + 0.2, OPEN - 0.45, d + 0.7), k.p(f, b - 0.2, OPEN - 0.45, d + 0.7), k.p(f, b - 0.2, OPEN, d), k.p(f, a + 0.2, OPEN, d), dir(f, 0, sg, sg));
}
