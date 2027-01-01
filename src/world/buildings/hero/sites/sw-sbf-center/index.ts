// SBF Center, 160 Robinson Road (2016, DP Architects): a rounded glass slab wrapped in kinked silver ribbons,
// raised on an open sky garden over an L-shaped podium.
import { orient } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, defineHero, frameOn } from '../../api';
import type { HeroBuilding, HeroCtx, HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { MEAS } from './measured';
import { officeRun, toneOf } from './photo';
import { COOL, NEUTRAL, STEEL, Street, WARM } from './street';
import { clump, coat, frames, hash, lamp, leaf, office, q, ribbon, rod, runs } from './stretch';
import type { Occupancy } from './stretch';

// Local plan: u runs north-east along Cecil Street, v runs inward toward Robinson Road.
const O: Vec2 = [-606.2, 540.5];
const U: Vec2 = [0.5278254, -0.8493529], V: Vec2 = [0.8493529, 0.5278254];
const W = (u: number, v: number): Vec2 => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
const P = (u: number, y: number, v: number): Vec3 => { const p = W(u, v); return [p[0], y, p[1]]; };
const rectR = (u0: number, v0: number, u1: number, v1: number): Vec2[] => [W(u0, v0), W(u1, v0), W(u1, v1), W(u0, v1)];
const cecil = (v: number, u0: number, u1: number) => frameOn(W(u1, v), W(u0, v));
const robin = (v: number, u0: number, u1: number) => frameOn(W(u0, v), W(u1, v));
const sw = (u: number, v0: number, v1: number) => frameOn(W(u, v0), W(u, v1));
const ne = (u: number, v0: number, v1: number) => frameOn(W(u, v1), W(u, v0));

const G = 4, LEN = 54, DEP = 17, FH = 4.2, R = 3.2;
const BASE = 27, MID = 52.2, LIFT = 64.8, NF = 28, TOP = LIFT + NF * FH, CROWN = 187;
/** The podium front runs on to meet Capital Tower's car park. */
const U_SW = -8.6, U_NE = 55.4, FRONT = -1.5;
const GLASS: Hex = '#3c4c60', SPAND: Hex = '#28313d';

const OCC: Occupancy = { share: 0.22, level: 0.4, kelvin: [5200, 6000, 4600, 6500, 3800], seed: 16, run: 4 };

const M = {
  ribbon: coat('#a8aeb4', 0.05, { rough: 0.45, metal: 0.2, bounce: 0.4 }),
  under: coat('#5e646a', 0.01, { bounce: 0.4 }),
  fin: coat('#8e949a', 0.025, { rough: 0.45, metal: 0.2 }),
  finD: coat('#646b72', 0.012, { rough: 0.45, metal: 0.2 }),
  spand: { mat: 'spandrel', tint: SPAND, rough: 0.25, metal: 0.3, detail: 0.1 } as HeroSurface,
  col: coat('#c2c6ca', 0.05, { metal: 0.05, joints: [0, 2.1, 0.02, 0.4], wash: [G + MID, 10] }),
  core: coat('#9a9ea3', 0.03, { metal: 0.05, joints: [1.5, 3, 0.02, 0.4] }),
  soffit: coat('#8e9296', 0.06, { metal: 0, bounce: 0.6, glowColor: '#f4ece0', joints: [1.5, 1.5, 0.02, 0.4] }),
  deck: { mat: 'paving', tint: '#84847f', rough: 0.8, wear: 0.4 } as HeroSurface,
  roof: { mat: 'roof', tint: '#6a6c6e', rough: 0.9, wear: 0.4 } as HeroSurface,
  dark: coat('#1e2228', 0, { metal: 0, rough: 0.8, bounce: 0.2 }),
  plinth: coat('#8a8c8e', 0.02, { metal: 0, joints: [1.5, 0, 0.02, 0.5] }),
  louvre: { mat: 'paint', tint: '#6e7276', sculpt: 'signwall', wear: 0, weather: 0.3, bounce: 0.15, glow: 0.08, glowColor: '#f0ece6' } as HeroSurface,
  clad: { mat: 'paint', tint: '#8a8c8e', sculpt: 'clad', wear: 0, weather: 0.4, bounce: 0.2, glow: 0.05, glowColor: '#e6ecf4' } as HeroSurface,
  ret: coat('#74777b', 0.04, { metal: 0, rough: 0.6, joints: [1.5, 1.3, 0.02, 0.5], bounce: 0.3 }),
  pave: { mat: 'granite', tint: '#77787a', rough: 0.6, wear: 0.3, bounce: 0.3 } as HeroSurface,
  edge: coat('#6e7378', 0.02),
  ink: coat('#2a2d32', 0, { metal: 0.3 }),
  teal: coat('#3c5458', 0.03, { metal: 0, rough: 0.6, glowColor: '#cfe8ec', joints: [1.4, 0, 0.02, 0.5], bounce: 0.25 }),
  mull: coat('#4a525c', 0.015, { metal: 0.3 }),
  granite: { mat: 'granite', tint: '#7e8082', rough: 0.7, wear: 0.4 } as HeroSurface,
  tinted: { mat: 'glass-clear', tint: '#7c8a9c', rough: 0.06 } as HeroSurface,
  lamp: lamp('#f4ece0', 1.0),
};

interface K { m: HeroMesh; lod: number; g: number }

function rounded(u0: number, v0: number, u1: number, v1: number, r: number, seg: number): Vec2[] {
  const out: Vec2[] = [];
  const cs: [number, number, number][] = [[u1 - r, v1 - r, 0], [u0 + r, v1 - r, 1], [u0 + r, v0 + r, 2], [u1 - r, v0 + r, 3]];
  for (const [cu, cv, c] of cs) for (let i = 0; i <= seg; i++) {
    const a = ((c + i / seg) * Math.PI) / 2;
    out.push(W(cu + r * Math.cos(a), cv + r * Math.sin(a)));
  }
  return orient(out);
}

/** Sweep a closed band around a ring with mitred corners. */
function sweep(k: K, ring: Vec2[], y0: number, y1: number, d: number, s: HeroSurface, sides = 1 | 16 | 32, under: HeroSurface = M.under) {
  const n = ring.length, fs = frames(ring), out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = fs[(i + n - 1) % n].n, b = fs[i].n, x = a[0] + b[0], z = a[1] + b[1], l = Math.hypot(x, z) || 1;
    const sc = d / Math.max(0.5, (x * a[0] + z * a[1]) / l);
    out.push([ring[i][0] + (x / l) * sc, ring[i][1] + (z / l) * sc]);
  }
  const A = (p: Vec2, y: number): Vec3 => [p[0], G + y, p[1]];
  const { m } = k;
  m.use(s);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    m.quad(A(out[i], y0), A(out[j], y0), A(out[j], y1), A(out[i], y1));
    if (k.lod < 2 && sides & 16) m.quad(A(out[i], y1), A(out[j], y1), A(ring[j], y1), A(ring[i], y1));
  }
  if (k.lod < 2 && sides & 32) {
    m.use(under);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; m.quad(A(ring[i], y0), A(ring[j], y0), A(out[j], y0), A(out[i], y0)); }
  }
}

const glass = (lit: number, kelvin: number, seed: number, o: Partial<HeroWindow> = {}): HeroWindow =>
  office(GLASS, lit, kelvin, seed, { reflect: 0.85, ...o });
const far = (f: HeroFrame, fh: number, seed: number, o: Partial<HeroWindow> = {}): HeroWindow =>
  glass(OCC.level * 0.9, 5400, seed, { cell: [f.len / Math.max(1, Math.round(f.len / 6)), fh], litShare: OCC.share, bars: [4, 3], frame: [0, 0.2], frameColor: '#4a525c', ...o });

type Lit = (floor: number, s: number) => [number, number] | undefined;

/** One floor of glazing between s0 and s1. */
function floorGlass(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, floor: number, side: number, d = 0, lit?: Lit) {
  const n = Math.max(1, Math.round((s1 - s0) / 3)), w = (s1 - s0) / n;
  const list = lit ? Array.from({ length: n }, (_, i) => {
    const o = lit(floor, s0 + (i + 0.5) * w);
    return o ? [i, i + 1, o[0], o[1], 500 + floor * 13 + (i >> 2)] as [number, number, number, number, number] : null;
  }) : null;
  const rs = runs(OCC, floor, n, side, 3);
  const all = list ? rs.flatMap((r) => {
    const out: [number, number, number, number, number][] = [];
    for (let i = r[0]; i < r[1]; i++) {
      const c = list[i] ?? [i, i + 1, r[2], r[3], r[4]], last = out[out.length - 1];
      if (last && last[2] === c[2] && last[3] === c[3]) last[1] = i + 1; else out.push([...c]);
    }
    return out;
  }) : rs;
  for (const [a, b, v, kv, id] of all) {
    if (lit && v > 0) {
      officeRun(k, f, s0 + a * w, y0, s0 + b * w, y1, d, v * 0.24 * (kv > 8000 ? 1.2 : 1), kv > 8000 ? '#5c96ff' : toneOf(kv), 500 + floor * 13, { u: s0 + a * w + floor * 4.5, depth: 0.8, walls: 4.5, glass: M.tinted, bars: 0 });
      if (!k.lod) { k.m.use(M.mull); for (let q = a * 2 + 1; q < b * 2; q++) { const x = s0 + (q * w) / 2; k.m.rect(f, x - 0.035, G + y0, x + 0.035, G + y1, d + 0.03); } }
      continue;
    }
    k.m.pane(f, s0 + a * w, G + y0, s0 + b * w, G + y1, d, glass(v, kv, id, { bars: [(b - a) * 2, 1], frameColor: '#5a626c' }));
  }
}

/** Curtain wall around a ring: spandrel, glazing and three slim fins per floor. */
function skin(k: K, ring: Vec2[], y0: number, n: number, side: number, fins = 3) {
  const { m, lod } = k, fs = frames(ring);
  if (lod === 2) { fs.forEach((f, i) => m.pane(f, 0, G + y0, f.len, G + y0 + n * FH, 0, far(f, FH, side + i))); return; }
  if (lod === 1) {
    fs.forEach((f, i) => {
      if (f.len < 6) { m.pane(f, 0, G + y0, f.len, G + y0 + n * FH, 0, far(f, FH, side + i, { bars: [1, 3] })); return; }
      for (let j = 0; j < n; j += 2) {
        const c = Math.min(2, n - j);
        const [a, b] = [y0 + j * FH, y0 + (j + c) * FH];
        m.pane(f, 0, G + a, f.len, G + b, 0, far(f, FH, side * 31 + i * 7 + j, { litShare: q(OCC.share * (0.2 + 1.6 * hash(side, i, j))), bars: [4, 3] }));
      }
    });
    return;
  }
  for (let j = 0; j < n; j++) {
    const y = y0 + j * FH, fl = Math.round(y / FH);
    fs.forEach((f, i) => {
      m.use(M.spand); m.rect(f, 0, G + y, f.len, G + y + 0.7);
      if (f.len < 6) {
        const [, , v, kv, id] = runs(OCC, fl, 3, side + 20 + (i >> 3))[0];
        m.pane(f, 0, G + y + 0.7, f.len, G + y + FH, 0, glass(v, kv, id, { crop: [(i % 4) / 4, 0, (i % 4) / 4 + 0.25, 1] }));
      } else floorGlass(k, f, 0, f.len, y + 0.7, y + FH, fl, side + i);
    });
    for (let t = 0; t < fins; t++) {
      const h = y + 0.7 + (t * (FH - 0.7)) / fins;
      if (t === 2 && y > 120) continue;
      sweep(k, ring, h - 0.06, h + 0.06, t ? 0.3 : 0.45, t ? M.finD : M.fin, 1 | 32, M.under);
    }
  }
}

type Path = [number, number][];
const kink = (L: number, y: number, a: number, rise: number, run = Math.abs(rise) * 1.25): Path => [[0, y], [a * L, y], [a * L + run, y + rise], [L, y + rise]];
const level = (L: number, y: number): Path => [[0, y], [L, y]];
function band(k: K, f: HeroFrame, p: Path, th = 0.8, d = 0.8) {
  k.m.use(M.ribbon);
  ribbon(k.m, f, p.map(([s, h]) => [s, G + h]), th, d, k.lod === 2, M.under);
}

/** Recessed terrace read as a deep shaded pocket behind a pale column, with planting on its sill. */
function pocket(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, seed: number) {
  const { m } = k;
  if (k.lod === 2) { m.use(M.dark); m.rect(f, s0, G + y0, s1, G + y1, 0.5); return; }
  m.use(M.dark); m.rect(f, s0, G + y0, s1, G + y1, 0.5);
  m.pane(f, s0 + 0.8, G + y0 + 0.5, s1 - 0.8, G + y1 - 0.6, 0.52, glass(hash(seed) < 0.6 ? 0.3 : 0.05, 3600, seed, { bars: [4, 2], frameColor: '#2a2e34', reflect: 0.4 }));
  m.use(M.under);
  m.box(f, s0 - 0.4, G + y0, 0, s0, G + y1, 1.3, 8 | 1); m.box(f, s1, G + y0, 0, s1 + 0.4, G + y1, 1.3, 4 | 1);
  m.box(f, s0, G + y1, 0, s1, G + y1 + 0.3, 1.3, 32 | 1);
  m.use(M.col); m.box(f, (s0 + s1) / 2 - 0.5, G + y0, 0.6, (s0 + s1) / 2 + 0.5, G + y1, 1.2, 13);
  if (k.lod === 0) for (let s = s0 + 1; s < s1 - 0.5; s += 1.6) { m.use(leaf(Math.round(s))); clump(m, at(f, s, G + y0 + 0.8, 0.95), 0.9, 0.7, 5, 3); }
}

function hedge(k: K, f: HeroFrame, s0: number, s1: number, y: number, d: number, trees = 0.15) {
  const { m } = k;
  if (k.lod === 2) return;
  if (k.lod === 1) { m.use(leaf(0)); m.box(f, s0, G + y, d - 1.4, s1, G + y + 1.2, d, 1 | 16); return; }
  for (let s = s0 + 0.8; s < s1 - 0.4; s += 1.5) {
    const r = hash(s, y, d);
    m.use(leaf(Math.floor(r * 3)));
    clump(m, at(f, s, G + y + 0.6, d - 0.8), 1.05, 0.7 + r * 0.4, 6, 3);
    if (hash(s, y, 9) < trees) {
      m.use(M.edge); rod(m, at(f, s, G + y, d - 2), at(f, s, G + y + 2.6, d - 2), 0.1, 4);
      m.use(leaf(1)); clump(m, at(f, s, G + y + 3.4, d - 2), 1.6, 1.4, 6, 4);
    }
  }
}

function column(k: K, u: number, v: number, y0: number, y1: number, w = 1.4) {
  k.m.use(M.col); k.m.prism(rectR(u - w / 2, v - w / 2, u + w / 2, v + w / 2), G + y0, G + y1, false);
}

function tower(k: K) {
  const { m, lod } = k, seg = [4, 2, 1][lod];
  const ring = rounded(0, 0, LEN, DEP, R, seg);
  skin(k, ring, LIFT, NF, 0);
  sweep(k, ring, LIFT - 0.7, LIFT + 0.6, 0.9, M.ribbon);
  sweep(k, ring, TOP - 0.4, TOP + 0.8, 0.9, M.ribbon);

  const A = robin(DEP, R, LEN - R), B = cecil(0, R, LEN - R), C = sw(0, R, DEP - R), D = ne(LEN, R, DEP - R), L = A.len;
  const y = (i: number) => LIFT + i * FH + 0.3;
  // Level ribbons wrap the whole slab; kinked ones cross one to three floors.
  for (const i of [4, 12, 16, 25]) sweep(k, ring, y(i) - 0.4, y(i) + 0.4, 0.8, M.ribbon);
  const east: Path[] = [[[0, y(9)], [L * 0.14, y(9)], [L * 0.14 + 10, y(7)], [L, y(7)]], kink(L, y(19), 0.6, 3 * FH, 14), kink(L, y(23), 0.2, -FH)];
  const west: Path[] = [kink(L, y(7), 0.55, 2 * FH, 10), kink(L, y(22), 0.25, -3 * FH, 14), kink(L, y(14), 0.45, FH)];
  for (const p of east) band(k, A, p);
  for (const p of west) band(k, B, p);
  band(k, C, level(C.len, y(9)), 1, 0.8); band(k, C, kink(C.len, y(22), 0.25, -2 * FH, 6), 1, 0.8);
  band(k, D, level(D.len, y(7)), 1, 0.8); band(k, D, kink(D.len, y(22), 0.3, FH, 5), 1, 0.8);
  pocket(k, A, L * 0.6 + 12, L - 1.5, y(19) + 0.5, y(21) + 2.5, 71);
  pocket(k, B, 1.5, L * 0.25 + 1, y(19) + 0.5, y(22) - 0.5, 72);
  pocket(k, A, 1, 6, y(7), y(9) - 0.5, 73);
  pocket(k, B, L - 7, L - 1, y(7), y(9) - 0.5, 74);

  // Crown: louvred screen with the building's lettering.
  const cr = rounded(0.8, 0.8, LEN - 0.8, DEP - 0.8, R, seg);
  m.use(M.dark); m.prism(cr, G + TOP, G + CROWN - 0.6, true);
  m.use(M.roof); m.cap(ring, G + TOP + 0.05);
  if (lod < 2) for (let h = TOP + 1.4; h < CROWN - 1.2; h += lod ? 1.2 : 0.6) sweep(k, cr, h, h + 0.25, 0.5, M.finD, 1 | 32);
  sweep(k, ring, CROWN - 1.0, CROWN, 0.5, M.ribbon);

  // Open sky garden under the tower.
  m.use(M.soffit); m.cap(ring, G + LIFT, true);
  for (let i = 0; i <= 4; i++) { const u = 3.2 + (i * (LEN - 6.4)) / 4; column(k, u, 2.4, MID, LIFT); column(k, u, DEP - 2.4, MID, LIFT); }
  m.use(M.core); m.prism(rectR(14, 6, 40, 11), G + MID, G + LIFT, false);
  for (const f of [cecil(6, 16, 38), robin(11, 16, 38)]) m.pane(f, 0, G + MID + 0.3, f.len, G + MID + 4.5, 0.05, { room: 'lobby', tint: '#4a5058', lit: 0.45, kelvin: 3600, depth: 5, seed: 81, bars: [12, 1], frameColor: '#3a3e44' });
  hedge(k, cecil(0.5, 0, LEN), 2, LEN - 2, MID, 0, 0.25); hedge(k, robin(DEP - 0.5, 0, LEN), 2, LEN - 2, MID, 0, 0.25);
  if (lod === 0) {
    m.use(M.lamp);
    for (let u = 6; u < LEN - 4; u += 6) for (const v of [4, DEP - 4]) m.cap(rectR(u - 0.25, v - 0.25, u + 0.25, v + 0.25), G + LIFT - 0.05, true);
    m.light({ pos: P(27, G + MID + 5, 3), color: '#f0e8dc', intensity: 0.5, range: 22, spill: false });
  }
}

function middle(k: K) {
  const { m, lod } = k, seg = [4, 2, 1][lod], n = 6;
  const main = rounded(0, 0, LEN, DEP, R, seg), wing = rounded(0.5, 8, 20, 63, R, seg);
  [main, wing].forEach((ring, i) => {
    skin(k, ring, BASE, n, 40 + i * 30);
    sweep(k, ring, MID - 0.5, MID + 0.7, 0.9, M.ribbon);
    sweep(k, ring, BASE - 0.5, BASE + 0.7, 0.9, M.ribbon);
    m.use(M.deck); m.cap(ring, G + MID + (i ? -0.05 : 0));
  });
  const A = robin(DEP, 20, LEN - R), B = cecil(0, R, LEN - R), C = sw(0.5, 10, 63 - R);
  const y = (i: number) => BASE + i * FH + 0.3;
  band(k, A, [[0, y(0) + 0.3], [A.len * 0.45, y(0) + 0.3], [A.len * 0.45 + 13, y(3)], [A.len, y(3)]], 1.2, 1.4);
  pocket(k, A, A.len * 0.45 + 11, A.len - 0.5, y(0) + 0.5, y(3) - 0.6, 75);
  band(k, B, kink(B.len, y(4), 0.3, -2 * FH, 10), 1.2);
  band(k, B, level(B.len, y(1)), 0.7, 0.6);
  pocket(k, B, 2, B.len * 0.3, y(1) + 0.4, y(4) - 0.6, 76);
  band(k, C, kink(C.len, y(2), 0.4, 2 * FH, 10), 1.2);
  hedge(k, sw(1, DEP, 62), 0, 44, MID, 0, 0.3); hedge(k, ne(19.5, DEP, 62), 0, 44, MID, 0, 0.3);
}

const POD: Vec2[] = [[U_SW, FRONT], [U_NE, FRONT], [U_NE, 23], [30.4, 23], [30.4, 67], [-2.6, 67], [-2.6, 27], [U_SW, 27]];

const LIT = new Map(MEAS.lit.map(([r, i, v, kv]) => [r * 100 + i, [v, kv] as [number, number]]));

/** Lit rooms on the Cecil Street front, measured from the night photos. s runs from the north-east end. */
const cecilLit: Lit = (fl, s) => {
  if (!fl) return [0, 4000];
  const row = Math.round(((fl + 0.5) * BASE) / 6 / MEAS.pitch - 0.5), mod = Math.floor((s / (U_NE - U_SW)) * MEAS.mods);
  const o = LIT.get(row * 100 + mod);
  return o ? [Math.min(0.7, q(o[0] * 1.5)), o[1] < 3600 ? 4000 : o[1]] : [0, 4000];
};

/** Side entrance on Cecil Street, between the clad wall and the sign panel. */
const E0 = 34, E1 = 47, SILL = 2.1, PANEL = 50.5;

/** Ground storey on Cecil Street: clad wall under dark gridded glass, a recessed side entrance and a passage below the sign panel. */
function streetStorey(k: K, f: HeroFrame, fh: number, side: number) {
  const { m, lod } = k, L = f.len, st = new Street(m, lod, G, { glass: { mat: 'glass-clear', tint: '#7c8a9c', rough: 0.06 } });
  const clad = (a: number, b: number) => {
    st.use(M.clad); st.tile(f, a, 0, b, SILL, 0.2, true);
    st.use(M.plinth).rect(f, a, -1, b, 0, 0.2);
    if (!lod) st.use(M.ret).flat(f, a, b, 0, 0.2, SILL);
  };
  const dark = (a: number, b: number) => floorGlass(k, f, a, b, SILL, fh, 0, side, 0, () => [0, 4000]);
  const grid = (a: number, b: number) => {
    st.mullions(f, a, b, SILL, fh, 0, { pitch: 1.5, frame: M.mull });
    if (!lod) for (const t of [0.34, 0.67]) { const h = SILL + (fh - SILL) * t; st.use(M.finD).box(f, a, h - 0.04, 0, b, h + 0.04, 0.15, 1 | 32 | 16); }
  };
  // North-east run with a service door and two dim rooms.
  const D0 = 15, D1 = 17.6;
  clad(0, D0); clad(D1, E0); clad(E1, PANEL);
  st.use(M.ret).jamb(f, D0, -0.5, SILL, -0.6, 0.2, 1); st.jamb(f, D1, -0.5, SILL, -0.6, 0.2, -1); st.flat(f, D0, D1, -0.6, 0.2, SILL, true);
  st.use(coat('#4a4e54', 0.03, { metal: 0.2, joints: [1.3, 0, 0.03, 0.8] })).rect(f, D0, -0.5, D1, SILL, -0.6);
  st.use(M.pave).flat(f, D0, D1, -0.6, 2.0, 0.12);
  dark(0, 6); dark(12, 24); dark(30, E0); dark(E1, PANEL);
  st.bay(f, 6, 12, SILL, fh, 0, { cell: 'office', level: 0.025, color: COOL, depth: 2.4, pitch: 0, seed: 6 });
  st.bay(f, 24, 30, SILL, fh, 0, { cell: 'work', level: 0.03, color: NEUTRAL, depth: 2.4, pitch: 0, seed: 24, flip: true });
  grid(0, E0); grid(E1, PANEL);

  // Recessed entrance under a slim canopy.
  const B = -1.5, H = 3.9, F0 = 0.12, C = E0 + 7;
  st.porch(f, E0, E1, F0, H, B, { wall: M.ret, floor: M.pave, level: 0.04, color: WARM, apron: 2.0, front: 0.2 });
  st.bay(f, E0, C, F0, H, B, { cell: 'show', level: 0.08, color: WARM, depth: 2.6, pitch: 1.75, transom: 2.8, frame: M.mull, door: E0 + 3.5, seed: 4, props: 'desk' });
  st.bay(f, C, E1, F0, H, B, { cell: 'lobby2', level: 0.06, color: WARM, depth: 2.6, pitch: 1.5, transom: 2.8, frame: M.mull, seed: 5, flip: true });
  st.use(M.spand).rect(f, E0, H, E1, fh, 0.2);
  st.canopy(f, E0 + 1, C + 0.5, H, 0.2, 1.6, { t: 0.25, edge: M.edge, level: 0.04, color: WARM });
  if (!lod) {
    st.spill(f, E0 + 1, E1 - 2, B, 1.4, F0, 0.014, WARM);
    st.railing(f, C + 1, E1 - 0.4, F0, 0.4);
    st.use(STEEL); for (const s of [E0 + 1.5, E0 + 3.5, E0 + 5.5]) st.post(f, s, 1.7, 0.07, F0, F0 + 0.85, 6);
    st.light(f, E0 + 5, 3, -0.4, '#ffe8d0', 0.5, 9);
  }

  // Below the sign panel: a muted teal wall, a dark opening and a lit passage at the far end.
  const T = 2.7, P0 = PANEL + 6.4, P1 = L - 3.6;
  st.use(M.teal).rect(f, PANEL, -0.5, P0, T, 0.45);
  st.use(M.teal).jamb(f, P0, -0.5, T, -1.2, 0.45, 1);
  st.use(M.dark).flat(f, P0, L, -1.2, 0, T, true);
  st.use(M.pave).flat(f, P0, L, -1.2, 0.6, 0.05);
  st.use(M.ret).box(f, P1 - 0.3, -0.5, -1.2, P1, T, -0.3, 13);
  st.bay(f, P0, P1 - 0.3, 0.05, T, -1.2, { cell: 'work', level: 0.02, color: NEUTRAL, depth: 1.0, pitch: 1.5, frame: M.mull, seed: 9 });
  st.bay(f, P1, L, 0.05, T, -0.6, { cell: 'hall', level: 0.05, color: WARM, depth: 1.2, pitch: 1.2, transom: 2.3, frame: M.mull, seed: 8 });
}

function podiumFace(k: K, f: HeroFrame, side: number, lit?: Lit, rich = true) {
  const { m, lod } = k, rows = 6, fh = BASE / rows;
  const own = !!lit && lod < 2;
  if (!own) { m.use(M.plinth); m.rect(f, 0, G - 1, f.len, G + 1.2); }
  if (lod === 2) { m.pane(f, 0, G + 1.2, f.len, G + BASE, 0, far(f, (BASE - 1.2) / rows, side, { litShare: 0.15 })); return; }
  if (own) streetStorey(k, f, fh, side);
  for (let j = own ? 1 : 0; j < rows; j++) {
    const y = j * fh, lo = j ? y + 0.6 : 1.2;
    if (j) { m.use(M.spand); m.rect(f, 0, G + y, f.len, G + lo); }
    floorGlass(k, f, 0, f.len, lo, y + fh, j, side, 0, lit);
    if (lod === 0 && rich) for (let t = 0; t < 4; t++) {
      const h = lo + (t * (y + fh - lo)) / 4;
      m.use(t ? M.finD : M.fin); m.box(f, 0, G + h - 0.05, 0, f.len, G + h + 0.05, t ? 0.22 : 0.4, 1 | 32 | 16);
    } else if (lod === 0 || rich) { m.use(M.fin); m.box(f, 0, G + lo - 0.1, 0, f.len, G + lo + 0.1, 0.3, 1 | 32); }
  }
}

/** Sloping louvred panel with the SBF lettering, against Capital Tower's car park. */
function signPanel(k: K, f: HeroFrame) {
  const { m, lod } = k, L = f.len, s0 = L - 13.5, y0 = 2.7, y1 = 8.2, sl = 5.6, d = 0.9;
  const A = (s: number, h: number, dd = d) => at(f, s, G + h, dd);
  const pts: [number, number][] = [[s0, y0], [L, y0], [L, y1], [s0 + sl, y1]];
  m.use(lod === 2 ? M.edge : M.louvre);
  m.raw(pts.map(([s, h]) => A(s, h)), pts.map(() => [f.n[0], 0, f.n[1]] as Vec3), pts.map(([s, h]) => [(s - s0) / (L - s0), (h - y0) / (y1 - y0)] as Vec2), [1, 2, 3, 1, 3, 0]);
  m.use(M.edge);
  m.quad(A(s0, y0, 0), A(s0, y0), A(s0 + sl, y1), A(s0 + sl, y1, 0));
  m.box(f, s0, G + y0, 0, L, G + y1, d, 32);
  m.box(f, s0 + sl, G + y0, 0, L, G + y1, d, 16);
  if (lod === 2) { m.use(M.teal); m.rect(f, s0 + 0.6, G - 0.5, s0 + 6.4, G + y0, 0.45); }
  // Ribbon tracing the slope and the head of the panel.
  band(k, f, [[s0 - 1.6, 1.6], [s0 - 1.0, y0 + 0.2], [s0 + sl - 0.6, y1 + 1.1], [L, y1 + 1.1]], 0.7, 0.8);
  if (lod === 2) return;
  const t = s0 + 7.0;
  m.sign(f, t, G + 4.9, t + 3.0, G + 6.25, d + 0.06, { text: 'SBF', color: '#2c2f34', weight: 700, glow: 0.02 });
  m.sign(f, t + 0.3, G + 4.3, t + 2.8, G + 4.78, d + 0.06, { text: 'CENTER', color: '#2c2f34', weight: 600, glow: 0.02 });
  // The swoosh beside the letters.
  m.use(M.ink);
  const c = t - 0.7, arc: [number, number, number][] = [[0.5, 6.9, 0.04], [0.05, 6.3, 0.1], [-0.15, 5.6, 0.14], [0.05, 5.0, 0.12], [0.35, 4.5, 0.1], [0.3, 4.0, 0.08], [-0.05, 3.6, 0.03]];
  for (const p of arc) p[1] = 5.25 + (p[1] - 5.25) * 0.75;
  for (let i = 0; i + 1 < arc.length; i++) {
    const [a, b, w0] = arc[i], [e, g, w1] = arc[i + 1];
    m.quad(A(c + e - w1, g, d + 0.05), A(c + e + w1, g, d + 0.05), A(c + a + w0, b, d + 0.05), A(c + a - w0, b, d + 0.05));
  }
  if (lod === 0) m.light({ pos: A(t + 1, 1.2, 3), color: '#f0ece4', intensity: 0.5, range: 10, dir: [-f.n[0] * 0.4, 1, -f.n[1] * 0.4], cone: 0.9, spill: false });
}

function podium(k: K) {
  const { m, lod } = k, ring = orient(POD.map(([u, v]) => W(u, v))), fs = frames(ring);
  const F = cecil(FRONT, U_SW, U_NE), L = F.len;
  fs.forEach((f, i) => {
    const front = f.n[0] * F.n[0] + f.n[1] * F.n[1] > 0.9;
    podiumFace(k, front ? F : f, 100 + i, front ? cecilLit : undefined, front || f.len > 20);
  });
  sweep(k, ring, BASE - 0.6, BASE + 0.6, 0.8, M.ribbon);
  m.use(M.deck); m.cap(ring, G + BASE);
  // End wall over GB Building's lower podium.
  if (lod < 2) {
    const E = ne(U_NE, FRONT, 23); band(k, E, level(E.len, MEAS.main[0][1]), 0.8, 0.6);
    band(k, E, level(E.len, MEAS.upper[0][1]), 0.6, 0.6);
    if (!lod) m.light({ pos: at(E, 12, G + 20, 6), color: '#e4eaf4', intensity: 0.35, range: 16, spill: false });
  }

  // Cecil Street: two kinked ribbons, the lower one running into the sign panel.
  band(k, F, MEAS.main, 1.1, 0.9);
  band(k, F, [MEAS.upper[0], MEAS.upper[1], [48.4, BASE]], 1.1, 0.9);
  band(k, F, [[0, 4.8], [L - 16, 4.8]], 0.4, 0.45);
  signPanel(k, F);
  // Small lit tenant sign beside the panel.
  if (lod < 2) {
    const s = L - 22;
    m.sign(F, s + 1.2, G + 6.0, s + 5.6, G + 6.7, 0.5, { text: 'Prudential', color: '#f0f0f0', weight: 600, glow: 1.0 });
    (['#e04a50', '#4a8ae0', '#e0c040', '#50b070'] as Hex[]).forEach((c, i) => {
      const x = i ? s + 5.8 + (i % 2) * 0.35 : s + 0.3, y = i ? 6.0 + (i >> 1) * 0.35 : 6.05, w = i ? 0.3 : 0.6;
      m.use(lamp(c, 0.9, { tint: c })); m.rect(F, x, G + y, x + w, G + y + w, 0.5);
    });
  }
  // Robinson Road front: entrance canopy.
  const E = robin(67, -2.6, 30.4);
  band(k, E, kink(E.len, 13.8, 0.4, 4.5, 6), 0.9);
  if (lod < 2) {
    m.use(M.ribbon); m.box(E, 8, G + 4.6, 0, 24, G + 5.1, 4, 29 | 32);
    const st = new Street(m, 1, G);
    st.run(E, 9, 23, 0.2, 4.5, 0.45, [{ cell: 'lobby', level: 0.08, color: NEUTRAL }, { cell: 'hall', level: 0.08, color: NEUTRAL }]);
    if (!lod) new Street(m, 0, G).mullions(E, 9, 23, 0.2, 4.5, 0.45, { pitch: 1.75, transom: 3 });
  }
  // Clipped hedge in a low planter along Cecil Street.
  if (lod < 2) {
    const st = new Street(m, lod, G);
    for (const [a, b] of [[0.4, 14.8], [17.8, E0 - 0.2], [E1 + 0.2, L - 0.4]]) st.planter(F, a, b, 0.7, 2.0, 0, { wall: M.granite, ht: 0.45, hedge: 0.8 });
    m.light({ pos: at(F, E0 + 7, G + 3.5, 2), color: '#f0ece6', intensity: 0.35, range: 10, live: true });
  }
}

function build(c: HeroCtx) {
  const k: K = { m: c.m, lod: c.lod, g: G };
  podium(k); middle(k); tower(k);
}

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-sbf-center', replaces: ['w48948265'], sculpt: 'st-gcecil-b-r2/sculpt.json', atlas: { maxSize: 1024 }, shadowInset: 0.6, relief: false,
  finish: {
    preset: 'new', combine: true, weather: 0.4, clear: 1.0,
    glass: { gain: 1.15, hue: 0.55, coat: 0.6, see: 0.5, distort: 0.15, grime: 0.1, blinds: 0.08, sat: 0.6, vary: 0.25, contrast: 0.7, falloff: 0.85 },
    probes: [
      { pos: P(27, G + 20, -12), reach: 60, near: 1, upright: true, facing: [-V[0], -V[1]] },
    ],
  },
  collision: [
    { ring: POD.map(([u, v]) => W(u, v)), y0: G - 2, y1: G + BASE },
    { ring: rectR(0, 0, LEN, DEP), y0: G + BASE, y1: G + CROWN },
    { ring: rectR(0.5, DEP, 20, 63), y0: G + BASE, y1: G + MID },
  ],
  build,
})];
