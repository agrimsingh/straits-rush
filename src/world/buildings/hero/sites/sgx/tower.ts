import { at, frameOn, LOCAL, type HeroFrame, type HeroMesh, type HeroSurface, type HeroWindow } from '../../api';
import { inset, orient } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import {
  APRON, BAND, bar, bevel, coat, courses, dir3, facing, FIN0, FIN1, FLOOR, FRAME, GLASS, label, lamp, ledge, LOUVRE, louvres, MOD, MODS,
  office, OUT, P2, pick, PODIUM, quadTo, rail, REFLECT, rngOf, ROOF, SHELL, SILVER, SILVER_C, SILVER_D, slab, SOFFIT, sOf, STEEL, STEEL_D,
  STONE, STONE_C, STONE_D, STONE_L, VOID, W, wallWith, type K,
} from './kit';

/** Canonical tower plan. `a` runs from the inner face to the outer end, `b` runs back from the Shenton Way front. */
export const LEN = 43.2, END_B = 25.8, REAR_A = 37.4, REAR_B = 29.8, CORE_A = -4, CORE_B = 20.4;
/** Where the podium meets the tower front. */
export const JOIN = 4.4;
const FRONT_BAYS = 30, END_BAYS = 14;
export const APRON1 = FIN1 + 3.4, CANOPY = APRON1 + 5.5;
const BAY0 = FIN0 + MOD * 1.5, BAYS = 13, BAY1 = BAY0 + MOD * BAYS, REAR_BAYS = 14, CROWN = 175, TIP = 187;
// Fins stand about 0.3 m proud, so glass still shows along the curved front at a slant.
const RECESS = 0.22, FINW = 0.14, APRON_D = -0.14;
// Along the curved front the fins close into a pale wall when seen down Shenton Way.
const PROUD = [pick(0.12, 0.0), 0.05];
const FIN_SIDE = coat('#b4b9bc', 0.5, 0.1), SLOT = coat('#2c3438', 0.6), TRANSOM = coat('#a4b0b4', 0.5, 0.15);

export const curve = (a: number) => { const t = Math.max(0, (a - 12) / (LEN - 12)); return 0.4 + 5.6 * t * t; };

export interface Tower {
  one: boolean; seed: number;
  /** Site s of canonical a. */
  s: (a: number) => number;
  P: (a: number, b: number) => Vec2;
  /** Outward-facing frame between two canonical points. */
  F: (a0: number, b0: number, a1: number, b1: number) => HeroFrame;
  ring: Vec2[];
}

export function makeTower(one: boolean): Tower {
  const s = (a: number) => (one ? 127.9 + a : 52.3 - a);
  const P = (a: number, b: number) => W(s(a), -b), c = P(20, 15);
  const ring: Vec2[] = [P(0, curve(0))];
  for (let i = 1; i <= 10; i++) { const a = (LEN * i) / 10; ring.push(P(a, curve(a))); }
  ring.push(P(LEN, END_B), P(REAR_A, END_B), P(REAR_A, REAR_B), P(CORE_A, REAR_B), P(CORE_A, CORE_B), P(0, CORE_B));
  return { one, seed: one ? 11 : 23, s, P, F: (a0, b0, a1, b1) => facing(P(a0, b0), P(a1, b1), c), ring };
}

/** Maps a canonical distance along a face to frame s. */
function along(f: HeroFrame, from: Vec2, to: Vec2) {
  const flip = sOf(f, from) > sOf(f, to), L = f.len;
  const x = (u: number) => (flip ? L - u : u);
  return { flip, x, span: (u0: number, u1: number): Vec2 => (flip ? [L - u1, L - u0] : [u0, u1]) };
}

const far = (w: HeroWindow, lod: number, bars: [number, number], frame: [number, number], frameColor = SILVER_C): HeroWindow =>
  ({ ...w, reflect: lod === 2 ? REFLECT - 0.08 : REFLECT - 0.03, lit: +(w.lit * 0.85).toFixed(2), bars, frame, frameColor });

export function tower(k: K, t: Tower) {
  fins(k, t);
  innerFace(k, t);
  core(k, t);
  rear(k, t);
  roof(k, t);
}

// ---------- finned faces ----------

interface Facet { f: HeroFrame; i: number; face: number }

function facets(t: Tower): Facet[] {
  const out: Facet[] = [];
  for (let i = 0; i < FRONT_BAYS; i++) {
    const a0 = (LEN * i) / FRONT_BAYS, a1 = (LEN * (i + 1)) / FRONT_BAYS;
    out.push({ f: t.F(a0, curve(a0), a1, curve(a1)), i, face: 0 });
  }
  for (let i = 0; i < END_BAYS; i++) {
    const b = (j: number) => curve(LEN) + ((END_B - curve(LEN)) * j) / END_BAYS;
    out.push({ f: t.F(LEN, b(i), LEN, b(i + 1)), i, face: 1 });
  }
  return out;
}

// One 8.4 m module: a dark slot, the pale spandrel band, another slot, then four equal lights.
const SLOT_H = 0.28, SILL = 1.5, CELL = 3, LIGHT = (MOD - SILL) / 4;
const cellOf = (i: number) => Math.floor(i / CELL);

/** Two storeys of one finned bay. The module is 1 m wide and scaled to the facet. */
function finBay(m: HeroMesh, near: boolean) {
  return m.module(`fin-${+near}`, (q) => {
    const f = LOCAL, w = 1, d = -RECESS, o = d + 0.08, b0 = SLOT_H, b1 = SILL - SLOT_H;
    q.use(SLOT); q.rect(f, 0, 0, w, b0, d); q.rect(f, 0, b1, w, SILL, d);
    q.use(BAND);
    if (near) rail(q, f, 0, w, 0, [[b0, d], [b0 + 0.04, o - 0.03], [b0 + 0.07, o], [b1 - 0.07, o], [b1 - 0.04, o - 0.03], [b1, d]]);
    else rail(q, f, 0, w, 0, [[b0, d], [b0 + 0.06, o], [b1 - 0.06, o], [b1, d]]);
    q.use(TRANSOM);
    for (let i = 1; i < 4; i++) {
      const h = SILL + i * LIGHT;
      if (near) rail(q, f, 0, w, h, [[-0.08, d], [-0.06, d + 0.06], [0.06, d + 0.06], [0.08, d]]);
      else q.rect(f, 0, h - 0.07, w, h + 0.07, d + 0.03);
    }
    q.pane(f, 0, SILL, w, SILL + 2 * LIGHT, d, { room: 'office', lit: 0 });
    q.pane(f, 0, SILL + 2 * LIGHT, w, MOD, d, { room: 'office', lit: 0 });
  });
}

/** Tapered fin end running into the apron. */
function finEnd(m: HeroMesh, up: boolean, out: number) {
  return m.module(`finend-${+up}-${out}`, (q) => {
    const f = LOCAL, L = 1.9, sg = up ? 1 : -1, back = APRON_D, W0 = FINW;
    const P = (s: number, h: number, d: number) => at(f, s, h * sg, h ? d : d + out);
    const n: Vec3 = [0, sg, 1];
    q.use(SILVER);
    quadTo(q, P(-W0 + 0.04, 0, 0), P(W0 - 0.04, 0, 0), P(0.05, L, back + 0.04), P(-0.05, L, back + 0.04), n);
    quadTo(q, P(-W0, 0, -0.05), P(-W0 + 0.04, 0, 0), P(-0.05, L, back + 0.04), P(-0.08, L, back), [-1, 0, 1]);
    quadTo(q, P(W0 - 0.04, 0, 0), P(W0, 0, -0.05), P(0.08, L, back), P(0.05, L, back + 0.04), [1, 0, 1]);
    q.use(FIN_SIDE);
    quadTo(q, P(-W0, 0, -RECESS), P(-W0, 0, -0.05), P(-0.08, L, back), P(-0.08, L, back - 0.01), [-1, 0, 0]);
    quadTo(q, P(W0, 0, -0.05), P(W0, 0, -RECESS), P(0.08, L, back - 0.01), P(0.08, L, back), [1, 0, 0]);
  });
}

function fins(k: K, t: Tower) {
  const { m, lod, g } = k, y0 = g + FIN0, y1 = g + FIN1, ya = g + SOFFIT, yt = g + APRON1;
  const all = facets(t);
  const hidden = (i: number) => ((i + 1) * LEN) / FRONT_BAYS <= JOIN + 0.2;

  if (lod > 0) {
    // One quad per cell, following the curve in chords.
    const step = lod === 1 ? CELL : 6;
    for (const face of [0, 1]) {
      const n = face ? END_BAYS : FRONT_BAYS;
      const pt = (i: number) => { const u = i / n; return face ? t.P(LEN, curve(LEN) + (END_B - curve(LEN)) * u) : t.P(LEN * u, curve(LEN * u)); };
      for (let i = 0; i < n; i += step) {
        const j = Math.min(n, i + step), f = facing(pt(i), pt(j), t.P(20, 15)), c = cellOf(i);
        m.use(APRON); m.rect(f, 0, ya, f.len, y0, -0.15); m.rect(f, 0, y1, f.len, yt, -0.15);
        if (lod === 2) {
          m.pane(f, 0, y0, f.len, y1, -0.2, { room: 'office', tint: GLASS, lit: 0.55, kelvin: 4300, reflect: REFLECT - 0.06, cell: [4.3, MOD], litShare: 0.24, seed: t.seed + i + face * 50, bars: [3, 4], frame: [0.22, 0.13], frameColor: SILVER_C });
          continue;
        }
        for (let q = 0; q < MODS; q++) {
          const y = y0 + q * MOD;
          m.use(SLOT); m.rect(f, 0, y, f.len, y + SILL, -RECESS);
          m.use(BAND); m.box(f, 0, y + SLOT_H, -RECESS, f.len, y + SILL - SLOT_H, -RECESS + 0.08, 1 | 32);
          for (let h = 0; h < 2; h++) m.pane(f, 0, y + SILL + h * 2 * LIGHT, f.len, y + SILL + (h + 1) * 2 * LIGHT, -RECESS, far(office(t.seed, q * 2 + h, face, c), lod, [j - i, 2], [0.04, 0.02], '#8e9aa0'));
        }
        for (let i2 = i; i2 < j; i2++) {
          const s = ((i2 - i) / (j - i)) * f.len;
          m.use(SILVER); m.box(f, s - FINW, y0 - 1.2, -RECESS, s + FINW, y1 + 1.2, PROUD[face], 1);
          m.use(FIN_SIDE); m.box(f, s - FINW, y0 - 1.2, -RECESS, s + FINW, y1 + 1.2, PROUD[face], 4 | 8);
        }
      }
    }
  } else {
    for (const { f, i, face } of all) {
      const c = cellOf(i), n = face ? END_BAYS : FRONT_BAYS, cnt = Math.min(CELL, n - c * CELL);
      const slot = t.one ? i % CELL : cnt - 1 - (i % CELL);
      const start = face === 0 && hidden(i) ? 1 : 0, A = APRON_D;
      for (const [a, b] of [[ya, y0], [y1, yt]]) {
        m.use(APRON); m.rect(f, 0.03, a, f.len - 0.03, b, A);
        m.use(SILVER_D);
        m.quad(at(f, 0, a, A - 0.06), at(f, 0.03, a, A), at(f, 0.03, b, A), at(f, 0, b, A - 0.06));
        m.quad(at(f, f.len - 0.03, a, A), at(f, f.len, a, A - 0.06), at(f, f.len, b, A - 0.06), at(f, f.len - 0.03, b, A));
      }
      m.use(APRON);
      rail(m, f, 0, f.len, y0, [[0, A], [0, -RECESS]]); rail(m, f, 0, f.len, y1, [[0, -RECESS], [0, A]]);
      rail(m, f, 0, f.len, ya, [[0, -0.8], [0.25, A]]);
      rail(m, f, 0, f.len, yt, [[0, A], [0.1, A - 0.1], [0.1, -1.2]]);
      m.use(SILVER_D); rail(m, f, 0, f.len, ya + 0.6, [[0, A], [0.05, A + 0.08], [0.14, A + 0.08], [0.19, A]]);
      rail(m, f, 0, f.len, yt - 0.5, [[0, A], [0.05, A + 0.06], [0.12, A + 0.06], [0.17, A]]);
      // Continuous chamfered fin on the left edge of each facet.
      const yb = y0 + start * MOD;
      const O = PROUD[face], prof: Vec2[] = [[-FINW, -RECESS], [-FINW, O - 0.05], [-FINW + 0.04, O], [FINW - 0.04, O], [FINW, O - 0.05], [FINW, -RECESS]];
      for (let p = 0; p < prof.length - 1; p++) {
        const [a, da] = prof[p], [b, db] = prof[p + 1];
        m.use(p === 0 || p === 4 ? FIN_SIDE : SILVER);
        m.quad(at(f, a, yb, da), at(f, b, yb, db), at(f, b, y1, db), at(f, a, y1, da));
      }
      m.place(finEnd(m, true, O), f, 0, y1, 0);
      if (!start) m.place(finEnd(m, false, O), f, 0, y0, 0);
      for (let q = start; q < MODS; q++) {
        m.place(finBay(m, q < 7 || (face === 1 && t.one)), f, 0, y0 + q * MOD, 0, {
          scale: [f.len, 1, 1],
          win: (_, h) => {
            const w = office(t.seed, q * 2 + h, face, c), r = rngOf(t.seed * 7919 + q * 131 + h * 61 + i + face * 40);
            const blind = w.blind ? Math.min(0.9, Math.max(0.2, w.blind + r.range(-0.1, 0.1))) : 0;
            return { ...w, blind: +blind.toFixed(2), crop: [slot / cnt, 0, (slot + 1) / cnt, 1] };
          },
        });
      }
    }
  }
  // Corner pier where the two finned faces meet, and closers at both ends.
  const cf = t.F(LEN - 0.5, curve(LEN) - 0.5, LEN + 0.5, curve(LEN) + 0.5);
  m.use(SILVER);
  const pier = (f: HeroFrame, a: number, b: number, h: number, d0: number, d1: number) => {
    if (lod) m.box(f, a, h, d0, b, yt, d1, 1 | 4 | 8 | 16); else bevel(m, f, a, h, d0, b, yt, d1, 0.1, 16);
  };
  pier(cf, 0.1, cf.len - 0.1, ya, -1.5, 0.1);
  const e1 = t.F(LEN, END_B - 0.7, LEN, END_B + 0.3);
  pier(e1, 0, e1.len, ya, -1.1, 0.1);
  const e0 = t.F(0, curve(0), 0.6, curve(0.6));
  pier(e0, 0, e0.len, g + PODIUM - 1, -1.1, 0.1);

  if (t.one) {
    // Each word follows its own chord of the curve.
    const words: [string, number, number][] = [['SGX', 23.6, 28.2], ['CENTRE', 28.0, 37.0], ['1', 36.8, 38.0]];
    for (const [text, a0, a1] of words) {
      const f = t.F(a0, curve(a0), a1, curve(a1));
      label(m, f, f.len / 2, ya + 0.95, f.len, 1.7, 0.4, { text, color: '#d8dce0', glow: 2.0, font: 'sans', weight: 700 });
    }
    if (lod === 0) {
      const f = t.F(22.4, curve(22.4), 39.4, curve(39.4));
      for (const s of [4, 12]) m.light({ pos: at(f, s, ya - 0.5, 2.5), color: '#fff0dc', intensity: 0.5, range: 8, dir: dir3(f, 0, 1, -0.6), cone: 0.9, spill: false });
    }
  }
}

// ---------- inner face ----------

const U0 = 2.6, U1 = CORE_B - 0.4 - curve(0);

function innerFace(k: K, t: Tower) {
  const { m, lod, g } = k, b0 = curve(0), p0 = t.P(0, b0), p1 = t.P(0, CORE_B);
  const f = t.F(0, b0, 0, CORE_B), A = along(f, p0, p1), L = f.len;
  const [s0, s1] = A.span(U0, U1), yb = g + BAY0, yt = g + BAY1, yc = g + CROWN;
  const [o0, o1] = A.span(3.6, 16.2), oy0 = yt + 2.4, oy1 = yc - 13;
  const wall = (a: number, b: number, c: number, e: number) => courses(k, f, a, b, c, e, 0, 2.1);

  wallWith([[s0, yb, s1, yt], [o0, oy0, o1, oy1]], 0, g + PODIUM - 0.5, L, yc, wall);
  // Back of the crown wall and the opening's reveals.
  m.use(STONE);
  m.reveal(f, o0, oy0, o1, oy1, -1.6, 0);
  wallWith([[o0, oy0, o1, oy1]], 0, oy0 - 1, L, yc, (a, b, c, e) => m.box(f, a, b, -1.6, c, e, -1.5, 2));
  m.box(f, 0, yc - 0.1, -1.6, L, yc, 0, 16);
  m.box(f, 0, oy0 - 1, -1.6, L, yc, 0, A.flip ? 8 : 4);
  // Plant room seen through the opening.
  const ph = g + APRON1;
  m.use(coat('#a9adb0', 0.5, 0.3));
  m.box(f, o0 - 1, oy0 - 1, -10, o1 + 1, ph, -5, 1 | 4 | 8 | 16);
  if (lod === 0) { m.use(SILVER_D); for (let s = o0; s < o1; s += 1.2) m.box(f, s, oy0, -5, s + 0.12, ph, -4.8, SHELL); }

  if (lod === 0) {
    m.use(STONE_D); m.reveal(f, s0, yb, s1, yt, -1.1, 0);
    m.use(STONE_L);
    for (const s of [s0 - 0.5, s1]) bevel(m, f, s, yb - 0.5, 0, s + 0.5, yt + 0.5, 0.22, 0.06);
    ledge(m, f, s0, s1, yb - 0.5, yb, 0, 0.3); ledge(m, f, s0, s1, yt, yt + 0.5, 0, 0.3);
    ledge(m, f, 0, L, yc - 0.6, yc, 0, 0.25);
    ledge(m, f, o0 - 0.3, o1 + 0.3, oy0 - 0.4, oy0, -0.2, 0.3);
  }
  for (let i = 0; i < BAYS; i++) innerBay(k, t, f, A, i, yb + i * MOD);

  // Sign panel.
  const sc = A.x(11.2);
  if (t.one) {
    label(m, f, sc, oy1 + 4.5, 10, 3.6, 0.12, { text: 'SGX', color: '#1f3f8a', glow: 2.2, font: 'sans', weight: 700 });
  } else {
    m.use({ ...coat('#1d3f9e', 0.4), glow: 1.2, glowColor: '#3a6cff' }); m.box(f, sc - 1.5, oy1 + 7, 0, sc + 0.7, oy1 + 9.8, 0.2, OUT);
    m.use({ ...coat('#e8c21e', 0.4), glow: 1.2, glowColor: '#ffd23a' }); m.box(f, sc + 0.7, oy1 + 7, 0, sc + 1.5, oy1 + 9.8, 0.2, OUT);
    label(m, f, sc, oy1 + 3.8, 9, 2.4, 0.12, { text: 'AVIVA', color: '#1d3f9e', glow: 2.2, font: 'sans', weight: 700 });
  }
  if (lod === 0) for (const u of [6.5, 13.3]) m.light({ pos: at(f, A.x(u), oy1 + 0.5, 3), color: '#ffe8cc', intensity: 1.6, range: 16, dir: dir3(f, 0, 1, -0.35), cone: 0.7 });

  // Twin masts on brackets.
  const m0 = yt - 1, m1 = g + TIP, us = [1.4, 4.6];
  m.use(STEEL);
  for (const u of us) {
    const [x, z] = P2(f, A.x(u), 1.6);
    if (lod === 2) m.box(f, A.x(u) - 0.25, m0, 1.35, A.x(u) + 0.25, m1, 1.85, 15);
    else { m.cyl(x, z, 0.26, m0, yc + 6, lod ? 5 : 10, 0.2); m.cyl(x, z, 0.14, yc + 6, m1, lod ? 4 : 8, 0.05); }
  }
  const [r0, r1] = A.span(us[0], us[1]);
  for (let y = m0 + 1; y < m1 - 4; y += lod === 2 ? 12 : 6) {
    m.use(STEEL_D);
    if (y < yc) m.box(f, r0 - 0.5, y, y > oy0 && y < oy1 ? -1.2 : 0, r1 + 0.5, y + 0.35, 2.1, OUT);
    else m.box(f, r0, y, 1.5, r1, y + 0.18, 1.7, OUT);
    if (lod === 0) {
      bar(m, at(f, r0, y + 0.3, 1.6), at(f, r1, y + 5.9, 1.6), 0.1, 3);
      for (const s of [r0, r1]) bar(m, at(f, s, y + 3, 1.6), at(f, s, y + 3, 2.8), 0.08, 3);
    }
  }
  m.use(lamp('#ff3020', 3, '#a02018'));
  for (const s of [r0, r1]) m.box(f, s - 0.2, m1 - 0.4, 1.4, s + 0.2, m1, 1.8, 63);
}

function innerBay(k: K, t: Tower, f: HeroFrame, A: ReturnType<typeof along>, i: number, y: number) {
  const { m, lod } = k, [s0, s1] = A.span(U0, U1), w = s1 - s0, sill = 1.3, d = -1.1;
  const fl = 3 + i * 2, N = 5, cw = w / N;
  const cell = (c: number) => (A.flip ? N - 1 - c : c);
  const [l0, l1] = A.span(U0 - 1.6, U0 + 6.5);
  if (lod === 2) {
    m.use(BAND); m.rect(f, s0, y, s1, y + sill, 0);
    for (let h = 0; h < 2; h++) m.pane(f, s0, y + (h ? FLOOR : sill), s1, y + (h + 1) * FLOOR, 0, far(office(t.seed, fl + h, 2, 1), 2, [10, 3], [0.02, 0.12]));
    m.use(SILVER); m.box(f, l0, y + 0.6, 0, l1, y + 1.2, 1.6, 1 | 32 | 16);
    return;
  }
  const gd = lod ? -0.4 : d;
  m.use(BAND);
  if (lod) m.box(f, s0, y, gd, s1, y + sill, -0.1, 1 | 32);
  else rail(m, f, s0, s1, y, [[0, d], [0.15, -0.5], [0.25, -0.5], [0.3, -0.32], [0.4, -0.22], [sill - 0.18, -0.22], [sill - 0.08, -0.32], [sill, d]]);
  for (let h = 0; h < 2; h++) for (let c = 0; c < N; c++) {
    // The strip beside the core is darker glass.
    const W0 = cell(c) === N - 1 ? { ...office(t.seed, fl + h, 2, N - 1, '#1a3a44', 0.5), lit: 0, blind: 0 } : office(t.seed, fl + h, 2, cell(c)), a = s0 + c * cw, h0 = y + (h ? FLOOR : sill), h1 = y + (h + 1) * FLOOR;
    if (lod) m.pane(f, a, h0, a + cw, h1, gd, far(W0, 1, [2, 3], [0.02, 0.08], '#8a9096'));
    else for (let p = 0; p < 2; p++) m.pane(f, a + (p * cw) / 2, h0, a + ((p + 1) * cw) / 2, h1, gd, { ...W0, crop: [p / 2, 0, p / 2 + 0.5, 1] });
  }
  // Projecting ledge at the front end.
  m.use(SILVER);
  if (lod) m.box(f, l0, y + 0.7, -0.1, l1, y + 1.15, 1.7, OUT);
  else {
    ledge(m, f, l0, l1, y + 0.75, y + 1.15, -0.3, 1.8, 0.08);
    m.use(SILVER_D); ledge(m, f, l0 + 0.8, l1 - 0.8, y + 0.55, y + 0.75, -0.3, 1.0, 0.05);
  }
  if (lod) {
    m.use(TRANSOM); for (let j = 0; j < 6; j++) m.box(f, s0, y + sill + 0.9 + j * 1.1, gd, s1, y + sill + 1.0 + j * 1.1, gd + 0.2, 1 | 32);
    return;
  }
  const mod = m.module(`inner-${w.toFixed(2)}-${+A.flip}`, (q) => {
    const F = LOCAL;
    q.use(FRAME);
    for (let p = 1; p < N * 2; p++) { const s = (p * w) / (N * 2); q.box(F, s - 0.05, sill, d, s + 0.05, MOD, d + 0.2, SHELL); }
    // Hangers carrying the sunshades.
    q.use(STEEL_D);
    for (let p = 1; p < N; p++) { const s = p * cw; q.box(F, s - 0.03, sill, d + 0.55, s + 0.03, MOD, d + 0.68, SHELL); }
    q.use(TRANSOM);
    for (let j = 0; j < 7; j++) {
      const h = sill + 0.75 + j * 1.0;
      rail(q, F, 0, w, h, [[0.08, d], [0.02, d + 0.2], [-0.03, d + 0.45], [0.04, d + 0.47], [0.14, d]]);
    }
  });
  m.place(mod, f, s0, y, 0);
}

// ---------- core and rear ----------

function core(k: K, t: Tower) {
  const { m, lod, g } = k, y0 = g + PODIUM - 0.5, y1 = g + CROWN + 1.5, c = t.P(-2, 25);
  const side = facing(t.P(CORE_A, CORE_B), t.P(CORE_A, REAR_B), c), front = facing(t.P(CORE_A, CORE_B), t.P(0, CORE_B), c);
  const back = facing(t.P(0, CORE_B), t.P(0, REAR_B), c);
  courses(k, side, 0, y0, side.len, y1, 0, 2.1);
  courses(k, front, 0, y0, front.len, y1, 0, 2.1);
  courses(k, back, 0, g + BAY1, back.len, y1, 0, 4.2);
  if (lod === 0) {
    m.use(STONE_L); ledge(m, side, -0.2, side.len + 0.2, y1 - 0.6, y1, 0, 0.25); ledge(m, front, 0, front.len, y1 - 0.6, y1, 0, 0.25);
    // Chamfered corner pier.
    const cs = sOf(side, t.P(CORE_A, CORE_B)) < 1 ? 0 : side.len - 0.6;
    bevel(m, side, cs, y0, 0, cs + 0.6, y1 - 0.6, 0.15, 0.06, 0);
  }
  m.use(ROOF); m.cap([t.P(CORE_A, CORE_B), t.P(0, CORE_B), t.P(0, REAR_B), t.P(CORE_A, REAR_B)], y1);
}

function rear(k: K, t: Tower) {
  const { m, lod, g } = k, y0 = g + PODIUM - 0.5, yc = g + CROWN + 1.5;
  const p0 = t.P(CORE_A, REAR_B), p1 = t.P(REAR_A, REAR_B), f = t.F(CORE_A, REAR_B, REAR_A, REAR_B), A = along(f, p0, p1);
  const split = 13, hi = g + APRON1 + 6, lo = g + APRON1 - 4, g0 = g + BAY0, g1 = g + BAY0 + MOD * REAR_BAYS;
  const [c0, c1] = A.span(0, split), [r0, r1] = A.span(split, f.len);
  const [a0, a1] = A.span(4.5, 11.5), [b0, b1] = A.span(15, f.len - 2.5), [v0, v1] = A.span(5, 11);
  // Thin grooves alias at the distances this wall is seen from.
  const wall = (a: number, b: number, c: number, e: number) => { m.use(STONE); m.rect(f, a, b, c, e, 0); };
  wallWith([[a0, g0, a1, g1], [v0, yc - 16, v1, yc - 10]], c0, y0, c1, yc, wall);
  wallWith([[b0, g0, b1, g1]], r0, y0, r1, lo, wall);
  // Sloping top of the rear wall, with thickness.
  const xs = A.x(split), xe = A.x(f.len);
  const top: Vec2[] = A.flip ? [[xe, lo], [xs, lo], [xs, hi]] : [[xs, lo], [xe, lo], [xs, hi]];
  m.use(STONE); slab(m, f, top, -1.2, 0);
  m.box(f, r0, g + APRON1 - 8, -1.2, r1, lo, -1.1, 2);
  m.poly(top.slice().reverse().map(([s, h]) => at(f, s, h, -1.2)));
  m.box(f, c0, lo, -1.2, c1, yc, -1.1, 2);
  m.box(f, xs - 0.6, lo, -8, xs + 0.6, yc, 0, 4 | 8 | 16);
  m.use(STONE_D); m.reveal(f, v0, yc - 16, v1, yc - 10, -1, 0);
  m.use(LOUVRE); m.rect(f, v0, yc - 16, v1, yc - 10, -1);
  if (lod === 0) { m.use(STEEL_D); louvres(m, f, v0, yc - 16, v1, yc - 10, -0.5, 0.5, 0.3); }

  for (const [s0, s1, face] of [[a0, a1, 3], [b0, b1, 4]]) {
    const w = s1 - s0, N = Math.round(w / 4.5), cw = w / N, d = lod === 2 ? 0 : -1.0, n = REAR_BAYS;
    if (lod === 2) {
      m.pane(f, s0, g0, s1, g1, 0, { room: 'office', tint: GLASS, lit: 0.55, kelvin: 4300, reflect: REFLECT - 0.06, cell: [cw, FLOOR], litShare: 0.2, seed: t.seed + face, bars: [3, 1], frame: [0.04, 0.16], frameColor: STONE_C });
      continue;
    }
    m.use(STONE_D); m.reveal(f, s0, g0, s1, g1, d, 0);
    for (let i = 0; i < n; i++) {
      const y = g0 + i * MOD;
      m.use(BAND);
      if (lod) m.box(f, s0, y, d, s1, y + 1.1, d + 0.4, 1 | 32); else rail(m, f, s0, s1, y, [[0, d], [0.1, d + 0.3], [0.2, d + 0.4], [0.5, d + 0.4], [0.55, d + 0.33], [0.6, d + 0.4], [0.95, d + 0.4], [1.05, d + 0.3], [1.1, d]]);
      for (let h = 0; h < 2; h++) for (let c = 0; c < N; c++) {
        const win = office(t.seed, 3 + i * 2 + h, face, c);
        m.pane(f, s0 + c * cw, y + (h ? FLOOR : 1.1), s0 + (c + 1) * cw, y + (h + 1) * FLOOR, d, lod ? far(win, 1, [3, 1], [0.02, 0.05], '#8a9096') : win);
      }
    }
    if (lod === 1) {
      m.use(STEEL_D);
      for (let i = 0; i < n; i++) m.box(f, s0, g0 + i * MOD + FLOOR - 0.08, d, s1, g0 + i * MOD + FLOOR + 0.08, d + 0.3, 1 | 32);
    }
    if (lod === 0) {
      m.use(STONE_L);
      for (const s of [s0 - 0.5, s1]) bevel(m, f, s, g0 - 0.5, 0, s + 0.5, g1 + 0.5, 0.25, 0.06);
      ledge(m, f, s0, s1, g0 - 0.5, g0, 0, 0.3); ledge(m, f, s0, s1, g1, g1 + 0.5, 0, 0.3);
      // Projecting floor-line sunshade in every bay.
      m.use(STEEL_D);
      for (let i = 0; i < n; i++) rail(m, f, s0, s1, g0 + i * MOD + FLOOR, [[0.02, d], [-0.04, d + 0.45], [0.04, d + 0.47], [0.14, d]]);
      m.use(FRAME);
      for (let p = 1; p < N * 3; p++) { const s = s0 + (p * cw) / 3; m.box(f, s - 0.05, g0, d, s + 0.05, g1, d + 0.15, SHELL); }
      for (let i = 0; i < n; i++) for (const h of [2.6, FLOOR + 2.1]) m.box(f, s0, g0 + i * MOD + h, d, s1, g0 + i * MOD + h + 0.1, d + 0.2, 1 | 16 | 32);
    }
    if (face === 4) { const s = A.x(15 + w * 0.25); m.use(BAND); m.box(f, s - 0.35, g0, d, s + 0.35, g1, d + 0.8, SHELL); }
  }
  // Notch at the outer rear corner.
  const n1 = facing(t.P(REAR_A, END_B), t.P(LEN, END_B), t.P(40, 20)), n2 = facing(t.P(REAR_A, END_B), t.P(REAR_A, REAR_B), t.P(30, 28));
  courses(k, n1, 0, g + SOFFIT, n1.len, g + APRON1, 0, 2.1);
  courses(k, n2, 0, g + SOFFIT, n2.len, lo, 0, 2.1, { ...STONE_L, ao: 1.5 });
}

// ---------- roof ----------

function roof(k: K, t: Tower) {
  const { m, lod, g } = k, deck = g + APRON1 - 1.5, yc = g + CANOPY;
  m.use(ROOF); m.cap(t.ring, deck);
  if (lod === 0) {
    // Backing stops under the crown opening; above that it only lines the finned faces.
    m.use(VOID); m.prism(inset(orient(t.ring), 1.5), g + SOFFIT, g + BAY1, false);
    const up: Vec2[] = [t.P(11, curve(11) + 1.5)];
    for (let i = 1; i <= 6; i++) { const a = 11 + ((LEN - 12.5) * i) / 6; up.push(t.P(a, curve(a) + 1.5)); }
    up.push(t.P(LEN - 1.5, END_B - 1.5), t.P(REAR_A - 1.5, END_B - 1.5), t.P(REAR_A - 1.5, REAR_B - 1.5), t.P(11, REAR_B - 1.5));
    m.prism(up, g + BAY1, deck, false);
  }
  // Inner parapet.
  m.use(SILVER_D);
  const inner = orient(inset(orient(t.ring), 1.2)), o = t.P(0, 0), ax = t.P(1, 0);
  const aOf = (p: Vec2) => (p[0] - o[0]) * (ax[0] - o[0]) + (p[1] - o[1]) * (ax[1] - o[1]);
  if (lod < 2) for (let i = 0; i < inner.length; i++) {
    const p = inner[(i + 1) % inner.length], q = inner[i]; if (aOf(p) < 3 && aOf(q) < 3) continue;
    const f = frameOn(p, q); m.rect(f, 0, deck, f.len, g + APRON1 + 0.1);
  }
  // Plant enclosure under the canopy.
  const plant = [t.P(12, 8), t.P(34, 9), t.P(34, 23), t.P(12, 23)];
  m.use(LOUVRE); m.prism(plant, deck, yc - 2.5);
  if (lod === 0) {
    m.use(STEEL_D);
    for (let a = 6; a <= 40; a += 8.5) for (const b of [curve(a) + 3, 22]) { const [x, z] = t.P(a, b); m.cyl(x, z, 0.3, deck, yc, 8, 0.3, false); }
    // Ribs under the canopy and blades on the plant screen.
    for (let a = 6; a <= 42; a += 4) {
      const f = t.F(a, curve(a) - 1.5, a, 24); m.box(f, 0, yc - 0.4, -0.15, f.len, yc, 0.15, 1 | 2 | 32);
    }
    const pr = orient(plant);
    for (let i = 0; i < 4; i++) { const f = frameOn(pr[i], pr[(i + 1) % 4]); louvres(m, f, 0, deck + 0.6, f.len, yc - 2.7, 0.3, 0.6, 0.3); }
    m.use(coat('#9a9ea2', 0.5, 0.3));
    for (const a of [16, 24, 31]) m.prism([t.P(a, 24), t.P(a + 4, 24), t.P(a + 4, 27.5), t.P(a, 27.5)], deck, deck + 3);
  }
  // Floating curved canopy.
  const N = lod === 2 ? 5 : 10, edge: Vec2[] = [], back: Vec2[] = [];
  for (let i = 0; i <= N; i++) { const a = 3 + ((LEN + 2.2 - 3) * i) / N; edge.push(t.P(a, curve(Math.min(a, LEN)) - 2.2)); back.push(t.P(a, 24.5)); }
  const ring = [...edge, back[N], back[0]];
  const slots: Vec2[][] = lod === 2 ? [] : [0, 1, 2].map((i) => { const b = 9 + i * 4.6; return [t.P(LEN - 3.5, b), t.P(LEN - 1.5, b), t.P(LEN - 1.5, b + 3.8), t.P(LEN - 3.5, b + 3.8)]; });
  const under: HeroSurface = { ...coat('#5a5e63', 0.5, 0.3), glow: 0.12, glowColor: '#cfdcff' };
  m.use(coat('#b8bcc0', 0.4, 0.4)); m.cap(ring, yc + 0.7, false, slots);
  m.use(under); m.cap(ring, yc, true, slots);
  m.use(STEEL);
  const c = t.P(22, 14);
  for (let i = 0; i < ring.length; i++) {
    const f = facing(ring[i], ring[(i + 1) % ring.length], c);
    if (lod) m.rect(f, 0, yc, f.len, yc + 0.7); else rail(m, f, 0, f.len, yc, [[0, -0.3], [0.25, 0], [0.5, 0], [0.7, -0.3]]);
  }
  for (const s of slots) {
    const mid: Vec2 = [(s[0][0] + s[2][0]) / 2, (s[0][1] + s[2][1]) / 2];
    for (let i = 0; i < 4; i++) { const o = facing(s[i], s[(i + 1) % 4], mid), f = frameOn(P2(o, o.len, 0), o.o); m.rect(f, 0, yc, f.len, yc + 0.7); }
  }
  if (lod === 0) {
    m.use(lamp('#dfe8ff', 1.2, '#8a8e92'));
    for (let i = 0; i < N; i++) { const f = facing(edge[i], edge[i + 1], c); m.box(f, 0, yc - 0.08, -0.9, f.len, yc, -0.6, 1 | 32); }
  }
}
