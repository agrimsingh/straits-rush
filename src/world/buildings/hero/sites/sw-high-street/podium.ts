// Upper podium: white clad bands, a deep louvred car-park zone, frosted green corner glazing and ribbon windows.
// The lower band stands forward of the car-park zone and wraps over the edges of the tower glass.
import type { HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import type { Vec2 } from '../../../core/types';
import { at, bbox, blades, BOX, cassettes, cylAt, extrude, F, flat, hash, louvres, rectRing, ring, side } from './kit';
import { GLASS_G, GLASS_P, H, M, PL, S, vary } from './look';
import type { C } from './look';

const CL = [0, 1, 2, 3, 4, 5].map((i) => vary(M.clad, 30 + i, 0.022));
const CW = [0, 1, 2, 3].map((i) => vary(M.sill, 40 + i, 0.022));
const GREEN: HeroWindow = { room: 'office-open', tint: GLASS_G, lit: 0.6, kelvin: 6500, reflect: 0.6, blind: 0.6, depth: 3, seed: 61, frameColor: '#7d8c86', photo: 'green' };
const BLADES = [0, 1, 2].map((i) => vary(M.blade, 50 + i, 0.03));

/** Depths of the three tiers from the podium line. */
const LO = 0.55, MID = -0.7, UP = -0.15;

interface Zone {
  /** green glazing spans */
  green: [number, number][];
  /** green glazing that runs down to the soffit */
  drop?: boolean;
  /** lower ribbon spans */
  rib: [number, number][];
  curtains?: boolean;
  /** how far the lower band runs past each end of the frame */
  ext?: [number, number];
  /** ends that meet another face at an outside corner */
  corner?: [boolean, boolean];
  /** vertical glazed bays of the entrance block */
  bays?: [number, number][];
  cheap?: boolean; id: number;
}
const near = (c: C, z: Zone) => !c.lod && !z.cheap;
const deep = (c: C, z: Zone) => c.lod < 2 && !z.cheap;

function clad(c: C, z: Zone, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, worn = false) {
  if (s1 - s0 < 0.02 || h1 - h0 < 0.02) return;
  if (!near(c, z)) { c.m.use(worn ? M.sill : M.clad); c.m.rect(f, s0, h0, s1, h1, d); return; }
  cassettes(c.m, f, s0, h0, s1, h1, d, 2.4, 1.6, worn ? CW : CL, M.joint, z.id * 100 + Math.round(s0 + h0 * 7));
}

/** Projecting ledge with a dusty top and a shaded underside. */
function ledge(c: C, z: Zone, f: HeroFrame, s0: number, s1: number, y: number, d: number, o = 0.28) {
  if (!deep(c, z) || s1 - s0 < 0.1) return;
  const m = c.m;
  m.use(M.trim);
  if (c.lod) { m.box(f, s0, y - 0.14, d, s1, y + 0.13, d + o - 0.02, 49); return; }
  m.use({ ...M.trim, ao: 0.75 }); extrude(m, f, s0, s1, [[d - 0.08, y - 0.16], [d + o - 0.04, y - 0.14]]);
  m.use(M.trim);
  extrude(m, f, s0, s1, [[d + o - 0.04, y - 0.14], [d + o, y - 0.1], [d + o, y + 0.08], [d + o - 0.05, y + 0.13]], true);
  m.use(M.dust); extrude(m, f, s0, s1, [[d + o - 0.05, y + 0.13], [d - 0.08, y + 0.16]]);
}

function ribbon(c: C, z: Zone, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, D: number, share: number, curtains = false) {
  const m = c.m, L = s1 - s0, n = Math.max(1, Math.round(L / 1.5)), w = L / n, hk = Math.round(h0);
  const base: HeroWindow = { room: 'office', tint: GLASS_P, lit: 0.4, kelvin: 4200, reflect: 0.5, photo: 'ribbon' };
  const d = deep(c, z) ? D - 0.4 : D;
  if (deep(c, z)) { m.use(M.reveal); m.reveal(f, s0, h0, s1, h1, d, D); }
  if (!near(c, z)) { m.pane(f, s0, h0, s1, h1, d, { ...base, room: curtains ? 'hotel' : 'office', blind: curtains ? 0.6 : 0.25, cell: [w * 3, h1 - h0], litShare: share, bars: [3, 1], frameColor: '#8a8e90', seed: z.id }); return; }
  for (let i = 0; i < n; i += 3) {
    const e = Math.min(n, i + 3), on = hash(z.id, Math.floor(i / 6), hk) < share, r = hash(z.id, i, hk + 5), q = hash(i, z.id, hk + 3);
    const curt = curtains && q < 0.6;
    m.pane(f, s0 + i * w, h0, s0 + e * w, h1, d, {
      ...base, room: curt ? 'hotel' : q < 0.75 ? 'office' : 'office-open', lit: on ? +(0.28 + hash(i, z.id, 8) * 0.25).toFixed(2) : 0,
      kelvin: [3400, 4000, 4600, 5200][Math.floor(hash(Math.floor(i / 6), z.id, 2) * 4)],
      blind: curt ? +(0.85 + r * 0.15).toFixed(2) : r < 0.5 ? 0 : +(0.2 + (r - 0.5) * 1.2).toFixed(2), seed: z.id * 500 + i + hk * 100,
    });
  }
  m.use(M.frameLite);
  for (let i = 0; i <= n; i++) { const s = s0 + i * w; m.box(f, Math.max(s0, s - 0.045), h0, d, Math.min(s1, s + 0.045), h1, d + 0.1, 13); }
  m.box(f, s0, h0, d, s1, h0 + 0.08, d + 0.09, 17); m.box(f, s0, h1 - 0.08, d, s1, h1, d + 0.09, 33);
}

function green(c: C, z: Zone, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number) {
  const m = c.m, n = Math.max(1, Math.round((s1 - s0) / 2.2)), w = (s1 - s0) / n, rows = Math.max(2, Math.round((h1 - h0) / 1.5)), p = (h1 - h0) / rows;
  if (!near(c, z)) { m.pane(f, s0, h0, s1, h1, d, { ...GREEN, bars: [n, rows] }); return; }
  const mid = h0 + Math.floor(rows / 2) * p;
  m.pane(f, s0, h0, s1, mid, d, { ...GREEN, lit: 0.65, seed: 60 + z.id * 3 });
  m.pane(f, s0, mid, s1, h1, d, { ...GREEN, lit: 0.55, seed: 61 + z.id * 3 });
  // joint seals and spider fixings
  m.use(S('paint', '#5e6c66', { rough: 0.6 }));
  for (let i = 1; i < n; i++) m.box(f, s0 + i * w - 0.02, h0, d, s0 + i * w + 0.02, h1, d + 0.02, 13);
  for (let k = 1; k < rows; k++) m.box(f, s0, h0 + k * p - 0.02, d, s1, h0 + k * p + 0.02, d + 0.025, 49);
  m.use(M.steel);
  for (let i = 1; i < n; i++) for (let k = 1; k < rows; k++) m.box(f, s0 + i * w - 0.08, h0 + k * p - 0.08, d, s0 + i * w + 0.08, h0 + k * p + 0.08, d + 0.08, 61);
  m.use(M.frameLite); m.box(f, s0, h1 - 0.1, d, s1, h1, d + 0.1, 33); m.box(f, s0, h0, d, s1, h0 + 0.1, d + 0.1, 17);
}

function louvreBank(c: C, z: Zone, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number) {
  const m = c.m, L = s1 - s0;
  if (L < 0.5) return;
  if (c.lod === 2 || z.cheap) { m.use(M.louvre); m.rect(f, s0, h0, s1, h1, d); return; }
  const n = Math.max(1, Math.round(L / 3)), back = d - 1.2;
  m.use(M.void); m.rect(f, s0, h0, s1, h1, back);
  m.use({ ...M.soffit, ao: 0.6 }); m.reveal(f, s0, h0, s1, h1, back, d);
  if (c.lod) { m.use(M.blade); louvres(m, f, s0, h0, s1, h1, d, 0.75, 0.4); return; }
  // a few car-park tubes and columns behind the blades
  m.use(M.lampCool);
  for (let s = s0 + 3, i = 0; s < s1 - 3; s += 7, i++) for (const y of [h0 + 2.4, h1 - 0.6]) if (hash(z.id, i, Math.round(y)) < 0.45) m.rect(f, s, y, s + 1.6, y + 0.14, back + 0.05);
  m.use({ ...M.wall, ao: 0.6 });
  for (let s = s0 + 4; s < s1 - 2; s += 8) m.box(f, s - 0.35, h0, back, s + 0.35, h1, d - 0.5, 13);
  m.box(f, s0, (h0 + h1) / 2 - 0.3, back, s1, (h0 + h1) / 2 + 0.2, d - 0.45, 49);
  for (let i = 0; i < n; i++) {
    m.use(BLADES[Math.floor(hash(z.id, i, 17) * 3)]);
    blades(m, f, s0 + (L * i) / n, h0, s0 + (L * (i + 1)) / n, h1, d, 0.36, 0.3);
  }
  m.use(M.frame);
  for (let i = 1; i < n; i++) { const s = s0 + (L * i) / n; m.box(f, s - 0.06, h0, d - 0.4, s + 0.06, h1, d + 0.06, 13); }
}

/** Tall glazed bay of the entrance block. */
function tallBay(c: C, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, D: number, i: number) {
  const m = c.m, n = 8, p = (h1 - h0) / n;
  const w: HeroWindow = { room: 'office-open', tint: '#66786f', lit: i % 2 ? 0.3 : 0.15, kelvin: 4500, reflect: 0.6, blind: 0.3, seed: 90 + i, photo: 'ribbon' };
  if (c.lod === 2) { m.pane(f, s0, h0, s1, h1, D, { ...w, bars: [1, n], frameColor: '#8a8e8e' }); return; }
  const d = D - 0.6;
  m.use(M.reveal); m.reveal(f, s0, h0, s1, h1, d, D);
  if (c.lod) { m.pane(f, s0, h0, s1, h1, d, { ...w, bars: [1, n], frameColor: '#8a8e8e' }); return; }
  for (let k = 0; k < n / 2; k++) m.pane(f, s0, h0 + k * 2 * p, s1, h0 + (k + 1) * 2 * p, d, { ...w, lit: hash(i, k, 3) < 0.5 ? 0.3 : 0, blind: +(0.2 + hash(i, k, 4) * 0.5).toFixed(2), seed: 90 + i * 10 + k });
  m.use(M.frameLite);
  for (let k = 1; k < n; k++) m.box(f, s0, h0 + k * p - 0.06, d, s1, h0 + k * p + 0.06, d + 0.15, 49);
  for (const s of [s0 + 0.05, s1 - 0.05]) m.box(f, s - 0.05, h0, d, s + 0.05, h1, d + 0.12, 13);
}

/** Complement of spans within [a, b]. */
function gaps(a: number, b: number, sp: [number, number][]) {
  const out: [number, number][] = []; let s = a;
  for (const [x, y] of sp.slice().sort((p, q) => p[0] - q[0])) { if (x > s + 0.01) out.push([s, x]); s = y; }
  if (b > s + 0.01) out.push([s, b]);
  return out;
}

function facade(c: C, f: HeroFrame, z: Zone) {
  const m = c.m, g = c.g, L = f.len, y = (h: number) => g + h;
  const end = z.bays ? z.bays[0][0] - 1.2 : L;
  const dp = deep(c, z), lo = dp || z.ext ? LO : 0, mid = dp ? MID : 0, up = dp ? UP : 0;
  const [k0, k1] = dp ? z.corner ?? [true, true] : [false, false];
  const [e0, e1] = z.ext ?? [0, 0];
  // span of a tier at depth d, carried round outside corners
  const span = (d: number): [number, number] => [k0 ? -d : 0, k1 && !z.bays ? end + d : end];
  const dropped = z.drop ? z.green : [];

  // lower band with its ribbon
  const a0 = (k0 ? -lo : 0) - e0, a1 = (k1 && !z.bays ? end + lo : end) + e1;
  for (const [a, b] of gaps(a0, a1, dropped)) {
    const ribs = z.rib.filter(([p, q]) => p >= a && q <= b);
    clad(c, z, f, a, y(H.soffit), b, y(H.rib0), lo, true);
    for (const [p, q] of ribs) ribbon(c, z, f, p, y(H.rib0), q, y(H.rib1), lo, 0.3, z.curtains);
    for (const [p, q] of gaps(a, b, ribs)) clad(c, z, f, p, y(H.rib0), q, y(H.rib1), lo);
    clad(c, z, f, a, y(H.rib1), b, y(H.lv0), lo, true);
    ledge(c, z, f, a, b, y(H.rib0) - 0.14, lo); ledge(c, z, f, a, b, y(H.rib1) + 0.14, lo); ledge(c, z, f, a, b, y(H.lv0) - 0.14, lo, 0.22);
    if (lo > 0) {
      m.use(M.dust); flat(m, f, a, b, mid - 0.1, lo, y(H.lv0));
      m.use(M.soffit); flat(m, f, a, b, -0.1, lo, y(H.soffit), true);
      m.use(M.clad);
      if (a > a0 || !k0) side(m, f, a, y(H.soffit), y(H.lv0), a > a0 || !e0 ? mid : 0.2, lo, -1);
      if (b < a1 || !k1) side(m, f, b, y(H.soffit), y(H.lv0), b < a1 || !e1 ? mid : 0.2, lo, 1);
    }
  }
  // middle zone
  const [m0, m1] = span(mid);
  const fit = (s: number) => (s <= 0.01 ? m0 : s >= end - 0.01 ? m1 : s);
  for (const [a, b] of z.green) green(c, z, f, fit(a), y(z.drop ? H.soffit : H.lv0), fit(b), y(H.lv1), mid);
  for (const [a, b] of gaps(0, end, z.green)) {
    louvreBank(c, z, f, a, y(H.lv0), b, y(H.lv1), mid);
    if (dp) for (const s of [a, b]) if (s > 0.01 && s < end - 0.01) { m.use(M.clad); m.box(f, s - 0.15, y(H.lv0), mid - 0.3, s + 0.15, y(H.lv1), mid + 0.25, 13); }
  }
  // upper band
  const [u0, u1] = span(up);
  if (dp) { m.use(M.soffit); flat(m, f, u0, u1, mid - 0.1, up, y(H.lv1), true); }
  clad(c, z, f, u0, y(H.lv1), u1, y(H.top0), up, true);
  ribbon(c, z, f, u0 + 0.4, y(H.top0), u1 - 0.4, y(H.top1), up, 0.22);
  clad(c, z, f, u0, y(H.top0), u0 + 0.4, y(H.top1), up); clad(c, z, f, u1 - 0.4, y(H.top0), u1, y(H.top1), up);
  ledge(c, z, f, u0, u1, y(H.top0) - 0.14, up); ledge(c, z, f, u0, u1, y(H.top1) + 0.14, up, 0.2);
  clad(c, z, f, u0, y(H.top1), u1, y(H.para), up);
  if (dp && !k0) { m.use(M.clad); side(m, f, 0, y(H.lv0), y(H.para), mid - 1.3, up, -1); }
  if (dp && !k1) { m.use(M.clad); side(m, f, end, y(H.lv0), y(H.para), mid - 1.3, up, 1); }
  if (z.bays) {
    const b0 = y(H.soffit) + 0.8, b1 = y(H.top1) + 0.4, E = L + (k1 ? lo : 0);
    clad(c, z, f, end, y(H.soffit), E, b0, lo, true); clad(c, z, f, end, b1, E, y(H.para), lo);
    z.bays.forEach(([a, b], i) => tallBay(c, f, a, b0, b, b1, lo, i));
    for (const [a, b] of gaps(end, E, z.bays)) {
      clad(c, z, f, a, b0, b, b1, lo);
      if (dp) { m.use(CL[1]); if (c.lod) m.box(f, a + 0.1, b0, lo, b - 0.1, b1, lo + 0.35, 61); else bbox(m, f, a + 0.1, b0, lo, b - 0.1, b1, lo + 0.35, 0.05); }
    }
    if (dp) { m.use(M.clad); side(m, f, end, y(H.lv0), y(H.para), mid - 1.3, lo, -1); m.use(M.soffit); flat(m, f, end, E, -0.1, lo, y(H.soffit), true); m.use(M.dust); flat(m, f, end, E, -0.6, lo, y(H.para)); }
  }
  // parapet coping and inner face
  const inner = dp ? -0.7 : -0.4;
  m.use(M.trim);
  if (c.lod === 2 || z.cheap) flat(m, f, 0, L, -0.4, 0, y(H.para));
  else if (c.lod) m.box(f, u0, y(H.para) - 0.15, inner, u1, y(H.para) + 0.1, up + 0.13, 49);
  else { extrude(m, f, u0, u1, [[up - 0.05, y(H.para) - 0.18], [up + 0.15, y(H.para) - 0.15], [up + 0.15, y(H.para) + 0.05], [up + 0.08, y(H.para) + 0.12]]); m.use(M.dust); flat(m, f, u0, u1, inner, up + 0.08, y(H.para) + 0.12); }
  m.use(M.wall); m.quad(at(f, L, y(H.roof), inner), at(f, 0, y(H.roof), inner), at(f, 0, y(H.para) + 0.1, inner), at(f, L, y(H.para) + 0.1, inner));
}

/** Box on the roof in grid coordinates. */
function rbox(m: HeroMesh, u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, s: HeroSurface, top: HeroSurface = M.roof) {
  const r = rectRing(u0, v0, u1, v1); m.use(s); m.prism(r, y0, y1, false); m.use(top); m.cap(r, y1);
}

function roof(c: C) {
  const m = c.m, y = c.g + H.roof, { u0, u1, v0, v1, gu0, gu1, cv1 } = PL;
  const pts: Vec2[] = [[u0, v1], [gu0, v1], [gu0, cv1], [gu1, cv1], [gu1, v1], [u1, v1], [u1, v0], [u0, v0]];
  m.use(M.roof); m.cap(ring(pts), y);
  // stair houses
  rbox(m, 62, -12, 68, -7, y, y + 3, M.wall); rbox(m, 84, -36, 90, -30, y, y + 3.2, M.wall); rbox(m, 6, -40, 11, -35, y, y + 3, M.wall);
  // cooling plant at the rear
  rbox(m, 56, -46, 76, -38, y, y + 3.6, M.louvreLite);
  rbox(m, 26, -44, 44, -36, y, y + 3, M.sheet, M.sheet);
  for (const [u, v] of [[60, -42], [66, -42], [72, -42]]) { m.use(M.plant); cylAt(m, F(u, v, u + 1, v), 0, 0, 2.2, y + 3.6, y + 5.6, c.lod ? 8 : 14); if (!c.lod) { m.use(M.plantDark); cylAt(m, F(u, v, u + 1, v), 0, 0, 1.7, y + 5.6, y + 5.7, 14); } }
  if (c.lod) return;
  // roof parking bays
  m.use(S('paint', '#c8c6bc', { wear: 0.6 }));
  for (let u = 56; u < 94; u += 2.6) for (const v of [-30, -20]) { const f = F(u, v, u + 0.12, v); flat(m, f, 0, 0.12, 0, 5, y + 0.03); }
  // doors, canopies and condensers on the stair houses
  for (const [u, v] of [[62, -7], [84, -30], [6, -35]]) {
    const f = F(u, v, u + 5, v);
    m.use(M.foot); m.rect(f, 0, y, 5, y + 0.5, 0.02);
    m.use(M.plantDark); m.box(f, 2, y, 0, 3.1, y + 2.2, 0.06, 13);
    m.use(M.trim); m.box(f, 1.7, y + 2.4, 0, 3.4, y + 2.5, 0.7, BOX);
    for (const s of [0.4, 3.7]) { m.use(M.plant); m.box(f, s, y + 0.2, 0.1, s + 0.9, y + 0.9, 0.5, 29); m.use(M.acGrill); m.rect(f, s + 0.1, y + 0.3, s + 0.65, y + 0.8, 0.52); }
  }
  for (let i = 0; i < 14; i++) {
    const u = 56 + (i % 7) * 1.6, v = -35 + Math.floor(i / 7) * 1.4;
    rbox(m, u, v, u + 1.1, v + 0.8, y, y + 1.1, vary(M.plant, 200 + (i % 4), 0.03), M.acGrill);
  }
  rbox(m, 51, -24, 60, -23.2, y + 0.3, y + 1.0, M.plant, M.plant);
  rbox(m, 30, -36, 31, -30.6, y + 0.3, y + 1.1, M.plant, M.plant);
  // wheel stops
  m.use(M.dust);
  for (let u = 56.5; u < 92; u += 2.6) for (const v of [-29.5, -19.5]) m.box(F(u, v, u + 1.6, v), 0, y, 0, 1.6, y + 0.12, 0.2, 29);
}

export function podium(c: C) {
  const m = c.m, g = c.g, { u0, u1, v0, v1, gu0, gu1, cv1 } = PL;
  const fw = F(u0, v1, gu0 - 0.4, v1), fe = F(gu1 + 0.4, v1, u1, v1), east = F(u1, v1, u1, v0), rear = F(u1, v0, u0, v0), west = F(u0, v0, u0, v1);
  // The lower band covers the outer four bays of the tower glass on each side.
  const ov = 0.4 + 5;
  facade(c, fw, { id: 1, green: [[0, 10]], rib: [[18.8 - u0, fw.len + ov - 0.4]], ext: [0, ov], corner: [true, false] });
  facade(c, fe, { id: 2, green: [[fe.len - 11, fe.len]], drop: true, rib: [[0.4 - ov, 75 - gu1 - 0.4]], curtains: true, ext: [ov, 0], corner: [false, true] });
  facade(c, east, { id: 3, green: [[0, 10]], drop: true, rib: [[12, 33]], bays: [[36, 38.4], [40.2, 44.4], [46, 48]], corner: [true, false] });
  facade(c, west, { id: 4, green: [[west.len - 9, west.len]], rib: [[6, west.len - 6]], corner: [false, true] });
  facade(c, rear, { id: 5, green: [], rib: [[8, 40], [56, 90]], cheap: true });
  m.use(M.clad);
  if (c.lod < 2) {
    // close the rear corners and the returns beside the tower slab
    side(m, rear, 0, g + H.soffit, g + H.para, -2, 0, 1); side(m, rear, rear.len, g + H.soffit, g + H.para, -2, 0, -1);
    m.rect(rear, -LO - 0.35, g + H.soffit, 0, g + H.para, 0); m.rect(rear, rear.len, g + H.soffit, rear.len + LO, g + H.lv0, 0);
    side(m, fw, fw.len, g + H.soffit, g + H.para, cv1, MID, 1); side(m, fe, 0, g + H.soffit, g + H.para, cv1, MID, -1);
  } else {
    side(m, fw, fw.len, g + H.soffit, g + H.para, cv1, 0, 1); side(m, fe, 0, g + H.soffit, g + H.para, cv1, 0, -1);
  }
  // soffit of the overhang
  m.use(M.soffit); m.cap(rectRing(u0, v0, u1, v1), g + H.soffit, true);
  roof(c);
}
