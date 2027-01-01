import { at, LOCAL, type HeroFrame, type HeroMesh, type HeroSurface } from '../../api';
import type { Hex, Vec2 } from '../../../core/types';
import {
  ALL, arc, bar, bevel, CLAD, CLAD_D, CLAD_L, CLAD_M, CLEAR, crownMark, DARK, FASCIA, FLOOR, FLOORS, FRAME, GRANITE, GRANITE_D, JOINT, label, lamp, ledge, lockup, louvres,
  office, OUT, panels, SHAFT0, SHAFT1, SHELL, SILVER, SILVER_D, SPANDREL, TOP, VOID, WARM, WEST, type K,
} from './kit';
import { lobby, officeFloor, shop, SHOPS } from './rooms';

const f = WEST, L = f.len;
const PIER = 1.9, PITCH = (L - PIER) / 5, R = 0.75;
/** Column centres. */
export const COLS = Array.from({ length: 6 }, (_, i) => PIER / 2 + i * PITCH);
/** Clear opening of each bay between columns. */
export const BAYS: Vec2[] = COLS.slice(0, 5).map((c, i) => [c + (i === 0 ? PIER / 2 : R), COLS[i + 1] - (i === 4 ? PIER / 2 : R)]);

const CD = -0.9; // column axis
const UP = -1.55; // upper glazing
const MID = -1.15; // second-level glazing
const SHOP = -3.7, BACK = -2.0; // shopfront
const PLINTH = 2.5, SOFFIT = 3.35, BEAM = 4.2, GLASS0 = 4.6, GLASS1 = 10.0;
const TINT: Hex = '#4f7a84';
const LOUVRE_TOP = 7;
const BLADE: HeroSurface = { mat: 'paint', tint: '#8e9298', rough: 0.4 };

const louvred = (bay: number, fl: number) => bay === 2 && fl < LOUVRE_TOP;

/** Steel channel section running across a bay. */
function channel(m: HeroMesh, a: number, b: number, h0: number, h1: number, d0: number, d1: number) {
  m.use(SILVER_D); m.box(f, a, h0, d0, b, h1, d1 - 0.14, 1 | 32);
  m.use(SILVER);
  m.box(f, a, h0, d1 - 0.14, b, h0 + 0.07, d1, 1 | 16 | 32);
  m.box(f, a, h1 - 0.07, d1 - 0.14, b, h1, d1, 1 | 16 | 32);
}

function column(k: K, i: number) {
  const { m, g, lod } = k, c = COLS[i], end = i === 0 || i === 5, top = g + TOP, base = g + PLINTH;
  const hw = end ? PIER / 2 : 0.82, back = end ? -2.2 : -1.8;
  // Granite plinth.
  if (lod === 2) m.use(GRANITE).rect(f, c - hw, g, c + hw, base, 0.1);
  else if (lod === 1) m.use(GRANITE).box(f, c - hw, g, back, c + hw, base, 0, 31);
  else {
    m.use(GRANITE_D); m.box(f, c - hw + 0.05, g - 0.3, back + 0.05, c + hw - 0.05, g + 0.3, -0.06, 15);
    m.box(f, c - hw + 0.02, g + 0.3, back + 0.02, c + hw - 0.02, base - 0.2, -0.03, 15);
    m.box(f, c - hw, g + 0.3, back, c + hw, g + 0.32, 0, 32);
    m.use(GRANITE);
    for (const [a, b] of [[c - hw, c - 0.01], [c + 0.01, c + hw]]) {
      bevel(m, f, a, g + 0.3, back, b, g + 1.1, 0, 0.02, 0);
      bevel(m, f, a, g + 1.12, back, b, base - 0.26, 0, 0.02, 0);
      m.box(f, a, g + 0.3, back, b, base - 0.26, back + 0.1, 2);
    }
    const o = end ? 0 : 0.03;
    bevel(m, f, c - hw - o, base - 0.22, back - o, c + hw + o, base, 0.04, 0.03, 16 | 32);
    m.box(f, c - hw - o, base - 0.22, back - o, c + hw + o, base, back + 0.05, 2);
    if (i === 3) {
      m.use({ mat: 'steel-brushed', tint: '#9a9da2' }); m.box(f, c - 0.7, g + 1.95, 0, c + 0.7, g + 2.13, 0.02, OUT);
      label(m, f, c, g + 2.0, 1.32, 0.1, 0.03, { text: 'NO. 3 PHILLIP STREET', color: '#2a2b2e', glow: 0.3, font: 'sans', weight: 600 });
    }
  }
  if (end) {
    const a = c - hw, b = c + hw, r = 0.55;
    if (lod > 0) { m.use(SILVER); if (lod === 2) m.rect(f, a, base, b, top, 0.05); else m.box(f, a + 0.1, base, -2.2, b - 0.1, top, -0.2, 29); return; }
    // Squared pier with rounded front corners.
    const shell = (h0: number, h1: number, o: number, seg: number) => {
      m.rect(f, a + r, h0, b - r, h1, -0.05 - o);
      arc(m, f, a + r, -0.05 - r, r - o, h0, h1, -Math.PI / 2, 0, seg);
      arc(m, f, b - r, -0.05 - r, r - o, h0, h1, 0, Math.PI / 2, seg);
      m.box(f, a + o, h0, -2.2, b - o, h1, -0.05 - r, 4 | 8);
    };
    m.use(JOINT); shell(base, top, 0.03, 3);
    m.use(SILVER);
    for (let h = base, n = 0; h < top - 0.01; h += 1.28, n++) { const j = n < 12 ? 0.006 : 0; shell(h + j, Math.min(top, h + 1.28 - j), 0, n < 8 ? 6 : 4); }
    m.cap([0, 1].flatMap((j) => Array.from({ length: 5 }, (_, q) => { const t = (j ? 0 : -Math.PI / 2) + (q / 4) * (Math.PI / 2), p = at(f, (j ? b - r : a + r) + Math.sin(t) * r, 0, -0.05 - r + Math.cos(t) * r); return [p[0], p[2]] as Vec2; })).concat([at(f, b, 0, -2.2), at(f, a, 0, -2.2)].map((p) => [p[0], p[2]] as Vec2)), top);
    return;
  }
  const A = Math.PI * 0.62;
  if (lod === 2) { m.use(SILVER); m.rect(f, c - R, base, c + R, top, 0.2); return; }
  if (lod === 1) { m.use(SILVER); arc(m, f, c, CD, R - 0.1, base, top, -A, A, 6, 6); arc(m, f, c, CD, R - 0.1, base, g + SHAFT0, A, 2 * Math.PI - A, 4); return; }
  m.use(JOINT); arc(m, f, c, CD, R - 0.03, base, top, -A, A, 8);
  m.use(SILVER);
  const seg = (key: string, n: number) => m.module(key, (q) => { q.use(SILVER); arc(q, LOCAL, 0, 0, R, 0.006, 1.274, -A, A, n); });
  const fine = seg('col-fine', 16), coarse = m.module('col-coarse', (q) => { q.use(SILVER); arc(q, LOCAL, 0, 0, R, 0, 1.28, -A, A, 10); });
  for (let h = base; h < top - 0.01; h += 1.28) m.place(h < g + 18 ? fine : coarse, f, c, h, CD, { scale: [1, Math.min(1, (top - h) / 1.28), 1] });
  // The lower shaft is free-standing, so close its back.
  m.use(SILVER); arc(m, f, c, CD, R, base, g + SHAFT0, A, 2 * Math.PI - A, 10, 4);
  m.use(SILVER); m.cap(Array.from({ length: 12 }, (_, q) => { const t = -A + (2 * A * q) / 11, p = at(f, c + Math.sin(t) * R, 0, CD + Math.cos(t) * R); return [p[0], p[2]] as Vec2; }), top);
}

/** One storey of one upper bay: two glazed strips between slim round fins. */
function bayModule(m: HeroMesh, w: number, vent: boolean) {
  return m.module(`w-${w.toFixed(2)}-${+vent}`, (q) => {
    const F: HeroFrame = LOCAL, edge = 0.45, fin = 0.5, sw = (w - 2 * edge - fin) / 2;
    q.use(SILVER_D);
    q.rect(F, -0.3, 0, edge, FLOOR, 0.25); q.rect(F, w - edge, 0, w + 0.3, FLOOR, 0.25);
    q.rect(F, w / 2 - fin / 2, 0, w / 2 + fin / 2, FLOOR, 0.2);
    q.use(SILVER);
    for (const s of [w / 2 - 0.13, w / 2 + 0.13, edge - 0.12, w - edge + 0.12]) {
      arc(q, F, s, 0.3, 0.11, 0, FLOOR, -1.9, 1.9, 6);
    }
    for (const a of [edge, w / 2 + fin / 2]) {
      const b = a + sw;
      q.use(SILVER_D); q.box(F, a - 0.1, 0, 0, a, FLOOR, 0.25, 8); q.box(F, b, 0, 0, b + 0.1, FLOOR, 0.25, 4);
      if (vent) {
        q.use(VOID); q.rect(F, a, 0, b, FLOOR, -0.1);
        q.use(BLADE); louvres(q, F, a, 0, b, FLOOR, 0.2, 0.48, 0.28);
        continue;
      }
      q.use(SPANDREL); q.rect(F, a, 0, b, 0.95, 0);
      q.use(FRAME);
      q.box(F, a, 0.92, 0, b, 1.0, 0.1, 1 | 16 | 32); q.box(F, a, FLOOR - 0.06, 0, b, FLOOR + 0.02, 0.1, 1 | 16 | 32);
      q.box(F, a, 0, 0, a + 0.06, FLOOR, 0.07, 1 | 8); q.box(F, b - 0.06, 0, 0, b, FLOOR, 0.07, 1 | 4);
    }
  });
}

function shaft(k: K, i: number) {
  const { m, g, lod } = k, [a, b] = BAYS[i], w = b - a, edge = 0.45, fin = 0.5, sw = (w - 2 * edge - fin) / 2;
  const y0 = g + SHAFT0, y1 = g + SHAFT1;
  // LOD1 is the shadow proxy, so it stays behind the LOD0 glazing.
  const fd = lod === 1 ? UP - 0.3 : UP + 0.3;
  if (lod > 0) { m.use(SILVER_D); m.rect(f, a - 0.8, y0, b + 0.8, g + TOP, fd - 0.1); }
  for (let fl = 0; fl < FLOORS; fl++) {
    const y = y0 + fl * FLOOR, vent = louvred(i, fl);
    if (lod === 0) m.place(bayModule(m, w, vent), f, a, y, UP);
    [a + edge, a + w / 2 + fin / 2].forEach((s, j) => {
      if (vent) { if (lod > 0) { m.use({ mat: 'louvre', tint: '#5c6066' }); m.rect(f, s, y, s + sw, y + FLOOR, fd); } return; }
      const W = office(fl, 0, i * 2 + j, TINT, 0.55);
      if (lod === 0) { m.pane(f, s, y + 0.95, s + sw, y + FLOOR, UP, W); return; }
      m.pane(f, s, y, s + sw, y + FLOOR, fd, { ...W, lit: +(W.lit * 0.85).toFixed(2), bars: [1, 1], frame: [0.04, 0.25], frameColor: '#3a3f46' });
    });
  }
  if (i === 2) {
    // Projecting hood over the louvred strip.
    const y = y0 + LOUVRE_TOP * FLOOR;
    if (lod === 0) channel(m, a - 0.2, b + 0.2, y - 0.3, y + 0.5, UP, -0.5);
    else { m.use(SILVER); m.box(f, a, y - 0.3, fd - 0.1, b, y + 0.5, -0.5, 1 | 32); }
  }
  // Crown.
  if (lod === 0) {
    m.use(VOID); m.rect(f, a - 0.4, y0, b + 0.4, y1, UP - 0.4);
    panels(k, f, a - 0.3, y1, b + 0.3, g + TOP, UP + 0.25, 1.5, 1.7, [CLAD, CLAD_L, CLAD_M], i);
    channel(m, a - 0.2, b + 0.2, y1 - 0.1, y1 + 0.5, UP, -0.7);
    m.use(CLAD_L); m.box(f, a - 0.8, g + TOP - 0.1, UP, b + 0.8, g + TOP, UP + 0.3, 16);
  }
  if (i === 2) lockup(k, f, a + 1.3, y1 + 3.6, w - 1.45, lod ? fd - 0.1 : UP + 0.25);
}

function flood(k: K, s: number, h: number) {
  const { m } = k;
  m.use(SILVER_D); bar(m, at(f, s, h - 0.5, -0.7), at(f, s, h, -0.35), 0.04);
  m.box(f, s - 0.16, h - 0.05, -0.45, s + 0.16, h + 0.15, -0.25, ALL & ~2);
  m.use(lamp(WARM, 1.4)); m.box(f, s - 0.14, h - 0.03, -0.45, s + 0.14, h + 0.13, -0.25, 2);
}

function front(k: K, i: number) {
  const { m, g, lod } = k, [a, b] = BAYS[i], c = (a + b) / 2, isLobby = i === 2;
  const fl = g + 0.08, sof = g + SOFFIT, y0 = g + SHAFT0, rec = isLobby ? SHOP - 0.6 : SHOP;
  if (lod === 2) {
    m.use(FASCIA); m.rect(f, a - 0.1, g, b + 0.1, y0, -0.1);
    m.pane(f, a, g, b, sof, 0, { room: isLobby ? 'lobby' : SHOPS[i].room, lit: 0.9, kelvin: isLobby ? 3000 : SHOPS[i].kelvin, seed: 40 + i, tint: '#9aa4a6' });
    m.pane(f, a, g + GLASS0, b, g + GLASS1, 0, { room: 'office-open', lit: i === 1 || i === 2 ? 0.7 : 0, kelvin: 4500, seed: 60 + i, tint: '#6f8288', bars: [2, 1] });
    return;
  }
  // Cornice and sill beam.
  if (lod === 0) {
    channel(m, a - 0.3, b + 0.3, g + GLASS1, y0, UP, -0.45);
    m.use(SILVER_D); m.box(f, a - 0.3, y0 - 0.1, UP - 0.4, b + 0.3, y0, -0.6, 16);
    if (!isLobby) { channel(m, a - 0.3, b + 0.3, g + BEAM, g + GLASS0, BACK, -0.75); m.box(f, a - 0.3, g + GLASS0 - 0.1, BACK, b + 0.3, g + GLASS0, -0.9, 16); }
    for (const t of [0.25, 0.75]) flood(k, a + (b - a) * t, y0 + 0.5);
    m.light({ pos: at(f, c, y0 + 1.2, 0.6), color: WARM, intensity: 0.9, range: 16, dir: [-f.n[0] * 0.25, 0.97, -f.n[1] * 0.25], cone: 0.9 });
  } else {
    m.use(SILVER); m.box(f, a - 0.3, g + GLASS1, UP - 0.4, b + 0.3, y0, -0.45, OUT);
    if (!isLobby) m.box(f, a - 0.3, g + BEAM, BACK, b + 0.3, g + GLASS0, -0.75, OUT);
  }
  if (isLobby) {
    m.use(SILVER);
    if (lod === 0) ledge(m, f, a - 0.3, b + 0.3, g + 3.5, g + 4.4, BACK, -0.7, 0.03, false); else m.box(f, a - 0.3, g + 3.5, BACK, b + 0.3, g + 4.4, -0.7, OUT);
    crownMark(k, f, c, g + 4.7, 1.6, MID + 0.2);
    label(m, f, c, g + 4.08, 4.0, 0.5, -0.62, { text: 'ROYAL GROUP', color: '#7a70c0', glow: 2.4, font: 'serif', weight: 700 });
    label(m, f, c, g + 3.7, 2.2, 0.28, -0.62, { text: 'BUILDING', color: '#7a70c0', glow: 2.4, font: 'serif', weight: 700 });
  }
  const g0 = g + (isLobby ? 4.4 : GLASS0);
  // Second level.
  if (lod === 0) {
    m.use(CLEAR); m.rect(f, a - 0.6, g0, b + 0.6, g + GLASS1, MID);
    m.use(SILVER); bevel(m, f, c - 0.07, g0, MID - 0.2, c + 0.07, g + GLASS1, MID + 0.18, 0.02, 0);
    m.use(FRAME); m.box(f, a, g0, MID - 0.05, b, g0 + 0.08, MID + 0.05, 1 | 16); m.box(f, a, g + GLASS1 - 0.08, MID - 0.05, b, g + GLASS1, MID + 0.05, 1 | 32);
  } else {
    m.pane(f, a - 0.8, g0, b + 0.8, g + GLASS1, MID - 0.3, { room: 'office-open', lit: i === 1 || i === 2 ? 0.7 : 0, kelvin: 4500, seed: 60 + i, tint: '#6f8288', bars: [2, 1], depth: 8 });
  }
  // Recess under the soffit.
  const head = isLobby ? g + 3.5 : sof;
  m.use(FASCIA); m.box(f, a - 0.8, head, rec, b + 0.8, head + 0.1, BACK, 32);
  // Party fin between neighbouring recesses.
  m.use(isLobby ? GRANITE_D : SPANDREL);
  const l = i === 0 ? a : a - 0.6, r = i === 4 ? b : b + 0.6;
  m.box(f, l - 0.15, g, rec, l, g + 3.5, -1.5, 1 | 8); m.box(f, r, g, rec, r + 0.15, g + 3.5, -1.5, 1 | 4);
  if (!isLobby) panels(k, f, a - 0.75, sof, b + 0.75, g + BEAM, BACK, 1.2, 1.2, [FASCIA, FASCIA, { ...FASCIA, tint: '#74777c' }], i);
  if (lod === 0) {
    m.use(lamp(WARM, 1.3));
    for (const t of [0.2, 0.5, 0.8]) { const s = a + (b - a) * t; m.box(f, s - 0.1, head - 0.02, rec + 0.8, s + 0.1, head, rec + 1.0, 32 | 1); }
    m.light({ pos: at(f, c, head - 0.5, rec + 1.2), color: WARM, intensity: 0.8, range: 8 });
  }
  if (isLobby) lobby(k, f, l, r, fl, head, rec);
  else shop(k, f, l, r, fl, head, rec, SHOPS[i], 40 + i);
}

export function west(k: K) {
  const { m, g, lod } = k;
  for (let i = 0; i < 6; i++) column(k, i);
  for (let i = 0; i < 5; i++) { shaft(k, i); front(k, i); }
  if (lod === 2) return;
  m.use({ mat: 'paving', tint: '#77787a' }); m.box(f, 0.2, g - 0.4, SHOP - 1, L - 0.2, g + 0.08, 0.6, 1 | 16 | 4 | 8);
  if (lod === 1) return;
  officeFloor(k, f, 1.2, L - 1.2, g + 4.4, g + 9.0, MID, BAYS);
  m.use(CLAD_D); m.box(f, 1.2, g + 9.0, MID - 0.3, L - 1.2, g + GLASS1, MID - 0.1, 1 | 32);
  for (const i of [1, 3]) m.light({ pos: at(f, (BAYS[i][0] + BAYS[i][1]) / 2, g + 3.0, 1.0), color: WARM, intensity: 0.4, range: 11, live: true });
}
