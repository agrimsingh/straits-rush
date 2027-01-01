// Massing and facades of People's Park Centre: podium, banded office block and residential slab.
import type { Hex, Vec2 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import { ART } from './art';
import type { Kit } from './kit';

// u runs north-west from the east corner of the residential slab; v points north-east toward Havelock Square.
const O: Vec2 = [-997.5, -263.4], L = Math.hypot(-50.5, -43.6), U: Vec2 = [-50.5 / L, -43.6 / L];
const P = (u: number, v: number): Vec2 => [O[0] + U[0] * u - U[1] * v, O[1] + U[1] * u + U[0] * v];
const fr = (u0: number, v0: number, u1: number, v1: number) => frameOn(P(u0, v0), P(u1, v1));
const G = fr(0, 0, 66, 0);
/** Faces of a rectangle: north-east, north-west, south-west, south-east. */
const faces = (u0: number, v0: number, u1: number, v1: number): HeroFrame[] => [fr(u0, v1, u1, v1), fr(u1, v1, u1, v0), fr(u1, v0, u0, v0), fr(u0, v0, u0, v1)];
const ring = (u0: number, v0: number, u1: number, v1: number): Vec2[] => [P(u0, v1), P(u1, v1), P(u1, v0), P(u0, v0)];

function hash(a: number, b = 0, c = 0) {
  let h = Math.imul(Math.round(a * 10) | 0, 374761393) ^ Math.imul(Math.round(b * 10) | 0, 668265263) ^ Math.imul(Math.round(c * 10) | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const CREAM: Hex = '#d4c4ac', RED: Hex = '#9a2c26';
const conc = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'plaster', tint, sculpt: { tile: 'conc', far: true }, wear: 0.2, weather: 0.35, bounce: 0.35, ...o });
const flat = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, detail: 0.3, wear: 0.2, bounce: 0.3, ...o });
const tile = (name: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint: ART[name][1], sculpt: name, wear: 0.1, weather: 0.25, bounce: 0.35, ...o });
const glaze = (name: string, glowColor: Hex = '#ffdcae'): HeroSurface => tile(name, { glow: 0.7, glowColor, weather: 0, bounce: 0.25 });

const M = {
  cream: conc(CREAM), red: conc(RED), grey: conc('#c2c1be'),
  creamS: flat('#b9ad99'), redS: flat('#8a2a25'), greyS: flat('#aaa9a6'),
  soffit: flat('#8d867c', { bounce: 0.25 }), dark: flat('#34353a', { bounce: 0.15 }),
  roof: { mat: 'roof', tint: '#8a857c', wear: 0.5 } as HeroSurface,
  ac: flat('#c8c7c1'), acF: tile('ac'), zh: tile('zh'),
  c1: tile('cream'), c2: tile('cream2'), r1: tile('red'), r2: tile('red2'), g2: tile('grey'),
  home: [glaze('home'), glaze('home2')], office: glaze('office', '#e8eeff'), deck: glaze('deck', '#f0f0e8'), shops: glaze('shops'),
};

/** Strip of a tile that repeats along its length. */
function strip(k: Kit, s: HeroSurface, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, off = 0) {
  if (s1 - s0 < 0.01 || h1 - h0 < 0.01) return;
  k.use(s);
  const a = s0 + off, b = s1 + off;
  k.uvq(k.p(f, s0, h0, d), k.p(f, s1, h0, d), k.p(f, s1, h1, d), k.p(f, s0, h1, d), [[a, 0], [b, 0], [b, 1], [a, 1]]);
}

/** Projecting spandrel band between depths d0 and d1. */
function band(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d0: number, d1: number, red: boolean, ends = 12, off = 0, tall = false) {
  strip(k, red ? (tall ? M.r2 : M.r1) : (tall ? M.c2 : M.c1), f, s0, h0, s1, h1, d1, off);
  if (k.far || (!k.near && !tall)) return;
  k.use(red ? M.redS : M.creamS);
  k.box(f, s0, h0, d0, s1, h1, d1, 16 | 32 | (k.near ? ends : 0));
}

function ac(k: Kit, f: HeroFrame, s: number, h: number, d: number) {
  if (!k.near) return;
  k.use(M.ac); k.box(f, s - 0.45, h, d, s + 0.45, h + 0.68, d + 0.35, 28);
  k.use(M.acF); k.rect(f, s - 0.45, h, s + 0.45, h + 0.68, d + 0.35);
}

function solid(k: Kit, s: HeroSurface, u0: number, v0: number, u1: number, v1: number, h0: number, h1: number, sides = 31) {
  k.use(s); k.box(G, u0, h0, v0, u1, h1, v1, sides);
}

const DECK = 24;

function podium(k: Kit) {
  const u0 = 0, u1 = 66, v0 = -32.5, v1 = 90.4;
  const F = faces(u0, v0, u1, v1);
  const R = 5, A0 = 15.8, A1 = 19.0, A2 = 20.5, G0 = 10.8, G1 = 14.2;
  F.forEach((f, i) => {
    const n = f.len, off = i * 7;
    // Upper car-park decks in red.
    band(k, f, 0, n, A2, DECK, -1.2, 0, true, 0, off, true);
    strip(k, M.office, f, 0, A1, n, A2, k.far ? 0 : -1.2, off);
    band(k, f, 0, n, A0, A1, -1.2, 0, true, 0, off + 5, true);
    strip(k, M.deck, f, 0, G1, n, A0, k.far ? 0 : -3, off + 3);
    // Grey cladding band, stopping short of the east corner.
    const g0 = i === 0 ? 12 : 0, g1 = i === 3 ? n - 12 : n;
    strip(k, M.g2, f, g0, G0, g1, G1, k.far ? 0 : -0.5, off);
    if (!k.far) {
      k.use(M.soffit); k.floor(f, 0, -3, n, 0, A0, true); k.floor(f, 0, -R, n, -0.5, G0, true);
      if (g0 > 0) k.floor(f, 0, -3, g0, 0, G0, true);
      if (g1 < n) k.floor(f, g1, -3, n, 0, G0, true);
      k.use(M.greyS); k.floor(f, g0, -3, g1, -0.5, G1);
      if (g0 > 0) k.side(f, g0, -3, -0.5, G0, G1, -1);
      if (g1 < n) k.side(f, g1, -3, -0.5, G0, G1, 1);
    }
    if (g0 > 0) strip(k, M.c2, f, 0, G0, g0, G1, k.far ? 0 : -3, off);
    if (g1 < n) strip(k, M.c2, f, g1, G0, n, G1, k.far ? 0 : -3, off);
    // Recessed lower floors.
    const r = k.far ? 0 : -R;
    strip(k, M.shops, f, 0, -0.5, n, 4.2, r, off);
    strip(k, M.c2, f, 0, 4.2, n, 6.6, k.far ? 0 : r + 0.8, off);
    strip(k, M.office, f, 0, 6.6, n, G0, r, off + 4);
    if (!k.far) { k.use(M.soffit); k.floor(f, 0, r, n, r + 0.8, 4.2, true); k.use(M.creamS); k.floor(f, 0, r, n, r + 0.8, 6.6); }
    if (k.near) {
      k.use(M.creamS);
      for (let s = 2; s < n - 1; s += 9) k.box(f, s, -0.5, -3.6, s + 1.0, G0, -2.6, 13);
      for (let s = 3; s < n - 3; s += 1.1) if (hash(Math.floor(s / 3.3), i) < 0.3) ac(k, f, s, A1 + 0.05, -1.15);
    }
  });
  // Close the corners of the recessed layers.
  solid(k, M.dark, u0 + R + 0.2, v0 + R + 0.2, u1 - R - 0.2, v1 - R - 0.2, 0, DECK - 0.8, 15);
  k.use(M.roof); k.cap(ring(u0, v0, u1, v1), DECK - 0.6);
  if (!k.far) {
    k.use(M.redS);
    k.box(G, u0, DECK - 0.6, v1 - 0.4, u1, DECK, v1, 18);
    k.box(G, u0, DECK - 0.6, v0, u1, DECK, v0 + 0.4, 17);
    k.box(G, u0, DECK - 0.6, v0, u0 + 0.4, DECK, v1, 24);
    k.box(G, u1 - 0.4, DECK - 0.6, v0, u1, DECK, v1, 20);
  } else { k.use(M.roof); k.cap(ring(u0, v0, u1, v1), DECK); }
}

function office(k: Kit) {
  const u0 = 16.4, u1 = 53.2, v0 = 30.5, v1 = 73.7;
  const B0 = 34.5, ST = 4.4, SP = 2.9, N = 4, TOPB = B0 + N * ST, CROWN = TOPB + 4.6;
  const F = faces(u0, v0, u1, v1);
  // Core behind the glazing.
  solid(k, M.dark, u0 + 1.3, v0 + 1.3, u1 - 1.3, v1 - 1.3, B0, TOPB, 15);
  // Recessed lower storeys.
  const R = 2.6;
  faces(u0 + R, v0 + R, u1 - R, v1 - R).forEach((f, i) => {
    strip(k, M.c2, f, 0, DECK - 0.6, f.len, 27.4, 0, i * 5);
    strip(k, M.office, f, 0, 27.4, f.len, 28.9, 0, i * 9);
    strip(k, M.c2, f, 0, 28.9, f.len, 32.6, 0, i * 3);
    strip(k, M.office, f, 0, 32.6, f.len, B0, 0, i * 4);
    if (!k.far) { k.use(M.cream); k.box(f, f.len * 0.55, DECK - 0.6, 0, f.len * 0.55 + 4, B0, 1.2, 13); }
  });
  k.use(M.soffit); k.cap(ring(u0, v0, u1, v1), B0, true);
  F.forEach((f, i) => {
    for (let j = 0; j < N; j++) {
      const h = B0 + j * ST;
      band(k, f, 0, f.len, h, h + SP, -1.2, 0, false, 0, i * 11 + j * 6.3, true);
      strip(k, M.office, f, 0, h + SP, f.len, h + ST, k.far ? 0 : -1.2, i * 13 + j * 9.7);
      if (k.near) {
        k.use(M.creamS);
        for (let s = 6; s < f.len - 3; s += 7.2) k.box(f, s, h + SP, -1.2, s + 0.5, h + ST, -0.7, 13);
        for (let s = 4; s < f.len - 4; s += 1.15) if (hash(Math.floor(s / 3.45), i, j) < 0.22) ac(k, f, s, h + SP + 0.02, -1.15);
      }
    }
    band(k, f, 0, f.len, TOPB, CROWN, -1.2, 0, true, 0, i * 8, true);
  });
  k.use(M.roof); k.cap(ring(u0, v0, u1, v1), CROWN - 1.0);
  if (k.far) { k.cap(ring(u0, v0, u1, v1), CROWN); } else {
    k.use(M.redS);
    k.box(G, u0, CROWN - 1, v1 - 0.5, u1, CROWN, v1, 18); k.box(G, u0, CROWN - 1, v0, u1, CROWN, v0 + 0.5, 17);
    k.box(G, u0, CROWN - 1, v0, u0 + 0.5, CROWN, v1, 24); k.box(G, u1 - 0.5, CROWN - 1, v0, u1, CROWN, v1, 20);
  }

  // South-east face: red pier, cream stair tower with the gold name, and a short run of bands beyond it.
  const se = F[3]; // s = v - v0
  solid(k, M.red, u0 - 1.0, 46.5, u0 + 4, 51, DECK - 0.6, CROWN - 0.6);
  solid(k, M.cream, u0 - 2.4, 39.5, u0 + 5, 46.5, DECK - 0.6, CROWN + 0.7, 27);
  k.use(M.zh); k.rect(se, 39.5 - v0, DECK - 0.6, 46.5 - v0, CROWN + 0.7, 2.4);

  // North-west corner: red pier with a cantilevered red box, and the tall cream core on the north-west face.
  solid(k, M.red, u1 - 4, v1 - 3.5, u1 + 0.8, v1 + 0.8, DECK - 0.6, CROWN - 0.8);
  solid(k, M.red, u1 - 3, v1 - 1, u1 + 1.5, v1 + 4.5, B0 - 3.5, B0 + 2, 63);
  solid(k, M.red, u1 - 3, v1 + 0.5, u1 - 0.5, v1 + 2.5, DECK - 0.6, B0 - 3.5, 15);
  if (k.near) { k.use(M.dark); for (const s of [0.2, 1.4]) k.rect(F[0], s, B0 - 0.3, s + 0.6, B0 + 1.0, 4.55); }
  solid(k, M.cream, u1 - 2, 60, u1 + 2.5, 67.5, DECK - 0.6, CROWN + 6);
  if (!k.far) {
    k.use(M.dark);
    for (let h = B0 - 3; h < CROWN + 3; h += ST) k.rect(F[1], v1 - 64.4, h, v1 - 63.2, h + 1.6, 2.55);
  }
  // South-west pier.
  solid(k, M.red, u0 + 12, v0 - 0.8, u0 + 16, v0 + 3, DECK - 0.6, CROWN - 0.6);
  // Roof plant.
  solid(k, M.grey, 30, 45, 40, 56, CROWN - 1, CROWN + 2.5);
  solid(k, M.creamS, 24, 60, 29, 66, CROWN - 1, CROWN + 1.2);
}

const T0 = 27.6, TS = 3.1, TN = 22, TT = T0 + TN * TS; // 95.8

/** One stack of residential storeys on frame f. */
function stack(k: Kit, f: HeroFrame, s0: number, s1: number, seed: number, n = TN, reds = 3, ends = 12, deep = 0.9) {
  if (k.far) {
    k.pane(f, s0, T0, s1, T0 + (n - reds) * TS, 0, { room: 'home', tint: '#4a4a4c', lit: 0.6, litShare: 0.3, cell: [4, TS], frame: [0.04, 0.52], frameColor: '#d8ccb8', kelvin: 3200 });
    k.pane(f, s0, T0 + (n - reds) * TS, s1, T0 + n * TS, 0, { room: 'home', tint: '#4a4a4c', lit: 0.6, litShare: 0.3, cell: [4, TS], frame: [0.04, 0.52], frameColor: '#b0403a', kelvin: 3200 });
    return;
  }
  for (let j = 0; j < n; j++) {
    const h = T0 + j * TS, red = j >= n - reds, r = hash(seed, j);
    band(k, f, s0, s1, h, h + 1.6, -deep, 0, red, ends, r * 16);
    strip(k, M.home[r < 0.5 ? 0 : 1], f, s0, h + 1.6, s1, h + TS, k.near ? -deep : 0, hash(j, seed) * 32);
    if (k.near) for (let s = s0 + 1.2; s < s1 - 1; s += 3.4) {
      const q = hash(seed, j, s);
      if (q < 0.28) ac(k, f, s + q * 4, h + 1.62, -deep);
    }
  }
  band(k, f, s0, s1, T0 + n * TS, T0 + n * TS + 0.8, -deep, 0, true, ends);
}

/** Solid pier with a column of small windows. */
function pier(k: Kit, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, top: number, win = true) {
  k.use(M.cream); k.box(f, s0, T0, d0, s1, top, d1, 29);
  if (!win || !k.near) return;
  k.use(M.dark);
  const c = (s0 + s1) / 2;
  for (let j = 0; j < TN; j++) if (T0 + j * TS + 2.5 < top) k.rect(f, c - 0.5, T0 + j * TS + 1.3, c + 0.5, T0 + j * TS + 2.5, d1 + 0.04);
}

function tower(k: Kit) {
  // Inner body.
  solid(k, M.cream, 4, -29, 62, -4, T0, TT, 31);
  // Open storey under the slab.
  solid(k, M.dark, 8, -26, 58, -7, DECK - 0.6, T0, 15);
  k.use(M.soffit); k.cap(ring(1, -32, 65, -1), T0, true);
  if (!k.far) for (let u = 3; u < 64; u += 10) for (const v of [-30, -4]) solid(k, M.creamS, u, v, u + 1.2, v + 1.2, DECK - 0.6, T0, 15);
  solid(k, M.red, 14, -8, 40, -2, DECK - 0.6, 26.2);

  // North-east face, seen from the route.
  const ne = fr(0, -1, 66, -1);
  pier(k, ne, 1, 4.5, -4.9, 0, TT + 1.5);
  stack(k, ne, 4.5, 16, 1, TN, 3);
  pier(k, ne, 16, 19.5, -5, -0.6, TT + 1.5);
  const bays: [number, number][] = [[19.5, 34], [36.5, 51], [53, 63]];
  bays.forEach(([a, b], i) => {
    stack(k, ne, a + 1.5, b, 2 + i, TN - 1, 3);
    k.use(M.cream); k.box(ne, a + 1.5, T0, -4, a + 2.7, TT - TS + 0.8, 0.3, 29);
    k.box(ne, a + 1.5, TT - TS + 0.8, -4, a + 2.7, TT + 0.4, -1.5, 29);
    // Penthouse under a projecting roof.
    stack1(k, ne, a + 2.7, b - 1, TT - TS + 0.8);
    k.use(M.cream); k.box(ne, a + 1.5, TT + 0.4, -5, b - 0.5, TT + 1.1, -0.8, 61);
  });
  for (const a of [19.5, 34, 51]) {
    const w = a === 19.5 ? 1.5 : a === 34 ? 4 : 3.5;
    k.use(M.creamS); k.rect(ne, a, T0, a + w, TT, -2.9);
    if (k.near) { k.use(M.dark); for (let j = 0; j < TN; j++) k.rect(ne, a + w / 2 - 0.45, T0 + j * TS + 1.4, a + w / 2 + 0.45, T0 + j * TS + 2.6, -2.85); }
  }
  pier(k, ne, 63, 65.5, -5, -0.5, TT - 1, false);

  // South-west face.
  const sw = fr(66, -32, 0, -32);
  const sb: [number, number][] = [[1, 14], [19, 33], [36, 52], [52.5, 61]];
  sb.forEach(([a, b], i) => stack(k, sw, a, b, 10 + i, TN - 1, 3));
  pier(k, sw, 14, 19, -5, 0.8, TT + 3);
  pier(k, sw, 33, 36, -5, -1.5, TT, false);
  pier(k, sw, 61, 65, -4.6, 0.3, TT + 1.5);

  // South-east end: s runs from the south-west corner.
  const se = fr(1, -32, 1, -1);
  stack(k, se, 4.7, 13, 20, TN - 1, 3);
  pier(k, se, 13, 19, -4, 0.6, TT + 2.5);
  stack(k, se, 19, 26, 21, TN - 1, 3);
  // North-west end.
  const nw = fr(65.5, -1, 65.5, -32);
  stack(k, nw, 4.5, 13, 30, TN - 1, 3);
  pier(k, nw, 13, 19, -4, 0.6, TT + 2);
  stack(k, nw, 19, 27, 31, TN - 1, 3);

  // Red crown and roof.
  solid(k, M.red, 3.5, -28, 62.5, -5, TT, TT + 3.6);
  solid(k, M.red, 2.5, -14, 12, -5, TT, TT + 5);
  solid(k, M.cream, 46, -27, 52, -20, TT, TT + 5.5);
  k.use(M.roof); k.cap(ring(4, -27.5, 62, -5.5), TT + 3.65);
}

function stack1(k: Kit, f: HeroFrame, s0: number, s1: number, h: number) {
  strip(k, M.c1, f, s0, h, s1, h + 1.1, -1.6);
  strip(k, M.home[0], f, s0, h + 1.1, s1, h + 2.7, -2.0, s0);
}

export function build(k: Kit) { podium(k); office(k); tower(k); }
