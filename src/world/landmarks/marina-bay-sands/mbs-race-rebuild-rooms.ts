// Furnished rooms behind the rebuilt glazing, and the glazing that stands in for them.
import { rng, type MeshBuilder, type Surface } from '../_kit/kit';
import { CF, packU, packV, roomAux, tag, WF, type Rect } from './mbs-race-rebuild-look';
import type { RMats } from './mbs-race-rebuild-mats';
import { POT_H } from './podium-front';
import { bx, cb, faceUV, hexTint } from './podium-geo';

export interface RoomSpec { bay: number; plate: number; warm: number; lev: number; seed: number; style?: number }

/** Atlas picture on a quad facing +z. */
export function picture(b: MeshBuilder, s: Surface, r: Rect, x0: number, x1: number, y0: number, y1: number, z: number, gain = 1) {
  const u0 = r[0] + 2, u1 = r[0] + r[2] - 2, v1 = 2048 - r[1] - 2, v0 = 2048 - r[1] - r[3] + 2;
  b.shade({ glow: gain, phase: 63 }, () => b.quad(s, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [u0, v0, u1, v1]));
}

/** Opaque glazing over a virtual room spanning x0..x1 and y0..y1; the visible part may be smaller. */
export function pane(b: MeshBuilder, s: Surface, R: RoomSpec, x0: number, x1: number, y0: number, y1: number, z: number, clip?: [number, number, number, number]) {
  const [a, c, lo, hi] = clip ?? [x0, x1, y0, y1], W = x1 - x0, H = y1 - y0;
  if (c - a < 0.01 || hi - lo < 0.01) return;
  b.shade({ glow: R.lev, phase: tag(R.bay, roomAux(R.plate, R.style ?? WF.photo, R.warm, R.seed)) }, () =>
    b.quad(s, [a, lo, z], [c, lo, z], [c, hi, z], [a, hi, z], [packU(a - x0, W), packV(lo - y0, H), packU(c - x0, W), packV(hi - y0, H)]));
}

const WOODS = [0x6a4a30, 0x8a6444, 0x4a3426, 0xa08060];
const CLOTH = [0x7a4a3c, 0x3f5a58, 0xa08a68, 0x50586a, 0xc0b4a0, 0x66545a];
const GOODS = [0x2a2420, 0x946a48, 0xd0c8b8, 0x8a3a32, 0x3a4658, 0xb09a68];

export class Room {
  readonly r: () => number;
  readonly W: number; readonly D: number;
  private S: { wall: Surface; ceil: Surface; floor: Surface; obj: Surface; lamp: Surface };
  constructor(readonly b: MeshBuilder, readonly M: RMats, readonly R: RoomSpec, readonly x0: number, readonly x1: number, readonly y: number, readonly h: number, readonly z: number, readonly back: number) {
    this.r = rng(R.bay * 31 + R.seed * 7 + 3);
    this.W = x1 - x0; this.D = z - back;
    this.S = { wall: M.wall, ceil: M.ceil, floor: M.floor, obj: M.obj, lamp: R.warm < 0.4 ? M.lampWhite : M.lamp };
  }
  pick<T>(a: readonly T[]) { return a[Math.floor(this.r() * a.length)]; }
  private on(style: number, fn: () => void, k = 1, plate = this.R.plate, seed = this.R.seed) {
    this.b.shade({ glow: this.R.lev * k, phase: tag(this.R.bay, roomAux(plate, style, this.R.warm, seed)) }, fn);
  }
  /** Back wall, or a panel parallel to it. */
  backWall(style: number, o: { x0?: number; x1?: number; y0?: number; y1?: number; z?: number; k?: number; plate?: number } = {}) {
    const x0 = o.x0 ?? this.x0, x1 = o.x1 ?? this.x1, y0 = o.y0 ?? 0, y1 = o.y1 ?? this.h, z = o.z ?? this.back, W = x1 - x0, H = y1 - y0;
    this.on(style, () => this.b.quad(this.S.wall, [x0, this.y + y0, z], [x1, this.y + y0, z], [x1, this.y + y1, z], [x0, this.y + y1, z], [packU(0, W), packV(0, H), packU(W, W), packV(H, H)]), o.k, o.plate);
  }
  sideWall(style: number, x: number, dir: number, z1 = this.z, z0 = this.back) {
    const D = z1 - z0, H = this.h, y0 = this.y, y1 = y0 + H;
    const U = (v: number) => packU(v, D), V = (v: number) => packV(v, H);
    this.on(style, () => faceUV(this.b, this.S.wall, [[x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1]], [[U(0), V(0)], [U(D), V(0)], [U(D), V(H)], [U(0), V(H)]], [dir, 0, 0]), 0.85, this.R.plate, this.R.seed + 1);
  }
  slab(s: 'ceil' | 'floor', style: number, y: number, z0 = this.back, z1 = this.z, x0 = this.x0, x1 = this.x1) {
    const W = this.W, D = this.D, Y = this.y + y;
    const t = (x: number, z: number): [number, number] => [packU(x - this.x0, W), packV(this.z - z, D)];
    this.on(style, () => faceUV(this.b, s === 'ceil' ? this.S.ceil : this.S.floor, [[x0, Y, z1], [x1, Y, z1], [x1, Y, z0], [x0, Y, z0]], [t(x0, z1), t(x1, z1), t(x1, z0), t(x0, z0)], [0, s === 'ceil' ? -1 : 1, 0]));
  }
  shell(back: number, side: number, ceil: number, open: [boolean, boolean] = [false, false]) {
    this.backWall(back);
    if (!open[0]) this.sideWall(side, this.x0, 1);
    if (!open[1]) this.sideWall(side, this.x1, -1);
    this.slab('floor', 0, 0.02);
    this.slab('ceil', ceil, this.h);
  }
  o(c: number, fn: (s: Surface) => void, k = 1) { this.on(0, () => this.b.shade({ tint: hexTint(c) }, () => fn(this.S.obj)), k); }
  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number, skip = 'kb') { this.o(c, (s) => cb(this.b, s, x, this.y + y, z, w, h, d, skip)); }
  span(c: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, skip = 'kb') { this.o(c, (s) => bx(this.b, s, x0, this.y + y0, z0, x1, this.y + y1, z1, skip)); }
  cyl(c: number, x: number, y: number, z: number, rad: number, h: number, seg = 10, rTop?: number) { this.o(c, (s) => this.b.cylinder(s, x, this.y + y, z, rad, h, seg, { rTop, top: h < this.h - 0.1 })); }
  glow(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, k = 1.6, skip = 't') {
    this.b.shade({ glow: k * Math.min(1.2, this.R.lev), phase: tag(this.R.bay) }, () => bx(this.b, this.S.lamp, x0, this.y + y0, z0, x1, this.y + y1, z1, skip));
  }
  row(a: number, c: number, step: number, fn: (x: number, i: number) => void) {
    const n = Math.max(1, Math.floor((c - a) / step));
    for (let i = 0; i < n; i++) fn(a + ((i + 0.5) * (c - a)) / n, i);
  }
  column(x: number, z: number, rad = 0.4, c = 0xd8d2c8) { this.cyl(c, x, 0, z, rad, this.h, 12); }
  pendant(x: number, z: number, drop: number, rad = 0.22) {
    const y = this.h - drop;
    this.box(0x201c18, x, y, z, 0.03, drop, 0.03, 'ktb');
    this.b.shade({ glow: 1.8 * Math.min(1.2, this.R.lev), phase: tag(this.R.bay) }, () => this.b.cylinder(this.S.lamp, x, this.y + y - 0.3, z, rad, 0.32, 8, { rTop: rad * 0.7, top: false, bottom: true }));
  }
  /** Low run of dark shelving just inside the shopfront, leaving the bright ceiling in view. */
  racks(a: number, c: number, z: number) {
    if (c - a < 1.5) return;
    this.span(0x26221e, a, c, 0, 1.9, z - 0.4, z, 'b');
    for (let j = 0; j < 4; j++) this.span(0x8a847a, a, c, 0.3 + j * 0.45, 0.34 + j * 0.45, z, z + 0.03, 'ktblr');
    for (let x = a + 0.2; x < c - 0.3; x += 0.45) for (let j = 0; j < 4; j++) if (this.r() < 0.6) this.box(this.pick(GOODS), x, 0.34 + j * 0.45, z + 0.02, 0.3, 0.2 + 0.12 * this.r(), 0.03, 'ktblr');
  }
  /** Hanging linear fitting along x. */
  strip(x0: number, x1: number, z: number, drop: number) { this.glow(x0, x1, this.h - drop, this.h - drop + 0.07, z - 0.05, z + 0.05, 1.8, ''); }
  beams(step: number, c = 0xb8b0a4, depth = 0.4) { for (let x = this.x0 + step / 2; x < this.x1 - 0.5; x += step) this.span(c, x - 0.2, x + 0.2, this.h - depth, this.h, this.back, this.z, 'kft'); }
  table(x: number, z: number, top: number, seat: number) {
    this.box(top, x, 0.72, z, 0.9, 0.05, 0.9, '');
    this.box(0x2a2420, x, 0, z, 0.08, 0.72, 0.08, 'ktb');
    for (const s of [-1, 1]) {
      this.box(seat, x + s * 0.72, 0.4, z, 0.46, 0.08, 0.46, 'b');
      this.box(seat, x + s * 0.93, 0.48, z, 0.07, 0.45, 0.46, 'b');
      this.box(0x2a2420, x + s * 0.72, 0, z, 0.06, 0.4, 0.06, 'ktb');
    }
  }
  cocktail(x: number, z: number) { this.cyl(0xe8e4dc, x, 0, z, 0.3, 1.05, 10, 0.4); }
  sofa(x: number, z: number, w: number, c: number) {
    this.box(c, x, 0.1, z, w, 0.35, 0.9);
    this.box(c, x, 0.45, z - 0.33, w, 0.45, 0.24);
    for (const s of [-1, 1]) this.box(c, x + s * (w / 2 - 0.1), 0.45, z + 0.1, 0.2, 0.2, 0.7);
    this.box(0x3a302a, x, 0, z + 1.1, w * 0.6, 0.4, 0.6, 'b');
  }
  counter(x: number, z: number, w: number, c: number) {
    this.box(c, x, 0, z, w, 1.0, 0.7);
    this.box(0xd8d0c4, x, 1.0, z, w + 0.1, 0.06, 0.8, 'k');
    this.glow(x - w / 2 + 0.1, x + w / 2 - 0.1, 0.84, 0.92, z + 0.35, z + 0.37, 1.3, 'ktb');
  }
  pot(x: number, z: number) { this.cyl(0x5a5650, x, 0, z, 0.3, POT_H, 12, 0.4); this.cyl(0x2a241c, x, POT_H, z, 0.36, 0.01, 12); }
  totem(x: number, z: number, r: Rect) {
    this.box(0x34383c, x, 0, z, 1.0, 2.3, 0.2, 'b');
    picture(this.b, this.M.poster, r, x - 0.42, x + 0.42, this.y + 0.8, this.y + 2.06, z + 0.11, 0.9);
  }
  banner(x: number, z: number, y: number, w: number, r: Rect) {
    const h = w * 1.5;
    this.span(0x2a2a2a, x - w / 2, x + w / 2, y + h, y + h + 0.06, z - 0.03, z + 0.03, '');
    picture(this.b, this.M.poster, r, x - w / 2, x + w / 2, this.y + y, this.y + y + h, z, 0.8 * Math.min(1, this.R.lev + 0.2));
  }
  /** Mezzanine along the back wall. */
  mezz(y: number, depth: number, c = 0xd8d2c8) {
    const zf = this.back + depth;
    this.span(c, this.x0, this.x1, y - 0.6, y, this.back, zf, 'klr');
    this.slab('ceil', CF.dots, y - 0.62, this.back, zf);
    this.glow(this.x0, this.x1, y - 0.5, y - 0.42, zf, zf + 0.02, 0.8, 'ktblr');
    this.span(0x9a9a98, this.x0, this.x1, y + 1.05, y + 1.12, zf - 0.1, zf - 0.02, 'lr');
    for (let x = this.x0 + 0.8; x < this.x1; x += 1.6) this.box(0x6a6a68, x, y, zf - 0.06, 0.05, 1.05, 0.05, 'ktb');
  }
  /** Escalator climbing along x. */
  escalator(x: number, z: number, rise: number) {
    const run = rise * 1.7;
    this.o(0xb8bcc0, (s) => {
      for (const o of [-0.6, 0.6]) this.b.beam(s, [x, this.y + 0.5, z + o], [x + run, this.y + rise + 0.5, z + o], 0.12, 1.1, true);
      this.b.beam(s, [x, this.y, z], [x + run, this.y + rise, z], 1.2, 0.5);
    });
    this.o(0x202020, (s) => { for (const o of [-0.6, 0.6]) this.b.beam(s, [x, this.y + 1.08, z + o], [x + run, this.y + rise + 1.08, z + o], 0.1, 0.08); });
  }
}

/** Contents by kind of room. `clear` is the span kept free for the entrance. */
export function furnish(m: Room, kind: 'concourse' | 'foyer' | 'lobby' | 'dine' | 'shop' | 'atrium', o: { clear?: [number, number]; open?: [boolean, boolean]; art?: (i: number) => Rect } = {}) {
  const { x0, x1, z, back, W, D, h } = m, cx = (x0 + x1) / 2, zm = z - D * 0.5;
  const free = (x: number, pad = 0.8) => !o.clear || x < o.clear[0] - pad || x > o.clear[1] + pad;
  const open = o.open ?? [false, false];
  switch (kind) {
    case 'concourse': {
      m.shell(WF.stack, WF.stack, CF.coffer, open);
      m.mezz(5.0, Math.min(3, D * 0.4));
      m.column(x0 + 0.5, z - 2.6, 0.45);
      if (m.R.seed % 3 === 0 && W > 12 && D > 6) m.escalator(x0 + 2.5, back + 3.6, 5.0);
      else {
        m.row(x0 + 1.5, x1 - 1.5, 3.4, (x, i) => { if (free(x)) m.cocktail(x, zm + (i % 2) * 0.8); });
        if (m.R.seed % 2) m.counter(cx, back + 1.4, Math.min(6, W - 4), 0x5a4a3c);
      }
      if (o.art && m.R.seed % 2 === 0) m.banner(x0 + W * 0.5, z - 1.6, 5.8, 1.8, o.art(0));
      return;
    }
    case 'foyer': case 'lobby': {
      m.shell(WF.photo, WF.photo, kind === 'lobby' ? CF.coffer : CF.cove, open);
      for (const s of [-0.3, 0.3]) m.column(cx + s * W, z - D * 0.6, 0.35);
      if (kind === 'lobby') {
        m.counter(cx, back + 1.3, Math.min(5, W - 4), 0x6a5040);
        m.backWall(WF.onyx, { x0: cx - 2.5, x1: cx + 2.5, y0: 1.2, y1: h - 0.8, z: back + 0.05, k: 0.9 });
        m.row(x0 + 1, x1 - 1, 1.5, (x, i) => m.pendant(x, zm, 1.0 + (i % 3) * 0.3, 0.18));
      } else {
        const c = m.pick(CLOTH);
        for (const s of [-1, 1]) { const x = cx + s * W * 0.3; if (free(x, 1.2)) m.sofa(x, zm, 2.2, c); }
        if (o.art && free(x1 - 1.5)) m.totem(x1 - 1.5, z - 1.2, o.art(0));
        m.strip(x0 + 1, x1 - 1, z - 1.2, 0.6);
      }
      m.beams(4.5, 0x8a847c, 0.3);
      return;
    }
    case 'dine': {
      const wood = m.pick(WOODS), seat = m.pick(CLOTH), top = m.pick([0xd8d0c0, 0x6a4a30, 0x3a3430]);
      m.shell(WF.photo, WF.photo, CF.cove, open);
      m.row(x0 + 0.8, x1 - 0.8, 2.5, (x) => { if (free(x, 1.1)) { m.table(x, z - 1.5, top, seat); m.pendant(x, z - 1.5, 2.3, 0.25); } });
      if (D > 6) m.row(x0 + 1.5, x1 - 1.5, 3, (x, i) => { m.table(x, zm - 0.6, top, seat); if (i % 2 === 0) m.pendant(x, zm - 0.6, 2.1, 0.25); });
      m.counter(cx, back + 1.1, W * 0.6, wood);
      return;
    }
    case 'shop': {
      m.shell(WF.photo, WF.shelves, CF.strips, open);
      if (o.clear) { m.racks(x0 + 0.4, o.clear[0] - 0.6, z - 0.5); m.racks(o.clear[1] + 0.6, x1 - 0.4, z - 0.5); }
      m.row(x0 + 0.8, x1 - 0.8, 2.6, (x, i) => {
        if (!free(x, 1.2)) return;
        if (i % 2) {
          // gondola shelving
          m.box(0x3a3a3c, x, 0, zm, 2.0, 0.3, 0.8);
          m.box(0x55585a, x, 0.3, zm, 2.0, 1.3, 0.1);
          for (let j = 0; j < 3; j++) { m.box(0xd0d0cc, x, 0.3 + j * 0.45, zm + 0.2, 2.0, 0.04, 0.4, 'k'); for (let g = 0; g < 5; g++) m.box(m.pick(GOODS), x - 0.8 + g * 0.4, 0.34 + j * 0.45, zm + 0.22, 0.3, 0.28, 0.25); }
        } else {
          m.box(0xe0dcd4, x, 0, z - 2.2, 1.6, 0.8, 0.9, 'b');
          for (const g of [-0.4, 0.3]) m.box(m.pick(GOODS), x + g, 0.8, z - 2.2, 0.4, 0.3 + 0.2 * m.r(), 0.3, 'b');
        }
      });
      m.counter(cx, back + 1.2, 3.5, 0xc8c0b4);
      return;
    }
    case 'atrium': {
      m.shell(WF.stack, WF.stack, CF.coffer, open);
      m.mezz(5.6, 2.2); m.mezz(11.2, 2.2);
      for (const s of [-0.32, 0.32]) m.column(cx + s * W, z - 1.6, 0.4);
      for (let i = 0; i < 14; i++) { const a = i * 2.4, rr = 0.4 + i * 0.12; m.pendant(cx + Math.cos(a) * rr, z - 1.8 + Math.sin(a) * rr * 0.5, 5 + (i % 5) * 0.7, 0.2); }
      return;
    }
  }
}
