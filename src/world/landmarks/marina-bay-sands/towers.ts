import { rng, type MeshBuilder, type Surface } from '../_kit/kit';
import { BASE_H, LINK_BASE, LINK_HALL } from './forecourt';
import { ablock, east, face, faceUV, north, patch, range, UP, DOWN } from './geo';
import { DECK, HALF, LINKS, LOBBY_PAV, P, P2d, rotAt, TOP, section, TOWERS, type P3, type Tower } from './layout';
import { buildLobbies } from './lobby';
import { M, N } from './mats';
import { buildSideGeo } from './sidegeo';

const BAY = (2 * HALF) / 11;
const KEEL = DECK - 11.5;

export function buildTowers(b: MeshBuilder) {
  for (const t of TOWERS) tower(b, t);
  for (let i = 0; i < 2; i++) link(b, TOWERS[i], TOWERS[i + 1], LINKS[i]);
  porteCochere(b);
  buildLobbies(b);
}

function heights(b: MeshBuilder) {
  return b.pick<number[]>(
    [-3, 0, 6, 12, 18, 24, 30, 37, 44, 51, 58, 66, 74, 82, 92, 104, 116, 130, 144, 158, TOP],
    [-3, 10, 20, 30, 40, 50, 60, 72, 86, 100, 118, 140, TOP],
    [-3, 25, 50, 80, 120, TOP]);
}

function tower(b: MeshBuilder, t: Tower) {
  const ys = heights(b);
  const sec = (y: number) => section(t, y);
  const pt = (u: number, j: number, y: number, off = 0, shift = 0) => P(t.s + shift + u, sec(y)[j] + off, y);
  const uo = (t.id - 1) * 183;
  const sh = t.shift;
  const nu = b.pick(8, 3, 1);

  const wys = b.lod < 2 ? [BASE_H, ...ys.filter((y) => y > BASE_H + 2)] : ys;
  b.shade({ ao: (_x, y) => Math.min(1, 0.65 + y / 60) }, () =>
    patch(b, b.lod === 2 ? M.westBare : b.lod ? M.westFar : M.west, range(-HALF, HALF, nu), wys, (u, y) => pt(u, 0, y), (u, y) => [u + HALF + uo, y], east(t.s, -1)));
  if (b.lod === 0) westFins(b, t);
  if (b.lod === 1) majorFins(b, t, ys);

  // End walls and the glazed split between the slabs.
  buildSideGeo(b, t);
  if (b.lod < 2) for (const j of [0, 2]) {
    // inner faces of the atrium
    const o = j === 2 ? sh : 0, jj = j === 0 ? 1 : 2, inner = [j === 0 ? 12 : LINK_BASE, ...ys.filter((y) => y > 14 && y < 130)];
    b.shade({ ao: (_x, y) => Math.max(0.45, 0.9 - y / 200) }, () =>
      patch(b, M.atriumIn, range(-HALF + (t.id === 1 ? 4 : 2.6), HALF - 2.6, 2), inner, (u, y) => pt(u, jj, y, 0, o), (u, y) => [u + 33 + uo, y], east(t.s, j === 0 ? 1 : -1)));
  }

  if (b.lod === 0) balconies(b, t, uo);
  else if (b.lod === 1) coarseBalconies(b, t, uo, ys);
  else patch(b, M.eastFar, range(-HALF, HALF, nu), ys, (u, y) => pt(u, 3, y, 0, sh), (u, y) => [u + HALF + uo, y], east(t.s));

  const c = sec(TOP);
  b.cap(M.concrete, [P2d(t.s - HALF, c[0]), P2d(t.s + HALF, c[0]), P2d(t.s + HALF + sh, c[3]), P2d(t.s - HALF + sh, c[3])], TOP);
  crown(b, t);
}

/** Depth of the west fins: 1.2 m at the foot and crown, 0.6 m at mid height. */
const finDepth = (y: number) => { const k = Math.abs((2 * (y - BASE_H)) / (TOP - BASE_H) - 1); return 0.6 + 0.6 * k * k; };
/** One vertical glass fin on each bay line. */
function westFin(b: MeshBuilder, s: number, ys: number[], ds: number[], w: number) {
  const I = ys.map((_, i) => i);
  for (const side of [-1, 1]) patch(b, M.finGlass, I, [0, 1], (i, k) => P(s + side * w, ds[i] - k * finDepth(ys[i]) + 0.05, ys[i]), (i, k) => [k, ys[i]], north(s, side));
  patch(b, M.finEdge, I, [-w, w], (i, k) => P(s + k, ds[i] - finDepth(ys[i]) + 0.05, ys[i]), (i, k) => [k, ys[i]], east(s, -1));
}
function fin(b: MeshBuilder, surf: Surface, s: number, ys: number[], ds: number[], dep: number, w: number) {
  const I = ys.map((_, i) => i);
  for (const side of [-1, 1]) patch(b, surf, I, [0, 1], (i, k) => P(s + side * w, ds[i] - k * dep + 0.05, ys[i]), (i, k) => [k, ys[i]], north(s, side));
  patch(b, M.finEdge, I, [-w, w], (i, k) => P(s + k, ds[i] - dep + 0.05, ys[i]), (i, k) => [k, ys[i]], east(s, -1));
}
function westFins(b: MeshBuilder, t: Tower) {
  const ys = [BASE_H, 15, 21, 28, 36, 45, 55, 74, 86, 100, 116, 134, 152, TOP - 0.5];
  const ds = ys.map((y) => section(t, y)[0]);
  for (let i = 1; i < 11; i++) {
    const s = t.s - HALF + i * BAY;
    westFin(b, s, ys, ds, 0.04);
    // mullion at the root of the fin on the lower floors
    fin(b, N.transom, s, ys.slice(0, 6), ds, 0.22, 0.08);
  }
  // Modelled slab edges up the whole face and transoms on the floors seen from the street.
  const W = east(t.s, -1);
  const ledge = (m: MeshBuilder, y: number, h: number, dep: number, n: number, cap: boolean) => {
    const d = section(t, y)[0], us = range(-HALF + 0.9, HALF - 0.9, n);
    const Q = (u: number, o: number, yy: number) => P(t.s + u, d - o, yy);
    patch(m, N.transom, us, [y - h / 2, y + h / 2], (u, q) => Q(u, dep, q), (u, q) => [u, q], W);
    patch(m, N.transom, us, [-0.1, dep], (u, o) => Q(u, o, y - h / 2), (u, o) => [u, o], DOWN);
    if (cap) patch(m, N.transom, us, [-0.1, dep], (u, o) => Q(u, o, y + h / 2), (u, o) => [u, o], UP);
  };
  for (let y = 12; y < TOP - 1; y += 3) {
    if (y <= 45) ledge(b, y, 0.3, 0.24, 8, true); else ledge(b, y, 0.3, 0.2, 4, false);
    if (y <= 27) ledge(b, y + 2.3, 0.08, 0.12, 8, true);
  }
  b.detail('high', (d) => { for (let y = 30; y < TOP - 1; y += 3) ledge(d, y + 2.3, 0.08, 0.12, 4, false); }, { light: 'none' });
  b.detail('ultra', (d) => {
    // pressure caps between the panes on the lower floors
    for (let i = 0; i < 33; i++) fin(d, N.transom, t.s - HALF + ((i + 0.5) * BAY) / 3, ys.slice(0, 6), ds, 0.08, 0.025);
  }, { light: 'none' });
  // transom band at the crown
  patch(b, M.metal, range(-HALF, HALF, 6), [TOP - 0.5, TOP], (u, q) => P(t.s + u, section(t, q)[0] - 0.25, q), (u, q) => [u, q], W);
}

function majorFins(b: MeshBuilder, t: Tower, all: number[]) {
  const ys = [BASE_H, ...all.filter((y) => y > 12)], ds = ys.map((y) => section(t, y)[0]);
  for (let i = 1; i < 11; i++) westFin(b, t.s - HALF + i * BAY, ys, ds, 0.1);
}

function balconies(b: MeshBuilder, t: Tower, uo: number) {
  const dep = 2.0, sh = t.shift;
  const E = east(t.s), NTH = north(t.s), S = north(t.s, -1);
  const dAt = (y: number) => section(t, y)[3];
  const Q = (u: number, d: number, y: number) => P(t.s + sh + u, d, y);
  const us = range(-HALF, HALF, 4);
  const rows: number[] = [];
  for (let y = 3; y < TOP - 1; y += 3) rows.push(y);
  rows.push(TOP);
  b.shade({ ao: 0.85, glow: 0.8 }, () => patch(b, M.eastGlass, us, rows.filter((_, i) => i % 2 === 0 || i === rows.length - 1),
    (u, y) => Q(u, dAt(y) - dep, y), (u, y) => [u + HALF + uo, y], E));
  patch(b, M.tAtrium, us, [-3, 3], (u, y) => Q(u, dAt(y) - 1, y), (u, y) => [u + HALF, y], E);
  const rand = rng(t.id * 77);
  const th = 0.45, up = 0.35;
  for (let i = 0; i < rows.length; i++) {
    const y = rows[i];
    const dIn = dAt(y) - dep - 0.3, dOut = dAt(Math.max(0, y - 0.1));
    patch(b, M.slab, us, [y - th, y + up], (u, q) => Q(u, dOut, q), (u, q) => [u, q], E);
    patch(b, M.slab, us, [dIn, dOut], (u, d) => Q(u, d, y + up), (u, d) => [u, d], UP);
    b.shade({ ao: 0.65 }, () => patch(b, M.slab, us, [dIn, dOut], (u, d) => Q(u, d, y - th), (u, d) => [u, d], DOWN));
    if (i === rows.length - 1) break;
    const y2 = rows[i + 1] - th, d2 = dAt(rows[i + 1]);
    // party walls: one half bay then five full bays
    for (const g of [0, 1, 3, 5, 7, 9, 11]) {
      const u = -HALF + g * BAY, w = 0.5;
      const ua = g === 11 ? u - w : g === 0 ? u : u - w / 2, ub = ua + w;
      face(b, M.party, Q(ua, dOut, y), Q(ub, dOut, y), Q(ub, d2, y2), Q(ua, d2, y2), E);
      b.shade({ ao: 0.75 }, () => {
        if (g > 0) face(b, M.party, Q(ua, dIn, y), Q(ua, dOut, y), Q(ua, d2, y2), Q(ua, d2 - dep - 0.3, y2), S);
        if (g < 11) face(b, M.party, Q(ub, dIn, y), Q(ub, dOut, y), Q(ub, d2, y2), Q(ub, d2 - dep - 0.3, y2), NTH);
      });
    }
    // Balustrades and door frames.
    const dr = dOut - 0.15;
    patch(b, N.steel, us, [y + 1.05, y + 1.12], (u, q) => Q(u, dr, q), (u, q) => [u, q], E);
    patch(b, N.steel, us, [dr - 0.08, dr], (u, d) => Q(u, d, y + 1.12), (u, d) => [u, d], UP);
    if (y < 60) patch(b, N.balustrade, us, [y + up, y + 1.05], (u, q) => Q(u, dr - 0.04, q), (u, q) => [u, q], E);
    patch(b, N.frame, us, [y + 2.3, y + 2.4], (u, q) => Q(u, dAt(y + 2.35) - dep + 0.3, q), (u, q) => [u, q], E);
    const stepU = y < 40 ? BAY / 4 : BAY / 2;
    for (let u = -HALF + stepU; u < HALF - 0.5; u += stepU) {
      const a0 = dAt(y) - dep + 0.1, a1 = dAt(y2) - dep + 0.1;
      face(b, N.frame, Q(u - 0.05, a0 + 0.25, y), Q(u + 0.05, a0 + 0.25, y), Q(u + 0.05, a1 + 0.25, y2), Q(u - 0.05, a1 + 0.25, y2), E);
      if (y < 40) face(b, N.frame, Q(u, a0 - 0.3, y), Q(u, a0 + 0.25, y), Q(u, a1 + 0.25, y2), Q(u, a1 - 0.3, y2), NTH);
    }
    for (let u = -HALF + BAY / 2; u < HALF; u += y < 40 ? BAY / 2 : BAY) face(b, N.steel, Q(u - 0.03, dr, y + up), Q(u + 0.03, dr, y + up), Q(u + 0.03, dr, y + 1.05), Q(u - 0.03, dr, y + 1.05), E);
    for (let k = 0; k < 12; k++) {
      if (rand() < 0.55) continue;
      const a = -HALF + 0.8 + k * 5 + rand(), c = a + 2 + rand() * 2, f: Surface = rand() < 0.2 ? M.blossom : M.flowers;
      const h = 0.35 + rand() * 0.3;
      // clipped planting in a trough: a lumpy rounded mass
      const n = y < 60 ? 4 : 2, ph = rand() * 6;
      const prof = y < 60 ? [0, 0.2, 0.5, 0.8, 1] : [0, 0.5, 1];
      patch(b, f, range(0, 1, n), prof, (u, v) => {
        const end = Math.sin(Math.PI * (0.08 + 0.84 * u)), lump = 0.85 + 0.25 * Math.sin(u * 9 + ph);
        return Q(a + (c - a) * u, dOut - 0.25 - v * 0.75, y + up + Math.sin(Math.PI * v) * h * lump * (0.4 + 0.6 * end));
      }, (u, v) => [u * (c - a), v], UP);
    }
    if (y < 90) b.detail('high', (d) => {
      const r2 = rng(t.id * 1000 + y);
      for (let u = -HALF + 3; u < HALF - 2; u += BAY * 2) {
        if (r2() < 0.4) continue;
        const q = Q(u + r2() * 3, dOut - 1.3, y + up);
        d.cylinder(N.steel, q[0], q[1] + 0.6, q[2], 0.35, 0.04, 8);
        d.cylinder(N.frame, q[0], q[1], q[2], 0.04, 0.6, 4, { top: false });
        for (const o of [-0.8, 0.8]) ablock(d, M.cushion, t.s + sh + u + o, dOut - 1.3, y + up, 0.6, 0.42, 0.6);
      }
    }, { light: 'none' });
  }
}

/** LOD1 balconies: shallow modelled slabs and party walls over shaded glazing. */
function coarseBalconies(b: MeshBuilder, t: Tower, uo: number, ys: number[]) {
  const dep = 1.3, sh = t.shift, E = east(t.s);
  const dAt = (y: number) => section(t, y)[3];
  const Q = (u: number, d: number, y: number) => P(t.s + sh + u, d, y);
  const us = [-HALF, 0, HALF];
  patch(b, M.eastMid, us, ys, (u, y) => Q(u, dAt(y) - dep, y), (u, y) => [u + HALF + uo, y], E);
  for (let y = 3; y <= TOP; y += 3) {
    const dO = dAt(y), dI = dO - dep - 0.2;
    patch(b, M.slab, us, [y - 0.45, y + 0.35], (u, q) => Q(u, dO, q), (u, q) => [u, q], E);
    b.shade({ ao: 0.65 }, () => patch(b, M.slab, us, [dI, dO], (u, d) => Q(u, d, y - 0.45), (u, d) => [u, d], DOWN));
    if (y > 30) patch(b, M.slab, us, [dI, dO], (u, d) => Q(u, d, y + 0.35), (u, d) => [u, d], UP);
  }
  for (const g of [0, 1, 3, 5, 7, 9, 11]) {
    const u = -HALF + g * BAY, ua = g === 11 ? u - 0.5 : g === 0 ? u : u - 0.25, ub = ua + 0.5;
    patch(b, M.party, [ua, ub], ys, (q, y) => Q(q, dAt(y) - 0.03, y), (q, y) => [q, y], E);
    b.shade({ ao: 0.75 }, () => {
      if (g > 0) patch(b, M.party, ys, [0, 1], (y, k) => Q(ua, dAt(y) - k * dep, y), (y, k) => [k, y], north(t.s, -1));
      if (g < 11) patch(b, M.party, ys, [0, 1], (y, k) => Q(ub, dAt(y) - k * dep, y), (y, k) => [k, y], north(t.s));
    });
  }
}

/** Recessed glazed storey, then an open gap with V props under the hull. */
function crown(b: MeshBuilder, t: Tower) {
  const c = section(t, TOP), sh = t.shift;
  const y1 = TOP + 4, ins = 1.8, endIn = 2.5;
  const dW = c[0] + ins, dE = c[3] - ins;
  const Q = (k: number, side: number, y: number, e = endIn) => P(t.s + side * (HALF - e) + sh * k, dW + (dE - dW) * k, y);
  b.shade({ ao: (_x, y) => (y > TOP + 2 ? 0.6 : 0.85) }, () => {
    for (const [k, sg] of [[0, -1], [1, 1]])
      patch(b, M.crown, [-1, 1], [TOP, y1], (u, y) => Q(k, u, y), (u, y) => [(u + 1) * 0.5 * 55 + t.id * 55, (y - TOP) * 1.125], east(t.s, sg));
    for (const sg of [-1, 1]) patch(b, M.crown, [0, 1], [TOP, y1], (k, y) => Q(k, sg, y), (k, y) => [k * 33, (y - TOP) * 1.125], north(t.s, sg));
  });
  const flat = (p: P3): [number, number] => [p[0], p[2]];
  b.cap(M.concrete, [Q(0, -1, y1), Q(0, 1, y1), Q(1, 1, y1), Q(1, -1, y1)].map(flat), y1);
  // dark service core in the gap
  const core = [Q(0.4, -1, 0, 18), Q(0.4, 1, 0, 18), Q(0.6, 1, 0, 18), Q(0.6, -1, 0, 18)].map(flat);
  b.shade({ ao: 0.5 }, () => b.extrude(M.gapBox, core, y1, KEEL + 3, { top: false }));
  // parapet lip on the tower roof
  if (b.lod < 2) patch(b, M.metal, range(-HALF, HALF, 4), [TOP, TOP + 0.8], (u, y) => P(t.s + u, c[0] + 0.1, y), (u, y) => [u, y], east(t.s, -1));
  const r = b.pick(0.6, 0.75, 1), rad = b.pick(8, 4, 3);
  const prop = (s: number, d: number, along: boolean) => {
    for (const o of [-3, 3]) b.strut(M.strut, P(t.s + s, d, y1 - 0.6), along ? P(t.s + s + o, d, KEEL + 2.5) : P(t.s + s, d + o, KEEL + 2.5), r, rad);
  };
  for (const side of [-1, 1]) for (const k of [0.25, 0.75]) prop(side * (HALF - 5) + sh * k, dW + (dE - dW) * k, false);
  if (b.lod < 2) for (const u of [-10, 10]) { prop(u, dW + 3, true); prop(u + sh, dE - 4, true); }
}

function link(b: MeshBuilder, a: Tower, c: Tower, [h0, h1]: [number, number]) {
  // West wall runs straight from a's inner corner to c's; east wall is folded.
  const s0 = a.s + HALF, s1 = c.s - HALF;
  const w0 = section(a, 0)[1] + 0.5, w1 = section(c, 0)[1] + 0.5;
  const e0 = section(a, 10)[2] + 1, e1 = section(c, 10)[2] + 1;
  const e0t = section(a, h0)[2] + 0.5, e1t = section(c, h1)[2] + 0.5;
  const H = (k: number) => h0 + (h1 - h0) * k;
  const L = (x: number, y: number, k: number) => x + (y - x) * k;
  const sw = (k: number) => L(s0 - 1, s1 + 1, k);
  const se = (k: number) => L(s0 + a.shift - 2, s1 + c.shift + 2, k);
  const yb = b.lod < 2 ? (a.id === 1 ? LINK_HALL + 0.6 : LINK_BASE) : -3;
  patch(b, M.tAtrium, [0, 0.5, 1], [0, 1], (k, v) => P(sw(k), L(w0, w1, k), v ? H(k) : yb), (k, v) => [k * 44, v ? H(k) : Math.max(0, yb)], east(sw(0.5), -1));
  const teeth = b.pick(5, 4, 3);
  const E = (k: number, v: number, o: number) => P(se(k), (v ? L(e0t, e1t, k) : L(e0, e1, k)) + o, v ? H(k) - 1.5 : -3);
  const fold = b.lod === 2 ? 0 : 4;
  for (let i = 0; i < teeth; i++) {
    const k0 = i / teeth, k1 = (i + 1) / teeth;
    const A0 = E(k0, 0, 0), A1 = E(k0, 1, 0), B0 = E(k1, 0, fold), B1 = E(k1, 1, fold * 0.6), C0 = E(k1, 0, 0), C1 = E(k1, 1, 0);
    faceUV(b, M.tAtrium, [A0, B0, B1, A1], [[k0 * 44, 0], [k1 * 44, 0], [k1 * 44, H(k1)], [k0 * 44, H(k0)]], east(se(k0)));
    if (fold) {
      b.shade({ ao: 0.7 }, () => faceUV(b, M.tAtrium, [B0, C0, C1, B1], [[0, 0], [4, 0], [4, H(k1)], [0, H(k1)]], north(se(k1))));
      face(b, M.atriumRoof, A1, B1, C1, C1, UP);
      if (b.lod === 0) b.strut(M.linkBeam, B0, B1, 0.4, 6);
    }
  }
  patch(b, M.atriumRoof, [0, 1], [0, 1], (k, v) => (v ? E(k, 1, 0) : P(sw(k), L(w0, w1, k), H(k))), (k, v) => [k * 42, v * 21], UP);
  if (b.lod === 1) for (let i = 0; i <= 4; i++) { const k = i / 4, d = L(w0, w1, k) - 0.3; b.beam(M.linkBeam, P(sw(k), d, yb), P(sw(k), d, H(k)), 0.6, 0.7); }
  if (b.lod === 0) {
    for (let i = 0; i <= 4; i++) {
      const k = i / 4, d = L(w0, w1, k) - 0.3;
      b.beam(M.linkBeam, P(sw(k), d, yb), P(sw(k), d, H(k)), 0.5, 0.7);
      if (i < 4) for (const [ya, yc] of [[yb, 24], [24, 36]]) {
        if (yc - ya < 8) continue;
        if (yc > Math.min(H(k), H((i + 1) / 4))) continue;
        const k2 = (i + 1) / 4, d2 = L(w0, w1, k2) - 0.25;
        b.strut(M.linkBeam, P(sw(k), d, ya), P(sw(k2), d2, Math.min(yc, H(k2) - 0.5)), 0.12, 3);
        b.strut(M.linkBeam, P(sw(k2), d2, ya), P(sw(k), d, Math.min(yc, H(k) - 0.5)), 0.12, 3);
      }
    }
    b.beam(M.linkBeam, P(sw(0), w0 - 0.2, 24), P(sw(1), w1 - 0.2, 24), 0.4, 0.5);
    // modelled mullions and transoms above the entrance storey
    for (let i = 1; i < 16; i++) if (i % 4) { const k = i / 16, d = L(w0, w1, k) - 0.12; b.beam(N.frame, P(sw(k), d, yb), P(sw(k), d, H(k)), 0.12, 0.25); }
    for (let y = 15; y < 24; y += 3) if (y > yb + 1) b.beam(N.frame, P(sw(0), w0 - 0.1, y), P(sw(1), w1 - 0.1, y), 0.2, 0.12);
    b.beam(M.linkBeam, P(sw(0), w0, H(0)), P(sw(1), w1, H(1)), 1, 1.2);
  }
  if (b.lod === 1 && a.id === 1) {
    const [x, z] = LOBBY_PAV;
    b.grid(M.tAtrium, 10, 1, (u, v) => [x + Math.cos(u * 6.2832) * 5.5, v ? 9.4 : -3, z - Math.sin(u * 6.2832) * 5.5], { size: [33, 13] });
    b.cylinder(M.cladding, x, 9.4, z, 6.1, 0.8, 10, { bottom: true });
  }
}

/** Cantilevered canopy slab with a stepped fascia over a smooth panelled soffit. */
function slabCanopy(b: MeshBuilder, s: number, d: number, y: number, ld: number, h: number, ls: number) {
  if (b.lod === 2) { ablock(b, M.cladding, s, d, y, ld, h, ls, { bottom: M.tSoffit }); return; }
  const p = P(s, d, 0), hx = ld / 2, hz = ls / 2, step = 0.35;
  b.at(p[0], y, p[2], rotAt(s), () => {
    b.box(N.fascia, [-hx + step, 0, -hz + step], [hx - step, h * 0.35, hz - step], { bottom: N.soffit, top: false });
    b.box(N.fascia, [-hx, h * 0.35, -hz], [hx, h, hz], { bottom: N.soffit });
    b.box(N.steel, [-hx - 0.06, h - 0.15, -hz - 0.06], [hx + 0.06, h + 0.06, hz + 0.06], { bottom: true, top: N.fascia });
    if (!b.near) return;
    b.box(N.frame, [-hx - 0.015, h * 0.35, -hz - 0.015], [hx + 0.015, h * 0.35 + 0.05, hz + 0.015], { top: false });
    const nx = Math.round(ld / 4), nz = Math.round(ls / 4);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = -hx + (ld * (i + 0.5)) / nx, z = -hz + (ls * (j + 0.5)) / nz;
      b.cylinder(N.downlight, x, -0.02, z, 0.16, 0.02, 8, { top: false, bottom: true });
    }
  });
}

function porteCochere(b: MeshBuilder) {
  if (b.lod === 2) return;
  // north canopy at tower 3
  const t3 = TOWERS[2], c = section(t3, 0);
  slabCanopy(b, t3.s + HALF + 4, (c[0] + c[1]) / 2, 14, 16, 1.6, 10);
}
