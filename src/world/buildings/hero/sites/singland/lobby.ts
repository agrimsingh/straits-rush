import type { Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import { FIN, GLASS, H, LEDGE, M, beam, chamfer, coated, door, face, indoors, louvres, railing, shrub, smoothWall, tree, xz } from './kit';
import type { K } from './kit';

const SET = -3.2, BACK = -15;
const FEATURE: HeroSurface = { mat: 'perforated', tint: '#a89a86', scale: 3, ao: 1.3, glow: 0.7, glowColor: '#ffcf96' };
const CANOPY: HeroSurface = { mat: 'paint', tint: '#c3c6c9', wear: 0, scale: 4, ao: 1.3, glow: 0.08, glowColor: '#ffe8cc' };
const STONE: HeroSurface = { mat: 'granite', tint: '#bdbab4', scale: 3, wear: 0.05 };
const PANEL: HeroSurface = { mat: 'marble', tint: '#c9c6c0', scale: 3 };

/** Folded canopy: a flat top over a soffit that dips to a low point in the middle. */
function canopy(k: K, f: HeroFrame) {
  const m = k.m, g = k.g, L = f.len, top = g + H.podium + 0.4, out = 4;
  // [s, soffit height at the root, at the tip]
  const st: [number, number, number][] = [[0.6, -2.6, -0.25], [9, -3.0, -0.3], [20, -3.2, -2.6], [31, -3.0, -0.3], [L - 0.6, -2.6, -0.25]];
  const P = (s: number, y: number, d: number) => at(f, s, y, d);
  const tip = (i: number) => (i === 0 || i === 4 ? out - 0.8 : out);
  m.use(CANOPY);
  face(m, [P(0, top, 0), P(L, top, 0), P(st[3][0], top, out), P(st[1][0], top, out)], [0, 1, 0]);
  face(m, [P(0, top, 0), P(st[1][0], top, out), P(st[0][0], top, tip(0))], [0, 1, 0]);
  face(m, [P(L, top, 0), P(st[4][0], top, tip(4)), P(st[3][0], top, out)], [0, 1, 0]);
  for (let i = 0; i < 4; i++) {
    const [a, ra, ta] = st[i], [b, rb, tb] = st[i + 1];
    const A = P(i === 0 ? 0 : a, top + ra, SET), B = P(i === 3 ? L : b, top + rb, SET), C = P(b, top + tb, tip(i + 1)), D = P(a, top + ta, tip(i));
    m.use(CANOPY);
    face(m, [A, B, C], [0, -1, 0]); face(m, [A, C, D], [0, -1, 0]);
    face(m, [D, C, P(b, top, tip(i + 1)), P(a, top, tip(i))], [f.n[0], 0, f.n[1]]);
    if (!k.lod) {
      // Recessed downlights in the soffit.
      m.use(M.lamp);
      for (const [E, wb, wc] of [[B, 0.35, 0.45], [D, 0.35, 0.45], [B, 0.1, 0.7]] as [Vec3, number, number][]) {
        const q = (b: number, c: number): [number, number, number] => [0, 1, 2].map((j) => A[j] + (E[j] - A[j]) * b + (C[j] - A[j]) * c - (j === 1 ? 0.02 : 0)) as [number, number, number];
        face(m, [q(wb, wc), q(wb + 0.025, wc), q(wb + 0.025, wc + 0.03), q(wb, wc + 0.03)], [0, -1, 0]);
      }
    }
  }
  m.use(CANOPY);
  face(m, [P(0, top - 2.6, SET), P(st[0][0], top - 0.25, tip(0)), P(st[0][0], top, tip(0)), P(0, top, 0)], [-f.t[0], 0, -f.t[1]]);
  face(m, [P(L, top - 2.6, SET), P(st[4][0], top - 0.25, tip(4)), P(st[4][0], top, tip(4)), P(L, top, 0)], [f.t[0], 0, f.t[1]]);
}

function entrance(k: K, f: HeroFrame) {
  const m = k.m, g = k.g, L = f.len, y0 = g + H.plinth, y1 = g + H.podium - 2.2, w = L / 24;
  const P = (s: number, y: number, d: number) => at(f, s, y, d);
  canopy(k, f);
  // The curtain wall carries on down to the canopy.
  const c0 = g + H.podium + 0.4, c1 = g + H.shaft, cm = (c0 + c1) / 2, cd = k.lod === 2 ? 0 : k.lod ? -0.35 : -0.12;
  for (const [a, b] of [[c0, cm], [cm, c1]]) for (let i = 0; i < 24; i += k.lod === 2 ? 24 : 3) m.pane(f, i * w, a, (i + (k.lod === 2 ? 24 : 3)) * w, b, cd, { ...coated(500 + i + Math.round(a)), ...(k.lod ? { bars: [k.lod === 2 ? 24 : 3, 1] as [number, number], frameColor: '#7d8796' } : {}) });
  if (k.lod === 1) m.use(M.mullion).box(f, 0.3, c0, -0.7, 0.7, c1, -0.3, 5);
  if (!k.lod) {
    m.use(M.mullion);
    for (let i = 0; i <= 24; i++) m.box(f, i * w - 0.035, c0, cd, i * w + 0.035, c1, 0.05, FIN);
    for (const y of [cm, c1]) m.box(f, 0, y - 0.04, cd, L, y + 0.04, 0.02, LEDGE);
  }

  // Plinth, steps and ramp.
  const land = -1.2, n = 8, run = 0.42, rise = H.plinth / n, sA = 6, sB = 30;
  m.use(M.granite).box(f, 0, g - 0.5, SET, L, y0, land, 16);
  m.box(f, 0, g - 0.5, SET, sA, y0, land, 1);
  m.box(f, sB, g - 0.5, SET, L, y0, land, 1);
  if (k.lod === 2) m.box(f, sA, g - 0.5, land, sB, y0, land + 2, 17);
  else {
    for (let i = 0; i < n; i++) {
      const y = y0 - i * rise, d = land + i * run;
      m.use(M.paving).box(f, sA, y - rise, d, sB, y, d + run, 16);
      m.use(M.granite).box(f, sA, y - rise, d, sB, y, d + run, 13);
      if (!k.lod) m.use(M.granite).box(f, sA, y - 0.04, d + run, sB, y, d + run + 0.03, 49);
      if (!k.lod && i % 2) for (let s = sA + 1; s < sB - 1; s += 3) m.use({ mat: 'emissive', tint: '#8a8680', glow: 1, glowColor: '#ffdcae' }).rect(f, s, y - 0.11, s + 0.4, y - 0.07, d + run + 0.01);
    }
    // Ramp along the left of the steps.
    const r0 = sB, r1 = L - 1;
    face(m.use(M.paving), [P(r0, y0, land), P(r1, g + 0.05, land), P(r1, g + 0.05, land + 2), P(r0, y0, land + 2)], [0, 1, 0]);
    face(m.use(M.granite), [P(r0, g - 0.3, land + 2), P(r1, g - 0.3, land + 2), P(r1, g + 0.05, land + 2), P(r0, y0, land + 2)], [f.n[0], 0, f.n[1]]);
    if (!k.lod) {
      m.use(M.steel);
      beam(m, P(r0, y0 + 0.95, land + 1.95), P(r1, g + 1, land + 1.95), 0.05);
      for (let i = 0; i <= 5; i++) { const t = i / 5, s = r0 + (r1 - r0) * t, y = y0 + (g + 0.05 - y0) * t; m.box(f, s - 0.025, y, land + 1.92, s + 0.025, y + 0.95, land + 1.97, 15); }
      for (const s of [12, 18, 24]) {
        beam(m, P(s, y0 + 0.95, land), P(s, g + 1.1, land + run * n), 0.05);
        for (const t of [0, 0.5, 1]) { const y = y0 - (y0 - g - 0.15) * t, d = land + run * n * t; m.box(f, s - 0.025, y - 0.2, d, s + 0.025, y + 0.95, d + 0.05, 15); }
      }
    }
  }
  // Planter with the ground sign.
  m.use({ mat: 'granite-polished', tint: '#4a4b4d' }).box(f, 0.3, g - 0.3, land, sA - 0.2, g + 0.9, 3.2, 31);
  m.use('soil').box(f, 0.5, g + 0.9, land + 0.2, sA - 0.4, g + 0.92, 3.0, 16);
  if (k.lod < 2) for (let i = 0; i < 6; i++) { const c = xz(f, 1.3 + (i % 3) * 1.7, i < 3 ? 0 : 2); shrub(k, c[0], g + 0.9, c[1], 0.9); }
  m.sign(f, 0.8, g + 0.2, sA - 0.7, g + 0.75, 3.23, { text: 'SINGAPORELAND', color: '#e8e8e8', glow: 1.2, font: 'sans', weight: 600 });

  // Piers at the 13 m column spacing.
  const piers = [8 * w, 16 * w];
  for (const s of piers) {
    m.use(STONE);
    if (k.lod) { m.box(f, s - 0.7, y0, SET - 0.6, s + 0.7, y1 + 0.6, SET + 0.6, 13); continue; }
    // Clad in stacked panels with shadow joints.
    m.use(M.dark).box(f, s - 0.68, y0, SET - 0.78, s + 0.68, y1 + 0.6, SET + 0.58, 15);
    m.use(STONE);
    for (let y = y0; y < y1 + 0.5; y += 1.5) chamfer(m, f, s - 0.7, y, SET - 0.8, s + 0.7, Math.min(y1 + 0.6, y + 1.48), SET + 0.6, 0.06, false);
  }
  // Door canopy.
  const dc = y0 + 3.6;
  m.use(M.alu).box(f, 1, dc, SET, L - 1, dc + 0.35, SET + 2.2, 61);
  if (!k.lod) { m.use(M.aluGrey); for (let s = 1 + w; s < L - 1; s += w) m.rect(f, s, dc, s + 0.02, dc + 0.35, SET + 2.21); }
  if (!k.lod) for (let s = 3; s < L - 2; s += 3) m.use(M.lamp).box(f, s, dc - 0.02, SET + 1, s + 1.2, dc, SET + 1.15, 32);

  if (k.lod > 0) {
    m.pane(f, 0, y0, L, y1 + 0.6, SET - 0.1, { room: 'lobby', tint: '#7d8a96', lit: 0.9, kelvin: 3200, reflect: 0.3, cell: [w * 4, 6.5], litShare: 1, seed: 5, bars: [4, 2], frameColor: '#a0a4a8' });
    m.use(M.alu).box(f, 0, g, SET, L, g + H.podium, 0, 12);
    return;
  }
  m.use(M.alu).box(f, 0, g - 0.3, SET, L, g + H.podium, 0, 12);
  m.use(M.clear).rect(f, 0, y0, L, y1 + 0.6, SET);
  m.use(M.alu);
  for (let i = 0; i <= 24; i++) {
    const s = i * w;
    m.box(f, s - 0.05, dc + 0.35, SET - 0.1, s + 0.05, y1 + 0.5, SET + 0.4, FIN);
    m.box(f, s - 0.04, y0, SET - 0.08, s + 0.04, dc, SET + 0.08, 15);
  }
  for (const y of [y0 + 7, y0 + 10.2]) m.box(f, 0, y, SET - 0.05, L, y + 0.08, SET + 0.12, LEDGE);
  for (const s of [11 * w, 13 * w, 4 * w, 20 * w]) {
    door(k, f, s, y0, SET + 0.02, 2.6, 2.9);
    m.use({ mat: 'fabric', tint: '#3a3a3a' }).box(f, s - 1.3, y0, SET + 0.1, s + 1.3, y0 + 0.02, SET + 1.6, 16);
  }
  indoors(k, () => interior(k, f, y0, y1 + 0.4));
}

function interior(k: K, f: HeroFrame, y0: number, y1: number) {
  const m = k.m, L = f.len, P = (s: number, y: number, d: number) => at(f, s, y, d);
  m.use(M.marbleFloor).quad(P(0, y0, SET), P(L, y0, SET), P(L, y0, BACK - 4), P(0, y0, BACK - 4));
  m.use({ mat: 'granite-polished', tint: '#5a5650' });
  for (const d of [SET - 1.2, SET - 1.5]) m.box(f, 0.3, y0, d, L - 0.3, y0 + 0.01, d + 0.12, 16);
  m.use(M.aluDark).quad(P(0, y1, BACK), P(L, y1, BACK), P(L, y1, SET), P(0, y1, SET));
  m.use(PANEL);
  m.quad(P(0.3, y0, SET), P(0.3, y0, BACK), P(0.3, y1, BACK), P(0.3, y1, SET));
  m.quad(P(L - 0.3, y0, BACK), P(L - 0.3, y0, SET), P(L - 0.3, y1, SET), P(L - 0.3, y1, BACK));
  m.use(M.alu).box(f, 0, y0, SET - 0.01, 0.3, y1, SET, 1); m.box(f, L - 0.3, y0, SET - 0.01, L, y1, SET, 1);
  // Slatted ceiling with light lines.
  m.use({ mat: 'paint', tint: '#a9acb0' });
  for (let s = 0.6; s < L - 0.4; s += 0.45) m.box(f, s, y1 - 0.35, BACK, s + 0.06, y1, SET - 0.2, 44);
  m.use(M.lamp);
  for (let s = 3; s < L - 2; s += 4.05) m.box(f, s, y1 - 0.38, BACK + 1, s + 0.1, y1 - 0.35, SET - 1, 44);

  // Curved backlit feature wall flanking the lift core.
  for (const side of [0, 1]) {
    const pts: Vec2[] = [];
    for (let i = 0; i <= 16; i++) { const t = i / 16, s = side ? L - 0.3 - t * 13 : 0.3 + t * 13; pts.push(xz(f, s, SET - 5 - (-BACK + SET - 5) * Math.sin(t * Math.PI / 2))); }
    if (side) pts.reverse();
    smoothWall(m.use(FEATURE), pts, y0, y1);
    for (let i = 0; i < 16; i++) {
      const e = frameOn(pts[i], pts[i + 1]);
      m.use(M.dark).box(e, -0.02, y0, 0, 0.02, y1, 0.05, FIN);
      for (let y = y0 + 2.2; y < y1; y += 2.2) m.box(e, 0, y, 0, e.len, y + 0.04, 0.05, 1);
      m.use(M.lamp).box(e, 0, y0, 0, e.len, y0 + 0.06, 0.07, 1);
    }
  }
  // Core with two lift lobby openings.
  const c0 = 13.3, c1 = L - 13.3, oh = 4.2;
  m.use(PANEL).rect(f, c0, y0 + oh, c1, y1, BACK);
  const ops = [[c0 + 1.5, c0 + 5.5], [c1 - 5.5, c1 - 1.5]];
  m.rect(f, c0, y0, ops[0][0], y0 + oh, BACK); m.rect(f, ops[0][1], y0, ops[1][0], y0 + oh, BACK); m.rect(f, ops[1][1], y0, c1, y0 + oh, BACK);
  m.use(M.aluGrey);
  for (let s = c0 + 1.6; s < c1; s += 1.6) m.rect(f, s, y0 + oh, s + 0.02, y1, BACK + 0.01);
  for (let y = y0 + oh + 1.2; y < y1; y += 2.4) m.rect(f, c0, y, c1, y + 0.02, BACK + 0.01);
  ops.forEach(([a, b], i) => {
    m.use({ mat: 'granite-polished', tint: '#3c3936' }).reveal(f, a, y0, b, y0 + oh, BACK - 4, BACK);
    m.rect(f, a, y0, b, y0 + oh, BACK - 4);
    m.use(M.lamp).box(f, a + 0.3, y0 + oh - 0.03, BACK - 3.8, b - 0.3, y0 + oh, BACK - 0.3, 32);
    m.use(M.steel);
    for (const d of [BACK - 1.6, BACK - 3.4]) { m.box(f, a, y0, d, a + 0.04, y0 + 2.6, d + 1.2, 8); m.box(f, b - 0.04, y0, d, b, y0 + 2.6, d + 1.2, 4); }
    m.sign(f, a - 1.1, y0 + 2.7, a - 0.4, y0 + 3.4, BACK + 0.03, { text: i ? '32' : '19', color: '#2a2a2a', glow: 0.5, font: 'sans', weight: 600 });
    for (let s = a - 0.6; s <= b + 0.7; s += 1.3) {
      m.use(M.steel).box(f, s - 0.12, y0, BACK + 2, s + 0.12, y0 + 1, BACK + 3.4, 31);
      m.use(M.dark).box(f, s - 0.13, y0 + 1, BACK + 2, s + 0.13, y0 + 1.04, BACK + 3.4, 31);
      if (s + 1.3 <= b + 0.7) m.use(M.clear).rect(f, s + 0.12, y0 + 0.3, s + 1.18, y0 + 1.3, BACK + 2.7);
    }
  });
  m.sign(f, L / 2 - 1.2, y0 + 2.6, L / 2 + 1.2, y0 + 3.1, BACK + 0.03, { text: 'SINGAPORELAND', color: '#2a2a2a', glow: 0.6, font: 'sans', weight: 600 });
  // Reception desk.
  m.use({ mat: 'granite-polished', tint: '#55524e' }).box(f, L / 2 - 1.8, y0, BACK + 4, L / 2 + 1.8, y0 + 1.05, BACK + 4.8, 15);
  m.use(M.marble).box(f, L / 2 - 1.85, y0 + 1.05, BACK + 3.95, L / 2 + 1.85, y0 + 1.12, BACK + 4.85, 31);
  m.use(M.lamp).box(f, L / 2 - 1.7, y0, BACK + 4.8, L / 2 + 1.7, y0 + 0.06, BACK + 4.82, 1);
  // Mezzanine edge along the glazing, curving inward toward the ends.
  const edge: Vec2[] = Array.from({ length: 21 }, (_, i) => { const t = i / 20; return xz(f, 0.3 + t * (L - 0.6), SET - 1.4 - 1.6 * Math.pow(Math.abs(t - 0.5) * 2, 2)); });
  const root: Vec2[] = edge.map((_, i) => xz(f, 0.3 + (i / 20) * (L - 0.6), SET));
  smoothWall(m.use(M.soffit), edge, y0 + 3.5, y0 + 4.3, -1);
  for (let i = 0; i < 20; i++) {
    const q = (y: number): [number, number, number][] => [edge[i], edge[i + 1], root[i + 1], root[i]].map((p) => [p[0], y, p[1]]);
    face(m.use(M.soffit), q(y0 + 3.5), [0, -1, 0]); face(m.use(M.marbleFloor), q(y0 + 4.3), [0, 1, 0]);
  }
  railing(k, edge, y0 + 4.3);
  // Lounge seating.
  for (const s of [6, 34]) {
    m.use({ mat: 'fabric', tint: '#34373d' }).box(f, s - 2.6, y0, SET - 3.8, s + 2.6, y0 + 0.02, SET - 1.6, 16);
    for (const o of [-1.8, -0.4, 1.0]) {
      m.use({ mat: 'fabric', tint: '#7a5a40' });
      m.box(f, s + o, y0 + 0.36, SET - 3.2, s + o + 0.8, y0 + 0.48, SET - 2.45, 63);
      face(m, [P(s + o, y0 + 0.48, SET - 3.15), P(s + o + 0.8, y0 + 0.48, SET - 3.15), P(s + o + 0.8, y0 + 1.05, SET - 3.35), P(s + o, y0 + 1.05, SET - 3.35)], [f.n[0], 0, f.n[1]]);
      face(m, [P(s + o, y0 + 0.48, SET - 3.2), P(s + o + 0.8, y0 + 0.48, SET - 3.2), P(s + o + 0.8, y0 + 1.05, SET - 3.4), P(s + o, y0 + 1.05, SET - 3.4)], [-f.n[0], 0, -f.n[1]]);
      m.use(M.steel);
      for (const e of [o + 0.05, o + 0.75]) { beam(m, P(s + e, y0, SET - 2.5), P(s + e, y0 + 0.4, SET - 3.15), 0.04); beam(m, P(s + e, y0, SET - 3.2), P(s + e, y0 + 0.4, SET - 2.55), 0.04); }
    }
    const c = xz(f, s, SET - 2.05); m.use(M.dark).cyl(c[0], c[1], 0.4, y0 + 0.38, y0 + 0.42, 12); m.cyl(c[0], c[1], 0.05, y0, y0 + 0.38, 6, 0.05, false);
  }
  for (const s of [10.5, 29.5]) { const c = xz(f, s, SET - 5); m.use(M.dark).cyl(c[0], c[1], 0.8, y0, y0 + 0.6, 14); tree(k, c[0], y0 + 0.6, c[1], 5.5); }
  for (const s of [7, 20, 33]) m.light({ pos: P(s, y0 + 8, SET - 3.5), color: '#ffe6c8', intensity: 0.9, range: 16 });
  for (const s of [12, 28]) m.light({ pos: P(s, y0 + 3, SET - 4), color: '#ffdcb0', intensity: 0.6, range: 10 });
  for (const s of [10, 20, 30]) m.light({ pos: P(s, y0 + 3.2, SET + 1.5), color: '#ffdcb0', intensity: 1.2, range: 14, live: s !== 20 });
}

/** Garden storey above the podium on the three enclosed faces. */
function garden(k: K, f: HeroFrame, kind: 'sw' | 'ne' | 'se') {
  const m = k.m, y0 = k.g + H.podium, y1 = k.g + H.shaft, L = f.len;
  if (kind === 'sw') {
    // The curved pavilion belongs to the podium; the tower keeps a backing wall and corner pier.
    m.use(M.alu).box(f, 0, y0, -0.6, 1.8, y1, 0, 29);
    m.pane(f, 1.8, y0, L, y1, -0.05, { room: 'office-open', tint: GLASS, lit: 0.7, kelvin: 2900, reflect: 0.8, cell: [5, 6], litShare: 0.9, seed: 41, bars: [3, 2], frameColor: '#a0a4a8' });
    if (!k.lod) { m.use(M.alu); for (let s = 1.8; s < L; s += L / 24) m.box(f, s, y0, -0.05, s + 0.08, y1, 0.1, FIN); }
    return;
  }
  const d = k.lod === 2 ? 0 : -1.5;
  if (k.lod < 2) m.use(M.aluGrey).reveal(f, 0, y0, L, y1, d, 0);
  if (kind === 'ne') {
    m.pane(f, 0, y0, L, y1 - 1.5, d, { room: 'office-open', tint: GLASS, lit: 0.6, kelvin: 3000, reflect: 0.7, cell: [5, 4.5], litShare: 0.7, seed: 42, bars: [3, 1] });
    louvres(k, f, 0, L, y1 - 1.5, y1, -0.1, 0.25);
  } else {
    louvres(k, f, 0, L * 0.5, y0, y1, d + 0.2, 0.4);
    m.pane(f, L * 0.5, y0, L, y1, d, { room: 'office-open', tint: GLASS, lit: 0.4, kelvin: 4000, reflect: 0.6, cell: [5, 6], litShare: 0.5, seed: 43, bars: [3, 2] });
  }
  if (k.lod < 2) {
    m.use(M.alu);
    for (let i = 0; i <= 3; i++) { const s = Math.min(L - 1, i * (L / 3)); m.box(f, s, y0, d, s + 1, y1, 0, FIN); }
    if (!k.lod) for (let s = 2.5; s < L; s += 2.5) m.box(f, s, y0, d, s + 0.08, y1 - (kind === 'ne' ? 1.5 : 0), d + 0.2, FIN);
  }
}

export function lobby(k: K, s: { ne: HeroFrame; nw: HeroFrame; sw: HeroFrame; se: HeroFrame }) {
  entrance(k, s.nw);
  garden(k, s.sw, 'sw'); garden(k, s.ne, 'ne'); garden(k, s.se, 'se');
}
