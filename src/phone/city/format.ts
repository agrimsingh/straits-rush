/** Baked per-track city file: gzip of [u32 header bytes][JSON header][planar vertex streams]. */

export const CITY_TRACKS = ['marina-night', 'river-run', 'skyline-glide', 'supertree-loop', 'chinatown-sprint'] as const;
export const CITY_DIR = 'phone/city/';
export const cityFile = (track: string) => `${CITY_DIR}${track}.bin`;
export const groundFile = (track: string) => `${CITY_DIR}ground-${track}-atlas.webp`;
/** R: shadow ceiling by day or lamp light by night, G: grass, B: asphalt. */
export const lightFile = (track: string) => `${CITY_DIR}light-${track}-atlas_data.webp`;
/** Trees nearer than this draw a full crown. */
export const TREE_NEAR = 120;
/** Triangles drawn per tree instance at each level. */
export const TREE_TRIS = { near: 28, far: 2, bush: 4 };
/** Triangles the city may draw in one view before distant detail gives way to its stand-ins. */
export const VIEW_TRIS = 380000;
/** Height in metres that a full shadow-ceiling value stands for. */
export const SHADOW_MAX = 160;
export const CITY_TEXTURES = {
  facade: `${CITY_DIR}facade-atlas.webp`,
  mask: `${CITY_DIR}facade-atlas_mask.webp`,
  trees: `${CITY_DIR}trees-atlas.webp`,
  detail: `${CITY_DIR}ground-detail_data.webp`,
  far: `${CITY_DIR}ground-far-atlas.webp`,
};

/** Bytes per interleaved vertex: u16 pos[4], i8 normal[4], u16 uv[2], u8 colour[4]. */
export const STRIDE = 20;
/** Fixed-point steps per atlas tile in the uv stream. */
export const UV_UNIT = 256;
/** Tree instance: u16 x, y, z, size; u8 kind, yaw, aspect, tint. */
export const TREE_STRIDE = 12;

export interface ChunkInfo {
  kind: 'solid' | 'ground' | 'trees';
  /** World position of quantised zero and metres per step. */
  o: [number, number, number];
  q: number;
  /** Bounding sphere in world space. */
  s: [number, number, number, number];
  /** Vertex (or instance) count and index count. */
  n: number;
  i: number;
  /** Byte offset of this chunk's streams. */
  at: number;
  /** Hidden beyond this distance from the sphere's edge. */
  far?: number;
  /** Shown only beyond this distance, standing in for the chunk before it. */
  from?: number;
  lod?: 'near' | 'bush';
}

export interface CityHeader {
  v: 1;
  track: string;
  /** Near ground map rectangle [minX, minZ, sizeX, sizeZ]. */
  ground: [number, number, number, number];
  far: [number, number, number, number];
  waterY: number;
  /** Sun direction the shadows were baked for. */
  sun?: [number, number, number];
  /** Landmark ids whose footprints were left clear. */
  clear: string[];
  chunks: ChunkInfo[];
  stats: Record<string, number>;
}

export interface CityData { header: CityHeader; body: Uint8Array }

export async function inflateCity(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(buf);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf;
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

/**
 * Inflates a city file piece by piece, handing over one chunk at a time in a reused buffer,
 * so the whole uncompressed file is never held.
 */
export async function streamCity(buf: ArrayBuffer, begin: (h: CityHeader) => void, each: (c: ChunkInfo, body: Uint8Array) => void | Promise<void>) {
  const b = new Uint8Array(buf);
  let src: ReadableStream<Uint8Array> = new Blob([buf]).stream();
  if (b[0] === 0x1f && b[1] === 0x8b) src = src.pipeThrough(new DecompressionStream('gzip') as unknown as TransformStream<Uint8Array, Uint8Array>);
  const rd = src.getReader();
  let cur: Uint8Array = new Uint8Array(0), off = 0;
  const fill = async (dst: Uint8Array, n: number) => {
    let got = 0;
    while (got < n) {
      if (off >= cur.length) {
        const r = await rd.read();
        if (r.done) throw new Error('city file truncated');
        cur = r.value; off = 0; continue;
      }
      const k = Math.min(n - got, cur.length - off);
      dst.set(cur.subarray(off, off + k), got); got += k; off += k;
    }
  };
  try {
    const len = new Uint8Array(4); await fill(len, 4);
    const json = new Uint8Array(new DataView(len.buffer).getUint32(0, true)); await fill(json, json.length);
    const h = JSON.parse(new TextDecoder().decode(json)) as CityHeader;
    if (h.v !== 1) throw new Error(`city file version ${h.v}`);
    begin(h);
    let max = 0; for (const c of h.chunks) max = Math.max(max, chunkBytes(c));
    const scratch = new Uint8Array(max);
    for (const c of h.chunks) { await fill(scratch, chunkBytes(c)); await each({ ...c, at: 0 }, scratch); }
  } finally { rd.cancel().catch(() => {}); }
}

export function parseCity(buf: ArrayBuffer): CityData {
  const len = new DataView(buf).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))) as CityHeader;
  if (header.v !== 1) throw new Error(`city file version ${header.v}`);
  return { header, body: new Uint8Array(buf, 4 + len) };
}

/**
 * Streams are stored planar and byte-split so gzip finds them. 16-bit lanes hold zigzag deltas
 * (low bytes, then high bytes); 8-bit lanes are plain.
 */
export function readLane16(src: Uint8Array, at: number, n: number, out: Uint16Array, stride: number, off: number) {
  let v = 0;
  for (let i = 0; i < n; i++) {
    const z = src[at + i] | (src[at + n + i] << 8);
    v = (v + ((z >>> 1) ^ -(z & 1))) & 0xffff;
    out[i * stride + off] = v;
  }
}

export function writeLane16(dst: Uint8Array, at: number, n: number, src: ArrayLike<number>, stride: number, off: number) {
  let v = 0;
  for (let i = 0; i < n; i++) {
    const c = src[i * stride + off] & 0xffff;
    const d = ((c - v) << 16) >> 16;
    const z = ((d << 1) ^ (d >> 31)) & 0xffff;
    dst[at + i] = z & 255; dst[at + n + i] = z >> 8;
    v = c;
  }
}

/** Byte offsets of each lane inside one interleaved vertex, in stream order. */
const L16 = [0, 2, 4, 6, 12, 14], L8 = [8, 9, 10, 11, 16, 17, 18, 19];
const T16 = [0, 2, 4, 6], T8 = [8, 9, 10, 11];

function encode(src: ArrayBuffer, n: number, stride: number, l16: number[], l8: number[], dst: Uint8Array, at: number) {
  const u16 = new Uint16Array(src), u8 = new Uint8Array(src);
  for (const o of l16) { writeLane16(dst, at, n, u16, stride / 2, o / 2); at += n * 2; }
  for (const o of l8) { for (let i = 0; i < n; i++) dst[at + i] = u8[i * stride + o]; at += n; }
  return at;
}

export const chunkBytes = (c: Pick<ChunkInfo, 'kind' | 'n' | 'i'>) => (c.kind === 'trees' ? c.n * TREE_STRIDE : c.n * STRIDE + c.i * 2);

export interface MeshArrays { pos: Uint16Array; nrm: Int8Array; uv: Uint16Array; col: Uint8Array; index: Uint16Array }
export interface TreeArrays { pos: Uint16Array; info: Uint8Array }

function lanes16(src: Uint8Array, at: number, n: number, k: number) {
  const out = new Uint16Array(n * k);
  for (let j = 0; j < k; j++) readLane16(src, at + j * n * 2, n, out, k, j);
  return out;
}
function lanes8<T extends Int8Array | Uint8Array>(out: T, src: Uint8Array, at: number, n: number) {
  for (let j = 0; j < 4; j++) for (let i = 0; i < n; i++) out[i * 4 + j] = src[at + j * n + i];
  return out;
}

export function decodeMesh(body: Uint8Array, c: ChunkInfo, bare = false): MeshArrays {
  const { at, n } = c, a8 = at + n * 12;
  return {
    pos: lanes16(body, at, n, 4), uv: bare ? new Uint16Array(0) : lanes16(body, at + n * 8, n, 2),
    nrm: lanes8(new Int8Array(n * 4), body, a8, n), col: bare ? new Uint8Array(0) : lanes8(new Uint8Array(n * 4), body, a8 + n * 4, n),
    index: lanes16(body, at + n * STRIDE, c.i, 1),
  };
}
export function decodeTrees(body: Uint8Array, c: ChunkInfo): TreeArrays {
  return { pos: lanes16(body, c.at, c.n, 4), info: lanes8(new Uint8Array(c.n * 4), body, c.at + c.n * 8, c.n) };
}

export function encodeChunk(dst: Uint8Array, c: ChunkInfo, data: ArrayBuffer, index: Uint16Array | null) {
  if (c.kind === 'trees') { encode(data, c.n, TREE_STRIDE, T16, T8, dst, c.at); return; }
  const at = encode(data, c.n, STRIDE, L16, L8, dst, c.at);
  writeLane16(dst, at, c.i, index!, 1, 0);
}

export function packCity(header: CityHeader, body: Uint8Array): Uint8Array {
  let json = new TextEncoder().encode(JSON.stringify(header));
  const pad = (4 - (json.length % 4)) % 4;
  if (pad) { const j = new Uint8Array(json.length + pad).fill(32); j.set(json); json = j; }
  const out = new Uint8Array(4 + json.length + body.length);
  new DataView(out.buffer).setUint32(0, json.length, true);
  out.set(json, 4); out.set(body, 4 + json.length);
  return out;
}
