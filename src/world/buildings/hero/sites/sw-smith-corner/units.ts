// The nine fronts, each described from the December 2026 photographs.
import type { HeroRoom } from '../../api';
import { awning, bamboo, bin, casement, course, disc, emblem, festoon, hood, HORSE, parapet, pier, pipe, plant, room, say, spot, stepped } from './facade';
import type { Casement } from './facade';
import { sevenBand, WALK } from './ground';
import type { Shop } from './ground';
import { arc, art, board, glowSign, joinery, lime, M, mute, paint, plaster, S, shadeHex } from './kit';
import type { Hex, HeroSurface, Pen, Vec2 } from './kit';
import { blade, cctv, shutters } from './props';

export interface Unit {
  no: number; s0: number; s1: number;
  wall: Hex; side: Hex;
  /** Where the upper wall starts, its top under the parapet or eave, and the highest point. */
  base: number; top: number; peak: number;
  /** Eave overhang; 0 means a parapet front. */
  eave: number;
  /** Roof: front eave height, ridge height, span of the pitched block, depth of the plot. */
  roof: [number, number, number, number];
  /** Raised clerestory over the ridge. */
  jack?: Hex;
  /** Two-tier roof: a lower skirt, then a red riser under the upper slope. */
  tier?: boolean;
  shop: Shop;
  /** Windows as [s0, h0, s1, h1] and their joinery, also used at LOD2. */
  win: Hex;
  front(k: Pen, u: Unit, wall: HeroSurface): void;
}

const shop = (o: Partial<Shop> & Pick<Shop, 'head' | 'pier' | 'room'>): Shop => ({ way: 2.2, ceil: '#b8b4ac', floor: '#8a5a4a', light: '#ffd8b0', kelvin: 3200, power: 0.45, ...o });
const MAROON = '#7e4448', GREY = '#9a9c9a';
const raised = (c: Hex, glow: number): HeroSurface => S('paint', mute(c, 0.08), { glow, glowColor: c, rough: 0.6, wear: 0.05, detail: 0.2 });

/** Upper wall with its windows cut out. */
function face(k: Pen, u: Unit, wall: HeroSurface, holes: [number[], Casement, number?][], kind: HeroRoom = 'home', a = 0, b = k.w, d = 0) {
  k.use(wall); k.wall(a, u.base, b, u.top, holes.map((h) => h[0]), d);
  holes.forEach(([o, c, lit], i) => casement(k, o, c, wall, { ...room(u.no * 7 + i, lit ?? 0, kind, 3000 + i * 200), reflect: 0.55 + i * 0.1 }, d));
}
const pair = (W: number, w: number, gap: number, h0: number, h1: number) => [[W / 2 - gap / 2 - w, h0, W / 2 - gap / 2, h1], [W / 2 + gap / 2, h0, W / 2 + gap / 2 + w, h1]];
const near = (k: Pen) => k.lod === 0;

export const UNITS: Unit[] = [
  {
    no: 264, s0: 0, s1: 5.11, wall: '#e2dccb', side: '#cfcabb', base: 3.1, top: 7.6, peak: 8.6, eave: 0, roof: [7.5, 9.3, 10, 14.7], jack: '#cfc8b8', win: '#c4808e',
    shop: shop({ head: 2.85, pier: '#3f9a52', room: 'cafe', light: '#f4f0e4', kelvin: 4000 }),
    front(k, u, wall) {
      const W = k.w, c: Casement = { col: u.win, leaves: 4, rows: 4, recess: 0.14 };
      face(k, u, wall, [[[1.05, 4.0, W - 1.05, 5.2], { ...c, sill: 0 }], [[1.1, 6.15, W - 1.1, 7.3], c]]);
      parapet(k, [[0, 8.1], ...arc(W / 2, 8.1, 1.15, Math.PI, 0, 10, 0.5), [W, 8.1]], u.top, wall, null);
      course(k, 0.3, W - 0.3, 3.98, 0.12, 0.12, wall);
      course(k, 0, W, 3.2, 0.15, 0.12, wall);
      awning(k, 0.35, W - 0.3, 2.95, 0.8, '#7a3038', { drop: 0.3, val: 0.26, band: '#e4e0d8' });
      blade(k, { s: 0.25, h: 4.0, w: 0.75, t: 3.2, bg: '#26262a', fg: '#c8a860', text: '泰山药行', sub: 'THYE SHAN', font: 'serif', tile: 'b264', glow: 0.3, edge: '#8a8c90' });
      if (!near(k)) return;
      pipe(k, W - 0.3, 3.2, 8.0, '#d8d2c2'); k.use(wall); k.lathe(W - 0.3, 7.95, 0.12, [[0.06, 0], [0.16, 0.15], [0.16, 0.22], [0, 0.24]], 10);
      pipe(k, 0.6, 3.2, 8.0, '#d8d2c2');
      bin(k, 0.8, WALK, -0.95, 0.2);
    },
  },
  {
    no: 262, s0: 5.11, s1: 10.53, wall: '#565c64', side: '#8e9090', base: 3.2, top: 8.25, peak: 8.5, eave: 0, roof: [7.9, 9.6, 11, 25.2], jack: '#c8c4bc', win: '#9a5a60',
    shop: shop({ head: 3.1, pier: '#8e9290', room: 'restaurant', light: '#ffc890', kelvin: 2900, power: 1.3, live: true, spill: true }),
    front(k, u, wall) {
      const W = k.w, fr = plaster('#9a9c98', 0.3), c: Casement = { col: u.win, leaves: 2, rows: 4, transom: 0.45, grille: 2, recess: 0.18, sill: 0 };
      face(k, u, wall, pair(W, 1.05, 1.25, 4.6, 6.3).map((o, i) => [o, c, i ? 0.35 : 0.25]), 'restaurant', 0, W, -0.15);
      pier(k, 0, 0.4, u.base, 8.5, fr, 0.08); pier(k, W - 0.4, W, u.base, 8.5, fr, 0.08);
      k.use(fr); k.box(0.4, u.top, -0.4, W - 0.4, 8.5, 0.08, 51);
      // staggered yellow brush characters painted across the lower field
      k.use(glowSign('w262', 1.1, '#ff9020')); k.rect(0.4, 3.2, W - 0.4, 4.6, -0.145);
      awning(k, 0.4, W - 0.4, 3.25, 0.85, '#2e2e30', { drop: 0.4, val: 0.24, top: 'aw262', front: 'va262', edge: '#eeece6' });
      blade(k, { s: 0.2, h: 3.7, w: 0.7, t: 2.6, bg: '#242428', fg: '#c8a050', text: '串烧工坊', sub: 'BBQ BOX', font: 'serif', tile: 'b262', glow: 1.4, edge: '#9a9ca0' });
      if (near(k)) bin(k, W - 0.75, WALK, -0.9, -0.2);
    },
  },
  {
    no: 260, s0: 10.53, s1: 15.69, wall: '#dcdcd6', side: '#b4b4b0', base: 3.5, top: 7.7, peak: 8.6, eave: 0, roof: [7.6, 9.3, 11, 25.2], win: '#8a5054',
    shop: shop({ head: 3.45, pier: '#8e9090', room: 'shop', light: '#ffd0a0', kelvin: 3000, power: 1.1, spill: true }),
    front(k, u, wall) {
      const W = k.w, g = plaster(GREY, 0.35), c: Casement = { col: u.win, leaves: 6, rows: 1, recess: 0.14, sill: 0 };
      face(k, u, wall, [[[1.15, 4.85, W - 1.15, 5.95], c]], 'shop');
      parapet(k, stepped(W, [[W / 2 - 0.2, 8.0], [1.3, 8.6]]), u.top, wall, g);
      pier(k, 0, 0.35, u.base, 8.45, g, 0.1);
      hood(k, 0.95, W - 0.95, 6.12, 0.45, '#8a5458');
      const R = '#b45e60';
      say(k, 1.35, 6.55, 2.95, 7.0, 0.07, '中國汾酒', R, 0.35, 'serif');
      say(k, 3.05, 6.8, 3.8, 7.0, 0.07, 'CHINA', R, 0.35, 'serif'); say(k, 3.05, 6.55, 3.85, 6.78, 0.07, 'FENJIU', R, 0.35, 'serif');
      emblem(k, disc(0, 0, 0.5, 10), 1.45, 3.95, 0.28, 0.28, raised(R, 0.2));
      say(k, 1.65, 3.81, 3.9, 4.09, 0.07, '汾酒新加坡体验中心', R, 0.35, 'serif');
      blade(k, { s: 0.2, h: 3.6, w: 0.6, t: 1.7, bg: '#dcd8d0', fg: '#3a3430', text: '汇集中国原产', sub: 'CHINA', font: 'serif', tile: 'b260', glow: 0.7, edge: '#b0aca4' });
      if (!near(k)) return;
      k.use(g); k.rect(1.2, 6.38, 4.0, 6.42, 0.01);
      k.light(1.5, 3.8, 2.0, '#e4ecff', 1.6, 8, { dir: [0.3, 0.7, -1], cone: 0.9, spill: true, live: true });
    },
  },
  {
    no: 258, s0: 15.69, s1: 21.16, wall: '#d08a62', side: '#a8a8a4', base: 4.1, top: 7.3, peak: 8.6, eave: 0, roof: [7.3, 9.0, 11, 25.2], win: '#a06468',
    shop: shop({ head: 2.85, pier: '#d8d0c0', room: 'cafe', light: '#ffd8a8', kelvin: 2900 }),
    front(k, u, wall) {
      const W = k.w, g = plaster(GREY, 0.35), c: Casement = { col: u.win, leaves: 8, rows: 4, transom: 0.4, recess: 0.14, sill: 0 };
      face(k, u, wall, [[[0.75, 4.25, W - 0.75, 6.05], c]], 'cafe');
      parapet(k, stepped(W, [[W / 2 - 0.2, 7.55], [1.9, 8.0], [1.25, 8.45]]), u.top, wall, g);
      pier(k, 0, 0.4, 0.12, 8.4, g, 0.1); pier(k, W - 0.4, W, 0.12, 8.4, g, 0.1);
      emblem(k, [[-0.5, 0.3], [-0.2, 0.5], [0.2, 0.5], [0.5, 0.3], [0.3, -0.1], [0, -0.5], [-0.3, -0.1]], W / 2, 8.4, 0.45, 0.75, g, 0, 0.14);
      hood(k, 0.55, W - 0.55, 6.22, 0.4, '#8a5054'); course(k, 0.4, W - 0.4, 4.25, 0.15, 0.14, plaster('#8a5054', 0.3));
      emblem(k, HORSE, 1.25, 7.05, 1.15, 0.85, raised('#ecebe6', 2.4));
      say(k, 2.0, 6.6, 4.6, 7.55, 0.08, '馬茶業', '#f0eeea', 3.2, 'serif');
      if (near(k)) k.light(W / 2, 7.0, 0.8, '#c8d8ff', 0.5, 4, { dir: [0, 0, -1], cone: 1.3, spill: false });
      // cream fascia
      k.use(plaster('#ece6d4', 0.2)); k.box(0.4, 2.85, 0, W - 0.4, 4.1, 0.06, 48);
      k.use(art('calendar', { glow: 0.12, glowColor: '#fff0dc', rough: 0.7 })); k.rect(0.4, 2.85, W - 0.4, 4.1, 0.06);
      awning(k, 0.45, W - 0.45, 2.95, 0.9, '#d8ccb4', { drop: 0.35, val: 0.2, d: 0.06 });
      if (!near(k)) return;
      pipe(k, 0.2, 0.12, 6.6, '#8e9090', 0.18);
      bin(k, W - 0.75, WALK, -0.9, 0.15);
    },
  },
  {
    no: 256, s0: 21.16, s1: 26.55, wall: '#a8a8a4', side: '#a4a4a0', base: 2.9, top: 7.1, peak: 7.1, eave: 0.9, roof: [7.1, 9.9, 11, 25.2], tier: true, win: MAROON,
    shop: shop({ head: 2.85, pier: '#9a9a98', room: 'shop', light: '#ffd8a8', power: 0.15 }),
    front(k, u, wall) {
      const W = k.w, c: Casement = { col: u.win, leaves: 2, rows: 4, recess: 0.16, trim: u.win, trimW: 0.15, sill: 0 };
      face(k, u, wall, pair(W, 1.1, 1.2, 4.45, 6.0).map((o) => [o, c]));
      course(k, 0, W, 4.0, 0.08, 0.1, wall);
      if (!near(k)) return;
      festoon(k, [0.3, 3.45, 0.08], [W - 0.3, 3.45, 0.08], 0.12, 14);
      
      bamboo(k, W - 1.3, WALK, -0.7, 2.7); bamboo(k, 1.2, WALK, -1.2, 2.2);
      plant(k, 0.8, WALK, -0.6, 1.2, '#8a5440', 0); plant(k, 3.3, WALK, -0.5, 1.0, '#a06048', 1); plant(k, W - 0.6, WALK, -1.4, 1.2, '#6a6a60', 2);
      // rows of small white stone figures on a low stand
      k.use(S('concrete', '#b8b4ac', { wear: 0.4 })); k.box(1.5, WALK, -1.0, 2.8, 0.45, -0.3, 31); k.box(1.5, 0.45, -1.0, 2.8, 0.7, -0.65, 31);
      k.use(S('limestone', '#d8d4ca', { wear: 0.2, rough: 0.8 }));
      for (let r = 0; r < 2; r++) for (let i = 0; i < 5; i++) k.lathe(1.65 + i * 0.25, 0.45 + r * 0.25, -0.47 - r * 0.35, [[0.1, 0], [0.11, 0.1], [0.07, 0.18], [0.09, 0.24], [0.07, 0.3], [0, 0.33]], 8);
      for (const x of [3.0, 3.35]) k.lathe(x, WALK, -1.1, [[0.12, 0], [0.16, 0.3], [0.1, 0.8], [0.14, 1.0], [0.06, 1.1], [0.09, 1.2], [0, 1.32]], 10);
    },
  },
  {
    no: 254, s0: 26.55, s1: 32.02, wall: '#b0b2ae', side: '#a4a6a2', base: 2.9, top: 7.9, peak: 8.4, eave: 0, roof: [8.2, 9.9, 11, 25.2], win: '#8a4c50',
    shop: shop({ head: 2.85, pier: '#a0a2a0', room: 'shop', light: '#fff0e0', kelvin: 4000, power: 0.15 }),
    front(k, u, wall) {
      const W = k.w, fr = plaster('#a4a6a2', 0.35), c: Casement = { col: u.win, leaves: 2, rows: 4, recess: 0.2, sill: 0 };
      face(k, u, wall, pair(W, 1.15, 1.25, 4.6, 6.2).map((o) => [o, c]), 'home', 0, W, -0.12);
      pier(k, 0, 0.55, u.base, 8.4, fr, 0.06); pier(k, W - 0.55, W, u.base, 8.4, fr, 0.06);
      k.use(fr); k.box(0.55, u.top, -0.4, W - 0.55, 8.4, 0.06, 51);
      // yellow fascia
      k.use(board('#e0a83a', 0.1)); k.box(0.45, 3.0, -0.12, W - 0.45, 4.3, 0.08, 60);
      k.use(art('harry', { glow: 0.06, glowColor: '#fff0dc', rough: 0.6 })); k.rect(0.45, 3.0, W - 0.45, 4.3, 0.08);
      awning(k, 0.45, W - 0.45, 2.98, 0.85, '#6a3036', { drop: 0.3, val: 0.1, edge: '#e8e6e0' });
      blade(k, { s: 0.25, h: 4.1, w: 0.65, t: 2.5, bg: '#e4e2dc', fg: '#2e3e6a', text: 'TAILORS', font: 'serif', tile: 'b254', glow: 0.3, edge: '#a0a0a0' });
      if (!near(k)) return;
      spot(k, 1.6, 4.4, 0.4, '#b8a050'); spot(k, 3.9, 4.4, 0.4, '#b8a050'); spot(k, 0.3, 8.0, 0.7); spot(k, W - 0.3, 8.0, 0.7);
      pipe(k, 0.15, 0.12, 7.2, '#9a9c9a', 0.15); pipe(k, W - 0.15, 0.12, 7.2, '#9a9c9a', 0.15);
      
    },
  },
  {
    no: 252, s0: 32.02, s1: 37.44, wall: '#aeaeaa', side: '#6e747c', base: 3.4, top: 7.2, peak: 7.2, eave: 0.9, roof: [7.2, 10.0, 11, 25.2], tier: true, win: MAROON,
    shop: shop({ head: 3.35, pier: '#7a7e84', room: 'shop', light: '#f0f4ff', kelvin: 5000, power: 1.1, live: true, spill: true, pw: 0.35 }),
    front(k, u, wall) {
      const W = k.w, o = [0.8, 4.6, W - 0.8, 6.6], c: Casement = { col: u.win, leaves: 6, rows: 2, transom: 0.5, recess: 0.14, sill: 0 };
      face(k, u, wall, [[o, c, 0.15]], 'cafe');
      course(k, 0.6, W - 0.6, 4.6, 0.12, 0.12, plaster(MAROON, 0.3)); course(k, 0, W, 3.75, 0.2, 0.1, wall);
      sevenBand(k, 0.35, W - 0.35, 2.95, 3.55, 0.1, 0.7);
      // square projecting sign
      blade(k, { s: 0.35, h: 4.0, w: 0.7, t: 0.7, gap: 0.3, bg: '#e8e8e4', fg: '#1e7a50', text: '7', tile: 'seven', bgGlow: 0.7, edge: '#3a7a5a' });
      if (!near(k)) return;
      // white outline doodles on the glass
      k.use(paint('#e4e4e0', { rough: 0.6 }));
      const p = (o[2] - o[0] - 0.14) / 6;
      for (const [i, j] of [[0, 0], [2, 1], [4, 1], [5, 0], [1, 1]]) {
        const cx = o[0] + 0.07 + (i + 0.5) * p, cy = 4.67 + (j + 0.5) * 0.69, pts: Vec2[] = Array.from({ length: 21 }, (_, n) => { const g = (n / 20) * 6.2832, r = 0.13 + 0.06 * Math.cos(g * 5); return [cx + Math.cos(g) * r, cy + Math.sin(g) * r]; });
        for (let n = 0; n < 20; n++) { const [a, b] = [pts[n], pts[n + 1]], I = (v: Vec2): [number, number, number] => [cx + (v[0] - cx) * 0.78, cy + (v[1] - cy) * 0.78, -0.12]; k.q([a[0], a[1], -0.12], [b[0], b[1], -0.12], I(b), I(a), [0, 0, 1]); }
      }
      pipe(k, 0.15, 0.12, 6.8, '#9a9c9a');
      bin(k, 0.85, WALK, -1.0, 0.2, '#3e5a48');
      cctv(k, W - 0.5, 3.9);
    },
  },
];

/** Louvred white window bank under a transom, as on 2 Smith Street. */
function louvreBank(k: Pen, o: number[], wall: HeroSurface, leaves: number, col: Hex) {
  const [a, b, c, e] = o, t = e - 0.6;
  if (k.lod) { k.use(joinery(shadeHex(col, 0.92))); k.rect(a, b, c, e, 0); return; }
  k.use(wall); k.reveal(a, b, c, e, -0.15, 0);
  k.use(M.void); k.rect(a, b, c, e, -0.15);
  for (let i = 0; i < leaves / 2; i++) { const p = (c - a) / (leaves / 2); shutters(k, a + i * p, b, a + (i + 1) * p, t, -0.06, 'panel', col, 0, 0, shadeHex(col, 0.96)); }
  k.use(art('louvre', { tint: shadeHex(col, 0.9) })); for (let i = 0; i < 6; i++) k.rect(a + ((c - a) * i) / 6, t, a + ((c - a) * (i + 1)) / 6, e, -0.1);
  k.use(joinery(col)); k.box(a, t - 0.04, -0.15, c, t + 0.05, -0.02, 49);
  for (let i = 1; i < 6; i++) { const x = a + ((c - a) * i) / 6; k.box(x - 0.04, t, -0.15, x + 0.04, e, -0.03, 13); }
}

/** 4 and 2 Smith Street, left to right seen from Smith Street. */
export const SMITH: Unit[] = [
  {
    no: 4, s0: 0, s1: 5.5, wall: '#d8c8ac', side: '#c8c0b0', base: 3.0, top: 10.6, peak: 10.6, eave: 1.0, roof: [10.6, 12.4, 11, 11], win: '#b8b0a0',
    shop: shop({ head: 2.95, pier: '#d4ccbc', room: 'shop', light: '#f4f0e8', kelvin: 4200, power: 0.6, floor: '#8a8680', way: 2.0 }),
    front(k, u, wall) {
      const W = k.w, holes = [[0.9, 4.6, W - 0.9, 6.6], [0.9, 8.0, W - 0.9, 10.0]];
      k.use(wall); k.wall(0, u.base, W, u.top, holes);
      for (const o of holes) louvreBank(k, o, wall, 6, '#cfc8b8');
      course(k, 0, W, 7.3, 0.12, 0.15, wall);
      k.use(board('#2e3a5a', 0.2)); k.box(0.05, 2.95, 0, W - 0.05, 3.75, 0.1, 60);
      k.use(glowSign('abba', 0.7)); k.rect(0.05, 2.95, W - 0.05, 3.75, 0.1);
      blade(k, { s: W - 0.3, h: 4.4, w: 0.8, t: 2.4, bg: '#2e4a8a', fg: '#ecebe4', text: 'TAILORS', sub: "ABBA'S", tile: 'b4', glow: 0.8, gap: 0.3, edge: '#d0d0cc' });
      if (near(k)) { spot(k, W - 0.6, 4.2, 0.4, '#6a6a6a'); pipe(k, 0.25, 3.8, 10.2, '#c8b898'); }
    },
  },
  {
    no: 2, s0: 5.5, s1: 10.5, wall: '#f0d490', side: '#cfc6b0', base: 3.0, top: 6.9, peak: 6.9, eave: 0.7, roof: [6.9, 8.6, 11, 11], win: '#dcdcd8',
    shop: shop({ head: 2.95, pier: '#eeca88', room: 'cafe', light: '#ffd8a0', kelvin: 2900, power: 0.9, spill: true, floor: '#8a6448', way: 1.6, pw: 0.35, ceil: '#e8dcc4', day: 0.8 }),
    front(k, u, wall) {
      const W = k.w, o = [0.45, 4.25, W - 0.45, 6.4];
      k.use(wall); k.wall(0, u.base, W, u.top, [o]);
      louvreBank(k, o, wall, 8, '#e0e0dc');
      awning(k, -0.1, W + 0.1, 3.45, 0.5, '#e8b868', { drop: 0.55, val: 0.4, top: 'aw2', front: 'va2', fill: 0.45, fixed: true });
      blade(k, { s: W - 0.2, h: 4.6, w: 0.75, t: 0.95, bg: '#d8ccb4', fg: '#5a3a24', text: 'kele', tile: 'b2', shape: 'disc', bgGlow: 0.3, gap: 0.2, edge: '#6a4a30' });
      if (near(k)) { spot(k, W - 0.25, 4.2, 0.35, '#7a7468'); pipe(k, 0.15, 3.6, 6.6, '#d8c890', 0.1, 0.05); }
    },
  },
];

export const wallOf = (u: Unit, lod: number): HeroSurface => (lod ? plaster(u.wall) : { ...lime(u.wall, 0.3, 0.6), rough: 0.88, age: 0.3, fill: u.shop.day ? 0.4 : undefined });
