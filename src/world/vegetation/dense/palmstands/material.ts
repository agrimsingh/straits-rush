/**
 * Lit material of the palm rows beside marina-night, after `../stands/material.ts`. At night each plant
 * takes the circuit's floodlight from one side and one nearer lamp, shaded by occlusion traced through
 * its own crown in six directions.
 */
import { DoubleSide, MeshDepthMaterial, MeshStandardMaterial, ShaderChunk, Vector4, type IUniform, type Texture } from 'three';
import { VEG_GLSL, vegUniforms } from '../../core/env';
import { applyHostHooks, extend, kernel } from '../../runtime/bridge';
import { COMMON, FRAG_STATE, WIND } from '../../runtime/glsl';
import { DITHER, ensureEnv, foliageCityLight } from '../../runtime/material';
import { ATLAS_H, ATLAS_W, barkCorner } from './atlas';

export const STORE_W = 2048;
export const STRIDE = 40;

export const look = {
  /** sun, sky, saturation, translucency */
  stD: { value: new Vector4(1.8, 1.1, 1.05, 1.1) },
  /** lamp gain, engine lamp share, night fill, night sky gain */
  stN: { value: new Vector4(6.0, 0.1, 0.055, 0.55) },
  /** night saturation, rolloff, lamp on trunks, pleat relief */
  stM: { value: new Vector4(0.85, 5.5, 0.8, 1.0) },
  /** uplight gain, sheen, spill, floodlight gain */
  stS: { value: new Vector4(1.3, 0.5, 0.2, 1.0) },
  /** beam width, crown transmission, facing contrast, per-frond variation */
  stB: { value: new Vector4(1.0, 1.9, 1.4, 1.2) },
};

const IO = 'varying vec2 vStUv; varying vec2 vVegFade; varying vec4 vSt;\n';
const PARS = VEG_GLSL + COMMON + WIND + IO + /* glsl */ `
uniform highp usampler2D stStore;
uniform vec4 stN, stM, stS, stB;
attribute vec4 stI0, stI1, stI2, stI3, stI4, stI5, stI6, stI7, stI8, stI9;
uvec4 stWord(int i) { return texelFetch(stStore, ivec2(i & ${STORE_W - 1}, i >> 11), 0); }
float stS16(uint u) { return float(int(u << 16) >> 16) / 1024.0; }
float stS8(uint u) { return float(int(u << 24) >> 24) / 127.0; }
vec4 stU8(uint u) { return vec4(uvec4(u, u >> 8, u >> 16, u >> 24) & 255u) / 255.0; }
#ifndef ST_DEPTH
varying vec4 vStCol;
varying vec3 vStLamp;
varying vec3 vStDir;
// Share of a lamp's light that crosses the crown to this point. L is in model space.
float stThru(vec3 L, vec4 o, vec2 o2) {
  vec3 w = L * L;
  return w.x * (L.x > 0.0 ? o.z : o.w) + w.z * (L.z > 0.0 ? o2.x : o2.y) + w.y * (L.y > 0.0 ? o.x : o.y);
}
#endif
`;

// A positive stI8.w marks the second lamp as an uplight at the foot of the trunk.
const LAMP = (A: string, B: string, up: string) => /* glsl */ `
  if (${A}.w > 0.0) {
    vec3 F = ${A}.xyz, toL = F - rel; float d = length(toL); vec3 L = toL / max(d, 1e-3);
    float ref = ${B}.w, fall = clamp(pow((ref * ref + 4.0) / (d * d + 4.0), 0.8), 0.0, 1.8);
    vec3 C = vec3(lean.x, stI8.x, lean.y), ax = vec3(stI8.y, max(stI8.z, 0.4), stI8.y);
    bool ground = ${up};
    float k;
    if (leaf > 0.5) {
      float beam = 1.0;
      if (ground) {
        // A beam aimed at the near underside of the crown.
        vec2 side = normalize(F.xz - C.xz + vec2(1e-3, 0.0)) * ax.x * 0.4;
        vec3 aim = normalize(C + vec3(side.x, -0.4 * ax.y, side.y) - F);
        float cone = cos(min(1.5, atan(ax.x, max(length(C - F), 1.0)) * 0.85 * stB.x + 0.1));
        beam = smoothstep(cone - 0.05, mix(cone, 1.0, 0.7), dot(-L, aim)) * stS.x;
      } else beam = stS.w;
      // Light dies as it crosses the crown.
      vec3 o = (rel - C) / ax, l = normalize(L / ax);
      float bq = dot(o, l), sq = sqrt(max(bq * bq - dot(o, o) + 1.0, 0.0));
      float path = min(max(0.0, -bq + sq - max(0.0, -bq - sq)), length((F - rel) / ax));
      float thru = exp(-path * stB.y * 1.2) * mix(0.35, 1.3, stThru(vegUnrotY(L, stI1.xy), occ, occ2.xy));
      float nl = dot(wn, L);
      float face = mix(0.8, 0.15 + 1.3 * saturate(nl * 0.9 + 0.35), stB.z);
      // Fronds rising above the lamps fall out of their throw.
      if (!ground) beam *= 1.0 - 0.6 * smoothstep(F.y - 1.0, F.y + 5.0, rel.y);
      k = beam * fall * thru * face * mix(1.0, 0.5 + 1.0 * fr, stB.w);
    } else {
      vec2 side = normalize(F.xz - rel.xz + vec2(1e-4, 0.0));
      float facing = saturate(dot(normalize(wn.xz + vec2(1e-4, 0.0)), side) * 0.9 + 0.2);
      float u = rel.y / max(C.y - ax.y, 1.0);
      k = stM.z * facing * facing * (ground ? stS.x * smoothstep(0.0, 0.6, rel.y) * (0.25 + 1.2 * exp(-u * 4.0)) * (1.0 - smoothstep(1.0, 1.8, u)) : stS.w * fall * (0.25 + 0.3 * saturate(u)));
      if (kind > 4.5 && kind < 5.5 && stI8.x < 2.0) k = 0.5 * fall * stS.w;
    }
    lamp += ${B}.rgb * (${A}.w * k);
    ldir += L * (${A}.w * k);
  }`;

const BODY = /* glsl */ `
{
  int vid = int(stI2.x) + min(gl_VertexID, int(stI2.y) - 1);
  uvec4 w0 = stWord(vid * 2), w1 = stWord(vid * 2 + 1);
  vec3 p = vec3(stS16(w0.x), stS16(w0.x >> 16), stS16(w0.y));
  float kind = float((w0.y >> 16) & 15u), cw = float(w0.y >> 20) / 4095.0;
  float leaf = kind < 0.5 || kind > 5.5 ? 1.0 : 0.0;
  vStUv = unpackHalf2x16(w0.z);
  vVegFade = stI3.xy;
  vec3 root = stI0.xyz; float seed = stI2.w, top = stI2.z;
  float y = p.y < top ? p.y * stI1.z : top * stI1.z + (p.y - top) * stI1.w;
  float sx = mix(mix(1.0, stI0.w, 0.5), stI0.w, cw);
  vec3 rel = vegRotY(vec3(p.x * sx, y, p.z * sx), stI1.xy);
  float t = saturate(p.y / top), b = 1.0 - pow(1.0 - t, 2.2);
  vec2 lean = stI3.zw;
  rel.xz += lean * b + vec2(-lean.y, lean.x) * (stI9.z * sin(3.14159 * t));
  vec3 n = vec3(stS8(w1.x), stS8(w1.x >> 8), stS8(w1.x >> 16));
  vec3 wn = normalize(vegRotY(n, stI1.xy) + vec3(0.0, 1e-5, 0.0));
  #ifdef ST_DEPTH
  vSt = vec4(kind, 0.0, 0.0, 0.0);
  #else
  vec4 col = stU8(w0.w), occ = stU8(w1.y), occ2 = stU8(w1.z);
  float phase = col.a, sway = float(w1.x >> 24) / 255.0;
  float dist = distance(root, vegCam);
  rel += vegWindOffset(root, rel, wn, vec4(t * 0.8, phase, sway * leaf, sway), vec2(0.2, 0.1), seed, clamp(2.0 - dist / 22.0, 0.0, 1.0) * 0.5);
  vNormal = mat3(viewMatrix) * wn; transformedNormal = vNormal;
  float fr = fract(phase * 7.13 + seed * 3.7);
  float sky = occ.x * stI9.x;
  vStCol = vec4(col.rgb * col.rgb * 0.5 * mix(vec3(1.0), vegInstTint(seed), leaf), sky);
  vSt = vec4(kind, stThru(vegUnrotY(vegLightDir, stI1.xy), occ, occ2.xy), fr, 0.0);
  vec3 lamp = vec3(0.0), ldir = vec3(0.0, -1e-3, 0.0);
  float on = smoothstep(0.15, 0.6, vegNight);
  if (on > 0.0) {
    ${LAMP('stI4', 'stI5', 'false')}
    ${LAMP('stI6', 'stI7', 'stI8.w > 0.5')}
    // Spill from the lit circuit reaches the road side of nearby crowns.
    vec3 toRoad = vec3(cos(stI9.w), -0.45, sin(stI9.w));
    float sp = stI9.y * stS.z * stThru(vegUnrotY(normalize(toRoad), stI1.xy), occ, occ2.xy) * saturate(dot(wn, normalize(toRoad)) * 0.8 + 0.3) * (0.5 + fr);
    ldir += toRoad * sp * 0.1;
    lamp = lamp * stN.x + vec3(1.0, 0.96, 0.92) * sp * mix(0.2, 1.0, leaf);
  }
  vStLamp = lamp * on;
  vStDir = normalize(ldir);
  float stGl = (0.3 + 0.7 * occ.x) * stS.w, stGlLeaf = kind > 6.5 ? 0.6 : leaf;
  vec3 stW = root + rel;
  //GARDEN_LIGHT(stW, wn, root, stGlLeaf, stGl)
  #endif
  transformed = root + rel;
}`;

const v2 = (k: number) => `vec2(${barkCorner(k).map((c) => (c + 8).toFixed(1)).join(', ')})`;
const ONE = `uniform sampler2D stTex;
vec4 stTap(vec2 uv, vec2 dx, vec2 dy) { return textureGrad(stTex, uv, dx, dy); }
float stCover(vec2 uv) { return texture2D(stTex, uv).a; }
`;
const TWO = `uniform sampler2D stTex; uniform sampler2D stTex2;
vec4 stTap(vec2 uv, vec2 dx, vec2 dy) { vec2 a = textureGrad(stTex, uv, dx, dy).rg; return vec4(a.r, textureGrad(stTex2, uv, dx, dy).rg, a.g); }
float stCover(vec2 uv) { return texture2D(stTex, uv).g; }
`;
const FPARS = IO + /* glsl */ `
varying vec4 vStCol; varying vec3 vStLamp; varying vec3 vStDir;
`;

const surface = (gathered: boolean) => /* glsl */ `
float stK = floor(vSt.x + 0.5);
vegLeaf = stK < 0.5 || stK > 5.5 ? 1.0 : 0.0;
vec2 sdx = dFdx(vStUv), sdy = dFdy(vStUv);
vec4 stA;
if (stK < 0.5) stA = stTap(vStUv, sdx * 0.8, sdy * 0.8);
else if (stK < 4.5) {
${gathered ? `  const vec2 stFull = vec2(${ATLAS_W}.0, ${ATLAS_H}.0);
  vec2 sz = vec2(240.0, 496.0) / stFull, o0 = (stK < 1.5 ? ${v2(1)} : stK < 2.5 ? ${v2(2)} : ${v2(4)}) / stFull, lim = 20.48 / stFull;
  stA = vec4(stTap(o0 + fract(vStUv) * sz, clamp(sdx * sz, -lim, lim), clamp(sdy * sz, -lim, lim)).rgb, 1.0);` : `  vec2 sz = vec2(240.0, 496.0) / 2048.0, o0 = vec2((1032.0 + (stK - 1.0) * 256.0) / 2048.0, 8.0 / 2048.0);
  stA = vec4(stTap(o0 + fract(vStUv) * sz, clamp(sdx * sz, -0.01, 0.01), clamp(sdy * sz, -0.01, 0.01)).rgb, 1.0);`}
} else stA = vec4(0.5, 0.5, 0.5, 1.0);
${DITHER}
if (stA.a < 0.5) discard;
vegDay = 1.0 - smoothstep(0.1, 0.7, vegNight);
vegVis = vStCol.a; vegThin = vSt.y;
float stTone = stA.r * 2.0, stTilt = stA.g * 2.0 - 1.0, stWarm = stA.b * 2.0 - 1.0;
vegMicro = clamp(stTone, 0.5, 1.4);
vec3 stHue = vec3(1.0 + stWarm * 0.45, 1.0 - max(stWarm, 0.0) * 0.05, 1.0 - stWarm * 0.4);
diffuseColor = vec4(vStCol.rgb * stTone * stHue * (1.0 - saturate(vegWet) * 0.15), 1.0);
`;

const NORMAL = /* glsl */ `
roughnessFactor = vegLeaf > 0.5 ? 0.6 : 0.9;
normal = normalize(vNormal);
nonPerturbedNormal = mix(nonPerturbedNormal, vec3(0.0, 1.0, 0.0), vegLeaf);
`;

const LIGHT = /* glsl */ `
uniform vec4 stD, stN, stM, stS;
const vec3 ST_W = vec3(0.2126, 0.7152, 0.0722);
vec3 stSun = vec3(0.0);
float stPleat = 0.0;
void stDirect(const in IncidentLight l, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 C, const in PhysicalMaterial m, inout ReflectedLight r) {
  float nl = dot(N, l.direction) + stPleat * 0.5;
  vec3 E = l.color * RECIPROCAL_PI;
  if (vegLeaf < 0.5) { stSun += E * m.diffuseContribution * saturate(nl); return; }
  float wrap = saturate((nl + 0.3) / 1.3);
  float open = mix(0.3, 1.15, vegVis) * mix(0.3, 1.2, vegThin);
  float vl = saturate(dot(-V, l.direction));
  float thru = stD.w * smoothstep(0.2, 0.9, vegVis) * (0.3 + 1.2 * vl * vl) * saturate(0.7 - nl * 0.6);
  vec3 lit = m.diffuseContribution * (wrap * open + vec3(1.5, 1.5, 0.75) * thru) * mix(1.0, stD.x, vegDay);
  lit /= 1.0 + dot(lit, ST_W) * 2.5 * vegDay;
  stSun += E * lit;
}
void stIndirect(const in vec3 irr, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 C, const in PhysicalMaterial m, inout ReflectedLight r) {
  r.indirectDiffuse += irr * m.diffuseContribution * RECIPROCAL_PI;
}
void stIndirectSpec(const in vec3 a, const in vec3 b, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 C, const in PhysicalMaterial m, inout ReflectedLight r) {}
#undef RE_Direct
#define RE_Direct stDirect
#undef RE_IndirectDiffuse
#define RE_IndirectDiffuse stIndirect
#undef RE_IndirectSpecular
#define RE_IndirectSpecular stIndirectSpec
`;

const POST = /* glsl */ `
{
  vec3 alb = material.diffuseContribution;
  vec3 wN = (vec4(normal, 0.0) * viewMatrix).xyz;
  float night = 1.0 - vegDay;
  float pleat = max(0.25, 1.0 + stTilt * stM.w * (vSt.z > 0.5 ? 1.0 : -1.0));
  float occ = mix(0.22, 1.3, vegVis);
  vec3 ind = reflectedLight.indirectDiffuse * occ * mix(stN.w, stD.y, vegDay) * mix(1.0, pleat, 0.5);
  ind += alb * vegSky * (0.5 * occ * vegDay * vegLeaf * (1.0 - 0.4 * wN.y));
  // City glow from above.
  vec3 fill = vec3(0.9, 0.95, 1.02);
  float open = mix(0.12, 1.7, saturate(vegVis * vegVis * 1.4));
  ind += alb * fill * (stN.z * night * open * (0.7 + 0.4 * wN.y) * (0.75 + 0.5 * vSt.z)) * mix(1.0, pleat, 0.7);
  float l = dot(alb, ST_W);
  // Lamp light through green blades turns a little yellow-green.
  vec3 resp = mix(alb * vec3(1.12, 1.15, 0.88), alb, 1.0 - vegLeaf);
  resp *= mix(1.0, clamp(sqrt(0.09 / max(l, 0.01)), 0.7, 1.3), vegLeaf);
  vec3 V = normalize((vec4(vViewPosition, 0.0) * viewMatrix).xyz);
  vec3 L = normalize(vStDir);
  float sheen = pow(saturate(abs(dot(wN, normalize(L + V))) + stTilt * 0.08), 12.0) * stS.y * vegLeaf * 0.5;
  vec3 lamp = reflectedLight.directDiffuse * mix(stN.y, 1.0, vegDay) + (resp * pleat + sheen * 0.05) * vStLamp * RECIPROCAL_PI;
  lamp /= 1.0 + dot(lamp, ST_W) * stM.y * night;
  vec3 dir = stSun + lamp;
  float s = mix(1.0, mix(stM.x, stD.z, vegDay), vegLeaf);
  reflectedLight.directDiffuse = max(mix(vec3(dot(dir, ST_W)), dir, s), 0.0);
  reflectedLight.indirectDiffuse = max(mix(vec3(dot(ind, ST_W)), ind, s), 0.0);
}`;

/** `gathered` marks the cut-down atlas; `more` holds its second pair of channels when compressed. */
export function materials(store: Texture, tex: Texture, gathered = false, more: Texture | null = null) {
  ensureEnv();
  const u: Record<string, IUniform> = { ...vegUniforms, ...look, stStore: { value: store }, stTex: { value: tex } };
  if (more) u.stTex2 = { value: more };
  const tap = more ? TWO : ONE, id = gathered ? (more ? '-split' : '-cut') : '';
  const lit = new MeshStandardMaterial({ metalness: 0, roughness: 0.6, side: DoubleSide, alphaTest: 0.5 });
  lit.name = 'palmstands'; lit.shadowSide = DoubleSide;
  applyHostHooks(lit, 0);
  extend(lit, 'palmstands-1' + id, u, (s) => {
    s.vertexShader = PARS + s.vertexShader.replace('#include <begin_vertex>', () => `#include <begin_vertex>\n${BODY}`)
      .replace('#include <shadowmap_vertex>', `#if defined(USE_SHADOWMAP) && defined(HAS_NORMAL)\nif (vSt.x < 0.5 || vSt.x > 6.5) worldPosition.xyz += vegLightDir * 1.5;\n#endif\n#include <shadowmap_vertex>`);
    kernel?.lookTuning?.foliageLight?.(s, 'vegLeaf');
    const c = ShaderChunk as unknown as Record<string, string>;
    s.fragmentShader = '#define SR_NO_SURFACE\n' + s.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', () => `#include <clipping_planes_pars_fragment>\n${VEG_GLSL}${COMMON}${FPARS}${tap}`)
      .replace('#include <lights_physical_pars_fragment>', () => `#include <lights_physical_pars_fragment>\n${FRAG_STATE}\n#ifdef RE_Direct\n${LIGHT}\n#endif\n`)
      .replace('#include <map_fragment>', () => surface(gathered))
      .replace('#include <alphatest_fragment>', '')
      .replace('#include <normal_fragment_begin>', () => `#include <normal_fragment_begin>\n${NORMAL}`)
      .replace('#include <lights_fragment_begin>', () => `stPleat = stTilt * stM.w;\n${foliageCityLight(c.lights_fragment_begin)}`)
      .replace('vec3 totalDiffuse', () => `${POST}\nvec3 totalDiffuse`);
  });
  const depth = new MeshDepthMaterial({ alphaTest: 0.5, side: DoubleSide });
  depth.name = 'palmstands-depth'; depth.shadowSide = DoubleSide; depth.userData.srAdopted = true;
  extend(depth, 'palmstands-depth-1' + id, u, (s) => {
    s.vertexShader = '#define ST_DEPTH\n#define VEG_CASTER\n' + PARS + s.vertexShader.replace('#include <begin_vertex>', () => `#include <begin_vertex>\n${BODY}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${tap}${IO}`)
      .replace('#include <map_fragment>', `if (vVegFade.x > 0.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < vVegFade.x) discard;
if ((vSt.x < 0.5 || vSt.x > 6.5) && stCover(vStUv) < 0.5) discard;`)
      .replace('#include <alphatest_fragment>', '');
  });
  return { lit, depth };
}
