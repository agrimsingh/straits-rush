// Structural members and fittings shared by every launch structure.
import type { CrowdSpot } from '../../../crowds/api';
import { sign } from '../../barriers';
import { E, Frame, Geo, UP, add, cross, dot, len, lerp, lerp3, mat, mul, norm, rng, shade, sub, type Mat, type V3 } from '../../geo';
import { blob } from '../../props';
import { fenceQuad } from '../../surface';
import type { Cell } from '../../textures';
import { LENT, type Lent } from '../leap-c/plan';
import { LAND, M, Pen, shadeStrip } from '../stunts/kit';
import type { Art } from './art';
import type { Variant } from './flag';
import { L } from './shader';

const mk = (c: number, pat: number, rough: number, metal = 0, glow = 0) => mat(c, { pat, rough, metal, glow, mode: E.none });
export const K = {
  ...M,
  block: (c: number, grooves = 0) => mk(c, L.block, 0.55, 0, grooves),
  rib: (c: number, pitch = 0.2) => mk(c, L.rib, 0.5, 0.25, pitch),
  led: (c: number, k = 1) => mk(c, L.led, 0.35, 0, k),
  skin: (c: number, band = 0) => mk(c, L.skin, 0.8, 0, band),
  ply: (c: number) => mk(c, L.ply, 0.7),
  glass: (c = 0x2a3238, k = 0.3) => mk(c, L.glass, 0.12, 0.6, k),
  chase: (c: number, k = 0.8) => mk(c, L.chase, 0.5, 0, k * 0.5),
};

export interface Look {
  v: Variant; clad: boolean;
  /** Main structural steel, secondary steel, aluminium truss, dark iron. */
  main: Mat; second: Mat; alu: Mat; iron: Mat; galv: Mat;
  accent: number; accent2: number; dark: number; pale: number;
  blockA: number; blockB: number;
  deck: Mat;
  /** Glow of printed boards after dark. */
  lit?: number;
}

export function lookOf(v: Variant): Look {
  const clad = v === 'clad';
  return clad ? {
    v, clad, main: K.coat(0xc9c8c2, 0.5), second: K.coat(0x3a3f46, 0.55), alu: K.steel(0xb4b8bc, 0.5, 0.42), iron: K.coat(0x2c2f33, 0.6), galv: K.steel(0x9a9ea2, 0.5, 0.5),
    accent: 0x1f4e8c, accent2: 0xd8a01c, dark: 0x24282e, pale: 0xd6d4cc, blockA: 0xc4c3bd, blockB: 0x2c4c78, deck: K.ply(0x6e5a44),
  } : {
    v, clad, main: K.coat(0x8d9296, 0.5), second: K.coat(0xa8483a, 0.5), alu: K.steel(0xb8bcc0, 0.5, 0.42), iron: K.coat(0x33363a, 0.6), galv: K.steel(0xa0a4a8, 0.5, 0.5),
    accent: 0xa63a30, accent2: 0xd09a24, dark: 0x2a2d31, pale: 0xd8d6ce, blockA: 0xaeb0b0, blockB: 0x9e3a32, deck: K.grate(0x8a8e92),
  };
}

export const TEAL = 0x3fc8b0, GOLD = 0xf0b020;

/** One culling cell of geometry. */
export interface Part { near: Geo; far: Geo; sign: Geo; fence: Geo; shade: Geo; lent?: Lent }

/** Everything a build produces. */
export class Yard {
  parts = new Map<number, Part>();
  crew: CrowdSpot[] = [];
  /** Footprints to keep clear of onlookers, plants and city furniture. */
  clear: { ring: [number, number][]; y: number; trees: boolean }[] = [];
  readonly look: Look;
  constructor(v: Variant, readonly art: Art, readonly hi: boolean, look?: Look) { this.look = look ?? lookOf(v); }

  /** Whether pieces tagged for lending are kept apart. */
  lend = false;
  /** Holds the edges and corner rigs before the ramp while another layer may take them over. */
  apart: Yard | null = null;
  /** Draw a piece another layer may take over. */
  lendable(tag: Lent, key: number, seed: number, fn: (b: B) => void) {
    if (!this.lend) { this.draw(key, seed, fn); return; }
    const k = Math.floor(key) + 1e5 * (LENT.indexOf(tag) + 1), p = this.part(k);
    p.lent = tag;
    for (const fine of [true, false]) fn(new B(fine ? p.near : p.far, p, this, fine, seed));
  }
  part(key: number): Part {
    let p = this.parts.get(key);
    if (!p) this.parts.set(key, (p = { near: new Geo(), far: new Geo(), sign: new Geo(), fence: new Geo(), shade: new Geo() }));
    return p;
  }
  /** Draw a structure at both levels of detail. */
  draw(key: number, seed: number, fn: (b: B) => void) {
    const p = this.part(Math.floor(key));
    for (const fine of [true, false]) fn(new B(fine ? p.near : p.far, p, this, fine, seed));
  }
  /** Keep a rectangle of frame f clear. */
  reserve(f: Frame, x0: number, z0: number, x1: number, z1: number, trees = false) {
    const ring = [f.p(x0, 0, z0), f.p(x1, 0, z0), f.p(x1, 0, z1), f.p(x0, 0, z1)].map((p): [number, number] => [p[0], p[2]]);
    this.clear.push({ ring, y: f.o[1], trees });
  }
  person(f: Frame, x: number, y: number, z: number, pose = 'watch', turn = 0) {
    const p = f.p(x, y, z);
    this.crew.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: Math.atan2(-f.z[0], -f.z[2]) + turn, pose, style: 'staff', pinned: true });
  }
}


export class B extends Pen {
  readonly R: () => number;
  readonly k: Look;
  constructor(g: Geo, readonly part: Part, readonly y: Yard, fine: boolean, seed: number) {
    super(g, LAND, (seed % 89) / 9, fine);
    this.R = rng(seed * 7919 + 13); this.k = y.look; this.use();
  }
  get art() { return this.y.art; }

  /** Cheap tube: three sides far away. */
  t(a: V3, b: V3, r: number, m: Mat, seg = 5) { this.g.tube(a, b, r, r, m, this.fine ? seg : 3); }

  /** Box truss of four chords laced on its faces. */
  truss(a: V3, b: V3, w: number, m: Mat = this.k.alu, up: V3 = UP, h = w, r = Math.max(0.022, w * 0.06)) {
    const ax = sub(b, a), Ln = len(ax);
    if (Ln < 0.05) return;
    const f = Frame.along(a, ax, up);
    const C: [number, number][] = [[w / 2, h / 2], [-w / 2, h / 2], [-w / 2, -h / 2], [w / 2, -h / 2]];
    const P = (i: number, z: number) => f.p(C[i & 3]![0], C[i & 3]![1], -z);
    for (let i = 0; i < 4; i++) this.t(P(i, 0), P(i, Ln), this.fine ? r : r * 1.5, m, 5);
    const pitch = Math.max(w, h) * (this.fine ? 1.15 : 2.6), n = Math.max(1, Math.round(Ln / pitch));
    for (let j = 0; j < n; j++) {
      const z0 = (j / n) * Ln, z1 = ((j + 1) / n) * Ln;
      for (let i = 0; i < 4; i++) {
        if (!this.fine && i % 2) continue;
        const s = (j + i) % 2;
        this.g.tube(P(i, s ? z1 : z0), P(i + 1, s ? z0 : z1), r * (this.fine ? 0.55 : 0.9), r * (this.fine ? 0.55 : 0.9), m, 3);
      }
    }
    if (this.fine) {
      const sp = Math.max(1, Math.round(Ln / 3));
      for (let j = 0; j <= sp; j++) {
        const z = (j / sp) * Ln;
        for (let i = 0; i < 4; i++) this.g.tube(P(i, z), P(i + 1, z), r * 0.6, r * 0.6, m, 3);
        if (j > 0 && j < sp) for (let i = 0; i < 4; i++) this.g.tube(P(i, z - 0.05), P(i, z + 0.05), r * 1.5, r * 1.5, shade(m, 0.8), 5);
      }
    }
  }

  /** I-section girder. `up` is the direction of its depth. */
  girder(a: V3, b: V3, w: number, h: number, m: Mat, up: V3 = UP) {
    const ax = sub(b, a), Ln = len(ax);
    if (Ln < 0.05) return;
    const t = mul(ax, 1 / Ln);
    let s = cross(t, up); if (len(s) < 1e-3) s = cross(t, [1, 0, 0]);
    s = norm(s);
    const u = cross(s, t);
    if (!this.fine) { this.bar(a, b, w, h, m, s); return; }
    const fl = Math.max(0.02, h * 0.1);
    for (const k of [-1, 1]) this.bar(add(a, u, k * (h - fl) / 2), add(b, u, k * (h - fl) / 2), w, fl, m, s, true);
    this.bar(a, b, Math.max(0.015, w * 0.12), h - fl * 2, shade(m, 0.78), s);
  }

  /** Lattice girder between two chords in one plane. */
  lattice(a: V3, b: V3, h: number, m: Mat, up: V3 = UP, r = 0.05, web: Mat = m) {
    const ax = sub(b, a), Ln = len(ax), t = mul(ax, 1 / Ln), u = norm(add(up, t, -dot(up, t)));
    const A = add(a, u, h / 2), Bq = add(b, u, h / 2), C = add(a, u, -h / 2), D = add(b, u, -h / 2);
    this.t(A, Bq, r, m, 6); this.t(C, D, r, m, 6);
    const n = Math.max(1, Math.round(Ln / (h * (this.fine ? 1 : 1.6))));
    for (let i = 0; i < n; i++) {
      const p = i / n, q = (i + 1) / n;
      this.t(i % 2 ? lerp3(A, Bq, p) : lerp3(C, D, p), i % 2 ? lerp3(C, D, q) : lerp3(A, Bq, q), r * 0.6, web, 4);
      if (this.fine) this.t(lerp3(A, Bq, p), lerp3(C, D, p), r * 0.5, web, 4);
    }
    this.t(Bq, D, r * 0.6, web, 4);
  }

  /** Tube-and-fitting scaffold filling a box of frame f. */
  scaffold(f: Frame, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, bay = 2, lift = 2, m: Mat = this.k.galv) {
    const nx = Math.max(1, Math.round((x1 - x0) / bay)), nz = Math.max(1, Math.round((z1 - z0) / bay)), ny = Math.max(1, Math.round((y1 - y0) / lift));
    const X = (i: number) => lerp(x0, x1, i / nx), Z = (i: number) => lerp(z0, z1, i / nz), Y = (i: number) => lerp(y0, y1, i / ny);
    const r = this.fine ? 0.03 : 0.05;
    for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) {
      if (!this.fine && i > 0 && i < nx && k > 0 && k < nz) continue;
      this.t(f.p(X(i), y0, Z(k)), f.p(X(i), y1, Z(k)), r, m, 5);
      if (this.fine) {
        this.box(f, X(i), y0 + 0.03, Z(k), 0.4, 0.06, 0.25, K.beam(0x7a6448));
        this.g.tube(f.p(X(i), y0 + 0.06, Z(k)), f.p(X(i), y0 + 0.3, Z(k)), 0.045, 0.045, this.k.iron, 5);
      }
    }
    for (let j = 1; j <= ny; j++) {
      const y = Y(j);
      for (let k = 0; k <= nz; k++) if (this.fine || k === 0 || k === nz) this.t(f.p(x0 - 0.08, y, Z(k)), f.p(x1 + 0.08, y, Z(k)), r * 0.9, m, 4);
      for (let i = 0; i <= nx; i++) if (this.fine || i === 0 || i === nx) this.t(f.p(X(i), y - 0.06, z0 - 0.08), f.p(X(i), y - 0.06, z1 + 0.08), r * 0.9, m, 4);
      if (this.fine) for (let i = 0; i <= nx; i++) for (const z of [z0, z1]) this.g.tube(f.p(X(i), y - 0.05, z), f.p(X(i), y + 0.05, z), 0.06, 0.06, this.k.iron, 6);
      for (let i = 0; i < nx; i++) {
        if ((i + j) % 2 && nx > 1) continue;
        const s = j % 2 ? 1 : 0;
        for (const z of [z0, z1]) this.t(f.p(X(i + s), Y(j - 1) + 0.1, z), f.p(X(i + 1 - s), y, z), r * 0.8, m, 4);
      }
      for (let k = 0; k < nz; k++) for (const x of [x0, x1]) this.t(f.p(x, Y(j - 1) + 0.1, Z(j % 2 ? k : k + 1)), f.p(x, y, Z(j % 2 ? k + 1 : k)), r * 0.8, m, 4);
    }
  }

  /** Guard rail from a to b (floor points). */
  rail(a: V3, b: V3, m: Mat = this.k.galv, h = 1.1, toe = true) {
    const Ln = len(sub(b, a)), n = Math.max(1, Math.round(Ln / 2));
    this.t(add(a, UP, h), add(b, UP, h), 0.028, m, 5);
    if (this.fine) this.t(add(a, UP, h * 0.5), add(b, UP, h * 0.5), 0.022, m, 4);
    for (let i = 0; i <= n; i++) { const p = lerp3(a, b, i / n); this.t(p, add(p, UP, h), 0.028, m, 4); }
    if (toe && this.fine) this.bar(add(a, UP, 0.08), add(b, UP, 0.08), 0.03, 0.15, K.coat(this.k.accent2, 0.6));
  }

  /** Straight stair from a (foot) to b (head). */
  stair(a: V3, b: V3, w = 0.9) {
    const d = sub(b, a), s = norm(cross(d, UP)), n = Math.max(2, Math.round(d[1] / 0.22));
    for (const k of [-1, 1]) {
      const A = add(a, s, (k * w) / 2), C = add(b, s, (k * w) / 2);
      this.bar(A, C, 0.05, 0.2, this.k.galv, s);
      this.t(add(A, UP, 1), add(C, UP, 1), 0.025, this.k.galv, 4);
      for (const u of [0, 0.5, 1]) { const p = lerp3(A, C, u); this.t(p, add(p, UP, 1), 0.025, this.k.galv, 4); }
    }
    if (!this.fine) { this.quad(add(a, s, -w / 2), add(a, s, w / 2), add(b, s, w / 2), add(b, s, -w / 2), UP, K.grate()); return; }
    for (let i = 1; i < n; i++) { const p = lerp3(a, b, i / n); this.bar(add(p, s, -w / 2), add(p, s, w / 2), 0.26, 0.04, K.grate()); }
  }

  ladder(f: Frame, x: number, z: number, y0: number, y1: number) {
    for (const k of [-0.22, 0.22]) this.t(f.p(x + k, y0, z), f.p(x + k, y1 + 1, z), 0.022, this.k.galv, 4);
    if (this.fine) for (let y = y0 + 0.3; y < y1; y += 0.3) this.t(f.p(x - 0.22, y, z), f.p(x + 0.22, y, z), 0.015, this.k.galv, 3);
  }

  /** Printed face in frame f looking along +z. Drawn once. */
  print(f: Frame, x: number, y: number, z: number, w: number, h: number, cell: Cell, age = 0.25, glow = 0.2) {
    if (!this.fine) return;
    sign(this.part.sign, f.p(x - w / 2, y - h / 2, z), f.p(x + w / 2, y - h / 2, z), f.p(x + w / 2, y + h / 2, z), f.p(x - w / 2, y + h / 2, z), cell, this.k.lit === undefined ? glow : this.k.lit * (0.6 + glow), 0.3, { age, back: true });
  }
  /** Printed quad a (bottom left) to d (top left). */
  printQ(a: V3, b: V3, c: V3, d: V3, cell: Cell, age = 0.3, u?: [number, number]) {
    if (this.fine) sign(this.part.sign, a, b, c, d, cell, this.k.lit === undefined ? 0.15 : this.k.lit * 0.75, 0.2, { age, back: true, u });
  }
  /** Framed board with thickness. */
  board(f: Frame, x: number, y: number, z: number, w: number, h: number, cell: Cell, both = false, depth = 0.08, frame: Mat = this.k.iron) {
    this.box(f, x, y, z, w + 0.1, h + 0.1, depth, frame, 0, true);
    this.print(f, x, y, z + depth / 2 + 0.012, w, h, cell);
    if (both) this.print(f.child(x, 0, z, Math.PI), 0, y, depth / 2 + 0.012, w, h, cell);
  }
  mesh(a: V3, b: V3, c: V3, d: V3, kind = 0, col: V3 = [0.3, 0.32, 0.34], extra = 0) { if (this.fine) fenceQuad(this.part.fence, a, b, c, d, kind, col, extra); }
  shadow(p: V3, r: number, k = 0.9) { if (this.fine) blob(this.part.shade, p, r, r, k); }
  strip(a: V3[], b: V3[], k = 1) { if (this.fine) shadeStrip(this.part.shade, a, b, k); }

  /** Precast ballast block. */
  ballast(f: Frame, x: number, y: number, z: number, w: number, h: number, d: number) {
    this.box(f, x, y + h / 2, z, w, h, d, K.concrete(0x9c988f, 1.6), 0.04, false, 0.6);
    if (this.fine) for (const k of [-0.25, 0.25]) this.box(f, x + k * w, y + h + 0.02, z, 0.12, 0.05, 0.04, this.k.iron);
  }

  /** Floodlight head on a yoke, facing +z and tilted down. */
  flood(f: Frame, x: number, y: number, z: number, s = 1) {
    const g = f.child(x, y, z).pitch(0.6);
    this.box(g, 0, 0, 0, 0.7 * s, 0.6 * s, 0.12 * s, this.k.iron, 0, true);
    this.quad(g.p(-0.3 * s, -0.25 * s, 0.065 * s), g.p(0.3 * s, -0.25 * s, 0.065 * s), g.p(0.3 * s, 0.25 * s, 0.065 * s), g.p(-0.3 * s, 0.25 * s, 0.065 * s), g.z, K.lamp(0xfff2dc, 3));
  }

  /** Row of signal lamps in a black housing. */
  signals(f: Frame, x: number, y: number, z: number, n: number, col: number, pitch = 0.7) {
    const w = n * pitch;
    this.box(f, x, y, z, w + 0.2, 0.9, 0.3, K.coat(0x1c1e21, 0.6), 0.02, true);
    for (let i = 0; i < n; i++) for (const dy of this.fine ? [0.2, -0.2] : [0]) {
      const cx = x - w / 2 + (i + 0.5) * pitch, r = this.fine ? 0.15 : 0.25;
      this.g.tube(f.p(cx, y + dy, z + 0.14), f.p(cx, y + dy, z + 0.18), r, r, K.led(col, 1.4), this.fine ? 10 : 6, true);
      if (this.fine) this.box(f, cx, y + dy + 0.18, z + 0.24, 0.36, 0.03, 0.18, this.k.iron, 0, true);
    }
  }

  /** Broadcast camera on a pedestal. */
  camera(f: Frame, x: number, y: number, z: number, yaw = 0) {
    const g = f.child(x, y, z, yaw), dk = K.coat(0x2a2c30, 0.5);
    for (let i = 0; i < 3; i++) { const a = i * 2.094; this.t(g.p(Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4), g.p(0, 1.2, 0), 0.02, dk, 3); }
    this.box(g, 0, 1.4, 0, 0.3, 0.36, 0.7, K.coat(0x8a8e92, 0.5), 0.03, true);
    this.box(g, 0, 1.4, 0.55, 0.34, 0.34, 0.45, dk, 0.02, true);
    if (this.fine) { this.box(g, -0.2, 1.68, 0.1, 0.25, 0.18, 0.2, dk, 0, true); this.quad(g.p(-0.13, 1.27, 0.78), g.p(0.13, 1.27, 0.78), g.p(0.13, 1.53, 0.78), g.p(-0.13, 1.53, 0.78), g.z, K.glass(0x101418, 0)); }
  }

  /** Stack of tyres. */
  tyres(p: V3, n = 4, cap?: number) {
    const f = Frame.at(p, 0), rub = K.rubber(0x262627);
    if (!this.fine) { this.g.tube(p, add(p, UP, n * 0.26), 0.33, 0.33, rub, 6, true); return; }
    for (let i = 0; i < n; i++) {
      const y = i * 0.26, m = i === n - 1 && cap ? K.coat(cap, 0.7) : rub;
      this.turn(f, [[0.3, y, 0.34, y + 0.06, rub], [0.34, y + 0.06, 0.34, y + 0.2, rub], [0.34, y + 0.2, 0.3, y + 0.26, rub]], 10);
      if (i === n - 1) this.turn(f, [[0.3, y + 0.26, 0.18, y + 0.26, m], [0.18, y + 0.26, 0.18, y + 0.05, K.hole]], 10);
    }
  }

  /** Flight case. */
  crate(f: Frame, x: number, y: number, z: number, w = 1, h = 0.7, d = 0.6) {
    this.box(f, x, y + h / 2, z, w, h, d, K.coat(0x2e3034, 0.6), 0.02);
    if (this.fine) for (const k of [-1, 1]) this.box(f, x + (k * w) / 2, y + h / 2, z + d / 2, 0.04, h, 0.04, this.k.alu);
  }
  extinguisher(f: Frame, x: number, y: number, z: number) {
    if (!this.fine) return;
    this.turn(f.child(x, y, z), [[0.09, 0, 0.09, 0.5, K.coat(0xb02a22, 0.4)], [0.09, 0.5, 0.03, 0.58, K.coat(0xb02a22, 0.4)], [0.03, 0.58, 0.03, 0.66, this.k.iron]], 8);
  }
  cabinet(f: Frame, x: number, y: number, z: number, w = 0.8, h = 1.2, d = 0.45) {
    this.box(f, x, y + h / 2, z, w, h, d, K.coat(0x9a9c98, 0.55), 0.02);
    if (this.fine) {
      this.box(f, x, y + h + 0.03, z + 0.03, w + 0.08, 0.05, d + 0.1, this.k.iron, 0, true);
      this.quad(f.p(x - w * 0.3, y + h * 0.6, z + d / 2 + 0.01), f.p(x + w * 0.3, y + h * 0.6, z + d / 2 + 0.01), f.p(x + w * 0.3, y + h * 0.85, z + d / 2 + 0.01), f.p(x - w * 0.3, y + h * 0.85, z + d / 2 + 0.01), f.z, K.rib(0x55585c, 0.05), [0, 0, 0, w * 0.6, h * 0.25, w * 0.6, h * 0.25, 0]);
      this.box(f, x + w * 0.35, y + h * 0.45, z + d / 2 + 0.02, 0.03, 0.12, 0.03, this.k.iron);
    }
  }

  /** Tall printed banner on a pole. */
  banner(f: Frame, h: number, cell: Cell, w = 0.75) {
    this.t(f.p(0, 0, 0), f.p(0, h, 0), 0.04, this.k.alu, 5);
    const y0 = Math.max(1.2, h - 0.1 - w * cell.aspect), y1 = h - 0.1;
    for (const y of [y0, y1]) this.t(f.p(0, y, 0), f.p(w + 0.05, y, 0), 0.02, this.k.alu, 3);
    if (!this.fine) return;
    // The print runs up the cloth.
    const g = this.part.sign, m = [this.k.lit ?? 0.2, 0, 0.2, 0], c: V3 = [1, 1, 1], N = 4, ph = this.R() * 9, base = g.count;
    for (let i = 0; i <= N; i++) {
      const u = i / N, y = lerp(y0, y1, u), tu = lerp(cell.u0, cell.u1, u);
      g.raw(f.p(0.04, y, 0), f.z, tu, cell.v1, c, m, [0.01, ph, u, 1]);
      g.raw(f.p(w, y, 0), f.z, tu, cell.v0, c, m, [0.06, ph, u + 0.3, 1]);
      if (i) { const a = base + (i - 1) * 2; g.idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    }
  }
}
