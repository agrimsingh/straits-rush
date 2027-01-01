// Night lighting of each house, the few lit windows of its tenants and the life on the five-foot way.
import type { Win } from './facade';
import { opening, WALK } from './ground';
import { ALL, arc, art, glow, hash, lamp, M, mixHex, mod, TUNE } from './kit';
import type { Hex, Pen, Vec3 } from './kit';
import { aframe, batten, bench, cafeTable, canopy, cctv, chair, crates, durianRack, flood, flowers, hanger, lantern, meter, out, parasol, plant, rack, uplight } from './props';
import type { Blade } from './props';
import type { Storey, Unit } from './units';

interface Night {
  /** Wall light pattern, its strength and colour. */
  wall: string; g: number; c: Hex;
  /** Room behind the windows and the colour of its light. */
  room: string; tint: Hex;
  /** Per storey, one letter a window: o open, s sheer curtain, l light through louvres, . dark. */
  win: string[];
  lv?: number;
  /** Small uplights at the foot of the pilasters. */
  up?: boolean;
  /** First-floor windows in the bolder dressing. */
  more?: string;
}

const WARM = '#ffd4a4', GOLD = '#ffc48a', NEUT = '#ffe6cc', COOL = '#e8eeff';
/**
 * Night photos of Smith Street show light from the shopfronts and about one upper window in ten lit, with the
 * shutters mostly closed. The lit rooms belong to the tenants upstairs: associations, Soundclash and guest rooms.
 */
const NIGHTS: Record<number, Night> = {
  5: { wall: 'w_flood', g: 0.36, c: GOLD, room: 'u_assoc', tint: GOLD, win: ['.o.', '.l.'], more: 'lo.' },
  7: { wall: 'w_flood', g: 0.36, c: WARM, room: 'u_studio', tint: WARM, win: ['o.s', '.l.'], lv: 0.8, more: 'o.o' },
  9: { wall: 'w_old', g: 0.3, c: WARM, room: 'u_assoc', tint: NEUT, win: ['.o'], more: 'lo' },
  11: { wall: 'w_cone', g: 0.3, c: GOLD, room: 'u_dine', tint: WARM, win: ['..o', '.l.'], up: true, more: 'o.o' },
  13: { wall: 'w_cone', g: 0.3, c: GOLD, room: 'u_assoc', tint: NEUT, win: ['.o.', '...'], up: true, more: '.ol' },
  15: { wall: 'w_cone', g: 0.28, c: NEUT, room: 'u_studio', tint: WARM, win: ['..l', '...'], up: true, more: 'o.l' },
  17: { wall: 'w_cone', g: 0.32, c: WARM, room: 'u_dine', tint: GOLD, win: ['l..', '..l'], up: true, more: 'o.o' },
  19: { wall: 'w_cone', g: 0.3, c: NEUT, room: 'u_hotel', tint: WARM, win: ['...', '...'], up: true, more: '.s.' },
  21: { wall: 'w_cone', g: 0.26, c: NEUT, room: 'u_hotel', tint: GOLD, win: ['...', '...'], up: true, more: 'l..' },
  23: { wall: 'w_cone', g: 0.26, c: WARM, room: 'u_studio', tint: '#ffc0a8', win: ['.o.', '...'], up: true, more: 'o.s' },
  25: { wall: 'w_cone', g: 0.26, c: NEUT, room: 'u_hotel', tint: WARM, win: ['..s', '...'], up: true, more: 'o.s' },
  27: { wall: 'w_cone', g: 0.28, c: WARM, room: 'u_hotel', tint: GOLD, win: ['.o.', 'l..'], up: true, more: 'o.o' },
  29: { wall: 'w_cone', g: 0.28, c: GOLD, room: 'u_hotel', tint: WARM, win: ['o.l', '.s.'], up: true, more: 'o.o' },
};
export const nightOf = (u: Unit) => NIGHTS[u.no];

/** One storey with its tenants' windows lit. */
export function opened(u: Unit, s: Storey, f: number): Storey {
  const n = NIGHTS[u.no], pat = TUNE.bold && !f && n?.more ? n.more : n?.win[f]; if (!pat) return s;
  const lit: number[] = [];
  const each = Array.from({ length: s.n }, (_, i): Partial<Win> => {
    const prev = s.each?.[i] ?? {}, seed = u.no * 7 + f * 13 + i, ch = pat[i] ?? '.', lv = (n.lv ?? 1) * (0.85 + hash(seed, 4) * 0.25) * (f ? 0.85 : 1);
    lit.push(ch === '.' ? 0 : Math.round(lv * 10) / 10);
    if (ch === '.') return prev;
    const door = s.door !== undefined && i === 1, leaf = prev.leaf ?? (door ? s.doorWin?.leaf : undefined) ?? s.win.leaf;
    const base = { ...prev, deep: n.room, tint: n.tint };
    if (ch === 'l' && s.win.kind === 'shutter' && leaf !== 'solid') return { ...base, leak: 'slit', open: 0 };
    // the near leaf folds back so the room shows from the approach
    const tall = door || s.sill < 0.6;
    return { ...base, leak: ch === 's' || ch === 'l' ? 'sheer' : undefined, recess: 0.12, open: [2.9, 2.3 + hash(seed, 1) * 0.5], rail: tall && !f ? mixHex(s.win.frame, '#3a2c24', 0.6) : undefined, bars: [2, 3] };
  });
  return { ...s, each, lit };
}

const extra = (s: number, tile: string, bg: Hex): Blade => ({ s, h: 4.7, w: 0.8, t: 2.4, gap: 0.55, bg, fg: '#ffffff', text: '', tile, glow: 0.65 });
const EXTRA: Record<number, Blade> = { 17: extra(4.8, 'b_whisk', '#24346e'), 19: extra(4.8, 'b_durian', '#26301c'), 29: extra(4.9, 'b_kopi', '#5a2c1c') };
export const bladesOf = (u: Unit): Blade[] => (TUNE.bold && EXTRA[u.no] ? [...u.blades, EXTRA[u.no]] : u.blades);

/** String of festoon bulbs sagging between two points. */
function festoon(k: Pen, a: Vec3, b: Vec3, sag: number) {
  const md = mod(k.m, 'bulb', (q) => { q.use(lamp('#ffc878', 2.2)); q.lathe(0, -0.1, 0, [[0.005, 0], [0.05, 0.05], [0.01, 0.1]], 4); });
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(3, Math.round(len / 0.45));
  const P = (i: number): Vec3 => { const t = i / n; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; };
  k.use(M.iron); for (let i = 0; i < n; i++) k.tube(P(i), P(i + 1), 0.012, 3);
  for (let i = 1; i < n; i++) k.place(md, ...P(i));
}

const seats = (k: Pen, x: number, d: number, col: Hex, top: Hex = '#dcd8d0', kind: 'slat' | 'wood' | 'stool' = 'slat', n = 3) => {
  cafeTable(k, x, WALK, d, top, true);
  const at: [number, number, number][] = [[-0.58, 0, 1.5708], [0.58, 0, -1.5708], [0, -0.58, Math.PI], [0, 0.55, 0]];
  for (let i = 0; i < n; i++) chair(k, x + at[i][0], WALK, d + at[i][1], at[i][2], col, kind, true);
  k.use(out('paint', '#f0ece4', 0.2)); k.cyl(x + 0.1, d + 0.05, 0.045, WALK + 0.75, WALK + 0.86, 6); k.cyl(x - 0.1, d - 0.08, 0.1, WALK + 0.75, WALK + 0.77, 8);
};

/** Boon Tong Kee's checked tables on the walkway. */
function checked(k: Pen, x: number, d: number, w = 0.8) {
  k.use(art('check', { glow: 0.35, glowColor: '#f4f4ff', wear: 0 })); k.box(x - w / 2, WALK + 0.45, d - 0.4, x + w / 2, WALK + 0.76, d + 0.4, 29);
  k.use(M.iron); for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(x + i * (w / 2 - 0.05) - 0.02, WALK, d + j * 0.35 - 0.02, x + i * (w / 2 - 0.05) + 0.02, WALK + 0.45, d + j * 0.35 + 0.02, 13);
  chair(k, x - w / 2 - 0.3, WALK, d, 1.5708, '#c8b48a', 'soft', true); chair(k, x + w / 2 + 0.3, WALK, d, -1.5708, '#c8b48a', 'soft', true);
  chair(k, x, WALK, d - 0.68, Math.PI, '#c8b48a', 'soft', true);
  k.use(out('paint', '#f0ece4', 0.2)); k.cyl(x + 0.15, d + 0.1, 0.11, WALK + 0.76, WALK + 0.78, 8); k.cyl(x - 0.15, d - 0.1, 0.04, WALK + 0.76, WALK + 0.87, 6);
}

/** Upright light box on a plinth, turned toward oncoming traffic. */
function lightbox(k: Pen, s: number, d: number, tile: string, ang = 1.0, w = 0.85, t = 1.45, foot = 0.3, g = TUNE.poster) {
  const F = k.turn(s, d, ang, w, WALK);
  F.use(out('paint', '#2e2c2c')); F.box(0.1, 0, -0.15, w - 0.1, 0.06, 0.15, 29);
  for (const x of [0.15, w - 0.15]) F.box(x - 0.03, 0.06, -0.03, x + 0.03, foot, 0.03, 13);
  F.box(-0.04, foot - 0.04, -0.06, w + 0.04, foot + t + 0.04, 0.06, ALL);
  F.use(glow(tile, g, '#fff6ec', { indoor: 0.2 })); F.rect(0, foot, w, foot + t, 0.065);
}

/** Whiskdom's striped sampling cart. */
function cart(k: Pen, x: number, d: number) {
  const w = 1.5, F = k.turn(x, d, 0.95, w, WALK);
  F.use(out('paint', '#e4e4e0', 0.2)); F.box(0, 0.2, -0.7, w, 0.95, 0, ALL);
  F.use(out('paint', '#2c48b4', 0.25)); F.rect(0.1, 0.4, w - 0.1, 0.75, 0.005);
  F.use(M.iron); F.tube([0.4, 0.25, -0.02], [0.4, 0.25, 0.04], 0.25, 12);
  F.use(out('paint', '#e4e4e0', 0.2)); for (const [a, b] of [[0.04, -0.04], [w - 0.04, -0.04], [0.04, -0.66], [w - 0.04, -0.66]]) F.box(a - 0.02, 0.95, b - 0.02, a + 0.02, 2.1, b + 0.02, 13);
  F.use(out('paint', '#e4e4e0', 0.2)); F.box(0.2, 0.95, -0.6, w - 0.2, 1.4, -0.05, 60);
  F.use(glow('bakery', 0.6)); F.rect(0.2, 0.95, w - 0.2, 1.4, -0.05);
  canopy(F, -0.1, w + 0.1, 2.5, -0.75, 1.0, 'stripe', 0.4);
  F.use(lamp('#fff0dc', 0.9)); F.flat(0.3, w - 0.3, -0.4, -0.3, 2.2, true);
}

/** White arched floor lamp over the cafe tables. */
function arcLamp(k: Pen, x: number, d: number, ang = 0.9) {
  const F = k.turn(x, d, ang, 1.6, WALK);
  F.use(out('paint', '#ecebe6', 0.25));
  F.pipe([[0, 0, 0], ...arc(0.8, 1.6, 0.8, Math.PI, 0.5, 7).map(([a, b]): Vec3 => [a, b, 0])], 0.025, 5, 0.05);
  F.cyl(0, 0, 0.2, 0, 0.03, 10);
  const e = arc(0.8, 1.6, 0.8, Math.PI, 0.5, 7)[7];
  F.lathe(e[0], e[1] - 0.2, 0, [[0.28, 0], [0.04, 0.2]], 10);
  F.use(lamp('#ffe8c8', 1.0)); F.lathe(e[0], e[1] - 0.21, 0, [[0, 0], [0.26, 0.01]], 10);
}

/** Stack of yellow plastic crates. */
function yellowCrates(k: Pen, x: number, d: number) {
  for (let i = 0; i < 3; i++) { k.use(out('paint', i % 2 ? '#e0b820' : '#f0c828', 0.2)); k.box(x - 0.3, WALK + i * 0.3, d - 0.22, x + 0.3, WALK + i * 0.3 + 0.28, d + 0.22, 29); }
}

export function street(k: Pen, u: Unit) {
  const W = k.w, y = WALK, ceil = u.gf - 0.25, [a, b, h, d] = opening(W, u.shop);
  const hang = (tile: string, x = W - 1.0, z = -1.05) => hanger(k, x, ceil, z, tile, 1.2, 0.55, 0.6, 0.5);
  // boards stand near the street edge in the right half of each bay, clear of the pier in front
  const stand = (tile: string, x = 3.2, z = -0.3, t = 1.3) => aframe(k, x, y, z, tile, 1.0, t);
  if (NIGHTS[u.no].up) for (const x of [0.75, W - 0.75]) uplight(k, x, u.gf + 0.12);
  switch (u.no) {
    case 5:
      flood(k, 1.9, u.gf + 0.2); flood(k, 3.3, u.gf + 0.2); cctv(k, 4.6, u.gf + 0.5);
      plant(k, 0.8, y, -1.9, 1.2);
      lightbox(k, 4.2, -0.7, 'm_opera', 0.9, 0.7, 1.2, 0.3, 0.55);
      break;
    case 7:
      flood(k, 1.95, u.gf + 0.2); flood(k, 3.4, u.gf + 0.2); cctv(k, 1.0, u.gf + 0.5);
      meter(k.sub(0, -2.3, 1, -2.3), 0.75, 1.3, 3.6);
      k.use(out('paint', '#d86a2a', 0.2)); k.box(1.85, y, -1.75, 2.15, y + 0.04, -1.45, 29); k.cyl(2.0, -1.6, 0.12, y + 0.04, y + 0.7, 8, 0.03);
      for (const x of [1.0, 2.7, 4.3]) { k.use(lamp('#ffd8a8', 1.2)); k.box(x - 0.08, ceil - 0.12, -2.15, x + 0.08, ceil - 0.06, -2.0, 47); }
      batten(k, W * 0.55, ceil - 0.15, -1.2, '#ffdcb0');
      break;
    case 9:
      seats(k, 2.6, -1.0, '#d8b040', '#3a6ab0');
      yellowCrates(k, W - 0.8, -0.8); yellowCrates(k, W - 0.8, -1.35);
      plant(k, 1.0, y, -1.6, 1.3, '#6a6a68', 1);
      batten(k, 3.6, ceil - 0.15, -1.3, '#ffdcb0');
      flood(k, 2.8, u.gf + 0.45);
      // the warm uplight on the pier beside no. 11
      k.light(W - 0.2, 0.4, 0.5, '#ffc070', 0.8, 4, { dir: [0, 1, -0.3], cone: 0.7, spill: false });
      break;
    case 11:
      // black banner hung in the mouth of the shop
      { const F = k.turn(b - 0.6, d + 0.15, 0.8, 0.95); F.use(glow('banner', 0.6, '#fff0e0', { indoor: 0.3 })); F.rect(0, h - 0.6, 0.95, h + 0.03); F.use(out('paint', '#16141a')); F.back(0, h - 0.6, 0.95, h + 0.03, -0.01); }
      checked(k, 2.0, -1.0, 1.0); checked(k, 3.8, -1.1);
      if (TUNE.bold) stand('m_btk2', 4.5, -0.3, 1.1);
      batten(k, 2.2, ceil, -1.2, '#e8f0ff', false); batten(k, 3.6, ceil, -1.2, '#e8f0ff', false);
      break;
    case 13:
      checked(k, 2.4, -1.0);
      stand('m_btk', 3.7, -0.3, 1.25);
      break;
    case 15:
      cart(k, 1.8, -0.7);
      seats(k, 3.8, -1.1, '#3a62c8', '#dcd8d0', 'slat', 3);
      arcLamp(k, 3.9, -0.9, 0.7);
      break;
    case 17:
      flowers(k, a + 0.4, y, d + 0.3);
      seats(k, 2.0, -1.1, '#3a62c8', '#dcd8d0', 'slat', 3);
      seats(k, 3.6, -1.2, '#3a62c8', '#dcd8d0', 'slat', 2);
      arcLamp(k, 3.6, -0.8, 0.9);
      if (TUNE.bold) stand('m_whisk', 2.9, -0.25, 1.1);
      break;
    case 19:
      // the durian stall fills the walkway
      durianRack(k.turn(2.3, -0.6, 0.8, 2.0), 0, 2.0, y, 0);
      festoon(k, [1.4, 2.9, -0.6], [3.2, 2.9, -0.6], 0.2);
      crates(k, 3.7, y, -1.3, 3, 19); crates(k, 4.35, y, -1.3, 3, 20);
      stand('m_durian2', 3.4, -0.35, 1.1); stand('m_durian', 4.1, -0.45, 1.1);
      batten(k, 1.8, ceil, -1.2, '#f4f6ff', false); batten(k, 3.4, ceil, -1.2, '#f4f6ff', false);
      break;
    case 21:
      bench(k, W - 0.4, y, -0.9, 0.8, -1.5708, '#8a4a34');
      seats(k, 1.9, -1.2, '#8a5a40', '#c08048', 'wood', 2);
      stand('m_gelato', 3.2, -0.3, 1.25); stand('m_gelato2', 4.0, -0.35, 1.25);
      break;
    case 23:
      hang('h_kebaya');
      rack(k, 2.4, y, -1.1, 'rail', [0, 0, 1, 1], 1.1, 1.6, 1.0, 0);
      stand('m_kebaya', 3.6, -0.3);
      lantern(k, 1.3, ceil, -0.7, 'round', '#c03a30', 0.2, 0.3);
      break;
    case 25:
      hang('h_sanrio', W - 0.8);
      rack(k, 2.0, y, -1.1, 'toys', [0, 0, 1, 1], 1.0, 1.4, 1.0);
      stand('m_sanrio', 3.3, -0.3);
      batten(k, 2.4, ceil, -1.2, '#fff8f0', false);
      break;
    case 27:
      hang('h_clam');
      rack(k, 2.6, y, -1.2, 'tank', [0, 0, 1, 1], 1.5, 1.3, 1.0, 0);
      stand('m_clam', 4.0, -0.3);
      break;
    case 29:
      hang('h_kopi');
      lightbox(k, 2.6, -0.4, 'm_kopi', 1.0, 0.9, 1.35);
      parasol(k, 3.9, y, -1.0, '#ece6da', 0.95);
      plant(k, 1.2, y, -1.5, 1.4, '#d8d4cc', 2);
      break;
  }
  if (u.no > 9 && u.no % 4 === 3) cctv(k, 0.6, u.gf + 0.35);
}
