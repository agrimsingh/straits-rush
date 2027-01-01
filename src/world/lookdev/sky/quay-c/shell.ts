// Geometry and surface table for the photo-fitted cluster, laid out for the shared hero shader.
import { HERO_MATS, HERO_ROOMS, at, frameOn } from '../../../buildings/hero/api';
import type { HeroFrame, HeroMat, HeroRoom } from '../../../buildings/hero/api';
import { LIGHT_MAX, SLOT_TEXELS } from '../../../buildings/hero/format';
import { Rng, hexToRgb, orient, safeInset, triangulate } from '../../../buildings/core/geom';
import type { Vec2, Vec3 } from '../../../buildings/core/types';

export type { Vec2, Vec3 };
export type Frame = HeroFrame;
export { at, frameOn };

export const lin = (h: string): Vec3 => hexToRgb(h).map((c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as Vec3;

export interface Surf { mat: HeroMat; tint: string; rough?: number; metal?: number; wear?: number; glow?: number; glowColor?: string; scale?: number; detail?: number }
export interface Glass {
  room?: HeroRoom; tint: string; reflect: number; light: string; gain: number;
  depth?: number;
  /** Mullions across and up each cell. */
  bars?: [number, number];
  /** Opaque share of each cell across and below the opening. */
  frame?: [number, number]; frameColor?: string;
}
/** One lit state of a run of cells. */
export interface Run { lit: number; blind: number; light?: string }

export class Table {
  data: number[] = []; private keys = new Map<string, number>();
  add(v: number[]) {
    while (v.length < SLOT_TEXELS * 4) v.push(0);
    const k = v.map((x) => Math.round(x * 1e3)).join(',');
    let i = this.keys.get(k);
    if (i === undefined) { i = this.keys.size; this.keys.set(k, i); for (const x of v) this.data.push(x); }
    return i;
  }
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: Vec3): Vec3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Night light falling on a wall at a point, in linear irradiance. */
export type Wash = (p: Vec3, n: Vec3) => Vec3;

export class Shell {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; light: number[] = []; misc: number[] = []; idx: number[] = [];
  ground = 4; top = 100;
  /** Occlusion and sky visibility applied to what follows. */
  ao = 1; sky = 1;
  /** Occlusion at the top edge of the next wall quad, for contact shade under ledges. */
  aoTop = -1;
  wash: Wash | null = null;
  private s = 0;
  rng = new Rng(1);
  constructor(readonly t: Table, public lod: 0 | 1 | 2, readonly origin: Vec3 = [0, 0, 0]) {}
  get tris() { return this.idx.length / 3; }

  use(s: Surf) {
    const c = lin(s.tint), g = s.glowColor ? lin(s.glowColor) : [1, 0.85, 0.65];
    this.s = this.t.add([...c, HERO_MATS.indexOf(s.mat) + 100, 1 / (s.scale ?? 1), s.wear ?? 0.15, s.glow ?? 0, s.rough ?? -1, ...g, 0,
      0, 1 - (s.detail ?? 1), s.metal === undefined ? 0 : s.metal + 1, 0, this.ground, this.top, 0, 1]);
    return this;
  }

  private vert(p: Vec3, n: Vec3, u: number, v: number, slot: number, ao: number) {
    this.pos.push(p[0] - this.origin[0], p[1] - this.origin[1], p[2] - this.origin[2]);
    this.nrm.push(Math.round(n[0] * 127), Math.round(n[1] * 127), Math.round(n[2] * 127), 0);
    this.uv.push(u, v);
    const w = this.wash ? this.wash(p, n) : null;
    const e = (x: number) => Math.round(Math.sqrt(Math.min(1, Math.max(0, x / LIGHT_MAX))) * 255);
    this.light.push(w ? e(w[0]) : 0, w ? e(w[1]) : 0, w ? e(w[2]) : 0, Math.round(Math.min(1, Math.max(0, ao)) * 255));
    this.misc.push(slot, 0, 0, Math.round(Math.min(1, Math.max(0, this.sky)) * 127));
    return this.pos.length / 3 - 1;
  }

  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, u0 = 0, v0 = 0) {
    const e = sub(b, a), f = sub(d, a), w = len(e), h = len(f);
    if (w < 1e-4 || h < 1e-4) return;
    const n = norm(cross(e, f)), t = this.aoTop < 0 ? this.ao : this.aoTop;
    const i = this.vert(a, n, u0, v0, this.s, this.ao);
    this.vert(b, n, u0 + w, v0, this.s, this.ao); this.vert(c, n, u0 + w, v0 + h, this.s, t); this.vert(d, n, u0, v0 + h, this.s, t);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  tri(a: Vec3, b: Vec3, c: Vec3) {
    const n = norm(cross(sub(b, a), sub(c, a)));
    const i = this.vert(a, n, 0, 0, this.s, this.ao); this.vert(b, n, len(sub(b, a)), 0, this.s, this.ao); this.vert(c, n, 0, len(sub(c, a)), this.s, this.ao);
    this.idx.push(i, i + 1, i + 2);
  }
  rect(f: Frame, s0: number, h0: number, s1: number, h1: number, d = 0) { this.quad(at(f, s0, h0, d), at(f, s1, h0, d), at(f, s1, h1, d), at(f, s0, h1, d), s0, h0); }
  /** Wall split into rows so baked light and sky vary with height. */
  wall(f: Frame, s0: number, h0: number, s1: number, h1: number, d = 0, rows = 1, sky?: (h: number) => number) {
    const k = this.sky;
    for (let i = 0; i < rows; i++) {
      const a = h0 + ((h1 - h0) * i) / rows, b = h0 + ((h1 - h0) * (i + 1)) / rows;
      if (sky) this.sky = sky((a + b) / 2);
      this.rect(f, s0, a, s1, b, d);
    }
    this.sky = k;
  }
  /** Box between depths d0 and d1. Sides: 1 front, 2 back, 4 left, 8 right, 16 top, 32 bottom. */
  box(f: Frame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = 61) {
    const P = (s: number, h: number, d: number) => at(f, s, h, d), a = this.ao;
    if (sides & 1) this.rect(f, s0, h0, s1, h1, d1);
    if (sides & 2) this.quad(P(s1, h0, d0), P(s0, h0, d0), P(s0, h1, d0), P(s1, h1, d0));
    this.ao = a * 0.85;
    if (sides & 4) this.quad(P(s0, h0, d0), P(s0, h0, d1), P(s0, h1, d1), P(s0, h1, d0));
    if (sides & 8) this.quad(P(s1, h0, d1), P(s1, h0, d0), P(s1, h1, d0), P(s1, h1, d1));
    this.ao = a;
    if (sides & 16) this.quad(P(s0, h1, d1), P(s1, h1, d1), P(s1, h1, d0), P(s0, h1, d0));
    this.ao = a * 0.4;
    if (sides & 32) this.quad(P(s0, h0, d0), P(s1, h0, d0), P(s1, h0, d1), P(s0, h0, d1));
    this.ao = a;
  }
  reveal(f: Frame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, sides = true) {
    const P = (s: number, h: number, d: number) => at(f, s, h, d), a = this.ao;
    this.ao = a * 0.6;
    if (sides) { this.quad(P(s0, h0, d1), P(s0, h0, d0), P(s0, h1, d0), P(s0, h1, d1)); this.quad(P(s1, h0, d0), P(s1, h0, d1), P(s1, h1, d1), P(s1, h1, d0)); }
    this.ao = a * 0.8; this.quad(P(s0, h0, d1), P(s1, h0, d1), P(s1, h0, d0), P(s0, h0, d0));
    this.ao = a * 0.3; this.quad(P(s0, h1, d0), P(s1, h1, d0), P(s1, h1, d1), P(s0, h1, d1));
    this.ao = a;
  }
  cap(ring: Vec2[], y: number, down = false) {
    const t = triangulate(ring), n: Vec3 = [0, down ? -1 : 1, 0], i = this.pos.length / 3;
    for (const q of t.pts) this.vert([q[0], y, q[1]], n, q[0], q[1], this.s, this.ao);
    for (let k = 0; k < t.idx.length; k += 3) this.idx.push(i + t.idx[k], i + t.idx[k + (down ? 2 : 1)], i + t.idx[k + (down ? 1 : 2)]);
  }
  prism(ring: Vec2[], y0: number, y1: number, top = true, bottom = false) {
    const r = orient(ring);
    for (const f of frames(r)) this.rect(f, 0, y0, f.len, y1);
    if (top) this.cap(r, y1);
    if (bottom) this.cap(r, y0, true);
  }
  /** Band around a ring between an inner and an outer offset. */
  band(ring: Vec2[], y0: number, y1: number, out: number, inner = 0, under = true) {
    const r = orient(ring), o = safeInset(r, -out), q = safeInset(r, -inner), n = r.length, a = this.ao;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, f = frameOn(o[i], o[j]);
      this.rect(f, 0, y0, f.len, y1);
      this.quad([o[i][0], y1, o[i][1]], [o[j][0], y1, o[j][1]], [q[j][0], y1, q[j][1]], [q[i][0], y1, q[i][1]]);
      if (under) { this.ao = a * 0.35; this.quad([q[i][0], y0, q[i][1]], [q[j][0], y0, q[j][1]], [o[j][0], y0, o[j][1]], [o[i][0], y0, o[i][1]]); this.ao = a; }
    }
  }
  /** Parapet around a roof. */
  parapet(ring: Vec2[], y: number, h: number, roof: Surf, wall: Surf, t = 0.4) {
    const r = orient(ring), q = safeInset(r, t), n = r.length;
    this.use(wall);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, f = frameOn(r[i], r[j]);
      this.rect(f, 0, y, f.len, y + h);
      if (this.lod < 2) {
        this.quad([r[i][0], y + h, r[i][1]], [r[j][0], y + h, r[j][1]], [q[j][0], y + h, q[j][1]], [q[i][0], y + h, q[i][1]]);
        const g = frameOn(q[j], q[i]); this.ao = 0.6; this.rect(g, 0, y, g.len, y + h); this.ao = 1;
      }
    }
    this.use(roof); this.cap(this.lod < 2 ? q : r, y);
  }
  /** Smooth curved strip. Angles run counter-clockwise seen from above. */
  arc(cx: number, cz: number, r0: number, y0: number, r1: number, y1: number, a0: number, a1: number, seg: number, inward = false) {
    const i0 = this.pos.length / 3, slope = (r0 - r1) / Math.max(1e-3, y1 - y0), k = inward ? -1 : 1, t = this.aoTop < 0 ? this.ao : this.aoTop;
    for (let i = 0; i <= seg; i++) {
      const a = a0 + ((a1 - a0) * i) / seg, c = Math.cos(a), s = -Math.sin(a), n = norm([c * k, slope * k, s * k]);
      this.vert([cx + c * r0, y0, cz + s * r0], n, a * r0, y0, this.s, this.ao);
      this.vert([cx + c * r1, y1, cz + s * r1], n, a * r0, y1, this.s, t);
      if (i < seg) { const b = i0 + i * 2; if (inward) this.idx.push(b, b + 3, b + 2, b, b + 1, b + 3); else this.idx.push(b, b + 2, b + 3, b, b + 3, b + 1); }
    }
  }
  annulus(cx: number, cz: number, r0: number, r1: number, y: number, a0: number, a1: number, seg: number, down = false) {
    const i0 = this.pos.length / 3, n: Vec3 = [0, down ? -1 : 1, 0];
    for (let i = 0; i <= seg; i++) {
      const a = a0 + ((a1 - a0) * i) / seg, c = Math.cos(a), s = -Math.sin(a);
      this.vert([cx + c * r1, y, cz + s * r1], n, c * r1, s * r1, this.s, this.ao);
      this.vert([cx + c * r0, y, cz + s * r0], n, c * r0, s * r0, this.s, this.ao);
      if (i < seg) { const b = i0 + i * 2; if (down) this.idx.push(b, b + 3, b + 2, b, b + 1, b + 3); else this.idx.push(b, b + 2, b + 3, b, b + 3, b + 1); }
    }
  }
  /** Projecting ring around a drum. */
  hoop(cx: number, cz: number, r0: number, r1: number, y0: number, y1: number, a0: number, a1: number, seg: number, under = true, top = true) {
    this.arc(cx, cz, r1, y0, r1, y1, a0, a1, seg);
    if (top) this.annulus(cx, cz, r0, r1, y1, a0, a1, seg);
    if (under) { const a = this.ao; this.ao = a * 0.35; this.annulus(cx, cz, r0, r1, y0, a0, a1, seg, true); this.ao = a; }
  }
  /** Square post between two points. */
  beam(a: Vec3, b: Vec3, w: number) {
    const d = norm(sub(b, a)), u = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(d, u), h = w / 2;
    const c = (p: Vec3, i: number, j: number): Vec3 => [p[0] + (u[0] * i + v[0] * j) * h, p[1] + (u[1] * i + v[1] * j) * h, p[2] + (u[2] * i + v[2] * j) * h];
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) { const p = C[k], q = C[(k + 1) % 4]; this.quad(c(a, p[0], p[1]), c(a, q[0], q[1]), c(b, q[0], q[1]), c(b, p[0], p[1])); }
  }

  /** Slot for glazing of `nx` by `ny` cells over `w` by `h` metres. `share` < 1 lets the shader vary cells. */
  glass(g: Glass, w: number, h: number, nx: number, ny: number, r: Run, seed: number, share = 1) {
    const fr = g.frame ?? [0, 0], b = g.bars ?? [0, 0];
    return this.t.add([...lin(g.tint), 200 + HERO_ROOMS.indexOf(g.room ?? 'office'), r.lit * g.gain, (seed * 0.618) % 1, r.blind, g.depth ?? 0,
      ...lin(r.light ?? g.light), g.reflect, w, h, nx, ny, b[0], b[1], share, 1 + (Math.floor(seed * 977) % 9000),
      ...lin(g.frameColor ?? '#808080'), Math.round(fr[0] * 100) + 128 * Math.round(fr[1] * 100)]);
  }
  /** Glazed quad showing the sub-rectangle [u0,u1]x[v0,v1] of a slot's grid. */
  pane(slot: number, a: Vec3, b: Vec3, c: Vec3, d: Vec3, u0 = 0, v0 = 0, u1 = 1, v1 = 1, na?: Vec3, nb?: Vec3) {
    const n = na ?? norm(cross(sub(b, a), sub(d, a))), m = nb ?? n, t = this.aoTop < 0 ? this.ao : this.aoTop;
    const i = this.vert(a, n, u0, v0, slot, this.ao);
    this.vert(b, m, u1, v0, slot, this.ao); this.vert(c, m, u1, v1, slot, t); this.vert(d, n, u0, v1, slot, t);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  glaze(f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, slot: number, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    this.pane(slot, at(f, s0, h0, d), at(f, s1, h0, d), at(f, s1, h1, d), at(f, s0, h1, d), u0, v0, u1, v1);
  }

  /**
   * A field of nx by ny window cells whose lit state comes from `state(i, j)`.
   * Equal neighbours along a floor merge into one quad, and dark floors stack.
   */
  field(f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, nx: number, ny: number, g: Glass, state: (i: number, j: number) => Run, seed: number) {
    const W = s1 - s0, H = h1 - h0, cw = W / nx, ch = H / ny, cache = new Map<string, number>();
    const slot = (r: Run) => { const k = `${r.lit}|${r.blind}|${r.light ?? ''}`; let s = cache.get(k); if (s === undefined) cache.set(k, (s = this.glass(g, W, H, nx, ny, r, seed))); return s; };
    let open: { s: number; j: number } | null = null;
    const flush = (j: number) => { if (open) { this.glaze(f, s0, h0 + open.j * ch, s1, h0 + j * ch, d, open.s, 0, open.j / ny, 1, j / ny); open = null; } };
    for (let j = 0; j < ny; j++) {
      const row: number[] = [];
      for (let i = 0; i < nx; i++) row.push(slot(state(i, j)));
      if (row.every((x) => x === row[0])) { if (open && open.s === row[0]) continue; flush(j); open = { s: row[0], j }; continue; }
      flush(j);
      for (let i = 0; i < nx;) {
        let k = i + 1; while (k < nx && row[k] === row[i]) k++;
        this.glaze(f, s0 + i * cw, h0 + j * ch, s0 + k * cw, h0 + (j + 1) * ch, d, row[i], i / nx, j / ny, k / nx, (j + 1) / ny);
        i = k;
      }
    }
    flush(ny);
  }
}

export const frames = (ring: Vec2[]): Frame[] => { const r = orient(ring); return r.map((p, i) => frameOn(p, r[(i + 1) % r.length])); };

/** Local plan: u along `a`→`b`, v to the left of that direction seen from above. */
export function plan(a: Vec2, b: Vec2) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
  const P = (u: number, v: number): Vec2 => [a[0] + ux * u + uz * v, a[1] + uz * u - ux * v];
  return { L, P, box: (u0: number, v0: number, u1: number, v1: number): Vec2[] => orient([P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)]) };
}
