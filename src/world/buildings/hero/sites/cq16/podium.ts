// Podium on Collyer Quay: entrance, galleria void, and the blocks either side.
import type { HeroFrame, HeroWindow } from '../../api';
import { Rng } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import { bay, column, girder } from './facade';
import { escalator, planter, shell, shop, tableSet } from './interior';
import { ALL, BAY, CANOPY, FIN, FRONT, LEDGE, LOW, P, REAR, S, T0, U0, U1, U2, U3, V0, V1, W, W3, bevel, bx, cap, fl, grid, lf, light, louvreAt, place, pn, post, rc, rv, strut, toLocal, y } from './kit';
import type { C } from './kit';

/** Source outline of the podium, in local coordinates. */
export const OUTLINE: Vec2[] = ([[-43.2, -96.1], [-23.8, -155.8], [-80.8, -166.9], [-83.5, -149.6], [-142.5, -159.6], [-146.5, -117], [-79.9, -105.1], [-78.9, -108.4], [-58.6, -101.8]] as Vec2[]).map(toLocal);
export const northU = (v: number) => FRONT + ((OUTLINE[2][0] - FRONT) * v) / OUTLINE[2][1];
export const MID = 40; // where the rear podium begins
const GF = 5.0, GBACK = 22; // ground soffit, back of the galleria

const lit = (seed: number, o: Partial<HeroWindow> = {}): HeroWindow => ({ room: 'lobby', tint: '#5d7184', lit: 0.55, kelvin: 3600, reflect: 0.45, depth: 8, seed, ...o });

/** Round podium column with a granite base and blue collars. */
export function pillar(c: C, u: number, v: number, h1: number, collars: number[] = [], h0 = 0) {
  const m = c.m, p = W(u, v), seg = [16, 8, 6][c.lod], r = c.lod ? 0.45 : 0.52;
  m.use(S.white); post(m, p, r, h0 ? h0 : c.lod ? 0 : 1.0, h1, seg);
  if (c.lod === 2) return;
  if (!h0) { m.use(S.base); post(m, p, r + 0.06, 0, 1.0, seg, true); }
  m.use(S.blue);
  for (const h of collars) post(m, p, r + 0.03, h, h + 1.0, seg);
  if (!c.lod) { m.use(S.joint); for (let h = h0 + 2.6; h < h1 - 0.5; h += 2.4) post(m, p, r + 0.006, h, h + 0.05, seg); }
}

function balustrade(c: C, f: HeroFrame, s0: number, s1: number, h: number, d = -0.1) {
  if (c.lod === 2) return;
  const m = c.m;
  m.use(S.steel); bx(m, f, s0, h + 1.08, d - 0.04, s1, h + 1.14, d + 0.04, c.lod ? 1 : 51);
  if (c.lod) return;
  m.use(S.rail); bx(m, f, s0, h, d - 0.01, s1, h + 1.08, d + 0.01, 3);
  m.use(S.steel);
  for (let s = s0; s <= s1 + 0.01; s += (s1 - s0) / Math.max(1, Math.round((s1 - s0) / 1.8))) bx(m, f, s - 0.03, h, d - 0.03, s + 0.03, h + 1.1, d + 0.03, 15);
}

/** Gridded glazing band between the canopy and the 10 m beam. */
function gridBand(c: C, f: HeroFrame, s0: number, s1: number, seed: number, room: HeroWindow['room'] = 'office-open') {
  const m = c.m, h0 = CANOPY + 0.5, h1 = LOW - 0.2, d = c.lod ? -0.45 : -0.35;
  const n = Math.max(1, Math.round((s1 - s0) / 5));
  for (let i = 0; i < n; i++) pn(m, f, s0 + ((s1 - s0) * i) / n, h0, s0 + ((s1 - s0) * (i + 1)) / n, h1, d, lit(seed + i, { room, lit: (seed + i) % 3 ? 0.5 : 0, kelvin: 3800 + ((i * 700) % 1200), ...(c.lod ? { bars: [6, 4] as [number, number], frameColor: '#c9cfd4' } : {}) }));
  if (!c.lod) { m.use(S.soffit); rv(m, f, s0, h0, s1, h1, d, 0); }
  grid(c, f, s0, h0, s1, h1, d, 0.95, 0.1, 0.25);
}

function downlights(c: C, u0: number, u1: number, v0: number, v1: number, h: number, step = 2.5) {
  if (c.lod) return;
  c.m.use(S.lamp);
  for (let u = u0; u <= u1; u += step) for (let v = v0; v <= v1; v += step) cap(c.m, [[u, v], [u + 0.25, v], [u + 0.25, v + 0.25], [u, v + 0.25]], h - 0.02, true);
}

// ---------- entrance ----------
function entrance(c: C) {
  const m = c.m, f = lf(U0, V0, U1, V0), L = 2 * BAY;
  // Canopy projecting toward the street.
  const cf = lf(U0 - 1.5, V0, U1 + 0.6, V0), out = 4.6;
  m.use(S.blueDark); bx(m, cf, 0, CANOPY, 0, cf.len, CANOPY + 0.35, out, c.lod === 2 ? 49 : 29);
  m.use(S.soffit); bx(m, cf, 0, CANOPY, 0, cf.len, CANOPY + 0.35, out, 32);
  if (!c.lod) {
    m.use(S.white);
    for (let s = 1.5; s < cf.len; s += 5.05) bx(m, cf, s - 0.25, CANOPY - 0.45, 0, s + 0.25, CANOPY, out - 0.7, 44);
    m.use(S.joint);
    for (let d = 1.2; d < out; d += 1.2) bx(m, cf, 0, CANOPY - 0.02, d, cf.len, CANOPY, d + 0.06, 32);
    m.use(S.lamp);
    for (let s = 0.8; s < cf.len; s += 2.5) for (const d of [1.5, 3.4]) bx(m, cf, s, CANOPY - 0.03, d, s + 0.3, CANOPY, d + 0.3, 32);
    light(m, W3(U0 + 5, CANOPY - 0.8, V0 - 2), '#ffe6c8', 0.9, 14, true);
    light(m, W3(U0 + 15, CANOPY - 0.8, V0 - 2), '#ffe6c8', 0.9, 14, true);
  }
  // Lettering on a dark fascia hung under the canopy edge.
  const sh = CANOPY - 0.7, sd = out - 0.3;
  m.use(S.dark); bx(m, cf, 13.2, sh - 0.08, sd - 0.15, 21.8, CANOPY, sd, c.lod ? 1 : ALL);
  m.sign(cf, 13.5, y(sh + 0.04), 21.5, y(sh + 0.6), sd + 0.03, { text: 'COLLYER QUAY CENTRE', color: '#f4f6f8', glow: 1.3, font: 'sans', weight: 700 });

  // Clerestory over the canopy.
  const h0 = CANOPY + 0.35, h1 = LOW - 0.2;
  if (c.lod) pn(m, f, 0, h0, L, h1, -0.8, lit(301, { cell: [BAY, h1 - h0], litShare: 1 }));
  else {
    // Deep, dim hall: a dark slatted ceiling over a glazed inner wall.
    const dim = { mat: 'paint' as const, tint: '#4a4c50', indoor: 0.5, wear: 0 };
    shell(m, f, 0, L, h0, h1, -5.2, -0.2, S.inFloor, dim, dim);
    m.use(S.clear); rc(m, f, 0, h0, L, h1, -0.2);
    m.use(S.steel);
    for (let s = L / 12; s < L - 0.1; s += L / 12) bx(m, f, s - 0.025, h0, -0.45, s + 0.025, h1, -0.2, FIN);
    for (let i = 0; i < 4; i++) pn(m, f, i * L / 4 + 0.3, h0 + 0.3, (i + 1) * L / 4 - 0.3, h1 - 0.5, -5.15, lit(310 + i, { room: i % 2 ? 'cafe' : 'lobby', lit: 0.35, kelvin: 3000 + i * 400, reflect: 0.1 }));
    m.use(S.inDark); for (const d of [-1.2, -2.8, -4.4]) bx(m, f, 0, h1 - 0.3, d, L, h1, d + 0.3, 35);
    m.use(S.lampIn); for (let s = 1.3; s < L; s += 2.4) for (const d of [-1.9, -3.5]) bx(m, f, s, h1 - 0.03, d, s + 0.25, h1, d + 0.25, 32);
    m.use(S.rail); rc(m, f, 0.5, h0, L - 0.5, h0 + 1.1, -1.2);
    m.use(S.inSteel); bx(m, f, 0.5, h0 + 1.1, -1.23, L - 0.5, h0 + 1.16, -1.17, LEDGE);
    for (const s of [3, 7.5, 13, 17]) place(m, tableSet(m, true), f, s, h0, -3.2);
    for (const s of [5.2, 10.1, 15]) place(m, planter(m), f, s, h0, -2.2, { scale: [1.3, 1.3, 1.3] });
    light(m, P(f, 5, h1 - 0.8, -3), '#ffe2c0', 0.7, 10); light(m, P(f, 15, h1 - 0.8, -3), '#ffe2c0', 0.7, 10);
  }
  girder(c, f, 0, L, h1, LOW + 0.8, -1.0, 0.2, true);
  pillar(c, U0, V0 + 0.2, T0 - 1.0, [h1, fl(-2) - 0.9, fl(-1) - 0.9]);
  pillar(c, U0 + BAY, V0 + 0.2, LOW + 0.7, [h1]);
  pillar(c, U1, V0 + 0.2, fl(-2), [h1]);

  // Forecourt and the mouth of Change Alley.
  const back = 17.5, ceil = GF;
  m.use(S.soffit); cap(m, [[U0 + 5.4, V0], [U1, V0], [U1, back], [U0 + 5.4, back]], ceil, true);
  cap(m, [[U0, V0], [U0 + 5.4, V0], [U0 + 5.4, 9], [U0, 9]], ceil, true);
  // Well above the escalators.
  cap(m, [[U0, 9], [U0 + 5.4, 9], [U0 + 5.4, back], [U0, back]], 9.5, true);
  m.use(S.white2);
  for (const [p, q] of [[[U0, back], [U0, 9]], [[U0, 9], [U0 + 5.4, 9]], [[U0 + 5.4, 9], [U0 + 5.4, back]], [[U0 + 5.4, back], [U0, back]]]) { const w = lf(p[0], p[1], q[0], q[1]); rc(m, w, 0, ceil, w.len, 9.5); }
  m.use(S.white2); rc(m, f, 0, ceil, L, h0, 0);
  downlights(c, U0 + 6.5, U1 - 1, V0 + 1.5, back - 1, ceil);
  paving(c, U0, U1, -1.5, back);
  const bf = lf(U0, back, U1, back);
  shop(c, bf, { s0: 5.6, s1: 10.0, h: ceil, d: 0, depth: 7, fit: 'cafe', name: 'Jewel', color: '#4a3526', seed: 11 });
  alley(c, bf, 10.4, 16.4, ceil);
  shop(c, bf, { s0: 16.8, s1: L, h: ceil, d: 0, depth: 6, fit: 'retail', name: '7-Eleven', color: '#1f7a4a', seed: 12 });
  m.use(S.stone); rc(m, bf, 10.0, 0, 10.4, ceil); rc(m, bf, 16.4, 0, 16.8, ceil); rc(m, bf, 0, 0, 5.6, ceil);
  // Side walls of the forecourt.
  const lw = lf(U0, back, U0, V0), rw = lf(U1, V0, U1, back);
  m.use(S.white2); rc(m, lw, 0, 0, back - 9.6, ceil);
  m.use(S.stone); rc(m, rw, 0, 0, rw.len, ceil);
  for (let i = 0; i < 3; i++) {
    const a = 3.6 + i * 3.4;
    pn(m, rw, a, 0.6, a + 2.8, 3.6, 0.02, lit(20 + i, { room: 'shop', lit: 0.6, kelvin: 3400 + i * 500, reflect: 0.2 }));
    if (!c.lod) { m.use(S.dark); for (const [p, q, r, t] of [[a - 0.1, 0.5, a, 3.7], [a + 2.8, 0.5, a + 2.9, 3.7], [a, 0.5, a + 2.8, 0.6], [a, 3.6, a + 2.8, 3.7]]) bx(m, rw, p, q, 0, r, t, 0.15); }
  }
  // Escalator pair rising along the south side.
  if (c.lod < 2) {
    const ef = lf(U0 + 1.5, V0 + 0.5, U0 + 6, V0 + 0.5);
    escalator(c, ef, 0.9, -0.2, 5.6); escalator(c, ef, 2.7, -0.2, 5.6);
  }
  if (!c.lod) {
    for (let u = U0 + 1; u < U1; u += 1.8) { m.use(S.steel); post(m, W(u, -0.6), 0.1, 0, 0.9, 8, true); }
    // Directory totem.
    m.use(S.dark); bevel(m, f, 9.0, 0, -1.6, 9.9, 2.6, -1.3, 0.03, true);
    m.use({ mat: 'emissive', tint: '#5a4a8a', glow: 0.9, glowColor: '#a890ff' }); rc(m, f, 9.1, 0.8, 9.8, 2.5, -1.29);
    place(m, planter(m), f, 0.8, 0.1, -0.4, { scale: [1.4, 1.6, 1.4] });
    light(m, W3(U0 + 10, ceil - 0.6, 10), '#fff0dc', 0.9, 14);
  }
}

function paving(c: C, u0: number, u1: number, v0: number, v1: number) {
  const m = c.m, h = 0.1;
  if (c.lod) { m.use(S.paveA); cap(m, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], h); return; }
  const n = Math.round((u1 - u0) / 1.7), k = Math.round((v1 - v0) / 1.7), a = (u1 - u0) / n, b = (v1 - v0) / k;
  const tri = (p: Vec2, q: Vec2, r: Vec2) => m.poly([W3(p[0], h, p[1]), W3(q[0], h, q[1]), W3(r[0], h, r[1])]);
  for (const pass of [0, 1]) {
    m.use(pass ? S.paveB : S.paveA);
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
      const A: Vec2 = [u0 + i * a, v0 + j * b], B: Vec2 = [A[0] + a, A[1]], Cc: Vec2 = [A[0] + a, A[1] + b], D: Vec2 = [A[0], A[1] + b];
      const flip = (i + j) % 2 === 0;
      if (flip) { if (pass) tri(A, B, Cc); else tri(A, Cc, D); } else if (pass) tri(A, B, D); else tri(B, Cc, D);
    }
  }
  m.use(S.stone); rc(m, lf(u0, v0, u1, v0), 0, -0.3, u1 - u0, h);
}

/** Covered shopping passage running inland. */
export function alley(c: C, f: HeroFrame, s0: number, s1: number, h: number, len = 14) {
  const m = c.m;
  if (c.lod) { pn(m, f, s0, 0.1, s1, h, -1, lit(77, { room: 'shop', lit: 0.8, kelvin: 4200, reflect: 0.1 })); return; }
  shell(m, f, s0, s1, 0.1, h, -len, 0, S.inFloor, S.inWall);
  pn(m, f, s0, 0.1, s1, h - 0.6, -len + 0.02, lit(78, { room: 'shop', lit: 0.8, kelvin: 4200, reflect: 0 }));
  for (let i = 0; i < 3; i++) {
    const a = -1 - i * 4.3, b = a - 3.8, w = lit(80 + i, { room: i % 2 ? 'cafe' : 'shop', lit: 0.75, kelvin: 3200 + i * 600, reflect: 0.1 });
    m.window(P(f, s0 + 0.02, 0.1, a), P(f, s0 + 0.02, 0.1, b), P(f, s0 + 0.02, 3.2, b), P(f, s0 + 0.02, 3.2, a), w);
    m.window(P(f, s1 - 0.02, 0.1, b), P(f, s1 - 0.02, 0.1, a), P(f, s1 - 0.02, 3.2, a), P(f, s1 - 0.02, 3.2, b), { ...w, seed: 90 + i });
  }
  m.use(S.lampCool);
  for (let d = -1; d > -len; d -= 2) bx(m, f, s0 + 1.5, h - 0.03, d, s1 - 1.5, h, d + 0.3, 32);
  m.use(S.dark); bx(m, f, s0, h - 0.8, -0.2, s1, h, 0.05, 33);
  m.sign(f, s0 + 1, y(h - 0.68), s1 - 1, y(h - 0.12), 0.08, { text: 'Change Alley', color: '#ffffff', glow: 1.2, font: 'sans', weight: 600 });
  light(m, P(f, (s0 + s1) / 2, h - 0.8, -5), '#f4f4ff', 1.3, 12);
}

// ---------- galleria void ----------
function galleria(c: C) {
  const m = c.m, h0 = LOW + 0.8, h1 = T0 - 1.0, mid = fl(-2), floor = LOW + 0.5;
  const outline: Vec2[] = [[U0, V0 + 0.8], [U1, V0 + 0.8], [U1, GBACK], [U0, GBACK]];
  m.use(S.roof); cap(m, outline, floor);
  m.use(S.soffit); cap(m, outline, h1, true);
  if (!c.lod) {
    m.use(S.joint);
    for (let u = U0 + 2.5; u < U1; u += 2.5) cap(m, [[u, V0 + 0.8], [u + 0.08, V0 + 0.8], [u + 0.08, GBACK], [u, GBACK]], h1 - 0.01, true);
    for (let v = V0 + 3; v < GBACK; v += 2.5) cap(m, [[U0, v], [U1, v], [U1, v + 0.08], [U0, v + 0.08]], h1 - 0.01, true);
  }
  const pane = (seed: number, on: boolean): HeroWindow => lit(seed, { room: 'office-open', tint: '#56697c', lit: on ? 0.5 : 0, kelvin: 3200 + (seed % 4) * 400, reflect: 0.45, ...(c.lod ? { bars: [7, 4] as [number, number], frameColor: '#c9cfd4' } : {}) });
  const wall = (f: HeroFrame, top: number, seed: number) => {
    const n = Math.max(1, Math.round(f.len / 5)), rows = Math.max(1, Math.round((top - h0) / 3.6)), rh = (top - h0) / rows;
    for (let j = 0; j < rows; j++) {
      const a0 = h0 + j * rh;
      for (let i = 0; i < n; i++) pn(m, f, (f.len * i) / n, a0, (f.len * (i + 1)) / n, a0 + rh, c.lod ? -0.3 : 0, pane(seed + i + j * 5, (i + j * 2 + seed) % 3 === 0));
      if (j && c.lod < 2) { m.use(S.blue); bx(m, f, 0, a0 - 0.22, 0, f.len, a0 + 0.22, 0.24, c.lod ? 1 : LEDGE); }
    }
    grid(c, f, 0, h0, f.len, top, 0, 0.72, 0.08, 0.16);
    m.use(S.white2); rc(m, f, 0, floor, f.len, h0, c.lod ? -0.3 : 0);
  };
  // Both walls converge on a column at the back of the void.
  const apex: Vec2 = [U0 + 8.5, GBACK - 5];
  const south = lf(apex[0], apex[1], U0 + 0.3, V0 + 0.6), north = lf(U1 - 0.2, V0 + 0.6, apex[0], apex[1]);
  wall(south, h1, 400);
  m.use(S.blue); bx(m, south, 0, h1 - 0.5, 0, south.len, h1, 0.3, c.lod ? 1 : 33);
  // A raking band crosses the north wall.
  wall(north, h1, 441);
  m.use(S.blue); strut(m, P(north, 0, mid + 1.5, 0.2), P(north, north.len, h1 - 0.4, 0.2), 0.3, 0.6);
  // Cross beam level with the podium roof, and the beam running back to the apex.
  const f = lf(U0, V0, U1, V0);
  girder(c, f, 0, 2 * BAY, mid - 0.9, mid + 0.1, -0.9, 0.2);
  pillar(c, apex[0], apex[1] - 0.2, h1, [mid - 0.9], floor);
  if (c.lod < 2) {
    m.use(S.white); strut(m, W3(U0 + BAY + 1, mid - 1.3, V0 + 0.6), W3(apex[0], mid - 1.3, apex[1]), 0.9, 0.8);
    m.use(S.span);
    for (let k = 0; k < 3; k++) { const u = U0 + 5 + k * 4; bx(m, lf(u, V0 + 2.5, u + 2.6, V0 + 2.5), 0, floor, -3.5, 2.6, floor + 0.5, 0, 31); }
  }
  if (!c.lod) { light(m, W3(U0 + 10, mid + 1.5, 8), '#ffe8cc', 0.35, 14); light(m, W3(U0 + 9, h0 + 1.5, 9), '#ffe8cc', 0.4, 12); }
}

// ---------- north block ----------
function northBlock(c: C) {
  const m = c.m, v = 0.8, end = U3 - 0.1, f = lf(U1, v, end, v), L = f.len, half = L / 2;
  // The last column stays just inside the party wall.
  for (let i = 0; i < 3; i++) pillar(c, U1 + i * half - (i === 2 ? 0.2 : 0), v + 0.2, CANOPY + 0.5);
  m.use(S.blue); bx(m, f, -0.3, CANOPY, -1, L + 0.3, CANOPY + 0.5, 1.6, c.lod ? 49 : ALL);
  if (!c.lod) { m.use(S.white); for (let s = 0; s < L; s += 2.9) rc(m, f, s + 1.45, CANOPY + 0.08, Math.min(L, s + 2.9), CANOPY + 0.42, 1.61); }
  for (let i = 0; i < 2; i++) {
    gridBand(c, f, i * half + 0.5, (i + 1) * half - 0.5, 500 + i * 4, i ? 'office-open' : 'cafe');
    bay(c, f, i * half, half, fl(-3), 100, 20 + i, 'glass');
  }
  const R = fl(-2);
  for (let i = 0; i < 3; i++) { column(c, f, i * half, fl(-3), { full: true }); pillar(c, U1 + i * half, v + 0.2, fl(-3), [LOW - 0.4], CANOPY + 0.5); }
  girder(c, f, 0, L, LOW - 0.2, fl(-3), -0.7, 0.14);
  balustrade(c, f, 0.5, L - 0.5, R, 0);
  // South return facing the entrance.
  const sf = lf(U1, v, U1, V0);
  gridBand(c, sf, 0.3, sf.len, 510);
  bay(c, sf, 0, sf.len, fl(-3), 100, 23, 'glass');
  girder(c, sf, 0, sf.len, LOW - 0.2, fl(-3));
  // Roof and the walls closing the block.
  const vb = V1, pts: Vec2[] = [[U1, v], [end, v], [northU(vb) - 0.1, vb], [U1, vb]];
  m.use(S.roof); cap(m, pts, R - 0.3);
  m.use(S.white); bx(m, f, 0, R - 0.3, -0.3, L, R, 0.1, 18);
  const nf = lf(end, v, northU(vb) - 0.1, vb);
  m.use(S.concrete); rc(m, nf, 0, 0, nf.len, R - 0.3);
  const wf = lf(U2, vb, northU(vb) - 0.1, vb);
  m.use(S.white2); rc(m, wf, 0, R - 0.3, wf.len, REAR);
  if (!c.lod) { m.use(S.plant); for (const vv of [8, 16]) bevel(m, lf(U2 + 2, vv, U2 + 5, vv), 0, R - 0.3, -4, 3, R + 1.2, 0, 0.06, true); }

  // Ground floor: Taki set back behind a second row of columns.
  const gv = 6.5, g = lf(U1, gv, northU(gv) - 0.2, gv);
  m.use(S.soffit); cap(m, [[U1, v], [end, v], [northU(gv), gv], [U1, gv]], GF, true);
  m.use(S.pave); cap(m, [[U1, -0.5], [end, -0.5], [northU(gv), gv], [U1, gv]], 0.08);
  downlights(c, U1 + 1.5, end - 1, 2, 5.5, GF, 2.4);
  // Clerestory grid under the canopy.
  m.use(S.span2); rc(m, f, 0, GF - 0.6, L, CANOPY, -1.2);
  grid(c, f, 0, GF - 0.6, L, CANOPY + 0.4, -1.2, 0.5, 0.06, 0.1);
  for (const s of [2.5, half + 0.2]) pillar(c, U1 + s, gv - 1.2, GF);
  shop(c, g, { s0: 2.2, s1: 9.6, h: GF, d: 0, depth: 8, fit: 'dining', name: 'TAKI', color: '#1e1c1a', slats: true, live: true, seed: 21 });
  shop(c, g, { s0: 10.4, s1: g.len - 1.2, h: GF, d: 0, depth: 8, fit: 'dining', name: 'TAKI', color: '#1e1c1a', slats: true, seed: 22, door: 12.5 });
  m.use(S.stone); rc(m, g, 0, 0, 2.2, GF); rc(m, g, 9.6, 0, 10.4, GF); rc(m, g, g.len - 1.2, 0, g.len + 0.3, GF);
}

// ---------- south block ----------
function southBlock(c: C) {
  const m = c.m;
  const front: Vec2[] = [[0.2, 0.3], [8, 0.3], [12.5, 3.0], [U0, V0]];
  for (let i = 0; i < 3; i++) {
    const f = lf(...front[i], ...front[i + 1]);
    gridBand(c, f, 0.2, f.len - 0.2, 600 + i * 5, 'lobby');
    girder(c, f, 0, f.len, LOW - 0.2, LOW + 0.8, -0.8, 0.15, true);
    m.use(S.blue); bx(m, f, 0, CANOPY, -1, f.len, CANOPY + 0.5, i ? 1.4 : 0.3, c.lod ? 49 : ALL);
    m.use(S.white2); rc(m, f, 0, GF, f.len, CANOPY, -0.5);
    balustrade(c, f, 0, f.len, LOW + 0.8, -0.2);
    if (i) pillar(c, front[i][0], front[i][1] + 0.3, LOW + 0.7, [LOW - 0.2]);
  }
  const deck: Vec2[] = [...front, [U0, V1], [0.8, V1], [0.8, 16.4]];
  m.use(S.roof); cap(m, deck, LOW + 0.5);
  m.use(S.soffit); cap(m, deck, GF, true);
  // Landing for the OUE Link, whose deck sits between 10 and 15 m.
  const lf0 = lf(0.2, 0.3, 6, 0.3);
  m.use(S.white2); bx(m, lf0, 0, LOW + 0.5, -8, lf0.len, 15.2, 0, 31);
  pn(m, lf0, 0.6, 11.2, lf0.len - 0.6, 14.4, 0.03, lit(640, { lit: 0.6, kelvin: 4200 }));
  const side = lf(6, 0.3, 6, 8.3);
  pn(m, side, 1, 11.6, 7, 14.2, 0.03, lit(641, { lit: 0.5, kelvin: 4200, ...(c.lod ? { bars: [6, 3] as [number, number] } : {}) }));
  grid(c, side, 1, 11.6, 7, 14.2, 0.03, 0.9, 0.08, 0.15);
  m.use(S.blue); bx(m, lf0, -0.05, 14.9, -8.05, lf0.len + 0.05, 15.3, 0.05, 31);

  // Ground floor.
  const gv = 9.6, g = lf(1, gv, U0, gv);
  m.use(S.pave); cap(m, [[0.2, 0], [U0, 0], [U0, gv], [0.5, gv]], 0.08);
  downlights(c, 2, U0 - 1, 4.5, 9, GF, 2.6);
  shop(c, g, { s0: 0.5, s1: 8.5, h: GF, d: 0, depth: 7, fit: 'cafe', name: 'Wine Connection', color: '#5a1f2a', k: 2800, live: true, seed: 31 });
  shop(c, g, { s0: 13.5, s1: g.len - 0.3, h: GF, d: 0, depth: 7, fit: 'lobby', name: '16 Collyer Quay', color: '#3a4654', seed: 32 });
  m.use(S.white2); rc(m, g, -0.5, 0, 0.5, GF); rc(m, g, 8.5, 0, 13.5, GF); rc(m, g, g.len - 0.3, 0, g.len, GF);
  m.use(S.shutter); rc(m, g, 9.3, 0.1, 12.7, 3.4, 0.03);
  if (!c.lod) { m.use(S.blueDark); for (let h = 0.3; h < 3.4; h += 0.25) rc(m, g, 9.3, h, 12.7, h + 0.05, 0.04); }
  // Exposed south side.
  const s1f = lf(0.8, 16.4, 0.2, 0.3), s2f = lf(0.8, V1, 0.8, 16.4);
  for (const f of [s1f, s2f]) {
    m.use(S.concrete); rc(m, f, 0, 0, f.len, CANOPY);
    gridBand(c, f, 0, f.len, 650, 'office');
    girder(c, f, 0, f.len, LOW - 0.2, LOW + 0.8, -0.5, 0.1, true);
    m.use(S.white2); rc(m, f, 0, CANOPY, f.len, CANOPY + 0.5);
  }
  louvreAt(c, s2f, 2, 1.5, 7, 4, 0.16);
}

/** Infill between the tower and the rear podium. */
function infill(c: C) {
  const m = c.m;
  const pts: Vec2[] = [[0.8, V1], [northU(V1) - 0.1, V1], [northU(MID) - 0.1, MID], [OUTLINE[6][0] + ((OUTLINE[5][0] - OUTLINE[6][0]) * (MID - OUTLINE[6][1])) / (OUTLINE[5][1] - OUTLINE[6][1]), MID], OUTLINE[6], OUTLINE[7]];
  m.use(S.roof); cap(m, pts, REAR);
  const e = lf(0.8, V1, U1, V1);
  m.use(S.white2); rc(m, e, 0, LOW, e.len, REAR);
  for (let s = 1; s < 10; s += 4.5) louvreAt(c, e, s, 12, s + 3.5, 15, 0.16);
  const w = lf(OUTLINE[7][0], OUTLINE[7][1], 0.8, V1), w2 = lf(pts[3][0], MID, ...OUTLINE[6]), w3 = lf(...OUTLINE[6], ...OUTLINE[7]);
  m.use(S.concrete); for (const f of [w, w2, w3]) rc(m, f, 0, 0, f.len, REAR);
  louvreAt(c, w, 2, 8, w.len - 2, 13, 0.16);
  // Close under the tower.
  m.use(S.concrete);
  const under = lf(U0, V1, U0, GBACK); rc(m, under, 0, LOW, under.len, T0);
  const backf = lf(U1, V1, U0, V1); rc(m, backf, 0, REAR, backf.len, T0);
  for (let s = 1; s < backf.len - 4; s += 5) louvreAt(c, backf, s, REAR + 1.5, s + 4, T0 - 1.5, 0.16);
  const nf = lf(northU(V1) - 0.1, V1, northU(MID) - 0.1, MID); rc(m, nf, 0, 0, nf.len, REAR);
  if (c.lod < 2) {
    const r = new Rng(8);
    for (let i = 0; i < 6; i++) { const u = 4 + i * 8.5 + r.range(0, 2), v = 29 + r.range(0, 4); m.use(S.plant); bx(m, lf(u, v, u + 4, v), 0, REAR, -4, 4, REAR + r.range(1.2, 2.4), 0, 31); }
  }
}

export function podium(c: C) { entrance(c); galleria(c); northBlock(c); southBlock(c); infill(c); }
