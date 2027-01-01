import { at } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { beam, coat, panels, parapet, plant, post, rectRing, spandrel, sweep } from './kit';
import type { K } from './kit';
import { hash, kelvinOf, occupancy } from './night';
import { BAR, FACES, FL, GLASS, GRADE, L0, LIGHT, layout, LP, M, NF, POD, REFL, ring, SPANDREL, STONE2, T0, T1, T2, TOP, TOWER, WING, WING_ROOF } from './plan';
import type { Col, Layout } from './plan';

/**
 * One office storey, measured on photographs: the opening takes 64% of the storey and its transom sits a third of the
 * way up. In the curtain wall the same tall pane stands over four equal short rows.
 */
const SILL = 0.75, HEAD = 3.35, TRANS = SILL + 0.9, REC = 0.14;
const SHORT_ROW = (FL - (HEAD - TRANS)) / 4;
const r2 = (v: number) => Math.round(v * 100) / 100;
/** Share of the ceiling strip's light that reaches the room below it. */
const BODY = 0.45;

function office(fi: number, i: number, s: number, key: number): HeroWindow {
  const on = occupancy(fi, i, s / FACES[fi].len);
  const lit = on ? r2(on * LIGHT * (0.8 + 0.35 * hash(fi, i, key))) : 0;
  const gain = r2(GRADE.gain * (0.92 + 0.16 * hash(fi, i, key + 80)));
  return { room: hash(i, key, fi) < 0.6 ? 'office-open' : 'office', tint: GLASS, lit, kelvin: kelvinOf(fi, i), reflect: REFL, seed: 1 + fi * 1000 + i * 20 + key, depth: 7, grade: { ...GRADE, gain } };
}
const blank = (seed: number, o: Partial<HeroWindow> = {}): HeroWindow => ({ room: 'office', tint: GLASS, lit: 0, reflect: REFL, seed, grade: GRADE, ...o });
const span = (seed: number): HeroWindow => ({ ...spandrel(SPANDREL, seed, REFL), frameColor: BAR, grade: { ...GRADE, gain: r2(GRADE.gain * 0.92) } });
const grid = (w: HeroWindow, nx: number, ny = 1): HeroWindow => ({ ...w, bars: [nx, ny], frameColor: BAR });

/** Glazing of one room. When lit, its ceiling fittings show as a bright strip over a dimmer room. */
function glazed(m: HeroMesh, f: HeroFrame, a: number, h0: number, b: number, h1: number, d: number, w: HeroWindow) {
  if (!w.lit) { m.pane(f, a, h0, b, h1, d, w); return; }
  const c = h1 - (h1 - h0) * 0.45;
  m.pane(f, a, h0, b, c, d, { ...w, lit: r2(w.lit * BODY) });
  m.pane(f, a, c, b, h1, d, w);
}

/** An opening of `n` panes with one transom. Room light gathers under the ceiling, so the lower panes stay dim. */
function opening(m: HeroMesh, f: HeroFrame, a: number, h0: number, b: number, h1: number, d: number, n: number, t: number, w: HeroWindow) {
  m.pane(f, a, h0, b, t, d, grid({ ...w, lit: r2(w.lit * 0.2), seed: (w.seed ?? 0) + 50000 }, n));
  glazed(m, f, a, t, b, h1, d, grid(w, n));
}

/** Stone between two openings of one column: two courses, jointed in line with the mullions. */
function spandrelStone(k: K, f: HeroFrame, a: number, h0: number, b: number, h1: number, n: number) {
  const rows = Math.max(1, Math.round((h1 - h0) / 0.75));
  panels(k, f, a, h0, b, h1, 0, (b - a) / n, (h1 - h0) / rows, M.stone2);
}

const SCREEN: HeroSurface = coat('#7c807e', 0.6);
const PATTERN: HeroSurface = { ...coat('#9a9e9a', 0.6), sculpt: 'screen', bounce: 0.6 };
/** Inside of the carpark decks: near black by day, an even pale green from the deck lighting at night. */
const deckGlow = (l: number): HeroSurface => ({ ...coat('#3a4442', 0.9), ao: 0.6, glow: r2(l * 0.6), glowColor: '#b4e6c4' });
const deckTile = (tile: string, l: number): HeroSurface => ({ ...coat('#3a4442', 0.9), sculpt: tile, glow: r2(l * 0.8), glowColor: '#b4e6c4' });

type Fill = 'glass' | 'fins' | 'open' | 'deep' | 'grille' | 'blank' | 'screen' | 'pattern';

/** One opening in the lower floors, with the stone above and below it. `glow` lights a carpark deck behind it. */
function hole(k: K, f: HeroFrame, a: number, b: number, y: number, h: number, s0: number, s1: number, fill: Fill, w: HeroWindow, n: number, glow = 0) {
  const { m, lod } = k, h0 = y + s0, h1 = y + s1;
  const clad = (p: number, q: number) => panels(k, f, a, p, b, q, 0, (b - a) / n, 0.8, M.stone2);
  if (fill === 'blank') { clad(y, y + h); return; }
  clad(y, h0); clad(h1, y + h);
  const screen = fill === 'screen' ? SCREEN : fill === 'pattern' ? PATTERN : null;
  if (lod) {
    if (fill === 'glass' || fill === 'deep') m.pane(f, a, h0, b, h1, 0, grid({ ...w, lit: r2(w.lit * 0.5), grade: { ...(w.grade ?? GRADE), recess: fill === 'deep' ? [0.8, 0.8] : [0.15, 0.2] } }, n, 2));
    else if (fill === 'grille') m.pane(f, a, h0, b, h1, 0, { room: 'dark', tint: '#4a3a34', lit: 0, reflect: 0.05, bars: [4, 3], frameColor: '#a8705e', mullion: false });
    else if (screen) { m.use(screen); m.rect(f, a, h0, b, h1); }
    else if (lod === 1) { m.use({ ...deckTile(fill === 'fins' ? 'fins' : 'bars', glow), sculpt: { tile: fill === 'fins' ? 'fins' : 'bars', recess: [0.4, 0.5] } }); m.rect(f, a, h0, b, h1); }
    else { m.use(fill === 'fins' ? coat('#2c4c4a') : deckGlow(glow * 0.5)); m.rect(f, a, h0, b, h1); }
    return;
  }
  if (fill === 'glass') {
    m.use(M.stoneIn); m.reveal(f, a, h0, b, h1, -REC, 0);
    opening(m, f, a, h0, b, h1, -REC, n, h0 + (h1 - h0) * 0.36, w);
    return;
  }
  if (screen) { m.use(M.stoneIn); m.reveal(f, a, h0, b, h1, -0.3, 0); m.use(screen); m.rect(f, a, h0, b, h1, -0.3); return; }
  if (fill === 'deep') {
    const depth = 1.1;
    m.use(M.stoneIn); m.reveal(f, a, h0, b, h1, -depth, 0);
    glazed(m, f, a, h0, b, h1, -depth, grid({ ...w, grade: { ...(w.grade ?? GRADE), recess: [0.6, 0.6] } }, n, 1));
    return;
  }
  if (fill === 'fins') {
    const depth = 0.6;
    m.use(M.stoneIn); m.reveal(f, a, h0, b, h1, -depth, 0);
    m.use(deckTile('deck', glow * 0.8)); m.rect(f, a, h0, b, h1, -depth);
    m.use(M.fin);
    const c = Math.round((b - a) / 0.45);
    for (let i = 0; i < c; i++) {
      const s = a + ((i + 0.5) * (b - a)) / c;
      post(m, f, h0, h1, [[s - 0.16, -depth + 0.05], [s + 0.12, -0.12], [s + 0.17, -0.15], [s - 0.11, -depth + 0.02]]);
    }
    return;
  }
  // Open carpark deck behind the opening.
  const depth = fill === 'grille' ? 3.5 : 3, e = 0.6, inside = deckGlow(glow);
  m.use(M.stoneIn); m.reveal(f, a, h0, b, h1, -1.0, 0);
  m.use(inside);
  const bayR = rectRing(f, a - e, -depth, b + e, -1.0);
  m.cap(bayR, h0 - 0.9); m.cap(bayR, h1 + 0.2, true);
  m.use(deckTile('deck', glow)); m.rect(f, a - e, h0 - 0.9, b + e, h1 + 0.2, -depth);
  m.use(inside);
  m.quad(at(f, a - e, h0 - 0.9, -1.0), at(f, a - e, h0 - 0.9, -depth), at(f, a - e, h1 + 0.2, -depth), at(f, a - e, h1 + 0.2, -1.0));
  m.quad(at(f, b + e, h0 - 0.9, -depth), at(f, b + e, h0 - 0.9, -1.0), at(f, b + e, h1 + 0.2, -1.0), at(f, b + e, h1 + 0.2, -depth));
  m.quad(at(f, b + e, h0 - 0.9, -1.0), at(f, a - e, h0 - 0.9, -1.0), at(f, a - e, h0 + 0.06, -1.0), at(f, b + e, h0 + 0.06, -1.0));
  m.quad(at(f, b + e, h1 - 0.06, -1.0), at(f, a - e, h1 - 0.06, -1.0), at(f, a - e, h1 + 0.2, -1.0), at(f, b + e, h1 + 0.2, -1.0));
  m.quad(at(f, a + 0.06, h0, -1.0), at(f, a - e, h0, -1.0), at(f, a - e, h1, -1.0), at(f, a + 0.06, h1, -1.0));
  m.quad(at(f, b + e, h0, -1.0), at(f, b - 0.06, h0, -1.0), at(f, b - 0.06, h1, -1.0), at(f, b + e, h1, -1.0));
  // A downstand beam and a column give the deck its structure.
  m.use({ ...inside, tint: '#2a3230', glow: r2(glow * 2) });
  m.box(f, a - e, h1 - 0.45, -2.2, b + e, h1 + 0.2, -1.8, 33);
  if (b - a > 4) { const c = (a + b) / 2 + 0.8; m.box(f, c - 0.3, h0 - 0.9, -2.9, c + 0.3, h1 + 0.2, -2.4, 13); }
  if (fill === 'open') {
    // Full-height dark green bars over a low rail.
    m.use(M.fin2);
    for (let s = a + 0.15; s < b - 0.08; s += 0.3) m.rect(f, s - 0.03, h0, s + 0.03, h1, -0.4);
    m.box(f, a, h0 + 1.0, -0.44, b, h0 + 1.08, -0.36, 49);
    return;
  }
  // Reddish four-bay grille with a finer grid at the foot.
  m.use(M.grille);
  const d = -0.4, gw = (b - a) / 4;
  for (let i = 1; i < 4; i++) m.box(f, a + i * gw - 0.06, h0, d - 0.12, a + i * gw + 0.06, h1, d, 13);
  for (const t of [1.05, 1.05 + (h1 - h0 - 1.05) / 2]) m.box(f, a, h0 + t - 0.06, d - 0.12, b, h0 + t + 0.06, d, 51);
  for (let i = 0; i < 4; i++) for (const q of [1 / 3, 2 / 3]) { const s = a + (i + q) * gw; m.box(f, s - 0.025, h0, d - 0.08, s + 0.025, h0 + 1.0, d - 0.03, 13); }
  for (const t of [0.35, 0.7]) m.box(f, a, h0 + t - 0.025, d - 0.08, b, h0 + t + 0.025, d - 0.03, 49);
}

/** Curtain wall over `rows` storeys: per storey one tall pane over four short rows, the lowest three of them spandrel. */
function curtain(k: K, f: HeroFrame, a: number, b: number, y0: number, rows: number, pitch: number, n: number, win: (i: number, s: number, key: number) => HeroWindow, seed: number) {
  const { m, lod } = k, w = (b - a) / n, d = lod ? 0 : -0.08, y1 = y0 + rows * pitch, q = pitch / FL;
  const tr = TRANS * q, hd = HEAD * q, row = SHORT_ROW * q;
  if (lod === 2) {
    m.pane(f, a, y0, b, y1, 0, { ...span(seed), bars: [n, rows * 3] });
    for (let i = 0; i < rows; i++) { const o = win(i, (a + b) / 2, 0); if (o.lit > 0.5 * LIGHT) m.pane(f, a, y0 + i * pitch + tr + 0.8, b, y0 + i * pitch + hd, 0.06, { ...o, lit: r2(o.lit * 0.7), bars: [n, 1], frameColor: BAR }); }
    return;
  }
  const groups = Math.max(1, Math.round(n / (lod ? 5 : 2.5)));
  const band = (p: number, r: number, c: number, s: number) => m.pane(f, a, p, b, r, d, grid(span(s), n, c));
  band(y0, y0 + tr - row, 2, seed);
  for (let i = 0; i < rows; i++) {
    const y = y0 + i * pitch;
    for (let g = 0; g < groups; g++) {
      const j0 = Math.round((g * n) / groups), j1 = Math.round(((g + 1) * n) / groups), s0 = a + j0 * w, s1 = a + j1 * w;
      const o = win(i, (s0 + s1) / 2, 10 + g);
      if (lod) glazed(m, f, s0, y + tr - row, s1, y + hd, d, grid(o, j1 - j0));
      else opening(m, f, s0, y + tr - row, s1, y + hd, d, j1 - j0, y + tr, o);
    }
    if (i < rows - 1) band(y + hd, y + pitch + tr - row, 3, seed + i + 1);
    else band(y + hd, y1, 1, seed + i + 1);
  }
}

/** Even grid of back-painted glass on the crown. */
function crownGlass(k: K, f: HeroFrame, a: number, y0: number, b: number, y1: number, seed: number) {
  const { m, lod } = k, n = Math.max(1, Math.round((b - a) / 1.55)), d = lod ? 0 : -0.08, h = y1 - y0;
  if (lod === 2) { m.pane(f, a, y0, b, y1, 0, { ...span(seed), bars: [n, Math.max(1, Math.round(h / 1.4))] }); return; }
  const storeys = Math.max(1, Math.round(h / FL)), p = h / storeys;
  for (let i = 0; i < storeys; i++) {
    const y = y0 + i * p, t = y + p * 0.42;
    m.pane(f, a, y, b, t, d, grid(span(seed + i), n));
    m.pane(f, a, t, b, y + p, d, grid(span(seed + i + 107), n, 3));
  }
}

/** Stone pier from y0 to y1. On the office floors one strong joint per storey crosses it in line with the transoms. */
function pier(k: K, f: HeroFrame, a: number, b: number, y0: number, y1: number, tower = true) {
  const { m, lod, g } = k, cut = tower ? g + T0 : y1;
  if (b - a < 0.01) return;
  if (lod === 2) { m.use(M.stone); m.rect(f, a, y0, b, y1); return; }
  if (y0 < cut) panels(k, f, a, y0, b, Math.min(y1, cut), 0, 0.6, 0.8, M.stone);
  const lo = Math.max(y0, cut);
  if (y1 <= lo) return;
  const v = lo - (g + T0 + TRANS) + FL * 10;
  const strip = (s: HeroSurface, p: number, q: number, d = 0) => {
    m.use({ ...s, joints: [0, FL, 0.07, 0.6] });
    m.quad(at(f, p, lo, d), at(f, q, lo, d), at(f, q, y1, d), at(f, p, y1, d), [p, v]);
  };
  if (lod) { strip(M.stone, a, b); return; }
  // A flush centre strip in a second tone.
  const e = (b - a) * 0.3;
  strip(M.stone, a, a + e); strip(M.stone4, a + e, b - e); strip(M.stone, b - e, b);
}

const cornerDeep = (fi: number, c: Col) => fi === 0 && c.right;

function lowerFill(fi: number, ci: number, row: number): Fill {
  if (row === 0) return 'glass';
  if (fi === 1) return row === 1 ? 'blank' : 'open';
  if (fi === 0) return ci < 2 ? 'fins' : 'open';
  return fi === 2 || fi === 6 ? 'open' : 'fins';
}

/** Deck lighting behind each carpark opening, brightest on the south chamfer. */
function deckLight(fi: number, ci: number, row: number) {
  if (fi === 1) return 0.9;
  if (fi === 2) return ci === 0 ? 0.6 : 0.4;
  return hash(fi, ci, row) < 0.6 ? 0.5 : 0.2;
}

function transferFill(fi: number, ci: number): Fill {
  if (fi % 2) return 'glass';
  if (fi === 6) return 'screen';
  if (fi === 2 && ci === 0) return 'pattern';
  return 'deep';
}

function shaft(k: K, fi: number) {
  const { m, lod, g } = k, f = FACES[fi], L: Layout = layout(fi);
  const rear = fi >= 3 && fi <= 5;
  const base = g + (rear ? POD : L0), tr = g + POD, th = T0 - POD;
  // Lower floors.
  if (!rear) L.cols.forEach((c, ci) => {
    for (let row = 0; row < 4; row++) {
      const w = blank(fi * 20 + ci + 1, { lit: (fi + ci) % 3 === 0 ? 0.5 : 0, kelvin: 5600 });
      hole(k, f, c.a, c.b, g + L0 + row * LP, LP, 0.8, 3.6, lowerFill(fi, ci, row), w, L.panes, deckLight(fi, ci, row));
    }
  });
  if (!rear && L.bays) {
    // On Cross Street the two upper rows glow faintly in parts.
    const w = (i: number, _s: number, key: number): HeroWindow => blank(60 + fi * 30 + i * 5 + key, { lit: fi === 0 && i > 1 && (key + i) % 2 ? 0.35 : 0, kelvin: 5600, reflect: 0.8 });
    curtain(k, f, L.c0, L.c1, g + L0, 4, LP, L.bays, w, 60 + fi * 5);
    if (!lod) { m.use(M.stoneIn); m.reveal(f, L.c0, g + L0, L.c1, tr, -0.08, 0); }
  }
  // Transfer floor.
  L.cols.forEach((c, ci) => {
    const fill = transferFill(fi, ci);
    const w = fill === 'glass' ? blank(300 + fi, { lit: 0 }) : blank(300 + fi * 5 + ci, { tint: '#4a6070', reflect: 0.4, lit: ci === 1 && fi === 0 ? 0.5 : 0, kelvin: 6400 });
    hole(k, f, c.a, c.b, tr, th, 1.2, 4.6, fill, w, L.panes);
  });
  const through = fi === 6;
  if (L.bays && !through) hole(k, f, L.c0, L.c1, tr, th, 1.3, 4.5, 'glass', blank(340 + fi, { room: 'office-open', lit: fi === 0 ? 0.5 : 0, kelvin: 6400 }), L.bays);
  // Office floors.
  L.cols.forEach((c, ci) => {
    const top = c.inner ? NF : NF + 1, mid = (c.a + c.b) / 2, deep = cornerDeep(fi, c) ? (c.inner ? 2 : 3) : 0;
    for (let i = 0; i < deep; i++) hole(k, f, c.a, c.b, g + T0 + i * FL, FL, 0.7, 3.6, 'deep', blank(360 + ci * 4 + i, { tint: '#4a6070', reflect: 0.4 }), 2);
    const y0 = g + T0 + deep * FL, y1 = g + T0 + top * FL;
    if (lod === 2) {
      const off = FL - HEAD;
      m.pane(f, c.a, y0 - off, c.b, y1 - off, 0, { room: 'office', tint: GLASS, lit: 0.6, kelvin: 6600, reflect: REFL, cell: [c.b - c.a, FL], litShare: 0.3, seed: fi * 10 + ci, frame: [0, r2(1 - (HEAD - SILL) / FL)], frameColor: STONE2, blind: 0 });
      m.use(M.stone2); m.rect(f, c.a, y1 - off, c.b, y1);
      return;
    }
    let below = y0;
    for (let i = deep; i < top; i++) {
      const y = g + T0 + i * FL;
      spandrelStone(k, f, c.a, below, c.b, y + SILL, L.panes);
      below = y + HEAD;
      if (lod) {
        const w = office(fi, i, mid, ci);
        glazed(m, f, c.a, y + SILL, c.b, y + HEAD, 0, grid({ ...w, grade: { ...w.grade, bar: 0.1, recess: [0.15, 0.25] } }, L.panes));
        continue;
      }
      m.use(M.stoneIn); m.reveal(f, c.a, y + SILL, c.b, y + HEAD, -REC, 0);
      // The four-pane chamfer windows split into two rooms.
      const parts = L.panes / 2, pw = (c.b - c.a) / parts;
      for (let p = 0; p < parts; p++) {
        const w = office(fi, i, c.a + (p + 0.5) * pw, ci * 2 + p);
        opening(m, f, c.a + p * pw, y + SILL, c.a + (p + 1) * pw, y + HEAD, -REC, 2, y + TRANS, { ...w, grade: { ...w.grade, recess: [0, 0.15] } });
      }
    }
    spandrelStone(k, f, c.a, below, c.b, y1, L.panes);
  });
  // Piers. The outer pair rises one floor higher.
  L.piers.forEach(([a, b], i) => {
    const inner = L.bays && (i === 2 || i === 3);
    pier(k, f, a, b, base, g + (inner ? T1 : T2));
  });
  if (L.bays) {
    if (through) curtain(k, f, L.c0, L.c1, tr, 1, th, L.bays, () => blank(380), 380);
    curtain(k, f, L.c0, L.c1, g + T0, NF, FL, L.bays, (i, s, key) => office(fi, i, s, key), 400 + fi * 40);
    if (!lod) { m.use(M.stoneIn); m.reveal(f, L.c0, through ? tr : g + T0, L.c1, g + T1, -0.08, 0); }
  }
  // Crown: glass over the stepped stone.
  if (L.bays) crownGlass(k, f, L.piers[1][1], g + T1, L.piers[4][0], g + T2, 800 + fi);
  crownGlass(k, f, 0, g + T2, f.len, g + TOP, 820 + fi * 3);
  if (!lod) {
    m.use(M.stone);
    const cap = (a: number, b: number, y: number) => sweep(m, f, a, b, [[0, y], [-0.2, y]]);
    if (L.bays) { cap(L.piers[1][1], L.piers[4][0], g + T1); cap(0, L.piers[1][1], g + T2); cap(L.piers[4][0], f.len, g + T2); m.use(M.stoneIn); m.box(f, L.piers[1][1] - 0.1, g + T1, -0.2, L.piers[1][1], g + T2, 0, 8); m.box(f, L.piers[4][0], g + T1, -0.2, L.piers[4][0] + 0.1, g + T2, 0, 4); }
    else cap(0, f.len, g + T2);
    // Coping.
    m.use(M.bar); m.box(f, 0, g + TOP - 0.25, -0.4, f.len, g + TOP, 0.02, 49);
  }
  if (fi === 6 || fi === 2) logo(k, f);
}

/** Three slanted bars and the Manulife wordmark high on the crown. */
function logo(k: K, f: HeroFrame) {
  const { m, lod, g } = k, h = 2.5, y = g + TOP - 1.0 - h, c = f.len / 2, d = 0.3, x = c - 7.2;
  const white: HeroSurface = { mat: 'emissive', tint: '#f0f2f2', glow: 1.1, glowColor: '#f4fff8' };
  m.use(white);
  for (let i = 0; i < 3; i++) {
    const s = x + i * 1.0, sl = 0.5, w = 0.6;
    m.quad(at(f, s, y, d), at(f, s + w, y, d), at(f, s + w + sl, y + h, d), at(f, s + sl, y + h, d));
    if (!lod) {
      m.quad(at(f, s, y, -0.1), at(f, s, y, d), at(f, s + sl, y + h, d), at(f, s + sl, y + h, -0.1));
      m.quad(at(f, s + w, y, d), at(f, s + w, y, -0.1), at(f, s + w + sl, y + h, -0.1), at(f, s + w + sl, y + h, d));
      m.quad(at(f, s, y, -0.1), at(f, s + w, y, -0.1), at(f, s + w, y, d), at(f, s, y, d));
    }
  }
  m.sign(f, x + 4, y - 0.1, c + 7.2, y + h + 0.1, d, { text: 'Manulife', color: '#f4f6f6', glow: 1.3, weight: 700 });
}

function wing(k: K) {
  const { m, lod, g } = k, top = g + POD + 1.6;
  WING.forEach((f, wi) => {
    const n = wi === 1 ? 11 : 6, edge = 0.6, p = (f.len - edge) / n, w = p * 0.62;
    const off = wi === 0 ? 0 : wi === 2 ? edge : edge / 2;
    let s = 0;
    for (let i = 0; i < n; i++) {
      const a = off + i * p + (p - w) / 2;
      pier(k, f, s, a, g + L0, top, false);
      for (let row = 0; row < 4; row++) {
        if (wi === 1 && lod === 0) {
          const y = g + L0 + row * LP;
          m.use(M.stone2); m.rect(f, a, y, a + w, y + 0.8); m.rect(f, a, y + 3.6, a + w, y + LP);
          m.use(M.stoneIn); m.reveal(f, a, y + 0.8, a + w, y + 3.6, -0.5, 0);
          m.pane(f, a, y + 0.8, a + w, y + 3.6, -0.5, { room: 'dark', tint: '#4a3a34', lit: 0, reflect: 0.05, bars: [4, 3], frameColor: '#a8705e', mullion: false });
        } else hole(k, f, a, a + w, g + L0 + row * LP, LP, 0.8, 3.6, 'grille', blank(1), 4, (i + row * 2 + wi) % 3 ? 0 : 0.25);
      }
      m.use(M.stone2); m.rect(f, a, g + POD, a + w, top);
      s = a + w;
    }
    pier(k, f, s, f.len, g + L0, top, false);
    if (lod < 2) {
      m.use(M.stone2);
      m.quad(at(f, f.len, g + POD, -0.4), at(f, 0, g + POD, -0.4), at(f, 0, top, -0.4), at(f, f.len, top, -0.4));
      m.box(f, 0, top - 0.1, -0.4, f.len, top, 0, 16);
    }
  });
  m.use(M.roof); m.cap(ring(WING_ROOF), g + POD);
  const f = WING[1];
  plant(k, f, 8, -14, 20, -6, g + POD, 2.6);
  if (lod < 2) {
    m.use(M.stone2); m.box(f, 30, g + POD, -12, 37, g + POD + 3.2, -6);
    if (!lod) { m.use(M.bar); beam(m, at(f, 20, g + POD + 1, -10), at(f, 30, g + POD + 1, -10), 0.8); }
  }
}

export function tower(k: K) {
  const { m, lod, g } = k;
  for (let i = 0; i < 8; i++) shaft(k, i);
  wing(k);
  const R = ring(TOWER), deck = g + TOP - (lod === 2 ? 0 : 2.5);
  m.use(M.roof); m.cap(R, deck);
  parapet(k, R, deck, 2.5, coat('#6a7078', 0.6), 0.4, false);
  const f = FACES[0];
  plant(k, f, 8, -16, 28, -10, deck, 1.2);
  plant(k, f, 8, -30, 28, -24, deck, 1.2);
  if (lod < 2) { m.use(coat('#8a8c8e')); m.box(f, 12, deck, -22.5, 24, deck + 2.3, -17.5); }
}
