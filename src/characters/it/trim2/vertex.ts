/**
 * One vertex of a fitted pedestrian in 16 bytes, half of what it took. Node-safe.
 *  x: position x, y (16 bits each, 1/8192 m)      y: position z, octahedral normal (8 + 8 bits)
 *  z: texture coordinate (16 + 16 bits), or a prop's colour
 *  w: bones (5 + 5 bits), weight (8), occlusion (8), prop mode (4)
 */

export const SCALE = 8192;
const q16 = (v: number) => Math.max(0, Math.min(65535, Math.round(v * SCALE) + 32768));
const q8 = (v: number) => Math.max(0, Math.min(255, Math.round((v * 0.5 + 0.5) * 255)));
const sgn = (v: number) => (v >= 0 ? 1 : -1);

export function packVertex(W: Uint32Array, i: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, ao: number, tex: number, a: number, b: number, w: number, mode: number) {
  const l = Math.abs(nx) + Math.abs(ny) + Math.abs(nz) || 1;
  let u = nx / l, v = ny / l;
  if (nz < 0) { const t = u; u = (1 - Math.abs(v)) * sgn(t); v = (1 - Math.abs(t)) * sgn(v); }
  const o = i * 4;
  W[o] = (q16(x) | (q16(y) << 16)) >>> 0;
  W[o + 1] = (q16(z) | (q8(u) << 16) | (q8(v) << 24)) >>> 0;
  W[o + 2] = tex >>> 0;
  W[o + 3] = ((a & 31) | ((b & 31) << 5) | ((w & 255) << 10) | ((ao & 255) << 18) | ((mode & 15) << 26)) >>> 0;
}

/** Reads vertex `w` into p, n, ao, ba, bb, wt, mode and tex. */
export const UNPACK = /* glsl */ `
vec3 pfOct(vec2 e) {
  vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  return normalize(n);
}
`;
export const UNPACK_BODY = /* glsl */ `
  uvec4 A = texelFetch(pfVerts, ivec2(w & 2047, w >> 11), 0);
  vec3 p = (vec3(uvec3(A.x & 65535u, A.x >> 16, A.y & 65535u)) - 32768.0) / ${SCALE}.0;
  vec3 n = pfOct(vec2(uvec2((A.y >> 16) & 255u, A.y >> 24)) / 255.0 * 2.0 - 1.0);
  int ba = int(A.w & 31u), bb = int((A.w >> 5) & 31u);
  float wt = float((A.w >> 10) & 255u) / 255.0, mode = float((A.w >> 26) & 15u);
`;

/** Reads back the position, normal and texture coordinate of vertex `i`. */
export function readVertex(W: Uint32Array, i: number, pos: Float32Array, p: number, nrm: Float32Array, n: number) {
  const o = i * 4, X = W[o]!, Y = W[o + 1]!, Z = W[o + 2]!;
  pos[p] = ((X & 65535) - 32768) / SCALE; pos[p + 1] = ((X >>> 16) - 32768) / SCALE; pos[p + 2] = ((Y & 65535) - 32768) / SCALE;
  let x = ((Y >>> 16) & 255) / 127.5 - 1, y = (Y >>> 24) / 127.5 - 1;
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) { const t = x; x = (1 - Math.abs(y)) * sgn(t); y = (1 - Math.abs(t)) * sgn(y); }
  const l = Math.hypot(x, y, z) || 1;
  nrm[n] = x / l; nrm[n + 1] = y / l; nrm[n + 2] = z / l; nrm[n + 3] = (Z & 65535) / 65535; nrm[n + 4] = (Z >>> 16) / 65535;
}
