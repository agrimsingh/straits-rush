// Pure site data. Local frame = world shifted by (-1300, 4, 690).
import { rng, type Ring, type Vec2, type Vec3 } from '../_kit/meta';

export type P2 = [number, number];
export const FRAME = { origin: [-1300, 4, 690] as Vec3, rotationY: 0 };

export const FLOOR = 2.9;
/** 50th-storey deck, 26th-storey deck and the 3rd-storey podium deck. */
export const TOP = 146;
export const MID = 76.4;
export const BASE = 9.7;
/** Top of the podium cladding; an open storey sits between it and the deck. */
export const CLAD = 7.5;
export const DECK_DEPTH = 3.9;
export const CROWN = 14;
export const GALLERY_TOP = 163;
export const floorY = (storey: number) => TOP - (50 - storey) * FLOOR;

export interface Tower {
  id: string; i: number; osm: string;
  x: number; z: number; rot: number; L: number; W: number;
  /** Crown extent across the tower (local z); most crowns continue one facade. */
  c0: number; c1: number;
}

// Local +x runs along the chain from 1A to 1G; local +z faces the inner, western side.
const RAW: [string, string, number, number, number, number, number, number][] = [
  ['1a', 'w97585681', -40.81, -118.36, -31.25, 39.1, 24.4, 1],
  ['1b', 'w97585687', 9.37, -114.09, 41.25, 39.7, 24.4, -1],
  ['1c', 'w97585679', 38.7, -75.12, 63.5, 41.8, 23.9, 0],
  ['1d', 'w97585684', 19.65, -17.56, 154, 40.3, 21.8, -1],
  ['1e', 'w97585685', -17.79, 16.57, 117.75, 39.9, 21.9, 1],
  ['1f', 'w97585682', -12.25, 86.72, 73.75, 39.8, 21.8, 1],
  ['1g', 'w97585683', -1.31, 132.15, 80, 36.6, 22.3, 1],
];
export const TOWERS: Tower[] = RAW.map(([id, osm, x, z, deg, L, W, c], i) => ({ id, i, osm, x, z, rot: (-deg * Math.PI) / 180, L, W, c0: c < 0 ? -W / 2 : c > 0 ? W / 2 - 11 : -4.3, c1: c > 0 ? W / 2 : c < 0 ? -W / 2 + 11 : 6.7 }));

export const REPLACES = [
  'w325836609', 'w372153152', 'r4714989', 'r4714990', ...TOWERS.map((t) => t.osm),
  'w325836605', 'w325836606', 'w325836607', 'w325836608', 'w325836610', 'w325829315', 'w325829316', 'w325829318',
];

/** Tower-local plan point to landmark-local. */
export function tp(t: Tower, u: number, v: number): P2 {
  const c = Math.cos(t.rot), s = Math.sin(t.rot);
  return [t.x + u * c + v * s, t.z - u * s + v * c];
}
export const t3 = (t: Tower, u: number, y: number, v: number): Vec3 => { const p = tp(t, u, v); return [p[0], y, p[1]]; };
export function tl(t: Tower, x: number, z: number): P2 {
  const c = Math.cos(t.rot), s = Math.sin(t.rot), dx = x - t.x, dz = z - t.z;
  return [dx * c - dz * s, dx * s + dz * c];
}
export const tRect = (t: Tower, u0: number, u1: number, v0: number, v1: number): P2[] => [tp(t, u0, v0), tp(t, u0, v1), tp(t, u1, v1), tp(t, u1, v0)];

export interface Bridge {
  id: string; ring: P2[];
  /** Open edges that carry fascia and railing. */
  edges: P2[][];
  /** The same edges following the gentle curve of the trusses. */
  curves: P2[][];
  a: P2; b: P2; span: number;
  /** Sideways offset from the straight edge at t (0..1 from a to b). */
  bend?: (t: number) => P2;
}
const BEND_STEPS = 12, BEND_MAX = 2.2;
/** Offset of a curve that leaves each tower along its axis, held to a gentle bow. */
function bendOf(A: Tower, B: Tower, a: P2, b: P2): (t: number) => P2 {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l;
  const ta = (Math.cos(A.rot) * nx - Math.sin(A.rot) * nz) * l, tb = (Math.cos(B.rot) * nx - Math.sin(B.rot) * nz) * l;
  const raw = (t: number) => { const s = Math.max(0, Math.min(1, t)); return ta * s * (1 - s) ** 2 - tb * s * s * (1 - s); };
  let peak = 0;
  for (let i = 1; i < 16; i++) peak = Math.max(peak, Math.abs(raw(i / 16)));
  const k = peak > 0 ? Math.min(0.6, Math.min(BEND_MAX, l * 0.07) / peak) : 0;
  return (t) => { const o = raw(t) * k; return [nx * o, nz * o]; };
}

function link(i: number, j: number): Bridge {
  const A = TOWERS[i], B = TOWERS[j];
  const a0 = tp(A, A.L / 2, -A.W / 2), a1 = tp(A, A.L / 2, A.W / 2), b0 = tp(B, -B.L / 2, -B.W / 2), b1 = tp(B, -B.L / 2, B.W / 2);
  // Tuck the ends into both towers so no gap shows.
  const a = tp(A, A.L / 2, 0), b = tp(B, -B.L / 2, 0), bend = bendOf(A, B, a, b);
  const bow = (p: P2, q: P2): P2[] => Array.from({ length: BEND_STEPS + 1 }, (_, k) => { const t = k / BEND_STEPS, o = bend(t); return [p[0] + (q[0] - p[0]) * t + o[0], p[1] + (q[1] - p[1]) * t + o[1]]; });
  const inner = bow(a1, b1), outer = bow(a0, b0).reverse();
  const ring = [tp(A, A.L / 2 - 1, -A.W / 2), tp(A, A.L / 2 - 1, A.W / 2), ...inner, tp(B, -B.L / 2 + 1, B.W / 2), tp(B, -B.L / 2 + 1, -B.W / 2), ...outer];
  return { id: `${A.id}-${B.id}`, ring, edges: [[a1, b1], [b0, a0]], curves: [inner, outer], a, b, span: Math.hypot(b[0] - a[0], b[1] - a[1]), bend };
}
function cantilever(t: Tower, s: number, d: number): Bridge {
  const u = (s * t.L) / 2, e = u + s * d, w = t.W / 2;
  const edge = [tp(t, u, -w), tp(t, e, -w), tp(t, e, w), tp(t, u, w)];
  if (s > 0) edge.reverse();
  return { id: `${t.id}-end`, ring: tRect(t, Math.min(u - s, e), Math.max(u - s, e), -w, w), edges: [edge], curves: [edge], a: tp(t, u, 0), b: tp(t, e, 0), span: d };
}
export const BRIDGES: Bridge[] = [cantilever(TOWERS[0], -1, 3), ...[0, 1, 2, 3, 4, 5].map((i) => link(i, i + 1)), cantilever(TOWERS[6], 1, 5.6)];

// ---------- ground ----------
export const SITE: P2[] = [[-18.1, 163], [18.4, 155], [6, 104.7], [-10.1, 38.7], [1.6, 35.8], [25.6, 6.6], [36.5, 14.7], [58.9, -8.7], [93.1, -21.9], [44.4, -107.5], [7.1, -166.3], [-11.5, -164.4], [-71.9, -136], [-74.8, -132.5], [-75.3, -127.7], [-68.1, -92.5], [-60.4, -41.9], [-41.5, 48.5]];
export const PARK: P2[] = [[15.3, -186], [2, -175.9], [45.8, -110], [94.4, -21.7], [68.2, -4.4], [98.5, 16.7], [119.3, -5.3], [106.4, -15.8], [106.9, -36.4], [116.5, -48.5], [86.2, -86], [80.5, -83.5]];
export const PARK_PATH: P2[] = [[10.4, -180.4], [28.6, -153.3], [81.3, -58.2], [93.2, -31], [99.3, -17.8], [107.2, -7.9], [116.9, -0.3]];
export const SIDE_PATHS: P2[][] = [
  [[37.6, 9.8], [62.1, -14], [93.2, -31]],
  [[37.6, 9.8], [24.7, 4.2], [-0.8, 33], [-13.8, 38.1]],
  [[28.6, -153.3], [23.1, -149.8], [12.1, -166.8], [4, -179.5]],
  [[81.3, -58.2], [101.9, -65.7]],
];

/** Outer edge of the car park podium, counter-clockwise from above. */
export const PODIUM: P2[] = (() => {
  const [A, B, C, D, E] = TOWERS;
  const r: P2[] = [
    [-66, -114], [-53.6, -45.4], [-42.1, 20.7], tp(E, E.L / 2 + 1, E.W / 2 + 1), tp(E, E.L / 2 + 1, -E.W / 2 - 1),
    tp(D, D.L / 2, -D.W / 2 - 1), tp(D, -D.L / 2, -D.W / 2 - 1), tp(C, C.L / 2, -C.W / 2 - 1), tp(C, -C.L / 2, -C.W / 2 - 1),
    tp(B, B.L / 2, -B.W / 2 - 1), tp(B, -B.L / 2, -B.W / 2 - 1), [-4, -150], [-16, -148.4], tp(A, A.L / 2, -A.W / 2 - 1), tp(A, -A.L / 2 - 1, -A.W / 2 - 1),
  ];
  return r;
})();

/** Southern podium under 1F and 1G. */
export const SOUTH: P2[] = (() => {
  const F = TOWERS[5], G = TOWERS[6];
  return [tp(F, -F.L / 2 - 0.6, -F.W / 2 - 0.6), tp(F, -F.L / 2 - 0.6, F.W / 2 + 0.6), tp(F, F.L / 2, F.W / 2 + 0.6), tp(G, G.L / 2 + 3, G.W / 2 + 0.6), tp(G, G.L / 2 + 3, -G.W / 2 - 0.6), tp(G, -G.L / 2, -G.W / 2 - 0.6), tp(F, F.L / 2, -F.W / 2 - 0.6)];
})();

export const FOOD = { x: 69.75, z: -30.2, rot: (27.6 * Math.PI) / 180, L: 24.5, W: 16.2, H: 5.2 };
export const foodAt = (u: number, v: number): P2 => { const c = Math.cos(FOOD.rot), s = Math.sin(FOOD.rot); return [FOOD.x + u * c + v * s, FOOD.z - u * s + v * c]; };

export const DROPOFF: P2 = [-28.5, 48];

// Terrain rise above local zero, sampled every 20 m from (-80, -200).
const RISE = [[0.38, 0.71, 0.9, 1.32, 2.05, 2.33, 2.76, 2.76, 3.77, 4.3, 4.25], [0.34, 0.61, 1.09, 1.53, 1.85, 2.1, 2.62, 2.73, 2.67, 3.23, 2.93], [0.32, 0.68, 1.03, 1.29, 1.44, 1.89, 2.27, 2.62, 2.5, 2.53, 2.5], [0.28, 0.54, 0.74, 0.73, 1.11, 1.63, 1.9, 2.11, 2.22, 2.18, 2.15], [0.14, 0.32, 0.55, 0.82, 1.09, 1.33, 1.53, 1.65, 1.68, 1.82, 1.68], [0.09, 0.17, 0.36, 0.58, 0.81, 1.02, 1.17, 1.25, 1.23, 1.19, 1.34], [0.05, 0.07, 0.21, 0.36, 0.53, 0.69, 0.81, 0.86, 0.84, 0.65, 0.58], [0.01, 0.04, 0.08, 0.19, 0.29, 0.4, 0.48, 0.51, 0.49, 0.51, 0.53], [0, 0.01, 0.03, 0.09, 0.14, 0.19, 0.23, 0.25, 0.24, 0.21, 0.18], [0, 0, 0, 0.02, 0.05, 0.07, 0.09, 0.1, 0.09, 0.08, 0.05], [0, 0, 0, 0, 0, 0.02, 0.03, 0.02, 0.02, 0.03, 0.01]];
export function ground(x: number, z: number): number {
  if (z >= 0) return 0;
  const fx = Math.min(9.999, Math.max(0, (x + 80) / 20)), fz = Math.max(0, (z + 200) / 20);
  const i = Math.floor(fx), j = Math.floor(fz), a = fx - i, b = fz - j;
  const r0 = RISE[j], r1 = RISE[j + 1];
  return (r0[i] * (1 - a) + r0[i + 1] * a) * (1 - b) + (r1[i] * (1 - a) + r1[i + 1] * a) * b;
}

export const mix2 = (a: Vec2, b: Vec2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export function segDist(p: Vec2, a: Vec2, b: Vec2) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
}
export const lineDist = (p: Vec2, l: Ring) => { let d = Infinity; for (let i = 1; i < l.length; i++) d = Math.min(d, segDist(p, l[i - 1], l[i])); return d; };
export const ringDist = (p: Vec2, r: Ring) => lineDist(p, [...r, r[0]]);

// ---------- deck garden ----------
/** Covered linkway hugging the inner faces of 1A to 1E. */
export const LINKWAY: P2[] = (() => {
  const [A, B, C, D, E] = TOWERS, o = 2.2;
  return [tp(A, -A.L / 2 + 3, A.W / 2 + o), tp(A, A.L / 2, A.W / 2 + o), tp(B, -B.L / 2, B.W / 2 + o), tp(B, B.L / 2, B.W / 2 + o), tp(C, -C.L / 2, C.W / 2 + o), tp(C, C.L / 2, C.W / 2 + o),
    tp(D, -D.L / 2, D.W / 2 + o), tp(D, D.L / 2, D.W / 2 + o), tp(E, -E.L / 2, E.W / 2 + o), tp(E, E.L / 2 - 8, E.W / 2 + o)];
})();

// ---------- facade pattern ----------
export const BAYS = 12;
export const ROWS = 48; // storeys 3..50
/** The 26th-storey band takes two rows. */
export const BAND_ROW = 23, BAND_ROWS = 2, BAND_H = BAND_ROWS * FLOOR;
export const Cell = { Window: 0, Ledge: 1, Balcony: 2, Bay: 3, Panel: 4, Stack: 5 } as const;
/** Height of the openings in the band, and of the stub left standing under each narrow pier. */
export const OPEN_H = 3.5, STUB_H = 1.2;
export interface FaceLayout {
  id: number; t: Tower; side: number;
  /** Pier centres along the face, 0..L. */
  piers: number[];
  /** Extent of each pier to the left and right of its centre: left[row][pier], right[row][pier]. */
  left: number[][];
  right: number[][];
  /** Cell kind per row and bay. */
  kind: number[][];
  seed: number[][];
  /** Whether the shared arrangement is mirrored on this face. */
  flip: boolean;
  /** Whether pier p is broken inside the band, joining the openings either side of it. */
  open: boolean[];
}

// Every long face repeats one arrangement of seven floor types, mirrored on one side of each tower.
// Centres are metres across a 40 m face, seen from outside.
const CENTRES = [2.45, 4.95, 8.05, 11.05, 15.25, 18.25, 21.4, 24.1, 28.5, 31.75, 35.0, 37.5];
// l, r: narrow opening shifted left or right; m: full opening; s: full opening shifted right; x: box window.
// Capitals carry a balcony.
const FLOOR_TYPES = [
  'xrrMmxllmrMM',
  'lLLmmrrxmllx',
  'MMlmmrxmmMxl',
  'rmrxmlMLMrmx',
  'mmxmmrSrmxll',
  'rrxmxllmxmrr',
  'xmmmMmmmmmmM',
];
// Floor type per row from the 3rd storey up; '-' is a closed or open storey.
const STACK = '-6253045251530423230106--6034521025335254320106-';
// Width of each bay's panel in the band and of the gap above it in the crown, in a 40 m face.
const GAPS = [1.65, 1.65, 1.65, 2.65, 2.65, 1.65, 1.65, 2.15, 3.1, 1.65, 1.65, 1.65];
/** Per tower, the side whose arrangement is mirrored. */
const MIRRORED = [-1, 1, 1, -1, 1, -1, 1];
const wide = (k: number) => k === 3 || k === 4 || k === 8;
const fitting = (c: string) => c === 'x' || c < 'a';

/** Box windows of some columns carry on through the next storeys, forming vertical runs. */
const CELLS: string[][] = (() => {
  const g = [...STACK].map((t) => [...(t === '-' ? 'mmmmmmmmmmmm' : FLOOR_TYPES[+t])]);
  const free = (r: number) => r > 0 && r < 47 && STACK[r] !== '-';
  for (let k = 0; k < BAYS; k++) {
    if (wide(k)) continue;
    for (let r = 1; r < 46; r++) {
      const c = g[r][k];
      if (!free(r) || c !== 'x' || (r + k * 2) % 3 !== 0) continue;
      const n = (r + k) % 2 ? 2 : 1;
      for (let i = 1; i <= n && free(r + i) && !fitting(g[r + i][k]); i++) {
        g[r + i][k] = c;
      }
      r += n;
    }
  }
  for (const row of g) for (let k = 2; k < BAYS; k++) if (row[k] < 'a' && row[k - 1] < 'a' && row[k - 2] < 'a') row[k] = row[k].toLowerCase();
  return g;
})();

/** Opening [offset, width] in a 40 m face. */
function opening(k: number, c: string): P2 {
  const s = c.toLowerCase(), dir = s === 'l' ? -1 : s === 'r' ? 1 : 0;
  if (k === 3 || k === 4) return [0, 2.5];
  if (k === 8) return [0, 2.95];
  if (k === 7) return [dir * 0.25, dir ? 1.55 : 2.05];
  if (dir) return [dir * 0.25, 1.05];
  if (s === 's') return [0.45, 1.5];
  return [0, s === 'x' ? 1.7 : 1.5];
}

function faceLayout(t: Tower, side: number): FaceLayout {
  const id = t.i * 2 + (side > 0 ? 1 : 0), r = rng(100 + id * 17), sc = t.L / 40, flip = MIRRORED[t.i] === side;
  const cen = flip ? CENTRES.map((c) => 40 - c).reverse() : CENTRES;
  const piers = [0, ...cen.slice(1).map((c, k) => Math.round(((c + cen[k]) / 2) * sc * 1000) / 1000), t.L];
  const grid = (n: number) => Array.from({ length: ROWS }, () => new Array<number>(n).fill(0));
  const left = grid(BAYS + 1), right = grid(BAYS + 1), kind = grid(BAYS);
  const seed: number[][] = Array.from({ length: ROWS }, () => Array.from({ length: BAYS }, () => Math.floor(r() * 255)));
  for (let row = 0; row < ROWS; row++) {
    const plain = STACK[row] === '-', inBand = row >= BAND_ROW && row < BAND_ROW + BAND_ROWS;
    const cells = CELLS[row].map((c, k) => {
      const [o, w] = opening(k, c);
      return { o: flip ? -o : o, w: inBand ? GAPS[k] : w, c, col: k };
    });
    if (flip) cells.reverse();
    cells.forEach(({ o, w, c, col }, k) => {
      const a = (cen[k] + o - w / 2) * sc, e = (cen[k] + o + w / 2) * sc;
      right[row][k] = Math.round((a - piers[k]) * 100) / 100;
      left[row][k + 1] = Math.round((piers[k + 1] - e) * 100) / 100;
      kind[row][k] = plain ? (inBand ? Cell.Window : Cell.Panel) : c < 'a' ? Cell.Balcony : wide(col) ? Cell.Stack : c === 'x' ? Cell.Bay : Cell.Ledge;
    });
  }
  // Six openings, each spanning a pair of bays.
  const open = Array.from({ length: BAYS + 1 }, (_, p) => p % 2 === 1);
  return { id, t, side, flip, piers, left, right, kind, seed, open };
}
export const FACES: FaceLayout[] = TOWERS.flatMap((t) => [faceLayout(t, -1), faceLayout(t, 1)]);

// ---------- facade relief ----------
/** Deepest setback of glazing behind the pier faces. */
export const RECESS = 0.9;
/** Horizontal member across an opening: bottom, top above the floor, front depth and reach past the jambs. */
export type Member = [number, number, number, number];
export interface Relief { glass: number; sill: number; head: number; lo: Member; hi: Member; jamb: number }
const NONE_M: Member = [0, 0, -RECESS, 0];
/** Profile of each cell kind, shared by the builder and the shading of its shadows. */
export const RELIEF: Relief[] = [
  { glass: -RECESS, sill: 0.3, head: 2.62, lo: NONE_M, hi: NONE_M, jamb: 0 },
  // Window with a projecting sill and a deeper hood.
  { glass: -RECESS, sill: 0.3, head: 2.62, lo: [0.12, 0.3, 0.18, 0.06], hi: [2.62, 2.8, 0.36, 0.1], jamb: 0 },
  // Balcony.
  { glass: -RECESS, sill: 0.3, head: 2.62, lo: [-0.02, 0.3, 1.15, 0.35], hi: [2.62, 2.9, 0, 0], jamb: 0 },
  // Box window.
  { glass: 0.32, sill: 0.55, head: 2.6, lo: [0.33, 0.55, 0.62, 0.1], hi: [2.6, 2.82, 0.62, 0.1], jamb: 0.12 },
  // Closed panel.
  { glass: -0.45, sill: 0, head: FLOOR, lo: NONE_M, hi: NONE_M, jamb: 0 },
  // Continuous framed glazing.
  { glass: -0.55, sill: 0.2, head: 2.74, lo: [-0.1, 0.2, 0.36, 0.12], hi: NONE_M, jamb: 0.12 },
  // The same glazing without a ledge.
  { glass: -0.55, sill: 0.22, head: 2.8, lo: NONE_M, hi: NONE_M, jamb: 0.12 },
];
/** Kind of a cell as shaded: continuous glazing carries a ledge only every fourth storey. */
export const STACK_RUN = 6;
export const shadedKind = (kind: number, row: number) => (kind === Cell.Stack && row % 4 !== 1 ? STACK_RUN : kind);
/** Share of windows lit at night. */
export const LIT = 0.22;

// ---------- gables and crowns ----------
/** Gable styles at each end: 0 stair core between service balconies, 1 broad stack of balconies. */
export const GABLES: [number, number][] = [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 1]];
/** Half width and depth of the recess of each gable style. */
export const RECESSES: [number, number][] = [[4.1, 4.2], [7.6, 3.0]];
export const gableStyle = (t: Tower, end: number) => GABLES[t.i][end > 0 ? 1 : 0];
/** Half width of the stair core that stands in a recess, and how far its face is set back. */
export const CORE_W = 1.7, CORE_D = 3.3;

// Window strips on the left and right walls of each gable, seen from outside: s single slit, p windows beside a slit.
const STRIPS = ['pp', 'sp', 'ps', 'ps', 'ps', 'sp', 'sp', 'sp', 'sp', 'ps', 'sp', 'sp', 'sp', 'ss'];
export const pairedStrip = (t: Tower, end: number, right: boolean) => STRIPS[t.i * 2 + (end > 0 ? 1 : 0)][right ? 1 : 0] === 'p';
/** Distance of a single slit from the outer corner, its jog either way and its half width. */
export const STRIP_AT = 3.2, STRIP_JOG = 0.35, SLIT = 0.22;
/** The same distance on the narrow walls beside the broad stack. */
export const STRIP_EDGE = 1.6;
/** Storeys per run of a slit. */
export const STRIP_RUN = 3;
/** Paired strips: centre of the window column and of the slit beside it, from the outer corner. */
export const PAIR_AT = 2.2, PAIR_SLIT = 4.2;
/** Storeys per cycle of a window column; the last carries a wider box window. */
export const PAIR_RUN = 4;
/** Centre and half width of the window of a paired strip on one storey. */
export function pairWindow(r: number): [number, number] {
  const k = r % PAIR_RUN;
  if (k === PAIR_RUN - 1) return [PAIR_AT, 0.68];
  return [PAIR_AT + ((Math.floor(r / PAIR_RUN) + (k > 0 ? 1 : 0)) % 2 ? 0.25 : -0.25), 0.45];
}
/** Gables whose stair core is lit at night, numbered as tower * 2 + end. 3 and 6 are lit in photographs. */
export const CORE_LIT = [0, 2, 3, 5, 6, 9, 11, 13];
/** Tower whose band openings and open crown hold water tanks. */
export const TANK_TOWER = 1;

/** Setback of the crown glazing behind its fins. */
export const crownInset = (t: Tower) => (t.i === 2 ? 0.7 : 0.5);
/** Height of the solid panels between crown fins. */
export const CROWN_PANEL = 6.2;

/** Spans of the fins along one side of a crown: each continues a pier of the face below. */
export function crownFins(F: FaceLayout): P2[] {
  const h = F.t.L / 2;
  return F.piers.map((c, p) => [Math.max(-h, c - h - F.left[BAND_ROW][p]), Math.min(h, c - h + F.right[BAND_ROW][p])]);
}
/** Spans of the fins across the end of a crown, from x0 to x1. */
export function endFins(x0: number, x1: number): P2[] {
  const w = [1.5, 1.1, 2.4, 1.3, 1.5, 1.1, 1.5], sc = (x1 - x0) / w.reduce((a, b) => a + b, 0), out: P2[] = [];
  let x = x0;
  w.forEach((k, j) => { if (j % 2 === 1) out.push([x, x + k * sc]); x += k * sc; });
  return out;
}
