// Shared drawing helpers for the hand-fitted buildings of the kit.
import { recessAO } from '../../core/detail';
import { wallMaterial } from '../../core/facade';
import type { FacadeSpec } from '../../core/facade';
import { Rng, clamp, obbCorners, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { at, frameBetween } from '../../core/sink';
import { F_LEFT, F_RIGHT } from '../../core/sink';
import type { Frame, SignOpts, Sink } from '../../core/sink';
import type { Scan } from '../../core/scans';
import type { Hex, Material, OBB, Params, Part, Vec2, Vec3 } from '../../core/types';
import { TOPCAP, UNDER, bx, cells, disc, fan, gv, hz, lit, side, spandrel } from './kit';
import type { Arch } from './kit';
import { HORZ, Near, VERT, annulus, archivolt, blk, corniceP, joinery, mould, pierce, reveal4, shutterLeaves } from './relief';
import type { Hole } from './relief';

export const W2 = (f: Frame, s: number, d = 0): Vec2 => [f.x + f.tx * s + f.nx * d, f.z + f.tz * s + f.nz * d];
export const dirOf = (bearing: number): Vec2 => [(Math.sin((bearing * Math.PI) / 180)), -Math.cos((bearing * Math.PI) / 180)];
export const facing = (f: { nx: number; nz: number }, bearing: number) => { const d = dirOf(bearing); return f.nx * d[0] + f.nz * d[1]; };
export const lerp2 = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Intersection of the lines through a->b and c->d. */
export function meet(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 {
  const ux = b[0] - a[0], uz = b[1] - a[1], vx = d[0] - c[0], vz = d[1] - c[1], den = ux * vz - uz * vx;
  if (Math.abs(den) < 1e-6) return b;
  const t = ((c[0] - a[0]) * vz - (c[1] - a[1]) * vx) / den;
  return [a[0] + ux * t, a[1] + uz * t];
}

/** Frames around a rectangle of frame f, front first, then right, back, left. */
export function faces(f: Frame, s0: number, s1: number, d0: number, d1: number): Frame[] {
  const q = [W2(f, s0, d1), W2(f, s1, d1), W2(f, s1, d0), W2(f, s0, d0)];
  return q.map((a, i) => frameBetween(a, q[(i + 1) % 4], f.y));
}
export const ringOf = (f: Frame, s0: number, s1: number, d0: number, d1: number): Vec2[] => [W2(f, s0, d1), W2(f, s1, d1), W2(f, s1, d0), W2(f, s0, d0)];
/** Box in frame coordinates whose long axis runs along s. */
export const obbIn = (f: Frame, s0: number, s1: number, d0: number, d1: number): OBB => ({ c: W2(f, (s0 + s1) / 2, (d0 + d1) / 2), u: [f.tx, f.tz], v: [f.nx, f.nz], hu: (s1 - s0) / 2, hv: (d1 - d0) / 2 });
/** The face of a part's bounding box turned most toward `bearing`. */
export function frontOf(part: Part, bearing: number, y: number): Frame {
  const q = obbCorners(part.obb), fs = q.map((a, i) => frameBetween(a, q[(i + 1) % 4], y));
  return fs.reduce((m, e) => (facing(e, bearing) > facing(m, bearing) ? e : m));
}

export interface Win {
  /** pane slot, or a plain infill */
  slot?: number; fill?: [Material, Hex, number?];
  arch?: Arch; depth?: number; d?: number;
  /** surround width and projection */
  sw?: number; sd?: number; sc?: Hex;
  sill?: boolean; bars?: [number, number]; barCol?: Hex; seed?: number; up?: number;
  /** material of the reveal; defaults to the wall's */
  rc?: Hex; leaves?: number;
}
interface Face extends Hole { f: Frame; d: number; st: number[]; holes: Hole[]; lo: number; hi: number; glow?: [number, number]; field?: Field }
/** Local pools of floodlight over a face, sampled every `step` metres. Pale masonry stays below the level where the shader drops its daytime toning. */
export interface Field {
  k: (s: number, h: number) => number; step: number;
  /** multiplier on the wall colour, for placed weathering or a tinted light */
  tint?: (s: number, h: number) => [number, number, number];
}

/** Build state of one fitted building. */
export class M {
  g: Sink; lod: number; p: Params; gy: number; sk: number; on: number; wm: Material; r: Rng;
  wall: Hex; trim: Hex; frame: Hex; accent: Hex;
  /** current floodlight strength for plain surfaces */
  k = 0;
  /** overrides shared by every spec of this building */
  base: Partial<FacadeSpec>;
  scan?: Scan | 'none';
  near: Near;
  /** how far openings sit behind a pierced face */
  deep = 0.35;
  private faces: Face[] = [];
  constructor(public ctx: BuildCtx, public part: Part, base: Partial<FacadeSpec> = {}) {
    this.base = base; this.near = new Near(ctx, 14000); M.live = this;
    this.g = ctx.g; this.lod = ctx.lod; this.p = part.p; this.gy = ctx.b.groundY; this.sk = ctx.skirtY - this.gy;
    this.on = this.p.glowMode === 'none' ? 0 : 1; this.wm = wallMaterial(this.p.mat); this.r = new Rng(ctx.b.seed ^ 0x51ab);
    this.wall = this.p.wall; this.trim = this.p.trim; this.frame = this.p.frame; this.accent = this.p.accent;
    this.g.baseSlot = this.spec({ pattern: 'blank' });
  }
  spec(o: Partial<FacadeSpec>) { return this.ctx.spec(this.p, { glowMode: 'none', group: 1, height: Math.round(this.part.top), ...this.base, ...o }); }
  /** Light following plain surfaces from height `h` above ground. */
  wash(h: number, k = 1, col = this.p.glow) {
    this.g.baseSlot = this.on && k > 0 ? this.spec({ pattern: 'blank', glowMode: 'wash', glow: col, glowK: k, groundY: this.gy + h }) : this.spec({ pattern: 'blank' });
  }
  s(mat: Material, col: Hex, k = this.k, ao = 1) { this.g.surf({ mat, color: col, ao, glow: this.on * k }); }
  w(k = this.k, ao = 1) { this.g.surf({ mat: this.wm, color: this.wall, ao, glow: this.on * k, scan: this.scan }); }
  t(k = this.k, ao = 1) { this.s(this.wm === 'stone' ? 'stone' : 'plaster', this.trim, k, ao); }
  private static live: M | null = null;
  static finish(ctx: BuildCtx) { if (M.live?.ctx === ctx) M.live.done(); M.live = null; }
  /** Wall face that openings drawn later on the same plane cut through. Emitted by `done()`. */
  face(f: Frame, s0: number, h0: number, s1: number, h1: number, d = 0, lo = 1, hi = 1, glow?: [number, number], field?: Field) {
    if (this.lod) { if (glow) this.litWall(f, s0, h0, s1, h1, d, glow[0], glow[1]); else this.g.rect(f, s0, h0, s1, h1, d, undefined, lo, hi); return; }
    this.faces.push({ f, s0, h0, s1, h1, d, st: this.g.save(), holes: [], lo, hi, glow, field: field && (this.on || field.tint) ? { step: field.step, tint: field.tint, k: !this.on ? () => 0 : this.wm === 'brick' ? field.k : (s, h) => Math.min(0.19, field.k(s, h)) } : undefined });
  }
  /** Cut an opening in the face behind it. Returns the depth of its back, or null when no face takes it. */
  cut(f: Frame, s0: number, h0: number, s1: number, h1: number, d = 0, depth = this.deep): number | null {
    if (this.lod) return null;
    for (const q of this.faces) {
      const F = q.f; if (F.nx * f.nx + F.nz * f.nz < 0.999) continue;
      const dx = f.x - F.x, dz = f.z - F.z, os = dx * F.tx + dz * F.tz, od = dx * F.nx + dz * F.nz, oh = f.y - F.y;
      if (Math.abs(od + d - q.d) > 0.08) continue;
      const o = { s0: s0 + os, h0: h0 + oh, s1: s1 + os, h1: h1 + oh };
      if (o.s0 < q.s0 - 0.01 || o.s1 > q.s1 + 0.01 || o.h0 < q.h0 - 0.01 || o.h1 > q.h1 + 0.01) continue;
      if (q.holes.some((e) => e.s0 < o.s1 - 0.01 && e.s1 > o.s0 + 0.01 && e.h0 < o.h1 - 0.01 && e.h1 > o.h0 + 0.01)) continue;
      q.holes.push(o); this.g.restore(q.st);
      return q.d - od - depth;
    }
    return null;
  }
  /** Emit the pierced faces and the collected close detail. */
  done() {
    const g = this.g;
    for (const q of this.faces) {
      g.restore(q.st);
      const t = (h: number) => (h - q.h0) / (q.h1 - q.h0), mix = (a: number, b: number, h: number) => a + (b - a) * t(h);
      pierce(q.s0, q.h0, q.s1, q.h1, q.holes, (a, b, c, e) => {
        if (q.field) {
          const { k, step, tint } = q.field, nx = Math.max(1, Math.ceil((c - a) / step - 0.2)), ny = Math.max(1, Math.ceil((e - b) / step - 0.2)), w = (c - a) / nx, h = (e - b) / ny;
          for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
            const x0 = a + i * w, x1 = x0 + w, y0 = b + j * h, y1 = y0 + h;
            if (tint) {
              const [, , r, gg, bb] = q.st, ao = mix(q.lo, q.hi, (y0 + y1) / 2), F = q.f;
              const V = (s: number, y: number) => { const t = tint(s, y); g.bytes(Math.min(255, r * t[0]), Math.min(255, gg * t[1]), Math.min(255, bb * t[2])); return gv(g, F, s, y, q.d, k(s, y), ao); };
              const i0 = V(x0, y0); V(x1, y0); V(x1, y1); V(x0, y1); g.tri(i0, i0 + 1, i0 + 2); g.tri(i0, i0 + 2, i0 + 3);
              continue;
            }
            lit(g, q.f, x0, y0, x1, y1, q.d, k(x0, y0), k(x1, y0), k(x1, y1), k(x0, y1), mix(q.lo, q.hi, (y0 + y1) / 2)); }
        } else if (q.glow) this.litWall(q.f, a, b, c, e, q.d, mix(q.glow[0], q.glow[1], b), mix(q.glow[0], q.glow[1], e));
        else g.rect(q.f, a, b, c, e, q.d, undefined, mix(q.lo, q.hi, b), mix(q.lo, q.hi, e));
      });
    }
    this.faces = [];
    this.near.flush();
  }
  /** Wall patch lit by a field, for faces without openings. */
  pool(f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, field: Field) {
    if (this.lod || (!this.on && !field.tint)) { this.g.rect(f, s0, h0, s1, h1, d); return; }
    this.face(f, s0, h0, s1, h1, d, 1, 1, undefined, field);
  }
  /** Profiled cornice whose top is at h. */
  cornice(f: Frame, s0: number, s1: number, h: number, d: number, p: number, t: number) {
    if (this.lod) { this.box(f, s0, h - t, s1, h, d, d + p); return; }
    mould(this.g, f, s0, s1, h - t, d, corniceP(p, t));
  }
  /** Close-tier detail that keeps the surface and lighting slot in force now. */
  fine(f: Frame, s: number, fn: () => void, cast = false, reach = 1) {
    if (!this.near.on) return;
    const st = this.g.save(), slot = this.g.baseSlot;
    this.near.add(f, s, () => { this.g.baseSlot = slot; this.g.restore(st); fn(); }, cast ? 'auto' : 'none', reach);
  }
  /** Wall patch lit from below. */
  litWall(f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, k0: number, k1: number, ao = 1) { lit(this.g, f, s0, h0, s1, h1, d, k0 * this.on, k0 * this.on, k1 * this.on, k1 * this.on, ao); }
  box(f: Frame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, fl = TOPCAP | UNDER) {
    if (this.lod === 2) { this.g.rect(f, s0, h0, s1, h1, d1); return; }
    bx(this.g, f, s0, h0, s1, h1, d0, d1, this.lod ? fl & TOPCAP : fl);
  }
  /** Small moulding, skipped beyond LOD0. */
  trimBox(f: Frame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, fl = TOPCAP | UNDER) { if (!this.lod) bx(this.g, f, s0, h0, s1, h1, d0, d1, fl); }
  sign(f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, o: SignOpts) { if (this.lod < 2) this.g.sign(f, s0, h0, s1, h1, d + 0.03, { cutout: !o.bg, glow: 0.5, ...o, ...(this.lod ? { far: true } : {}) }); }
  lamp(f: Frame, s: number, h: number, d: number, w = 0.3, col = '#ffe2bc', i = 3) { if (this.lod || !this.on) return; this.g.light(col, i); hz(this.g, f, s - w / 2, s + w / 2, h - 0.03, d - w / 2, d + w / 2, false, 1, 1); }
  spill(f: Frame, s: number, h: number, d: number, col = '#ffdcb0', i = 16, range = 13) { if (!this.lod && this.on) this.g.spill.push({ pos: at(f, s, h, d), dir: [f.nx * 0.5, -1, f.nz * 0.5], color: col, intensity: i, range }); }

  /** Fill the back of an opening at depth b. */
  private infill(f: Frame, s0: number, h0: number, s1: number, hs: number, h1: number, b: number, a: Arch, n: number, o: Win) {
    const g = this.g, up = h1 - hs;
    if (o.slot !== undefined) g.pane(f, o.slot, s0, h0, s1, up && this.lod ? h1 - up * 0.4 : h1, b, { bars: !o.bars || !!this.lod, seed: o.seed });
    else {
      const [mat, col, k] = o.fill ?? ['glass', this.p.glass, 0];
      this.s(mat, col, k ?? 0, 0.8);
      g.rect(f, s0, h0, s1, up && this.lod ? h1 - up * 0.4 : hs, b, undefined, 1, 0.7);
      if (up && !this.lod) fan(g, f, a, s0, s1, hs, h1, n, b);
      if (!this.lod && (mat === 'shutter' || mat === 'louvre') && s1 - s0 > 0.4 && hs - h0 > 0.5) {
        this.s('paint', shadeHex(col, 1.08), k ?? 0, 0.9);
        const pitch = this.near.fine ? 0.12 : 0.18;
        this.fine(f, s0, () => shutterLeaves(g, f, { s0, h0, s1, h1: hs }, b, o.leaves, pitch), false, 0.7);
      }
    }
    if (o.bars && !this.lod) this.bars(f, s0, h0, s1, hs, b, o.bars[0], o.bars[1], o.barCol ?? this.frame);
  }
  /** Window cut into a pierced face, or set in a deep surround where the wall is solid. */
  win(f: Frame, s0: number, h0: number, s1: number, h1: number, o: Win) {
    const g = this.g, d = o.d ?? 0, a = o.arch ?? 'flat', w = s1 - s0;
    const up = a === 'flat' ? 0 : Math.min(o.up ?? (a === 'pointed' ? w * 0.8 : w / 2), (h1 - h0) * 0.7), hs = h1 - up;
    const n = this.lod ? 4 : w > 1.6 ? 8 : 6, sw = o.sw ?? 0.15, depth = o.depth ?? clamp(this.deep, 0.2, Math.max(0.22, w * 0.6));
    const back = this.cut(f, s0, h0, s1, h1, d, depth), cut = back !== null;
    const b = back ?? d + 0.03, A = recessAO(w, h1 - h0, depth) * 0.85;
    const sd = d + (cut ? o.sd ?? 0.12 : Math.max(o.sd ?? 0.12, sw > 0 ? Math.min(0.3, depth * 0.8) : 0));
    if (cut) {
      if (o.rc) this.s('plaster', o.rc);
      reveal4(g, f, s0, h0, s1, hs, d, b, A, !up);
      if (up) spandrel(g, f, a, s0, s1, hs, h1, n, d, d - b);
    }
    this.infill(f, s0, h0, s1, hs, h1, b, a, n, o);
    if (this.lod || sw <= 0) return;
    this.s('plaster', o.sc ?? this.trim);
    if (up) {
      spandrel(g, f, a, s0, s1, hs, h1, n, sd, sd - d);
      g.rect(f, s0 - sw, hs, s0, h1, sd); g.rect(f, s1, hs, s1 + sw, h1, sd); g.rect(f, s0 - sw, h1, s1 + sw, h1 + sw, sd); hz(g, f, s0 - sw, s1 + sw, h1 + sw, d, sd);
      side(g, f, s0 - sw, hs, h1 + sw, d, sd, -1); side(g, f, s1 + sw, hs, h1 + sw, d, sd, 1);
    } else blk(g, f, s0 - sw, h1, s1 + sw, h1 + sw, d, sd);
    blk(g, f, s0 - sw, h0, s0, hs, d, sd, VERT); blk(g, f, s1, h0, s1 + sw, hs, d, sd, VERT);
    if (o.sill !== false) bx(g, f, s0 - sw - 0.08, h0 - 0.16, s1 + sw + 0.08, h0, d, sd + 0.12, TOPCAP | UNDER, 0.6);
    else blk(g, f, s0 - sw, h0 - sw, s1 + sw, h0, d, sd, HORZ | F_LEFT | F_RIGHT);
  }
  /** Arched opening whose surround follows the arch. */
  arched(f: Frame, s0: number, h0: number, s1: number, h1: number, o: Win) {
    const g = this.g, d = o.d ?? 0, a = o.arch ?? 'round', w = s1 - s0, sw = o.sw ?? 0.15;
    const up = Math.min(o.up ?? (a === 'pointed' ? w * 0.8 : w / 2), (h1 - h0) * 0.7), hs = h1 - up, n = this.lod ? 4 : 8;
    const depth = o.depth ?? clamp(this.deep, 0.2, Math.max(0.25, w * 0.6));
    const back = this.cut(f, s0, h0, s1, h1, d, depth), b = back ?? d + 0.03;
    if (back !== null) {
      if (o.rc) this.s('plaster', o.rc);
      reveal4(g, f, s0, h0, s1, hs, d, b, recessAO(w, h1 - h0, depth) * 0.85, false);
      spandrel(g, f, a, s0, s1, hs, h1, n, d, d - b);
    }
    this.infill(f, s0, h0, s1, hs, h1, b, a, n, o);
    if (this.lod || sw <= 0) return;
    const t = o.sd ?? 0.14, sd = d + t;
    this.s('plaster', o.sc ?? this.trim);
    archivolt(g, f, a, s0, s1, hs, h1, sw, n, d, t);
    blk(g, f, s0 - sw, h0, s0, hs, d, sd, VERT); blk(g, f, s1, h0, s1 + sw, hs, d, sd, VERT);
    if (o.sill !== false) bx(g, f, s0 - sw - 0.08, h0 - 0.16, s1 + sw + 0.08, h0, d, sd + 0.12, TOPCAP | UNDER, 0.6);
  }
  /** Glazing bars with thickness, standing in front of glass at d. */
  bars(f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, cols: number, rows: number, col: Hex, t = 0.06) {
    this.s('paint', col, this.k * 0.6);
    joinery(this.g, f, { s0, h0, s1, h1 }, d, cols, rows, t, Math.min(0.1, t * 1.3), 0);
  }
  /** Open arcade screen of thickness T between s0 and s1. */
  arcade(f: Frame, s0: number, s1: number, n: number, H: number, pier: number, crown: number, T: number, a: Arch = 'round', d = 0, upMax = 9, back = false) {
    const g = this.g, bw = (s1 - s0) / n, ow = bw - pier, up = Math.min(a === 'pointed' ? ow * 0.8 : ow / 2, upMax), hs = crown - up, seg = this.lod ? 4 : 8;
    for (let i = 0; i <= n; i++) {
      const l = Math.max(s0, s0 + i * bw - pier / 2), r = Math.min(s1, s0 + i * bw + pier / 2);
      g.rect(f, l, this.sk, r, crown, d, undefined, 0.9, 1);
      if (back) g.quad(at(f, r, this.sk, d - T), at(f, l, this.sk, d - T), at(f, l, H, d - T), at(f, r, H, d - T));
    }
    g.rect(f, s0, crown, s1, H, d);
    for (let i = 0; i < n; i++) {
      const l = s0 + i * bw + pier / 2, r = l + ow;
      spandrel(g, f, a, l, r, hs, crown, seg, d, this.lod ? 0 : T);
      if (!this.lod) { side(g, f, l, this.sk, hs, d - T, d, 1, 0.65, 0.95); side(g, f, r, this.sk, hs, d - T, d, -1, 0.65, 0.95); }
    }
    return { bw, ow, hs, up };
  }
  /** Ceiling, floor and end cheeks of a walkway behind a screen. */
  walk(f: Frame, s0: number, s1: number, H: number, D: number, ceil: Hex, floor: Hex, k = 0.1, cheeks = true, d = 0) {
    const g = this.g;
    this.s('plaster', ceil, k, 0.6); hz(g, f, s0, s1, H, d - D, d, false, 0.7, 0.9);
    if (cheeks) { this.w(this.k * 0.5, 0.8); side(g, f, s0, this.sk, H, d - D, d, 1, 0.6, 0.9); side(g, f, s1, this.sk, H, d - D, d, -1, 0.6, 0.9); }
    if (this.lod) return;
    g.surf({ mat: 'paving', color: floor, ao: 0.85 }); hz(g, f, s0, s1, 0.15, d - D, d, true, 0.7, 1);
    this.s('stone', shadeHex(floor, 0.9), 0); g.rect(f, s0, this.sk, s1, 0.15, d);
  }
  /** Tiled lean-to hood over an opening. */
  hood(f: Frame, s0: number, s1: number, h: number, D: number, rise: number, col: Hex, d = 0, hip = 0.5) {
    const g = this.g, A = at(f, s0, h, d + D), B = at(f, s1, h, d + D), C = at(f, s1 - hip, h + rise, d), E = at(f, s0 + hip, h + rise, d);
    this.s('clay', col, 0.04); g.quad(A, B, C, E);
    if (this.lod === 2) return;
    g.face3(at(f, s0, h, d), A, E); g.face3(B, at(f, s1, h, d), C);
    this.s('timber', shadeHex(col, 0.55), this.k, 0.7); hz(g, f, s0, s1, h - 0.02, d, d + D, false, 0.6, 0.9);
    if (!this.lod) g.rect(f, s0, h - 0.14, s1, h, d + D);
  }
  cross(f: Frame, s: number, h: number, H: number, d: number, t = H * 0.1, depth = 0.08) {
    const arm = H * 0.62, y = h + H * 0.68;
    this.box(f, s - t / 2, h, s + t / 2, h + H, d, d + depth, TOPCAP);
    this.box(f, s - arm / 2, y - t / 2, s + arm / 2, y + t / 2, d, d + depth + 0.01);
  }
  /** Free-standing cross on a mast. */
  mast(x: number, y: number, z: number, H: number, ux: number, uz: number) {
    const r = clamp(H * 0.035, 0.06, 0.14), a = H * 0.28, yy = y + H * 0.72;
    this.g.beam([x, y, z], [x, y + H, z], r, 4); this.g.beam([x - ux * a, yy, z - uz * a], [x + ux * a, yy, z + uz * a], r, 4);
  }
  roundel(f: Frame, s: number, h: number, r: number, d: number, rim: Hex, inner: Hex, k = 0, w = 0.25) {
    const n = this.lod ? 8 : 16;
    this.s('plaster', rim);
    if (this.lod) disc(this.g, f, s, h, r, n, d + 0.04); else annulus(this.g, f, s, h, r - w, w, n, d, 0.2);
    this.s('paint', inner, k, 0.8); disc(this.g, f, s, h, r - w, n, d + 0.06);
  }
  /** Facade cells filling a rectangle. */
  cells(f: Frame, slot: number, bay: number, fl: number, s0: number, h0: number, s1: number, h1: number, nb: number, nf: number, d = 0, phase = 0) { cells(this.g, f, slot, bay, fl, s0, h0, s1, h1, nb, nf, d, phase); }
}

/** Flat-shaded or smooth tube with a glow gradient. */
export function tube(g: Sink, x: number, y: number, z: number, r0: number, h: number, seg: number, r1: number, k0: number, k1: number, flat = false, rot = 0) {
  const sl = (r0 - r1) / (h || 1), q0 = 1 / Math.hypot(1, sl);
  let prev = -1;
  for (let i = 0; i <= seg; i++) {
    const t = rot + (i / seg) * Math.PI * 2, c = Math.cos(t), s = -Math.sin(t);
    if (flat) {
      if (i === seg) break;
      const t2 = rot + ((i + 1) / seg) * Math.PI * 2, tm = (t + t2) / 2, nx = Math.cos(tm) * q0, nz = -Math.sin(tm) * q0, c2 = Math.cos(t2), s2 = -Math.sin(t2);
      g.glow(k0); const q = g.vtx(x + c * r0, y, z + s * r0, nx, sl * q0, nz, 0, y); g.vtx(x + c2 * r0, y, z + s2 * r0, nx, sl * q0, nz, r0, y);
      g.glow(k1); g.vtx(x + c2 * r1, y + h, z + s2 * r1, nx, sl * q0, nz, r0, y + h); g.vtx(x + c * r1, y + h, z + s * r1, nx, sl * q0, nz, 0, y + h);
      g.tri(q, q + 1, q + 2); g.tri(q, q + 2, q + 3);
      continue;
    }
    g.glow(k0); const q = g.vtx(x + c * r0, y, z + s * r0, c * q0, sl * q0, s * q0, t * r0, y);
    g.glow(k1); g.vtx(x + c * r1, y + h, z + s * r1, c * q0, sl * q0, s * q0, t * r0, y + h);
    if (prev >= 0) { g.tri(prev, q, q + 1); g.tri(prev, q + 1, prev + 1); }
    prev = q;
  }
}

/** An open run of wall, left to right seen from outside, with smooth normals. */
export class Run {
  n: Vec2[]; s: number[]; len: number;
  constructor(public p: Vec2[], public y: number, public smooth = true) {
    const N = p.length; this.s = [0];
    for (let i = 1; i < N; i++) this.s.push(this.s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    this.len = this.s[N - 1];
    const en = (i: number): Vec2 => { const a = p[i], b = p[i + 1], l = this.s[i + 1] - this.s[i] || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
    this.n = p.map((_, i) => {
      const a = en(Math.max(0, i - 1)), b = en(Math.min(N - 2, i));
      const k = 1 / Math.max(0.5, 1 + a[0] * b[0] + a[1] * b[1]);
      return [(a[0] + b[0]) * k, (a[1] + b[1]) * k];
    });
  }
  q(i: number, d: number): Vec2 { return [this.p[i][0] + this.n[i][0] * d, this.p[i][1] + this.n[i][1] * d]; }
  v(i: number, h: number, d: number): Vec3 { return [this.p[i][0] + this.n[i][0] * d, this.y + h, this.p[i][1] + this.n[i][1] * d]; }
  /** Vertical band. `glow` = [bottom, top] for plain surfaces; `uv` = [u scale, v scale] for facades. */
  wall(g: Sink, h0: number, h1: number, d = 0, o: { glow?: [number, number]; uv?: [number, number, number?]; ao?: [number, number]; inward?: boolean } = {}) {
    const [u, v, u0] = o.uv ?? [1, 1, 0], [a0, a1] = o.ao ?? [1, 1];
    for (let i = 0; i < this.p.length - 1; i++) {
      const f = frameBetween(this.p[i], this.p[i + 1], this.y);
      const V = (j: number, h: number, top: boolean) => {
        let nx = this.smooth ? this.n[j][0] : f.nx, nz = this.smooth ? this.n[j][1] : f.nz; const l = (Math.hypot(nx, nz) || 1) * (o.inward ? -1 : 1); nx /= l; nz /= l;
        if (o.glow) g.glow(o.glow[top ? 1 : 0]);
        const P = this.v(j, h, d);
        return g.vtx(P[0], P[1], P[2], nx, 0, nz, (u0 ?? 0) + this.s[j] * u, (o.uv ? h - h0 : h) * v, top ? a1 : a0);
      };
      const [A, B] = o.inward ? [i + 1, i] : [i, i + 1];
      const q = V(A, h0, false); V(B, h0, false); V(B, h1, true); V(A, h1, true);
      g.tri(q, q + 1, q + 2); g.tri(q, q + 2, q + 3);
    }
  }
  flat(g: Sink, h: number, d0: number, d1: number, up = true) {
    for (let i = 0; i < this.p.length - 1; i++) {
      if (up) g.quad(this.v(i, h, d1), this.v(i + 1, h, d1), this.v(i + 1, h, d0), this.v(i, h, d0), [1, 1, 0.85, 0.85]);
      else g.quad(this.v(i, h, d0), this.v(i + 1, h, d0), this.v(i + 1, h, d1), this.v(i, h, d1), [0.65, 0.65, 0.9, 0.9]);
    }
  }
  slab(g: Sink, h0: number, h1: number, d0: number, d1: number, caps = true) {
    this.wall(g, h0, h1, d1); this.flat(g, h1, d0, d1); this.flat(g, h0, d0, d1, false);
    if (caps) { const e = this.p.length - 1; g.quad(this.v(0, h0, d0), this.v(0, h0, d1), this.v(0, h1, d1), this.v(0, h1, d0)); g.quad(this.v(e, h0, d1), this.v(e, h0, d0), this.v(e, h1, d0), this.v(e, h1, d1)); }
  }
  pt(s: number, d = 0): Vec2 {
    s = clamp(s, 0, this.len);
    let i = 0; while (i < this.p.length - 2 && this.s[i + 1] < s) i++;
    return lerp2(this.q(i, d), this.q(i + 1, d), (s - this.s[i]) / (this.s[i + 1] - this.s[i] || 1));
  }
  /** Frame tangent to the run at s, centred on s = w / 2, standing clear of the facets. */
  tangent(s: number, w: number, d = 0): Frame {
    const a = this.pt(s - w / 2, d), b = this.pt(s + w / 2, d), c = this.pt(s, d), f = frameBetween(a, b, this.y);
    let out = (c[0] - f.x) * f.nx + (c[1] - f.z) * f.nz;
    for (let i = 0; i < this.p.length; i++) if (this.s[i] > s - w / 2 && this.s[i] < s + w / 2) { const q = this.q(i, d); out = Math.max(out, (q[0] - f.x) * f.nx + (q[1] - f.z) * f.nz); }
    out = Math.max(0, out);
    return { ...f, x: f.x + f.nx * out, z: f.z + f.nz * out };
  }
  /** Chord frame over [s0, s1]. */
  chord(s0: number, s1: number, d = 0): Frame { return frameBetween(this.pt(s0, d), this.pt(s1, d), this.y); }
}
