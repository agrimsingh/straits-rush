// One asphalt and paint look for the floodlit fixtures and fixtures2 runs. The grain texture is generated in code.
import * as THREE from 'three';

const N = 512;
/** Metres covered by one repeat of the grain texture: 4 mm a texel. */
const SPAN = 2.048;

let shared: THREE.DataTexture | null = null;
/** R grain, G paint chips, B a second grain, A broad wear. Seamless, each centred on 0.5. */
export function roadTexture(): THREE.DataTexture {
  if (shared) return shared;
  let seed = 0x2f6b1d;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const M = N - 1;
  /** Stones of 6–18 mm packed in binder. */
  const stones = (count: number) => {
    const f = new Float32Array(N * N).fill(-0.6);
    for (let i = 0; i < count; i++) {
      const cx = rnd() * N, cy = rnd() * N, r = 0.8 + rnd() * rnd() * 1.6, v = (rnd() - 0.35) * 2, R = Math.ceil(r + 1);
      for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
        const px = Math.floor(cx) + x, py = Math.floor(cy) + y, k = Math.min(1, Math.max(0, r + 0.5 - Math.hypot(px - cx, py - cy)));
        if (k > 0) { const o = (py & M) * N + (px & M); f[o] += (v - f[o]) * k; }
      }
    }
    return f;
  };
  /** Seamless value noise with `cells` cells across. */
  const noise = (cells: number) => {
    const g = Float32Array.from({ length: cells * cells }, rnd), f = new Float32Array(N * N), k = cells / N;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x * k, v = y * k, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, A = a * a * (3 - 2 * a), B = b * b * (3 - 2 * b);
      const i1 = (i + 1) % cells, j0 = j * cells, j1 = ((j + 1) % cells) * cells;
      f[y * N + x] = (g[j0 + i] * (1 - A) + g[j0 + i1] * A) * (1 - B) + (g[j1 + i] * (1 - A) + g[j1 + i1] * A) * B;
    }
    return f;
  };
  const sum = (...l: [Float32Array, number][]) => { const f = new Float32Array(N * N); for (const [a, w] of l) for (let i = 0; i < f.length; i++) f[i] += a[i] * w; return f; };
  const grain = stones(70000);
  const ch = [grain, sum([noise(32), 0.6], [noise(96), 0.8], [noise(192), 0.7], [grain, 0.25]), stones(60000), sum([noise(4), 1], [noise(8), 0.6], [noise(16), 0.3])];
  const out = new Uint8Array(N * N * 4);
  ch.forEach((f, c) => {
    let m = 0, q = 0; for (const v of f) { m += v; q += v * v; }
    m /= f.length; const sd = Math.sqrt(q / f.length - m * m);
    for (let i = 0; i < f.length; i++) out[i * 4 + c] = Math.max(0, Math.min(255, Math.round(127.5 + ((f[i] - m) / sd) * 40)));
  });
  const t = new THREE.DataTexture(out, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return (shared = t);
}
export const roadUniform = () => ({ nrTex: { value: roadTexture() } });

export const ROAD_PARS = /* glsl */ `
#ifndef NR_ROAD
#define NR_ROAD
uniform sampler2D nrTex;
// Colours as multiples of the asphalt's albedo.
const vec3 NR_TINT = vec3(0.99, 1.0, 1.01);
const vec3 NR_WHITE = vec3(3.8, 3.8, 3.7), NR_YELLOW = vec3(3.8, 2.7, 0.8), NR_RED = vec3(2.0, 0.6, 0.53), NR_EDGE = vec3(3.4, 2.6, 1.05);
float nrG = 0.0, nrChip = 0.0, nrWear = 0.0, nrFar = 0.0, nrWheel = 0.0, nrFresh = 0.0, nrRub = 0.0, nrBase = 0.1, nrSt = 0.0, nrOpen = 1.0;
vec2 nrP = vec2(0.0), nrAA = vec2(0.01);
float nrH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float nrN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(nrH(i), nrH(i + vec2(1.0, 0.0)), f.x), mix(nrH(i + vec2(0.0, 1.0)), nrH(i + 1.0), f.x), f.y); }
float nrBand(float d, float hw, float aa) { return clamp((min(d + aa, hw) - max(d - aa, -hw)) / (2.0 * aa), 0.0, 1.0); }
vec4 nrS(vec2 p, vec2 a, vec2 b) { return (textureGrad(nrTex, p, a, b) - 0.5) * 6.4; }

// Soft streaks drawn out along the road, about 0 mean and unit spread. w is their width in metres.
float nrStreak(vec2 p, float w, float len, float seed) {
  float k = 1.0 - smoothstep(w * 0.5, w * 1.5, nrAA.x);
  return (nrN(vec2(p.x / w + seed, p.y / len + seed * 1.7)) - 0.5) * 4.5 * k;
}
// A few soft tyre traces: pairs of bands that wander and fade along the road.
float nrTraces(vec2 p) {
  float t = 0.0;
  for (int i = 0; i < 2; i++) {
    float k = float(i) * 17.0, pitch = 3.3 + float(i) * 1.1;
    float x = p.x + (nrN(vec2(p.y / 35.0, k + 2.0)) - 0.5) * 1.6 + k, id = floor(x / pitch);
    float q = (abs((x / pitch - id - 0.5) * pitch) - 0.75) / 0.36;
    t += exp(-q * q) * smoothstep(0.25, 0.7, nrN(vec2(p.y / 28.0, id * 3.1 + k)));
  }
  return t;
}

// Sets up the surface at route point p and returns the asphalt's albedo.
vec3 nrAsphalt(vec2 p, vec2 dx, vec2 dy, float line, float base) {
  nrP = p; nrBase = base;
  nrAA = max((abs(dx) + abs(dy)) * 0.75, vec2(0.003));
  // Limit anisotropy so grazing views keep isotropic grit.
  float la = length(dx), lb = length(dy), fp = sqrt(la * lb), cap = max(la, lb) / 2.5;
  vec2 a = dx * max(1.0, cap / max(la, 1e-6)), b = dy * max(1.0, cap / max(lb, 1e-6));
  const float F = 1.0 / ${SPAN};
  const mat2 T = mat2(0.8, 0.6, -0.6, 0.8);
  vec4 t1 = nrS(p * F, a * F, b * F), t2 = nrS(T * p * F * 0.71 + 0.37, T * a * F * 0.71, T * b * F * 0.71);
  nrFar = smoothstep(0.03, 0.2, fp);
  nrG = (t1.r + t2.b) * 0.7;
  nrChip = t1.g * 0.75 + t2.g * 0.65;
  nrWear = nrS(p * vec2(1.0 / 7.0, 1.0 / 19.0), dx / 7.0, dy / 7.0).a;
  // Rubber on the racing line: a broad soft band with gentler lengthwise variation inside it.
  float drift = (nrN(vec2(p.y / 30.0, 9.0)) - 0.5) * 0.8, rq = (p.x - line - drift) / 2.2;
  nrSt = nrStreak(p, 0.4, 24.0, 1.0) * 0.75 + nrStreak(p, 0.18, 14.0, 5.0) * 0.4;
  nrRub = exp(-rq * rq) * (0.75 + 0.5 * nrN(vec2(p.y / 40.0, 3.0)));
  float long_ = nrStreak(p, 1.1, 60.0, 13.0) * 0.75 + nrStreak(p, 0.45, 35.0, 21.0) * 0.4;
  float tone = (1.0 + 0.06 * long_) * (1.0 - clamp(nrRub * (0.18 + 0.06 * nrSt), 0.0, 0.32));
  // Wear off the lanes. nrLane() swaps it for the lanes' own.
  nrOpen = 1.07 - 0.15 * min(nrTraces(p), 1.2) * (1.0 + 0.2 * nrSt);
  return NR_TINT * base * 1.02 * (1.0 + nrG * 0.1) * tone * nrOpen;
}
// Relative grain, for hosts that pass it on.
float nrGrain() { return nrG * 0.1; }

// Tone of the asphalt inside a lane. lc: metres from the lane centre; id: lane index; lw: lane width; w: fade at the lane's ends.
float nrLane(float lc, float id, float lw, float w) {
  float s = nrP.y, tone = 1.0;
  // Surfacing laid in strips, each strip a slightly different age.
  float seg = floor((s + id * 37.0) / 90.0);
  tone *= 1.03 + 0.07 * nrH(vec2(seg, id + 11.0));
  // Occasional full-width repair with square ends.
  float cell = floor(s / 70.0), h = nrH(vec2(cell, id + 5.0));
  nrFresh = 0.0;
  if (h < 0.22) {
    float len = 5.0 + h * 60.0, c0 = cell * 70.0 + 20.0 + fract(h * 91.0) * 30.0;
    nrFresh = nrBand(s - c0, len * 0.5, nrAA.y) * nrBand(lc, lw * 0.5 - 0.05, nrAA.x);
    tone *= 1.0 - nrFresh * (0.16 + nrG * 0.04);
  }
  // Two soft wheel paths.
  float wq = (abs(lc + (nrN(vec2(s / 25.0, id)) - 0.5) * 0.3) - 0.8) / 0.45;
  nrWheel = exp(-wq * wq) * (0.6 + 0.6 * nrN(vec2(s / 30.0, id + 7.0)));
  tone *= 1.0 - 0.16 * nrWheel * (1.0 + 0.2 * nrSt) * (1.0 - 0.6 * nrFresh);
  // A faint seam beside some lane lines.
  float side = lc > 0.0 ? 1.0 : -1.0, k = id + side * 0.5;
  if (nrH(vec2(floor(s / 45.0), k + 20.0)) < 0.16) {
    float o = abs(lc) - (lw * 0.5 - 0.28) + (nrN(vec2(s * 0.7, k)) - 0.5) * 0.04;
    tone *= 1.0 - 0.16 * nrBand(o, 0.007, nrAA.x) * sin(3.1416 * fract(s / 45.0));
  }
  nrWheel *= w; nrFresh *= w;
  return mix(1.0, tone / nrOpen, w);
}
// Share of paint left here. Most markings are sound; a few are abraded, most of all in wheel paths.
float nrKeep() {
  float pick = nrN(vec2(nrP.x / 0.9, nrP.y / 7.0));
  float worn = smoothstep(0.55, 0.9, pick) * 0.7 + 0.25 * nrWheel + 0.3 * nrRub + 0.06 * max(nrWear, 0.0);
  worn *= 1.0 - nrFresh;
  float loss = clamp(0.05 + worn * 0.4, 0.0, 0.45);
  float near = 0.3 + 0.7 * smoothstep(-2.3, -1.1, nrChip - worn * 2.2);
  return mix(near, 1.0 - loss, nrFar) * (0.95 - 0.1 * nrRub);
}
vec3 nrPaint(vec3 c) { return c * nrBase * (1.0 + nrG * 0.04); }
#endif
`;
