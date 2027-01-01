/** Bodies written by tools/characters/it/pedfit/bake.py. Node-safe. */

export const PACK = 'characters/footing.pack.bin';

export type Kind = 'office' | 'casual' | 'senior' | 'kit' | 'staff';

export interface Person {
  id: string; sex: 'm' | 'f'; group: string; kind: Kind; extras: string[];
  /** Stature in metres, and height of the mesh in bind space. */
  h: number; height: number;
  /** How far the shoulders sit outside the canonical ones. */
  shoulder: number;
  /** Hem height of a skirt in bind space, 0 without one. */
  hem: number;
  v: [number, number]; lods: [number, number][];
  top: number; bottom: number; skin: number; hair: number; shoe: number; bag: number;
  topLin: [number, number, number];
  sleeve: number; legs: number; plain: number;
}

export interface Manifest { v: number; size: [number, number]; vertices: number; indices: number; tris: number[]; people: Person[] }

export interface Geometry { pos: Float32Array; uv: Float32Array; nrm: Int8Array; skin: Uint8Array; index: Uint16Array;
  /** 8 and up marks a vertex of a body resting on the ground, and how far it wins over the grass. */
  mode?: Uint8Array }

function unplane(b: Uint8Array, at: number, n: number, cols: number, out: Float32Array | Uint16Array, k: number[]) {
  const len = n * cols;
  for (let c = 0; c < cols; c++) {
    let v = 0;
    for (let i = 0, q = at + c * n; i < n; i++, q++) {
      v += ((b[q]! | (b[q + len]! << 8)) << 16) >> 16;
      out[i * cols + c] = v * k[c]!;
    }
  }
}

export async function decode(m: Manifest, bin: ArrayBuffer): Promise<Geometry> {
  const raw = new Uint8Array(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  const nv = m.vertices, ni = m.indices;
  if (raw.length !== nv * 17 + ni * 2) throw new Error('pedfit.bin does not match its manifest');
  const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), index = new Uint16Array(ni);
  const nrm = new Int8Array(nv * 4), skin = new Uint8Array(nv * 3);
  unplane(raw, 0, nv, 3, pos, [1 / 2000, 1 / 2000, 1 / 2000]);
  unplane(raw, nv * 6, nv, 2, uv, [1 / (m.size[0] * 4), 1 / (m.size[1] * 4)]);
  unplane(raw, nv * 10, ni, 1, index, [1]);
  const o = nv * 10 + ni * 2, s = new Int8Array(raw.buffer, o, nv * 4);
  for (let c = 0; c < 4; c++) for (let i = 0; i < nv; i++) nrm[i * 4 + c] = s[c * nv + i]!;
  for (let c = 0; c < 3; c++) for (let i = 0; i < nv; i++) skin[i * 3 + c] = raw[o + nv * 4 + c * nv + i]!;
  return { pos, uv, nrm, skin, index };
}
