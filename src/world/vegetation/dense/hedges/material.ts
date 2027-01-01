import * as THREE from 'three';
import { AssetPack, assetIO } from '../../../../core/assets-io';
import { CITY_DIRECT } from '../../../../render/lighting/city/glsl';
import { SR_GLSL, extendMaterial, lookTuning } from '../../../../render/lighting/shared';
import { offload } from '../work';
import { completeCells, type KitManifest } from './geo';
import type { ClumpKit } from '../clumps/clumps';

/**
 * Tone of the kit. `gain` scales albedo and `contrast` spreads it around the mean.
 * `ao` and `deep` are the sky and sun light left in the deepest interior; `sun` and `sky` scale each.
 * `top` is where sunlit highlights start to roll off.
 */
export interface KitLook { gain: number; sat: number; contrast: number; ao: number; deep: number; sun: number; sky: number; thru: number; tint: [number, number, number]; top?: number }
export const DAY: KitLook = { gain: 1.4, sat: 1.38, contrast: 1.5, ao: 0.3, deep: 0.15, sun: 1.2, sky: 1.7, thru: 0.6, tint: [1.15, 1, 0.85], top: 0.22 };
export const NIGHT: KitLook = { gain: 1.0, sat: 0.9, contrast: 1.1, ao: 0.5, deep: 0.35, sun: 1, sky: 1.0, thru: 0.3, tint: [1, 1, 1] };

/**
 * Night light. `gain` lifts weak lamp light and `top` is the most that reaches the leaves. `fill` is the faint
 * glow of the city. `near` is spill from nearby path lamps, `spill` the share of the shared garden light and
 * `neutral` how much lamp colour is lost. `street`, `circuit` and `garden` scale the result per kind of night,
 * `gardenTop` and `gardenFill` give gardens their own ceiling and fill, and `dusk` adds sky fill under a low sun.
 */
export interface KitLamps { gain: number; top: number; fill: number; near: number; spill: number; neutral: number; street: number; circuit: number; garden: number; gardenTop: number; gardenFill: number; dusk: number }
export const LAMPS: KitLamps = { gain: 1.5, top: 0.2, fill: 0.02, near: 1.8, spill: 0.6, neutral: 0.45, street: 0.65, circuit: 1.4, garden: 1.05, gardenTop: 1.1, gardenFill: 0.09, dusk: 0.2 };

export interface KitAssets { man: KitManifest; tex: THREE.DataArrayTexture; bytes: number; clumps?: ClumpKit }

export async function loadKit(dir: string, half = false, file = 'kit.pack.bin'): Promise<KitAssets> {
  const base = dir.endsWith('/') ? dir : dir + '/';
  // The whole kit ships as one archive.
  const pack = await AssetPack.fromBuffer(await assetIO.read(base + file), base);
  const man = JSON.parse(await pack.text('kit.json')) as KitManifest;
  man.cells = completeCells(man.cells);
  const w = man.size[0] >> (half ? 1 : 0), h = man.size[1] >> (half ? 1 : 0);
  const [color, mask] = await Promise.all([pack.read('color.webp'), pack.read('mask.webp')]);
  const px = await offload({ type: 'layers', color, mask, w, h: h * man.layers });
  const tex = new THREE.DataArrayTexture(px, w, h, man.layers);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 4; tex.needsUpdate = true;
  const clumps = 'clumps' in man ? { man: man as ClumpKit['man'], bin: await pack.read('clumps.bin'), grow: 1, gain: 1, tall: 1, every: 9 } : undefined;
  return { man, tex, bytes: Math.round(w * h * man.layers * 4 * 1.33), clumps };
}

export function kitUniforms(a: KitAssets) {
  const v4 = () => ({ value: new THREE.Vector4() }), v3 = () => ({ value: new THREE.Vector3() });
  const u = { vkMap: { value: a.tex as THREE.Texture }, vkDay: v4(), vkNight: v4(), vkDay2: v4(), vkNight2: v4(), vkDayT: v3(), vkNightT: v3(), vkLamp: v4(), vkLamp2: v4(), vkLamp3: v4(), vkTop: v4(), vkClump: v4(), vkClump2: v4(), vkSize: { value: new THREE.Vector2(a.man.size[0], a.man.size[1]) } };
  setKitLook(u, DAY, NIGHT, LAMPS);
  return u;
}
export type KitUniforms = ReturnType<typeof kitUniforms>;
export function setKitLook(u: KitUniforms, day: KitLook, night: KitLook, l: KitLamps = LAMPS) {
  u.vkLamp.value.set(l.gain, l.top, l.fill, l.near); u.vkLamp2.value.set(l.spill, l.neutral, l.street, l.circuit); u.vkLamp3.value.set(l.garden, l.gardenFill, l.dusk, l.gardenTop);
  u.vkDay.value.set(day.gain, day.sat, day.contrast, day.ao); u.vkDay2.value.set(day.deep, day.sun, day.sky, day.thru); u.vkDayT.value.set(...day.tint); u.vkTop.value.set(day.top ?? 100, 0, 0, 0);
  u.vkNight.value.set(night.gain, night.sat, night.contrast, night.ao); u.vkNight2.value.set(night.deep, night.sun, night.sky, night.thru); u.vkNightT.value.set(...night.tint);
}

const PARS = `${SR_GLSL}
uniform highp sampler2DArray vkMap; uniform vec4 vkDay; uniform vec4 vkNight; uniform vec4 vkDay2; uniform vec4 vkNight2; uniform vec3 vkDayT; uniform vec3 vkNightT; uniform vec2 vkSize; uniform vec4 vkLamp; uniform vec4 vkLamp2; uniform vec4 vkLamp3; uniform vec4 vkTop; uniform vec4 vkClump; uniform vec4 vkClump2;
varying vec3 vVk; varying vec4 vVkT; varying vec4 vVkU;
`;
const BRDF = `
float vkOcc = 1.0; float vkSun = 1.0; vec3 vkThru = vec3(0.0); vec3 vkLit = vec3(0.0); float vkKeep = 1.0;
void vkDirect(const in IncidentLight L, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 CN, const in PhysicalMaterial M, inout ReflectedLight R) {
  float nl = dot(N, L.direction);
  vec3 c = L.color * vkSun * RECIPROCAL_PI;
  R.directDiffuse += c * saturate((nl + 0.15) / 1.15) * vkOcc * M.diffuseContribution;
  R.directDiffuse += vkThru * c * (saturate(0.3 - nl) * 0.6 + pow(saturate(dot(-V, L.direction)), 3.0) * 0.8);
}
#undef RE_Direct
#define RE_Direct vkDirect
`;
// The garden light kit recognises dense beds by these names and reads occlusion from them.
const VERT = 'attribute vec3 aVk; attribute vec4 aVkT; attribute vec4 aVkU; varying vec3 vVk; varying vec4 vVkT; varying vec4 vVkU;\n// attribute vec4 hC: vHUv = vec4(uv\n#define hC aVkT\n';
const BEDS = 'vec3 hLamp = vec3(0.0), vHF = vec3(1.0); hLamp += vHF.rgb * (1.0); vkKeep = hLamp.r;\nfloat hOcc = mix(0.3, 1.0, vkVis); vec3 hDiff = material.diffuseContribution;\nvec3 hAlbC = hDiff;\n';

/** Gather the light of city lamps and the shared night field into `vkLit`, wrapped around the foliage. */
function lampLoop() {
  const cut = (src: string, cuts: [string, string][]) => cuts.reduce((s, [a, b]) => s.replace(a, () => b), src);
  const loop = cut(CITY_DIRECT, [
    ['if (NoL < -0.2) continue;', ''],
    // Leaves show no sharp highlight from each lamp.
    ['#if defined(STANDARD) && !defined(SRC_CHEAP)\n        float VoH', '#if 0\n        float VoH'],
    // Broad sources such as shopfronts spill further into nearby planting.
    ['if (NoL <= 0.0) continue;\n        vec3 E = rad * NoL;', 'NoL = (0.15 + 0.85 * saturate(NoL * 0.7 + 0.3)) * (K.w == 1.0 ? 1.6 / max(win, 0.2) : 1.0);\n        vec3 E = rad * NoL;'],
    ['reflectedLight.directDiffuse += accD * material.diffuseContribution * RECIPROCAL_PI;', 'vkLit += accD;'],
  ]);
  // The garden light kit rewrites the marked line to scale the engine's lamp light.
  const field = 'fK = 0.15 + 0.95 * saturate(dot(fN, fD) * 0.7 + 0.3);\n    vec3 vkF = fRad;\n    fRad = srFieldFoliage(fRad, srWorld);\n    if (SRF2.z > 0.5) fRad = vkF * (vkLamp2.x * smoothstep(0.4, 2.5, dot(vkF, vec3(0.3333)) / max(SRF0.w, 1e-3)));';
  const src = cut(THREE.ShaderChunk.lights_fragment_begin.replace(CITY_DIRECT, () => loop), [
    ['SRC_LEAF > 0.5 ? 0.3 + 0.6 * saturate(c * 0.6 + 0.4)', 'SRC_LEAF > 0.5 ? 0.15 + 0.85 * saturate(c * 0.7 + 0.3)'],
    ['fK = SRC_LEAF > 0.5 ? 0.08 + 0.8 * saturate(dot(fN, fD) * 0.8 + 0.2) : fK * 0.8;\n    fRad = srFieldFoliage(fRad, srWorld);', ''],
    ['if (max(fRad.r, max(fRad.g, fRad.b)) > 0.002) {', 'if (fE.a > 0.0) {'],
    ['float fK = srFieldRecv(fN, fL);', `float fK;\n    ${field}`],
    ['reflectedLight.directDiffuse += fIrr * (0.96 - fw * material.specularF90) * material.diffuseContribution * RECIPROCAL_PI;', 'vkLit += fIrr;'],
  ]);
  return src.replace(/vec3 L = gd \* inversesqrt[\s\S]*?accD \+= E \* \(0\.96 - fw \* f90\);/, 'accD += E;');
}

const NIGHT_LIGHT = `
{
  float top = vkLamp.y, fill = vkLamp.z, level = vkLamp2.z;
  vec3 grade = vec3(0.95, 1.05, 1.0);
#ifdef SR_FIELD
  // Floodlit foliage on the circuit reads greener than the blue night sky leaves it.
  if (SRF2.x > 0.5) { top *= 3.5; level = vkLamp2.w; grade = vec3(0.95, 1.1, 0.75); }
  else if (SRF2.z > 0.5) { top = vkLamp3.w; fill = vkLamp3.y; level = vkLamp3.x; grade = vec3(1.12, 1.0, 1.08); }
#endif
  // Roll off sunlit highlights before they wash out.
  float vkHi = dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, VK_W);
  float vkOver = max(vkHi - vkTop.x, 0.0) / vkTop.x;
  reflectedLight.directDiffuse *= mix((vkTop.x * (1.0 + vkOver / (1.0 + vkOver * 1.2))) / max(vkHi, vkTop.x), 1.0, vkDusk);
  vec3 lamp = vkLit;
  // Spill from the nearest path lamps picks out the side of each clump that faces them.
  if (vVkU.w > 0.0 && vkDusk > 0.0) {
    vec3 wn = transpose(mat3(viewMatrix)) * normal;
    float face = 0.12 + 1.1 * saturate(dot(wn, normalize(vVkU.xyz + 1e-4)) * 0.8 + 0.25);
    lamp += vec3(1.0, 0.86, 0.7) * (vVkU.w * 2.0 * vkLamp.w * face * vkDusk);
  }
  lamp *= vkLamp.x * vkKeep;
  float lm = dot(lamp, VK_W);
  lamp *= top / (top + lm) * vkOcc;
  lamp = mix(lamp, vec3(dot(lamp, VK_W)), vkLamp2.y);
  reflectedLight.directDiffuse += lamp * material.diffuseContribution * RECIPROCAL_PI;
  reflectedLight.indirectDiffuse *= 1.0 + vkLamp3.z * (1.0 - vkDusk) * (1.0 - smoothstep(0.2, 0.6, srSunDir.y));
  reflectedLight.indirectDiffuse += material.diffuseContribution * vec3(1.0, 0.98, 0.9) * (fill * vkDusk * mix(0.5, 1.2, vkVis));
  vec3 k = mix(vec3(1.0), grade * level, vkDusk);
  reflectedLight.directDiffuse *= k; reflectedLight.indirectDiffuse *= k; reflectedLight.indirectSpecular *= k;
}`;

// Accent spots hidden in the beds wash selected clumps from below, and a little light off the path keeps the rest readable.
const ACCENT = `
if (vkDusk > 0.0) {
  vec3 wn = transpose(mat3(viewMatrix)) * normal;
  float face = 0.2 + 1.1 * saturate(dot(wn, normalize(vVkU.xyz + 1e-4)) * 0.8 + 0.3);
  float e = vVkU.w * 2.0 * vkClump.x * face * mix(0.25, 1.25, vkVis) * (0.7 + 0.5 * vkCav);
  e /= 1.0 + e * vkClump.z;
  reflectedLight.directDiffuse += material.diffuseContribution * vec3(1.2, 1.05, 0.62) * (e * vkDusk);
  float sky = saturate(wn.y * 0.5 + 0.6);
  reflectedLight.indirectDiffuse += material.diffuseContribution * vec3(0.95, 1.0, 0.95) * (vkClump.y * sky * mix(0.15, 1.3, vkVis) * vkDusk);
}`;

/**
 * Cells moved into a tighter array, drawn from `map`. `coarse` holds every original layer from level `from` down,
 * so the wide reading of surrounding brightness stays as it was.
 */
export interface KitMoved { map: THREE.Texture; coarse: THREE.Texture; from: number; /** One step of a shift, in texture coordinates. */ step: [number, number]; /** The second array, for the one shadow pass that draws both. */ other?: THREE.Texture }
// `aVkM` shifts the original coordinates onto the moved cell; z is its layer there, negated in the second array; w is `Row.mute`.
const MOVED_V = (m: KitMoved) => `attribute vec4 aVkM; varying vec3 vVkM;\n#define VK_MOVE vVkM = vec3(aVkM.xy * vec2(${m.step[0].toFixed(8)}, ${m.step[1].toFixed(8)}), aVkM.z < -0.5 ? 127.0 - aVkM.z : aVkM.z);\n`;
const MOVED_F = (from: number) => `uniform highp sampler2DArray vkCoarse; varying vec3 vVkM;
#define vkTap(o) texture(vkMap, vec3((o).xy + vVkM.xy, mod(floor(vVkM.z + 0.5), 128.0)))
#define VK_FROM ${from.toFixed(1)}
`;

const MOVED_D = `uniform highp sampler2DArray vkOther; varying vec3 vVkM;
vec4 vkTap(vec3 o) {
  vec3 c = vec3(o.xy + vVkM.xy, floor(vVkM.z + 0.5));
  vec2 dx = dFdx(o.xy), dy = dFdy(o.xy);
  return c.z > 127.5 ? textureGrad(vkOther, vec3(c.xy, c.z - 128.0), dx, dy) : textureGrad(vkMap, c, dx, dy);
}
`;

/** `modelled` suits pre-composed clumps: their own normals, the full range of their baked occlusion and accent spots. */
export function kitMaterials(kit: KitUniforms, modelled = false, moved?: KitMoved) {
  const u = moved ? { ...kit, vkMap: { value: moved.map }, vkCoarse: { value: moved.coarse } } : kit;
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9, metalness: 0 });
  m.name = 'dense-hedges';
  extendMaterial(m, { id: moved ? 'dense-alt-hedges-moved' : modelled ? 'dense-clump-beds' : 'dense-alt-hedges', uniforms: u, apply(s) {
    s.vertexShader = SR_GLSL + (moved ? MOVED_V(moved) + VERT.replace('attribute vec4 aVkU;', '') : modelled ? VERT.replace('#define hC aVkT', 'uniform vec4 vkClump;\n#define hC vec4(0.0, 0.0, 0.0, mix(vkClump.w, 1.0, aVkT.a))') : VERT) + s.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvVk = aVk; vVkT = aVkT; ' + (moved ? 'vVkU = vec4(aVkM.w / 127.0, 0.0, 0.0, 0.0); VK_MOVE' : 'vVkU = aVkU;'))
      // Look up the shadow a little toward the sun, so crossed layers do not stripe each other.
      .replace('#include <shadowmap_vertex>', '#if defined(USE_SHADOWMAP)\nworldPosition.xyz += srLightDir * (0.4 + 0.8 * aVkT.a);\n#endif\n#include <shadowmap_vertex>');
    s.fragmentShader = s.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${PARS}${moved ? MOVED_F(moved.from) : ''}`)
      .replace('#include <map_fragment>', `
vec3 vkUv = vec3(vVk.xy, floor(vVk.z + 0.5));
vec4 vkS = ${moved ? 'vkTap(vkUv)' : 'texture(vkMap, vkUv)'};
vec2 vkP = vVk.xy * vkSize, vkDx = dFdx(vkP), vkDy = dFdy(vkP);
// Keep coverage as mips average the cut-out away.
float vkMip = max(0.0, 0.5 * log2(max(dot(vkDx, vkDx), dot(vkDy, vkDy))));
if (vkS.a * (1.0 + vkMip * 0.22) < 0.5) discard;
float vkDusk = smoothstep(0.1, 0.7, srNight);
vec4 vkL = mix(vkDay, vkNight, vkDusk), vkM = mix(vkDay2, vkNight2, vkDusk);
const vec3 VK_W = vec3(0.2126, 0.7152, 0.0722);
float vkY = dot(vkS.rgb, VK_W);
// Leaves darker than their surroundings sit deeper in the mass.
float vkAround = dot(${moved ? 'textureLod(vkCoarse, vkUv, vkMip + 4.0 - VK_FROM)' : 'textureLod(vkMap, vkUv, vkMip + 4.0)'}.rgb, VK_W);
float vkCav = clamp(vkY / max(vkAround, 1e-3), 0.2, 1.8);
float vkVis = clamp(vVkT.a * mix(0.55, 1.15, smoothstep(0.3, 1.5, vkCav)), 0.0, 1.0);
vec3 vkAlb = max(mix(vec3(vkY), vkS.rgb, ${modelled ? 'vkL.y' : 'vkL.y * (vVkU.w > 0.0 ? 1.0 : 1.0 - vVkU.x)'}), 0.0) * pow(max(vkY, 1e-3) / 0.075, vkL.z - 1.0);
// Hold back the palest leaves, which would bleach in full sun.
vkAlb /= 1.0 + max(vkY - 0.15, 0.0) * 2.5;
vkAlb *= vVkT.rgb * 2.0 * mix(vkDayT, vkNightT, vkDusk) * vkL.x;
diffuseColor.rgb = vkAlb;`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
// Tilt each leaf a little, so the sun picks out single leaves.
vec2 vkJ = fract(sin(floor(vVk.xy * vec2(160.0, 80.0)) * mat2(12.9898, 78.233, 39.346, 11.135)) * 43758.5453) - 0.5;
normal = normalize(normalize(vNormal) + vec3(vkJ.x, vkJ.y, vkJ.x * vkJ.y * 2.0) * ${modelled ? '0.25' : '0.7'} * (1.0 - smoothstep(1.0, 3.5, vkMip)));`)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n#ifdef RE_Direct\n${BRDF}\n#endif`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
vkOcc = mix(vkM.x, 1.0, smoothstep(0.1, 0.85, vkVis)); vkSun = vkM.y;
vkThru = vkAlb * vec3(1.15, 1.2, 0.7) * vkM.w * smoothstep(0.45, 1.0, vkVis);
material.specularColor *= 0.25; material.specularColorBlended *= 0.25; material.specularF90 *= 0.15;
#ifdef SR_LIT
srWetMask = 0.2; srPuddleMask = 0.0; srAO = mix(vkL.w, 1.0, vkVis) * vkM.z;
#endif
${modelled ? BEDS.replace('mix(0.3, 1.0, vkVis)', 'mix(vkClump2.x, vkClump2.y, vkVis)').replace('hAlbC = hDiff;', 'hAlbC = hDiff; hDiff *= vkClump2.z;') : BEDS}`)
      .replace('#include <lights_fragment_begin>', lampLoop)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${modelled ? NIGHT_LIGHT.replace('if (vVkU.w > 0.0 && vkDusk > 0.0)', 'if (false)') + ACCENT : NIGHT_LIGHT}`);
    // City lamps are gathered per vertex, which is far cheaper over this many layers.
    lookTuning.foliageLight?.(s, '1.0');
  } });
  // Runs after the garden light, so its hottest pools ease off too.
  if (modelled) extendMaterial(m, { id: 'dense-clump-ease', order: 110, apply(s) {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `if (vkClump2.w > 0.0 && vkDusk > 0.0) {
  float vkO = dot(outgoingLight, VK_W), vkX = max(vkO - vkClump2.w, 0.0) / vkClump2.w;
  outgoingLight *= mix(1.0, (vkClump2.w * (1.0 + vkX / (1.0 + vkX))) / max(vkO, vkClump2.w), vkDusk);
}
#include <opaque_fragment>`);
  } });
  const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  const both = moved?.other;
  extendMaterial(d, { id: both ? 'dense-alt-hedges-moved-depth2' : moved ? 'dense-alt-hedges-moved-depth' : 'dense-alt-hedges-depth', uniforms: both ? { ...u, vkOther: { value: both } } : u, apply(s) {
    s.vertexShader = (moved ? MOVED_V(moved) : '') + 'attribute vec3 aVk; varying vec3 vVk;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvVk = aVk;' + (moved ? ' VK_MOVE' : ''));
    s.fragmentShader = 'uniform highp sampler2DArray vkMap; varying vec3 vVk;\n' + (both ? MOVED_D : moved ? MOVED_F(moved.from) : '') + s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nif (${moved ? 'vkTap(' : 'texture(vkMap, '}vec3(vVk.xy, floor(vVk.z + 0.5))).a < 0.4) discard;`);
  } });
  return { m, d };
}
