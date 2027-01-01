// CapitaSky, 79 Robinson Road: a finned glass slab with long runs of lit office floors, an amber sky terrace,
// a flush glazed band with vertical light strips, a grey colonnade and a glazed pavilion at the south-west end.

import type { HeroFrame } from '../../api';
import type { Vec3 } from '../../../core/types';
import { cells, hash, lit, plan, sbox, scap, sprism, sw, tex, texBox, texQuad, tile, TUNE } from './kit';
import type { K } from './kit';

// u runs north-east along Robinson Road, v south-east.
const { W, ring, faces } = plan([-597.3, 693.5], [50.2, -84]);
const LEN = 98, DEP = 33.2, T0 = 20, PV = 5;
const GF = 6, COL = 19, F0 = 32, FH = 4.8, NLOW = 19, NUP = 8, TER = F0 + NLOW * FH, F1 = TER + 13.2, ROOF = F1 + NUP * FH, TOP = 185;
const C = TUNE.cs;

function curtain(k: K, f: HeroFrame, face: number, base: number, n: number, upper: boolean) {
  const { m, lod, g } = k, y0 = g + base, y1 = y0 + n * FH, long = face % 2 === 0, near = face === 0;
  const nb = long ? 52 : 22, w = f.len / nb;
  m.use(lit(C));
  if (long) tex(m, upper ? 'csUp' : 'csLow', f, 0, y0, f.len, y1, 0, face === 0 ? [0, 0, 1, 1] : [1, 0, 0, 1]);
  else cells(m, 'csEnd', f, 0, y0, f.len, y1, 0, 22, n, face * 5, upper ? 3 : 0);
  if (lod < 2 && near) {
    // close vertical fins over the painted ones, every other one deeper
    const step = lod ? 2 : 1;
    for (let j = 1; j < nb; j += step) {
      const deep = j % 2 === 0, s = j * w + (1.5 / 16) * w, t = 0.14;
      sbox(m, 'sFin', f, s - t, y0, 0, s + t, y1, deep ? 0.55 : 0.35, lod ? 5 : 13, C * (0.9 + 0.3 * hash(j, 7)));
    }
  }
  if (lod < 2) {
    sbox(m, 'sFinD', f, -0.5, y0, -0.3, 0.4, y1, 0.6, 13, C);
    sbox(m, 'sEdge', f, -0.5, y0 - 0.8, -1.4, f.len + 0.5, y0 + 0.1, 0.6, 49, C * 1.3);
    sbox(m, 'sEdge', f, -0.5, y1 - 0.2, -0.6, f.len + 0.5, y1 + 0.8, 0.6, 49, C * 1.3);
  }
}

function shaft(k: K) {
  const { m, lod, g } = k, R = ring(T0, 0, LEN, DEP), F = faces(T0, 0, LEN, DEP);
  F.forEach((f, i) => { curtain(k, f, i, F0, NLOW, false); curtain(k, f, i, F1, NUP, true); });
  scap(m, 'sDark', R, g + F0 - 0.7, true);
  scap(m, 'sRoof', R, g + TER + 0.2);
  scap(m, 'sRoof', R, g + ROOF + 0.3);
  m.use(lit(C));
  for (let i = 0; i < 3; i++) {
    const a = T0 + (i * 78) / 3, b = a + 26, y = g + F1 - 0.6, P = (u: number, v: number): Vec3 => { const [x, z] = W(u, v); return [x, y, z]; };
    texQuad(m, 'soffit', [P(a, 0), P(b, 0), P(b, DEP), P(a, DEP)], [0, 0, 1, 1], [0, -1, 0]);
  }
  const inset = lod === 2 ? 3 : 7;
  for (const f of faces(T0 + inset, inset, LEN - inset, DEP - inset)) tile(m, 'terrace', f, 0, g + TER, f.len, g + F1 - 0.5);
  for (const f of faces(T0 + 0.8, 0.8, LEN - 0.8, DEP - 0.8)) {
    const n = Math.round(f.len / 9.6);
    for (let c = 0; c < n; c++) { const s = (c / n) * f.len + 0.7; sbox(m, 'sSky', f, s - 0.7, g + TER, -1.4, s + 0.7, g + F1, 0, lod === 2 ? 1 : 13, C); }
  }
  sprism(m, 'sFinD', ring(T0 + 12, 7, LEN - 12, DEP - 7), g + ROOF, g + ROOF + 5);
  F.forEach((f, i) => {
    const n = Math.round(f.len / (lod === 2 ? 12 : lod ? 6 : 3)), th = lod ? 0.5 : 0.3;
    m.use(sw('sCrown', C));
    for (let c = 0; c < n; c++) { const s = (c / n) * f.len; m.box(f, s, g + ROOF, -0.5, s + th, g + TOP, 0, lod === 2 ? 3 : 13); }
    for (const h of [ROOF + 4.2, TOP]) m.box(f, 0, g + h - th * 1.3, -0.5, f.len, g + h, 0, lod === 2 ? 3 : 49);
    if (i === 0 && lod < 2) m.use(sw('sTeal', 1.4)).rect(f, f.len - 30, g + ROOF - 5, f.len - 8, g + ROOF - 3.6, 0.9);
  });
}

function band(k: K) {
  const { m, lod, g } = k, I = 1.2, R = ring(T0 + I, I, LEN - I, DEP - I);
  faces(T0 + I, I, LEN - I, DEP - I).forEach((f, i) => {
    m.use(lit(C)); cells(m, 'csBand', f, 0, g + COL, f.len, g + F0 - 0.6, 0, i % 2 ? 21 : 52, 3, i * 11);
    if (lod < 2) {
      sbox(m, 'sEdge', f, -0.1, g + COL - 0.5, -1.5, f.len + 0.1, g + COL + 0.1, 0.15, 49, 1.3);
      if (i === 0) {
        const sg = { color: '#c8cacc', glow: 0.2, font: 'sans' as const, weight: 500 };
        m.sign(f, f.len - 23, g + COL + 5.6, f.len - 13, g + COL + 7.8, 0.2, { ...sg, text: 'Allianz' });
        m.sign(f, f.len - 43, g + COL + 3.8, f.len - 37, g + COL + 6.0, 0.2, { ...sg, text: 'EFG' });
        m.sign(f, 16, g + COL + 2.6, 26, g + COL + 4.4, 0.2, { ...sg, text: 'LIEBHERR' });
      }
    }
  });
  scap(m, 'sDark', R, g + COL - 0.4, true);
}

/** Tall grey fins in front of recessed glazing. */
function colonnade(k: K, f: HeroFrame, id: number, s0: number, s1: number) {
  const { m, lod, g } = k, n = Math.max(1, Math.round((s1 - s0) / 4.5)), w = (s1 - s0) / n, y0 = g + GF, y1 = g + COL;
  if (lod === 2) { m.use(sw('sCol', 0.7)).rect(f, s0, y0, s1, y1); return; }
  const D = -1.8;
  m.use(lit(0.75 * C));
  for (let c = 0; c < n; c++) {
    const u = ((c * 3 + id) % 10) / 10;
    tex(m, 'pav', f, s0 + c * w, y0, s0 + (c + 1) * w, y1, D, [u, 0, u + 0.1, 1]);
  }
  texBox(m, 'stone', f, s0, y0 - 0.3, D, s1, y0 + 1.2, -0.2, 49, 0.8);
  texBox(m, 'stone', f, s0, y1 - 1.6, D, s1, y1, -0.2, 33, 0.8);
  for (let c = 0; c < n; c++) {
    const a = s0 + c * w, r = 0.85 + 0.2 * hash(id, c, 1000);
    texBox(m, 'stone', f, a, y0 - 0.3, D, a + 1.5, y1, 0.6, 13, r);
    if (lod === 0) texBox(m, 'stone', f, a + 1.5, y0, D, a + 2.1, y1, -0.6, 9, r * 0.8);
    if (c % 2 === 0) sbox(m, 'sCol', f, a + 0.1, g, -1.4, a + 1.4, y0, -0.1, 13);
  }
}

function pavilion(k: K) {
  const { m, lod, g } = k, y0 = g + GF + 0.6, y1 = g + COL + 1.4, R = ring(PV, 0.3, T0 + 1, DEP - 0.3);
  faces(PV, 0.3, T0 + 1, DEP - 0.3).forEach((f, i) => {
    if (i === 3) return;
    const n = Math.round(f.len / 3.3), w = f.len / n;
    m.use(lit(C)); cells(m, 'pav', f, 0, y0, f.len, y1, 0, n, 1, i * 3);
    if (lod === 2) return;
    if (lod === 0) for (let c = 0; c < n; c++) sbox(m, 'sEdge', f, c * w - 0.12, y0, 0, c * w + 0.12, y1, 0.3, 13);
    sbox(m, 'sTrim', f, -0.2, y1 - 0.2, -0.6, f.len + 0.2, y1 + 0.3, 0.35, 49);
    sbox(m, 'sEdge', f, -0.2, y0 - 0.5, -0.6, f.len + 0.2, y0 + 0.1, 0.35, 49);
    if (i === 1) m.sign(f, 2, y1 - 3.4, 20, y1 - 0.8, 0.4, { text: 'CAPITASKY', color: '#dcdedf', glow: 0.4, font: 'sans', weight: 500 });
  });
  scap(m, 'sRoof', R, y1);
  scap(m, 'sDark', R, y0 - 0.3, true);
}

function ground(k: K) {
  const { m, lod, g } = k, P = 4;
  scap(m, 'sRoof', ring(0, 0, LEN, DEP), g + 0.1);
  const F = faces(0, 0, LEN, DEP);
  colonnade(k, F[0], 0, 0, LEN - T0 - 1); colonnade(k, F[2], 2, T0 + 1, LEN); colonnade(k, F[3], 3, 0, F[3].len);
  scap(m, 'sDark', ring(T0 + 1, 0.3, LEN - 0.3, DEP - 0.3), g + GF - 0.1, true);
  scap(m, 'sRoof', ring(T0 + 1, 0.3, LEN - 0.3, DEP - 0.3), g + COL - 0.2);
  faces(PV + 4, P, LEN - P, DEP - P).forEach((f, i) => {
    m.use(lit(C)); tile(m, 'lobbyT', f, 0, g + 0.1, f.len, g + GF + 0.5);
    if (lod === 0 && i === 0) for (let s = 2; s < f.len - 8; s += 14) sbox(m, 'sLeaf', f, s, g, P - 1.2, s + 8, g + 1.1, P - 0.1, 29);
  });
}

export function capitasky(k: K) { shaft(k); band(k); pavilion(k); ground(k); }
