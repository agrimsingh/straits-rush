/** Decoder for the geometry written by tools/characters/cast/bake_volume.py. Node-safe. */

/** Floats per vertex: position, arm weight, normal, occlusion, uv, slot. */
export const STRIDE = 11;

/** Undo the baker's delta-coded byte planes. */
function unplane(b: Uint8Array, at: number, n: number, cols: number, out: Float32Array | Uint16Array, stride: number, off: number, k: number) {
  const len = n * cols;
  for (let c = 0; c < cols; c++) {
    let v = 0;
    for (let i = 0, q = at + c * n; i < n; i++, q++) {
      v = (v + (((b[q]! | (b[q + len]! << 8)) << 16) >> 16));
      out[i * stride + off + c] = v * k;
    }
  }
}

/** Decode volume.bin into interleaved floats (pos, arm weight, normal, occlusion, uv, 0) and indices. */
export async function decodeVolumes(bin: ArrayBuffer, nv: number, ni: number, size: [number, number]) {
  const raw = new Uint8Array(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  if (raw.length !== nv * 16 + ni * 2) throw new Error('volume.bin does not match its manifest');
  const src = new Float32Array(nv * STRIDE), idx = new Uint16Array(ni);
  unplane(raw, 0, nv, 4, src, STRIDE, 0, 1);
  unplane(raw, nv * 8, nv, 2, src, STRIDE, 8, 1);
  unplane(raw, nv * 12, ni, 1, idx, 1, 0, 1);
  const nrm = new Int8Array(raw.buffer, nv * 12 + ni * 2, nv * 4);
  for (let i = 0, o = 0; i < nv; i++, o += STRIDE) {
    src[o] /= 500; src[o + 1] /= 500; src[o + 2] /= 500; src[o + 3] /= 100;
    for (let c = 0; c < 4; c++) src[o + 4 + c] = nrm[c * nv + i]! / 31;
    src[o + 8] /= size[0] * 4; src[o + 9] /= size[1] * 4;
  }
  return { src, idx };
}
