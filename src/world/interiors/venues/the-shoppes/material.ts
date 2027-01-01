import * as THREE from 'three';
import { Rng } from '../../../../core/rng';
import { bindSharedUniforms, extendMaterial, fogGlsl, inject, SR_GLSL } from '../../../../render/lighting/shared';
import { BAKED } from '../../../../render/materials/baked';
import { textureSet } from '../../../../render/materials/textures';
import { wearGlsl, wearUniforms } from '../../../../render/materials/wear';
import { PAIRS } from './collide';
import * as L from './layout';

const f = (v: number) => v.toFixed(4);
export const PLAN = { x0: -18, z0: -2, w: 36, h: 134, nx: 144, nz: 536 };

/** Tileable noise: r broad fbm, g vein-cut stone streaked along u, b fine grain, a cloud detail. */
export function* noiseSteps(): Generator<void, THREE.DataTexture> {
  const N = 512, rng = new Rng('shoppes-noise'), out = new Uint8Array(N * N * 4);
  const G = Float32Array.from({ length: 64 * 64 }, () => rng.next());
  const noise = (x: number, y: number, n: number, seed: number) => {
    const fx = x * n, fy = y * n, i = Math.floor(fx), j = Math.floor(fy); let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const at = (a: number, b: number) => G[(((((b % n) + n) % n) + seed * 7) & 63) * 64 + (((((a % n) + n) % n) + seed * 13) & 63)];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
  const fbm = (x: number, y: number, n: number, o: number, seed: number) => { let s = 0, w = 0.5, t = 0; for (let k = 0; k < o; k++) { s += w * noise(x, y, n << k, seed + k); t += w; w *= 0.5; } return s / t; };
  const c8 = (v: number) => Math.max(0, Math.min(255, v * 255));
  // precomputed fields for speed
  function* field(n: number, o: number, seed: number) {
    const f = new Float32Array(N * N);
    for (let y = 0; y < N; y++) { for (let x = 0; x < N; x++) f[y * N + x] = fbm(x / N, y / N, n, o, seed); if (y % 12 === 11) yield; }
    return f;
  }
  const A = yield* field(4, 4, 1), B = yield* field(8, 3, 9), C = yield* field(32, 2, 20), D = yield* field(16, 3, 30);
  const H = new Uint8Array(4096).map(() => rng.next() * 255);
  // bedding of vein-cut stone: layered 1D profiles that drift slowly along the slab
  const bed = (n: number) => Float32Array.from({ length: n }, () => rng.next());
  const prof = (p: Float32Array, v: number) => { const n = p.length, x = (((v % 1) + 1) % 1) * n, i = Math.floor(x) % n; let t = x - Math.floor(x); t = t * t * (3 - 2 * t); return p[i] * (1 - t) + p[(i + 1) % n] * t; };
  const L1 = bed(14), L2 = bed(70), L3 = bed(220), L4 = bed(40);
  for (let y = 0; y < N; y++) { if (y % 16 === 15) yield; for (let x = 0; x < N; x++) {
    const k = y * N + x, u = x / N, v = y / N;
    const w = v + (A[k] - 0.5) * 0.05 + (D[k] - 0.5) * 0.012 + (C[k] - 0.5) * 0.004;
    // streaks fade in and out along their length
    const along = Math.min(1, Math.max(0, (A[((y * 4) % N) * N + x] - 0.3) * 2.5)), fade = Math.min(1, Math.max(0, (noise(u, v, 8, 44) - 0.3) * 2.5));
    const fine = prof(L3, w), mid = prof(L2, w + 0.3), hair = Math.pow(1 - Math.abs(prof(L4, w) * 2 - 1), 18);
    const g = 0.5 + (prof(L1, w) - 0.5) * 0.2 + (mid - 0.5) * 0.25 * along + (fine - 0.5) * 0.28 * (0.2 + fade) + (D[k] - 0.5) * 0.3 + (C[k] - 0.5) * 0.3 + hair * 0.3 * fade;
    out[k * 4] = c8((A[k] - 0.5) * 2.2 + 0.5);
    out[k * 4 + 1] = c8(g);
    out[k * 4 + 2] = c8((C[k] - 0.5) * 2 + 0.5 + (H[(k * 31) & 4095] / 255 - 0.5) * 0.15);
    out[k * 4 + 3] = c8((B[k] * 0.65 + D[k] * 0.35 - 0.5) * 2.4 + 0.5);
  } }
  const t = new THREE.DataTexture(out, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** Occluder on a floor: a disc, or a rectangle when `rz` is set. */
export interface Blob { x: number; z: number; r: number; rz?: number; level: 0 | 1 }
/** Plan masks: r solid deck, g escalator height, b/a occlusion on the lower/upper floor. */
export function* planSteps(blobs: Blob[]): Generator<void, THREE.DataTexture> {
  const { x0, z0, w, h, nx, nz } = PLAN, d = new Uint8Array(nx * nz * 4);
  for (let j = 0; j < nz; j++) { if (j % 24 === 23) yield; for (let i = 0; i < nx; i++) {
    const x = x0 + ((i + 0.5) / nx) * w, z = z0 + ((j + 0.5) / nz) * h, k = (j * nx + i) * 4;
    const vd = L.voidDepth(x, z);
    d[k] = Math.max(0, Math.min(255, 128 - vd * 300));
    let eh = 0, near = 9;
    for (const p of PAIRS) {
      const s = L.escS(p.e, z), dx = Math.abs(x - p.cx) - L.ESC_HALF;
      if (s > 0 && s < L.ELEN && dx < 0) eh = (L.escY(s) - L.F0 + 0.3) / 6;
      const dz = Math.max(0, -s, s - L.UNDER);
      near = Math.min(near, Math.hypot(Math.max(0, dx), dz + (s < 0 ? 0.5 : 0)));
    }
    d[k + 1] = Math.min(255, eh * 255);
    const wallD = Math.min(x - L.FC, L.FV - x, (z - L.frontZ(x)) * 0.85, L.backZ(x) - z);
    const edge = (v: number) => 0.3 + 0.7 * (1 - Math.exp(-Math.max(0, v) / 0.7));
    const inShop = x < L.FC || x > L.FV;
    d[k + 2] = 255 * (inShop ? 1 : edge(wallD) * edge(near + 0.15));
    d[k + 3] = 255 * (z < L.GALLERY_END && x > L.FV ? edge(Math.min(L.GALLERY_X - x, L.GALLERY_END - z)) : inShop ? 1 : edge(wallD));
  } }
  let nb = 0;
  for (const b of blobs) {
    if (++nb % 20 === 0) yield;
    const rz = b.rz ?? b.r, R = b.r + 0.8, Rz = rz + 0.8, c = b.level ? 3 : 2;
    for (let j = Math.floor(((b.z - Rz - z0) / h) * nz); j <= ((b.z + Rz - z0) / h) * nz; j++) for (let i = Math.floor(((b.x - R - x0) / w) * nx); i <= ((b.x + R - x0) / w) * nx; i++) {
      if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
      const dx = Math.abs(x0 + ((i + 0.5) / nx) * w - b.x), dz = Math.abs(z0 + ((j + 0.5) / nz) * h - b.z);
      const dist = b.rz === undefined ? Math.hypot(dx, dz) - b.r : Math.hypot(Math.max(0, dx - b.r), Math.max(0, dz - rz));
      const k = (j * nx + i) * 4 + c;
      d[k] = Math.min(d[k], 255 * (0.25 + 0.75 * (1 - Math.exp(-Math.max(0, dist) / 0.3))));
    }
  }
  const t = new THREE.DataTexture(d, nx, nz);
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** Baked deck distances over the plan: r voidDepth(), g distance outside the third-floor slab. */
export function* deckSteps(): Generator<void, THREE.DataTexture> {
  const { x0, z0, w, h, nx, nz } = PLAN, d = new Uint8Array(nx * nz * 2), c8 = (v: number) => Math.round(Math.max(0, Math.min(255, (v + 6) * 20)));
  for (let j = 0; j < nz; j++) { if (j % 48 === 47) yield; const z = z0 + ((j + 0.5) / nz) * h, e2 = L.edge2(z); for (let i = 0; i < nx; i++) {
    const x = x0 + ((i + 0.5) / nx) * w, k = (j * nx + i) * 2;
    d[k] = c8(L.voidDepth(x, z)); d[k + 1] = c8(x - e2);
  } }
  const t = new THREE.DataTexture(d, nx, nz, THREE.RGFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/** Shop light along z, one channel per side and level: c0, v0, c1, v1. */
export function spillTexture() {
  const n = 512, d = new Uint8Array(n * 4);
  for (const s of L.SLOTS) for (let i = 0; i < n; i++) {
    const z = PLAN.z0 + ((i + 0.5) / n) * PLAN.h, e = Math.min(z - s.z0, s.z1 - z) - L.PIER;
    if (e > -1) d[i * 4 + s.level * 2 + (s.side > 0 ? 1 : 0)] = Math.max(d[i * 4 + s.level * 2 + (s.side > 0 ? 1 : 0)], 255 * Math.min(1, (e + 1) / 1.5));
  }
  const t = new THREE.DataTexture(d, n, 1); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

/** Shared scanned sets sampled by the surface shader. */
export const SCANS = { tMarble: 'marble', tTimber: 'timber', tFabric: 'fabric', tPlaster: 'plaster' } as const;
const lumOf = (n: string) => { const a = BAKED[n].albedo; return a[0] * 0.3 + a[1] * 0.6 + a[2] * 0.1; };

export function makeUniforms(noise: THREE.Texture, plan: THREE.Texture, deck: THREE.Texture | null = null) {
  const scan = Object.fromEntries(Object.entries(SCANS).map(([k, n]) => [k, textureSet(n).uniforms.srmAlbedo])) as Record<keyof typeof SCANS, { value: THREE.Texture }>;
  return {
    ...scan, tSpill: { value: spillTexture() as THREE.Texture },
    tNoise: { value: noise as THREE.Texture }, tDeck: { value: deck }, tPlan: { value: plan as THREE.Texture },
    tProbe: { value: null as THREE.Texture | null }, tRefl: { value: null as THREE.Texture | null }, tAtlas: { value: null as THREE.Texture | null },
    uToLocal: { value: new THREE.Matrix4() }, uReflM: { value: new THREE.Matrix4() },
    /** rgb sun irradiance, w enabled. */ uSun: { value: new THREE.Vector4() }, uSunL: { value: new THREE.Vector3(0, 1, 0) },
    uSky: { value: new THREE.Vector3() }, uSkyLow: { value: new THREE.Vector3() },
    /** x lamp gain, y overall gain, z emissive gain, w night. */ uGain: { value: new THREE.Vector4(1, 1, 1, 0) },
    /** x reflection level, y on, z probe on, w probe mip. */ uRefl: { value: new THREE.Vector4(0, 0, 0, 6) },
    uProbe: { value: new THREE.Vector3() },
    uClock: { value: 0 },
    /** 1 folds the upper hall along view rays, 0 squashes it for views from outside, -1 leaves it. */ uFold: { value: 1 },
  };
}
export type Uniforms = ReturnType<typeof makeUniforms>;

const kx = L.frontZ(0), kb = L.backZ(0);
const COMMON = /* glsl */ `
uniform sampler2D tNoise, tPlan, tRefl, tSpill; uniform samplerCube tProbe;
uniform mat4 uToLocal, uReflM; uniform vec4 uSun, uGain, uRefl; uniform vec3 uSunL, uSky, uSkyLow, uProbe; uniform float uClock;
#define F0 ${f(L.F0)}
#define F1 ${f(L.F1)}
#define F2 ${f(L.F2)}
#define VC vec2(${f(L.VAULT.cx)}, ${f(L.VAULT.cy)})
#define VR vec2(${f(L.VAULT.rx)}, ${f(L.VAULT.ry)})
float shFront(float x) { return ${f(kx)} + ${f(L.FRONT_K)} * x; }
float shBack(float x) { return ${f(kb)} + ${f(L.BACK_K)} * x; }
vec2 shPlanUv(vec2 p) { return (p - vec2(${f(PLAN.x0)}, ${f(PLAN.z0)})) / vec2(${f(PLAN.w)}, ${f(PLAN.h)}); }
// Clamps to 0..hi on the bit pattern, so Inf and NaN saturate instead of spreading through blurred
// reflections. isnan() costs far more on some backends.
vec3 shLimit(vec3 c, float hi) { return uintBitsToFloat(min(floatBitsToUint(max(c, 0.0)), floatBitsToUint(vec3(hi)))); }
vec3 shSafe(vec3 c) { return shLimit(c, 12.0); }
vec4 shPlan(vec2 p) { return textureLod(tPlan, shPlanUv(p), 0.0); }
// Box-projected probe. Along the hall the probe follows the receiver.
vec3 shProbe(vec3 p, vec3 r, float rough) {
  vec3 q = vec3(clamp(p.x, ${f(L.FC + 0.3)}, ${f(L.FV - 0.3)}), clamp(p.y, F0, ${f(L.CROWN - 2)}), 0.0);
  vec2 lo = vec2(${f(L.FC)}, F0), hi = vec2(${f(L.FV + 1)}, ${f(L.CROWN - 1)});
  vec2 rr = r.xy + vec2(equal(r.xy, vec2(0.0))) * 1e-4;
  vec2 t2 = max((hi - q.xy) / rr, (lo - q.xy) / rr);
  float t = min(min(t2.x, t2.y), 26.0 / max(abs(r.z), 1e-3));
  vec3 hit = q + r * t;
  vec3 d = hit - vec3(uProbe.xy, 0.0);
  d = normalize(mix(d, r * length(d), rough * 0.6));
  return shSafe(textureLod(tProbe, transpose(mat3(uToLocal)) * d, rough * uRefl.w).rgb);
}
`;

const edge = ([m, a, p, ph]: number[]) => `(${f(m)} + ${f(a)} * sin(zz * ${f((Math.PI * 2) / p)} + ${f(ph)}))`;
/** GLSL twin of voidDepth(). */
const VOID_D = L.VOIDS.map((d) => `zz = clamp(p.y, ${f(d.z0)}, ${f(d.z1)}); e = max(${f(d.r)} - min(zz - ${f(d.z0)}, ${f(d.z1)} - zz), 0.0); e = ${f(d.r)} - sqrt(${f(d.r * d.r)} - e * e);
  q = vec2(min(p.x - ${edge(d.w![0])} - e, ${edge(d.w![1])} - e - p.x), min(p.y - ${f(d.z0)}, ${f(d.z1)} - p.y));
  best = max(best, q.x > 0.0 && q.y > 0.0 ? min(q.x, q.y) : -length(max(-q, 0.0)));`).join('\n');

const PARS = COMMON + /* glsl */ `
varying vec4 vSurf, vLight; varying vec2 vTx; varying vec3 vLoc;
uniform sampler2D tMarble, tTimber, tFabric, tPlaster;
vec2 gdx, gdy;
// Luminance of a scanned set relative to its mean.
float scanL(sampler2D t, vec2 uv, float sc, float mean) { return dot(textureGrad(t, uv * sc, gdx * sc, gdy * sc).rgb, vec3(0.3, 0.6, 0.1)) / mean; }
#define MARBLE ${f(lumOf('marble'))}
#define TIMBER ${f(lumOf('timber'))}
#define FABRIC ${f(lumOf('fabric'))}
#define PLASTER ${f(lumOf('plaster'))}
// Interior of one tile of the marble scan, so slabs keep their own joints.
float marbleL(vec2 fr, float r) {
  int i = int(r * 4.99);
  vec4 q = i == 0 ? vec4(0.074, 0.570, 0.373, 0.207) : i == 1 ? vec4(0.035, 0.809, 0.289, 0.176) : i == 2 ? vec4(0.355, 0.809, 0.275, 0.176) : i == 3 ? vec4(0.605, 0.334, 0.293, 0.205) : vec4(0.322, 0.334, 0.252, 0.205);
  if (fract(r * 13.0) > 0.5) fr.x = 1.0 - fr.x;
  return dot(textureGrad(tMarble, q.xy + fr * q.zw, gdx * 0.3, gdy * 0.3).rgb, vec3(0.3, 0.6, 0.1)) / MARBLE;
}
float shHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float aaLine(float d, float w, float fw) { return (1.0 - smoothstep(w - fw, w + fw, d)) * min(1.0, (w * 2.0 + fw * 0.5) / (fw * 1.5)); }
float bars(float x, float per, float w, float soft, float aa) { float d = abs(fract(x / per + 0.5) - 0.5) * per; return smoothstep(w - soft - aa, w + soft + aa, d); }

#ifdef SH_LEAN
uniform sampler2D tDeck;
vec2 shDeck(vec2 p) { return textureLod(tDeck, shPlanUv(p), 0.0).rg * 12.75 - 6.0; }
float shVoid(vec2 p) { return shDeck(p).r; }
float shDeck2(vec2 p) { return shDeck(p).g; }
#else
float shVoid(vec2 p) { float zz, e, best = -99.0; vec2 q; ${VOID_D} return best; }
/** Distance outside the third-floor slab (negative over it). */
float shDeck2(vec2 p) { float zz = p.y; return p.x - ${edge(L.EDGE2)}; }
#endif
/** Sunlight reaching p through the vault and end glazing. */
float shSun(vec3 p) {
  vec3 l = uSunL;
  float vis = 1.0;
  if (p.y < F2 - 0.1) {
    float t2 = (F2 - 0.35 - p.y) / l.y, s2 = 0.03 + t2 * 0.01;
    vis = smoothstep(-s2, s2, shDeck2(p.xz + l.xz * t2));
    if (vis <= 0.01) return 0.0;
  }
  // deck
  if (p.y < F1 - 0.1) {
    float t1 = (F1 - 0.3 - p.y) / l.y;
    vec2 q = p.xz + l.xz * max(t1, 0.0);
    float s = 0.03 + t1 * 0.012;
    vis *= smoothstep(0.15, 0.85, 1.0 - (shPlan(q + vec2(s, s * 0.5)).r + shPlan(q - vec2(s, s * 0.5)).r) * 0.5);
    for (int i = 1; i <= 3; i++) { vec3 m = p + l * (float(i) * 1.1); if (m.y < F0 + shPlan(m.xz).g * 6.0 - 0.45) vis *= 0.0; }
    if (vis <= 0.01) return 0.0;
  }
  // distance to an exit of the upper enclosure
  float tz = l.z < 0.0 ? (p.z - shFront(p.x)) / max(-(l.z - ${f(L.FRONT_K)} * l.x), 1e-4) : (shBack(p.x) - p.z) / max(l.z - ${f(L.BACK_K)} * l.x, 1e-4);
  // vault ellipse in unit-circle space
  vec2 o = (p.xy - VC) / VR, dd = l.xy / VR;
  float a = dot(dd, dd), b = dot(o, dd), c = dot(o, o) - 1.0;
  float disc = b * b - a * c;
  float tv = 1e4;
  if (disc > 0.0) tv = (-b + sqrt(disc)) / a;
  if (tv < 0.0) tv = 0.0;
  if (tz < tv) {
    vec3 h = p + l * tz;
    if (h.y < F1 + 0.4 || h.x < VC.x || h.x > ${f(L.FV)}) return 0.0;
    float soft = 0.02 + tz * 0.008;
    return vis * 0.8 * bars(h.x, 2.0, 0.08, soft, 0.0) * bars(h.y - F2, 1.8, 0.06, soft, 0.0);
  }
  vec3 h = p + l * tv;
  if (tv > 1e3 || h.x < VC.x + 0.3 || h.y < VC.y + 0.2) return 0.0;
  vec2 e = (h.xy - VC) / VR;
  float t = atan(e.y, e.x) / 1.5708;
  float soft = 0.01 + tv * 0.0035;
  float per = ${f(((L.VAULT.rx + L.VAULT.ry) * 0.5 * Math.PI) / 2 / L.PURLINS)}, ang = t * ${f(L.PURLINS)} * per, zz = h.z - ${f(L.Z_GRID)};
  float m = bars(zz, ${f(L.RIB * 3)}, 0.22, soft, 0.0) * mix(0.15, 1.0, bars(zz, ${f(L.RIB)}, 0.12, soft, 0.0)) * bars(ang, per * 7.0, 0.18, soft, 0.0) * mix(0.2, 1.0, bars(ang, per, 0.1, soft, 0.0));
  // louvres and shade from neighbouring towers break the sun into patches
  m *= 1.0 - 0.85 * smoothstep(${f(L.LOUVRE - 0.03)}, ${f(L.LOUVRE + 0.03)}, t);
  float pz = abs(fract((p.z - l.z * (p.y - F0) / l.y - 60.0) / 22.0 + 0.5) - 0.5) * 22.0 + (t - 0.5) * 14.0;
  m *= 1.0 - smoothstep(5.5, 6.5, pz);
  return vis * m * smoothstep(VC.x + 0.3, VC.x + 1.5, h.x);
}
`;

const SURF = /* glsl */ `
#ifdef SH_SIGN
{
  vec4 tx = texture2D(tAtlas, vTx);
  if (vSurf.w > 0.5) { diffuseColor.a = smoothstep(0.3, 0.6, tx.a + (fwidth(tx.a) > 0.6 ? 0.08 : 0.0)); if (diffuseColor.a < 0.35) discard; }
  else diffuseColor.rgb *= tx.rgb;
}
#endif
int pat = int(vSurf.w * 31.875 + 0.5);
float rough = vSurf.x, metal = vSurf.y;
vec3 alb = diffuseColor.rgb;
vec2 P = vTx; float fw = max(length(fwidth(P)), 1e-4);
float near = 1.0 - smoothstep(0.01, 0.06, fw);
vec2 jit = vec2(0.0);
float sheen = 1.0;
gdx = dFdx(P); gdy = dFdy(P);
float specK = 1.0;
#if !defined(SH_SIGN) && !defined(SH_CHEAP)
mat3 wV = transpose(mat3(viewMatrix));
vec3 wPos0 = wV * (-vViewPosition - viewMatrix[3].xyz), ln0 = normalize(mat3(uToLocal) * (wV * nonPerturbedNormal));
WearIn w = wearInput(pat == 0 ? WEAR_AUTO : pat == 16 || pat == 17 || pat == 20 ? WEAR_STONE : pat == 22 ? WEAR_METAL : pat == 19 || pat == 21 || pat == 29 ? WEAR_WOOD : pat == 28 ? WEAR_PLASTIC : pat == 1 || pat == 18 || pat == 26 || pat == 27 ? WEAR_PAINT : WEAR_NONE, wPos0, ln0);
bool low0 = vLoc.y < F1 - 0.05;
w.above = max(vLoc.y - (low0 ? F0 : F1), 0.0); w.indoor = 1.0;
w.k = 1.0 - clamp(vSurf.z * 30.0, 0.0, 1.0);
w.corner = (1.0 - smoothstep(0.5, 0.8, vLight.y)) * 0.5;
#endif
#ifndef SH_SIGN
#ifndef SH_CHEAP
if (pat == 0 || pat == 1) { vec4 n = texture2D(tNoise, P * 0.9); alb *= 0.95 + 0.08 * n.r + 0.05 * (n.b - 0.5) * near; rough += (n.r - 0.5) * 0.14 + (pat == 0 && metal < 0.5 ? 0.08 : 0.0); }
else if (pat == 16 || pat == 17) {
  // polished stone slabs. World-plan coordinates keep joints continuous.
  bool isFloor = ln0.y > 0.9, hall = isFloor && w.above < 0.006;
  vec2 Q = isFloor ? vLoc.xz : P;
  if (isFloor) { gdx = dFdx(vLoc.xz); gdy = dFdy(vLoc.xz); }
  vec2 sz = pat == 17 ? vec2(1.8, 0.45) : vec2(1.2, 0.6);
  // the lower field is laid on the diagonal
  if (pat == 17 && hall) { const mat2 dg = mat2(0.7071, 0.7071, -0.7071, 0.7071); Q = dg * Q; gdx = dg * gdx; gdy = dg * gdy; }
  vec2 G = Q / sz; G.x += pat == 17 ? shHash(vec2(floor(G.y), 5.0)) : mod(floor(G.y), 2.0) * 0.5;
  vec2 id = floor(G), fr = fract(G); float r1 = shHash(id), r2 = shHash(id + 17.0);
  float ed = min(min(fr.x, 1.0 - fr.x) * sz.x, min(fr.y, 1.0 - fr.y) * sz.y);
  float joint = aaLine(ed, 0.0018, fw);
  float far = smoothstep(0.08, 0.35, fw);
  vec2 R = (fr - 0.5) * sz; float ca = cos(r1 * 0.16 - 0.08), sa = sin(r1 * 0.16 - 0.08);
  mat2 rm = mat2(ca, sa, -sa, ca);
  vec2 Rq = rm * R + vec2(r1, r2) * 7.0;
#ifdef SH_LEAN
  vec4 n = vec4(0.5);
#else
  vec4 n = textureGrad(tNoise, Rq * 0.45, gdx * 0.45, gdy * 0.45);
#endif
  float sc = clamp(marbleL(fr, r1), 0.6, 1.4);
  vec3 base = alb;
  float inlay = 0.0;
  vec4 n2;
  if (pat == 17) {
    // vein-cut brown marble: fine straight bedding runs the length of each slab
    vec2 st = vec2(0.5, 1.0), s2 = vec2(1.1, 2.3);
#ifdef SH_LEAN
    n = n2 = textureGrad(tNoise, Rq * st, rm * gdx * st, rm * gdy * st);
    float g = (n.g - 0.5) * 1.1;
#else
    float g1 = textureGrad(tNoise, Rq * st, rm * gdx * st, rm * gdy * st).g - 0.5;
    n2 = textureGrad(tNoise, Rq * s2 + 0.37, rm * gdx * s2, rm * gdy * s2);
    float g = g1 + (n2.g - 0.5) * 0.5;
#endif
    base *= (1.0 + g * 0.7 + (n.a - 0.5) * 0.16) * (0.6 + 0.4 * sc) * (1.0 + (r2 - 0.5) * 0.16 * (1.0 - far));
    base = mix(base, base * vec3(1.35, 1.4, 1.45), smoothstep(0.2, 0.45, g) * 0.6);
    if (hall && low0) {
      // broad pale bands frame the field
      float bx = abs(abs(vLoc.x) - 6.0);
      float bz = abs(fract((vLoc.z - ${f(L.Z_GRID)}) / 18.0 + 0.5) - 0.5) * 18.0;
      inlay = 1.0 - smoothstep(0.2 - fw, 0.2 + fw, min(bx, bz));
      base = mix(base, vec3(0.4, 0.38, 0.34) * (0.6 + 0.4 * sc), inlay);
      float skirt = smoothstep(10.4 - fw, 10.4 + fw, abs(vLoc.x));
      base = mix(base, vec3(0.06, 0.058, 0.056) * (0.5 + 0.5 * sc), skirt);
      inlay = max(inlay, skirt);
    }
  } else {
#ifdef SH_LEAN
    n = n2 = textureGrad(tNoise, Rq * vec2(0.6, 0.8), gdx * 0.7, gdy * 0.7);
    n.g = 0.5 + (n.g - 0.5) * 1.15; n2.g = 0.5;
#else
    n2 = textureGrad(tNoise, Rq * vec2(1.1, 1.6) + 0.3, gdx * 1.3, gdy * 1.3);
#endif
    // two grades of Botticino laid alternately
    float grade = mix(mod(id.x + id.y, 2.0) - 0.5, 0.0, far);
    base *= (0.95 + 0.08 * n.a + 0.08 * (r2 - 0.5) * (1.0 - far)) * (0.55 + 0.45 * sc) * (1.0 + grade * vec3(0.05, 0.07, 0.1));
    base *= 1.0 + ((n.g - 0.5) * 0.16 + (n2.g - 0.5) * 0.1) * (0.4 + r1);
    if (hall && !low0) {
      // dark stone along the balustrade and shopfronts, and across the deck
      bool gal = vLoc.x > 0.0 && vLoc.z < ${f(L.GALLERY_END)};
      float wall = gal ? ${f(L.GALLERY_X - 0.5)} - vLoc.x : 10.35 - abs(vLoc.x);
      float rail = -shVoid(vLoc.xz) - 0.6;
      float bz = abs(fract((vLoc.z - ${f(L.Z_GRID)}) / 18.0 + 0.5) - 0.5) * 18.0 - 0.18;
      inlay = 1.0 - smoothstep(-fw, fw, min(min(wall, rail), bz));
      base = mix(base, vec3(0.03, 0.029, 0.028) * (0.4 + 0.6 * sc + 0.6 * (n.g - 0.3)), inlay);
    }
  }
  joint *= 1.0 - inlay;
  alb = mix(base, base * (pat == 17 ? 1.5 : 0.65), joint * 0.7);
  // foot traffic dulls the polish along the walking lines and at landings
  vec4 sm = texture2D(tNoise, vLoc.xz * 0.11);
  float wear = 0.0;
  if (hall) {
    vec4 pl = shPlan(vLoc.xz); float open = low0 ? pl.b : pl.a;
    wear = 1.0 - smoothstep(0.4, 2.2, abs(abs(vLoc.x) - (low0 ? 7.6 : 8.2) + (sm.r - 0.5) * 1.2));
    ${PAIRS.map((p) => `wear = max(wear, 1.0 - smoothstep(1.0, 3.5, distance(vLoc.xz, vec2(${f(p.cx)}, low0 ? ${f(p.z(-1.5))} : ${f(p.z(L.ELEN + 1.5))}))));`).join('\n    ')}
    w.walk = wear; w.corner = (1.0 - smoothstep(0.45, 0.8, open)) * 0.6;
  }
  float dull = smoothstep(0.45, 0.85, sm.a * 0.6 + n2.r * 0.4);
  rough = rough * (0.85 + 0.3 * sm.r + 0.25 * wear + 0.2 * dull) + (r1 - 0.5) * 0.02 + joint * 0.4;
  sheen = (pat == 17 ? 1.35 : 1.1) * (1.0 - 0.12 * wear - 0.1 * dull);
  jit = (vec2(r1, r2) - 0.5) * 0.0025 * (1.0 - far) + (sm.ra - 0.5) * 0.001;
  w.panel = vec3(-1.0, 0.0, 0.0); w.cell = id; w.k *= 0.8 * (1.0 - 0.5 * far);
}
else if (pat == 18 || pat == 20) {
  vec2 sz = pat == 18 ? vec2(1.5, 3.0) : vec2(1.2, 0.6);
  vec2 G = P / sz; if (pat == 20) G.x += mod(floor(G.y), 2.0) * 0.5;
  vec2 id = floor(G), fr = fract(G); float r1 = shHash(id);
  float ed = min(min(fr.x, 1.0 - fr.x) * sz.x, min(fr.y, 1.0 - fr.y) * sz.y);
  float joint = aaLine(ed, pat == 18 ? 0.006 : 0.004, fw);
  vec4 n = texture2D(tNoise, P * (pat == 20 ? vec2(0.25, 0.8) : vec2(0.2)) + r1);
  alb *= pat == 20 ? (0.9 + 0.14 * n.r + 0.06 * (r1 - 0.5)) * (0.3 + 0.7 * clamp(marbleL(fr, r1), 0.6, 1.4)) : 0.95 + 0.07 * n.r + 0.03 * (r1 - 0.5);
  alb *= 1.0 - 0.55 * joint;
  w.panel = vec3(-1.0, 0.0, 0.0); w.cell = id;
}
else if (pat == 19) {
  // fine timber slats running along the hall, with vent grilles near the crown
  float per = 0.09, c = 1.0 - smoothstep(per * 0.2, per * 0.6, abs(gdx.y) + abs(gdy.y));
  float s = abs(fract(P.y / per) - 0.5) * 2.0;
  float g = clamp(scanL(tTimber, P.yx, 0.6, TIMBER), 0.5, 1.6);
  float tone = shHash(vec2(floor(P.y / per), floor(P.x / 4.5)));
  alb *= mix(0.86, 0.6 + 0.4 * (1.0 - smoothstep(0.5, 0.95, s)), c) * (0.75 + 0.25 * g) * (1.0 + 0.16 * (tone - 0.5) * c);
  vec2 vq = vec2(mod(P.x - ${f(L.Z_GRID)}, 4.5), P.y);
  vec2 vc = abs(vec2(mod(vq.x - 0.75, 1.5) - 0.75, vq.y - 0.75));
  if (vq.x > 0.75 && vq.x < 3.75 && vc.x < 0.5 && vc.y < 0.35) alb *= vc.x > 0.45 || vc.y > 0.3 ? 0.75 : 0.3 + 0.25 * step(0.5, fract(vq.y * 12.0)) * c;
}
else if (pat == 21 || pat == 29) {
  float g = clamp(scanL(tTimber, P, 0.83, TIMBER), 0.4, 1.8);
  alb *= 0.35 + 0.65 * g; rough += (1.0 - g) * 0.1 + 0.06;
}
else if (pat == 13) {
  // honed stone setts
  vec2 sz = vec2(0.9, 0.45), G = P / sz; G.x += mod(floor(G.y), 3.0) * 0.37;
  vec2 id = floor(G), fr = fract(G); float r1 = shHash(id);
  float ed = min(min(fr.x, 1.0 - fr.x) * sz.x, min(fr.y, 1.0 - fr.y) * sz.y);
  alb *= (0.82 + 0.3 * r1) * (0.6 + 0.4 * clamp(marbleL(fr, r1), 0.6, 1.4)) * (1.0 - 0.5 * aaLine(ed, 0.005, fw));
  w.cls = WEAR_STONE;
}
else if (pat == 10) { alb *= mix(0.85, 0.7 + 0.3 * step(0.5, fract(vLoc.x * 40.0)), near); w.cls = WEAR_METAL; w.k = 0.5; w.satin = 3.0; }
else if (pat == 22) { vec4 n = texture2D(tNoise, P * vec2(0.08, 3.0));
#ifdef SH_LEAN
  float m = n.a;
#else
  float m = texture2D(tNoise, P * 0.3).r;
#endif
 alb *= 0.94 + 0.1 * n.r; rough = rough * (0.9 + 0.35 * m + 0.1 * n.b * near) + 0.03; }
else if (pat == 24 || pat == 31 || pat == 15 || pat == 14) {
  if (pat == 15) { float s = abs(fract(P.y * 14.0) - 0.5); alb = mix(alb, mix(alb, vec3(0.7, 0.68, 0.64), 0.6), (1.0 - smoothstep(0.12, 0.2, s)) * near + 0.15 * (1.0 - near)); }
  if (pat == 14) { vec2 s = abs(fract(P * 9.0) - 0.5); float k = (1.0 - smoothstep(0.08, 0.14, s.x)) + (1.0 - smoothstep(0.08, 0.14, s.y)); alb *= mix(0.9, 1.0 - 0.22 * k, near); }
  float g = clamp(scanL(tFabric, P, pat == 24 ? 1.0 : 2.5, FABRIC), 0.5, 1.6);
#ifdef SH_LEAN
  float m = 0.5;
#else
  float m = texture2D(tNoise, P * 0.7).r;
#endif
  alb *= (0.4 + 0.6 * g) * (0.92 + 0.16 * m);
}
else if (pat == 28) { float g = texture2D(tNoise, P * 9.0).b; alb *= 0.95 + 0.1 * g; rough += (g - 0.5) * 0.15; }
else if (pat == 25) {
  // leaf: midrib, side veins, darker base
  float ax = abs(P.x), rib = 1.0 - smoothstep(0.03, 0.1, ax);
  float sv = smoothstep(0.7, 1.0, sin((P.y * 9.0 - ax * 1.6) * 6.2832)) * near;
  alb *= (0.7 + 0.45 * P.y) * (1.0 + 0.35 * rib + 0.12 * sv) * (1.0 - 0.15 * smoothstep(0.7, 1.0, ax));
}
else if (pat == 26) { vec4 n = texture2D(tNoise, P * 0.35); float g = clamp(scanL(tPlaster, P, 0.66, PLASTER), 0.7, 1.3); alb *= (0.97 + 0.06 * n.r) * (0.5 + 0.5 * g); }
else if (pat == 30) {
  // rows of small packaged goods
  vec2 sz = vec2(0.22, 0.4); vec2 G = P / sz; vec2 id = floor(G); vec2 fr = fract(G);
  float r1 = shHash(id), r2 = shHash(vec2(floor(id.x / 3.0), id.y));
  float h = 0.45 + 0.45 * r1;
  float m = step(0.15, fr.x) * step(fr.x, 0.85) * step(fr.y, h);
  vec3 c = mix(alb, alb.gbr * vec3(0.9, 0.8, 0.7), r2 * 0.6) * (0.6 + 0.6 * r1);
  c *= 0.8 + 0.3 * sin(fr.x * 3.14);
  alb = mix(alb * 0.7, mix(alb * 0.32, c, m), 0.3 + 0.7 * near);
}
else if (pat == 9) {
  // cream tiles in a dark grid with brass studs
  vec2 G = P / 0.6, q = abs(fract(G) - 0.5) * 0.6; float e = 0.3 - max(q.x, q.y);
  alb *= (0.9 + 0.14 * shHash(floor(G))) * (0.85 + 0.3 * texture2D(tNoise, P * 0.8).g);
  alb = mix(alb, vec3(0.035, 0.025, 0.02), 1.0 - smoothstep(0.018 - fw, 0.018 + fw, e));
  alb = mix(alb, vec3(0.5, 0.36, 0.16), (1.0 - smoothstep(0.05 - fw, 0.05 + fw, length(0.3 - q))) * near);
  w.cls = WEAR_TILE;
}
{
  // handled rails and kick plates
  if (pat == 21 && abs(vLoc.y - F1 - 1.05) < 0.06) w.touch = 0.8;
  if (abs(ln0.y) < 0.5 && w.above < 0.3 && pat != 26) { w.touch = max(w.touch, 0.5); alb *= 0.9 + 0.1 * smoothstep(0.0, 0.3, w.above); }
  WearOut wo = wearApply(w, alb, rough, metal);
  specK = wo.spec; jit += wo.tilt.xz * 0.6;
}
#endif
if (pat == 23) {
  // stand-in shop window: washed back wall, a lit shelf run and a counter
  float seed = fract(alb.r * 37.0 + alb.g * 11.0);
  vec3 warm = mix(vec3(1.0, 0.82, 0.62), vec3(1.0, 0.93, 0.84), seed);
  float sc = 0.75 + 0.25 * cos(P.x * 5.0);
  vec3 c = warm * (0.18 + 0.5 * smoothstep(0.3, 2.3, P.y) * sc);
  float row = fract(P.y / 0.45), col = P.x / 0.5, r1 = shHash(vec2(floor(col), floor(P.y / 0.45)) + seed * 9.0);
  float inb = step(0.9, P.y) * step(P.y, 2.2) * step(0.3, P.x) * step(P.x, 2.3);
  vec2 g = vec2(fract(col) - 0.5, row);
  float obj = step(abs(g.x), 0.12 + 0.15 * r1) * step(g.y, 0.35 + 0.35 * fract(r1 * 7.0)) * step(0.25, r1);
  c *= 1.0 - inb * (0.35 * (1.0 - smoothstep(0.0, 0.08, row)));
  c = mix(c, mix(warm * 0.12, alb * alb * 1.2, r1), obj * inb);
  c = mix(c, warm * 0.1, step(P.y, 0.75) * step(abs(P.x - 1.3), 0.7));
  c += warm * smoothstep(0.1, 0.0, abs(P.y - 2.3)) * 0.6;
  totalEmissiveRadiance += c * (0.3 + 0.35 * uGain.w) * uGain.z;
  alb *= 0.15;
}
if (pat == 12) {
  // louvre blades pass some daylight through
  totalEmissiveRadiance += (uSky * 0.28 + uSun.rgb * 0.05) * (0.75 + 0.35 * P.y);
}
if (pat == 27) {
  // ceiling downlights on a grid in plan
  vec2 G = vLoc.xz / 2.25; vec2 q = (fract(G) - 0.5) * 2.25; float dl = length(q);
  float w = max(fw, 0.01);
  float spot = 1.0 - smoothstep(0.075 - w, 0.075 + w, dl);
  totalEmissiveRadiance += vec3(1.0, 0.9, 0.76) * spot * 4.0 * uGain.z * min(1.0, 0.02 / (w * w + 0.004)) ;
  alb *= 1.0 - 0.4 * (1.0 - smoothstep(0.09, 0.1 + w, dl));
}
#endif
rough = clamp(rough, 0.04, 1.0);
roughnessFactor = rough; metalnessFactor = metal; diffuseColor.rgb = alb;
totalEmissiveRadiance = (totalEmissiveRadiance + alb * vSurf.z * 7.97 * uGain.z) * uGain.y;
`;

const LIGHT = /* glsl */ `
{
  vec3 wNrm = transpose(mat3(viewMatrix)) * geometryNormal;
  vec3 N = mat3(uToLocal) * wNrm;
  vec3 wPos = transpose(mat3(viewMatrix)) * (geometryPosition - viewMatrix[3].xyz);
  vec3 V = transpose(mat3(viewMatrix)) * geometryViewDir;
  vec3 Vl = mat3(uToLocal) * V;
  float ao = vLight.y;
  bool lower = vLoc.y < F1 - 0.05;
  bool shop = (vLoc.x < ${f(L.FC - 0.05)} || vLoc.x > ${f(L.FV + 0.05)}) && (lower || vLoc.y < F1 + ${f(L.SHOP1_C - 0.01)} && (vLoc.x < 0.0 || vLoc.z > ${f(L.GALLERY_END)} && vLoc.y < F1 + ${f(L.SHOP1_V - 0.06)}));
  bool room2 = vLoc.x < ${f(L.FC2 - 0.3)} && vLoc.y > F2 - 0.05 && vLoc.y < F2 + 3.35;
  float skyK = vLight.x, lampK = vLight.z * 2.55, mixK = vLight.w;
  vec2 q = (fract(vLoc.xz / 2.25) - 0.5) * 2.25;
  float night = uGain.w, eve = smoothstep(0.1, 0.6, night);
  if (room2) { skyK = 0.1; lampK *= 1.6 * (0.7 + 0.5 * smoothstep(F2, F2 + 3.0, vLoc.y)); }
  else if (!shop) {
    vec2 sp = vLoc.xz + N.xz * 0.4;
    vec4 pl = textureLod(tPlan, shPlanUv(sp), 0.0), soft = textureLod(tPlan, shPlanUv(sp), 4.0), mid = textureLod(tPlan, shPlanUv(sp), 2.5);
    float hgt = vLoc.y - (lower ? F0 : F1);
    float wd = max(min(sp.x - ${f(L.FC)}, (!lower && vLoc.z < ${f(L.GALLERY_END)} ? ${f(L.GALLERY_X)} : ${f(L.FV)}) - sp.x), 0.0);
    float ed = max(min((vLoc.z - shFront(vLoc.x)) * 0.85, shBack(vLoc.x) - vLoc.z), 0.0);
    vec4 sl = textureLod(tSpill, vec2(shPlanUv(vLoc.xz).y, 0.5), 0.0);
    vec2 two = lower ? sl.xy : sl.zw;
    float src = vLoc.x < 0.0 ? two.x : two.y;
    float toward = N.y > 0.7 ? 1.0 : N.y < -0.7 ? 0.8 : 0.35 + 0.9 * max(N.x * sign(vLoc.x), 0.0);
    // light fans out of each opening in lobes
    float lobe = 0.7 + 0.3 * sin(vLoc.z * 1.4 + 0.6);
    float spill = src * (exp(-wd / 1.5) * 0.75 + exp(-wd / 4.0) * 0.25) * toward * lobe;
    bool flat_ = N.y > 0.7 && abs(hgt) < 0.05;
    if (flat_) ao *= lower ? pl.b : pl.a;
    else if (hgt < 0.8) ao *= mix(0.55 + 0.45 * (lower ? mid.b : mid.a), 1.0, hgt / 0.8);
    float upr = 1.0 - abs(N.y);
    if (hgt < 3.9 && upr > 0.3) ao *= (0.6 + 0.4 * smoothstep(0.0, 0.8, hgt)) * (lower ? 0.6 + 0.4 * smoothstep(0.0, 0.8, abs(F1 - ${f(L.SLAB)} - vLoc.y) + 9.0 * (1.0 - pl.r)) : 1.0);
    if (N.y < -0.7 && hgt < 6.0) ao *= 0.6 + 0.4 * smoothstep(0.0, 1.5, min(wd, ed + 0.3));
    // authored accents (kiosks, lamps) ride on top of the hall light
    float accent = vLight.z * 2.55 > 1.0 ? lampK * 0.6 : 0.0;
    if (lower) {
      float open_ = 1.0 - soft.r;
      skyK = min(1.4, 0.08 + 1.6 * open_ * open_ + 0.5 * open_ + 0.5 * exp(-ed / 5.0));
      float under = mid.r;
      lampK = mix(0.12, 0.05, night) + under * mix(0.55, 0.3, night) + spill * mix(2.6, 3.2, night) * (1.0 - 0.6 * smoothstep(2.8, 3.8, hgt));
      // pools under the lamp pods on the balcony edges
      float pz = (fract((vLoc.z - ${f(L.Z_GRID)}) / 9.0) - 0.5) * 9.0, px = shVoid(vLoc.xz) - 2.2;
      float pool = exp(-(pz * pz + px * px) * 0.22);
      if (N.y > 0.7) lampK += under * mix(0.6, 0.95, night) * exp(-dot(q, q) * 1.6) + (1.0 - under) * mix(0.5, 1.3, night) * pool;
      else if (hgt < 3.0) lampK += (1.0 - under) * 0.35 * night * pool + under * 0.15 * night;
      // fascia catches bounce from the open hall
      if (hgt > ${f(L.SHOP0 - 0.02)} && abs(N.y) < 0.5) lampK += 0.25;
      mixK = 0.25;
    } else {
      float hi = smoothstep(F2 + ${f(L.SHOP2 - 0.1)}, F2 + ${f(L.SHOP2 + 0.8)}, vLoc.y);
      bool third = vLoc.y > F2 - 0.05;
      if (third) { hgt = vLoc.y - F2; wd = max(sp.x - ${f(L.FC2)}, 0.0); spill = (vLoc.z > 25.5 && vLoc.z < 124.5 ? 1.0 : 0.0) * exp(-wd / 2.0) * toward; }
      // the foot of the vault is lit like the roof
      if (vLoc.x > ${f(L.GALLERY_X + 0.6)}) hi = max(hi, smoothstep(F1 + 1.0, F1 + 2.0, vLoc.y));
      if (vLoc.x > 9.0 && vLoc.y > F2 + 1.3) hi = 1.0;
      float cover = third ? 0.0 : 1.0 - smoothstep(-2.5, 2.0, shDeck2(sp));
      // daylight falls off across the deck and under the ceiling
      skyK = mix((0.85 + 0.2 * max(N.y, 0.0)) * (1.0 - 0.45 * cover), 1.0, hi) * mix(0.7, 1.05, smoothstep(${f(L.FC)}, 8.0, vLoc.x));
      float ceilK = 1.0 - smoothstep(${f(L.VAULT.cx - 0.8)}, ${f(L.VAULT.cx + 1.0)}, vLoc.x);
      float rd = abs(fract((vLoc.z - ${f(L.Z_GRID)}) / 4.5) - 0.5) * 2.0;
      float cove = exp(-max(vLoc.x - ${f(L.CEIL_X)}, 0.0) / 3.5);
      float rib = (0.1 + 0.08 * night) + mix(0.4, 1.1, night) * exp(-max(vLoc.y - F2, 0.0) / 3.0) * (0.6 + 0.4 * rd);
      float wallK = 1.0 - smoothstep(${f(L.FC2 + 0.6)}, ${f(L.FC2 + 0.8)}, vLoc.x);
      float wash = ceilK * mix(mix(0.45, 1.2, eve) + mix(0.5, 2.0, eve) * rd * rd * rd + mix(0.6, 3.0, eve) * cove, mix(0.6, 0.5, eve) + mix(0.8, 1.8, eve) * exp(-abs(vLoc.y - F2 - ${f(L.SHOP2 + 0.3)}) / 1.4), wallK) + (1.0 - ceilK) * rib;
      vec2 q2 = vec2(vLoc.x - (third ? ${f(L.FC2 + 2.6)} : vLoc.x - shDeck2(vLoc.xz) + 0.5), (fract((vLoc.z - ${f(L.Z_GRID)} - 4.5) / 9.0 + 0.5) - 0.5) * 9.0);
      float pool = exp(-dot(q2, q2) * 0.14) * (N.y > 0.7 ? 1.0 : 0.5 * (1.0 - smoothstep(1.0, 3.0, hgt)));
      float down = cover * (N.y > 0.7 ? 0.35 + 0.9 * exp(-dot(q, q) * 1.2) : 0.4);
      lampK = mix(mix(0.1, 0.05 + 0.16 * max(N.y, 0.0), eve) + spill * mix(2.6, 3.2, eve) + pool * mix(0.15, 1.5, eve) + down * mix(0.5, 0.9, eve), wash, hi);
      if (abs(vLoc.y - F2 + 0.35) < 0.36 && abs(N.y) < 0.5) lampK += 0.25;
      mixK = mix(mix(0.8, 0.55, eve), mix(mix(0.3, 0.0, eve), 0.7, 1.0 - ceilK), hi);
    }
    // occlusion under cornices and inside the reveals of shopfronts
    float fd = ${f(L.FV)} - abs(vLoc.x), hd = lower ? ${f(L.SHOP0)} : vLoc.x < 0.0 ? ${f(L.SHOP1_C)} : ${f(L.SHOP1_V)};
    if (vLoc.y < F2 - 0.6 && fd < 0.3 && hgt < hd && src > 0.0) {
      float under = exp(-max(hd - 0.14 - hgt, 0.0) / 0.12) * step(hgt, hd - 0.14);
      ao *= (1.0 - 0.3 * under * step(fd, 0.1)) * mix(0.72, 1.0, smoothstep(-0.05, 0.12, fd));
    }
    lampK += accent;
  } else {
    float hgt = vLoc.y - (lower ? F0 : F1);
    float depth = abs(vLoc.x) - ${f(L.FV)};
    // accent spots on a track grid: pools on the floor and scallops on the walls
    float zc = (fract(vLoc.z / 1.5) - 0.5) * 1.5;
    float back = vLoc.x < 0.0 ? ${f(L.DEPTH_C)} : lower ? ${f(L.DEPTH_V)} : ${f(L.DEPTH_V1)};
    float top = lower ? ${f(L.SHOP0 - 0.5)} : vLoc.x < 0.0 ? ${f(L.SHOP1_C - 0.75)} : ${f(L.SHOP1_V - 0.65)};
    float drop = max(top - hgt, 0.0);
    if (N.y > 0.7 && hgt < 0.05) {
      vec4 pl = shPlan(vLoc.xz); ao *= lower ? pl.b : pl.a;
      float dc = min(abs(depth - 1.1), abs(depth - (back - 1.1)));
      lampK *= 0.45 + 1.1 * exp(-(zc * zc + dc * dc) * 2.6);
    } else if (abs(N.y) < 0.6) {
      // cone widening downward from each spot
      float along = abs(N.x) > 0.6 ? zc : (fract(depth / 1.3) - 0.5) * 1.3;
      float w = 0.22 + drop * 0.35;
      float cone = exp(-along * along / (w * w)) * smoothstep(0.1 + abs(along) * 1.2, 0.6 + abs(along) * 1.2, drop) * exp(-drop * 0.4);
      lampK *= 0.55 + 1.3 * cone;
      if (hgt < 0.5) ao *= 0.65 + 0.7 * hgt;
    } else if (N.y > 0.6) lampK *= 0.8 + 0.7 * exp(-zc * zc * 4.0);
    else lampK *= 0.75;
  }
  // daylight: cool from the vault, warm bounce from below
  vec3 toSky = normalize(vec3(${f(L.VAULT.cx + L.VAULT.rx * 0.7)} - vLoc.x, ${f(L.VAULT.cy + L.VAULT.ry * 0.7)} - vLoc.y, 0.0));
  float facing = 0.28 + 1.05 * max(dot(N, toSky), 0.0) + 0.15 * max(N.y, 0.0) - 0.12 * abs(N.z) + 0.16 * N.z;
  vec3 sky = uSky * facing + uSkyLow * (0.45 - 0.3 * N.y);
  vec3 lampC = mix(shop ? vec3(1.0, 0.8, 0.56) : mix(vec3(1.0, 0.84, 0.64), vec3(1.06, 0.78, 0.48), eve), vec3(0.93, 0.98, 1.0), mixK);
  // shops are lit from ceiling tracks, so forms keep some modelling
  float lk = shop ? 0.55 + 0.7 * max(dot(N, normalize(vec3(-sign(vLoc.x) * 0.6, 1.0, 0.35))), 0.0) + 0.1 : 0.72 + 0.45 * N.y + 0.12 * N.x + 0.12 * N.z;
  if (pat == 19) lk = 1.0;
  // soffits glow softly around each downlight
  if (pat == 26 && N.y < -0.7 && !shop) lk *= 0.75 + 1.2 * exp(-dot(q, q) * 5.0);
  if (pat == 27) lk *= 0.7 + 1.4 * exp(-dot(q, q) * 6.0);
  vec3 irr = (sky * skyK + lampC * lampK * lk * (shop ? max(uGain.x, 1.8) * 1.1 : uGain.x)) * ao * ao;

  // direct sun
  reflectedLight.directDiffuse = vec3(0.0); reflectedLight.directSpecular = vec3(0.0);
  float nl = dot(N, uSunL);
  if (uSun.w > 0.0 && nl > 0.0 && !shop && !room2) {
#ifdef SH_CHEAP
    reflectedLight.directDiffuse = uSun.rgb * 0.12 * skyK * material.diffuseColor * RECIPROCAL_PI;
#else
    float sv = shSun(vLoc + N * 0.08);
    if (sv > 0.0) {
      IncidentLight sl; sl.color = uSun.rgb * sv * uGain.y * (lower ? 2.4 : vLoc.y < F2 ? 0.6 : 0.5); sl.direction = mat3(viewMatrix) * (transpose(mat3(uToLocal)) * uSunL); sl.visible = true;
      RE_Direct_Physical(sl, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      reflectedLight.directSpecular = shSafe(reflectedLight.directSpecular) * 0.5;
    }
#endif
  }

  vec3 R = reflect(-Vl, N);
  vec3 fill = irr * RECIPROCAL_PI;
  vec3 rad = fill;
#ifndef SH_CHEAP
  if (uRefl.z > 0.0 && (rough < 0.75 || metal > 0.1)) {
    bool mirror = uRefl.y > 0.0 && N.y > 0.95 && abs(vLoc.y - uRefl.x) < 0.03 && rough < 0.5;
    float mk = mirror ? uRefl.y * (1.0 - smoothstep(0.35, 0.5, rough)) : 0.0;
    if (mk < 1.0) {
      vec3 pr = shProbe(vLoc, normalize(R + vec3(jit.x, 0.0, jit.y)), rough);
      // occlude the open-hall probe under slabs and inside rooms
      float occ = shop ? 0.35 : (lower ? mix(0.35, 1.0, smoothstep(0.1, 0.7, skyK)) : 1.0);
      rad = mix(fill, pr, occ) * mix(ao, 1.0, 0.4);
    }
    if (mirror) {
      vec4 rc = uReflM * vec4(wPos, 1.0);
      vec2 ruv = rc.xy / rc.w + jit;
      // polished stone stretches reflections toward the viewer
      float lod = 0.6 + max(rough - 0.04, 0.0) * 14.0, len = 0.006 + rough * 0.16;
      vec3 pr2 = vec3(0.0);
#ifdef SH_LEAN
      vec2 o = vec2(0.0, len * 0.7);
      pr2 = shSafe(textureLod(tRefl, ruv, lod).rgb * 0.4 + (textureLod(tRefl, ruv + o, lod + 0.5).rgb + textureLod(tRefl, ruv - o, lod + 0.5).rgb) * 0.3);
#else
      for (int i = -2; i <= 2; i++) { float o = float(i) / 2.0; pr2 += shSafe(textureLod(tRefl, ruv + vec2(0.0, o * len), lod).rgb) * (1.0 - 0.6 * abs(o)); }
      pr2 /= 3.2;
#endif
      rad = mix(rad, pr2 * mix(ao, 1.0, 0.5) * sheen, mk);
    }
  }
#endif
  irradiance = irr * uGain.y;
  radiance = rad * uGain.y * specK;
}
`;


const WEAR = `vec4 shWearMasks(vec2 uv, float fp) { return textureLod(tNoise, uv, log2(max(fp * 512.0, 1.0))).raba * 0.7 + 0.15; }
#define WEAR_HOST_MASKS shWearMasks
#ifdef SH_LEAN
#define WEAR_LITE
#endif
${wearGlsl}`;

// The venue supplies all of its own light, so the scene's lights are skipped.
const NO_SCENE_LIGHTS = '#undef RE_Direct\n#undef RE_Direct_RectArea\n#include <lights_fragment_begin>\n#define RE_Direct RE_Direct_Physical\n';

/** GLSL twin of foldY(). `c` is the camera's local height; returns the scale along the view ray. */
const FOLD = /* glsl */ `
uniform float uFold;
vec4 shFold(vec4 mv, float y) {
  const float K = ${f(L.KNEE)}, M = ${f(L.FOLD)}, H = ${f(L.HIGH)};
  if (y <= K || uFold < -0.5) return mv;
  float c = (uToLocal * vec4(cameraPosition, 1.0)).y;
  if (uFold < 0.5 || c > K - 0.5) { mv.xyz += mat3(viewMatrix) * vec3(0.0, (y - K) * ((M - K) / (H - K) - 1.0), 0.0); return mv; }
  float k = K - c, a = (1.0 / k - 1.0 / (M - c)) / (1.0 / k - 1.0 / (H - c));
  mv.xyz /= a + (1.0 - a) / k * (y - c);
  return mv;
}
`;

/**
 * Shared lit material. `mode` picks opaque, reflective-pass or signage variants. With a baked deck
 * texture in `u.tDeck` the lean path for low and medium is used; the full path is kept for high and ultra.
 */
export function surfaceMaterial(u: Uniforms, mode: 'main' | 'cheap' | 'sign') {
  const lean = !!u.tDeck.value;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.defines = { ...(m as THREE.MeshStandardMaterial).defines, SR_NO_SURFACE: '', SR_NO_DIRECT: '', SR_NO_INDIRECT: '', ...(lean ? { SH_LEAN: '' } : {}), ...(mode === 'cheap' ? { SH_CHEAP: '' } : mode === 'sign' ? { SH_SIGN: '' } : {}) };
  m.userData.owned = true;
  // The venue drives the shared wear layer itself, so the automatic patch stays off.
  m.userData.wear = 'own';
  return extendMaterial(m, {
    id: 'shoppes-' + mode + (lean ? '-lean' : ''), uniforms: { ...u, ...wearUniforms },
    apply(sh) {
      sh.vertexShader = 'attribute vec4 aSurf; attribute vec4 aLight; varying vec4 vSurf; varying vec4 vLight; varying vec2 vTx; varying vec3 vLoc; uniform mat4 uToLocal;\n' + (mode === 'cheap' ? '' : FOLD) +
        inject(sh.vertexShader, 'begin_vertex', 'vSurf = aSurf; vLight = aLight; vTx = uv; vLoc = (uToLocal * modelMatrix * vec4(transformed, 1.0)).xyz;');
      if (mode !== 'cheap') sh.vertexShader = inject(sh.vertexShader, 'project_vertex', 'gl_Position = projectionMatrix * shFold(mvPosition, vLoc.y);');
      let fs = inject(sh.fragmentShader, 'common', PARS + (mode === 'sign' ? 'uniform sampler2D tAtlas;' : mode === 'main' ? WEAR : ''));
      fs = inject(fs, 'lights_physical_fragment', SURF, 'before');
      fs = inject(fs, 'lights_fragment_end', LIGHT, 'before').replace('#include <lights_fragment_begin>', NO_SCENE_LIGHTS);
      // camera-like toe and shoulder around mid grey
      if (mode !== 'cheap') fs = inject(fs, 'opaque_fragment', `{ float g = max(uGain.y, 1e-3) * 0.25, l = dot(outgoingLight, vec3(0.3, 0.6, 0.1)); outgoingLight *= clamp(pow(max(l / g, 1e-3), 0.05), 0.8, 1.2); }`, 'before');
      fs = inject(fs, 'opaque_fragment', `outgoingLight = shLimit(outgoingLight, ${mode === 'cheap' ? '12.0' : '64.0'});`, 'before');
      sh.fragmentShader = fs;
    },
  });
}

const VERT = /* glsl */ `
attribute vec4 aLight; attribute vec3 color; varying vec3 vW, vL, vC; varying vec4 vLi; varying vec2 vUv; uniform mat4 uToLocal;${FOLD}
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vL = (uToLocal * w).xyz; vC = color; vLi = aLight; vUv = uv; gl_Position = projectionMatrix * shFold(viewMatrix * w, vL.y); }`;

/** Clear glazing. Vertex colour tints; aLight.y carries opacity. Premultiplied output. */
export function glassMaterial(u: Uniforms) {
  return new THREE.ShaderMaterial({
    uniforms: bindSharedUniforms({ ...u }), vertexShader: VERT, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    fragmentShader: SR_GLSL + COMMON + /* glsl */ `
varying vec3 vW, vL, vC; varying vec4 vLi; varying vec2 vUv;
void main() {
  vec3 n = normalize(cross(dFdx(vL), dFdy(vL)));
  vec3 cam = (uToLocal * vec4(cameraPosition, 1.0)).xyz;
  vec3 v = normalize(cam - vL); if (dot(n, v) < 0.0) n = -n;
  float nv = max(dot(n, v), 0.0);
  // each pane sits slightly out of true; hands leave a faint haze
  vec2 gp = vec2(vL.x + vL.z, vL.y);
  float pane = fract(sin(floor(gp.x / 1.6) * 91.7) * 4375.5);
  vec4 gn = texture2D(tNoise, gp * 0.6);
  float hgt = vL.y - (vL.y < F1 - 0.05 ? F0 : F1);
  float haze = smoothstep(0.55, 0.95, gn.a + (gn.b - 0.5) * 0.4) * (1.0 - smoothstep(0.2, 0.6, abs(hgt - 1.1)));
  n = normalize(n + vec3(pane - 0.5, gn.r - 0.5, fract(pane * 7.0) - 0.5) * 0.012);
  float F = 0.04 + 0.55 * pow(1.0 - nv, 4.0);
  vec3 R = reflect(-v, n);
  vec3 amb = (uSky * vLi.x + vec3(1.0, 0.9, 0.78) * vLi.z * 2.55 * uGain.x) * 0.318;
  vec3 refl = uRefl.z > 0.0 ? shProbe(vL, R, 0.08 + haze * 0.3) : amb;
  float a = vLi.y + haze * 0.025;
  vec3 c = (refl * F + vC * amb * a) * uGain.y;
  gl_FragColor = vec4(c, clamp(a + F * 0.5, 0.0, 0.9));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}

/** Sky seen through the roof glazing. uv.x < -50 marks infill seen only in secondary passes. */
export function skyMaterial(u: Uniforms) {
  return new THREE.ShaderMaterial({
    uniforms: bindSharedUniforms({ ...u }), vertexShader: VERT, side: THREE.FrontSide,
    fragmentShader: fogGlsl() + COMMON + /* glsl */ `
varying vec3 vW, vL, vC; varying vec4 vLi; varying vec2 vUv;
void main() {
  vec3 d = normalize(vW - cameraPosition);
  vec3 dl = mat3(uToLocal) * d;
  float night = uGain.w;
  vec3 col;
  if (vUv.x < -50.0) {
    // stand-in for the view outdoors in reflections
    float lum = dot(uSky, vec3(0.33)) * 0.35;
    col = mix(vec3(0.5, 0.48, 0.45) * lum + vec3(0.12, 0.09, 0.06), uSky * 0.6, smoothstep(-0.1, 0.25, d.y));
  } else {
    float h = max(d.y, 0.0);
    vec3 sky = mix(srHorizonColor, srSkyColor, pow(h, 0.5));
    vec2 cp = d.xz / (h + 0.08);
    float cl = texture2D(tNoise, cp * 0.08 + uClock * 0.0005).r * 0.75 + texture2D(tNoise, cp * 0.3).r * 0.25;
    cl = smoothstep(0.55 - srCloudCover * 0.3, 0.85, cl);
    float lum = dot(sky, vec3(0.33));
    sky = mix(sky, vec3(lum * 1.25) + uSun.rgb * 0.12, cl * 0.6);
    float sd = max(dot(dl, uSunL), 0.0);
    sky += uSun.rgb * (pow(sd, 24.0) * 0.15);
    sky *= 1.15;
    sky = max(sky, vec3(0.01, 0.013, 0.02) * night);
    // neighbouring roofs and towers low in the view
    float az = atan(d.x, d.z);
    float cell = floor(az * 9.0), rnd = fract(sin(cell * 12.9898) * 43758.5453);
    float side = abs(dl.x);
    float top = 0.06 + 0.16 * rnd + 0.08 * side;
    if (d.y < top) {
      vec2 w = vec2(az * 160.0, d.y * 150.0);
      float fr = fract(sin(dot(floor(w), vec2(41.3, 289.1))) * 15731.7);
      vec3 bld = mix(vec3(0.16, 0.2, 0.24), vec3(0.42, 0.4, 0.37), step(0.6, rnd)) * (lum * 1.3 + uSun.rgb * 0.08);
      bld *= 0.8 + 0.3 * step(0.5, fract(w.y));
      bld += vec3(0.22, 0.16, 0.1) * step(0.93, fr) * step(0.2, fract(w.x)) * step(0.3, fract(w.y)) * night + vec3(0.03, 0.025, 0.02) * night;
      sky = mix(bld, sky, 0.35 + 0.25 * rnd);
    }
    col = sky * vC;
  }
  col *= uGain.y;
  col = srApplyFog(col, vW);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}
