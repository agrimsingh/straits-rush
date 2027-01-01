// The 2000 office tower and its river podium.
import type { Vec2 } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { Rng } from '../../../core/geom';
import { F, Kit, W, flip, ring, OUTB, ALL } from './kit';
import type { Hole, Zone } from './kit';
import { CLAD, CLAD2, DARK, WASH, carve, LAMP, LETTER, NEW, PAVE, PLINTH, ROOF, STEEL, archHead, cartouche, fret, letters, lobby, lobbyFront, logo, plant, raised, screen, surround, wordmark } from './parts';

const CX = 16.9, POD = 34, FL = 4.3, NF = 28, BAND = 11;
const fy = (i: number) => POD + i * FL;
// wall set back between the bays catches less light
const RECESS: HeroSurface = { ...CLAD, tint: '#e2e4e5', fill: 0.12, bounce: 0.22, glow: WASH.glow * 0.7 };
const MULL: HeroSurface = { ...CLAD2, tint: '#f4f5f5', fill: 0.6, bounce: 0.7 };
const LATTICE: HeroSurface = { ...CLAD2, tint: '#c4c6c9', fill: 0.1, bounce: 0.2 };
// seen from Battery Road the south strip mirrors the dark street
const SOUTH: Zone = { ...NEW, grade: { gain: 0.3, chroma: 0.2, steady: 0.9 } };
const GROOVE: HeroSurface = { ...CLAD2, tint: '#a4a7ab', fill: 0.05, bounce: 0.1, ao: 0.75, glow: WASH.glow * 0.4 };
const BRONZE: HeroSurface = { mat: 'paint', tint: '#6b5238', detail: 0, rough: 0.5, metal: 0.3, fill: 0.3 };
const SH = fy(NF); // 154.4

type P2 = [number, number];
const mir = ([u, v]: P2): P2 => [2 * CX - u, v];
// East half of the plan, from the river pier round to the south recess.
const HALF: P2[] = [[CX + 3.1, 0], [CX + 3.1, 3.0], [CX + 11.6, 10.8], [CX + 15.4, 10.8], [CX + 15.4, 14], [CX + 16.8, 14], [CX + 16.8, 20.2], [CX + 15.4, 20.2], [CX + 15.4, 25.8], [CX + 11.8, 30.0], [CX + 10.4, 30.0], [CX + 7.8, 25.4]];
const PLAN: P2[] = [...HALF, ...HALF.slice().reverse().map(mir)];
const fr = (a: P2, b: P2) => F(a[0], a[1], b[0], b[1]);
/** Frame on east edge i, or its mirror. */
const side = (i: number, east: boolean) => (east ? fr(HALF[i + 1], HALF[i]) : fr(mir(HALF[i]), mir(HALF[i + 1])));

// Occupied storeys read from night photos, where few windows are lit, in short runs on a handful of floors:
// [light in the strip, share of side windows lit].
const BUSY: Record<number, [number, number]> = { 26: [0.8, 0.6], 21: [1, 0.7], 20: [0, 0.5], 17: [0.7, 0.5], 13: [0.9, 0.7], 12: [0.6, 0.5], 8: [0, 0.6], 4: [0.8, 0.6] };
const rnd = (a: number, b: number, c = 0) => new Rng((Math.imul(a + 11, 73856093) ^ Math.imul(b + 7, 19349663) ^ Math.imul(c + 3, 83492791)) >>> 0);
/** Whether a face's tenant is in on storey i. Each face shifts the pattern so the four sides differ. */
function busy(i: number, col: number): [number, number] {
  const grp = Math.floor(col / 10), shiftBy = grp === 1 ? 0 : [0, 0, 3, 0, -4, 6, 0, 0, 2, 0][grp] ?? 0;
  return BUSY[i + shiftBy] ?? [0, 0];
}
const glass = (zone: Zone, lit: number, seed: number, o: Partial<HeroWindow> = {}): HeroWindow => ({ room: 'office-open', tint: zone.tint, lit, kelvin: 6000, blind: 0, seed, reflect: zone.reflect, grade: zone.grade, ...o });
const GAIN = 3.0;
function sideLit(i: number, col: number) { const r = rnd(i, col, 1), b = busy(i, col)[1]; return r.chance(b) ? GAIN * (r.chance(0.5) ? 0.8 : 1) : r.chance(0.025) ? GAIN * 0.6 : 0; }

function win(k: Kit, f: HeroFrame, o: Hole, d: number, floor: number, col: number, dep = 0.3, zone: Zone = NEW) {
  const [s0, h0, s1, h1] = o, w = glass(zone, sideLit(floor, col), floor * 31 + col);
  if (k.far) { k.pane(f, s0, h0, s1, h1, d + 0.06, w); return; }
  k.use(CLAD2); k.reveal(f, s0, h0, s1, h1, d - dep, d);
  k.pane(f, s0, h0, s1, h1, d - dep, w);
  if (k.near) { k.use(DARK); k.box(f, s0, h0, d - dep, s1, h0 + 0.07, d - dep + 0.06, 17); k.box(f, s0, h1 - 0.07, d - dep, s1, h1, d - dep + 0.06, 33); if (s1 - s0 > 2.4) { const x = (s0 + s1) / 2; k.box(f, x - 0.05, h0, d - dep, x + 0.05, h1, d - dep + 0.07, 13); } k.use(CLAD2); k.box(f, s0 - 0.05, h0 - 0.08, d, s1 + 0.05, h0, d + 0.06, 49); k.box(f, s0 - 0.05, h1, d, s1 + 0.05, h1 + 0.08, d + 0.05, 33); }
}

/** Continuous triple glazing strip, lit in the ceiling band of occupied storeys. */
function glazing(k: Kit, f: HeroFrame, c: number, h0: number, h1: number, d: number, col: number, w = 3.3, zone: Zone = NEW) {
  const s0 = c - w / 2, s1 = c + w / 2, dep = 0.25, mw = Math.min(0.44, Math.max(k.near ? 0.3 : 0.38, w * 0.105));
  const g = k.far ? d + 0.06 : d - dep;
  // the shader's bars stand in for the slim mullions and hold together at distance
  const bars: Partial<HeroWindow> = { bars: [3, 1], frameColor: '#eceeee', grade: { ...zone.grade, bar: mw } };
  const run = (a: number, b: number, lit = 0) => { if (b - a > 0.05) k.pane(f, s0, a, s1, b, g, glass(zone, lit, col * 7 + Math.round(a), { ...bars, crop: [0, 0, 1, 1] })); };
  if (!k.far) {
    k.use(CLAD2); k.reveal(f, s0, h0, s1, h1, d - dep, d);
    k.use(MULL);
    for (let j = 1; j < 3; j++) { const x = s0 + (j * w) / 3; k.box(f, x - mw / 2, h0, d - dep, x + mw / 2, h1, d - 0.08, 13); }
  }
  let y = h0;
  for (let i = 0; i < NF; i++) {
    const b = busy(i, col)[0]; if (!b) continue;
    const a0 = fy(i) + 1.5, a1 = fy(i) + 3.3;
    if (a0 < y || a1 > h1) continue;
    run(y, a0); run(a0, a1, GAIN * b); y = a1;
  }
  run(y, h1);
}

function column(c: number, i0: number, i1: number, w = 1.6, sill = 0.85): Hole[] { const o: Hole[] = []; for (let i = i0; i < i1; i++) o.push([c - w / 2, fy(i) + sill, c + w / 2, fy(i) + 3.6]); return o; }
function windows(k: Kit, f: HeroFrame, hs: Hole[], d: number, i0: number, col: number, zone: Zone = NEW) {
  if (k.far) {
    const w = hs[0][2] - hs[0][0];
    k.pane(f, hs[0][0] - 0.1, fy(i0), hs[0][2] + 0.1, fy(i0 + hs.length), d + 0.06, glass(zone, 0, col, { cell: [w + 0.2, FL], litShare: 0, frame: [0.12, 0.35], frameColor: '#e0e1e0' }));
    hs.forEach((o, q) => { const l = sideLit(i0 + q, col); if (l) k.pane(f, o[0], o[1], o[2], o[3], d + 0.2, glass(zone, l, col * 31 + q)); });
    return;
  }
  hs.forEach((o, q) => win(k, f, o, d, i0 + q, col, 0.3, zone));
}
function plain(k: Kit, f: HeroFrame, h0: number, h1: number) { k.use(CLAD); k.rect(f, 0, h0, f.len, h1); }

/** Facade with a central strip between two projecting window bays. */
function bayFace(k: Kit, f: HeroFrame, h0: number, i0: number, col: number, out = 0.7, sw = 1.8, ww = 1.55, maxB = 3.1, zone: Zone = NEW, lights = 3, sill = 0.85) {
  const c = f.len / 2, bw = Math.min(maxB, c - sw - 0.4), top = fy(NF - 1);
  const gTop = SH;
  k.use(RECESS); k.wall(f, 0, h0, f.len, SH, 0, k.far ? [] : [[c - sw, h0, c + sw, gTop]]);
  glazing(k, f, c, h0, gTop, 0, col, sw * 2, zone);
  for (const g of [-1, 1]) {
    const a = g < 0 ? c - sw - bw : c + sw, b = a + bw, m = (a + b) / 2, hs = column(m, i0, NF - 1, ww, sill);
    k.use(CLAD);
    if (k.far) k.box(f, a, h0, 0, b, top, out); else { k.box(f, a, h0, 0, b, top, out, 28); k.wall(f, a, h0, b, top, out, hs); }
    windows(k, f, hs, out, i0, col + 1 + (g > 0 ? 1 : 0), zone);
    // three-light clerestory above the bay
    const o: Hole = [a + 0.2, top + 0.5, b - 0.2, SH - 0.5];
    k.pane(f, o[0], o[1], o[2], o[3], 0.04, glass(zone, sideLit(NF - 1, col + (g > 0 ? 2 : 1)), col + g));
    if (!k.far) { k.use(CLAD); for (const t of Array.from({ length: lights - 1 }, (_, i) => (i + 1) / lights)) { const x = o[0] + (o[2] - o[0]) * t; k.box(f, x - 0.12, o[1], 0, x + 0.12, o[3], 0.3, 13); } k.box(f, a, o[3], 0, b, SH, 0.4, 61); k.box(f, a, top, 0, a + 0.2, o[3], 0.35, 13); k.box(f, b - 0.2, top, 0, b, o[3], 0.35, 13); }
  }
  if (!k.far) { k.use(CLAD); k.box(f, 0, SH, -0.2, f.len, SH + 0.6, 0.45, 61); }
}

/** Open screen wall with arched openings, for the crown. */
function arcade(k: Kit, f: HeroFrame, h0: number, h1: number, n: number, o0: number, o1: number, th = 0.8) {
  const seg = f.len / n, hs: Hole[] = [];
  for (let i = 0; i < n; i++) hs.push([i * seg + seg * 0.14, o0, (i + 1) * seg - seg * 0.14, o1]);
  const back = flip(f, -th);
  k.use(CLAD); k.wall(f, 0, h0, f.len, h1, 0, hs); k.wall(back, 0, h0, f.len, h1, 0, hs.map(([a, b, c, d]) => [f.len - c, b, f.len - a, d]));
  k.box(f, 0, h0, -th, f.len, h1, 0, 28);
  for (const [a, b, c, d] of hs) {
    k.use(CLAD2); k.reveal(f, a, b, c, d, -th, 0);
    k.use(CLAD); if (!k.far) archHead(k, f, a, c, d - 1.0, d, 0.9, -th, 0);
    if (k.near) { k.use(DARK); k.box(f, (a + c) / 2 - 0.06, b, -0.5, (a + c) / 2 + 0.06, d, -0.35, 15); k.box(f, a, b + 0.8, -0.5, c, b + 0.92, -0.35, 51); }
  }
  if (!k.far) { k.use(CLAD); k.box(f, 0, h1 - 0.3, -th - 0.1, f.len, h1 + 0.1, 0.15, 63); }
}

function tower(k: Kit) {
  const CR = 164.5;
  // River pier
  const N = fr(HALF[0], mir(HALF[0]));
  k.use(CLAD); k.wall(N, 0, -0.5, N.len, SH, 0, k.far ? [] : [[N.len / 2 - 1.65, BAND, N.len / 2 + 1.65, SH]]);
  glazing(k, N, N.len / 2, BAND, SH, 0, 0);
  arcade(k, N, SH, 168, 1, SH + 0.8, SH + 3.6, 1.0);
  // the crown emblem was taken down; a faint outline remains above the arch
  if (k.near) {
    k.piece('emblem', { ...CLAD2, tint: '#e6e5e3' }, N, N.len / 2, 163.2, 0, [1.9, 1.9, 0.3]);
    k.use(CLAD2); const m = N.len / 2; k.bar(N, m - 2.1, SH + 1.0, m + 2.1, SH + 2.9, 0.22, -0.5, -0.3); k.bar(N, m - 2.1, SH + 2.9, m + 2.1, SH + 1.0, 0.22, -0.5, -0.3);
  }
  k.use(CLAD); k.box(N, 0, SH, -4.5, 0.6, 168, -1.0, 46); k.box(N, N.len - 0.6, SH, -4.5, N.len, 168, -1.0, 46);
  k.box(N, 0.6, SH + 4.2, -4.5, N.len - 0.6, 168, -1.0, 35); k.box(N, 0.6, SH, -4.5, N.len - 0.6, SH + 4.2, -3.9, 3);
  k.use(ROOF); k.cap(ring([[CX - 3.1, 1], [CX + 3.1, 1], [CX + 3.1, 4.5], [CX - 3.1, 4.5]]), 168);

  for (const east of [true, false]) {
    const col = east ? 10 : 40;
    // pier flank with one window column
    let f = side(0, east); let hs = column(f.len / 2, 0, NF - 1, 1.3);
    k.use(CLAD); k.wall(f, 0, POD - 1, f.len, SH, 0, k.far ? [] : hs); windows(k, f, hs, 0, 0, col);
    // diagonal
    f = side(1, east); bayFace(k, f, POD - 1, 0, col + 3);
    arcade(k, f, SH, CR, 3, SH + 1.2, SH + 3.8);
    wordmark(k, f, f.len / 2, SH + 6.9, 1.5, 0, CLAD2);
    // lattice bay
    f = side(2, east); const LT = fy(NF - 1);
    hs = []; for (let i = 0; i < NF - 1; i++) hs.push([f.len / 2 - 1.0, fy(i) + 1.0, f.len / 2 + 1.0, fy(i) + 3.5]);
    k.use(CLAD); k.wall(f, 0, POD - 1, f.len, LT, 0, k.near ? hs : []);
    hs.forEach((o) => fret(k, f, o, 0, LATTICE, 'lattice'));
    f = side(3, east); plain(k, f, POD - 1, LT);
    // side pier
    plain(k, side(4, east), POD - 1, SH);
    f = side(5, east);
    const g0 = east ? -0.5 : 25;
    k.use(CLAD); k.wall(f, 0, g0, f.len, SH, 0, k.far ? [] : [[f.len / 2 - 1.65, east ? BAND : 26, f.len / 2 + 1.65, SH]]);
    glazing(k, f, f.len / 2, east ? BAND : 26, SH, 0, col + 8);
    plain(k, side(6, east), 11, SH);
    f = side(7, east); plain(k, f, east ? 11 : 24, SH);
    if (k.near) { k.use(CLAD2); k.box(f, f.len / 2 - 0.3, 26, 0, f.len / 2 + 0.3, SH, 0.25, 13); }
    // south chamfer
    f = side(8, east); hs = column(f.len / 2, 0, NF + 2, 1.7, 0.6);
    k.use(CLAD); k.wall(f, 0, east ? 11 : 24, f.len, CR + 1.5, 0, k.far ? [] : hs); windows(k, f, hs, 0, 0, col + 12);
    if (!k.far) { k.use(CLAD); k.box(f, 0.2, 26, 0, 0.6, CR + 1.5, 0.3, 29); k.box(f, f.len - 0.6, 26, 0, f.len - 0.2, CR + 1.5, 0.3, 29); }
    f = side(9, east); plain(k, f, east ? 50 : 24, CR + 1.5);
    // inner flank of the south pier, split by a deep groove
    f = side(10, east); {
      const y0 = east ? 50 : 24, a = east ? 0.5 : f.len - 1.8, b = a + 1.3, groove: Hole = [a, 50, b, CR + 1.5];
      k.use(CLAD); k.wall(f, 0, y0, f.len, CR + 1.5, 0, k.far ? [] : [groove]);
      if (k.far) { k.use(GROOVE); k.rect(f, a, 50, b, CR + 1.5, 0.05); }
      else { k.use(GROOVE); k.reveal(f, a, 50, b, CR + 1.5, -1.4, 0); k.rect(f, a, 50, b, CR + 1.5, -1.4); }
    }
    // crown of the south pier
    const cp: P2[] = [HALF[7], HALF[8], HALF[9], HALF[10], HALF[11], [HALF[11][0], 20.2]];
    const R = ring(east ? cp : cp.map(mir));
    k.use(CLAD);
    for (const [a, b] of [[cp[5], cp[4]], [cp[0], cp[5]]]) { const e = east ? fr(a, b) : fr(mir(b), mir(a)); k.rect(e, 0, SH, e.len, CR + 1.5); }
    k.use(ROOF); k.cap(R, CR + 1.5);
    // roof over the lattice bay
    const lb: P2[] = [HALF[2], HALF[3], HALF[4], [HALF[2][0], 14]];
    const LR = ring(east ? lb : lb.map(mir));
    k.use(ROOF); k.cap(LR, LT);
    k.use(CLAD); const q = east ? fr([HALF[2][0], 14], HALF[2]) : fr(mir(HALF[2]), [mir(HALF[2])[0], 14]); k.rect(q, 0, LT, q.len, SH + 1);
    const q2 = east ? fr(HALF[4], [HALF[2][0], 14]) : fr([mir(HALF[2])[0], 14], mir(HALF[4])); k.rect(q2, 0, LT, q2.len, SH + 1);
  }

  // South recess
  const S = fr(mir(HALF[11]), HALF[11]);
  bayFace(k, S, 24, 0, 80, 0.8, 3.3, 1.7, 3.6, SOUTH, 2, 0.6);
  k.use(CLAD); k.rect(S, 0, SH, S.len, SH + 3.6);
  if (!k.far) { k.use({ mat: 'louvre', tint: '#8f9294' }); k.rect(S, 1.5, SH + 1.0, S.len - 1.5, SH + 3.0, 0.05); }
  // sign beam spanning the recess
  const B = F(CX - 10.4, 30.0, CX + 10.4, 30.0), b0 = 160.2, b1 = CR + 1.5, bm = (b0 + b1) / 2;
  k.use(CLAD); k.box(B, 0, b0, -2.2, B.len, b1, 0, ALL);
  if (!k.far) { k.use(CLAD2); k.box(B, 0, b0 - 0.15, -2.3, B.len, b0 + 0.1, 0.1, 51); k.box(B, 0, b1 - 0.1, -2.3, B.len, b1 + 0.1, 0.1, 51); }
  // the emblem overhangs the west pier and the lettering fills the beam
  logo(k, B, 1.8, bm, 2.8, 0.1);
  const ink: HeroSurface = { ...LETTER, bounce: 0, glow: 1.4, glowColor: '#f4f6ff' };
  raised(k, B, 'zh', 6.4, bm - 0.6, 19.2, bm + 2.3, 0.02, 1.2, ink);
  raised(k, B, 'en', 6.4, bm - 2.3, 19.2, bm - 1.1, 0.02, 1.2, ink);

  // Roof deck, parapets and plant
  const R = ring(PLAN);
  k.use(ROOF); k.cap(R, SH);
  for (const east of [true, false]) for (const i of [4, 5, 6]) { const f = side(i, east); k.use(CLAD); k.box(f, 0, SH, -0.4, f.len, SH + 1.4, 0, 31); }
  k.use(CLAD); k.box(S, 0, SH, -0.4, S.len, SH + 3.6, 0, 18);
  plant(k, CX - 4.5, 11, CX + 4.5, 21, SH, 4.5);
  if (!k.far) {
    k.use(CLAD2); k.block(CX - 3, 6.5, CX + 3, 10, SH, SH + 3.5);
    for (const u of [CX - 9, CX + 7]) { k.use(STEEL); k.block(u, 15, u + 2.5, 19, SH, SH + 2.2); if (k.near) { k.use(DARK); for (const v of [16, 18]) { const p = W(u + 1.25, v); k.cyl(p[0], p[1], 0.8, SH + 2.2, SH + 2.6, 12); } } }
    k.use(STEEL); k.block(CX - 5, 22.5, CX + 5, 23.3, SH + 1.5, SH + 2.1); k.block(CX - 1, 22, CX + 1, 23.8, SH, SH + 1.5);
    const p = W(CX + 3, 13); k.cyl(p[0], p[1], 0.15, SH + 4.5, 167, 6, 0.06);
    k.use({ mat: 'emissive', tint: '#ff3020', glow: 3, glowColor: '#ff2010' }); k.cyl(p[0], p[1], 0.2, 167, 167.4, 6);
  }

  // Annex beside the historic roof
  const A0 = 20.2, A1 = 24.4, AU = 33.6, AT = 64;
  const AE = F(AU, A1, AU, A0);
  k.use(CLAD); k.wall(AE, 0, 11, AE.len, AT, 0, k.far ? [] : [[0.6, 14, AE.len - 0.6, AT - 1.5]]);
  glazing(k, AE, AE.len / 2, 14, AT - 1.5, 0, 90, AE.len - 1.2);
  k.use(CLAD); k.rect(F(31.5, A1, AU, A1), 0, 11, AU - 31.5, AT); k.rect(F(31.5, A0, 31.5, A1), 0, 50, A1 - A0, AT);
  if (!k.far) k.box(AE, 0, AT - 0.4, -2.2, AE.len, AT + 0.1, 0.15, 61);
  k.use(ROOF); k.cap(ring([[31.5, A0], [AU, A0], [AU, A1], [31.5, A1]]), AT);
}

const PODIUM: HeroSurface = { ...CLAD, fill: 0.25, bounce: 0.5, glow: WASH.glow * 0.7 };
function podiumFace(k: Kit, f: HeroFrame, centres: number[], col: number, gap?: [number, number], depth = 6) {
  const tall: Hole[] = centres.map((c) => [c - 1.15, BAND + 0.5, c + 1.15, BAND + 8.5]);
  const lat: Hole[] = centres.map((c) => [c - 1.5, POD - 8.6, c + 1.5, POD - 5.6]);
  const low: Hole[] = centres.filter((_, i) => gap || i === 0).map((c) => [c - 1.5, 0, c + 1.5, 6.4]);
  const spans: [number, number][] = gap ? [[0, gap[0]], [gap[1], f.len]] : [[0, f.len]];
  k.use(PODIUM);
  for (const [a, b] of spans) k.wall(f, a, -0.5, b, POD, 0, k.far ? [] : [...tall, ...low, ...(k.near ? lat : [])]);
  tall.forEach((o, i) => {
    // every tall window shares one dark glass
    const w: HeroWindow = { room: 'office', tint: '#2a3242', lit: i === 4 ? 0.4 : 0, kelvin: 3500, blind: 0, seed: col, reflect: 0.4, bars: [1, 3], frameColor: '#6b5238', grade: { gain: 0.65, chroma: 0.1, steady: 0.95, bar: 0.06, recess: [0.45, 0.45] } };
    if (k.far) { k.pane(f, o[0], o[1], o[2], o[3], 0.06, w); return; }
    k.use(CLAD2); k.reveal(f, o[0], o[1], o[2], o[3], -0.45, 0); k.pane(f, o[0], o[1], o[2], o[3], -0.45, w);
    if (k.near) {
      // an inset bronze rectangle over a cluster of transoms, after commons-64147176
      k.use(BRONZE); const [a, y0, b, y1] = o, e = 0.32, t = 0.035, mid = y0 + 4.4;
      const H = (x0: number, x1: number, y: number) => k.box(f, x0, y - t, -0.45, x1, y + t, -0.39, 49);
      const V = (x: number, p: number, q: number) => k.box(f, x - t, p, -0.45, x + t, q, -0.4, 13);
      V(a + e, y0, y1 - e); V(b - e, y0, y1 - e); H(a + e, b - e, y1 - e); H(a + e, b - e, y0 + e);
      for (const y of [0, 0.45, 0.9]) H(a, b, mid + y);
      H(a, b, y0 + 2.2);
      k.box(f, a, y1 - 0.1, -0.45, b, y1, -0.38, 33);
      // raised panels flank the head of each window
      k.use(CLAD2); k.soft(f, a - 0.4, mid + 0.6, 0, a, y1 + 0.35, 0.14, 0.03, OUTB); k.soft(f, b, mid + 0.6, 0, b + 0.4, y1 + 0.35, 0.14, 0.03, OUTB);
      k.soft(f, a, y1, 0, b, y1 + 0.35, 0.14, 0.03, 49); k.soft(f, a - 0.1, y0 - 0.15, 0, b + 0.1, y0, 0.16, 0.03, OUTB);
    }
  });
  lat.forEach((o) => { if (k.far) fret(k, f, o, 0, LATTICE, 'lattice'); else { if (k.near) { k.use(CLAD2); k.reveal(f, o[0], o[1], o[2], o[3], -0.08, 0); } k.tile(f, carve('lattice', { ...LATTICE, tint: '#cfd1d3', bounce: 0.5 }), o[0], o[1], o[2], o[3], k.near ? -0.08 : 0.04); } k.use(CLAD2); surround(k, f, o, 0, 0.22, 0.25); if (!k.far) k.box(f, o[0] - 0.35, o[1] - 0.36, 0, o[2] + 0.35, o[1] - 0.2, 0.35, OUTB); });
  low.forEach((o) => {
    if (k.far) { k.pane(f, o[0], 0, o[2], o[3], 0.06, { room: 'lobby', tint: '#4a4a48', lit: 0.3, kelvin: 3600 }); return; }
    k.use(CLAD2); k.reveal(f, o[0], -0.3, o[2], o[3], -2.5, 0);
    k.use(PLINTH); k.box(f, o[0], -0.3, -2.5, o[2], 0.1, 0.3, 1); k.use(PAVE); k.box(f, o[0], -0.3, -2.5, o[2], 0.1, 0.3, 16);
    screen(k, f, o[0], 0.1, o[2], o[3], -2.4, DARK, 1.8, 1.5);
    if (k.near) {
      k.use(LAMP); k.box(f, o[0] + 0.8, o[3] - 0.05, -1.5, o[2] - 0.8, o[3], -1.0, 32);
      k.use(CLAD2); k.soft(f, o[0], 0.1, -0.5, o[0] + 0.15, o[3], -0.2, 0.03, 9); k.soft(f, o[2] - 0.15, 0.1, -0.5, o[2], o[3], -0.2, 0.03, 5); k.box(f, o[0], o[3] - 0.15, -0.5, o[2], o[3], -0.2, 35);
      k.use(PLINTH); k.box(f, o[0], 0.1, -2.4, o[0] + 0.05, 0.7, -0.5, 25); k.box(f, o[2] - 0.05, 0.1, -2.4, o[2], 0.7, -0.5, 21);
    }
  });
  for (const [x0, x1] of spans) {
    const hs = low.filter((o) => o[0] >= x0 && o[2] <= x1); if (!hs.length) continue;
    const a = hs[0][0] - 0.3, b = hs[hs.length - 1][2] + 0.3;
    lobby(k, f, a, b, 0.1, 7, -2.55, depth, false, 0.25, 0.3); lobbyFront(k, f, a, b, 0.1, 7, -2.56, hs);
    k.light(k.p(f, (a + b) / 2, 4.5, -1), '#ffdcb0', 1.0, 10, undefined, undefined, !!gap && x0 === 0);
  }
  if (k.far) return;
  for (const [a, b] of spans) {
    k.use(CLAD);
    k.mould(f, a, b, [[0, BAND - 0.9], [0.12, BAND - 0.85], [0.12, BAND - 0.7], [0.04, BAND - 0.68], [0.04, BAND - 0.3], [0.2, BAND - 0.2], [0.2, BAND], [0, BAND]]);
    k.mould(f, a, b, [[0, POD - 1.0], [0.1, POD - 0.95], [0.1, POD - 0.8], [0.03, POD - 0.78], [0.03, POD - 0.35], [0.2, POD - 0.25], [0.2, POD], [-0.4, POD], [-0.4, POD - 1.2]]);
    if (k.near) for (let x = a + 1.2; x < b - 0.8; x += 2.4) { cartouche(k, f, x, BAND - 0.49, 0.04, 0.7, 0.34, CLAD2); cartouche(k, f, x, POD - 0.57, 0.03, 0.7, 0.36, CLAD2); }
  }
  k.use(PLINTH);
  const xs = [0, ...low.flatMap((o) => [o[0], o[2]]), f.len];
  for (let i = 0; i < xs.length; i += 2) k.soft(f, xs[i], -0.5, 0, xs[i + 1], 0.6, 0.1, 0.03);
}

function podium(k: Kit) {
  const E = 2 * CX;
  const N = F(E, 0, 0, 0), cs = [2.6, 6.8, 11.0, E - 11.0, E - 6.8, E - 2.6];
  podiumFace(k, N, cs, 100, [CX - 3.1, CX + 3.1]);
  // signs stand proud of the glazing strip
  logo(k, N, CX - 4.3, POD - 3.4, 1.75, 0.05);
  raised(k, N, 'zh', CX - 1.8, POD - 3.85, CX + 7.0, POD - 1.5, 0.15, 2);
  raised(k, N, 'en', CX - 1.8, POD - 5.15, CX + 7.0, POD - 4.1, 0.15, 2.5);
  logo(k, N, CX - 7.6, 8.4, 1.0, 0);
  letters(k, N, 'zh', CX - 6.3, 7.65, CX - 0.5, 9.15, 0, { ...CLAD2, glow: 0.5, glowColor: '#fff4e6' });
  letters(k, N, 'en', CX - 0.1, 7.85, CX + 8.7, 8.95, 0, { ...CLAD2, glow: 0.5, glowColor: '#fff4e6' });

  const Ef = F(E, 14, E, 0);
  podiumFace(k, Ef, [3.0, 7.2, 11.4], 110, undefined, 5);
  if (!k.far) {
    k.use({ mat: 'aluminium', tint: '#9da0a3' }); k.box(Ef, 0.5, 4.6, 0, 13.5, 5.1, 2.6, ALL);
    k.use(LAMP); if (k.near) for (let i = 0; i < 6; i++) k.box(Ef, 1.5 + i * 2.1, 4.57, 1.2, 2.3 + i * 2.1, 4.6, 1.6, 32);
    k.light(k.p(Ef, 7, 4.2, 1.5), '#ffdcb0', 0.9, 9);
  }
  const Wf = F(0, 0, 0, 14);
  k.use(CLAD); k.rect(Wf, 0, -0.5, 14, POD);
  const R: Vec2[] = ring([[0, 0], [E, 0], [E, 14], [0, 14]]);
  k.use(ROOF); k.cap(R, k.far ? POD : POD - 1.2);
  if (!k.far) { k.use(CLAD); k.box(Wf, 0, POD - 1.2, -0.4, 14, POD, 0, 18); }
  plant(k, 25, 3, 30, 7, POD - 1.2, 2.2); plant(k, 4, 3, 8.5, 7, POD - 1.2, 2.2);
}

/** The city's glow reaches the tower mostly from the north-east, so each facet takes its own share of the wash. */
function shadeWash(k: Kit, from: number) {
  const m = k.m, seen = new Map<string, number>(), lx = 0.45, lz = -0.89;
  for (let i = from; i < m.faces.length; i++) {
    const f = m.faces[i], s = f.surf >= 0 ? m.surfs[f.surf] : undefined;
    if (!s || s.glowColor !== WASH.glowColor || !s.glow) continue;
    const v = m.idx[f.start] * 3, nx = m.nrm[v], ny = m.nrm[v + 1], nz = m.nrm[v + 2];
    const q = Math.round((Math.abs(ny) > 0.7 ? 0.6 : 0.95 + 0.15 * (nx * lx + nz * lz)) * 8) / 8;
    const key = `${f.surf}:${q}`;
    let j = seen.get(key);
    if (j === undefined) seen.set(key, (j = m.surfs.push({ ...s, glow: +(s.glow * q).toFixed(4) }) - 1));
    f.surf = j;
  }
}

export function towerAndPodium(k: Kit) { const from = k.m.faces.length; tower(k); podium(k); shadeWash(k, from); }
