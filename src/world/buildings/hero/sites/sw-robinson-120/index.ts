// 120 Robinson Road (2006): a teal-banded glass office tower over an open colonnade on McCallum Street.
import { at, defineHero, frameOn } from '../../api';
import type { HeroCtx, HeroBuilding, HeroFrame, HeroMesh, HeroSurface } from '../../api';
import { orient } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';

// Local plan: u runs north-east away from McCallum Street, v runs south-east toward Robinson Road.
const O: Vec2 = [-500.5, 429.0];
const U: Vec2 = [0.5196299, -0.8543915], V: Vec2 = [0.8543915, 0.5196299];
const W = (u: number, v: number): Vec2 => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
const P = (u: number, y: number, v: number): Vec3 => { const q = W(u, v); return [q[0], y, q[1]]; };
const ring = (u0: number, v0: number, u1: number, v1: number): Vec2[] => [W(u0, v0), W(u1, v0), W(u1, v1), W(u0, v1)];
const frames = (r: Vec2[]): HeroFrame[] => { const o = orient(r); return o.map((a, i) => frameOn(a, o[(i + 1) % o.length])); };
const local = (p: Vec2): Vec2 => { const x = p[0] - O[0], z = p[1] - O[1]; return [x * U[0] + z * U[1], x * V[0] + z * V[1]]; };
const mid = (f: HeroFrame): Vec2 => { const c = at(f, f.len / 2, 0); return local([c[0], c[2]]); };

const G = 4, SOF = 4.6, FH = 3.6, SP = 1.6, NF = 14, TOP = SOF + NF * FH, ROOF = 57.6;
const BAY = -2.7, B0 = 4.6, B1 = 26.5, LEN = 20, DEP = 28.5;
const PLAN: Vec2[] = [[0, 0], [0, B0], [BAY, B0], [BAY, B1], [0, B1], [0, DEP], [LEN, DEP], [LEN, 0]].map(([u, v]) => W(u, v));
const TEAL: Hex = '#2a6a6a', WARM: Hex = '#ffd8ac', COOL: Hex = '#e4ecf0';

const S = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
const T = (tile: string, tint: Hex, glow: number, glowColor: Hex = COOL, o: Partial<HeroSurface> = {}): HeroSurface =>
  S('paint', tint, { sculpt: tile, wear: 0, weather: 0, bounce: 0.4, glow, glowColor, ...o });
const M = {
  mull: S('aluminium', '#7e888a', { rough: 0.4, metal: 0.4, detail: 0.1, bounce: 0.35, glow: 0.02, glowColor: '#dfeef0' }),
  trim: S('aluminium', '#b4b8ba', { rough: 0.4, metal: 0.3, detail: 0.1, bounce: 0.4, glow: 0.03, glowColor: '#e8f0f4' }),
  clad: S('paint', '#8e8a86', { sculpt: 'clad', wear: 0, bounce: 0.45, glow: 0.08, glowColor: '#f0e8e0' }),
  plaster: S('plaster', '#a8a6a2', { rough: 0.8, detail: 0.3, bounce: 0.45, glow: 0.06, glowColor: '#f0e8e0' }),
  white: S('panel', '#c4c7c7', { rough: 0.5, bounce: 0.4, glow: 0.05, glowColor: '#e8eef4' }),
  col: S('aluminium', '#969a9e', { rough: 0.35, metal: 0.45, detail: 0.15, bounce: 0.45, glow: 0.03, glowColor: '#e8ecf0' }),
  joint: S('paint', '#4c4e50', { rough: 0.7, detail: 0 }),
  soffit: S('panel', '#8e8e8c', { rough: 0.7, bounce: 0.55, glow: 0.06, glowColor: '#f0e4d8' }),
  pave: S('paving', '#807e7c', { rough: 0.75, wear: 0.4, bounce: 0.5 }),
  door: S('paint', '#74726e', { rough: 0.6, detail: 0.2, bounce: 0.4, glow: 0.05, glowColor: WARM }),
  dark: S('paint', '#24282a', { rough: 0.8, detail: 0.1, bounce: 0.3 }),
  frame: S('steel-dark', '#2e3234', { rough: 0.4, metal: 0.5, bounce: 0.3 }),
  esc: S('steel-brushed', '#8a8480', { rough: 0.35, metal: 0.5, detail: 0.5, bounce: 0.45, glow: 0.05, glowColor: '#f0e8e4' }),
  under: S('panel', '#4a4846', { rough: 0.6, bounce: 0.35, joints: [1.2, 0, 0.02, 0.6] }),
  bal: S('glass-clear', '#5a6468', { screen: 0.4, rough: 0.2 }),
  red: S('emissive', '#ff5040', { glow: 1.0, glowColor: '#ff3a2a' }),
  blue: S('paint', '#2450b0', { rough: 0.4, detail: 0.1, glow: 0.2, glowColor: '#6a90ff' }),
  blueLit: S('emissive', '#dfe8ff', { glow: 0.5, glowColor: '#cfe0ff' }),
  hall: S('paint', '#c8ccc8', { rough: 0.7, detail: 0.1, indoor: 0.6, glow: 0.3, glowColor: '#eef4f0' }),
  lamp: S('emissive', '#fff0dc', { glow: 1.4, glowColor: WARM }),
  // Tinted glazing over the modelled interiors.
  glaze: S('glass-clear', '#a8d0cc', { rough: 0.06, transmit: '#a4b8b6' }),
  ceil: S('paint', '#6c7272', { rough: 0.8, detail: 0.1, indoor: 0.5, glow: 0.12, glowColor: '#e8ece8' }),
  wallIn: S('paint', '#565c5c', { rough: 0.8, detail: 0.1, indoor: 0.5, glow: 0.1, glowColor: '#e8ece8' }),
  wallLit: S('paint', '#9a9890', { rough: 0.8, detail: 0.1, indoor: 0.5, glow: 0.45, glowColor: '#f4eadc' }),
  desk: S('paint', '#4a504e', { rough: 0.7, detail: 0.1, indoor: 0.5, glow: 0.2, glowColor: '#f0e8e0' }),
  strip: S('emissive', '#f4f0e8', { glow: 1.1, glowColor: '#fff2e0' }),
  dot: S('emissive', '#f4f0e8', { glow: 0.8, glowColor: '#fff2e0' }),
  frost: S('paint', '#4a5858', { rough: 0.5, detail: 0, bounce: 0.4, glow: 0.1, glowColor: '#d8e8e4' }),
  scrFar: S('paint', '#80848a', { rough: 0.6, detail: 0, bounce: 0.4, glow: 0.06, glowColor: COOL }),
  roof: S('roof', '#7a7c7c'),
  plant: S('louvre', '#8a8e90'),
};
const span = (i: number) => T(`sp${i % 2}`, TEAL, 0.3, '#d8f0ec');
const whole = T('f0', TEAL, 0.4);
const dim = (i: number) => T(`d${i % 2}`, '#2c4a4c', 0.5);
const lit = (i: number) => T(`l${i % 2}`, '#8a8a84', 0.6, '#fff4e8');
const mesh = (on: boolean) => T(on ? 'scr1' : 'scr0', '#80848a', 0.25, '#f0ece4');

const hash = (a: number, b: number, c = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return x - Math.floor(x); };
interface K { m: HeroMesh; lod: number }
const y = (h: number) => G + h;

/** A strip of a repeating tile over bays a..b of n, its bays lined up with the modelled ones. */
function strip(k: K, f: HeroFrame, h0: number, h1: number, n: number, off = 0, a = 0, b = n, d = 0) {
  const w = f.len / n, u0 = (off + a) * 1.5, u1 = (off + b) * 1.5, N: Vec3 = [f.n[0], 0, f.n[1]];
  k.m.raw([at(f, a * w, y(h0), d), at(f, b * w, y(h0), d), at(f, b * w, y(h1), d), at(f, a * w, y(h1), d)], [N, N, N, N], [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], [0, 1, 2, 0, 2, 3]);
}

type Face = 'front' | 'return' | 'side' | 'rear';
/** Bays [a, b) of storey i covered by perforated screens. */
function screened(face: Face, i: number, n: number): [number, number] | null {
  if (i < 1 || i > 3) return null;
  if (face === 'front') return [1, n - 1];
  if (face === 'return' && i < 3) return [1, 2];
  return null;
}

/** Perforated screens standing off the glass, each in a slim pale frame. */
function screens(k: K, f: HeroFrame, n: number, a: number, b: number, lo: number, hi: number, on: boolean) {
  const { m } = k, w = f.len / n, d = 0.22;
  m.use(mesh(on)); strip(k, f, lo, hi, n, 0, a, b, d);
  m.use(M.trim);
  for (let q = a; q <= b; q++) m.box(f, q * w - 0.04, y(lo), 0.1, q * w + 0.04, y(hi), d + 0.03, 1 | 4 | 8);
  m.box(f, a * w, y(lo) - 0.03, 0.1, b * w, y(lo) + 0.04, d + 0.03, 1 | 16 | 32);
  m.box(f, a * w, y(hi) - 0.04, 0.1, b * w, y(hi) + 0.03, d + 0.03, 1 | 16 | 32);
}

function curtain(k: K, f: HeroFrame, seed: number, face: Face) {
  const { m, lod } = k, n = Math.max(1, Math.round(f.len / 1.5)), w = f.len / n;
  if (lod === 2) {
    m.pane(f, 0, y(SOF), f.len, y(TOP), 0, { room: 'office-open', tint: '#3e6464', lit: 0.3, kelvin: 4200, seed, reflect: 0.8, cell: [f.len / Math.max(1, Math.round(n / 3)), FH], litShare: 0.2, bars: [3, 1], frame: [0, 0.44], frameColor: TEAL });
    return;
  }
  if (lod === 1 || face === 'rear') {
    for (let i = 0; i < NF; i++) {
      const h = SOF + i * FH, sc = screened(face, i, n);
      m.use(whole); strip(k, f, h, h + FH, n, (i * 3) % 8);
      if (sc) { m.use(M.scrFar); m.rect(f, sc[0] * w, y(h + SP), sc[1] * w, y(h + FH), 0.15); }
    }
    return;
  }
  const panes = (a: number, b: number, lo: number, hi: number) => { m.use(M.glaze); for (let q = a; q < b; q++) m.rect(f, q * w, y(lo), (q + 1) * w, y(hi), 0); };
  for (let i = 0; i < NF; i++) {
    const h = SOF + i * FH, lo = i === 0 ? h : h + SP, hi = h + FH, sc = screened(face, i, n);
    if (i > 0) { m.use(span(i + seed)); strip(k, f, h, lo, n, (i * 5) % 8); }
    const floorOn = hash(seed, i) < 0.4;
    if (i === 0) {
      // The tall lowest storey looks into one open floor.
      panes(0, n, lo, hi);
      m.use(M.frost); m.rect(f, 0, y(lo), f.len, y(lo + 0.9), -0.03);
      m.use(M.mull); m.box(f, 0, y(lo + 0.9) - 0.03, 0, f.len, y(lo + 0.9) + 0.03, 0.06, 1 | 16 | 32);
    } else {
      for (let a = 0; a < n; a += 4) {
        const b = Math.min(n, a + 4), on = floorOn && hash(seed, i, a + 10) < 0.8;
        const parts: [number, number][] = sc ? [[a, Math.min(b, sc[0])], [Math.max(a, sc[1]), b]] : [[a, b]];
        for (const [p, q] of parts) {
          if (q <= p) continue;
          m.use(on ? lit(i) : dim(i + seed)); strip(k, f, lo, hi, n, (i * 3) % 8, p, q, -0.03);
          panes(p, q, lo, hi);
        }
      }
      if (sc) screens(k, f, n, sc[0], sc[1], lo, hi, i > 1);
    }
    m.use(M.mull);
    m.box(f, 0, y(hi) - 0.05, 0, f.len, y(hi) + 0.05, 0.1, 1 | 16 | 32);
    if (i > 0) {
      m.box(f, 0, y(lo) - 0.05, 0, f.len, y(lo) + 0.05, 0.1, 1 | 16 | 32);
      m.box(f, 0, y(h + SP / 2) - 0.025, 0, f.len, y(h + SP / 2) + 0.025, 0.04, 1 | 32);
    }
  }
  m.use(M.mull);
  for (let q = 1; q < n; q++) m.box(f, q * w - 0.035, y(SOF), 0, q * w + 0.035, y(TOP), 0.12, 1 | 4 | 8);
  m.use(M.trim);
  for (const s of [0.06, f.len - 0.06]) m.box(f, s - 0.07, y(SOF), -0.1, s + 0.07, y(TOP), 0.15, 1 | 4 | 8);
}

/** Open floor behind the lowest glazing. */
function lowerFloor(k: K) {
  const { m } = k, top = SOF + FH - 0.08;
  m.use(M.ceil); m.cap(PLAN, y(top), true);
  m.use(M.dark); m.cap(PLAN, y(SOF + 0.02));
  for (const f of frames(ring(5, 6, LEN - 0.1, 22))) { m.use(T('low', '#465454', 0.4, COOL, { indoor: 0.5 })); strip(k, f, SOF, top, Math.round(f.len / 1.5)); }
  m.use(M.wallIn);
  m.prism(ring(LEN - 0.2, 0.1, LEN - 0.1, DEP - 0.1), y(SOF), y(top), false);
  for (const v of [9, 20]) m.prism(ring(2.2, v, 2.8, v + 0.6), y(SOF), y(top), false);
  m.use(M.dot);
  const dot = (u: number, v: number) => m.cap(ring(u, v, u + 0.16, v + 0.16), y(top - 0.02), true);
  for (let u = -1.2; u < 5; u += 2.4) for (let v = 1.5; v < DEP - 1; v += 2.4) if (u > 0 || (v > B0 + 0.5 && v < B1 - 0.5)) dot(u, v);
  for (let u = 6; u < 18; u += 2.4) for (const v of [1.5, 3.9, 24, 26.4]) dot(u, v);
}

function tower(k: K) {
  const { m, lod } = k;
  frames(PLAN).forEach((f, i) => {
    const [u, v] = mid(f);
    const face: Face = u > LEN - 1 ? 'rear' : u < BAY + 0.1 ? 'front' : u < 0 && Math.abs(v - B0) < 0.1 ? 'return' : 'side';
    curtain(k, f, 10 + i, face);
    m.use(M.trim);
    if (lod === 2) m.rect(f, 0, y(TOP), f.len, y(ROOF));
    else {
      m.box(f, -0.05, y(SOF) - 0.2, -0.3, f.len + 0.05, y(SOF) + 0.12, 0.2, 1 | 16 | 32);
      m.box(f, -0.05, y(TOP), -0.4, f.len + 0.05, y(ROOF), 0.2, 1 | 2 | 16 | 32);
    }
  });
  if (lod === 0) lowerFloor(k);
  m.use(M.roof); m.cap(PLAN, y(lod === 2 ? ROOF : TOP + 0.6));
  m.use(M.soffit); m.cap(PLAN, y(SOF), true);
  if (lod < 2) { m.use(M.plant); m.prism(ring(5, 8, 15, 20), y(TOP + 0.6), y(ROOF + 1.5)); }

  // White collar where the overhead bridge lands on the McCallum Street face.
  m.use(M.white); m.prism(ring(BAY - 0.35, 24.2, 0.5, 28.8), y(5.6), y(9.6), true, true);
}

function column(k: K, u: number, v: number) {
  const { m, lod } = k, [x, z] = W(u, v), seg = lod ? 8 : 20;
  m.use(M.col); m.cyl(x, z, 0.55, y(0), y(SOF), seg, 0.55, false);
  if (lod) return;
  m.use(M.joint);
  for (let h = 1.1; h < SOF - 0.3; h += 1.1) m.cyl(x, z, 0.556, y(h), y(h + 0.02), seg, 0.556, false);
  m.use(M.frame); m.cyl(x, z, 0.565, y(0), y(0.3), seg, 0.565, false);
}

/** Sloped slab in a frame, rising from (s0, h0) to (s1, h1). */
function slope(k: K, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, t: number, d0: number, d1: number) {
  const { m } = k, q = (s: number, h: number, d: number) => at(f, s, y(h), d);
  m.quad(q(s0, h0, d1), q(s1, h1, d1), q(s1, h1 + t, d1), q(s0, h0 + t, d1));
  m.quad(q(s1, h1, d0), q(s0, h0, d0), q(s0, h0 + t, d0), q(s1, h1 + t, d0));
  m.quad(q(s0, h0 + t, d1), q(s1, h1 + t, d1), q(s1, h1 + t, d0), q(s0, h0 + t, d0));
  m.quad(q(s0, h0, d0), q(s1, h1, d0), q(s1, h1, d1), q(s0, h0, d1));
}

/** A wall with one opening into a shallow lit room. */
function doorway(k: K, f: HeroFrame, s0: number, s1: number, a: number, b: number, top: number, dep: number, wall: HeroSurface, inside: HeroSurface) {
  const { m, lod } = k;
  m.use(wall);
  m.rect(f, s0, y(0), a, y(SOF)); m.rect(f, b, y(0), s1, y(SOF)); m.rect(f, a, y(top), b, y(SOF));
  m.use(inside);
  if (lod) { m.rect(f, a, y(0), b, y(top)); return; }
  m.reveal(f, a, y(0.19), b, y(top), -dep, 0);
  m.rect(f, a, y(0.19), b, y(top), -dep);
}

function ground(k: K) {
  const { m, lod } = k;
  // Core of the ground floor; F faces McCallum Street with s = v - 1.
  const CU = 2.2, END = 21, BACK = 8;
  const F = frameOn(W(CU, 1), W(CU, END)), s = (v: number) => v - 1;
  m.use(M.pave); m.prism(ring(BAY - 0.2, 0, LEN, DEP), y(-0.4), y(0.18));

  // White service wall with two grey doors at the north-west end.
  m.use(M.plaster); m.prism(ring(CU - 1.4, 1, CU, 7.5), y(0), y(SOF), false);
  if (lod === 0) {
    for (const v of [2.0, 5.0]) {
      m.use(M.frame); m.box(F, s(v) - 0.05, y(0.18), 1.4, s(v) + 1.65, y(2.5), 1.42, 1 | 4 | 8 | 16);
      m.use(M.door);
      m.box(F, s(v), y(0.2), 1.4, s(v) + 0.78, y(2.45), 1.45, 1 | 4 | 8);
      m.box(F, s(v) + 0.82, y(0.2), 1.4, s(v) + 1.6, y(2.45), 1.45, 1 | 4 | 8);
      m.use(M.frame); m.box(F, s(v) + 0.9, y(1.2), 1.45, s(v) + 1.05, y(1.24), 1.49);
    }
    m.use(M.frame); m.box(F, s(4.0), y(2.15), 1.4, s(4.6), y(2.45), 1.43);
  }

  // Stone-panelled core with a small lit doorway holding the vending machines.
  m.use(M.clad);
  for (const f of frames(ring(CU, 1, LEN - 0.5, END))) if (mid(f)[0] > CU + 0.1) m.rect(f, 0, y(0), f.len, y(SOF));
  const da = s(8.4), db = s(10.8);
  doorway(k, F, s(7.5), s(END), da, db, 2.8, 1.0, M.clad, M.hall);
  if (lod === 0) {
    m.use(M.dark); m.rect(F, s(7.5), y(4.2), s(11.4), y(SOF), 0.02);
    m.use(M.frame); m.box(F, da - 0.06, y(2.8), 0, db + 0.06, y(2.88), 0.04, 1 | 32);
    for (const q of [da + 0.5, da + 1.45]) {
      m.use(M.blue); m.box(F, q, y(0.19), -0.95, q + 0.85, y(2.05), -0.4, 1 | 4 | 8 | 16);
      m.use(M.blueLit); m.rect(F, q + 0.1, y(1.15), q + 0.75, y(1.9), -0.38);
    }
    m.use(M.lamp); m.box(F, da + 0.5, y(2.77), -0.35, db - 0.5, y(2.77), -0.15, 32);
  }

  // Escalator up to the bridge level, rising toward the north-west over a closed wedge.
  if (lod < 2) {
    const a = s(11.4), b = s(20.5), d0 = 0.1, d1 = 1.7;
    const hh = (q: number) => SOF + 0.9 - ((q - a) / (b - a)) * (SOF + 1.5);
    m.use(M.under);
    m.poly([at(F, a, y(0.1), d1 - 0.15), at(F, b - 0.9, y(0.1), d1 - 0.15), at(F, a, y(hh(a) - 0.85), d1 - 0.15)]);
    m.use(M.clad); m.box(F, a, y(0.1), 0, a, y(SOF), d1 - 0.15, 4);
    m.use(M.esc);
    slope(k, F, a, hh(a) - 0.9, b, hh(b) - 0.9, 0.9, d0, d1);
    m.box(F, b - 0.2, y(0.1), d0, b + 1.2, y(0.45), d1, 1 | 2 | 8 | 16);
    if (lod === 0) {
      m.use(M.dark); slope(k, F, a, hh(a) - 0.9, b, hh(b) - 0.9, 0.14, d1, d1 + 0.02);
      m.use(M.red); slope(k, F, a + 1, hh(a + 1) - 0.45, b - 0.6, hh(b - 0.6) - 0.45, 0.05, d1, d1 + 0.03);
      const c0 = a + 2.8;
      m.use(M.bal); slope(k, F, c0, hh(c0), b, hh(b), 0.9, d1 - 0.1, d1 - 0.05);
      m.box(F, b, y(0.45), d1 - 0.1, b + 0.9, y(1.3), d1 - 0.05, 1 | 2);
      m.use(M.dark); slope(k, F, c0, hh(c0) + 0.9, b, hh(b) + 0.9, 0.08, d1 - 0.13, d1 - 0.02);
      m.box(F, b, y(1.3), d1 - 0.13, b + 0.9, y(1.38), d1 - 0.02, 1 | 16 | 32);
    }
  }

  // Beyond the escalator the colonnade opens up; a small glazed entrance sits deep inside.
  m.use(M.clad);
  for (const f of frames(ring(BACK, END, LEN - 0.5, DEP - 2))) if (mid(f)[0] > BACK + 0.1 && mid(f)[1] > END + 0.1) m.rect(f, 0, y(0), f.len, y(SOF));
  const E = frameOn(W(BACK, END), W(BACK, DEP - 2));
  doorway(k, E, 0, E.len, 1.2, 4.4, 3.0, 2.5, M.clad, M.wallLit);
  if (lod === 0) {
    m.use(M.glaze); m.rect(E, 1.2, y(0.18), 4.4, y(3.0), -0.08);
    m.use(M.frame);
    for (const q of [1.2, 2.8, 4.4]) m.box(E, q - 0.05, y(0.18), -0.12, q + 0.05, y(3.0), 0, 1 | 4 | 8);
    m.box(E, 1.2, y(2.94), -0.12, 4.4, y(3.04), 0, 1 | 32);
    m.use(M.strip); m.box(E, 1.8, y(2.97), -1.6, 3.8, y(2.97), -1.4, 32);
    m.use(M.desk); m.box(E, 1.8, y(0.19), -2.2, 3.8, y(1.2), -1.7, 1 | 4 | 8 | 16);
  }

  for (const [u, v] of [[0.6, 0.8], [BAY + 0.9, 5.6], [BAY + 0.9, 12.5], [BAY + 0.9, 19.5], [BAY + 0.9, 25.6], [4, DEP - 1], [11, DEP - 1], [18.5, DEP - 1]] as const) column(k, u, v);

  // The "120" number on its canopy at the corner.
  if (lod < 2) {
    const C = frameOn(W(BAY - 0.1, 22.6), W(BAY - 0.1, 26.2));
    m.use(M.trim); m.box(C, 0, y(SOF - 0.35), -1.2, C.len, y(SOF - 0.1), 0.5, 1 | 4 | 8 | 16 | 32);
    m.sign(C, 0.6, y(SOF - 0.05), C.len - 0.6, y(SOF + 1.0), 0.45, { text: '120', color: '#f4f4f0', font: 'condensed', weight: 500, glow: 0.8 });
  }
  if (lod === 0) {
    m.use(M.lamp);
    for (let v = 6; v < 26; v += 3) m.cap(ring(-0.8, v, -0.5, v + 0.3), y(SOF - 0.03), true);
    for (let u = 1; u < 8; u += 3) m.cap(ring(u, 23.5, u + 0.3, 23.8), y(SOF - 0.03), true);
    m.light({ pos: P(0.8, y(3.4), 10), color: '#f4ece4', intensity: 0.3, range: 9, live: true });
    m.light({ pos: P(-0.6, y(3.6), 17), color: WARM, intensity: 0.3, range: 10, live: true });
    m.light({ pos: P(4, y(3.6), 24), color: WARM, intensity: 0.3, range: 10, live: true });
  }
}

function build(c: HeroCtx) {
  const k: K = { m: c.m, lod: c.lod };
  tower(k); ground(k);
}

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-robinson-120', replaces: ['w172024966'], sculpt: 'r2/sculpt.json', shadowInset: 0.3, relief: false,
  finish: {
    preset: 'kept', combine: true,
    probes: [{ pos: P(-12, y(14), 14), reach: 50, near: 1, upright: true, facing: [-U[0], -U[1]] }],
    glass: { gain: 1.1, hue: 0.5, distort: 0.3, vary: 0.4 },
    weather: 0.4, clear: 1.6,
  },
  build,
})];
