/**
 * Geometry pool in one integer texture. Distant LODs and shadow casters of every species are drawn
 * from it in fixed-size chunks, so all of them share a single instanced draw call.
 */
import { DataTexture, DataUtils, NearestFilter, RGBAIntegerFormat, UnsignedIntType } from 'three';
import type { MergedLod } from './merge';

export const STORE_W = 2048;
/** Triangles per chunk instance. */
export const CHUNK = 128;

export interface StoreRange { start: number; tris: number }

/** Corner order inside one stored quad: two triangles sharing the edge between corners 1 and 2. */
export const QUAD = [0, 1, 2, 2, 1, 3];

/**
 * Regroup triangles into quads of four vertices, so the shared chunk template can be indexed and
 * shade a third fewer vertices. Winding is kept. A triangle without a partner repeats one corner.
 */
export function quadCorners(I: ArrayLike<number>): Uint32Array {
  const n = Math.floor(I.length / 3), out = new Uint32Array(n * 4), used = new Uint8Array(n);
  let o = 0;
  for (let t = 0; t < n; t++) {
    if (used[t]) continue;
    let paired = false;
    for (let u = t + 1; u < n && u <= t + 8 && !paired; u++) {
      if (used[u]) continue;
      for (let e = 0; e < 3 && !paired; e++) {
        const a = I[t * 3 + e], b = I[t * 3 + ((e + 1) % 3)], c = I[t * 3 + ((e + 2) % 3)];
        for (let f = 0; f < 3; f++) {
          if (I[u * 3 + f] !== c || I[u * 3 + ((f + 1) % 3)] !== b) continue;
          out[o] = a; out[o + 1] = b; out[o + 2] = c; out[o + 3] = I[u * 3 + ((f + 2) % 3)];
          used[u] = 1; paired = true;
          break;
        }
      }
    }
    if (!paired) { out[o] = I[t * 3]; out[o + 1] = I[t * 3 + 1]; out[o + 2] = out[o + 3] = I[t * 3 + 2]; }
    o += 4;
  }
  return out.subarray(0, o);
}

const q16 = (v: number) => (Math.max(-32767, Math.min(32767, Math.round(v * 512))) & 0xffff) >>> 0;
const h16 = (v: number) => DataUtils.toHalfFloat(v);

export class GeometryStore {
  private data: Uint32Array;
  private ranges = new Map<MergedLod, StoreRange>();
  readonly texture: DataTexture;
  readonly bytes: number;

  constructor(lods: Iterable<MergedLod>) {
    const list = [...new Set(lods)], corners = list.map((l) => quadCorners(l.index));
    const total = Math.max(1, corners.reduce((n, c) => n + c.length, 0));
    const rows = Math.ceil((total * 2) / STORE_W);
    const D = (this.data = new Uint32Array(rows * STORE_W * 4));
    this.bytes = D.byteLength;
    let v = 0;
    list.forEach((l, li) => {
      const C = corners[li];
      this.ranges.set(l, { start: v, tris: C.length / 2 });
      // Cache the packed words per source vertex.
      const P = new Uint32Array(l.count * 8);
      for (let i = 0; i < l.count; i++) {
        const o = i * 8, a = i * 4;
        P[o] = q16(l.position[i * 3]) | (q16(l.position[i * 3 + 1]) << 16);
        P[o + 1] = q16(l.position[i * 3 + 2]) | ((l.part[a] & 255) << 16) | (l.part[a + 2] << 24) | (l.part[a + 3] << 26);
        P[o + 2] = h16(l.uv[i * 2]) | (h16(l.uv[i * 2 + 1]) << 16);
        P[o + 3] = l.tint[a] | (l.tint[a + 1] << 8) | (l.tint[a + 2] << 16) | (l.tint[a + 3] << 24);
        P[o + 4] = l.wind[a] | (l.wind[a + 1] << 8) | (l.wind[a + 2] << 16) | (l.wind[a + 3] << 24);
        P[o + 5] = (l.normal[a] & 255) | ((l.normal[a + 1] & 255) << 8) | ((l.normal[a + 2] & 255) << 16) | (l.part[a + 1] << 24);
      }
      for (let k = 0; k < C.length; k++, v++) {
        const s = C[k] * 8, d = v * 8;
        for (let j = 0; j < 6; j++) D[d + j] = P[s + j];
      }
    });
    const t = (this.texture = new DataTexture(D, STORE_W, rows, RGBAIntegerFormat, UnsignedIntType));
    t.internalFormat = 'RGBA32UI';
    t.minFilter = t.magFilter = NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  }
  range(l: MergedLod) { return this.ranges.get(l)!; }
  release() { this.data = new Uint32Array(0); (this.texture.image as { data: unknown }).data = null; }
}

export const PULL_GLSL = /* glsl */ `
uniform highp usampler2D vegStore;
attribute vec4 vegI2; // first vertex, vertex count
uvec4 vegWord(int i) { return texelFetch(vegStore, ivec2(i & ${STORE_W - 1}, i >> 11), 0); }
float vegS16(uint u) { return float(int(u << 16) >> 16) / 512.0; }
float vegS8(uint u) { return float(int(u << 24) >> 24) / 127.0; }
vec4 vegU8(uint u) { return vec4(uvec4(u, u >> 8, u >> 16, u >> 24) & 255u) / 255.0; }
`;
