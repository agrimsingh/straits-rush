// The Fullerton Pavilion (Monti), 82 Collyer Quay: a flattened dome on a round deck over the water.
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, defineHero, type HeroCtx, type HeroFrame, type HeroSurface, type HeroWindow } from '../../api';
import { add, dirOf, DOWN, facing, glow, hash, Kit, mix, norm, UP } from './kit';

/** Compass bearing the entrance faces. */
const FRONT = 242;
const R = 11.2, H = 6.8, RTOP = 7.8, DECK = 13.3;
/** The pier edge runs this far west of the centre. */
const PIER = 11.9;
const BAYS = 36, BAY = 360 / BAYS;
const ROWS = [0, 1.75, 3.5, 4.9, 6.0, H], HI = ROWS[4];
/** Stairs run from A0 to A1 degrees either side of the entrance. */
const A0 = 25, A1 = 75, SW = 1.4;
/** The metal shell sits inside the glass shell, leaving a channel for the stairs. */
const INS = 0.8;

const rad = (d: number) => (d * Math.PI) / 180;
/** Shell radius at height h. */
function prof(h: number) {
  const t = Math.min(1, Math.max(0, h / H));
  return RTOP + (R - RTOP) * Math.sqrt(Math.max(0, 1 - Math.pow(t, 2.6)));
}
const stairH = (a: number) => (H * Math.min(1, Math.max(0, (a - A0) / (A1 - A0))));
const stairIn = (a: number) => prof(stairH(a)) - INS;
const chan = (_a: number, h: number) => prof(h) - INS;

const METAL: HeroSurface = { mat: 'emissive', tint: '#b9bdbe', rough: 0.4, glow: 0, scale: 3 };
const METAL2: HeroSurface = { mat: 'emissive', tint: '#b3b8ba', rough: 0.44, glow: 0, scale: 3 };
const SEAM: HeroSurface = { mat: 'steel-dark', tint: '#5e554c', rough: 0.5 };
const MULL: HeroSurface = { mat: 'steel-dark', tint: '#3b3a38' };
const GOLD: HeroSurface = { mat: 'bronze', tint: '#8f7448', rough: 0.4 };
const WHITE: HeroSurface = { mat: 'plaster', tint: '#d6d8d6', wear: 0.05, rough: 0.5 };
const WOOD: HeroSurface = { mat: 'timber', tint: '#7a4a30' };
const DARKWOOD: HeroSurface = { mat: 'timber', tint: '#4a2c1e' };
const DECKWOOD: HeroSurface = { mat: 'timber', tint: '#7a5a40' };
const STEEL: HeroSurface = { mat: 'steel-brushed', tint: '#b8bcbe' };
const GLASS: HeroSurface = { mat: 'glass-clear', tint: '#8fa6a8' };
const RAILGLASS: HeroSurface = { mat: 'glass-clear', tint: '#c4d8d6' };
const WARM = '#ffc98a';

/** Ink boxes of "THE FULLERTON PAVILION" in the serif face, in 1/1000 em: letter, left, right, bottom, top. */
const LETTERS: [string, number, number, number, number][] = [
  ['T', 20, 606, 0, 660], ['H', 649, 1296, 0, 660], ['E', 1340, 1845, 0, 660], ['F', 2113, 2604, 0, 660], ['U', 2649, 3258, -18, 660],
  ['L', 3283, 3778, 0, 660], ['L', 3823, 4318, 0, 660], ['E', 4363, 4868, 0, 660], ['R', 4918, 5514, 0, 660], ['T', 5503, 6089, 0, 660],
  ['O', 6114, 6744, -18, 678], ['N', 6775, 7361, -3, 660], ['P', 7637, 8162, 0, 660], ['A', 8106, 8735, 0, 662], ['V', 8631, 9262, -3, 660],
  ['I', 9289, 9546, 0, 660], ['L', 9590, 10085, 0, 660], ['I', 10130, 10387, 0, 660], ['O', 10412, 11042, -18, 678], ['N', 11073, 11659, -3, 660],
];

export const pavilion = defineHero({ id: 'small-pavilion', replaces: ['w251796138'], build });

function build(c: HeroCtx) {
  const b = c.b[0], o = b.parts[b.main].obb, [cx, cz] = o.c, y0 = b.groundY + 0.12;
  const k = new Kit(c), m = c.m, lod = c.lod;

  /** a: degrees clockwise from the entrance. */
  const P = (a: number, r: number, h: number): Vec3 => { const t = rad(FRONT + a); return [cx + Math.sin(t) * r, y0 + h, cz - Math.cos(t) * r]; };
  const D = (a: number): Vec3 => { const t = rad(FRONT + a); return [Math.sin(t), 0, -Math.cos(t)]; };
  const N = (a: number, h: number): Vec3 => {
    const e = 0.05, s = (prof(Math.min(H, h + e)) - prof(Math.max(0, h - e))) / (Math.min(H, h + e) - Math.max(0, h - e));
    const d = D(a); return norm([d[0], -s, d[2]]);
  };
  let inset = 0;
  const S = (a: number, h: number, off = 0): Vec3 => { const p = P(a, prof(h) - inset, h); return off ? add(p, N(a, h), off) : p; };
  const F = (a: number, r: number): HeroFrame => { const p = P(a, r, 0); return facing(p[0], p[2], FRONT + a); };
  const ring = (r: number, n: number): Vec2[] => Array.from({ length: n }, (_, i) => { const p = P((i * 360) / n, r, 0); return [p[0], p[2]] as Vec2; });
  /** Band of a surface of revolution. */
  const band = (a0: number, a1: number, r0: number, h0: number, r1: number, h1: number, n: number, inward = false) => {
    const sl = (r0 - r1) / Math.max(1e-3, Math.abs(h1 - h0));
    k.patch(n, 1, (u, v) => {
      const a = a0 + (a1 - a0) * u, d = D(a), flat = Math.abs(h1 - h0) < 1e-3;
      let nn: Vec3 = flat ? UP : norm([d[0], sl, d[2]]);
      if (inward) nn = [-nn[0], -nn[1], -nn[2]];
      return [P(a, r0 + (r1 - r0) * v, h0 + (h1 - h0) * v), nn];
    }, rad(Math.abs(a1 - a0)) * r0, Math.hypot(r1 - r0, h1 - h0));
  };
  const shell = (a0: number, a1: number, h0: number, h1: number, nu: number, nv: number, off = 0, flip = false) =>
    k.patch(nu, nv, (u, v) => {
      const a = a0 + (a1 - a0) * u, h = h0 + (h1 - h0) * v, n = N(a, h);
      return [S(a, h, off), flip ? [-n[0], -n[1], -n[2]] : n];
    }, rad(a1 - a0) * R, h1 - h0);
  /** Window quad on the shell; seen from outside, decreasing angle runs left to right. */
  const win = (a0: number, a1: number, h0: number, h1: number, w: HeroWindow, off = 0) => m.window(S(a1, h0, off), S(a0, h0, off), S(a0, h1, off), S(a1, h1, off), w);

  const seg = [72, 36, 18][lod];

  // ---- deck, trimmed where it meets the pier ----
  const deckR = (a: number, r = DECK) => { const d = D(a); return d[0] < -0.3 ? Math.min(r, (PIER - (DECK - r)) / -d[0]) : r; };
  const dAs = Array.from({ length: seg + 1 }, (_, i) => (i * 360) / seg);
  const dRing = (r: number): Vec2[] => dAs.slice(0, -1).map((a) => { const p = P(a, deckR(a, r), 0); return [p[0], p[2]] as Vec2; });
  const dWall = (r: number, h0: number, h1: number) => { for (let i = 0; i < seg; i++) { const a = dAs[i], c2 = dAs[i + 1]; k.q(P(a, deckR(a, r), h0), P(c2, deckR(c2, r), h0), P(c2, deckR(c2, r), h1), P(a, deckR(a, r), h1), D(a)); } };
  k.use(DECKWOOD); m.cap(dRing(DECK), y0);
  k.use(WHITE); dWall(DECK, -0.9, 0.0);
  if (lod < 2) {
    k.use({ mat: 'concrete', tint: '#a4a6a2' }); dWall(DECK - 0.6, -1.4, -0.9); m.cap(dRing(DECK), y0 - 0.9, true);
    for (let i = 0; i < 16; i++) { const p = P(i * 22.5 + 10, DECK - 2.0, 0); m.cyl(p[0], p[2], 0.35, y0 - 4, y0 - 0.9, lod ? 6 : 10, 0.35, false); }
    for (let i = 0; i < 8; i++) { const p = P(i * 45, 6, 0); m.cyl(p[0], p[2], 0.4, y0 - 4, y0 - 0.9, 6, 0.4, false); }
  }
  // railing, open toward the pier on the west
  const open0 = -12, open1 = 68;
  if (lod < 2) {
    const a0 = open1, a1 = 360 + open0, n = lod ? 30 : 60, rr = DECK - 0.15;
    const path = (h: number) => Array.from({ length: n + 1 }, (_, i) => P(a0 + ((a1 - a0) * i) / n, rr, h));
    const ups = Array.from({ length: n + 1 }, (_, i) => D(a0 + ((a1 - a0) * i) / n));
    k.use(STEEL);
    k.sweep(path(1.08), ups.map(() => UP), 0.08, -0.04, 0.03);
    const lines = lod ? [0.4, 0.75] : [0.2, 0.37, 0.54, 0.71, 0.88];
    for (const h of lines) k.sweep(path(h), ups, lod ? 0.06 : 0.035, -0.02, 0.015, lod === 0);
    const posts = lod ? 20 : 48;
    for (let i = 0; i <= posts; i++) k.box(F(a0 + ((a1 - a0) * i) / posts, rr), -0.04, y0, -0.04, 0.04, y0 + 1.1, 0.04, lod ? 1 : 29);
  }
  if (lod === 0) {
    // planters along the railing
    for (let i = 0; i < 14; i++) {
      const a = 100 + i * 16 + (i % 2) * 3; if (a > 140 && a < 160) continue;
      const f = F(a, DECK - 0.65);
      k.use({ mat: 'concrete', tint: '#55585a' }).bevel(f, -1.1, y0, -0.3, 1.1, y0 + 0.5, 0.3, 0.03);
      k.use({ mat: 'foliage', tint: i % 3 ? '#55752e' : '#6a8a38' });
      for (let j = 0; j < 4; j++) k.shrub(at(f, -0.8 + j * 0.53, y0 + 0.48, 0), 0.4, 0.55, i * 7 + j, 12);
      if (i % 3 === 0) { k.use({ mat: 'foliage', tint: '#c04878' }); k.shrub(at(f, 0.2, y0 + 0.6, 0.05), 0.35, 0.5, i, 10); }
    }
  }

  // ---- shell ----
  // Bays are centred so that bay 0 straddles the entrance axis.
  const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
  const isMetal = (a: number) => Math.abs(wrap(a)) < A0;
  const inZone = (a: number) => { const w = Math.abs(wrap(a)); return w > A0 && w < A1; };
  /** Clear glazing with the modelled room behind: the tall north-east sector and the low seaward band. */
  const isClear = (a: number, row: number) => {
    const w = (a + 360) % 360;
    if (w >= 125 && w < 165) return row < 4;
    if (w >= 165 && w < 255) return row < 2;
    return false;
  };
  const inPortal = (a: number, row: number) => Math.abs(wrap(a)) < 15 && row < 2;

  const TINTS: Hex[] = ['#a3c2bd', '#9bbcb8', '#abc8c2', '#97b6b8', '#a4c0c2'];
  const GLOWS: Hex[] = ['#ffb46a', '#ffc27e', '#ffcf94', '#ffdcae'];
  const glassWin = (i: number, row: number, j = 0): HeroWindow => {
    const grp = Math.floor(i / 3), g = hash(grp, 11), r1 = hash(i, row, 3 + j);
    const lit = g > 0.2 ? (row < 2 ? 0.7 : row < 4 ? 0.55 : 0.35) * (0.6 + 0.6 * r1) : r1 > 0.8 ? 0.3 : 0.05;
    return { room: 'meeting', tint: TINTS[Math.floor(hash(i, row, j + 9) * 5)], lit: Math.min(1, lit), kelvin: 2700 + Math.round(g * 9) * 100, blind: 0.7 + 0.3 * r1, depth: 5, seed: grp * 10 + row, reflect: 0.7 };
  };
  /** Frosted glazing: a pale glossy panel that glows from inside at night. */
  const frost = (a0: number, a1: number, h0: number, h1: number, w: HeroWindow, nu = 1, nv = 1) => {
    const lv = Math.round(w.lit * 5) / 5;
    k.use({ mat: 'emissive', tint: w.tint, rough: 0.12, scale: 4, glow: lv * 0.24, glowColor: GLOWS[Math.min(3, Math.floor(((w.kelvin ?? 2700) - 2700) / 250))] });
    shell(a0, a1, h0, h1, nu, nv);
  };
  const clearWin = (i: number, row: number): HeroWindow => ({ room: 'meeting', tint: '#5d6a6e', lit: 0.55 + 0.4 * hash(i, row, 5), kelvin: 2800 + Math.round(hash(i, 2) * 5) * 100, blind: row > 2 ? 0.3 : 0, depth: 7, seed: Math.floor(i / 2), reflect: 0.3 });

  const sub = [3, 1, 1][lod];
  if (lod === 2) {
    for (let i = 0; i < BAYS; i++) {
      const a0 = i * BAY - 5, a1 = a0 + BAY, am = a0 + 5;
      if (inZone(am)) continue;
      for (let r = 0; r < 4; r++) {
        const hs = [0, 1.75, 3.5, 5.4, H], h0 = hs[r], h1 = hs[r + 1];
        if (inPortal(am, r)) continue;
        if (isMetal(am)) { k.use(METAL); inset = INS; shell(a0, a1, h0, h1, 1, 1); inset = 0; }
        else if (isClear(am, r)) win(a0, a1, h0, h1, { ...clearWin(i, r), frame: [0.06, 0.05], frameColor: '#3b3a38' });
        else frost(a0, a1, h0, h1, glassWin(i, r));
      }
    }
  } else {
    for (let i = 0; i < BAYS; i++) {
      const a0 = i * BAY - BAY / 2, a1 = a0 + BAY, am = i * BAY;
      if (inZone(am)) continue;
      for (let r = 0; r < ROWS.length - 1; r++) {
        const h0 = ROWS[r], h1 = ROWS[r + 1], hm = (h0 + h1) / 2;
        if (inPortal(am, r)) continue;
        if (isMetal(am)) {
          inset = INS;
          if (lod === 0) {
            k.use(hash(i, r, 1) > 0.5 ? METAL : METAL2);
            const ga = 0.22, gh = 0.04;
            shell(a0 + ga, a1 - ga, h0 + gh, h1 - gh, 3, 3);
            k.use(SEAM);
            // recessed joints
            shell(a0 - ga, a0 + ga, h0, h1, 1, 3, -0.05);
            shell(a0, a1, h1 - gh, Math.min(H, h1 + gh), 3, 1, -0.05);
            for (const [aa, sgn] of [[a0 + ga, -1], [a1 - ga, 1]] as const) for (let s = 0; s < 3; s++) {
              const u0 = h0 + ((h1 - h0) * s) / 3, u1 = h0 + ((h1 - h0) * (s + 1)) / 3;
              k.q(S(aa, u0), S(aa, u1), S(aa, u1, -0.05), S(aa, u0, -0.05), D(aa + 90 * sgn));
            }
            for (const [hh, sgn] of [[h0 + gh, -1], [h1 - gh, 1]] as const) for (let s = 0; s < 3; s++) {
              const u0 = a0 + (BAY * s) / 3, u1 = a0 + (BAY * (s + 1)) / 3;
              k.q(S(u0, hh), S(u1, hh), S(u1, hh, -0.05), S(u0, hh, -0.05), [0, sgn, 0]);
            }
          } else { k.use(METAL); shell(a0, a1, h0, h1, 1, r > 2 ? 2 : 1); }
          inset = 0;
          continue;
        }
        const clear = isClear(am, r);
        if (lod === 1) { if (clear) win(a0, a1, h0, h1, clearWin(i, r)); else frost(a0, a1, h0, h1, glassWin(i, r), 1, r > 2 ? 2 : 1); continue; }
        if (clear) {
          k.use(GLASS); shell(a0, a1, h0, h1, 2, r > 2 ? 2 : 1);
          continue;
        }
        // irregular subdivision of the frosted bays
        const pick = hash(i, r, 21);
        const cuts = r === 4 ? [0, 1] : pick < 0.3 ? [0, 1] : pick < 0.6 ? [0, 0.5, 1] : pick < 0.8 ? [0, 0.33, 0.66, 1] : [0, 0.3, 1];
        const vs = r >= 3 ? 2 : 1;
        for (let j = 0; j < cuts.length - 1; j++) {
          const b0 = a0 + BAY * cuts[j], b1 = a0 + BAY * cuts[j + 1];
          const dark = hash(i, r, 40 + j) > 0.86 && r < 4;
          if (dark) {
            const w = { ...clearWin(i, r), lit: 0.2 + 0.5 * hash(i, j, r) };
            for (let s = 0; s < vs; s++) win(b0, b1, h0 + ((h1 - h0) * s) / vs, h0 + ((h1 - h0) * (s + 1)) / vs, { ...w, crop: [1 - cuts[j + 1], s / vs, 1 - cuts[j], (s + 1) / vs] });
          } else frost(b0, b1, h0, h1, glassWin(i, r, j), cuts.length > 2 ? 1 : 2, vs + (r > 2 ? 1 : 0));
          if (j > 0) {
            k.use(MULL);
            const hs = Array.from({ length: vs + 1 }, (_, s) => h0 + ((h1 - h0) * s) / vs);
            k.sweep(hs.map((h) => S(b0, h)), hs.map((h) => N(b0, h)), 0.05, 0, 0.05);
          }
        }
        if (r === 4 && pick > 0.4) {
          k.use(MULL); const as = [a0, am, a1];
          k.sweep(as.map((a) => S(a, hm)), as.map((a) => N(a, hm)), 0.05, 0, 0.05);
        }
      }
    }
    // mullions and transoms over the glazed bays
    for (let i = 0; i < BAYS; i++) {
      const a = i * BAY - BAY / 2;
      if (Math.abs(wrap(a + 5)) < A1) continue;
      const r0 = 5;
      const gold = lod === 0 && i % 3 === 0 && a > 100 && a < 270 && Math.abs(a - 145) > 1;
      k.use(gold ? GOLD : MULL);
      const n = r0 * sub, hs = Array.from({ length: n + 1 }, (_, s) => (ROWS[r0] * s) / n);
      k.sweep(hs.map((h) => S(a, h)), hs.map((h) => N(a, h)), gold ? 0.12 : lod ? 0.16 : 0.09, -0.02, gold ? 0.12 : 0.09, lod === 0);
      for (let r = 1; r <= r0; r++) {
        const h = Math.min(H - 0.05, ROWS[r]);
        if (r === 1 && a > 140 && a < 160) continue;
        k.use(MULL);
        const as = lod ? [a, a + BAY] : [a, a + BAY / 3, a + (2 * BAY) / 3, a + BAY];
        k.sweep(as.map((q) => S(q, h)), as.map((q) => N(q, h)), lod ? 0.14 : 0.09, -0.02, 0.08, lod === 0);
      }
    }
  }
  // plinth
  if (lod < 2) { k.use(MULL); band(A0, 360 - A0, R + 0.08, 0, R + 0.08, 0.18, seg); band(-A0, A0, R - INS + 0.08, 0, R - INS + 0.08, 0.18, 8); }

  // ---- interior behind the clear glazing ----
  if (lod === 0) {
    const i0 = 125, i1 = 255, back = 5.2;
    k.indoor = 0.22;
    k.use({ mat: 'timber', tint: '#4a3a30' });
    band(i0, i1, R, 0.02, back, 0.02, 13);
    // ceiling and inner lining
    const ceil: HeroSurface = { mat: 'plaster', tint: '#8a8076' };
    k.use(ceil);
    band(i0, 165, prof(HI), HI, back, HI, 4, true);
    band(165, i1, prof(3.5), 3.5, back, 3.5, 9, true);
    // mezzanine edge inside the tall sector
    k.use(DARKWOOD); band(i0, 165, 8.6, 3.3, back, 3.3, 4, true); band(i0, 165, 8.6, 3.3, 8.6, 3.6, 4); band(i0, 165, 8.6, 3.6, back, 3.6, 4);
    k.use(glow(WARM, 1.2)); band(i0, 165, 8.62, 3.32, 8.62, 3.38, 4);
    k.use(RAILGLASS); band(i0, 165, 8.5, 3.6, 8.5, 4.6, 4);
    // back walls: lit room images between timber piers
    for (let i = 0; i < 13; i++) {
      const a0 = i0 + i * 10, a1 = a0 + 10, f = F(a0 + 5, back);
      const w: HeroWindow = { room: i % 4 === 3 ? 'cafe' : 'restaurant', lit: 0.5 + 0.4 * hash(i, 77), kelvin: 2800 + (i % 5) * 150, depth: 4, seed: 100 + i, reflect: 0 };
      const hw = Math.tan(rad(5)) * back;
      m.pane(f, -hw, y0, hw, y0 + 3.5, 0, w);
      if (a1 <= 165) m.pane(f, -hw, y0 + 3.5, hw, y0 + HI, 0, { ...w, room: 'hotel', lit: 0.5 + 0.3 * hash(i, 78) });
      k.use(DARKWOOD).box(F(a0, back), -0.08, y0, -0.05, 0.08, y0 + (a0 <= 165 ? HI : 3.5), 0.12, 29);
    }
    const wall: HeroSurface = { mat: 'plaster', tint: '#6e665e' };
    k.use(wall);
    const side = (a: number, h0: number, h1: number, sgn: number) => {
      const pts: Vec3[] = [P(a, back, h0)];
      for (let s = 0; s <= 6; s++) { const h = h0 + ((h1 - h0) * s) / 6; pts.push(P(a, prof(h) - 0.02, h)); }
      pts.push(P(a, back, h1)); k.p(pts, D(a + 90 * sgn));
    };
    side(i0, 0, HI, 1); side(i1, 0, 3.5, -1); side(165, 3.5, HI, -1);
    // inner ribs
    k.use({ mat: 'plaster', tint: '#a8a49c' });
    for (let a = i0 + 10; a < i1; a += 10) {
      const top = a < 165 ? HI : 3.5, hs = Array.from({ length: 7 }, (_, s) => (top * s) / 6);
      k.sweep(hs.map((h) => S(a, h)), hs.map((h) => { const n = N(a, h); return [-n[0], -n[1], -n[2]] as Vec3; }), 0.12, 0.02, 0.3);
    }
    // dining
    const cloth: HeroSurface = { mat: 'fabric', tint: '#c8c2b8' };
    const seat: HeroSurface = { mat: 'fabric', tint: '#5a3a2e' };
    for (let i = 0; i < 9; i++) {
      const a = i0 + 8 + i * 14, p = P(a, 9.9, 0);
      k.table(p[0], y0 + 0.02, p[2], FRONT + a + 45, cloth, seat);
      const top = 3.5, q = p;
      const drop = a < 165 ? 2.5 : 2.3;
      if (a < 165) { k.use(glow(WARM, 2)); m.cyl(q[0], q[2], 0.22, y0 + 4.6, y0 + 4.9, 8, 0.12); k.use('steel-dark'); m.cyl(q[0], q[2], 0.012, y0 + 4.9, y0 + HI, 4, 0.012, false); }
      else { k.use(glow(i % 2 ? WARM : '#ffdcae', 2)); m.cyl(q[0], q[2], 0.28, y0 + drop, y0 + drop + 0.25, 8, 0.1); k.use('steel-dark'); m.cyl(q[0], q[2], 0.012, y0 + drop + 0.25, y0 + top, 4, 0.012, false); }
      if (i % 2 === 0) { const p2 = P(a + 7, 7.3, 0); k.table(p2[0], y0 + 0.02, p2[2], FRONT + a, cloth, seat); }
    }
    for (let i = 0; i < 3; i++) { const p = P(i0 + 8 + i * 12, 7.2, 0); k.table(p[0], y0 + 3.6, p[2], FRONT + i0 + i * 12, cloth, seat, 2); }
    // bar along the back
    k.use(DARKWOOD); band(180, 240, 6.3, 0, 6.3, 1.05, 6);
    k.use({ mat: 'marble', tint: '#b8b0a4' }); band(180, 240, 6.4, 1.08, 5.8, 1.08, 6);
    k.use(glow('#ffb060', 1)); band(180, 240, 6.32, 0.05, 6.32, 0.12, 6);
    for (let i = 0; i < 40; i++) {
      const f = F(181 + i * 1.45, back + 0.2), h = y0 + 1.5 + (i % 2) * 0.6;
      k.use(glow(['#e0a040', '#90c070', '#f0e0c0', '#d06040'][i % 4], 0.6)).box(f, -0.04, h, 0, 0.04, h + 0.3, 0.08, 29);
    }
    k.use(glow(WARM, 1.4)); band(168, 252, 7.5, 3.47, 7.3, 3.47, 8, true);
    k.indoor = 0;
    for (const a of [135, 155, 180, 205, 230, 248]) m.light({ pos: P(a, 9.3, 2.9), color: a % 20 ? WARM : '#ffdcb0', intensity: 1.3, range: 9 });
    m.light({ pos: P(145, 7.5, 5.5), color: WARM, intensity: 1.4, range: 8 });
  }

  // ---- side entrance in the clear sector ----
  if (lod < 2) {
    const f = F(150, R + 0.2), y = y0;
    k.use(WHITE);
    k.box(f, -1.5, y, -0.9, -1.25, y + 3.0, 0.1); k.box(f, 1.25, y, -0.9, 1.5, y + 3.0, 0.1); k.box(f, -1.5, y + 3.0, -1.2, 1.5, y + 3.25, 0.1);
    k.use(MULL).box(f, -1.25, y + 2.4, -0.3, 1.25, y + 3.0, -0.2, 1);
    if (lod === 0) {
      k.use(STEEL);
      for (const s of [-1.25, -0.55, 0, 0.55, 1.2]) k.box(f, s, y, -0.3, s + 0.05, y + 2.4, -0.22, 29);
      k.box(f, -1.25, y + 2.35, -0.3, 1.25, y + 2.42, -0.22, 29);
      k.box(f, -0.12, y + 0.9, -0.2, -0.09, y + 1.5, -0.16); k.box(f, 0.14, y + 0.9, -0.2, 0.17, y + 1.5, -0.16);
      k.use(GLASS); m.rect(f, -1.25, y, 1.25, y + 2.4, -0.27);
    } else m.pane(f, -1.25, y, 1.25, y + 2.4, -0.27, { room: 'lobby', lit: 0.9, kelvin: 3000, seed: 3 });
    m.light({ pos: at(f, 0, y + 2.6, 1.2), color: WARM, intensity: 0.8, range: 7 });
  }

  // ---- main portal ----
  {
    const f = F(0, R - INS), y = y0, Q = (s: number, h: number, d: number) => at(f, s, y + h, d);
    const wb = 1.6, wt = 2.1, ht = 3.8, df = 0.5, db = -1.1, th = 0.2;
    const out = dirOf(f, 0, 0, 1);
    k.use(WHITE);
    for (const s of [-1, 1]) {
      const side = dirOf(f, s, 0, 0);
      k.use(WHITE);
      k.q(Q(s * wb, 0, df), Q(s * (wb - th), 0, df), Q(s * (wt - th), ht - th, df), Q(s * wt, ht, df), out);
      k.q(Q(s * wb, 0, df), Q(s * wb, 0, db), Q(s * wt, ht, db), Q(s * wt, ht, df), side);
      k.use(WOOD);
      k.q(Q(s * (wb - th), 0, df), Q(s * 1.2, 0, db), Q(s * 1.3, ht - 0.45, db), Q(s * (wt - th), ht - th, df), dirOf(f, -s, 0, 0.3));
      if (lod === 0) {
        k.use(DARKWOOD);
        for (let j = 1; j < 8; j++) {
          const t = j / 8, A = mix(Q(s * (wb - th), 0, df), Q(s * (wt - th), ht - th, df), t), B = mix(Q(s * 1.2, 0, db), Q(s * 1.3, ht - 0.45, db), t);
          k.bar(A, B, 0.04, 0.05);
        }
      }
    }
    k.use(WHITE);
    k.q(Q(-wt, ht, df), Q(wt, ht, df), Q(wt - th, ht - th, df), Q(-wt + th, ht - th, df), out);
    k.q(Q(-wt, ht, df), Q(wt, ht, df), Q(wt, ht, db - 0.3), Q(-wt, ht, db - 0.3), UP);
    k.use(WOOD);
    k.q(Q(-wt + th, ht - th, df), Q(wt - th, ht - th, df), Q(1.3, ht - 0.45, db), Q(-1.3, ht - 0.45, db), DOWN);
    // cladding that closes the shell around the portal
    const half = (h: number) => wb + ((wt - wb) * h) / ht - 0.05;
    const ang = (s: number, h: number) => (Math.asin(Math.min(1, s / (prof(h) - INS))) * 180) / Math.PI;
    k.use(METAL); inset = INS;
    for (const s of [-1, 1]) for (let r = 0; r < 2; r++) {
      k.patch(3, lod ? 1 : 3, (u, v) => {
        const h = ROWS[r] + (ROWS[r + 1] - ROWS[r]) * v, a0 = ang(half(h), h), a = s * (a0 + (15 - a0) * u);
        return [S(a, h), N(a, h)];
      }, 1.5, 1.75);
    }
    if (lod === 0) {
      k.use(SEAM);
      for (const s of [-1, 1]) { const a0 = ang(half(1.75), 1.75), as = [0, 0.5, 1].map((u) => s * (a0 + (15 - a0) * u)); k.sweep(as.map((a) => S(a, 1.75)), as.map((a) => N(a, 1.75)), 0.08, -0.02, 0.03); }
    }
    inset = 0;
    k.use(DARKWOOD);
    k.q(Q(-1.4, 2.4, db), Q(1.4, 2.4, db), Q(1.4, 3.4, db), Q(-1.4, 3.4, db), out);
    k.box(f, -1.4, y, db - 0.1, -1.0, y + 2.4, db, 1); k.box(f, 1.0, y, db - 0.1, 1.4, y + 2.4, db, 1);
    k.use({ mat: 'emissive', tint: '#9a7c50', glow: 0.25, glowColor: '#ffc070' }); m.rect(f, -1.1, y + 2.55, 1.1, y + 3.25, db + 0.04);
    if (lod < 2) m.sign(f, -0.8, y + 2.7, 0.8, y + 3.1, db + 0.06, { text: 'Monti', color: '#2a1a10', font: 'serif', glow: 0.2 });
    if (lod === 0) {
      k.use(DARKWOOD);
      for (const s of [-1.0, -0.03, 0.94]) k.box(f, s, y, db - 0.05, s + 0.06, y + 2.4, db + 0.05, 29);
      k.box(f, -1, y + 2.34, db - 0.05, 1, y + 2.42, db + 0.05, 49);
      k.use(GOLD); k.box(f, -0.14, y + 0.8, db + 0.08, -0.11, y + 1.6, db + 0.12); k.box(f, 0.11, y + 0.8, db + 0.08, 0.14, y + 1.6, db + 0.12);
      k.use(GLASS); m.rect(f, -1, y, 1, y + 2.4, db);
      k.indoor = 0.8;
      k.room(f, -2.4, y + 0.02, 2.4, y + 3.0, db - 5, db, { mat: 'marble', tint: '#b8a890', glow: 0.3, glowColor: WARM }, { mat: 'timber', tint: '#8a5a38', glow: 0.3, glowColor: WARM }, { mat: 'plaster', tint: '#d8c8b0', glow: 0.4, glowColor: WARM });
      m.pane(f, -1.8, y + 0.2, 1.8, y + 2.8, db - 4.95, { room: 'restaurant', lit: 1, kelvin: 2900, depth: 6, seed: 7, reflect: 0 });
      k.use(DARKWOOD).bevel(f, 0.5, y, db - 2.4, 1.5, y + 1.1, db - 1.9);
      k.use(glow(WARM, 2)); for (const d of [-1.5, -3.2]) k.box(f, -0.8, y + 2.9, db + d, 0.8, y + 2.98, db + d + 0.15);
      k.indoor = 0;
      m.light({ pos: Q(0, 2.6, db - 2.2), color: WARM, intensity: 2.4, range: 7 });
      k.use(glow(WARM, 1.5)).box(f, -0.9, y + 3.38, -0.8, 0.9, y + 3.42, -0.7, 32);
      // brass stanchions
      for (const s of [-2.3, 2.3]) for (const d of [0.5, 1.4]) { const p = Q(s, 0, d); k.use(GOLD); m.cyl(p[0], p[2], 0.03, y, y + 0.95, 6); m.cyl(p[0], p[2], 0.14, y, y + 0.04, 8); }
    } else m.pane(f, -1, y, 1, y + 2.4, db, { room: 'restaurant', lit: 1, kelvin: 2900, seed: 7 });
    m.light({ pos: Q(0, 2.4, 1.6), color: '#ffbe78', intensity: 1.2, range: 9, live: true });
    m.light({ pos: Q(0, 3.2, -0.2), color: '#ffbe78', intensity: 0.8, range: 4 });
  }

  // ---- curved stairs sunk into the shell ----
  const LIP: HeroSurface = METAL2;
  for (const sg of [-1, 1]) {
    const A = (t: number) => A0 + (A1 - A0) * t;
    const Q = (a: number, r: number, h: number) => P(sg * a, r, h);
    const out = (a: number) => stairIn(a) + SW;
    const CN = (a: number, h: number): Vec3 => N(sg * a, h);
    const cols = [20, 10, 5][lod];
    const frostQuad = (i: number, r: number, a0: number, a1: number, h0: number, t0: number, t1: number) => {
      const w = glassWin(i, r);
      k.use({ mat: 'emissive', tint: w.tint, rough: 0.12, scale: 4, glow: (Math.round(w.lit * 5) / 5) * 0.24, glowColor: GLOWS[Math.min(3, Math.floor(((w.kelvin ?? 2700) - 2700) / 250))] });
      k.patch(1, 1, (u, v) => { const a = sg * (a0 + (a1 - a0) * u), h = h0 + ((u ? t1 : t0) - h0) * v; return [S(a, h), N(a, h)]; });
    };
    for (let i = 0; i < cols; i++) {
      const a0 = A(i / cols), a1 = A((i + 1) / cols), s0 = stairH(a0), s1 = stairH(a1), bi = Math.floor((a0 + 5) / BAY + 1e-6);
      const edgeCol = Math.abs((a0 + 5) % BAY) < 1e-6;
      // glass under the flight
      for (let r = 0; r < 5; r++) {
        const h0 = ROWS[r], t0 = Math.min(ROWS[r + 1], s0), t1 = Math.min(ROWS[r + 1], s1);
        if (t1 <= h0 + 0.01) break;
        frostQuad(sg * bi + 50, r, a0, a1, h0, Math.max(t0, h0 + 0.005), t1);
        const hi0 = S(sg * a0, t0), hi1 = S(sg * a1, t1);
        if (lod < 2 && t0 >= ROWS[r + 1] - 1e-6) { k.use(MULL); k.sweep([hi0, hi1], [N(sg * a0, t0), N(sg * a1, t1)], 0.09, -0.02, 0.08, lod === 0); }
      }
      if (lod < 2 && edgeCol && s0 > 0.5) {
        const hs = Array.from({ length: 5 }, (_, j) => (s0 * j) / 4); k.use(MULL);
        k.sweep(hs.map((h) => S(sg * a0, h)), hs.map((h) => N(sg * a0, h)), 0.1, -0.02, 0.1, lod === 0);
      }
      // metal channel wall above the flight
      k.use(lod === 0 && bi % 2 ? METAL2 : METAL);
      k.patch(1, [8, 4, 2][lod], (u, v) => {
        const a = a0 + (a1 - a0) * u, lo = Math.min(H - 0.01, stairH(a)), h = lo + (H - lo) * v;
        return [Q(a, chan(a, h), h), CN(a, h)];
      }, 0.5, 4);
      if (lod === 0) {
        k.use(SEAM);
        if (edgeCol) {
          const hs = Array.from({ length: 9 }, (_, j) => s0 + ((H - s0) * j) / 8);
          k.sweep(hs.map((h) => Q(a0, chan(a0, h), h)), hs.map((h) => CN(a0, h)), 0.08, -0.02, 0.03);
        }
        for (const h of ROWS.slice(1, 5)) if (h > s1) k.sweep([Q(a0, chan(a0, h), h), Q(a1, chan(a1, h), h)], [CN(a0, h), CN(a1, h)], 0.08, -0.02, 0.03);
      }
    }
    const steps = [42, 16, 6][lod];
    for (let i = 0; i < steps; i++) {
      const a0 = A(i / steps), a1 = A((i + 1) / steps), hp = stairH(a0), h = stairH(a1), fwd = D(sg * (a0 - 90));
      const i0 = Q(a0, stairIn(a0) - 0.1, h), o0 = Q(a0, out(a0), h), i1 = Q(a1, stairIn(a1) - 0.1, h), o1 = Q(a1, out(a1), h);
      k.use(DARKWOOD); k.q(i0, o0, o1, i1, UP);
      k.use(lod === 2 ? glow(WARM, 0.35, '#5a4032') : DARKWOOD);
      k.q(Q(a0, stairIn(a0) - 0.1, hp), Q(a0, out(a0), hp), o0, i0, fwd);
      if (lod < 2) {
        k.use(glow(WARM, 1.3, lod ? '#8a7060' : '#cbbfae')); const aa = a0 - 0.06, th = lod ? 0.14 : 0.05;
        k.q(Q(aa, stairIn(a0) + 0.1, h - 0.02 - th), Q(aa, out(a0) - 0.1, h - 0.02 - th), Q(aa, out(a0) - 0.1, h - 0.02), Q(aa, stairIn(a0) + 0.1, h - 0.02), fwd);
      }
    }
    const n = cols, as = Array.from({ length: n + 1 }, (_, i) => A(i / n));
    for (let i = 0; i < n; i++) {
      const a0 = as[i], a1 = as[i + 1], h0 = stairH(a0), h1 = stairH(a1);
      const b0 = Math.max(0, h0 - 0.4), b1 = Math.max(0, h1 - 0.4), c0 = h0 + 0.3, c1 = h1 + 0.3;
      k.use(LIP);
      k.q(Q(a0, out(a0) + 0.1, b0), Q(a1, out(a1) + 0.1, b1), Q(a1, out(a1) + 0.1, c1), Q(a0, out(a0) + 0.1, c0), D(sg * a0));
      k.q(Q(a0, out(a0), c0), Q(a0, out(a0) + 0.1, c0), Q(a1, out(a1) + 0.1, c1), Q(a1, out(a1), c1), UP);
      k.q(Q(a0, Math.min(stairIn(a0), prof(b0)) - 0.1, b0), Q(a0, out(a0) + 0.1, b0), Q(a1, out(a1) + 0.1, b1), Q(a1, Math.min(stairIn(a1), prof(b1)) - 0.1, b1), DOWN);
      if (lod < 2) {
        k.q(Q(a0, out(a0), h0 - 0.1), Q(a1, out(a1), h1 - 0.1), Q(a1, out(a1), c1), Q(a0, out(a0), c0), D(sg * a0 + 180));
        k.use(RAILGLASS);
        k.q(Q(a0, out(a0) + 0.05, c0), Q(a1, out(a1) + 0.05, c1), Q(a1, out(a1) + 0.05, c1 + 0.85), Q(a0, out(a0) + 0.05, c0 + 0.85), D(sg * a0));
      }
    }
    // landing onto the roof
    const l1 = A1 + 8, ri = stairIn(A1), ro = out(A1);
    k.use(DECKWOOD); k.q(Q(A1, ri, H), Q(A1, ro, H), Q(l1, ro, H), Q(l1, ri, H), UP);
    k.use(LIP);
    k.q(Q(A1, ro + 0.1, H - 0.4), Q(l1, ro + 0.1, H - 0.4), Q(l1, ro + 0.1, H + 0.3), Q(A1, ro + 0.1, H + 0.3), D(sg * A1));
    k.q(Q(l1, RTOP - 0.2, H - 0.4), Q(l1, ro + 0.1, H - 0.4), Q(l1, ro + 0.1, H + 0.3), Q(l1, RTOP - 0.2, H + 0.3), D(sg * (l1 + 90)));
    k.q(Q(A1, ri, H - 0.4), Q(A1, ro + 0.1, H - 0.4), Q(l1, ro + 0.1, H - 0.4), Q(l1, ri, H - 0.4), DOWN);
    if (lod < 2) {
      k.use(RAILGLASS);
      k.q(Q(A1, ro + 0.05, H + 0.3), Q(l1, ro + 0.05, H + 0.3), Q(l1, ro + 0.05, H + 1.15), Q(A1, ro + 0.05, H + 1.15), D(sg * A1));
      k.q(Q(l1, RTOP, H + 0.3), Q(l1, ro + 0.05, H + 0.3), Q(l1, ro + 0.05, H + 1.15), Q(l1, RTOP, H + 1.15), D(sg * (l1 + 90)));
      k.use(STEEL);
      const rail = [...as.map((a) => Q(a, out(a) + 0.05, stairH(a) + 1.17)), Q(l1, ro + 0.05, H + 1.17)];
      k.sweep(rail, rail.map(() => UP), 0.06, -0.03, 0.03, lod === 0);
      if (lod === 0) {
        const inner = as.slice(0, -4).map((a) => Q(a, chan(a, Math.min(H, stairH(a) + 1)) + 0.12, stairH(a) + 1.0));
        k.sweep(inner, inner.map(() => UP), 0.05, -0.025, 0.025);
        for (let i = 0; i <= n; i += 3) { const a = as[i]; k.box(F(sg * a, out(a) + 0.05), -0.025, y0 + stairH(a) + 0.3, -0.025, 0.025, y0 + stairH(a) + 1.17, 0.025, 15); }
      }
      m.light({ pos: Q(A(0.2), out(A(0.2)) + 0.4, 2.6), color: WARM, intensity: 0.8, range: 8 });
      m.light({ pos: Q(A(0.5), out(A(0.5)) + 0.8, 5.2), color: WARM, intensity: 0.9, range: 8 });
    }
  }

  // ---- roof terrace ----
  const roofR = (a: number) => (Math.abs(wrap(a)) <= A1 ? RTOP - INS : RTOP);
  const edge: number[] = [];
  for (let i = 0; i <= seg; i++) edge.push(-180 + (i * 360) / seg);
  edge.push(A1 + 0.01, -A1 - 0.01); edge.sort((p, q) => p - q);
  k.use(DECKWOOD); m.cap(edge.slice(0, -1).map((a) => { const p = P(a, roofR(a) + 0.03, 0); return [p[0], p[2]] as Vec2; }), y0 + H - 0.005);
  k.use(METAL);
  band(A1, 360 - A1, RTOP + 0.12, H - 0.15, RTOP + 0.12, H + 0.12, seg / 2);
  band(-A0, A0, RTOP - INS + 0.12, H - 0.15, RTOP - INS + 0.12, H + 0.12, seg / 6);
  if (lod < 2) {
    band(A1, 360 - A1, RTOP + 0.12, H + 0.12, RTOP - 0.1, H + 0.12, seg / 2);
    band(-A0, A0, RTOP - INS + 0.12, H + 0.12, RTOP - INS - 0.1, H + 0.12, seg / 6);
    band(A1, 360 - A1, RTOP - 0.1, H, RTOP - 0.1, H + 0.12, seg / 2, true);
    for (const [g0, g1] of [[A1 + 8, 360 - A1 - 8], [-55, 55]]) {
      const nn = Math.round((g1 - g0) / (lod ? 10 : 5));
      const gs = Array.from({ length: nn + 1 }, (_, i) => g0 + ((g1 - g0) * i) / nn);
      for (let i = 0; i < nn; i++) {
        const p0 = P(gs[i], roofR(gs[i]) - 0.08, H), p1 = P(gs[i + 1], roofR(gs[i + 1]) - 0.08, H);
        k.use(RAILGLASS); k.q(p0, p1, add(p1, UP, 1.05), add(p0, UP, 1.05), D(gs[i]));
      }
      k.use(STEEL); k.sweep(gs.map((a) => P(a, roofR(a) - 0.08, H + 1.07)), gs.map(() => UP), 0.06, -0.03, 0.03, lod === 0);
    }
    // low curved counter and seating, as seen from the air
    k.use({ mat: 'plaster', tint: '#d8d4cc' });
    band(150, 290, 3.6, H, 3.6, H + 0.55, 10); band(150, 290, 3.0, H, 3.0, H + 0.55, 10, true); band(150, 290, 3.65, H + 0.55, 2.95, H + 0.55, 10);
    for (const [a, sg] of [[150, -1], [290, 1]]) k.q(P(a, 3, H), P(a, 3.6, H), P(a, 3.6, H + 0.55), P(a, 3, H + 0.55), D(a + 90 * sg));
    k.use({ mat: 'fabric', tint: '#8c8478' });
    band(-35, 50, 5.6, H, 5.6, H + 0.45, 8); band(-35, 50, 4.9, H, 4.9, H + 0.45, 8, true); band(-35, 50, 5.6, H + 0.45, 4.9, H + 0.45, 8);
    for (const [a, sg] of [[-35, -1], [50, 1]]) k.q(P(a, 4.9, H), P(a, 5.6, H), P(a, 5.6, H + 0.45), P(a, 4.9, H + 0.45), D(a + 90 * sg));
    band(-35, 50, 5.6, H + 0.45, 5.6, H + 0.6, 8); band(-35, 50, 5.45, H + 0.45, 5.45, H + 0.6, 8, true);
    if (lod === 0) {
      k.use(glow(WARM, 1)); band(150, 290, 3.62, H + 0.42, 3.62, H + 0.48, 10);
      for (const a of [-20, 10, 40]) { const p = P(a, 4.2, 0); k.use(DARKWOOD); m.cyl(p[0], p[2], 0.4, y0 + H, y0 + H + 0.5, 10); }
      for (const a of [115, 315]) { const p = P(a, 5.4, 0); k.table(p[0], y0 + H, p[2], FRONT + a, DARKWOOD, { mat: 'fabric', tint: '#b8b0a0' }); }
      // plant enclosure
      const f = F(220, 5.6);
      k.use('louvre').bevel(f, -1.2, y0 + H, -0.6, 1.2, y0 + H + 0.45, 0.6);
      k.use('steel-dark'); for (const s of [-0.6, 0.6]) { const p = at(f, s, 0, 0); m.cyl(p[0], p[2], 0.4, y0 + H + 0.45, y0 + H + 0.49, 10); }
    }
    m.light({ pos: P(220, 4.5, H + 1.5), color: WARM, intensity: 0.6, range: 8 });
  }

  // ---- lettering following the curve of the rim ----
  if (lod < 2) {
    const em = 0.00095, h0 = 6.1, rr = prof(h0) - INS + 0.12, mid = (LETTERS[0][1] + LETTERS[LETTERS.length - 1][2]) / 2;
    for (const [ch, x0, x1, lo, hi] of LETTERS) {
      const a = (-((x0 + x1) / 2 - mid) * em * 180) / (Math.PI * rr), hw = ((x1 - x0) * em * 1.04) / 2, pad = (hi - lo) * em * 0.02;
      m.sign(F(a, rr), -hw, y0 + h0 + lo * em - pad, hw, y0 + h0 + hi * em + pad, 0, { text: ch, color: '#8e8a82', font: 'serif', glow: 1.4 });
      if (lod === 0) { k.use(STEEL); k.bar(P(a, prof(h0 + 0.25) - INS, h0 + 0.25), P(a, rr - 0.03, h0 + 0.25), 0.03); }
    }
  }
}
