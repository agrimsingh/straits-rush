// Surfaces and modelling helpers. Facade helpers work in a frame with x along the wall, y up, +z outward.
import { lift, offsetRing, ringEdges, type Edge, type MeshBuilder, type Ring, type Surface, type SurfaceSpec, type Vec2, type Vec3 } from '../_kit/kit';
import { SC } from './plan';
import { S as surface, SK, inside, packPane, skin, windowGlass } from './skin';

export type G = MeshBuilder;
export const COOL = 0xdfe8ff, NEUTRAL = 0xfff0dc, WARM = 0xffc47e;
const fine = { density: 0, opacity: 0.5 };
const thin = { density: 0, opacity: 0 };

/** Floodlit material; the wash is shaped per vertex with `glow` and replaced by the bake when that is live. */
export const lit = (spec: SurfaceSpec, k = 1, color = NEUTRAL): Surface =>
  surface({ params: skin(SK.plain, 0.3), ...spec, glow: { mode: 'flood', color, intensity: 0.4 * k, base: 1e5, reach: 10 } });

export const STONE = 0xb5b3ad;
const ashlar: SurfaceSpec = { color: STONE, roughness: 0.82, variation: 0.12, grime: 0.1, scan: 'shanghai-plaster', scanStrength: 0.8, params: skin(SK.ashlar, 0.6, [1.3, 0.65, 0.008, 0.22]) };
const dressed: SurfaceSpec = { color: 0xbcbab4, variation: 0.1, grime: 0.1, roughness: 0.78, scan: 'cast-stone', scanStrength: 0.5, params: skin(SK.plain, 0.45) };
const gold = (k: number, wallsOnly = false) => (spec: SurfaceSpec) => surface({ scan: 'metal-brushed', scanStrength: 0.5, params: skin(SK.plain, 0.2), ...spec, glow: { mode: 'flood', color: 0xffcf8a, intensity: 0.4 * k, base: 1e5, reach: 10, wallsOnly } });

const families = new Set<Surface>();
const glazing = (o: Parameters<typeof windowGlass>[0]) => { const s = windowGlass(o); families.add(s); return s; };

export interface Palette { wall: Surface; trim: Surface; base: Surface; col: Surface; shaft: Surface; fin: Surface; soffit: Surface; bit: Surface; reed: Surface; lattice: Surface; cross: Surface }
function palette(color: number, k: number, wall = STONE): Palette {
  return {
    wall: lit({ ...ashlar, color: wall }, k, color),
    trim: lit({ ...dressed, bake: { density: 0.8 } }, k, color),
    bit: lit({ ...dressed, params: skin(SK.plain, 0.45, [], 0.3), bake: fine }, k, color),
    base: lit({ ...ashlar, color: 0xaeada7, params: skin(SK.ashlar, 0.9, [1.5, 0.75, 0.014, 0.3]) }, k * 0.85, color),
    col: lit({ ...dressed, color: 0xc0beb8 }, k, color),
    shaft: lit({ ...dressed, color: 0xc0beb8, scanStrength: 0.35, params: skin(SK.flute, 0.35), bake: { density: 1.2 } }, k, color),
    fin: lit({ ...dressed, color: 0xc0beb8, params: skin(SK.fluteFar, 0.35) }, k, color),
    reed: lit({ ...dressed, params: skin(SK.reed, 0.4, [0.18]), bake: { density: 0.6 } }, k, color),
    lattice: lit({ ...dressed, params: skin(SK.lattice, 0.3, [0.28, 0.28]), bake: { density: 0.6 } }, k, color),
    cross: lit({ ...dressed, params: skin(SK.cross, 0.3, [1.1, 0.9]) }, k, color),
    soffit: lit({ color: 0xbdbab2, roughness: 0.88, wet: 0, scan: 'render', scanStrength: 0.4, params: skin(SK.coffer, 0.2), bake: { density: 0.6 } }, k * 1.4, color),
  };
}
export const PAL_SC = palette(0xe4e8f4, 0.75);
export const PAL_CH = palette(0xffd2a0, 0.7, 0xb0afaa);
export const PAL_SIDE = palette(0xffd8b0, 0.4, 0xb0afaa);
let P: Palette = PAL_SC;
export const pal = () => P;
export const usePal = (p: Palette) => { P = p; };
/** Level of near detail for the face being built: 2 hero, 1 normal, 0 hidden. */
let D = 2;
export const detail = (d: number) => { D = d; };

const paint = (color: number, k: number, c = WARM) => lit({ color, roughness: 0.5, scan: 'metal-painted', scanStrength: 0.4, params: skin(SK.plain, 0.1, [], 0.45), bake: thin }, k, c);

export const M = {
  roof: surface({ color: 0xa9502f, variation: 0.3, grime: 0.15, roughness: 0.75, scan: 'clay-tile', bake: { density: 0.35, light: 0.3 } }),
  ridge: surface({ color: 0x8f4630, roughness: 0.75, scan: 'cast-stone', bake: { density: 0 } }),
  slate: surface({ color: 0x7d7b76, pattern: 'roof', cell: [0.5, 0.35], variation: 0.3, relief: 0.8, bake: { density: 0.3 } }),
  copper: lit({ color: 0x8cb8ae, variation: 0.2, metalness: 0.15, roughness: 0.6, scan: 'metal-painted', params: skin(SK.copper, 0.5, [SC.x, SC.domeZ]) }, 0.55, 0xbfe6ff),
  copperRib: lit({ color: 0x9cc2b8, variation: 0.3, metalness: 0.15, roughness: 0.6, bake: fine }, 0.6, 0xbfe6ff),
  veil: gold(0.6)({ color: 0xc2b18c, metalness: 0.5, roughness: 0.45, params: skin(SK.veil, 0.2, [1, 0.5]), bake: { keep: 0.5 } }),
  veilPanel: gold(0.6)({ color: 0xc2b18c, metalness: 0.5, roughness: 0.45, params: skin(SK.veil, 0.2, [1000, 1000]), bake: { keep: 0.5 } }),
  veilSlots: surface({ color: 0x5c5240, roughness: 0.6, glow: { mode: 'emit', color: 0xffc27a, intensity: 0.22, day: 0 }, bake: { density: 0, emit: { color: 0, intensity: 0 } } }),
  goldRoof: gold(0.15)({ color: 0xc4b693, metalness: 0.35, roughness: 0.5, params: skin(SK.veil, 0.4, [4, 1]), bake: { density: 0.25, keep: 0.6 } }),
  goldDark: gold(0.12)({ color: 0x968a70, metalness: 0.35, roughness: 0.5, params: skin(SK.veil, 0.4, [1, 0.5]), bake: { density: 0.25, keep: 0.6 } }),
  goldEdge: gold(0.9)({ color: 0xb4a27c, variation: 0.2, metalness: 0.5, roughness: 0.42, bake: { density: 0.5, keep: 0.6 } }),
  ceiling: gold(0.8)({ color: 0xb3a07a, metalness: 0.3, roughness: 0.6, wet: 0, params: skin(SK.veil, 0.2, [1, 0.5]), bake: { density: 0.25, keep: 0.3 } }),
  steel: lit({ color: 0xb9bbba, roughness: 0.4, metalness: 0.35, scan: 'metal-painted', scanStrength: 0.5, bake: fine }, 0.6, WARM),
  brass: lit({ color: 0xa89c86, roughness: 0.4, metalness: 0.7, scan: 'metal-brushed', scanStrength: 0.5, params: skin(SK.plain, 0.2, [], 0.3), bake: fine }, 0.7, WARM),
  dark: surface({ color: 0x3b3a38, roughness: 0.55, metalness: 0.4, bake: thin }),
  bronze: lit({ color: 0x3f3a35, roughness: 0.45, metalness: 0.5, bake: thin }, 0.5, WARM),
  frame: paint(0xd4d2ca, 0.3),
  frameDark: paint(0x5a4c3e, 0.4),
  railW: paint(0xcfd0cc, 0.35),
  skylight: surface({ color: 0x7d8a8e, color2: 0xc8bc9e, pattern: 'curtain', coated: true, cell: [2, 2], fill: [0.92, 0.95], reflect: 0.6, variation: 0.2, glow: { mode: 'emit', color: 0xffc890, intensity: 0.2 }, bake: { density: 0, emit: { color: 0, intensity: 0 } } }),
  clear: surface({ color: 0x5c6a70, roughness: 0.06, metalness: 0.4, opacity: 0.12, variation: 0, grime: 0 }),
  deck: surface({ color: 0x8c8a85, roughness: 0.9, scan: 'membrane', bake: { density: 0.2 } }),
  wood: lit({ color: 0x8a7660, roughness: 0.75, scan: 'timber', params: skin(SK.boards, 0.4), bake: { density: 0.35 } }, 0.3, WARM),
  pave: lit({ color: 0xa29e97, roughness: 0.8, scan: 'paving', scanScale: 3.6, bake: { density: 0.5 } }, 0.25, WARM),
  granite: lit({ color: 0x9a9893, roughness: 0.65, scan: 'granite', params: skin(SK.plain, 0.6), bake: { density: 0.6 } }, 0.3, WARM),
  step: lit({ color: 0x918f8a, roughness: 0.75, scan: 'granite', params: skin(SK.plain, 0.8), bake: { density: 0.7 } }, 0.25, WARM),
  soil: surface({ color: 0x3e3a2c, roughness: 1, pattern: 'foliage', cell: [0.2, 0.2], bake: { density: 0.3 } }),
  blind: lit({ ...dressed, color: 0xaeaca6 }, 0.4),
  niche: lit({ ...dressed, color: 0xa09e99 }, 0.7, 0xffe0c0),
  white: lit({ color: 0xd2d0c9, roughness: 0.7, scan: 'render', scanStrength: 0.5, bake: { density: 0.5 } }, 0.4, WARM),
  door: lit({ color: 0x5a3a28, roughness: 0.55, scan: 'timber', bake: { density: 0.6 } }, 0.5, WARM),
  pv: surface({ color: 0x2f3c52, color2: 0x8d9298, pattern: 'curtain', coated: true, cell: [1.1, 2], fill: [0.94, 0.96], reflect: 0.6, variation: 0.15, bake: { density: 0 } }),
  louvre: surface({ color: 0x8a8c8c, color2: 0x3e4143, pattern: 'louvres', cell: [4, 0.2], fill: [0.55, 1], bake: { density: 0.3 } }),
  plant: surface({ color: 0xa9aaa6, roughness: 0.5, metalness: 0.3, scan: 'metal-painted', bake: { density: 0.4 } }),
  hedge: surface({ color: 0x46592c, pattern: 'foliage', cell: [0.3, 0.3], bake: { density: 0.3 } }),
  bulb: surface({ color: 0xd6cdb8, roughness: 0.3, glow: { mode: 'emit', color: 0xffd7a0, intensity: 2.2, day: 0 }, bake: { density: 0, opacity: 0 } }),
  lampIn: surface({ color: 0xd8ccb4, roughness: 0.4, glow: { mode: 'emit', color: 0xffc890, intensity: 1.8, day: 0.2 }, bake: { density: 0, opacity: 0 } }),
  coveWarm: surface({ color: 0xa59c8c, roughness: 0.5, glow: { mode: 'emit', color: 0xffbe72, intensity: 1.2 }, bake: { density: 0, opacity: 0 } }),
  coveCool: surface({ color: 0x9fa2a6, roughness: 0.5, glow: { mode: 'emit', color: 0xdfe9ff, intensity: 0.9 }, bake: { density: 0, opacity: 0 } }),
  frosted: lit({ color: 0xa4b4b8, roughness: 0.3, metalness: 0.1, bake: { light: 0.4, keep: 0.1 } }, 0.3, 0xd0ecff),
  clad: lit({ color: 0xbdbebb, metalness: 0.4, roughness: 0.4, scan: 'metal-brushed', scanStrength: 0.5, bake: { density: 0.5 } }, 0.4),
  banner: lit({ color: 0xb03a48, roughness: 0.9, scan: 'fabric', bake: { density: 0.5, keep: 0.4 } }, 0.35, WARM),
  red: lit({ color: 0xc22a2c, roughness: 0.85, doubleSided: true, bake: false }, 0.5),
  cloth: lit({ color: 0xd6d4cc, roughness: 0.85, doubleSided: true, bake: false }, 0.4),
  redFar: lit({ color: 0xc22a2c, roughness: 0.85 }, 0.5),
  void: lit({ color: 0x3c3e3e, roughness: 0.9, bake: { density: 0 } }, 0.2),
  glass: glazing({ share: 0.45, gain: 0.55 }),
  glassDim: glazing({ share: 0.28, gain: 0.7, spill: 0.06 }),
  grille: glazing({ share: 0.6, gain: 0.6, blinds: 0, color: 0x4a4c4a }),
  shop: glazing({ share: 0.95, gain: 0.9, blinds: 0, floor: 0.5, frame: 0x6a5a48, day: 0.08 }),
  lobby: surface({ color: 0x6b6660, color2: 0x8a7c62, pattern: 'curtain', coated: true, cell: [2.6, 4.5], fill: [0.97, 0.98], reflect: 0.45, variation: 0.1, roughness: 0.5, glow: { mode: 'emit', color: 0xffc888, intensity: 0.45, day: 0.05 }, bake: { density: 0 } }),
  terrace: surface({ color: 0x4c5558, color2: 0x8a7e68, pattern: 'curtain', coated: true, cell: [2, 5], fill: [0.96, 0.97], panes: 3, reflect: 0.5, variation: 0.2, glow: { mode: 'windows', lit: 0.55, cluster: 4, color: 0xffc27e, color2: 0xffd8a8, intensity: 0.35 }, bake: { density: 0 } }),
  inWall: inside(0xcfcac0),
  inCeil: inside(0xd6d2ca),
  inFloor: inside(0x9a7a5a, { boards: true, rough: 0.45 }),
  inWood: inside(0x5e4030),
  inStone: inside(0xb8b2a6, { rough: 0.35 }),
  inArt: inside(0xb0a898),
  inDark: inside(0x3a3c40),
};

export const farWall = (cell: Vec2, fill: Vec2, color = 0xa9a8a3, litShare = 0.5): Surface =>
  surface({ color, color2: 0x6c7174, pattern: 'windows', cell, fill, reflect: 0.35, variation: 0.2, grime: 0.1, seed: 9, glow: { mode: 'windows', lit: litShare, color: 0xffc684, color2: 0xffd8a8, intensity: 0.5, cluster: 2 } });

const v = (b: G, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number) => b.vert(x, y, z, nx, ny, nz, u, w);
const q4 = (b: G, a: number, c: number, d: number, e: number) => { b.tri(a, c, d); b.tri(a, d, e); };

export function front(b: G, s: Surface, x0: number, x1: number, y0: number, y1: number, z = 0, rows = 1) {
  if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4) return;
  b.begin(s);
  let p = v(b, x0, y0, z, 0, 0, 1, x0, y0), q = v(b, x1, y0, z, 0, 0, 1, x1, y0);
  for (let i = 1; i <= rows; i++) {
    const y = y0 + ((y1 - y0) * i) / rows, r = v(b, x1, y, z, 0, 0, 1, x1, y), t = v(b, x0, y, z, 0, 0, 1, x0, y);
    q4(b, p, q, r, t); p = t; q = r;
  }
}
export function back(b: G, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number) {
  b.begin(s);
  q4(b, v(b, x1, y0, z, 0, 0, -1, -x1, y0), v(b, x0, y0, z, 0, 0, -1, -x0, y0), v(b, x0, y1, z, 0, 0, -1, -x0, y1), v(b, x1, y1, z, 0, 0, -1, -x1, y1));
}
export function side(b: G, s: Surface, x: number, y0: number, y1: number, z0: number, z1: number, sx: number) {
  b.begin(s);
  const [za, zb] = sx > 0 ? [z1, z0] : [z0, z1];
  q4(b, v(b, x, y0, za, sx, 0, 0, za, y0), v(b, x, y0, zb, sx, 0, 0, zb, y0), v(b, x, y1, zb, sx, 0, 0, zb, y1), v(b, x, y1, za, sx, 0, 0, za, y1));
}
export function horiz(b: G, s: Surface, x0: number, x1: number, z0: number, z1: number, y: number, up = true) {
  b.begin(s);
  const [za, zb] = up ? [z1, z0] : [z0, z1], n = up ? 1 : -1;
  q4(b, v(b, x0, y, za, 0, n, 0, x0, za), v(b, x1, y, za, 0, n, 0, x1, za), v(b, x1, y, zb, 0, n, 0, x1, zb), v(b, x0, y, zb, 0, n, 0, x0, zb));
}
/** Box on a wall. flags: t top, b bottom, k back. */
export function blk(b: G, s: Surface, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, flags = 'tb') {
  front(b, s, x0, x1, y0, y1, z1);
  side(b, s, x0, y0, y1, z0, z1, -1); side(b, s, x1, y0, y1, z0, z1, 1);
  if (flags.includes('t')) horiz(b, s, x0, x1, z0, z1, y1);
  if (flags.includes('b')) horiz(b, s, x0, x1, z0, z1, y0, false);
  if (flags.includes('k')) back(b, s, x0, x1, y0, y1, z0);
}

/** Run fn in the facade frame along a→c as seen from outside (a on the left). */
export function along(b: G, a: Vec2, c: Vec2, fn: (len: number) => void): Edge {
  const len = Math.hypot(c[0] - a[0], c[1] - a[1]), dx = (c[0] - a[0]) / len, dz = (c[1] - a[1]) / len;
  const rotY = Math.atan2(-dz, dx), mid: Vec2 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
  b.at(mid[0], 0, mid[1], rotY, () => fn(len));
  return { a, b: c, mid, len, n: [-dz, dx], rotY, heading: Math.atan2(dz, -dx) };
}

let seed = 0;
export const reseed = () => { seed = 0; D = 2; };
export const hash = (i: number) => Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1;

/** Quad on the wall plane with UVs measured from its corner. */
export function card(b: G, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, su = 1, sv = 1) {
  b.begin(s);
  const u = (x1 - x0) * su, w = (y1 - y0) * sv;
  q4(b, v(b, x0, y0, z, 0, 0, 1, 0, 0), v(b, x1, y0, z, 0, 0, 1, u, 0), v(b, x1, y1, z, 0, 0, 1, u, w), v(b, x0, y1, z, 0, 0, 1, 0, w));
}
const paneShade = (b: G, w: number, h: number, nx: number, ny: number, id: number, fn: () => void) =>
  b.shade({ glow: packPane(w, h, nx, ny), phase: b.lod ? -(1 + (id % 997)) : 1 + (id % 997) }, fn);
/** Glazed rectangle with nx × ny shaded panes, lit per opening. */
export function pane(b: G, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, nx = 2, ny = 3, id = seed++) {
  if (!families.has(s)) { front(b, s, x0, x1, y0, y1, z); return; }
  paneShade(b, x1 - x0, y1 - y0, nx, ny, id, () => card(b, s, x0, x1, y0, y1, z));
}

export const up = (y0: number, reach: number, a: number, c: number) => (_x: number, y: number) => c + (a - c) * Math.exp(-Math.max(0, y - y0) / reach);
export const down = (y1: number, reach: number, a: number, c: number) => (_x: number, y: number) => c + (a - c) * Math.exp(-Math.max(0, y1 - y) / reach);

// ---------- openings ----------
export interface Open {
  x: number; y: number; w: number; h: number;
  arch?: boolean; depth?: number; s?: Surface; n?: Vec2;
  trim?: 'frame' | 'hood' | 'pediment' | 'none' | 'sill';
  open?: boolean; // leave empty (doorway)
  /** See-through glass over a modelled room. */
  room?: boolean;
  /** Joinery: casement (default), paired-bar City Hall windows, X grille, glazed door or timber door. */
  kind?: 'casement' | 'pair' | 'grille' | 'door' | 'timber';
}

function archPts(o: Open, seg: number, grow = 0): [number, number][] {
  const r = o.w / 2 + grow, cy = o.y + o.h - o.w / 2;
  return Array.from({ length: seg + 1 }, (_, i) => { const a = (i / seg) * Math.PI; return [o.x + Math.cos(a) * r, cy + Math.sin(a) * r]; });
}
function tri2(b: G, s: Surface, pts: [number, number][], z: number) {
  b.begin(s);
  const ids = pts.map(([x, y]) => v(b, x, y, z, 0, 0, 1, x, y));
  for (let i = 1; i < ids.length - 1; i++) b.tri(ids[0], ids[i], ids[i + 1]);
}
function ring2(b: G, s: Surface, A: [number, number][], B: [number, number][], z: number) {
  b.begin(s);
  for (let i = 0; i < A.length - 1; i++)
    q4(b, v(b, A[i][0], A[i][1], z, 0, 0, 1, A[i][0], A[i][1]), v(b, B[i][0], B[i][1], z, 0, 0, 1, B[i][0], B[i][1]),
      v(b, B[i + 1][0], B[i + 1][1], z, 0, 0, 1, B[i + 1][0], B[i + 1][1]), v(b, A[i + 1][0], A[i + 1][1], z, 0, 0, 1, A[i + 1][0], A[i + 1][1]));
}
/** Vertical member standing proud of the glass. */
function mull(b: G, s: Surface, x: number, y0: number, y1: number, w: number, z: number, d = 0.06) {
  front(b, s, x - w / 2, x + w / 2, y0, y1, z + d);
  if (D > 1) { side(b, s, x - w / 2, y0, y1, z, z + d, -1); side(b, s, x + w / 2, y0, y1, z, z + d, 1); }
}
function transom(b: G, s: Surface, x0: number, x1: number, y: number, h: number, z: number, d = 0.05) {
  front(b, s, x0, x1, y - h / 2, y + h / 2, z + d);
  if (D > 1) { horiz(b, s, x0, x1, z, z + d, y + h / 2); horiz(b, s, x0, x1, z, z + d, y - h / 2, false); }
}

/** Modelled joinery inside an opening. */
function joinery(b: G, o: Open, spring: number, z: number, nx: number, ny: number) {
  const x0 = o.x - o.w / 2, x1 = o.x + o.w / 2, y0 = o.y, H = spring - y0, kind = o.kind ?? 'casement';
  const s = o.s === M.shop && kind === 'door' ? M.frameDark : M.frame, e = 0.07;
  front(b, s, x0, x0 + e, y0, spring, z + 0.04); front(b, s, x1 - e, x1, y0, spring, z + 0.04);
  front(b, s, x0 + e, x1 - e, y0, y0 + e, z + 0.04);
  if (!o.arch) front(b, s, x0 + e, x1 - e, spring - e, spring, z + 0.04);
  if (kind === 'pair') {
    for (const t of [-0.27, 0, 0.27]) for (const d of t ? [-0.06, 0.06] : [0]) mull(b, s, o.x + t * o.w + d, y0, spring, t ? 0.035 : 0.08, z);
    const n = Math.max(1, Math.round(H / 1.1));
    for (let i = 1; i < n; i++) for (const d of [-0.07, 0.07]) transom(b, s, x0, x1, y0 + (H * i) / n + d, 0.035, z);
  } else if (kind === 'grille') {
    const cols = 3, rows = 3, cw = o.w / cols, ch = H / rows;
    for (let i = 1; i < cols; i++) mull(b, s, x0 + i * cw, y0, spring, 0.09, z, 0.08);
    for (let j = 1; j < rows; j++) transom(b, s, x0, x1, y0 + j * ch, 0.07, z, 0.07);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const a = x0 + i * cw, c = y0 + j * ch;
      strip(b, s, [a, c], [a + cw, c + ch], 0.05, z + 0.05); strip(b, s, [a, c + ch], [a + cw, c], 0.05, z + 0.05);
    }
  } else if (kind === 'door') {
    const ty = Math.min(spring - 0.3, y0 + 2.7);
    transom(b, s, x0, x1, ty, 0.14, z, 0.08);
    mull(b, s, o.x, y0, ty, 0.14, z, 0.07);
    transom(b, s, x0, x1, y0 + 0.2, 0.4, z, 0.06);
    for (const d of [-1, 1]) {
      mull(b, s, o.x + d * 0.2, y0 + 0.9, y0 + 1.5, 0.04, z + 0.07, 0.05);
      if (o.w > 2.2) mull(b, s, o.x + d * 1.0, y0, ty, 0.1, z, 0.07);
    }
    mull(b, s, o.x, ty, spring, 0.06, z);
  } else {
    for (let i = 1; i < nx; i++) mull(b, s, x0 + (o.w * i) / nx, y0, spring, i * 2 === nx ? 0.09 : 0.04, z);
    for (let j = 1; j < ny; j++) transom(b, s, x0, x1, y0 + (H * j) / ny, 0.04, z);
  }
  if (o.arch) {
    transom(b, s, x0, x1, spring, 0.1, z, 0.07);
    const r = o.w / 2;
    for (let i = 1; i < 6; i++) { const a = (i / 6) * Math.PI; strip(b, s, [o.x + Math.cos(a) * r * 0.3, spring + Math.sin(a) * r * 0.3], [o.x + Math.cos(a) * r, spring + Math.sin(a) * r], 0.04, z + 0.04); }
    ring2(b, s, archPts(o, 8, -0.07), archPts(o, 8), z + 0.04);
  }
}

/** A small gallery room behind clear glass. */
function room(b: G, o: Open, z: number, id: number) {
  const grow = 0.9, x0 = o.x - o.w / 2 - grow, x1 = o.x + o.w / 2 + grow, y0 = o.kind === 'door' ? o.y : o.y - 0.5, y1 = o.y + o.h + 0.5;
  const dep = 4.5, zb = z - dep, r = hash(id + 3);
  const L = (_x: number, y: number, zz: number) => (0.55 + 0.5 * r) * (0.7 + 0.5 * ((y - y0) / (y1 - y0))) * (0.8 + 0.3 * Math.sin(((z - zz) / dep) * 3));
  b.shade({ glow: L, ao: (_x, _y, zz) => Math.max(0.25, 1 - (z - zz) / dep), tint: 1 }, () => {
    front(b, M.inWall, x0, x1, y0, y1, zb, 2);
    side(b, M.inWall, x0, y0, y1, zb, z, 1); side(b, M.inWall, x1, y0, y1, zb, z, -1);
    horiz(b, M.inFloor, x0, x1, zb, z, y0); horiz(b, M.inCeil, x0, x1, zb, z, y1, false);
    back(b, M.inWall, x0, x1, y0, y1, z - 0.02);
    const aw = Math.min(1.1, o.w * 0.45);
    blk(b, M.inWood, o.x - aw - 0.08, o.x + aw + 0.08, y0 + 1.1, y0 + 2.5, zb, zb + 0.06, '');
    b.shade({ tint: ([[0.8, 0.45, 0.35], [0.4, 0.55, 0.6], [0.85, 0.7, 0.4]] as const)[id % 3] }, () => front(b, M.inArt, o.x - aw, o.x + aw, y0 + 1.18, y0 + 2.42, zb + 0.08));
    if (id % 2) blk(b, M.inWood, o.x - 0.9, o.x + 0.9, y0, y0 + 0.45, zb + 1.6, zb + 2.1, 't');
    else { blk(b, M.inStone, o.x - 0.35, o.x + 0.35, y0, y0 + 1.0, zb + 1.8, zb + 2.5, 't'); b.ellipsoid(M.inWood, [o.x, y0 + 1.3, zb + 2.15], [0.22, 0.32, 0.22], 6, 4); }
  });
  horiz(b, M.lampIn, o.x - 0.5, o.x + 0.5, zb + 1.5, zb + 2.5, y1 - 0.03, false);
}

/** Fill one opening and dress it. */
function dress(b: G, o: Open, z: number, wall: Surface) {
  const near = b.lod === 0, d = near ? (o.depth ?? 0.32) : 0;
  const x0 = o.x - o.w / 2, x1 = o.x + o.w / 2, top = o.y + o.h, s = o.s ?? M.glass;
  const [nx, ny] = o.n ?? [2, Math.max(1, Math.round(o.h / 1.05))];
  const id = seed++, fam = families.has(s);
  const zf = near ? z - d : z + 0.04;
  const spring = o.arch ? top - o.w / 2 : top;
  const seg = near ? (D > 1 ? 10 : 6) : 5;
  const modelled = near && fam && !o.open && D > 0;
  const see = near && !!o.room;
  const gs = see ? M.clear : s;
  const rows = Math.max(1, o.arch ? ny - 1 : ny);
  if (!o.open) pane(b, gs, x0, x1, o.y, spring, zf, modelled ? 0 : nx, modelled ? 0 : rows, id);
  if (o.arch && b.lod < 2) {
    const A = archPts(o, seg);
    if (!o.open) {
      const fan = () => {
        b.begin(gs);
        const c = v(b, o.x, spring, zf, 0, 0, 1, o.w / 2, spring - o.y);
        const ids = A.map(([x, y]) => v(b, x, y, zf, 0, 0, 1, x - x0, y - o.y));
        for (let i = 0; i < seg; i++) b.tri(c, ids[i], ids[i + 1]);
      };
      if (fam && !see) paneShade(b, o.w, o.h, 0, 0, id, fan); else fan();
    }
    if (near) {
      for (let i = 0; i < seg; i++) {
        const a = A[i], c = A[i + 1], cx = (i < seg / 2 ? x1 : x0);
        tri2(b, wall, [[cx, top], c, a], z);
        b.shade({ ao: 0.6 }, () => oquad(b, P.bit, [c[0], c[1], z], [c[0], c[1], zf], [a[0], a[1], zf], [a[0], a[1], z], [o.x - a[0] - c[0] + o.x, 2 * spring - a[1] - c[1], 0]));
      }
    }
  } else if (o.arch && !o.open) front(b, gs, x0, x1, spring, top, zf);
  if (!near) {
    if (b.lod === 1 && o.trim !== 'none') {
      front(b, P.trim, x0 - 0.2, x1 + 0.2, o.y - 0.22, o.y, z + 0.1);
      if (o.trim === 'hood' || o.trim === 'pediment') front(b, P.trim, x0 - 0.3, x1 + 0.3, top + 0.1, top + 0.4, z + 0.1);
    }
    return;
  }
  b.shade({ ao: 0.65 }, () => {
    side(b, P.trim, x0, o.y, spring, zf, z, 1); side(b, P.trim, x1, o.y, spring, zf, z, -1);
    horiz(b, P.trim, x0, x1, zf, z, o.y);
    if (!o.arch) horiz(b, P.trim, x0, x1, zf, z, top, false);
  });
  if (see) room(b, o, zf, id);
  if (modelled) joinery(b, o, spring, zf, nx, rows);
  if (o.kind === 'timber' && D > 0) {
    mull(b, M.frameDark, o.x, o.y, spring, 0.08, zf);
    for (const sx of [-1, 1]) for (const [a, c] of [[0.3, 1.1], [1.4, spring - o.y - 0.3]]) {
      const cx = o.x + sx * o.w * 0.25;
      blk(b, M.door, cx - o.w * 0.15, cx + o.w * 0.15, o.y + a, o.y + c, zf, zf + 0.04);
    }
  }
  const t = o.trim ?? 'frame', e = 0.2, p = 0.1, T = P.bit;
  if (t === 'none') return;
  if (t !== 'sill') {
    blk(b, T, x0 - e, x0, o.y, spring, z, z + p, ''); blk(b, T, x1, x1 + e, o.y, spring, z, z + p, '');
    if (o.arch) {
      const A = archPts(o, seg), B = archPts(o, seg, e);
      ring2(b, T, A, B, z + p);
      for (let i = 0; i < seg; i++) {
        oquad(b, T, [B[i][0], B[i][1], z + p], [B[i][0], B[i][1], z], [B[i + 1][0], B[i + 1][1], z], [B[i + 1][0], B[i + 1][1], z + p], [B[i][0] + B[i + 1][0] - 2 * o.x, B[i][1] + B[i + 1][1] - 2 * spring, 0]);
      }
      blk(b, T, o.x - 0.16, o.x + 0.16, top - 0.05, top + 0.4, z, z + 0.18);
    } else blk(b, T, x0 - e, x1 + e, top, top + e, z, z + p, 'tb');
  }
  if (o.y > 0.6) {
    blk(b, T, x0 - e - 0.08, x1 + e + 0.08, o.y - 0.14, o.y, z, z + 0.2);
    if (D > 1 && t !== 'sill') blk(b, T, x0 - e, x1 + e, o.y - 0.3, o.y - 0.14, z, z + 0.08, 'b');
  }
  if (t === 'hood') {
    blk(b, T, x0 - 0.4, x1 + 0.4, top + 0.34, top + 0.48, z, z + 0.34); blk(b, T, x0 - 0.32, x1 + 0.32, top + 0.22, top + 0.34, z, z + 0.24, 'b');
    for (const sx of [x0 - 0.3, x1 + 0.12]) { blk(b, T, sx, sx + 0.18, top - 0.1, top + 0.22, z, z + 0.24, 'b'); blk(b, T, sx + 0.02, sx + 0.16, top - 0.5, top - 0.1, z, z + 0.15, 'b'); }
  }
  if (t === 'pediment') {
    const y = top + 0.3, a = o.w / 2 + 0.42;
    blk(b, T, o.x - a, o.x + a, y, y + 0.16, z, z + 0.32);
    const L: Vec3 = [o.x - a, y + 0.16, z + 0.2], Rr: Vec3 = [o.x + a, y + 0.16, z + 0.2], C: Vec3 = [o.x, y + 0.16 + a * 0.42, z + 0.2];
    b.shade({ ao: 0.7 }, () => b.poly(T, [L, Rr, C]));
    for (const E of [L, Rr]) b.beam(T, [E[0], E[1] + 0.05, z + 0.17], [o.x, C[1] + 0.05, z + 0.17], 0.34, 0.14, true);
    for (const sx of [x0 - 0.32, x1 + 0.14]) blk(b, T, sx, sx + 0.18, top - 0.3, y, z, z + 0.22, 'b');
  }
}

/**
 * Wall from xa to xb with openings arranged in rows. On LOD0 the openings are cut and recessed;
 * further away they are laid on a plain wall.
 */
export function facade(b: G, xa: number, xb: number, y0: number, y1: number, opens: Open[], o: { z?: number; s?: Surface; rows?: number; far?: Surface } = {}) {
  const z = o.z ?? 0, s = o.s ?? P.wall;
  if (b.lod === 2) { if (o.far) farFace(b, o.far, xa, xb, y0, y1, z); else front(b, s, xa, xb, y0, y1, z); return; }
  if (b.lod === 1) { front(b, s, xa, xb, y0, y1, z, o.rows ?? 2); for (const w of opens) dress(b, w, z, s); return; }
  // Group into bands that do not overlap vertically.
  const sorted = opens.slice().sort((a, c) => a.y - c.y);
  const bands: { y0: number; y1: number; list: Open[] }[] = [];
  for (const w of sorted) {
    const last = bands[bands.length - 1];
    if (last && w.y < last.y1 - 1e-3) { last.list.push(w); last.y1 = Math.max(last.y1, w.y + w.h); }
    else bands.push({ y0: w.y, y1: w.y + w.h, list: [w] });
  }
  const rowsFor = (h: number) => Math.max(1, Math.min(4, Math.round((h / 3) * (o.rows ?? 1))));
  const deep = o.rows ? 3 : 1;
  let y = y0;
  for (const band of bands) {
    front(b, s, xa, xb, y, band.y0, z, rowsFor(band.y0 - y));
    let x = xa;
    for (const w of band.list.sort((a, c) => a.x - c.x)) {
      const l = w.x - w.w / 2, r = w.x + w.w / 2;
      front(b, s, x, l, band.y0, band.y1, z, Math.max(deep, rowsFor(band.y1 - band.y0)));
      front(b, s, l, r, band.y0, w.y, z); front(b, s, l, r, w.y + w.h, band.y1, z);
      dress(b, w, z, s);
      x = r;
    }
    front(b, s, x, xb, band.y0, band.y1, z, rowsFor(band.y1 - band.y0));
    y = band.y1;
  }
  front(b, s, xa, xb, y, y1, z, rowsFor(y1 - y));
}
/** Plain wall filled with a whole number of pattern cells. */
export function farFace(b: G, s: Surface, xa: number, xb: number, y0: number, y1: number, z = 0) {
  const [cw, ch] = s.cell, nu = Math.max(1, Math.round((xb - xa) / cw)), nv = Math.max(1, Math.round((y1 - y0) / ch));
  b.quad(s, [xa, y0, z], [xb, y0, z], [xb, y1, z], [xa, y1, z], [xa, 0, xa + nu * cw, nv * ch]);
}
export function oculus(b: G, x: number, y: number, r: number, z = 0) {
  if (b.lod === 2) return;
  const n = b.lod ? 8 : 16, id = seed++;
  const C = (rr: number) => Array.from({ length: n + 1 }, (_, i): [number, number] => [x + Math.cos((i / n) * Math.PI * 2) * rr, y + Math.sin((i / n) * Math.PI * 2) * rr]);
  const A = C(r);
  paneShade(b, r * 2, r * 2, b.lod ? 2 : 0, b.lod ? 2 : 0, id, () => {
    b.begin(M.glass);
    const ids = A.slice(0, n).map(([px, py]) => v(b, px, py, z + 0.04, 0, 0, 1, px - x + r, py - y + r));
    for (let i = 1; i < n - 1; i++) b.tri(ids[0], ids[i], ids[i + 1]);
  });
  if (b.lod) return;
  const B = C(r + 0.25), zo = z + 0.25;
  ring2(b, P.bit, A, B, zo);
  for (let i = 0; i < n; i++) {
    const dx = A[i][0] + A[i + 1][0] - 2 * x, dy = A[i][1] + A[i + 1][1] - 2 * y;
    oquad(b, P.bit, [B[i][0], B[i][1], z], [B[i + 1][0], B[i + 1][1], z], [B[i + 1][0], B[i + 1][1], zo], [B[i][0], B[i][1], zo], [dx, dy, 0]);
    b.shade({ ao: 0.6 }, () => oquad(b, P.bit, [A[i][0], A[i][1], z], [A[i + 1][0], A[i + 1][1], z], [A[i + 1][0], A[i + 1][1], zo], [A[i][0], A[i][1], zo], [-dx, -dy, 0]));
  }
  front(b, M.frame, x - 0.03, x + 0.03, y - r, y + r, z + 0.07); front(b, M.frame, x - r, x + r, y - 0.03, y + 0.03, z + 0.07);
  blk(b, P.bit, x - 0.14, x + 0.14, y + r - 0.05, y + r + 0.42, z, z + 0.32);
}

// ---------- columns and orders ----------
export type Order = 'corinthian' | 'ionic' | 'plain';

/** Fluted shaft with entasis. Angles follow lathe(): a grows from +x toward -z. */
function fluted(b: G, s: Surface, x: number, z: number, y0: number, h: number, r: number, flutes: number, a0: number, a1: number) {
  b.begin(s);
  const lv: [number, number][] = D > 1 ? [[0, 1], [0.35, 0.985], [0.7, 0.93], [1, 0.86]] : [[0, 1], [1, 0.86]];
  const step = (a1 - a0) / flutes, dep = r * 0.075;
  // Fillet, then a concave groove in two facets.
  const prof: [number, number, number][] = [[0, 0, 0], [0.2, 0, -0.7], [0.6, 1, 0], [1, 0, 0.7]];
  for (let i = 0; i < flutes; i++) for (let k = 0; k < 3; k++) {
    let prev = -1;
    for (const [t, sc] of lv) {
      const id = prev;
      let first = -1;
      for (let j = 0; j < 2; j++) {
        const [f, g, tilt] = prof[k + j], a = a0 + (i + f) * step, rr = r * sc - g * dep;
        const na = a + (k ? tilt : 0);
        const w = v(b, x + Math.cos(a) * rr, y0 + t * h, z - Math.sin(a) * rr, Math.cos(na), 0.01, -Math.sin(na), (i + f + 0.4) * 0.2, y0 + t * h);
        if (!j) first = w;
      }
      if (id >= 0) q4(b, id, id + 1, first + 1, first);
      prev = first;
    }
  }
}

/** Free-standing column. With `half` only the front half projects from a wall at z. */
export function column(b: G, x: number, y0: number, z: number, h: number, r: number, order: Order, o: { half?: boolean; glow?: number } = {}) {
  const capH = order === 'corinthian' ? r * 2.4 : r * 0.9, baseH = r * 0.75;
  const s0 = y0 + baseH, s1 = y0 + h - capH, sH = s1 - s0;
  const g = o.glow ?? 1.3;
  const k = (y: number) => g * (0.35 + 1.0 * Math.exp(-Math.max(0, y - y0) / (h * 0.4)));
  if (b.lod === 2) { if (!o.half) b.shade({ glow: g * 0.8 }, () => b.cylinder(P.col, x, y0, z, r * 1.05, h, 4, { top: false, flat: true })); else front(b, P.col, x - r, x + r, y0, y0 + h, z + r * 0.5); return; }
  const arc = o.half ? { from: Math.PI * 0.92, to: Math.PI * 2.08 } : {};
  const zc = o.half ? z + r * 0.35 : z, back0 = o.half ? z : z - r * 1.25, fl = o.half ? 't' : 'tk';
  if (b.lod === 1) {
    b.shade({ glow: (_x, y) => k(y) }, () => {
      b.lathe(P.fin, [[r, s0 - baseH], [r * 0.97, s0 + sH * 0.5], [r * 0.86, s1]], x, 0, zc, o.half ? 4 : 8, arc);
      b.lathe(P.col, [[r * 0.86, s1], [r * 1.3, y0 + h]], x, 0, zc, o.half ? 4 : 8, arc);
    });
    return;
  }
  const sg = o.half ? 8 : D > 1 ? 16 : 10;
  b.shade({ glow: (_x, y) => k(y) }, () => {
    if (o.half) fluted(b, P.shaft, x, zc, s0, sH, r, 12, Math.PI * 0.92, Math.PI * 2.08);
    else fluted(b, P.shaft, x, zc, s0, sH, r, 20, 0, Math.PI * 2);
    blk(b, P.trim, x - r * 1.28, x + r * 1.28, y0, y0 + baseH * 0.35, back0, zc + r * 1.28, fl);
    b.lathe(P.col, [[r * 1.22, y0 + baseH * 0.35], [r * 1.28, y0 + baseH * 0.48], [r * 1.2, y0 + baseH * 0.62], [r * 1.08, y0 + baseH * 0.7], [r * 1.14, y0 + baseH * 0.82], [r * 1.06, s0 - 0.04], [r, s0]], x, 0, zc, sg, arc);
    const ab = y0 + h;
    if (order === 'corinthian') {
      b.shade({ ao: 0.7 }, () => b.lathe(P.col, [[r * 0.86, s1], [r * 0.96, s1 + capH * 0.03], [r * 0.88, s1 + capH * 0.08], [r * 0.95, s1 + capH * 0.4], [r * 1.08, s1 + capH * 0.7], [r * 1.3, ab - capH * 0.16]], x, 0, zc, sg, arc));
      // Two tiers of curling acanthus leaves and four corner volutes, kept abstract.
      const leaves = o.half ? 5 : 8, span = o.half ? Math.PI : Math.PI * 2, a0 = o.half ? 0.15 : 0, sw = o.half ? span - 0.3 : span;
      for (let t = 0; t < 2; t++) for (let i = 0; i < leaves; i++) {
        const a = a0 + ((i + t * 0.5 + (o.half ? 0.25 : 0)) / leaves) * sw, c = Math.cos(a), s = Math.sin(a);
        const yy = s1 + capH * (0.06 + t * 0.26), rr = r * (0.9 + t * 0.08), w = r * 0.36, tx = -s * w, tz = c * w;
        const pt = (rad: number, dy: number, sd: number): Vec3 => [x + c * rad + tx * sd, yy + dy * capH, zc + s * rad + tz * sd];
        const m0 = pt(rr * 1.05, 0, 0), m1 = pt(rr * 1.2, 0.22, 0), m2 = pt(rr * 1.38, 0.34, 0), m3 = pt(rr * 1.42, 0.28, 0);
        for (const sd of [-1, 1]) {
          oquad(b, P.bit, pt(rr, 0, sd * 0.8), m0, m1, pt(rr * 1.05, 0.22, sd), [c, 0, s]);
          otri(b, P.bit, pt(rr * 1.05, 0.22, sd), m1, m2, [c, 0.2, s]);
          if (D > 1) otri(b, P.bit, pt(rr * 1.15, 0.3, sd * 0.6), m2, m3, [c, -0.5, s]);
        }
      }
      for (const [sx, sz] of o.half ? [[-1, 1], [1, 1]] : [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        b.ellipsoid(P.bit, [x + sx * r * 1.0, ab - capH * 0.3, zc + sz * r * 1.0], [r * 0.3, r * 0.3, r * 0.3], 6, 4);
        if (D > 1) b.strut(P.bit, [x + sx * r * 0.6, s1 + capH * 0.5, zc + sz * r * 0.6], [x + sx * r * 0.95, ab - capH * 0.35, zc + sz * r * 0.95], r * 0.14, 4);
      }
      blk(b, P.trim, x - r * 1.36, x + r * 1.36, ab - capH * 0.17, ab, o.half ? z : zc - r * 1.36, zc + r * 1.36, o.half ? 'tb' : 'tbk');
    } else if (order === 'ionic') {
      b.lathe(P.col, [[r * 0.86, s1], [r * 1.15, ab - capH * 0.3]], x, 0, zc, sg, arc);
      const zf = zc + r * 0.75;
      for (const sx of [-1, 1]) {
        b.save().translate(x + sx * r * 1.05, s1 + capH * 0.4, zf - r * 0.9).rotateX(Math.PI / 2);
        b.cylinder(P.col, 0, 0, 0, capH * 0.45, r * 1.15, 10);
        b.cylinder(P.bit, 0, r * 1.15, 0, capH * 0.22, 0.05, 8); b.restore();
      }
      blk(b, P.trim, x - r * 1.35, x + r * 1.35, ab - capH * 0.35, ab, o.half ? z : zc - r * 1.1, zc + r * 1.15, o.half ? 'tb' : 'tbk');
    } else {
      blk(b, P.trim, x - r * 1.25, x + r * 1.25, s1 + capH * 0.4, ab, back0, zc + r * 1.25, o.half ? 'tb' : 'tbk');
      b.lathe(P.col, [[r * 0.86, s1], [r * 1.2, s1 + capH * 0.4]], x, 0, zc, sg, arc);
    }
  });
}

/** Moulding profile [offset, y] bottom → top around a closed ring. */
export function mould(b: G, s: Surface, ring: Ring, prof: readonly Vec2[], cap: boolean | Surface = false, base: boolean | Surface = false) {
  if (b.lod === 2 && prof.length > 3) {
    const m = Math.max(...prof.map((p) => p[0]));
    prof = [[m, prof[0][1]], [m, prof[prof.length - 1][1]]];
    if (!base) base = s;
  } else if (b.lod === 1 && prof.length > 5) {
    const m = Math.max(...prof.map((p) => p[0])), y0 = prof[0][1], y1 = prof[prof.length - 1][1];
    prof = [[0.1, y0], [0.15, y0 + (y1 - y0) * 0.55], [m, y0 + (y1 - y0) * 0.8], [m, y1]];
  }
  b.loft(s, prof.map(([d, y]) => lift(offsetRing(ring, d), y)), { smooth: 0, smoothAlong: false, capEnd: cap, capStart: base });
}
/** Classical entablature between y0 and y1 with projection p. */
export function entablature(b: G, ring: Ring, y0: number, y1: number, p: number, o: { cap?: boolean | Surface; base?: boolean | Surface; blocks?: number; skip?: (e: Edge) => boolean } = {}) {
  const h = y1 - y0, Y = (t: number) => y0 + h * t;
  b.shade({ ao: (_x, y) => 1 - 0.3 * Math.exp(-Math.abs(y - Y(0.62)) / (h * 0.15)) }, () => mould(b, P.trim, ring,
    [[0.08, y0], [0.08, Y(0.14)], [0.13, Y(0.14)], [0.13, Y(0.26)], [0.24, Y(0.3)], [0.16, Y(0.34)], [0.16, Y(0.58)], [0.32, Y(0.64)], [p * 0.9, Y(0.78)], [p * 0.9, Y(0.9)], [p, Y(0.97)], [p, y1]], o.cap ?? false, o.base ?? false));
  if (b.lod === 1 && o.blocks) for (const e of ringEdges(ring)) if (!o.skip?.(e) && e.len > 2) b.at(e.mid[0], 0, e.mid[1], e.rotY, () => front(b, P.reed, -e.len / 2, e.len / 2, Y(0.55), Y(0.7), 0.2 + (p - 0.2) * 0.62));
  if (b.lod || !o.blocks) return;
  for (const e of ringEdges(ring)) {
    if (o.skip?.(e) || e.len < 2) continue;
    b.at(e.mid[0], 0, e.mid[1], e.rotY, () => {
      const n = Math.floor(e.len / o.blocks!);
      for (let i = 0; i <= n; i++) {
        const x = -e.len / 2 + (i / n) * e.len;
        blk(b, P.bit, x - 0.15, x + 0.15, Y(0.68), Y(0.8), 0.2, p * 0.84, 'b');
        blk(b, P.bit, x - 0.12, x + 0.12, Y(0.6), Y(0.68), 0.2, p * 0.6, 'b');
      }
      front(b, P.reed, -e.len / 2, e.len / 2, Y(0.5), Y(0.58), 0.19);
    });
  }
}
/** Straight cornice run along a wall in the facade frame. */
export function ledge(b: G, s: Surface, xa: number, xb: number, y: number, h: number, p: number, z = 0) {
  if (b.lod === 2) return;
  if (b.lod === 1) { blk(b, s, xa, xb, y, y + h, z, z + p * 0.7); return; }
  blk(b, s, xa, xb, y, y + h * 0.3, z, z + p * 0.35, 'b');
  blk(b, s, xa, xb, y + h * 0.3, y + h * 0.6, z, z + p * 0.65, 'b');
  blk(b, s, xa, xb, y + h * 0.6, y + h, z, z + p);
}

/** Diagonal strip on the wall plane. */
export function strip(b: G, s: Surface, a: Vec2, c: Vec2, w: number, z: number) {
  const dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy), nx = (-dy / l) * w / 2, ny = (dx / l) * w / 2;
  b.quad(s, [a[0] - nx, a[1] - ny, z], [c[0] - nx, c[1] - ny, z], [c[0] + nx, c[1] + ny, z], [a[0] + nx, a[1] + ny, z]);
}
/** X-braced parapet panel. */
export function xpanel(b: G, x: number, y: number, w: number, h: number, z = 0) {
  const x0 = x - w / 2, x1 = x + w / 2;
  if (b.lod === 2) return;
  if (b.lod === 1 || D < 2) { card(b, P.cross, x0, x1, y, y + h, z + 0.05, 1.1 / w, 0.9 / h); return; }
  b.shade({ ao: 0.5, tint: 0.55 }, () => front(b, P.bit, x0, x1, y, y + h, z + 0.03));
  for (const [a, c] of [[[x0, y], [x1, y + h]], [[x0, y + h], [x1, y]]] as [Vec2, Vec2][]) bar(b, P.bit, a, c, 0.16, z, z + 0.14);
  blk(b, P.bit, x0 - 0.08, x1 + 0.08, y + h, y + h + 0.08, z, z + 0.16); blk(b, P.bit, x0 - 0.08, x1 + 0.08, y - 0.08, y, z, z + 0.16);
  blk(b, P.bit, x0 - 0.08, x0, y, y + h, z, z + 0.16, ''); blk(b, P.bit, x1, x1 + 0.08, y, y + h, z, z + 0.16, '');
}
/** Diagonal member with depth. */
function bar(b: G, s: Surface, a: Vec2, c: Vec2, w: number, z0: number, z1: number) {
  strip(b, s, a, c, w, z1);
  const dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy), nx = (-dy / l) * w / 2, ny = (dx / l) * w / 2;
  for (const k of [-1, 1]) {
    const A: Vec3 = [a[0] + nx * k, a[1] + ny * k, z0], C: Vec3 = [c[0] + nx * k, c[1] + ny * k, z0];
    oquad(b, s, A, C, [C[0], C[1], z1], [A[0], A[1], z1], [nx * k, ny * k, 0]);
  }
}
/** Pierced lattice balustrade. */
export function lattice(b: G, xa: number, xb: number, y: number, z: number, h = 1.05, posts = 3.4) {
  if (b.lod === 2) return;
  if (b.lod === 1) { card(b, P.lattice, xa, xb, y, y + h, z + 0.15); return; }
  blk(b, P.trim, xa, xb, y, y + 0.2, z - 0.18, z + 0.18, 'tk');
  blk(b, P.trim, xa - 0.03, xb + 0.03, y + h - 0.16, y + h, z - 0.22, z + 0.22, 'tbk');
  card(b, P.lattice, xa, xb, y + 0.2, y + h - 0.16, z + 0.08);
  back(b, P.trim, xa, xb, y + 0.2, y + h - 0.16, z - 0.08);
  const n = Math.max(1, Math.round((xb - xa) / posts));
  for (let i = 0; i <= n; i++) { const x = xa + 0.2 + ((xb - xa - 0.4) * i) / n; blk(b, P.trim, x - 0.2, x + 0.2, y + 0.2, y + h - 0.16, z - 0.17, z + 0.17, 'k'); }
}
/** Hanging cloth banner on rods. */
export function banner(b: G, x: number, y: number, w: number, h: number, z: number) {
  if (b.lod === 2) return;
  if (b.lod === 1) { front(b, M.banner, x - w / 2, x + w / 2, y, y + h, z); return; }
  b.grid(M.banner, 6, 1, (u, t) => [x + (u - 0.5) * w, y + t * h, z + Math.sin(u * 9) * 0.04], { size: [w, h] });
  for (const yy of [y, y + h]) blk(b, M.dark, x - w / 2 - 0.1, x + w / 2 + 0.1, yy - 0.03, yy + 0.03, z - 0.03, z + 0.06, 'tb');
}
/** Metal railing along x. */
export function rail(b: G, s: Surface, xa: number, xb: number, y: number, z: number, h = 1) {
  if (b.lod === 2) return;
  if (b.lod === 1) { front(b, s, xa, xb, y + h - 0.12, y + h, z); front(b, s, xa, xb, y + 0.3, y + 0.55, z); return; }
  blk(b, s, xa, xb, y + h - 0.07, y + h, z - 0.04, z + 0.04, 'tbk');
  front(b, s, xa, xb, y + 0.1, y + 0.15, z);
  const n = Math.max(2, Math.round((xb - xa) / 0.2));
  for (let i = 0; i <= n; i++) {
    const x = xa + ((xb - xa) * i) / n, w = i === 0 || i === n ? 0.06 : 0.025;
    front(b, s, x - w, x + w, y, y + h, z); side(b, s, x + w, y, y + h, z - 0.04, z, 1); side(b, s, x - w, y, y + h, z - 0.04, z, -1);
  }
}

function nrm(A: Vec3, B: Vec3, C: Vec3): Vec3 {
  const e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], f = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
  return [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
}
export function otri(b: G, s: Surface, A: Vec3, B: Vec3, C: Vec3, hint: Vec3) {
  const n = nrm(A, B, C);
  b.poly(s, n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] >= 0 ? [A, B, C] : [B, A, C]);
}
export function oquad(b: G, s: Surface, A: Vec3, B: Vec3, C: Vec3, D: Vec3, hint: Vec3, uv?: readonly [number, number, number, number]) {
  const n = nrm(A, B, D), n2 = nrm(A, B, C), m = [n[0] + n2[0], n[1] + n2[1], n[2] + n2[2]];
  if (m[0] * hint[0] + m[1] * hint[1] + m[2] * hint[2] >= 0) b.quad(s, A, B, C, D, uv); else b.quad(s, B, A, D, C, uv);
}
/** Sloped roof face; u runs along the eave A→B. */
export function slope(b: G, s: Surface, A: Vec3, B: Vec3, C: Vec3, D?: Vec3) {
  const ex = B[0] - A[0], ez = B[2] - A[2], l = Math.hypot(ex, ez), ux = ex / l, uz = ez / l;
  let n = nrm(A, B, C); const flip = n[1] < 0; const nl = Math.hypot(...n) || 1;
  const sg = flip ? -1 : 1; n = [(n[0] / nl) * sg, (n[1] / nl) * sg, (n[2] / nl) * sg];
  b.begin(s);
  const ids = (D ? [A, B, C, D] : [A, B, C]).map((p) => {
    const dx = p[0] - A[0], dz = p[2] - A[2], dy = p[1] - A[1];
    const across = Math.abs(dx * -uz + dz * ux);
    return v(b, p[0], p[1], p[2], n[0], n[1], n[2], dx * ux + dz * uz, Math.hypot(across, dy));
  });
  if (flip) { b.tri(ids[0], ids[2], ids[1]); if (D) b.tri(ids[0], ids[3], ids[2]); }
  else { b.tri(ids[0], ids[1], ids[2]); if (D) b.tri(ids[0], ids[2], ids[3]); }
}
/** Hipped roof over a rectangle. */
export function hip(b: G, s: Surface, x0: number, x1: number, z0: number, z1: number, y: number, h: number, inset = Math.min(x1 - x0, z1 - z0) / 2) {
  const i = Math.min(inset, (x1 - x0) / 2, (z1 - z0) / 2), t = y + h;
  const a: Vec3 = [x0, y, z1], c: Vec3 = [x1, y, z1], d: Vec3 = [x1, y, z0], e: Vec3 = [x0, y, z0];
  const A: Vec3 = [x0 + i, t, z1 - i], C: Vec3 = [x1 - i, t, z1 - i], D: Vec3 = [x1 - i, t, z0 + i], E: Vec3 = [x0 + i, t, z0 + i];
  slope(b, s, a, c, C, A); slope(b, s, c, d, D, C); slope(b, s, d, e, E, D); slope(b, s, e, a, A, E);
  if (z1 - z0 - 2 * i > 0.05 && x1 - x0 - 2 * i > 0.05) b.cap(s, [[A[0], A[2]], [C[0], C[2]], [D[0], D[2]], [E[0], E[2]]], t);
  if (s === M.roof && b.lod < 2) {
    const up3 = (p: Vec3): Vec3 => [p[0], p[1] + 0.06, p[2]];
    for (const [p, q] of [[a, A], [c, C], [d, D], [e, E], [A, C], [C, D], [D, E], [E, A]]) if (Math.hypot(p[0] - q[0], p[2] - q[2]) > 0.2) b.beam(M.ridge, up3(p), up3(q), 0.3, 0.2);
  }
}
