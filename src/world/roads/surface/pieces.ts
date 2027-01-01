import type { Rect } from '../kit/types';
import { inside, pushQuad, ringBox, ST, type Ring } from './clip';
import { LEVEL } from './net';

/** Vertex channels: x, z, y (carriageway level), u, v, spare, out (metres from the kerb). */
export interface Piece {
  r: Ring;
  b: Rect;
  prio: number;
  mat: number;
  road: boolean;
  /** edge id this piece belongs to, -1 if none */
  edge: number;
  /** pieces sharing a group never overlap each other */
  grp: number;
  cx: number; cz: number; y: number;
  /** style flags */
  f: number;
}

export const F_MEDIAN = 1, F_DECK = 2, F_FLAT = 4, F_PATH = 8, F_ISLAND = 16, F_FRONT = 32, F_DRIVE = 64, F_CORE = 128, F_SOFT = 256, F_MARGIN = 1024, F_UNDER = 2048, F_AIR = 4096, F_BED = 8192, F_COVERED = 16384, F_TRENCH = 32768;

export interface Kerb {
  ax: number; az: number; ay: number; bx: number; bz: number; by: number;
  /** outward vectors at both ends */
  oax: number; oaz: number; obx: number; obz: number;
  s: number;
  grp: number;
  prio: number;
  edge: number;
  style: number;
  b: Rect;
}
export const K_PAINT = 1, K_DECK = 2, K_NONE = 8;

export interface Source { pieces: Piece[]; kerbs: Kerb[]; box: Rect; corners?: Corner[]; /** skip verge aprons */ roadOnly?: boolean }

/** Open asphalt between a rounded kerb return and the notional sharp corner. */
export interface Corner { signal: boolean; edgeA: number; edgeB: number; /** directions from the sharp corner along each kerb */ da: number[]; db: number[]; y: number; cx: number; cz: number; curve: number[] }

let grpSeq = 1;
export const nextGroup = () => grpSeq++;

export function piece(src: Source, r: Ring, prio: number, mat: number, road: boolean, edge: number, grp: number, f: number): Piece | null {
  if (r.length < 3 * ST) return null;
  let cx = 0, cz = 0, y = 0;
  for (let i = 0; i < r.length; i += ST) { cx += r[i]; cz += r[i + 1]; y += r[i + 2]; }
  const n = r.length / ST;
  const p: Piece = { r, b: ringBox(r), prio, mat, road, edge, grp, cx: cx / n, cz: cz / n, y: y / n, f };
  src.pieces.push(p);
  grow(src.box, p.b);
  return p;
}

const tmp: Ring[] = [];
export function quadPiece(src: Source, q: Ring, prio: number, mat: number, road: boolean, edge: number, grp: number, f: number) {
  tmp.length = 0;
  pushQuad(tmp, q);
  for (const r of tmp) piece(src, r, prio, mat, road, edge, grp, f);
}

export function grow(a: Rect, b: Rect) {
  if (b.minX < a.minX) a.minX = b.minX; if (b.minZ < a.minZ) a.minZ = b.minZ;
  if (b.maxX > a.maxX) a.maxX = b.maxX; if (b.maxZ > a.maxZ) a.maxZ = b.maxZ;
}
export const newSource = (): Source => ({ pieces: [], kerbs: [], box: { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity } });

export function kerb(src: Source, a: number[], b: number[], oa: number[], ob: number[], s: number, grp: number, prio: number, edge: number, style: number) {
  const k: Kerb = { ax: a[0], az: a[1], ay: a[2], bx: b[0], bz: b[1], by: b[2], oax: oa[0], oaz: oa[1], obx: ob[0], obz: ob[1], s, grp, prio, edge, style,
    b: { minX: Math.min(a[0], b[0]), minZ: Math.min(a[1], b[1]), maxX: Math.max(a[0], b[0]) + 1e-3, maxZ: Math.max(a[1], b[1]) + 1e-3 } };
  src.kerbs.push(k);
}

export const sameLevel = (a: number, b: number) => Math.abs(a - b) < LEVEL;

let layerTick = 0;
/** Dense bucket grid over one rect. */
export class Layer<T extends { b: Rect }> {
  private cells: T[][];
  private x0: number; private z0: number; private nx: number; private nz: number;
  constructor(r: Rect, readonly size = 8) {
    this.x0 = r.minX; this.z0 = r.minZ;
    this.nx = Math.max(1, Math.ceil((r.maxX - r.minX) / size)); this.nz = Math.max(1, Math.ceil((r.maxZ - r.minZ) / size));
    this.cells = Array.from({ length: this.nx * this.nz }, () => []);
  }
  private ix(x: number) { return Math.min(this.nx - 1, Math.max(0, Math.floor((x - this.x0) / this.size))); }
  private iz(z: number) { return Math.min(this.nz - 1, Math.max(0, Math.floor((z - this.z0) / this.size))); }
  add(t: T) {
    for (let i = this.ix(t.b.minX - 0.05), i1 = this.ix(t.b.maxX + 0.05); i <= i1; i++)
      for (let j = this.iz(t.b.minZ - 0.05), j1 = this.iz(t.b.maxZ + 0.05); j <= j1; j++) this.cells[j * this.nx + i].push(t);
  }
  at(x: number, z: number): T[] { return this.cells[this.iz(z) * this.nx + this.ix(x)]; }
  query(b: Rect, out: T[] = []): T[] {
    out.length = 0;
    const i0 = this.ix(b.minX - 0.05), i1 = this.ix(b.maxX + 0.05), j0 = this.iz(b.minZ - 0.05), j1 = this.iz(b.maxZ + 0.05);
    if (i0 === i1 && j0 === j1) { const c = this.cells[j0 * this.nx + i0]; for (let k = 0; k < c.length; k++) out.push(c[k]); return out; }
    const t = ++layerTick;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const c of this.cells[j * this.nx + i]) {
      const q = c as T & { seen?: number };
      if (q.seen === t) continue;
      q.seen = t; out.push(c);
    }
    return out;
  }
}

export function topAt(l: Layer<Piece>, x: number, z: number, y: number): Piece | null {
  let best: Piece | null = null;
  for (const p of l.at(x, z)) if (x >= p.b.minX && x <= p.b.maxX && z >= p.b.minZ && z <= p.b.maxZ && (!best || p.prio > best.prio || (p.prio === best.prio && p.grp > best.grp)) && sameLevel(p.y, y) && inside(p.r, x, z, 1e-5)) best = p;
  return best;
}
