/** Decoder for the set written by tools/characters/it/nightwalk/fit/bake.py. Node-safe. */

export type V3 = [number, number, number];
export interface BodyInfo {
  person: string; sex: 'm' | 'f'; senior: boolean; pose: string; h: number;
  /** Which way of doing the pose this is, and whether the face comes from a close-up. */
  kind?: number; close?: boolean;
  /** The kind of evening this person is dressed for. */
  dress?: string;
  v: [number, number]; t: number; lods: [number, number][];
  neck: V3; sh: [V3, V3]; hip: V3; look: number; sway: number;
}
export interface Manifest { v: 1; size: [number, number]; rail: { h: number; reach: number }; blocks: [number, number][]; bodies: BodyInfo[] }

/** Per vertex: x y z (metres), then normal and occlusion, then motion weights, as bytes. */
export interface Decoded { pos: Float32Array; nrm: Int8Array; w: Int8Array; uv: Float32Array; idx: Uint16Array; vertices: number }

const inflate = async (b: ArrayBuffer) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());

function unplane(b: Uint8Array, at: number, n: number, cols: number, put: (i: number, c: number, v: number) => void) {
  const len = n * cols;
  for (let c = 0; c < cols; c++) {
    let v = 0;
    for (let i = 0, q = at + c * n; i < n; i++, q++) { v += ((b[q]! | (b[q + len]! << 8)) << 16) >> 16; put(i, c, v); }
  }
}

export function decode(M: Manifest, geo: Uint8Array, topo: Uint8Array): Decoded {
  let nv = 0, nt = 0, ni = 0;
  for (const b of M.bodies) nv += b.v[1];
  for (const [a, c] of M.blocks) { nt += a; ni += c; }
  if (geo.length !== nv * 14 || topo.length !== nt * 4 + ni * 2) throw new Error('nightwalk bodies do not match their manifest');
  const pos = new Float32Array(nv * 3), nrm = new Int8Array(nv * 4), w = new Int8Array(nv * 4), uv = new Float32Array(nt * 2), idx = new Uint16Array(ni);
  const g8 = new Int8Array(geo.buffer, geo.byteOffset, geo.length);
  let at = 0;
  for (const { v: [o, n] } of M.bodies) {
    unplane(geo, at, n, 3, (i, c, v) => { pos[(o + i) * 3 + c] = v / 500; });
    at += n * 6;
    for (const dst of [nrm, w]) {
      for (let c = 0; c < 4; c++) for (let i = 0; i < n; i++) dst[(o + i) * 4 + c] = g8[at + c * n + i]!;
      at += n * 4;
    }
  }
  at = 0;
  let t = 0, k = 0;
  for (const [a, c] of M.blocks) {
    const t0 = t, k0 = k;
    unplane(topo, at, a, 2, (i, j, v) => { uv[(t0 + i) * 2 + j] = v / 4 / M.size[j]!; }); at += a * 4;
    unplane(topo, at, c, 1, (i, _, v) => { idx[k0 + i] = v; }); at += c * 2;
    t += a; k += c;
  }
  return { pos, nrm, w, uv, idx, vertices: nv };
}

export async function load(M: Manifest, geo: ArrayBuffer, topo: ArrayBuffer) {
  const [g, t] = await Promise.all([inflate(geo), inflate(topo)]);
  return decode(M, g, t);
}
