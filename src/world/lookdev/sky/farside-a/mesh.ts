// Geometry writer for the authored far towers. One interleaved stream, one draw per cluster.
import * as THREE from 'three';
import { convexHull, orient, safeInset, triangulate } from '../../../buildings/core/geom';
import type { Vec2, Vec3 } from '../../../buildings/core/types';

export type { Vec2, Vec3 };
export type RGB = [number, number, number];

/** Facade description read by the shader. */
export interface Style {
  wall: number;
  glass?: number;
  /** Bay width and storey height in metres. */
  cell?: [number, number];
  /** Share of each cell that is glazed, across and up. */
  open?: [number, number];
  /** 0..1 mirror share of the glazing. */
  gloss?: number;
  /** Share of cells lit at night. */
  lit?: number;
  /** 0 cool .. 1 warm. */
  warm?: number;
  /** Cells across that switch together. */
  zone?: number;
  /** Night wash on the wall. */
  wash?: number;
  washColor?: number;
  /** Depth of the recess in metres: shades the top of each opening. */
  recess?: number;
  /** 0 grid, 1 staggered balcony fins, 2 slats, 3 tiles, 4 dome panels, 5 flared tiers. */
  kind?: number;
  /** Vertical piers: period in bays and share of that period. For flared tiers, floors per tier. */
  piers?: [number, number];
  /** Mullions per bay. */
  bars?: number;
  /** Brightness of lit rooms. */
  gain?: number;
  /** Night lighting fitted to photos. `lit` and `gain` above stay as the earlier look it blends from. */
  fit?: Fit;
}

/** Fitted night lighting of a facade. */
export interface Fit {
  lit?: number;
  gain?: number;
  /** Scale on the city glow that keeps the body readable. */
  fill?: number;
  /** Feature light drawn by the shader, see FX. */
  fx?: number;
  /** Height in metres the feature refers to, or its stripe period. */
  at?: number;
  /** Size of one lit room in metres. */
  room?: [number, number];
  /** Share of each room's height that glows. */
  pane?: number;
}

/** Feature lights in the shader. */
export const FX = { none: 0, home: 1, ladder: 2, band: 3, cage: 4, dots: 5, course: 6, flat: 7 } as const;

export const lin = (hex: number): RGB => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

export const STYLE_W = 8;
export class Styles {
  data: number[] = [];
  private keys = new Map<string, number>();
  add(s: Style): number {
    const k = JSON.stringify(s), hit = this.keys.get(k);
    if (hit !== undefined) return hit;
    const i = this.data.length / (STYLE_W * 4);
    const [cw, ch] = s.cell ?? [4, 4], [ow, oh] = s.open ?? [0, 0];
    this.data.push(...lin(s.wall), s.gloss ?? 0.4, ...lin(s.glass ?? 0x3a4650), s.lit ?? 0,
      cw, ch, ow, oh, s.warm ?? 0.6, s.zone ?? 1, s.recess ?? 0.3, s.kind ?? 0,
      ...lin(s.washColor ?? 0xffc890), s.wash ?? 0, s.bars ?? 0, s.gain ?? 1, ...(s.piers ?? [0, 0]));
    const f = s.fit ?? {}, [rw, rh] = f.room ?? [Math.max(cw * (s.zone ?? 1), 4), ch];
    this.data.push(f.lit ?? s.lit ?? 0, f.gain ?? s.gain ?? 1, f.fill ?? 1, f.fx ?? 0, f.at ?? 0, rw, rh, f.pane ?? 0.6);
    this.keys.set(k, i);
    return i;
  }
  texture() {
    const n = Math.max(1, this.data.length / (STYLE_W * 4)), a = new Float32Array(n * STYLE_W * 4); a.set(this.data);
    const t = new THREE.DataTexture(a, STYLE_W, n, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t;
  }
}

export interface Edge { a: Vec2; b: Vec2; len: number; t: Vec2; n: Vec2; s: number; i: number }
export function edges(ring: Vec2[]): Edge[] {
  const r = orient(ring); let s = 0;
  return r.map((a, i) => {
    const b = r[(i + 1) % r.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-4, t: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const e = { a, b, len, t, n: [-t[1], t[0]] as Vec2, s, i }; s += len; return e;
  });
}
export const on = (e: Edge, s: number, d = 0): Vec2 => [e.a[0] + e.t[0] * s + e.n[0] * d, e.a[1] + e.t[1] * s + e.n[1] * d];
export const v3 = (p: Vec2, y: number): Vec3 => [p[0], y, p[1]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Oriented rectangle. */
export function rect(c: Vec2, ang: number, hu: number, hv: number, cut = 0): Vec2[] {
  const ux = Math.cos(ang), uz = Math.sin(ang);
  const P = (u: number, v: number): Vec2 => [c[0] + ux * u - uz * v, c[1] + uz * u + ux * v];
  if (cut <= 0) return orient([P(-hu, -hv), P(hu, -hv), P(hu, hv), P(-hu, hv)]);
  return orient([P(-hu + cut, -hv), P(hu - cut, -hv), P(hu, -hv + cut), P(hu, hv - cut), P(hu - cut, hv), P(-hu + cut, hv), P(-hu, hv - cut), P(-hu, -hv + cut)]);
}

export class Mesh {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; att: number[] = []; idx: number[] = [];
  st = 0; seed = 0; ao = 1; glow = 1;
  /** Ground height of the building being written; v counts from here. */
  base = 0;
  constructor(readonly styles: Styles, readonly lod: 0 | 1 | 2) {}
  get tris() { return this.idx.length / 3; }
  private nightOnly = false;
  /** Writes surfaces that exist only as light after dark. */
  lights(s: Style, draw: () => void) { this.nightOnly = true; this.use(s); draw(); this.nightOnly = false; }
  use(s: Style | number, ao = 1, glow = 1) { this.st = typeof s === 'number' ? s : this.styles.add(s); this.ao = ao; this.glow = glow; return this; }
  vert(p: Vec3, n: Vec3, u: number, v: number, ao = 1, glow = 1) {
    this.pos.push(p[0], p[1], p[2]); this.nrm.push(n[0], n[1], n[2]); this.uv.push(u, v);
    this.att.push(this.st, this.seed + (this.nightOnly ? 10 : 0), this.ao * ao, this.glow * glow);
    return this.pos.length / 3 - 1;
  }
  /** Quad from bottom left, counter-clockwise. */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, u0 = 0, v0 = a[1] - this.base, ao0 = 1, ao1 = 1, g0 = 1, g1 = 1, v1?: number) {
    const n = norm(cross(sub(b, a), sub(d, a))), w = Math.hypot(...sub(b, a)), h = v1 ?? v0 + Math.hypot(...sub(d, a));
    const i = this.vert(a, n, u0, v0, ao0, g0); this.vert(b, n, u0 + w, v0, ao0, g0); this.vert(c, n, u0 + w, h, ao1, g1); this.vert(d, n, u0, h, ao1, g1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  tri(a: Vec3, b: Vec3, c: Vec3) {
    const n = norm(cross(sub(b, a), sub(c, a)));
    const i = this.vert(a, n, 0, 0); this.vert(b, n, Math.hypot(...sub(b, a)), 0); this.vert(c, n, 0, Math.hypot(...sub(c, a)));
    this.idx.push(i, i + 1, i + 2);
  }
  wall(e: Edge, y0: number, y1: number, d = 0, s0 = 0, s1 = e.len, ao0 = 1, ao1 = 1, g0 = 1, g1 = 1) {
    const a = on(e, s0, d), b = on(e, s1, d);
    this.quad(v3(a, y0), v3(b, y0), v3(b, y1), v3(a, y1), e.s + s0, y0 - this.base, ao0, ao1, g0, g1);
  }
  walls(ring: Vec2[], y0: number, y1: number, ao0 = 1, ao1 = 1, g0 = 1, g1 = 1) { for (const e of edges(ring)) this.wall(e, y0, y1, 0, 0, e.len, ao0, ao1, g0, g1); }
  /** Sloped band between two rings of equal length. `upright` shades it as a vertical wall. */
  band(r0: Vec2[], y0: number, r1: Vec2[], y1: number, ao0 = 1, ao1 = 1, g0 = 1, g1 = 1, upright = false) {
    let s = 0;
    for (let i = 0; i < r0.length; i++) {
      const j = (i + 1) % r0.length;
      this.quad(v3(r0[i], y0), v3(r0[j], y0), v3(r1[j], y1), v3(r1[i], y1), s, y0 - this.base, ao0, ao1, g0, g1, y1 - this.base);
      if (upright) for (let k = this.nrm.length - 12; k < this.nrm.length; k += 3) this.nrm.splice(k, 3, ...norm([this.nrm[k], 0, this.nrm[k + 2]]));
      s += Math.hypot(r0[j][0] - r0[i][0], r0[j][1] - r0[i][1]);
    }
  }
  /** Walls whose texture runs over a whole number of `period` metres per face, centred on each corner. */
  bays(ring: Vec2[], y0: number, y1: number, period: number, shift: number, ao0 = 1) {
    let u = 0;
    for (const e of edges(ring)) {
      const n = Math.max(1, Math.round(e.len / period)) * period;
      this.quadUV(v3(e.a, y0), v3(e.b, y0), v3(e.b, y1), v3(e.a, y1), u + shift, u + shift + n, y0 - this.base, y1 - this.base, ao0, 1);
      u += n;
    }
  }
  cap(ring: Vec2[], y: number, down = false) {
    const t = triangulate(ring), i = this.pos.length / 3, n: Vec3 = [0, down ? -1 : 1, 0];
    for (const q of t.pts) this.vert([q[0], y, q[1]], n, q[0], q[1]);
    for (let k = 0; k < t.idx.length; k += 3) this.idx.push(i + t.idx[k], i + t.idx[k + (down ? 2 : 1)], i + t.idx[k + (down ? 1 : 2)]);
  }
  prism(ring: Vec2[], y0: number, y1: number, roof?: Style | number, ao0 = 1, bottom = false) {
    this.walls(ring, y0, y1, ao0);
    if (bottom) this.cap(ring, y0, true);
    const keep = [this.st, this.ao, this.glow];
    if (roof !== undefined) this.use(roof);
    this.cap(ring, y1);
    [this.st, this.ao, this.glow] = keep;
  }
  /** Box standing out of a wall. */
  box(e: Edge, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, bottom = false) {
    const A = on(e, s0, d1), B = on(e, s1, d1), C = on(e, s1, d0), D = on(e, s0, d0);
    this.quad(v3(A, y0), v3(B, y0), v3(B, y1), v3(A, y1), e.s + s0);
    this.quad(v3(D, y0), v3(A, y0), v3(A, y1), v3(D, y1));
    this.quad(v3(B, y0), v3(C, y0), v3(C, y1), v3(B, y1));
    this.quad(v3(A, y1), v3(B, y1), v3(C, y1), v3(D, y1));
    if (bottom) this.quad(v3(D, y0), v3(C, y0), v3(B, y0), v3(A, y0));
  }
  /** Quad with explicit texture coordinates. */
  quadUV(a: Vec3, b: Vec3, c: Vec3, d: Vec3, u0: number, u1: number, v0: number, v1: number, ao0 = 1, ao1 = 1, g0 = 1, g1 = 1) {
    const n = norm(cross(sub(b, a), sub(d, a)));
    const i = this.vert(a, n, u0, v0, ao0, g0); this.vert(b, n, u1, v0, ao0, g0); this.vert(c, n, u1, v1, ao1, g1); this.vert(d, n, u0, v1, ao1, g1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Thin post without a top. */
  post(c: Vec2, r: number, y0: number, y1: number, ang = 0) { this.walls(rect(c, ang, r, r), y0, y1); }
  /** Smooth-shaded curved wall through a chain of points; outward is to the left of travel. */
  curve(pts: Vec2[], y0: number, y1: number, ao0 = 1, ao1 = 1, g0 = 1, g1 = 1) {
    const i0 = this.pos.length / 3; let s = 0;
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n: Vec3 = [-(b[1] - a[1]) / l, 0, (b[0] - a[0]) / l];
      if (i) s += Math.hypot(p[0] - a[0], p[1] - a[1]);
      this.vert(v3(p, y0), n, s, y0 - this.base, ao0, g0); this.vert(v3(p, y1), n, s, y1 - this.base, ao1, g1);
      if (i) { const k = i0 + i * 2; this.idx.push(k - 2, k, k + 1, k - 2, k + 1, k - 1); }
    });
  }
  /** Hipped roof over a rectangle. */
  hip(c: Vec2, ang: number, hu: number, hv: number, y: number, h: number) {
    const r = rect(c, ang, hu, hv), k = Math.max(0, hu - hv), ux = Math.cos(ang), uz = Math.sin(ang);
    const R = (s: number): Vec3 => [c[0] + ux * k * s, y + h, c[1] + uz * k * s];
    const side = (p: Vec2) => ((p[0] - c[0]) * ux + (p[1] - c[1]) * uz > 0 ? 1 : -1);
    for (let i = 0; i < 4; i++) {
      const a = r[i], b = r[(i + 1) % 4], sa = side(a), sb = side(b);
      if (sa === sb || k < 0.01) this.tri(v3(a, y), v3(b, y), R(sa));
      else this.quad(v3(a, y), v3(b, y), R(sb), R(sa), 0, 0);
    }
  }
  /** Surface of revolution; profile of [radius, height] from bottom to top. */
  lathe(c: Vec2, prof: [number, number][], seg: number, a0 = 0, a1 = Math.PI * 2) {
    const i0 = this.pos.length / 3, R = Math.max(...prof.map((p) => p[0]));
    let acc = 0;
    prof.forEach(([r, y], j) => {
      const p = prof[Math.max(0, j - 1)], q = prof[Math.min(prof.length - 1, j + 1)];
      if (j) acc += Math.hypot(r - prof[j - 1][0], y - prof[j - 1][1]);
      const dr = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dr, dy) || 1;
      for (let k = 0; k <= seg; k++) {
        const a = a0 + ((a1 - a0) * k) / seg, cs = Math.cos(a), sn = -Math.sin(a);
        this.vert([c[0] + cs * r, y, c[1] + sn * r], [cs * dy / l, -dr / l, sn * dy / l], a * R, acc);
        if (j && k) { const m = i0 + j * (seg + 1) + k, o = m - seg - 1; this.idx.push(o - 1, o, m, o - 1, m, m - 1); }
      }
    });
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aF', new THREE.Float32BufferAttribute(this.att, 4));
    g.setIndex(this.idx); g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

export const grow = (r: Vec2[], d: number) => safeInset(orient(r), -d);
export const hull = (r: Vec2[]) => orient(convexHull(r));

/** Local frame: u along `ang`, v a quarter turn on. */
export function frame(c: Vec2, ang: number) {
  const ux = Math.cos(ang), uz = Math.sin(ang);
  const P = (u: number, v: number): Vec2 => [c[0] + ux * u - uz * v, c[1] + uz * u + ux * v];
  return {
    ang, P,
    rect: (u: number, v: number, hu: number, hv: number, cut = 0) => rect(P(u, v), ang, hu, hv, cut),
    poly: (pts: [number, number][]) => orient(pts.map(([u, v]) => P(u, v))),
  };
}
