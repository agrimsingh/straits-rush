/** Baked per-track landmark geometry, written by tools/phone/landmarks/assemble.mjs. */
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export const MAGIC = 0x324d4c50; // 'PLM2'
/** First stream: position u16 x3, uv u16 x2, surface class u16. Second: normal i8 x4. Optional third: metric detail coords u16 x2. */
export const STRIDE = 12;
export const NSTRIDE = 4;
export const DSTRIDE = 4;
/** UVs are stored with 13 bits. */
export const UV_SCALE = 65535 / 8191;
/** Floats per wire: a, b, width, then day and night rgba at each end. */
export const WIRE_FLOATS = 23;

type V3 = [number, number, number];
type Span = [number, number];

export interface ChunkInfo {
  /** Atlas page this chunk samples. */
  page: number;
  /** Dequantisation: world = min + q / 65535 * size. */
  min: V3;
  size: V3;
  max: V3;
  verts: number;
  indices: number;
  /** [offset, length] of each meshopt stream in the data block. */
  v: Span; n: Span; i: Span; d?: Span;
}

/** Geometry carried over with its own textures: position u16x4 (w = mode), uv+aux f32x4, normal i8x4, day+night colour u8x8. */
export interface DirectChunk { min: V3; size: V3; verts: number; indices: number; p: Span; t: Span; n: Span; c: Span; i: Span }
export interface DirectSet { set: string; textures: { path: string; repeat: boolean }[]; chunks: DirectChunk[]; glass?: DirectChunk }

export interface LandmarkFile {
  direct?: DirectSet[];
  track: string;
  ids: string[];
  pages: { day: string; night: string; w: number; h: number }[];
  chunks: ChunkInfo[];
  wires?: { n: number; at: Span };
  tris: number;
}

export interface DecodedChunk { info: ChunkInfo; vertices: Uint16Array; normals: Int8Array; detail: Uint16Array | null; indices: Uint16Array | Uint32Array }

export async function inflate(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf;
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

export interface DecodedDirect { info: DirectChunk; p: Uint16Array; t: Float32Array; n: Int8Array; c: Uint8Array; indices: Uint16Array | Uint32Array }
export interface DecodedSet { set: DirectSet; chunks: DecodedDirect[]; glass: DecodedDirect | null }

export async function parseLandmarks(buf: ArrayBuffer): Promise<{ file: LandmarkFile; chunks: DecodedChunk[]; wires: Float32Array | null; direct: DecodedSet[] }> {
  const head = new DataView(buf);
  if (buf.byteLength < 8 || head.getUint32(0, true) !== MAGIC) throw new Error('not a landmark file');
  const len = head.getUint32(4, true);
  const file = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len))) as LandmarkFile;
  const base = 8 + Math.ceil(len / 4) * 4;
  await MeshoptDecoder.ready;
  const src = (r: Span) => new Uint8Array(buf, base + r[0], r[1]);
  const vert = <T extends Uint16Array | Int8Array | Float32Array | Uint8Array>(a: T, n: number, st: number, r: Span): T => { MeshoptDecoder.decodeVertexBuffer(new Uint8Array(a.buffer), n, st, src(r)); return a; };
  const chunks = file.chunks.map((info) => {
    const vertices = vert(new Uint16Array((info.verts * STRIDE) / 2), info.verts, STRIDE, info.v);
    const normals = vert(new Int8Array(info.verts * NSTRIDE), info.verts, NSTRIDE, info.n);
    const detail = info.d ? vert(new Uint16Array(info.verts * 2), info.verts, DSTRIDE, info.d) : null;
    const indices = info.verts > 65535 ? new Uint32Array(info.indices) : new Uint16Array(info.indices);
    MeshoptDecoder.decodeIndexBuffer(new Uint8Array(indices.buffer), info.indices, indices.BYTES_PER_ELEMENT, src(info.i));
    return { info, vertices, normals, detail, indices };
  });
  const wires = file.wires ? new Float32Array(buf.slice(base + file.wires.at[0], base + file.wires.at[0] + file.wires.n * WIRE_FLOATS * 4)) : null;
  const dec = (info: DirectChunk): DecodedDirect => {
    const n = info.verts, indices = n > 65535 ? new Uint32Array(info.indices) : new Uint16Array(info.indices);
    MeshoptDecoder.decodeIndexBuffer(new Uint8Array(indices.buffer), info.indices, indices.BYTES_PER_ELEMENT, src(info.i));
    return { info, indices, p: vert(new Uint16Array(n * 4), n, 8, info.p), t: vert(new Float32Array(n * 4), n, 16, info.t), n: vert(new Int8Array(n * 4), n, 4, info.n), c: vert(new Uint8Array(n * 8), n, 8, info.c) };
  };
  const direct = (file.direct ?? []).map((set) => ({ set, chunks: set.chunks.map(dec), glass: set.glass ? dec(set.glass) : null }));
  return { file, chunks, wires, direct };
}

/** Which atlases a race needs at this night factor. */
export function wantedMaps(night: number): { day: boolean; night: boolean } {
  return { day: night < 0.97, night: night > 0.03 };
}
