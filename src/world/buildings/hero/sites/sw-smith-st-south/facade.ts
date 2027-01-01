// Upper-storey vocabulary: windows, pilasters, cornices, balconies and rooflines.
import type { HeroRoom, HeroWindow } from '../../api';
import { ALL, arc, art, BOT, FRONT, glow, hash, joinery, LEFT, M, mixHex, mod, mute, NIGHT, paint, plaster, RIGHT, S, shadeHex, TOP } from './kit';
import type { Hex, HeroSurface, Pen, Vec2 } from './kit';
import { IN, shutters } from './props';
import { drop } from './rooms';
import type { Leaf } from './props';

export interface Win {
  kind: 'shutter' | 'casement';
  leaf?: Leaf; col?: Hex; infill?: Hex; open?: number | [number, number];
  frame: Hex; bars?: [number, number];
  head?: 'arch';
  trim?: Hex; trimW?: number; recess?: number; sill?: number;
  /** Petal fanlight and a thin painted arch line, as on nos. 13. */
  fan?: boolean;
  /** Timber railing across the lower part of an open French window. */
  rail?: Hex;
  /** Atlas tile of a modelled room behind the open shutters. */
  deep?: string;
  /** Colour of the room light behind the opening. */
  tint?: Hex;
  /** Room light showing through closed louvres or a drawn sheer. */
  leak?: 'slit' | 'sheer';
}

/** Shallow modelled room behind an open window, its far side turned toward approaching drivers. */
function chamber(k: Pen, s0: number, h0: number, s1: number, h1: number, g: number, tile: string, seed: number, lit: number, col: Hex = '#ffd09a') {
  const D = 0.9, a = s0 - 0.1, b = s1 + 0.05, bb = b - 0.9, lo = h0 - 0.3, hi = h1 + 0.25, gg = 2.2 * lit;
  const u = hash(seed, 3) * 0.5;
  k.use(glow(tile, gg, col));
  k.wallq(bb, g - D, b, g, lo, hi, [u, 0.12, u + 0.45, 0.98]);
  k.crop(a, lo, bb, hi, g - D, [0.7 - u, 0.1, 0.95 - u, 0.98]);
  k.use(IN('plaster', '#c8b8a0', 1.2 * lit, { glowColor: col })); k.side(a, lo, hi, g - D, g, 1); k.flat(a, b, g - D, g, hi, true);
  k.back(a, lo, s0, hi, g - 0.01); k.back(s1, lo, b, hi, g - 0.01); k.back(s0, lo, s1, h0, g - 0.01); k.back(s0, h1, s1, hi, g - 0.01);
  k.use(IN('timber', '#7a5a40', 0.6 * lit)); k.flat(a, b, g - D, g, lo);
  drop(k, (s0 + s1) / 2, hi, g - 0.35, 0.55, col, 0.13);
  // a curtain drawn to the far side
  k.use(glow('drape', 1.0 * lit, col));
  const w = (s1 - s0) * (0.12 + hash(seed, 5) * 0.12);
  k.crop(s1 - w, h0, s1, h1, g - 0.05, [0.5, 0, 1, 1]);
}

export function room(seed: number, lit: number, r: HeroRoom = 'home', kelvin = 2900, blind?: number): HeroWindow {
  return { room: r, lit: lit * (NIGHT + 0.15), kelvin, blind: blind ?? (lit > 0 ? 0.15 + hash(seed, 3) * 0.3 : 0.2 + hash(seed, 4) * 0.6), depth: 6, seed, tint: '#6c7478', reflect: 0.55 };
}

/** Rise of an arched head above the springing line. */
export const rise = (w: Win, width: number) => (w.head === 'arch' ? width / 2 : 0);

/** One window. (s0,h0)-(s1,h1) is the rectangular cut; arched heads rise above h1. */
export function window_(k: Pen, s0: number, h0: number, s1: number, h1: number, w: Win, wall: HeroSurface, win: HeroWindow, d = 0) {
  const r = w.recess ?? 0.2, g = d - r, W = s1 - s0, cs = (s0 + s1) / 2, ry = rise(w, W), tw = w.trimW ?? 0.12;
  const fr = joinery(w.frame, { detail: 0.5 }), tr = plaster(w.trim ?? '#d8d4c8', 0.15);
  k.use(wall);
  const flush = w.kind === 'shutter' && !w.head && (Array.isArray(w.open) ? w.open[0] <= 0.05 && w.open[1] <= 0.05 : (w.open ?? 0) <= 0.05);
  if (w.deep && win.lit > 0) k.use({ ...wall, glow: 0.3, glowColor: w.tint ?? '#ffd09a' });
  if (!flush) { k.side(s0, h0, h1, g, d, 1); k.side(s1, h0, h1, g, d, -1); k.flat(s0, s1, g, d, h0); }
  const closed = w.kind === 'shutter' && (Array.isArray(w.open) ? w.open[0] <= 0.05 && w.open[1] <= 0.05 : (w.open ?? 0) <= 0.05);
  if (closed && w.leaf === 'half') { const y = h0 + (h1 - h0) * 0.62; k.use(M.void); k.rect(s0, h0, s1, y, g); k.pane(s0, y, s1, h1 + ry, g, win); }
  else if (closed) { k.use(M.void); k.rect(s0, h0, s1, h1, g); if (ry) k.pane(s0, h1, s1, h1 + ry, g, win); }
  else if (w.leak === 'sheer') { k.use(glow('sheer', 0.6 * win.lit, w.tint ?? '#ffd09a', { indoor: 0.2 })); k.rect(s0, h0, s1, h1 + ry, g); }
  else if (w.deep) chamber(k, s0, h0, s1, h1 + ry, g, w.deep, win.seed ?? 0, Math.max(0.6, win.lit), w.tint);
  else k.pane(s0, h0, s1, h1 + ry, g, win);
  if (ry > 0) {
    const a = arc(cs, h1, W / 2, 0, Math.PI, 8, ry);
    for (let i = 0; i < 8; i++) {
      const [p, q] = [a[i], a[i + 1]], top = h1 + ry;
      k.use(wall);
      k.q([p[0], p[1], g], [q[0], q[1], g], [q[0], q[1], d], [p[0], p[1], d], [cs - (p[0] + q[0]) / 2, h1 - (p[1] + q[1]) / 2, 0]);
      if (i === 4) k.poly([[p[0], p[1], d], [q[0], q[1], d], [q[0], top, d]], [0, 0, 1]);
      else if (i === 3) k.poly([[p[0], p[1], d], [q[0], q[1], d], [p[0], top, d]], [0, 0, 1]);
      else k.q([q[0], q[1], d], [p[0], p[1], d], [p[0], top, d], [q[0], top, d], [0, 0, 1]);
    }
    if (w.fan) {
      k.use(tr);
      for (let i = 0; i < 8; i++) {
        const P = (j: number, r: number): [number, number, number] => [cs + (a[j][0] - cs) * (1 + r / (W / 2)), h1 + (a[j][1] - h1) * (1 + r / ry), d + 0.03];
        k.q(P(i, 0), P(i, tw), P(i + 1, tw), P(i + 1, 0), [0, 0, 1]);
      }
      k.use(win.lit > 0 && (w.deep || w.leak) ? { ...plaster('#e8dcc0', 0.1), glow: 0.45, glowColor: w.tint ?? '#ffd09a' } : plaster('#d8ccb0', 0.2)); k.shape(a, g + 0.01);
      k.use(fr);
      for (let i = 0; i < 5; i++) {
        const an = ((i + 0.5) / 5) * Math.PI, c = Math.cos(an), n = Math.sin(an), R = W / 2;
        const P = (r: number, o: number): [number, number, number] => [cs + c * R * r - n * o, h1 + n * ry * r + c * o, g + 0.02];
        k.poly([P(0.3, 0), P(0.6, -0.07), P(0.85, -0.06), P(0.92, 0), P(0.85, 0.06), P(0.6, 0.07)], [0, 0, 1]);
      }
      k.box(s0, h1 - 0.06, g, s1, h1 + 0.03, g + 0.07, FRONT | TOP | BOT);
    } else {
    const o = arc(cs, h1, W / 2 + tw, 0, Math.PI, 8, ry + tw), o2 = arc(cs, h1, W / 2 + tw * 1.6, 0, Math.PI, 8, ry + tw * 1.6);
    k.use(tr);
    for (let i = 0; i < 8; i++) {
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
    }
  } else if (!flush) { if (w.deep && win.lit > 0) k.use({ ...wall, glow: 0.3, glowColor: w.tint ?? '#ffd09a' }); k.flat(s0, s1, g, d, h1, true); }

  // joinery
  const [nx, ny] = w.bars ?? [2, 3];
  k.use(fr);
  const t = 0.06, fz = g + 0.06;
  if (!flush) {
    k.box(s0, h0, g, s0 + t, h1, fz, FRONT | RIGHT); k.box(s1 - t, h0, g, s1, h1, fz, FRONT | LEFT);
    k.box(s0 + t, h0, g, s1 - t, h0 + t, fz, FRONT | TOP);
    if (!ry) k.box(s0 + t, h1 - t, g, s1 - t, h1, fz, FRONT | BOT);
  }
  const [oa, ob] = Array.isArray(w.open) ? w.open : [w.open ?? 0, w.open ?? 0];
  const shut = w.kind === 'shutter' && oa <= 0.05 && ob <= 0.05;
  if (!shut && (!w.deep || w.leak)) for (let i = 1; i < nx; i++) { const x = s0 + (W * i) / nx, b = i * 2 === nx ? 0.035 : 0.025; k.box(x - b, h0 + t, g, x + b, h1 - (ry ? 0.06 : t), fz - 0.01, FRONT | LEFT | RIGHT); }
  if (!shut && (!w.deep || w.leak)) for (let j = 1; j < ny; j++) { const y = h0 + ((h1 - h0) * j) / ny; k.box(s0 + t, y - 0.025, g, s1 - t, y + 0.025, fz - 0.015, FRONT | TOP | BOT); }

  // surround
  if (w.trim) {
    k.use(tr);
    if (ry) { k.box(s0 - tw, h0, d, s0, h1, d + 0.08, FRONT | LEFT | RIGHT); k.box(s1, h0, d, s1 + tw, h1, d + 0.08, FRONT | LEFT | RIGHT); }
    else k.border(s0, h0, s1, h1, tw, d, d + (flush ? 0.03 : 0.07), !flush ? false : true);
  }
  if (w.sill !== 0) {
    const e = w.sill ?? 0.1;
    k.use(w.trim ? tr : wall); k.mould(s0 - tw - 0.04, s1 + tw + 0.04, [[d - 0.01, h0 - 0.12], [d + e * 0.7, h0 - 0.1], [d + e, h0 - 0.04], [d + e, h0], [d - 0.01, h0]]);
  }
  if (w.rail) {
    k.use(joinery(w.rail)); k.box(s0, h0 + 0.85, d - 0.1, s1, h0 + 0.92, d - 0.03, FRONT | TOP | BOT);
    for (let x = s0 + 0.15; x < s1 - 0.05; x += 0.17) k.box(x - 0.03, h0, d - 0.08, x + 0.03, h0 + 0.85, d - 0.05, FRONT | LEFT | RIGHT);
  }
  if (w.kind === 'shutter') {
    const [a, b] = Array.isArray(w.open) ? w.open : [w.open ?? 0, w.open ?? 0];
    shutters(k, s0 + 0.01, h0 + 0.01, s1 - 0.01, h1 - 0.01, a > 0.05 || b > 0.05 ? d + 0.03 : flush ? d - 0.02 : d - 0.05, w.leaf ?? 'louvre', w.col ?? '#5a4030', a, b, w.infill, w.leak === 'slit' ? { mat: 'paint', tint: mixHex(w.infill ?? w.col ?? '#5a4030', '#c8b8a0', 0.5), sculpt: 'slit', glow: Math.round(win.lit * 20) / 20, glowColor: w.tint ?? '#ffd09a', wear: 0 } : undefined);
  }
}

export type Pilaster = 'plain' | 'fluted' | 'corinth' | 'panelled' | 'brick' | 'bond' | 'key';
export function pilaster(k: Pen, s: number, h0: number, h1: number, w: number, kind: Pilaster, col: Hex, cap = col, d = 0) {
  const a = s - w / 2, b = s + w / 2, c = plaster(col, 0.2), cc = plaster(cap, 0.15);
  k.use(c);
  if (kind === 'brick' || kind === 'bond') {
    // charcoal pilaster with an ornate grille panel over a pale inset, as on nos. 5–13
    k.box(a, h0, d, b, h1, d + 0.13, LEFT | RIGHT); k.bevel(a, h0, b, h1, d + 0.13, d + 0.16, 0.03);
    k.use(cc); k.panel(a + 0.07, h0 + 0.42, b - 0.07, h0 + 1.15, d + 0.16, d + 0.175, 0.015);
    if (kind === 'bond') { k.use(art('brickp')); k.tiles(a + 0.06, h0 + 1.3, b - 0.06, h1 - 0.55, d + 0.166, 2); } else { k.use(art('ornate')); k.tiles(a + 0.06, h0 + 1.3, b - 0.06, h1 - 0.55, d + 0.166, 1.5); }
    k.use(c);
    k.box(a - 0.05, h0, d, b + 0.05, h0 + 0.22, d + 0.22); k.box(a - 0.02, h0 + 0.22, d, b + 0.02, h0 + 0.32, d + 0.19);
    k.box(a - 0.02, h1 - 0.45, d, b + 0.02, h1 - 0.38, d + 0.19);
    k.mould(a - 0.06, b + 0.06, [[d, h1 - 0.38], [d + 0.17, h1 - 0.38], [d + 0.26, h1 - 0.2], [d + 0.26, h1], [d, h1]]);
    return;
  }
  if (kind === 'key') {
    // pilaster with a Greek-key fret panel, as on nos. 15–21
    k.box(a, h0, d, b, h1, d + 0.1, LEFT | RIGHT); k.bevel(a, h0, b, h1, d + 0.1, d + 0.13, 0.03);
    const light = parseInt(col.slice(1, 3), 16) > 128;
    k.use(light ? plaster(shadeHex(col, 0.93), 0.2) : cc); k.panel(a + 0.07, h0 + 0.3, b - 0.07, h0 + 0.95, d + 0.13, d + 0.145, 0.015);
    k.use(art(light ? 'keyp' : 'key')); k.tiles(a + 0.06, h0 + 1.1, b - 0.06, h1 - 0.45, d + 0.136, 2);
    k.use(c); k.box(a - 0.04, h0, d, b + 0.04, h0 + 0.2, d + 0.18);
    k.mould(a - 0.05, b + 0.05, [[d, h1 - 0.35], [d + 0.14, h1 - 0.35], [d + 0.22, h1 - 0.18], [d + 0.22, h1], [d, h1]]);
    return;
  }
  k.box(a, h0, d, b, h1, d + 0.08, LEFT | RIGHT); k.bevel(a, h0, b, h1, d + 0.08, d + 0.1, 0.02);
  if (kind === 'fluted' || kind === 'corinth') {
    k.use(plaster(shadeHex(col, 0.8), 0.2)); k.rect(a + 0.05, h0 + 0.45, b - 0.05, h1 - 0.6, d + 0.103);
    k.use(c);
    for (let i = 0; i < 3; i++) { const x = a + 0.05 + ((w - 0.17) * i) / 2; k.box(x, h0 + 0.45, d + 0.1, x + 0.07, h1 - 0.6, d + 0.13, FRONT | LEFT | RIGHT); }
  }
  if (kind === 'panelled') { k.use(cc); k.border(a + 0.08, h0 + 0.5, b - 0.08, h1 - 0.6, 0.05, d + 0.1, d + 0.13); }
  k.use(cc);
  k.box(a - 0.04, h0, d, b + 0.04, h0 + 0.28, d + 0.15);
  if (kind === 'plain') { k.box(a - 0.04, h1 - 0.2, d, b + 0.04, h1, d + 0.15); return; }
  k.box(a - 0.02, h1 - 0.48, d, b + 0.02, h1 - 0.42, d + 0.13);
  k.box(a - 0.04, h1 - 0.42, d, b + 0.04, h1 - 0.16, d + 0.15);
  k.box(a - 0.09, h1 - 0.16, d, b + 0.09, h1, d + 0.2);
  if (kind === 'corinth') for (let i = 0; i < 3; i++) { const x = a + (w * (i + 0.5)) / 3; k.slab([[x - 0.06, h1 - 0.18], [x, h1 - 0.4], [x + 0.06, h1 - 0.18]], d + 0.15, d + 0.2); }
}

export type Cornice = 'band' | 'step' | 'thin';
/** Horizontal moulding whose top sits at h. */
export function cornice(k: Pen, s0: number, s1: number, h: number, kind: Cornice, col: Hex, d = 0) {
  k.use(plaster(col, 0.3));
  const P = (pts: Vec2[]) => k.mould(s0, s1, pts.map(([x, y]) => [d + x, h + y] as Vec2));
  if (kind === 'thin') P([[0, -0.14], [0.08, -0.1], [0.08, 0], [0, 0]]);
  else if (kind === 'band') P([[0, -0.25], [0.06, -0.25], [0.06, -0.1], [0.12, -0.08], [0.12, 0], [0, 0]]);
  else if (kind === 'step') P([[0, -0.4], [0.06, -0.4], [0.06, -0.28], [0.12, -0.26], [0.12, -0.14], [0.2, -0.1], [0.2, 0], [0, 0.02]]);
}

/** Recessed-looking panel with clipped corners. */
export function octPanel(k: Pen, s0: number, h0: number, s1: number, h1: number, c: number, fill: Hex, edge: Hex, d = 0) {
  const o = (e: number): Vec2[] => [[s0 + c, h0 + e], [s1 - c, h0 + e], [s1 - e, h0 + c], [s1 - e, h1 - c], [s1 - c, h1 - e], [s0 + c, h1 - e], [s0 + e, h1 - c], [s0 + e, h0 + c]];
  k.use(plaster(fill, 0.2)); k.shape(o(0), d + 0.01);
  const A = o(0), B = o(0.06), cs = (s0 + s1) / 2, ch = (h0 + h1) / 2;
  k.use(plaster(edge, 0.15));
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8, out: [number, number, number] = [(A[i][0] + A[j][0]) / 2 - cs, (A[i][1] + A[j][1]) / 2 - ch, 0];
    k.q([A[i][0], A[i][1], d + 0.05], [A[j][0], A[j][1], d + 0.05], [B[j][0], B[j][1], d + 0.05], [B[i][0], B[i][1], d + 0.05], [0, 0, 1]);
    k.q([A[i][0], A[i][1], d], [A[j][0], A[j][1], d], [A[j][0], A[j][1], d + 0.05], [A[i][0], A[i][1], d + 0.05], out);
    k.q([B[i][0], B[i][1], d], [B[j][0], B[j][1], d], [B[j][0], B[j][1], d + 0.05], [B[i][0], B[i][1], d + 0.05], [-out[0], -out[1], 0]);
  }
}

/** Rainwater pipe from the gutter down the facade; `foot` carries it on over the capital to the ground. */
export function downpipe(k: Pen, s: number, top: number, eave: number, bottom: number, col: Hex, d = 0.24, foot?: number, shift = -0.1) {
  const c = paint(mute(col, 0.04), { wear: 0.2, rough: 0.6, detail: 0.4 }), r = 0.045;
  k.use(c);
  const path: [number, number, number][] = [[s, top, eave], [s, top - 0.3, eave], [s, top - 0.75, d]];
  if (foot !== undefined) {
    // swan neck out over the capital, then straight down the pier
    const x = s + shift, o = shift > -0.2 ? 0.14 : 0.08, e = shift > -0.2 ? 0.06 : -0.02;
    path.push([s, bottom + 0.75, d], [x, bottom + 0.62, d + e], [x, bottom - 0.2, d + e], [x, bottom - 0.36, o], [x, foot, o]);
    for (const y of [0.9, 2.3]) { k.cyl(x, o, r + 0.012, y, y + 0.05, 8, r + 0.012, false); k.box(x - 0.1, y + 0.01, o - 0.08, x + 0.1, y + 0.04, o - 0.04, 49); }
  } else path.push([s, bottom, d]);
  k.pipe(path, r, 6, 0.12);
  k.use(paint(shadeHex(col, 0.85), { rough: 0.6 }));
  for (let y = bottom + 1.4; y < top - 1; y += 1.9) { k.cyl(s, d, r + 0.012, y, y + 0.05, 8, r + 0.012, false); k.box(s - 0.03, y + 0.01, 0.1, s + 0.03, y + 0.04, d, 60); }
}

export const louvreTex = (c: Hex) => S('louvre', c, { wear: 0.2 });

/** Raised rectangular plaster panel. */
export function plaque(k: Pen, s0: number, h0: number, s1: number, h1: number, col: Hex, d = 0) {
  k.use(plaster(col, 0.25)); k.panel(s0, h0, s1, h1, d, d + 0.035, 0.025);
}

/** Wide panel with concave corners under the windows of nos. 15–21. */
export function notchPanel(k: Pen, s0: number, h0: number, s1: number, h1: number, fill: Hex, edge: Hex, frame: Hex) {
  const md = mod(k.m, 'notch', (q) => {
    const o = (e: number, r: number): Vec2[] => {
      const W = 0.6 - e, H = 0.24 - e, pts: Vec2[] = [];
      [[1, -1, 1], [1, 1, 2], [-1, 1, 3], [-1, -1, 0]].forEach(([x, y, n]) => pts.push(...arc(x * W, y * H, r, n * 1.5708 + 1.5708, n * 1.5708, 3)));
      return pts;
    };
    q.use(paint('#ff00ff')); q.slab(o(0, 0.07), 0, 0.04);
    q.use(paint('#00ff00')); q.shape(o(0.07, 0.06), 0.046);
  });
  k.use(plaster(frame, 0.2)); k.rect(s0, h0, s1, h1, 0.008);
  k.place(md, (s0 + s1) / 2, (h0 + h1) / 2, 0, { scale: [(s1 - s0 - 0.1) / 1.2, (h1 - h0 - 0.1) / 0.48, 1], surf: (s) => plaster(s.tint === '#ff00ff' ? edge : fill, 0.2) });
}

/** Plain moulded cartouche in a sunk rectangle under the windows of nos. 23–29. */
export function cloud(k: Pen, cs: number, ch: number, w: number, h: number, fill: Hex, edge: Hex, d = 0) {
  k.use(art('cartouche', { tint: mixHex(fill, '#ffffff', 0.4), rough: 0.85 })); k.rect(cs - w / 2, ch - h / 2, cs + w / 2, ch + h / 2, d + 0.006);
  k.use(plaster(edge, 0.2)); k.border(cs - w / 2, ch - h / 2, cs + w / 2, ch + h / 2, 0.05, d, d + 0.03);
}

/** Thin raised strips that divide a storey into framed bays. */
export function grid(k: Pen, xs: number[], h0: number, h1: number, col: Hex, ys: number[] = [], d = 0, t = 0.04) {
  k.use(plaster(col, 0.25));
  for (const x of xs) k.box(x - t, h0, d, x + t, h1, d + 0.04, FRONT | LEFT | RIGHT);
  for (const y of [h0, h1, ...ys]) k.box(xs[0], y - t, d, xs[xs.length - 1], y + t, d + 0.045, FRONT | TOP | BOT);
}

/** Carved timber transom vent. */
export function fret(k: Pen, s0: number, h0: number, s1: number, h1: number, col: Hex, d = 0) {
  k.use(art('vent')); k.rect(s0, h0, s1, h1, d + 0.01);
  k.use(joinery(col)); k.border(s0, h0, s1, h1, 0.06, d, d + 0.05);
}

/** Eave bracket that carries the overhang above a pilaster. */
export function bracket(k: Pen, s: number, h: number, len: number, col: Hex, drop = 0.3) {
  k.use(plaster(col, 0.3));
  k.mould(s - 0.16, s + 0.16, [[0, h - 0.5], [0.2, h - 0.5], [0.3, h - 0.36], [len * 0.7, h - 0.3 - drop * 0.6], [len, h - 0.16 - drop], [len, h - drop], [0, h]]);
}
