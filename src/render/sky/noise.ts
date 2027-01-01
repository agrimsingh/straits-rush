import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NearestFilter, RedFormat, RepeatWrapping, RGBAFormat, UnsignedByteType, WebGL3DRenderTarget, WebGLRenderTarget } from 'three';
import type { WebGLRenderer } from 'three';
import { Pass } from './gpu';

const HASH = /* glsl */ `
vec3 h3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float worley3(vec3 p, float f) {
  vec3 q = p * f, i = floor(q), u = fract(q);
  float d = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(x, y, z);
    vec3 c = o + h3(mod(i + o, f) + f * 7.0) - u;
    d = min(d, dot(c, c));
  }
  return 1.0 - sqrt(d);
}
float gnoise3(vec3 p, float f) {
  vec3 q = p * f, i = floor(q), u = fract(q);
  vec3 w = u * u * u * (u * (u * 6.0 - 15.0) + 10.0);
  #define G(o) dot(h3(mod(i + o, f) + 31.0) * 2.0 - 1.0, u - o)
  return mix(mix(mix(G(vec3(0,0,0)), G(vec3(1,0,0)), w.x), mix(G(vec3(0,1,0)), G(vec3(1,1,0)), w.x), w.y),
             mix(mix(G(vec3(0,0,1)), G(vec3(1,0,1)), w.x), mix(G(vec3(0,1,1)), G(vec3(1,1,1)), w.x), w.y), w.z);
}`;

// R billowy Perlin-Worley body, G mid lobes, B fine lobes, A fbm.
const VOL = /* glsl */ `
precision highp float;
in vec2 vUv; out vec4 o; uniform float uZ;
${HASH}
float wfbm(vec3 p, float f) { return worley3(p, f) * 0.6 + worley3(p, f * 2.0) * 0.28 + worley3(p, f * 4.0) * 0.12; }
float norm(float w) { return clamp((w - 0.28) * 1.9, 0.0, 1.0); }
void main() {
  vec3 p = vec3(vUv, uZ);
  float n = gnoise3(p, 4.0) + 0.5 * gnoise3(p, 8.0) + 0.25 * gnoise3(p, 16.0);
  n = clamp(n * 1.0 + 0.5, 0.0, 1.0);
  float w = norm(wfbm(p, 4.0));
  float pw = clamp(mix(n, w, 0.55) * 1.15 - 0.07, 0.0, 1.0);
  float w1 = norm(wfbm(p + 0.21, 8.0));
  float w2 = norm(worley3(p, 16.0) * 0.65 + worley3(p, 32.0) * 0.35);
  float n2 = clamp(0.5 + 0.9 * (gnoise3(p + 0.37, 8.0) + 0.5 * gnoise3(p, 16.0) + 0.3 * gnoise3(p + 0.1, 32.0)), 0.0, 1.0);
  o = vec4(pw, w1, w2, n2);
}`;

const MAP = /* glsl */ `
precision highp float;
in vec2 vUv; out vec4 o;
${HASH}
float n2(vec2 p, float f, float seed) { return gnoise3(vec3(p, (seed + 0.5) / f), f); }
float fbm(vec2 p, float f, float seed) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * n2(p, f, seed + 0.37 * float(i)); f *= 2.0; a *= 0.52; }
  return clamp(0.5 + s * 1.5, 0.0, 1.0);
}
// Overlapping cells of mixed size; each returns a dome-shaped height.
float cells(vec2 p, float f, float seed, float keep) {
  vec2 q = p * f, i = floor(q), u = fract(q);
  float r = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    vec2 c = vec2(x, y);
    vec3 h = h3(vec3(mod(i + c, f), seed));
    vec3 g = h3(vec3(mod(i + c, f), seed + 11.0));
    if (g.y > keep) continue;
    float rad = mix(0.35, 0.75, g.x);
    vec2 v = (c + h.xy - u);
    v.x *= mix(0.8, 1.25, g.z);
    float d2 = dot(v, v) / (rad * rad);
    r = max(r, sqrt(max(1.0 - d2, 0.0)) * mix(0.6, 1.0, h.z));
  }
  return r;
}
void main() {
  vec2 p = vUv;
  vec2 warp = vec2(fbm(p, 8.0, 3.0), fbm(p, 8.0, 9.0)) - 0.5;
  vec2 q = p + warp * 0.035;
  float big = fbm(p, 5.0, 1.0);
  float c1 = cells(q, 22.0, 5.0, 0.65);
  float c2 = cells(q + 0.3, 36.0, 17.0, 0.65);
  float c3 = cells(q + 0.6, 56.0, 23.0, 0.6);
  float det = fbm(q, 32.0, 4.0);
  float cov = max(c1, max(c2 * 0.85, c3 * 0.7));
  cov = clamp(cov * (0.65 + 0.75 * big) + (det - 0.5) * 0.35 * smoothstep(0.0, 0.3, cov), 0.0, 1.0);
  float tower = 0.0;
  {
    float f = 8.0; vec2 qq = q * f, i = floor(qq), u = fract(qq);
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
      vec2 c = vec2(x, y);
      vec3 h = h3(vec3(mod(i + c, f), 71.0));
      if (h.z < 0.6) continue;
      float strength = 0.6 + 0.4 * fract(h.z * 7.3);
      for (int k = 0; k < 5; k++) {
        vec3 g = h3(vec3(mod(i + c, f), 90.0 + float(k)));
        vec2 ctr = c + 0.3 + 0.4 * h.xy + (k == 0 ? vec2(0.0) : (g.xy - 0.5) * 0.6);
        float rad = k == 0 ? 0.4 : 0.2 + 0.1 * g.z;
        float hh = strength * (k == 0 ? 1.0 : 0.4 + 0.45 * g.z);
        float rr = length(ctr - u) / rad;
        tower = max(tower, hh * sqrt(max(1.0 - rr * rr, 0.0)));
      }
    }
  }
  o = vec4(cov, tower, fbm(p, 6.0, 21.0), fbm(p, 16.0, 33.0));
}`;

/** Tileable blue-noise mask by incremental farthest-point (approximate void filling). */
export function blueNoise(n = 64): Uint8Array {
  const N = n * n, en = new Float32Array(N);
  const R = 4, W = 2 * R + 1, ker = new Float32Array(W * W);
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) ker[(y + R) * W + x + R] = Math.exp(-(x * x + y * y) / (2 * 1.9 * 1.9));
  let seed = 12345;
  for (let i = 0; i < N; i++) { seed = (seed * 16807) % 2147483647; en[i] = (seed / 2147483647) * 1e-3; }
  const out = new Uint8Array(N);
  for (let k = 0; k < N; k++) {
    let best = 0, bv = Infinity;
    for (let i = 0; i < N; i++) if (en[i]! < bv) { bv = en[i]!; best = i; }
    out[best] = Math.floor((k * 256) / N);
    const bx = best % n, by = (best / n) | 0;
    for (let y = -R; y <= R; y++) {
      const row = ((by + y) & (n - 1)) * n;
      for (let x = -R; x <= R; x++) en[row + ((bx + x) & (n - 1))]! += ker[(y + R) * W + x + R]!;
    }
    en[best] = Infinity;
  }
  return out;
}

export interface CloudNoise { volume: WebGL3DRenderTarget; map: WebGLRenderTarget; blue: DataTexture; dispose(): void }

export function createCloudNoise(r: WebGLRenderer, size = 96): CloudNoise {
  const N = size;
  const volume = new WebGL3DRenderTarget(N, N, N, { format: RGBAFormat, type: UnsignedByteType, depthBuffer: false });
  const vt = volume.texture;
  vt.minFilter = vt.magFilter = LinearFilter;
  vt.wrapS = vt.wrapT = vt.wrapR = RepeatWrapping;
  vt.generateMipmaps = false;
  const vp = new Pass(VOL, { uZ: { value: 0 } });
  for (let z = 0; z < N; z++) { vp.uniforms.uZ.value = (z + 0.5) / N; vp.render(r, volume, z); }
  vp.dispose();

  const map = new WebGLRenderTarget(1024, 1024, {
    format: RGBAFormat, type: UnsignedByteType, depthBuffer: false, generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping,
  });
  const mp = new Pass(MAP, {});
  mp.render(r, map);
  mp.dispose();

  const blue = new DataTexture(blueNoise(64), 64, 64, RedFormat, UnsignedByteType);
  blue.minFilter = blue.magFilter = NearestFilter;
  blue.wrapS = blue.wrapT = RepeatWrapping;
  blue.needsUpdate = true;
  return { volume, map, blue, dispose() { volume.dispose(); map.dispose(); blue.dispose(); } };
}
