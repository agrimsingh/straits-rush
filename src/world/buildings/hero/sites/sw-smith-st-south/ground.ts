// Five-foot way, shopfronts and furnished interiors.
import type { HeroRoom } from '../../api';
import { ALL, arc, BOT, FRONT, GAIN, glow, hash, inside, joinery, lamp, LEFT, lime, M, mixHex, paint, plaster, RIGHT, S, shadeHex, TOP, TUNE, washed } from './kit';
import type { Hex, HeroSurface, Pen, Vec2 } from './kit';
import { cctv, fan, meter, plate, shutters } from './props';
import { interior, lookTile } from './rooms';

export const WALK = 0.12;
/** 'scallop' and 'clad' are the curved terracotta piers of the 2025 refurbishment. */
export type Pier = 'square' | 'classic' | 'scallop' | 'clad';
export type Front = 'open' | 'glass' | 'half' | 'fold' | 'arch' | 'door' | 'closed';
export type Fit = 'dining' | 'cafe' | 'durian' | 'gelato' | 'toys' | 'gift' | 'bistro' | 'kopi' | 'tea' | 'opera' | 'hall';

/** Colours shared along nos. 11–29. */
export const PINK = '#e8b4ae', BEAM = '#f6efe2', CLAD = '#c4542e', PANEL = '#f6f0e4';
export const isNew = (p: Pier) => p === 'scallop' || p === 'clad';

export interface Shop {
  front: Front; fit?: Fit; pier: Pier; pierCol: Hex; way: number;
  floor: HeroSurface; ceil: Hex; frame: Hex;
  wall: Hex;
  light: Hex; power: number; live?: boolean;
  /** Colour of the folded doors in an arched front. */
  door?: Hex;
  /** Strong fixture outside the entrance that spills onto the street. */
  spill?: boolean;
  /** Lettering on the left and right clad piers. */
  label?: [string?, string?];
  /** Use an interior-mapped room behind the glazing. */
  mapped?: HeroRoom;
  /** Stair door on the right of the shopfront: 'yellow' panelled, 'white' or an open stair. */
  stair?: 'yellow' | 'white' | 'open';
  /** Colour of the band over the entrance and the height of the solid kick below the glazing. */
  band?: Hex; kick?: number;
  /** Width of the solid reveal left of the entrance. */
  jamb?: number;
  /** Colour of the transom bars and of the kick panels. */
  bars?: Hex; kickCol?: Hex;
  /** Dark surround of the entrance and its transom. */
  surround?: Hex;
  /** Solid wall in place of the transom grille. */
  plain?: boolean;
  /** The beam face is a painted sign tile. */
  halo?: boolean;
  /** Height of the entrance head above the walkway. */
  head?: number;
  /** Colour of the linear light under the beam, when it differs from the shop light. */
  strip?: Hex;
  /** Width of the arched side passage left of the entrance. */
  passage?: number;
}

/** Opening of a refurbished shopfront: [left, right, head height, depth]. */
export function opening(W: number, sh: Shop): [number, number, number, number] {
  return [sh.passage ? sh.passage + 0.75 : sh.jamb ?? 0.4, W - (sh.stair ? 1.15 : 0.3), WALK + (sh.head ?? 2.8), -sh.way];
}

function pier(k: Pen, s: number, top: number, kind: Pier, col: Hex, dir: 1 | -1) {
  const c = { ...lime(col, 0.4, 0.7), age: 0.5 }, dk = plaster(shadeHex(col, 0.8), 0.7), w = 0.42;
  const a = dir > 0 ? s : s - w, b = a + w;
  k.use(c);
  k.box(a, WALK, -0.45, b, top, -0.04, 14); k.bevel(a, WALK, b, top, -0.04, 0, 0.04);
  k.use(dk); k.box(a - 0.03, WALK, -0.48, b + 0.03, WALK + 0.35, 0.01, 30); k.bevel(a - 0.03, WALK, b + 0.03, WALK + 0.35, 0.01, 0.04, 0.03); k.flat(a, b, 0.01, 0.04, WALK + 0.35);
  k.use(c);
  if (kind === 'classic') { k.box(a - 0.04, top - 0.4, -0.49, b + 0.04, top - 0.2, 0.04); k.box(a - 0.09, top - 0.2, -0.54, b + 0.09, top, 0.09); k.use(plaster(shadeHex(col, 0.93), 0.6)); k.rect(a + 0.1, 0.9, b - 0.1, top - 0.6, 0.005); k.use(c); k.border(a + 0.1, 0.9, b - 0.1, top - 0.6, 0.04, 0, 0.025); }
  else k.box(a - 0.03, top - 0.18, -0.48, b + 0.03, top, 0.03);
}

const LABEL: Record<string, string> = { '文東記': 'l_btk', '三丽鸥': 'l_sanrio', '新加坡': 'l_sg' };

/** Half of a party-line pier in pink render, wrapped on its inner corner by curved terracotta cladding. */
function cladPier(k: Pen, s: number, gf: number, kind: Pier, dir: 1 | -1, label: string | undefined, seed: number, col: Hex, g: number) {
  const w = 0.32, a = dir > 0 ? s : s - w, b = a + w, D = 0.8, hi = gf - 0.74;
  const v = hash(seed, dir + 5), tone = mixHex(PINK, '#c8b0a8', Math.round(v * 3) * 0.06);
  const pink = { ...plaster(tone, 0.12), weather: 0.4, detail: 0.6, age: 0.35 + Math.round(v * 3) * 0.08 };
  // the face stops short of the capital and cladding so its corners stay in open air for the light bake
  k.use(pink); k.box(a, WALK, -D, b, gf, 0.06, (dir > 0 ? RIGHT : LEFT) | 2);
  for (const [y0, y1] of [[WALK, 1.2], [1.2, 2.4], [2.4, gf - 0.12]]) k.rect(a, y0, b, y1, 0.06);
  // stepped capital with softened edges that carries the pilaster above
  const cap = (e: number, y0: number, y1: number, d: number) => {
    const l = dir > 0 ? a : a - e, r = dir > 0 ? b + e : b;
    k.mould(l, r, [[-0.1, y0], [d - 0.03, y0], [d, y0 + 0.03], [d, y1 - 0.02], [d - 0.02, y1], [-0.1, y1]]);
  };
  k.use(pink); cap(0.04, gf - 0.12, gf, 0.12); cap(0.1, gf, gf + 0.14, 0.2);
  // cladding: a quarter ellipse around the inner corner of the pier
  const c: Vec2 = [dir > 0 ? b : a, -0.7], rx = 0.44, rz = 0.8;
  const at = (t: number, o = 0): Vec2 => { const g = t * 1.5708; return [c[0] + dir * Math.sin(g) * (rx + o), c[1] + Math.cos(g) * (rz + o)]; };
  const curve = (t0: number, t1: number, o: number, n = 10) => Array.from({ length: n + 1 }, (_, i) => at(dir > 0 ? t0 + ((t1 - t0) * i) / n : t1 - ((t1 - t0) * i) / n, o));
  const cl = paint(shadeHex(CLAD, 0.9 + hash(seed, dir + 2) * 0.1), { wear: 0.25, rough: 0.55, detail: 0.3, age: 0.3 });
  const P = (v: Vec2, y: number): [number, number, number] => [v[0], y, v[1]];
  const inner = curve(0, 1, 0);
  const ring = (y0: number, y1: number, o: number) => {
    const q = curve(0, 1, o); k.band(q, () => y0, () => y1);
    for (let i = 0; i < 10; i++) {
      k.q(P(q[i], y1), P(q[i + 1], y1), P(inner[i + 1], y1 + o * 0.8), P(inner[i], y1 + o * 0.8), [0, 1, 0]);
      if (y0 > 1) k.q(P(q[i], y0), P(q[i + 1], y0), P(inner[i + 1], y0), P(inner[i], y0), [0, -1, 0]);
    }
    k.q([c[0], y0, 0.06], P(q[dir > 0 ? 0 : 10], y0), P(q[dir > 0 ? 0 : 10], y1), [c[0], y1, 0.06], [-dir, 0, 0]);
  };
  k.use({ ...cl, tint: shadeHex(cl.tint!, 0.86), wear: 0.9, weather: 1.5 }); ring(WALK, WALK + 0.2, 0.03);
  // each wrap has its own tone and its own scuffing near the base
  const pick = Math.floor(hash(seed, dir + 9) * 6);
  const text = label && LABEL[label];
  k.use(glow(text || (kind === 'scallop' ? `arch${pick % 2}` : `wrap${pick % 3}`), g, col, { indoor: 0, wear: 0.1, age: 0.15 }));
  for (let i = 0; i < 10; i++) {
    const p = inner[i], q = inner[i + 1], u0 = i / 10, u1 = (i + 1) / 10, flipU = !text && dir < 0;
    k.wallq(p[0], p[1], q[0], q[1], WALK + 0.26, hi - 0.21, flipU ? [1 - u0, 0, 1 - u1, 1] : [u0, 0, u1, 1]);
  }
  k.use(cl);
  k.side(c[0], WALK, hi, 0.06, 0.1, dir > 0 ? -1 : 1);
  ring(WALK + 0.2, WALK + 0.26, 0.015); ring(hi - 0.13, hi, 0.045); ring(hi - 0.21, hi - 0.13, 0.022);
  const top = curve(0, 1, 0.045, 8).map((v) => P(v, hi));
  k.poly([[c[0], hi, c[1]], ...top], [0, 1, 0]);
  const e = at(1, 0.045);
  k.back(Math.min(c[0], e[0]), WALK, Math.max(c[0], e[0]), hi, c[1]);
}

/** Glazed screen with mullions. */
function glazing(k: Pen, s0: number, s1: number, h0: number, h1: number, d: number, fr: HeroSurface, kick = 0, tr = 2.4, t = 0.035, kc?: HeroSurface) {
  k.use(M.glass); k.rect(s0, h0 + kick, s1, h1, d);
  k.use(fr);
  if (kick) { k.box(s0, h0, d - 0.05, s1, h0 + kick, d + 0.03, 30); if (kc) k.use(kc).panel(s0 + 0.07, h0 + 0.07, s1 - 0.07, h0 + kick - 0.07, d + 0.03, d + 0.045); else k.panel(s0, h0, s1, h0 + kick, d + 0.03, d + 0.05); k.use(fr); }
  const n = Math.max(1, Math.round((s1 - s0) / 1.6));
  for (let i = 0; i <= n; i++) { const x = s0 + ((s1 - s0) * i) / n; k.box(x - t, h0 + kick, d - 0.04, x + t, h1, d + 0.04, 15); }
  if (tr) k.box(s0, h0 + tr, d - 0.04, s1, h0 + tr + 0.08, d + 0.04, FRONT | TOP | BOT | 2);
  k.box(s0, h1 - 0.08, d - 0.04, s1, h1, d + 0.04, FRONT | BOT | 2);
  k.box(s0, h0 + kick, d - 0.04, s1, h0 + kick + 0.08, d + 0.04, FRONT | TOP | 2);
}

/** Barred transom over an entrance. */
function grille(k: Pen, s0: number, s1: number, h0: number, h1: number, d: number, col: Hex, back = '#6a6660', lit?: Hex) {
  k.use(lit ? paint('#a89c88', { indoor: 0.45, detail: 0.3, glow: 0.2, glowColor: lit }) : paint(back, { indoor: 0.45, detail: 0.3 })); k.rect(s0, h0, s1, h1, d - 0.08);
  k.use(paint(col, { rough: 0.6, indoor: 0.3, detail: 0.3 }));
  const n = Math.round((s1 - s0) / 0.18);
  for (let i = 1; i < n; i++) { const x = s0 + ((s1 - s0) * i) / n; k.box(x - 0.02, h0, d - 0.06, x + 0.02, h1, d - 0.02, 13); }
}

function stairDoor(k: Pen, kind: NonNullable<Shop['stair']>, a: number, b: number, y: number, d: number, wall: HeroSurface) {
  const h = y + 2.45, fr = kind === 'white' ? paint('#f4f0e8', { detail: 0.3, indoor: 0.3 }) : joinery('#3a2c26');
  k.use(wall); k.reveal(a, y, b, h, d - 0.15, d);
  if (kind === 'open') {
    k.use(inside('plaster', '#c8c0b4', { indoor: 0.3, glow: 0.3, glowColor: '#ffe0b8' })); k.reveal(a, y, b, h + 1, d - 4, d - 0.15); k.rect(a, y, b, h + 1, d - 4);
    k.use(inside('tile', '#7a6458', { indoor: 0.3, glow: 0.3, glowColor: '#ffe0b8' }));
    for (let i = 0; i < 10; i++) k.box(a, y, d - 4, b, y + 0.18 * (i + 1), d - 0.8 - i * 0.28, FRONT | TOP);
    k.flat(a, b, d - 0.8, d, y);
    k.use(joinery('#3a2c26')); k.border(a, y, b, h, 0.08, d, d + 0.04, false);
    return;
  }
  k.use(fr); k.rect(a, y, b, h, d - 0.15); k.border(a, y, b, h, 0.07, d, d + 0.04, false);
  k.use(kind === 'white' ? paint('#e6e2da', { detail: 0.3, indoor: 0.3 }) : joinery('#e0b840'));
  const m = (a + b) / 2;
  for (const [l, r] of [[a + 0.1, m - 0.06], [m + 0.06, b - 0.1]]) for (const [p, q] of [[0.2, 0.85], [1.0, 1.65], [1.8, 2.3]]) k.panel(l, y + p, r, y + q, d - 0.15, d - 0.125);
  k.use(M.brass); k.box(m + 0.02, y + 1.0, d - 0.15, m + 0.06, y + 1.15, d - 0.08);
}

/** Light thrown out of the arcade onto the street, kept below the upper floors. */
function streetSpill(k: Pen, sh: Shop, s: number) {
  if (sh.live || sh.spill) k.light(s, 2.6, 0.5, mixHex(sh.light, '#ffa860', 0.4), 0.9 * sh.power * TUNE.spill, 11, { spill: true, live: sh.live, dir: [0, -1, 1.3], cone: 1.0 });
}

/** Linear light fixed under the beam, seen from the street as a bright line along each front. */
function strip(k: Pen, s0: number, s1: number, h: number, d: number, col: Hex, g = 1.2) {
  k.use(paint('#d8d6d0', { glow: 0.15, glowColor: col })); k.box(s0 - 0.03, h - 0.03, d - 0.06, s1 + 0.03, h, d + 0.06, 45);
  k.use(lamp(col, g, { indoor: 0.3 })); k.box(s0, h - 0.08, d - 0.04, s1, h - 0.03, d + 0.04, 47);
}

function newFront(k: Pen, sh: Shop, gf: number, seed: number, last: boolean) {
  const W = k.w, way = -sh.way, soff = gf - 0.6, y = WALK, top = gf - 0.25;
  const col = sh.strip ?? sh.light, soft = mixHex(col, sh.light, 0.5), P = sh.power, G = (v: number) => Math.round(v * P * GAIN * 100) / 100;
  const wall = { ...plaster(shadeHex(sh.pierCol, 0.92), 0.2), glow: G(0.08), glowColor: soft }, fr = joinery(sh.frame, { detail: 0.3, glow: G(0.12), glowColor: soft }), kc = sh.kickCol ? joinery(sh.kickCol, { detail: 0.25, glow: G(0.12), glowColor: soft }) : undefined;
  // terracotta tiles laid on the diagonal between grey granite bands, washed by light from the shop mouth
  k.use(glow('walk', G(0.55 * TUNE.way), mixHex(soft, '#ffb070', 0.25), { indoor: 0 }));
  k.uvq([0, y, 0.02], [W, y, 0.02], [W, y, way], [0, y, way]);
  k.use(S('granite', '#a4a29e', { wear: 0.3, rough: 0.8, glow: G(0.04), glowColor: soft }));
    k.rect(0, -0.4, W, y - 0.03, 0.05); k.q([0, y - 0.03, 0.05], [W, y - 0.03, 0.05], [W, y, 0.02], [0, y, 0.02], [0, 1, 1]);
  if (last) k.side(W, -0.4, y, way, 0.05, 1);
  // cream beam with a moulded lip
  k.use({ ...plaster(BEAM, 0.1), glow: G(0.2), glowColor: soft }); k.box(0, soff, -0.4, W, gf, 0, BOT | 2);
  k.wash = { g: 0.04, c: soft, at: [soff - 0.2, 0.8] };
  k.use({ ...plaster(BEAM, 0.1), weather: 0.4 });
  k.rect(0.32, gf - 0.12, W - 0.32, gf, 0);
  k.mould(0, W, [[0, gf - 0.12], [0.04, gf - 0.1], [0.04, gf - 0.04], [0.1, gf], [0.1, gf + 0.08], [0, gf + 0.1]], false);
  // conduit clipped along the foot of the facade
  k.use(paint('#e4e0d8', { rough: 0.6 })); k.tube([0, gf + 0.13, 0.05], [W, gf + 0.13, 0.05], 0.018, 4);
  for (const x of [1.2, 2.6, 4.0]) k.box(x - 0.02, gf + 0.1, 0, x + 0.02, gf + 0.16, 0.075, 17);
  // a second cable run and its junction box
  k.use(paint('#cfcac0', { rough: 0.6 })); k.tube([0, gf + 0.2, 0.04], [W, gf + 0.2, 0.04], 0.014, 4);
  k.use(paint('#b8b4ac', { wear: 0.3 })); { const x = 0.8 + hash(seed, 4) * 3; k.box(x, gf + 0.1, 0, x + 0.16, gf + 0.26, 0.09, 61); }
  if (seed % 4 === 1) { k.box(W - 1.0, top - 0.12, -0.62, W - 0.96, top, -0.58, 15); cctv(k.sub(0, -0.62, 1, -0.62), W - 0.98, top - 0.15); }
  if (!sh.halo) { k.use(glow('beam', 0.45, soft, { indoor: 0 })); k.rect(0.32, soff, W - 0.32, gf - 0.12, 0); }
  k.wash = { g: 0.1, c: soft };
  strip(k, 0.75, W - 0.75, soff, -0.2, col, 0.8 * P);
  k.use(glow('soffit', G(0.5 * TUNE.way), soft, { indoor: 0.1 }));
  k.uvq([0, top, way], [W, top, way], [W, top, -0.4], [0, top, -0.4]);
  // cross joists under the slab
  k.use({ ...plaster(sh.ceil, 0.25), glow: G(0.15), glowColor: soft });
  for (let x = 1.25; x < W - 0.8; x += 1.3) k.box(x - 0.07, top - 0.14, way, x + 0.07, top, -0.4, 44);
  k.box(0, soff, way, 0.2, top, -0.4, RIGHT | BOT); k.box(W - 0.2, soff, way, W, top, -0.4, LEFT | BOT);
  if (last) k.box(W - 0.3, y, way, W, top, -0.8, LEFT | 2);
  k.wash = { g: 0.04, c: soft };
  cladPier(k, 0, gf, sh.pier, 1, sh.label?.[0], seed, soft, G(0.24)); cladPier(k, W, gf, sh.pier, -1, sh.label?.[1], seed, soft, G(0.24));
  k.wash = { g: 0.1, c: soft };

  const [s0, s1, head] = opening(W, sh), mid = (s0 + s1) / 2, g0 = head + 0.3, g1 = top - 0.08, dh = y + 2.45;
  // light leaves the shop mouth and falls off across the walkway
  k.light(mid, y + 2.3, way + 0.5, sh.light, 0.6 * P * TUNE.way, 6, { dir: [0, -0.5, 1], cone: 1.1 });
  streetSpill(k, sh, mid);
  const a = W - 1.0, b = W - 0.25, tr = !sh.plain && g1 - g0 > 0.2;
  const cuts = tr ? [[s0, y, s1, head], [s0, g0, s1, g1]] : [[s0, y, s1, head]];
  if (sh.stair) cuts.push([a, y, b, dh], [a, dh + 0.36, b, g1]);
  const pa = 0.4, pb = pa + (sh.passage ?? 0), pr = (pb - pa) / 2, ps = y + 2.5 - pr;
  if (sh.passage) cuts.push([pa, y, pb, ps + pr]);
  k.use(washed('w_front', shadeHex(sh.pierCol, 0.9), 0.22 * P * TUNE.way, soft)); k.wall(0, y, W, top, cuts, way, [0, y, W, top]);
  k.use(wall);
  if (sh.passage) {
    // round-headed passage into the side of the house
    const A = arc(pa + pr, ps, pr, 0, Math.PI, 10), deep = { ...plaster('#c8b8a4', 0.2), glow: G(0.14), glowColor: soft };
    for (let i = 0; i < 10; i++) {
      const [p, q] = [A[i], A[i + 1]];
      k.use(wall); k.q([p[0], p[1], way], [q[0], q[1], way], [q[0], ps + pr, way], [p[0], ps + pr, way], [0, 0, 1]);
      k.use(deep); k.q([p[0], p[1], way - 3], [q[0], q[1], way - 3], [q[0], q[1], way], [p[0], p[1], way], [0, -1, 0]);
    }
    k.use(deep); k.side(pa, y, ps, way - 3, way, 1); k.side(pb, y, ps, way - 3, way, -1);
    k.use(glow(lookTile(sh.fit!), 0.6 * P, soft)); k.crop(pa, y, pb, ps + pr, way - 3, [0.4, 0.1, 0.65, 0.95]);
    k.use(glow('f_terra', 0.5, soft)); k.flat(pa, pb, way - 3, way, y);
  }
  k.use(wall);
  if (tr) k.reveal(s0, g0, s1, g1, way - 0.08, way);
  if (sh.stair) { k.reveal(a, dh + 0.36, b, g1, way - 0.08, way); grille(k, a, b, dh + 0.36, g1, way, sh.stair === 'white' ? '#e4e0d8' : '#4a3c34', sh.stair === 'white' ? '#a8a49c' : '#2e2a28'); stairDoor(k, sh.stair, a, b, y, way, wall); }
  if (tr) grille(k, s0, s1, g0, g1, way, sh.bars ?? '#e8e4dc', sh.bars === '#f0ece4' ? '#d8d4cc' : sh.bars ? '#3a3632' : '#b4b0a8', sh.light);
  if (sh.surround) {
    k.use(joinery(sh.surround, { detail: 0.25, glow: G(0.15), glowColor: soft })); k.border(s0, y, s1, g1, 0.1, way, way + 0.08, false); k.rect(s0, head, s1, tr ? g0 : g1, way + 0.01);
    if (sh.stair) { k.border(a, dh, b, g1, 0.1, way, way + 0.05, false); k.rect(a - 0.1, dh + 0.07, b + 0.1, dh + 0.36, way + 0.01); }
  }
  if (sh.band) { k.use(paint(sh.band, { rough: 0.6, detail: 0.3 })); k.box(s0, head, way, s1, g0, way + 0.04, 49); }
  // a deep lined reveal sets the shopfront back from the walkway
  const R = sh.front === 'open' ? 0.1 : 0.2, d = way - R + 0.04;
  k.use({ ...fr, tint: shadeHex(sh.frame, 0.8), glow: G(0.18) }); k.reveal(s0, y, s1, head, way - R, way); k.use(fr);
  k.box(s0 - 0.08, y, way, s0, head + 0.08, way + 0.06, 13); k.box(s1, y, way, s1 + 0.08, head + 0.08, way + 0.06, 13); k.box(s0 - 0.08, head, way, s1 + 0.08, head + 0.08, way + 0.06, 49);
  k.use(S('granite', '#9a9894', { rough: 0.6, glow: G(0.15), glowColor: soft })); k.box(s0, y, way - R, s1, y + 0.03, way + 0.12, 17);
  if (sh.front === 'glass') {
    glazing(k, s0, s1, y, head, d, fr, sh.kick ?? 0, 0, 0.04, kc);
    k.use(M.steel); for (const x of [mid - 0.12, mid + 0.12]) k.box(x - 0.015, y + 0.9, d + 0.04, x + 0.015, y + 1.5, d + 0.09, ALL);
  } else if (sh.front === 'door' || sh.front === 'half') {
    // fixed glazing beside an open doorway
    const [o0, o1] = sh.front === 'door' ? [mid - 0.55, mid + 0.55] : [s1 - 1.5, s1];
    glazing(k, s0, o0, y, head, d, fr, sh.kick ?? 0.1, 0, 0.035, kc);
    if (o1 < s1) glazing(k, o1, s1, y, head, d, fr, sh.kick ?? 0.1, 0, 0.035, kc);
    k.use(fr); k.box(o0, head - 0.08, d - 0.05, o1, head, d + 0.05, ALL); k.box(o1 - 0.05, y, d - 0.05, o1 + 0.05, head, d + 0.05, 15);
  } else {
    // roller shutter box over the open front
    k.use(fr); k.box(s0, head - 0.1, d - 0.2, s1, head, d + 0.05, 37);
  }
  k.wash = undefined;
  interior(k, sh, s0, s1, way - R, y, head, seed);
}

export function shopfront(k: Pen, sh: Shop, gf: number, seed: number, ends: [boolean, boolean]) {
  if (isNew(sh.pier)) { newFront(k, sh, gf, seed, ends[1]); return; }
  const W = k.w, way = -sh.way, soff = gf - 0.55, y = WALK;
  const pierC = { ...lime(sh.pierCol, 0.3, 0.6), age: 0.5 }, fr = joinery(sh.frame, { detail: 0.5 }), col = sh.light, P = sh.power;
  k.wash = { g: 0.05, c: col };
  k.use(glow('walk2', 0.45 * P * TUNE.way, col, { indoor: 0 })); k.uvq([0, y, 0.02], [W, y, 0.02], [W, y, way], [0, y, way]);
  k.use(S('granite', '#8c8880', { wear: 0.6, rough: 0.8 })); k.rect(0, -0.4, W, y - 0.03, 0.05); k.q([0, y - 0.03, 0.05], [W, y - 0.03, 0.05], [W, y, 0.02], [0, y, 0.02], [0, 1, 1]);
  if (ends[0]) k.side(0, -0.4, y, way, 0.05, -1);
  k.use(pierC); k.box(0, soff, -0.4, W, gf, 0, FRONT | BOT | 2);
  k.use(glow('soffit', 0.45 * P * GAIN * TUNE.way, col, { indoor: 0.1 })); k.uvq([0, soff + 0.25, way], [W, soff + 0.25, way], [W, soff + 0.25, -0.4], [0, soff + 0.25, -0.4]);
  k.use(pierC);
  if (ends[0]) k.box(0, y, way, 0.3, soff + 0.25, -0.45, RIGHT | 2);
  else k.box(0, soff - 0.05, way, 0.2, soff + 0.25, -0.4, RIGHT | BOT);
  k.box(W - 0.2, soff - 0.05, way, W, soff + 0.25, -0.4, LEFT | BOT);
  pier(k, 0, soff, sh.pier, sh.pierCol, 1); pier(k, W, soff, sh.pier, sh.pierCol, -1);
  k.use(paint('#b4b0a6', { wear: 0.4 })); k.box(0, soff - 0.07, -0.3, W, soff, -0.24, 35);
  if (seed === 7) cctv(k.sub(0.42, -0.25, 0.42, -1.25), 0, soff - 0.3);
  if (seed === 9) fan(k, W / 2, soff + 0.25, way / 2 - 0.2, seed);
  for (const x of [W * 0.3, W * 0.7]) { k.use(lamp(sh.light, 1.6)); k.lathe(x, soff + 0.2, way / 2 - 0.1, [[0, 0], [0.13, 0.005], [0.13, 0.05]], 10); }
  k.light(W / 2, soff - 0.2, way / 2 - 0.3, sh.light, 1.2 * sh.power * TUNE.way, 6, { dir: [0, -1, 0.2], cone: 1.2 });
  k.use({ ...plaster(sh.ceil, 0.3), glow: Math.round(0.12 * GAIN * 100) / 100, glowColor: col });
  for (let x = 0.9; x < W - 0.5; x += 0.9) k.box(x - 0.06, soff + 0.1, way, x + 0.06, soff + 0.25, -0.4, 44);
  k.wash = { g: 0.06, c: col };
  streetSpill(k, sh, W / 2);

  const s0 = 0.3, s1 = W - 0.3, top = soff + 0.25, mid = W / 2;
  k.use(pierC); k.rect(0, y, 0.3, top, way); k.rect(W - 0.3, y, W, top, way);
  if (sh.front === 'closed') {
    // weathered render of the association's house: one timber door under a lit fanlight and a notice case
    const o = [s1 - (TUNE.bold ? 2.9 : 2.3), y, s1 - 0.3, y + 2.9], dh = y + 2.4;
    k.use(washed('w_aged', sh.pierCol, 0.5 * P * TUNE.way, col, { age: 0.5 })); k.wall(s0, y, s1, top, [o], way, [0, y, W, top]);
    k.use(pierC); k.reveal(o[0], o[1], o[2], o[3], way - 0.2, way);
    shutters(k, o[0], o[1], o[0] + 0.6, dh, way - 0.15, 'panel', '#6a3a2c', 0);
    k.use(fr); k.border(o[0], o[1], o[2], o[3], 0.09, way, way + 0.05, false); k.box(o[0], dh - 0.04, way - 0.2, o[2], dh + 0.04, way - 0.1, 49);
    k.box(o[0] + 0.6, y, way - 0.2, o[0] + 0.67, dh, way - 0.1, 13);
    for (const t of [0.33, 0.67]) { const x = o[0] + (o[2] - o[0]) * t; k.box(x - 0.02, dh, way - 0.18, x + 0.02, o[3], way - 0.12, 13); }
    k.use({ ...lime(shadeHex(sh.pierCol, 0.78), 0.6, 0.8), age: 0.8 }); k.box(s0, y, way, o[0] - 0.09, y + 0.55, way + 0.03, 17); k.box(o[2] + 0.09, y, way, s1, y + 0.55, way + 0.03, 17);
    k.use(pierC); k.box(s0, y + 3.05, way, s1, y + 3.15, way + 0.06, 49);
    plate(k, o[0] - 1.8, y + 1.1, o[0] - 0.3, y + 2.13, way, 'notice', '#3a2a20', 0.5, 0.08);
    k.use(lamp('#ffd8a8', 1.0)); k.box(o[0] - 1.6, y + 2.2, way + 0.05, o[0] - 0.5, y + 2.24, way + 0.14, 37);
    k.wash = undefined;
    interior(k, sh, o[0], o[2], way - 0.2, y, o[3], seed);
    k.wash = undefined;
    return;
  }
  if (sh.fit && sh.front !== 'arch') {
    // timber shopfront with its leaves folded back onto a furnished room
    const hd = y + 2.85;
    k.use(pierC); k.rect(s0, hd, s1, top, way); k.reveal(s0, y, s1, hd, way - 0.2, way);
    k.use({ ...fr, glow: 0.15, glowColor: col }); k.box(s0, hd, way, s1, hd + 0.45, way + 0.06, 49);
    for (const x of [s0, s0 + 0.5]) { k.box(x, y, way - 0.2, x + 0.5, hd, way - 0.12, 13); k.panel(x + 0.08, y + 0.2, x + 0.42, y + 1.1, way - 0.12, way - 0.1); k.panel(x + 0.08, y + 1.3, x + 0.42, hd - 0.2, way - 0.12, way - 0.1); }
    k.box(mid - 0.6, y, way - 0.2, mid - 0.52, hd, way - 0.12, 13);
    k.light(mid, y + 2.2, way + 0.4, sh.light, 0.7 * sh.power, 6, { dir: [0, -0.5, 1], cone: 1.1 });
    k.wash = undefined;
    interior(k, sh, s0 + 1.0, s1, way - 0.2, y, hd, seed);
    return;
  }
  if (sh.front === 'arch') {
    const sp = y + 2.4, R = (s1 - s0) / 2, ry = Math.min(0.8, top - sp - 0.1);
    k.use(pierC);
    const a = arc(mid, sp, R, 0, Math.PI, 10, ry);
    for (let i = 0; i < 10; i++) {
      k.q([a[i][0], a[i][1], way], [a[i + 1][0], a[i + 1][1], way], [a[i + 1][0], top, way], [a[i][0], top, way], [0, 0, 1]);
      k.q([a[i][0], a[i][1], way - 0.25], [a[i + 1][0], a[i + 1][1], way - 0.25], [a[i + 1][0], a[i + 1][1], way], [a[i][0], a[i][1], way], [0, -1, 0]);
    }
    k.use(fr);
    for (let i = 0; i < 10; i++) k.q([a[i][0], a[i][1], way + 0.03], [a[i + 1][0], a[i + 1][1], way + 0.03], [a[i + 1][0], a[i + 1][1] + 0.1, way + 0.03], [a[i][0], a[i][1] + 0.1, way + 0.03], [0, 0, 1]);
    k.box(s0 - 0.1, y, way, s0, sp, way + 0.03); k.box(s1, y, way, s1 + 0.1, sp, way + 0.03);
    // the doors stand open onto the lit opera stage of the tea house
    shutters(k, s0, y, s0 + 0.9, sp, way - 0.2, 'panel', sh.door ?? sh.frame, 0);
    k.use(fr); k.box(s0 + 0.85, y, way - 0.28, s0 + 0.95, sp + 0.3, way - 0.16, 15); k.box(s0, sp - 0.05, way - 0.28, s1, sp + 0.03, way - 0.16, 49);
    k.wash = undefined;
    k.use(pierC); k.reveal(s0, y, s1, sp, way - 0.25, way);
    interior(k, sh, s0 + 0.9, s1, way - 0.25, y, sp + ry, seed);
    k.light(mid + 0.8, y + 2.0, way + 0.4, sh.light, 0.8, 5, { dir: [0, -0.5, 1], cone: 1.1 });
    if (ends[0]) meter(k.sub(0.3, -0.5, 0.3, way), 0.9, 1.4, soff + 0.25);
  }
}
