import { Rng, shadeHex } from '../../../core/geom';
import type { Hex, Vec2 } from '../../../core/types';
import { at, LOCAL } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { FIT } from './fit';
import { beam, coat, plant, post, rectRing, sweep } from './kit';
import type { K, Tenant } from './kit';
import { FL, M, NF, POD, ring, T0, T1, TL, TOP, TOWER, TW } from './plan';

// Pier widths measured on the frontal photo from across Raffles Quay.
const MAJOR = FIT.major, MINOR = FIT.minor, CORNER = FIT.corner;
const GROUPS = [[3, 3, 3, 3], [3, 1, 3, 3, 1, 3], [3, 3, 3, 3], [3, 1, 3, 3, 1, 3]];
/** Depths: glazing and minor piers. LOD1 sits behind LOD0 so the shadow proxy stays clear of the glass. */
const GD = -FIT.recess, MD = -FIT.step, SINK = 0.45;
const SPLIT = FIT.split;
// Crown rows above the last office floor.
const P0 = 1.0, P1 = 2.6, P2 = 3.5, S0 = 4.7, S1 = 6.0, FASCIA = 11.6;
const BAR: Hex = '#2a3540';

const pier = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ ...coat(tint, 0.6), ...o });
const WHITE = pier(FIT.white), FLANK = pier(FIT.flank), SHADE = pier(shadeHex(FIT.flank, 0.85), { ao: 0.8 });
const bar: HeroSurface = { ...M.bar, tint: BAR };

// Lit floors after the 2025 dusk photo, counted from the top: [from top, level, kelvin, from, to].
const LIT: [number, number, number, number, number][] = [
  [9, 0.8, 4600, 0.25, 1], [10, 0.9, 5000, 0.3, 1], [11, 0.85, 4400, 0.2, 1], [12, 0.75, 5200, 0, 0.85], [13, 0.8, 4200, 0.3, 0.8],
  [14, 0.85, 4800, 0, 0.6], [19, 0.7, 4600, 0.5, 1], [21, 0.8, 5000, 0, 0.55], [22, 0.6, 4000, 0.6, 1], [25, 0.7, 4400, 0.5, 1], [27, 0.8, 5400, 0.4, 1],
  [29, 0.7, 4600, 0, 0.5], [30, 0.85, 4600, 0.15, 1], [32, 0.7, 5000, 0.5, 1], [34, 0.7, 4200, 0, 0.5], [35, 0.8, 4800, 0.5, 0.75],
];
function floors(): Tenant[] {
  const T: Tenant[] = Array.from({ length: NF }, () => ({ on: false, lit: 0, k: 4500, room: 'office-open', from: 0, to: 1 }));
  for (const [i, lit, k, from, to] of LIT) T[NF - 1 - i] = { on: true, lit, k, room: i % 3 ? 'office-open' : 'office', from, to };
  return T;
}

interface Layout { w: number; groups: { a: number; b: number; n: number }[]; majors: number[]; minors: number[] }
function layout(len: number, g: number[]): Layout {
  const n = g.reduce((a, b) => a + b), fixed = 2 * CORNER + (g.length - 1) * MAJOR + (n - g.length) * MINOR, w = (len - fixed) / n;
  const L: Layout = { w, groups: [], majors: [], minors: [] };
  let s = CORNER;
  g.forEach((c, i) => {
    const a = s;
    for (let j = 0; j < c; j++) { s += w; if (j < c - 1) { L.minors.push(s); s += MINOR; } }
    L.groups.push({ a, b: s, n: c });
    if (i < g.length - 1) { L.majors.push(s); s += MAJOR; }
  });
  return L;
}

/** Hong Leong emblem in metres: a tall stem over an L-shaped foot, with a separate bar beneath. */
function emblem(m: HeroMesh, f: HeroFrame, s: number, h: number, d: number, t = 0.3) {
  const B = (a: number, b: number, c: number, e: number) => m.box(f, s + a, h + b, d, s + c, h + e, d + t, 61);
  B(-0.75, 1.5, 0.75, 5.4);
  B(-2.5, 0.75, -1.25, 2.7); B(-1.25, 0.75, 2.5, 1.5); B(1.2, 1.5, 2.5, 2.2); B(0.75, 1.85, 1.2, 2.2);
  B(-2.5, 0, 2.5, 0.45);
}

/** Skyline of the towers mirrored in each face: top floor of the dark reflection along the face. */
const MIRROR: number[][] = [[11, 12, 12, 11, 10, 9, 6, 6, 6, 7, 8, 8], [14, 14, 14, 16, 16, 16, 12, 12, 10, 10, 10, 7, 7, 7], [8, 8, 10, 10, 10, 12, 12, 12, 9, 9, 6, 6, 6], [12, 12, 12, 10, 10, 10, 8, 8, 11, 11, 11, 9, 9, 9]];
const r2 = (v: number) => Math.round(v * 50) / 50;
type Tone = { tint: Hex; reflect: number };
/** Glazing tone of one bay: darker where it mirrors its neighbours. */
function tone(fi: number, bay: number, i: number): Tone {
  const k = (fi === 1 ? FIT.se : 1) * (i < MIRROR[fi][bay] ? FIT.low : 1);
  return { tint: k < 0.95 ? shadeHex(FIT.glass, 0.6 + 0.4 * k) : FIT.glass, reflect: r2(FIT.refl * k) };
}
const spandrelOf = (c: Tone, seed: number): HeroWindow => ({ room: 'dark', lit: 0, depth: 0.5, seed, ...c });

function bay(m: HeroMesh, w: number) {
  return m.module(`bay${w.toFixed(2)}`, (q) => {
    q.pane(LOCAL, 0, 0, w, SPLIT, 0, { room: 'dark', tint: FIT.glass, lit: 0, reflect: FIT.refl, depth: 0.5 });
    q.pane(LOCAL, 0, SPLIT, w, FL, 0, { room: 'office', tint: FIT.glass, lit: 0, reflect: FIT.refl });
    transoms(q, LOCAL, 0, w, 0, 0);
  });
}
function transoms(m: HeroMesh, f: HeroFrame, a: number, b: number, y: number, d: number) {
  m.use(bar);
  m.rect(f, a, y + SPLIT - 0.04, b, y + SPLIT + 0.04, d + 0.03); m.rect(f, a, y, b, y + 0.07, d + 0.03);
}

/** Lit vision pane in bands, brightest under the ceiling fittings, so it keeps its shape at range. */
function litPane(m: HeroMesh, f: HeroFrame, a: number, b: number, y: number, d: number, w: HeroWindow, n: number) {
  const h = FL - SPLIT;
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0.5;
    m.pane(f, a, y + SPLIT + (h * i) / n, b, y + SPLIT + (h * (i + 1)) / n, d, { ...w, lit: r2(w.lit * (1 - FIT.fall + FIT.fall * 1.7 * t)) });
  }
}

function shaft(k: K, f: HeroFrame, fi: number, L: Layout, T: Tenant[]) {
  const { m, lod, g } = k, y0 = g + T0, y1 = g + T1, r = new Rng(300 + fi), o = lod === 1 ? -SINK : 0, gd = GD + o;
  const shift = [0, 0.15, 0.5, 0.3][fi];
  const mod = lod ? null : bay(m, L.w);
  let b0 = 0;
  L.groups.forEach((G, gi) => {
    const u = (G.a + G.b) / 2 / f.len, v = (u + shift) % 1;
    if (lod) {
      // One strip per bay keeps the true rhythm; the shader draws the transoms.
      for (let j = 0; j < G.n; j++) {
        const s = G.a + j * (L.w + MINOR), top = MIRROR[fi][b0 + j];
        for (const [i0, i1] of [[0, top], [top, NF]]) m.pane(f, s, y0 + i0 * FL, s + L.w, y0 + i1 * FL, gd - 0.06, { ...spandrelOf(tone(fi, b0 + j, i0), fi * 100 + b0 + j), bars: [lod === 2 ? 1 : 3, (i1 - i0) * 2], frameColor: BAR });
      }
    } else {
      m.use(bar);
      for (let j = 0; j < G.n; j++) for (const q of [0.22, 0.78]) {
        const s = G.a + j * (L.w + MINOR) + q * L.w;
        m.rect(f, s - 0.035, y0, s + 0.035, y1, gd + 0.04);
      }
    }
    for (let i = 0; i < NF; i++) {
      const y = y0 + i * FL, t = T[i], inside = t.on && v >= t.from && v <= t.to;
      const on = t.on ? inside && r.chance(0.95) : r.chance(0.015);
      const lit = on ? r2((t.on ? t.lit * r.range(0.75, 1.05) : r.range(0.3, 0.5)) * FIT.lit) : 0;
      const w: HeroWindow = { room: t.room, lit, kelvin: (t.on ? t.k : r.pick([4000, 4800, 5500])) + FIT.kelvin, seed: r.int(1, 99999), depth: 6 };
      const blind = r.chance(0.05) ? r2(r.range(0.3, 0.8)) : 0;
      const each = Array.from({ length: G.n }, () => (r.chance(0.12) ? 0.55 : r.range(0.85, 1.1)));
      if (lod === 2) {
        if (inside) m.pane(f, G.a, y + SPLIT, G.b, y + FL, gd, { ...w, lit: r2(t.lit * FIT.lit), ...tone(fi, b0 + Math.min(1, G.n - 1), i), bars: [G.n, 1], frameColor: BAR });
        continue;
      }
      for (let j = 0; j < G.n; j++) {
        const c = tone(fi, b0 + j, i), s = G.a + j * (L.w + MINOR), seed = fi * 900 + (b0 + j) * 40 + i;
        const lw: HeroWindow = { ...w, ...c, lit: r2(lit * each[j]) };
        if (lod) {
          if (on) litPane(m, f, s, s + L.w, y, gd, { ...lw, bars: [3, 1], frameColor: BAR }, 2);
        } else if (on) {
          m.pane(f, s, y, s + L.w, y + SPLIT, gd, spandrelOf(c, seed));
          litPane(m, f, s, s + L.w, y, gd, lw, 2);
          transoms(m, f, s, s + L.w, y, gd);
        } else {
          m.place(mod!, f, s, y, gd, { win: (q) => (q.room === 'dark' ? { ...c, seed } : !blind ? { room: 'dark', ...c, reflect: r2(c.reflect * 1.25), depth: 0.5, seed: seed + 5000 } : { ...w, ...c, blind }) });
        }
      }
    }
    b0 += G.n;
  });
  for (const s of L.minors) column(m, f, s, s + MINOR, y0, y1, gd - 0.06, MD + o, lod);
}

/** Pier with a bright front and slightly shaded flanks. */
function column(m: HeroMesh, f: HeroFrame, a: number, b: number, y0: number, y1: number, d0: number, d1: number, lod: number, top = false) {
  const c = lod ? 0 : 0.05;
  m.use(FLANK);
  m.box(f, a, y0, d0, b, y1, d1 - c, 12);
  m.use(WHITE);
  if (c) post(m, f, y0, y1, [[a, d1 - c], [a + c, d1], [b - c, d1], [b, d1 - c]]); else m.rect(f, a, y0, b, y1, d1);
  if (top) m.box(f, a, y0, d0, b, y1, d1, 16);
}

function crown(k: K, f: HeroFrame, fi: number, L: Layout) {
  const { m, lod, g } = k, y = g + T1, r = new Rng(90 + fi), back = lod === 1 ? -0.4 - SINK : -0.4;
  const glass = tone(fi, 0, NF - 1);
  L.groups.forEach((G, gi) => {
    const { a, b, n } = G;
    m.use(WHITE);
    m.rect(f, a, y, b, y + P0, back); m.rect(f, a, y + P2, b, y + S0, back);
    m.rect(f, a, y + S1, b, y + FASCIA, back);
    // Recessed band holding one row of paired windows.
    const d = back - 0.25;
    if (lod === 2) {
      m.rect(f, a, y + P0, b, y + P2, back);
      m.pane(f, a, y + P0, b, y + P1, back + 0.05, { room: 'office', lit: 0, ...glass, seed: 700 + fi * 50 + gi, cell: [L.w + MINOR, P1 - P0], frame: [0.35, 0], frameColor: FIT.white });
      m.use(coat('#4a5058', 0.8)); m.rect(f, a, y + S0, b, y + S1, back);
      m.use(FLANK); m.box(f, a, y + S1, back - 0.8, b, y + FASCIA, back, 2 | 16);
      return;
    }
    m.use(FLANK); m.reveal(f, a, y + P0, b, y + P2, d, back);
    m.use(WHITE); m.rect(f, a, y + P1, b, y + P2, d);
    for (let j = 0; j < n; j++) {
      const s = a + j * (L.w + MINOR), e = s + L.w, p = 0.22;
      m.use(WHITE);
      m.rect(f, s, y + P0, s + p, y + P1, d); m.rect(f, e - p, y + P0, j < n - 1 ? e + MINOR : e, y + P1, d);
      m.pane(f, s + p, y + P0, e - p, y + P1, d, { room: 'office', lit: 0, ...glass, blind: r.chance(0.3) ? 0.5 : 0, seed: 700 + fi * 50 + gi * 5 + j, bars: [2, 1], frameColor: BAR });
    }
    // Open plant slot.
    m.use(SHADE); m.reveal(f, a, y + S0, b, y + S1, -3.2, back);
    m.use(coat('#4a5058', 0.8)); m.rect(f, a, y + S0, b, y + S1, -3.2);
    if (lod < 2) {
      m.use(SHADE);
      for (let s = a + 1.0; s < b - 1.2; s += lod ? 2.6 : 1.8) beam(m, at(f, s, y + S0, -1.2), at(f, s + 0.8, y + S1, -1.2), 0.16);
      m.use(WHITE); sweep(m, f, a, b, [[GD - (lod ? SINK : 0), y - 0.1], [back, y]]);
      m.use(FLANK); m.rect(f, a, y + S1 + 2.8, b, y + S1 + 2.88, back + 0.02);
    }
    m.use(FLANK); m.box(f, a, y + S1, back - 0.8, b, y + FASCIA, back, 2 | 16);
  });
  if (fi === 0) {
    const G = L.groups[0];
    m.use(coat('#8a6450', 0.5)); emblem(m, f, (G.a + G.b) / 2, y + S1 + 0.1, back);
  }
}

/** Deep framed openings under the shaft on the Raffles Quay face, between columns twice the pier width. */
function transfer(k: K, f: HeroFrame, L: Layout) {
  const { m, lod, g } = k, y0 = g + POD - 1, y1 = g + T0, o0 = g + POD + 1.6, o1 = y1 - 2.5;
  const d = lod === 1 ? -0.1 - SINK : -0.1, in_ = d - 3.2, sh = 0.5;
  L.groups.forEach(({ a, b, n }, i) => {
    const e = n > 1 ? sh : 0.1, p = a + e, q = b - e;
    m.use(WHITE);
    m.rect(f, a, y0, b, o0, d); m.rect(f, a, o1, b, y1, d);
    m.rect(f, a, o0, p, o1, d); m.rect(f, q, o0, b, o1, d);
    m.use(FLANK); m.reveal(f, p, o0, q, o1, in_, d);
    m.pane(f, p, o0, q, o1, in_, { room: 'meeting', tint: '#2c3a44', lit: 0.3, kelvin: 3600, reflect: 0.15, seed: 40 + i, bars: [n, 1], frameColor: BAR });
    // Sill under the glazing.
    m.use(WHITE); m.box(f, a, y1 - 0.25, GD - (lod === 1 ? SINK : 0), b, y1, d + 0.12, 1 | 16 | 32);
    if (i === 0) { m.use({ mat: 'louvre', tint: '#5c6062' }); m.rect(f, p + 0.9, o1 + 0.9, q - 0.9, o1 + 1.5, d + 0.03); }
    if (lod === 2) return;
    // Sloped head over the opening and a low parapet across its foot.
    m.use(FLANK); sweep(m, f, p, q, [[d - 0.9, o1 - 0.7], [d, o1]]);
    m.use(WHITE);
    m.box(f, p, o0, d - 0.9, q, o0 + 0.7, d - 0.5, 1 | 16);
  });
}

export function tower(k: K) {
  const { m, lod, g } = k, T = floors(), y0 = g + POD - 1.5, yt = g + TOP, o = lod === 1 ? -SINK : 0;
  TOWER.forEach((f, fi) => {
    const L = layout(f.len, GROUPS[fi]);
    shaft(k, f, fi, L, T); crown(k, f, fi, L);
    if (fi === 1) transfer(k, f, L);
    else {
      // Glazing carries on down behind the pavilion roof.
      m.pane(f, CORNER, y0, f.len - CORNER, g + T0, GD + o - 0.08, { room: 'dark', lit: 0, depth: 0.5, seed: 60 + fi, ...tone(fi, 0, 0), bars: [L.groups.reduce((s, G) => s + G.n, 0), 5], frameColor: BAR });
      if (lod < 2) for (const s of L.minors) column(m, f, s, s + MINOR, y0, g + T0, GD + o - 0.08, MD + o, lod);
    }
    const back = fi === 1 ? -3.8 : -3.3;
    for (const s of L.majors) {
      column(m, f, s, s + MAJOR, y0, g + T1, fi === 1 ? back : GD + o - 0.1, o, lod);
      column(m, f, s, s + MAJOR, g + T1, yt, -3.3, o, lod, true);
      m.use(FLANK); m.box(f, s, g + T1 + S0, -3.3, s + MAJOR, yt, o, 2);
    }
    // Corner pier, shared with the previous face.
    const c = CORNER, q = -o;
    m.use(WHITE);
    if (lod) m.box(f, q, y0, -c, c, yt, -q, 1 | 4 | 16 | 8 | 2);
    else {
      const prof: Vec2[] = [[c, -c], [0, -c], [0, -0.1], [0.1, 0], [c, 0], [c, -c]];
      post(m, f, y0, yt, prof);
      m.cap(rectRing(f, 0, -c, c, 0), yt);
    }
  });
  const yr = g + T1 + S1;
  m.use(M.roof); m.cap(ring([[0.8, -0.8], [TW - 0.8, -0.8], [TW - 0.8, -TL + 0.8], [0.8, -TL + 0.8]]), yr);
  const f = TOWER[0];
  plant(k, f, 5, -16, 27, -8, yr, 3);
  plant(k, f, 5, -33, 27, -25, yr, 3);
  if (lod < 2) { m.use(M.white2); m.box(f, 10, yr, -23, 22, yr + 4.5, -18); }
}
