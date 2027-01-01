import type { V3 } from '../../kit/batch';
import { R, type Cell } from './atlas';
import type { B } from './ctx';
import { FRONT, LIVE, REAR } from './frame';
import { bbox, cbox, face, G, M, orb, P, panel, pipe, S } from './geo';
import * as L from './layout';
import { cartouche, FRIEZE, friezeTile, onColumn, tallPanel } from './relief';

export const ART = S(0xffffff, 0.6, P.atlas, 0.25);
export const GILT = S(0xffffff, 0.42, P.atlas, 0.6);
export const CUT = S(0xffffff, 0.42, P.cut, 0.6);
export const LAMP = S(0xffe6c4, 0.5, P.plain, 0, 6);
const FLOOR = S(0x1e2620, 0.16, P.floor);

/** Repeat an atlas cell along a strip in local XY. */
export function strip(g: G, c: Cell, x0: number, x1: number, y: number, h: number, aspect: number, z = 0) {
  const n = Math.max(1, Math.round((x1 - x0) / (h * aspect))), w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) panel(g, i % 2 ? R(c, 1, 0, 0, 1) : R(c), x0 + i * w, y, w, h, z);
}

/** Wall quad in local XY facing +Z. */
const wall = (g: G, x0: number, x1: number, y0: number, y1: number, z = 0) => g.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]);

/** Bracket set projecting toward +Z. */
export function bracket(g: G, s = 1) {
  g.use(M.red);
  g.cube(0, 0, 0.08 * s, 0.3 * s, 0.14 * s, 0.2 * s, 'zY');
  for (let i = 0; i < 3; i++) {
    const y = (0.14 + i * 0.16) * s, w = (0.6 + i * 0.35) * s, d = (0.3 + i * 0.22) * s;
    g.use(M.red); g.cube(0, y, d / 2, 0.14 * s, 0.12 * s, d, 'zY'); g.cube(0, y + 0.04 * s, d - 0.08 * s, w, 0.1 * s, 0.12 * s, 'Y');
    g.use(M.gold);
    for (const k of [-1, 1]) g.cube((k * (w - 0.12 * s)) / 2, y + 0.12 * s, d - 0.08 * s, 0.16 * s, 0.08 * s, 0.16 * s, 'Y');
    g.cube(0, y + 0.02 * s, d, 0.16 * s, 0.1 * s, 0.04 * s, 'z');
  }
}

const carts = new Map<string, G>();
function cart(s: number, tall = 0) { const k = s + ':' + tall; let g = carts.get(k); if (!g) { g = new G(); if (tall) tallPanel(g, s, tall); else cartouche(g, s, s * 1.2); carts.set(k, g); } return g; }

export function column(b: B, x: number, z: number, r: number, y0: number, y1: number, face = 0, rich = true) {
  const g = b.a, big = r > 0.45;
  g.use(M.red).lathe(x, y0, z, [[r, 0], [r * 0.97, y1 - y0]], 20);
  g.use(S(0x3a3430, 0.4, P.stone)).lathe(x, y0, z, [[r * 1.3, 0], [r * 1.3, 0.12], [r * 1.15, 0.2], [r * 1.12, 0.3], [r, 0.36]], 20);
  // gilded collars at foot and head
  const band = big ? 0.35 : 0.25;
  g.use(S(0xa88448, 0.4, P.carve, 0.8));
  g.lathe(x, y0, z, [[r * 1.03, 0.36], [r * 1.03, 0.36 + band], [r, 0.38 + band]], 20);
  g.lathe(x, y1, z, [[r, -0.16 - band], [r * 1.02, -0.14 - band], [r * 1.02, -0.14], [r, -0.12]], 20);
  g.use(M.gold);
  for (const y of [y0 + 0.36 + band, y1 - 0.16 - band]) g.lathe(x, y, z, [[r * 1.05, -0.03], [r * 1.05, 0.03]], 20);
  if (!rich) return;
  const H = y1 - y0, mid = y0 + H * 0.52, tw = big ? 0.8 : 0.5, th = big ? 2.1 : 1.0, sm = big ? 0.46 : 0.3;
  b.d.push(x, 0, z, face);
  for (const a of big ? [0, 1.9, -1.9] : [0]) {
    onColumn(b.d, cart(tw, th), r, a, mid);
    const off = th / 2 + sm * 0.8;
    if (big) { onColumn(b.d, cart(sm), r, a, mid + off); onColumn(b.d, cart(sm), r, a, mid - off); }
  }
  b.d.pop();
}

function railing(g: G, x0: number, x1: number, y: number, z: number) {
  g.use(M.redDeep);
  const n = Math.max(1, Math.round((x1 - x0) / 1.6)), w = (x1 - x0) / n;
  g.box(x0, y + 0.92, z - 0.05, x1, y + 1.0, z + 0.05); g.box(x0, y + 0.12, z - 0.04, x1, y + 0.2, z + 0.04); g.box(x0, y + 0.74, z - 0.03, x1, y + 0.79, z + 0.03);
  for (let i = 0; i <= n; i++) { g.use(M.redDeep).cube(x0 + i * w, y, z, 0.1, 1.08, 0.1, 'y'); g.use(M.gold).cube(x0 + i * w, y + 1.08, z, 0.08, 0.06, 0.08, 'y'); }
  g.use(M.redDeep);
  for (let i = 0; i < n; i++) {
    const c = x0 + (i + 0.5) * w, q = w / 2 - 0.05;
    for (const k of [-1, 1]) {
      g.box(c + k * q * 0.55 - 0.02, y + 0.2, z - 0.02, c + k * q * 0.55 + 0.02, y + 0.74, z + 0.02, 'yY');
      g.box(c + k * q * 0.8 - 0.02, y + 0.79, z - 0.02, c + k * q * 0.8 + 0.02, y + 0.92, z + 0.02, 'yY');
    }
    g.box(c - q * 0.55, y + 0.45, z - 0.02, c + q * 0.55, y + 0.49, z + 0.02);
    g.box(c - 0.02, y + 0.2, z - 0.02, c + 0.02, y + 0.45, z + 0.02, 'yY');
    g.box(c - q, y + 0.6, z - 0.02, c - q * 0.55, y + 0.64, z + 0.02); g.box(c + q * 0.55, y + 0.6, z - 0.02, c + q, y + 0.64, z + 0.02);
  }
}

/** Gallery edge along local X, facing +Z into the hall. */
function galleryEdge(b: B, len: number, depth: number, e: { x: number; z: number; ry: number }, tile: (x: number, y: number, z: number, ry: number, s: number) => void) {
  const { a, d } = b, { SOFFIT, GAL } = L;
  b.at(e.x, 0, e.z, e.ry, () => {
    a.use(M.redDeep).floor(0, -depth, len, 0, SOFFIT, 4, true);
    a.use(M.dark).floor(0, -depth, len, 0, GAL, 4);
    a.use(M.red); bbox(a, 0, SOFFIT - 0.12, -0.3, len, SOFFIT + 0.08, 0.06, 0.02, 3);
    bbox(a, 0, GAL - 0.1, -0.3, len, GAL + 0.04, 0.2, 0.02, 3);
    a.use(M.gold).box(0, SOFFIT + 0.08, 0, len, SOFFIT + 0.12, 0.04, 'zy');
    a.use(S(0xffffff, 0.45, P.atlas, 0.5, 0.05)); strip(a, 'frieze', 0, len, SOFFIT + 0.12, GAL - SOFFIT - 0.22, 6.67, -0.01);
    const n = Math.round(len / FRIEZE.w), co = Math.cos(e.ry), si = Math.sin(e.ry);
    for (let i = 0; i < n; i++) { const o = ((i + 0.5) * len) / n - FRIEZE.w / 2; tile(e.x + o * co, SOFFIT + 0.12, e.z - o * si, e.ry, 1); }
    a.use(S(0xffe6c4, 0.5, P.plain, 0, 3)).box(0.1, GAL - 0.12, 0.12, len - 0.1, GAL - 0.1, 0.16, 'zY');
    a.use(M.dark).box(0, SOFFIT - 0.3, -0.28, len, SOFFIT - 0.12, -0.04, 'zY');
    if (e.ry === Math.PI) { railing(d, 0, len / 2 - 4.6, GAL + 0.04, -0.12); railing(d, len / 2 + 4.6, len, GAL + 0.04, -0.12); } else railing(d, 0, len, GAL + 0.04, -0.12);
    // downlights under the gallery
    for (let x = 0.9; x < len - 0.4; x += L.DOWN) a.use(LAMP).lathe(x, SOFFIT - 0.01, -0.6, [[0, 0], [0.08, 0]], 10);
  });
}

/** Stepped cornice with gilded dentils, along local X facing +Z. */
function cornice(b: B, len: number, dent: (i: number) => void) {
  const g = b.a;
  g.use(M.redBright);
  g.box(0, 7.35, -0.2, len, 7.6, 0.25, 'zY'); g.box(0, 7.6, -0.2, len, 7.85, 0.6, 'zY'); g.box(0, 7.85, -0.2, len, L.CEIL, 1.0, 'zY');
  g.use(M.gold).box(0, 7.58, 0.25, len, 7.61, 0.27, 'z');
  for (let i = 0; i < Math.floor(len / 0.75); i++) dent(i);
}

export function* shell(b: B): Generator<void> {
  const { a, d } = b, { WX, ZB, ZF, CEIL, SOFFIT, GAL, GX, GZ0, GZ1, ZV, VEST, OPEN, ZA, ZC, CORR, SHRINE, ARCH } = L;
  a.use(FLOOR).floor(-WX, ZB, WX, ZF, 0, 6);
  // outer shell colliders
  b.solid(-WX - 1, ZB - 1, -WX, ZF + 1); b.solid(WX, ZB - 1, WX + 1, ZF + 1);

  // side walls
  for (const s of [-1, 1]) {
    const ry = s < 0 ? Math.PI / 2 : -Math.PI / 2; // local +x runs toward -z on the left
    a.at(s * WX, 0, 0, ry, () => { a.use(M.redDeep); if (s < 0) wall(a, -ZF, -ZB, 0, CEIL); else wall(a, ZB, ZF, 0, CEIL); });
  }
  // ceiling slab
  a.use(M.redDeep).floor(-WX, ZA, WX, ZV, CEIL, 6, true);

  // coffers
  const { x: cx, z0, z1, nx, nz } = L.COF, cs = (2 * cx) / nx;
  const cof = b.group('coffers', (g) => {
    const h = cs / 2, i = h - 0.05, y = CEIL - 0.02, lo = y - 0.12;
    g.use(M.redBright);
    g.floor(-h, -h, h, -i, lo, 1, true); g.floor(-h, i, h, h, lo, 1, true); g.floor(-h, -i, -i, i, lo, 1, true); g.floor(i, -i, h, i, lo, 1, true);
    g.shade(0.7);
    face(g, [-i, lo, -i], [i, lo, -i], [i, y, -i], [-i, y, -i], [0, 0, 1]); face(g, [-i, lo, i], [i, lo, i], [i, y, i], [-i, y, i], [0, 0, -1]);
    face(g, [-i, lo, -i], [-i, lo, i], [-i, y, i], [-i, y, -i], [1, 0, 0]); face(g, [i, lo, -i], [i, lo, i], [i, y, i], [i, y, -i], [-1, 0, 0]);
    g.shade(1).use(M.gold).cube(h, lo - 0.03, h, 0.07, 0.03, 0.07, 'Y');
    g.use(S(0xffffff, 0.6, P.atlas, 0.3)).quad([-i, y, -i], [i, y, -i], [i, y, i], [-i, y, i], R('coffer'));
  }, true);
  const spot = b.group('downlights', (g) => { g.use(M.bronze).lathe(0, 0, 0, [[0.09, 0], [0.11, 0.01]], 10); g.use(S(0xfff0dc, 0.5, P.plain, 0, 7.9)).lathe(0, 0, 0, [[0, -0.005], [0.09, -0.005]], 10); }, true);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = -cx + (i + 0.5) * cs, z = z0 + (j + 0.5) * cs;
    cof(x, 0, z);
    if (i % 3 === 1 && j % 3 === 1) spot(x, CEIL - 0.03, z);
  }
  yield;

  // galleries
  const tile = b.group('frieze', friezeTile);
  galleryEdge(b, GZ1 - GZ0, WX - GX, { x: -GX, z: GZ1, ry: Math.PI / 2 }, tile);
  galleryEdge(b, GZ1 - GZ0, WX - GX, { x: GX, z: GZ0, ry: -Math.PI / 2 }, tile);
  yield;
  galleryEdge(b, 2 * GX, ZV - GZ1, { x: GX, z: GZ1, ry: Math.PI }, tile);
  galleryEdge(b, GX - SHRINE, GZ0 - ZA, { x: -GX, z: GZ0, ry: 0 }, tile);
  galleryEdge(b, GX - SHRINE, GZ0 - ZA, { x: SHRINE, z: GZ0, ry: 0 }, tile);
  for (const s of [-1, 1]) {
    const [p, q] = s < 0 ? [-WX, -GX] : [GX, WX];
    for (const [u, v] of [[ZA, GZ0], [GZ1, ZV]]) { a.use(M.redDeep).floor(p, u, q, v, SOFFIT, 4, true); a.use(M.dark).floor(p, u, q, v, GAL, 4); }
  }
  yield;

  // gallery back: lit glazing and posts
  const back = (len: number) => {
    const n = Math.round(len / 2.2), w = len / n;
    for (let i = 0; i < n; i++) {
      a.use(S(0xe0d0b8, 0.4, P.atlas, 0, i % 3 === 1 ? 0.5 : 0.28)); panel(a, R('glass'), i * w + 0.15, GAL + 0.5, w - 0.3, 1.9, 0.02);
      a.use(M.red); cbox(a, i * w, GAL, 0.1, 0.24, 2.6, 0.2);
    }
  };
  b.at(-WX, 0, ZV, Math.PI / 2, () => back(ZV - ZA)); b.at(WX, 0, ZA, -Math.PI / 2, () => back(ZV - ZA));
  for (const s of [-1, 1]) for (const z of L.POSTS) {
    if (z < GZ0) continue;
    column(b, s * (GX + 0.25), Math.min(z, GZ1 + 0.2), 0.17, GAL, 7.4, 0, false);
    d.at(s * (GX + 0.25), 7.0, Math.min(z, GZ1 + 0.2), -s * Math.PI / 2, () => { d.push(0, 0, 0, 0, 0, 0, 0.7); bracket(d); d.pop(); });
  }
  // front gallery wall with mural
  b.at(0, 0, ZV, Math.PI, () => {
    a.use(M.redDeep); wall(a, -WX, WX, GAL, CEIL);
    const mw = 4.4, my = GAL + 0.3, mh = 2.7;
    a.use(S(0xffffff, 0.7, P.atlas, 0.2, 0.1)); panel(a, R('mural'), -mw, my, mw * 2, mh, 0.03);
    a.use(M.gold); a.box(-mw - 0.1, my - 0.08, 0, mw + 0.1, my, 0.08, 'z'); a.box(-mw - 0.1, my + mh, 0, mw + 0.1, my + mh + 0.08, 0.08, 'z');
    for (const s of [-1, 1]) a.box(s * (mw + 0.05) - 0.05, my - 0.08, 0, s * (mw + 0.05) + 0.05, my + mh + 0.08, 0.08, 'z');
    b.at(-WX, 0, 0, 0, () => back(WX - 4.7)); b.at(4.7, 0, 0, 0, () => back(WX - 4.7));
  });
  yield;

  // cornice
  const dent = b.group('dentils', (g) => {
    for (const [y, z] of [[7.4, 0.25], [7.65, 0.6]]) {
      g.use(M.goldDull).box(-0.05, y, z, 0.05, y + 0.08, z + 0.16, 'zY');
      g.use(M.gold);
      g.box(-0.2, y + 0.06, z + 0.06, 0.2, y + 0.12, z + 0.14, 'zY');
      for (const k of [-0.17, 0, 0.17]) g.box(k - 0.05, y + 0.12, z + 0.05, k + 0.05, y + 0.19, z + 0.15, 'zY');
    }
  });
  const run = (x: number, z: number, ry: number, len: number) => {
    const co = Math.cos(ry), si = Math.sin(ry);
    b.at(x, 0, z, ry, () => cornice(b, len, (i) => dent(x + (0.4 + i * 0.75) * co, 0, z - (0.4 + i * 0.75) * si, ry)));
  };
  run(-GX, GZ1, Math.PI / 2, GZ1 - (z0 - 1)); run(GX, z0 - 1, -Math.PI / 2, GZ1 - (z0 - 1)); run(GX, GZ1, Math.PI, 2 * GX); run(-GX, z0 - 1, 0, 2 * GX);
  a.use(M.redDeep).box(-GX, 7.35, z0 - 1.4, GX, CEIL, z0 - 1.2, 'Y');
  yield;

  // front wall of the hall and vestibule
  b.solid(-WX, ZV - 0.2, -OPEN, ZV + 0.2); b.solid(OPEN, ZV - 0.2, WX, ZV + 0.2);
  a.use(M.red);
  a.box(-WX, 0, ZV - 0.2, -OPEN, SOFFIT, ZV + 0.2, 'xYy'); a.box(OPEN, 0, ZV - 0.2, WX, SOFFIT, ZV + 0.2, 'XYy'); a.box(-OPEN, 2.95, ZV - 0.2, OPEN, SOFFIT, ZV + 0.2, 'xXY');
  b.at(0, 0, ZV - 0.2, Math.PI, () => {
    a.use(M.gold); bbox(a, -3.1, 3.0, 0, 3.1, 3.72, 0.06, 0.02, 3);
    a.use(S(0xffffff, 0.5, P.atlas, 0.3, 1.3)); panel(a, R('plaque'), -3.05, 3.04, 6.1, 0.64, 0.065);
    for (const s of [-1, 1]) {
      d.at(s * 6.9, 2.9, 0, 0, () => d.stamp(cart(0.9)));
      a.use(M.redDeep); bbox(a, s * 6.9 - 1.5, 0.3, 0, s * 6.9 + 1.5, 2.2, 0.03, 0.01);
      a.use(GILT); panel(a, R('scroll'), s * 6.9 - 1.4, 0.55, 2.8, 1.4, 0.04);
    }
  });
  for (const s of [-1, 1]) { column(b, s * (OPEN + 0.3), ZV - 0.3, 0.3, 0, SOFFIT, Math.PI); b.post(s * (OPEN + 0.3), ZV - 0.3, 0.32); }
  a.use(S(0x8a7a68, 0.8, P.plaster)).floor(-WX, ZV, WX, ZF, VEST, 4, true);
  for (let x = -7.5; x <= 7.5; x += 3) for (const z of [13.5, 16.5]) spot(x, VEST - 0.01, z);
  for (let z = 12.6; z < ZF; z += 1.6) a.use(M.red).box(-WX, VEST - 0.2, z - 0.1, WX, VEST, z + 0.1, 'YxX');
  yield;

  // rear wall with two moon arches
  const ay = ARCH.h - ARCH.r;
  for (const s of [-1, 1]) {
    const x0 = SHRINE, x1 = WX, m = ARCH.x;
    const X = (v: number) => s * v;
    b.solid(X(x0), ZC, X(m - ARCH.r), ZA); b.solid(X(m + ARCH.r), ZC, X(x1), ZA);
    for (const [z, ry] of [[ZA, 0], [ZC, Math.PI]] as const) {
      const k = ry ? -s : s; // local x sign
      a.push(0, 0, z, ry).use(M.cream);
      const seg = (u: number, v: number, y0: number, y1: number) => wall(a, Math.min(k * u, k * v), Math.max(k * u, k * v), y0, y1);
      seg(x0, m - ARCH.r, 0, SOFFIT); seg(m + ARCH.r, x1, 0, SOFFIT);
      for (let i = 0; i < 12; i++) {
        const t0 = (i / 12) * Math.PI, t1 = ((i + 1) / 12) * Math.PI, cxm = k * m;
        const p: V3 = [cxm + Math.cos(t0) * ARCH.r, ay + Math.sin(t0) * ARCH.r, 0], q: V3 = [cxm + Math.cos(t1) * ARCH.r, ay + Math.sin(t1) * ARCH.r, 0];
        face(a, p, q, [q[0], SOFFIT, 0], [p[0], SOFFIT, 0], [0, 0, 1]);
      }
      a.use(M.black);
      const pts: number[][] = [[k * m - ARCH.r - 0.05, 0, 0.03, 0.08]];
      for (let i = 0; i <= 16; i++) { const t = Math.PI - (i / 16) * Math.PI; pts.push([k * m + Math.cos(t) * (ARCH.r + 0.05), ay + Math.sin(t) * (ARCH.r + 0.05), 0.03, 0.08]); }
      pts.push([k * m + ARCH.r + 0.05, 0, 0.03, 0.08]);
      pipe(a, pts, 6, 0.6);
      if (!ry) { a.use(GILT); panel(a, R('couplet', 0, 0.3, 1, 0.7), k * m - 0.2, 3.1, 0.4, 0.65, 0.03); }
      a.pop();
    }
    a.use(M.black);
    for (let i = 0; i < 12; i++) {
      const t0 = (i / 12) * Math.PI, t1 = ((i + 1) / 12) * Math.PI, tm = (t0 + t1) / 2;
      face(a, [X(m) + Math.cos(t0) * ARCH.r, ay + Math.sin(t0) * ARCH.r, ZC], [X(m) + Math.cos(t1) * ARCH.r, ay + Math.sin(t1) * ARCH.r, ZC], [X(m) + Math.cos(t1) * ARCH.r, ay + Math.sin(t1) * ARCH.r, ZA], [X(m) + Math.cos(t0) * ARCH.r, ay + Math.sin(t0) * ARCH.r, ZA], [-Math.cos(tm), -Math.sin(tm), 0]);
    }
    for (const k of [-1, 1]) face(a, [X(m) + k * ARCH.r, 0, ZC], [X(m) + k * ARCH.r, 0, ZA], [X(m) + k * ARCH.r, ay, ZA], [X(m) + k * ARCH.r, ay, ZC], [-k, 0, 0]);
    // upper rear wall beside the shrine
    a.at(0, 0, ZA, 0, () => { a.use(M.redDeep); wall(a, Math.min(X(SHRINE), X(WX)), Math.max(X(SHRINE), X(WX)), SOFFIT, CEIL); });
  }
  b.solid(-SHRINE, ZC, SHRINE, ZA);
  a.at(0, 0, ZC, Math.PI, () => {
    a.use(M.cream); wall(a, -SHRINE, SHRINE, 0, CORR); a.use(M.redDeep); wall(a, -SHRINE, SHRINE, 0, 0.9, 0.01);
    a.use(M.gold).box(-2.3, 1.2, 0, 2.3, 2.9, 0.05, 'z');
    a.use(ART); panel(a, R('mural'), -2.22, 1.28, 4.44, 1.54, 0.06);
    for (const s of [-1, 1]) { a.use(GILT); panel(a, R('scroll'), s * 4.3 - 1.1, 1.5, 2.2, 1.1, 0.02); }
  });
  a.use(M.dark).floor(-WX, ZB, WX, ZC, CORR, 4, true);
  for (let x = -7.5; x <= 7.5; x += 3) spot(x, CORR - 0.01, -18.5);
  yield;
  ends(b, spot);
}

function ends(b: B, spot: (x: number, y: number, z: number) => void) {
  const { a, d } = b, { WX, ZB, ZF, VEST, CORR, PASS } = L;
  const door = (half: number, h: number) => {
    // closed timber doors
    a.use(M.redDeep); wall(a, -half, half, 0, h);
    for (let i = 0; i < 4; i++) {
      const w = (2 * half) / 4, x = -half + i * w;
      a.use(M.red); bbox(a, x + 0.03, 0.02, 0, x + w - 0.03, h - 0.03, 0.05);
      a.use(ART); panel(a, R('lattice'), x + 0.12, 1.2, w - 0.24, h - 1.4, 0.06);
      for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) orb(d.use(M.gold), x + w * (0.3 + q * 0.2), 0.4 + r * 0.25, 0.05, 0.03, 0.03, 0.02, 6, 3);
    }
  };
  // end wall with an opening into a passage
  const end = (z: number, top: number, dir: 1 | -1, D: typeof FRONT, stop: number) => {
    const ry = dir > 0 ? Math.PI : 0, k = dir > 0 ? -1 : 1;
    const live = LIVE && D;
    if (!live) {
      b.solid(-WX, z, WX, z + dir);
      a.at(0, 0, z, ry, () => { a.use(M.redDeep); wall(a, -WX, WX, 0, top); });
      b.at(0, 0, z, ry, () => door(1.7, 3.0));
      return;
    }
    const l = D.x - PASS.x, r = D.x + PASS.x;
    b.solid(-WX, z, l, z + dir); b.solid(r, z, WX, z + dir);
    a.at(0, 0, z, ry, () => {
      a.use(M.redDeep);
      const [u, v] = [Math.min(k * l, k * r), Math.max(k * l, k * r)];
      wall(a, -WX, u, 0, top); wall(a, v, WX, 0, top); wall(a, u, v, dir > 0 ? D.h : PASS.h, top);
    });
    const za = Math.min(z, stop), zb = Math.max(z, stop), h = dir > 0 ? D.h : PASS.h, inner = stop - dir * 0.6;
    a.use(FLOOR).floor(l, za, r, zb, 0.012, 6);
    a.use(M.dark).floor(l, za, r, zb, h - 0.01, 6, true);
    a.use(M.redDeep);
    face(a, [l, 0, za], [l, 0, zb], [l, h, zb], [l, h, za], [1, 0, 0]); face(a, [r, 0, za], [r, 0, zb], [r, h, zb], [r, h, za], [-1, 0, 0]);
    b.solid(l - 0.5, za, l, zb); b.solid(r, za, r + 0.5, zb);
    // jambs narrowing to the doorway
    const hw = D.w / 2, j0 = Math.min(inner, stop), j1 = Math.max(inner, stop);
    // Inset a little so the jambs never share a plane with the landmark's own reveal.
    const jw = hw - 0.04, e0 = dir > 0 ? j0 : j0 + 0.05, e1 = dir > 0 ? j1 - 0.05 : j1, out = dir > 0 ? 'Z' : 'z', lint = Math.min(h, D.h) - 0.04;
    a.use(M.redDeep).box(l, 0, e0, D.x - jw, h, e1, 'yY' + out).box(D.x + jw, 0, e0, r, h, e1, 'yY' + out);
    a.box(D.x - jw, lint, e0, D.x + jw, h, e1, 'YxX' + out);
    b.solid(l, j0, D.x - hw, j1); b.solid(D.x + hw, j0, r, j1);
    if (zb - za > 4) for (let q = za + 2; q < zb - 1; q += 3) {
      const zz = Math.round(q / 3) * 3 + 1.5;
      if (zz < za + 0.5 || zz > zb - 0.5) continue;
      spot(D.x, h - 0.01, zz);
      a.use(M.red).box(l, h - 0.25, zz + 1.3, r, h, zz + 1.5, 'YxX');
      for (const s of [-1, 1]) b.at(D.x + s * PASS.x, 0, zz, -s * Math.PI / 2, () => {
        a.use(M.red); cbox(a, 1.4, 0, 0.08, 0.24, h, 0.16);
        a.use(GILT); panel(a, R('scroll'), -1.0, 1.0, 2.0, 1.0, 0.02);
        a.use(M.dark).box(-1.5, 0, 0, 1.5, 0.15, 0.03, 'zy');
      });
    }
  };
  end(ZF, VEST, 1, FRONT, L.frontEnd);
  a.at(0, 0, ZF, Math.PI, () => {
    for (const s of [-1, 1]) {
      a.use(M.red); cbox(a, s * 3.2, 0, 0.1, 0.3, VEST, 0.2, 0.02, 0); cbox(a, s * 8, 0, 0.1, 0.3, VEST, 0.2, 0.02, 0);
      // glazed side doors letting daylight in
      a.use(M.red); bbox(a, s * 5.6 - 1.3, 0, 0, s * 5.6 + 1.3, 3.2, 0.06, 0.01, 3);
      a.use(S(0xffffff, 0.6, P.atlas, 0, 1.6)); panel(a, R('door'), s * 5.6 - 1.15, 0.02, 2.3, 3.05, 0.07);
      a.use(M.dark).box(s > 0 ? 2.4 : -WX, 0, 0, s > 0 ? WX : -2.4, 0.15, 0.03, 'zy');
    }
  });
  end(ZB, CORR, -1, REAR, L.rearEnd);
}
