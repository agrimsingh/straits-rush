// Hong Lim Market and Food Centre on Upper Hokien Street, laid out bay by bay after street photographs:
// two shaded open floors between white columns, double-height screens of banded green poles at both ends,
// and closed storeys above. Drawn with the Hokien stretch's own material.
import { cross, M, mixHex, norm, rgb, Rng, S, scaleHex, STRIDE, sub, type Buf, type G, type Rect, type V, type Xf } from '../../stretch/dress/geo';
import type { Site } from '../../stretch/dress/site';

/** `?mm.hong-lim-market=0` restores the earlier front; `dev` adds a live switch. */
export const FLAG = 'mm.hong-lim-market';

/** Surfaces of the Hokien dress material. */
const LAMP = 71, ENAMEL = 72, PHOTO = 73, BEHIND = 75;
/** Layers of the shared interior library. */
const ROOM = { office: 100, dark: 136 };

const W = 66, D = 26, FL = 0.6, F1 = 5.0, F2 = 9.4, F3 = 13.0, TOP = 16.4, BAY = 6, NB = 11;
const WHITE = 0xc6c6c4, PALE = 0xb2b2ae, OLIVE = 0x9a9a84, TAN = 0x8a6a4c, BAR = 0x26302c;
/** Tone of the shaded halls and the light their lamps give. */
const DIM = 0.62, FILL = 0.36, GAIN = 0.7, GLOW = 0.08, COOL = 0xf0eeec;
const tone = (hex: number, k = 1) => scaleHex(hex, DIM * k);

type Kind = 'entry' | 'poles' | 'open' | 'vents' | 'cabinet' | 'sign' | 'cabinet2' | 'service' | 'poles' | 'discs';
const BAYS: Kind[] = ['entry', 'poles', 'open', 'vents', 'cabinet', 'sign', 'sign', 'cabinet2', 'service', 'poles', 'discs'];
/** Bays whose poles run through both floors. */
const tall = (i: number) => i < 2 || i > 8;

const paint = (g: G, hex: number, rough = 0.45) => g.m(ENAMEL, hex, 0, rough);
const art = (g: G, r: Rect, rough = 0.5, hex = 0xffffff, em = 0) => { g.img(r, em, PHOTO, hex); g.par = rough; return g; };
function inside(g: G, k = 1, enc = 0.95, hex = COOL) {
  const c = rgb(hex), s = FILL * k; g.enc = enc; g.fill = [c[0] * s, c[1] * s, c[2] * s]; g.recv = 0.2;
}
const outside = (g: G) => { g.enc = 0; g.fill = [0, 0, 0]; g.recv = 1; g.ao = 1; };

function slab(g: G, x0: number, x1: number, y: number, z0: number, depth: number, down: boolean, a0: number, a1: number) {
  const z1 = z0 - depth;
  if (down) g.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], a1, a0);
  else g.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], a0, a1);
}
function jamb(g: G, x: number, y0: number, y1: number, z0: number, depth: number, side: number, a0: number, a1: number) {
  const z1 = z0 - depth;
  if (side > 0) g.quad([x, y1, z0], [x, y0, z0], [x, y0, z1], [x, y1, z1], a0, a1);
  else g.quad([x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1], a0, a1);
}

/** A room seen through an opening. `open` leaves the glass out. */
function room(g: G, x0: number, y0: number, x1: number, y1: number, z: number, layer: number, gain: number, depth: number, seed: number, open: boolean, tint = 0xffffff) {
  const f = g.f, fill = g.fill, recv = g.recv, enc = g.enc, side = 0.6, w = x1 - x0, h = y1 - y0;
  g.m(BEHIND, tint, gain, layer + Math.min(0.95, Math.max(0.05, seed)));
  g.fill = [w + 2 * side, h + 0.4, depth]; g.recv = 0; g.enc = open ? 1 : 0;
  g.quadW(f.p(x0, y0, z), f.p(x1, y0, z), f.p(x1, y1, z), f.p(x0, y1, z), 1, 1, [side, 0, side + w, 0, side + w, h, side, h]);
  g.fill = fill; g.recv = recv; g.enc = enc;
}

/** Banded green pole from a to b. */
function culm(g: G, site: Site, r: Rng, a: V, b: V, rad: number, n: number) {
  const R = site.img('hl-culm', r.i(4)), L = Math.hypot(...sub(b, a)), span = Math.min(1, L / 9.5), o = r.r(0, 1 - span);
  art(g, R, 0.38, mixHex(0xe0e0e0, 0xffffff, r.next()), GLOW);
  const A = g.f.p(...a), B = g.f.p(...b), d = norm(sub(B, A)), s = norm(cross(d, [1, 0, 0])), u = cross(d, s), base = g.b.n;
  for (let e = 0; e < 2; e++) for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2, c = Math.cos(t), q = Math.sin(t);
    const N: V = [s[0] * c + u[0] * q, s[1] * c + u[1] * q, s[2] * c + u[2] * q], P = e ? B : A;
    g.vw([P[0] + N[0] * rad, P[1] + N[1] * rad, P[2] + N[2] * rad], N, R[0] + (R[2] - R[0]) * (o + e * span), R[1] + (R[3] - R[1]) * (0.1 + 0.8 * (i / n)), e ? 0.9 : 0.8);
  }
  for (let i = 0; i < n; i++) g.quadIdx(base + i, base + i + 1, base + n + 2 + i, base + n + 1 + i);
}

/** Screen of poles between x0 and x1: upright and leaning poles in turn. */
function screen(g: G, site: Site, r: Rng, x0: number, x1: number, y0: number, y1: number) {
  const n = Math.max(2, Math.round((x1 - x0) / 0.6)), seg = 12, rad = 0.1;
  for (let i = 0; i < n; i++) {
    const x = x0 + 0.2 + ((x1 - x0 - 0.4) * (i + r.r(-0.15, 0.15))) / (n - 1), z = 0.02 - (i % 2) * 0.16;
    const lean = i % 2 === 1 ? r.r(0.7, 1.4) * (i % 4 === 1 ? 1 : -1) : r.r(-0.2, 0.2);
    const xt = Math.min(x1 - 0.15, Math.max(x0 + 0.15, x + lean));
    culm(g, site, r, [x, y0, z], [xt, y1, z], rad, seg);
  }
  // Thinner braces crossing the screen.
  const m = Math.max(1, Math.round((x1 - x0) / 2.6));
  for (let i = 0; i < m; i++) {
    const w = (x1 - x0) / m, a = x0 + i * w + 0.2, b = a + w - 0.4, flip = (i + Math.round(x0)) % 2 === 0;
    culm(g, site, r, [flip ? a : b, y0 + r.r(0, 1.2), -0.34], [flip ? b : a, y1 - r.r(0.5, 2.5), -0.34], 0.065, 8);
  }
}

/** Oval sign disc on a short bracket. */
function oval(g: G, site: Site, i: number, x: number, y: number, z: number) {
  const rx = 0.6, ry = 0.7, n = site.hi ? 24 : 16, R = site.img('hl-disc', i);
  const ring = (k: number, dz: number): V => { const t = (k / n) * Math.PI * 2; return [x + Math.cos(t) * rx, y + Math.sin(t) * ry, z + dz]; };
  art(g, R, 0.4);
  const c = g.v(x, y, z + 0.07, 0, 0, 1, (R[0] + R[2]) / 2, (R[1] + R[3]) / 2);
  for (let k = 0; k <= n; k++) {
    const t = (k / n) * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t), p = ring(k, 0);
    g.v(p[0], p[1], p[2], cs * 0.35, sn * 0.35, 1, R[0] + (R[2] - R[0]) * (0.5 + cs * 0.48), R[1] + (R[3] - R[1]) * (0.5 + sn * 0.48));
    if (k) g.b.tri(c, c + k, c + k + 1);
  }
  paint(g, 0x8c8d90, 0.5);
  for (let k = 0; k < n; k++) g.quad(ring(k, 0), ring(k, -0.1), ring(k + 1, -0.1), ring(k + 1, 0));
  paint(g, 0x2a2c2e).bx(x - 0.03, y - 0.03, z - 0.6, x + 0.03, y + 0.03, z - 0.1, 48);
}

/** Nine discs in two staggered columns, read from the top down. */
function discs(g: G, site: Site, x: number, top: number, step: number) {
  for (let i = 0; i < 9; i++) oval(g, site, i, x + (i % 2 ? -0.64 : 0.64), top - i * step, 0.3);
}

/** Railing in framed panels: tan posts and rails around close dark bars. */
function railing(g: G, x0: number, x1: number, y: number, z: number, h: number, pitch: number) {
  const n = Math.max(1, Math.round((x1 - x0) / 1.8)), w = (x1 - x0) / n;
  paint(g, TAN, 0.5);
  g.bx(x0, y + h - 0.07, z - 0.04, x1, y + h, z + 0.04, 3); g.bx(x0, y + 0.06, z - 0.03, x1, y + 0.12, z + 0.03, 3 | 8);
  for (let i = 0; i <= n; i++) { const x = x0 + 0.04 + ((x1 - x0 - 0.08) * i) / n; g.bx(x - 0.04, y, z - 0.04, x + 0.04, y + h, z + 0.04, 12 | 32); }
  paint(g, BAR, 0.5);
  const k = 0.016;
  for (let p = 0; p < n; p++) for (let x = x0 + p * w + pitch; x < x0 + (p + 1) * w - 0.06; x += pitch) {
    // Two faces folded into a shallow V, so the bars keep some body at a grazing angle.
    g.quad([x - k, y + 0.1, z - 0.01], [x, y + 0.1, z + 0.015], [x, y + h - 0.06, z + 0.015], [x - k, y + h - 0.06, z - 0.01]);
    g.quad([x, y + 0.1, z + 0.015], [x + k, y + 0.1, z - 0.01], [x + k, y + h - 0.06, z - 0.01], [x, y + h - 0.06, z + 0.015]);
  }
}

/** Louvred vent box hung under the slab. */
function vent(g: G, x: number, y: number, w: number) {
  g.m(M.paint, 0xb4b4b0).bx(x - w / 2, y - 0.75, -1.6, x + w / 2, y, -0.12, 4 | 32, 0.8);
  g.m(M.louvre, 0x707274).panel(x - w / 2 + 0.07, y - 0.68, x + w / 2 - 0.07, y - 0.08, -0.11);
}
/** Pale utility cabinet set into the railing. */
function cabinet(g: G, x: number) {
  g.m(M.paint, 0xb8b8b4).bx(x, FL + 0.2, -0.5, x + 0.85, FL + 1.95, 0.04, 8 | 32, 0.75);
  paint(g, 0x8e9092, 0.5).panel(x + 0.14, FL + 0.6, x + 0.71, FL + 1.6, 0.05);
  paint(g, 0x6a6c6e).panel(x + 0.2, FL + 0.7, x + 0.65, FL + 1.5, 0.06);
}
/** Strip light running into the hall. */
function strip(g: G, x: number, y: number, z: number, em = 2.6, along = false) {
  g.m(LAMP, 0xf2f5ff, em);
  if (along) g.bx(x - 0.6, y - 0.07, z - 0.05, x + 0.6, y, z + 0.05, 4);
  else g.bx(x - 0.05, y - 0.07, z - 0.65, x + 0.05, y, z + 0.65, 4);
}

/** Stall fronts at the back of the hall: some shut, the rest dimly lit under muted boards. */
function stalls(g: G, site: Site, r: Rng, x0: number, x1: number, y: number, z: number, share: number) {
  const n = Math.round((x1 - x0) / 3), w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w, b = a + w, lit = r.p(share);
    inside(g, 1.3);
    g.m(M.tile, tone(0xb0b0ac)).bx(a, y, z - 0.2, a + 0.2, y + 3.1, z + 0.3, 12 | 32, 0.7);
    if (!lit) g.m(S.roller, tone(0x84868a)).panel(a + 0.2, y, b, y + 2.4, z, 0.7, 0.9);
    else {
      inside(g, 2.6 * GAIN, 0.95, 0xfff0e0);
      g.m(M.tile, tone(r.pick([0xc8c4bc, 0xb4b8b6, 0xc0b8a8]))).panel(a + 0.2, y, b, y + 2.4, z - 1.4, 0.6, 0.95);
      g.m(M.tile, tone(0x9a9a98)); jamb(g, a + 0.2, y, y + 2.4, z, 1.4, 1, 0.9, 0.7); jamb(g, b, y, y + 2.4, z, 1.4, -1, 0.9, 0.7);
      slab(g, a + 0.2, b, y + 2.4, z, 1.4, true, 0.8, 0.7);
      g.m(LAMP, 0xfff2e0, 1.6).bx((a + b) / 2 - 0.5, y + 2.32, z - 0.8, (a + b) / 2 + 0.5, y + 2.38, z - 0.7, 4);
      g.m(M['steel-dark'], 0x3a3a3a).bx(b - 1.3, y + 1.6, z - 1.4, b - 0.3, y + 1.66, z - 1.1, 32);
      g.m(M['steel-dark'], 0x444444).bx(a + 0.5, y + 1.3, z - 1.4, a + 1.2, y + 2.0, z - 1.1, 32);
      inside(g, 1.6);
      g.m(M['steel-brushed'], tone(0xa8aaac)).bx(a + 0.2, y, z - 0.5, b, y + 0.95, z + 0.1, 8 | 32 | 3, 0.6);
      g.m(M.tile, tone(r.pick([0x7a5a50, 0x56706a, 0xa09c94, 0x5c6676]))).panel(a + 0.25, y + 0.1, b - 0.05, y + 0.85, z + 0.11, 0.6);
      g.m(M['steel-brushed'], tone(0x9a9c9e)).bx(a + 0.4, y + 0.95, z - 0.45, a + 1.5, y + 1.45, z, 8 | 32);
    }
    g.img(site.img('stall', r.i(6)), lit ? 0.3 * GAIN : 0.06, S.screen, lit ? 0x6c6c6c : 0x505050).panel(a + 0.3, y + 2.5, b - 0.1, y + 3.05, z + 0.12);
  }
  inside(g, 1);
}

/** One floor of the hall between x0 and x1. */
function hall(g: G, site: Site, r: Rng, x0: number, x1: number, y: number, top: number, back: number, upper: boolean) {
  inside(g, 1);
  for (let x = x0; x < x1 - 0.1; x += BAY) {
    g.m(S.floor, tone(0x8c8a88)); slab(g, x, x + BAY, y + 0.01, -0.3, 3.5, false, 1, 0.8); slab(g, x, x + BAY, y + 0.01, -3.8, back - 3.5, false, 0.8, 0.65);
    g.m(M.concrete, tone(0x94949a)); slab(g, x, x + BAY, top, -0.3, 3.5, true, 0.95, 0.8); slab(g, x, x + BAY, top, -3.8, back - 3.5, true, 0.8, 0.65);
  }
  g.m(M.concrete, tone(0xa0a0a4));
  for (let x = x0 + BAY; x < x1 - 0.1; x += BAY) g.bx(x - 0.18, top - 0.5, -back, x + 0.18, top, -0.4, 4 | 48, 0.8);
  // Downstand and duct across the hall, with columns under it.
  g.m(M.concrete, tone(0xa8a8ac)).bx(x0, top - 0.8, -7.3, x1, top, -6.7, 4 | 3, 0.8);
  g.m(M['steel-brushed'], tone(0x9a9ca0)).bx(x0, top - 0.9, -5.2, x1, top - 0.55, -4.6, 3, 0.85);
  inside(g, 1.4);
  g.m(M.plaster, tone(0xc0c0c0));
  for (let x = x0 + BAY; x < x1 - 0.1; x += BAY) g.bx(x - 0.25, y, -7.25, x + 0.25, top - 0.8, -6.75, 12, 0.7);
  g.m(M.concrete, tone(0x9a9a9c)); jamb(g, x1 - 0.3, y, top, -8, back - 7.7, -1, 0.9, 0.7);
  inside(g, 1);
  g.m(M.concrete, tone(0x8a8a8c)).panel(x0, y + 3.0, x1, top, -back + 1.4, 0.8, 0.7);
  stalls(g, site, r, x0 + 0.6, x1 - 0.6, y, -back + 1.5, upper ? 0.6 : 0.45);
  for (let x = x0; x < x1 - 0.1; x += BAY) {
    strip(g, x + 1.7, top - 0.6, -2.6, 2.8); if (upper) strip(g, x + 4.3, top - 0.6, -3.4, 2.8);
    strip(g, x + 3, top - 0.85, -back + 3.2, 2.6, true);
  }
  outside(g);
}

/** Closed storeys over the open floors: olive panels between white piers, with windows under a hood. */
function storey(g: G, r: Rng, x0: number, x1: number, y0: number, y1: number, i: number) {
  const wy = y0 + 1.9, wh = Math.min(1.3, y1 - wy - 0.3);
  g.m(M['plaster-rough'], scaleHex(OLIVE, r.r(0.94, 1.04))).bx(x0, y0, -0.5, x1, wy, -0.18, 12 | 3 | 32, 0.8);
  g.m(M.plaster, PALE).bx(x0, wy + wh, -0.5, x1, y1, -0.12, 4 | 3 | 32, 0.8);
  const a = x0 + 0.9, b = x1 - 0.9;
  g.m(M.plaster, PALE).bx(x0, wy, -0.5, a, wy + wh, -0.18, 12 | 2 | 32); g.bx(b, wy, -0.5, x1, wy + wh, -0.18, 12 | 1 | 32);
  room(g, a, wy, b, wy + wh, -0.45, (i % 3 ? ROOM.office : ROOM.dark) + r.i(4), r.r(0.5, 0.8), 5, r.next(), false, 0xc8ccd0);
  paint(g, 0xb8b8b8, 0.4);
  for (let k = 1; k < 3; k++) { const x = a + ((b - a) * k) / 3; g.bx(x - 0.04, wy, -0.45, x + 0.04, wy + wh, -0.38, 12 | 32); }
  g.m(M.concrete, WHITE).bx(a - 0.1, wy - 0.08, -0.45, b + 0.1, wy, -0.05, 32);
  g.bx(a - 0.3, wy + wh, -0.12, b + 0.3, wy + wh + 0.1, 0.45, 32);
  if (i % 3 === 1) {
    g.m(M.paint, 0xb8b8b4).bx(x0 + 0.15, wy - 0.75, -0.18, x0 + 0.95, wy - 0.15, 0.15, 32, 0.8);
    paint(g, 0x4a4a4a).disc(x0 + 0.45, wy - 0.45, 0.16, 0.22, 12);
  }
}

/** Copies a run of vertices and their triangles from one buffer to another. */
export function graft(to: Buf, from: Buf, v0: number, v1: number, i0: number, i1: number) {
  const off = to.n - v0;
  while ((to.n + (v1 - v0) + 64) * STRIDE > to.a.length) { const b = new Float32Array(to.a.length * 2); b.set(to.a); to.a = b; }
  to.a.set(from.a.subarray(v0 * STRIDE, v1 * STRIDE), to.n * STRIDE); to.n += v1 - v0;
  for (let i = i0; i < i1; i += 3) to.tri(from.idx[i] + off, from.idx[i + 1] + off, from.idx[i + 2] + off);
}

/** Brings the tables kept from the earlier front down to the light of the shaded hall. */
export function dimTables(b: Buf, from: number) {
  const c = rgb(COOL), k = (DIM * 0.95) ** 2.2;
  for (let i = from * STRIDE; i < b.n * STRIDE; i += STRIDE) {
    const a = b.a, l = (a[i + 8] + a[i + 9] + a[i + 10]) / 3;
    for (let j = 0; j < 3; j++) { a[i + 8 + j] = (a[i + 8 + j] * 0.7 + l * 0.3) * k; a[i + 16 + j] = c[j] * FILL * 1.3; }
    a[i + 15] = 0.95;
  }
}

/** Light on the diners inside. */
export const DINERS = { indoor: 0.85, skyVis: 0.3, irradiance: [0.28, 0.28, 0.28] as [number, number, number] };

/** Models the podium in frame `f`: +x along the street from the east corner, +z toward the road. */
export function hongLim(site: Site, g: G, d: G, f: Xf) {
  const r = new Rng(5310), pitch = site.hi ? 0.12 : 0.16;
  const C1 = F1 - 0.5, C2 = F2 - 0.45, SILL = FL + 0.4, PAR = F1 + 0.65, BACK = 13;
  g.f = f; d.f = f;

  // Plinth, core and roof.
  g.m(M.concrete, PALE).bx(0, -0.4, -D, W, FL, -1, 8, 0.7); g.bx(0, -0.4, -1, 3.16, FL, -0.02, 8 | 32, 0.7); g.bx(5.74, -0.4, -1, W, FL, -0.02, 8 | 32, 0.7);
  g.m(M.concrete, 0x8a8a88).bx(8, FL, -D - 14, W - 6, TOP, -D, 8 | 16, 0.7);
  g.m(M.concrete, 0x6e6e6c).bx(0, TOP - 0.4, -D, W, TOP, -0.4, 0);
  g.m(M.concrete, 0x7a7a78).bx(0.4, FL, -D, W - 0.4, TOP - 0.4, -BACK - 0.5, 12 | 32);
  g.m(M.concrete, 0x7a7a78).bx(0.4, F1, -BACK - 0.5, W - 0.4, TOP - 0.4, -12.2, 12 | 32);

  // ---- halls
  hall(g, site, r, 0, W, FL, C1, BACK, false);
  hall(g, site, r, 0, W, F1, C2, 11.5, true);
  // Edge of the upper floor behind the pole screens.
  inside(g, 1.2);
  g.m(M.concrete, tone(0xa8a8aa)).bx(0.3, C1, -0.9, W - 0.3, F1 + 0.1, -0.3, 0, 0.8);
  outside(g);

  // ---- frame
  for (let i = 0; i <= NB; i++) {
    const x = i * BAY;
    g.m(M.plaster, WHITE).bx(x - 0.26, -0.3, -0.55, x + 0.26, TOP, 0.04, 12, 0.75);
    if (i > 2 && i < 9) { paint(g, 0x8a8c8e, 0.4); g.prism([[x - 0.14, PAR + 0.1], [x + 0.14, PAR + 0.1], [x, PAR + 0.5]], 0.04, 0.12); }
  }
  // Beam over the open floors and the edge of each storey above.
  g.m(M.plaster, WHITE).bx(-0.26, C2, -0.55, W + 0.26, F2 + 0.05, 0.02, 0, 0.85);
  g.bx(-0.26, F3 - 0.35, -0.55, W + 0.26, F3 + 0.05, 0.02, 0, 0.85);
  g.bx(-0.3, TOP - 0.45, -0.55, W + 0.3, TOP + 0.9, 0.1, 0, 0.85);
  g.m(M.concrete, PALE).bx(-0.35, TOP + 0.9, -0.6, W + 0.35, TOP + 1.0, 0.16, 0);
  g.m(M.louvre, 0x8a8c8c).bx(14, TOP, -14, 30, TOP + 3, -6, 8); g.bx(40, TOP, -16, 52, TOP + 2.4, -8, 8);
  for (let i = 0; i < NB; i++) {
    storey(g, r, i * BAY + 0.26, (i + 1) * BAY - 0.26, F2 + 0.05, F3 - 0.35, i);
    storey(g, r, i * BAY + 0.26, (i + 1) * BAY - 0.26, F3 + 0.05, TOP - 0.45, i + 1);
  }

  // ---- bays
  BAYS.forEach((k, i) => {
    const x = i * BAY, a = x + 0.26, c = x + BAY - 0.26;
    const plinth = (p: number, q: number, h = SILL) => {
      g.m(M.plaster, PALE).bx(p, -0.3, -0.35, q, h, 0.0, 8 | 3 | 4, 0.75);
      g.m(M.concrete, WHITE).bx(p, h, -0.38, q, h + 0.06, 0.03, 3);
    };
    if (tall(i)) {
      if (k === 'entry') {
        const m = a + 2.9;
        plinth(a, m, FL + 0.3);
        screen(g, site, r, a, m, FL + 0.36, C2);
        discs(g, site, a + 1.5, C2 - 1.2, 0.74);
        // Stepped doorway under a small canopy on two slanted posts.
        g.m(M.granite, 0x7e7c7a); for (let s = 0; s < 4; s++) g.bx(m, s * 0.15 - 0.3, -1, c, (s + 1) * 0.15, 0.25 - s * 0.28, 8 | 32, 0.8);
        g.m(M.plaster, WHITE).bx(m - 0.1, 3.9, -1.2, c, 4.25, 0.55, 0, 0.85);
        paint(g, WHITE, 0.5); g.rod([m + 0.45, FL, -0.7], [m + 0.2, 3.9, 0.35], 0.09, 8); g.rod([m + 0.6, FL, -0.7], [m + 0.85, 3.9, 0.35], 0.09, 8);
        g.metal(0x9a9c9e, 0.35); g.rod([c - 0.2, 1.0, 0.2], [c - 0.2, 1.5, -1.0], 0.025, 6); g.rod([c - 0.2, 0.1, 0.2], [c - 0.2, 1.0, 0.2], 0.025, 6);
        for (let j = 0; j < 4; j++) culm(g, site, r, [m + 0.4 + j * 0.6, 4.25, -0.2], [m + 0.4 + j * 0.6 + (j % 2 ? 0.2 : -0.1), C2, -0.2], 0.1, 10);
        paint(g, 0x2c48a8).bx(x - 0.3, 4.6, 0.04, x + 0.6, 5.2, 0.12, 32);
        art(g, site.img('hl-block', 0), 0.4).panel(x - 0.3, 4.6, x + 0.6, 5.2, 0.13);
        return;
      }
      plinth(a, c, FL + 0.2);
      screen(g, site, r, a, c, FL + 0.26, C2);
      if (k === 'discs') discs(g, site, c - 1.6, C2 - 1.2, 0.74);
      return;
    }
    plinth(a, c);
    const cab = k === 'cabinet' || k === 'cabinet2';
    if (cab) cabinet(g, a + 0.05);
    railing(d, cab ? a + 0.95 : a, c, SILL + 0.06, -0.18, 1.35, pitch);
    g.m(M.plaster, WHITE).bx(a, C1, -0.45, c, PAR, 0, 3, 0.85);
    g.m(M.concrete, WHITE).bx(a, PAR, -0.48, c, PAR + 0.06, 0.03, 3);
    if (k === 'cabinet') {
      g.m(M.plaster, WHITE).bx(a, PAR, -0.45, a + 1.5, C2, -0.02, 12 | 2, 0.85);
      railing(d, a + 1.5, c, PAR + 0.06, -0.2, 1.5, pitch);
    } else railing(d, a, c, PAR + 0.06, -0.2, 1.5, pitch);
    if (k === 'vents') {
      g.m(M.plaster, 0x9c9c9c).bx(a, C1 - 0.9, -2.2, a + 3.6, C1, -0.5, 4 | 32, 0.8);
      vent(g, a + 2.6, C1, 1.2); vent(g, c - 0.6, C1, 0.9);
    }
    if (k === 'cabinet') vent(g, a + 0.6, C1, 0.9);
    if (k === 'service') vent(g, c - 0.6, C1, 0.9);
  });
  // The name in raised orange letters on a white board across two bays.
  const n0 = 5 * BAY + 0.4, n1 = n0 + 10.2;
  g.m(M.paint, 0xa8a8a6).bx(n0, C1 + 0.3, 0.04, n1, C1 + 1.02, 0.16, 32);
  art(g, site.img('hl-name', 0), 0.5, 0xb8b8b8, 0.02).panel(n0, C1 + 0.3, n1, C1 + 1.02, 0.17);

  // ---- ends
  for (const east of [true, false]) {
    // `sp` maps a span measured back from the street corner into this frame.
    const e = f.at(east ? 0 : W, 0, -D / 2, east ? -Math.PI / 2 : Math.PI / 2), h = D / 2;
    g.f = e; d.f = e;
    const sp = (p: number, q: number): [number, number] => (east ? [h - q, h - p] : [p - h, q - h]);
    const OPEN = 8;
    const [oa, oc] = sp(0.3, OPEN), [wa, wc] = sp(OPEN, D), [fa, fc] = sp(0, OPEN);
    g.m(M.plaster, PALE).bx(oa, FL, -0.35, oc, SILL, 0, 8, 0.8);
    railing(d, oa, oc, SILL, -0.15, 1.2, pitch * 1.3);
    for (const y of [F1, F2, F3]) g.m(M.plaster, WHITE).bx(fa, y - 0.45, -0.5, fc, y + (y === F1 ? 0.5 : 0.05), 0.02, 0, 0.85);
    railing(d, oa, oc, F1 + 0.5, -0.15, 1.0, pitch * 1.3);
    storey(g, r, fa, fc, F2 + 0.05, F3 - 0.35, 2); storey(g, r, fa, fc, F3 + 0.05, TOP - 0.45, 4);
    inside(g, 1.3);
    g.m(M.plaster, tone(0xa0a0a0)); jamb(g, east ? oa : oc, FL, C2, -0.3, 0.5, east ? 1 : -1, 0.9, 0.8);
    outside(g);
    g.m(M.plaster, PALE).bx(wa, -0.3, -0.4, wc, TOP, 0, 8, 0.7);
    g.m(M.plaster, WHITE).bx(-h, TOP - 0.45, -0.5, h, TOP + 0.9, 0.1, 0);
    for (let k = 0; k < 3; k++) {
      const [la, lc] = sp(OPEN + 1.1 + k * 6, OPEN + 5.2 + k * 6);
      g.m(M.plaster, WHITE).bx(la - 0.2, 0.8, 0, lc + 0.2, 3.9, 0.25, 32, 0.8);
      g.m(M.louvre, 0x55585a).panel(la, 1.0, lc, 3.7, 0.26);
      g.m(M.plaster, WHITE).bx((la + lc) / 2 - 0.1, 1.0, 0.25, (la + lc) / 2 + 0.1, 3.7, 0.35, 12 | 32);
      for (const y of [F1, F2, F3]) {
        g.m(M['plaster-rough'], OLIVE).panel(la - 0.6, y + 0.6, lc + 0.6, y + 1.5, 0.02);
        room(g, la, y + 1.6, lc, y + 2.9, 0.03, ROOM.dark + (k % 2), 0.9, 5, 0.3 + k * 0.3, false, 0xc8ccd0);
        g.m(M.concrete, WHITE).bx(la - 0.2, y + 2.9, 0, lc + 0.2, y + 3.02, 0.6, 32);
        g.bx(la - 0.1, y + 1.5, 0, lc + 0.1, y + 1.6, 0.2, 32);
      }
    }
    g.m(M.plaster, WHITE);
    for (const y of [F1, F2, F3]) g.bx(wa, y - 0.45, 0, wc, y + 0.3, 0.5, 32, 0.85);
    for (let k = 0; k <= 3; k++) { const u = Math.min(D - 0.5, OPEN + k * 6), [q0, q1] = sp(u, u + 0.5); g.bx(q0, -0.3, -0.5, q1, TOP - 0.4, 0.6, 12 | 32, 0.7); }
    if (east) {
      const [ba, bc] = sp(0.0, 0.9);
      paint(g, 0x2c48a8).bx(ba, 4.6, 0.26, bc, 5.2, 0.32, 0);
      art(g, site.img('hl-block', 0), 0.4).panel(ba, 4.6, bc, 5.2, 0.33);
    }
  }
  g.f = f; d.f = f;
  outside(g); outside(d);
}
