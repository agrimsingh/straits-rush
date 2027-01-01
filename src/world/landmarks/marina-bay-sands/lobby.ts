// Modelled tower feet, lobby entrances and the rooms behind their glazing.
import { rng, type MeshBuilder, type Surface } from '../_kit/kit';
import { APRON, BASE_H, BED_TOP, CANOPY, DOOR_IN, FLOOR, FOOTS, front, GLASS_IN, JOINT, LINK_BASE, LINK_FRONTS, LINK_GLASS, LINK_HALL, LOBBIES, PORTE, POT_H, SOUTH, type Foot, type Front, type Lobby } from './forecourt';
import { DOWN, faceUV, UP } from './geo';
import { HALF, LOBBY_PAV, P, section, TOWERS, type P3 } from './layout';
import { M, N } from './mats';

type S = Surface;
const SIDES = 1, TOPF = 2, BOT = 4, BACK = 8, FRONT = 16;
const ALL = SIDES | TOPF | BACK | FRONT;

/** Modelling in a facade frame. */
class Kit {
  constructor(readonly b: MeshBuilder, readonly F: Front) {}
  p(x: number, y: number, z: number) { return this.F.at(x, y, z); }
  /** Quad in the plane z = const, facing `sg`. */
  fz(s: S, x0: number, x1: number, y0: number, y1: number, z: number, sg = 1) {
    faceUV(this.b, s, [this.p(x0, y0, z), this.p(x1, y0, z), this.p(x1, y1, z), this.p(x0, y1, z)], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], this.F.dir(0, 0, sg));
  }
  fx(s: S, x: number, z0: number, z1: number, y0: number, y1: number, sg = 1) {
    faceUV(this.b, s, [this.p(x, y0, z0), this.p(x, y0, z1), this.p(x, y1, z1), this.p(x, y1, z0)], [[z0, y0], [z1, y0], [z1, y1], [z0, y1]], this.F.dir(sg, 0, 0));
  }
  fy(s: S, x0: number, x1: number, z0: number, z1: number, y: number, sg = 1) {
    faceUV(this.b, s, [this.p(x0, y, z0), this.p(x1, y, z0), this.p(x1, y, z1), this.p(x0, y, z1)], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], sg > 0 ? UP : DOWN);
  }
  box(s: S, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m = ALL, under: S = s) {
    if (m & FRONT) this.fz(s, x0, x1, y0, y1, z1, 1);
    if (m & BACK) this.fz(s, x0, x1, y0, y1, z0, -1);
    if (m & SIDES) { this.fx(s, x0, z0, z1, y0, y1, -1); this.fx(s, x1, z0, z1, y0, y1, 1); }
    if (m & TOPF) this.fy(s, x0, x1, z0, z1, y1, 1);
    if (m & BOT) this.fy(under, x0, x1, z0, z1, y0, -1);
  }
  /** Box centred on x. */
  post(s: S, x: number, w: number, y0: number, y1: number, z0: number, z1: number, m = SIDES | FRONT) { this.box(s, x - w / 2, x + w / 2, y0, y1, z0, z1, m); }
  /** Horizontal rail along x. */
  rail(s: S, x0: number, x1: number, y: number, h: number, z0: number, z1: number, m = FRONT | TOPF | BOT) { this.box(s, x0, x1, y - h / 2, y + h / 2, z0, z1, m); }
  /** Block with chamfered vertical and top edges. */
  chamfer(s: S, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c = 0.08, top: S = s) {
    const ring = (i: number, y: number): P3[] => {
      const a = x0 + i, e = x1 - i, f = z0 + i, g = z1 - i;
      return [[a + c, f], [e - c, f], [e, f + c], [e, g - c], [e - c, g], [a + c, g], [a, g - c], [a, f + c]].map(([x, z]) => this.p(x, y, z));
    };
    this.b.loft(s, [ring(0, y0), ring(0, y1 - c), ring(c, y1)], { smooth: 0, smoothAlong: false, capEnd: top });
  }
  cyl(s: S, x: number, y: number, z: number, r: number, h: number, seg = 10, o: { rTop?: number; top?: boolean; bottom?: boolean } = {}) {
    const p = this.p(x, y, z); this.b.cylinder(s, p[0], y, p[2], r, h, seg, o);
  }
}

/** Glazed screen with mullions, transoms and a sill. */
function screen(K: Kit, x0: number, x1: number, y0: number, y1: number, z: number, rows: number[], step = 1.85, sill = true) {
  K.fz(N.clear, x0, x1, y0, y1, z);
  const n = Math.max(1, Math.round((x1 - x0) / step));
  for (let i = 0; i <= n; i++) K.post(N.frame, x0 + ((x1 - x0) * i) / n, 0.09, y0, y1, z - 0.12, z + 0.14);
  for (const y of rows) K.rail(N.frame, x0, x1, y, 0.08, z - 0.06, z + 0.1);
  K.rail(N.frame, x0, x1, y1 - 0.06, 0.12, z - 0.06, z + 0.12, FRONT | BOT);
  if (sill) K.box(N.plinth, x0, x1, y0 - 0.4, y0 + 0.35, z - 0.1, z + 0.3, FRONT | TOPF | BACK);
}

/** Row of framed glass doors under a header, the middle pair standing open. */
function doors(K: Kit, x0: number, x1: number, y0: number, z: number, h = 3.1) {
  const pairs = Math.max(1, Math.round((x1 - x0) / 3.2)), w = (x1 - x0) / pairs;
  K.box(N.steel, x0, x1, y0 + h, y0 + h + 0.45, z - 0.15, z + 0.2, FRONT | BOT | TOPF);
  for (let i = 0; i <= pairs; i++) K.post(N.bronze, x0 + i * w, 0.14, y0, y0 + h, z - 0.1, z + 0.14);
  for (let i = 0; i < pairs; i++) {
    const a = x0 + i * w + 0.07, c = a + w - 0.14, mid = (a + c) / 2, open = i === Math.floor(pairs / 2) ? w * 0.22 : 0;
    for (const [l, r, hd] of [[a, mid - open, mid - open - 0.15], [mid + open, c, mid + open + 0.15]]) {
      K.fz(N.clear, l, r, y0, y0 + h, z);
      K.post(N.bronze, l + 0.04, 0.08, y0, y0 + h, z - 0.04, z + 0.05);
      K.post(N.bronze, r - 0.04, 0.08, y0, y0 + h, z - 0.04, z + 0.05);
      K.rail(N.bronze, l, r, y0 + 0.12, 0.24, z - 0.04, z + 0.05, FRONT | TOPF);
      K.rail(N.bronze, l, r, y0 + h - 0.06, 0.12, z - 0.04, z + 0.05, FRONT | BOT);
      K.post(N.steel, hd, 0.04, y0 + 0.7, y0 + 1.9, z + 0.1, z + 0.14);
    }
  }
  K.fy(N.steel, x0, x1, z - 0.2, z + 0.2, y0 + 0.01);
}

/** Glass balustrade with posts and a handrail along x. */
function balustrade(K: Kit, x0: number, x1: number, y: number, z: number, glass = true) {
  if (glass) K.fz(N.balustrade, x0, x1, y, y + 1.05, z);
  K.rail(N.steel, x0, x1, y + 1.08, 0.06, z - 0.04, z + 0.04, FRONT | TOPF | BOT);
  const n = Math.max(1, Math.round((x1 - x0) / 1.8));
  for (let i = 0; i <= n; i++) K.post(N.steel, x0 + ((x1 - x0) * i) / n, 0.05, y, y + 1.05, z - 0.03, z + 0.03);
}

function lounge(K: Kit, x: number, y: number, z: number, R: () => number, sofa: S = R() < 0.5 ? N.sofa : N.sofaLight) {
  K.fy(N.rug, x - 2.4, x + 2.4, z - 1.8, z + 1.8, y + 0.02);
  // white globe lamps on the side tables
  for (const sg of [-1, 1]) {
    K.cyl(N.joinery, x + sg * 1.95, y, z - 1.1, 0.25, 0.55, 8);
    K.b.ellipsoid(N.globe, K.p(x + sg * 1.95, y + 0.75, z - 1.1), 0.2, 8, 6);
  }
  K.box(sofa, x - 1.5, x + 1.5, y, y + 0.42, z - 1.5, z - 0.7);
  K.box(sofa, x - 1.5, x + 1.5, y + 0.42, y + 0.85, z - 1.5, z - 1.25);
  for (const sg of [-1, 1]) {
    const c = x + sg * 1.9;
    K.box(sofa, c - 0.4, c + 0.4, y, y + 0.42, z - 0.4, z + 0.5);
    K.box(sofa, c + sg * 0.4 - 0.12, c + sg * 0.4 + 0.12, y + 0.42, y + 0.8, z - 0.4, z + 0.5);
  }
  K.box(N.counter, x - 0.8, x + 0.8, y, y + 0.38, z - 0.2, z + 0.6, ALL);
  K.fy(N.marble, x - 0.8, x + 0.8, z - 0.2, z + 0.6, y + 0.39);
  K.b.detail('high', (d) => {
    const D = new Kit(d, K.F);
    // sofa arms, cushions and a side lamp
    for (const sg of [-1, 1]) D.box(sofa, x + sg * 1.5 - 0.12, x + sg * 1.5 + 0.12, y + 0.42, y + 0.65, z - 1.3, z - 0.7);
    for (const o of [-1, 0, 1]) tinted(D, o ? 0x8a6a48 : 0x4a5a58, () => D.box(N.goods, x + o - 0.22, x + o + 0.22, y + 0.42, y + 0.8, z - 1.25, z - 1.12));
    D.cyl(N.pot, x + 0.3, y + 0.39, z + 0.2, 0.08, 0.25, 6);
  }, INNER);
}

const INNER = { light: 'none' as const };
const GOODS = [0x7a4a30, 0xc8b8a0, 0x3a4a50, 0x9a7a48, 0x5a3a34, 0x6a7058, 0x2e2a28];
function tinted(K: Kit, c: number, fn: () => void) {
  K.b.shade({ tint: [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255].map((v) => v * v) as [number, number, number] }, fn);
}

/** Planter pot; the foliage comes from the vegetation system. */
function pot(K: Kit, x: number, y: number, z: number) {
  K.cyl(N.pot, x, y, z, 0.42, POT_H, 14, { rTop: 0.65, top: false });
  K.cyl(N.counter, x, y + POT_H - 0.08, z, 0.62, 0.01, 14);
}

function pendant(K: Kit, x: number, y: number, z: number, top: number, r = 0.45) {
  K.cyl(N.pendant, x, y, z, r, 0.5, 10, { bottom: true, top: false, rTop: r * 0.8 });
  K.cyl(N.counter, x, y + 0.5, z, 0.02, top - y - 0.5, 3, { top: false });
}

/** Open shelving unit against a back wall at z, with modelled boards and goods. */
function shelves(K: Kit, x0: number, x1: number, y0: number, y1: number, z: number, R: () => number, bar = false) {
  const d = 0.4, rows = Math.max(2, Math.round((y1 - y0) / 0.5)), h = (y1 - y0) / rows;
  K.fz(bar ? N.onyx : N.darkWood, x0, x1, y0, y1, z + 0.03);
  K.box(N.joinery, x0 - 0.06, x1 + 0.06, y0 - 0.8, y0, z, z + d + 0.05, SIDES | FRONT | TOPF);
  const bays = Math.max(1, Math.round((x1 - x0) / 1.3));
  for (let i = 0; i <= bays; i++) K.post(N.joinery, x0 + ((x1 - x0) * i) / bays, 0.06, y0, y1, z, z + d);
  for (let j = 1; j <= rows; j++) K.box(N.joinery, x0, x1, y0 + j * h - 0.04, y0 + j * h, z, z + d, FRONT | TOPF | BOT);
  const fill = (Q: Kit, step: number, off: number, r: () => number) => {
    for (let j = 0; j < rows; j++) for (let x = x0 + 0.2 + off; x < x1 - 0.2; x += step) {
      if (r() < 0.3) continue;
      const y = y0 + j * h, c = GOODS[Math.floor(r() * GOODS.length)], hh = h * (0.4 + r() * 0.35);
      tinted(Q, c, () => {
        if (bar) Q.cyl(N.goods, x, y, z + 0.22, 0.045, hh, 5, { rTop: 0.03 });
        else if (r() < 0.4) Q.cyl(N.goods, x, y, z + 0.22, 0.1, hh, 6, { rTop: 0.06 });
        else Q.box(N.goods, x - 0.1, x + 0.12, y, y + hh, z + 0.1, z + 0.32, SIDES | FRONT | TOPF);
      });
    }
  };
  const step = bar ? 0.22 : 0.5;
  fill(K, step, 0, R);
  K.b.detail('ultra', (d) => fill(new Kit(d, K.F), step, step / 2, rng(Math.round(x0 * 10) + 500)), INNER);
}

function chandelier(K: Kit, x: number, y: number, z: number, top: number, r: number, n: number) {
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, k = i / n, d = r * (0.25 + 0.75 * k), yy = y + k * 1.6;
    K.b.ellipsoid(N.pendant, K.p(x + Math.cos(a) * d, yy, z + Math.sin(a) * d * 0.7), 0.13, 6, 4);
    if (i % 3 === 0) K.cyl(N.brass, x + Math.cos(a) * d, yy, z + Math.sin(a) * d * 0.7, 0.012, top - yy, 3, { top: false });
  }
}

/** Furnished lobby behind a glazed front. Each entrance has its own plan. */
function room(b: MeshBuilder, L: Lobby, seed: number) {
  const { x0, x1, top: y1, z0, depth, door, style } = L, K = new Kit(b, L.F);
  const R = rng(seed), y0 = FLOOR, zb = z0 - depth, H = y1 - y0;
  const zg = zb + Math.min(3, depth * 0.35), yg = y0 + Math.min(4.4, H * 0.55), zm = z0 - depth * 0.42;
  const lit = (k: number, day: number, fn: () => void) => b.shade({ glow: k, ao: day }, fn);
  // Every lobby shares the atrium's pale stone floor, white walls and timber lining.
  for (let i = 0; i < 3; i++) lit(0.8, 1 - i * 0.3, () => K.fy(N.floor, x0, x1, z0 - (depth * (i + 1)) / 3, z0 - (depth * i) / 3 + (i ? 0 : 0.5), y0));
  lit(0.7, 0.7, () => K.fy(N.ceil, x0, x1, zb, z0 + 0.5, y1, -1));
  lit(0.8, 0.7, () => { K.fx(N.wall, x0, zb, z0 + 0.5, y0, y1, 1); K.fx(N.wall, x1, zb, z0 + 0.5, y0, y1, -1); });
  lit(0.8, 0.5, () => K.fz(N.wall, x0, x1, y0, y1, zb));
  const spots: number[] = [];
  for (let x = x0 + 3.5; x < x1 - 3; x += 7.5) if (Math.abs(x - door) >= 7.5) spots.push(x);
  const gallery = (a: number, c: number, y: number, e: number, cols = true) => {
    lit(1, 0.7, () => {
      K.box(N.gallery, a, c, y - 0.5, y + 0.7, zb, e, FRONT | TOPF | BOT | SIDES, N.ceil);
      if (cols) for (let x = a + 5; x < c - 2; x += 8) K.cyl(N.gallery, x, y0, e - 0.5, 0.35, y - y0 - 0.5, 10, { top: false });
    });
    balustrade(K, a, c, y + 0.7, e - 0.1, false);
    K.fz(N.pendant, a, c, y - 0.62, y - 0.54, e - 0.4);
  };
  lit(1, 0.5, () => K.fz(N.wood, x0, x1, y0, yg - 0.5, zb + 0.02));
  gallery(x0, x1, yg, zg);
  if (H > 9.5) gallery(x0, x1, yg + 3.6, zg - 0.6, false);
  /** Curved white reception desk. */
  const desk = (x: number, z: number, len: number) => {
    K.box(N.marble, x - len / 2, x + len / 2, y0, y0 + 1.05, z - 0.5, z + 0.5, FRONT | BACK | TOPF);
    for (const sg of [-1, 1]) K.cyl(N.marble, x + sg * (len / 2), y0, z, 0.5, 1.05, 12);
    K.box(N.joinery, x - len / 2, x + len / 2, y0 + 1.05, y0 + 1.1, z - 0.5, z + 0.5, ALL | BOT);
    for (const sg of [-1, 1]) K.cyl(N.joinery, x + sg * (len / 2), y0 + 1.05, z, 0.5, 0.05, 12);
    K.fz(N.pendant, x - len / 2, x + len / 2, y0 + 0.05, y0 + 0.1, z + 0.52);
  };
  /** Curved dark lounge island around a low table. */
  const island = (x: number, z: number) => {
    K.cyl(N.rug, x, y0, z, 2.5, 0.03, 18);
    // A curved sofa swept around three quarters of the circle, open toward the glass.
    const c = K.p(x, y0, z), f = L.F.dir(0, 0, 1), open = Math.atan2(-f[2], f[0]);
    const arc = { from: open + 0.75, to: open + Math.PI * 2 - 0.75 };
    b.lathe(N.sofa, [[2.4, 0], [2.4, 0.8], [2.3, 0.88], [2.15, 0.85], [2.1, 0.45], [1.6, 0.45], [1.52, 0.38], [1.52, 0]], c[0], y0, c[2], 20, arc);
    for (const [a, sg] of [[arc.from, -1], [arc.to, 1]]) {
      const ca = Math.cos(a), sa = -Math.sin(a), at = (r: number, y: number): P3 => [c[0] + ca * r, y0 + y, c[2] + sa * r];
      const n: P3 = [sg * sa, 0, -sg * ca];
      for (const [r0, r1, h] of [[1.52, 2.4, 0.44], [2.12, 2.4, 0.85]]) faceUV(b, N.sofa, [at(r0, 0), at(r1, 0), at(r1, h), at(r0, h)], [[r0, 0], [r1, 0], [r1, h], [r0, h]], n);
    }
    K.cyl(N.counter, x, y0, z, 0.8, 0.4, 12);
    K.cyl(N.marble, x, y0 + 0.4, z, 0.8, 0.03, 12);
    for (const o of [-0.35, 0.35]) b.ellipsoid(N.globe, K.p(x + o, y0 + 0.6, z), 0.16, 8, 6);
  };
  /** Oval bar under a floating white canopy. */
  const bar = (x: number, z: number) => {
    const oval = (s: S, rx: number, rz: number, ya: number, yb: number, under = false) => {
      const ring = (y: number) => Array.from({ length: 20 }, (_, i) => K.p(x + Math.cos((i / 20) * 6.2832) * rx, y, z + Math.sin((i / 20) * 6.2832) * rz));
      b.loft(s, [ring(ya), ring(yb)], { capEnd: s, ...(under ? { capStart: s } : {}) });
    };
    oval(N.counter, 3.0, 1.3, y0, y0 + 1.05);
    oval(N.marble, 3.1, 1.4, y0 + 1.05, y0 + 1.12);
    oval(N.gallery, 3.8, 1.9, y0 + 3.2, y0 + 3.6, true);
    oval(N.globe, 3.1, 1.4, y0 + 3.16, y0 + 3.2, true);
    for (const o of [-2, 2]) K.cyl(N.counter, x + o, y0 + 1.1, z, 0.12, 2.1, 8, { top: false });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 6.2832, sx = x + Math.cos(a) * 3.6, sz = z + Math.sin(a) * 1.9;
      K.cyl(N.sofa, sx, y0 + 0.7, sz, 0.22, 0.1, 8, { bottom: true });
      K.cyl(N.counter, sx, y0, sz, 0.04, 0.7, 4, { top: false });
    }
  };

  if (style === 'reception') {
    lit(1, 0.8, () => {
      desk(door, zg + 1.6, 8);
      spots.forEach((x, i) => (i % 2 ? island(x, zm - 0.3) : desk(x, zg + 1.4, 3.5)));
    });
    chandelier(K, door, y0 + 4.2, zm, y1, 2.0, 18);
  } else if (style === 'cafe') {
    // the lobby bar and its dark lounge islands
    lit(1, 0.8, () => {
      bar(door, zg + 2.3);
      spots.forEach((x, i) => (i % 2 ? lounge(K, x, y0, zm - 0.3, R, N.sofa) : island(x, zm - 0.3)));
    });
    lit(1.1, 0.5, () => shelves(K, door - 3, door + 3, y0 + 1.0, y0 + 3.0, zb, R, true));
    for (const x of spots) for (const o of [-0.6, 0.6]) {
      b.ellipsoid(N.globe, K.p(x + o, y0 + 2.8 + o * 0.4, zm), 0.28, 8, 6);
      K.cyl(N.counter, x + o, y0 + 3 + o * 0.4, zm, 0.015, y1 - y0 - 3 - o * 0.4, 3, { top: false });
    }
  } else if (style === 'gallery') {
    // separate check-in pods and lounge seating
    lit(1, 0.8, () => {
      for (const o of [-3.2, 0, 3.2]) { K.cyl(N.marble, door + o, y0, zg + 1.8, 0.8, 1.05, 14); K.cyl(N.joinery, door + o, y0 + 1.05, zg + 1.8, 0.85, 0.05, 14); }
      spots.forEach((x, i) => { if (i % 2 === 0) lounge(K, x, y0, zm - 0.3, R, N.sofa); else desk(x, zg + 1.4, 3); });
    });
    for (const x of spots) pendant(K, x, y0 + 3.6, zm, y1, 0.35);
  } else if (style === 'garden') {
    // tall atrium garden; a landing at bridge level runs across the back and out to the doorway
    const J = JOINT, yb = J.floor, e = zb + 3.5;
    lit(1, 0.7, () => {
      K.box(N.gallery, x0, x1, yb - 0.8, yb, zb, e, FRONT | TOPF | BOT, N.ceil);
      K.box(N.gallery, J.x0, J.x1, J.under, yb, e, z0 + 0.1, SIDES | TOPF | BOT, N.ceil);
      for (const x of [J.x0 + 0.6, J.x1 - 0.6]) K.cyl(N.gallery, x, y0, e + 0.6, 0.4, J.under - y0, 12, { top: false });
    });
    lit(1, 0.5, () => K.fz(N.wood, x0, x1, yb, yb + 4, zb + 0.02));
    balustrade(K, x0, J.x0, yb, e - 0.1, false);
    balustrade(K, J.x1, x1, yb, e - 0.1, false);
    for (const x of [J.x0 + 0.1, J.x1 - 0.1]) {
      K.box(N.steel, x - 0.04, x + 0.04, yb + 1.05, yb + 1.11, e, z0, ALL | BOT);
      for (let z = e; z < z0; z += 1.6) K.post(N.steel, x, 0.05, yb, yb + 1.05, z, z + 0.05, ALL);
      K.fx(N.balustrade, x, e, z0, yb, yb + 1.05, x < (J.x0 + J.x1) / 2 ? -1 : 1);
    }
    lit(1, 0.8, () => desk(door, zg + 1.6, 6));
  } else if (style === 'arcade') {
    lit(1.1, 0.5, () => { for (let x = x0 + 2; x < x1 - 6; x += 9) shelves(K, x, x + 4.5, y0 + 0.8, yg - 1.2, zb, R); });
    lit(1, 0.8, () => {
      desk(door, zg + 1.6, 5);
      spots.forEach((x, i) => { if (!(i % 2)) island(x, zm - 0.3); });
    });
  } else {
    // arrival hall: long curved reception and lounges
    lit(1, 0.8, () => {
      desk(0, zg + 1.8, 10);
      for (const sg of [-1, 1]) lounge(K, sg * 10.5, y0, zm, R, N.sofa);
    });
    chandelier(K, 0, y0 + 4.0, zm, y1, 2.4, 24);
  }
  lit(1, 0.8, () => {
    for (const [x, z] of L.pots) pot(K, x, y0, z);
    for (const [x, z] of L.islands) {
      K.cyl(N.marble, x, y0, z, 1.7, 0.5, 18, { top: false });
      K.cyl(N.green, x, y0 + 0.44, z, 1.6, 0.01, 18);
      K.cyl(N.joinery, x, y0 + 0.5, z, 1.75, 0.05, 18, { top: false });
    }
  });
  // High tier: extra downlights.
  b.detail('high', (d) => {
    const D = new Kit(d, K.F);
    d.shade({ glow: 1, ao: 0.7 }, () => {
      for (let x = x0 + 2; x < x1 - 1; x += 2.5) for (const z of [z0 - 1.5, zb + 1.5]) D.fy(N.pendant, x - 0.1, x + 0.1, z - 0.1, z + 0.1, y1 - 0.02, -1);
    });
  }, INNER);
}

function steps(K: Kit, x0: number, x1: number, z: number) {
  K.box(N.plinth, x0, x1, -1, FLOOR, z - 4, z, FRONT | SIDES);
  K.fy(N.pave, x0, x1, z - 4, z, FLOOR);
  K.box(N.plinth, x0 - 0.4, x1 + 0.4, -1, (FLOOR + APRON) / 2, z, z + 0.45);
}

function canopy(K: Kit, c: number, half: number, y: number, z0: number, z1: number) {
  const x0 = c - half, x1 = c + half;
  K.box(N.fascia, x0, x1, y, y + 0.9, z0, z1, SIDES | FRONT | TOPF | BOT, N.ceiling);
  K.box(N.steel, x0 - 0.04, x1 + 0.04, y + 0.9, y + 0.98, z0, z1 + 0.04, SIDES | FRONT);
  K.rail(N.frame, x0, x1, y + 0.3, 0.06, z1, z1 + 0.02, FRONT);
  K.b.detail('high', (d) => {
    const D = new Kit(d, K.F);
    for (let x = x0 + 0.3; x < x1 - 0.2; x += 1.0) D.box(N.steel, x - 0.05, x + 0.05, y - 0.12, y, z0, z1 - 0.3, SIDES | BOT | FRONT);
  });
  for (let x = x0 + 1.5; x < x1 - 1; x += 2.6) for (let z = z0 + 1.5; z < z1 - 0.5; z += 2.4) K.fy(N.downlight, x - 0.15, x + 0.15, z - 0.15, z + 0.15, y - 0.02, -1);
  for (const sg of [-1, 1]) {
    const x = c + sg * (half - 1.2), z = z1 - 1;
    K.cyl(N.column, x, APRON, z, 0.28, y - APRON, 14, { top: false });
    K.cyl(N.steel, x, APRON, z, 0.36, 0.5, 14);
    K.cyl(N.steel, x, y - 0.4, z, 0.3, 0.4, 14, { rTop: 0.6, top: false });
  }
}

function bollard(K: Kit, x: number, z: number) {
  K.cyl(N.steel, x, APRON, z, 0.12, 0.9, 8);
  K.cyl(N.downlight, x, APRON + 0.7, z, 0.125, 0.06, 8, { top: false });
}

function bed(K: Kit, x0: number, x1: number, z0: number, z1: number) {
  const t = 0.3;
  K.chamfer(N.concrete, x0, x1, APRON - 0.1, BED_TOP, z1 - t, z1, 0.05);
  K.chamfer(N.concrete, x0, x1, APRON - 0.1, BED_TOP, z0, z0 + t, 0.05);
  K.chamfer(N.concrete, x0, x0 + t, APRON - 0.1, BED_TOP, z0 + t, z1 - t, 0.05);
  K.chamfer(N.concrete, x1 - t, x1, APRON - 0.1, BED_TOP, z0 + t, z1 - t, 0.05);
  K.fy(N.soil, x0 + t, x1 - t, z0 + t, z1 - t, BED_TOP - 0.08);
  // uplights for the planting
  for (let x = x0 + 1.5; x < x1 - 1; x += 3) K.fy(N.downlight, x - 0.12, x + 0.12, z0 + 0.4, z0 + 0.6, BED_TOP - 0.06);
  if (z0 < 2.5) return;
  // timber bench along the inner side
  const m = (x0 + x1) / 2, h = Math.min(2.5, (x1 - x0) / 2 - 0.5);
  for (let i = 0; i < 3; i++) K.box(N.bench, m - h, m + h, APRON + 0.4, APRON + 0.46, z0 - 0.55 + i * 0.17, z0 - 0.41 + i * 0.17);
  for (const o of [-h + 0.4, h - 0.4]) K.post(N.frame, m + o, 0.08, APRON, APRON + 0.4, z0 - 0.5, z0, ALL);
}

/** Paving in front of a facade whose outer edge may vary along x. */
function apron(K: Kit, x0: number, x1: number, edge: (x: number) => number, n = 1) {
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n, c = x0 + ((x1 - x0) * (i + 1)) / n, za = edge(a), zc = edge(c);
    faceUV(K.b, N.pave, [K.p(a, APRON, -2), K.p(c, APRON, -2), K.p(c, APRON, zc), K.p(a, APRON, za)], [[a, -2], [c, -2], [c, zc], [a, za]], UP);
    faceUV(K.b, N.plinth, [K.p(a, -1.5, za), K.p(c, -1.5, zc), K.p(c, APRON, zc), K.p(a, APRON, za)], [[a, -1.5], [c, -1.5], [c, APRON], [a, APRON]], K.F.dir(0, 0, 1));
  }
  K.fx(N.plinth, x0, -2, edge(x0), -1.5, APRON, -1);
  K.fx(N.plinth, x1, -2, edge(x1), -1.5, APRON, 1);
}

function foot({ t, F, half, door, piers, beds, out, apron: edge }: Foot, b: MeshBuilder) {
  const K = new Kit(b, F);
  const top = BASE_H - 0.9, zg = -GLASS_IN, zd = -DOOR_IN;
  const d0 = door - 1.5 * (half / 5.5), d1 = door + 1.5 * (half / 5.5);
  apron(K, -half - 1.5, half + 1.5, edge, t.id === 1 ? 1 : 12);
  // Transfer beam carrying the curtain wall.
  K.box(N.fascia, -half - 0.2, half + 0.2, top, BASE_H + 0.25, zg - 0.6, 1.15, SIDES | FRONT | TOPF | BOT, N.ceiling);
  K.rail(N.frame, -half - 0.2, half + 0.2, top + 0.25, 0.08, 1.15, 1.18, FRONT);
  if (b.lod) {
    K.fz(N.lobbyFar, -half, half, 0, top, zg);
    for (const x of piers) K.post(N.pier, x, 1.3, 0, top, zg, 0.5);
    K.box(N.fascia, door - CANOPY.half, door + CANOPY.half, CANOPY.y, CANOPY.y + 0.9, zg, out, SIDES | FRONT | TOPF | BOT, N.ceiling);
    for (const sg of [-1, 1]) K.post(N.column, door + sg * (CANOPY.half - 1.2), 0.5, 0, CANOPY.y, out - 1.25, out - 0.75, ALL);
    for (const e of beds) K.box(N.concrete, e.x0, e.x1, 0, BED_TOP, e.z0, e.z1);
    return;
  }
  // dark paving bands
  for (const x of piers) if (edge(x) > 1.5) K.fy(N.paveDark, x - 0.4, x + 0.4, 0.5, edge(x) - 0.1, APRON + 0.012);
  if (t.id === 1) K.fy(N.paveDark, -half - 1.5, half + 1.5, edge(0) - 0.8, edge(0) - 0.3, APRON + 0.015);
  b.detail('high', (d) => {
    const D = new Kit(d, F);
    // deep fins on alternate mullions and a cornice on the transfer beam
    for (let i = 0; i < piers.length - 1; i++) {
      const a = piers[i] + 0.6, c = piers[i + 1] - 0.6, n = Math.max(1, Math.round((c - a) / 1.85));
      if (Math.abs((a + c) / 2 - door) < 1) continue;
      for (let k = 1; k < n; k += 2) D.post(N.bronze, a + ((c - a) * k) / n, 0.06, FLOOR + 0.35, top, zg + 0.14, zg + 0.45);
    }
    D.rail(N.steel, -half - 0.2, half + 0.2, BASE_H + 0.1, 0.12, 1.15, 1.3);
    for (const x of piers) D.box(N.steel, x - 0.68, x + 0.68, top - 0.5, top - 0.42, zg, 0.58, SIDES | FRONT | BOT);
  });

  for (const x of piers) {
    K.chamfer(N.pier, x - 0.65, x + 0.65, 0, top + 0.1, zg - 0.4, 0.55, 0.1);
    K.chamfer(N.plinth, x - 0.8, x + 0.8, 0, 1.0, zg - 0.4, 0.72, 0.08);
    K.box(N.frame, x - 0.2, x + 0.2, 1.0, 1.06, 0.56, 0.7);
    K.fy(N.downlight, x - 0.14, x + 0.14, 0.58, 0.68, 1.07);
  }
  for (let i = 0; i < piers.length - 1; i++) {
    const a = piers[i] + 0.6, c = piers[i + 1] - 0.6;
    if (Math.abs((a + c) / 2 - door) < 1) continue;
    screen(K, a, c, FLOOR, top, zg, [3.9, 6.1]);
    K.fy(N.downlight, a + 1, c - 1, -0.5, -0.4, top - 0.02, -1);
  }
  // Recessed entrance vestibule.
  const e0 = d0 + 0.6, e1 = d1 - 0.6, vh = CANOPY.y;
  K.fx(N.pier, e0, zd, zg, FLOOR, vh, 1);
  K.fx(N.pier, e1, zd, zg, FLOOR, vh, -1);
  K.fy(N.ceiling, e0, e1, zd, zg, vh, -1);
  K.box(N.fascia, e0, e1, vh - 0.3, vh + 0.5, zg - 0.2, zg + 0.25, FRONT | BOT | TOPF);
  doors(K, e0, e1, FLOOR, zd);
  screen(K, e0, e1, FLOOR + 3.55, vh, zd, [], 3.2, false);
  screen(K, e0, e1, vh + 0.5, top, zg, [], 1.85, false);
  steps(K, e0 - 0.6, e1 + 0.6, 1.6);
  K.fy(N.paveDark, door - 3, door + 3, zd + 0.3, 0.8, FLOOR + 0.012);
  canopy(K, door, CANOPY.half, CANOPY.y, zg, out);
  for (let x = door - 5; x <= door + 5.1; x += 2.5) bollard(K, x, out + 0.9);
  for (const e of beds) bed(K, e.x0, e.x1, e.z0, e.z1);
  room(b, LOBBIES[t.id - 1], t.id * 31);
}

/** Plinth and base course around the foot of each end wall. */
function endFeet(b: MeshBuilder) {
  for (const t of TOWERS) for (const side of [-1, 1]) for (const j of [0, 2]) {
    const c = section(t, 0), s = t.s + side * HALF + (j ? t.shift : 0);
    const A = P(s, c[j], 0), C = P(s, c[j + 1], 0), O = P(s + side, c[j], 0);
    const K = new Kit(b, front(A, C, [O[0] - A[0], 0, O[2] - A[2]]));
    const h = (c[j + 1] - c[j]) / 2;
    K.box(N.plinth, -h - 0.25, h + 0.25, -1.5, 1.1, -0.5, 0.3, FRONT | SIDES | TOPF);
    if (b.lod) continue;
    K.box(N.pier, -h - 0.3, h + 0.3, 1.1, 1.3, -0.5, 0.38, FRONT | SIDES | TOPF | BOT);
    // uplight trough
    K.chamfer(N.concrete, -h + 1.5, h - 1.5, -1, 0.4, 0.9, 2.1, 0.06);
    for (let x = -h + 2.5; x < h - 2; x += 2.2) K.fy(N.downlight, x - 0.3, x + 0.3, 1.3, 1.6, 0.41);
  }
}

function linkFront({ F, half, door }: (typeof LINK_FRONTS)[number], b: MeshBuilder, i: number) {
  const K = new Kit(b, F), zg = LINK_GLASS, base = i === 0 ? LINK_HALL + 0.6 : LINK_BASE, top = base - 0.6;
  const x0 = -half + 1.2, x1 = half - 1.2, e0 = door - 5, e1 = door + 5;
  K.box(N.fascia, -half, half, top, base + 0.4, -2, 0.8, FRONT | TOPF | BOT, N.ceiling);
  K.fy(N.pave, x0, x1, -2, 8, APRON);
  K.fz(N.plinth, x0, x1, -1.5, APRON, 8);
  if (b.lod) {
    K.fz(N.lobbyFar, -half, half, -1, top, zg);
    K.box(N.fascia, e0 - 1.5, e1 + 1.5, CANOPY.y, CANOPY.y + 0.9, zg, 6, SIDES | FRONT | TOPF | BOT, N.ceiling);
    return;
  }
  const rows = i === 0 ? [3.9, 6.5, 9, 12.6, 16] : [3.9, 6.5, 9];
  const J = JOINT, j0 = J.x0 - 0.5, j1 = J.x1 + 0.5;
  const runs = i === 0 ? [[x0 - 0.4, j0], [j1, e0], [e1, x1 + 0.4]] : [[x0 - 0.4, e0], [e1, x1 + 0.4]];
  for (const [a, c] of runs) {
    screen(K, a, c, FLOOR, top, zg, rows, 2.4);
    for (let x = a + 5.5; x < c - 2; x += 8) if (i || x > j1) K.cyl(N.column, x, 0, 0.2, 0.35, top, 12, { top: false });
  }
  if (i === 0) {
    // Doorway where the link bridge lands.
    screen(K, j0, j1, FLOOR, J.under, zg, [3.9, 6.5, 9], 2.4);
    screen(K, j0, j1, J.roof, top, zg, [], 2.4, false);
    for (const x of [J.x0 - 0.25, J.x1 + 0.25]) K.post(N.fascia, x, 0.7, J.under, J.roof, zg - 0.3, zg + 0.5, ALL | BOT);
    K.box(N.fascia, j0, j1, J.under - 0.1, J.floor, zg - 0.3, zg + 0.5, FRONT | TOPF | BOT);
    K.box(N.fascia, j0, j1, J.head, J.roof + 0.1, zg - 0.3, zg + 0.5, FRONT | TOPF | BOT);
    doors(K, J.x0 + 0.1, J.x1 - 0.1, J.floor, zg, 2.9);
  }
  const zd = -3;
  K.fx(N.pier, e0, zd, zg, FLOOR, CANOPY.y, 1);
  K.fx(N.pier, e1, zd, zg, FLOOR, CANOPY.y, -1);
  doors(K, e0, e1, FLOOR, zd);
  screen(K, e0, e1, FLOOR + 3.55, CANOPY.y, zd, [], 3.2, false);
  screen(K, e0, e1, CANOPY.y + 0.9, top, zg, rows.slice(2), 2.4, false);
  steps(K, e0 - 0.5, e1 + 0.5, 1.2);
  canopy(K, door, 6.5, CANOPY.y, zg, 6);
  room(b, LOBBIES[3 + i], 90 + i);
}

/** Round glazed pavilion beside the bridge. */
function roundPavilion(b: MeshBuilder) {
  const [x, z] = LOBBY_PAV, r = 5.5, y0 = 0.6, y1 = 9.4, n = 24;
  const at = (a: number, rr: number, y: number): P3 => [x + Math.cos(a) * rr, y, z - Math.sin(a) * rr];
  b.cylinder(N.fascia, x, y1, z, 6.1, 0.8, n, { bottom: true });
  b.cylinder(N.plinth, x, -2, z, 5.7, 2.6, n);
  b.cylinder(N.clear, x, y0, z, r, y1 - y0, n, { top: false });
  for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.2832; b.strut(i % 2 ? N.frame : N.steel, at(a, r + 0.05, y0), at(a, r + 0.05, y1), i % 2 ? 0.06 : 0.14, 4); }
  for (const y of [3.9, 6.6, y1 - 0.1]) b.cylinder(N.frame, x, y, z, r + 0.06, 0.1, n, { top: false });
  const K = new Kit(b, front([x - 1, 0, z], [x + 1, 0, z], [0, 0, 1]));
  b.shade({ glow: 1, ao: 0.8 }, () => {
    b.cylinder(N.floor, x, y0, z, r, 0.02, n);
    b.cylinder(N.wood, x, y1 - 0.05, z, r, 0.05, n, { top: false, bottom: true });
    // central core wrapped in onyx, a ring counter and a gallery
    b.cylinder(N.wood, x, y0, z, 1.1, y1 - y0, 16, { top: false });
    b.cylinder(N.onyx, x, 6.2, z, 1.13, 2.2, 16, { top: false });
    b.cylinder(N.joinery, x, y0, z, 2.3, 1.05, 20, { top: false });
    b.cylinder(N.marble, x, y0 + 1.05, z, 2.4, 0.07, 20);
    b.cylinder(N.gallery, x, 5.2, z, 3.4, 0.5, n, { bottom: true });
    for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.5; K.cyl(N.sofaLight, Math.cos(a) * 4.1, y0, -Math.sin(a) * 4.1, 0.45, 0.45, 10); }
  });
  b.cylinder(N.pendant, x, 5.12, z, 3.2, 0.08, n, { top: false });
  for (let i = 0; i < 8; i++) { const a = i * 0.785; pendant(K, Math.cos(a) * 4.3, 6.4 + (i % 2) * 0.6, -Math.sin(a) * 4.3, y1, 0.2); }
}

function porteCochere(K: Kit) {
  const b = K.b, { x0, x1, z0, z1, y, cols, rows } = PORTE;
  K.box(N.fascia, x0, x1, y, y + 1.4, z0, z1, ALL | BOT, N.coffer);
  for (const x of cols) for (const z of rows) {
    if (b.lod) { K.post(N.column, x, 0.9, -1, y, z - 0.45, z + 0.45, ALL); continue; }
    K.cyl(N.column, x, APRON, z, 0.5, 6 - APRON, 14, { top: false });
    K.cyl(N.steel, x, APRON, z, 0.58, 0.6, 14);
    for (const f of [-1, 1]) b.strut(M.brace, K.p(x, 5.8, z), K.p(x + f * 1.5, y - 0.3, z + (z < 10 ? 3.5 : -3.5)), 0.3, 8);
  }
  if (b.lod) return;
  // ribbed steel frame under the canopy
  for (let x = x0 + 3; x < x1 - 1; x += 6) K.box(N.fascia, x - 0.25, x + 0.25, y - 0.5, y, z0 + 0.5, z1 - 0.5, SIDES | BOT | FRONT);
  for (let z = z0 + 4; z < z1 - 1; z += 5) K.box(N.fascia, x0 + 0.5, x1 - 0.5, y - 0.4, y, z - 0.2, z + 0.2, FRONT | BACK | BOT);
  K.rail(N.frame, x0, x1, y + 0.45, 0.08, z1, z1 + 0.03, FRONT);
  for (let x = x0 + 6; x < x1 - 1; x += 6) for (let z = z0 + 6.5; z < z1 - 2; z += 5) K.fy(N.downlight, x - 1.2, x + 1.2, z - 0.12, z + 0.12, y - 0.02, -1);
  b.detail('high', (d) => {
    const D = new Kit(d, K.F);
    for (let x = x0 + 0.6; x < x1 - 0.5; x += 1.2) D.box(N.steel, x - 0.06, x + 0.06, y - 0.15, y, z0 + 0.5, z1 - 0.5, SIDES | BOT);
  });
}

function southFront(b: MeshBuilder) {
  const { F, half, h } = SOUTH, K = new Kit(b, F), zg = -1.5, zd = -3.5;
  K.box(N.fascia, -half - 0.5, half + 0.5, h - 0.6, h + 0.5, -2.5, 1.2, FRONT | TOPF | BOT | SIDES, N.ceiling);
  const { x0, x1, z1 } = PORTE;
  apron(K, x0 - 1.5, x1 + 1.5, () => z1 + 2);
  porteCochere(K);
  if (b.lod) { K.fz(N.lobbyFar, -half, half, -1, h - 0.6, zg); return; }
  // drop-off lane in darker stone between kerbs
  K.fy(N.paveDark, x0 - 1.5, x1 + 1.5, 8, 19, APRON + 0.012);
  for (const z of [7.6, 19]) K.box(N.plinth, x0 - 1.5, x1 + 1.5, APRON, APRON + 0.12, z, z + 0.4);
  for (let x = -8; x <= 8; x += 2) bollard(K, x, 6.8);
  for (const sg of [-1, 1]) {
    const [a, c] = sg < 0 ? [-half, -6.5] : [6.5, half];
    screen(K, a, c, FLOOR, h - 0.6, zg, [4, 6], 2.2);
    K.chamfer(N.pier, sg * 6.5 - 0.5, sg * 6.5 + 0.5, 0, h - 0.6, zd, zg + 0.8);
    K.chamfer(N.pier, sg * half - 0.8, sg * half + 0.8, -1, h - 0.6, -3, 0.8);
  }
  doors(K, -6, 6, FLOOR, zd, 3.3);
  screen(K, -6, 6, FLOOR + 3.75, h - 0.6, zd, [], 3, false);
  steps(K, -6.5, 6.5, 1.5);
  room(b, LOBBIES[5], 7);
}

export function buildLobbies(b: MeshBuilder) {
  if (b.lod === 2) return;
  for (const f of FOOTS) foot(f, b);
  endFeet(b);
  LINK_FRONTS.forEach((l, i) => linkFront(l, b, i));
  southFront(b);
  if (b.lod === 0) roundPavilion(b);
}
