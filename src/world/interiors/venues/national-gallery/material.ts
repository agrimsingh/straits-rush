import * as THREE from 'three';
import { bindSharedUniforms, extendMaterial, fogGlsl, inject, SR_GLSL } from '../../../../render/lighting/shared';
import { BAKED } from '../../../../render/materials/baked';
import { textureSet } from '../../../../render/materials/textures';
import { FIL, MAP } from './bake';
import * as L from './layout';

const f = (v: number) => v.toFixed(3);
const v2 = (a: number, b: number) => `vec2(${f(a)}, ${f(b)})`;
const bx = (b: L.Box2) => `vec4(${f(b.x0)}, ${f(b.z0)}, ${f(b.x1)}, ${f(b.z1)})`;
export const SCANS = { tStone: 'stone', tTimber: 'timber', tPlaster: 'plaster-weathered', tMarble: 'marble' } as const;
const lum = (n: string) => { const a = BAKED[n].albedo; return f(a[0] * 0.3 + a[1] * 0.6 + a[2] * 0.1); };

export const FOLK = 12;
export function makeUniforms(noise: THREE.Texture, bake: THREE.Texture, fil: THREE.Texture) {
  const scan = Object.fromEntries(Object.entries(SCANS).map(([k, n]) => [k, textureSet(n).uniforms.srmAlbedo])) as Record<keyof typeof SCANS, { value: THREE.Texture }>;
  return {
    ...scan,
    tNoise: { value: noise }, tBake: { value: bake }, tFil: { value: fil },
    tProbe: { value: null as THREE.Texture | null }, tRefl: { value: null as THREE.Texture | null }, tAtlas: { value: null as THREE.Texture | null }, tWorks: { value: null as THREE.Texture | null },
    uToLocal: { value: new THREE.Matrix4() }, uReflM: { value: new THREE.Matrix4() },
    uSun: { value: new THREE.Vector4() }, uSunL: { value: new THREE.Vector3(0, 1, 0) },
    uSky: { value: new THREE.Vector3() }, uSkyLow: { value: new THREE.Vector3() },
    /** x lamp gain, y overall gain, z emissive gain, w night. */ uGain: { value: new THREE.Vector4(1, 1, 1, 0) },
    uRefl: { value: new THREE.Vector4(0, 0, 0, 6) }, uProbe: { value: new THREE.Vector3() },
    uClock: { value: 0 },
    /** Nearest visitors: x, y, z, height. */ uFolk: { value: Array.from({ length: FOLK }, () => new THREE.Vector4(0, -99, 0, 0)) },
  };
}
export type Uniforms = ReturnType<typeof makeUniforms>;

const COMMON = /* glsl */ `
uniform sampler2D tNoise, tRefl, tFil; uniform highp sampler2DArray tBake; uniform samplerCube tProbe;
uniform mat4 uToLocal, uReflM; uniform vec4 uSun, uGain, uRefl; uniform vec3 uSunL, uSky, uSkyLow, uProbe; uniform float uClock;
#define FB ${f(L.FB)}
#define F0 ${f(L.F0)}
#define F1 ${f(L.F1)}
#define F2 ${f(L.F2)}
#define ROOF ${f(L.ROOF)}
#define XR ${f(L.XR)}
#define XI ${f(L.XI)}
#define XL ${f(L.XL)}
#define CTC ${bx(L.CT)}
#define LIBC ${v2(L.LIB.x, L.LIB.z)}
vec4 gBake(vec2 p, float lv) { return texture(tBake, vec3((p - ${v2(MAP.x0, MAP.z0)}) / ${v2(MAP.w, MAP.h)}, lv)); }
float gHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float gIn(vec2 p, vec4 b, float s) { vec2 d = min(p - b.xy, b.zw - p); return smoothstep(-s, s, min(d.x, d.y)); }
vec3 gProbe(vec3 p, vec3 r, float rough) {
  vec3 lo = vec3(XI, FB, ${f(L.ZB)}), hi = vec3(XR, ROOF, ${f(L.ZF)});
  vec3 q = clamp(p, lo + 0.2, hi - 0.2);
  vec3 rr = r + vec3(equal(r, vec3(0.0))) * 1e-4;
  vec3 t3 = max((hi - q) / rr, (lo - q) / rr);
  vec3 d = q + r * min(min(t3.x, t3.y), t3.z) - uProbe;
  d = normalize(mix(d, r * length(d), rough * 0.6));
  return textureLod(tProbe, transpose(mat3(uToLocal)) * d, rough * uRefl.w).rgb;
}
`;

const PARS = COMMON + /* glsl */ `
varying vec4 vSurf, vLight; varying vec2 vTx; varying vec3 vLoc;
uniform sampler2D tStone, tTimber, tPlaster, tMarble; uniform vec4 uFolk[${FOLK}];
vec2 gdx, gdy;
float scanL(sampler2D t, vec2 uv, float sc, float mean) { return dot(textureGrad(t, uv * sc, gdx * sc, gdy * sc).rgb, vec3(0.3, 0.6, 0.1)) / mean; }
float marbleL(vec2 fr, float r) {
  int i = int(r * 4.99);
  vec4 q = i == 0 ? vec4(0.074, 0.570, 0.373, 0.207) : i == 1 ? vec4(0.035, 0.809, 0.289, 0.176) : i == 2 ? vec4(0.355, 0.809, 0.275, 0.176) : i == 3 ? vec4(0.605, 0.334, 0.293, 0.205) : vec4(0.322, 0.334, 0.252, 0.205);
  if (fract(r * 13.0) > 0.5) fr.x = 1.0 - fr.x;
  return clamp(dot(textureGrad(tMarble, q.xy + fr * q.zw, gdx * 0.3, gdy * 0.3).rgb, vec3(0.3, 0.6, 0.1)) / ${lum('marble')}, 0.6, 1.4);
}
float woodL(vec2 uv, float seed) { return clamp(scanL(tTimber, vec2(uv.y + seed, uv.x * 0.5 + seed * 3.0), 0.83, ${lum('timber')}), 0.45, 1.7); }
float aaLine(float d, float w, float fw) { return (1.0 - smoothstep(w - fw, w + fw, d)) * min(1.0, (w * 2.0 + fw * 0.5) / (fw * 1.5)); }
float band(float d, float w, float fw) { return 1.0 - smoothstep(w - fw, w + fw, d); }
vec3 gBump(vec3 v, vec3 n, float h) {
  vec3 px = dFdx(v), py = dFdy(v); float hx = dFdx(h), hy = dFdy(h);
  vec3 r1 = cross(py, n), r2 = cross(n, px); float det = dot(px, r1);
  return normalize(abs(det) * n - sign(det) * (hx * r1 + hy * r2));
}
float deck(vec3 p, vec4 b, float y) {
  if (p.y > y - 0.05) return 1.0;
  float t = (y - 0.3 - p.y) / uSunL.y;
  return 1.0 - gIn(p.xz + uSunL.xz * max(t, 0.0), b, 0.05 + t * 0.02);
}
float gSun(vec3 p) {
  vec3 l = uSunL;
  float t = (ROOF - p.y) / l.y;
  if (t < 0.0) return 0.0;
  vec2 q = p.xz + l.xz * t;
  float s = 0.1 + t * 0.03;
  float m = gIn(q, vec4(XI, ${f(L.SKY.z0)}, XR, ${f(L.SKY.z1)}), s);
  if (m <= 0.0) return 0.0;
  m *= deck(p, ${bx(L.B1)}, F1) * deck(p, ${bx(L.B2)}, F2);
  // the walls of the sunken concourse
  if (p.y < F0) { float w = (F0 + 0.8 - p.y) / l.y; m *= gIn(p.xz + l.xz * w, ${bx(L.PIT)}, 0.1 + w * 0.02); }
  ${L.TREES.map((c) => `{ vec2 o = ${v2(c.x, c.z)} - p.xz; vec2 d = l.xz; float k = clamp(dot(o, d) / max(dot(d, d), 1e-4), 0.0, t); if (p.y + l.y * k < ${f(c.fork)}) m *= smoothstep(0.25, 0.5 + k * 0.02, length(o - d * k)); }`).join('\n  ')}
  if (m <= 0.0) return 0.0;
  float lod = clamp(log2(max(t, 0.5) * 0.6) + 1.0, 2.0, 6.0);
  vec4 fl = textureLod(tFil, q / ${f(FIL)}, lod);
  float dap = smoothstep(0.4, 0.6, fl.g) * 0.95 + fl.r * 0.25;
  vec2 g = abs(fract(q / 2.0 + 0.5) - 0.5) * 2.0;
  float grid = smoothstep(0.02, 0.08 + t * 0.008, min(g.x, g.y));
  return m * clamp(dap, 0.0, 1.2) * mix(0.5, 1.0, grid);
}
`;

const SURF = /* glsl */ `
int pat = int(vSurf.w * 31.875 + 0.5);
float rough = vSurf.x, metal = vSurf.y;
vec3 alb = diffuseColor.rgb;
vec3 gN = mat3(uToLocal) * (transpose(mat3(viewMatrix)) * normal);
vec2 Q = vTx; float fw = max(length(fwidth(Q)), 1e-4);
float near = 1.0 - smoothstep(0.01, 0.06, fw);
float hgt = 0.0, sheen = 1.0; vec2 jit = vec2(0.0);
gdx = dFdx(Q); gdy = dFdy(Q);
float night = uGain.w;
vec3 emit = vec3(0.0);
bool isFloor = gN.y > 0.9;
float lvl = vLoc.y < -0.5 ? 0.0 : vLoc.y < 6.0 ? 1.0 : vLoc.y < F2 - 0.4 ? 2.0 : 3.0;
if (lvl == 2.0 && vLoc.y < F1 - 0.05) lvl = 1.0;
if (lvl == 1.0 && vLoc.x < XI && vLoc.y > 4.0) lvl = 2.0;
float flr = lvl == 0.0 ? FB : lvl == 1.0 ? F0 : lvl == 2.0 ? F1 : F2, hA = vLoc.y - flr;
#ifdef G_SIGN
{
  vec4 tx = pat == 29 ? texture2D(tWorks, vTx) : texture2D(tAtlas, vTx);
  if (pat == 31) { if (tx.a < 0.45) discard; }
  else { alb *= tx.rgb; if (pat >= 29) { vec4 n = texture2D(tNoise, vTx * 40.0); hgt = n.b * 0.0004 * near; rough = 0.5 + 0.25 * n.a; } }
}
#else
#ifndef G_CHEAP
if (pat == 1) { vec4 n = texture2D(tNoise, Q * 0.6); alb *= 0.92 + 0.14 * n.r + 0.06 * (n.b - 0.5) * near; rough += (n.r - 0.5) * 0.2; }
else if (pat == 2 || pat == 3) {
  // granolithic stone: scanned ashlar, or deep horizontal rustication
  vec4 n = textureGrad(tNoise, Q * vec2(0.12, 0.05), gdx * 0.1, gdy * 0.1);
  float pl = clamp(scanL(tPlaster, Q, 0.33, ${lum('plaster-weathered')}), 0.6, 1.4);
  if (pat == 2) {
    float sc = clamp(scanL(tStone, Q, 0.42, ${lum('stone')}), 0.6, 1.3);
    vec2 G = Q / vec2(1.1, 0.55); G.x += mod(floor(G.y), 2.0) * 0.5; float r1 = gHash(floor(G));
    alb *= (0.3 + 0.7 * sc) * (0.55 + 0.45 * pl) * (0.84 + 0.26 * n.r) * mix(vec3(0.95, 0.96, 0.98), vec3(1.06, 1.02, 0.96), r1);
    hgt = sc * 0.006 * near;
  } else {
    vec2 sz = vec2(1.3, 0.45); vec2 G = Q / sz; G.x += mod(floor(G.y), 2.0) * 0.5;
    vec2 id = floor(G), fr = fract(G); float r1 = gHash(id);
    float ey = min(fr.y, 1.0 - fr.y) * sz.y, ex = min(fr.x, 1.0 - fr.x) * sz.x;
    float groove = 1.0 - smoothstep(0.012, 0.03 + fw, ey), vj = aaLine(ex, 0.006, fw);
    alb *= (0.4 + 0.6 * pl) * (0.9 + 0.16 * r1) * (0.85 + 0.25 * n.r) * (1.0 - 0.45 * groove * (0.4 + 0.6 * near)) * (1.0 - 0.3 * vj);
    hgt = -groove * 0.02 * near;
  }
}
else if (pat == 4) {
  // large limestone slabs
  vec2 R = isFloor ? vLoc.xz : Q; if (isFloor) { gdx = dFdx(R); gdy = dFdy(R); }
  vec2 sz = vec2(1.2, 0.6); vec2 G = R / sz; G.x += mod(floor(G.y), 2.0) * 0.5;
  vec2 id = floor(G), fr = fract(G); float r1 = gHash(id), r2 = gHash(id + 9.0);
  float ed = min(min(fr.x, 1.0 - fr.x) * sz.x, min(fr.y, 1.0 - fr.y) * sz.y), j = aaLine(ed, 0.003, fw);
  vec4 n = textureGrad(tNoise, R * 0.5 + r1 * 5.0, gdx * 0.5, gdy * 0.5);
  alb *= (0.9 + 0.17 * r2) * (0.5 + 0.5 * marbleL(fr, r1)) * (0.93 + 0.14 * n.a) * (1.0 - 0.4 * j);
  rough += (r1 - 0.5) * 0.14 + j * 0.3;
  jit = (vec2(r1, r2) - 0.5) * 0.006;
}
else if (pat == 5 || pat == 6) {
  vec2 R = isFloor ? vLoc.zx : Q; if (isFloor) { gdx = dFdx(R); gdy = dFdy(R); }
  vec2 id, fr, sz;
  if (pat == 5) { sz = vec2(1.8, 0.14); float row = floor(R.y / sz.y); vec2 G = vec2(R.x / sz.x + gHash(vec2(row, 3.0)) * 7.0, R.y / sz.y); id = floor(G); fr = fract(G); }
  else {
    // basket parquet
    vec2 cell = floor(R / 0.45), c = fract(R / 0.45); bool sw = mod(cell.x + cell.y, 2.0) > 0.5; if (sw) c = c.yx;
    sz = vec2(0.45, 0.09); id = cell * 7.0 + vec2(floor(c.y * 5.0), 0.0); fr = vec2(c.x, fract(c.y * 5.0));
  }
  float r1 = gHash(id), r2 = gHash(id + 4.1);
  float ed = min(min(fr.x, 1.0 - fr.x) * sz.x, min(fr.y, 1.0 - fr.y) * sz.y), j = aaLine(ed, 0.0015, fw);
  float g = woodL(fr * sz, r1);
  float far = smoothstep(0.02, 0.1, fw);
  alb *= mix((0.74 + 0.48 * r2) * (0.4 + 0.6 * g), 1.0, far * 0.6) * (1.0 - 0.5 * j);
  alb *= mix(vec3(0.97, 1.0, 1.04), vec3(1.1, 0.96, 0.86), r1);
  hgt = (g * 0.0006 - j * 0.001) * near;
  float wear = texture2D(tNoise, R * 0.08).r;
  rough = rough * (0.7 + 0.7 * wear) + (r1 - 0.5) * 0.12 + j * 0.3;
  sheen = 0.85 - 0.35 * wear;
  jit = (vec2(r1, r2) - 0.5) * 0.008 * near;
}
else if (pat == 7) { float g = woodL(Q, 0.3), w = texture2D(tNoise, Q * 0.4).r; alb *= (0.4 + 0.6 * g) * (0.9 + 0.2 * w); rough += (1.0 - g) * 0.15 + (w - 0.5) * 0.2; }
else if (pat == 8) {
  vec2 R = isFloor ? vLoc.xz : Q; if (isFloor) { gdx = dFdx(R); gdy = dFdy(R); }
  vec2 sz = vec2(1.2, 0.8); vec2 G = R / sz; vec2 id = floor(G), fr = fract(G); float r1 = gHash(id);
  float ed = min(min(fr.x, 1.0 - fr.x) * sz.x, min(fr.y, 1.0 - fr.y) * sz.y), j = aaLine(ed, 0.002, fw);
  vec4 n = textureGrad(tNoise, R * 0.35 + r1 * 3.0, gdx * 0.35, gdy * 0.35);
  alb *= (0.6 + 0.4 * marbleL(fr, r1)) * (0.95 + 0.08 * n.a);
  alb = mix(alb, alb * vec3(0.6, 0.6, 0.6), clamp(n.g * 0.8, 0.0, 1.0)) * (1.0 - 0.3 * j) * (0.94 + 0.1 * r1);
  rough *= 0.75 + 0.7 * texture2D(tNoise, R * 0.1).r + (r1 - 0.5) * 0.3;
  jit = (vec2(r1, fract(r1 * 7.0)) - 0.5) * 0.005;
}
else if (pat == 9) {
  // geometric black and ivory floor
  vec2 R = vLoc.xz; gdx = dFdx(R); gdy = dFdy(R);
  vec3 ivory = vec3(0.56, 0.56, 0.55), black = vec3(0.07, 0.072, 0.078), mid = vec3(0.2, 0.205, 0.21), c;
  vec2 g = floor(R / 0.45); float r1 = gHash(g);
  vec2 o = R - ${v2(L.OCULUS.x, L.OCULUS.z)};
  if (vLoc.z > ${f(L.LOBBY.z0)}) {
    vec4 lb = ${bx(L.LOBBY)}; vec2 e = min(R - lb.xy, lb.zw - R); float ed = min(e.x, e.y);
    vec2 q = mat2(0.707, 0.707, -0.707, 0.707) * R / 0.5; g = floor(q); r1 = gHash(g);
    c = mix(ivory, mid * 0.8, mod(g.x + g.y, 2.0));
    if (ed < ${f(L.AISLE)}) c = mix(ivory * 0.9, mid, mod(floor(R.x / 0.6) + floor(R.y / 0.6), 2.0) * 0.6);
    c = mix(c, black, band(abs(ed - ${f(L.AISLE)}), 0.3, fw));
    vec4 vb = ${bx(L.VOID)}; vec2 vd = max(vb.xy - R, R - vb.zw); float v = max(vd.x, vd.y);
    if (v < 0.9) c = v < 0.5 ? ivory : black;
  } else if (abs(o.x) < 2.0 && abs(o.y) < 2.0) {
    float rad = length(o), ang = atan(o.y, o.x);
    c = black * 1.4;
    if (rad < 1.05) c = mix(ivory, mid, mod(g.x + g.y, 2.0));
    float dots = length(vec2((fract(ang / 6.28318 * 22.0) - 0.5) * 0.4, rad - 1.4));
    c = mix(c, ivory * 0.8, band(abs(dots - 0.15), 0.035, fw));
    c = mix(c, ivory * 0.8, band(abs(max(abs(o.x), abs(o.y)) - 1.85), 0.06, fw));
  } else {
    bool alongX = vLoc.z < ${f(L.CORR.z1)};
    float across = alongX ? abs(vLoc.z - ${f(L.D_CORR.z)}) : abs(o.x), lim = alongX ? 1.5 : 1.05;
    c = mix(ivory, mid, mod(g.x + g.y, 2.0));
    if (across > lim) c = across < lim + 0.35 ? black : (across < lim + 0.6 ? ivory : mid);
  }
  vec2 fr = fract(R / 0.9);
  vec4 n = textureGrad(tNoise, R * 0.6 + r1 * 3.0, gdx * 0.6, gdy * 0.6);
  alb = c * (0.6 + 0.4 * marbleL(fr, r1)) * (0.9 + 0.18 * n.b) * (0.92 + 0.14 * r1);
  alb = mix(alb, vec3(0.3), n.g * 0.35);
  rough *= 0.7 + 0.8 * texture2D(tNoise, R * 0.12).r + (r1 - 0.5) * 0.4;
  jit = (vec2(r1, fract(r1 * 9.0)) - 0.5) * 0.006;
}
else if (pat == 10) { vec4 m = texture2D(tNoise, Q * vec2(0.25, 0.6)); alb *= 0.93 + 0.12 * m.r; rough *= 0.75 + 0.5 * m.r + 0.2 * (m.a - 0.5); }
else if (pat == 11) {
  float g = clamp(scanL(tPlaster, Q, 0.33, ${lum('plaster-weathered')}), 0.7, 1.3); vec4 n = texture2D(tNoise, Q * 0.15);
  alb *= (0.65 + 0.35 * g) * (0.95 + 0.08 * n.r); rough += (n.a - 0.5) * 0.15; hgt = g * 0.0015 * near;
  // faint scuffing at hand and foot height
  if (!isFloor && abs(gN.y) < 0.3) alb *= 1.0 - 0.1 * (1.0 - smoothstep(0.0, 0.35, hA)) * step(-0.1, hA) - 0.04 * exp(-abs(hA - 1.1) * 4.0) * n.a;
}
else if (pat == 13) {
  // book spines; uv in metres from the shelf
  float x = Q.x / 0.04 + 0.6 * sin(Q.x * 9.0), i = floor(x), row = floor(Q.y); Q.y = fract(Q.y);
  float r1 = gHash(vec2(i, row)), r2 = gHash(vec2(floor(i / 9.0), 1.7 + row)), r3 = gHash(vec2(floor(i / 3.0), row + 5.0));
  r2 = mix(r2, fract(r3 * 3.7), 0.6);
  vec3 c = r2 < 0.2 ? vec3(0.3, 0.07, 0.05) : r2 < 0.36 ? vec3(0.08, 0.12, 0.2) : r2 < 0.52 ? vec3(0.32, 0.2, 0.1) : r2 < 0.72 ? vec3(0.55, 0.5, 0.42) : r2 < 0.84 ? vec3(0.1, 0.17, 0.11) : r2 < 0.93 ? vec3(0.45, 0.3, 0.1) : vec3(0.05);
  if (r1 > 0.88) c = vec3(0.4, 0.37, 0.32);
  c *= (0.7 + 0.5 * r1) * (0.65 + 0.35 * sin(fract(x) * 3.14));
  float top = 0.2 + 0.07 * r3 + 0.015 * r1;
  c = mix(c, vec3(0.5, 0.4, 0.22), (band(abs(Q.y - 0.05), 0.006, fw) + band(abs(Q.y - top + 0.04), 0.006, fw)) * 0.5);
  c *= 0.75 + 0.35 * smoothstep(0.0, 0.2, Q.y);
  alb = mix(vec3(0.2, 0.14, 0.1), Q.y > top ? vec3(0.025, 0.017, 0.012) : c, 0.4 + 0.6 * (1.0 - smoothstep(0.01, 0.05, fw)));
}
else if (pat == 14) {
  vec2 sz = vec2(2.0, 1.0); vec2 G = vLoc.xz / sz; G.x += mod(floor(G.y), 2.0) * 0.5; vec2 fr = fract(G); float r1 = gHash(floor(G));
  float ed = min(min(fr.x, 1.0 - fr.x) * sz.x, min(fr.y, 1.0 - fr.y) * sz.y);
  alb *= (0.9 + 0.16 * r1) * (0.92 + 0.14 * texture2D(tNoise, vLoc.xz * 0.07).r) * (1.0 - 0.35 * aaLine(ed, 0.008, max(fw, 0.004)));
  rough += (r1 - 0.5) * 0.2;
}
else if (pat == 15) { float g = texture2D(tNoise, Q * 6.0).b; alb *= 0.93 + 0.14 * g; rough += (g - 0.5) * 0.15; }
else if (pat == 16) { vec4 n = texture2D(tNoise, Q * 3.0); alb *= 0.9 + 0.15 * n.a + 0.08 * (n.b - 0.5); }
else if (pat == 20) {
  // veneered wall panels
  vec2 sz = vec2(1.2, 2.6); vec2 G = Q / sz; vec2 fr = fract(G); float r1 = gHash(floor(G));
  float ed = min(min(fr.x, 1.0 - fr.x) * sz.x, min(fr.y, 1.0 - fr.y) * sz.y);
  alb *= (0.5 + 0.5 * woodL(Q.yx, r1)) * (0.92 + 0.14 * r1) * (1.0 - 0.5 * aaLine(ed, 0.004, fw));
}
else if (pat == 22) { float g = abs(fract((vLoc.x + vLoc.z) / 0.02) - 0.5); alb *= mix(1.0, 0.6 + 0.8 * g, near); if (isFloor && Q.y < 0.1) alb = vec3(0.55, 0.36, 0.03); }
else if (pat == 25) {
  // stair treads: jointed stone, worn along the walking lines
  float i = floor(Q.y), v = fract(Q.y), u = Q.x / 1.4 + gHash(vec2(i, 2.0)), r1 = gHash(vec2(floor(u), i));
  float j = aaLine(min(fract(u), 1.0 - fract(u)) * 1.4, 0.003, fw);
  vec4 n = texture2D(tNoise, vec2(Q.x, i * 0.37 + v * 0.3) * 0.5);
  float lane = 0.5 + 0.5 * cos((Q.x - 2.0) * 1.57);
  alb *= (0.9 + 0.16 * r1) * (0.9 + 0.18 * n.a) * (1.0 - 0.35 * j) * (1.0 - 0.08 * lane * n.r);
  rough += (r1 - 0.5) * 0.15 - lane * 0.15;
  if (isFloor) { alb *= mix(1.0, 0.7, smoothstep(0.6, 0.9, v)); alb *= 1.0 - 0.18 * band(abs(v - 0.12), 0.04, fw); }
  else alb *= mix(0.7, 1.05, v);
}
else if (pat == 26) { float s = abs(fract(Q.y / 0.05) - 0.5); alb *= mix(0.5, 0.2 + 1.2 * s, near); }
else if (pat == 28) {
  vec2 R = isFloor ? vLoc.xz : Q, G = R / vec2(0.9, 0.6); G.x += floor(G.y) * 0.37; vec2 fr = fract(G); float r1 = gHash(floor(G));
  float j = aaLine(min(min(fr.x, 1.0 - fr.x) * 0.9, min(fr.y, 1.0 - fr.y) * 0.6), 0.003, fw);
  alb *= (0.86 + 0.24 * r1) * (0.92 + 0.16 * texture2D(tNoise, R * 0.4 + r1).a) * (1.0 - 0.35 * j); rough += (r1 - 0.5) * 0.15;
}
// broken-up sheen and traffic wear on every floor
if (isFloor && pat != 22) {
  vec4 w = texture2D(tNoise, vLoc.xz * 0.045);
  float scuff = smoothstep(0.55, 0.8, texture2D(tNoise, vLoc.xz * vec2(0.3, 0.9)).a);
  rough = rough * (0.8 + 0.45 * w.r) + scuff * 0.08;
  alb *= 0.95 + 0.08 * w.a - scuff * 0.03;
}
#endif
if (pat == 12) {
  // window into a lit room. uv 0..1 across the pane is not known, so work in metres.
  float seed = gHash(floor(vLoc.xz / 4.6 + 0.3) + floor(vLoc.y / 4.6));
  float on = step(0.3, seed);
  vec3 warm = mix(vec3(1.0, 0.7, 0.42), vec3(1.0, 0.85, 0.68), fract(seed * 7.3));
  float grad = 0.35 + 0.65 * smoothstep(0.2, 2.6, Q.y) * (0.7 + 0.3 * sin(Q.x * 2.0 + seed * 20.0));
  float blind = step(1.6 + seed * 1.5, Q.y) * step(0.6, fract(seed * 3.1));
  emit += warm * alb * (0.03 + on * (0.1 + 0.75 * night)) * grad * (1.0 - 0.6 * blind);
  alb *= 0.04;
}
else if (pat == 17) {
  vec2 q = (fract(vLoc.xz / 2.4) - 0.5) * 2.4; float dl = length(q), w = max(fw, 0.01);
  emit += vec3(1.0, 0.82, 0.6) * band(dl, 0.09, w) * 8.0 * min(1.0, 0.03 / (w * w + 0.004));
}
else if (pat == 18) {
  // daylight glazing seen from inside
  emit += alb * (uSky * 3.0 + uSun.rgb * 0.12 + vec3(0.5, 0.36, 0.22) * night * 0.3 + vec3(0.01, 0.015, 0.03));
  alb *= 0.05;
}
else if (pat == 23) { emit += alb * (0.6 + night * 4.0); }
else if (pat == 24) {
  // carved timber coffers: uv in cells
  vec2 c = fract(Q) - 0.5; float e = max(abs(c.x), abs(c.y));
  float rec = smoothstep(0.43, 0.38, e), rec2 = smoothstep(0.3, 0.26, e);
  alb *= (1.0 - 0.25 * rec - 0.2 * rec2 + 0.5 * (c.y + c.x) * rec) * (0.7 + 0.3 * woodL(Q, gHash(floor(Q))));
  alb *= 1.0 + 0.35 * band(abs(length(c) - 0.13), 0.03, fw);
  hgt = -(rec + rec2) * 0.06;
}
#endif
rough = clamp(rough, 0.05, 1.0);
#ifndef G_CHEAP
normal = gBump(-vViewPosition, normal, hgt);
#endif
roughnessFactor = rough; metalnessFactor = metal; diffuseColor.rgb = alb;
totalEmissiveRadiance = (emit + alb * vSurf.z * 7.97) * uGain.z * uGain.y;
`;

const LIGHT = /* glsl */ `
{
  vec3 N = mat3(uToLocal) * (transpose(mat3(viewMatrix)) * geometryNormal);
  vec3 wPos = transpose(mat3(viewMatrix)) * (geometryPosition - viewMatrix[3].xyz);
  vec3 Vl = mat3(uToLocal) * (transpose(mat3(viewMatrix)) * geometryViewDir);
  vec3 p = vLoc;
  float ao = vLight.y, add = vLight.z * 2.55, tint = vLight.w;
  vec3 sp = p + N * 0.35;
  bool inA = sp.x < XR + 0.45 && sp.x > XI - 0.45 && (sp.x > XL - 0.45 || (sp.z > ${f(L.ZI0 - 0.45)} && sp.z < ${f(L.ZI1 + 0.45)}));
  float h = hA;
  vec4 bk = gBake(sp.xz, lvl);
  if (N.y > 0.7 && abs(h) < 0.06) ao *= bk.r;
  else if (h > -0.05 && h < 1.0) ao *= mix(0.55, 1.0, smoothstep(0.0, 1.0, h));
  vec3 warmC = vec3(0.97, 0.91, 0.86), coolC = vec3(0.55, 0.75, 1.0);
  vec3 irr;
  if (inA) {
    float hiK = smoothstep(3.0, 20.0, p.y), dusk = smoothstep(0.0, 0.5, night);
    float skyK = mix(bk.b, 0.9, hiK) * vLight.x;
    float zc = clamp(p.z, ${f(L.SKY.z0 + 3)}, ${f(L.SKY.z1 - 3)});
    vec3 toSky = normalize(vec3(${f(L.AX - 2)} - p.x, ROOF + 2.0 - p.y, zc - p.z));
    float facing = 0.12 + 1.25 * max(dot(N, toSky), 0.0);
    vec3 sky = mix(uSky, vec3(dot(uSky, vec3(0.33))) * vec3(0.85, 0.98, 1.15), dusk) * facing * mix(0.85, 1.15, hiK) + uSkyLow * (0.55 - 0.45 * N.y);
    float fall = exp(-max(h, 0.0) / 4.0);
    float lamp = 0.04 + bk.g * 2.55 * fall * (0.7 - 0.15 * dusk - 0.2 * night);
    if (p.y < F0 + 1.2 && p.y > FB + 0.05) lamp += mix(0.12 + 1.2 * max(N.y, 0.0), 0.1 + 0.5 * max(N.y, 0.0), dusk);
    if (pat == 25) lamp += 1.3 * dusk - 0.6 * night;
    float cool = bk.a * 2.55 * exp(-max(h, 0.0) / 9.0) * night;
    float wallD = min(XR - p.x, p.x - (p.z > ${f(L.ZI0)} && p.z < ${f(L.ZI1)} ? XI : XL));
    float onWall = 1.0 - smoothstep(1.0, 2.5, wallD);
    float bay = 0.5 + 0.5 * cos(p.z * 1.35), up = p.x > ${f(L.AX)} ? 4.6 : 8.2;
    float wash = onWall * (exp(-max(p.y - up, 0.0) / 4.0) * step(up - 0.1, p.y) + 0.8 * exp(-max(p.y, 0.0) / 2.2)) * (0.15 + 1.4 * bay * bay);
    lamp += wash * (0.12 + 0.6 * dusk - 0.3 * night) * (0.6 + 0.8 * max(-N.y, 0.0));
    float roofK = smoothstep(ROOF - 3.0, ROOF - 0.2, p.y);
    float edgeW = exp(-max(wallD, 0.0) / 5.0);
    lamp = mix(lamp, (0.22 + 0.2 * night) * (0.5 + edgeW), roofK);
    float lk = 0.75 + 0.4 * N.y + 0.15 * N.x;
    vec3 acc = mix(warmC, coolC, tint);
    
    irr = sky * skyK + (warmC * lamp * lk + coolC * cool * (0.8 + 0.3 * N.y)) * uGain.x + acc * add * (0.8 + 0.3 * N.y) * mix(1.0, 0.1 + 1.3 * night, step(0.5, tint));
  } else {
    vec2 dl = p.xz - LIBC; float rl = length(dl);
    float hh = p.x < XI ? p.y - F1 : h;
    vec3 fillC = vec3(1.0, 0.93, 0.85), key = normalize(vec3(0.3, 1.0, 0.2));
    float amb = 0.2, day = 0.0, ch = 4.0, low = 1.0, gainK = 1.0; vec3 dayT = vec3(1.0);
    if (p.x < XI && rl < ${f(L.LIB.r + 0.4)}) {
      // Rotunda Library: daylight from the ring of dome windows
      float rc = ${f(L.LIB.col)}, top = ${f(L.LIB.spring)}, mz = ${f(L.LIB.mezz)};
      key = normalize(vec3(-dl.x, top + 2.0 - hh, -dl.y));
      float under = smoothstep(rc - 0.8, rc + 0.8, rl);
      float shellK = smoothstep(top, top + 1.0, hh);
      float ang = atan(dl.y, dl.x), win = 0.5 + 0.5 * cos(ang * 16.0);
      day = (1.0 - 0.75 * under) * 0.75;
      // the shell dims toward the crown; each window throws light around itself
      day = mix(day, 0.1 + (0.1 + 0.55 * win) * exp(-max(hh - top - 1.5, 0.0) / 1.2), shellK);
      fillC = mix(vec3(1.0, 0.8, 0.58), vec3(0.95, 0.97, 1.0), shellK);
      if (shellK > 0.5) key = normalize(vec3(-dl.x * 0.3, -1.0, -dl.y * 0.3));
      amb = 0.2 + 0.2 * under + 0.12 * night;
      amb = mix(amb, 0.05 + 0.4 * exp(-max(hh - top, 0.0) / 1.5) * (0.2 + night), shellK);
      gainK = 1.5;
      if (hh > mz - 0.1) { ao *= mix(0.6, 1.0, smoothstep(0.0, 0.8, hh - mz)); low = 0.6; }
      ch = hh < mz - 0.2 && rl > rc ? mz - 0.45 : 30.0;
    } else if (p.x < XI && p.z > ${f(L.LOBBY.z0 - 0.1)}) {
      vec4 lb = ${bx(L.LOBBY)}; vec2 e = min(p.xz - lb.xy, lb.zw - p.xz); float ed = min(e.x, e.y);
      float aisle = 1.0 - smoothstep(${f(L.AISLE - 0.6)}, ${f(L.AISLE + 0.6)}, ed);
      vec2 c = (lb.xy + lb.zw) * 0.5 - p.xz;
      key = normalize(vec3(c.x * 0.4, 5.0, c.y * 0.4 + 4.0));
      ch = ed < ${f(L.AISLE)} ? ${f(L.AISLE_H)} : ${f(L.LOBBY_H)};
      amb = mix(0.36, 0.2, aisle) + 0.25 * smoothstep(${f(L.LOBBY_H - 3)}, ${f(L.LOBBY_H)}, hh);
      day = 0.6 * (0.2 + smoothstep(lb.y, lb.w, p.z));
      fillC = vec3(1.0, 0.96, 0.9);
      if (hh < -0.1) amb *= 0.8;
    } else if (p.x < XI) {
      ch = ${f(L.CORR_H + 0.8)}; amb = 0.3; fillC = vec3(0.93, 0.96, 1.0);
      float od = length(p.xz - ${v2(L.OCULUS.x, L.OCULUS.z)});
      day = 0.7 * exp(-max(XI - p.x, 0.0) / 5.0) + 0.8 * exp(-od / 2.6) + (hh > ${f(L.CORR_H + 1)} ? 0.8 : 0.0);
      if (od < 2.0 && hh > ${f(L.CORR_H)}) ch = 30.0;
      key = normalize(vec3(0.4, 1.0, 0.3));
    } else if (lvl == 0.0 && p.x < ${f(L.WELL.x0)}) {
      ch = ${f(L.SPINE_H)}; amb = 1.0; fillC = vec3(1.0, 0.95, 0.9);
      day = 0.6 * exp(-abs(p.x - ${f(L.WELL.x0)}) / 4.0) + 0.5 * exp(-abs(p.x - ${f(L.PIT.x1)}) / 3.0);
    } else if (gIn(p.xz, ${bx({x0: L.CT_OUT.x0-0.3, x1: L.CT_OUT.x1+0.3, z0: L.CT_OUT.z0-0.25, z1: L.CT_OUT.z1+0.25})}, 0.01) > 0.5 && !(p.x < CTC.x - 0.05 && p.y > F1 - 0.6)) {
      // Singapore Courtyard under its skylight
      vec2 e = min(p.xz - CTC.xy, CTC.zw - p.xz); float ed = min(e.x, e.y);
      vec2 c = clamp(p.xz, CTC.xy + 4.0, CTC.zw - 4.0) - p.xz;
      key = normalize(vec3(c.x, ${f(L.CT_ROOF)} - p.y + 3.0, c.y));
      float inG = smoothstep(0.3, -1.2, ed);
      day = 0.95 * (1.0 - 0.8 * inG) * (0.75 + 0.4 * smoothstep(FB, ${f(L.CT_ROOF)}, p.y)); dayT = vec3(1.12, 0.94, 0.8);
      amb = 0.5 + 0.35 * inG + 0.25 * night; fillC = vec3(1.0, 0.64, 0.44);
      ch = 30.0;
      if (p.y < F0 - 0.05) { day *= 2.4; amb += 0.7; dayT = vec3(0.9, 1.0, 1.12); fillC = vec3(0.97, 0.98, 1.0); }
    } else if (p.y > F1 - 0.6) { ch = ${f(L.U_H)}; amb = 0.45; day = 0.5 * exp(-abs(p.x - CTC.x) / 4.0); }
    else {
      bool dk = p.z < 0.0; vec4 gb = dk ? ${bx(L.G2)} : ${bx(L.G1)};
      ch = ${f(L.G1_H)}; amb = dk ? 0.24 : 0.66; fillC = vec3(0.97, 0.96, 0.93);
      vec2 cd = min(p.xz - gb.xy, gb.zw - p.xz); ao *= mix(0.6, 1.0, smoothstep(0.0, 1.4, max(cd.x, cd.y)));
      amb += (dk ? 0.5 : 0.6) * max(-N.y, 0.0);
    }
    ao *= mix(0.65, 1.0, smoothstep(0.0, 0.9, ch - hh));
    float lk = 0.35 + 0.95 * max(dot(N, key), 0.0);
    if (hh > 5.5 && ch > 20.0 && p.x < XI) low = 0.0;
    float pool = bk.g * 2.55 * exp(-max(hh - 1.2, 0.0) / 1.4) * low;
    // each track spot throws a scalloped pool around its work
    float sh = (hh - 1.75) / (hh > 1.75 ? 1.7 : 1.4), spot = bk.a * 2.55 * exp(-sh * sh * 1.3) * mix(1.0, 0.45, abs(N.y)) * low;
    vec3 dayC = (uSky * 1.2 + uSkyLow * 0.4) * dayT;
    irr = fillC * (amb * lk + pool * (0.5 + 0.9 * max(N.y, 0.2))) * 1.3 * gainK + vec3(1.0, 0.95, 0.88) * spot * 3.6 + dayC * day * (0.18 + 1.3 * max(dot(N, key), 0.0)) + mix(warmC, vec3(1.0, 0.95, 0.9), tint) * add * (0.85 + 0.25 * N.y);
  }
#ifndef G_CHEAP
  float folk = 0.0;
  if (N.y > 0.8 && abs(h) < 0.1) {
    vec3 Rf = reflect(-Vl, N);
    for (int i = 0; i < ${FOLK}; i++) {
      vec4 q = uFolk[i]; if (abs(q.y - p.y) > 0.3) continue;
      vec2 o = q.xz - p.xz; float d2 = dot(o, o);
      ao *= 1.0 - 0.6 * exp(-d2 / 0.12);
      // soft stand-in reflection of the figure
      vec2 rd = Rf.xz / max(length(Rf.xz), 1e-3); float t = dot(o, rd);
      if (t > 0.0 && t < 8.0) { float side = abs(o.x * rd.y - o.y * rd.x), y = t * Rf.y / max(length(Rf.xz), 1e-3); folk = max(folk, (1.0 - smoothstep(0.12, 0.3, side)) * (1.0 - smoothstep(q.w - 0.3, q.w, y)) * (1.0 - t / 8.0)); }
    }
  }
#endif
  irr = irr * ao * vec3(0.98, 1.0, 1.05);
  irr += vec3(0.035, 0.034, 0.033) * (0.5 + 0.5 * ao);
  reflectedLight.directDiffuse = vec3(0.0); reflectedLight.directSpecular = vec3(0.0);
  if (uSun.w > 0.0 && inA && dot(N, uSunL) > 0.0) {
    float sv = gSun(p + N * 0.1);
    if (sv > 0.01) {
      IncidentLight sl; sl.color = uSun.rgb * sv * uGain.y; sl.direction = mat3(viewMatrix) * (transpose(mat3(uToLocal)) * uSunL); sl.visible = true;
      RE_Direct_Physical(sl, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    }
  }
  vec3 R = reflect(-Vl, N);
  vec3 fill = irr * RECIPROCAL_PI, rad = fill;
#ifndef G_CHEAP
  if (rough < 0.7 || metal > 0.1) {
    if (inA && uRefl.z > 0.0) rad = mix(fill, gProbe(p, normalize(R + vec3(jit.x, 0.0, jit.y)), rough), 0.85) * mix(ao, 1.0, 0.4);
    else {
      // stand-in surroundings: brighter overhead with soft lamp glints
      float up = smoothstep(-0.2, 0.8, R.y);
      float gl = smoothstep(0.55, 0.9, textureLod(tNoise, R.xz / (abs(R.y) + 0.6) * 0.35, rough * 6.0).a) * (1.0 - rough);
      rad = fill * (0.5 + 1.0 * up) + vec3(1.0, 0.85, 0.65) * gl * up * 0.35;
    }
    if (uRefl.y > 0.0 && N.y > 0.95 && abs(p.y - uRefl.x) < 0.03 && rough < 0.55) {
      vec4 rc = uReflM * vec4(wPos, 1.0); vec2 ruv = rc.xy / rc.w + jit;
      float lod = max(rough - 0.04, 0.0) * 11.0;
      vec3 pr = textureLod(tRefl, ruv, lod).rgb * 0.6 + textureLod(tRefl, ruv + vec2(0.0, 0.004 + rough * 0.06), lod + 0.5).rgb * 0.4;
      pr = mix(pr, fill * 0.25, folk * 0.7);
      rad = mix(rad, pr * mix(ao, 1.0, 0.5) * sheen, uRefl.y * (1.0 - smoothstep(0.35, 0.55, rough)));
    }
  }
#endif
  irradiance = irr * uGain.y;
  radiance = rad * uGain.y;
}
`;

export function surfaceMaterial(u: Uniforms, mode: 'main' | 'cheap' | 'sign' | 'move') {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.defines = { ...m.defines, SR_NO_SURFACE: '', SR_NO_DIRECT: '', SR_NO_INDIRECT: '', ...(mode === 'cheap' ? { G_CHEAP: '' } : mode === 'sign' ? { G_SIGN: '' } : {}) };
  m.userData.owned = true;
  return extendMaterial(m, {
    id: 'gallery-' + mode, uniforms: u,
    apply(sh) {
      sh.vertexShader = 'attribute vec4 aSurf; attribute vec4 aLight; varying vec4 vSurf; varying vec4 vLight; varying vec2 vTx; varying vec3 vLoc; uniform mat4 uToLocal;\n' +
        (mode === 'move' ? 'uniform float uClock;\n' : '') +
        inject(sh.vertexShader, 'begin_vertex', (mode === 'move' ? `{ float k = fract(uClock * ${f(L.ESC_SPEED / 0.4)}); float s = sign(uv.x) * k * 0.4; if (position.x > 0.0) transformed.x += s; else transformed.z += s; transformed.y += abs(uv.x) * k; } ` : '') +
          'vSurf = aSurf; vLight = aLight; vTx = uv; vLoc = (uToLocal * modelMatrix * vec4(transformed, 1.0)).xyz;');
      let fs = inject(sh.fragmentShader, 'common', PARS + (mode === 'sign' ? 'uniform sampler2D tAtlas, tWorks;' : ''));
      fs = inject(fs, 'lights_physical_fragment', SURF, 'before');
      sh.fragmentShader = inject(fs, 'lights_fragment_end', LIGHT, 'before');
    },
  });
}

const VERT = /* glsl */ `
attribute vec4 aLight; attribute vec3 color; varying vec3 vW, vL, vC; varying vec4 vLi; varying vec2 vUv; uniform mat4 uToLocal;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vL = (uToLocal * w).xyz; vC = color; vLi = aLight; vUv = uv; gl_Position = projectionMatrix * viewMatrix * w; }`;

/** Clear glazing; aLight.y is opacity. */
export function glassMaterial(u: Uniforms) {
  return new THREE.ShaderMaterial({
    uniforms: bindSharedUniforms({ ...u }), vertexShader: VERT, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    fragmentShader: SR_GLSL + COMMON + /* glsl */ `
varying vec3 vW, vL, vC; varying vec4 vLi; varying vec2 vUv;
void main() {
  vec3 n = normalize(cross(dFdx(vL), dFdy(vL)));
  vec3 v = normalize((uToLocal * vec4(cameraPosition, 1.0)).xyz - vL); if (dot(n, v) < 0.0) n = -n;
  float F = 0.04 + 0.55 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
  vec3 amb = (uSky * vLi.x + vec3(1.0, 0.8, 0.6) * (0.3 + vLi.z * 2.55) * uGain.x) * 0.318;
  vec3 refl = uRefl.z > 0.0 && vL.x > XI ? gProbe(vL, reflect(-v, n), 0.08) : amb;
  float a = vLi.y;
  gl_FragColor = vec4((refl * F + vC * amb * a) * uGain.y, clamp(a + F * 0.5, 0.0, 0.9));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}

/** Sky, filigree screen and stand-in views outdoors. aLight.w: 0 filigree, 0.5 outdoor view, 1 infill. */
export function skyMaterial(u: Uniforms) {
  return new THREE.ShaderMaterial({
    uniforms: bindSharedUniforms({ ...u }), vertexShader: VERT,
    fragmentShader: fogGlsl() + COMMON + /* glsl */ `
varying vec3 vW, vL, vC; varying vec4 vLi; varying vec2 vUv;
vec3 skyAt(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 sky = mix(srHorizonColor, srSkyColor, pow(h, 0.5));
  vec2 cp = d.xz / (h + 0.1);
  float cl = smoothstep(0.55 - srCloudCover * 0.3, 0.85, texture2D(tNoise, cp * 0.07 + uClock * 0.0004).r * 0.7 + texture2D(tNoise, cp * 0.25).a * 0.3);
  float l = dot(sky, vec3(0.33));
  sky = mix(sky, vec3(l * 1.3) + uSun.rgb * 0.1, cl * 0.6) * 1.4;
  sky += uSun.rgb * pow(max(dot(mat3(uToLocal) * d, uSunL), 0.0), 16.0) * 0.2;
  sky = mix(sky, vec3(l) * vec3(0.7, 0.95, 1.4), smoothstep(0.0, 0.4, uGain.w));
  return mix(sky, max(sky * 0.5, vec3(0.02, 0.035, 0.08)), uGain.w);
}
void main() {
  vec3 d = normalize(vW - cameraPosition), dl = mat3(uToLocal) * d;
  float night = uGain.w; vec3 col;
  if (vLi.w < 0.25) {
    vec4 fl = texture2D(tFil, vL.xz / ${f(FIL)});
    vec3 metal = vC * (uSky * 0.2 + uSkyLow * 0.2 + vec3(1.0, 0.78, 0.55) * (0.06 + 0.04 * night));
    metal += vC * uSun.rgb * 0.05;
    col = mix(metal, skyAt(d) * 1.15, fl.r);
  } else if (vLi.w < 0.75) {
    col = mix(vec3(0.3) * dot(srSkyColor, vec3(0.33)), skyAt(d), smoothstep(0.0, 0.05, d.y));
  } else {
    col = mix(vec3(0.4, 0.38, 0.35) * dot(uSky, vec3(0.33)) * 0.5 + vec3(0.08, 0.06, 0.04), uSky * 0.6, smoothstep(-0.1, 0.3, d.y));
  }
  gl_FragColor = vec4(srApplyFog(col * uGain.y, vW), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}
