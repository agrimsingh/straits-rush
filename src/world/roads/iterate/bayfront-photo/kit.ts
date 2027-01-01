// Modelling kit: textured surfaces, street furniture and planting with real volume.
import { G, Rng, STRIDE, Xf, add, cross, len, lerp, norm, rgb, sub, type Rect, type V } from '../../../lookdev/stretch/dress/geo';
import { MODE } from './material';

/** Layers of tiles.webp, in the order tools/roads/bayfront-photo/pack.py writes them. */
export const L = {
  clad: 0, steel: 1, mulch: 2, conc: 3, cab: 4, soffit: 5, louvre: 6, stone: 7, pave: 8, hedgeG: 9, hedgeR: 10, galv: 11, slat: 12,
  posterA: 13, posterB: 14, cover: 15, loose: 16, wall: 17, bark: 18, signs: 19, pole: 20, chevron: 21, erp: 22, plain: 23,
  redBush: 24, greenBush: 25, grass: 26, fanPalm: 27, ti: 28, lowBush: 29, croton: 30, heliconia: 31,
  fanLeaf: 32, frond: 33, broadLeaf: 34, tiLeaf: 35,
  fringeG: 36, fringeR: 37, fringeL: 38, fringeC: 39, tuftG: 40, tuftR: 41, tuftL: 42, tuftC: 43,
  areca: 44, tallBush: 45, looseBush: 46, wayfind: 47,
} as const;
export const LAYERS = 48, COLS = 6;

/** Metres per tile for the repeating layers. */
const SCALE: Record<number, number> = { [L.clad]: 1.2, [L.steel]: 1.0, [L.mulch]: 1.6, [L.conc]: 2.2, [L.soffit]: 3.0, [L.louvre]: 1.2, [L.stone]: 1.8, [L.pave]: 4.8, [L.hedgeG]: 1.3, [L.hedgeR]: 1.3, [L.galv]: 1.2, [L.slat]: 0.8, [L.cover]: 1.6, [L.loose]: 1.1, [L.wall]: 3.0, [L.bark]: 1.2 };

const cell = (x0: number, y0: number, x1: number, y1: number): Rect => [x0 / 512, 1 - y1 / 512, x1 / 512, 1 - y0 / 512];
export const SIGN = {
  name: cell(40, 2, 472, 62), left: cell(4, 68, 124, 188), noEntry: cell(132, 68, 252, 188), warn: cell(260, 68, 380, 188), uturn: cell(388, 68, 508, 188),
  board: cell(2, 194, 510, 318), table: cell(2, 322, 254, 510), led: cell(258, 322, 510, 510),
  erp: cell(2, 2, 510, 254), erpWarn: cell(100, 258, 412, 510),
};
const FULL: Rect = [0, 0, 1, 1];

export class Pen extends G {
  private k = 1;
  override vw(p: V, n: V, u: number, v: number, ao = 1) { return super.vw(p, n, u * this.k, v * this.k, ao); }
  /** Repeating photographic surface. */
  tex(layer: number, hex = 0xffffff, gloss = 0.1, mode: number = MODE.solid) {
    this.m(layer, hex, 0, gloss); this.enc = mode; this.k = 1 / (SCALE[layer] ?? 1); return this;
  }
  tint(layer: number, c: V, gloss = 0.1, mode: number = MODE.solid) { this.tex(layer, 0xffffff, gloss, mode); this.col = c; return this; }
  override metal(hex = 0xffffff, gloss = 0.6) { return this.tex(L.steel, hex, gloss, MODE.metal); }
  override flat(hex: number, gloss = 0.1) { return this.tex(L.plain, hex, gloss); }
  override glow(hex: number, em: number) { this.m(L.plain, hex, em, 0); this.enc = MODE.glow; this.k = 1; return this; }
  /** One picture stretched over each face. */
  pic(layer: number, r: Rect = FULL, em = 0, gloss = 0.2, hex = 0xffffff) { this.img(r, em, layer, hex); this.par = gloss; this.enc = MODE.solid; this.k = 1; return this; }
  cut(layer: number, c: V = [1, 1, 1]) { this.m(layer, 0xffffff, 0, 0); this.col = c; this.enc = MODE.cut; this.k = 1; return this; }
  raw(layer: number, c: V, gloss = 0, mode: number = MODE.solid) { this.m(layer, 0xffffff, 0, gloss); this.col = c; this.enc = mode; this.k = 1; return this; }

  /** Subdivided face in the current frame, so baked light varies across it. */
  face(a: V, b: V, c: V, d: V, step = 1, ao0 = 1, ao1 = 1) {
    const w = len(sub(b, a)), h = len(sub(d, a)), nu = Math.max(1, Math.ceil(w / step - 0.01)), nv = Math.max(1, Math.ceil(h / step - 0.01));
    const n = norm(cross(sub(b, a), sub(d, a))), base = this.b.n;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = lerp(lerp(a, b, i / nu), lerp(d, c, i / nu), j / nv);
      this.v(p[0], p[1], p[2], n[0], n[1], n[2], (w * i) / nu, (h * j) / nv, ao0 + (ao1 - ao0) * (j / nv));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = base + j * (nu + 1) + i; this.quadIdx(q, q + 1, q + nu + 2, q + nu + 1); }
  }
  /** Box with subdivided faces. */
  slab(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, step = 1, skip = 0, ao0 = 1) {
    if (!(skip & 16)) this.face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], step, ao0);
    if (!(skip & 32)) this.face([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], step, ao0);
    if (!(skip & 1)) this.face([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], step, ao0);
    if (!(skip & 2)) this.face([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], step, ao0);
    if (!(skip & 4)) this.face([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], step * 2);
    if (!(skip & 8)) this.face([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], step);
  }
  /** Cantilever arm tapering from depth d0 at z0 to d1 at z1, its top at y. */
  arm(x: number, w: number, y: number, z0: number, d0: number, z1: number, d1: number) {
    const a = x - w / 2, b = x + w / 2;
    const [p, q, dp, dq] = z1 > z0 ? [z0, z1, d0, d1] : [z1, z0, d1, d0];
    this.quad([b, y - dq, q], [b, y - dp, p], [b, y, p], [b, y, q], 0.95, 0.75);
    this.quad([a, y - dp, p], [a, y - dq, q], [a, y, q], [a, y, p], 0.95, 0.75);
    this.quad([a, y - dp, p], [b, y - dp, p], [b, y - dq, q], [a, y - dq, q], 0.85, 0.85);
  }
  /** Picture on a panel with a solid body behind it. */
  plate(layer: number, r: Rect, x0: number, y0: number, x1: number, y1: number, z: number, depth: number, em = 0, body = 0x8a8c8e) {
    this.tex(L.galv, body, 0.3, MODE.metal).bx(x0, y0, z - depth, x1, y1, z, 16);
    this.pic(layer, r, em).panel(x0, y0, x1, y1, z);
  }
}

// ---------- furniture, in the current frame with +z toward the road ----------

export function bollard(g: Pen, x: number, z: number, chevron = true) {
  g.tex(L.galv, 0xb8bcc0, 0.5, MODE.metal).lathe(x, -0.1, z, [[0.085, 0], [0.085, 0.62]], 8);
  if (chevron) g.raw(L.chevron, [1, 1, 1], 0.3).lathe(x, 0.52, z, [[0.088, 0], [0.088, 0.3]], 8, { unit: true });
  else g.lathe(x, 0.52, z, [[0.085, 0], [0.085, 0.3]], 8);
  g.tex(L.galv, 0xa0a4a8, 0.5, MODE.metal).lathe(x, 0.82, z, [[0.088, 0], [0.085, 0.06], [0.06, 0.11], [0, 0.13]], 8);
}

export function bench(g: Pen, x: number, z: number, w = 1.8) {
  g.metal(0xd0d4d8, 0.8);
  for (let i = 0; i < 4; i++) g.bx(x - w / 2, 0.42, z - 0.2 + i * 0.105, x + w / 2, 0.46, z - 0.115 + i * 0.105, 8);
  g.bx(x - w / 2 + 0.1, 0.36, z - 0.04, x + w / 2 - 0.1, 0.42, z + 0.04);
  for (const s of [-1, 1]) { g.cyl(x + s * (w / 2 - 0.3), 0, z, 0.045, 0.38, 6, 0.045, false); g.cyl(x + s * (w / 2 - 0.3), 0, z, 0.1, 0.02, 6); }
  for (const s of [-0.3, 0.3]) g.tube([[x + s, 0.46, z - 0.15], [x + s, 0.62, z - 0.12], [x + s, 0.62, z + 0.1], [x + s, 0.46, z + 0.14]], 0.015, 4);
}

export function cabinet(g: Pen, x: number, z: number, w = 1.2, h = 1.3, d = 0.5) {
  g.tex(L.conc).cbox(x, -0.2, z, w + 0.16, 0.38, d + 0.16, 0.03, 0.6);
  g.tex(L.galv, 0xc4c8c4, 0.3).bx(x - w / 2, 0.18, z - d / 2, x + w / 2, 0.18 + h, z + d / 2, 8 | 16, 0.7);
  g.pic(L.cab).panel(x - w / 2, 0.18, x + w / 2, 0.18 + h, z + d / 2, 0.75);
  // Proud door leaves, hinges and a drip cap give the face depth.
  g.tex(L.galv, 0xb0b4b0, 0.3);
  g.cbox(x, 0.18 + h, z, w + 0.08, 0.07, d + 0.08, 0.02);
  g.bx(x - 0.015, 0.25, z + d / 2, x + 0.015, 0.12 + h, z + d / 2 + 0.02, 32);
  for (const s of [-1, 1]) for (const y of [0.4, h - 0.1]) g.bx(x + s * (w / 2 - 0.04) - 0.02, y, z + d / 2, x + s * (w / 2 - 0.04) + 0.02, y + 0.12, z + d / 2 + 0.03, 32);
  g.flat(0x202020).bx(x + 0.05, 0.18 + h * 0.5, z + d / 2, x + 0.1, 0.18 + h * 0.5 + 0.16, z + d / 2 + 0.04, 32);
}

export function bin(g: Pen, x: number, z: number) {
  g.metal(0xc0c4c8, 0.7).lathe(x, 0, z, [[0.24, 0], [0.26, 0.05], [0.26, 0.8]], 10, { ao: (t) => 0.6 + 0.4 * t });
  g.flat(0x2c5a3a, 0.4).lathe(x, 0.8, z, [[0.27, 0], [0.27, 0.08], [0.2, 0.16], [0.12, 0.17]], 10);
  g.flat(0x111111).lathe(x, 0.8, z, [[0.12, 0.17], [0, 0.12]], 10);
}

export function busPole(g: Pen, x: number, z: number) {
  g.tex(L.galv, 0xc0c4c8, 0.4, MODE.metal).bx(x - 0.05, 0, z - 0.05, x + 0.05, 1.2, z + 0.05, 12);
  g.bx(x - 0.3, 1.1, z - 0.05, x + 0.3, 3.0, z + 0.05, 48);
  g.pic(L.pole, FULL, 0.12).panel(x - 0.3, 1.1, x + 0.3, 3.0, z + 0.05);
  g.back(x - 0.3, 1.1, x + 0.3, 3.0, z - 0.05);
}

/** Backlit advertising case, pictures on both faces. */
export function lightbox(g: Pen, x: number, z: number, a: number, b: number) {
  const w = 0.62, y0 = 0.35, y1 = 2.25, d = 0.09;
  g.metal(0x8a8e92, 0.5);
  for (const s of [-1, 1]) g.bx(x + s * w - 0.05, 0, z - d, x + s * w + 0.05, y1 + 0.08, z + d, 8);
  g.bx(x - w, y1, z - d, x + w, y1 + 0.1, z + d); g.bx(x - w, y0 - 0.1, z - d, x + w, y0, z + d);
  g.pic(a, FULL, 0.7, 0.6).panel(x - w + 0.05, y0, x + w - 0.05, y1, z + 0.05);
  g.pic(b, FULL, 0.7, 0.6).back(x - w + 0.05, y0, x + w - 0.05, y1, z - 0.05);
}

export function roadSign(g: Pen, r: Rect, h = 2.3) {
  g.tex(L.galv, 0xc0c4c8, 0.4, MODE.metal).cyl(0, -0.2, 0, 0.04, h + 0.5, 6);
  g.in(g.f.tilt(0, h, -0.05, Math.PI / 2), () => g.cyl(0, 0, 0, 0.36, 0.03, 14));
  g.pic(L.signs, r, 0.1, 0.3).disc(0, h, -0.015, 0.36, 14);
  g.pic(L.signs, SIGN.table).panel(-0.25, h - 0.75, 0.25, h - 0.45, -0.02);
}

export function directionBoard(g: Pen, w = 3.2, h = 1.5, y = 2.4) {
  g.tex(L.galv, 0xb8bcc0, 0.4, MODE.metal);
  for (const s of [-1, 1]) { g.bx(s * w * 0.32 - 0.06, -0.2, -0.16, s * w * 0.32 + 0.06, y + h - 0.1, -0.04, 8); g.bx(-w / 2 + 0.1, y + h / 2 + s * h * 0.3 - 0.03, -0.06, w / 2 - 0.1, y + h / 2 + s * h * 0.3 + 0.03, -0.02); }
  g.plate(L.signs, SIGN.board, -w / 2, y, w / 2, y + h, 0, 0.04, 0.2);
}

/** Dark wayfinding board of four slats on two posts. */
export function wayfinding(g: Pen, w = 2.6, h = 2.2, y = 2.3) {
  g.tex(L.galv, 0xa8acb0, 0.4, MODE.metal);
  for (const s of [-1, 1]) g.bx(s * w * 0.3 - 0.08, -0.2, -0.14, s * w * 0.3 + 0.08, y + h + 0.5, 0.02, 8);
  g.tex(L.galv, 0x3a3c40, 0.3).bx(-w / 2, y + h + 0.05, -0.04, w / 2, y + h + 0.55, 0.1);
  for (let i = 0; i < 4; i++) {
    const y1 = y + h - (i * h) / 4, y0 = y1 - h / 4 + 0.06;
    g.plate(L.wayfind, [0.01, 1 - (i + 1) / 4 + 0.005, 0.99, 1 - i / 4 - 0.02], -w / 2, y0, w / 2, y1, 0.1, 0.1, 0.22, 0x3a3c40);
  }
}

/** Stainless pedestrian railing along a world polyline. */
export function railing(g: Pen, pts: V[], h = 1.05) {
  g.metal(0xc8ccd0, 0.8);
  g.tubeW(pts.map((p) => add(p, [0, h, 0])), 0.035, 6);
  g.tubeW(pts.map((p) => add(p, [0, 0.2, 0])), 0.02, 4);
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.round(len(sub(b, a)) / 2));
    for (let k = 0; k <= n; k++) {
      if (k === n && i + 2 < pts.length) continue;
      const p = lerp(a, b, k / n); g.barW(add(p, [0, -0.2, 0]), add(p, [0, h, 0]), 0.06);
      if (k < n) for (let j = 1; j < 8; j++) { const q = lerp(a, b, (k + j / 8) / n); g.barW(add(q, [0, 0.2, 0]), add(q, [0, h - 0.12, 0]), 0.022); }
    }
  }
  g.tubeW(pts.map((p) => add(p, [0, h - 0.12, 0])), 0.02, 4);
}

/** W-beam guard rail along a world polyline; `side` is the offset direction of its face. */
export function guardRail(g: Pen, pts: V[], side: V) {
  const prof: [number, number][] = [[0, 0.45], [0.08, 0.52], [0.02, 0.6], [0.08, 0.68], [0, 0.75]];
  g.tex(L.galv, 0xd0d4d8, 0.6, MODE.metal);
  const at = (p: V, k: number) => add(add(p, side, 0.12 + prof[k][0]), [0, prof[k][1], 0]);
  for (let i = 0; i + 1 < pts.length; i++) {
    for (let k = 0; k < 4; k++) g.quadW(at(pts[i], k), at(pts[i + 1], k), at(pts[i + 1], k + 1), at(pts[i], k + 1), k % 2 ? 1 : 0.7, k % 2 ? 0.7 : 1);
    const n = Math.max(1, Math.round(len(sub(pts[i + 1], pts[i])) / 2));
    for (let j = 0; j <= n; j++) { const p = lerp(pts[i], pts[i + 1], j / n); g.barW(add(p, [0, -0.2, 0]), add(p, [0, 0.72, 0]), 0.12, 0.1); g.barW(add(p, [0, 0.6, 0]), add(add(p, side, 0.14), [0, 0.6, 0]), 0.1, 0.2); }
  }
}

// ---------- planting ----------

export interface Foliage { core: number; fringe: number; tuft: number; bush: number; /** True when `fringe` is a whole photographed hedge face. */ face?: boolean }
export const RED: Foliage = { core: L.hedgeR, fringe: L.fringeR, tuft: L.tuftR, bush: L.redBush, face: true };
export const GREEN: Foliage = { core: L.hedgeG, fringe: L.fringeG, tuft: L.tuftG, bush: L.greenBush, face: true };
export const LOOSE: Foliage = { core: L.loose, fringe: L.fringeL, tuft: L.tuftL, bush: L.greenBush };
export const WINE: Foliage = { core: L.loose, fringe: L.fringeL, tuft: L.tuftL, bush: L.looseBush };
export const COVER: Foliage = { core: L.cover, fringe: L.fringeC, tuft: L.tuftC, bush: L.lowBush };
export const TALL: Foliage = { core: L.hedgeG, fringe: L.fringeG, tuft: L.tuftG, bush: L.tallBush };

const vary = (r: Rng, k = 1): V => { const v = r.r(0.85, 1.15) * k; return [v * r.r(0.95, 1.08), v, v * r.r(0.9, 1.02)]; };

/** Polyline resampled every `step` metres, with a sideways vector at each station. */
export interface St { p: V; n: V; w: number; u: number }
export function stations(pts: V[], ws: number[], step: number): St[] {
  const acc = [0]; for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
  const tot = acc[acc.length - 1], n = Math.max(1, Math.round(tot / step)), out: St[] = [];
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const u = (tot * i) / n; while (k < pts.length - 2 && acc[k + 1] < u) k++;
    const t = Math.min(1, (u - acc[k]) / (acc[k + 1] - acc[k] || 1));
    out.push({ p: lerp(pts[k], pts[k + 1], t), n: [0, 0, 0], w: ws[k] + (ws[k + 1] - ws[k]) * t, u });
  }
  out.forEach((s, i) => { const d = sub(out[Math.min(n, i + 1)].p, out[Math.max(0, i - 1)].p), l = Math.hypot(d[0], d[2]) || 1; s.n = [-d[2] / l, 0, d[0] / l]; });
  return out;
}
export const off = (s: St, o: number, h = 0): V => [s.p[0] + s.n[0] * o, s.p[1] + h, s.p[2] + s.n[2] * o];

/** Floor of a bed: shaded soil at the rim, ground cover within. */
export function soil(g: Pen, st: St[], lift = 0.06) {
  g.tex(L.mulch, 0xffffff, 0);
  const base = g.b.n, cols = [-0.5, -0.44, 0, 0.44, 0.5], hs = [-0.08, lift, lift * 1.8, lift, -0.08];
  for (const s of st) cols.forEach((c, j) => g.vw(off(s, c * s.w, hs[j]), [0, 1, 0], s.u, c * s.w, j === 2 ? 0.6 : 0.9));
  for (let i = 0; i + 1 < st.length; i++) for (let j = 0; j < 4; j++) { const a = base + i * 5 + j; g.quadIdx(a, a + 1, a + 6, a + 5); }
}

/** Low rendered planter wall with a coping around a bed `h` high. */
export function planter(g: Pen, st: St[], h: number) {
  g.tex(L.wall, 0xc8c4bc, 0.1);
  for (const sg of [-1, 1]) sweep(g, st, (s) => { const e = sg * (s.w / 2); return [[e, -h - 0.3, sg, 0, 0.6, 0], [e, -0.06, sg, 0, 1, h + 0.24]]; }, (s) => s.u);
  for (const i of [0, st.length - 1]) {
    const s = st[i], a = off(s, -s.w / 2), b = off(s, s.w / 2);
    g.quadW(add(a, [0, -h - 0.3, 0]), add(b, [0, -h - 0.3, 0]), add(b, [0, -0.06, 0]), add(a, [0, -0.06, 0]), 0.6, 1);
  }
  g.tex(L.conc, 0xd8d4cc, 0.2);
  for (const sg of [-1, 1]) sweep(g, st, (s) => { const e = sg * (s.w / 2); return [[e + sg * 0.04, -0.07, sg, 0, 0.9, 0], [e + sg * 0.04, 0.03, sg * 0.5, 1, 1.1, 0.1], [e - sg * 0.2, 0.03, 0, 1, 1.1, 0.34], [e - sg * 0.2, -0.1, -sg, 0, 0.7, 0.47]]; }, (s) => s.u);
}

/** Strip swept along stations through a profile of [offset, height, normal out, normal up, ao, v]. */
function sweep(g: Pen, st: St[], prof: (s: St, i: number) => number[][], u: (s: St) => number) {
  const base = g.b.n; let m = 0;
  st.forEach((s, i) => {
    const P = prof(s, i); m = P.length;
    for (const [o, y, no, nu, ao, v] of P) g.vw(off(s, o, y), norm([s.n[0] * no, nu, s.n[2] * no]), u(s), v, ao);
  });
  for (let i = 0; i + 1 < st.length; i++) for (let j = 0; j + 1 < m; j++) { const a = base + i * m + j; g.quadIdx(a, a + 1, a + m + 1, a + m); }
  return base;
}

/** Hedge or massed planting swept along stations: a lumpy body inside photographed leafy faces. */
export function hedge(g: Pen, st: St[], f: Foliage, o: number, w: number, h: number, r: Rng, rough = 0.06) {
  if (st.length < 2) return;
  const c = vary(r), tot = st[st.length - 1].u - st[0].u, ph = r.r(0, 9);
  const taper = (s: St) => 0.6 + 0.4 * Math.min(1, Math.min(s.u - st[0].u, st[0].u + tot - s.u) / 0.8);
  const jit = st.map(() => r.r(-1, 1) * rough);
  const top = (s: St, i: number) => h * (1 + rough * 1.2 * Math.sin(s.u * 0.9 + ph) + rough * 0.7 * Math.sin(s.u * 2.3 + ph * 2) + jit[i] * 0.6) * (0.75 + 0.25 * taper(s));
  const half = (s: St, i: number) => (w * taper(s) * (1 + jit[i] * 0.8)) / 2;
  // Body, held inside the faces.
  const P = [[-0.8, -0.1, -1, 0.1, 0.5], [-0.9, 0.5, -1, 0.3, 0.8], [-0.7, 0.86, -0.5, 0.9, 1], [0, 0.93, 0, 1, 1.05], [0.7, 0.86, 0.5, 0.9, 1], [0.9, 0.5, 1, 0.3, 0.8], [0.8, -0.1, 1, 0.1, 0.5]];
  g.tex(f.core, 0xffffff, 0, MODE.leaf); g.col = [c[0] * 0.95, c[1] * 0.95, c[2] * 0.95];
  const base = sweep(g, st, (s, i) => { let v = 0; return P.map(([a, b, no, nu, ao], j) => { if (j) v += Math.hypot(((a - P[j - 1][0]) * w) / 2, (b - P[j - 1][1]) * h); return [o + a * half(s, i), b * top(s, i), no, nu, ao, v]; }); }, (s) => s.u + ph);
  for (const i of [0, st.length - 1]) {
    const s = st[i], e = st[i ? i - 1 : 1], n = norm(sub(s.p, e.p)), m = g.vw(off(s, o, h * 0.4), n, 0, 0, 0.7);
    for (let j = 0; j < 6; j++) g.b.tri(m, base + i * 7 + j, base + i * 7 + j + 1);
  }
  g.cut(f.fringe, c);
  const tile = f.face ? Math.max(1.3, h * 1.7) : 1.2;
  for (const sg of [-1, 1]) {
    // Outer face bulging at mid height and curling in over the crown.
    if (f.face) sweep(g, st, (s, i) => { const H = top(s, i), W = half(s, i); return [[o + sg * W * 0.95, -0.05, sg, 0.2, 0.6, 0.01], [o + sg * (W + 0.06), H * 0.55, sg, 0.5, 0.95, 0.55], [o + sg * (W - 0.1), H * 1.06, sg * 0.6, 1, 1.1, 0.99]]; }, (s) => (s.u + ph + sg) / tile);
    else sweep(g, st, (s, i) => { const H = top(s, i), W = half(s, i); return [[o + sg * W * 0.92, H * 0.35, sg, 0.3, 0.7, 0.05], [o + sg * (W + 0.04), H * 1.12, sg * 0.6, 1, 1.1, 0.8]]; }, (s) => (s.u + ph + sg) / tile);
  }
  // Tufts lying over the crown break its outline from above.
  g.cut(f.tuft, c);
  for (let i = 0; i < st.length; i += 1) {
    if (i % 2 && w < 1.2) continue;
    const s = st[i], q = off(s, o + r.r(-0.3, 0.3) * w, top(s, i) * 0.95), k = Math.min(0.9, w * 0.55 + 0.2) * r.r(0.8, 1.2), a = r.r(0, 6.28), ca = Math.cos(a) * k, sa = Math.sin(a) * k, t = r.r(-0.12, 0.12);
    const b = g.vw([q[0] - ca + sa, q[1] + t, q[2] - sa - ca], [0, 1, 0], 0.02, 0.02);
    g.vw([q[0] + ca + sa, q[1] + 0.05, q[2] + sa - ca], [0, 1, 0], 0.98, 0.02); g.vw([q[0] + ca - sa, q[1] - t, q[2] + sa + ca], [0, 1, 0], 0.98, 0.98); g.vw([q[0] - ca - sa, q[1] + 0.05, q[2] - sa + ca], [0, 1, 0], 0.02, 0.98);
    g.quadIdx(b, b + 1, b + 2, b + 3);
  }
}

/** Curved leaf shell: a bent grid around `c`, facing `dir`. */
function shell(g: Pen, c: V, dir: V, w: number, h: number, bend: number, lean: number, centre: V, nu = 3, nv = 2, ao0 = 0.5, flip = false) {
  const side: V = [-dir[2], 0, dir[0]], base = g.b.n;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, x = (u - 0.5) * w, back = -bend * (u - 0.5) ** 2 * 4 * w + lean * (v - 0.3) * h;
    const p: V = [c[0] + side[0] * x + dir[0] * back, c[1] + v * h, c[2] + side[2] * x + dir[2] * back];
    const n = norm([p[0] - centre[0], (p[1] - centre[1]) * 1.2 + 0.35 * h, p[2] - centre[2]]);
    g.vw(p, n, 0.01 + (flip ? 1 - u : u) * 0.98, 0.01 + v * 0.98, ao0 + (1.05 - ao0) * Math.min(1, v * 1.3));
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i; g.quadIdx(a, a + 1, a + nu + 2, a + nu + 1); }
}

/** Lumpy dome of foliage. */
export function mound(g: Pen, p: V, rx: number, h: number, rz: number, f: Foliage, r: Rng, c: V, n = 6) {
  g.tex(f.core, 0xffffff, 0, MODE.leaf); g.col = c;
  const base = g.b.n, rings = 2, a0 = r.r(0, 6), jit = Array.from({ length: n }, () => r.r(0.8, 1.15)), u0 = r.r(0, 5);
  for (let j = 0; j <= rings; j++) {
    const t = j / rings, el = -0.1 + t * 1.6, cr = Math.cos(el), y = Math.sin(el);
    for (let i = 0; i <= n; i++) {
      const a = a0 + (i / n) * Math.PI * 2, k = jit[i % n] * (j === rings ? 0 : 1), cx = Math.cos(a), cz = Math.sin(a);
      g.vw([p[0] + cx * cr * rx * k, p[1] + h * (0.1 + 0.9 * y), p[2] + cz * cr * rz * k], norm([cx * cr, y + 0.3, cz * cr]), u0 + (i / n) * rx * 5, t * h * 1.4, 0.45 + 0.55 * t);
    }
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < n; i++) { const a = base + j * (n + 1) + i; g.quadIdx(a, a + n + 1, a + n + 2, a + 1); }
}

/** Shrub: a small solid core wrapped in curved leaf shells. */
export function shrub(g: Pen, p: V, w: number, h: number, f: Foliage, r: Rng, detail = true) {
  const c = vary(r);
  mound(g, p, w * 0.3, h * 0.7, w * 0.3, f, r, [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7], 5);
  g.cut(f.bush, c);
  const a0 = r.r(0, 6.28), centre: V = [p[0], p[1] + h * 0.25, p[2]], n = detail ? 4 : 3;
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2 + r.r(-0.3, 0.3), d: V = [Math.cos(a), 0, Math.sin(a)];
    shell(g, add([p[0], p[1] - 0.05, p[2]], d, w * 0.26), d, w * r.r(1.0, 1.2), h * r.r(0.95, 1.15), 0.35, -0.1, centre, 2, 2, 0.7, r.p(0.5));
  }
}

/** Plant with an open crown, built from curved shells crossing through its middle. */
export function bush(g: Pen, p: V, w: number, h: number, layer: number, r: Rng, n = 4) {
  g.cut(layer, vary(r, layer === L.heliconia ? 0.7 : 0.62));
  const a0 = r.r(0, 6.28), centre: V = [p[0], p[1] + h * 0.2, p[2]];
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2 + r.r(-0.25, 0.25), d: V = [Math.cos(a), 0, Math.sin(a)];
    shell(g, add([p[0], p[1] - 0.05, p[2]], d, w * 0.16), d, w * r.r(0.9, 1.1), h * r.r(0.9, 1.1), 0.3, 0.12, centre, 2, 2, 0.7, r.p(0.5));
  }
}

/** One arching leaf, folded along its midrib. */
export function leaf(g: Pen, p: V, az: number, el: number, length: number, width: number, droop: number, segs = 3, fold = 0.18, roll = 0) {
  const d: V = [Math.cos(az), 0, Math.sin(az)], base = g.b.n;
  let q = p, a = el;
  for (let j = 0; j <= segs; j++) {
    const t = j / segs, fw: V = [d[0] * Math.cos(a), Math.sin(a), d[2] * Math.cos(a)];
    const s0: V = [-d[2], 0, d[0]], u0 = cross(s0, fw);
    const s = norm(add([s0[0] * Math.cos(roll), 0, s0[2] * Math.cos(roll)], u0, Math.sin(roll))), up = cross(s, fw);
    for (let i = -1; i <= 1; i++) {
      const e = add(add(q, s, (i * width) / 2), up, -Math.abs(i) * fold * width);
      g.vw(e, norm(add(add(add([0, 0.7, 0], d, 0.7), s, i * 0.4), up, 0.4)), 0.5 + i * 0.49, 0.01 + t * 0.98, 0.7 + 0.4 * Math.min(1, t * 1.6));
    }
    q = add(q, fw, length / segs); a -= droop / segs;
  }
  for (let j = 0; j < segs; j++) for (let i = 0; i < 2; i++) { const b = base + j * 3 + i; g.quadIdx(b, b + 1, b + 4, b + 3); }
}

/** Clump of arching leaves: cordyline or a young palm. */
export function clump(g: Pen, p: V, h: number, kind: 'ti' | 'frond', r: Rng, n = 10) {
  g.cut(kind === 'ti' ? L.tiLeaf : L.frond, vary(r));
  const a0 = r.r(0, 6);
  for (let i = 0; i < n; i++) {
    const inner = i / n, el = 0.7 + inner * 0.7 + r.r(-0.1, 0.1), ln = h * r.r(0.8, 1.15);
    leaf(g, [p[0] + r.r(-0.1, 0.1), p[1] - 0.05, p[2] + r.r(-0.1, 0.1)], a0 + i * 2.4, el, ln, ln * (kind === 'ti' ? 0.2 : 0.45), 1.0 - inner * 0.5, 3);
  }
}

/** Tuft of ornamental grass built from splayed, curved shells. */
export function grass(g: Pen, p: V, h: number, r: Rng) {
  g.cut(L.grass, vary(r, 0.7));
  const a0 = r.r(0, 6);
  for (let i = 0; i < 4; i++) {
    const a = a0 + i * 1.5708, d: V = [Math.cos(a), 0, Math.sin(a)];
    shell(g, add(p, d, h * 0.12), d, h * 0.9, h * r.r(0.85, 1.1), 0.25, 0.3, p, 2, 2, 0.7);
  }
}

/** Silver fan palm: a stout trunk under a round crown of stiff fans on long stalks. */
export function palm(g: Pen, p: V, h: number, size: number, r: Rng) {
  const top: V = [p[0] + r.r(-0.1, 0.1), p[1] + h, p[2] + r.r(-0.1, 0.1)], rad = 0.16 + size * 0.06;
  g.tex(L.bark, 0xb8b0a8, 0).tubeW([[p[0], p[1] - 0.2, p[2]], lerp(p, top, 0.5), top], (t) => rad * (1.2 - 0.3 * t), 7);
  const n = size > 2 ? 22 : 14, a0 = r.r(0, 6), c = vary(r, 1.15);
  const fans: { q: V; az: number; el: number; ln: number }[] = [];
  g.tex(L.bark, 0x8c9488, 0);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), az = a0 + i * 2.4, el = -0.55 + t * 1.85 + r.r(-0.1, 0.1), st = size * r.r(0.3, 0.42);
    const q: V = [top[0] + Math.cos(az) * Math.cos(el) * st, top[1] + Math.sin(el) * st, top[2] + Math.sin(az) * Math.cos(el) * st];
    g.barW(top, q, 0.05);
    fans.push({ q, az, el, ln: size * r.r(0.72, 0.88) });
  }
  g.cut(L.fanLeaf, c);
  for (const f of fans) leaf(g, f.q, f.az, f.el + 0.15, f.ln, f.ln * 1.05, 0.35, 2, -0.16, r.r(-0.7, 0.7));
}

export { G, Rng, STRIDE, Xf, add, cross, len, lerp, norm, rgb, sub, type V };
