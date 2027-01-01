/**
 * Regroups the scattered texture charts of each solid spectator into one tile per person, so the
 * GPU needs to hold only the tiles of the bodies in use. Node-safe.
 */
import type { Img } from '../../runtime/image';
import { encodeBlocks } from './bcfast';

/** Texels kept around each chart, matching the baker's padding. */
const PAD = 3;
/** Placement grid in colour texels, one block of the half-size detail map. */
const GRID = 8;
/** Cell edges sit on this grid so every kept mip level ends on a whole block. */
const EDGE = 32;
/** Mip levels kept for colour; detail keeps one fewer. Bodies are drawn close to the camera. */
export const TILE_LEVELS = 4;

export interface MeshRange { v: [number, number]; i: [number, number] }
interface Chart { x: number; y: number; w: number; h: number; cw: number; ch: number; tx: number; ty: number }
export interface TileLayout { charts: Chart[]; rows: number }

export interface Tile { rows: number; color: Uint8Array[]; detail: Uint8Array[] }
export interface Tiles {
  /** Size of one cell in colour texels. */
  w: number; h: number;
  /** One tile per pair of consecutive meshes. */
  tiles: Tile[];
  /** Texture coordinates inside the tile, in quarter texels. */
  uv: Uint16Array;
}

const up = (v: number, g: number) => Math.ceil(v / g) * g;

/** Appends the charts of one mesh, found from its triangles. `of` receives each vertex's chart. */
function findCharts(uv: Float32Array, idx: Uint16Array, M: MeshRange, W: number, H: number, out: Chart[], of: Int32Array) {
  const [v0, n] = M.v, [i0, ni] = M.i, root = new Int32Array(n);
  for (let i = 0; i < n; i++) root[i] = i;
  const find = (i: number) => { while (root[i] !== i) i = root[i] = root[root[i]!]!; return i; };
  for (let i = i0; i < i0 + ni; i += 3) { const a = find(idx[i]!); root[find(idx[i + 1]!)] = a; root[find(idx[i + 2]!)] = a; }
  const id = new Int32Array(n).fill(-1), box: number[] = [], c0 = out.length;
  for (let i = 0; i < n; i++) {
    const r = find(i), x = uv[(v0 + i) * 2]!, y = uv[(v0 + i) * 2 + 1]!;
    if (id[r]! < 0) { id[r] = box.length / 4; box.push(x, y, x, y); }
    const b = id[r]! * 4;
    if (x < box[b]!) box[b] = x;
    if (y < box[b + 1]!) box[b + 1] = y;
    if (x > box[b + 2]!) box[b + 2] = x;
    if (y > box[b + 3]!) box[b + 3] = y;
    of[v0 + i] = c0 + id[r]!;
  }
  for (let b = 0; b < box.length; b += 4) {
    // Even corners keep the detail map's texels whole.
    const x = Math.max(0, Math.floor((box[b]! - PAD) / 2) * 2), y = Math.max(0, Math.floor((box[b + 1]! - PAD) / 2) * 2);
    const w = Math.min(W, up(box[b + 2]! + PAD, 2)) - x, h = Math.min(H, up(box[b + 3]! + PAD, 2)) - y;
    out.push({ x, y, w, h, cw: up(w, GRID), ch: up(h, GRID), tx: 0, ty: 0 });
  }
}

/** Skyline packing into width `W`. Returns the height used. */
function pack(charts: Chart[], W: number): number {
  const cols = W / GRID, top = new Int32Array(cols);
  let used = 0;
  for (const c of [...charts].sort((a, b) => b.ch - a.ch || b.cw - a.cw)) {
    const span = c.cw / GRID;
    if (span > cols) throw new Error('chart wider than a tile');
    let bx = 0, by = Infinity;
    for (let x = 0; x + span <= cols; x++) {
      let y = 0;
      for (let k = 0; k < span && y < by; k++) if (top[x + k]! > y) y = top[x + k]!;
      if (y < by) { by = y; bx = x; }
    }
    c.tx = bx * GRID; c.ty = by;
    top.fill(by + c.ch, bx, bx + span);
    used = Math.max(used, by + c.ch);
  }
  return used;
}

/** Lays out one tile per pair of meshes. `uv` is in texels of the source atlas. */
export function layoutTiles(uv: Float32Array, idx: Uint16Array, meshes: MeshRange[], W: number, H: number, width = 512) {
  const layouts: TileLayout[] = [], of = new Int32Array(uv.length / 2), local = new Uint16Array(uv.length);
  let rows = 0;
  for (let m = 0; m < meshes.length; m += 2) {
    const charts: Chart[] = [], pair = meshes.slice(m, m + 2);
    for (const M of pair) findCharts(uv, idx, M, W, H, charts, of);
    const r = up(pack(charts, width), EDGE);
    for (const { v: [v0, n] } of pair) for (let i = v0; i < v0 + n; i++) {
      const c = charts[of[i]!]!;
      local[i * 2] = Math.round((uv[i * 2]! - c.x + c.tx) * 4);
      local[i * 2 + 1] = Math.round((uv[i * 2 + 1]! - c.y + c.ty) * 4);
    }
    layouts.push({ charts, rows: r });
    rows = Math.max(rows, r);
  }
  return { w: width, h: rows, layouts, uv: local };
}

const words = (I: Img) => (I.data.byteOffset % 4 ? new Uint32Array(I.data.slice().buffer) : new Uint32Array(I.data.buffer, I.data.byteOffset, I.w * I.h));

/** Copies charts into a tile `k` times smaller than the colour atlas, extending edges over the slack. */
function gather(S: Uint32Array, sw: number, charts: Chart[], w: number, h: number, k: number): Img {
  const data = new Uint8Array(w * h * 4), D = new Uint32Array(data.buffer);
  for (const c of charts) {
    const cw = c.w / k, ch = c.h / k, fw = c.cw / k;
    for (let y = 0; y < c.ch / k; y++) {
      const s = (c.y / k + Math.min(y, ch - 1)) * sw + c.x / k, d = (c.ty / k + y) * w + c.tx / k;
      for (let x = 0; x < cw; x++) D[d + x] = S[s + x]!;
      for (let x = cw; x < fw; x++) D[d + x] = S[s + cw - 1]!;
    }
  }
  return { w, h, data };
}

const LIN = new Float32Array(256), SRGB = new Uint8Array(4096);
for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
for (let i = 0; i < 4096; i++) { const c = i / 4095; SRGB[i] = Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); }

function halve({ w, h, data: s }: Img, srgb: boolean): Img {
  const W = w >> 1, H = h >> 1, out = new Uint8Array(W * H * 4), row = w * 4;
  for (let y = 0, o = 0; y < H; y++) for (let x = 0, a = y * 2 * row; x < W; x++, a += 8) for (let k = 0; k < 4; k++, o++) {
    const p = s[a + k]!, q = s[a + 4 + k]!, r = s[a + row + k]!, t = s[a + row + 4 + k]!;
    out[o] = srgb && k < 3 ? SRGB[Math.min(4095, ((LIN[p]! + LIN[q]! + LIN[r]! + LIN[t]!) * 1023.75 + 0.5) | 0)]! : (p + q + r + t + 2) >> 2;
  }
  return { w: W, h: H, data: out };
}

function chain(L: Img, levels: number, srgb: boolean): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let i = 0; i < levels; i++) {
    if (i) L = halve(L, srgb);
    out.push(encodeBlocks(L.data, L.w, L.h, srgb ? 'opaque' : 'data'));
  }
  return out;
}

/** Builds compressed tiles for every pair of meshes. */
export function buildTiles(color: Img, detail: Img, uv: Float32Array, idx: Uint16Array, meshes: MeshRange[], width = 512): Tiles {
  if (detail.w * 2 !== color.w || detail.h * 2 !== color.h) throw new Error('detail map is not half the size of the colour atlas');
  const L = layoutTiles(uv, idx, meshes, color.w, color.h, width), C = words(color), D = words(detail);
  const tiles = L.layouts.map((T) => ({
    rows: T.rows,
    color: chain(gather(C, color.w, T.charts, L.w, T.rows, 1), TILE_LEVELS, true),
    detail: chain(gather(D, detail.w, T.charts, L.w / 2, T.rows / 2, 2), TILE_LEVELS - 1, false),
  }));
  return { w: L.w, h: L.h, tiles, uv: L.uv };
}
