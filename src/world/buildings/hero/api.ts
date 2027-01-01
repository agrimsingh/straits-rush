// Authoring contract for hand-fitted hero buildings. Runs offline in Node; the baker turns the result into streamed assets.
// Coordinates are world metres (x east, y up, z south). Triangles wind counter-clockwise seen from the front.
import { orient, triangulate } from '../core/geom';
import type { Rng } from '../core/geom';
import type { Building, Hex, Vec2, Vec3 } from '../core/types';
import type {} from './sculpt/api';
import type {} from './traced/api';

/** Scanned or photographic PBR materials. Append only: indices are baked. */
export const HERO_MATS = [
  'concrete', 'concrete-board', 'granite', 'granite-polished', 'limestone', 'marble', 'plaster', 'tile',
  'aluminium', 'steel-brushed', 'steel-dark', 'bronze', 'paint', 'louvre', 'perforated', 'timber',
  'roof', 'paving', 'foliage', 'soil', 'fabric', 'spandrel', 'emissive', 'glass-clear',
  'clay-roof', 'brick', 'plaster-rough', 'terracotta-floor', 'timber-painted', 'corrugated', 'panel',
] as const;
export type HeroMat = (typeof HERO_MATS)[number];

/** Interior image sets seen through glazing. Append only. */
export const HERO_ROOMS = ['office', 'office-open', 'meeting', 'lobby', 'shop', 'cafe', 'restaurant', 'hotel', 'plant', 'dark', 'home', 'kopitiam'] as const;
export type HeroRoom = (typeof HERO_ROOMS)[number];

export interface HeroSurface {
  mat: HeroMat;
  /** Average albedo the material is tinted toward. Omit to keep the scan's own colour. */
  tint?: Hex;
  /** Multiplier on the material's real-world texture size. */
  scale?: number;
  /** 0..1 extra grime and streaking. */
  wear?: number;
  /** Night emission strength (1 is a typical lit sign). For 'emissive' and lit surfaces. */
  glow?: number;
  glowColor?: Hex;
  /** Multiplier on baked occlusion, for hand-darkened recesses. */
  ao?: number;
  /** Roughness override 0..1. */
  rough?: number;
}

export interface HeroWindow {
  room: HeroRoom;
  /** Glass tint. */
  tint?: Hex;
  /** Night light level of this room, 0 = off, 1 = fully lit. */
  lit: number;
  /** Colour temperature in kelvin. */
  kelvin?: number;
  /** 0..1 share of the opening covered by blinds. */
  blind?: number;
  /** Room depth in metres. */
  depth?: number;
  /** Picks a variant from the room set. Panes sharing a seed and room show one continuous interior. */
  seed?: number;
  /** 0..1 reflectivity bias. */
  reflect?: number;
  /** Size in metres of one interior cell when the quad spans several rooms (distant LODs). */
  cell?: [number, number];
  /** Share of cells lit when `cell` is set; the shader varies them per cell. */
  litShare?: number;
  /** Sub-rectangle [u0, v0, u1, v1] of the room this pane shows. */
  crop?: [number, number, number, number];
}

export interface HeroLight { pos: Vec3; color: Hex; intensity: number; range: number; dir?: Vec3; cone?: number; /** also a real runtime light */ live?: boolean }
export interface HeroSign { text: string; /** bottom-left, bottom-right, top-right, top-left */ quad: [Vec3, Vec3, Vec3, Vec3]; color: Hex; glow?: number; font?: 'sans' | 'serif' | 'condensed'; weight?: number }

export interface HeroFace { start: number; count: number; surf: number; win: number; size: [number, number] }

/** A vertical facade frame: s runs left to right seen from outside, h is world y, d points outward. */
export interface HeroFrame { o: Vec2; t: Vec2; n: Vec2; len: number }
/** Frame along an edge of an oriented ring (see `orient`). */
export function frameOn(a: Vec2, b: Vec2): HeroFrame {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, t: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  return { o: a, t, n: [-t[1], t[0]], len };
}
export const at = (f: HeroFrame, s: number, h: number, d = 0): Vec3 => [f.o[0] + f.t[0] * s + f.n[0] * d, h, f.o[1] + f.t[1] * s + f.n[1] * d];

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len3 = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: Vec3): Vec3 => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export const SIDES = { front: 1, back: 2, left: 4, right: 8, top: 16, bottom: 32, all: 63, outer: 29 } as const;

export class HeroMesh {
  pos: number[] = []; nrm: number[] = [];
  /** Metres along the surface; 0..1 across a window. */
  uv: number[] = [];
  idx: number[] = [];
  faces: HeroFace[] = [];
  surfs: HeroSurface[] = []; wins: HeroWindow[] = [];
  lights: HeroLight[] = []; signs: HeroSign[] = [];
  private s = 0; private keys = new Map<string, number>();
  constructor() { this.use({ mat: 'concrete' }); }
  get tris() { return this.idx.length / 3; }

  use(s: HeroSurface | HeroMat) {
    const v = typeof s === 'string' ? { mat: s } : s, k = JSON.stringify(v);
    let i = this.keys.get(k); if (i === undefined) { i = this.surfs.push(v) - 1; this.keys.set(k, i); }
    this.s = i; return this;
  }
  private vert(p: Vec3, n: Vec3, u: number, v: number) { this.pos.push(p[0], p[1], p[2]); this.nrm.push(n[0], n[1], n[2]); this.uv.push(u, v); return this.pos.length / 3 - 1; }
  private face(start: number, size: [number, number], win = -1) { if (this.idx.length > start) this.faces.push({ start, count: this.idx.length - start, surf: win < 0 ? this.s : -1, win, size }); }

  /** Quad from bottom-left, bottom-right, top-right, top-left. */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, uv0: Vec2 = [0, 0]) {
    const n = norm(cross(sub(b, a), sub(d, a))), w = len3(sub(b, a)), h = len3(sub(d, a)), st = this.idx.length;
    if (w < 1e-5 || h < 1e-5) return;
    const i = this.vert(a, n, uv0[0], uv0[1]); this.vert(b, n, uv0[0] + w, uv0[1]); this.vert(c, n, uv0[0] + w, uv0[1] + h); this.vert(d, n, uv0[0], uv0[1] + h);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); this.face(st, [w, h]);
  }
  /** Convex polygon, counter-clockwise from the front. */
  poly(p: Vec3[]) {
    if (p.length < 3) return;
    const n = norm(cross(sub(p[1], p[0]), sub(p[2], p[0]))), u = norm(sub(p[1], p[0])), v = cross(n, u), st = this.idx.length;
    const i = this.pos.length / 3;
    for (const q of p) { const r = sub(q, p[0]); this.vert(q, n, r[0] * u[0] + r[1] * u[1] + r[2] * u[2], r[0] * v[0] + r[1] * v[1] + r[2] * v[2]); }
    for (let k = 1; k < p.length - 1; k++) this.idx.push(i, i + k, i + k + 1);
    this.face(st, [len3(sub(p[1], p[0])), len3(sub(p[p.length - 1], p[0]))]);
  }
  /** Raw indexed triangles with their own normals and metre UVs. */
  raw(pos: Vec3[], nrm: Vec3[], uv: Vec2[], idx: number[]) {
    const i = this.pos.length / 3, st = this.idx.length;
    pos.forEach((p, k) => this.vert(p, nrm[k], uv[k][0], uv[k][1]));
    for (const k of idx) this.idx.push(i + k);
    this.face(st, [1, 1]);
  }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { this.quad(at(f, s0, h0, d), at(f, s1, h0, d), at(f, s1, h1, d), at(f, s0, h1, d), [s0, h0]); }
  /** Box in a facade frame between depths d0 (inner) and d1 (outer). */
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = SIDES.outer) {
    const P = (s: number, h: number, d: number) => at(f, s, h, d);
    if (sides & 1) this.quad(P(s0, h0, d1), P(s1, h0, d1), P(s1, h1, d1), P(s0, h1, d1), [s0, h0]);
    if (sides & 2) this.quad(P(s1, h0, d0), P(s0, h0, d0), P(s0, h1, d0), P(s1, h1, d0));
    if (sides & 4) this.quad(P(s0, h0, d0), P(s0, h0, d1), P(s0, h1, d1), P(s0, h1, d0));
    if (sides & 8) this.quad(P(s1, h0, d1), P(s1, h0, d0), P(s1, h1, d0), P(s1, h1, d1));
    if (sides & 16) this.quad(P(s0, h1, d1), P(s1, h1, d1), P(s1, h1, d0), P(s0, h1, d0));
    if (sides & 32) this.quad(P(s0, h0, d0), P(s1, h0, d0), P(s1, h0, d1), P(s0, h0, d1));
  }
  /** Inward-facing reveals of an opening cut from depth d1 back to d0. */
  reveal(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number) {
    const P = (s: number, h: number, d: number) => at(f, s, h, d);
    this.quad(P(s0, h0, d1), P(s0, h0, d0), P(s0, h1, d0), P(s0, h1, d1));
    this.quad(P(s1, h0, d0), P(s1, h0, d1), P(s1, h1, d1), P(s1, h1, d0));
    this.quad(P(s0, h0, d1), P(s1, h0, d1), P(s1, h0, d0), P(s0, h0, d0));
    this.quad(P(s0, h1, d0), P(s1, h1, d0), P(s1, h1, d1), P(s0, h1, d1));
  }
  cap(ring: Vec2[], y: number, down = false, holes: Vec2[][] = []) {
    const t = triangulate(ring, holes), st = this.idx.length, i = this.pos.length / 3, n: Vec3 = [0, down ? -1 : 1, 0];
    for (const q of t.pts) this.vert([q[0], y, q[1]], n, q[0], q[1]);
    for (let k = 0; k < t.idx.length; k += 3) this.idx.push(i + t.idx[k], i + t.idx[k + (down ? 2 : 1)], i + t.idx[k + (down ? 1 : 2)]);
    this.face(st, [1, 1]);
  }
  prism(ring: Vec2[], y0: number, y1: number, top = true, bottom = false) {
    const r = orient(ring); let s = 0;
    for (let k = 0; k < r.length; k++) { const f = frameOn(r[k], r[(k + 1) % r.length]); this.quad(at(f, 0, y0), at(f, f.len, y0), at(f, f.len, y1), at(f, 0, y1), [s, y0]); s += f.len; }
    if (top) this.cap(r, y1); if (bottom) this.cap(r, y0, true);
  }
  cyl(x: number, z: number, r: number, y0: number, y1: number, seg = 12, r1 = r, top = true) {
    const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], ring: Vec2[] = [];
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = -Math.sin(a);
      pos.push([x + c * r, y0, z + s * r], [x + c * r1, y1, z + s * r1]); nrm.push([c, 0, s], [c, 0, s]); uv.push([a * r, y0], [a * r, y1]);
      if (k < seg) { const i = k * 2; idx.push(i, i + 2, i + 3, i, i + 3, i + 1); ring.push([x + c * r1, z + s * r1]); }
    }
    this.raw(pos, nrm, uv, idx); if (top && r1 > 0) this.cap(ring, y1);
  }
  /** Glazing with an interior behind it. Corners as in `quad`. */
  window(a: Vec3, b: Vec3, c: Vec3, d: Vec3, w: HeroWindow) {
    const n = norm(cross(sub(b, a), sub(d, a))), [u0, v0, u1, v1] = w.crop ?? [0, 0, 1, 1], st = this.idx.length;
    const i = this.vert(a, n, u0, v0); this.vert(b, n, u1, v0); this.vert(c, n, u1, v1); this.vert(d, n, u0, v1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); this.face(st, [len3(sub(b, a)), len3(sub(d, a))], this.wins.push(w) - 1);
  }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { this.window(at(f, s0, h0, d), at(f, s1, h0, d), at(f, s1, h1, d), at(f, s0, h1, d), w); }
  sign(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, o: Omit<HeroSign, 'quad'>) { this.signs.push({ ...o, quad: [at(f, s0, h0, d), at(f, s1, h0, d), at(f, s1, h1, d), at(f, s0, h1, d)] }); }
  light(l: HeroLight) { this.lights.push(l); }
}

export interface HeroCtx {
  /** 0 near (to ~250 m), 1 mid (to ~900 m), 2 far. */
  lod: 0 | 1 | 2;
  m: HeroMesh;
  rng: Rng;
  /** Resolved source buildings in the order of `replaces`. */
  b: Building[];
}

export interface HeroLight {
  /** false keeps this fixture out of the runtime lights that spill onto the street. */
  spill?: boolean;
}
export interface HeroBuilding {
  id: string;
  replaces: string[];
  build(c: HeroCtx): void;
}
export const defineHero = (h: HeroBuilding) => h;

// ---------- additive extensions ----------

export interface HeroSurface {
  /** 0..1. Marks a modelled interior: blocks sun and sky, and baked light stays on by day at this share of its night level. */
  indoor?: number;
  /** 'glass-clear' only: 0..1 translucency. 0 is clear, 1 is milky frosted glass. */
  frost?: number;
  /** 0..1 strength of the scan's texture detail and grime. 0 gives a smooth coated panel in `tint`. */
  detail?: number;
  /** Metalness override 0..1. */
  metal?: number;
}
export interface HeroWindow {
  /** Mullion divisions [across, up] drawn by the shader inside each room or cell. Meant for LOD1/LOD2. */
  bars?: [number, number];
  /** Share [across, up] of each room or cell covered by opaque wall, split evenly left/right and placed at the bottom. Meant for LOD1/LOD2. */
  frame?: [number, number];
  frameColor?: Hex;
}
export interface HeroSign {
  /** Stack the lettering top to bottom, for tall shop signs. */
  vertical?: boolean;
}
/** A solid prism for collision, between world heights y0 and y1. */
export interface HeroCollider { ring: Vec2[]; y0: number; y1: number }
export interface HeroCollision {
  /** 'replace' drops the source buildings' collision; 'add' keeps it. */
  mode: 'add' | 'replace';
  prisms: HeroCollider[];
}
export interface HeroBuilding {
  /** Collision where the source footprint is wrong. A bare list replaces the source collision; `[]` removes it. */
  collision?: HeroCollision | HeroCollider[] | ((b: Building[]) => HeroCollision | HeroCollider[]);
  /** Metres at medium quality beyond which the procedural building stands in. */
  range?: number;
  /** Metres the LOD0 shadow proxy sinks behind LOD1 (default 0.5), so recessed glazing stays unshadowed. */
  shadowInset?: number;
  /** false skips the relief maps baked from LOD0 onto LOD1/LOD2. */
  relief?: boolean;
}

/** Frame for authoring modules: s = +x, h = +y, d = +z. */
export const LOCAL: HeroFrame = { o: [0, 0], t: [1, 0], n: [0, 1], len: 1 };

/** Geometry authored once in LOCAL space and placed many times. */
export interface HeroModule { key: string; mesh: HeroMesh }
export interface HeroPlaceOpts {
  /** Overrides for every window in this placement, or a function of the window and its index in the module. */
  win?: Partial<HeroWindow> | ((w: HeroWindow, i: number) => Partial<HeroWindow> | void);
  /** Overrides for every surface in this placement, or a function of the surface. */
  surf?: Partial<HeroSurface> | ((s: HeroSurface) => Partial<HeroSurface> | void);
  /** Scale along [s, h, d]. */
  scale?: Vec3;
}
export interface HeroInstance { mod: HeroModule; o: Vec3; t: Vec2; n: Vec2; scale: Vec3; opts: HeroPlaceOpts }

export interface HeroImportOpts {
  /** Placement. Without it the file's coordinates are world coordinates. */
  f?: HeroFrame; s?: number; h?: number; d?: number;
  scale?: number;
  /** Map a glTF material name to a surface or window. Return null to drop it. Default: a material named like a HERO_MATS entry (suffixes such as '.001' ignored) uses it; others use the current surface. */
  map?: (material: string, node: string) => HeroSurface | HeroMat | HeroWindow | null | undefined;
  /** Keep the file's UVs, multiplied by this, instead of projecting metre UVs. */
  uvScale?: number;
}
/** Installed by the baker. */
export const heroImporters: { glb?: (m: HeroMesh, path: string, o: HeroImportOpts) => void } = {};

export interface HeroMesh {
  /** Define (once per key) a reusable piece of geometry in LOCAL space. */
  module(key: string, build: (m: HeroMesh) => void): HeroModule;
  /** Place a module with its origin at (s, h, d) of frame f. */
  place(mod: HeroModule, f: HeroFrame, s: number, h: number, d?: number, o?: HeroPlaceOpts): void;
  /** Append a .glb exported from Blender. Relative paths resolve from the repo root. */
  glb(path: string, o?: HeroImportOpts): void;
  /** The surface currently selected with `use`. */
  readonly current: HeroSurface;
  readonly modules: Map<string, HeroModule>;
  readonly instances: HeroInstance[];
}
const mods = new WeakMap<HeroMesh, { modules: Map<string, HeroModule>; instances: HeroInstance[] }>();
const ext = (m: HeroMesh) => { let e = mods.get(m); if (!e) mods.set(m, (e = { modules: new Map(), instances: [] })); return e; };
Object.defineProperties(HeroMesh.prototype, {
  modules: { get(this: HeroMesh) { return ext(this).modules; } },
  instances: { get(this: HeroMesh) { return ext(this).instances; } },
  current: { get(this: HeroMesh) { return this.surfs[(this as unknown as { s: number }).s]; } },
});
HeroMesh.prototype.module = function (key, build) {
  const e = ext(this); let mod = e.modules.get(key);
  if (!mod) { mod = { key, mesh: new HeroMesh() }; build(mod.mesh); e.modules.set(key, mod); }
  return mod;
};
HeroMesh.prototype.place = function (mod, f, s, h, d = 0, o = {}) { ext(this).instances.push({ mod, o: at(f, s, h, d), t: f.t, n: f.n, scale: o.scale ?? [1, 1, 1], opts: o }); };
HeroMesh.prototype.glb = function (path, o = {}) {
  if (!heroImporters.glb) throw new Error('glb import needs the baker');
  heroImporters.glb(this, path, o);
};

// ---------- per-site texture atlas ----------

/** [u0, v0, u1, v1] in 0..1, v up. */
export type HeroRect = [number, number, number, number];
/** Uniquely mapped textures for one hero. Relative paths resolve in the site's data folder, then its source folder. */
export interface HeroAtlas {
  /** sRGB colour. */
  albedo?: string;
  /** Tangent-space normal, OpenGL convention. */
  normal?: string;
  /** R occlusion, G roughness, B metalness. */
  orm?: string;
  /** Greyscale occlusion; overrides the R of `orm`. */
  ao?: string;
  regions?: Record<string, HeroRect>;
  /** Longest side in pixels, default 2048. */
  maxSize?: number;
  /** Colour shown where the atlas can't load. */
  fallback?: Hex;
}
export interface HeroAtlasUse {
  region?: string | HeroRect;
  /** Share of atlas albedo over the library material. */
  mix?: number;
  /** Strength of the library scan's detail and grime. */
  scan?: number;
  normal?: number;
  ao?: number;
}
export interface HeroBuilding {
  atlas?: HeroAtlas;
  /** Entry of a whole-building bake (baked/runtime.ts) written offline, resolved like atlas paths. The baker copies it and the files beside it as they are. */
  prebuilt?: string;
}
export interface HeroSurface {
  /** Sample the hero's atlas. `true` uses the face's own UVs; a region stretches over each quad. */
  atlas?: boolean | string | HeroRect | HeroAtlasUse;
}
export interface HeroImportOpts {
  /** Keep the file's UVs as atlas UVs. 'embed' also takes the textures embedded in its material. */
  atlas?: boolean | 'embed';
  /** TEXCOORD set holding atlas UVs, default 0. */
  atlasUv?: number;
}
