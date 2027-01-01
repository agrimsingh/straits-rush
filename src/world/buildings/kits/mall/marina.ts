// Bespoke Marina Square (w303311927), composed from street photos of its Raffles Avenue and Raffles Boulevard faces.
import type { FacadeSpec } from '../../core/facade';
import { Rng, clamp, mixHex, obbCorners, obbPoint, pointInPoly, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameOf, subFrame } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Building, Edge, GroundPlan, Override, Params, Part, SrcBuilding, Vec3 } from '../../core/types';
import { groundFloor } from './ground';
import { Budget, GREENS, ceiling, coarse, deck, nameSign, rngFor } from './util';
import type { Look } from './util';

const ID = 'w303311927', BODY = 'w742205655', SCREEN = 'w742205649', CORE = 'w742205650', EAST = 'w743776031', NORTH = 'w743776030', ATRIUM = 'w743776028';
const GF = 5.2, LIP = F_FRONT | F_TOP | F_BOTTOM, SIDES = F_LEFT | F_RIGHT;
const BRONZE = ['#8e7860', '#a68c6c', '#7a6654', '#b29a7a', '#988066'];
const WHITE = '#d2d0c8', OCHRE = '#a8774e', DARK = '#4a4642';

/** The screened south block stands about 22 m in photos. */
export function marinaAdjust(part: Part, src: SrcBuilding, o: Override) {
  if (src.id !== ID || part.p.x.feature !== 'marina' || o.h || o.parts?.[part.id]?.h) return;
  if (part.id === SCREEN) part.top = 22.5;
  else if (part.id === EAST) part.top = 10.5;
  else if (part.id === ATRIUM) part.top = 24;
}

const facing = (e: Edge) => e.ctx.abut < 2 && e.len > 2;
export function marinaPlan(b: Building, part: Part): GroundPlan | null {
  if (b.id !== ID) return null;
  const south = (e: Edge) => e.bearing > 70 && e.bearing < 240;
  const shops = (e: Edge) => e.len >= 14 && (part.id === EAST || south(e) || (part.id === NORTH && e.bearing > 200));
  return {
    height: GF, recess: 4.5, unit: 16, pier: 0.5, depth: 10, openingTop: 3.3,
    edges: (e) => facing(e) && (shops(e) || (e.len < 14 && (part.id !== BODY || south(e)))),
    kind: (e) => (shops(e) ? 'shop' : null),
    unitKind: (_e, i, n) => (n >= 3 && i === Math.floor(n / 2) ? 'lobby' : 'shop'),
  };
}

interface M { pale: number; paleCol: string; roof: string; g: Sink; ctx: BuildCtx; gy: number; near: boolean; p: Params; r: Rng; screen: number; glass: number; lobby: number; white: number; soffit: number; atrium: number }

function setup(ctx: BuildCtx, p: Params): M {
  const ov = ctx.b.override ?? {}, gy = ctx.b.groundY;
  const wall = ov.wall ? shadeHex(ov.wall, 0.82) : '#6e6254', trim = ov.trim ? mixHex(ov.trim, '#c8b498', 0.6) : '#b0a088', glow = ov.glowMode && ov.glowMode !== 'wash' ? { glowMode: ov.glowMode, glow: p.glow } : ov.glow ? { glowMode: 'wash' as const, glow: p.glow } : { glowMode: 'none' as const };
  const c = { ...glow, wear: 0.15, continuous: true, blinds: 0 };
  const S = (o: Partial<FacadeSpec>) => ctx.spec(p, { ...c, ...o });
  const shop: Partial<FacadeSpec> = { mat: 'metal', bay: 4.5, floor: 3, win: [0.98, 0.96], sill: 0.02, recess: 0, split: [3, 1], frame: '#6c6e6c', wall: '#55504a', trim: '#55504a', interior: 'shop', lit: ov.lit ?? 1, warm: ov.warm ?? 0.7, emit: 0.9, zone: 6, panelVar: 0.3, reflect: 1.4, depth: 10, glass: p.glass };
  const po = Object.values(ov.parts ?? {}).find((q) => q.pattern === 'ribbon' && q.wall);
  return {
    paleCol: po?.wall ?? WHITE, roof: ov.roof ?? '#8a8780',
    pale: S({ pattern: 'ribbon', mat: 'concrete', floor: 4, bay: 4.5, win: [0.97, 0.55], sill: 0.25, recess: 0.2, split: [3, 1], wall: po?.wall ?? WHITE, trim: po?.trim ?? WHITE, frame: '#8a8c8c', interior: 'lobby', lit: ov.lit ?? 0.9, emit: 0.7 }),
    g: ctx.g, ctx, gy, near: ctx.lod === 0, p, r: new Rng(ctx.b.seed),
    screen: S({ pattern: 'bands', mat: 'metal', floor: 0.75, bay: 5, win: [0.99, 0.38], sill: 0.3, recess: 0, wall: shadeHex(wall, 1.15), trim: shadeHex(trim, 0.85), glass: '#8a8278', frame: wall, lit: 0, interior: 'dark', reflect: 0.8 }),
    glass: S({ ...shop, pattern: 'grid' }),
    lobby: S({ ...shop, pattern: 'grid', floor: 4.5, split: [3, 2], interior: 'lobby', emit: 0.7, warm: ov.warm ?? 0.8, glass: ov.glass ?? '#66767c' }),
    atrium: S({ ...shop, pattern: 'grid', floor: 2.4, bay: 3, win: [0.95, 0.93], split: [2, 1], frame: '#3c4244', wall: '#3c4244', trim: '#3c4244', interior: 'lobby', emit: 0.7, glass: ov.glass ?? '#5d6c70' }),
    white: S({ pattern: 'grid', mat: 'concrete', floor: 5.3, bay: 4.5, win: [0.92, 0.5], sill: 0.3, recess: 0.3, split: [3, 2], wall: WHITE, trim: WHITE, frame: '#b8b8b4', glass: '#5c6a70', interior: 'lobby', lit: ov.lit ?? 0.9, warm: 0.8, emit: 0.8, glowMode: 'wash', glow: '#c0b4a0', groundY: gy + GF }),
    soffit: S({ pattern: 'blank', glowMode: 'soffit', glow: '#c8a888' }),
  };
}

/** Staggered bronze slats over a dark backing. */
function slats(m: M, f: Frame, s0: number, s1: number, h0: number, h1: number, rich: boolean, d = 0) {
  const { g } = m;
  if (s1 - s0 < 0.2 || h1 - h0 < 0.1) return;
  if (!m.near || !rich) { g.facade(m.screen); g.rect(f, s0, h0, s1, h1, d, [0, 0]); return; }
  g.surf({ mat: 'metal', color: '#5a5046', glow: 0.05 }); g.rect(f, s0, h0, s1, h1, d, undefined, 0.8, 0.9);
  const r = rngFor(m.ctx.b.seed, Math.round(f.x), Math.round(h0)), rows = Math.max(1, Math.round((h1 - h0) / 0.62)), pitch = (h1 - h0) / rows;
  for (let j = 0; j < rows; j++) {
    const y = h0 + j * pitch + 0.08;
    for (let x = s0 - r.range(0, 8); x < s1;) {
      const len = r.range(7, 16), a = Math.max(s0, x), c = Math.min(s1, x + len); x += len;
      if (c - a < 0.5) continue;
      g.surf({ mat: 'metal', color: r.pick(BRONZE), rough: 0.1, glow: 0.08 + 0.1 * (1 - j / rows) });
      // slat tilted down and out
      g.quad(at(f, a, y, d + 0.35), at(f, c, y, d + 0.35), at(f, c, y + pitch * 0.72, d + 0.12), at(f, a, y + pitch * 0.72, d + 0.12));
    }
  }
}

function glazing(m: M, f: Frame, slot: number, s0: number, s1: number, h0: number, h1: number, d = 0) {
  if (s1 - s0 < 0.2 || h1 - h0 < 0.1) return;
  m.g.facadeRect(f, slot, 4.5, s0, h0, s1, h1, d);
}

function band(m: M, f: Frame, s0: number, s1: number, h0: number, h1: number, d: number, col: string, glow = 0.08, d0 = 0) {
  m.g.surf({ mat: 'metal', color: col, glow, rough: 0.3 });
  if (m.near) m.g.box(f, s0, h0, d0, s1, h1, d, LIP | SIDES); else m.g.rect(f, s0, h0, s1, h1, d);
}

function line(m: M, f: Frame, s0: number, s1: number, h: number, d: number, col = '#ffd8a8', k = 1.8) {
  m.g.light(col, k); m.g.rect(f, s0, h, s1, h + (m.near ? 0.12 : 0.3), d);
}

function shrubs(m: M, f: Frame, s0: number, s1: number, h: number, d0: number, d1: number) {
  const { g } = m; if (s1 - s0 < 2) return;
  g.surf('foliage', GREENS[1]);
  if (!m.near) { g.rect(f, s0, h, s1, h + 1, d1); return; }
  g.box(f, s0, h, d0, s1, h + 0.7, d1, F_FRONT | F_TOP | SIDES, 0.8);
  const n = Math.min(10, Math.floor((s1 - s0) / 7));
  for (let i = 0; i < n; i++) { const q = at(f, s0 + ((i + m.r.range(0.3, 0.7)) * (s1 - s0)) / n, h + 0.8, (d0 + d1) / 2); g.color(m.r.pick(GREENS)); const w = Math.min(1.4, (d1 - d0) * 0.7); g.blob(q[0], q[1], q[2], w, 0.6, w, 5, 0.2, i, true); }
}

/** Cantilevered canopy springing above the shop sign band. */
function awning(m: M, f: Frame, s0: number, s1: number, d: number, col: string, th = 0.9, rise = 0) {
  const { g } = m, y = GF;
  const A = at(f, s0, y + rise, d), B = at(f, s1, y + rise, d), C = at(f, s1, y + th + rise, d), D = at(f, s0, y + th + rise, d);
  g.surf({ mat: 'paint', color: col, glow: 0.18 });
  g.quad(A, B, C, D); g.quad(D, C, at(f, s1, y + th, 0), at(f, s0, y + th, 0));
  g.quad(at(f, s0, y, 0), A, D, at(f, s0, y + th, 0)); g.quad(B, at(f, s1, y, 0), at(f, s1, y + th, 0), C);
  g.baseSlot = m.soffit; g.surf({ mat: 'timber', color: shadeHex(mixHex(col, '#a08870', 0.6), 0.9), ao: 0.8 });
  g.quad(at(f, s0, y, 0), at(f, s1, y, 0), B, A); g.baseSlot = m.screen;
  g.light('#ffdcb0', 2);
  if (m.near) { const t = 0.6, yy = y + rise * t - 0.05; g.quad(at(f, s0 + 0.5, yy - rise * 0.03, d * 0.57), at(f, s1 - 0.5, yy - rise * 0.03, d * 0.57), at(f, s1 - 0.5, yy + rise * 0.03, d * 0.63), at(f, s0 + 0.5, yy + rise * 0.03, d * 0.63)); }
}

function board(m: M, f: Frame, x: number, y: number, w: number, h: number, d: number, text = 'MARINA SQUARE') {
  band(m, f, x - w / 2, x + w / 2, y - h / 2, y + h / 2, d, '#cfcfcb', 0.5);
  m.g.sign(f, x - w / 2, y - h / 2, x + w / 2, y + h / 2, d + 0.06, { text, bg: '#d6d4ce', fg: '#3a3a3c', face: 'sans', glow: 0.4, boardGlow: 1.3, pad: 0.08 });
}

/** Tall south block: louvre skirt, two glazing ribbons split by a champagne band, deep bronze screen above. */
function southBlock(m: M, e: Edge, lo: number, top: number, sign: boolean) {
  const f = frameOf(e, m.gy), L = e.len, g = m.g, skirt = 8.6, mid = 11.6, up = 13.3, cap = Math.min(16.4, top - 1);
  const seg = (a: number, b: number, fn: (a: number, b: number) => void) => { a = Math.max(a, lo); b = Math.min(b, top); if (b > a + 0.05) fn(a, b); };
  seg(GF, skirt, (a, b) => slats(m, f, 0, L, a, b, true, 0.5));
  seg(skirt, mid, (a, b) => { glazing(m, f, m.glass, 0, L, a, b); shrubs(m, f, 1, L - 1, skirt, 0.1, 1.2); });
  seg(mid, up, (a, b) => band(m, f, 0, L, a, b, 0.6, '#b4a184', 0.2));
  seg(up, cap, (a, b) => glazing(m, f, m.glass, 0, L, a, b));
  seg(cap, top, (a, b) => {
    band(m, f, -0.5, L + 0.5, a, Math.min(b, a + 0.9), 1.2, '#c0b098', 0.25);
    slats(m, f, -0.6, L + 0.6, a + 0.9, b, true, 0.5);
    band(m, f, -0.6, L + 0.6, b, b + 0.3, 0.9, '#6a6058', 0.1);
    if (m.near) { g.surf({ mat: 'metal', color: '#8a7c6a', glow: 0.1 }); g.box(f, -0.6, a + 0.9, 0, L + 0.6, b, 0.5, SIDES | F_TOP); }
  });
  if (lo <= GF) { g.surf('metal', '#6e6254'); if (m.near) ceiling(g, f, 0, 0, L, 0.6, GF); }
  if (m.near) {
    g.surf('metal', '#50565a');
    for (const [a, b] of [[skirt, mid], [up, cap]] as const) if (a >= lo) for (let x = 9; x < L - 4; x += 9) g.box(f, x - 0.12, a, 0, x + 0.12, b, 0.25, F_FRONT | SIDES);
  }
  if (sign && lo < cap + 1) board(m, f, Math.min(16, L / 2), top - 2.2, 20, 2.8, 1.1);
}

/** Low bronze wing along Raffles Avenue. */
function southWing(m: M, e: Edge, lo: number, top: number, west: boolean) {
  const f = frameOf(e, m.gy), L = e.len, g = m.g, a = Math.max(lo, GF);
  if (a >= top) return;
  if (west) {
    // framed glass curtain at the western end
    glazing(m, f, m.atrium, 0, L, a, top - 0.8); band(m, f, 0, L, top - 0.8, top + 0.4, 0.5, '#4c4e50', 0.1);
    if (m.near) { g.surf({ mat: 'metal', color: '#6a6c6c', glow: 0.1 }); for (let x = 0; x <= L; x += 9) g.box(f, x - 0.3, a, 0, x + 0.3, top, 0.5, F_FRONT | SIDES); }
  } else {
    const s1 = Math.max(a, 8), s2 = Math.max(s1, top - 2.2);
    slats(m, f, 0, L, a, s1, true);
    glazing(m, f, m.glass, 0, L, s1, s2);
    slats(m, f, 0, L, s2, top, true, 0.3);
    if (m.near && L > 20) for (let x = 12; x < L - 10; x += 26) slats(m, f, x, x + 9, s1, s2, true, 0.4);
    band(m, f, 0, L, top, top + 0.4, 0.6, '#b0a088', 0.15);
    shrubs(m, f, 1, L - 1, top, -3, -0.5);
  }
  if (lo <= GF && L > 14) {
    awning(m, f, 0, L, west ? 3.5 : 5, west ? '#5a5652' : OCHRE, west ? 0.6 : 1.3, 0);
    if (!west && L > 40) g.sign(f, L * 0.5 - 6, GF + 0.15, L * 0.5 + 6, GF + 1.15, 5.06, { text: 'MARINA SQUARE', bg: '#d6d4ce', fg: '#3a3a3c', face: 'sans', glow: 0.4, boardGlow: 1.3, pad: 0.08 });
  }
}

/** Folded white entrance canopy over the steps in front of the south block. */
function folded(m: M, e: Edge, x: number) {
  const f = frameOf(e, m.gy), g = m.g, d = 11, w = 9, y0 = 6.4, y1 = 9.2;
  const P = (s: number, h: number, o: number) => at(f, x + s, h, o);
  for (const sd of [-1, 1]) {
    const a = P(sd * w, y0, 0), b = P(sd * w, y0, d * 0.75), c = P(sd * 2 + 3, y1, d), e2 = P(sd * 2 + 3, y1 - 0.8, 0);
    const q = (sd > 0 ? [e2, c, b, a] : [a, b, c, e2]) as Vec3[];
    g.surf({ mat: 'metal', color: '#b8b8b4', glow: 0.15 }); g.quad(q[0], q[1], q[2], q[3]);
    g.baseSlot = m.soffit; g.surf({ mat: 'paint', color: '#a09a90', ao: 0.8 }); g.quad(q[3], q[2], q[1], q[0]); g.baseSlot = m.screen;
  }
  g.surf({ mat: 'metal', color: '#b8b8b4', glow: 0.15 }); g.quad(P(1, y1, d), P(5, y1, d), P(5, y1 - 0.8, 0), P(1, y1 - 0.8, 0));
  g.baseSlot = m.soffit; g.surf('paint', '#a09a90'); g.quad(P(1, y1 - 0.8, 0), P(5, y1 - 0.8, 0), P(5, y1, d), P(1, y1, d)); g.baseSlot = m.screen;
  g.surf({ mat: 'paint', color: '#c8c8c4', glow: 0.2 });
  g.beam(P(-w, 0, d * 0.6), P(-w + 1.5, y0 + 0.4, d * 0.7), 0.3, 6); g.beam(P(w, 0, d * 0.6), P(w - 1.5, y0 + 0.4, d * 0.7), 0.3, 6);
  g.beam(P(w * 0.45, 0, d * 0.6), P(4, y1 - 0.3, d * 0.8), 0.3, 6);
}

/** White 1980s concrete framing of the wing beside the hotel forecourt. */
function eastWing(m: M, e: Edge, top: number) {
  const f = frameOf(e, m.gy), L = e.len, g = m.g;
  const n = Math.max(1, Math.round(L / 13.5)), w = L / n, pier = Math.min(2.2, w * 0.2);
  for (let i = 0; i < n; i++) {
    const a = i * w, c = a + w, solidBay = (i + e.i) % 4 === 3;
    if (solidBay) { g.surf({ mat: 'concrete', color: WHITE, glow: 0.12 }); g.rect(f, a, GF, c, top); g.surf({ mat: 'louvre', color: '#b4b4ae', glow: 0.08 }); for (let j = 0; j < 3; j++) { const q = a + w * (0.3 + j * 0.2); g.rect(f, q - 0.6, GF + 2, q + 0.6, GF + 3.2, 0.05); } }
    else { g.facadeRect(f, m.white, 4.5, a, GF, c, top, 0, GF); }
    g.surf({ mat: 'concrete', color: WHITE, glow: 0.12 });
    g.box(f, a, GF, 0, a + pier, top, m.near ? 1.1 : 0.6, m.near ? F_FRONT | SIDES | F_TOP : F_FRONT);
    g.box(f, c - pier, GF, 0, c, top, m.near ? 1.1 : 0.6, m.near ? F_FRONT | SIDES | F_TOP : F_FRONT);
  }
  g.surf({ mat: 'concrete', color: WHITE, glow: 0.12 });
  g.box(f, 0, top - 1, 0, L, top + 0.5, 1.6, LIP);
  g.box(f, 0, GF, 0, L, GF + 1.1, 1.2, LIP);
  shrubs(m, f, 1, L - 1, top, -4, -0.6);
  if (L < 40) return;
  if (e.bearing > 150) {
    // stepped white stair tower and a bowed porte-cochere
    const x = 8;
    g.surf({ mat: 'concrete', color: WHITE, glow: 0.15 });
    g.box(f, x - 3, GF, 0, x + 3, top + 3, 3, F_FRONT | SIDES | F_TOP | F_BOTTOM);
    if (m.near) for (let y = GF + 1; y < top + 2; y += 2.2) g.shape(f, [[x - 3, y], [x, y + 1], [x + 3, y], [x + 3, y + 0.7], [x, y + 1.7], [x - 3, y + 0.7]], 3.05);
    g.surf({ mat: 'glass', color: '#7a7060', glow: 0.5 }); g.rect(f, x - 1.2, GF + 1, x + 1.2, top + 1.5, 3.02);
    awning(m, f, 12, L * 0.45, 6, WHITE, 0.8);
    porte(m, f, L * 0.72, 16, 11);
    nameSign(g, f, L * 0.72, top + 2.1, 22, 2.6, 0.8, 'MARINA SQUARE', { fg: '#3a4f86', glow: 2.4 });
  } else {
    awning(m, f, 4, L - 4, 6, WHITE, 0.8);
  }
}

function porte(m: M, f: Frame, x: number, hw: number, d: number) {
  const g = m.g, n = m.near ? 10 : 5, y = GF, t = 1.1;
  for (let i = 0; i < n; i++) {
    const P = (j: number, h: number) => { const a = (j / n) * Math.PI; return at(f, x - Math.cos(a) * hw, h, Math.sin(a) * d); };
    const o = at(f, x, y + t, 0), u = at(f, x, y, 0);
    g.surf({ mat: 'concrete', color: WHITE, glow: 0.2 });
    g.quad(P(i, y), P(i + 1, y), P(i + 1, y + t), P(i, y + t)); g.face3(o, P(i, y + t), P(i + 1, y + t));
    g.baseSlot = m.soffit; g.surf('concrete', '#b0aa9e'); g.face3(u, P(i + 1, y), P(i, y)); g.baseSlot = m.screen;
    g.light('#ffe0b0', 1.8); g.quad(P(i, y - 0.15), P(i + 1, y - 0.15), P(i + 1, y), P(i, y));
  }
  g.surf({ mat: 'concrete', color: WHITE, glow: 0.2 });
  for (const s of [-0.45, 0.45]) { const q = at(f, x + s * hw, 0, d * 0.7); g.cyl(q[0], m.gy - 1, q[2], 0.6, y + 1, m.near ? 10 : 5, 0.6, false); }
}

/** Generic bronze frontage: screens with one wide ribbon window. */
function bronze(m: M, f: Frame, e: Edge, lo: number, top: number, rich: boolean, ribbon: [number, number] | null) {
  const L = e.len, a = ribbon ? clamp(ribbon[0], lo, top) : top, b = ribbon ? clamp(ribbon[1], lo, top) : top;
  slats(m, f, 0, L, lo, a, rich); slats(m, f, 0, L, b, top, rich);
  if (b > a) {
    const ins = rich ? 0 : Math.min(6, L * 0.2);
    const x = rich && m.near ? 0.2 : 0;
    if (x) { m.g.surf('metal', DARK); m.g.box(f, 0, a, 0, L, b, 0.4, SIDES); }
    glazing(m, f, m.glass, ins - x, L - ins + x, a, b, rich && m.near ? 0.45 : 0.05);
    if (ins) { slats(m, f, 0, ins, a, b, false); slats(m, f, L - ins, L, a, b, false); }
    if (rich && m.near) { m.g.surf({ mat: 'metal', color: DARK, glow: 0.1 }); m.g.box(f, -0.2, a - 0.3, 0, L + 0.2, a, 0.55, LIP); m.g.box(f, -0.2, b, 0, L + 0.2, b + 0.3, 0.55, LIP); }
  }
  if (top - lo > 1) { band(m, f, 0, L, top - 0.2, top + 0.3, 0.45, '#9a8c78', 0.12); if (rich) line(m, f, 0, L, lo + 0.2, 0.45, '#ffd8a8', 1.4); }
}

/** Barrel-vaulted glass entrance on Raffles Boulevard, closed by white end walls with round windows. */
function vault(m: M, part: Part) {
  const g = m.g, o = part.obb;
  const f0 = subFrame(frameOf(part.edges.find((e) => e.n[1] < -0.8) ?? part.edges[0], m.gy), 0, 0, 9);
  const L = f0.len + 6, D = o.hv * 2 + 9, f = { ...f0, x: f0.x - f0.tx * 3, z: f0.z - f0.tz * 3, len: L };
  const H = part.top, y0 = GF, spring = 8, n = m.near ? 10 : 5;
  // quarter ellipse from the front lip up to the crown
  const prof = (i: number, s: number): Vec3 => { const t = (i / n) * Math.PI * 0.5; return i === 0 ? at(f, s, spring, 0) : at(f, s, spring + Math.sin(t) * (H - spring), -D * (1 - Math.cos(t)) * 0.8); };
  const U = Math.round(L / 3) * 3, rows = (t0: number) => [0, t0, U, t0, U, t0 + 2.4, 0, t0 + 2.4];
  g.facade(m.atrium); g.rect(f, 0, y0, L, spring, 0, [0, -y0]);
  for (let i = 0; i < n; i++) g.quad(prof(i, 0), prof(i, L), prof(i + 1, L), prof(i + 1, 0), undefined, rows(7.2 + i * 2.4));
  const back = -D * 0.8;
  g.surf('concrete', '#c4bfb2');
  deck(g, f, 0, -D, L, back, H);
  g.quad(at(f, L, y0, -D), at(f, 0, y0, -D), at(f, 0, H, -D), at(f, L, H, -D));
  // white gable walls
  const side: [number, number][] = [[0, y0], [0, spring]];
  for (let i = 1; i <= n; i++) { const t = (i / n) * Math.PI * 0.5; side.push([D * (1 - Math.cos(t)) * 0.8, spring + Math.sin(t) * (H - spring)]); }
  side.push([D, H], [D, y0]);
  for (const s of [0, L]) {
    const q = at(f, s, 0, 0), sg = s ? -1 : 1;
    const sf: Frame = { x: q[0], y: m.gy, z: q[2], tx: -f.nx * sg, tz: -f.nz * sg, nx: f.tx * -sg, nz: f.tz * -sg, len: D };
    g.surf({ mat: 'concrete', color: '#c8c2b4', glow: 0.18 });
    g.shape(sf, [[0, y0], ...side.slice(1).map(([a, h]) => [sg * a, h] as [number, number])], 0.02);
    if (m.near) for (let i = 0; i < 4; i++) {
      const cx = sg * 5.5, cy = 8 + i * 2.6; g.surf({ mat: 'glass', color: '#4e5c62', glow: 0.5 });
      g.shape(sf, Array.from({ length: 10 }, (_, j) => [cx + Math.cos(j * 0.6283), cy + Math.sin(j * 0.6283)] as [number, number]), 0.12);
    }
  }
  // entrance below the vault
  g.surf('concrete', '#8a867c'); g.box(f, 0, -2, -D, L, y0, -4, F_FRONT | SIDES);
  glazing(m, f, m.lobby, 1, L - 1, 0, 4.6, -3.9);
  g.baseSlot = m.soffit; g.surf('concrete', '#a8a49a'); ceiling(g, f, 0, -4, L, 0, y0); g.baseSlot = m.screen;
  nameSign(g, f, L / 2, y0 + 1.2, L * 0.8, 2, 0.3, 'MARINA SQUARE', { fg: mixHex(m.p.accent, '#d0d8ec', 0.7), glow: 2.4 });
}

/** Standing blue letters, one word per roof edge. */
function roofLetters(m: M, edges: Edge[], y: number) {
  ['MARINA', 'SQUARE'].forEach((w, i) => {
    const e = edges[i]; if (!e) return;
    const f = frameOf(e, m.gy), len = Math.min(e.len - 0.6, 12), s0 = i ? 0.3 : e.len - 0.3 - len;
    m.g.sign(f, s0, y + 0.4, s0 + len, y + 2.6, -0.6, { text: w, cutout: true, fg: '#40589a', face: 'bold', glow: 2.6, pad: 0.02 });
    if (m.near) { m.g.surf('metal', '#55585c'); for (let s = s0 + 1; s < s0 + len; s += 3) m.g.box(f, s - 0.06, y, -0.9, s + 0.06, y + 1.5, -0.8, F_FRONT | SIDES); }
  });
}

function roofDeck(m: M, part: Part, green: boolean) {
  const g = m.g, y = part.y1;
  g.surf(green ? 'grass' : 'membrane', green ? '#5a6a40' : m.roof); g.cap(part.poly, y, part.holes);
  const inside = (q: Edge) => [[4, -24], [q.len - 4, -24], [4, -51], [q.len - 4, -51], [q.len / 2, -51]].every(([s, d]) => { const w = at(frameOf(q, 0), s, 0, d); return pointInPoly(w[0], w[2], part.poly) && !part.covered.some((c) => pointInPoly(w[0], w[2], c)); });
  const e = part.id === BODY || part.id === CORE ? part.edges.find((q) => q.len > 70 && q.len < 100 && inside(q)) : undefined;
  if (!e) return;
  // one composed strip parallel to the street: lawn, skylight, plant court
  const f = frameOf(e, y);
  g.surf('paving', '#a09888'); deck(g, f, 4, -50, e.len - 4, -6, 0.05);
  g.surf('grass', '#5a6a40'); deck(g, f, 6, -20, e.len - 6, -8, 0.1);
  g.surf({ mat: 'glass', color: '#7d8f96', glow: 0.4 }); g.box(f, 8, 0, -30, e.len - 8, 2, -23);
  g.surf('louvre', '#8d8c88'); for (const s of [10, e.len - 32]) g.box(f, s, 0, -47, s + 22, 3.5, -35);
}

const along = (e: Edge, x: number, z: number) => clamp((x - e.a[0]) * e.t[0] + (z - e.a[1]) * e.t[1], 0, e.len);
const slice = (e: Edge, s0: number, s1: number): Edge => ({ ...e, a: [e.a[0] + e.t[0] * s0, e.a[1] + e.t[1] * s0], b: [e.a[0] + e.t[0] * s1, e.a[1] + e.t[1] * s1], len: s1 - s0 });

function far(m: M, part: Part) {
  const g = m.g, white = part.id === EAST || isPale(m, part);
  if (part.area < 600) return;
  const poly = part.poly.length > 12 ? coarse(part.poly, 14, part.obb.hu) : part.area / (4 * part.obb.hu * part.obb.hv) > 0.8 ? obbCorners(part.obb) : part.poly;
  const y0 = part.onGround ? m.ctx.skirtY : part.y0, mid = m.gy + (part.onGround ? 10 : 16.5);
  g.facade(isPale(m, part) ? m.pale : white ? m.white : m.glass); g.walls(poly, y0, white ? part.y1 : mid, 0, 1, 1, m.gy);
  if (!white) { g.surf({ mat: 'metal', color: '#8c7e6c', glow: 0.12 }); g.walls(poly, mid, part.y1); }
  g.surf('membrane', m.roof); g.cap(poly, part.y1);
}

/** Parts a fit describes as pale concrete with ribbon windows. */
const isPale = (m: M, part: Part) => m.ctx.b.override?.parts?.[part.id]?.pattern === 'ribbon';

function paleWing(m: M, f: Frame, lo: number, top: number) {
  m.g.facadeRect(f, m.pale, 4.5, 0, lo, f.len, top, 0, GF);
  m.g.surf({ mat: 'concrete', color: m.paleCol, glow: 0.08 });
  if (m.near) m.g.box(f, 0, top - 0.3, 0, f.len, top + 0.5, 0.4, LIP); else m.g.rect(f, 0, top - 0.3, f.len, top + 0.5, 0.3);
}

export function marinaBuild(ctx: BuildCtx): boolean {
  if (ctx.b.id !== ID || !ctx.b.parts.some((q) => q.id === BODY)) return false;
  const m = setup(ctx, (ctx.parts.find((q) => q.id === BODY) ?? ctx.parts[0]).p), { g, gy, near } = m;
  if (ctx.lod === 2) { for (const q of ctx.parts) far(m, q); return true; }
  g.baseSlot = m.screen;
  for (const part of ctx.parts) {
    const top = part.top, pale = isPale(m, part), east = part.id === EAST, f = (e: Edge) => frameOf(e, gy);
    if (part.id === ATRIUM) { vault(m, part); continue; }
    if (part.onGround) {
      const L: Look = { style: 'clad', p: { ...m.p, wall: east || pale ? WHITE : '#8a8070', trim: east || pale ? WHITE : '#a89a84', x: { ...m.p.x, dock: 0 } }, feat: 'marina', mat: east || pale ? 'concrete' : 'metal',
        main: m.screen, solid: pale ? m.pale : m.screen, glass: m.lobby, lobby: m.lobby, alt: m.screen, fins: m.glass, mix: m.screen, lit: m.soffit, mainBay: 5, glassBay: 4.5, altBay: 0, altCol: WHITE, soffit: '#a39a8c', soffitMat: 'concrete' };
      groundFloor({ ctx, g, near, bud: new Budget(g, near ? 4000 : 600), look: () => L, seed: ctx.b.seed, media: 0, labels: 0, text: 0, roofs: 0, signN: [], heavy: false, tenants: [], dress: false },
        part, L, ctx.plan.height, { plinth: east || pale ? '#a8a69e' : '#5e564c', col: '#cfcec8', beam: east || pale ? WHITE : '#8a7e6c', loose: true });
      g.baseSlot = m.screen;
      for (const e of part.edges) {
        const lo = Math.max(ctx.plan.height, e.ctx.abut - 0.3); if (lo >= top - 0.2) continue;
        const south = e.bearing > 70 && e.bearing < 240 && e.a[1] > -930;
        if (east) eastWing(m, e, top);
        else if (pale) { paleWing(m, f(e), lo, top); if (e.len > 40 && lo <= GF) awning(m, f(e), 2, e.len - 2, 3, m.paleCol, 0.5); }
        else if (part.id === BODY && south) {
          if (e.len > 100 && e.bearing > 200) {
            const cut = along(e, 435, -838), right = slice(e, cut, e.len);
            southWing(m, slice(e, 0, cut), lo, top, false); southBlock(m, right, lo, top, false);
            folded(m, e, cut + 36);
            awning(m, f(right), 46, right.len, 4, '#8a8070', 0.7); awning(m, f(right), 0, 26, 4, '#8a8070', 0.7);
          } else if (e.len > 60 && e.bearing < 160) southBlock(m, e, lo, top, false);
          else if (e.len < 25 && e.a[0] > 520) bronze(m, f(e), e, lo, top, false, [9, 12]);
          else if (e.bearing > 215 && e.len > 60) { southWing(m, slice(e, 0, 30), lo, top, true); southWing(m, slice(e, 30, e.len), lo, top, false); }
          else southWing(m, e, lo, top, false);
        } else if (part.id === BODY && e.i === 0) southWing(m, e, lo, top, true);
        else {
          const show = (e.rank > 0.7 || (part.id === BODY && e.bearing > 255 && e.bearing < 300 && e.a[1] < -990 && e.len < 25)) && e.ctx.abut < 2;
          bronze(m, f(e), e, lo, top, show, [9, 12.2]);
          if (part.id === NORTH && e.len > 40) awning(m, f(e), 2, e.len - 2, 3, '#8a8278', 0.5);
          if (part.id === BODY && e.len > 80) board(m, f(e), e.len * 0.5, 10.6, 14, 2, 0.2);
        }
      }
      if (part.id === BODY) roofLetters(m, part.edges.filter((e) => e.i === 30 || e.i === 31), top + 0.2);
      roofDeck(m, part, part.id === NORTH);
      continue;
    }
    if (part.base < 6) {
      g.baseSlot = m.soffit; g.surf({ mat: 'concrete', color: '#a39a8c', ao: 0.7 }); g.cap(part.poly, part.y0, [], true); g.baseSlot = m.screen;
      for (const e of part.edges) if (e.len > 30) { const q = at(f(e), e.len / 2, 0, -1.5); g.surf('paint', '#cfcec8'); g.cyl(q[0], gy - 1, q[2], 0.8, part.base + 1, near ? 10 : 5, 0.8, false); }
    }
    for (const e of part.edges) {
      const lo = Math.max(part.base, e.ctx.abut >= top ? top : e.ctx.abut - 0.3); if (lo >= top - 0.2) continue;
      if (pale) paleWing(m, f(e), lo, top);
      else if (part.id === SCREEN) { if (e.bearing > 100 && e.bearing < 230) southBlock(m, e, Math.max(lo, 13.3), top, true); else bronze(m, f(e), e, Math.max(lo, 13.3), top, false, [14, 17]); }
      else if (part.src.roofMat === 'glass' || part.p.roofMat === 'glass' || top > 20) g.facadeRect(f(e), m.glass, 4.5, 0, lo, e.len, top, 0, lo);
      else bronze(m, f(e), e, Math.max(lo, part.id === CORE ? 13.3 : lo), top, near && part.id === CORE && e.len > 50, part.base < 6 ? [8, 11.5] : null);
    }
    roofDeck(m, part, false);
    if (part.id === SCREEN) {
      // planted roof terrace along the front
      const e = part.edges.find((q) => q.bearing > 200 && q.bearing < 220);
      if (e) { g.surf('paving', '#a49c8e'); deck(g, f(e), 2, -14, e.len - 2, -4, top + 0.05); }
      if (near) for (const u of [-0.3, 0.3]) { const c = obbPoint(part.obb, u * part.obb.hu, 0), o = part.obb; g.surf('concrete', '#8a847a'); g.block(c[0], part.y1, c[1], 14, 1.6, 8, o.u[0], o.u[1]); }
    }
  }
  return true;
}
