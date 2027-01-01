// Upper-storey vocabulary: windows, pilasters, cornices, balconies and rooflines.
import type { HeroRoom, HeroWindow } from '../../api';
import { ALL, arc, BOT, carved, FRONT, glow, hash, joinery, LEFT, M, mod, mute, NIGHT, paint, plaster, RIGHT, S, TOP } from './kit';
import type { Hex, HeroSurface, Pen, Vec2 } from './kit';
import { IN, shutters } from './props';
import { drop } from './rooms';
import type { Leaf } from './props';

export interface Win {
  kind: 'shutter' | 'grid' | 'casement' | 'fixed';
  leaf?: Leaf; col?: Hex; infill?: Hex; open?: number | [number, number];
  frame: Hex; bars?: [number, number]; transom?: number;
  head?: 'flat' | 'arch' | 'seg' | 'chamfer' | 'hood' | 'key';
  trim?: Hex; trimW?: number; recess?: number; sill?: number; apron?: Hex; vent?: boolean;
  /** Atlas tile of a modelled room behind the opening. */
  deep?: string;
  /** Baked glazing tiles used in place of a shader room. */
  glaze?: string[];
  /** Carved spandrels and imposts around an arch. */
  ornate?: boolean;
}

/** Shallow modelled room behind a lit window, its far side turned toward approaching drivers. */
function chamber(k: Pen, s0: number, h0: number, s1: number, h1: number, g: number, tile: string, seed: number, lit: number) {
  const D = 1.8, a = s0 - 0.05, b = s1 + 0.12, aa = a + (b - a) * 0.65, lo = h0 - 0.4, hi = h1 + 0.3, col = '#ffd09a', lv = Math.min(1, lit + 0.25);
  const u = hash(seed, 3) * 0.4, w = tile === 'u_up' ? 0.55 : 0.35;
  k.use(glow(tile, 1.4 * lv, col));
  k.wallq(a, g, aa, g - D, lo, hi, [u, 0.15, u + w, 0.98]);
  k.crop(aa, lo, b, hi, g - D, [0.4 - u, 0.15, 0.6 - u, 0.98]);
  k.use(IN('plaster', '#8a7864', 0.3 * lv)); k.side(b, lo, hi, g - D, g, -1); k.flat(a, b, g - D, g, hi, true);
  k.back(a, lo, s0, hi, g - 0.01); k.back(s1, lo, b, hi, g - 0.01); k.back(s0, lo, s1, h0, g - 0.01); k.back(s0, h1, s1, hi, g - 0.01);
  k.use(IN('timber', '#6a4a34', 0.3 * lv)); k.flat(a, b, g - D, g, lo);
  drop(k, (s0 + s1) / 2, hi, g - 0.8, 0.7, '#ffc890', 0.14);
  k.use(glow('drape', 0.8 * lv, col));
  k.crop(s1 - (s1 - s0) * (0.15 + hash(seed, 5) * 0.15), h0, s1, h1, g - 0.1, [0.5, 0, 1, 1]);
}

export function room(seed: number, lit: number, r: HeroRoom = 'home', kelvin = 2900, blind?: number): HeroWindow {
  return { room: r, lit: lit * (NIGHT + 0.15), kelvin, blind: blind ?? (lit > 0 ? 0.15 + hash(seed, 3) * 0.3 : 0.2 + hash(seed, 4) * 0.6), depth: 6, seed, tint: '#7c8486', reflect: 0.5 };
}

/** Rise of an arched head above the springing line. */
export const rise = (w: Win, width: number) => (w.head === 'arch' ? width / 2 : w.head === 'seg' ? width * 0.22 : 0);

/** One window. (s0,h0)-(s1,h1) is the rectangular cut; arched heads rise above h1. */
export function window_(k: Pen, s0: number, h0: number, s1: number, h1: number, w: Win, wall: HeroSurface, win: HeroWindow, d = 0) {
  const r = w.recess ?? 0.2, g = d - r, W = s1 - s0, cs = (s0 + s1) / 2, ry = rise(w, W), tw = w.trimW ?? 0.12;
  const fr = joinery(w.frame, { detail: 0.5 }), tr = plaster(w.trim ?? '#d8d4c8', 0.15);
  k.use(wall);
  k.side(s0, h0, h1, g, d, 1); k.side(s1, h0, h1, g, d, -1); k.flat(s0, s1, g, d, h0);
  const [oa, ob] = Array.isArray(w.open) ? w.open : [w.open ?? 0, w.open ?? 0];
  const shut = w.kind === 'shutter' && oa <= 0.05 && ob <= 0.05, deep = !shut && w.deep && win.lit > 0;
  if (shut) { k.use(M.void); k.rect(s0, h0, s1, h1, g); if (ry) k.pane(s0, h1, s1, h1 + ry, g, win); }
  else if (deep) chamber(k, s0, h0, s1, h1 + ry, g, w.deep!, win.seed ?? 0, win.lit);
  else if (w.glaze) { k.use(glow(w.glaze[(win.seed ?? 0) % w.glaze.length], 0.5 + win.lit, '#ffe0c0', { indoor: 0.1 })); k.rect(s0, h0, s1, h1, g); }
  else k.pane(s0, h0, s1, h1 + ry, g, { ...win, grade: { recess: [r, r] } });
  if (ry > 0) {
    const N = w.ornate ? 12 : 8, a = arc(cs, h1, W / 2, 0, Math.PI, N, ry);
    for (let i = 0; i < N; i++) {
      const [p, q] = [a[i], a[i + 1]], top = h1 + ry;
      k.use(wall);
      k.q([p[0], p[1], g], [q[0], q[1], g], [q[0], q[1], d], [p[0], p[1], d], [cs - (p[0] + q[0]) / 2, h1 - (p[1] + q[1]) / 2, 0]);
      if (i === N / 2) k.poly([[p[0], p[1], d], [q[0], q[1], d], [q[0], top, d]], [0, 0, 1]);
      else if (i === N / 2 - 1) k.poly([[p[0], p[1], d], [q[0], q[1], d], [p[0], top, d]], [0, 0, 1]);
      else k.q([q[0], q[1], d], [p[0], p[1], d], [p[0], top, d], [q[0], top, d], [0, 0, 1]);
    }
    const o = arc(cs, h1, W / 2 + tw, 0, Math.PI, N, ry + tw), o2 = arc(cs, h1, W / 2 + tw * 1.6, 0, Math.PI, N, ry + tw * 1.6);
    k.use(tr);
    if (w.ornate) {
      // stepped archivolt and carved spandrels
      const o3 = arc(cs, h1, W / 2 + tw * 0.5, 0, Math.PI, N, ry + tw * 0.5);
      for (let i = 0; i < N; i++) {
        k.q([o3[i][0], o3[i][1], d + 0.14], [o[i][0], o[i][1], d + 0.14], [o[i + 1][0], o[i + 1][1], d + 0.14], [o3[i + 1][0], o3[i + 1][1], d + 0.14], [0, 0, 1]);
        for (const [q, sg] of [[o, 1], [o3, -1]] as const) k.q([q[i][0], q[i][1], d + 0.08], [q[i + 1][0], q[i + 1][1], d + 0.08], [q[i + 1][0], q[i + 1][1], d + 0.14], [q[i][0], q[i][1], d + 0.14], [sg * (q[i][0] - cs), sg * (q[i][1] - h1), 0]);
      }
      for (const x of [s0 - tw, s1]) k.box(x - 0.05, h1 - 0.12, d, x + tw + 0.05, h1, d + 0.16);
      const R = W / 2 + tw * 1.6, top = h1 + ry + tw * 1.6 + 0.12;
      k.use(carved('carving', w.trim ?? '#e8e4dc'));
      for (const sg of [-1, 1]) {
        const pts: Vec2[] = [[cs + sg * (R + 0.02), h1 + 0.05]];
        for (let i = 1; i <= 5; i++) { const an = (i / 6) * 1.5708; pts.push([cs + sg * Math.cos(an) * R, h1 + Math.sin(an) * (ry + tw * 1.6)]); }
        pts.push([cs + sg * 0.14, top], [cs + sg * (R + 0.02), top]);
        k.pic(pts, d + 0.01, [cs - R, h1, cs + R, top]);
      }
      k.use(tr);
    }
    for (let i = 0; i < N; i++) {
      k.q([a[i][0], a[i][1], d + 0.08], [o[i][0], o[i][1], d + 0.08], [o[i + 1][0], o[i + 1][1], d + 0.08], [a[i + 1][0], a[i + 1][1], d + 0.08], [0, 0, 1]);
      k.q([o[i][0], o[i][1], d + 0.04], [o2[i][0], o2[i][1], d + 0.04], [o2[i + 1][0], o2[i + 1][1], d + 0.04], [o[i + 1][0], o[i + 1][1], d + 0.04], [0, 0, 1]);
      k.q([o[i][0], o[i][1], d + 0.08], [o[i + 1][0], o[i + 1][1], d + 0.08], [o[i + 1][0], o[i + 1][1], d + 0.04], [o[i][0], o[i][1], d + 0.04], [(o[i][0] + o[i + 1][0]) / 2 - cs, (o[i][1] + o[i + 1][1]) / 2 - h1, 0]);
      k.q([a[i][0], a[i][1], d], [a[i + 1][0], a[i + 1][1], d], [a[i + 1][0], a[i + 1][1], d + 0.08], [a[i][0], a[i][1], d + 0.08], [cs - (a[i][0] + a[i + 1][0]) / 2, h1 - (a[i][1] + a[i + 1][1]) / 2, 0]);
    }
    k.slab([[cs - 0.07, h1 + ry - 0.03], [cs + 0.07, h1 + ry - 0.03], [cs + 0.11, h1 + ry + tw * 1.9], [cs - 0.11, h1 + ry + tw * 1.9]], d, d + 0.13);
    // fanlight spokes
    k.use(fr);
    for (const t of [0.25, 0.5, 0.75]) { const an = t * Math.PI; k.tube([cs, h1, g + 0.03], [cs + Math.cos(an) * W / 2, h1 + Math.sin(an) * ry, g + 0.03], 0.025, 4); }
    k.box(s0, h1 - 0.06, g, s1, h1 + 0.03, g + 0.07, FRONT | TOP | BOT);
  } else k.flat(s0, s1, g, d, h1, true);

  // joinery
  if (!shut) {
  const [nx, ny] = w.bars ?? (w.kind === 'grid' ? [3, 5] : [2, 3]);
  k.use(fr);
  const t = 0.06, fz = g + 0.06;
  k.box(s0, h0, g, s0 + t, h1, fz, FRONT | RIGHT); k.box(s1 - t, h0, g, s1, h1, fz, FRONT | LEFT);
  k.box(s0 + t, h0, g, s1 - t, h0 + t, fz, FRONT | TOP);
  if (!ry) k.box(s0 + t, h1 - t, g, s1 - t, h1, fz, FRONT | BOT);
  if (!deep || w.kind !== 'shutter') for (let i = 1; i < nx; i++) { const x = s0 + (W * i) / nx, b = i * 2 === nx ? 0.035 : 0.02; k.box(x - b, h0 + t, g, x + b, h1 - (ry ? 0.06 : t), fz - 0.01, FRONT | LEFT | RIGHT); }
  if (!deep || w.kind !== 'shutter') for (let j = 1; j < ny; j++) { const y = h0 + ((h1 - h0) * j) / ny; k.box(s0 + t, y - 0.02, g, s1 - t, y + 0.02, fz - 0.015, FRONT | TOP | BOT); }
  }
  const th = w.transom ? h1 - w.transom : h1;
  if (w.transom) { k.use(fr); k.box(s0, th, g, s1, th + 0.08, d - 0.04, FRONT | TOP | BOT); }

  // surround
  if (w.trim) {
    k.use(tr);
    if (ry) { k.box(s0 - tw, h0, d, s0, h1, d + 0.08, FRONT | LEFT | RIGHT); k.box(s1, h0, d, s1 + tw, h1, d + 0.08, FRONT | LEFT | RIGHT); }
    else if (w.head === 'chamfer') {
      const c = 0.22;
      k.slab([[s0, h1 - c], [s0 + c, h1], [s0, h1]], d - 0.12, d); k.slab([[s1, h1 - c], [s1, h1], [s1 - c, h1]], d - 0.12, d);
      k.slab([[s0 - tw, h0], [s0, h0], [s0, h1 - c], [s0 + c, h1], [s1 - c, h1], [s1, h1 - c], [s1, h0], [s1 + tw, h0], [s1 + tw, h1 - c + tw * 0.4], [s1 - c + tw * 0.4, h1 + tw], [s0 + c - tw * 0.4, h1 + tw], [s0 - tw, h1 - c + tw * 0.4]], d, d + 0.06);
    } else {
      k.border(s0, h0, s1, h1, tw, d, d + 0.06, false);
      if (w.head === 'hood') { k.mould(s0 - tw - 0.1, s1 + tw + 0.1, [[d, h1 + tw], [d + 0.16, h1 + tw + 0.06], [d + 0.2, h1 + tw + 0.16], [d, h1 + tw + 0.2]]); for (const x of [s0 - tw, s1 + tw - 0.1]) k.box(x, h1 - 0.2, d + 0.06, x + 0.1, h1 + tw, d + 0.14); }
      if (w.head === 'key') k.slab([[cs - 0.08, h1 - 0.02], [cs + 0.08, h1 - 0.02], [cs + 0.12, h1 + tw + 0.12], [cs - 0.12, h1 + tw + 0.12]], d, d + 0.11);
    }
  }
  if (w.sill !== 0) {
    const e = w.sill ?? 0.1;
    k.use(w.trim ? tr : wall); k.mould(s0 - tw - 0.04, s1 + tw + 0.04, [[d - 0.01, h0 - 0.12], [d + e * 0.7, h0 - 0.1], [d + e, h0 - 0.04], [d + e, h0], [d - 0.01, h0]]);
  }
  if (w.apron) {
    k.use(plaster(w.apron, 0.15)); k.box(s0 + 0.02, h0 - 0.62, d, s1 - 0.02, h0 - 0.2, d + 0.04, 60);
    k.use(plaster(w.apron, 0.15)); k.rect(s0 + 0.02, h0 - 0.62, s1 - 0.02, h0 - 0.2, d + 0.04);
    k.use(tr); k.panel(s0 + 0.14, h0 - 0.52, s1 - 0.14, h0 - 0.3, d + 0.04, d + 0.07, 0.03);
  }
  if (w.vent) vent(k, s0 + 0.05, h1 + 0.3, s1 - 0.05, h1 + 0.65, d, w.trim ?? '#cfcac0');
  if (w.kind === 'shutter') {
    const [a, b] = Array.isArray(w.open) ? w.open : [w.open ?? 0, w.open ?? 0];
    shutters(k, s0 + 0.01, h0 + 0.01, s1 - 0.01, th - 0.01, a > 0.05 || b > 0.05 ? d + 0.03 : d - 0.06, w.leaf ?? 'louvre', w.col ?? '#5a4030', a, b);
  }
}

/** Pierced ventilation panel. */
export function vent(k: Pen, s0: number, h0: number, s1: number, h1: number, d: number, col: Hex) {
  k.use(carved('vent', col)); k.rect(s0, h0, s1, h1, d + 0.01);
  k.use(plaster(col, 0.15)); k.border(s0, h0, s1, h1, 0.06, d, d + 0.06);
}

export type Pilaster = 'plain' | 'fluted' | 'corinth' | 'banded' | 'panelled' | 'twin';
export function pilaster(k: Pen, s: number, h0: number, h1: number, w: number, kind: Pilaster, col: Hex, cap = col, d = 0) {
  const a = s - w / 2, b = s + w / 2, c = plaster(col, 0.2), cc = plaster(cap, 0.15);
  k.use(c);
  if (kind === 'twin') { k.box(a, h0, d, a + w * 0.4, h1, d + 0.12); k.box(b - w * 0.4, h0, d, b, h1, d + 0.12); }
  else if (kind === 'plain') k.box(a, h0, d, b, h1, d + 0.1, FRONT | LEFT | RIGHT);
  else {
    const e = kind === 'corinth' ? 0.16 : 0.12;
    k.box(a, h0, d, b, h1, d + e, LEFT | RIGHT);
    k.rect(a, h0, b, h0 + 0.3, d + e); k.rect(a, h1 - 0.55, b, h1, d + e);
    k.use(carved(kind === 'banded' ? 'rustic' : kind === 'panelled' ? 'shaft' : 'flute', col)); k.rect(a, h0 + 0.3, b, h1 - 0.55, d + e);
  }
  k.use(cc);
  k.box(a - 0.04, h0, d, b + 0.04, h0 + 0.28, d + 0.2);
  if (kind === 'plain') { k.box(a - 0.04, h1 - 0.2, d, b + 0.04, h1, d + 0.15); return; }
  // carved capital under a moulded abacus
  k.box(a - 0.04, h1 - 0.55, d, b + 0.04, h1 - 0.12, d + 0.2, LEFT | BOT);
  k.use(carved('capital', cap)); k.rect(a - 0.04, h1 - 0.55, b + 0.04, h1 - 0.12, d + 0.2); k.side(b + 0.04, h1 - 0.55, h1 - 0.12, d, d + 0.2, 1);
  k.use(cc); k.mould(a - 0.1, b + 0.1, [[d, h1 - 0.12], [d + 0.22, h1 - 0.12], [d + 0.26, h1 - 0.06], [d + 0.26, h1], [d, h1]]);
}

export type Cornice = 'band' | 'step' | 'heavy' | 'layered' | 'dentil' | 'lines' | 'thin';
/** Horizontal moulding whose top sits at h. */
export function cornice(k: Pen, s0: number, s1: number, h: number, kind: Cornice, col: Hex, d = 0) {
  k.use(plaster(col, 0.25));
  const P = (pts: Vec2[]) => k.mould(s0, s1, pts.map(([x, y]) => [d + x, h + y] as Vec2));
  const frieze = (tile: string, y0: number, y1: number, e: number) => {
    k.box(s0, h + y0, d, s1, h + y1, d + e, LEFT | RIGHT | BOT);
    k.use(carved(tile, col)); k.rect(s0, h + y0, s1, h + y1, d + e);
    k.use(plaster(col, 0.25));
  };
  if (kind === 'thin') P([[0, -0.14], [0.08, -0.1], [0.08, 0], [0, 0]]);
  else if (kind === 'band') P([[0, -0.25], [0.06, -0.25], [0.06, -0.1], [0.12, -0.08], [0.12, 0], [0, 0]]);
  else if (kind === 'step') P([[0, -0.4], [0.06, -0.4], [0.06, -0.28], [0.12, -0.26], [0.12, -0.14], [0.2, -0.1], [0.2, 0], [0, 0.02]]);
  else if (kind === 'lines') for (let i = 0; i < 3; i++) k.box(s0, h - 0.08 - i * 0.16, d, s1, h - i * 0.16, d + 0.07);
  else if (kind === 'layered') {
    // stacked mouldings with a rounded corona
    P([[0, -0.55], [0.08, -0.55], [0.1, -0.5], [0.1, -0.42], [0.15, -0.4], [0.15, -0.34], [0.2, -0.3], [0.26, -0.27], [0.3, -0.22], [0.3, -0.12], [0.36, -0.1], [0.38, -0.04], [0.38, 0], [0, 0.03]]);
    k.use(carved('egg', col)); k.rect(s0, h - 0.22, s1, h - 0.12, d + 0.305);
  } else {
    P([[0, -0.62], [0.1, -0.62], [0.12, -0.58], [0.12, -0.52], [0, -0.52]]);
    frieze(kind === 'dentil' ? 'dentil' : 'egg', -0.52, -0.3, 0.14);
    P([[0, -0.3], [0.2, -0.3], [0.28, -0.22], [0.36, -0.18], [0.36, -0.06], [0.4, -0.03], [0.4, 0], [0, 0.03]]);
    // brackets under the corona
    if (kind === 'heavy') for (let x = s0 + 0.7; x < s1 - 0.5; x += 1.37) k.mould(x - 0.06, x + 0.06, [[d, h - 0.66], [d + 0.15, h - 0.64], [d + 0.19, h - 0.5], [d + 0.28, h - 0.36], [d + 0.3, h - 0.2], [d, h - 0.2]]);
  }
}

/** Shallow recessed panel with clipped corners. */
export function octPanel(k: Pen, s0: number, h0: number, s1: number, h1: number, fill: Hex, d = 0) {
  k.use(carved('oct', fill)); k.rect(s0, h0, s1, h1, d + 0.01);
}

/** Carved timber valance across the head of a balcony, with corner brackets. */
export function valance(k: Pen, s0: number, s1: number, h: number, d: number, col: Hex) {
  k.use(carved('fret', col)); k.rect(s0, h - 0.36, s1, h, d);
  k.use(joinery(col)); k.box(s0, h - 0.4, d - 0.03, s1, h - 0.36, d + 0.02, 49);
  for (const [x, sg] of [[s0, 1], [s1, -1]]) {
    const pts: Vec2[] = [[x, h - 1.1], ...arc(x + sg * 0.7, h - 1.1, 0.7, sg > 0 ? Math.PI : 0, Math.PI / 2, 5).slice(1), [x, h - 0.4]];
    k.slab(pts, d - 0.03, d + 0.02);
  }
}

/** Balustrade along s. */
export function balustrade(k: Pen, s0: number, s1: number, h: number, d: number, rail: Hex, bal: Hex, kind: 'turned' | 'bars' | 'solid' = 'turned', hgt = 0.95) {
  k.use(plaster(rail, 0.2));
  k.box(s0, h + hgt - 0.12, d - 0.1, s1, h + hgt, d + 0.1, ALL);
  k.box(s0, h, d - 0.08, s1, h + 0.12, d + 0.08, 31);
  if (kind === 'solid') { k.use(plaster(bal)); k.box(s0, h + 0.12, d - 0.06, s1, h + hgt - 0.12, d + 0.06, 15); return; }
  const md = mod(k.m, `bal-${kind}`, (q) => {
    q.use(paint('#ff00ff'));
    if (kind === 'turned') q.lathe(0, 0, 0, [[0.05, 0], [0.075, 0.15], [0.07, 0.28], [0.035, 0.5], [0.05, 0.7]], 6);
    else q.box(-0.02, 0, -0.02, 0.02, 0.7, 0.02, 15);
  });
  const n = Math.round((s1 - s0) / (kind === 'turned' ? 0.2 : 0.14)), sf = kind === 'turned' ? plaster(bal, 0.2) : paint(bal);
  for (let i = 0; i < n; i++) k.place(md, s0 + ((i + 0.5) * (s1 - s0)) / n, h + 0.12, d, { scale: [1, (hgt - 0.24) / 0.7, 1], surf: sf });
}

/** Rainwater pipe from the gutter down the facade. */
export function downpipe(k: Pen, s: number, top: number, eave: number, bottom: number, col: Hex, d = 0.14) {
  k.use(paint(mute(col), { wear: 0.3 }));
  const r = 0.06;
  k.tube([s, top, eave], [s, top - 0.3, eave], r); k.tube([s, top - 0.3, eave], [s, top - 0.75, d], r); k.tube([s, top - 0.75, d], [s, bottom, d], r);
  for (let y = bottom + 0.5; y < top - 1; y += 2.2) k.box(s - 0.08, y, 0, s + 0.08, y + 0.05, d + 0.08);
}

/** Corbel under an eave. */
export function corbel(k: Pen, s: number, h: number, col: Hex, len = 0.5) {
  k.use(plaster(col, 0.2));
  k.mould(s - 0.13, s + 0.13, [[0, h - 0.35], [0.15, h - 0.32], [0.25, h - 0.2], [len, h - 0.14], [len, h], [0, h]]);
}

/** Wall-mounted floodlight aimed up the facade. */
export function uplight(k: Pen, s: number, h: number, col: Hex, power = 0.8) {
  k.use(M.iron); k.box(s - 0.015, h, 0, s + 0.015, h + 0.03, 0.22, ALL); k.cyl(s, 0.24, 0.065, h - 0.06, h + 0.12, 10);
  k.light(s, h + 0.25, 0.45, col, power, 3.2, { dir: [0, 1, -0.4], cone: 0.6, spill: false });
}

export const louvreTex = (c: Hex) => S('louvre', c, { wear: 0.2 });
