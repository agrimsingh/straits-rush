import { Rng, hashStr } from '../../../core/geom';
import type { Hex, Vec2 } from '../../../core/types';
import { at, LOCAL } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { coat, lamp, rectRing, rib, shrub, spandrel, sweep, xz } from './kit';
import type { K } from './kit';
import { DECK, F, FL, GOLD, L9, M, ring, side, SILVER, SMOKE, WARM, Y } from './plan';
import type { Seg, Side, Skin } from './plan';

type Fill = 'glass' | 'smoke' | 'open' | 'fins' | 'louvre' | 'door';
/** [first level, last level] inclusive. */
type Span = [number, number];
export interface Tower {
  key: number; s0: number; s1: number; d0: number; d1: number;
  /** 0 NW (Shenton Way), 1 SW, 2 SE, 3 NE. */
  sides: Side[];
  /** Level of the roof deck. */
  roof: number;
  /** Balconies at corners 0 N, 1 W, 2 S, 3 E. */
  balc: Span[][];
  fill: (fi: number, seg: number, l: number) => Fill;
  /** Share of a 'smoke' segment that is dark glass. */
  strip: (fi: number, seg: number) => Span;
}

const END = 5.6, OUT = 1.7, SP = 1.0;
const has = (sp: Span[], l: number) => sp.some(([a, b]) => l >= a && l <= b);

function make(key: number, s0: number, s1: number, d0: number, d1: number, skins: Skin[], roof: number, balc: Span[][], fill: Tower['fill'], strip: Tower['strip']): Tower {
  const c: Vec2[] = [[s0, d1], [s1, d1], [s1, d0], [s0, d0]];
  const sides = c.map((a, i) => {
    const b = c[(i + 1) % 4], len = Math.hypot(b[0] - a[0], b[1] - a[1]), q = (len - 2 * END) / 3;
    return side(a, b, i % 2 ? 0.6 : 0.45, skins[i], [END, END + q, END + 2 * q, len - END]);
  });
  return { key, s0, s1, d0, d1, sides, roof, balc, fill, strip };
}
const well = (l: number) => l === 24 || l === 25;

export const T1 = make(1, 8, 33.2, -27.4, -5.4, [GOLD, SILVER, SILVER, GOLD], 48,
  [[[9, 23], [26, 45], [47, 47]], [[9, 21], [26, 42], [44, 44]], [[9, 23], [26, 42], [44, 44]], [[9, 21], [26, 42], [44, 44]]],
  (fi, g, l) => {
    if (fi === 3) return well(l) ? 'open' : (g === 1 || g === 2) && l <= 42 ? 'smoke' : 'glass';
    if (fi === 0) {
      if (well(l)) return g <= 2 ? 'open' : g === 3 ? 'fins' : 'glass';
      if (g === 4 && (l === 22 || l === 23)) return 'fins';
      return g === 3 && l === 44 ? 'louvre' : 'glass';
    }
    return 'glass';
  },
  // Two wide strips with a thin gold divider and a gold margin on the left.
  (_fi, g) => (g === 1 ? [0.28, 1] : [0.14, 1]));
export const T2 = make(2, 54, 80.8, -26.4, -5.8, [SILVER, GOLD, GOLD, SILVER], 41,
  [[[9, 23], [26, 37]], [[9, 20], [27, 38]], [[9, 23], [26, 40]], [[9, 22], [27, 37]]],
  (fi, g, l) => {
    if (fi === 1) return well(l) ? 'open' : 'glass';
    if (fi === 2) {
      if (g === 3) return 'smoke';
      if (well(l)) return g === 0 ? 'open' : g <= 2 ? 'fins' : 'glass';
      return g === 4 && (l === 22 || l === 23) ? 'fins' : 'glass';
    }
    if (fi === 3) return 'glass';
    if (well(l)) return g <= 1 ? 'fins' : 'glass';
    return g === 3 ? 'smoke' : 'glass';
  },
  (fi) => (fi === 0 ? [0.68, 1] : [0.25, 1]));
export const TOWERS = [T1, T2];
export const outline = (t: Tower): Vec2[] => ring(t.sides.flatMap((s) => s.segs.map((q) => q.a)));

function fillAt(t: Tower, fi: number, g: number, l: number): Fill {
  if (g === 0 && has(t.balc[fi], l)) return 'door';
  if (g === 4 && has(t.balc[(fi + 1) % 4], l)) return 'door';
  return t.fill(fi, g, l);
}

// ---------- homes at night ----------
const KELVIN = [2700, 2700, 3000, 3000, 3000, 3300, 3500, 4000, 4500, 5500];
/** One apartment. Neighbouring apartments on a floor tend to be lit together. */
function home(t: Tower, fi: number, g: number, l: number, skin: Skin, gain = 1): HeroWindow {
  const unit = g === 0 ? fi : g === 4 ? (fi + 1) % 4 : 4 + fi * 2 + (g > 2 ? 1 : 0);
  const fl = new Rng(hashStr(`os${t.key}:${l}`)), r = new Rng(hashStr(`os${t.key}:${l}:${unit}`)), q = new Rng(hashStr(`os${t.key}:${l}:${fi}:${g}`));
  const busy = fl.chance(0.16), on = r.chance((busy ? 0.55 : 0.07) * gain), kv = busy ? fl.pick(KELVIN) : r.pick(KELVIN);
  const lvl = r.range(0.35, 0.95), blind = q.chance(0.22) ? +q.range(0.1, 0.4).toFixed(2) : 0;
  return {
    room: 'home', tint: q.pick(skin.tints), lit: on && q.chance(0.85) ? +(lvl * q.range(0.75, 1)).toFixed(2) : 0, kelvin: kv,
    blind, depth: 5.5, seed: q.int(1, 99999), reflect: +(skin.refl - q.range(0, 0.04)).toFixed(2),
  };
}
const coated = (skin: Skin, seed: number): HeroWindow => { const r = new Rng(seed * 31 + 7); return spandrel(r.pick(skin.tints), seed, +(skin.refl - r.range(0, 0.04)).toFixed(2)); };
const panes = (len: number) => Math.max(1, Math.round(len / 1.35));

function curtain(k: K, f: HeroFrame, y: number, h: number, skin: Skin, w: HeroWindow) {
  const m = k.m, n = panes(f.len);
  if (k.lod) { m.pane(f, 0, y, f.len, y + h, 0, { ...w, bars: [n, 2], frameColor: skin.bar }); return; }
  // One quad per pane, so each takes its own slight tilt. The real joints are flush and slim, so filtered shader bars draw them.
  const sp: HeroWindow = { ...coated(skin, w.seed ?? 1), bars: [n, 1], frameColor: skin.bar }, vw: HeroWindow = { ...w, bars: [n, 2], frameColor: skin.bar };
  for (let i = 0; i < n; i++) {
    const crop: [number, number, number, number] = [i / n, 0, (i + 1) / n, 1], a = (i * f.len) / n, b = ((i + 1) * f.len) / n;
    m.pane(f, a, y, b, y + SP, 0, { ...sp, crop });
    m.pane(f, a, y + SP, b, y + h, 0, { ...vw, crop });
  }
}
const part = (f: HeroFrame, a: number, b: number): HeroFrame => ({ ...f, o: xz(f, a * f.len), len: (b - a) * f.len });

/** Sliding doors behind a balcony. */
function doors(k: K, f: HeroFrame, y: number, w: HeroWindow) {
  const m = k.m, n = panes(f.len), v: HeroWindow = { ...w, tint: '#484a4a', reflect: 0.1 + ((w.seed ?? 0) % 4) * 0.03 };
  if (k.lod) { m.pane(f, 0, y, f.len, y + FL, 0, { ...v, bars: [n, 1], frameColor: '#3a3c3e' }); return; }
  const mod = m.module(`door${f.len.toFixed(2)}`, (q) => {
    q.pane(LOCAL, 0, 0, f.len, FL, 0, { room: 'home', lit: 0 });
    q.use(coat('#4a4c4e', 0.6));
    for (let i = 0; i <= n; i++) { const s = (i * f.len) / n; q.box(LOCAL, s - 0.04, 0, 0, s + 0.04, FL, 0.08, 13); }
    q.box(LOCAL, 0, FL - 0.5, 0, f.len, FL - 0.42, 0.08, 49);
  });
  m.place(mod, f, 0, y, 0, { win: v });
}

const RAIL: HeroSurface = { mat: 'glass-clear', tint: '#a8b4b8' };
const STUFF: Hex[] = ['#6a5a48', '#8a8478', '#4c5054', '#7a6e60'];

const SLABS: HeroSurface[] = (['#d4cec2', '#cec8bc', '#d9d4c9', '#d0cbc1', '#d6d0c5', '#d2ccbf'] as Hex[]).map((c, i) => ({ ...M.slab, tint: c, rough: 0.7 + i * 0.05, wear: 0.15 + (i % 2) * 0.1 }));

/** L-shaped balcony wrapping corner c. Authored in the frame of the incoming face, corner at the origin. */
function balcony(m: HeroMesh, v: number) {
  return m.module(`balc${v}`, (q) => {
    // Incoming face runs along -s..0; outgoing face runs from the origin toward -d.
    const A = LOCAL, B: HeroFrame = { o: [0, 0], t: [0, -1], n: [1, 0], len: 1 }, th = 0.42, e = END;
    const c = 0.05, prof: Vec2[] = [[OUT - c, 0], [OUT, c], [OUT, th - c], [OUT - c, th]];
    const inner = (o: number) => ([[-e, 0], [0, 0], [0, -e], [o, -e], [o, o], [-e, o]] as Vec2[]).map(([s, d]) => xz(A, s, d));
    q.use(M.under); q.cap(inner(OUT - c), 0, true);
    q.use(M.paving); q.cap(inner(OUT - c), th);
    q.use(SLABS[v]);
    sweep(q, A, -e, OUT - c / 2, prof); sweep(q, B, -OUT + c / 2, e, prof);
    q.box(A, -e, 0, 0, OUT, th, OUT - c / 2, 4); q.box(B, 0, 0, 0, e, th, OUT - c / 2, 8);
    const r = OUT - 0.08;
    q.use(RAIL);
    q.rect(A, -e + 0.08, th, r, th + 1.1, r); q.rect(B, -r, th, e - 0.08, th + 1.1, r);
    q.quad(at(A, -e + 0.08, th, 0), at(A, -e + 0.08, th, r), at(A, -e + 0.08, th + 1.1, r), at(A, -e + 0.08, th + 1.1, 0));
    q.quad(at(B, e - 0.08, th, r), at(B, e - 0.08, th, 0), at(B, e - 0.08, th + 1.1, 0), at(B, e - 0.08, th + 1.1, r));
    q.use(M.rail);
    q.box(A, -e + 0.05, th + 1.1, r - 0.04, r + 0.04, th + 1.17, r + 0.04, 51); q.box(B, -r, th + 1.1, r - 0.04, e - 0.05, th + 1.17, r + 0.04, 51);
    q.box(A, -e + 0.04, th + 1.1, 0, -e + 0.12, th + 1.17, r, 28); q.box(B, e - 0.12, th + 1.1, 0, e - 0.04, th + 1.17, r, 28);
    // Downlight in the soffit.
    if (v === 1 || v === 3) { q.use(lamp(WARM, 0.5)); q.box(A, -3.1, -0.02, 0.7, -2.9, 0, 0.9, 32); q.box(B, 2.9, -0.02, 0.7, 3.1, 0, 0.9, 32); }
    // Belongings left out on some balconies.
    if (v === 1) {
      q.use(coat(STUFF[0], 0.8)); q.box(A, -4.4, th, 0.3, -3.7, th + 0.42, 1.0, 31); q.box(A, -4.4, th + 0.42, 0.3, -4.3, th + 0.85, 1.0, 31);
      q.use(coat(STUFF[2], 0.6)); q.cyl(-2.8, 0.7, 0.35, th, th + 0.7, 8);
    } else if (v === 2) {
      for (const s of [1.5, 3.2]) { q.use(coat('#8a7a68', 0.8)); q.box(B, s, th, 0.9, s + 1.1, th + 0.45, 1.4, 31); q.use(M.hedge); q.box(B, s + 0.05, th + 0.45, 0.95, s + 1.05, th + 0.95, 1.35, 31); }
    } else if (v === 4) {
      q.use(coat('#5e544a', 0.8)); q.cyl(-1.6, 0.9, 0.28, th, th + 0.5, 8); q.use(M.hedge); q.cyl(-1.6, 0.9, 0.22, th + 0.5, th + 1.3, 7, 0.4);
    } else if (v === 3) {
      q.use(coat(STUFF[1], 0.9)); q.box(B, 1.2, th, 0.25, 3.2, th + 0.42, 1.0, 31); q.box(B, 1.2, th + 0.42, 0.25, 3.2, th + 0.8, 0.45, 31);
      q.use(coat('#d8d4cc', 0.9)); q.box(A, -4.5, th + 0.6, 1.1, -3.3, th + 1.5, 1.14, 3);
    }
  });
}

function balconies(k: K, t: Tower) {
  const { m, lod, g } = k;
  t.balc.forEach((spans, c) => {
    const A = t.sides[(c + 3) % 4].base, B = t.sides[c].base;
    for (const [l0, l1] of spans) {
      if (lod === 2) {
        const y0 = g + Y(l0), y1 = g + Y(l1 + 1);
        const w: HeroWindow = { room: 'home', tint: '#4a5056', lit: 0.6, kelvin: 3000, reflect: 0.3, cell: [END + OUT, FL], litShare: 0.15, seed: t.key * 100 + c * 10 + l0, frame: [0, 0.3], frameColor: '#c8c2b6', blind: 0.2 };
        m.pane(A, A.len - END, y0, A.len + OUT, y1, OUT, w); m.pane(B, -OUT, y0, END, y1, OUT, w);
        m.use(M.slab);
        m.box(A, A.len - END, y0, 0, A.len + OUT, y1, OUT, 4 | 16 | 32); m.box(B, 0, y0, 0, END, y1, OUT, 8 | 16 | 32);
        continue;
      }
      for (let l = l0; l <= l1; l++) {
        const y = g + Y(l);
        if (!lod) {
          const h = hashStr(`${t.key}${c}${l}`) % 10;
          m.place(balcony(m, h < 4 ? 0 : h < 6 ? 5 : h - 5), A, A.len, y, 0);
        } else {
          m.use(M.slab);
          m.box(A, A.len - END, y, 0, A.len + OUT, y + 0.6, OUT, 1 | 4 | 16 | 32); m.box(B, -OUT, y, 0, END, y + 0.6, OUT, 1 | 8);
          m.box(B, 0, y, 0, END, y + 0.6, OUT, 16 | 32);
        }
      }
    }
  });
}

const REC = 3.2;
/** Recessed treatment over levels [l0, l1). */
function recess(k: K, t: Tower, fi: number, sg: Seg, l0: number, l1: number, kind: Fill) {
  const { m, lod, g } = k, f = sg.f, y0 = g + Y(l0), y1 = g + Y(l1), len = f.len;
  const open = kind === 'open', D = open ? REC : 0.7;
  const back: HeroWindow = { room: 'lobby', tint: '#5a5c58', lit: open ? 0.75 : 0.5, kelvin: open ? 3000 : 3400, reflect: 0.3, seed: t.key * 50 + fi * 5 + sg.i, depth: 6 };
  if (lod === 2) {
    m.pane(f, 0, y0, len, y1, 0, { ...back, bars: [open ? 2 : 8, 2], frame: [open ? 0.15 : 0.4, 0.1], frameColor: '#c8c8c2' });
    return;
  }
  const same = (j: number) => j >= 0 && j < 5 && fillAt(t, fi, j, l0) === kind;
  const wrapL = open && sg.i === 0 && fillAt(t, (fi + 3) % 4, 4, l0) === 'open', wrapR = open && sg.i === 4 && fillAt(t, (fi + 1) % 4, 0, l0) === 'open';
  const a = wrapL ? D : 0, b = wrapR ? len - D : len;
  m.pane(f, a, y0, b, y1, -D, { ...back, bars: [3, l1 - l0], frameColor: '#6a6a66' });
  m.use(open ? M.whiteIn : coat('#6a6a68', 0.7));
  const ext = 0.3;
  if (!same(sg.i - 1) && !wrapL) m.quad(at(f, 0, y0, 0), at(f, 0, y0, -D), at(f, 0, y1, -D), at(f, 0, y1, 0));
  if (!same(sg.i + 1) && !wrapR) m.quad(at(f, len, y0, -D), at(f, len, y0, 0), at(f, len, y1, 0), at(f, len, y1, -D));
  const R = rectRing(f, same(sg.i - 1) ? -ext : 0, -D, same(sg.i + 1) ? len + ext : len, 0);
  m.use(open ? M.terrace : M.whiteIn); m.cap(R, y0);
  m.use(open ? { ...M.whiteIn, glow: 0.12, glowColor: WARM } : M.whiteIn); m.cap(R, y1, true);
  if (!open) {
    m.use(M.fin);
    const n = Math.round(len / (lod ? 1.6 : 0.8));
    for (let i = 0; i < n; i++) { const s = ((i + 0.5) * len) / n, w = lod ? 0.2 : 0.09; m.box(f, s - w, y0, -0.55, s + w, y1, -0.05, 13); }
    return;
  }
  // Open wellness terrace: round white columns, a beam at mid height, planting.
  m.use(M.white);
  const mid = (y0 + y1) / 2;
  m.box(f, 0, mid - 0.3, -0.7, len, mid + 0.3, -0.1, 63);
  m.box(f, 0, y1 - 0.6, -0.7, len, y1, -0.1, 35);
  for (const s of sg.i === 4 ? [0.5, len - 0.5] : [0.5]) { const p = xz(f, s, -0.5); m.cyl(p[0], p[1], 0.38, y0, y1, lod ? 6 : 14, 0.38, false); }
  if (lod) { m.use(M.hedge); m.box(f, 0.3, y0, -1.6, len - 0.3, y0 + 1.2, -0.9, 17); return; }
  m.use(RAIL); m.rect(f, 0, y0, len, y0 + 1.1, -0.15);
  m.use(M.rail); m.box(f, 0, y0 + 1.1, -0.2, len, y0 + 1.16, -0.1, 63);
  const r = new Rng(t.key * 7 + fi * 3 + sg.i);
  for (let s = a + 1.2; s < b - 0.8; s += 1.5) { const p = xz(f, s, -1.6); shrub(k, p[0], y0, p[1], 0.75, r); }
  m.use(lamp(WARM, 1)); for (let s = 1.2; s < len - 0.8; s += 2) m.box(f, s - 0.15, y1 - 0.03, -2.2, s + 0.15, y1, -1.9, 32);
  m.light({ pos: at(f, len / 2, y1 - 1, -1.8), color: WARM, intensity: 0.6, range: 8, spill: false });
}

function run(k: K, t: Tower, fi: number, sg: Seg, f: HeroFrame, l: number, e: number, kind: Fill, skin: Skin) {
  const { m, lod, g } = k;
  if (lod === 2) {
    if (kind === 'smoke') m.pane(f, 0, g + Y(l), f.len, g + Y(e), 0, coated(skin, 5));
    else m.pane(f, 0, g + Y(l), f.len, g + Y(e), 0, { room: 'home', tint: skin.tints[0], lit: 0.65, kelvin: 3100, reflect: skin.refl, cell: [f.len, FL], litShare: 0.13, blind: 0.1, seed: t.key * 1000 + fi * 100 + sg.i * 10 + (l % 10), bars: [panes(f.len), 1], frameColor: skin.bar });
    return;
  }
  for (let i = l; i < e; i++) {
    const y = g + Y(i), h = Y(i + 1) - Y(i);
    if (kind === 'door') doors(k, f, y, home(t, fi, sg.i, i, skin, 1.2));
    else if (kind === 'smoke') {
      if (lod) { if (i === l) m.pane(f, 0, y, f.len, g + Y(e), 0, { ...coated(skin, 5), bars: [panes(f.len), e - l], frameColor: '#3a3e44' }); }
      else curtain(k, f, y, h, skin, { ...coated(skin, i), reflect: 0.3 + ((i * 7) % 5) * 0.03 });
    } else curtain(k, f, y, h, skin, home(t, fi, sg.i, i, skin));
  }
}

function shaft(k: K, t: Tower) {
  const { m, lod, g } = k;
  t.sides.forEach((sd, fi) => {
    for (const sg of sd.segs) {
      let l = 9;
      while (l < t.roof) {
        const kind = fillAt(t, fi, sg.i, l);
        let e = l + 1;
        while (e < t.roof && fillAt(t, fi, sg.i, e) === kind) e++;
        if (kind === 'open' || kind === 'fins') recess(k, t, fi, sg, l, e, kind);
        else if (kind === 'louvre') {
          // Half-height louvre band with small vents below.
          const f = sg.f, y = g + Y(l), h = Y(l + 1) - Y(l);
          run(k, t, fi, sg, f, l, e, 'glass', sd.skin);
          m.pane(f, 0.4, y + h * 0.45, f.len - 0.4, y + h - 0.15, 0.08, { room: 'dark', tint: '#2a2c2e', lit: 0, reflect: 0.1, bars: [6, 1], frameColor: '#4a4640' });
          if (lod < 2) for (const u of [0.2, 0.75]) m.pane(f, f.len * u, y + 0.5, f.len * u + 0.7, y + 1.2, 0.08, { room: 'dark', tint: '#2a2c2e', lit: 0, reflect: 0.1 });
          if (!lod) { m.use(coat('#3a3834', 0.6)); for (let v = y + h * 0.45 + 0.2; v < y + h - 0.2; v += 0.3) m.box(f, 0.4, v, 0.08, f.len - 0.4, v + 0.08, 0.16, 49); }
        } else if (kind === 'smoke') {
          const [a, b] = t.strip(fi, sg.i);
          if (a > 0) run(k, t, fi, sg, part(sg.f, 0, a), l, e, 'glass', sd.skin);
          run(k, t, fi, sg, part(sg.f, a, b), l, e, 'smoke', SMOKE);
          if (b < 1) run(k, t, fi, sg, part(sg.f, b, 1), l, e, 'glass', sd.skin);
        } else run(k, t, fi, sg, sg.f, l, e, kind, sd.skin);
        l = e;
      }
    }
  });
}

/** Club level under each tower: white columns around a set-back glazed clubhouse. */
export function club(k: K, t: Tower, front: number, rear: number) {
  const { m, lod, g } = k, y0 = g + DECK, y1 = g + L9;
  const R = outline(t);
  m.use(M.whiteIn); m.cap(R, y1, true);
  const c: Vec2[] = [[t.s0 + 3, front], [t.s1 - 3, front], [t.s1 - 3, rear], [t.s0 + 3, rear]];
  c.forEach((a, i) => {
    const f = F(a, c[(i + 1) % 4]), n = Math.round(f.len / 6);
    for (let j = 0; j < n; j++) m.pane(f, (j * f.len) / n, y0, ((j + 1) * f.len) / n, y1, 0, { room: 'lobby', tint: '#5c6460', lit: 0.7, kelvin: i % 2 ? 3200 : 2900, seed: 300 + t.key * 20 + i * 5 + j, reflect: 0.25, bars: [4, 1], frameColor: '#d0d0c8' });
    if (lod < 2) { m.use(M.white); m.box(f, 0, y1 - 1.2, 0, f.len, y1, 0.3, 33); }
  });
  if (lod === 2) return;
  for (const sd of t.sides) {
    const f = sd.base, n = 5;
    m.use(M.white);
    for (let i = 0; i < n; i++) { const p = xz(f, 0.8 + (i * (f.len - 1.6)) / n, -0.8); m.cyl(p[0], p[1], 0.42, y0, y1, lod ? 6 : 14, 0.42, false); }
    if (!lod) {
      m.use(lamp(WARM, 1)); for (let s = 3; s < f.len - 2; s += 3.5) m.box(f, s - 0.15, y1 - 0.03, -2.1, s + 0.15, y1, -1.8, 32);
      m.light({ pos: at(f, f.len / 2, y1 - 1, -2), color: WARM, intensity: 0.6, range: 12, spill: false });
    }
  }
  for (const sd of t.sides) for (const sg of sd.segs) { m.use(M.white); m.box(sg.f, 0, y1 - 0.7, -0.5, sg.f.len, y1, 0.02, 35); }
}

/** Lens-shaped glazed bridge between the towers. */
export function lens(s0: number, s1: number, dc: number, w0: number, w1: number, n: number): [Vec2[], Vec2[]] {
  const a: Vec2[] = [], b: Vec2[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, s = s0 + (s1 - s0) * u, w = w0 + (w1 - w0) * Math.sin(Math.PI * u) ** 1.5;
    a.push([s, dc + w]); b.push([s, dc - w]);
  }
  return [a, b.reverse()];
}

export function bridges(k: K, levels: number[]) {
  const { m, lod, g } = k, n = lod === 2 ? 4 : lod ? 6 : 10;
  const [A, B] = lens(T1.s1 - 0.5, T2.s0 + 0.5, -17, 2.8, 4.6, n), R = ring([...A, ...B]);
  for (const l of levels) {
    const y0 = g + Y(l), y1 = g + Y(l + 2), gym = l === 24;
    m.use(coat('#3a3e44', 0.6)); m.cap(R, y0, true); m.cap(R, y1);
    for (const line of [A, B]) for (let i = 0; i < n; i++) {
      const f = F(line[i], line[i + 1]);
      for (let j = 0; j < 2; j++) {
        const h0 = g + Y(l + j), h1 = g + Y(l + j + 1);
        const on = gym || (l === 33 && j === 0 && line === A) || (l === 16 && j === 1 && i > n / 2);
        const w: HeroWindow = { room: gym ? 'lobby' : 'home', tint: gym ? '#4a5460' : '#3a4450', lit: on ? (gym ? 0.8 : 0.55) : 0, kelvin: gym ? 3600 : l === 33 ? 2900 : 4000, reflect: 0.6, seed: l * 10 + i + j * 20, depth: 5, blind: gym ? 0 : 0.2 };
        if (lod) { m.pane(f, 0, h0, f.len, h1, 0, { ...w, bars: [2, 1], frameColor: '#22262c' }); continue; }
        m.pane(f, 0, h0, f.len, h0 + 0.8, 0, { ...coated(SMOKE, i), bars: [2, 1], frameColor: '#3a4048' });
        m.pane(f, 0, h0 + 0.8, f.len, h1, 0, { ...w, bars: [2, 1], frameColor: '#3a4048' });
        m.use(coat('#3a4048', 0.6));
        rib(m, f, -0.04, h0, 0.04, h1, 0, 0.07, true);
      }
      if (!lod) { m.use(coat('#2c3036', 0.5)); m.box(f, 0, y0 - 0.3, -0.3, f.len, y0 + 0.1, 0.15, 49); m.box(f, 0, y1 - 0.1, -0.3, f.len, y1 + 0.3, 0.15, 49); }
    }
  }
}

export function tower(k: K, t: Tower) { shaft(k, t); balconies(k, t); }
