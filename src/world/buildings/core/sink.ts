import type { PlacementData } from '../modules/place';
import { FACADE_FLOATS, matId, packFacade, rgbOf } from './facade';
import type { FacadeSpec } from './facade';
import { triangulate } from './geom';
import { SCAN_BASE, scanCode } from './scans';
import type { Scan } from './scans';
import type { Edge, FrontageId, Hex, Material, Vec2, Vec3 } from './types';
import type { RoomPin } from '../rooms/catalog';
import { packPin } from '../rooms/pin';

/** A local frame on a wall: origin at bottom-left seen from outside, t to the right, n outward. */
export interface Frame { x: number; y: number; z: number; tx: number; tz: number; nx: number; nz: number; len: number }

export function frameOf(e: Edge, y: number): Frame { return { x: e.a[0], y, z: e.a[1], tx: e.t[0], tz: e.t[1], nx: e.n[0], nz: e.n[1], len: e.len }; }
/** Frame on segment a->b (a left, b right from outside). */
export function frameBetween(a: Vec2, b: Vec2, y: number): Frame {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1e-6, tx = dx / l, tz = dz / l;
  return { x: a[0], y, z: a[1], tx, tz, nx: -tz, nz: tx, len: l };
}
/** Sub-frame starting at (s, h, d) in the parent frame. */
export function subFrame(f: Frame, s: number, h = 0, d = 0, len = f.len - s): Frame {
  return { ...f, x: f.x + f.tx * s + f.nx * d, y: f.y + h, z: f.z + f.tz * s + f.nz * d, len };
}
export function at(f: Frame, s: number, h: number, d = 0): Vec3 { return [f.x + f.tx * s + f.nx * d, f.y + h, f.z + f.tz * s + f.nz * d]; }

export const K_PLAIN = 0, K_FACADE = 1, K_PANE = 2, K_TEXT = 3, K_LIGHT = 4;
/** Overlay copying a plain or facade wall vertex and adding placed wear; see Sink.wearVtx. */
export const K_WEAR = 5, K_WEAR_F = 6;

export interface Surf {
  mat?: Material; color?: Hex; ao?: number;
  /** night emission 0..4 using this surface colour (or light colour) */
  glow?: number;
  /** roughness bias -1..1 */
  rough?: number;
  /** lit interior: `glow` also fills by day, scaled by albedo; no weathering and `rough` is ignored */
  indoor?: boolean;
  /** scanned surface, tinted to `color`; 'none' keeps the procedural texture. `mat` defaults to a matching stand-in */
  scan?: Scan | 'none';
}

export type FontFace = 'sans' | 'bold' | 'serif' | 'condensed' | 'script' | 'mono';
export interface TextReq { text: string; face: FontFace; vertical: boolean; aspect: number; /** seen only from afar: a small slot will do */ far?: boolean }
export interface SignOpts {
  text: string; sub?: string; face?: FontFace; vertical?: boolean;
  /** background and foreground */
  bg?: Hex; fg?: Hex;
  /** night emission of the lettering 0..4 (default 1.2) and of the board (default 0) */
  glow?: number; boardGlow?: number;
  /** no board: letters only (alpha-tested). Use sparingly. */
  cutout?: boolean;
  /** padding inside the rectangle as fraction of height */
  pad?: number;
  /** seen only from afar */
  far?: boolean;
}
export interface PaneOpts extends RoomPin {
  /** Fake opening dimensions are taken from the rect. `bars` draws mullion divisions from the facade spec. */
  bars?: boolean;
  /** phase offset so neighbouring panes don't share interiors */
  seed?: number;
  /** [s0, h0, s1, h1] of the room this pane is a window onto, so adjacent panes share one interior */
  room?: [number, number, number, number];
}

/** A local light a layer asks the runtime to place. */
export interface SpillLight { pos: Vec3; dir: Vec3; color: Hex; intensity: number; range: number; /** set for buildings that can be toggled */ owner?: string }

export interface Infill { frontage: FrontageId; role: 'door' | 'glass'; start: number; count: number; istart: number; icount: number }

export interface MeshData {
  ox: number; oz: number;
  pos: Float32Array; nrm: Int8Array; uv: Float32Array; tint: Uint8Array; kind: Uint8Array; slot: Float32Array; idx: Uint32Array;
  /** lettering-only quads rendered with alpha test */
  cutIdx: Uint32Array;
  facades: Float32Array;
  texts: (TextReq & { v: number })[];
  infill: Infill[];
  tris: number;
  ranges?: Record<string, [number, number]>;
  /** Toggleable buildings: [first index, index count, first vertex, end vertex, parent range key]. */
  parts?: Record<string, [number, number, number, number, string]>;
  spill?: SpillLight[];
  close?: CloseData;
  /** per building, in emission order: [first index, index count, signature of its triangles] */
  spans?: Int32Array;
  /** placements from the shared module library */
  modules?: PlacementData;
}

/** One swappable piece of the close tier. */
export interface CloseChunk {
  /** bounds in sink-local coordinates: min xyz, max xyz */
  box: [number, number, number, number, number, number];
  /** range in CloseData.idx */
  start: number; count: number;
  /** [start, count, ...] ranges of MeshData.idx hidden while this chunk shows */
  hide: number[];
  /** share of the tier's reach within which this chunk shows; default 1 */
  reach?: number;
  /** how the chunk casts shadows; see CloseOpts */
  shadow?: CloseShadow;
  /** frontage whose open state hides this chunk */
  frontage?: FrontageId;
}
/** 'auto' decides from the geometry, 'keep' leaves the replaced geometry casting, 'swap' casts from this chunk, 'none' casts nothing extra. */
export type CloseShadow = 'auto' | 'keep' | 'swap' | 'none';
/** Extra geometry drawn only near the camera. Shares the tile's vertices. */
export interface CloseData { idx: Uint32Array; chunks: CloseChunk[] }

class Grow<T extends Float32Array | Int8Array | Uint8Array | Uint32Array> {
  a: T; n = 0;
  constructor(private make: (n: number) => T, cap = 4096) { this.a = make(cap); }
  need(k: number) { if (this.n + k > this.a.length) { const b = this.make(Math.max(this.a.length * 2, this.n + k)); b.set(this.a); this.a = b; } }
  out(): T { return this.a.slice(0, this.n) as T; }
}

/** Faces bitmask for boxes. */
export const F_FRONT = 1, F_BACK = 2, F_LEFT = 4, F_RIGHT = 8, F_TOP = 16, F_BOTTOM = 32, F_ALL = 63, F_NOBACK = 61, F_SHELL = 1 | 4 | 8 | 16;

/**
 * Geometry sink shared by all kits. Inputs are world coordinates.
 * Set the surface with surf()/facade(), then emit primitives.
 */
export class Sink {
  private P = new Grow((n) => new Float32Array(n), 3 * 8192);
  private N = new Grow((n) => new Int8Array(n), 4 * 8192);
  private U = new Grow((n) => new Float32Array(n), 2 * 8192);
  private C = new Grow((n) => new Uint8Array(n), 4 * 8192);
  private K = new Grow((n) => new Uint8Array(n), 4 * 8192);
  private S = new Grow((n) => new Float32Array(n), 8192);
  private I = new Grow((n) => new Uint32Array(n), 16384);
  private cut: number[] = [];
  private fac = new Grow((n) => new Float32Array(n), FACADE_FLOATS * 64);
  private texts: (TextReq & { v: number })[] = [];
  private infill: Infill[] = [];
  private open: Infill | null = null;
  readonly spill: SpillLight[] = [];
  /** bake occlusion into the base mesh even when the close tier is built separately */
  aoOn = false;
  /** quality level the close tier is built for */
  level = 1;
  private nv = 0;
  /** Build the close tier. Set by the caller before emitting. */
  closeOn = false;
  /** Quality tier factor of the tile being built: 0.5 low, 0.8 medium, 1 high, 1.2 ultra. */
  quality?: number;
  private CI = new Grow((n) => new Uint32Array(n), 1024);
  private chunks: CloseChunk[] = [];
  private cur: CloseChunk | null = null;
  private tag = 0;

  // current state
  private kind = K_PLAIN; private mat = 0; private r = 160; private g = 160; private b = 160;
  /** ambient occlusion multiplier applied to subsequent vertices (1 = unoccluded) */
  ao = 1;
  private e0 = 0; private e1 = 128;
  private slot = 0;
  /** facade slot used for plain surfaces (wear, ground height, glow) */
  baseSlot = 0;
  /** ground reference for default plain-surface uvs */
  groundY = 0;

  constructor(public ox = 0, public oz = 0) {}

  get vertexCount() { return this.nv; }
  get indexCount() { return this.I.n; }
  get triCount() { return (this.I.n + this.cut.length) / 3; }

  /** Register a facade spec and return its slot. Reuse slots: aim for < 8 per building. */
  addFacade(spec: FacadeSpec): number {
    this.fac.need(FACADE_FLOATS);
    packFacade(spec, this.fac.a, this.fac.n);
    const s = this.fac.n / FACADE_FLOATS; this.fac.n += FACADE_FLOATS;
    return s;
  }

  /** Plain PBR surface. */
  surf(s: Surf | Material, color?: Hex, ao?: number): this {
    if (typeof s === 'string') s = { mat: s, color, ao };
    this.kind = K_PLAIN; this.slot = this.baseSlot;
    if (s.mat) this.mat = matId(s.mat); else if (s.scan && s.scan !== 'none') this.mat = matId(SCAN_BASE[s.scan]);
    this.tag = scanCode(s.scan);
    if (s.color) this.color(s.color);
    this.ao = s.ao ?? 1;
    this.e0 = Math.min(255, Math.round((s.glow ?? 0) * 60));
    this.e1 = s.indoor ? 0 : Math.round(128 + Math.max(-1, Math.min(1, s.rough ?? 0)) * 127);
    return this;
  }
  /** Night emission of the following vertices of the current plain surface; interpolates across a face. */
  glow(v: number): this { this.e0 = Math.max(0, Math.min(255, Math.round(v * 60))); return this; }
  color(c: Hex): this { const v = rgbOf(c); this.r = v[0]; this.g = v[1]; this.b = v[2]; return this; }
  /** Procedural window facade. UVs are metres in facade space. */
  facade(slot: number, ao = 1): this {
    this.kind = K_FACADE; this.slot = slot; this.tag = 0; this.r = this.g = this.b = 255; this.ao = ao; this.e0 = 0; this.e1 = 128;
    return this;
  }
  /** Self-lit surface. `day` keeps it partly on in daylight. */
  light(color: Hex, intensity = 2, alwaysOn = false): this {
    this.kind = K_LIGHT; this.slot = this.baseSlot; this.tag = 0; this.color(color); this.ao = 1;
    this.e0 = Math.min(255, Math.round(intensity * 30)); this.e1 = alwaysOn ? 255 : 0;
    return this;
  }

  /** Geometry emitted until endInfill() is removed when the frontage is opened. 'door' goes in both modes; 'glass' turns transparent in 'door' mode. */
  beginInfill(frontage: FrontageId, role: 'door' | 'glass') {
    this.endInfill();
    if (this.cur) return;
    this.open = { frontage, role, start: this.nv, count: 0, istart: this.I.n, icount: 0 };
  }
  endInfill() {
    if (!this.open) return;
    this.open.count = this.nv - this.open.start; this.open.icount = this.I.n - this.open.istart;
    if (this.open.count) this.infill.push(this.open);
    this.open = null;
  }

  /** Save/restore the surface state. */
  save() { return [this.kind, this.mat, this.r, this.g, this.b, this.ao, this.e0, this.e1, this.slot, this.tag]; }
  restore(s: number[]) { [this.kind, this.mat, this.r, this.g, this.b, this.ao, this.e0, this.e1, this.slot, this.tag] = s; }
  /** Raw per-vertex mode for subsequent vertices (see core/scans.ts). */
  mode(tag: number): this { this.tag = tag; return this; }

  // ---------- close tier ----------
  /** Triangles emitted so far into the close tier. */
  get closeTris() { return this.CI.n / 3; }
  get inClose() { return this.cur !== null; }
  get inInfill() { return this.open !== null; }
  /** Following triangles belong to a new close chunk. `hide` lists [start, count] ranges of the base mesh it replaces. */
  beginClose(hide: number[] = [], shadow?: CloseShadow, frontage?: FrontageId, reach?: number) {
    this.endClose();
    this.cur = { box: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], start: this.CI.n, count: 0, hide };
    if (frontage) this.cur.frontage = frontage;
    if (reach !== undefined && reach < 1) this.cur.reach = reach;
    if (shadow && shadow !== 'auto') this.cur.shadow = shadow;
  }
  endClose() {
    const c = this.cur; if (!c) return;
    this.cur = null; c.count = this.CI.n - c.start;
    if (!c.count) return;
    const P = this.P.a, b = c.box;
    const grow = (v: number) => { for (let k = 0; k < 3; k++) { const q = P[v * 3 + k]; if (q < b[k]) b[k] = q; if (q > b[k + 3]) b[k + 3] = q; } };
    for (let i = c.start; i < this.CI.n; i++) grow(this.CI.a[i]);
    for (let i = 0; i < c.hide.length; i += 2) for (let j = c.hide[i]; j < c.hide[i] + c.hide[i + 1]; j++) grow(this.I.a[j]);
    this.chunks.push(c);
  }
  /** Discard the chunk being built. */
  cancelClose() { if (this.cur) { this.CI.n = this.cur.start; this.cur = null; } }
  /** Live buffers including normals and uvs, for post-passes. */
  raw() { return { pos: this.P.a, nrm: this.N.a, uv: this.U.a, tint: this.C.a, kind: this.K.a, idx: this.I.a, cidx: this.CI.a, cn: this.CI.n, cut: this.cut as readonly number[], slot: this.S.a, fac: this.fac.a, infill: this.infill as readonly Infill[], chunks: this.chunks as readonly CloseChunk[] }; }
  /** Copy module geometry authored in the frame (t = +x, n = +z) into frame f. Use `stamp` from core/detail. */
  stampRaw(m: MeshData, f: Frame, s: number, h: number, d: number, sc: [number, number, number], restyle: boolean) {
    const st = this.save(), base = this.nv, n = m.slot.length, P = m.pos, N = m.nrm, C = m.tint, K = m.kind;
    const ox = f.x + f.tx * s + f.nx * d, oz = f.z + f.tz * s + f.nz * d, flip = sc[0] * sc[1] * sc[2] < 0;
    for (let v = 0; v < n; v++) {
      const i = v * 4, x = P[v * 3] * sc[0], y = P[v * 3 + 1] * sc[1], z = P[v * 3 + 2] * sc[2];
      let a = N[i] / sc[0], b = N[i + 1] / sc[1], c = N[i + 2] / sc[2]; const l = Math.hypot(a, b, c) || 1; a /= l; b /= l; c /= l;
      if (restyle && K[i] === K_PLAIN) this.restore(st);
      else { this.kind = K[i]; this.mat = K[i + 1]; this.e0 = K[i + 2]; this.e1 = K[i + 3]; this.r = C[i]; this.g = C[i + 1]; this.b = C[i + 2]; this.ao = 1; this.tag = N[i + 3]; this.slot = K[i] === K_PLAIN || K[i] === K_LIGHT ? this.baseSlot : m.slot[v]; }
      const plain = K[i] === K_PLAIN;
      this.vtx(ox + f.tx * x + f.nx * z, f.y + h + y, oz + f.tz * x + f.nz * z, f.tx * a + f.nx * c, b, f.tz * a + f.nz * c, m.uv[v * 2] + (plain ? s : 0), m.uv[v * 2 + 1] + (plain ? h : 0), C[i + 3] / 255);
    }
    for (let i = 0; i < m.idx.length; i += 3) flip ? this.tri(base + m.idx[i], base + m.idx[i + 2], base + m.idx[i + 1]) : this.tri(base + m.idx[i], base + m.idx[i + 1], base + m.idx[i + 2]);
    this.restore(st);
  }
  /** New vertex interpolated bilinearly over the quad a, b, c, e (as emitted by quad/rect), with absolute occlusion. */
  lerpVtx(a: number, b: number, c: number, e: number, s: number, t: number, ao: number): number {
    this.P.need(3); this.N.need(4); this.U.need(2); this.C.need(4); this.K.need(4); this.S.need(1);
    const P = this.P.a, U = this.U.a, N = this.N.a, C = this.C.a, K = this.K.a, v = this.nv;
    const wa = (1 - s) * (1 - t), wb = s * (1 - t), wc = s * t, we = (1 - s) * t;
    for (let k = 0; k < 3; k++) P[v * 3 + k] = P[a * 3 + k] * wa + P[b * 3 + k] * wb + P[c * 3 + k] * wc + P[e * 3 + k] * we;
    for (let k = 0; k < 2; k++) U[v * 2 + k] = U[a * 2 + k] * wa + U[b * 2 + k] * wb + U[c * 2 + k] * wc + U[e * 2 + k] * we;
    for (let k = 0; k < 4; k++) { N[v * 4 + k] = N[a * 4 + k]; C[v * 4 + k] = C[a * 4 + k]; K[v * 4 + k] = K[a * 4 + k]; }
    C[v * 4 + 3] = Math.max(0, Math.min(255, Math.round(ao * 255)));
    this.S.a[v] = this.S.a[a];
    this.P.n += 3; this.N.n += 4; this.C.n += 4; this.K.n += 4; this.U.n += 2; this.S.n++;
    return this.nv++;
  }
  /** Overlay vertex on the upright wall quad a, b, c, e. `stain` and `shade` (0..1) ride in the normal, which is level. */
  wearVtx(a: number, b: number, c: number, e: number, s: number, t: number, stain: number, shade: number): number {
    const C = this.C.a, L = (k: number) => C[k * 4 + 3] / 255;
    const ao = (L(a) * (1 - s) + L(b) * s) * (1 - t) + (L(e) * (1 - s) + L(c) * s) * t;
    const v = this.lerpVtx(a, b, c, e, s, t, ao), N = this.N.a, K = this.K.a, i = v * 4;
    const l = Math.hypot(N[i], N[i + 2]) || 1, k = (127 * (1 - 0.5 * Math.max(0, Math.min(1, shade)))) / l;
    N[i] = Math.round(N[i] * k); N[i + 2] = Math.round(N[i + 2] * k); N[i + 1] = Math.round(127 * Math.max(0, Math.min(1, stain)));
    K[i] = K[i] === K_FACADE ? K_WEAR_F : K_WEAR;
    return v;
  }
  /** Raw tint bytes for subsequent vertices. */
  bytes(r: number, g: number, b: number): this { this.r = r; this.g = g; this.b = b; return this; }
  /** Take over the surface of an existing vertex, without its occlusion. */
  surfFrom(v: number): this {
    const C = this.C.a, K = this.K.a, i = v * 4;
    this.kind = K[i]; this.mat = K[i + 1]; this.e0 = K[i + 2]; this.e1 = K[i + 3]; this.r = C[i]; this.g = C[i + 1]; this.b = C[i + 2];
    this.ao = 1; this.tag = this.N.a[i + 3]; this.slot = this.S.a[v];
    return this;
  }
  /** Live, sink-local buffers for layers that probe host geometry. Valid until the next emission. */
  peek() { return { pos: this.P.a, tint: this.C.a, kind: this.K.a, idx: this.I.a, cut: this.cut as readonly number[], slot: this.S.a, fac: this.fac.a }; }

  /** Roll back everything emitted after a mark (used when a kit throws). */
  mark() { return [this.nv, this.I.n, this.cut.length, this.fac.n, this.texts.length, this.infill.length, this.spill.length, this.CI.n, this.chunks.length]; }
  rollback(m: number[]) {
    this.nv = m[0]; this.P.n = m[0] * 3; this.N.n = this.C.n = this.K.n = m[0] * 4; this.U.n = m[0] * 2; this.S.n = m[0];
    this.I.n = m[1]; this.cut.length = m[2]; this.fac.n = m[3]; this.texts.length = m[4]; this.infill.length = m[5]; this.spill.length = m[6]; this.open = null;
    if (m.length > 7) { this.CI.n = m[7]; this.chunks.length = m[8]; this.cur = null; this.tag = 0; }
  }

  vtx(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, ao = 1): number {
    const P = this.P, N = this.N, U = this.U, C = this.C, K = this.K, S = this.S;
    P.need(3); N.need(4); U.need(2); C.need(4); K.need(4); S.need(1);
    let a = P.a, i = P.n; a[i] = x - this.ox; a[i + 1] = y; a[i + 2] = z - this.oz; P.n += 3;
    const n = N.a; i = N.n; n[i] = nx * 127; n[i + 1] = ny * 127; n[i + 2] = nz * 127; n[i + 3] = this.tag; N.n += 4;
    a = U.a; i = U.n; a[i] = u; a[i + 1] = v; U.n += 2;
    let c = C.a; i = C.n; c[i] = this.r; c[i + 1] = this.g; c[i + 2] = this.b; c[i + 3] = Math.max(0, Math.min(255, ao * this.ao * 255)); C.n += 4;
    c = K.a; i = K.n; c[i] = this.kind; c[i + 1] = this.mat; c[i + 2] = this.e0; c[i + 3] = this.e1; K.n += 4;
    S.a[S.n++] = this.slot;
    return this.nv++;
  }
  tri(a: number, b: number, c: number) { const I = this.cur ? this.CI : this.I; I.need(3); I.a[I.n++] = a; I.a[I.n++] = b; I.a[I.n++] = c; }
  private V(p: Vec3, nx: number, ny: number, nz: number, ao?: number, u?: number, v?: number) {
    if (u === undefined || v === undefined) {
      if (Math.abs(ny) > 0.7) { u = p[0] - this.ox; v = p[2] - this.oz; }
      else { const l = Math.hypot(nx, nz) || 1; u = ((p[0] - this.ox) * nz - (p[2] - this.oz) * nx) / l; v = p[1] - this.groundY; }
    }
    return this.vtx(p[0], p[1], p[2], nx, ny, nz, u, v, ao ?? 1);
  }

  /** Flat quad, counter-clockwise seen from the front: bottom-left, bottom-right, top-right, top-left. ao4 multiplies per corner. */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, ao4?: [number, number, number, number], uv4?: number[]) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    let vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    let l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) { vx = c[0] - a[0]; vy = c[1] - a[1]; vz = c[2] - a[2]; nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx; l = Math.hypot(nx, ny, nz); if (l < 1e-9) return; }
    nx /= l; ny /= l; nz /= l;
    const q = [a, b, c, d]; const base = this.nv;
    for (let i = 0; i < 4; i++) this.V(q[i], nx, ny, nz, ao4 ? ao4[i] : 1, uv4?.[i * 2], uv4?.[i * 2 + 1]);
    this.tri(base, base + 1, base + 2); this.tri(base, base + 2, base + 3);
  }
  /** Flat triangle, counter-clockwise from the front. */
  face3(a: Vec3, b: Vec3, c: Vec3) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    const i = this.V(a, nx / l, ny / l, nz / l); this.V(b, nx / l, ny / l, nz / l); this.V(c, nx / l, ny / l, nz / l);
    this.tri(i, i + 1, i + 2);
  }

  /**
   * Rectangle in a wall frame facing outward. For facades pass uv origin via `uv = [u0, v0, uScale]`;
   * by default u = s and v = h.
   */
  rect(f: Frame, s0: number, h0: number, s1: number, h1: number, d = 0, uv?: [number, number, number?], aoLo = 1, aoHi = 1) {
    if (s1 - s0 < 1e-4 || h1 - h0 < 1e-4) return;
    const bx = f.x + f.nx * d, bz = f.z + f.nz * d;
    const x0 = bx + f.tx * s0, z0 = bz + f.tz * s0, x1 = bx + f.tx * s1, z1 = bz + f.tz * s1;
    const k = uv?.[2] ?? 1, u0 = (uv ? uv[0] : 0) + s0 * k, u1 = (uv ? uv[0] : 0) + s1 * k;
    const vo = uv ? uv[1] : this.kind === K_FACADE ? 0 : f.y - this.groundY;
    const i = this.vtx(x0, f.y + h0, z0, f.nx, 0, f.nz, u0, vo + h0, aoLo);
    this.vtx(x1, f.y + h0, z1, f.nx, 0, f.nz, u1, vo + h0, aoLo);
    this.vtx(x1, f.y + h1, z1, f.nx, 0, f.nz, u1, vo + h1, aoHi);
    this.vtx(x0, f.y + h1, z0, f.nx, 0, f.nz, u0, vo + h1, aoHi);
    this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
  }

  /**
   * Facade wall filling [s0,s1]x[h0,h1] with a whole number of bays of the given width.
   * v = 0 of the facade sits at frame height `vBase`.
   */
  facadeRect(f: Frame, slot: number, bay: number, s0: number, h0: number, s1: number, h1: number, d = 0, vBase = h0, aoLo = 1, aoHi = 1) {
    this.facade(slot);
    const w = s1 - s0, n = Math.max(1, Math.round(w / bay)), k = (n * bay) / w;
    this.rect(f, s0, h0, s1, h1, d, [-s0 * k, -vBase, k], aoLo, aoHi);
  }

  /** Explicit glass pane with parallax interior from `slot` (glass tint, interior, lit, warm). */
  pane(f: Frame, slot: number, s0: number, h0: number, s1: number, h1: number, d = 0, o: PaneOpts = {}) {
    if (s1 - s0 < 0.02 || h1 - h0 < 0.02) return;
    const R = o.room, w = R ? R[2] - R[0] : s1 - s0, h = R ? R[3] - R[1] : h1 - h0;
    const u0 = R ? (s0 - R[0]) / w : 0, u1 = R ? (s1 - R[0]) / w : 1, v0 = R ? (h0 - R[1]) / h : 0, v1 = R ? (h1 - R[1]) / h : 1;
    const st = this.save();
    this.kind = K_PANE; this.slot = slot; this.tag = 0; this.ao = 1;
    // width/height in 1/8 m, tint r = seed
    this.mat = Math.min(255, Math.max(1, Math.round(w * 8))); this.e0 = Math.min(255, Math.max(1, Math.round(h * 8)));
    this.r = Math.floor((o.seed ?? Math.abs(f.x * 7.13 + f.z * 3.71 + s0 * 13.7 + h0 * 5.3)) % 256); [this.g, this.b] = packPin(o, this.r);
    this.e1 = o.bars ? 1 : 0;
    const bx = f.x + f.nx * d, bz = f.z + f.nz * d, x0 = bx + f.tx * s0, z0 = bz + f.tz * s0, x1 = bx + f.tx * s1, z1 = bz + f.tz * s1;
    const i = this.vtx(x0, f.y + h0, z0, f.nx, 0, f.nz, u0, v0, 1);
    this.vtx(x1, f.y + h0, z1, f.nx, 0, f.nz, u1, v0, 1); this.vtx(x1, f.y + h1, z1, f.nx, 0, f.nz, u1, v1, 1); this.vtx(x0, f.y + h1, z0, f.nx, 0, f.nz, u0, v1, 1);
    this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
    this.restore(st);
  }

  /** Text sign on a rectangle of the frame. */
  sign(f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, o: SignOpts) {
    const text = (o.text + (o.sub ? '\n' + o.sub : '')).trim();
    if (!text || s1 - s0 < 0.05 || h1 - h0 < 0.05) return;
    const st = this.save();
    if (!o.cutout && o.bg) { this.surf({ mat: 'paint', color: o.bg, glow: o.boardGlow ?? 0 }); this.rect(f, s0, h0, s1, h1, d); d += 0.012; }
    const size = o.vertical ? s1 - s0 : h1 - h0, pad = (o.pad ?? 0.12) * size;
    if (!o.cutout) { s0 += pad; s1 -= pad; h0 += pad; h1 -= pad; }
    const aspect = (s1 - s0) / (h1 - h0);
    this.kind = K_TEXT; this.slot = this.baseSlot; this.tag = 0; this.ao = 1; this.color(o.fg ?? '#d8d6d0');
    this.mat = 0; this.e0 = Math.min(255, Math.round((o.glow ?? 1.2) * 60)); this.e1 = 0;
    const v = this.nv;
    const bx = f.x + f.nx * d, bz = f.z + f.nz * d, x0 = bx + f.tx * s0, z0 = bz + f.tz * s0, x1 = bx + f.tx * s1, z1 = bz + f.tz * s1;
    this.vtx(x0, f.y + h0, z0, f.nx, 0, f.nz, 0, 0, 1); this.vtx(x1, f.y + h0, z1, f.nx, 0, f.nz, 1, 0, 1);
    this.vtx(x1, f.y + h1, z1, f.nx, 0, f.nz, 1, 1, 1); this.vtx(x0, f.y + h1, z0, f.nx, 0, f.nz, 0, 1, 1);
    this.cut.push(v, v + 1, v + 2, v, v + 2, v + 3);
    this.texts.push({ text, face: o.face ?? 'bold', vertical: !!o.vertical, aspect, v, ...(o.far ? { far: true } : {}) });
    this.restore(st);
  }

  /** Box in a wall frame. d1 is the front. Default faces omit the back. */
  box(f: Frame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, faces = F_NOBACK, aoIn = 0.75) {
    if (s1 < s0) [s0, s1] = [s1, s0]; if (h1 < h0) [h0, h1] = [h1, h0]; if (d1 < d0) [d0, d1] = [d1, d0];
    const P = (s: number, h: number, d: number) => at(f, s, h, d);
    const a = P(s0, h0, d0), b = P(s1, h0, d0), c = P(s1, h1, d0), e = P(s0, h1, d0);
    const A = P(s0, h0, d1), B = P(s1, h0, d1), C = P(s1, h1, d1), E = P(s0, h1, d1);
    if (faces & F_FRONT) this.quad(A, B, C, E);
    if (faces & F_BACK) this.quad(b, a, e, c);
    if (faces & F_LEFT) this.quad(a, A, E, e, [aoIn, 1, 1, aoIn]);
    if (faces & F_RIGHT) this.quad(B, b, c, C, [1, aoIn, aoIn, 1]);
    if (faces & F_TOP) this.quad(E, C, c, e, [1, 1, aoIn, aoIn]);
    if (faces & F_BOTTOM) this.quad(a, b, B, A, [aoIn * 0.8, aoIn * 0.8, 0.85, 0.85]);
  }

  /** Free-standing box centred at (x, z) with base y, sized along direction (ux, uz) by su and across by sv. */
  block(x: number, y: number, z: number, su: number, h: number, sv: number, ux = 1, uz = 0, faces = F_ALL & ~F_BOTTOM) {
    const f: Frame = { x: x - ux * su / 2 + uz * sv / 2, y, z: z - uz * su / 2 - ux * sv / 2, tx: ux, tz: uz, nx: -uz, nz: ux, len: su };
    this.box(f, 0, 0, 0, su, h, sv, faces, 1);
  }

  /** Horizontal cap. */
  cap(poly: Vec2[], y: number, holes: Vec2[][] = [], down = false) {
    const t = triangulate(poly, holes), base = this.nv, ny = down ? -1 : 1;
    for (const q of t.pts) this.vtx(q[0], y, q[1], 0, ny, 0, q[0] - this.ox, q[1] - this.oz, 1);
    for (let i = 0; i < t.idx.length; i += 3) down ? this.tri(base + t.idx[i], base + t.idx[i + 2], base + t.idx[i + 1]) : this.tri(base + t.idx[i], base + t.idx[i + 1], base + t.idx[i + 2]);
  }

  /** Walls around a ring. With a facade active and `bay` given, bays are fitted per edge. */
  walls(poly: Vec2[], y0: number, y1: number, bay = 0, aoLo = 1, aoHi = 1, vBase = y0) {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
      const f = frameBetween(poly[i], poly[(i + 1) % poly.length], y0);
      if (f.len < 1e-3) continue;
      if (this.kind === K_FACADE && bay > 0) {
        const k = f.len > bay * 0.6 ? (Math.max(1, Math.round(f.len / bay)) * bay) / f.len : 1;
        this.rect(f, 0, 0, f.len, y1 - y0, 0, [f.len > bay * 0.6 ? 0 : s, y0 - vBase, k], aoLo, aoHi);
      } else this.rect(f, 0, 0, f.len, y1 - y0, 0, this.kind === K_FACADE ? [s, y0 - vBase] : undefined, aoLo, aoHi);
      s += f.len;
    }
  }
  prism(poly: Vec2[], y0: number, y1: number, holes: Vec2[][] = [], bottom = false) {
    this.walls(poly, y0, y1); for (const h of holes) this.walls(h, y0, y1);
    this.cap(poly, y1, holes); if (bottom) this.cap(poly, y0, holes, true);
  }
  /** Connect two rings with equal vertex counts. */
  loft(lo: Vec2[], y0: number, hi: Vec2[], y1: number) {
    for (let i = 0; i < lo.length; i++) {
      const j = (i + 1) % lo.length;
      this.quad([lo[i][0], y0, lo[i][1]], [lo[j][0], y0, lo[j][1]], [hi[j][0], y1, hi[j][1]], [hi[i][0], y1, hi[i][1]]);
    }
  }

  /** Vertical cylinder or cone with smooth sides. */
  cyl(x: number, y0: number, z: number, r0: number, h: number, seg = 8, r1 = r0, top = true) {
    const base = this.nv, sl = (r0 - r1) / (h || 1), k = 1 / Math.hypot(1, sl);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = -Math.sin(a);
      this.vtx(x + c * r0, y0, z + s * r0, c * k, sl * k, s * k, a * r0, y0 - this.groundY, 1);
      this.vtx(x + c * r1, y0 + h, z + s * r1, c * k, sl * k, s * k, a * r0, y0 + h - this.groundY, 1);
      if (i < seg) { const q = base + i * 2; this.tri(q, q + 2, q + 3); this.tri(q, q + 3, q + 1); }
    }
    if (top && r1 > 0) {
      const c0 = this.vtx(x, y0 + h, z, 0, 1, 0, 0, 0, 1);
      for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; this.vtx(x + Math.cos(a) * r1, y0 + h, z - Math.sin(a) * r1, 0, 1, 0, Math.cos(a) * r1, Math.sin(a) * r1, 1); if (i > 0) this.tri(c0, c0 + i, c0 + i + 1); }
    }
  }

  /** Tube between two points (rails, pipes). side-count 4 is cheap. */
  beam(a: Vec3, b: Vec3, r: number, seg = 4) {
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const l = Math.hypot(dx, dy, dz); if (l < 1e-5) return;
    dx /= l; dy /= l; dz /= l;
    let ux = -dz, uy = 0, uz = dx; let ul = Math.hypot(ux, uz); if (ul < 1e-3) { ux = 1; uz = 0; ul = 1; } ux /= ul; uz /= ul;
    const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
    const base = this.nv;
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI * 2 + Math.PI / seg, c = Math.cos(t), s = Math.sin(t);
      const nx = ux * c + vx * s, ny = uy * c + vy * s, nz = uz * c + vz * s;
      this.vtx(a[0] + nx * r, a[1] + ny * r, a[2] + nz * r, nx, ny, nz, t * r, 0, 1);
      this.vtx(b[0] + nx * r, b[1] + ny * r, b[2] + nz * r, nx, ny, nz, t * r, l, 1);
      if (i < seg) { const q = base + i * 2; this.tri(q, q + 2, q + 3); this.tri(q, q + 3, q + 1); }
    }
  }

  /** Lumpy ellipsoid (foliage, domes when `half`). */
  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, seg = 6, lump = 0, seed = 0, half = false) {
    const rings = Math.max(2, Math.round(seg / 2)), base = this.nv;
    for (let j = 0; j <= rings; j++) {
      const th = half ? (j / rings) * Math.PI * 0.5 : (j / rings) * Math.PI, st = Math.sin(th), ct = Math.cos(th);
      for (let i = 0; i < seg; i++) {
        const ph = (i / seg) * Math.PI * 2, nx = st * Math.cos(ph), nz = -st * Math.sin(ph);
        const k = 1 + lump * Math.sin(i * 12.9898 + j * 78.233 + seed * 3.1) * (j === 0 ? 0.3 : 1);
        this.vtx(x + nx * rx * k, y + ct * ry * k, z + nz * rz * k, nx, ct, nz, (i / seg) * rx * 6, j * ry * 0.5, 0.55 + 0.45 * (ct * 0.5 + 0.5));
      }
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const a = base + j * seg + i, b = base + j * seg + ((i + 1) % seg);
      this.tri(a, a + seg, b + seg); if (j > 0) this.tri(a, b + seg, b);
    }
  }

  /**
   * Flat polygon lying in a wall frame, given as [s, h] pairs (any winding), facing outward.
   */
  shape(f: Frame, pts: Vec2[], d = 0, holes: Vec2[][] = []) {
    // map (s,h) -> (s, -h) so that "up-facing" triangles are CCW in (s,h)
    const m = (r: Vec2[]) => r.map((q) => [q[0], -q[1]] as Vec2);
    const t = triangulate(m(pts), holes.map(m)), base = this.nv;
    for (const q of t.pts) { const p = at(f, q[0], -q[1], d); this.vtx(p[0], p[1], p[2], f.nx, 0, f.nz, q[0], -q[1], 1); }
    for (let i = 0; i < t.idx.length; i += 3) this.tri(base + t.idx[i], base + t.idx[i + 1], base + t.idx[i + 2]);
  }
  /** Extrude a [s,h] shape in a wall frame from d0 to d1. */
  extrude(f: Frame, pts: Vec2[], d0: number, d1: number) {
    this.shape(f, pts, d1);
    let ar = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; ar += a[0] * b[1] - b[0] * a[1]; }
    const r = ar < 0 ? pts.slice().reverse() : pts;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      this.quad(at(f, a[0], a[1], d0), at(f, b[0], b[1], d0), at(f, b[0], b[1], d1), at(f, a[0], a[1], d1), [0.8, 0.8, 1, 1]);
    }
  }

  /** Sweep a moulding profile around a ring. profile = [[out, up], ...] ordered bottom to top. */
  sweep(poly: Vec2[], y: number, profile: Vec2[], closedLoop = true) {
    const n = poly.length;
    const mit = poly.map((q, i) => {
      const a = poly[(i + n - 1) % n], c = poly[(i + 1) % n];
      let e1x = q[0] - a[0], e1z = q[1] - a[1], e2x = c[0] - q[0], e2z = c[1] - q[1];
      const l1 = Math.hypot(e1x, e1z) || 1, l2 = Math.hypot(e2x, e2z) || 1; e1x /= l1; e1z /= l1; e2x /= l2; e2z /= l2;
      const k = 1 / Math.max(0.4, 1 + e1x * e2x + e1z * e2z);
      return [(-e1z - e2z) * k, (e1x + e2x) * k];
    });
    let s = 0;
    for (let i = 0; i < (closedLoop ? n : n - 1); i++) {
      const j = (i + 1) % n, A = poly[i], B = poly[j], len = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      const ox = -(B[1] - A[1]) / len, oz = (B[0] - A[0]) / len;
      for (let k = 0; k < profile.length - 1; k++) {
        const p = profile[k], q = profile[k + 1], du = q[0] - p[0], dv = q[1] - p[1], l = Math.hypot(du, dv); if (l < 1e-5) continue;
        const ho = dv / l, ny = -du / l, nx = ox * ho, nz = oz * ho, ao = ny < -0.3 ? 0.7 : 1;
        const v0 = this.vtx(A[0] + mit[i][0] * p[0], y + p[1], A[1] + mit[i][1] * p[0], nx, ny, nz, s, p[1] + p[0], ao);
        this.vtx(B[0] + mit[j][0] * p[0], y + p[1], B[1] + mit[j][1] * p[0], nx, ny, nz, s + len, p[1] + p[0], ao);
        this.vtx(B[0] + mit[j][0] * q[0], y + q[1], B[1] + mit[j][1] * q[0], nx, ny, nz, s + len, q[1] + q[0], ao);
        this.vtx(A[0] + mit[i][0] * q[0], y + q[1], A[1] + mit[i][1] * q[0], nx, ny, nz, s, q[1] + q[0], ao);
        this.tri(v0, v0 + 1, v0 + 2); this.tri(v0, v0 + 2, v0 + 3);
      }
      s += len;
    }
  }

  build(): MeshData {
    this.endInfill(); this.endClose();
    return {
      ...(this.chunks.length ? { close: { idx: this.CI.out(), chunks: this.chunks } } : {}),
      ox: this.ox, oz: this.oz, pos: this.P.out(), nrm: this.N.out(), uv: this.U.out(), tint: this.C.out(), kind: this.K.out(), slot: this.S.out(),
      idx: this.I.out(), cutIdx: Uint32Array.from(this.cut), facades: this.fac.out(), texts: this.texts, infill: this.infill, tris: this.triCount, ...(this.spill.length ? { spill: this.spill } : {}),
    };
  }
}
