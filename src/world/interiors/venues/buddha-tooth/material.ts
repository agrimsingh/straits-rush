import * as THREE from 'three';
import { Rng } from '../../../../core/rng';
import { extendMaterial, inject } from '../../../../render/lighting/shared';
import { BAKED } from '../../../../render/materials/baked';
import { textureSet } from '../../../../render/materials/textures';
import { FACE_GLSL } from './head';
import * as L from './layout';

const f = (v: number) => v.toFixed(3);
/** Grade matched to photographs of the hall: saturation, contrast, fixture gain, fill gain. */
const LOOK: [number, number, number, number] = [1.04, 1.4, 1.1, 0.85];
export const PLAN = { x0: -9.6, z0: -36, w: 19.2, h: 55, nx: 256, nz: 736 };

/** Tileable value noise: r broad, g medium, b fine, a streaky. */
export function* noiseSteps(): Generator<void, THREE.DataTexture> {
  const N = 256, rng = new Rng('bt-noise'), out = new Uint8Array(N * N * 4);
  const G = Float32Array.from({ length: 4096 }, () => rng.next());
  const at = (i: number, j: number, nx: number, ny: number, s: number) => G[((((j % ny) + ny) % ny + s * 7) & 63) * 64 + ((((i % nx) + nx) % nx + s * 13) & 63)];
  const nz = (x: number, y: number, nx: number, ny: number, s: number) => {
    const fx = x * nx, fy = y * ny, i = fx | 0, j = fy | 0; let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    return (at(i, j, nx, ny, s) * (1 - u) + at(i + 1, j, nx, ny, s) * u) * (1 - v) + (at(i, j + 1, nx, ny, s) * (1 - u) + at(i + 1, j + 1, nx, ny, s) * u) * v;
  };
  const fbm = (x: number, y: number, nx: number, ny: number, s: number) => (nz(x, y, nx, ny, s) * 0.55 + nz(x, y, nx * 2, ny * 2, s + 1) * 0.3 + nz(x, y, nx * 4, ny * 4, s + 2) * 0.15 - 0.5) * 2 + 0.5;
  const c = (v: number) => Math.max(0, Math.min(255, v * 255));
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, k = (y * N + x) * 4;
      out[k] = c(fbm(u, v, 4, 4, 1)); out[k + 1] = c(fbm(u, v, 12, 12, 5)); out[k + 2] = c(nz(u, v, 64, 64, 9) * 0.6 + rng.next() * 0.4); out[k + 3] = c(fbm(u, v, 16, 2, 11));
    }
    if (y % 32 === 31) yield;
  }
  const t = new THREE.DataTexture(out, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export interface Occ { x0: number; z0: number; x1: number; z1: number; k?: number }
/** Floor occlusion. */
export function* planTexture(occ: Occ[]): Generator<void, THREE.DataTexture> {
  const { x0, z0, w, h, nx, nz } = PLAN, d = new Float32Array(nx * nz).fill(1), s = w / nx;
  let n = 0;
  for (const o of occ) {
    if (++n % 12 === 0) yield;
    const R = 0.7, k = o.k ?? 0.7;
    for (let j = Math.max(0, Math.floor((o.z0 - R - z0) / s)); j <= Math.min(nz - 1, (o.z1 + R - z0) / s); j++) for (let i = Math.max(0, Math.floor((o.x0 - R - x0) / s)); i <= Math.min(nx - 1, (o.x1 + R - x0) / s); i++) {
      const x = x0 + (i + 0.5) * s, z = z0 + (j + 0.5) * s, dist = Math.hypot(Math.max(o.x0 - x, 0, x - o.x1), Math.max(o.z0 - z, 0, z - o.z1));
      d[j * nx + i] = Math.min(d[j * nx + i], 1 - k * (0.6 * Math.exp(-dist / 0.1) + 0.4 * Math.exp(-dist / 0.35)));
    }
  }
  const b = new Uint8Array(nx * nz * 4);
  for (let i = 0; i < d.length; i++) { b[i * 4] = d[i] * 255; b[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(b, nx, nz);
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export const SCANS = { tStone: 'marble', tWood: 'timber', tCloth: 'fabric' } as const;
const lum = (n: string) => { const a = BAKED[n].albedo; return f(a[0] * 0.3 + a[1] * 0.6 + a[2] * 0.1); };

export function makeUniforms(noise: THREE.Texture, plan: THREE.Texture, atlas: THREE.Texture) {
  const scan = Object.fromEntries(Object.entries(SCANS).map(([k, n]) => [k, textureSet(n).uniforms.srmAlbedo])) as Record<keyof typeof SCANS, { value: THREE.Texture }>;
  return {
    ...scan, tNoise: { value: noise }, tPlan: { value: plan }, tAtlas: { value: atlas },
    tProbe: { value: null as THREE.Texture | null }, tRefl: { value: null as THREE.Texture | null },
    uToLocal: { value: new THREE.Matrix4() }, uReflM: { value: new THREE.Matrix4() },
    /** x overall gain, y emissive gain, z daylight at doors. */ uGain: { value: new THREE.Vector4(1, 1, 1, 0) },
    /** x planar on, y probe on. */ uRefl: { value: new THREE.Vector4() },
    uProbe: { value: new THREE.Vector3() },
    /** x saturation, y contrast, z key balance, w fill. */ uLook: { value: new THREE.Vector4(...LOOK) },
  };
}
export type Uniforms = ReturnType<typeof makeUniforms>;

const PARS = /* glsl */ `
varying vec4 vSurf, vLight; varying vec2 vTx; varying vec3 vLoc;
uniform sampler2D tNoise, tPlan, tAtlas, tRefl, tStone, tWood, tCloth; uniform samplerCube tProbe;
uniform mat4 uToLocal, uReflM; uniform vec4 uGain, uRefl, uLook; uniform vec3 uProbe;
vec2 gdx, gdy;
float btScan(sampler2D t, vec2 uv, float sc, float mean) { return clamp(dot(textureGrad(t, uv * sc, gdx * sc, gdy * sc).rgb, vec3(0.3, 0.6, 0.1)) / mean, 0.5, 1.6); }
vec4 btN(vec2 uv, float sc) { return textureGrad(tNoise, uv * sc, gdx * sc, gdy * sc); }
float btHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 btPlan(vec2 p) { return (p - vec2(${f(PLAN.x0)}, ${f(PLAN.z0)})) / vec2(${f(PLAN.w)}, ${f(PLAN.h)}); }
vec3 btBump(vec3 v, vec3 n, float h) {
  vec3 px = dFdx(v), py = dFdy(v); float hx = dFdx(h), hy = dFdy(h);
  vec3 r1 = cross(py, n), r2 = cross(n, px); float det = dot(px, r1);
  vec3 o = abs(det) * n - sign(det) * (hx * r1 + hy * r2);
  return dot(o, o) > 1e-30 ? normalize(o) : n;
}
// Soft studio-like surroundings of the hall, used for gilding and as a fallback for the probe.
vec3 btEnv(vec3 r, float rough) {
  float up = smoothstep(-0.2 - rough * 0.4, 0.8, r.y);
  vec3 c = mix(vec3(0.05, 0.04, 0.03), vec3(0.30, 0.17, 0.11), smoothstep(-0.6, 0.05, r.y));
  c = mix(c, vec3(1.05, 0.88, 0.64), up);
  float band = exp(-pow(abs(r.y - 0.28) / (0.04 + rough * 0.25), 2.0));
  c += vec3(1.0, 0.85, 0.65) * band * 1.3;
  c *= 0.7 + 0.6 * smoothstep(-0.3, 0.9, sin(atan(r.x, r.z + 1e-4) * 5.0 + r.y * 3.0));
  float key = pow(max(dot(r, normalize(vec3(0.45, 0.55, 0.7))), 0.0), mix(60.0, 6.0, rough));
  float key2 = pow(max(dot(r, normalize(vec3(-0.6, 0.35, 0.7))), 0.0), mix(40.0, 6.0, rough));
  return c + vec3(1.0, 0.9, 0.75) * (key * 4.5 + key2 * 2.4);
}
vec3 btProbe(vec3 p, vec3 r, float rough) {
  vec3 lo = vec3(${f(-L.GX)}, 0.0, ${f(L.ZA)}), hi = vec3(${f(L.GX)}, ${f(L.CEIL)}, ${f(L.ZV)});
  vec3 q = clamp(p, lo + 0.2, hi - 0.2), rr = r + vec3(equal(r, vec3(0.0))) * 1e-4;
  vec3 t3 = max((hi - q) / rr, (lo - q) / rr);
  vec3 d = normalize(mix(q + r * min(t3.x, min(t3.y, t3.z)) - uProbe, r * 8.0, rough * 0.7));
  return textureLod(tProbe, transpose(mat3(uToLocal)) * d, rough * 7.0).rgb;
}
${FACE_GLSL}`;

const SURF = /* glsl */ `
int pat = int(vSurf.w * 31.875 + 0.5);
float rough = vSurf.x, metal = vSurf.y, emit = vSurf.z * 7.97;
vec3 alb = diffuseColor.rgb;
vec2 P = vTx; gdx = dFdx(P); gdy = dFdy(P);
float fw = max(length(gdx), length(gdy)) + 1e-5, near = 1.0 - smoothstep(0.004, 0.03, fw);
float bump = 0.0, sheen = 1.0; vec2 jit = vec2(0.0);
#ifdef BT_CUT
if (textureGrad(tAtlas, P, gdx, gdy).a < 0.5) discard;
#endif
if (pat == 20 || pat == 21) {
  vec3 t = textureGrad(tAtlas, P, gdx, gdy).rgb;
  float l = dot(t, vec3(0.3, 0.6, 0.1));
  alb *= t;
  metal *= smoothstep(0.12, 0.45, l) * smoothstep(0.0, 0.25, t.r - t.b);
  bump = l * 0.006 * (pat == 20 ? 1.0 : 0.0);
  rough += (0.5 - l) * 0.15;
} else if (pat == 16) {
  // dark polished stone in large slabs with hairline joints
  vec2 Q = vLoc.xz; gdx = dFdx(Q); gdy = dFdy(Q);
  vec2 g = Q / 1.2, id = floor(g), fr = fract(g); float r1 = btHash(id), r2 = btHash(id + 7.1);
  float ed = min(min(fr.x, 1.0 - fr.x), min(fr.y, 1.0 - fr.y)) * 1.2;
  float joint = (1.0 - smoothstep(0.001, 0.003 + fw, ed)) * (1.0 - smoothstep(0.01, 0.05, fw));
  float sc = btScan(tStone, fr * 0.4 + vec2(r1, r2) * 0.6, 1.0, ${lum('marble')});
  vec4 n = btN(Q, 0.12), n2 = btN(Q, 0.7); float grain = btN(Q + r1, 3.0).b;
  // traffic dulls the polish along the aisles
  float lane = max(exp(-Q.x * Q.x / 1.5), exp(-(abs(Q.x) - 7.0) * (abs(Q.x) - 7.0) / 0.4)) * (0.5 + n.g);
  alb *= (0.93 + 0.14 * r1) * (0.75 + 0.25 * sc) * (0.9 + 0.2 * grain * near + 0.1 * (1.0 - near)) * (1.0 + 0.12 * lane);
  alb *= 1.0 - 0.25 * joint;
  rough = rough * (0.6 + 0.9 * n.r) + (r2 - 0.5) * 0.04 + joint * 0.2 + lane * 0.06 + (n2.a - 0.5) * 0.08;
  sheen = 0.75 + 0.35 * n.g - 0.2 * lane;
  jit = (vec2(r1, r2) - 0.5) * 0.0015 + (n2.rg - 0.5) * 0.004;
} else if (pat == 23) {
  vec2 m = btFace(vec3(P, vLight.x), fw) ;
  alb = mix(alb, vec3(0.42, 0.09, 0.05), m.y * 0.65);
  alb = mix(alb, vec3(0.025, 0.018, 0.015), m.x * 0.9);
  metal *= 1.0 - max(m.x, m.y * 0.6);
} else if (pat == 29) {
  // fine chased ornament on gilding
  vec2 g = P / 0.05; g.x += 0.5 * mod(floor(g.y), 2.0); vec2 fr = fract(g) - 0.5;
  float k = 1.0 - smoothstep(0.004, 0.02, fw), rd = length(fr), an = atan(fr.y, fr.x);
  float o = (0.5 + 0.5 * sin(rd * 22.0 + an * 2.0)) * k;
  alb *= 1.0 - 0.4 * o; rough += 0.15 * o; bump = o * 0.0015;
}
#ifndef BT_CHEAP
else if (pat == 1) { vec4 n = btN(P, 1.3); alb *= 0.92 + 0.16 * n.g; rough += (n.g - 0.5) * 0.1; }
else if (pat == 17) {
  float w = btScan(tWood, P.yx, 0.8, ${lum('timber')}); vec4 n = btN(P, 0.5);
  vec4 n3 = btN(vLoc.xz + vLoc.y * 0.7, 0.15);
  // scuffs near the floor and handling marks at hand height
  float wear = (1.0 - smoothstep(0.0, 0.35, vLoc.y)) * n.g + 0.5 * exp(-(vLoc.y - 1.1) * (vLoc.y - 1.1) * 16.0) * n.a;
  alb *= (0.9 + 0.1 * w) * (0.88 + 0.24 * n3.r) * (1.0 + 0.15 * wear);
  rough = rough * (0.7 + 0.7 * n.g) + (w - 1.0) * 0.3 + wear * 0.25 + (n.a - 0.5) * 0.12;
} else if (pat == 18) { vec4 n = btN(P, 4.0); alb *= 0.95 + 0.1 * n.g; rough *= 0.85 + 0.3 * n.r + 0.2 * (n.b - 0.5) * near; }
else if (pat == 19) { float c = btScan(tCloth, P, 2.0, ${lum('fabric')}); alb *= (0.6 + 0.4 * c) * (0.92 + 0.16 * btN(P, 0.8).r); }
else if (pat == 22) { vec4 n = btN(P, 1.5); alb *= 0.95 + 0.1 * n.g; rough *= 0.9 + 0.2 * n.g; }
else if (pat == 24) {
  // brocade: fine staggered roundels in gold thread, with gilded borders from vLight.x
  vec2 g = P / 0.08; g.x += 0.5 * mod(floor(g.y), 2.0);
  vec2 fr = fract(g) - 0.5; float rd = length(fr), an = atan(fr.y, fr.x), aa = 0.02 + fw * 6.0;
  float pet = 0.2 + 0.05 * cos(an * 8.0);
  float ros = (1.0 - smoothstep(pet - aa, pet + aa, rd)) * (0.45 + 0.55 * smoothstep(0.1, 0.16, rd)) ;
  ros = max(ros, 1.0 - smoothstep(0.05, 0.05 + aa, rd));
  vec2 g3 = mat2(0.707, 0.707, -0.707, 0.707) * P / 0.04, f3 = abs(fract(g3) - 0.5);
  float weave = (1.0 - smoothstep(0.05, 0.2, 0.5 - max(f3.x, f3.y))) * (1.0 - smoothstep(0.002, 0.008, fw));
  float k = 1.0 - smoothstep(0.005, 0.025, fw);
  float m = mix(0.2, ros * 0.35 + weave * 0.2, k);
  float edge = smoothstep(0.4, 0.6, vLight.x);
  m = max(m, edge);
  alb = mix(alb, vec3(0.8, 0.62, 0.32), m * 0.7);
  metal = mix(metal, 0.8, m * 0.7);
  rough = mix(rough, 0.4, edge);
  bump = m * 0.001 * k;
} else if (pat == 25) { float w = btScan(tWood, P, 0.8, ${lum('timber')}); alb *= 0.55 + 0.45 * w; }
else if (pat == 26 || pat == 30) { vec4 n = btN(P, 0.6); alb *= 0.95 + 0.1 * n.r; if (pat == 30) alb *= 0.6 + 0.4 * btScan(tStone, P, 0.7, ${lum('marble')}); }
else if (pat == 27) { alb *= 0.7 + 0.5 * P.y; alb *= 1.0 + 0.25 * (1.0 - smoothstep(0.0, 0.15, abs(P.x))); }
#endif
rough = clamp(rough, 0.05, 1.0);
alb = max(mix(vec3(dot(alb, vec3(0.3, 0.6, 0.1))), alb, uLook.x), 0.0);
#ifndef BT_CHEAP
vec3 bn = btBump(-vViewPosition, normal, bump);
if (bump != 0.0 || pat == 20) normal = bn;
#endif
roughnessFactor = rough; metalnessFactor = metal; diffuseColor.rgb = alb;
// glazed doors at the front follow the daylight outside
if (vLoc.z > ${f(L.ZF - 0.2)} && emit > 1.0 && pat == 20) emit *= 0.15 + 0.85 * uGain.z;
totalEmissiveRadiance = alb * emit * uGain.y * uGain.x;
`;

const LIGHT = /* glsl */ `
{
  vec3 N = mat3(uToLocal) * (transpose(mat3(viewMatrix)) * geometryNormal);
  vec3 wPos = transpose(mat3(viewMatrix)) * (geometryPosition - viewMatrix[3].xyz);
  vec3 V = mat3(uToLocal) * (transpose(mat3(viewMatrix)) * geometryViewDir);
  vec3 p = vLoc; float ax = abs(p.x), sx = sign(p.x + 1e-4);
  float ao = vLight.y, gain = vLight.z * 2.55;
  vec3 warm = vec3(1.0, 0.83, 0.64), soft = vec3(1.0, 0.91, 0.79), red = vec3(1.0, 0.62, 0.52);
  vec3 irr, fillL;
  float key = 0.0, KG = uLook.z; vec3 K = normalize(vec3(0.0, 1.0, 0.3));
  bool hall = p.z > ${f(L.ZA - 0.05)} && p.z < ${f(L.ZV + 0.02)};
  if (hall) {
    // distance inside the open well
    float well = min(${f(L.GX)} - ax, min(p.z - ${f(L.GZ0)}, ${f(L.GZ1)} - p.z));
    float open_ = smoothstep(-1.4, 1.2, well);
    // bounce: pale from the ceiling, redder from the walls
    fillL = mix(red * 0.16, warm * 0.26, 0.5 + 0.5 * N.y) * (0.45 + 0.55 * open_);
    // downlights in the coffers, on a 2.7 m grid
    vec3 Kd = normalize(vec3(-p.x * 0.08, 1.0, 0.25));
    vec2 lp = p.xz - vec2(${f(-L.COF.x + 1.35)}, ${f(L.COF.z0 + 1.35)});
    vec2 pool = (fract(lp / 2.7 + 0.5) - 0.5) * 2.7;
    float spread = 0.6 + (${f(L.CEIL)} - p.y) * 0.18;
    float cone = exp(-dot(pool, pool) / (spread * spread));
    float broad = 0.75 + 0.25 * sin(p.z * 0.45 + 1.0);
    float down = max(dot(N, Kd) * 0.85 + 0.15, 0.0) * open_ * (0.5 + 1.0 * cone) * broad;
    irr = soft * down * 1.3;
    key = down; K = Kd;
    // bounce onto the ceiling, brightest over the middle and near each fitting
    float ceil = smoothstep(6.6, 7.8, p.y);
    float mid = 1.0 - 0.45 * smoothstep(1.0, 7.5, ax);
    irr += warm * ceil * (0.9 + 0.9 * max(-N.y, 0.0)) * mid * (0.8 + 0.5 * cone) * (0.5 + 0.5 * open_);
    // frieze washed from the strip above it
    float fz = smoothstep(${f(L.SOFFIT - 0.1)}, ${f(L.SOFFIT + 0.15)}, p.y) * (1.0 - smoothstep(${f(L.GAL - 0.05)}, ${f(L.GAL + 0.1)}, p.y)) * exp(-abs(well) * 2.5);
    float fall = 0.6 + 1.4 * smoothstep(${f(L.SOFFIT)}, ${f(L.GAL)}, p.y);
    irr += soft * fz * fall * (0.8 + 1.3 * (0.5 + 0.5 * N.y));
    // wall cabinets lit by the downlights under the gallery
    float under = 1.0 - smoothstep(${f(L.SOFFIT - 0.1)}, ${f(L.SOFFIT + 0.05)}, p.y);
    float along = sx < 0.0 ? ${f(L.GZ1 - 0.9)} - p.z : p.z - ${f(L.GZ0 + 0.9)};
    float dzl = (fract(along / ${f(L.DOWN)} + 0.5) - 0.5) * ${f(L.DOWN)};
    float drop = ${f(L.SOFFIT)} - p.y, rad_ = 0.35 + drop * 0.45;
    float spot = exp(-dzl * dzl / (rad_ * rad_));
    float wall = exp(-max(${f(L.CAB - 0.4)} - ax, 0.0) / 1.3) * under * step(${f(L.GZ0 - 1.0)}, p.z);
    vec3 Kw = normalize(vec3(sx * ${f(L.GX + 0.6)} - p.x, max(drop, 0.4), 0.0));
    irr += warm * wall * (0.45 + 1.5 * spot) * (0.35 + 1.2 * max(dot(N, Kw), 0.0)) * (1.6 / (1.0 + drop * 0.35));
    // gallery recess: dim, with warm spill from the glazing
    float gal = smoothstep(${f(L.GAL - 0.05)}, ${f(L.GAL + 0.1)}, p.y) * (1.0 - open_);
    irr += warm * gal * 0.16 * (0.5 + 0.5 * cos(p.z * 2.8 + p.x * 2.8));
    // mural over the entrance
    float mur = smoothstep(${f(L.GZ1)}, ${f(L.ZV - 0.3)}, p.z) * step(${f(L.GAL)}, p.y) * (1.0 - smoothstep(4.4, 5.0, ax));
    irr += soft * mur * 1.2;
    // shrine: two broad keys from the front corners
    float sh = (1.0 - smoothstep(${f(L.DAIS.z - 0.5)}, ${f(L.DAIS.z + 2.0)}, p.z)) * (1.0 - smoothstep(${f(L.SHRINE - 0.4)}, ${f(L.SHRINE + 0.6)}, ax));
    vec3 k1 = normalize(vec3(3.5, 7.2, -8.5) - p), k2 = normalize(vec3(-3.5, 7.2, -8.5) - p);
    float s1 = max(dot(N, k1) * 0.85 + 0.15, 0.0), s2 = max(dot(N, k2) * 0.85 + 0.15, 0.0);
    float focus = (0.4 + 0.95 * (1.0 - smoothstep(2.5, 6.0, ax))) * (0.35 + 0.75 * smoothstep(0.6, 2.6, p.y));
    // the silk backdrop sits a step below the gilded figures
    focus *= 1.0 - 0.38 * (1.0 - smoothstep(${f(L.ZA + 0.1)}, ${f(L.ZA + 0.3)}, p.z));
    irr = mix(irr, irr * 0.4 + mix(warm, soft, 0.6) * (s1 * 1.9 + s2 * 0.95) * focus, sh);
    if (sh > 0.5) { K = k1; key = s1 * focus * 1.3; }
    // light spilling from the shrine into the hall
    irr += warm * 0.6 * exp(-max(p.z - ${f(L.DAIS.z)}, 0.0) / 5.0) * max(-N.z * 0.7 + 0.3, 0.0) * (1.0 - sh);
    // glow around the hanging lanterns
    vec3 lv = vec3(sx * 5.3, 6.8, -12.3) - p;
    irr += warm * 1.2 / (1.0 + dot(lv, lv) * 0.8) * max(dot(N, normalize(lv)) * 0.7 + 0.3, 0.0);
  } else {
    // vestibule, rear corridor and passage
    vec2 q = p.z < ${f(L.ZB)} ? vec2(p.x, (fract(p.z / 3.0) - 0.5) * 3.0) : (fract(p.xz / 3.0) - 0.5) * 3.0;
    float pool = exp(-dot(q, q) * 0.7);
    fillL = warm * (0.3 + 0.1 * N.y);
    irr = soft * (0.25 + 1.1 * pool) * (0.5 + 0.5 * max(N.y, 0.0));
    key = pool * 0.6;
    float door = min(abs(p.z - ${f(L.frontEnd)}), abs(p.z - ${f(L.rearEnd)}));
    irr += vec3(0.88, 0.94, 1.0) * uGain.z * 1.6 * exp(-door / 3.0);
  }
  irr = irr * KG + fillL * uLook.w + warm * vLight.w * 1.5;
  if (p.y < 0.05 && N.y > 0.7) ao *= textureLod(tPlan, btPlan(p.xz), 0.0).r;
  else if (p.y < 0.6) ao *= mix(0.55 + 0.45 * textureLod(tPlan, btPlan(p.xz + N.xz * 0.3), 2.0).r, 1.0, p.y / 0.6);
  irr *= ao * gain;
  // contrast about a mid grey
  float il = max(dot(irr, vec3(0.3, 0.6, 0.1)), 1e-4);
  irr *= pow(il / 0.8, uLook.y - 1.0);

  vec3 R = reflect(-V, N);
  vec3 fill = irr * RECIPROCAL_PI;
  float lvl = clamp(dot(irr, vec3(0.33)) * 0.8, 0.08, 2.2);
  vec3 env = btEnv(R, rough) * lvl;
  vec3 rad = fill;
#ifndef BT_CHEAP
  if (uRefl.y > 0.0 && (rough < 0.8 || metal > 0.1)) {
    vec3 pr = btProbe(p, R, rough) * mix(0.35, 1.0, ao) * (hall ? 1.0 : 0.5);
    rad = mix(pr, env, metal * 0.65);
    if (uRefl.x > 0.0 && N.y > 0.95 && p.y < 0.02 && rough < 0.5) {
      vec4 rc = uReflM * vec4(wPos, 1.0); vec2 ruv = rc.xy / rc.w + jit;
      float lod = rough * 12.0;
      vec3 m = textureLod(tRefl, ruv, lod).rgb * 0.5 + textureLod(tRefl, ruv + vec2(0.0, 0.01 + rough * 0.1), lod + 0.7).rgb * 0.25 + textureLod(tRefl, ruv - vec2(0.0, 0.008 + rough * 0.08), lod + 0.7).rgb * 0.25;
      rad = m * sheen * mix(ao, 1.0, 0.4);
    }
  } else
#endif
  rad = mix(fill, env, metal);
  vec3 H = normalize(K + V);
  float sp = pow(max(dot(N, H), 0.0), mix(160.0, 10.0, rough)) * (1.0 - rough) * key * ao * gain;
  vec3 spec = mix(vec3(0.08), alb, metal) * soft * sp * (2.6 + 3.0 * metal);
  rad = rad / (1.0 + max(rad.r - 6.0, 0.0) * 0.4);
  reflectedLight.directDiffuse = vec3(0.0);
  reflectedLight.directSpecular = spec * uGain.x;
  irradiance = irr * uGain.x;
  radiance = rad * uGain.x;
}
`;

export function hallMaterial(u: Uniforms, mode: 'main' | 'cheap' | 'cut') {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: mode === 'cut' ? THREE.DoubleSide : THREE.FrontSide });
  m.defines = { ...m.defines, SR_NO_SURFACE: '', SR_NO_DIRECT: '', SR_NO_INDIRECT: '', ...(mode === 'cheap' ? { BT_CHEAP: '' } : mode === 'cut' ? { BT_CUT: '' } : {}) };
  m.userData.owned = true;
  return extendMaterial(m, {
    id: 'buddha-tooth-' + mode, uniforms: u,
    apply(sh) {
      sh.vertexShader = 'attribute vec4 aSurf; attribute vec4 aLight; varying vec4 vSurf; varying vec4 vLight; varying vec2 vTx; varying vec3 vLoc; uniform mat4 uToLocal;\n' +
        inject(sh.vertexShader, 'begin_vertex', `vSurf = aSurf; vLight = aLight; vTx = uv;
#ifdef USE_INSTANCING
vLoc = (uToLocal * modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
vLoc = (uToLocal * modelMatrix * vec4(transformed, 1.0)).xyz;
#endif`);
      let fs = inject(sh.fragmentShader, 'common', PARS);
      fs = inject(fs, 'lights_physical_fragment', SURF, 'before');
      sh.fragmentShader = inject(fs, 'lights_fragment_end', LIGHT, 'before');
    },
  });
}
