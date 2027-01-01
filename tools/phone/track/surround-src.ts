// Reads the baked phone city and landmark geometry of a track, for offline fitting only.
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { MeshoptDecoder } from 'meshoptimizer';

const ROOT = 'public/__cursor/assets/phone';
const load = (f: string) => { let b = readFileSync(f); if (b[0] === 0x1f && b[1] === 0x8b) b = gunzipSync(b); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

export type Tri = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number) => void;
export interface TreeI { x: number; y: number; z: number; h: number; w: number; bush: boolean }

function lane(src: Uint8Array, at: number, n: number) {
  const o = new Uint16Array(n); let v = 0;
  for (let i = 0; i < n; i++) { const z = src[at + i] | (src[at + n + i] << 8); v = (v + ((z >>> 1) ^ -(z & 1))) & 0xffff; o[i] = v; }
  return o;
}

export const hasCity = (id: string) => existsSync(`${ROOT}/city/${id}.bin`);

/** City file v1: see src/phone/city/format.ts. */
export function readCity(id: string, ground: Tri, solid: Tri, box: number[]): TreeI[] {
  const buf = load(`${ROOT}/city/${id}.bin`), len = new DataView(buf).getUint32(0, true);
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len)));
  if (h.v !== 1) throw new Error(`city v${h.v}`);
  const body = new Uint8Array(buf, 4 + len), trees: TreeI[] = [];
  for (const c of h.chunks) {
    const [sx, , sz, r] = c.s;
    // Stand-ins repeat nearer geometry.
    if (c.from || c.lod === 'near') continue;
    if (sx + r < box[0] || sx - r > box[2] || sz + r < box[1] || sz - r > box[3]) continue;
    const n = c.n, X = lane(body, c.at, n), Y = lane(body, c.at + n * 2, n), Z = lane(body, c.at + n * 4, n), W = lane(body, c.at + n * 6, n);
    const wx = (i: number) => c.o[0] + X[i] * c.q, wy = (i: number) => c.o[1] + Y[i] * c.q, wz = (i: number) => c.o[2] + Z[i] * c.q;
    if (c.kind === 'trees') {
      for (let i = 0; i < n; i++) { const t = W[i] / 100; trees.push({ x: wx(i), y: wy(i), z: wz(i), h: t, w: (t * body[c.at + n * 10 + i]) / 100, bush: c.lod ? c.lod === 'bush' : (c.far ?? 1e9) < 400 }); }
      continue;
    }
    const I = lane(body, c.at + n * 20, c.i), fn = c.kind === 'ground' ? ground : solid;
    for (let i = 0; i < c.i; i += 3) { const a = I[i], b = I[i + 1], d = I[i + 2]; fn(wx(a), wy(a), wz(a), wx(b), wy(b), wz(b), wx(d), wy(d), wz(d)); }
  }
  return trees;
}

/** Landmark files 'PLM1' and 'PLM2': see src/phone/landmarks/format.ts. */
export async function readLandmarks(id: string, fn: Tri) {
  const f = `${ROOT}/landmarks/${id}.bin`;
  if (!existsSync(f)) return;
  const buf = load(f), dv = new DataView(buf), magic = dv.getUint32(0, true);
  if (magic !== 0x314d4c50 && magic !== 0x324d4c50) throw new Error('landmark format');
  const len = dv.getUint32(4, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len))), base = 8 + Math.ceil(len / 4) * 4;
  await MeshoptDecoder.ready;
  const each = (c: { verts: number; indices: number; i: number[]; min: number[]; size: number[] }, src: number[], k: number) => {
    const v = new Uint16Array(c.verts * k), I = c.verts > 65535 ? new Uint32Array(c.indices) : new Uint16Array(c.indices);
    MeshoptDecoder.decodeVertexBuffer(new Uint8Array(v.buffer), c.verts, k * 2, new Uint8Array(buf, base + src[0], src[1]));
    MeshoptDecoder.decodeIndexBuffer(new Uint8Array(I.buffer), c.indices, I.BYTES_PER_ELEMENT, new Uint8Array(buf, base + c.i[0], c.i[1]));
    const P = (i: number, a: number) => c.min[a] + (v[i * k + a] / 65535) * c.size[a];
    for (let i = 0; i < c.indices; i += 3) { const a = I[i], b = I[i + 1], d = I[i + 2]; fn(P(a, 0), P(a, 1), P(a, 2), P(b, 0), P(b, 1), P(b, 2), P(d, 0), P(d, 1), P(d, 2)); }
  };
  for (const c of h.chunks) each(c, c.v, 6);
  for (const set of h.direct ?? []) for (const c of [...set.chunks, ...(set.glass ? [set.glass] : [])]) each(c, c.p, 4);
}
