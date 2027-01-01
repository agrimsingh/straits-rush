/**
 * Foliage and bark materials on top of MeshStandardMaterial, so the shared lighting hooks
 * (haze, wetness, AO, night lights) reach them.
 */
import { DoubleSide, FrontSide, MeshDepthMaterial, MeshStandardMaterial, ShaderChunk, Vector4 } from 'three';
import type { IUniform, Side, Texture, WebGLProgramParametersWithUniforms } from 'three';
import type { LoadedAtlas } from '../core/atlas';
import { syncVegUniforms, VEG_GLSL, vegUniforms } from '../core/env';
import { applyHostHooks, extend, kernel } from './bridge';
import { ALBEDO_GLSL, COMMON, FRAG_STATE, LIGHTING, LIGHTING_LITE, LOD_CLASSES, LOD_PARS, SHADOW_FADE, STATE_GLSL, TONE_GLSL, WIND } from './glsl';
import { BIG_LAYER, GRADE_LAYERS, gradeTable, GREEN_GLSL, leafGrade } from './grade';
import { INDOOR_GLSL } from './indoor';
import { DAPPLE_M, dappleTexture } from './dapple';
import { BARK_GLSL, GROWTH_GLSL, weatherTexture } from './weathering';
import { canLean, patchLean, type LeanParts } from './compact';
import { PULL_GLSL } from './store';

export const lodRanges = new Float32Array(LOD_CLASSES * 4);
export const cfg = new Vector4(0, 0, 80, 0);
/** Shared runtime uniforms: LOD ranges per class and global switches. */
export const rtUniforms: Record<string, IUniform> = { ...vegUniforms, vegLod: { value: lodRanges }, vegCfg: { value: cfg }, vegState: { value: null } };

const chunks = ShaderChunk as unknown as Record<string, string>;
export function ensureEnv() {
  const d = vegUniforms.vegU.value as Float32Array;
  if (d[11] === 0 && d[9] === 0 && d[16] === 0) syncVegUniforms({ x: 0, y: 0, z: 0 });
}

export type Mode = 'static' | 'inst' | 'pull';

const VERT_ATTRS = /* glsl */ `
attribute vec4 vegTint;
attribute vec4 vegWindA;
`;
const INST_IO = STATE_GLSL + /* glsl */ `
attribute vec4 vegI0; // xyz, scale
attribute vec4 vegI1; // cos, sin, spread, seed
varying vec4 vVegPart;
varying vec2 vVegFade;
bool vegForced() { return vegCfg.y > 0.5; }
float vegCastOut(float dist) { return clamp(1.0 - (vegCfg.z - dist) / ${SHADOW_FADE}.0, 0.0, 1.0); }
float biasV = 0.0;
`;
const NATIVE_ATTRS = /* glsl */ `
// layer, roughness*255, kind (0 bark repeat, 1 bark clamp, 2 leaf), class*4+lod
attribute vec4 vegPart;
attribute vec4 vegI2; // per instance: sway, branchSway, centre height, instance id
`;
const PULL_ATTRS = `${PULL_GLSL}\nattribute vec4 vegI3;\n`;

function vertexPars(mode: Mode, depth: boolean) {
  return VEG_GLSL + LOD_PARS + COMMON + WIND + '\nvarying vec2 vVegUv;\n' + (depth ? 'vec4 vVegTint;\n' : 'varying vec4 vVegTint;\n') +
    (mode === 'static' ? VERT_ATTRS + 'uniform vec2 vegAmp;\n' : INST_IO + (mode === 'pull' ? PULL_ATTRS : VERT_ATTRS + NATIVE_ATTRS)) + (mode === 'pull' && depth ? 'varying vec3 vDap;\n' : '') + (mode === 'static' ? '' : GROWTH_GLSL + (depth ? 'vec3 vVegG;\n' : 'varying vec3 vVegG;\n'));
}

const STATIC_BODY = `
{
  vec3 root = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float seed = vegHash(floor(root.xz * 2.0) + 0.5);
  mat3 M = mat3(modelMatrix);
  #ifdef VEG_DEPTH
  vec3 wn = vec3(0.0, 1.0, 0.0);
  #else
  vec3 wn = normalize(M * objectNormal);
  #endif
  vec3 o = vegWindOffset(root, M * transformed, wn, vegWindA, vegAmp, seed, 1.0 - smoothstep(30.0, 70.0, distance(root, vegCam)));
  transformed += inverse(M) * o;
  vVegUv = uv;
  #ifdef VEG_LEAF
  vVegTint = vec4(vegTint.rgb * 2.0 * vegInstTint(seed), vegTint.a);
  #else
  vVegTint = vec4(vegTint.rgb * 2.0, vegTint.a);
  #endif
}
`;

const NATIVE_IN = `
  vec4 iTint = vegTint, iWind = vegWindA, iPart = vec4(vegPart.x, vegPart.y / 255.0, vegPart.zw), iMdl = vegI2;
  vec3 iN = normal; vVegUv = uv;
`;
const PULL_IN = `
  int vid = int(vegI2.x) + min(gl_VertexID, int(vegI2.y) - 1);
  uvec4 w0 = vegWord(vid * 2), w1 = vegWord(vid * 2 + 1);
  transformed = vec3(vegS16(w0.x), vegS16(w0.x >> 16), vegS16(w0.y));
  vVegUv = unpackHalf2x16(w0.z);
  vec4 iTint = vegU8(w0.w), iWind = vegU8(w1.x), iMdl = vegI3;
  vec4 iPart = vec4(float((w0.y >> 16) & 255u), float(w1.y >> 24) / 255.0, float((w0.y >> 24) & 3u), float(w0.y >> 26));
  vec3 iN = vec3(vegS8(w1.y), vegS8(w1.y >> 8), vegS8(w1.y >> 16));
`;

/** Added to an instance's sway when a baked sun mask replaces its caster. */
export const MASKED = 1000;
const instBody = (mode: Mode) => `\n{${mode === 'pull' ? PULL_IN : NATIVE_IN}
  bool masked = iMdl.x > ${MASKED / 2}.0;
  if (masked) iMdl.x -= ${MASKED}.0;
  vec3 root = vegI0.xyz;
  float sc = vegI0.w;
  vec3 sc3 = vec3(sc * vegI1.z, sc, sc * vegI1.z);
  int code = int(iPart.w + 0.5);
  float dist = distance(root + vec3(0.0, iMdl.z * sc, 0.0), vegCam);
  float leaf = step(1.5, iPart.z);
  bool hero = code >= 32, tall = code < 8 || (hero && code < 36);
  float room = floor(vegI1.w / 16.0), upl = floor(vegI1.w * 0.5 + 0.001) - room * 8.0;
  bool vary = hero && vegI1.w - upl * 2.0 - room * 16.0 > 0.99;
  float seed = fract(vegI1.w);
  vVegPart = vec4(iPart.xy, iPart.z + (hero ? (tall ? 4.0 : 8.0) : 0.0), 0.0);
  vec4 st = vegStateOf(iMdl.w);
  biasV = st.z * leaf;
  #ifdef VEG_CASTER
  vVegFade = vegForced() ? vec2(0.0, 1.0) : vec2(vegCastOut(dist), 1.0);
  #else
  int lvl = code % 4;
  vVegFade = vegForced() ? vec2(0.0, 1.0) : vegFadeRange(st, hero && lvl == 3 ? 4 : lvl);
  vVegPart.w = (tall ? 1.0 : hero ? 0.6 : 0.5) * (vegCfg.z <= 0.0 || !tall || masked ? 1.0 : vegCastOut(dist));
  #ifdef VEG_RICH
  if (hero && !tall && vegCfg.z > 0.0) vVegPart.w *= mix(0.4, 1.0, smoothstep(0.2, 0.3, dist / vegCfg.z));
  #endif
  vec3 itint = !hero ? vegInstTint(seed) : vary ? vegHeroTint(seed) : vegFixedTint(seed);
  // Along a run the world-space growth below replaces most of the per-segment step.
  if (vary && vegI1.w > 1.99) itint = mix(vec3(1.0), itint, 0.3);
  vVegTint = vec4(iTint.rgb * 2.0 * mix(vec3(1.0), itint, leaf), iTint.a);
  #endif
  vec3 lp = transformed * sc3;
  bool run = vary && vegI1.w > 1.99;
  vec3 growth = vec3(0.0);
  if (run) {
    growth = vegRun(root.xz + vegRotY(lp, vegI1.xy).xz);
    lp.y += vegDrapeLift(growth, lp.y);
  }
  vec3 rel = vegRotY(lp, vegI1.xy);
  if (code < 8) rel = vegWarp(rel, vegShape(seed));
  else if (vary && tall) rel = vegWarp(rel, vegHeroShape(seed));
  else if (code < 16 || (hero && !tall)) rel += vegUneven(root, rel);
  vec3 wn = normalize(vegRotY(iN * vec3(1.0 / vegI1.z, 1.0, 1.0 / vegI1.z), vegI1.xy) + vec3(0.0, 1e-5, 0.0));
  #ifndef VEG_CASTER
  // Leaves: variation, foot occlusion. Bark: moss, lichen.
  if (leaf > 0.5) {
    vec3 gp = (root + rel) * (tall ? 1.0 : 2.6);
    float gv = vegVary(gp);
    float foot = tall || run ? 0.0 : 1.0 - smoothstep(0.0, 0.45, rel.y);
    vVegTint.rgb *= vegGrowthTint(gv) * (1.0 - 0.3 * foot);
    if (run) vVegTint.rgb *= vegRunTint(growth);
    vVegG = vec3(saturate(gv * 0.7 + fract(seed * 29.3) * 0.3), vegToneOf(st), room);
  } else {
    // Older, larger trees carry more growth on their bark.
    float old = smoothstep(3.0, 7.0, iMdl.z * sc);
    vVegG = vec3(0.5, tall ? vegMoss(rel.y, wn.y) * mix(0.3, 1.0, old) : 0.0, tall ? (0.4 + 0.6 * fract(seed * 19.7)) * mix(0.5, 1.0, old) : 0.0);
    // Negative marks indoor bark.
    if (room > 0.0) vVegG.yz = vec2(-room, 0.0);
  }
  #endif
  rel += vegWindOffset(root, rel, wn, iWind, iMdl.xy * sc, seed, clamp(2.0 - dist / 22.0, 0.0, 1.0) * (hero ? 0.6 : 1.0));
  #ifdef VEG_CASTER
  // Ground projection along the light, so openings line up through every layer of the crown.
  vec3 wp = root + rel;
  vec2 slope = vegLightDir.xz / max(vegLightDir.y, 0.25);
  // vegI2.z is the crown radius: the rim of the projected crown is thinner than its middle.
  float rim = smoothstep(0.25, 0.95, length(rel.xz - slope * (rel.y - iMdl.z * sc)) / max(vegI2.z, 0.5));
  float thin = hero ? smoothstep(0.6, 1.0, iTint.a) : smoothstep(0.45, 0.85, iTint.a);
  vDap = vec3(wp.xz - slope * (wp.y - 4.0), saturate(0.15 + rim * 0.65 + thin * 0.45));
  #endif
  transformed = vVegFade.x >= vVegFade.y ? vec3(0.0, -1e5, 0.0) : root + rel;
  #ifndef VEG_DEPTH
  vNormal = mat3(viewMatrix) * wn;
  //VEG_LEAN
  ${mode === 'pull' ? `// The chunk template has zero normals; left alone they turn the shadow lookup into NaN and the plant renders unshadowed.
  if (hero) transformedNormal = vNormal;` : ''}
  #endif
}
`;

/** Foliage and bark live in separate arrays; each pixel samples one of them. */
export const ATLAS_GLSL = /* glsl */ `
uniform highp sampler2DArray vegAlb, vegSrf, vegBarkAlb, vegBarkSrf;
#ifdef VEG_BIG
uniform highp sampler2DArray vegBigAlb, vegBigSrf;
#endif
vec4 vegTap(bool leaf, bool surf, vec3 c, vec2 dx, vec2 dy) {
  #ifdef VEG_BIG
  if (leaf && c.z > ${BIG_LAYER - 0.5}) { c.z -= ${BIG_LAYER}.0; return surf ? textureGrad(vegBigSrf, c, dx, dy) : textureGrad(vegBigAlb, c, dx, dy); }
  #endif
  if (leaf) return surf ? textureGrad(vegSrf, c, dx, dy) : textureGrad(vegAlb, c, dx, dy);
  return surf ? textureGrad(vegBarkSrf, c, dx, dy) : textureGrad(vegBarkAlb, c, dx, dy);
}
`;
export const GRADE_GLSL = /* glsl */ `
uniform vec3 vegGrade[${GRADE_LAYERS}];
vec3 vegGradeOf(float layer) { int i = int(layer + 0.5); return vegGrade[i >= ${BIG_LAYER} ? ${GRADE_LAYERS / 2} + min(i - ${BIG_LAYER}, ${GRADE_LAYERS / 2 - 1}) : min(i, ${GRADE_LAYERS / 2 - 1})]; }
vec3 vegGraded(vec3 c, float layer) { return c * mix(vec3(1.0), vegGradeOf(layer), vegGreen(c)); }
`;
const SAMPLE_INST = /* glsl */ `
${ATLAS_GLSL}
varying vec4 vVegPart;
varying vec2 vVegFade;
vec3 vegTc() {
  float kind = mod(vVegPart.z, 4.0);
  vec2 c = kind > 0.5 ? clamp(vVegUv, 0.001, 0.999) : vVegUv;
  return vec3(c, floor(vVegPart.x + 0.5));
}
`;
export const DITHER = `if (vVegFade.y - vVegFade.x < 0.999) { float vnz = vegNoise(gl_FragCoord.xy); if (vnz < vVegFade.x || vnz >= vVegFade.y) discard; }`;

export const PREP = /* glsl */ `
{
  // Baked visibility mostly lies in 0.3..0.8; spread it over the full range and shelter undersides a little.
  float upN = (vec4(normal, 0.0) * viewMatrix).y;
  vegUp = upN;
  float open = saturate((vegVis - 0.3) / 0.5 + upN * 0.08);
  vegVis = mix(vegVis, mix(open, open * open * (3.0 - 2.0 * open), 0.5), vegLeaf * (1.0 - vegHero));
  // Hero bakes carry true visibility, mostly 0.4..1 in crowns and 0.25..1 in understory.
  if (vegHero > 0.5) {
    float lo = mix(0.36, 0.2, vegLow);
    vegVis = mix(saturate((vegVis - 0.15) / 0.85), saturate((vegVis - lo) / (0.97 - lo) + upN * 0.06 * (1.0 - vegLow)), vegLeaf);
    vegThin = smoothstep(0.55, 1.0, vegVis);
  }
  vegDay = 1.0 - smoothstep(0.1, 0.7, vegNight);
  vegSunny = vegHero * vegDay * (1.0 - smoothstep(0.25, 0.8, vegOvercast)) * smoothstep(0.8, 2.5, vegLightI);
  vegGreenK = vegGreen(diffuseColor.rgb) * vegLeaf;
  diffuseColor.rgb = vegAlbedo(diffuseColor.rgb);
  vegSkyK = mix(mix(0.4, 1.0, vegVis), mix(mix(0.6, mix(0.55, 0.4, vegHero), vegDay), 1.0, vegVis), vegLeaf);
  if (vegHero > 0.5) {
    // Sky light favours the outer clumps so crowns keep their form; beds get more of it.
    float core = mix(mix(0.5, 0.3, vegSunny), 0.72, vegLow);
    core *= 1.0 - 0.35 * vegAbove * vegSunny * (1.0 - vegLow);
    vegSkyK = mix(vegSkyK, mix(mix(0.6, core, vegDay), mix(1.15, 1.22, vegDay), vegVis), vegLeaf);
  }
  else vegSkyK = mix(vegSkyK, mix(0.47, 1.05, vegVis), vegLeaf * vegDay);
  #ifdef SR_LIT
  // Skip the shared wetness hook; the cheaper response below is enough for foliage.
  srWetMask = 0.0; srPuddleMask = 0.0;
  #endif
  if (vegWet > 0.002) {
    float wet = saturate(vegWet) * smoothstep(0.15, 0.8, vegVis + 0.2);
    diffuseColor.rgb *= 1.0 - wet * mix(0.3, 0.12, vegLeaf);
    roughnessFactor = mix(roughnessFactor, max(0.3, roughnessFactor * 0.72), wet);
  }
  // Light through a leaf is brighter and warmer than its reflectance; only the thin outer sprays pass it.
  vec3 alb = diffuseColor.rgb;
  float lum = dot(alb, vec3(0.3, 0.59, 0.11));
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.9, 0.98, 1.12), vegLow * vegGreenK * vegDay);
  vegTrans = max(mix(vec3(lum), alb, 1.2), 0.0) * mix(vec3(2.1, 1.7, 0.62), vec3(2.15, 1.85, 0.75), vegHero);
  #ifdef VEG_RICH
  vegThin = max(vegThin, 0.35 * smoothstep(0.2, 0.7, vegVis));
  #endif
  vegTransW *= mix(smoothstep(0.45, 0.95, vegVis), mix(vegThin, 0.12 + 0.9 * smoothstep(0.4, 1.0, vegVis), vegLow) * vegLook.y * (1.0 - 0.5 * vegFar), vegHero) * vegMicro;
  vegWrap = min(1.0, 0.75 * vegLeaf * mix(0.35, 1.0, vegVis) * vegLookWrap);
  // Shade deep inside the crown that the coarse caster mesh doesn't resolve.
  vegMicro *= mix(mix(0.75, 1.0, vegVis), mix(mix(0.7, 0.5, vegHero), 1.0, vegVis), vegLeaf);
}
`;
const SPEC = /* glsl */ `
{
  float s = mix(1.0, mix(0.4, 0.75, saturate(vegWet)) * vegLook.w * max(1.0 - vegRoughV * 0.6, 0.2), vegLeaf);
  material.specularColor *= s;
  material.specularColorBlended *= s;
  material.specularF90 *= mix(1.0, 0.2, vegLeaf);
}
`;
const POST_LIGHT = /* glsl */ `
{
  const vec3 W = vec3(0.2126, 0.7152, 0.0722);
  float occ = vegSkyK * vegMicro;
  float day = vegLeaf * vegDay, gk = vegGreenK * vegDay;
  vec3 ind = reflectedLight.indirectDiffuse * occ * mix(1.05, mix(1.3, 1.6, vegDay) * vegLook.x, vegLeaf);
  // Sunlight scattered around the canopy reaches occluded leaves and the bark beneath.
  float sunUp = vegLightI * RECIPROCAL_PI * saturate(vegLightDir.y * 4.0 + 0.2);
  float bounce = sunUp * (1.0 - 0.6 * vegVis) * mix(0.08, mix(0.045, 0.08, vegDay), vegLeaf);
  // Bounce off the ground is warm and reaches undersides; light scattered inside the canopy is greener.
  float under = saturate(0.5 - vegUp);
  vec3 bounceK = mix(vec3(0.96, 1.04, 0.9), vec3(1.1, 1.0, 0.86), under);
  bounce *= mix(1.0, mix(0.8, 1.2, under), day);
  ind += material.diffuseContribution * vegLightCol * mix(vec3(1.06, 0.96, 0.82), bounceK, vegLeaf) * bounce;
  // Sky fill that also reaches undersides, which otherwise see only the ground.
  ind += material.diffuseContribution * vegSky * (day * 0.55 * vegLook.x * mix(mix(0.68, mix(mix(0.8, 0.66, vegSunny), 1.05, vegLow), vegHero), mix(1.05, mix(1.4, 1.35, vegLow), vegHero), vegVis) * vegMicro);
  // Glow from the city keeps unlit crowns faintly readable at night. Seen from high above, canopy away from lamps falls dark.
  float night = (1.0 - vegDay) * vegLeaf, over = night * vegAbove * (1.0 - vegLow);
  ind *= 1.0 - 0.25 * over;
  ind += material.diffuseContribution * vec3(0.9, 0.95, 1.0) * (night * mix(0.025, 0.018, over) * mix(0.4, 1.3, vegVis));
  // Shade in real crowns is close to neutral.
  ind = mix(ind, dot(ind, W) * mix(vec3(1.08, 1.0, 0.55), vec3(1.05, 1.0, 0.6), vegHero), gk * mix(0.36, 0.2, vegHero));
  // Daylight foliage sits deeper under the current sky; crowns seen from above are graded in vegFarK.
  float deep = day * (1.0 - vegAbove * (1.0 - vegLow));
  reflectedLight.directDiffuse *= mix(1.0, 0.5, deep);
  reflectedLight.indirectDiffuse = (ind + reflectedLight.indirectDiffuse * vegTransW * vec3(0.2, 0.2, 0.08)) * mix(1.0, 0.6, deep);
  reflectedLight.indirectSpecular *= occ * mix(0.8, mix(0.15, 0.32, vegVar), vegLeaf);
  #ifndef VEG_LEAN_PATH
  if (vegRoom > 0.0) reflectedLight.indirectDiffuse = max(reflectedLight.indirectDiffuse, material.diffuseContribution * vegIndoor(vegRoom, vegUp, vegVis));
  #endif
}
`;
const TONE_POST = /* glsl */ `
{
  vec3 sum = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
  vec3 k = vegTone(sum, vegGreenK * vegDay * (1.0 - 0.7 * vegAbove * (1.0 - vegLow)), saturate(reflectedLight.directDiffuse.g / max(sum.g, 1e-5)), vegTree) / max(sum, vec3(1e-5));
  reflectedLight.directDiffuse *= k; reflectedLight.indirectDiffuse *= k;
}
`;

export interface LitParts { pars: string; surface: string; normal: string; custom?: boolean; lite?: boolean; rich?: boolean; lean?: Pick<LeanParts, 'atlas' | 'near' | 'rich' | 'gi'> }

/**
 * Foliage response to the city's local lights: wide wrap and some light through the leaves, with
 * close hot spots rolled off. Falls back to the stock hook if its shape changes.
 */
export function foliageCityLight(src: string) {
  const cut = 'if (NoL < -0.2) continue;', acc = 'reflectedLight.directDiffuse += accD * material.diffuseContribution * RECIPROCAL_PI;';
  const lit = 'if (NoL <= 0.0) continue;\n        vec3 E = rad * NoL;';
  if (!src.includes(cut) || !src.includes(acc) || !src.includes(lit)) return '#include <lights_fragment_begin>';
  // Leaves have no visible highlight from city lights, so skip that term in both the loop and the per-vertex path.
  const spec = '#if defined(STANDARD) && !defined(SRC_CHEAP)\n        float VoH';
  return src.replace(spec, '#if 0\n        float VoH').replace(/vec3 L = gd \* inversesqrt[\s\S]*?accD \+= E \* \(0\.96 - fw \* f90\);/, 'accD += E;')
    .replace('reflectedLight.directSpecular += accS * material.multiScatteringCompensation;', '')
    .replace('SRC_LEAF > 0.5 ? 0.3 + 0.6', 'SRC_LEAF > 0.5 ? 0.1 + 0.6')
    .replace(cut, 'if (vegLeaf < 0.5 && NoL < -0.2) continue;')
    .replace(lit, 'if (vegLeaf > 0.5) NoL = (0.1 + 0.6 * saturate(NoL * 0.6 + 0.4)) * (K.w == 1.0 ? 1.6 / max(win, 0.2) : 1.0);\n        ' + lit)
    .replace(acc, 'if (vegLeaf > 0.5) { accD *= mix(0.55, 1.15, vegVis); float am = max(accD.r, max(accD.g, accD.b)), nr = vegLow * smoothstep(0.15, 0.6, am); accD = accD * mix(1.1, 2.3, nr) / (1.0 + am * mix(1.0, 0.6, nr)); }\n  ' + acc);
}

/** Install the common lit fragment path. `surface` fills diffuseColor and the veg* globals. */
/** Upper tiers let the shared bake reach leaves by day as well, at reduced strength. */
function richBake(src: string) {
  return src.replace('if (vegLeaf > 0.5 && SRB2.x <= 0.0) gOpen = 0.0;', '').replace('float vis = (1.0 - occ)', 'occ *= mix(1.0, 0.5, leaf * (1.0 - night));\n  float vis = (1.0 - occ)');
}

export function patchLitFragment(s: WebGLProgramParametersWithUniforms, p: LitParts) {
  const maps = p.lite ? chunks.lights_fragment_maps.replace('radiance += iblRadiance', '').replace(/vec3 iblRadiance = getIBLRadiance\([^;]*;/, 'vec3 iblRadiance = vec3(0.0);') : '#include <lights_fragment_maps>';
  // Foliage wets itself in PREP, so the shared surface hook is compiled out.
  s.fragmentShader = '#define SR_NO_SURFACE\n' + s.fragmentShader
    .replace('#include <lights_fragment_begin>', p.custom === false ? '#include <lights_fragment_begin>' : foliageCityLight(chunks.lights_fragment_begin))
    .replace('#include <lights_fragment_maps>', maps)
    .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${FRAG_STATE}${GREEN_GLSL}${ALBEDO_GLSL}${TONE_GLSL}${INDOOR_GLSL}${p.custom === false ? '' : `\n#ifdef RE_Direct\n${LIGHTING}${p.lite ? LIGHTING_LITE : ''}\n#endif\n`}`)
    .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${VEG_GLSL}${LOD_PARS}${COMMON}${p.pars}\n`)
    .replace('#include <map_fragment>', p.surface)
    .replace('#include <alphatest_fragment>', '')
    // Skip three's screen-space roughness widening on cards; their normals jump between neighbours.
    .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n${p.normal}\nnonPerturbedNormal = mix(nonPerturbedNormal, vec3(0.0, 1.0, 0.0), vegLeaf);`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${PREP}`)
    .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${SPEC}`)
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${POST_LIGHT}${p.custom === false ? '' : TONE_POST}`);
  if (p.rich) s.fragmentShader = '#define VEG_RICH\n' + s.fragmentShader.replace('#include <lights_fragment_end>', () => richBake(chunks.lights_fragment_end));
}

const TANGENT = /* glsl */ `
{
  vec3 wp = -vViewPosition;
  vec3 q0 = dFdx(wp), q1 = dFdy(wp);
  vec2 tx = dFdx(vVegUv), ty = dFdy(vVegUv);
  vec3 Nc = cross(q0, q1);
  vec3 N = dot(Nc, Nc) > 1e-20 ? normalize(Nc) : normal;
  vec3 p1 = cross(q1, N), p0 = cross(N, q0);
  vec3 T = p1 * tx.x + p0 * ty.x, B = p1 * tx.y + p0 * ty.y;
  float dd = max(dot(T, T), dot(B, B));
  vec2 nx = vegS.rg * 2.0 - 1.0;
  normal = normalize(normal + (T * nx.x + B * nx.y) * (inversesqrt(max(dd, 1e-30)) * mix(1.0, mix(0.4, 0.7, vegHero) * vegLook.z, vegLeaf)));
}
`;
/** Distant foliage: a cheap bump instead of a tangent frame. */
const BUMP = 'normal = normalize(normal + vec3(vegS.rg * 2.0 - 1.0, 0.0) * 0.3);';

function replaceVertex(src: string, pars: string, body: string, extra = '') {
  return pars + '\n' + src
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${body}`)
    .replace('#include <shadowmap_vertex>', `${extra}\n#include <shadowmap_vertex>`);
}

// Receive sun shadows slightly toward the light so leaves on the lit side keep their transmission.
// Shaded-side leaves on the open shell look further toward the sun, approximating light that
// filters through thin outer foliage. Occluders beyond that depth still shadow them.
const shadowBias = (amt: string, vis: string) => `#if defined(USE_SHADOWMAP) && defined(HAS_NORMAL)
{ float back = saturate(0.4 - dot(mat3(viewMatrix) * vegLightDir, normalize(vNormal)));
  worldPosition.xyz += vegLightDir * ((${amt}) * (1.0 + 4.0 * back * smoothstep(0.4, 0.85, ${vis}))); }
#endif`;

function makeDepth(id: string, uniforms: Record<string, IUniform>, leaf: boolean, pars: string, body: string, fpars: string, fbody: string, side: Side = DoubleSide) {
  const d = new MeshDepthMaterial({ alphaTest: leaf ? 0.5 : 0, side });
  d.name = id;
  extend(d, id, uniforms, (s) => {
    s.vertexShader = replaceVertex(s.vertexShader, '#define VEG_DEPTH\n' + pars, body);
    s.fragmentShader = s.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${fpars}\n`)
      .replace('#include <map_fragment>', fbody)
      .replace('#include <alphatest_fragment>', '');
  });
  return d;
}

// Hard cutoff only: alpha-to-coverage leaves fringes wherever later cards or the sky draw behind a partial pixel.
function makeLit(id: string, uniforms: Record<string, IUniform>, leaf: boolean, pars: string, body: string, lit: LitParts, bias: string, rough: number) {
  const m = new MeshStandardMaterial({ metalness: 0, side: leaf ? DoubleSide : FrontSide, alphaTest: leaf ? 0.5 : 0, roughness: rough });
  if (leaf) m.shadowSide = DoubleSide;
  m.name = id;
  applyHostHooks(m, 0);
  extend(m, id, uniforms, (s) => {
    s.vertexShader = replaceVertex(s.vertexShader, pars, body, bias);
    if (lit.lean && canLean(s)) patchLean(s, { ...lit.lean, grade: GRADE_GLSL, prep: PREP, post: POST_LIGHT });
    else {
      // Impostor quads are too coarse for per-vertex light.
      if (lit.custom !== false && !id.startsWith('veg-imp')) kernel?.lookTuning?.foliageLight?.(s, 'vegLeaf');
      patchLitFragment(s, lit);
    }
  });
  return m;
}
export const litMaterial = (id: string, uniforms: Record<string, IUniform>, pars: string, body: string, lit: LitParts, bias = '') =>
  makeLit(id, uniforms, true, pars, body, lit, bias, 0.6);

export interface FoliageMaterialOpts {
  /** Metres of whole-plant sway in a 5 m/s wind (PlantModel.sway). */
  sway?: number;
  /** Metres of branch oscillation (PlantModel.branchSway). */
  branchSway?: number;
}
export interface FoliageMaterials { material: MeshStandardMaterial; depth: MeshDepthMaterial }

const cache = new WeakMap<LoadedAtlas, Map<string, FoliageMaterials>>();

/**
 * Material pair for static meshes built with `toBufferGeometry` (vegTint, vegWindA attributes).
 * Handles bark atlases too. Compatible with `modelToGroup(model, lod, foliageMaterial)`.
 * Animate wind by advancing `vegEnv.time` and calling `syncVegUniforms`.
 */
export function foliageMaterial(atlas: LoadedAtlas, opts: FoliageMaterialOpts = {}): FoliageMaterials {
  ensureEnv();
  const sway = opts.sway ?? 0.25, bs = opts.branchSway ?? 0.08;
  const key = `${sway}|${bs}`;
  let per = cache.get(atlas);
  if (!per) cache.set(atlas, (per = new Map()));
  const hit = per.get(key);
  if (hit) return hit;
  const man = atlas.manifest, leaf = man.kind === 'foliage';
  const id = leaf ? 'veg-static-leaf' : 'veg-static-bark';
  const uniforms = { ...rtUniforms, vegAlb: { value: atlas.albedo }, vegSrf: { value: atlas.surface }, vegAmp: { value: [sway, bs] }, vegGrade: { value: gradeTable([leafGrade(man)]) } };
  const def = leaf ? '#define VEG_LEAF\n' : '';
  const fpars = 'uniform sampler2D vegAlb;\nuniform sampler2D vegSrf;\nvarying vec2 vVegUv;\n';
  const material = makeLit(id, uniforms, leaf, def + vertexPars('static', false), STATIC_BODY, {
    custom: leaf,
    pars: fpars + 'varying vec4 vVegTint;' + (leaf ? GRADE_GLSL : ''),
    surface: `
vec4 vegA = texture2D(vegAlb, vVegUv); vec4 vegS = texture2D(vegSrf, vVegUv);
diffuseColor.rgb *= vegA.rgb * vVegTint.rgb;
vegVis = vVegTint.a;
${leaf ? `if (vegA.a < 0.5) discard;
diffuseColor.a = 1.0;
vegLeaf = 1.0; vegGradeK = vegGrade[0]; vegTransW = vegS.a; vegMicro = mix(0.65, 1.0, vegS.b);` : 'diffuseColor.rgb *= mix(0.7, 1.0, vegS.b); diffuseColor.a = 1.0; vegLeaf = 0.0;'}`,
    normal: leaf ? `normal = normalize(vNormal); roughnessFactor = max(roughnessFactor, 0.5);${TANGENT}` : `roughnessFactor = clamp(vegS.a, 0.3, 1.0);${TANGENT}`,
  }, leaf ? shadowBias('clamp(vegAmp.x * 1.5, 0.03, 0.5)', 'vVegTint.a') : '', leaf ? man.roughness : 0.9);
  material.name = `${id}:${man.id}`;
  const depth = makeDepth(id + '-depth', uniforms, leaf, def + vertexPars('static', true), STATIC_BODY,
    fpars, leaf ? 'if (texture2D(vegAlb, vVegUv).a < 0.5) discard;' : '', leaf ? DoubleSide : FrontSide);
  const out = { material, depth };
  per.set(key, out);
  return out;
}

/** `modelToGroup` factory that uses the model's own sway values. */
export const materialFor = (m: FoliageMaterialOpts) => (a: LoadedAtlas) => foliageMaterial(a, { sway: m.sway, branchSway: m.branchSway });

const INST_SURFACE = (cull: boolean) => `
vec3 vtc = vegTc();
vec2 vdx = dFdx(vVegUv), vdy = dFdy(vVegUv);
vegHero = step(3.5, vVegPart.z);
vegLow = step(7.5, vVegPart.z);
vegLeaf = step(1.5, vVegPart.z - vegHero * 4.0 - vegLow * 4.0);
vegFar = mix(smoothstep(60.0, 300.0, length(vViewPosition)), smoothstep(35.0, 140.0, length(vViewPosition)), vegHero) * (1.0 - vegLow);
vegAbove = vegAboveOf((vec4(normalize(vViewPosition), 0.0) * viewMatrix).y, vegFar);
vegVar = vVegG.x; vegTree = vegUnpackTone(floor(vVegG.y + 0.5)); vegRoom = floor((vegLeaf > 0.5 ? vVegG.z : -vVegG.y) + 0.5);
vegMid = smoothstep(25.0, 90.0, length(vViewPosition)) * (1.0 - vegLow);
// Older foliage is softened slightly at distance; hero foliage keeps a mildly sharper mip.
float vsoft = mix(${cull ? '1.15' : '1.35'}, 0.8, vegHero);
vec4 vegA = vegTap(vegLeaf > 0.5, false, vtc, vdx * vsoft, vdy * vsoft);
${DITHER}
${cull ? 'if (vegLeaf < 0.5 && !gl_FrontFacing) discard;' : ''}
if (vegLeaf > 0.5 && vegA.a < 0.5) discard;
vec4 vegS = vegTap(vegLeaf > 0.5, true, vtc, vdx, vdy);
diffuseColor.rgb *= vegA.rgb * vVegTint.rgb;
${cull ? 'if (vegLeaf < 0.5) diffuseColor.rgb = vegBark(diffuseColor.rgb, cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz, vVegG.yz, length(vViewPosition));' : ''}
vegVis = vVegTint.a; vegMicro = mix(mix(0.65, 0.55, vegHero), 1.0, vegS.b);
#ifdef VEG_BIG
if (vegHero > 0.5 && vegLeaf > 0.5 && vtc.z > ${BIG_LAYER - 0.5}) { int li = int(vtc.z - ${BIG_LAYER - 0.5}); vegLook = vegLooks[li]; vegLookWrap = vegLooks[${GRADE_LAYERS / 2} + li].x;
  // Opt-in per-leaf roughness: darker, older leaves are smoother than thin young ones.
  vegRoughV = vegLooks[${GRADE_LAYERS / 2} + li].y * clamp((vegS.a - 0.6) * 2.5 + (dot(vegA.rgb, vec3(0.3, 0.6, 0.1)) / 0.07 - 1.0) * 1.2, -1.0, 1.0); }
#endif
vegGradeK = mix(vec3(1.0), vegGradeOf(vtc.z), vegLeaf);
vegTransW = vegS.a * vegLeaf;
vegSelf = vVegPart.w;`;
const INST_PARS = `varying vec2 vVegUv;\nvarying vec3 vVegG;\n${BARK_GLSL}varying vec4 vVegTint;\n${SAMPLE_INST}${GRADE_GLSL}\n#ifdef VEG_BIG\nuniform vec4 vegLooks[${GRADE_LAYERS}];\n#endif\n`;
const INST_NORMAL = 'roughnessFactor = vegLeaf > 0.5 ? max(vVegPart.y + vegRoughV * 0.2, mix(0.5, 0.4, vegHero)) : clamp(vegS.a, 0.3, 1.0);\nnormal = normalize(mix(normal, vNormal, vegLeaf));\n';

/** Openings punched through shadow casters, gathered near crown edges and in thin foliage. */
const DAPPLE = /* glsl */ `
uniform sampler2D vegDap;
float vegDapple(vec3 d) {
  float n = textureLod(vegDap, d.xy / ${DAPPLE_M}.0, 0.0).r;
  return step(mix(0.82, 0.36, d.z), n);
}
`;

export interface InstMaterials { material: MeshStandardMaterial; pulled: MeshStandardMaterial; depth: MeshDepthMaterial }

/** Shared materials for instanced near geometry, sampling texture arrays. */
type Pair = { albedo: Texture; surface: Texture };
export const atlasUniforms = (l: Pair & { bark: Pair; big?: Pair | null; grades?: [number, number, number][]; looks?: number[][] }): Record<string, IUniform> =>
  ({ vegGrade: { value: gradeTable(l.grades) }, vegAlb: { value: l.albedo }, vegSrf: { value: l.surface }, vegBarkAlb: { value: l.bark.albedo }, vegBarkSrf: { value: l.bark.surface },
    ...(l.big ? { vegBigAlb: { value: l.big.albedo }, vegBigSrf: { value: l.big.surface }, vegLooks: { value: lookTable(l.looks ?? []) } } : {}) });
function lookTable(looks: number[][]) {
  const t = new Float32Array(GRADE_LAYERS * 4).fill(1), h = GRADE_LAYERS / 2;
  looks.slice(0, h).forEach((k, i) => { t.set(k.slice(0, 4), i * 4); t[(h + i) * 4] = k[4]; t[(h + i) * 4 + 1] = k[5] ?? 0; });
  return t;
}

export function instancedMaterials(atlases: Record<string, IUniform>, store: Texture, lite = false, volume?: Record<string, IUniform>, rich = false): InstMaterials {
  const uniforms = { ...rtUniforms, ...atlases, ...volume, vegStore: { value: store }, vegWeather: { value: weatherTexture() } }, lean = !!volume;
  const big = atlases.vegBigAlb ? '#define VEG_BIG\n' : '', sfx = (big ? '-big' : '') + (rich ? '-rich' : '');
  // Hero crowns keep a short, steady offset so shadows stay attached to their branches.
  const bias = `#if defined(USE_SHADOWMAP) && defined(HAS_NORMAL)
{ float facing = dot(mat3(viewMatrix) * vegLightDir, normalize(vNormal));
  float reach = vVegPart.z > 3.5 ? 2.5 * saturate(0.2 - facing) * smoothstep(0.75, 1.0, vVegTint.a) : 4.0 * saturate(0.4 - facing) * smoothstep(0.4, 0.85, vVegTint.a);
  worldPosition.xyz += vegLightDir * (biasV * (1.0 + reach)); }
#endif`;
  const material = litMaterial('veg-inst' + sfx + (lean ? '-lean' : lite ? '-lite' : ''), uniforms, (rich ? '#define VEG_RICH\n' : '') + vertexPars('inst', false), instBody('inst'), { lite, rich, lean: lean ? { atlas: big + ATLAS_GLSL, near: true, rich, gi: rich ? richBake : undefined } : undefined, pars: big + INST_PARS, surface: INST_SURFACE(true), normal: INST_NORMAL + TANGENT }, bias);
  const pulled = litMaterial('veg-pull' + sfx + (lean ? '-lean' : ''), uniforms, (rich ? '#define VEG_RICH\n' : '#define VEG_LITE\n') + vertexPars('pull', false), instBody('pull'), { lite: true, rich, lean: lean ? { atlas: big + ATLAS_GLSL, near: false, rich, gi: rich ? richBake : undefined } : undefined, pars: big + INST_PARS, surface: INST_SURFACE(false), normal: INST_NORMAL + (rich ? TANGENT : BUMP) }, bias);
  const depth = makeDepth('veg-caster-depth' + sfx, { ...uniforms, vegDap: { value: dappleTexture() } }, true, '#define VEG_CASTER\n' + vertexPars('pull', true), instBody('pull'),
    big + `varying vec2 vVegUv; varying vec3 vDap;\n${FRAG_STATE}${SAMPLE_INST}${DAPPLE}`, `vec2 cdx = dFdx(vVegUv), cdy = dFdy(vVegUv);
${DITHER}
if (vVegPart.z > 1.5) {
  float a = vegTap(true, false, vegTc(), cdx, cdy).a;
  if (a < 0.5 || vegDapple(vDap) > 0.5) discard;
}`);
  depth.shadowSide = DoubleSide; depth.userData.srAdopted = true;
  return { material, pulled, depth };
}

/** A leaf-only material derived from the near instanced one, with its own vertex input and extra lighting terms. */
export interface DerivedParts {
  id: string; uniforms: Record<string, IUniform>;
  /** Vertex declarations. `vegI0` and `vegI1` become plain globals the input fills. */ pars: string;
  /** Fills transformed, vVegUv, iTint, iWind, iPart, iMdl, iN, vegI0, vegI1. */ input: string;
  /** After the world position and normal are known (`transformed`, `wn`). */ vertex: string;
  /** Fragment declarations, shared by both lighting paths. */ fpars: string;
  /** Sets `dSun` (gain on sunlight), `dThru` (sunlight added through the leaves), `dSelf` (share of the analytic self-shadow) and `dAmb` (gain on ambient) from `sf`, `bump` and `c`.
   * It may also set `dPast`, metres up the light to clear the crown, `dFilt`, sunlight that filters through the crown as a share of full sun,
   * and `dFill`, a gain on ambient. Both apply by `dOpen`, whether the crown as a whole stands in open sun, which `grade` can read. */ detail: string;
  /** `vec3 dGrade(vec3 sum)`, applied after the tone grade. */ grade: string;
  bias: string;
  /** Scale on the texture gradients, below 1 for crisper mips. */ sharp?: number;
  /** Drawn by day only, so night lights are left out and shadow lookups take fewer taps. */ daylight?: boolean;
  /** Name of a vec4 uniform whose xyz replaces `vegLightDir`, for a material that follows the light actually cast. */ light?: string;
}
// Only the material's own foliage atlas is sampled, which leaves texture units free.
const OWN_ATLAS = `#define VEG_BIG
uniform highp sampler2DArray vegBigAlb, vegBigSrf;
vec4 vegTap(bool leaf, bool surf, vec3 c, vec2 dx, vec2 dy) { c.z = 0.0; return surf ? textureGrad(vegBigSrf, c, dx, dy) : textureGrad(vegBigAlb, c, dx, dy); }
vec3 dBump(vec2 nx, vec2 dx, vec2 dy) {
  vec3 wp = -vViewPosition, q0 = dFdx(wp), q1 = dFdy(wp), Nc = cross(q0, q1);
  vec3 N = Nc * inversesqrt(max(dot(Nc, Nc), 1e-30));
  vec3 p1 = cross(q1, N), p0 = cross(N, q0);
  vec3 T = p1 * dx.x + p0 * dy.x, B = p1 * dx.y + p0 * dy.y;
  return (T * nx.x + B * nx.y) * inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-30));
}
`;
const D_GLOBALS = 'float dSun = 1.0, dAmb = 1.0, dSelf = 0.0, dOpen = 0.0, dPast = 0.0, dFill = 1.0, dSh = 1.0; vec3 dThru = vec3(0.0), dFull = vec3(0.0), dFilt = vec3(0.0);\n';
/** Share of open sun over several metres around a point above the crown. A neighbouring crown counts for little, a building in full. */
const D_OPEN = /* glsl */ `
float dOpenAt(vec3 wp) {
  SunLightShadow L = sunLightShadows[0];
  if (L.shadowIntensity <= 0.0) return 1.0;
  for (int i = 0; i < 4; i++) {
    mat4 M = sunShadowMatrix[i];
    vec3 p = (M * vec4(wp, 1.0)).xyz;
    vec2 q = abs(p.xy - (vec2(float(i & 1), float(i >> 1)) * 0.5 + 0.25));
    if (max(q.x, q.y) < 0.235 && p.z > 0.0 && p.z < 1.0) {
      float r = 4.0 * length(vec3(M[0][0], M[1][0], M[2][0]));
      vec2 a = vec2(r, 0.3 * r), b = vec2(-0.3 * r, r);
      float s = texture(sunShadowMap[0], p) + texture(sunShadowMap[0], vec3(p.xy + a, p.z)) + texture(sunShadowMap[0], vec3(p.xy - a, p.z))
        + texture(sunShadowMap[0], vec3(p.xy + b, p.z)) + texture(sunShadowMap[0], vec3(p.xy - b, p.z));
      return mix(1.0, smoothstep(0.15, 0.6, s / 5.0), L.shadowIntensity);
    }
  }
  return 1.0;
}
`;
const D_PAST = `if (receiveShadow) { dOpen = dOpenAt(vSunShadowWorldPosition.xyz + vegLightDir * dPast);
#ifdef SR_SUN_MASK
dOpen *= srSunMask(vSunShadowWorldPosition.xyz);
#endif
} else dOpen = 1.0;
dOpen *= 1.0 - smoothstep(0.25, 0.8, vegOvercast);`;
const D_IF_LEAN = '#if defined(USE_SHADOWMAP) && NUM_SUN_LIGHT_SHADOWS > 0\n';
const D_IF_FULL = '#if defined(USE_SHADOWMAP) && NUM_SUN_LIGHT_SHADOWS > 0 && defined(SHADOWMAP_TYPE_PCF) && defined(SR_OPEN_SUN)\n';
/** Cheaper stand-ins for the shared shadow lookups on the full path: two taps for the sun and four for the shade fill. */
const D_CHEAP = /* glsl */ `
float dShadow() {
  SunLightShadow L = sunLightShadows[0];
  if (L.shadowIntensity <= 0.0) return 1.0;
  vec3 wp = vSunShadowWorldPosition.xyz, wn = normalize(vSunShadowWorldNormal + vec3(0.0, 1e-6, 0.0));
  float s = 1.0;
  for (int i = 0; i < 4; i++) {
    vec4 C = sunShadowCascade[i];
    vec3 p = (sunShadowMatrix[i] * vec4(wp + wn * (C.w * L.shadowNormalBias), 1.0)).xyz;
    #ifdef USE_REVERSED_DEPTH_BUFFER
    p.z += C.w * L.shadowBias;
    #else
    p.z -= C.w * L.shadowBias;
    #endif
    vec2 q = abs(p.xy - (vec2(float(i & 1), float(i >> 1)) * 0.5 + 0.25)) / 0.25;
    float edge = max(q.x, q.y);
    if (edge < (i == 3 ? 0.96 : 0.9) && p.z > 0.0 && p.z < 1.0) {
      vec2 o = L.shadowRadius * vec2(0.6, 0.3) / L.shadowMapSize;
      s = 0.5 * (texture(sunShadowMap[0], vec3(p.xy + o, p.z)) + texture(sunShadowMap[0], vec3(p.xy - o, p.z)));
      if (i == 3) s = mix(s, 1.0, smoothstep(0.75, 0.96, edge));
      break;
    }
  }
  #ifdef SR_SUN_MASK
  s *= srSunMask(wp);
  #endif
  return mix(1.0, s, L.shadowIntensity);
}
float dFillOpen(vec3 wp, float clearance) {
  float strength = sunLightShadows[0].shadowIntensity;
  if (strength <= 0.0) return 1.0;
  float open = 1.0;
  for (int i = 0; i < 4; i++) {
    mat4 M = sunShadowMatrix[i];
    vec3 p = (M * vec4(wp, 1.0)).xyz;
    vec2 q = abs(p.xy - (vec2(float(i & 1), float(i >> 1)) * 0.5 + 0.25)) / 0.25;
    if (max(q.x, q.y) < 0.9 && p.z > 0.0 && p.z < 1.0) {
      float r = 1.2 * length(vec3(M[0][0], M[1][0], M[2][0]));
      #ifdef USE_REVERSED_DEPTH_BUFFER
      p.z += (clearance + 0.05) / 3000.0;
      #else
      p.z -= (clearance + 0.05) / 3000.0;
      #endif
      vec2 a = vec2(0.8, 0.35) * r, b = vec2(-0.25, 0.6) * r;
      open = 0.25 * (texture(sunShadowMap[0], vec3(p.xy + a, p.z)) + texture(sunShadowMap[0], vec3(p.xy - a * 0.8, p.z)) + texture(sunShadowMap[0], vec3(p.xy + b, p.z)) + texture(sunShadowMap[0], vec3(p.xy - b * 1.3, p.z)));
      break;
    }
  }
  #ifdef SR_SUN_MASK
  if (srMask[0].x > 0.5) open *= srSunMask(wp);
  #endif
  return mix(1.0, open, strength);
}
#define srOpenSun dFillOpen
`;
const dCall = (call: string) => `\n${D_IF_FULL}#define dShadowCall dShadow()\n#else\n#define dShadowCall ${call}\n#endif\n`;
const D_DIRECT = /* glsl */ `
${D_GLOBALS}#ifdef RE_Direct
void dDirect(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  IncidentLight l = directLight; l.color *= dSun;
  reflectedLight.directDiffuse += dFull * material.diffuseContribution * dFilt * (dOpen * (1.0 - 0.7 * dSh) * RECIPROCAL_PI);
  dFull = vec3(0.0);
  vegDirect(l, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  reflectedLight.directDiffuse += directLight.color * material.diffuseContribution * dThru * RECIPROCAL_PI;
}
#undef RE_Direct
#define RE_Direct dDirect
#endif
`;
export function derivedMaterial(d: DerivedParts, rich = false): MeshStandardMaterial {
  const env = d.light ? `${VEG_GLSL}uniform vec4 ${d.light};\n#undef vegLightDir\n#define vegLightDir ${d.light}.xyz\n` : VEG_GLSL;
  const pars = (rich ? '#define VEG_RICH\n' : '') + vertexPars('inst', false).replace(VEG_GLSL, () => env)
    .replace('attribute vec4 vegI0;', 'vec4 vegI0;').replace('attribute vec4 vegI1;', 'vec4 vegI1;')
    .replace(VERT_ATTRS, '').replace(NATIVE_ATTRS, () => d.pars);
  const body = instBody('inst').replace(NATIVE_IN, () => d.input).replace('//VEG_LEAN', () => `${d.vertex}\n//VEG_LEAN`);
  const fp = OWN_ATLAS + d.fpars + d.grade;
  const detail = `{ vec4 sf = vegTap(true, true, tc, dx, dy); vec3 bump = dBump(sf.rg * 2.0 - 1.0, dx, dy);\n${d.detail}\n}`;
  const k = (d.sharp ?? 0.8).toFixed(2);
  // One surface tap and one tangent frame serve both the stock response and the detail.
  const surface = INST_SURFACE(false).replace('vec4 vegA = vegTap(vegLeaf > 0.5, false, vtc, vdx * vsoft, vdy * vsoft);', `vec3 tc = vtc; vec2 dx = vdx * ${k}, dy = vdy * ${k};\nvec4 vegA = vegTap(true, false, vtc, dx, dy);`)
    .replace('vec4 vegS = vegTap(vegLeaf > 0.5, true, vtc, vdx, vdy);', 'vec4 vegS = vegTap(true, true, tc, dx, dy);\nvec3 dB = dBump(vegS.rg * 2.0 - 1.0, dx, dy);')
    .replace('diffuseColor.rgb *= vegA.rgb * vVegTint.rgb;', () => `vec3 c = vegA.rgb;\n{ vec4 sf = vegS; vec3 bump = dB;\n${d.detail}\n}\ndiffuseColor.rgb *= c * vVegTint.rgb;`)
    .replace('vegSelf = vVegPart.w;', 'vegSelf = vVegPart.w * dSelf;');
  const m = new MeshStandardMaterial({ metalness: 0, side: DoubleSide, alphaTest: 0.5, roughness: 0.6 });
  m.shadowSide = DoubleSide; m.name = d.id;
  applyHostHooks(m, 0);
  const uniforms = { ...rtUniforms, ...d.uniforms };
  extend(m, d.id, uniforms, (s) => {
    s.vertexShader = replaceVertex(s.vertexShader, pars, body, d.bias);
    if (canLean(s)) {
      patchLean(s, {
        atlas: env + D_GLOBALS + fp, near: true, rich, gi: rich ? richBake : undefined, grade: GRADE_GLSL, prep: PREP, post: POST_LIGHT,
        extra: {
          pre: '',
          detail: `${detail}\nc *= mix(0.5, 1.04, sf.b) / 0.88 * dAmb; S = (S * dSun + vegLightCol * vegLightI * RECIPROCAL_PI * dThru * 0.5) / dAmb;`,
          shade: `${D_IF_LEAN}${D_PAST}
  #endif
  { float e = mix(1.0, dFill, dOpen); c *= e; S = (S * sh + vegLightCol * vegLightI * RECIPROCAL_PI * dFilt * (dOpen * (1.0 - 0.7 * sh) * 0.5) / dAmb) / e; sh = 1.0; }`,
          grade: 'reflectedLight.indirectDiffuse = dGrade(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse); reflectedLight.directDiffuse = vec3(0.0);',
        },
      });
      s.fragmentShader = s.fragmentShader.replace('void main() {', () => `${D_IF_LEAN}${D_OPEN}#endif\nvoid main() {`);
    } else {
      const cheap = !!d.daylight && (chunks.shadowmap_pars_fragment ?? '').includes('sunShadowCascade');
      if (!cheap) kernel?.lookTuning?.foliageLight?.(s, 'vegLeaf');
      patchLitFragment(s, { rich, pars: `${d.light ? env.slice(VEG_GLSL.length) : ''}varying vec2 vVegUv;\nvarying vec3 vVegG;\nvarying vec4 vVegTint;\n${fp}${SAMPLE_INST.replace(ATLAS_GLSL, '')}${GRADE_GLSL}\nuniform vec4 vegLooks[${GRADE_LAYERS}];\n`, surface, normal: INST_NORMAL + '\nnormal = normalize(normal + dB * 0.7 * vegLook.z);' });
      if (cheap) s.fragmentShader = '#define SR_NO_DIRECT\n#define SR_NO_PROBES\n' + s.fragmentShader;
      s.fragmentShader = s.fragmentShader
        .replace(POST_LIGHT + TONE_POST, () => `${POST_LIGHT}
reflectedLight.indirectDiffuse *= dAmb * mix(1.0, dFill, dOpen); reflectedLight.indirectSpecular *= dAmb * 0.5; reflectedLight.directSpecular *= 0.5;
${TONE_POST}
{ vec3 dSum = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse; vec3 dK = dGrade(dSum) / max(dSum, vec3(1e-6)); reflectedLight.directDiffuse *= dK; reflectedLight.indirectDiffuse *= dK; }
`)
        .replace(LIGHTING, () => LIGHTING + D_DIRECT)
        .replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getSunShadow\([^;]*\)) : 1\.0;/, (_, call) => `${cheap ? dCall(call) : ''}dFull = directLight.color; dSh = ( directLight.visible && receiveShadow ) ? ${cheap ? 'dShadowCall' : call} : 1.0; directLight.color *= dSh;
${D_IF_FULL}${D_PAST}
#endif`)
        .replace('void main() {', () => `${D_IF_FULL}${D_OPEN}${cheap ? D_CHEAP : ''}#endif\nvoid main() {`)
        .replace('void main()', () => (s.fragmentShader.includes(LIGHTING) ? '' : D_GLOBALS) + 'void main()');
    }
  });
  return m;
}
