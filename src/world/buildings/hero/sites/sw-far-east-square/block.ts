// Upper floors of Far East Square: the striped teal glass screen, the lattice wing on China Street and the rear wing.
import type { HeroFrame, HeroWindow } from '../../api';
import type { Kit } from './kit';
import { GAIN, M, paint, TEAL } from './look';
import { beam, clip, flat, glaze, hash, mapped, P, patch } from './parts';
import type { Patch } from './parts';
import { once, photo, sheetOn } from './skin';
import { B0, BAY, BB, BD, east, F, fr, poly, R1, REAR, ROW, RTOP, SOF, TOP, W0, W1, WB, WTOP } from './plan';

const tealFar = (sd: number, w = BAY, h = ROW): HeroWindow => ({
  room: 'office-open', tint: TEAL, lit: 0, litShare: 0, kelvin: 5000, seed: sd, reflect: 0.8, mullion: false,
  cell: [w, h], bars: [1, 3], frameColor: '#2e5a56', grade: { gain: sd === 1 ? 1.1 : 0.9, chroma: 0.6, steady: 0.33, bar: 0.12 },
});
/** LOD2 stand-in for the sheet: unlit glass under coarse bands that keep its tone, stripes and upward brightening. */
function farScreen(k: Kit, p: Patch, s0: number, s1: number, sd: number, w: number) {
  clip(k, p, s0, SOF, s1, TOP, tealFar(sd, w));
  const lean = sd === 1, step = ROW * 3;
  for (let i = 0; i < 4; i++) {
    const y = SOF + i * step, h0 = y + step * 0.25, h1 = h0 + step * (lean ? 0.45 : 0.4);
    k.use(paint(lean ? '#2c5652' : '#3e6e6c', { rough: 0.3, metal: 0.2, wear: 0, detail: 0, glow: +(lean ? 0.17 : 0.06 + i * 0.018).toFixed(3), glowColor: '#a8d4d4' }));
    k.quad(P(k, p, Math.max(s0, p.l(h0)), h0, 0.1), P(k, p, Math.min(s1, p.r(h0)), h0, 0.1), P(k, p, Math.min(s1, p.r(h1)), h1, 0.1), P(k, p, Math.max(s0, p.l(h1)), h1, 0.1));
  }
}
/** The outer glass screen: a photographic sheet of banded teal glass baked with its joints. */
function screen(k: Kit, p: Patch, s0: number, s1: number, sd: number, rich = true) {
  const n = Math.max(1, Math.round((s1 - s0) / BAY)), w = (s1 - s0) / n;
  if (k.far) { farScreen(k, p, s0, s1, sd, w); return; }
  const lean = sd === 1;
  // The rear of the overhang sits in the shade of the lane.
  k.m.use(photo(lean ? 'tealL' : 'tealF', lean ? '#1e3c3a' : TEAL, lean ? GAIN.lean : GAIN.teal * (sd === 2 ? 0.3 : 1)));
  if (sd === 0 || lean) once(k, p, s0, SOF, s1, TOP);
  else sheetOn(k, p, s0, SOF, s1, TOP, (s, h) => [0.1 + (s - s0) / 76.1, (h - SOF) / (TOP - SOF)]);
  if (!k.near) return;
  // Floor lines on the leaning end; the long face keeps its joints in the sheet so they stay clean at a raking angle.
  k.use(M.seam);
  if (lean) for (let r = 3; r < 12; r += 3) { const y = SOF + r * ROW; beam(k, p, p.l(y), y, p.r(y), y, 0.07, 0.05, false); }
  // Slim metal edges at the foot and head of the screen.
  k.use(M.fascia);
  beam(k, p, p.l(SOF), SOF + 0.1, p.r(SOF), SOF + 0.1, 0.2, 0.12, rich);
  beam(k, p, p.l(TOP), TOP - 0.08, p.r(TOP), TOP - 0.08, 0.16, 0.1, rich);
}

/** White-framed curtain wall with fritted squares. */
function lattice(k: Kit, f: HeroFrame, h0: number, h1: number, sd: number, rich: boolean) {
  const L = f.len, n = Math.max(1, Math.round(L / 2)), m = Math.max(1, Math.round((h1 - h0) / 1.8)), w = L / n, h = (h1 - h0) / m;
  const win: HeroWindow = { room: 'office', tint: '#2e5e5e', lit: 0.3, kelvin: 5000, reflect: 0.55, seed: sd, mullion: false, grade: { gain: 0.8, chroma: 0.45, steady: 0.5 } };
  if (!k.near) { k.pane(f, 0, h0, L, h1, 0, { ...win, cell: [w, h], litShare: 0.05, bars: [3, 3], frame: [0.06, 0.06], frameColor: '#a8b4b8' }); return; }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i += 2) {
    const c = Math.min(2, n - i);
    k.pane(f, i * w, h0 + j * h, (i + c) * w, h0 + (j + 1) * h, 0, { ...win, seed: sd * 100 + j * 20 + i, lit: hash(i, Math.floor(j / 2), sd) < 0.05 ? 0.3 : 0, bars: [c * 4, 4], frameColor: '#7e949a', grade: { ...win.grade, bar: 0.1 } });
  }
  k.use(M.white);
  for (let i = 0; i <= n; i++) { const c = Math.min(L - 0.06, Math.max(0.06, i * w)); if (rich) k.box(f, c - 0.04, h0, 0, c + 0.04, h1, 0.14, 13); else k.rect(f, c - 0.07, h0, c + 0.07, h1, 0.05); }
  for (let j = 0; j <= m; j++) { const y = Math.min(h1 - 0.06, Math.max(h0 + 0.06, h0 + j * h)); if (rich) k.box(f, 0, y - 0.04, 0, L, y + 0.04, 0.1, 49); else k.rect(f, 0, y - 0.07, L, y + 0.07, 0.06); }
}

function front(k: Kit) {
  screen(k, { f: F, l: flat(B0), r: east, d: flat(BD) }, B0, east(TOP), 0);
  // Leaning east end over the lane.
  const e = fr(0, BD, 0, BB), lean: Patch = { f: e, l: flat(0), r: flat(e.len), d: east };
  screen(k, lean, 0, e.len, 1);
  if (k.near) { k.use(M.fascia); beam(k, lean, 0.06, SOF, 0.06, TOP, 0.12, 0.1); beam(k, lean, e.len - 0.06, SOF, e.len - 0.06, TOP, 0.12, 0.1); }
  // Rear of the overhang and the band above the rear wing.
  const b = fr(80, BB, B0, BB), back: Patch = { f: b, l: (h) => 80 - east(h), r: flat(80 - R1), d: flat(0) };
  screen(k, back, 80 - east(TOP), 80 - R1, 2, false);
  k.pane(b, 80 - R1, RTOP, 80 - B0, TOP, 0, tealFar(3));
  // West return.
  const w = fr(B0, BB, B0, BD);
  screen(k, patch(w, -BB + W1, w.len), w.len + (W1 - BD), w.len, 4);
  k.pane(w, 0, WTOP, -BB + W1, TOP, 0, tealFar(5));
  k.use(M.deck); k.cap(poly([[B0, BD], [east(TOP), BD], [east(TOP), BB], [B0, BB]]), TOP);
  // Fin comb along the roof edge.
  if (!k.far) {
    k.use(M.timberD); k.box(F, B0 + 1, TOP, BD - 1.6, east(TOP) - 1, TOP + 0.5, BD - 1.2, 31);
    if (k.near) for (let s = B0 + 1.2; s < east(TOP) - 1; s += 0.45) k.box(F, s, TOP + 0.4, BD - 2.2, s + 0.08, TOP + 1.2, BD - 1.0, 61);
    else k.box(F, B0 + 1, TOP + 0.5, BD - 2, east(TOP) - 1, TOP + 1.1, BD - 1.2, 31);
  }
}

function wings(k: Kit) {
  lattice(k, fr(W0, WB, W0, W1), SOF, WTOP, 11, true);
  lattice(k, fr(W0, W1, B0, W1), SOF, WTOP, 12, true);
  for (let i = 0; i + 1 < REAR.length; i++) {
    const g = fr(...REAR[i], ...REAR[i + 1]);
    if (i === 0) screen2(k, g);
    else if (i === 4) lattice(k, g, SOF, WTOP, 24, false);
    else lattice(k, g, SOF, RTOP, 20 + i, false);
  }
  k.use(M.deck); k.cap(poly([[B0, W1], [B0, BB], ...REAR, [W0, W1]]), RTOP);
  // Lift tower on the rear, dark glazing in a red frame.
  const s0 = 30, s1 = 38, d0 = -40, d1 = -35;
  k.use(M.dark); k.box(F, s0, -0.5, d0, s1, RTOP, d1, 16 | 4 | 8);
  const g = fr(s1, d0, s0, d0);
  glaze(k, g, 0, 0, g.len, RTOP, 0, mapped('lobby', 77, 0.2, { tint: '#2a3034' }), { bay: 2, rows: [3.5, 7, 11, 15, 19], per: 4, cheap: true });
  k.use(M.red); for (const s of [1.5, 4, 6.5]) k.box(g, s - 0.15, 0, 0, s + 0.15, RTOP + 0.5, 0.4, 61);
  k.box(g, 1.3, RTOP + 0.2, 0, 6.7, RTOP + 0.6, 0.4, 61);
}
function screen2(k: Kit, g: HeroFrame) {
  k.pane(g, 0, SOF, g.len, RTOP, 0, tealFar(9));
}

/** Timber-slatted pergola over the rear roof. */
function pergola(k: Kit) {
  const s0 = 0, s1 = 56, d0 = -29.5, d1 = -20, y0 = RTOP, y1 = TOP + 4.5;
  const faces = [fr(s1, d0, s0, d0), fr(s1, d1, s1, d0), fr(s0, d0, s0, d1), fr(s0, d1, s1, d1)];
  k.use({ ...M.louvre, tint: '#4a4440' }); k.box(F, s0 + 3, y0, d0 + 2.5, s1 - 3, y1 - 1.5, d1 - 2, 31);
  if (k.far) { k.use(M.timber); k.box(F, s0, y0, d0, s1, y1, d1, 31); return; }
  for (const g of faces) {
    const n = Math.round(g.len / 6.4), w = g.len / n;
    k.use(M.timber);
    for (let i = 0; i <= n; i++) { const c = Math.min(g.len - 0.2, Math.max(0.2, i * w)); k.box(g, c - 0.2, y0, -0.4, c + 0.2, y1, 0, 15); }
    for (const y of [y0 + 3.6, y1 - 0.5]) k.box(g, 0, y, -0.4, g.len, y + 0.5, 0, 63);
    for (let i = 0; i < n; i++) {
      if (k.near && g === faces[1]) for (let y = y0 + 0.4; y < y1 - 0.8; y += 0.7) k.box(g, i * w, y, -0.3, (i + 1) * w, y + 0.45, -0.08, 49);
      else { k.use(M.slats); k.rect(g, i * w, y0 + 0.3, (i + 1) * w, y1 - 0.5, -0.15); k.use(M.timber); }
    }
  }
  k.use(M.slats); k.floor(F, s0, d0, s1, d1, y1);
  // Lower louvred plant screen on the west roof.
  k.use(M.timberD); k.box(F, 6, TOP, -17, 16, TOP + 2.6, -6, 31);
  if (k.near) for (let y = TOP + 0.3; y < TOP + 2.6; y += 0.35) { k.box(F, 5.8, y, -17.2, 16.2, y + 0.2, -5.8, 15); }
}

export function block(k: Kit) { front(k); wings(k); pergola(k); }
