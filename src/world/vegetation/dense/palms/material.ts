/** Lit material for the palm kit. Vertices are pulled from one store; each plant has one key lamp at night. */
import { DoubleSide, MeshDepthMaterial, MeshStandardMaterial, ShaderChunk, Vector4, type IUniform, type Texture } from 'three';
import { VEG_GLSL, vegUniforms } from '../../core/env';
import { applyHostHooks, extend, kernel } from '../../runtime/bridge';
import { COMMON, FRAG_STATE, WIND } from '../../runtime/glsl';
import { DITHER, ensureEnv, foliageCityLight } from '../../runtime/material';

export const STORE_W = 2048;

/** Live tuning. */
export const look = {
  /** sun, sky, saturation, bounce */
  pmK: { value: new Vector4(1.8, 1.1, 1.1, 0.05) },
  /** core shade, translucency, wrap, trunk gain */
  pmL: { value: new Vector4(0.3, 1.2, 0.25, 1.0) },
  /** key lamp gain, engine lamp share, night fill, night sky gain */
  pmN: { value: new Vector4(8.0, 0.25, 0.08, 1.0) },
  /** night saturation, key lamp spread, lamp on trunks, rolloff */
  pmM: { value: new Vector4(0.85, 0.0, 0.3, 6.0) },
};

const IO = 'varying vec2 vPmUv; varying vec2 vVegFade; varying vec4 vPm;\n';
const PARS = VEG_GLSL + COMMON + WIND + IO + /* glsl */ `
uniform highp usampler2D pmStore;
uniform vec4 pmN, pmM;
attribute vec4 pmI0; // root, crown width scale
attribute vec4 pmI1; // cos, sin, trunk scale, crown height scale
attribute vec4 pmI2; // first vertex, vertex count, model trunk top, seed
attribute vec4 pmI3; // fade from, fade to, lean xz
attribute vec4 pmI4; // key lamp offset from root, strength
attribute vec4 pmI5; // key lamp colour, bend exponent
attribute vec4 pmI6; // crown centre height, radius, half height, sideways bow
uvec4 pmWord(int i) { return texelFetch(pmStore, ivec2(i & ${STORE_W - 1}, i >> 11), 0); }
float pmS16(uint u) { return float(int(u << 16) >> 16) / 1024.0; }
float pmS8(uint u) { return float(int(u << 24) >> 24) / 127.0; }
vec4 pmU8(uint u) { return vec4(uvec4(u, u >> 8, u >> 16, u >> 24) & 255u) / 255.0; }
#ifndef PM_DEPTH
varying vec4 vPmCol;
varying vec3 vPmLamp;
#endif
`;

const BODY = /* glsl */ `
{
  int vid = int(pmI2.x) + min(gl_VertexID, int(pmI2.y) - 1);
  uvec4 w0 = pmWord(vid * 2), w1 = pmWord(vid * 2 + 1);
  vec3 p = vec3(pmS16(w0.x), pmS16(w0.x >> 16), pmS16(w0.y));
  float kind = float((w0.y >> 16) & 15u), cw = float(w0.y >> 20) / 4095.0;
  float leaf = kind < 0.5 || kind > 5.5 ? 1.0 : 0.0;
  vPmUv = unpackHalf2x16(w0.z);
  vVegFade = pmI3.xy;
  vec3 root = pmI0.xyz; float seed = pmI2.w, top = pmI2.z;
  float y = p.y < top ? p.y * pmI1.z : top * pmI1.z + (p.y - top) * pmI1.w;
  float sx = mix(pow(pmI0.w * pmI1.w, 0.35), pmI0.w, cw);
  vec3 rel = vegRotY(vec3(p.x * sx, y, p.z * sx), pmI1.xy);
  // Per-plant lean: the trunk curves out from its foot and straightens under the crown.
  float t = saturate(p.y / top), b = 1.0 - pow(1.0 - t, pmI5.w);
  vec2 lean = pmI3.zw;
  rel.xz += lean * b + vec2(-lean.y, lean.x) * (pmI6.w * sin(3.14159 * t));
  vec3 n = vec3(pmS8(w1.x), pmS8(w1.x >> 8), pmS8(w1.x >> 16));
  vec3 wn = normalize(vegRotY(n, pmI1.xy) + vec3(0.0, 1e-5, 0.0));
  vec4 ex = pmU8(w1.y);
  float phase = float(w1.x >> 24) / 255.0;
  vec4 col = pmU8(w0.w);
  vec3 o = (rel - vec3(lean.x, pmI6.x, lean.y)) / max(vec3(pmI6.y, pmI6.z, pmI6.y), vec3(0.3));
  #ifdef PM_DEPTH
  vPm = vec4(kind, 0.0, 0.0, 0.0);
  #else
  float dist = distance(root, vegCam);
  rel += vegWindOffset(root, rel, wn, vec4(t * 0.8, phase, ex.x * leaf, ex.x), vec2(0.25, 0.12), seed, clamp(2.0 - dist / 22.0, 0.0, 1.0) * 0.6);
  vNormal = mat3(viewMatrix) * wn; transformedNormal = vNormal;
  vPmCol = vec4(col.rgb * col.rgb * 0.5 * mix(vec3(1.0), vegInstTint(seed), leaf), col.a);
  float fr = fract(phase * 7.13 + seed * 3.7);
  // Light left after crossing the crown toward its source.
  vec3 L = normalize(vegLightDir / max(vec3(pmI6.y, pmI6.z, pmI6.y), vec3(0.3)));
  float bq = dot(o, L), cq = dot(o, o) - 1.0, disc = bq * bq - cq;
  float path = disc > 0.0 ? max(0.0, -bq + sqrt(disc) - max(0.0, -bq - sqrt(disc))) : 0.0;
  vPm = vec4(kind, exp(-path * (0.7 + 0.5 * fr)), 0.0, 0.0);
  vPmLamp = vec3(0.0);
  // The lookdev garden light kit rewrites the next line and reads pmI6, col, fr and the last line of this block.
  float on = pmI4.w * smoothstep(0.15, 0.6, vegNight);
  if (on > 0.0) {
    vec3 C = vec3(lean.x, pmI6.x, lean.y), toL = pmI4.xyz - rel, D = normalize(pmI4.xyz - C + vec3(0.0, -0.01, 0.0));
    vec3 Lv = normalize(toL);
    float k;
    if (leaf > 0.5) {
      // Only the fronds on the lamp's side catch it, and each takes its own share.
      vec3 od = normalize(o + vec3(0.0, 1e-3, 0.0));
      float side = smoothstep(pmM.y - 0.15, pmM.y + 0.75, dot(od, D) + (fr - 0.5) * 0.5);
      float near = 1.0 - smoothstep(0.6, 1.8, length(toL) / max(distance(pmI4.xyz, C), pmI6.y));
      k = side * near * (0.45 + 0.9 * fr) * mix(0.35, 1.2, col.a) * (0.6 + 0.6 * abs(dot(wn, Lv)));
    } else k = pmM.z * saturate(dot(wn, Lv) * 0.9 + 0.1) * (1.0 - smoothstep(4.0, 14.0, length(toL)));
    vPmLamp = pmI5.rgb * (on * k * pmN.x);
  }
  #endif
  transformed = root + rel;
}`;

const FPARS = IO + /* glsl */ `
uniform sampler2D pmTex;
varying vec4 vPmCol; varying vec3 vPmLamp;
`;

const SURFACE = /* glsl */ `
vegLeaf = vPm.x < 0.5 || vPm.x > 5.5 ? 1.0 : 0.0;
vec2 pdx = dFdx(vPmUv), pdy = dFdy(vPmUv);
vec4 pmA;
if (vPm.x < 0.5) pmA = textureGrad(pmTex, vPmUv, pdx * 0.8, pdy * 0.8);
else if (vPm.x < 4.5) {
  // Bark tiles sit in the atlas with wrapped gutters.
  vec2 sz = vec2(240.0, 496.0) / 2048.0, o0 = vec2((1032.0 + (floor(vPm.x + 0.5) - 1.0) * 256.0) / 2048.0, 8.0 / 2048.0);
  pmA = vec4(textureGrad(pmTex, o0 + fract(vPmUv) * sz, clamp(pdx * sz, -0.01, 0.01), clamp(pdy * sz, -0.01, 0.01)).rgb, 1.0);
} else pmA = vec4(0.5, 0.5, 0.5, 1.0);
${DITHER}
if (pmA.a < 0.5) discard;
vegDay = 1.0 - smoothstep(0.1, 0.7, vegNight);
vegVis = vPmCol.a; vegThin = vPm.y;
vegMicro = clamp(pmA.g * 2.0, 0.5, 1.4);
diffuseColor = vec4(vPmCol.rgb * pmA.rgb * 2.0 * mix(pmL.w, 1.0, vegLeaf) * (1.0 - saturate(vegWet) * 0.15), 1.0);
`;

const NORMAL = /* glsl */ `
roughnessFactor = vegLeaf > 0.5 ? 0.6 : 0.9;
normal = normalize(vNormal);
nonPerturbedNormal = mix(nonPerturbedNormal, vec3(0.0, 1.0, 0.0), vegLeaf);
`;

const LIGHT = /* glsl */ `
uniform vec4 pmK, pmL, pmN, pmM;
const vec3 PM_W = vec3(0.2126, 0.7152, 0.0722);
vec3 pmSun = vec3(0.0);
void pmDirect(const in IncidentLight l, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 C, const in PhysicalMaterial m, inout ReflectedLight r) {
  float nl = dot(N, l.direction);
  vec3 E = l.color * RECIPROCAL_PI;
  if (vegLeaf < 0.5) { pmSun += E * m.diffuseContribution * saturate(nl); return; }
  float wrap = saturate((nl + pmL.z) / (1.0 + pmL.z));
  float open = mix(0.35, 1.1, smoothstep(0.2, 0.95, vegVis)) * mix(0.25, 1.2, vegThin);
  float vl = saturate(dot(-V, l.direction));
  float thru = pmL.y * smoothstep(0.3, 1.0, vegVis) * (0.3 + 1.2 * vl * vl) * saturate(0.7 - nl * 0.6);
  vec3 lit = m.diffuseContribution * (wrap * open + vec3(1.6, 1.55, 0.7) * thru) * mix(1.0, pmK.x, vegDay);
  lit /= 1.0 + dot(lit, PM_W) * 2.5 * vegDay;
  pmSun += E * lit;
}
void pmIndirect(const in vec3 irr, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 C, const in PhysicalMaterial m, inout ReflectedLight r) {
  r.indirectDiffuse += irr * m.diffuseContribution * RECIPROCAL_PI;
}
void pmIndirectSpec(const in vec3 a, const in vec3 b, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 C, const in PhysicalMaterial m, inout ReflectedLight r) {}
#undef RE_Direct
#define RE_Direct pmDirect
#undef RE_IndirectDiffuse
#define RE_IndirectDiffuse pmIndirect
#undef RE_IndirectSpecular
#define RE_IndirectSpecular pmIndirectSpec
`;

const POST = /* glsl */ `
{
  vec3 alb = material.diffuseContribution;
  float up = (vec4(normal, 0.0) * viewMatrix).y, night = 1.0 - vegDay;
  float occ = mix(pmL.x, 1.25, vegVis);
  vec3 ind = reflectedLight.indirectDiffuse * occ * mix(pmN.w, pmK.y, vegDay);
  ind += alb * vegSky * (0.5 * occ * vegDay * vegLeaf * (1.0 - 0.4 * up));
  ind += alb * vegLightCol * (vegLightI * RECIPROCAL_PI * saturate(vegLightDir.y * 4.0 + 0.2) * pmK.w * vegDay);
  ind += alb * vec3(0.9, 0.95, 1.0) * (pmN.z * night * mix(0.6, 1.1, vegVis));
  vec3 lamp = (reflectedLight.directDiffuse * mix(pmN.y, 1.0, vegDay)) + alb * vPmLamp * RECIPROCAL_PI;
  lamp /= 1.0 + dot(lamp, PM_W) * pmM.w * night;
  vec3 dir = pmSun + lamp;
  float s = mix(1.0, mix(pmM.x, pmK.z, vegDay), vegLeaf);
  reflectedLight.directDiffuse = max(mix(vec3(dot(dir, PM_W)), dir, s), 0.0);
  reflectedLight.indirectDiffuse = max(mix(vec3(dot(ind, PM_W)), ind, s), 0.0);
}`;

export function materials(store: Texture, tex: Texture) {
  ensureEnv();
  const u: Record<string, IUniform> = { ...vegUniforms, ...look, pmStore: { value: store }, pmTex: { value: tex } };
  const lit = new MeshStandardMaterial({ metalness: 0, roughness: 0.6, side: DoubleSide, alphaTest: 0.5 });
  lit.name = 'dense-palms'; lit.shadowSide = DoubleSide;
  applyHostHooks(lit, 0);
  extend(lit, 'dense-palms-1', u, (s) => {
    s.vertexShader = PARS + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${BODY}`)
      .replace('#include <shadowmap_vertex>', `#if defined(USE_SHADOWMAP) && defined(HAS_NORMAL)\nif (vPm.x < 0.5) worldPosition.xyz += vegLightDir * 1.5;\n#endif\n#include <shadowmap_vertex>`);
    kernel?.lookTuning?.foliageLight?.(s, 'vegLeaf');
    const c = ShaderChunk as unknown as Record<string, string>;
    s.fragmentShader = '#define SR_NO_SURFACE\n' + s.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${VEG_GLSL}${COMMON}${FPARS}`)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${FRAG_STATE}\n#ifdef RE_Direct\n${LIGHT}\n#endif\n`)
      .replace('#include <map_fragment>', SURFACE)
      .replace('#include <alphatest_fragment>', '')
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n${NORMAL}`)
      .replace('#include <lights_fragment_begin>', () => foliageCityLight(c.lights_fragment_begin))
      .replace('vec3 totalDiffuse', `${POST}\nvec3 totalDiffuse`);
  });
  const depth = new MeshDepthMaterial({ alphaTest: 0.5, side: DoubleSide });
  depth.name = 'dense-palms-depth'; depth.shadowSide = DoubleSide; depth.userData.srAdopted = true;
  extend(depth, 'dense-palms-depth-1', u, (s) => {
    s.vertexShader = '#define PM_DEPTH\n#define VEG_CASTER\n' + PARS + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${BODY}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\nuniform sampler2D pmTex;\n${IO}`)
      .replace('#include <map_fragment>', `if (vVegFade.x > 0.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < vVegFade.x) discard;
if (vPm.x < 0.5 && texture2D(pmTex, vPmUv).a < 0.5) discard;`)
      .replace('#include <alphatest_fragment>', '');
  });
  return { lit, depth };
}
