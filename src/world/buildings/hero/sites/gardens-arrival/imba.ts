// IMBA Theatre: a low banded gallery wing in front of a taller theatre block, with a canopied entrance from the east.
import type { HeroModule } from '../../api';
import { ALL, artwork, at, back, beam, benchModule, BOX, bush, C, cafeModule, column, disc, downlight, E, face, facePoly, farGlass, flat, frameOn, frontage, hash, hedgeRun, holed, I, lathe, LOCAL, M, Path, plate, post, potModule, rail, rampIn, room, rosette, S, shade, side, steps, sub, tiledCap, tube, UP } from './kit';
import type { HeroFrame, HeroMesh, HeroSurface, Lod, Vec2, Vec3 } from './kit';

// Site grid from the south-west corner: u east along the south face, v north.
const O: Vec2 = [957.5, 4.9];
const U: Vec2 = [0.96596, 0.25869], V: Vec2 = [0.25869, -0.96596];
const P = (u: number, v: number): Vec2 => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
const W = (u: number, h: number, v: number): Vec3 => { const p = P(u, v); return [p[0], h, p[1]]; };
const F = (u0: number, v0: number, u1: number, v1: number) => frameOn(P(u0, v0), P(u1, v1));
/** Frame with s = u and d = -v. */
const G: HeroFrame = { o: O, t: U, n: [-V[0], -V[1]], len: 60 };
const gb = (m: HeroMesh, u0: number, v0: number, u1: number, v1: number, h0: number, h1: number, s: number = 31) => m.box(G, u0, h0, -v1, u1, h1, -v0, s);
const gf = (m: HeroMesh, u0: number, u1: number, v0: number, v1: number, h: number, down = false) => flat(m, G, u0, u1, -v1, -v0, h, down);

const U0 = 0.4, U1 = 62.4, V0 = 0.3, V1 = 22, V2 = 34, V3 = 84.6, UT = 40.2;
const LOW = 11.6, TALL = 17.4, FL = 0.5, WK = 0.1;

const wall = S('limestone', '#c6c1b6', { scale: 1.5, wear: 0.05, ao: 1.3, detail: 0.5 });
const band = S('limestone', '#aaa59a', { scale: 1.5, wear: 0.05, ao: 1.3, detail: 0.5 });
const pier = S('limestone', '#cec9be', { scale: 1.5, wear: 0.05, ao: 1.3, detail: 0.5 });
const wallFar = S('limestone', '#bcb7ac', { scale: 1.5, ao: 1.3, detail: 0.5 });
const trim = C('#a9aaa6', { ao: 1.3 });
const trimDark = C('#6d6f6e');
const deck = S('concrete', '#8e8f8c', { wear: 0.35 });
const deck2 = S('concrete', '#868784', { wear: 0.35 });

type Hole = [number, number, number, number];

/** The chunky IMBA wordmark, centred on (c, y). */
function logo(m: HeroMesh, f: HeroFrame, c: number, y: number, w: number, d: number, mat: HeroSurface, depth = 0.12) {
  const k = w / 11.4, top = (x: number) => 3.6 - 1.0 * ((x - 5.7) / 5.7) ** 2, bot = (x: number) => 0.5 * ((x - 5.7) / 5.7) ** 2;
  const H = (x: number, t: number): Vec2 => [c + (x - 5.7) * k, y + (bot(x) + (top(x) - bot(x)) * t - 1.8) * k];
  m.use(mat);
  const q = (a: number, b: number, lo = 0, hi = 1, a2 = a, b2 = b) => plate(m, f, [H(a, lo), H(b, lo), H(b2, hi), H(a2, hi)], d, d + depth);
  q(0, 1.1); // I
  q(1.4, 2.2); q(4.0, 4.8); q(2.75, 3.1, 0.25, 1, 2.15, 2.8); q(3.1, 3.45, 0.25, 1, 3.4, 4.05); // M
  q(5.1, 6.1); q(6.1, 7.2, 0, 0.2); q(6.1, 7.2, 0.4, 0.6); q(6.1, 7.2, 0.8, 1); q(6.9, 7.9, 0.08, 0.46); q(6.9, 7.85, 0.54, 0.92); // B
  q(8.1, 9.2, 0, 1, 8.9, 9.75); q(10.3, 11.4, 0, 1, 9.75, 10.6); q(9.3, 10.2, 0.2, 0.42, 9.45, 10.05); // A
}

/** Banded stone wall between pilasters. Returns bay width. */
function facade(m: HeroMesh, lod: Lod, f: HeroFrame, h0: number, h1: number, holes: Hole[] = [], o: { bays?: number; lights?: boolean; s0?: number; s1?: number } = {}) {
  const s0 = o.s0 ?? 0, s1 = o.s1 ?? f.len, n = o.bays ?? Math.max(1, Math.round((s1 - s0) / 6.9)), bw = (s1 - s0) / n;
  const bands: [number, number][] = [];
  for (let h = 1.9; h < h1 - 1; h += 2.3) if (h + 0.75 > h0) bands.push([Math.max(h, h0), h + 0.75]);
  if (lod === 2) { m.use(wallFar); holed(m, f, s0, h0, s1, h1, 0, holes); return bw; }
  if (lod === 1) {
    let y = h0;
    for (const [a, b] of bands) { m.use(wall); holed(m, f, s0, y, s1, a, -0.3, holes); m.use(band); holed(m, f, s0, a, s1, b, -0.3, holes); y = b; }
    m.use(wall); holed(m, f, s0, y, s1, h1, -0.3, holes);
    m.use(pier); for (let i = 0; i <= n; i++) m.box(f, s0 + i * bw - 0.3, h0, -0.3, s0 + i * bw + 0.3, h1, -0.05, 13);
    return bw;
  }
  for (let i = 0; i < n; i++) {
    const a = s0 + i * bw + 0.3, b = s0 + (i + 1) * bw - 0.3;
    let y = h0;
    for (const [p, q] of bands) {
      if (p > y) { m.use(wall); holed(m, f, a, y, b, p, 0, holes); }
      m.use(band); holed(m, f, a, p, b, q, -0.04, holes);
      // shallow returns of the recessed band
      if (!holes.some((o2) => o2[2] > a && o2[0] < b && o2[3] > p && o2[1] < q)) { flat(m, f, a, b, -0.04, 0, p); flat(m, f, a, b, -0.04, 0, q, true); }
      y = q;
    }
    m.use(wall); holed(m, f, a, y, b, h1, 0, holes);
  }
  m.use(pier);
  for (let i = 0; i <= n; i++) {
    const s = s0 + i * bw, a = Math.max(s0, s - 0.3), b = Math.min(s1, s + 0.3), cut = holes.find((o2) => o2[0] < a && o2[2] > b);
    m.box(f, a, cut ? cut[3] : h0, -0.04, b, h1, 0.3, cut ? 45 : 13);
  }
  if (h0 < 1) { m.use(M.granite); holed(m, f, s0, 0, s1, 0.45, 0.06, holes); }
  if (o.lights) for (let i = 1; i < n; i += 1) {
    const s = s0 + i * bw;
    m.use(M.dark); m.box(f, s - 0.15, h0, 0.45, s + 0.15, h0 + 0.15, 0.75);
    m.use(M.lamp); flat(m, f, s - 0.1, s + 0.1, 0.5, 0.7, h0 + 0.16);
    if (i % 2 === 1) m.light({ pos: at(f, s, h0 + 0.8, 2.2), color: '#ffcf98', intensity: 1.5, range: 16, dir: [-f.n[0] * 0.25, 0.97, -f.n[1] * 0.25], cone: 0.6 });
  }
  return bw;
}

/** Cornice, parapet and planted edge along a frame. */
function cornice(m: HeroMesh, lod: Lod, f: HeroFrame, h: number, hedge: boolean, s0 = 0, s1 = f.len) {
  if (lod > 0) {
    m.use(trim); m.box(f, s0 - 0.4, h - 0.5, -0.6, s1 + 0.4, h + 0.3, 0.4, 61);
    if (hedge) { m.use(M.leafCore); m.box(f, s0, h + 0.3, -1.6, s1, h + 1.0, -0.4, 17); }
    return;
  }
  m.use(trim);
  m.box(f, s0 - 0.4, h - 0.55, 0, s1 + 0.4, h - 0.35, 0.4, BOX);
  m.box(f, s0 - 0.55, h - 0.35, -0.4, s1 + 0.55, h + 0.25, 0.55, ALL);
  m.use(trimDark); m.box(f, s0 - 0.6, h + 0.25, -0.45, s1 + 0.6, h + 0.33, 0.6, BOX);
  m.use(M.dark); m.rect(f, s0, h - 0.7, s1, h - 0.55, 0.02);
  if (hedge) {
    m.use(M.concrete); m.box(f, s0, h - 0.4, -1.8, s1, h + 0.45, -0.45, 30);
    const a = at(f, s0, 0), b = at(f, s1, 0);
    hedgeRun(m, new Path([[a[0], a[2]], [b[0], b[2]]]), h + 0.45, -0.55, -1.7, 0.75, 0.6, s1 - s0 - 0.6, 5);
  }
}

/** Framed exhibition banner with floodlights. */
function banner(m: HeroMesh, lod: Lod, f: HeroFrame, c: number, y: number, w: number, h: number, k: number) {
  const pal = [['#1d3f66', '', '', '#f0f0f0'], ['#2e4a2e', '', '', '#f0e6d0'], ['#e8e6e0', '', '', '#2a2c30'], ['#1e2230', '', '', '#f2c14e']][k % 4];
  const col = (i: number) => S('fabric', pal[i], { glow: 0.55, glowColor: '#fff0dc', wear: 0, scale: 2 });
  const s0 = c - w / 2, s1 = c + w / 2, d = lod ? -0.05 : 0.2;
  if (lod === 2) { m.use(col(0)); m.rect(f, s0, y, s1, y + h, 0.1); return; }
  if (lod === 0) {
    m.use(M.dark); m.box(f, s0 - 0.1, y - 0.1, 0, s1 + 0.1, y + h + 0.1, d - 0.01, BOX);
    for (const x of [-0.3, 0, 0.3]) {
      const s = c + x * w;
      m.use(M.dark); beam(m, at(f, s, y + h + 0.5, 0), at(f, s, y + h + 0.7, 1.3), 0.05);
      m.box(f, s - 0.18, y + h + 0.6, 1.2, s + 0.18, y + h + 0.75, 1.45, ALL);
      m.use(M.lamp); flat(m, f, s - 0.14, s + 0.14, 1.23, 1.42, y + h + 0.59, true);
    }
    m.light({ pos: at(f, c, y + h + 0.3, 1.8), color: '#ffe2c0', intensity: 0.9, range: 8, dir: [-f.n[0] * 0.4, -0.9, -f.n[1] * 0.4], cone: 0.9 });
  }
  const pals = [['#2f7fb0', '#1d4f80', '#5aa8c8', '#a8d8e8', '#f0e0c0'], ['#6a8a5a', '#8a5a30', '#b3202a', '#e0b090', '#2a1a14'], ['#d8d6d0', '#b8bcc0', '#2a2c30', '#c89a78', '#6a6a6a'], ['#1e2230', '#3a3a70', '#a04a70', '#e08a2a', '#f2c14e']];
  m.use(col(0)); m.rect(f, s0, y, s1, y + h, d);
  artwork(m, f, s0 + 0.2, y + h * 0.25, s1 - 0.2, y + h - 0.2, d + 0.01, [2, 1, 4, 0][k % 4] + 3 * k, pals[k % 4], (c) => S('fabric', c, { glow: 0.55, glowColor: '#fff0dc', wear: 0, scale: 2 }), lod ? 0 : 1);
  m.use(col(3)); m.rect(f, s0 + 0.4, y + h * 0.13, s1 - w * 0.3, y + h * 0.19, d + 0.01);
  if (lod === 0) m.rect(f, s0 + 0.4, y + h * 0.06, s1 - w * 0.5, y + h * 0.09, d + 0.01);
}

function serviceDoor(m: HeroMesh, f: HeroFrame, c: number, w = 1.8) {
  m.use(trimDark); m.box(f, c - w / 2 - 0.1, 0, 0, c + w / 2 + 0.1, 2.6, 0.08);
  m.use(C('#7d807e')); m.box(f, c - w / 2, 0.1, 0.08, c - 0.01, 2.5, 0.11); m.box(f, c + 0.01, 0.1, 0.08, c + w / 2, 2.5, 0.11);
  m.use(M.steel); m.box(f, c - w / 2 + 0.15, 1.1, 0.11, c + w / 2 - 0.15, 1.15, 0.17, BOX);
  m.use(trim); m.box(f, c - w / 2 - 0.5, 2.9, 0, c + w / 2 + 0.5, 3.05, 1.0, BOX);
  downlight(m, at(f, c, 2.9, 0.5));
}

function vent(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number) {
  m.use(M.void); m.rect(f, s0, h0, s1, h1, 0.03);
  m.use(trimDark);
  for (let h = h0; h < h1 - 0.1; h += 0.2) m.quad(at(f, s0, h, 0.16), at(f, s1, h, 0.16), at(f, s1, h + 0.18, 0.04), at(f, s0, h + 0.18, 0.04));
  m.use(trim); m.box(f, s0 - 0.1, h1, 0, s1 + 0.1, h1 + 0.1, 0.2, BOX); m.box(f, s0 - 0.1, h0 - 0.1, 0, s1 + 0.1, h0, 0.2, BOX);
  m.box(f, s0 - 0.1, h0, 0, s0, h1, 0.2, 13); m.box(f, s1, h0, 0, s1 + 0.1, h1, 0.2, 13);
}

/** External steel escape stair running along a wall. */
function stair(m: HeroMesh, lod: Lod, f: HeroFrame, s0: number, y0: number, y1: number) {
  const flights = Math.round((y1 - y0) / 3), r = (y1 - y0) / flights, L = 4.2;
  m.use(trimDark);
  if (lod > 0) { m.box(f, s0, y0, 0.4, s0 + L + 2.8, y1 + 1, 3.2, 29); return; }
  for (const s of [s0, s0 + 1.4, s0 + 1.4 + L, s0 + 2.8 + L]) for (const d of [0.5, 3.1]) post(m, f, s, d, 0.16, 0.16, y0, y1 + 1.1, 0);
  for (let i = 0; i < flights; i++) {
    const fwd = i % 2 === 0, a = fwd ? s0 + 1.4 : s0 + 1.4 + L, b = fwd ? s0 + 1.4 + L : s0 + 1.4, d0 = fwd ? 0.6 : 1.85, d1 = d0 + 1.2, ya = y0 + i * r, yb = ya + r;
    m.use(trimDark);
    for (const d of [d0, d1]) beam(m, at(f, a, ya, d), at(f, b, yb, d), 0.08, 0.25);
    for (let k = 0; k < 14; k++) { const s = a + ((b - a) * (k + 0.5)) / 14, y = ya + (r * (k + 1)) / 14; m.box(f, s - 0.15, y - 0.04, d0, s + 0.15, y, d1, BOX); }
    const l0 = fwd ? b : b - 1.4;
    m.box(f, l0, yb - 0.15, 0.5, l0 + 1.4, yb, 3.1, ALL);
    rail(m, at(f, a, ya, d1), at(f, b, yb, d1), 1, M.steel);
    rail(m, at(f, l0, yb, 3.1), at(f, l0 + 1.4, yb, 3.1), 1);
    const e = fwd ? l0 + 1.4 : l0; rail(m, at(f, e, yb, 0.5), at(f, e, yb, 3.1), 1);
  }
  m.use(C('#7d807e')); m.box(f, s0 + 0.1, y1, 0, s0 + 1.3, y1 + 2.2, 0.1);
}

function planter(m: HeroMesh, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, mod: HeroModule, h = 0.6) {
  m.use(M.concrete); m.box(f, s0, 0, d0, s1, h, d1, 31);
  m.use(M.soil); flat(m, f, s0 + 0.15, s1 - 0.15, d0 + 0.15, d1 - 0.15, h + 0.01);
  const n = Math.max(1, Math.round((s1 - s0) / 1.3));
  for (let i = 0; i < n; i++) { const k = 0.85 + hash(i, s0 * 10) * 0.35; m.place(mod, sub(f, s0 + ((i + 0.5) * (s1 - s0)) / n, (d0 + d1) / 2, i * 1.7), 0, h, 0, { scale: [k, k, k] }); }
}

export function buildImba(m: HeroMesh, lod: Lod) {
  const near = lod === 0;
  const shrub = m.module('shrub', (q) => { bush(q, [0, 0.35, 0], 0.75, 0.5, 0.6, 26, 5); rosette(q, [0.2, 0.2, 0], 0.8, 0.9, 8, 6, 0.1); });
  const paddle = m.module('paddle', (q) => { rosette(q, [0, 0, 0], 1.1, 1.4, 14, 8, 0.13); bush(q, [0, 0.3, 0], 0.8, 0.45, 0.8, 10, 12); });
  const cypress = m.module('cypress', (q) => {
    q.use(M.leafCore); column(q, 0, 0, 0.55, 0.2, 2.2, 7, 0.4); column(q, 0, 0, 0.4, 2.2, 3.8, 7, 0.02);
    bush(q, [0, 1.3, 0], 0.6, 1.1, 0.6, 30, 9, M.leaf, null, 0.25); bush(q, [0, 2.7, 0], 0.38, 0.9, 0.38, 16, 10, M.leaf, null, 0.22);
  });
  const H = lod < 2;

  const south = F(U0, V0, U1, V0), east = F(U1, V0, U1, V1), wingN = F(U1, V1, UT, V1), link = F(UT, V1, UT, V2);
  const westLow = F(U0, V2, U0, V0), tallS = F(U0, V2, UT, V2), tallE = F(UT, V2, UT, V3), tallN = F(UT, V3, U0, V3), tallW = F(U0, V3, U0, V2);

  // ---------- paving ----------
  m.use(M.paving);
  const pave = [[U0 - 2, V0 - 3.5], [U1 + 3, V0 - 3.5], [U1 + 3, 36], [58, 39], [58, 55.5], [UT + 3.5, 55.5], [UT + 3.5, V3 + 2], [U0 - 2, V3 + 2]].map(([u, v]) => P(u, v));
  if (near) tiledCap(m, pave, WK, 2.3, false, (x, z) => { const u = (x - O[0]) * U[0] + (z - O[1]) * U[1], v = (x - O[0]) * V[0] + (z - O[1]) * V[1]; return u > U0 + 2 && v > V0 + 2 && v < V3 - 2 && (u < UT - 2 || (u < U1 - 2 && v < V1 - 2)); });
  else m.cap(pave, WK);
  if (near) { m.use(M.granite); m.prism(pave, -0.5, WK, false); }

  // ---------- south gallery front ----------
  const bw = south.len / 9, g0 = bw * 2 + 0.3, g1 = bw * 5 - 0.3, gh = 5.4;
  const holes: Hole[] = [0, 1, 2].map((i) => [bw * (2 + i) + 0.3, FL, bw * (3 + i) - 0.3, gh]);
  facade(m, lod, south, 0, LOW - 0.5, holes, { bays: 9, lights: true });
  cornice(m, lod, south, LOW, H);
  logo(m, south, bw * 3.5, 8.4, 5.2, lod ? -0.1 : 0.02, M.black);
  for (let i = 0; i < 4; i++) banner(m, lod, south, bw * (5.5 + i), 4.2, 4.6, 5.8, i);
  // red vertical feature
  m.use(S('paint', '#b8262c', { glow: 0.5, glowColor: '#ff4030' }));
  if (near) for (let i = 0; i < 7; i++) m.box(south, 1.0 + i * 0.28, 1.5 + hash(i, 3) * 1.2, 0.05, 1.18 + i * 0.28, 9.2 - hash(i, 4) * 1.5, 0.3 + hash(i, 5) * 0.2, BOX);
  else m.rect(south, 1, 2, 3, 8.8, lod === 1 ? -0.1 : 0.1);
  // shallow canopy
  m.use(trim); m.box(south, g0 - 0.6, gh + 0.1, 0, g1 + 0.6, gh + 0.45, 1.8, BOX);
  if (near) {
    m.use(M.soffit); flat(m, south, g0 - 0.5, g1 + 0.5, 0, 1.7, gh + 0.08, true);
    m.use(trimDark); m.box(south, g0 - 0.65, gh + 0.45, 0, g1 + 0.65, gh + 0.55, 1.85, 29);
    for (let s = g0 + 1; s < g1; s += 2.2) downlight(m, at(south, s, gh + 0.08, 1.0));
    m.light({ pos: at(south, bw * 3.5, gh - 0.4, 1.4), color: '#ffd8a8', intensity: 1.2, range: 12, live: true });
    m.light({ pos: at(south, bw * 3.5, 10.4, 2.5), color: '#ffd8a8', intensity: 0.8, range: 8 });
  }
  holes.forEach(([a, , b], i) => {
    if (!near) { farGlass(m, south, a, 0, b, gh, -0.5, { room: 'lobby', lit: 0.8, kelvin: 3500, seed: 10 + i, bars: [4, 2] }); return; }
    m.use(pier); side(m, south, a, FL, gh, -0.7, 0, 1); side(m, south, b, FL, gh, -0.7, 0, -1); flat(m, south, a, b, -0.7, 0, gh, true);
    m.use(M.granite); m.box(south, a, 0, -0.7, b, FL, 0.6, 29);
    steps(m, south, a, b, 1.3, WK, FL, 2, 0.35);
    frontage(m, south, a, b, FL, gh, -0.7, [(a + b) / 2], { pitch: 1.9, rows: [FL + 2.8], glass: M.glassDark });
  });

  if (near) {
    // gallery foyer behind the three bays
    const r0 = g0 - 3, r1 = g1 + 3, rd = -14, rc = 6.4;
    room(m, south, r0, r1, FL, rc, rd, -0.75, I('timber', '#9a7454'), I('plaster', '#cfc8bc'), I('plaster', '#b8b2a8'));
    m.use(M.inWhite);
    back(m, south, r0, FL, g0, rc, -0.75); back(m, south, g1, FL, r1, rc, -0.75); back(m, south, g0, gh, g1, rc, -0.75);
    for (let i = 3; i < 5; i++) back(m, south, bw * i - 0.3, FL, bw * i + 0.3, gh, -0.75);
    // skylight strips and track lights
    for (let s = r0 + 2; s < r1 - 2; s += 4) {
      m.use(E('#fff0dc', 1.0, '#e8e4dc', { indoor: 0.7 })); for (let d = rd + 1.5; d < -3; d += 3) flat(m, south, s + 0.4, s + 1.2, d, d + 2, rc - 0.03, true);
      m.use(M.inDark); m.box(south, s + 2.7, rc - 0.6, rd + 1, s + 2.8, rc - 0.5, -2, 45);
    }
    // framed works and plinths
    const art = [['#8ab0c8', '#3a6a4a', '#6a8a3a', '#c8a050', '#f0e0b0'], ['#5a3a2a', '#7a5a3a', '#a02a2a', '#e0b898', '#2a1a14'], ['#e8e0d0', '#c8452f', '#2f5f9a', '#e0a83a', '#2a2a2a']];
    for (let i = 0; i < 7; i++) {
      const s = r0 + 2.2 + i * 3.7;
      m.use(I('bronze', '#b08a40')); m.box(south, s - 1.2, 1.6, rd, s + 1.2, 4.0, rd + 0.1);
      artwork(m, south, s - 1.05, 1.75, s + 1.05, 3.85, rd + 0.11, i, art[i % 3], (c) => I('fabric', c, { glow: 0.3, glowColor: '#fff0e0' }));
    }
    for (let i = 0; i < 4; i++) {
      const s = g0 + 2 + i * 5.4, d = -6 - (i % 2) * 3;
      m.use(M.inWhite); post(m, south, s, d, 1.1, 1.1, FL, FL + 1.0, 0.02, true);
      const p = at(south, s, FL + 1.0, d), br = [I('bronze', '#5a4030', { rough: 0.3 })];
      m.use(br[0]); lathe(m, p, [[0.3, 0], [0.48, 0.3], [0.5, 0.6], [0.4, 0.95], [0.18, 1.1], [0.24, 1.25], [0.22, 1.45], [0.02, 1.58]], 12);
    }
    m.use(M.inTimber); for (const s of [g0 + 5, g0 + 15]) m.box(south, s - 1.2, FL, -4, s + 1.2, FL + 0.45, -3.4, 31);
    const pot = potModule(m);
    m.place(pot, south, r0 + 1.2, FL, -2); m.place(pot, south, r1 - 1.2, FL, -2);
    for (let i = 0; i < 3; i++) m.light({ pos: at(south, g0 + 3 + i * 7, 5.5, -6), color: '#fff0e0', intensity: 0.8, range: 12 });

    planter(m, south, 0.5, g0 - 1, 0.9, 2.3, shrub);
    planter(m, south, g1 + 1, south.len - 0.5, 0.9, 2.3, shrub);
  }

  // ---------- other low walls ----------
  facade(m, lod, east, 0, LOW - 0.5, [], { bays: 3, lights: true });
  cornice(m, lod, east, LOW, H);
  logo(m, east, east.len - 3.6, 7.6, 5.2, lod ? -0.1 : 0.02, M.black);
  if (near) {
    vent(m, east, 1.0, 1.0, 6.4, 3.2); vent(m, east, 8.2, 1.0, 13.6, 3.2);
    planter(m, east, 0.5, east.len - 0.5, 0.9, 2.3, shrub);
  } else if (lod === 1) { m.use(M.louvre); m.rect(east, 1, 1, 13.6, 3.2, -0.1); }
  facade(m, lod, wingN, 0, LOW - 0.5, [], { bays: 3 });
  cornice(m, lod, wingN, LOW, H);
  facade(m, lod, westLow, 0, LOW - 0.5, [], { bays: 5 });
  cornice(m, lod, westLow, LOW, H);
  if (near) { serviceDoor(m, westLow, 10); vent(m, westLow, 22, 1.2, 26, 4); serviceDoor(m, westLow, 30, 3.6); }

  // low roof: grey deck west, lawn east
  const rd = LOW - 0.3, split = 33;
  if (near) {
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
      const a = U0 + ((split - U0) * i) / 6, b = U0 + ((split - U0) * (i + 1)) / 6, c = V0 + ((V2 - V0) * j) / 4, e = V0 + ((V2 - V0) * (j + 1)) / 4;
      m.use((i + j) % 2 ? deck : deck2); gf(m, a, b, c, e, rd);
    }
    m.use(trimDark); for (let i = 1; i < 6; i++) { const u = U0 + ((split - U0) * i) / 6; gb(m, u - 0.06, V0, u + 0.06, V2, rd, rd + 0.05, 28); }
    m.use(M.concrete); gb(m, split - 0.2, V0, split + 0.2, V2, rd, rd + 0.3, 28);
    // skylights over the gallery
    for (let i = 0; i < 3; i++) {
      const u = 15 + i * 5.5;
      m.use(trim); gb(m, u, 6, u + 3, 16, rd, rd + 0.4, 15);
      m.use(S('spandrel', '#7f9298', { rough: 0.2 })); gb(m, u, 6, u + 3, 16, rd + 0.4, rd + 0.5, 31);
      m.use(trimDark); for (let v = 8; v < 16; v += 2) gb(m, u, v, u + 3, v + 0.1, rd + 0.5, rd + 0.56, 19);
    }
    // big flower sculptures on the lawn
    ['#e86a9a', '#f0b030', '#f07a40', '#b070d0'].forEach((c, i) => {
      const u = 40 + i * 5.5 + hash(i) * 2, v = 6 + hash(i, 2) * 12, p = W(u, rd, v), h = rd + 1.8 + hash(i, 3);
      m.use(C('#4f8a3a')); tube(m, p, [p[0], h, p[2]], 0.06, 4);
      const f = sub(G, u, -(v), (hash(i, 4) - 0.5));
      m.use(C(c));
      for (let k = 0; k < 6; k++) { const a = k * 1.047; plate(m, f, Array.from({ length: 6 }, (_, j) => [Math.cos(a) * 0.55 + Math.cos(j * 1.047) * 0.32, h + Math.sin(a) * 0.55 + Math.sin(j * 1.047) * 0.32] as Vec2), -0.05, 0.05); }
      m.use(C('#f5e070')); plate(m, f, Array.from({ length: 8 }, (_, j) => [Math.cos(j * 0.785) * 0.3, h + Math.sin(j * 0.785) * 0.3] as Vec2), 0, 0.12);
    });
    rail(m, W(split + 0.5, rd + 0.3, V1 - 1.9), W(UT - 1.9, rd + 0.3, V1 - 1.9), 0.9, M.steel);
  } else { m.use(deck); gf(m, U0, split, V0, V2, rd); }
  m.use(M.lawn); gf(m, split, U1, V0, V1, rd + 0.1); gf(m, split, UT, V1, V2, rd + 0.1);

  // ---------- tall theatre block ----------
  facade(m, lod, tallS, rd, TALL - 0.5, [], { bays: 6 });
  facade(m, lod, tallE, 0, TALL - 0.5, [], { bays: 7, lights: true });
  facade(m, lod, tallN, 0, TALL - 0.5, [], { bays: 6 });
  facade(m, lod, tallW, 0, TALL - 0.5, [], { bays: 7 });
  for (const f of [tallS, tallE, tallN, tallW]) cornice(m, lod, f, TALL, f === tallW ? false : H);
  if (lod < 2) stair(m, lod, tallS, 0.8, rd, TALL - 3.2);
  if (near) {
    for (let i = 0; i < 4; i++) vent(m, tallE, 20 + i * 7.23 + 0.5, 12.5, 25 + i * 7.23 + 0.5, 15);
    serviceDoor(m, tallE, 30); serviceDoor(m, tallE, 44); serviceDoor(m, tallN, 12, 4); vent(m, tallN, 22, 2, 27, 6);
    serviceDoor(m, tallW, 18, 4); serviceDoor(m, tallW, 40);
    planter(m, tallE, 19.5, 28, 0.9, 2.5, shrub); planter(m, tallE, 32, 42, 0.9, 2.5, shrub);
    for (let s = 20.5; s < 50; s += 2.4) if (Math.abs(s - 30) > 2 && Math.abs(s - 44) > 2) m.place(cypress, tallE, s, 0.5, 1.6, { scale: [0.8, 0.8 + hash(s | 0) * 0.3, 0.8] });
  }
  // shallow folded roof
  const folds = 5, fw = (UT - U0) / folds, ry = TALL - 0.2, rise = 1.3, ra = V2 + 1.8, rb = V3 - 1.8;
  m.use(M.roof); gf(m, U0, UT, V2, V3, ry);
  for (let i = 0; i < folds; i++) {
    const a = U0 + i * fw + (i ? 0 : 1.8), b = U0 + (i + 1) * fw - (i === folds - 1 ? 1.8 : 0), c = (a + b) / 2;
    m.use(S('roof', '#9a9c9a', { wear: 0.3 }));
    face(m, W(a, ry, ra), W(c, ry + rise, ra), W(c, ry + rise, rb), W(a, ry, rb), UP);
    face(m, W(c, ry + rise, ra), W(b, ry, ra), W(b, ry, rb), W(c, ry + rise, rb), UP);
    m.use(wall);
    facePoly(m, [W(a, ry, ra), W(b, ry, ra), W(c, ry + rise, ra)], [-V[0], 0, -V[1]]);
    facePoly(m, [W(a, ry, rb), W(b, ry, rb), W(c, ry + rise, rb)], [V[0], 0, V[1]]);
    if (near) {
      m.use(trimDark); beam(m, W(c, ry + rise, ra), W(c, ry + rise, rb), 0.25, 0.12);
      m.use(C('#8a8c8a')); for (let v = ra + 3; v < rb; v += 3) { beam(m, W(a, ry + 0.03, v), W(c, ry + rise + 0.03, v), 0.08); beam(m, W(c, ry + rise + 0.03, v), W(b, ry + 0.03, v), 0.08); }
    }
  }
  if (lod < 2) for (const [u, v] of [[8, 70], [24, 74], [32, 44]]) {
    m.use(M.plant); gb(m, u - 2.5, v - 3, u + 2.5, v + 3, ry, ry + 2.8);
    if (near) {
      m.use(M.louvre); gb(m, u - 2.55, v - 2.5, u + 2.55, v + 2.5, ry + 1.4, ry + 2.5, 12);
      for (const k of [-1.4, 1.4]) { const p = W(u, 0, v + k); m.use(M.dark); column(m, p[0], p[2], 1.0, ry + 2.8, ry + 3.1, 10, 1.0, true); }
      m.use(M.steel); gb(m, u - 0.5, v - 9, u + 0.5, v - 3, ry + 1, ry + 1.9, 45);
    }
  }

  // ---------- main entrance ----------
  const e0 = 1.2, e1 = link.len - 1.2, eh = 6.2;
  facade(m, lod, link, 0, LOW - 0.5, [[e0, 0, e1, eh]], { bays: 2 });
  cornice(m, lod, link, LOW, H);
  const c0 = 23.2, c1 = 32.8, cu = U1 + 2.5, ch = 6.6;
  // canopy
  m.use(M.fascia); gb(m, UT, c0, cu, c1, ch, ch + 0.45, near ? 29 : 61);
  if (!near) { m.use(M.roof); gf(m, UT, cu, c0, c1, ch + 0.5); }
  if (near) {
    m.use(M.soffit); gf(m, UT, cu, c0, c1, ch, true);
    m.use(M.dark); gb(m, UT, c0 - 0.08, cu + 0.08, c1 + 0.08, ch + 0.45, ch + 0.55, 29); gb(m, UT, c0 - 0.04, cu + 0.04, c1 + 0.04, ch, ch + 0.08, 13);
    m.use(M.roof); gf(m, UT, cu - 0.3, c0 + 0.3, c1 - 0.3, ch + 0.47);
    m.use(M.soffitJoint); for (let u = UT + 1.5; u < cu; u += 1.5) gf(m, u, u + 0.03, c0, c1, ch - 0.01, true);
    for (let u = UT + 2; u < cu - 1; u += 2.5) for (const v of [c0 + 2.2, c1 - 2.2]) downlight(m, W(u, ch, v));
    for (let u = UT + 4; u < cu; u += 5.5) for (const v of [c0 + 0.7, c1 - 0.7]) {
      const p = W(u, 0, v); m.use(M.steel); column(m, p[0], p[2], 0.16, 0, ch, 10);
      m.use(M.dark); column(m, p[0], p[2], 0.22, 0, 0.5, 10, 0.22, true);
    }
    // hanging banners
    for (let i = 0; i < 3; i++) {
      const f = F(UT + 6.5 + i * 5.5, c0 + 0.7, UT + 6.5 + i * 5.5, c0 + 2);
      const col = S('fabric', ['#2f7fb0', '#b3202a', '#3d6a3a'][i]);
      m.use(col); m.box(f, 0.3, 3.2, -0.02, 1.4, 5.2, 0.02, ALL);
      m.use(S('fabric', '#e8dcc0')); m.box(f, 0.5, 4.0, -0.03, 1.2, 4.9, 0.03, 3); m.box(f, 0.5, 3.5, -0.03, 1.0, 3.7, 0.03, 3);
      m.use(M.dark); m.box(f, 0.1, 5.2, -0.03, 1.5, 5.26, 0.03, ALL);
    }
  } else {
    m.use(M.steel); for (let u = UT + 4; u < cu; u += 5.5) for (const v of [c0 + 0.7, c1 - 0.7]) gb(m, u - 0.15, v - 0.15, u + 0.15, v + 0.15, 0, ch, 15);
  }
  m.light({ pos: W(UT + 6, ch - 1.2, 28), color: '#ffdcb0', intensity: near ? 1.3 : 0.6, range: 14 });
  m.light({ pos: W(UT + 18, ch - 1.2, 28), color: '#ffdcb0', intensity: near ? 1.2 : 0.6, range: 14 });
  if (near) m.light({ pos: W(cu + 2, 3.5, 28), color: '#ffdcb0', intensity: 0.6, range: 10, live: true });

  // approach ramp and landing
  const ap = F(U1, c0, U1, c1); // s = v - c0, d = u - U1
  const walk = shade(S('granite', '#b4b2ac', { rough: 0.6, detail: 0.5 }), near ? 0.3 : 0);
  m.use(walk);
  gb(m, UT, c0, U1 - 6, c1, 0, FL, 29);
  rampIn(m, ap, 1.2, 8.4, 0, -6, WK, FL, walk);
  if (near) {
    for (const s of [1.3, 8.3]) { rail(m, at(ap, s, WK, 0), at(ap, s, FL, -6)); rail(m, at(ap, s, FL, -6), at(ap, s, FL, -12)); }
    // sign block
    const sf = F(U1 + 1.5, 33.6, U1 + 1.5, 37.4);
    m.use(M.granite); m.box(sf, -0.5, 0, -1.2, 4.3, 0.4, 0.6, 31);
    m.use(M.black); m.box(sf, 0, 0.4, -0.7, 3.8, 1.9, 0.1, 31);
    logo(m, sf, 1.9, 1.15, 3.2, 0.1, E('#ffffff', 0.7, '#f2f2ee'), 0.06);
    m.light({ pos: at(sf, 1.9, 2.5, 2), color: '#fff0e0', intensity: 0.5, range: 6 });
    // totem
    m.use(M.dark); gb(m, U1 - 0.4, c0 - 0.2, U1 - 0.2, c0 + 0.8, 0, 2.3);
    artwork(m, ap, -0.1, 1.2, 0.7, 2.1, -0.18, 5, ['#3a2a60', '#c060a0', '#60a0d0', '#e0b060', '#f0f0f0'], (c) => E(c, 0.7, c, { indoor: 0.6 }), 0);
    planter(m, F(U1, 34.5, UT + 2, 34.5), 3, 18, 0.2, 3.6, paddle, 0.5);
    const bench = benchModule(m);
    m.place(bench, F(U1, V1, UT, V1), 10, FL, 2.0);
  }

  if (!near) farGlass(m, link, e0, 0, e1, eh, -0.6, { room: 'lobby', lit: 1, kelvin: 3200, seed: 20, bars: [6, 2] });
  else {
    m.use(pier); side(m, link, e0, FL, eh, -1.2, 0, 1); side(m, link, e1, FL, eh, -1.2, 0, -1); flat(m, link, e0, e1, -1.2, 0, eh, true);
    m.use(M.granite); flat(m, link, e0, e1, -1.2, 0, FL);
    frontage(m, link, e0, e1, FL, eh, -1.2, [3.8, 8.2], { rows: [FL + 2.8, FL + 4.4], pitch: 1.8 });
    lobby(m, link, e0, e1, eh);
  }

  // ---------- restaurant pavilion ----------
  restaurant(m, lod, paddle);
}

function lobby(m: HeroMesh, f: HeroFrame, e0: number, e1: number, eh: number) {
  const r0 = -6, r1 = 20, rd = -22, rc = 7.2, d1 = -1.25;
  room(m, f, r0, r1, FL, rc, rd, d1, M.inFloor, M.inWhite, M.inCeil);
  m.use(M.inWhite);
  back(m, f, r0, FL, e0, rc, d1); back(m, f, e1, FL, r1, rc, d1); back(m, f, e0, eh, e1, rc, d1);
  // ceiling grid and linear lights
  m.use(I('plaster', '#cfcac0'));
  for (let d = -3; d > rd; d -= 3) m.box(f, r0, rc - 0.25, d, r1, rc, d + 0.3, 35);
  m.use(M.inLamp); for (let s = r0 + 2; s < r1 - 2; s += 4.5) for (let d = -4.5; d > rd; d -= 6) flat(m, f, s, s + 3, d, d + 0.15, rc - 0.03, true);
  // columns
  m.use(M.inWhite); for (const s of [1.5, 10.5]) for (const d of [-5, -13]) post(m, f, s, d, 0.7, 0.7, FL, rc, 0.04);

  // ticket desk with backlit slats
  const td = -9;
  m.use(M.inWhite); m.box(f, 2.5, FL, td - 0.6, 9.5, rc, td - 0.3, 29);
  m.use(E('#ffc070', 1.3, '#f0c080', { indoor: 0.8 })); m.rect(f, 3.2, FL + 1, 8.8, FL + 3.8, td - 0.28);
  m.use(M.inTimber); for (let s = 3.25; s < 8.8; s += 0.16) m.box(f, s, FL + 1, td - 0.28, s + 0.08, FL + 3.8, td - 0.2, 13);
  logo(m, f, 6, FL + 2.5, 2.6, td - 0.18, I('steel-dark', '#1c1c1c'), 0.06);
  for (let i = 0; i < 3; i++) {
    m.use(M.screen); m.rect(f, 3.0 + i * 2.02, FL + 4.1, 4.96 + i * 2.02, FL + 5.2, td - 0.25);
    m.use(E('#ffd040', 1.0, '#f0c030', { indoor: 0.8 })); m.rect(f, 3.3 + i * 2.02, FL + 4.5, 4.6 + i * 2.02, FL + 4.9, td - 0.23);
  }
  m.use(I('concrete', '#cfcac2')); m.box(f, 3, FL, td + 1.2, 9, FL + 1.05, td + 1.9, 31);
  m.use(M.inTimber); m.box(f, 2.95, FL + 1.05, td + 1.15, 9.05, FL + 1.1, td + 1.95, ALL);
  m.use(M.inDark); for (const s of [4.2, 6, 7.8]) m.box(f, s - 0.25, FL + 1.15, td + 1.4, s + 0.25, FL + 1.5, td + 1.45, 31);

  // glowing projection at the end of the hall
  const proj = ['#3a8ad0', '#e0607a', '#f0b040', '#50b090', '#8060d0'];
  artwork(m, f, 11, FL + 0.4, 19.5, FL + 5.6, rd + 0.05, 6, ['#3a8ad0', '#6a50b0', '#a070c8', '#e090b0', '#f0c060'], (c) => E(c, 0.8, c, { indoor: 0.8 }));
  m.use(M.inDark); m.box(f, 10.7, FL, rd, 19.8, FL + 6, rd + 0.03, 1);
  // poster stands
  for (let i = 0; i < 4; i++) {
    const d = -4 - i * 4;
    m.use(M.inDark); m.box(f, r1 - 0.3, FL + 1, d - 1.2, r1, FL + 4.6, d + 1.2, 4 | 3);
    artwork(m, sub(f, r1 - 0.32, d, -Math.PI / 2), -1.1, FL + 1.1, 1.1, FL + 4.5, 0, i, [proj[i], proj[i + 1], '#f0e0c0', '#203040', '#e8b090'], (c) => I('fabric', c, { glow: 0.5, glowColor: '#ffffff' }));
  }
  // gift shop on the left
  const goods = ['#f0c020', '#30b0b0', '#e05050', '#f0f0f0', '#4060c0'].map((c) => I('fabric', c));
  const shelf = m.module('shelf', (q) => {
    q.use(M.inWhite); q.box(LOCAL, -1.2, 0, -0.4, 1.2, 0.7, 0.4, 31); q.box(LOCAL, -0.8, 0.7, -0.25, 0.8, 1.2, 0.25, 31);
    for (let i = 0; i < 14; i++) {
      const s = -1.1 + (i % 7) * 0.32, d = i < 7 ? 0.28 : -0.38;
      q.use(goods[i % 5]); q.box(LOCAL, s, 0.7, d, s + 0.22, 0.95 + hash(i) * 0.15, d + 0.1, 31);
      if (i < 5) q.box(LOCAL, -0.7 + i * 0.3, 1.2, -0.1, -0.5 + i * 0.3, 1.45, 0.1, 31);
    }
  });
  for (let i = 0; i < 3; i++) m.place(shelf, f, -3, FL, -4 - i * 3.5);
  const wallShelf = sub(f, r0, -10, Math.PI / 2);
  for (let j = 0; j < 4; j++) {
    m.use(M.inTimber); m.box(wallShelf, -6, FL + 0.6 + j * 0.6, 0, 6, FL + 0.65 + j * 0.6, 0.4, BOX);
    for (let i = 0; i < 24; i++) { m.use(goods[Math.floor(hash(i, j) * 5)]); m.box(wallShelf, -5.8 + i * 0.49, FL + 0.65 + j * 0.6, 0.1, -5.5 + i * 0.49, FL + 0.9 + j * 0.6 + hash(j, i) * 0.15, 0.3); }
  }
  m.sign(wallShelf, -2, FL + 3.4, 2, FL + 4.2, 0.05, { text: 'IMBA STORE', color: '#202020', glow: 0.1, weight: 700 });
  // seating island
  m.use(M.inWhite); m.box(f, 13, FL, -12, 17, FL + 0.5, -9, 31);
  m.use(I('foliage', '#5c9a3c', { ao: 2 })); m.box(f, 13.5, FL + 0.5, -11.5, 16.5, FL + 0.6, -9.5, 31);
  const pot = potModule(m);
  m.place(pot, f, 14.3, FL + 0.1, -10.5); m.place(pot, f, 15.8, FL + 0.1, -10.3); m.place(pot, f, 11.8, FL, -2.5); m.place(pot, f, 0.2, FL, -2.5);
  for (const [s, d, c] of [[6, -5, '#ffd8a8'], [-2, -8, '#fff0e0'], [15, -8, '#ffe8d0'], [14, -18, '#c8d8ff']] as const) m.light({ pos: at(f, s, 6, d), color: c, intensity: 1.2, range: 13 });
}

function restaurant(m: HeroMesh, lod: Lod, paddle: HeroModule) {
  const near = lod === 0, a = UT, b = 54.4, v0 = 39.4, v1 = 52, top = 5.6;
  const fs = F(a, v0, b, v0), fe = F(b, v0, b, v1), fn = F(b, v1, a, v1);
  // roof
  m.use(M.fascia); gb(m, a, v0 - 1.6, b + 1.6, v1 + 1.6, top, top + 0.5, near ? 29 : 61);
  m.use(M.roof); gf(m, a, b + 1.2, v0 - 1.2, v1 + 1.2, top + 0.52);
  m.use(M.concrete); gb(m, a, v0 - 0.3, b + 0.3, v1 + 0.3, 0, FL, 29);
  const faces = [fs, fe, fn];
  faces.forEach((f, i) => {
    if (!near) { farGlass(m, f, 0, 0, f.len, top, -0.3, { room: 'restaurant', lit: 0.9, kelvin: 2900, seed: 30 + i, bars: [8, 2] }); return; }
    frontage(m, f, 0.3, f.len - 0.3, FL, top, 0, i === 1 ? [f.len / 2] : i === 2 ? [7] : [], { pitch: 1.6, rows: [FL + 3.3], w: 0.08 });
  });
  for (const v of [v0, v1]) { m.use(M.white); post(m, G, b, -v, 0.7, 0.7, 0, top, near ? 0.05 : 0); }
  m.light({ pos: W(b + 1.5, top - 0.5, 45.7), color: '#ffc890', intensity: 1.0, range: 10 });
  if (!near) return;
  m.use(M.soffit); gf(m, a, b + 1.6, v0 - 1.6, v1 + 1.6, top, true);
  m.use(trimDark); gb(m, a, v0 - 1.65, b + 1.65, v1 + 1.65, top + 0.5, top + 0.58, 29);
  for (let v = v0; v <= v1; v += 2.5) downlight(m, W(b + 0.9, top, v));
  for (let u = a + 2; u < b; u += 2.5) { downlight(m, W(u, top, v0 - 0.9)); downlight(m, W(u, top, v1 + 0.9)); }
  m.use(M.plant); gb(m, 44, 43, 49, 48, top + 0.5, top + 1.8); m.use(M.louvre); gb(m, 43.95, 43.5, 49.05, 47.5, top + 0.7, top + 1.6, 12);
  steps(m, fe, fe.len / 2 - 1.6, fe.len / 2 + 1.6, 1.0, WK, FL, 2);
  steps(m, fn, 5.4, 8.6, 1.0, WK, FL, 2);

  // interior
  m.use(M.inTimber); gf(m, a, b, v0, v1, FL + 0.01);
  m.use(M.inCeil); gf(m, a, b, v0, v1, top - 0.05, true);
  m.use(M.inTimberDark); m.rect(fe, 0, FL, fe.len, top, a - b + 0.4);
  for (let s = 1; s < 11; s += 3.6) {
    m.use(M.inSoft); m.rect(fe, s, 1.6, s + 3, 4.2, a - b + 0.42);
    m.use(M.inTimber); for (let j = 0; j < 4; j++) m.box(fe, s, 1.8 + j * 0.6, a - b + 0.42, s + 3, 1.85 + j * 0.6, a - b + 0.7, BOX);
    m.use(I('spandrel', '#3a5a3a')); for (let k = 0; k < 24; k++) { const x = s + 0.2 + (k % 8) * 0.35, y = 1.85 + Math.floor(k / 8) * 0.6; m.box(fe, x, y, a - b + 0.5, x + 0.1, y + 0.32, a - b + 0.6); }
  }
  m.use(M.inTimberDark); m.box(fe, 2, FL, a - b + 2.2, 10.6, FL + 1.05, a - b + 2.9, 31);
  m.use(M.inFloor); m.box(fe, 1.9, FL + 1.05, a - b + 2.1, 10.7, FL + 1.1, a - b + 3, ALL);
  const set = cafeModule(m, 'cafe', M.inFloor, I('fabric', '#8a5a3a'), M.inDark);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) {
    const u = 46.5 + i * 2.9, v = 41.2 + j * 3;
    m.place(set, sub(G, u, -(v), i + j), 0, FL, 0);
    const p = W(u, 0, v);
    m.use(M.inDark); tube(m, [p[0], top, p[2]], [p[0], 3.4, p[2]], 0.012, 3);
    m.use(M.inLamp); m.cyl(p[0], p[2], 0.22, 3.15, 3.4, 8, 0.1); disc(m, [p[0], 3.15, p[2]], 0.22, 8, true);
  }
  for (const [u, v] of [[45, 43], [51, 48], [51, 42]]) m.light({ pos: W(u, 4.6, v), color: '#ffc890', intensity: 1.1, range: 10 });

  // terrace seating under the north eave
  const out = cafeModule(m, 'cafeOut', C('#6a5040'), C('#3a3a3a'), M.dark);
  for (const u of [43, 51.5]) m.place(out, sub(G, u, -53.8, u), 0, WK, 0);
  planter(m, fe, 0, 3.8, 1.8, 3.2, paddle, 0.4); planter(m, fe, 8.8, 12.6, 1.8, 3.2, paddle, 0.4);
}
