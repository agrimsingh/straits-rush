// The Skywaters, 8 Shenton Way, under construction in late 2026: a cluster of rounded lobes clad in finned
// curtain wall, a few open floors, a segmented climbing screen, the slotted lift core and luffing cranes.
import { at, frameOn } from '../../api';
import type { HeroFrame } from '../../api';
import { orient } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import { beam, cells, hash, lit, plan, sbox, scap, shade, sprism, sw, tex, texBox, texQuad, tile, TILES, TUNE } from './kit';
import type { K } from './kit';

// u runs north-east along Anson Road, v south-east toward Shenton Way. The race sees the -v face, +u on the left.
const { W, ring, faces } = plan([-691.2, 804.7], [49.4, -56]);

const FH = 4.4, BASE = 12, NF = 19;
const fl = (n: number) => BASE + n * FH;
const TOPF = fl(NF), BAND = 4, SCR = 11, S0 = TOPF + BAND, S1 = S0 + SCR, CORE = 150;
const G = TUNE.sky;
const GRID = TUNE.look === 'grid';

type Skin = 'cw' | 'cw2' | 'cw3' | 'open' | 'netted' | 'grid' | 'void';
interface Zone { n0: number; n1: number; skin: Skin; /** Share of the face, from its left end, still in open frame. */ gap?: number }
interface Lobe {
  u0: number; v0: number; u1: number; v1: number; r: number;
  zones: Zone[];
  /** Faces hidden inside a neighbour: 0 -v, 1 -u, 2 +v, 3 +u. */
  hide?: number[];
  /** Overrides for one face. */
  side?: Record<number, Zone[]>;
  screen?: string;
  lift?: number;
  above?: number;
}

const isClad = (s: Skin) => s === 'cw' || s === 'cw2' || s === 'cw3';
const L = (f: HeroFrame, k = 1) => lit(G * k * shade(f.n));

function openTile(skin: Skin, r: number) {
  if (skin === 'grid') return r < 0.88 ? 'bay' : 'frameL';
  if (skin === 'netted') return r < 0.8 ? 'netframe' : 'netframeL';
  return r < 0.4 ? 'frame' : r < 0.65 ? 'frameL' : r < 0.88 ? 'netframe' : 'netframeL';
}

/** One zone on a straight face. */
function run(k: K, f: HeroFrame, id: number, s0: number, s1: number, z: Zone, det: boolean, ragged: boolean) {
  const { m, lod, g } = k, a = g + fl(z.n0), b = g + fl(z.n1), n = z.n1 - z.n0, len = s1 - s0;
  if (len < 0.5 || n <= 0) return;
  const ox = Math.floor(hash(id, z.n0) * 6);
  if (z.skin === 'void') {
    const D = det ? -5 : 0;
    m.use(L(f, 0.55)); cells(m, 'frame', f, s0, a, s1, b, D, 0, n, ox, 0);
    if (det) {
      for (const s of [s0, s1 - 1.2]) texBox(m, 'conc', f, s, a, D, s + 1.2, b, 0, 13, G);
      sbox(m, 'sTimber', f, s0, b - 0.6, D, s1, b, 0, 33, G);
    }
    return;
  }
  if (isClad(z.skin)) {
    const nb = Math.max(1, Math.round(len / 3)), w = len / nb;
    m.use(L(f)); cells(m, z.skin, f, s0, a, s1, b, 0, nb, n, ox, id % 4);
    if (!det) return;
    const fin = z.skin === 'cw3' ? 'sPale' : z.skin === 'cw2' ? 'sFilm2' : 'sFilm';
    const step = lod ? 2 : 1;
    for (let i = 0; i <= nb; i += step) {
      const s = s0 + i * w, up = ragged ? [0, 1.2, 2.6, 0.6, 3.4][Math.floor(hash(id, i, 3) * 5)] : 0;
      sbox(m, fin, f, s - 0.36, a, 0, s + 0.36, b + up, 0.7, lod ? 9 : 13, G * (0.95 + 0.2 * hash(i, id)));
      if (up > 2 && lod === 0 && i < nb) { m.use(L(f, 0.9)); tex(m, z.skin, f, s, b, s + w, b + FH * 0.8, 0.05, [0, 0.1, 1 / 6, 0.3]); }
    }
    for (let j = 0; j <= n; j += lod ? 2 : 1) sbox(m, z.skin === 'cw3' ? 'sConc' : 'sSpand', f, s0, a + j * FH, 0, s1, a + j * FH + 0.8, 0.35, lod ? 1 : 33, G * (z.skin === 'cw3' ? 0.7 : 1.1));
    return;
  }
  const nb = Math.max(1, Math.round(len / (z.skin === 'grid' ? 6.5 : 8.4))), w = len / nb, D = det ? -1.6 : 0;
  for (let i = 0; i < nb; i++) for (let j = 0; j < n; j += 3) {
    const cnt = Math.min(3, n - j), t = openTile(z.skin, hash(id, i, j + z.n0));
    m.use(L(f, det ? 0.9 : 1)); cells(m, t, f, s0 + i * w, a + j * FH, s0 + (i + 1) * w, a + (j + cnt) * FH, D, 1, cnt, i + ox, (i + j + z.n0) % 3);
  }
  if (!det) return;
  const t = z.skin === 'grid' ? 'beige' : 'conc', pw = z.skin === 'grid' ? 0.65 : 0.55;
  for (let i = 0; i <= nb; i++) {
    const s = Math.min(s1 - pw, Math.max(s0 + pw, s0 + i * w));
    texBox(m, t, f, s - pw, a, D, s + pw, b, 0.25, 13, G);
  }
  for (let j = 0; j <= n; j++) texBox(m, t, f, s0, a + j * FH - 0.25, D, s1, a + j * FH + 0.6, 0.1, lod ? 33 : 49, G);
}

/** Quarter-round corner. */
function arc(c: Vec2, q: number, r: number, seg: number): HeroFrame[] {
  const P = (i: number): Vec2 => { const t = (q + i / seg) * Math.PI / 2; return W(c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r); };
  return Array.from({ length: seg }, (_, i) => frameOn(P(seg - i), P(seg - i - 1)));
}

function corner(k: K, c: Vec2, q: number, r: number, z: Zone, det: boolean, id: number) {
  const { m, lod, g } = k, seg = lod === 0 ? 5 : lod === 1 ? 3 : 1, a = g + fl(z.n0), n = z.n1 - z.n0;
  const clad = isClad(z.skin), t = clad ? z.skin : z.skin === 'open' ? 'frame' : z.skin === 'void' ? 'frame' : 'netframe';
  const [cx, cy] = TILES[t];
  const span = clad ? Math.min(cx, Math.max(1, Math.round((r * 1.57) / 3))) : 1;
  const F = arc(c, q, r, seg), O = det ? arc(c, q, r + 0.4, seg) : [];
  F.forEach((f, i) => {
    const u0 = (((id % 2) * 2 * (clad ? 1 : 0)) + (i / seg) * span) / cx, u1 = u0 + span / seg / cx;
    m.use(L(f, z.skin === 'void' ? 0.55 : 1));
    for (let j = 0; j < n; j += cy) {
      const cnt = Math.min(cy, n - j);
      tex(m, t, f, 0, a + j * FH, f.len, a + (j + cnt) * FH, 0, [u0, 0, u1, cnt / cy]);
    }
    if (!det) return;
    const o = O[i], nm = clad ? 'sSpand' : 'sConc';
    for (let j = 0; j <= n; j += lod ? 2 : 1) {
      const h = a + j * FH;
      m.use(sw(nm, G * shade(f.n) * 1.1)).rect(o, 0, h - 0.1, o.len, h + 0.55);
      if (lod === 0) m.use(sw(nm, G * 0.5)).quad(at(f, 0, h - 0.1), at(f, f.len, h - 0.1), at(o, o.len, h - 0.1), at(o, 0, h - 0.1));
    }
    if (clad && lod === 0 && i % 2 === 1) sbox(m, z.skin === 'cw3' ? 'sPale' : 'sFilm', f, -0.25, a, -0.1, 0.25, a + n * FH, 0.7, 13, G);
  });
}

function outline(u0: number, v0: number, u1: number, v1: number, r: number, seg = 3): Vec2[] {
  const out: Vec2[] = [];
  const C: [number, number, number][] = [[u1 - r, v1 - r, 0], [u0 + r, v1 - r, 1], [u0 + r, v0 + r, 2], [u1 - r, v0 + r, 3]];
  for (const [cu, cv, q] of C) for (let i = 0; i <= seg; i++) { const t = (q + i / seg) * Math.PI / 2; out.push(W(cu + Math.cos(t) * r, cv + Math.sin(t) * r)); }
  return orient(out);
}
const centres = (l: Lobe): Vec2[] => [[l.u1 - l.r, l.v1 - l.r], [l.u0 + l.r, l.v1 - l.r], [l.u0 + l.r, l.v0 + l.r], [l.u1 - l.r, l.v0 + l.r]];
// faces adjoining each corner
const ADJ = [[2, 3], [1, 2], [0, 1], [3, 0]];

/** Every frame around a lobe, with whether it is a straight face. */
function around(l: Lobe, e: number, seg: number): { f: HeroFrame; side: number }[] {
  const out: { f: HeroFrame; side: number }[] = [], hide = l.hide ?? [];
  faces(l.u0 - e, l.v0 - e, l.u1 + e, l.v1 + e).forEach((f, i) => {
    if (hide.includes(i)) return;
    const a = at(f, l.r + e, 0), b = at(f, f.len - l.r - e, 0);
    out.push({ f: frameOn([a[0], a[2]], [b[0], b[2]]), side: i });
  });
  centres(l).forEach((c, q) => { if (!ADJ[q].some((s) => hide.includes(s))) for (const f of arc(c, q, l.r + e, seg)) out.push({ f, side: -1 }); });
  return out;
}

function lobe(k: K, l: Lobe, id: number) {
  const { m, lod, g } = k, hide = l.hide ?? [];
  const F = faces(l.u0, l.v0, l.u1, l.v1);
  F.forEach((f, i) => {
    if (hide.includes(i)) return;
    const zs = l.side?.[i] ?? l.zones, near = i === 0 || i === 3;
    zs.forEach((z, q) => {
      const det = lod === 0 ? near || i === 1 : lod === 1 && near, rag = isClad(z.skin) && q < zs.length - 1 && !isClad(zs[q + 1].skin);
      const s0 = l.r, s1 = f.len - l.r, cut = s0 + (s1 - s0) * (z.gap ?? 0);
      if (z.gap) run(k, f, id * 10 + i + 5, s0, cut, { ...z, skin: 'open' }, det, false);
      run(k, f, id * 10 + i, cut, s1, z, det, rag);
    });
  });
  centres(l).forEach((c, q) => {
    if (ADJ[q].some((s) => hide.includes(s))) return;
    const zs = l.side?.[ADJ[q].find((s) => l.side?.[s]) ?? -1] ?? l.zones;
    for (const z of zs) corner(k, c, q, l.r, isClad(z.skin) || z.skin !== 'grid' ? z : { ...z, skin: 'cw2' }, lod === 0 ? q >= 2 || q === 0 : lod === 1 && q >= 2, q + id);
  });
  const top = l.zones[l.zones.length - 1].n1, bot = l.zones[0].n0, R = outline(l.u0, l.v0, l.u1, l.v1, l.r);
  scap(m, 'sRoof', R, g + fl(top));
  if (lod < 2) scap(m, bot > 0 ? 'sTimber' : 'sConcD', R, g + fl(bot), true);
  if (top === NF) screen(k, l, id);
}

/** Segment of the climbing screen that follows one lobe. */
function screen(k: K, l: Lobe, id: number) {
  const { m, lod, g } = k, seg = lod === 0 ? 4 : lod === 1 ? 2 : 1, y0 = g + S0 + (l.lift ?? 0), y1 = g + S1 + (l.lift ?? 0);
  for (const { f } of around(l, 0.3, seg)) { m.use(L(f)); tile(m, 'netband', f, 0, g + TOPF, f.len, y0); }
  for (const { f, side } of around(l, 1.0, seg)) {
    m.use(L(f, 1.0));
    if (side === 0 && l.screen && f.len > 14) tex(m, l.screen, f, 0, y0, f.len, y1);
    else if (side >= 0) tile(m, 'screen', f, 0, y0, f.len, y1);
    else tex(m, 'screen', f, 0, y0, f.len, y1, 0, [0, 0, 0.2, 1]);
    if (lod < 2) {
      m.use(sw('sConcD', G * 0.7)).quad(at(f, 0, y0, -1.2), at(f, f.len, y0, -1.2), at(f, f.len, y0, 0), at(f, 0, y0, 0));
      const a = at(f, f.len, 0, -0.4), b = at(f, 0, 0, -0.4), r = frameOn([a[0], a[2]], [b[0], b[2]]);
      m.use(sw('sConcD', G)).rect(r, 0, y0, r.len, y1);
      m.use(sw('sPale', G)).quad(at(f, 0, y1, 0), at(f, f.len, y1, 0), at(f, f.len, y1, -0.4), at(f, 0, y1, -0.4));
    }
  }
  scap(m, 'sRoof', outline(l.u0, l.v0, l.u1, l.v1, l.r), y1 - 3);
  // netted floors rising behind the screen
  const up = l.above ?? 0;
  if (up > 0) {
    const e = 2.5, inner: Lobe = { ...l, u0: l.u0 + e, v0: l.v0 + e, u1: l.u1 - e, v1: l.v1 - e, r: Math.max(1, l.r - e), hide: [] };
    for (const { f, side } of around(inner, 0, seg)) {
      m.use(L(f));
      if (side >= 0) cells(m, 'netframe', f, 0, y1 - 3, f.len, y1 + up * FH, 0, 0, up + 1, id % 3);
      else tex(m, 'net', f, 0, y1 - 3, f.len, y1 + up * FH, 0, [0, 0, 0.2, 1]);
      if (lod < 2 && side >= 0) for (let j = 1; j <= up; j++) sbox(m, 'sConc', f, 0, y1 + j * FH - 0.5, 0, f.len, y1 + j * FH, 0.4, 33, G);
    }
    scap(m, 'sRoof', outline(inner.u0, inner.v0, inner.u1, inner.v1, inner.r), y1 + up * FH);
  }
  if (lod < 2) {
    const [x, z] = W((l.u0 + l.u1) / 2, l.v0 + 1);
    sprism(m, 'sLamp', [[x - 0.5, z - 0.5], [x + 0.5, z - 0.5], [x + 0.5, z + 0.5], [x - 0.5, z + 0.5]], y1, y1 + 0.7, 1.5);
  }
}

const Z = (n0: number, n1: number, skin: Skin, gap = 0): Zone => ({ n0, n1, skin, gap });

function layout(): Lobe[] {
  const main: Zone[] = GRID ? [Z(0, 6, 'grid'), Z(6, 13, 'cw2'), Z(13, NF, 'open')] : [Z(0, 9, 'cw2'), Z(9, 12, 'cw2', 0.34), Z(12, 15, 'cw2', 0.5), Z(15, NF, 'open')];
  const mainB: Zone[] = GRID ? [Z(0, 6, 'grid'), Z(6, 13, 'cw'), Z(13, NF, 'open')] : [Z(0, 14, 'cw'), Z(14, NF, 'open')];
  return [
    // spine behind the lobes
    { u0: 10, v0: 10, u1: 66, v1: 41, r: 3, zones: [Z(0, 15, 'cw'), Z(15, NF, 'netted')], above: 2 },
    // Anson face, from the left of the frame
    { u0: 59, v0: 8, u1: 73, v1: 25, r: 5, zones: GRID ? [Z(0, 6, 'cw'), Z(6, 8, 'void'), Z(8, 13, 'cw'), Z(13, NF, 'open')] : [Z(0, 11, 'cw'), Z(11, 14, 'open'), Z(14, 16, 'cw'), Z(16, NF, 'netted')], lift: -1.5, above: 3 },
    { u0: 43, v0: 1, u1: 57, v1: 20, r: 4, hide: [2], zones: GRID ? [Z(0, 13, 'cw'), Z(13, NF, 'netted')] : [Z(0, 16, 'cw3'), Z(16, NF, 'netted')], side: GRID ? undefined : { 1: [Z(0, 16, 'cw'), Z(16, NF, 'netted')] }, lift: -0.5, above: 2 },
    { u0: 8, v0: 5, u1: 42, v1: 22, r: 4, zones: main, side: { 1: mainB }, screen: 'sign', above: 1 },
    // Maxwell Road end
    { u0: 56, v0: 27, u1: 71, v1: 44, r: 4.5, zones: [Z(2, 13, 'cw2'), Z(13, NF, 'open')], lift: 0.5 },
    // Shenton Way side
    { u0: 30, v0: 30, u1: 62, v1: 48, r: 4.5, hide: [0], zones: [Z(0, 15, 'cw2'), Z(15, NF, 'open')] },
    { u0: 10, v0: 30, u1: 27, v1: 47, r: 4.5, zones: [Z(0, 8, 'cw'), Z(8, 11, 'void'), Z(11, 16, 'cw3'), Z(16, NF, 'netted')], lift: -1 },
    // lower terraces
    { u0: 12, v0: 38, u1: 40, v1: 60, r: 4, hide: [0], zones: [Z(0, 9, 'cw'), Z(9, 11, 'open')] },
    { u0: 42, v0: 38, u1: 66, v1: 58, r: 4, hide: [0], zones: [Z(0, 6, 'cw2'), Z(6, 8, 'netted')] },
  ];
}

function coreBlock(k: K, u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, t: [string, string]) {
  const { m, g } = k;
  faces(u0, v0, u1, v1).forEach((f, i) => {
    m.use(L(f));
    const s = t[i % 2];
    if (s === 'conc') tile(m, s, f, 0, g + y0, f.len, g + y1); else tex(m, s, f, 0, g + y0, f.len, g + y1);
  });
  scap(m, 'sRoof', ring(u0, v0, u1, v1), g + y1);
}

function core(k: K) {
  const { m, lod, g } = k, u0 = 26, u1 = 52, v0 = 17, v1 = 33;
  coreBlock(k, u0, v0, u1, v1, TOPF, CORE - 8, ['core', 'core2']);
  // climbing formwork with the contractor's sign
  faces(u0 - 0.6, v0 - 0.6, u1 + 0.6, v1 + 0.6).forEach((f, i) => {
    m.use(L(f, 0.95));
    if (i % 2 === 0) tex(m, 'chec', f, 0, g + CORE - 8, f.len, g + CORE); else tile(m, 'screen', f, 0, g + CORE - 8, f.len, g + CORE);
  });
  scap(m, 'sRoof', ring(u0 - 0.6, v0 - 0.6, u1 + 0.6, v1 + 0.6), g + CORE);
  scap(m, 'sConcD', ring(u0 - 0.6, v0 - 0.6, u1 + 0.6, v1 + 0.6), g + CORE - 8, true);
  // stepped shoulders
  coreBlock(k, u0 - 3, v0 - 2.5, u1 + 2, v1 + 2, TOPF, CORE - 22, ['core', 'core2']);
  coreBlock(k, u1 + 2, v0 + 2, u1 + 8, v1 - 2, TOPF, CORE - 28, ['conc', 'core2']);
  coreBlock(k, u0 - 8, v0 + 3, u0 - 3, v1 - 3, TOPF, CORE - 32, ['conc', 'conc']);
  if (lod < 2) {
    const f = faces(u0 - 3, v0 - 2.5, u1 + 2, v1 + 2)[0];
    sbox(m, 'sConc', f, -0.3, g + CORE - 22.5, -0.5, f.len + 0.3, g + CORE - 21.5, 0.8, 49, G);
    for (const s of [0.2, 0.55]) sbox(m, 'sConc', f, f.len * s, g + S1, 0, f.len * s + 1.6, g + CORE - 22, 1.2, 13, G);
    const c = faces(u0, v0, u1, v1)[0];
    sbox(m, 'sCab', c, c.len * 0.36, g + CORE - 17, 0, c.len * 0.36 + 3.4, g + CORE - 14.5, 2.6, 61, G);
    sprism(m, 'sCraneR', ring(40, 24, 41.2, 25.2), g + CORE, g + CORE + 9, G);
  }
}

/** Luffing tower crane. */
function crane(k: K, u: number, v: number, y0: number, top: number, yaw: number, luff: number, paint: string) {
  const { m, lod, g } = k, [x, z] = W(u, v), T = g + top, B = g + y0;
  const dx = Math.cos(yaw), dz = Math.sin(yaw);
  const P = (s: number, h: number, o = 0): Vec3 => [x + dx * s - dz * o, T + h, z + dz * s + dx * o];
  const Q = (s: number, o: number): Vec2 => [P(s, 0, o)[0], P(s, 0, o)[2]];
  const M = sw(paint, G);
  m.use(M);
  if (lod === 0) {
    const r = 1.1, C: Vec2[] = [[-r, -r], [r, -r], [r, r], [-r, r]];
    for (const [a, b] of C) beam(m, [x + a, B, z + b], [x + a, T, z + b], 0.18, 0.18, 3);
    for (let h = B; h < T - 3; h += 3.2) for (let i = 0; i < 4; i++) {
      const [a, b] = C[i], [c, d] = C[(i + 1) % 4];
      beam(m, [x + a, h, z + b], [x + c, h + 3.2, z + d], 0.1, 0.1, 3);
    }
  } else beam(m, [x, B, z], [x, T, z], lod === 1 ? 0.8 : 1.0);
  beam(m, P(-9, 1.2), P(4, 1.2), 1.2);
  sprism(m, 'sConc', [Q(-9, -1.5), Q(-6, -1.5), Q(-6, 1.5), Q(-9, 1.5)], T + 2, T + 5.5, G);
  m.use(M);
  beam(m, P(0, 2), P(-1.5, 13), 0.5, 0.3);
  if (lod < 2) beam(m, P(-6, 2), P(-1.5, 13), 0.3);
  const len = 52, tip = P(2 + Math.cos(luff) * len, 2.5 + Math.sin(luff) * len);
  beam(m, P(2, 2.5), tip, 0.8, 0.35, lod === 2 ? 3 : 4);
  if (lod === 0) {
    beam(m, P(-1.5, 13), tip, 0.1, 0.1, 3);
    sprism(m, 'sCab', [Q(1.5, 1.2), Q(4, 1.2), Q(4, 3), Q(1.5, 3)], T + 2.4, T + 4.8, G);
  }
  if (lod < 2) {
    // work lamps along the jib
    for (const s of [0.1, 0.45, 0.8]) {
      const p = P(2 + Math.cos(luff) * len * s, 2.5 + Math.sin(luff) * len * s - 1);
      sprism(m, 'sLamp', [[p[0] - 0.5, p[2] - 0.5], [p[0] + 0.5, p[2] - 0.5], [p[0] + 0.5, p[2] + 0.5], [p[0] - 0.5, p[2] + 0.5]], p[1] - 0.8, p[1], 1.5);
    }
    sprism(m, 'sRed', [[tip[0] - 0.5, tip[2] - 0.5], [tip[0] + 0.5, tip[2] - 0.5], [tip[0] + 0.5, tip[2] + 0.5], [tip[0] - 0.5, tip[2] + 0.5]], tip[1], tip[1] + 1, 1.5);
  }
}

/** Hoist mast and loading decks on the Anson face. */
function extras(k: K) {
  const { m, lod, g } = k;
  if (lod === 2) return;
  const f = faces(8, 5, 42, 22)[0];
  const s = f.len * 0.8;
  sbox(m, 'sCraneR', f, s - 0.45, g, 1.2, s + 0.45, g + TOPF + 2, 2.1, 13, G);
  if (lod === 0) for (let h = BASE; h < TOPF; h += FH * 2) sbox(m, 'sConcD', f, s - 1.5, g + h, 0, s + 1.5, g + h + 0.3, 2.2, 49, G);
  sbox(m, 'sCraneR', f, s + 0.6, g + 52, 0.8, s + 3.6, g + 55, 2.8, 61, G * 1.1);
  sbox(m, 'sCraneR', f, s - 3.6, g + 30, 0.8, s - 0.6, g + 33, 2.8, 61, G * 1.1);
  const decks: [number, number, string][] = GRID ? [[0.3, 14, 'sCab'], [0.6, 16, 'sDeck'], [0.45, 4, 'sDeck'], [0.25, 9, 'sConcD']] : [[0.3, 15, 'sDeck'], [0.55, 17, 'sDeck'], [0.25, 10, 'sDeck'], [0.4, 13, 'sCab']];
  for (const [c, n, mat] of decks) {
    const q = f.len * c, h = g + fl(n);
    sbox(m, mat, f, q - 2.2, h, -1, q + 2.2, h + 1.1, 4.2, 61, G * 0.8);
  }
  const e = faces(43, 1, 57, 20)[0];
  sbox(m, 'sCab', e, 5, g + fl(GRID ? 14 : 16), -1, 9.5, g + fl(GRID ? 14 : 16) + 1.4, 3.5, 61, G * 0.8);
}

const SITE: Vec2[] = [[-704.4, 807.3], [-703.4, 809.8], [-645, 855.5], [-638.2, 855.6], [-635.8, 854.4], [-575.9, 783.2], [-574.9, 778.8], [-575.5, 774.5], [-577.3, 771.8], [-630.4, 730.4], [-635.6, 730.2], [-639.3, 731.5], [-642.4, 733.8], [-704.1, 803.9]];

function ground(k: K) {
  const { m, lod, g } = k, R = orient(SITE);
  scap(m, 'sConcD', R, g + 0.15);
  R.forEach((a, i) => {
    const f = frameOn(a, R[(i + 1) % R.length]);
    m.use(L(f, 0.8)); tile(m, 'hoard', f, 0, g - 1, f.len, g + 6);
    if (lod < 2) m.use(sw('sConcD')).rect(frameOn(R[(i + 1) % R.length], a), 0, g, f.len, g + 6, -0.2);
  });
  const r = [10, 6, 70, 58] as [number, number, number, number];
  faces(...r).forEach((f, i) => {
    m.use(lit(G)); tile(m, 'site', f, 0, g, f.len, g + BASE, lod < 2 ? -5 : 0);
    if (lod === 2) return;
    const n = Math.round(f.len / 9);
    for (let c = 0; c <= n; c++) { const s = (c / n) * (f.len - 1.6); texBox(m, 'conc', f, s, g, -1.6, s + 1.6, g + BASE, 0, 13, G); }
    if (i === 0 || i === 3) {
      const y = g + BASE - 3;
      m.use(L(f));
      texQuad(m, 'net', [at(f, 0, y, 0), at(f, f.len, y, 0), at(f, f.len, y + 2.5, 4.5), at(f, 0, y + 2.5, 4.5)]);
      m.use(L(f, 0.6));
      texQuad(m, 'net', [at(f, 0, y + 2.5, 4.5), at(f, f.len, y + 2.5, 4.5), at(f, f.len, y, 0), at(f, 0, y, 0)]);
    }
    sbox(m, 'sConc', f, -2, g + BASE - 1.2, -6, f.len + 2, g + BASE, 2, 49, G);
  });
  if (lod < 2) scap(m, 'sConcD', ring(8, 4, 72, 60), g + BASE - 1.1, true, 0.6);
}

export function skywaters(k: K) {
  ground(k);
  layout().forEach((l, i) => lobe(k, l, i + 1));
  core(k); extras(k);
  crane(k, 50, 15, TOPF, CORE + 12, -0.6, 1.3, 'sCrane');
  crane(k, 25, 34, TOPF, CORE + 6, 2.5, 1.2, 'sCrane');
  crane(k, 75.5, 27, 0, S1 + 22, -2.4, 1.3, 'sCraneY');
  }
