import type { Track } from '../../../../sim/track';
import type { CrowdSpot } from '../../../crowds/api';
import { G, M, Rng, S, Xf, add, cross, dot, len, norm, sub, type Rect, type V } from '../../../lookdev/stretch/dress/geo';
import { figure, type Figure } from './figures';
import type { Variant } from './flag';
import { X, type Light } from './material';

export const UP: V = [0, 1, 0];
export const GALV = 0x9a9ea0, ALU = 0xb4b8bc, RUBBER = 0x1e1e1f, LED = 0xfff1e0;

export interface Look {
  v: Variant;
  walk: number; walkSurf: number; hull: number; float: number;
  frame: number; cloth: number; cloth2: number; seat: [number, number];
  brands: number[];
}

const EVENT: Omit<Look, 'v'> = { walk: 0x8e7254, walkSurf: X.boards, hull: 0x3a4048, float: 0x4a4e54, frame: ALU, cloth: 0xd8d6ce, cloth2: 0x2c4466, seat: [0x34567e, 0xa88a48], brands: [0, 1, 3, 4] };
export const LOOKS: Record<Variant, Look> = { stands: { ...EVENT, v: 'stands' }, fleet: { ...EVENT, v: 'fleet' } };

/** One structure: `g` shows at every distance, `fine` only near the camera. */
export interface Piece { g: G; fine: G; s: number; wet: boolean; figs: Figure[] }

/** One build of every set piece on a track. */
export class Build {
  pieces: Piece[] = [];
  cur!: Piece;
  lamps: Light[] = [];
  people: CrowdSpot[] = [];
  rng = new Rng(11);
  /** Spans beside the course taken by this build: [s0, s1, side]. */
  taken: [number, number, number][] = [];
  /** Spans kept empty for other owners' objects. */
  kept: [number, number, number][] = [];
  clear: [number, number][][] = [];
  /** Metres between the course edge and moored platforms. */
  gap = 0.9;
  /** Bake spectators into the mesh instead of placing live ones. */
  baked = false;
  constructor(readonly t: Track, readonly L: Look, readonly rects: Record<string, Rect[]>, readonly hi: boolean, readonly night: boolean,
    /** Free metres outside the course edge. */
    readonly room: (s: number, side: number) => number,
    readonly ground: (x: number, z: number) => number) {}

  begin(s: number) {
    const g = new G(), fine = new G(); g.q = this.hi ? 1 : 0.7; fine.q = g.q;
    this.cur = { g, fine, s, wet: this.t.sampleAt(0, s).kind === 'water', figs: [] }; this.pieces.push(this.cur); this.rng = new Rng(Math.round(s * 7) + this.pieces.length);
    return g;
  }
  get g() { return this.cur.g; }
  get fine() { return this.cur.fine; }
  img(n: string, i = 0): Rect { const r = this.rects[n]; return r[((i % r.length) + r.length) % r.length]; }
  brand(i: number) { return this.L.brands[((i % 4) + 4) % 4]; }

  p(s: number, d: number, h = 0): V { const q = this.t.pointAt(0, s, d, h); return [q.x, q.y, q.z]; }
  edge(s: number, side: number) { const q = this.t.sampleAt(0, s); return q.halfWidth + (side > 0 ? q.shoulderL : q.shoulderR); }
  out(s: number, side: number, e: number, h = 0): V { return this.p(s, side * (this.edge(s, side) + e), h); }
  /** Frame at the course edge: +z toward the course, x along it. `fwd` is the sign of x that points down the course. */
  side(s: number, side: number, e: number, y?: number): Xf {
    const a = this.out(s, side, e), b = this.out(s, side, e - 1);
    if (y !== undefined) a[1] = y;
    return Xf.facing(a, b[0] - a[0], b[2] - a[2]);
  }
  /** +1 when local x of `side()` runs down the course. */
  fwd(side: number) { return side > 0 ? 1 : -1; }
  /** Frame across the course, +z toward oncoming drivers. */
  across(s: number, d = 0, h = 0): Xf { const a = this.p(s, d, h), b = this.p(s - 1, d, h); return Xf.facing(a, b[0] - a[0], b[2] - a[2]); }

  lamp(p: V, k: number, r: number) { if (this.night) this.lamps.push({ p, k: k / 12, r }); }
  person(f: Xf, x: number, y: number, z: number, pose: string, o: { yaw?: number; seat?: number; style?: string; pinned?: boolean } = {}) {
    const yaw = (o.yaw ?? 0) + this.rng.r(-0.35, 0.35);
    if (this.baked) { this.cur.figs.push({ f: f.at(x, y, z, yaw), sit: o.seat !== undefined, pose, staff: o.style === 'staff', seed: Math.floor(this.rng.next() * 1e6) }); return; }
    const p = f.p(x, y, z);
    this.people.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: f.heading(yaw), pose, seatHeight: o.seat, style: o.style, pinned: o.pinned });
  }
  fan(f: Xf, x: number, y: number, z: number, sit = false, yaw = 0) {
    if (sit) this.person(f, x, y, z, this.rng.pick(['sit', 'sitCheer', 'sit', 'sitphone']), { seat: 0.45, yaw });
    else this.person(f, x, y, z, this.rng.pick(['cheer', 'clap', 'watch', 'photo', 'cheer', 'watch']), { yaw });
  }
  /** Baked spectators of a piece at one level of detail. */
  figures(p: Piece, near: boolean) { const g = new G(); for (const q of p.figs) figure(g, q, near); return g; }
}

/** Cheap three-sided member for thin lacing. */
export function lace(g: G, a: V, b: V, w: number) {
  const A = g.f.p(...a), B = g.f.p(...b), d = norm(sub(B, A)), s = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : UP)), u = cross(s, d), L = len(sub(B, A));
  const ring = [0, 1, 2].map((i) => { const t = i * 2.094; return add([s[0] * Math.cos(t), s[1] * Math.cos(t), s[2] * Math.cos(t)], u, Math.sin(t)); });
  const base = g.b.n;
  for (const n of ring) { g.vw(add(A, n, w * 0.6), n, 0, 0); g.vw(add(B, n, w * 0.6), n, L, 0); }
  const flip = dot(cross(sub(B, A), sub(ring[1], ring[0])), ring[0]) < 0;
  for (let i = 0; i < 3; i++) {
    const p = base + i * 2, q = base + ((i + 1) % 3) * 2;
    if (flip) g.quadIdx(p, q, q + 1, p + 1); else g.quadIdx(p, p + 1, q + 1, q);
  }
}

/** Square box truss between two local points. */
export function truss(g: G, a: V, b: V, w = 0.4, pitch = 0.6, fine = true) {
  const ax = sub(b, a), L = len(ax), d = norm(ax);
  const s = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : UP)), u = cross(s, d), h = w / 2;
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => add([s[0] * i * h, s[1] * i * h, s[2] * i * h], u, j * h));
  const ch = Math.max(0.045, w * 0.11);
  for (const c of C) g.bar(add(a, c), add(b, c), ch);
  const n = Math.max(1, Math.round(L / (fine ? pitch : pitch * 1.6)));
  for (let k = 0; k < 4; k++) {
    const c0 = C[k], c1 = C[(k + 1) % 4];
    for (let i = 0; i < n; i++) {
      const p0 = add(a, ax, i / n), p1 = add(a, ax, (i + 1) / n);
      lace(g, add(p0, i % 2 ? c1 : c0), add(p1, i % 2 ? c0 : c1), ch * 0.55);
    }
  }
}

/** Tube-and-fitting scaffold filling a local box. */
export function scaffold(g: G, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, bay = 2.2, lift = 2, col = GALV) {
  g.m(X.galv, col);
  const nx = Math.max(1, Math.round((x1 - x0) / bay)), nz = Math.max(1, Math.round((z1 - z0) / bay)), ny = Math.max(1, Math.round((y1 - y0) / lift));
  const X_ = (i: number) => x0 + ((x1 - x0) * i) / nx, Z_ = (j: number) => z0 + ((z1 - z0) * j) / nz, Y_ = (k: number) => y0 + 0.2 + ((y1 - y0 - 0.2) * k) / ny;
  const t = 0.055;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    if (i > 0 && i < nx && j > 0 && j < nz) continue;
    g.bar([X_(i), y0, Z_(j)], [X_(i), y1, Z_(j)], t);
  }
  for (let k = 0; k <= ny; k++) {
    const y = Y_(k);
    for (const z of [z0, z1]) lace(g, [x0 - 0.1, y, z], [x1 + 0.1, y, z], t);
    for (let i = 0; i <= nx; i++) lace(g, [X_(i), y + 0.06, z0 - 0.1], [X_(i), y + 0.06, z1 + 0.1], t);
    if (k === ny) continue;
    const y2 = Y_(k + 1);
    for (let i = 0; i < nx; i++) if ((i + k) % 2 === 0 || nx === 1) for (const z of [z0 - 0.05, z1 + 0.05]) lace(g, [X_(k % 2 ? i + 1 : i), y, z], [X_(k % 2 ? i : i + 1), y2, z], t * 0.85);
    for (let j = 0; j < nz; j++) for (const x of [x0 - 0.05, x1 + 0.05]) lace(g, [x, y, Z_(k % 2 ? j + 1 : j)], [x, y2, Z_(k % 2 ? j : j + 1)], t * 0.85);
  }
}

/** Guard rail between local points. */
export function rail(g: G, a: [number, number], b: [number, number], y: number, h = 1.1, col = GALV, infill = false) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 1.8));
  const P = (t: number, yy: number): V => [a[0] + (b[0] - a[0]) * t, y + yy, a[1] + (b[1] - a[1]) * t];
  g.m(X.galv, col);
  for (let i = 0; i <= n; i++) g.bar(P(i / n, 0), P(i / n, h), 0.05);
  g.bar(P(0, h), P(1, h), 0.05);
  lace(g, P(0, h * 0.5), P(1, h * 0.5), 0.04);
  if (infill) { const m = Math.round(L / 0.3); for (let i = 1; i < m; i++) lace(g, P(i / m, 0.1), P(i / m, h), 0.022); }
}

/** Framed printed board in local xy facing +z. */
export function board(g: G, r: Rect, x0: number, y0: number, x1: number, y1: number, z: number, o: { em?: number; both?: boolean; frame?: number } = {}) {
  const em = o.em ?? 0.45, f = 0.05;
  g.m(M['steel-dark'], o.frame ?? 0x34363a);
  g.bx(x0 - f, y0 - f, z - 0.06, x1 + f, y1 + f, z, 0);
  g.board(r, em, 0xd8d8d8).panel(x0, y0, x1, y1, z + 0.008);
  if (o.both) g.back(x0, y0, x1, y1, z - 0.068);
}

/** Hanging banner with a slight belly, in local xy. */
export function banner(g: G, r: Rect, x0: number, y0: number, x1: number, y1: number, z: number, belly = 0.06, em = 0.25) {
  g.board(r, em, 0xd0d0d0);
  g.grid(6, 2, (u, v) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, z + belly * Math.sin(u * Math.PI) * Math.sin(v * Math.PI)], 1, 1, true);
}

/** Fender tyre hanging in the local xy plane. */
export function fender(g: G, x: number, y: number, z: number, r = 0.3) {
  const pts: V[] = []; for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI * 2; pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r, z]); }
  g.m(S.rubber, RUBBER).tube(pts, r * 0.36, 5);
}

export function lifebuoy(g: G, x: number, y: number, z: number) {
  for (let k = 0; k < 8; k++) {
    const pts: V[] = [0, 1, 2].map((i) => { const a = ((k + i / 2) / 8) * Math.PI * 2; return [x + Math.cos(a) * 0.3, y + Math.sin(a) * 0.3, z]; });
    g.m(X.poly, k % 2 ? 0xd8d6d0 : 0xd8561e).tube(pts, 0.065, 5);
  }
}

export function crate(g: G, x: number, y: number, z: number, w: number, h: number, d: number, col = 0x2c2e32) {
  g.m(M.paint, col).box(x, y, z, w, h, d, 8, 0.7);
  g.m(X.galv, 0xa8acae);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(x + sx * w / 2, y, z + sz * d / 2, 0.04, h + 0.01, 0.04);
  g.box(x, y + h * 0.72, z, w + 0.02, 0.035, d + 0.02);
}

export function cone(g: G, x: number, y: number, z: number) {
  g.m(S.rubber, RUBBER).box(x, y, z, 0.36, 0.04, 0.36);
  g.m(X.poly, 0xd85a1c).lathe(x, y + 0.04, z, [[0.14, 0], [0.03, 0.62], [0, 0.63]], 8);
  g.m(X.poly, 0xdedcd6).lathe(x, y + 0.34, z, [[0.092, 0], [0.07, 0.12]], 8);
}

export function bollard(g: G, x: number, y: number, z: number) {
  g.m(X.hull, 0x2c2e30).lathe(x, y, z, [[0.16, 0], [0.12, 0.06], [0.11, 0.32], [0.17, 0.36], [0.16, 0.42], [0, 0.44]], 10);
}

/** Floodlight head aimed along local +z and down. */
export function flood(K: Build, g: G, x: number, y: number, z: number, k = 14, r = 14) {
  const f = g.f;
  g.in(f.tilt(x, y, z, 0.5), () => {
    g.m(M['steel-dark'], 0x3a3c40).bx(-0.3, -0.22, -0.08, 0.3, 0.22, 0.06);
    g.bx(-0.32, 0.22, -0.08, 0.32, 0.25, 0.2);
    if (K.night) g.glow(LED, 7); else g.m(M['glass-clear'], 0x9aa0a6);
    g.panel(-0.26, -0.18, 0.26, 0.18, 0.065);
  });
  K.lamp(f.p(x, y - 1.2, z + 2.5), k, r);
}

/** Feather flag on a pole. */
export function feather(K: Build, g: G, x: number, y: number, z: number, i: number, yaw = 0, h = 4.2) {
  g.in(g.f.at(x, y, z, yaw), () => {
    g.m(S.rubber, 0x303234).box(0, 0, 0, 0.5, 0.12, 0.5);
    g.m(X.galv, 0x55585a).bar([0, 0.1, 0], [0, h, 0], 0.035);
    g.board(K.img('tall', K.brand(i)), 0.3, 0xd0d0d0);
    const ph = x * 1.7 + z;
    g.grid(3, 6, (u, v) => [u * 0.75 * (1 - 0.75 * Math.pow(Math.max(0, v - 0.7) / 0.3, 2)), 0.9 + v * (h - 0.9), 0.08 * u * Math.sin(v * 7 + ph)], 1, 1, true);
  });
}

/** Peaked event tent. */
export function tent(K: Build, g: G, x: number, y: number, z: number, w: number, col: number) {
  const h = w / 2, e = y + 2.4, top = e + w * 0.38;
  g.m(X.galv, ALU);
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.bar([x + i * h, y, z + j * h], [x + i * h, e, z + j * h], 0.06); g.m(M.concrete, 0x8a8884).box(x + i * h, y, z + j * h, 0.3, 0.3, 0.3); g.m(X.galv, ALU); }
  for (let k = 0; k < 4; k++) g.in(g.f.at(x, 0, z, (k * Math.PI) / 2), () => {
    g.m(S.cloth, col);
    g.grid(4, 4, (u, v) => { const s = (u * 2 - 1) * h * (1 - v * 0.98); return [s, e + (top - e) * Math.pow(v, 1.5), h * (1 - v * 0.98) - 0.12 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI)]; }, w, w / 2, true);
    g.m(S.cloth, K.L.cloth2).quad2([-h, e - 0.28, h], [h, e - 0.28, h], [h, e, h], [-h, e, h]);
  });
  if (K.night) { g.glow(0xffe0b0, 4).box(x, e, z, 0.5, 0.06, 0.5, 0); K.lamp(g.f.p(x, e - 0.3, z), 8, 7); }
}

