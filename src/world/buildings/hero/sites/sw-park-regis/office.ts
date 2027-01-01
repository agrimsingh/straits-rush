// 21 Merchant Road: a teal curtain-wall office block over a drive-through porte-cochère.
import type { HeroFrame, HeroWindow } from '../../api';
import type { Vec2 } from '../../../core/types';
import { curtainGlass, glazing, mullions } from '../sw-havelock-2/kit';
import { at, back, block, greenWall, BOX, cyl, flat, front, lotus, M, nw, OUT, outline, pier, plantRoom, rear, se, slabY, spill, TEAL, WHITE } from './kit';
import type { K } from './kit';
import { GREENWALL } from './layout';
import { farRoom, frontage, glaze, kit } from './rooms';

/** Plan in grid space. */
export const O = { s0: 71.2, b0: 83.4, b1: 98.4, n0: 107.0, s1: 109.2, back: 9.6, main: 29.2, bay: 31.2, notch: 27.2, core: 19.4 };
const BASE = 6.0, FL = 4.4, SP = 1.1, FLOORS = 6, ROOF = BASE + FL * FLOORS, TOP = ROOF + 2.0, MOD = 1.34;
const BAYTOP = BASE + 5 * FL + SP;
const GLASS = curtainGlass(TEAL, '#2c3e40', 0.75, { chroma: 0.1, steady: 0.5, see: 0.3, reflect: 0.2, barW: 0.08 });
const SPANDREL: HeroWindow = { room: 'dark', tint: TEAL, lit: 0, reflect: 0.2, depth: 0.3, seed: 7, grade: { ...GLASS.grade, bar: 0.07 }, frameColor: GLASS.bar };

export const officeOutline: Vec2[] = [[O.s0, O.back], [O.s1, O.back], [O.s1, O.notch], [O.n0, O.notch], [O.n0, O.main], [O.b1, O.main], [O.b1, O.bay], [O.b0, O.bay], [O.b0, O.main], [O.s0, O.main]];
const mainOutline: Vec2[] = [[O.s0, O.back], [O.s1, O.back], [O.s1, O.notch], [O.n0, O.notch], [O.n0, O.main], [O.s0, O.main]];

/** Curtain wall from floor `f0` for `n` floors, topped by a spandrel band of `cap` metres. */
function curtain(k: K, f: HeroFrame, id: number, f0: number, n: number, cap: number, s0 = 0, s1 = f.len) {
  const { m, g, lod } = k, y0 = g + BASE + f0 * FL, y1 = y0 + n * FL, cols = Math.max(1, Math.round((s1 - s0) / MOD));
  if (n > 0) glazing(kit(k), f, s0, y0 - g, s1, y1 - g, 0, GLASS, id * 13 + f0, MOD * 3, 3, n, 3);
  if (cap > 0) m.pane(f, s0, y1, s1, y1 + cap, 0, { ...SPANDREL, bars: [cols, 1] });
  if (lod > 0) return;
  if (id !== 6) mullions(kit(k), f, s0, y0 - g, s1, y1 + cap - g, cols, 0, M.mullion);
  if (id !== 6 && n > 0) mullions(kit(k), f, s0, y0 - g, s1, y1 - g, 0, n * 3, M.mullion);
  // Aluminium edge trims.
  m.use(M.trim);
  for (const s of [s0, s1 - 0.08]) m.box(f, s, y0, -0.08, s + 0.08, y1 + cap, 0.07, OUT);
  m.box(f, s0, y0 - 0.06, -0.1, s1, y0 + 0.06, 0.08, 1 | 16 | 32);
  m.box(f, s0, y1 + cap - 0.08, -0.3, s1, y1 + cap + 0.04, 0.08, 1 | 16 | 32);
}

function upper(k: K) {
  const { m, lod, g } = k, cap = TOP - ROOF;
  curtain(k, front(O.b1, O.n0, O.main), 1, 0, FLOORS, cap);
  curtain(k, front(O.s0, O.b0, O.main), 2, 0, FLOORS, cap);
  curtain(k, front(O.n0, O.s1, O.notch), 3, 0, FLOORS, cap);
  curtain(k, se(O.n0, O.notch, O.main), 4, 0, FLOORS, cap);
  const end = se(O.s1, O.back, O.notch);
  curtain(k, end, 5, 0, FLOORS, cap);
  curtain(k, nw(O.s0, O.back, O.main), 6, 0, FLOORS, cap);
  // Projecting bay that stops one floor short, leaving a slot with a white pier.
  curtain(k, front(O.b0, O.b1, O.bay), 7, 0, 5, SP);
  curtain(k, nw(O.b0, O.main, O.bay), 8, 0, 5, SP);
  curtain(k, se(O.b1, O.main, O.bay), 9, 0, 5, SP);
  m.use(M.roof); slabY(m, O.b0, O.b1, O.main, O.bay, g + BAYTOP);
  const slot = front(O.b0, O.b1, O.main), y = g + BAYTOP, yt = g + BASE + 5 * FL + FL;
  m.use(M.wall2); m.rect(slot, 0, y, slot.len, y + 1.1);
  m.use(M.clad); m.box(slot, slot.len / 2 - 0.6, y, 0, slot.len / 2 + 0.6, y + 1.1, 0.8, OUT);
  if (lod === 0) {
    glazing(kit(k), slot, 0, y + 1.1 - g, slot.len, yt - g, 0, GLASS, 77, 5, 4);
    m.use(M.soffit); flat(m, slot, 0, slot.len, 0, 0.8, y + 1.1, true);
    m.use(M.clad2); m.rect(slot, 0, y + 1.1, slot.len, y + 1.3, 0.8);
  } else m.pane(slot, 0, y + 1.1, slot.len, yt, 0, { room: 'office-open', tint: TEAL, lit: 0.4, reflect: 0.2, cell: [5, 2.2], litShare: 0.3, bars: [4, 1], frameColor: GLASS.bar, seed: 77, grade: GLASS.grade });
  curtain(k, slot, 10, FLOORS, 0, cap);

  backWall(k);
  // Roof.
  m.use(M.roof); m.cap(outline(mainOutline), g + TOP - (lod === 0 ? 1.0 : 0));
  if (lod === 0) {
    m.use(M.wall2);
    for (const f of [front(O.s0, O.n0, O.main), nw(O.s0, O.back, O.main), rear(O.s0, O.s1, O.back), end, front(O.n0, O.s1, O.notch), se(O.n0, O.notch, O.main)]) back(m, f, 0.3, g + TOP - 1, f.len - 0.3, g + TOP, -0.3);
  }
  plantRoom(k, 80, 94, 13, 20, g + TOP - 1, 3.2);
}

/** Service side, turned away from Merchant Road. */
function backWall(k: K) {
  const { m, g } = k, f = rear(O.s0, O.s1, O.back), L = f.len, y0 = g + BASE, y1 = g + TOP, a = 13.5, b = 26.5, scr = g + ROOF;
  {
    for (const [p, q] of [[0, a], [b, L]]) m.pane(f, p, y0, q, scr, 0, { room: 'office', tint: TEAL, lit: 0.4, kelvin: 4000, reflect: 0.5, cell: [(q - p) / 3, FL], litShare: 0.2, frame: [0.35, 0.5], frameColor: WHITE, seed: p + 3 });
    m.use(M.louvreTex); m.rect(f, a, y0, b, scr, 0);
    m.use(M.wall); m.rect(f, 0, scr, L, y1, 0);
    return;
  }
}

function ground(k: K) {
  const { m, lod, g } = k, top = g + BASE, f = front(O.s0, O.s1, O.main), X = (s: number) => O.s1 - s;
  // Soffit and the paved drive.
  m.use(M.soffit); m.cap(outline(officeOutline), top, true);
  if (lod < 2) { m.use(M.drive); slabY(m, O.s0, O.s1 + 2.5, O.back, O.bay + 0.5, g + 0.06); }

  // Piers along the front; the last bay stays open for cars leaving.
  const piers = [O.s0 + 0.7, 78.6, O.b0 + 0.9, 90.9, O.b1 - 0.9, O.n0 - 0.8];
  for (const s of piers) pier(k, f, X(s), s > O.b0 && s < O.b1 ? 1.3 : -0.6, 1.3, 1.2, g - 0.5, top);
  // White slab edge under the curtain wall, and downstand beams.
  m.use(M.beam);
  for (const e of [front(O.b1, O.n0, O.main), front(O.s0, O.b0, O.main), front(O.n0, O.s1, O.notch), se(O.n0, O.notch, O.main), se(O.s1, O.back, O.notch), nw(O.s0, O.back, O.main), front(O.b0, O.b1, O.bay), nw(O.b0, O.main, O.bay), se(O.b1, O.main, O.bay)]) {
    m.rect(e, 0, top - 0.35, e.len, top, -0.05);
    if (lod === 0) flat(m, e, 0, e.len, -0.05, 0.02, top, true);
  }
  m.box(f, X(O.b0), top - 0.9, -1.1, X(O.s0), top, -0.1, 1 | 2 | 32);
  m.box(f, X(O.n0), top - 0.6, -1.1, X(O.b1), top, -0.1, 1 | 2 | 32);
  if (lod === 0) {
    for (const s of piers) block(m, s - 0.5, s + 0.5, O.core, O.main - 0.5, top - 0.4, top, 4 | 8 | 32);
    m.use(M.lamp);
    for (let s = O.s0 + 2; s < O.s1 - 1; s += 2.6) for (const o of [22, 26.8]) slabY(m, s - 0.1, s + 0.1, o - 0.1, o + 0.1, top - 0.02, true);
    m.use(M.yellow);
    for (let i = 0; i < 9; i++) slabY(m, 105.5, 108.5, 21 + i * 0.75, 21.4 + i * 0.75, g + 0.08);
    for (const s of piers) m.light({ pos: at(f, X(s) + 3.5, top - 1.2, -5), color: '#ffdcb4', intensity: 0.6, range: 10, spill: false });
  }
  spill(k, f, X(91), g + 4.5, 0.5, true);
  spill(k, f, X(104), g + 4.5, -1);
  spill(k, f, X(75), g + 4.5, -0.5);

  // Hotel mark on the end pier.
  const endP = se(O.n0 - 0.15, O.main - 1.2, O.main);
  if (lod < 2) {
    lotus(m, endP, 0.6, g + 3.5, 0.03, 0.55);
    m.sign(endP, 0.08, g + 2.95, 1.12, g + 3.15, 0.03, { text: 'PARK REGIS', color: '#3a3a3c', glow: 0.2, weight: 600 });
    lotus(m, f, X(O.n0 - 0.8), g + 3.5, 0.03, 0.55);
  }

  // Core behind the drive.
  const c0 = O.s0 + 0.4, c1 = O.s1 - 2.2, cf = front(c0, c1, O.core), L = cf.len;
  const gw = 0;
  // Living wall on a dark plinth, facing the cars that enter from the south-east.
  const ef = se(c1, O.back + 1.2, O.core), g0 = GREENWALL.o0 - O.back - 1.2, g1 = ef.len;
  m.use(M.stone); m.box(ef, g0 - 0.1, g - 0.5, -0.5, g1 + 0.1, g + GREENWALL.h0, 0.55, 29);
  m.use({ ...M.leaf3, bounce: 0.8 }); m.box(ef, g0, g + GREENWALL.h0, -0.5, g1, top, 0.04, 4 | 8);
  greenWall(k, ef, g0, g1, g + GREENWALL.h0, top);
  if (lod === 0) for (const y of [2.5, 4.8]) m.light({ pos: at(ef, (g0 + g1) / 2, g + y, 2.2), color: '#fff4e0', intensity: 1.2, range: 8, spill: false });
  if (lod < 2) {
    lotus(m, ef, (g0 + g1) / 2, g + 0.82, 0.58, 0.42, { mat: 'steel-brushed', tint: '#d0d0cc', rough: 0.35, glow: 0.3 });
    m.sign(ef, g0 + 0.9, g + 0.25, g1 - 0.9, g + 0.58, 0.58, { text: 'PARK REGIS', color: '#dcdcd6', glow: 0.4, weight: 600 });
  }
  const mid = gw + (L - gw) / 2;
  if (lod > 0) m.pane(cf, gw, g, L, top, 0, farRoom('lobby', 5));
  else {
    frontage(k, cf, gw, mid, g + 0.15, g + 4.6, 0, 'lobby', 3, 3.0);
    frontage(k, cf, mid, L, g + 0.15, g + 4.6, 0, 'office', 4, 3.0);
    glaze(m, cf, gw, mid, g + 0.15, g + 4.6, 0, (gw + mid) / 2, 3.0, M.steel, 1.6);
    glaze(m, cf, mid, L, g + 0.15, g + 4.6, 0, (mid + L) / 2, 3.0, M.steel, 1.6);
    m.use(M.under); m.box(cf, gw, g + 4.6, -0.3, L, top, 0.15, 1 | 32);
    m.use(M.stone); m.box(cf, gw, g - 0.3, 0, L, g + 0.15, 1.6, 1 | 16 | 4 | 8);
    // Entrance canopy.
    m.use(M.under); m.box(cf, gw + 3, g + 3.6, 0, mid - 3, g + 4.1, 2.2, BOX);
    m.sign(cf, (gw + mid) / 2 - 2, g + 3.68, (gw + mid) / 2 + 2, g + 4.02, 2.23, { text: '21 MERCHANT ROAD', color: '#3a3c3e', glow: 0.3, weight: 600 });
  }
  for (const [i, w] of [rear(c0, c1, O.back + 1.2), se(c1, O.back + 1.2, O.core), nw(c0, O.back + 1.2, O.core)].entries()) {
    if (i === 1) {
      // Glazed entrance beside the living wall, under a glazed canopy.
      if (lod > 0) { m.pane(w, 0, g - 0.5, g0, top, 0, farRoom('lobby', 6)); continue; }
      frontage(k, w, 0, g0, g + 0.15, g + 4.4, 0, 'lobby', 6, 3.0);
      glaze(m, w, 0.1, g0 - 0.1, g + 0.15, g + 4.4, 0, g0 / 2, 3.0, M.steel, 1.4);
      m.use(M.under); m.box(w, 0, g + 4.4, -0.3, g0, top, 0.1, 1 | 32);
      m.use(M.stone); m.box(w, 0, g - 0.3, 0, g0, g + 0.15, 1.2, 1 | 16 | 4 | 8);
      continue;
    }
    if (lod > 0) { m.use(M.under); m.rect(w, 0, g - 0.5, w.len, top); continue; }
    m.use(M.under); m.rect(w, 0, g - 0.5, w.len, top);
    for (let s = 2; s < w.len - 3; s += 9) {
      m.use(M.louvreTex); m.box(w, s, g + 0.2, 0, s + 2.4, g + 3, 0.06, OUT);
      m.use(M.whiteSteel); m.box(w, s + 3, g + 0.1, 0, s + 4.6, g + 2.4, 0.05, OUT);
    }
    if (i === 0) for (let s = 1; s < w.len; s += 8) pier({ ...k, lod: 1 }, w, s, 0.6, 1, 1, g - 0.5, top);
  }
  // Glazed canopy on hangers over the side entrance.
  if (lod < 2) {
    const a = O.back - 1.5, b = GREENWALL.o0 + 0.3, e = O.s1 + 0.6, y = g + 4.5;
    m.use(M.whiteSteel);
    if (lod === 1) block(m, c1, e, a, b, y, y + 0.2, 63);
    else {
      for (let o = a; o <= b + 0.01; o += (b - a) / 5) block(m, c1, e, o - 0.06, o + 0.06, y, y + 0.22, 63);
      for (const s of [c1 + 1.4, e]) block(m, s - 0.07, s + 0.07, a, b, y, y + 0.22, 63);
      for (let o = a; o <= b + 0.01; o += (b - a) / 5) cyl(m, rear(O.s1 - 0.4, O.s1 + 0.6, o), 0, 0, 0.03, y + 0.2, top, 4, 0.03, false);
      m.use(M.glass); slabY(m, c1, e, a, b, y + 0.23); slabY(m, c1, e, a, b, y + 0.22, true);
    }
  }
}

export function office(k: K) { upper(k); ground(k); }
