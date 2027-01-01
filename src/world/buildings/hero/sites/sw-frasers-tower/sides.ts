// The three other faces of the shaft: the finned Cecil Street grid with its sky terraces,
// the banded north-west face and the plainer rear.
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import { LOCAL, at } from '../../api';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { FH, FIN, LEDGE, M, NE, NF, NW, ROOF, SE, SIDE, SIDE_REFL, both, cells, crop, cropRect, fl, lit, louvres, openSeed, railing, hedge, room, shrub, tree, vary, xz } from './kit';
import type { K } from './kit';

interface Style { key: string; bay: number; sp: number; rec: number; fin: number; finW: number; ledge: number; band: HeroSurface; bandHex: Hex; finS: HeroSurface; tint?: Hex; refl?: number; rich?: boolean }

/** Cecil Street: eighteen 3.06 m bays, with a heavy column every third bay from bay 1.5. */
export const CB = 55 / 18;
export const COLS = [1.5, 4.5, 7.5, 10.5, 13.5, 16.5].map((b) => b * CB);
const GRID: Style = { key: 'grid', bay: CB, sp: 1.0, rec: 0.3, fin: 0.4, finW: 0.2, ledge: 0.3, band: { mat: 'aluminium', tint: '#a4a9ae', rough: 0.5, metal: 0.15, wear: 0.3 }, bandHex: '#a0a5aa', finS: M.alu, rich: true };
const BAND: Style = { key: 'band', bay: 55 / 30, sp: 1.25, rec: 0.25, fin: 0.12, finW: 0.12, ledge: 0.45, band: { mat: 'aluminium', tint: '#808a93', rough: 0.45, metal: 0.25, wear: 0.3 }, bandHex: '#76808a', finS: M.mullion, tint: '#50667a', refl: 0.66 };
const REAR: Style = { key: 'rear', bay: 43.6 / 24, sp: 1.0, rec: 0.15, fin: 0.25, finW: 0.14, ledge: 0.15, band: M.aluGrey, bandHex: '#7d8288', finS: M.aluGrey };

/** Three bays of one floor. */
function unit(k: K, st: Style) {
  return k.m.module(st.key, (q) => {
    const w = st.bay * 3, d = -st.rec;
    // Faces away from Cecil Street keep a lighter build.
    const ledge = st.rich ? LEDGE : 33, fin = st.rich ? FIN : 5;
    q.use(st.band).box(LOCAL, 0, 0, d, w, st.sp, st.ledge - 0.1, ledge);
    q.pane(LOCAL, 0, st.sp, w, FH, d, { room: 'office', lit: 0, bars: [st.rich ? 6 : 3, 1], frameColor: '#48505a' });
    q.use(st.finS);
    for (let j = 0; j < 3; j++) {
      const s = j * st.bay, hw = st.finW / 2;
      q.box(LOCAL, s - hw, 0, d, s + hw, FH, st.fin, fin);
    }
    if (st.rich) q.use(M.mullion).box(LOCAL, 0, FH - 0.9, d, w, FH - 0.8, d + 0.08, LEDGE);
  });
}

/** A block of floors over bays [b0, b1). */
function block(k: K, f: HeroFrame, st: Style, b0: number, b1: number, i0: number, i1: number, key: number, o = 0) {
  const m = k.m, tint = st.tint ?? SIDE, refl = st.refl ?? SIDE_REFL, s0 = b0 * st.bay, s1 = b1 * st.bay;
  if (b1 <= b0 || i1 <= i0) return;
  const frame: [number, number] = [st.finW > 0.125 ? 0.1 : 0.03, +(st.sp / FH).toFixed(2)];
  if (k.lod === 2) {
    for (let i = i0; i < i1; i += 8) {
      const n = Math.min(8, i1 - i);
      m.pane(f, s0, k.g + fl(i), s1, k.g + fl(i + n), o, cells(i, n, key + i, st.bay * 3, { tint, reflect: refl, bars: [3, 1], frame, frameColor: st.bandHex, photo: 'grid' }));
    }
    return;
  }
  const full = b0 + Math.floor((b1 - b0) / 3) * 3;
  for (let i = i0; i < i1; i++) {
    const y = k.g + fl(i);
    for (let b = b0; b < b1; b += 3) {
      const n = Math.min(3, b1 - b), s = b * st.bay;
      const w: HeroWindow = { ...room(i, key + b / 3, tint, refl), photo: 'grid' };
      if (k.lod === 1) { m.pane(f, s, y, s + n * st.bay, y + FH, o, { ...w, bars: [st.rich ? n * 2 : n, 1], frame, frameColor: st.bandHex }); continue; }
      if (b < full) { const v = vary(st.finS, i * 13 + b), u = vary(st.band, i); m.place(unit(k, st), f, s, y, o, { win: w, surf: (q) => { if (q.tint === M.mullion.tint) return; const t = q.tint === st.finS.tint ? v : u; return { tint: t.tint, rough: t.rough, wear: t.wear }; } }); continue; }
      m.use(st.band).box(f, s, y, o - st.rec, s + n * st.bay, y + st.sp, o + st.ledge - 0.1, LEDGE);
      m.pane(f, s, y + st.sp, s + n * st.bay, y + FH, o - st.rec, w);
      for (let j = 0; j < n; j++) m.use(st.finS).box(f, s + j * st.bay - st.finW / 2, y, o - st.rec, s + j * st.bay + st.finW / 2, y + FH, o + st.fin, FIN);
    }
  }
}

/** Open planted terrace cut into the shaft. */
function terrace(k: K, f: HeroFrame, s0: number, s1: number, i0: number, i1: number, dep: number, seed: number, cols = 0) {
  const m = k.m, y0 = k.g + fl(i0), y1 = k.g + fl(i1), r = new Rng(seed);
  if (k.lod === 2) { m.use({ mat: 'paint', tint: '#4a4d50' }).rect(f, s0, y0, s1, y1, -0.5); m.use(M.aluGrey).reveal(f, s0, y0, s1, y1, -0.5, 0); return; }
  const d = -dep;
  const n = Math.max(1, Math.round((s1 - s0) / 3.6)), w = (s1 - s0) / n;
  if (!cols) {
    // Cecil terraces: glazing over an amber-washed wall, each at its own level.
    const v = (seed / 10) % 5, lvl = [1, 0.8, 1.1, 0.75, 0.9][v], hue = (['#ffe2c0', '#ffd6a8', '#fff0dc', '#ffdcb8', '#ffe6c8'] as Hex[])[v];
    const P = (s: number, h: number, q: number) => at(f, s, h, q);
    m.use(lit('wash', lvl * 0.3, '#ffc890'));
    crop(m, [P(s1, y0, d), P(s1, y0, 0), P(s1, y1, 0), P(s1, y1, d)]);
    crop(m, [P(s0, y0, 0), P(s0, y0, d), P(s0, y1, d), P(s0, y1, 0)], 1, 0, 0, 1);
    m.use(M.aluGrey).quad(P(s0, y0, 0), P(s1, y0, 0), P(s1, y0, d), P(s0, y0, d));
    m.use(lit('pools', lvl * 0.35, '#ffd0a0')).quad(P(s0, y1, d), P(s1, y1, d), P(s1, y1, 0), P(s0, y1, 0));
    cropRect(m.use(lit(v % 2 ? 'terrace1' : 'terrace', lvl * 0.24, hue)), f, s0, y0, s1, y1, d, v > 1 ? 1 : 0, 0, v > 1 ? 0 : 1, 1);
  } else {
    m.use(M.aluGrey).reveal(f, s0, y0, s1, y1, d, 0);
    for (let i = i0; i < i1; i++) for (let j = 0; j < n; j++) {
      const y = k.g + fl(i), base = room(i, seed + j, '#56636f', 0.4);
      m.pane(f, s0 + j * w, y, s0 + (j + 1) * w, y + FH, d + 0.02, { ...base, lit: r.chance(0.45) ? 0.25 : 0, seed: openSeed(seed + i), kelvin: 3200, bars: [2, 1], frameColor: '#5a5f66' });
      if (!k.lod) {
        m.use(M.aluDark).box(f, s0 + j * w, y + FH - 0.5, d, s0 + (j + 1) * w, y + FH, d + 0.2, LEDGE);
        m.box(f, s0 + j * w - 0.06, y, d, s0 + j * w + 0.06, y + FH, d + 0.15, FIN);
      }
    }
  }
  for (let c = 1; c <= cols; c++) { const s = s0 + ((s1 - s0) * c) / (cols + 1); m.use(M.alu).box(f, s - 0.5, y0, -1.4, s + 0.5, y1, -0.3, 15); }
  // Planter along the edge.
  m.use(cols ? M.granite : M.aluGrey).box(f, s0, y0, -1.3, s1, y0 + 0.7, -0.25, k.lod ? 17 : 19);
  m.use(M.alu2).box(f, s0, y0 - 0.1, -0.3, s1, y0 + 0.3, 0.3, LEDGE);
  if (k.lod) { m.use(M.leaf).box(f, s0 + 0.2, y0 + 0.7, -1.2, s1 - 0.2, y0 + 1.5, -0.35, 17); return; }
  m.use(M.deck).box(f, s0, y0, d, s1, y0 + 0.04, -1.3, 16);
  hedge(k, f, s0 + 0.1, s1 - 0.1, y0 + 0.65, -0.8, 1.0, 0.9, cols ? 5 : 9);
  if (cols) { const [x, z] = xz(f, lerpS(s0, s1, r.range(0.35, 0.65)), -2.8); tree(k, x, y0, z, r.range(4.5, 6), true); }
  else for (let j = 0; j < 2; j++) { const [x, z] = xz(f, lerpS(s0, s1, r.range(0.15, 0.85)), r.range(-3, -1.8)); shrub(k, x, y0 + 0.3, z, r.range(0.9, 1.5)); }
  railing(k, [xz(f, s0, -0.1), xz(f, s1, -0.1)], y0 + 0.5, 0.7);
  if (cols) m.use({ ...M.soffitPale, glow: 0.06, glowColor: '#ffc890' }).box(f, s0 + 0.1, y1 - 0.05, d, s1 - 0.1, y1, -0.2, 32);
  m.light({ pos: at(f, (s0 + s1) / 2, y1 - 1.5, -2.5), color: '#ffdcb0', intensity: 0.6, range: 9, spill: false });
}
const lerpS = (a: number, b: number, t: number) => a + (b - a) * t;

const logo = (tint: Hex, glow = 0.6, c: Hex = tint): HeroSurface => ({ mat: 'paint', tint, rough: 0.5, glow, glowColor: c });

/** Tenant signs on the two-storey glazing over the louvre screen, placed as photographed. */
function signs(k: K) {
  const m = k.m, f = SE, y = k.g + fl(0) + 1.7, d = 1.05;
  // Microsoft
  const s = 5.0, q = 0.95;
  (['#b4553c', '#4f8a4c', '#3f74aa', '#c08a3a'] as Hex[]).forEach((c, i) => {
    const x = s + (i % 2) * (q + 0.1), yy = y + (i < 2 ? q + 0.1 : 0);
    m.use(logo(c, 1.2)).box(f, x, yy, d - 0.25, x + q, yy + q, d, k.lod ? 1 : 61);
  });
  m.sign(f, s + 2.2, y - 0.1, 13.4, y + 1.9, d, { text: 'Microsoft', color: '#e6ecf4', glow: 2.4, font: 'sans', weight: 600 });
  // SenseTime: one red figure-of-eight stroke.
  const c = 16.6, n = k.lod ? 16 : 48;
  m.use(logo('#c03a50', 2.2, '#ff7090'));
  const loop = (t: number): [number, number] => [Math.sin(t) * 1.9 + 0.2 * Math.sin(2 * t), Math.sin(2 * t) * 0.75 + 0.3 * Math.sin(t)];
  const edgeAt = (t: number, o: number, dd = d) => {
    const p = loop(t), q = loop(t + 0.01), l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return at(f, c + p[0] - ((q[1] - p[1]) / l) * o, y + 1.0 + p[1] + ((q[0] - p[0]) / l) * o, dd);
  };
  for (let i = 0; i < n; i++) {
    const t0 = (i / n) * Math.PI * 2, t1 = ((i + 1) / n) * Math.PI * 2;
    m.quad(edgeAt(t0, -0.2), edgeAt(t1, -0.2), edgeAt(t1, 0.2), edgeAt(t0, 0.2));
    if (!k.lod) for (const o of [-0.2, 0.2]) both(m, [edgeAt(t0, o), edgeAt(t1, o), edgeAt(t1, o, d - 0.2), edgeAt(t0, o, d - 0.2)]);
  }
  m.sign(f, 18.8, y + 0.6, 22.4, y + 2.4, d, { text: '商汤', color: '#b4d2ff', glow: 4.5, weight: 700 });
  m.sign(f, 18.8, y - 0.25, 22.4, y + 0.7, d, { text: 'sensetime', color: '#a8ccff', glow: 4.5, weight: 700 });
  m.sign(f, 42.5, y - 0.5, 49.1, y + 2.3, d, { text: 'Cooley', color: '#f0702c', glow: 3.2, weight: 600 });
  if (!k.lod) for (const [a, b] of [[5, 13.3], [14.7, 22.3], [42.7, 48.9]]) for (const yy of [y + 0.4, y + 1.5]) m.use(M.dark).box(f, a, yy, 0.6, b, yy + 0.08, 0.8, 49);
}

/** Glazing of the lower Cecil floors between two arbitrary edges. */
function lowGlass(k: K, s0: number, s1: number, i0: number, i1: number, key: number) {
  const m = k.m, f = SE, d = k.lod ? 0 : -0.3;
  for (let i = i0; i < i1; i++) {
    const y = k.g + fl(i), n = Math.max(1, Math.round((s1 - s0) / (CB * 1.5)));
    for (let j = 0; j < n; j++) {
      const a = s0 + ((s1 - s0) * j) / n, b = a + (s1 - s0) / n;
      const q = new Rng(i * 131 + key * 17 + Math.floor(j / 3));
      const w: HeroWindow = { room: 'office-open', tint: '#22345a', reflect: 0.4, depth: 6, photo: 'low', lit: q.pick(i < 2 ? [0.06, 0.1, 0.16, 0.24] : [0.12, 0.2, 0.3, 0.45]), kelvin: 4600, seed: openSeed(i * 20 + key) };
      m.pane(f, a, y, b, y + FH, d, k.lod ? { ...w, bars: [Math.max(1, Math.round((b - a) / 1.5)), 2], frameColor: '#8a8f95' } : w);
    }
    if (k.lod) continue;
    m.use(M.mullion);
    for (const h of [1.3, 2.4, 4.45]) m.box(f, s0, y + h, d, s1, y + h + 0.08, d + 0.06, LEDGE);
    for (let s = Math.ceil(s0 / (CB / 2)) * (CB / 2); s < s1; s += CB / 2) if (Math.round(s / (CB / 2)) % 2) m.box(f, s - 0.04, y, d, s + 0.04, y + FH, d + 0.06, FIN);
  }
}

function cecil(k: K) {
  const m = k.m, f = SE, st = GRID, L = f.len, y = k.g + fl(0), y2 = k.g + fl(2), y4 = k.g + fl(4);
  m.use(M.aluDark).box(f, 0, y, -0.3, L, y + 0.9, 0.12, k.lod ? 1 : LEDGE);
  if (k.lod === 2) m.pane(f, 0, y + 0.9, L, y2, 0, { room: 'office-open', tint: '#3c4a58', lit: 0.2, litShare: 0.2, cell: [CB * 3, FH], reflect: 0.6, bars: [3, 1], frameColor: '#8a8f95' });
  else { lowGlass(k, 0, L, 0, 2, 1); signs(k); }
  // Five open terraces, one centred in each structural module.
  const half = 2.7, opens = COLS.slice(0, 5).map((c) => [c + 1.5 * CB - half, c + 1.5 * CB + half]);
  let s = 0;
  opens.forEach(([a, b], i) => {
    lowGlass(k, s, a, 2, 4, 10 + i);
    terrace(k, f, a, b, 2, 4, 5.5, 200 + i * 10);
    s = b;
  });
  lowGlass(k, s, L, 2, 4, 16);
  if (k.lod < 2) {
    for (let b = 1; b < 18; b++) {
      const x = b * CB, open = opens.some(([a, c]) => x > a - 0.2 && x < c + 0.2);
      m.use(vary(M.alu2, b)).box(f, x - 0.08, y, -0.3, x + 0.08, open ? y2 : y4, 0.4, k.lod ? 1 : FIN);
    }
    m.use(M.alu2).box(f, 0, y4 - 0.2, -0.3, L, y4 + 0.4, 0.5, LEDGE);
  }
  block(k, f, st, 0, 18, 4, NF, 100);
  // Heavy columns run from the screen to the roof.
  for (const c of COLS) {
    if (k.lod < 2) m.use(M.alu2).box(f, c - 0.16, y, -0.3, c + 0.16, y4 + 0.4, 0.65, FIN);
    m.use(M.alu2).box(f, c - 0.15, k.lod < 2 ? y4 : y, -0.3, c + 0.15, k.g + ROOF, 0.6, k.lod === 2 ? 1 : FIN);
  }
}

function west(k: K) {
  const m = k.m, f = NW, st = BAND, w = st.bay;
  // Lower floors behind deep vertical fins.
  const LOW: Style = { ...GRID, key: 'low', fin: 0.4, finW: 0.14, ledge: 0.2, finS: M.aluGrey, band: M.aluDark, bandHex: '#5c6166', rich: false };
  block(k, f, LOW, 0, 18, 0, 10, 140);
  block(k, f, st, 0, 3, 10, 12, 140); terrace(k, f, 3 * w, 27 * w, 10, 12, 4, 340, 3); block(k, f, st, 27, 30, 10, 12, 140);
  block(k, f, st, 0, 30, 12, 24, 140);
  // Upper zone: projecting banded strips alternate with recessed dark ones.
  for (const [a, b] of [[24, 25], [33, 34]]) {
    block(k, f, st, 0, 3, a, b, 140); block(k, f, st, 27, 30, a, b, 140);
    if (k.lod === 2) m.use(M.aluDark).rect(f, 3 * w, k.g + fl(a), 27 * w, k.g + fl(b));
    else {
      m.use(M.aluGrey).reveal(f, 3 * w, k.g + fl(a), 27 * w, k.g + fl(b), -2.5, 0);
      louvres(k, f, 3 * w, 27 * w, k.g + fl(a), k.g + fl(b), -2.3, 0.9);
      for (let j = 6; j < 27; j += 3) m.use(M.alu).box(f, j * w - 0.25, k.g + fl(a), -1, j * w + 0.25, k.g + fl(b), -0.4, 15);
    }
  }
  const DARK: Style = { ...REAR, key: 'slot', bay: w, band: M.aluDark, bandHex: '#4c5157', finS: M.mullion, tint: '#3e4c5c', refl: 0.5 };
  for (const [a, b] of [[25, 33], [34, NF]]) {
    for (let j = 0; j < 30; j += 3) {
      const dark = (j / 3) % 2 === 1, o = dark ? -1.0 : 0;
      block(k, f, dark ? DARK : st, j, j + 3, a, b, 140, o);
      if (dark && k.lod < 2) {
        m.use(M.aluGrey).box(f, j * w - 0.1, k.g + fl(a), o - 0.3, j * w, k.g + fl(b), 0, 8);
        m.box(f, (j + 3) * w, k.g + fl(a), o - 0.3, (j + 3) * w + 0.1, k.g + fl(b), 0, 4);
      }
    }
  }
  if (k.lod < 2) m.use(M.alu).box(f, f.len - 0.3, k.g + fl(24), -1.3, f.len, k.g + ROOF, 0, 8);
}

function rear(k: K) {
  const m = k.m, f = NE, st = REAR, w = st.bay;
  // The rear faces neighbouring towers, so its upper floors take the lighter build of the next LOD.
  const far: K = k.lod ? k : { ...k, lod: 1 };
  for (const [a, b] of [[0, 9], [12, 24]]) { block(k, f, st, a, b, 0, 8, 180); block(far, f, st, a, b, 8, NF, 180); }
  // Recessed slot mirroring the front.
  const d = k.lod === 2 ? 0 : -1.2;
  for (let i = 0; i < NF; i += k.lod === 2 ? 10 : 1) {
    const n = k.lod === 2 ? 10 : 1;
    m.pane(f, 9 * w, k.g + fl(i), 12 * w, k.g + fl(i + n), d, k.lod === 2 ? cells(i, n, 190 + i, w * 3, { frame: [0, 0.12], frameColor: '#a9adb1', photo: 'grid' }) : { ...room(i, 190, '#56656c', 0.6), photo: 'grid' });
    if (k.lod < 2) m.use(M.trim).box(f, 9 * w, k.g + fl(i) - 0.15, d, 12 * w, k.g + fl(i) + 0.15, d + 0.3, k.lod ? 1 : LEDGE);
  }
  if (k.lod < 2) {
    m.use(M.aluGrey).box(f, 9 * w - 0.1, k.g + fl(0), d, 9 * w, k.g + ROOF, 0, 8);
    m.box(f, 12 * w, k.g + fl(0), d, 12 * w + 0.1, k.g + ROOF, 0, 4);
  }
}

export function sides(k: K) {
  cecil(k); west(k); rear(k);
  // Corner posts close the joints between faces.
  if (k.lod < 2) {
    for (const f of [SE, NE, NW]) k.m.use(M.aluGrey).box(f, -0.15, k.g + fl(0), -0.5, 0.25, k.g + ROOF, 0.15, 15);
    // Flush return at the south-west corner keeps the side ledges out of the front silhouette.
    k.m.use(M.aluDark).box(NW, NW.len - 0.4, k.g + fl(0), -0.5, NW.len, k.g + ROOF, 0.5, 25);
  }
}
