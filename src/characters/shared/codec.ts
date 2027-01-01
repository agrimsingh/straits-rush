/**
 * Compressed shipping form of a character mesh. Node-safe.
 *
 * 'CHC1', u32 vertexCount, u32 indexCount, u32 flags, f32 bounds[10] (pos min3, pos size3, uv min2, uv size2),
 * then a deflate stream of byte planes: u16 position, i8 octahedral normal, u16 uv, u8 joints, weights, info,
 * and zigzag varint index deltas. Positions and uvs are delta coded.
 */
import { decodeMesh, type CharMesh } from './format';

const RAW = 0x314d4843, PACKED = 0x31434843, HEAD = 56;

async function pipe(data: Uint8Array, t: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const s = new Blob([data as BlobPart]).stream().pipeThrough(t as unknown as TransformStream<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export const isPacked = (buf: ArrayBuffer) => buf.byteLength >= 4 && new Uint32Array(buf, 0, 1)[0] === PACKED;

/** Reads either mesh form. */
export async function decodeAnyMesh(buf: ArrayBuffer): Promise<CharMesh> {
  if (buf.byteLength < 16) throw new Error('truncated character mesh');
  const magic = new Uint32Array(buf, 0, 1)[0];
  if (magic === RAW) return decodeMesh(buf);
  if (magic !== PACKED || buf.byteLength < HEAD) throw new Error('not a character mesh');
  const h = new Uint32Array(buf, 0, 4), n = h[1]!, m = h[2]!, B = new Float32Array(buf, 16, 10);
  if (n > 4e6 || m > 2.4e7) throw new Error('character mesh too large');
  const d = await pipe(new Uint8Array(buf, HEAD), new DecompressionStream('deflate'));
  if (d.length < n * 24 + m) throw new Error('truncated character mesh');
  let o = 0;
  const plane16 = (k: number, out: Float32Array, lo: number, sz: number) => {
    for (let c = 0; c < k; c++) {
      let v = 0;
      const a = B[lo + c]!, s = B[sz + c]! / 65535;
      for (let i = 0; i < n; i++) { v = (v + (d[o + i]! | (d[o + n + i]! << 8))) & 0xffff; out[i * k + c] = a + v * s; }
      o += n * 2;
    }
  };
  const plane8 = (out: Uint8Array) => { for (let c = 0; c < 4; c++) { for (let i = 0; i < n; i++) out[i * 4 + c] = d[o + i]!; o += n; } };
  const M: CharMesh = { count: n, position: new Float32Array(n * 3), normal: new Int8Array(n * 4), uv: new Float32Array(n * 2), joints: new Uint8Array(n * 4), weights: new Uint8Array(n * 4), info: new Uint8Array(n * 4), index: new Uint32Array(m) };
  plane16(3, M.position, 0, 3);
  for (let i = 0; i < n; i++) {
    let x = ((d[o + i]! << 24) >> 24) / 127, y = ((d[o + n + i]! << 24) >> 24) / 127;
    const z = 1 - Math.abs(x) - Math.abs(y);
    if (z < 0) { const ox = x; x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1); y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1); }
    const l = 127 / (Math.hypot(x, y, z) || 1);
    M.normal[i * 4] = Math.round(x * l); M.normal[i * 4 + 1] = Math.round(y * l); M.normal[i * 4 + 2] = Math.round(z * l);
  }
  o += n * 2;
  plane16(2, M.uv, 6, 8);
  plane8(M.joints); plane8(M.weights); plane8(M.info);
  let prev = 0;
  for (let i = 0; i < m; i++) {
    let v = 0, sh = 0, b: number;
    do { b = d[o++]!; v |= (b & 127) << sh; sh += 7; } while (b & 128 && o < d.length);
    prev += (v >>> 1) ^ -(v & 1);
    M.index[i] = prev;
  }
  return M;
}

export async function encodePacked(M: CharMesh): Promise<ArrayBuffer> {
  const n = M.count, m = M.index.length;
  const B = new Float32Array(10);
  const bounds = (a: Float32Array, k: number, lo: number) => {
    for (let c = 0; c < k; c++) {
      let mn = Infinity, mx = -Infinity;
      for (let i = c; i < a.length; i += k) { mn = Math.min(mn, a[i]!); mx = Math.max(mx, a[i]!); }
      B[lo + c] = n ? mn : 0; B[lo + k + c] = n ? Math.max(mx - mn, 1e-6) : 1;
    }
  };
  bounds(M.position, 3, 0); bounds(M.uv, 2, 6);
  const d = new Uint8Array(n * 24 + m * 5);
  let o = 0;
  const plane16 = (a: Float32Array, k: number, lo: number) => {
    for (let c = 0; c < k; c++) {
      let prev = 0;
      for (let i = 0; i < n; i++) {
        const v = Math.max(0, Math.min(65535, Math.round(((a[i * k + c]! - B[lo + c]!) / B[lo + k + c]!) * 65535)));
        const q = (v - prev) & 0xffff; prev = v;
        d[o + i] = q & 255; d[o + n + i] = q >> 8;
      }
      o += n * 2;
    }
  };
  const plane8 = (a: Uint8Array) => { for (let c = 0; c < 4; c++) { for (let i = 0; i < n; i++) d[o + i] = a[i * 4 + c]!; o += n; } };
  plane16(M.position, 3, 0);
  for (let i = 0; i < n; i++) {
    let x = M.normal[i * 4]!, y = M.normal[i * 4 + 1]!, z = M.normal[i * 4 + 2]!;
    const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
    x /= l; y /= l; z /= l;
    if (z < 0) { const ox = x; x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1); y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1); }
    d[o + i] = Math.round(x * 127) & 255; d[o + n + i] = Math.round(y * 127) & 255;
  }
  o += n * 2;
  plane16(M.uv, 2, 6);
  plane8(M.joints); plane8(M.weights); plane8(M.info);
  let prev = 0;
  for (let i = 0; i < m; i++) {
    const df = M.index[i]! - prev; prev = M.index[i]!;
    let v = ((df << 1) ^ (df >> 31)) >>> 0;
    while (v > 127) { d[o++] = (v & 127) | 128; v >>>= 7; }
    d[o++] = v;
  }
  const z = await pipe(d.subarray(0, o), new CompressionStream('deflate'));
  const buf = new ArrayBuffer(HEAD + z.length);
  new Uint32Array(buf, 0, 4).set([PACKED, n, m, 0]);
  new Float32Array(buf, 16, 10).set(B);
  new Uint8Array(buf, HEAD).set(z);
  return buf;
}
