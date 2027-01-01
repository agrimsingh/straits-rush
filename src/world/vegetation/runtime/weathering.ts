/** Natural irregularity added at runtime: varied growth across a plant and moss and lichen on bark. */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three';

const N = 128;

/** Tileable value noise in 0..1 with `cells` lattice cells across the tile. */
function octave(cells: number, rnd: () => number) {
  const L = Float32Array.from({ length: cells * cells }, rnd), out = new Float32Array(N * N);
  const at = (i: number, j: number) => L[(j % cells) * cells + (i % cells)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x / N) * cells, v = (y / N) * cells, i = Math.floor(u), j = Math.floor(v);
    let fu = u - i, fv = v - j;
    fu = fu * fu * (3 - 2 * fu); fv = fv * fv * (3 - 2 * fv);
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * fu, b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fu;
    out[y * N + x] = a + (b - a) * fv;
  }
  return out;
}

/** Four independent tileable noise channels, each spread over the full byte range. */
export function weatherField(): Uint8Array {
  let s = 0x2545f491;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const out = new Uint8Array(N * N * 4);
  for (let c = 0; c < 4; c++) {
    const F = new Float32Array(N * N);
    for (const [cells, w] of [[c < 2 ? 6 : 12, 0.55], [c < 2 ? 16 : 32, 0.3], [64, 0.15]]) {
      const o = octave(cells, rnd);
      for (let i = 0; i < F.length; i++) F[i] += o[i] * w;
    }
    let lo = 1, hi = 0;
    for (const v of F) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let i = 0; i < F.length; i++) out[i * 4 + c] = Math.round(((F[i] - lo) / (hi - lo)) * 255);
  }
  return out;
}

let tex: DataTexture | null = null;
export function weatherTexture() {
  if (tex) return tex;
  tex = new DataTexture(weatherField(), N, N, RGBAFormat);
  tex.wrapS = tex.wrapT = RepeatWrapping; tex.magFilter = LinearFilter; tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.needsUpdate = true;
  return tex;
}

/** Drapes repeat one segment along a parapet, so the shader varies them in world space. */
export const variesAlongRun = (kind: string) => kind === 'drape';

/** Per-vertex fields, evaluated on the rest pose in world space so they hold still in the wind. */
export const GROWTH_GLSL = /* glsl */ `
// Slow variation across a plant in 0..1: neighbouring sprays differ in tone and sheen.
float vegVary(vec3 p) {
  p = mod(p, 628.3185);
  return clamp(0.5 + 0.3 * sin(p.x * 1.7 + sin(p.z * 1.3) * 2.0 + p.y * 0.9) + 0.24 * sin(p.z * 3.1 - p.y * 2.3 + sin(p.x * 2.1)), 0.0, 1.0);
}
// Cooler and yellower growth around a neutral mean.
vec3 vegGrowthTint(float v) {
  return mix(vec3(0.93, 0.96, 1.04), vec3(1.07, 1.04, 0.96), v);
}
// A few centimetres of uneven growth along hedges and beds.
vec3 vegUneven(vec3 root, vec3 rel) {
  vec2 q = mod(root.xz + rel.xz, 628.3185);
  float h = clamp(rel.y / 0.8, 0.0, 1.0);
  float a = sin(q.x * 1.9 + q.y * 1.3) * 0.6 + sin(q.y * 4.3 - q.x * 3.1 + 1.0) * 0.4;
  float b = sin(q.x * 2.7 - q.y * 2.1 + rel.y * 3.0), c = sin(q.y * 3.3 + q.x * 1.1 - rel.y * 2.0);
  return vec3(b * 0.035, a * 0.045, c * 0.035) * h;
}
// Smooth noise in -1..1.
float vegNoise2(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(vegHash(i), vegHash(i + vec2(1.0, 0.0)), f.x), mix(vegHash(i + vec2(0.0, 1.0)), vegHash(i + 1.0), f.x), f.y) * 2.0 - 1.0;
}
// Growth along a run of repeated segments, sampled in world space so it carries across joints and never repeats
// with the segments. x: vigour over several metres. y: vigour of single plants. z: warmth of the foliage.
vec3 vegRun(vec2 w) {
  w += 8192.0;
  return vec3(vegNoise2(w / 9.0), vegNoise2(w / 2.2 + 31.0), vegNoise2(w / 6.0 + 77.0));
}
// Drapes hang from y = 0. The model is an even band; this field shortens most of it and leaves uneven spills.
float vegDrapeLift(vec3 g, float y) {
  float spill = smoothstep(-0.35, 0.5, g.y + g.z * 0.5 + g.x * 0.3);
  return y * (y < 0.0 ? mix(-0.4, 0.0, spill) : g.x * 0.4 + g.y * 0.3);
}
vec3 vegRunTint(vec3 g) {
  return (1.0 + (g.x * 0.16 + g.y * 0.12)) * vec3(1.0 + g.z * 0.14, 1.0 + g.z * 0.03, 1.0 - g.z * 0.14);
}
// Moss gathers near the foot of a trunk and on the upper side of limbs.
float vegMoss(float h, float up) { return clamp((1.0 - smoothstep(0.2, 2.2, h)) * 0.8 + smoothstep(0.2, 0.8, up) * 0.6, 0.0, 1.0); }
`;

/** Per-pixel bark weathering. `p` is the world position, `w` the amounts of moss and lichen, `d` the distance. */
export const BARK_GLSL = /* glsl */ `
uniform sampler2D vegWeather;
vec3 vegBark(vec3 c, vec3 p, vec2 w, float d) {
  vec4 n = textureLod(vegWeather, vec2(p.x + p.z * 0.7, p.y + p.z * 0.4) * vec2(0.8, 0.55), max(log2(d * 0.1), 0.0));
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // The bark's own relief breaks up the edges of each patch.
  float relief = clamp(l * 5.0, 0.0, 1.0) - 0.5;
  float moss = smoothstep(0.6, 0.78, n.r * 0.6 + n.a * 0.15 + w.x * 0.4 - relief * 0.1) * smoothstep(0.0, 0.2, w.x);
  float lichen = smoothstep(0.66, 0.72, n.g * 0.6 + n.b * 0.4 + relief * 0.06) * w.y;
  c = mix(c, l * vec3(0.86, 1.12, 0.62), moss * 0.45);
  return mix(c, max(l * 1.5, 0.12) * vec3(0.97, 1.03, 0.9) * (0.8 + 0.4 * n.a), lichen * 0.4);
}
`;
