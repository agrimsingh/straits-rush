// Structural members and fittings shared by gantries, gates and floating pads.
import { sign } from '../../barriers';
import type { Ctx } from '../../ctx';
import { E, Frame, Geo, UP, add, len, lerp3, mat, mul, rng, shade, sub, type Mat, type V3 } from '../../geo';
import { blob } from '../../props';
import type { Cell } from '../../textures';
import { Brush, C, M } from '../stunts-d/kit';
import type { Art } from './art';
import { D2 } from './shader';

const mk = (c: number, pat: number, rough: number, metal = 0, glow = 0) => mat(c, { pat, rough, metal, glow, mode: E.none });
export const K = {
  ...M,
  poly: (c: number, kind = 0, rough = 0.55) => mk(c, D2.poly, rough, 0, kind),
  chequer: (c = 0xd8d6d0, q = 0.25) => mk(c, D2.chequer, 0.7, 0, q),
  start: (k = 2.2) => mk(0xff0800, D2.start, 0.3, 0, k),
  mat: (c: number) => mk(c, D2.mat, 0.6),
  lamp: (c: number, k = 1.5) => mk(c, D2.lamp, 0.3, 0, k),
  cushion: (c: number, p = 1) => mk(c, D2.cushion, 0.6, 0, p),
  chase: (c: number, k = 0.6) => mk(c, D2.chase, 0.55, 0, k),
};

const DRY = -1000;

export interface Look {
  night: boolean; alu: Mat; iron: Mat; galv: Mat;
  accent: number; pale: number; cue: number;
}

const ACCENT: Record<string, number> = { 'night-circuit': 0x8e3a34, river: 0x3c4c60, skyline: 0x3a4e68, heritage: 0x8a3a32 };

export function lookOf(ctx: Ctx): Look {
  const theme = ctx.theme.id, night = theme === 'night-circuit';
  return {
    night, accent: ACCENT[theme] ?? ACCENT.skyline!, cue: 0x4aa898, pale: 0xd6d4cc,
    alu: night ? K.steel(0xc8ccd0, 0.15, 0.5) : K.steel(0xb8bcc0, 0.4, 0.45), iron: K.coat(0x2e3135, 0.6), galv: K.steel(0x9da1a5, 0.5, 0.48),
  };
}

export interface Out { near: Geo; far: Geo; sign: Geo; shade: Geo; fx: Geo; decal: Geo; lamps: { p: V3; r: number; k: number }[] }
export const out = (): Out => ({ near: new Geo(), far: new Geo(), sign: new Geo(), shade: new Geo(), fx: new Geo(), decal: new Geo(), lamps: [] });

export class Rig extends Brush {
  readonly R: () => number;
  constructor(readonly o: Out, readonly k: Look, readonly art: Art, fine: boolean, seed: number, water = DRY) {
    super(fine ? o.near : o.far, (seed % 89) / 10, fine);
    this.water = water; this.R = rng(seed * 31 + 7); this.use();
  }
  override use(w = 0, h = 0, seed = this.seed) { this.g.ext = [w, h, this.water, seed]; return this; }
  vary(m: Mat, a = 0.2) { return shade(m, 1 - a / 2 + this.R() * a); }

  t(a: V3, b: V3, r: number, m: Mat, seg = 5) { this.g.tube(a, b, r, r, m, this.fine ? seg : 3); }

  /** Box truss of four chords laced on every face. */
  truss(a: V3, b: V3, w: number, m: Mat = this.k.alu, up: V3 = UP, h = w, r = Math.max(0.025, w * 0.06)) {
    const ax = sub(b, a), L = len(ax);
    if (L < 0.05) return;
    const f = Frame.along(a, ax, up);
    const Q: [number, number][] = [[w / 2, h / 2], [-w / 2, h / 2], [-w / 2, -h / 2], [w / 2, -h / 2]];
    const P = (i: number, z: number) => f.p(Q[i & 3]![0], Q[i & 3]![1], -z);
    for (let i = 0; i < 4; i++) this.t(P(i, 0), P(i, L), this.fine ? r : r * 1.5, m, 5);
    const n = Math.max(1, Math.round(L / (Math.max(w, h) * (this.fine ? 1.1 : 2.4))));
    const br = r * (this.fine ? 0.55 : 0.9);
    for (let j = 0; j < n; j++) {
      const z0 = (j / n) * L, z1 = ((j + 1) / n) * L;
      for (let i = 0; i < 4; i++) {
        if (!this.fine && i % 2) continue;
        const s = (j + i) % 2;
        this.g.tube(P(i, s ? z1 : z0), P(i + 1, s ? z0 : z1), br, br, m, 3);
      }
    }
    if (this.fine) {
      const sp = Math.max(1, Math.round(L / 3));
      for (let j = 0; j <= sp; j++) {
        const z = (j / sp) * L;
        for (let i = 0; i < 4; i++) this.g.tube(P(i, z), P(i + 1, z), r * 0.6, r * 0.6, m, 3);
        if (j > 0 && j < sp) for (let i = 0; i < 4; i++) this.g.tube(P(i, z - 0.05), P(i, z + 0.05), r * 1.5, r * 1.5, shade(m, 0.8), 5);
      }
    }
  }

  /** Printed face looking along +z of f. */
  print(f: Frame, x: number, y: number, z: number, w: number, h: number, cell: Cell, glow = 0.3, age = 0.2) {
    if (this.fine) sign(this.o.sign, f.p(x - w / 2, y - h / 2, z), f.p(x + w / 2, y - h / 2, z), f.p(x + w / 2, y + h / 2, z), f.p(x - w / 2, y + h / 2, z), cell, glow, 0.3, { age, back: true });
  }
  /** Framed board with thickness. */
  board(f: Frame, x: number, y: number, z: number, w: number, h: number, cell: Cell, depth = 0.1, frame: Mat = this.k.iron, glow = 0.3) {
    this.box(f, x, y, z, w + 0.12, h + 0.12, depth, frame, 0, true);
    this.print(f, x, y, z + depth / 2 + 0.015, w, h, cell, glow);
  }
  /** Face of a patterned panel. */
  face(f: Frame, x: number, y: number, z: number, w: number, h: number, m: Mat, ex = this.water, flip = false) {
    this.set(w, h, ex); this.panel(f, x, y, z, w, h, m, flip); this.use();
  }
  /** Panel with its u axis running up f. */
  climb(f: Frame, x: number, y: number, z: number, w: number, h: number, m: Mat) {
    this.face(new Frame(f.p(x, y, z), f.y, mul(f.x, -1), f.z), 0, 0, 0, h, w, m);
  }
  shadow(p: V3, r: number, k = 0.9) { if (this.fine) blob(this.o.shade, p, r, r, k); }

  ballast(f: Frame, x: number, y: number, z: number, w: number, h: number, d: number) {
    this.box(f, x, y + h / 2 - 0.15, z, w, h + 0.3, d, this.vary(K.concrete(0x9c988f, 1.6), 0.12), 0.05, false, 0.6);
    if (this.fine) {
      for (const k of [-0.3, 0.3]) this.box(f, x + k * w, y + h + 0.02, z, 0.14, 0.05, 0.05, this.k.iron);
      this.box(f, x, y + h + 0.015, z, w * 0.6, 0.03, d * 0.6, this.k.galv);
      for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) this.bolt(f.p(x + i * w * 0.25, y + h + 0.03, z + j * d * 0.25), f.y, 0.03);
    }
  }

  /** Floodlight head on a yoke, facing +z and tilted down. */
  flood(f: Frame, x: number, y: number, z: number, s = 1, tilt = 0.6) {
    const g = f.child(x, y, z).pitch(tilt);
    this.box(g, 0, 0, 0, 0.6 * s, 0.45 * s, 0.14 * s, this.k.iron, 0, true);
    this.face(g, 0, 0, 0.07 * s + 0.01, 0.5 * s, 0.36 * s, K.lamp(0xfff0d8, 2.2), 0);
    if (this.fine) for (const k of [-1, 1]) this.t(f.p(x + k * 0.33 * s, y, z), f.p(x + k * 0.33 * s, y + 0.35 * s, z), 0.02, this.k.iron, 3);
  }

  /** Round lens in the xy plane of f. */
  lens(f: Frame, x: number, y: number, z: number, r: number, m: Mat, ex: number) {
    this.set(0, 0, ex);
    this.quad(f.p(x - r, y - r, z), f.p(x + r, y - r, z), f.p(x + r, y + r, z), f.p(x - r, y + r, z), f.z, m, [-1, -1, 1, -1, 1, 1, -1, 1]);
    this.use();
  }

  /** Row of start light housings hung under `y`. */
  startLights(f: Frame, cx: number, y: number, z: number, live: boolean, s = 1) {
    const pitch = 1.05 * s, w = pitch * 5 + 0.3, h = 1.5 * s, cy = y - h / 2, black = K.coat(0x1c1d20, 0.6);
    for (const k of [-0.4, 0.4]) this.bar(f.p(cx - w / 2, cy + k * h, z), f.p(cx + w / 2, cy + k * h, z), 0.1, 0.1, this.k.galv, f.z, true);
    for (const k of [-0.35, 0.35]) this.t(f.p(cx + k * w, cy - 0.4 * h, z), f.p(cx + k * w, y + 0.7, z), 0.05, this.k.galv, 4);
    for (let i = 0; i < 5; i++) {
      const x = cx + (i - 2) * pitch;
      this.box(f, x, cy, z + 0.12, 0.8 * s, 1.4 * s, 0.3, K.coat(0x26282c, 0.55), 0, true);
      for (const dy of [-0.3, 0.3]) {
        const ly = cy + dy * s, r = 0.24 * s;
        if (this.fine) this.g.tube(f.p(x, ly, z + 0.26), f.p(x, ly, z + 0.3), r + 0.04, r + 0.04, black, 12);
        this.lens(f, x, ly, z + 0.29, r, K.start(), live ? i : 9);
        if (this.fine) {
          // Hood over the lens.
          const n = 6;
          for (let j = 0; j < n; j++) {
            const a0 = (j / n) * Math.PI, a1 = ((j + 1) / n) * Math.PI, R = r + 0.04;
            const P = (a: number, d: number) => f.p(x + Math.cos(a) * R, ly + Math.sin(a) * R, z + 0.27 + d * Math.sin(a) + 0.03);
            const nn = f.d(Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2), 0);
            this.quad(P(a0, 0), P(a1, 0), P(a1, 0.22), P(a0, 0.22), nn, black);
            this.quad(P(a0, 0), P(a1, 0), P(a1, 0.22), P(a0, 0.22), mul(nn, -1), black, undefined, 0.5);
          }
        }
      }
    }
    return y - h;
  }

  /** Beacon lamp on a short base. */
  beacon(p: V3, col: number, blink = true, s = 1) {
    const f = Frame.at(p, 0, s);
    this.turn(f, [[0.13, 0, 0.13, 0.08, this.k.iron]], 8);
    this.set(0, 0, blink ? 1 : -1, this.seed + p[0] * 0.37);
    this.turn(f, [[0.1, 0.08, 0.09, 0.26, K.lamp(col, 1.8)], [0.09, 0.26, 0.01, 0.3, K.lamp(col, 1.8)]], 8);
    this.use();
  }

  /** Energy-absorbing block. */
  block(f: Frame, x: number, y: number, z: number, w: number, h: number, d: number, col: number) {
    this.box(f, x, y + h / 2, z, w, h, d, this.vary(K.cushion(col, w / 2), 0.1), 0.06);
    if (this.fine) for (const k of [-0.3, 0.3]) this.box(f, x + k * w, y + h / 2, z, 0.06, h + 0.02, d + 0.02, K.rubber(0x1e1e20));
  }

  /** Guard rail from a to b. */
  guard(a: V3, b: V3, h = 1.1, m: Mat = this.k.galv) {
    const n = Math.max(1, Math.round(len(sub(b, a)) / 2));
    this.t(add(a, UP, h), add(b, UP, h), 0.03, m, 5);
    if (this.fine) this.t(add(a, UP, h / 2), add(b, UP, h / 2), 0.022, m, 4);
    for (let i = 0; i <= n; i++) { const p = lerp3(a, b, i / n); this.t(p, add(p, UP, h), 0.03, m, 4); }
  }
}

export const TEAL = C.boost;
export const both = (o: Out, k: Look, art: Art, seed: number, fn: (b: Rig) => void, water = DRY) => { for (const fine of [true, false]) fn(new Rig(o, k, art, fine, seed, water)); };
/** Frame at p whose +z looks toward `eye`. */
export const facing = (p: V3, eye: V3) => Frame.at(p, Math.atan2(eye[0] - p[0], eye[2] - p[2]));
