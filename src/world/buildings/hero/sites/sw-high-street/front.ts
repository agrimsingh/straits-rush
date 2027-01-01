// River front on North Boat Quay: nine bays of 4.8 m under a ribbed canopy, then slatted car-park screens.
import type { HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import type { Vec3 } from '../../../core/types';
import { art, litArt } from './glaze';
import { at, bbox, cassettes, cylAt, extrude, F, face, flat, post, side, tube, turn } from './kit';
import { H, ind, M, PL, S, vary } from './look';
import type { C } from './look';
import { benchMod, bikeMod, binMod, boardMod, cableRail, cctvMod, doors, downlight, flagMod, potMod, vent } from './props';

const I = (mat: HeroSurface['mat'], tint: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, indoor: 0.5, ...o });
const CC = [0, 1, 2, 3, 4].map((i) => vary(M.clad, 60 + i, 0.02));
const BD = [0, 1, 2, 3].map((i) => vary(M.band, 64 + i, 0.02));
const PR = [0, 1, 2, 3].map((i) => vary(M.pier, 68 + i, 0.02));
const FROST = ['frost0', 'frost1', 'frost2', 'frost3'];

/** front of the columns, face of the band, glazing, back of the arcade */
const COL = -3.4, BAND = -3.7, GL = -4.05, BACK = -8.5, OUT = 0.4;
const bx = (i: number) => 5.8 + 4.8 * i;
const CW = 0.35;

/** Canopy slab with a deep panelled fascia and a ribbed soffit. */
function canopy(c: C, f: HeroFrame, s0: number, s1: number, out: number) {
  const m = c.m, y0 = c.g + H.can0, y1 = c.g + H.can1, rib = 0.45;
  m.use(M.clad);
  if (c.lod === 2) { m.box(f, s0, y0, BACK, s1, y1, out, 29); m.use(M.soffit); flat(m, f, s0, s1, BACK, out, y0, true); return; }
  m.box(f, s0, y0, BACK, s1, y1, out, 12);
  m.use(S('concrete', '#b0aca4', { wear: 0.7, rough: 0.95, scale: 2 })); flat(m, f, s0, s1, BACK, out, y1);
  m.use(M.soffit); flat(m, f, s0, s1, BACK, out - 0.4, y0 + rib, true);
  m.quad(at(f, s1, y0, out - 0.4), at(f, s0, y0, out - 0.4), at(f, s0, y0 + rib, out - 0.4), at(f, s1, y0 + rib, out - 0.4));
  if (c.lod) {
    m.use(M.clad); m.box(f, s0, y0, out - 0.4, s1, y1, out, 33);
    m.use(M.beamC); for (let s = s0 + 0.6; s < s1 - 0.4; s += 3.6) m.box(f, s - 0.11, y0 + 0.05, COL, s + 0.11, y0 + rib, out - 0.4, 44);
    return;
  }
  cassettes(m, f, s0, y0 + 0.3, s1, y1 - 0.3, out, 2.6, 2, CC, M.joint, Math.round(s0) + 7);
  m.use(M.sill); extrude(m, f, s0, s1, [[out - 0.4, y0], [out - 0.12, y0], [out + 0.05, y0 + 0.12], [out + 0.05, y0 + 0.28], [out - 0.06, y0 + 0.31]], true);
  m.use(M.trim); extrude(m, f, s0, s1, [[out - 0.06, y1 - 0.32], [out + 0.14, y1 - 0.28], [out + 0.14, y1 - 0.05], [out + 0.06, y1 + 0.02], [out - 0.2, y1 + 0.02]], true);
  m.use(M.beamC); for (let s = s0 + 0.6; s < s1 - 0.4; s += 1.2) m.box(f, s - 0.11, y0 + 0.05, BACK, s + 0.11, y0 + rib, out - 0.4, 44);
}

/** Ground-floor column standing proud of the band. */
function pier(c: C, f: HeroFrame, s: number, lower: HeroSurface, lamp: boolean) {
  const m = c.m, y = c.g + H.walk, lo = c.g + H.low, top = c.g + H.can0 + 0.45, up = PR[Math.round(s) % 4];
  if (c.lod === 2) { m.use(up); m.rect(f, s - CW, y, s + CW, top, COL); return; }
  if (c.lod) { m.use(lower); m.box(f, s - CW, y, GL - 0.2, s + CW, lo, COL, 13); m.use(up); m.box(f, s - CW, lo, GL - 0.2, s + CW, top, COL, 13); return; }
  m.use({ ...lower, wear: 0.85 }); post(m, f, s - CW - 0.015, GL - 0.2, s + CW + 0.015, COL + 0.015, y, y + 0.4, 0.03, true);
  m.use(lower); post(m, f, s - CW, GL - 0.2, s + CW, COL, y + 0.4, lo - 0.02, 0.03);
  m.use(M.joint); post(m, f, s - CW + 0.03, GL - 0.2, s + CW - 0.03, COL - 0.03, lo - 0.02, top, 0.03);
  for (const [a, b] of [[lo, c.g + H.mezz - 0.02], [c.g + H.mezz + 0.01, top]]) { m.use(up); post(m, f, s - CW, GL - 0.2, s + CW, COL, a, b, 0.03); }
  if (lamp) {
    m.use(M.frame); m.box(f, s - 0.07, lo - 0.5, COL, s + 0.07, lo + 0.5, COL + 0.04, 61);
    m.use(S('emissive', '#d8c8a0', { glow: 0.7, glowColor: '#ffd8a0' })); m.box(f, s - 0.04, lo - 0.45, COL + 0.04, s + 0.04, lo + 0.45, COL + 0.08, 61);
  }
}

function band(c: C, f: HeroFrame, s0: number, s1: number, i: number) {
  const m = c.m, lo = c.g + H.low, mz = c.g + H.mezz;
  if (c.lod) { m.use(M.band); m.box(f, s0, lo, GL, s1, mz, BAND, 49); return; }
  cassettes(m, f, s0, lo, s1, mz, BAND, 2.1, 1, BD, M.joint, 300 + i);
  m.use(M.soffit); flat(m, f, s0, s1, GL - 0.4, BAND, lo, true);
  m.use(M.trim); flat(m, f, s0, s1, GL - 0.1, BAND, mz);
}

/** Three-light frame with a transom. */
function grid3(m: HeroMesh, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, d: number, tr: number, fr: HeroSurface = M.bronze) {
  m.use(fr);
  const w = (s1 - s0) / 3;
  for (let i = 0; i <= 3; i++) { const s = s0 + i * w; m.box(f, Math.max(s0, s - 0.045), y0, d - 0.04, Math.min(s1, s + 0.045), y1, d + 0.1, 13); }
  m.box(f, s0, tr - 0.045, d - 0.04, s1, tr + 0.045, d + 0.09, 49);
  m.box(f, s0, y0, d - 0.04, s1, y0 + 0.08, d + 0.1, 17); m.box(f, s0, y1 - 0.08, d - 0.04, s1, y1, d + 0.1, 33);
}

const frost = (i: number, glow = 0) => (glow ? litArt(FROST[i % 4], glow, '#f0f4f0', { rough: 0.3 }) : art(FROST[i % 4], { rough: 0.3 }));
const win = (room: HeroWindow['room'], lit: number, seed: number, o: Partial<HeroWindow> = {}): HeroWindow => ({ room, tint: '#55585a', lit, kelvin: 4200, reflect: 0.35, seed, photo: 'shop', ...o });

/** Shallow room behind clear glass. */
function nook(m: HeroMesh, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, d: number, dp: number, wall: string) {
  const e = d - dp;
  m.use(I('plaster', wall)); m.rect(f, s0, y0, s1, y1, e); side(m, f, s0, y0, y1, e, d, 1); side(m, f, s1, y0, y1, e, d, -1);
  m.use(I('plaster', '#c8c6c0')); flat(m, f, s0, s1, e, d, y1, true);
  m.use(I('concrete', '#6a6660')); flat(m, f, s0, s1, e, d, y0);
}

function mezz(c: C, f: HeroFrame, i: number) {
  const m = c.m, s0 = bx(i) + CW, s1 = bx(i + 1) - CW, y0 = c.g + H.mezz, y1 = c.g + H.can0, w = (s1 - s0) / 3, tr = y1 - (y1 - y0) * 0.32, d = GL;
  if (!c.lod) { m.use(M.reveal); m.rect(f, s0, y1, s1, y1 + 0.45, d); }
  const vinyl = ['firstbar', 'wines', '', 'bluevinyl'][i];
  if (vinyl) { m.use(litArt(vinyl, [0.5, 0.25, 0, 0.2][i], i ? '#f4f0e8' : '#ffd8b0', { rough: 0.25 })); m.rect(f, s0, y0, s1, y1, d); }
  else if (i === 2) m.pane(f, s0, y0, s1, y1, d, win('hotel', 0.25, 452, { blind: 0.9, kelvin: 3200 }));
  else if (i === 4) {
    if (c.lod) m.pane(f, s0, y0, s1, y1, d, win('office', 0.3, 454, { blind: 0.4, bars: [3, 1] }));
    else {
      nook(m, f, s0, s1, y0, y1, d, 3, '#b8a890');
      m.use(I('paint', '#d4d4d0'));
      for (const [a, b, h] of [[0.1, 1.5, 0.9], [1.7, 2.6, 0.6], [3.0, 3.9, 1.0]]) m.box(f, s0 + a, y0, d - 0.3, s0 + b, y0 + h, d - 0.2, 29);
      m.use(I('paint', '#c8ccd0')); m.box(f, s1 - 1.0, y0, d - 1.6, s1 - 0.4, y0 + 1.7, d - 1.1, 29);
      m.use(ind(M.timber)); m.box(f, s0 + 0.6, y0 + 0.7, d - 2.2, s0 + 2.4, y0 + 0.76, d - 1.4, 29);
      m.use(M.lampCool); flat(m, f, s0 + 1.4, s0 + 2.6, d - 1.8, d - 1.5, y1 - 0.02, true);
      m.light({ pos: at(f, s0 + 2, y1 - 0.5, d - 1.6), color: '#e8ecf0', intensity: 0.7, range: 5, spill: false });
      m.use(M.glass); m.rect(f, s0, y0, s1, y1, d);
    }
  } else if (i === 5) {
    for (let k = 0; k < 3; k++) { m.use(frost([0, 2, 0][k], 0.12)); m.rect(f, s0 + k * w, y0, s0 + (k + 1) * w, tr, d); m.use(frost(1, 0.08)); m.rect(f, s0 + k * w, tr, s0 + (k + 1) * w, y1, d); }
  } else if (i === 6) {
    m.pane(f, s0, tr, s1, y1, d, win('office', 0.2, 456));
    m.pane(f, s0, y0, s0 + w, tr, d, win('hotel', 0.2, 457, { blind: 0.9 }));
    m.use(litArt('poster', 0.4, '#e8ecff', { rough: 0.3 })); m.rect(f, s0 + w, y0, s0 + 2 * w, tr, d);
    m.pane(f, s0 + 2 * w, y0, s1, tr, d, win('office', 0.2, 458, { blind: 0.7 }));
  } else if (i === 8) m.pane(f, s0, y0, s1, y1, d, win('meeting', 0.15, 459, { photo: 'dim', kelvin: 3500 }));
  else { m.use(litArt('bluead', 0.25, '#e0e8ff', { rough: 0.3 })); m.rect(f, s0, y0, s1, y1, d); }
  if (!c.lod) grid3(m, f, s0, s1, y0, y1, d, tr);
}

/** Frosted enclosure with a sloped hood. */
function hood(m: HeroMesh, f: HeroFrame, s0: number, s1: number, y: number, top: number, d: number, seed: number) {
  const o = 0.55, h0 = y + 1.25, h1 = y + 1.75, n = 3, w = (s1 - s0) / n;
  for (let k = 0; k < n; k++) {
    const a = s0 + k * w, b = a + w;
    m.use(frost(seed + k, 0.08)); m.rect(f, a, y, b, h0, d + o); m.quad(at(f, a, h0, d + o), at(f, b, h0, d + o), at(f, b, h1, d), at(f, a, h1, d));
    m.use(frost(3)); m.rect(f, a, h1, b, top, d);
  }
  m.use(M.frameLite);
  for (let k = 0; k <= n; k++) {
    const s = s0 + k * w; m.box(f, s - 0.03, y, d + o - 0.03, s + 0.03, h0, d + o + 0.05, 13); m.box(f, s - 0.03, h1, d, s + 0.03, top, d + 0.06, 13);
    face(m, at(f, s - 0.03, h0, d + o + 0.04), at(f, s + 0.03, h0, d + o + 0.04), at(f, s + 0.03, h1 + 0.03, d + 0.03), at(f, s - 0.03, h1 + 0.03, d + 0.03), [f.n[0], 1, f.n[1]]);
  }
  m.box(f, s0, h0 - 0.03, d + o - 0.03, s1, h0 + 0.03, d + o + 0.06, 49); m.box(f, s0, h1 - 0.03, d, s1, h1 + 0.03, d + 0.07, 49); m.box(f, s0, y, d + o - 0.03, s1, y + 0.1, d + o + 0.05, 17);
  m.use(M.band);
  for (const [s, k] of [[s0, -1], [s1, 1]] as const) face(m, at(f, s, y, d), at(f, s, y, d + o), at(f, s, h0, d + o), at(f, s, h1, d), [f.t[0] * k, 0, f.t[1] * k]);
}

function fascia(c: C, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, d: number, tile: string) {
  const m = c.m;
  if (!c.lod) { m.use(M.frame); m.box(f, s0, y0, d - 0.05, s1, y1, d + 0.15, 60); }
  m.use(litArt(tile, 0.45)); m.rect(f, s0, y0, s1, y1, c.lod ? d + 0.05 : d + 0.15);
}

function lower(c: C, f: HeroFrame, i: number) {
  const m = c.m, s0 = bx(i) + CW, s1 = bx(i + 1) - CW, y = c.g + H.walk, top = c.g + H.low, d = GL, w = (s1 - s0) / 3;
  if (i <= 5) {
    if (c.lod) { m.use(frost(i, 0.08)); m.rect(f, s0, y, s1, top, d); return; }
    if (i === 3) {
      for (let k = 0; k < 3; k++) { m.use(frost(k + 1, 0.06)); m.rect(f, s0 + k * w, y, s0 + (k + 1) * w, top, d); }
      grid3(m, f, s0, s1, y, top, d, y + 1.8, M.frameLite);
      m.use(M.band); extrude(m, f, s0 + 0.1, s1 - 0.1, [[d, y + 1.45], [d + 0.4, y + 1.45], [d + 0.4, y + 1.55], [d, y + 1.95]], true);
    } else {
      hood(m, f, s0, s1 - 1.3, y, top, d - 0.1, i);
      m.pane(f, s1 - 1.3, y, s1, top, d - 0.1, win('shop', 0.3, 470 + i, { photo: 'dim' }));
      m.use(M.frameLite); m.box(f, s1 - 1.3, y + 2.05, d - 0.1, s1, y + 2.12, d - 0.02, 49); m.box(f, s1 - 0.06, y, d - 0.1, s1, top, d - 0.02, 13);
      m.use(M.steel); m.box(f, s1 - 1.15, y + 0.9, d - 0.1, s1 - 1.12, y + 1.4, d, 13);
      m.use(M.reveal); side(m, f, s1, y, top, d - 0.1, d + 0.1, -1);
    }
  } else if (i === 6) {
    fascia(c, f, s0 + w, s1, top - 0.5, top, d, 'bikehut');
    m.use(frost(3, 0.08)); m.rect(f, s0, y, s0 + w, top, d);
    m.pane(f, s0 + w, y, s1, top - 0.5, d, win('shop', 0.45, 476, { kelvin: 4500 }));
    if (!c.lod) {
      m.use(M.frame); for (const s of [s0 + 0.04, s0 + w, s0 + 2 * w, s1 - 0.04]) m.box(f, s - 0.04, y, d, s + 0.04, top - 0.5, d + 0.09, 13);
      m.box(f, s0 + w, y, d, s1, y + 0.1, d + 0.09, 17);
    }
  } else if (i === 8) {
    fascia(c, f, s0, s1, top - 0.6, top, d, 'darshan');
    m.use(litArt('doorpost', 0.25)); m.rect(f, s0, y, s0 + 0.9, top - 0.6, d);
    m.use(litArt('shopwin', 0.3)); m.rect(f, s0 + 0.9, y, s1, top - 0.6, d);
    if (!c.lod) {
      m.use(M.frameLite); for (const s of [s0 + 0.04, s0 + 0.9, s1 - 0.04]) m.box(f, s - 0.04, y, d, s + 0.04, top - 0.6, d + 0.09, 13);
      for (const s of [s0 + 1.3, s1 - 0.6]) vent(m, f, s, top + 0.1, BAND + 0.01, 0.9, 0.22);
    }
  } else {
    m.use(litArt('bluead', 0.2, '#e0e8ff')); m.rect(f, s0, y, s1, top, d);
    if (!c.lod) grid3(m, f, s0, s1, y, top, d, y + 1.9);
  }
}

/** Open lower arcade of the first three bays. */
function arcade(c: C, f: HeroFrame) {
  const m = c.m, s0 = bx(0) - CW, s1 = bx(3) - CW, y = c.g + H.walk, lo = c.g + H.low;
  m.use(M.brick); m.rect(f, s0, y, s1, lo, BACK);
  m.use(M.soffit); flat(m, f, s0, s1, BACK, GL, lo, true);
  m.use(M.salmon); side(m, f, s1, y, lo, BACK, GL, -1); side(m, f, s0 + 0.3, y, lo, BACK, GL, 1);
  if (c.lod) return;
  m.use(S('tile', '#b8b4ac', { wear: 0.5 })); m.box(f, s0 + 0.3, y + 1.7, BACK, s1, lo, BACK + 0.03, 33);
  m.use({ ...M.brick, ao: 0.7, wear: 0.9 }); m.box(f, s0 + 0.3, y, BACK, s1, y + 0.3, BACK + 0.02, 17);
  for (const s of [bx(0) + 2.6, bx(2) + 1.6]) {
    m.use(M.reveal); m.box(f, s - 0.7, y, BACK, s + 0.7, y + 2.2, BACK + 0.25, 28); m.reveal(f, s - 0.6, y, s + 0.6, y + 2.1, BACK + 0.05, BACK + 0.25);
    m.box(f, s - 0.6, y + 2.1, BACK, s + 0.6, y + 2.2, BACK + 0.25, 1); for (const k of [-0.7, 0.6]) m.rect(f, s + k, y, s + k + 0.1, y + 2.2, BACK + 0.25);
    m.use(S('paint', '#4a4440', { wear: 0.5, rough: 0.6 })); m.rect(f, s - 0.6, y, s + 0.6, y + 2.1, BACK + 0.05);
  }
  const v = bx(1) + 3.2;
  m.use(M.white); m.box(f, v - 0.48, y, BACK + 0.05, v + 0.48, y + 1.85, BACK + 0.8, 60);
  m.use(litArt('vend', 0.5, '#f0f4ff', { rough: 0.3 })); m.rect(f, v - 0.48, y, v + 0.48, y + 1.85, BACK + 0.8);
  m.use(M.white); bbox(m, f, v + 0.8, y, BACK, v + 1.8, y + 1.1, BACK + 0.4, 0.02);
  m.place(binMod(m), f, bx(2) + 3.4, y, BACK + 0.6);
  m.use(M.beamC); for (let i = 1; i < 3; i++) m.box(f, bx(i) - 0.2, lo - 0.3, BACK, bx(i) + 0.2, lo, GL, 44);
  for (let i = 0; i < 3; i++) {
    downlight(m, at(f, bx(i) + 2.4, lo, -6.2), 0.13, M.lampSoft);
    m.light({ pos: at(f, bx(i) + 2.4, lo - 0.4, -6.2), color: '#ffd0a0', intensity: 0.6, range: 7, spill: false });
  }
}

/** Broad stair up to the lobby in bay 7. */
function entrance(c: C, f: HeroFrame) {
  const m = c.m, g = c.g, a = bx(7) + CW, b = bx(8) - CW, y = g + H.walk, top = g + H.mezz, c0 = g + H.can0;
  const s0 = a + 0.3, s1 = b - 0.55, d0 = -4.2, n = 18, run = 0.3, d1 = d0 + n * run, r = (top - y) / n, ld = -6.2;
  const T = (k: number): Vec3 => [f.t[0] * k, 0, f.t[1] * k];
  // landing and the dark gap beneath it
  m.use(M.stair); flat(m, f, a, b, ld, d0, top);
  m.use(M.white); m.box(f, a, top - 0.35, ld, b, top, d0, 33);
  m.use(M.void); m.rect(f, a, y, b, top - 0.35, ld); side(m, f, a, y, top, ld, GL, 1); side(m, f, b, y, top, ld, GL, -1);
  if (c.lod) {
    m.use(M.stair); face(m, at(f, s0, y, d1), at(f, s1, y, d1), at(f, s1, top, d0), at(f, s0, top, d0), [f.n[0], 1, f.n[1]]);
    m.pane(f, a, top, b, c0, ld, win('lobby', 0.5, 480, { kelvin: 3600, bars: [3, 1] }));
  } else {
    for (let i = 0; i < n; i++) {
      const h = top - i * r, d = d0 + i * run;
      m.use(M.stairRiser); m.rect(f, s0, h - r, s1, h, d + run);
      m.use(M.stair); flat(m, f, s0, s1, d, d + run, h);
    }
  }
  m.use(M.white);
  for (const [s, k] of [[s0, -1], [s1, 1]] as const) {
    const o = s + k * 0.22, hb = y + 0.35, ht = top + 0.5;
    face(m, at(f, o, y, d1), at(f, o, top - 0.6, d0), at(f, o, ht, d0), at(f, o, hb, d1), T(k));
    face(m, at(f, s, y, d1), at(f, s, top - 0.2, d0), at(f, s, ht, d0), at(f, s, hb, d1), T(-k));
    face(m, at(f, s, hb, d1), at(f, o, hb, d1), at(f, o, ht, d0), at(f, s, ht, d0), [f.n[0], 1, f.n[1]]);
    m.rect(f, Math.min(s, o), y, Math.max(s, o), hb, d1);
    m.box(f, Math.min(s, o), top, ld, Math.max(s, o), ht, d0, 29);
    if (!c.lod) {
      m.use(M.rail); const q = s + k * 0.11;
      for (const hh of [0.2, 0.38, 0.56]) tube(m, at(f, q, hb + hh, d1 - 0.1), at(f, q, ht + hh, d0), 0.02, 4);
      for (let i = 0; i <= 4; i++) { const t = i / 4, d = d1 - 0.1 + (d0 - d1 + 0.1) * t, h = hb + (ht - hb) * t; m.box(f, q - 0.02, h, d - 0.02, q + 0.02, h + 0.56, d + 0.02, 15); }
      tube(m, at(f, q, ht + 0.56, d0), at(f, q, ht + 0.56, ld), 0.02, 4);
      m.use(M.white);
    }
  }
  // white coffered ceiling over the stair
  const cy = c0 - 0.02;
  m.use(S('plaster', '#f0eee8', { rough: 0.8 })); m.box(f, a - 0.2, cy, ld, b + 0.2, c0 + 0.45, OUT - 0.5, 45);
  m.use(M.white); m.box(f, a, c0 - 0.15, ld, b, cy, d0 - 0.6, 33);
  if (c.lod) return;
  m.use(S('plaster', '#e4e2dc', { rough: 0.8 }));
  for (let d = d0 - 0.6; d < OUT - 1; d += 1.2) m.box(f, a + 0.6, cy - 0.12, d, b - 0.6, cy, d + 0.15, 35);
  for (const s of [a + 0.6, b - 0.75]) m.box(f, s, cy - 0.12, d0 - 0.6, s + 0.15, cy, OUT - 1, 44);
  for (let d = d0; d < OUT - 1; d += 1.2) for (const s of [a + 0.25, b - 0.25]) downlight(m, at(f, s, cy, d), 0.07, M.lampSoft);
  m.use(S('paint', '#c8a030', { rough: 0.5 })); cylAt(m, f, (s0 + s1) / 2 - 0.6, d0 - 0.5, 0.14, top, top + 0.6, 4, 0.05);

  // lobby behind dark glass
  const lt = c0 - 0.15, e = ld - 10, L0 = a - 2, L1 = b + 2, mid = (a + b) / 2;
  m.use(I('marble', '#b8b0a4', { rough: 0.3 })); flat(m, f, L0, L1, e, ld, top);
  m.use(I('plaster', '#cfcac0')); flat(m, f, L0, L1, e, ld, lt, true);
  m.use(I('limestone', '#a89c8c')); m.rect(f, L0, top, L1, lt, e); side(m, f, L0, top, lt, e, ld, 1); side(m, f, L1, top, lt, e, ld, -1);
  m.quad(at(f, L1, top, ld), at(f, b, top, ld), at(f, b, lt, ld), at(f, L1, lt, ld)); m.quad(at(f, a, top, ld), at(f, L0, top, ld), at(f, L0, lt, ld), at(f, a, lt, ld));
  m.use(I('granite-polished', '#4a4644', { rough: 0.3 })); m.box(f, mid - 2.2, top, e, mid + 2.2, lt, e + 0.2, 13);
  for (const k of [-1, 1]) {
    m.use(ind(M.steel, 0.5)); m.box(f, mid + k * 1.1 - 0.6, top, e + 0.2, mid + k * 1.1 + 0.6, top + 2.1, e + 0.24, 29);
    m.use(S('emissive', '#d8a060', { glow: 0.5, glowColor: '#ffb060' })); m.rect(f, mid + k * 1.1 - 0.2, top + 2.2, mid + k * 1.1 + 0.2, top + 2.3, e + 0.22);
  }
  m.use(ind(M.timber, 0.5)); m.box(f, L0, top, ld - 6, L0 + 1.4, top + 1.05, ld - 3, 28);
  m.use(I('marble', '#d0c8bc')); m.box(f, L0, top + 1.05, ld - 6.05, L0 + 1.5, top + 1.1, ld - 2.95, 60);
  m.use(ind(M.steel, 0.5)); for (let k = -1; k <= 1; k++) m.box(f, mid + k * 1.1 - 0.1, top, ld - 5.5, mid + k * 1.1 + 0.1, top + 1, ld - 4.3, 31);
  for (let d = ld - 1.5; d > e; d -= 2.5) for (const s of [mid - 1.2, mid + 1.2]) downlight(m, at(f, s, lt, d), 0.14, M.lampSoft);
  for (const d of [ld - 2.5, ld - 7]) m.light({ pos: at(f, mid, lt - 0.6, d), color: '#ffdcb0', intensity: 1.0, range: 8, spill: false });
  doors(m, f, mid, top, ld, 2.0, 2.1, true, M.frame);
  m.use(M.glass); m.rect(f, a, top, mid - 1, lt, ld); m.rect(f, mid + 1, top, b, lt, ld); m.rect(f, mid - 1, top + 2.2, mid + 1, lt, ld);
  m.use(M.frame); m.box(f, a, top + 2.15, ld, b, top + 2.22, ld + 0.08, 49);
}

/** Slatted screens in front of the car-park ramp. */
function screens(c: C, f: HeroFrame, s0: number, s1: number) {
  const m = c.m, g = c.g, y = g + H.walk, c0 = g + H.can0, d = -0.6, pl = g + 1.1, hd = c0 - 0.5, back = -9;
  const groups = 3, gw = (s1 - s0) / groups;
  m.use({ ...M.wall, tint: '#8a8884', ao: 0.7 }); m.rect(f, s0, g - 0.5, s1, c0 + 0.5, back);
  m.use(M.asphalt); flat(m, f, s0, s1, back, d, y);
  m.use(M.wall); side(m, f, s0, g - 0.5, c0 + 0.5, back, d, 1);
  if (c.lod) { m.use(M.pier); side(m, f, s0, g - 0.5, c0 + 0.5, GL, d, -1); }
  else cassettes(m, turn(f, s0, GL, Math.PI / 2), 0, y, d - GL, c0 + 0.45, 0, 1.7, 1.5, PR, M.joint, 330);
  // ramp rising toward the west
  const N: Vec3 = [f.n[0], 0, f.n[1]];
  m.use(M.asphalt); face(m, at(f, s0, g + 3.4, -7.5), at(f, s1, g + 1.2, -7.5), at(f, s1, g + 1.2, -3), at(f, s0, g + 3.4, -3), [0, 1, 0]);
  m.use({ ...M.sill, ao: 0.8 }); face(m, at(f, s0, y, -3), at(f, s1, y, -3), at(f, s1, g + 2.1, -3), at(f, s0, g + 4.3, -3), N);
  m.use(M.clad); m.box(f, s0, hd, d - 0.6, s1, c0 + 0.45, d, 33);
  for (let k = 0; k < groups; k++) {
    const a = s0 + k * gw, p = a + 1.4, e = k === groups - 1 ? s1 - 1.2 : a + gw;
    for (const [q0, q1] of k === groups - 1 ? [[a, p], [e, s1]] : [[a, p]]) {
      m.use(PR[k]); if (c.lod) m.box(f, q0, g - 0.5, d - 0.7, q1, hd, d + 0.15, 13); else { bbox(m, f, q0, g + 0.5, d - 0.7, q1, hd, d + 0.15, 0.04, 13); m.use(M.pierFoot); m.box(f, q0, g - 0.5, d - 0.7, q1, g + 0.5, d + 0.18, 29); }
    }
    if (c.lod) { m.use(M.sill); m.box(f, p, g - 0.5, d - 0.4, e, pl, d, 17); }
    else { cassettes(m, f, p, y, e, pl, d, 1.8, 1, BD, M.joint, 320 + k); m.use(M.pierFoot); m.rect(f, p, g - 0.5, e, y, d); m.use(M.trim); flat(m, f, p, e, d - 0.4, d, pl); }
    const bw = (e - p) / 3;
    m.use(M.band); for (let i = 1; i < 3; i++) m.box(f, p + i * bw - 0.2, pl, d - 0.5, p + i * bw + 0.2, hd, d - 0.05, 13);
    m.use(M.bladeLite);
    const pitch = c.lod === 2 ? 1.4 : c.lod ? 0.7 : 0.3;
    for (let h = pl + 0.2; h < hd - 0.1; h += pitch) m.box(f, p, h, d - 0.3, e, h + (c.lod ? 0.25 : 0.1), d - 0.15, c.lod ? 1 : 49);
    if (!c.lod) {
      m.use(M.lampCool); flat(m, f, p + 3, p + 4.4, -2.2, -2.05, c0 + 0.4, true);
      if (k !== 1) m.light({ pos: at(f, p + 4, c0 - 0.6, -5), color: '#e4ecf4', intensity: 0.7, range: 10, spill: false });
    }
  }
}

function spill(m: HeroMesh, f: HeroFrame, s: number, y: number, d: number, color: string, live = false) {
  m.light({ pos: at(f, s, y, d), color, intensity: 1.2, range: 11, dir: [f.n[0] * 0.5, -0.87, f.n[1] * 0.5], cone: 1.2, live: live || undefined });
}

export function riverFront(c: C) {
  const m = c.m, g = c.g, f = F(0, 0, PL.u1, 0), y = g + H.walk, lo = g + H.low, mz = g + H.mezz, c0 = g + H.can0, c1 = g + H.can1, sof = g + H.soffit;
  const A = bx(0) - CW, E = 86, X = bx(9) + 2.2;
  // floor
  m.use(M.paving); flat(m, f, A, X, BACK, -0.8, y);
  if (c.lod < 2) { m.use(M.granite); m.box(f, A, g - 0.6, BACK, X, y, -0.8, 13); }
  m.use(M.tileW); m.box(f, bx(4), g - 0.6, -1.0, bx(8) + 0.4, y + 0.03, 2.4, 29);

  canopy(c, f, 0.6, A - 0.6, -0.6); canopy(c, f, A - 0.6, X, OUT); canopy(c, f, X, E, OUT + 0.9);
  // recessed band between canopy and podium
  m.pane(f, 1, c1, E, sof, -5, { room: 'office', tint: '#3a4044', lit: 0.45, litShare: 0.6, kelvin: 5500, cell: [4.5, 1], reflect: 0.4, bars: [3, 1], frameColor: '#3b3e40', photo: 'dim' });
  if (c.lod < 2) {
    m.use(M.beamC);
    for (let s = 2; s < 98; s += c.lod ? 9.6 : 2.4) m.box(f, s - 0.15, sof - 0.35, -5, s + 0.15, sof, -0.3, 45);
  }
  if (!c.lod) {
    m.use(M.lampCool); for (let s = 3.2; s < E - 2; s += 4.8) flat(m, f, s, s + 0.12, -3.4, -1.0, sof - 0.03, true);
    m.use(S('paint', '#8a3a34', { rough: 0.5 })); for (let s = 12; s < 36; s += 11.2) tube(m, at(f, s, c0 + 0.3, GL), at(f, s, c0 + 0.3, OUT - 1.5), 0.05, 5);
  }

  // west return
  m.use(M.pier); side(m, f, A, g - 0.5, c0 + 0.45, BACK, COL, -1);
  m.use(M.pier); m.box(f, A, lo, BACK, A + 0.3, c0 + 0.45, GL, 8);
  arcade(c, f);
  for (let i = 0; i <= 9; i++) pier(c, f, bx(i), i <= 3 ? vary(M.salmon, 70 + i) : PR[i % 4], i >= 4);
  for (let i = 0; i < 9; i++) {
    if (i === 7) continue;
    band(c, f, bx(i) + CW, bx(i + 1) - CW, i); mezz(c, f, i);
    if (i >= 3) lower(c, f, i);
  }
  entrance(c, f);
  // narrow bay before the screens
  const n0 = bx(9) + CW;
  band(c, f, n0, X, 9);
  m.use(litArt('bluead', 0.2, '#e0e8ff', { rough: 0.3 })); m.rect(f, n0, mz, X, c0, GL);
  m.pane(f, n0, y, X, lo, GL, win('shop', 0.3, 479, { photo: 'dim' }));
  if (!c.lod) { m.use(M.frame); m.box(f, n0, y + 2, GL, X, y + 2.08, GL + 0.08, 49); m.box(f, n0 + 0.9, y, GL, n0 + 0.98, y + 2, GL + 0.08, 13); }
  m.use(M.reveal); m.rect(f, n0, c0, X, c0 + 0.45, GL);
  screens(c, f, X, E);
  if (c.lod) return;

  // street furniture seen in the photos
  const ry = y + 0.03;
  cableRail(m, f, bx(4) + 0.3, bx(7) + 0.2, ry, -0.6);
  m.place(benchMod(m), f, bx(4) + 2.6, ry, 0.6); m.place(benchMod(m), f, bx(6) + 0.4, ry, 0.6);
  m.place(bikeMod(m, 0), turn(f, bx(5) + 1.6, -1.0, 0.05), 0, y, 0);
  m.place(bikeMod(m, 1), turn(f, bx(5) + 4.2, -1.0, -0.08), 0, y, 0);
  m.place(bikeMod(m, 2), turn(f, bx(4) + 1.5, -2.6, 0.3), 0, y, 0);
  m.place(flagMod(m, 'flago'), turn(f, bx(6) + 2.0, -1.0, 0.3), 0, y, 0);
  m.place(flagMod(m, 'flagp'), turn(f, bx(8) + 3.0, -2.4, 0.4), 0, y, 0);
  m.place(boardMod(m), turn(f, bx(6) + 3.0, 0.3, -0.3), 0, ry, 0);
  m.place(potMod(m), f, bx(8) + 1.3, y, -2.8); m.place(potMod(m), f, bx(6) + 3.9, y, -1.6);
  m.use(art('notice')); m.rect(f, bx(9) - 0.2, y + 1.2, bx(9) + 0.2, y + 1.7, COL + 0.01);
  m.place(cctvMod(m), f, bx(0), lo + 0.9, COL); m.place(cctvMod(m), f, bx(8), c0 - 0.6, COL);
  spill(m, f, bx(7) + 2.4, c0 - 0.4, 0.2, '#ffd8a8', true);
  spill(m, f, bx(1), c0 - 0.4, 0, '#ffc890', true);
  spill(m, f, bx(8) + 2, c0 - 0.4, 0, '#ffd0a0');
  spill(m, f, 66, c0 - 0.4, 1.5, '#e8ecf0');
}
