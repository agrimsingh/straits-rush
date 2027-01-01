import { duskRole } from '../step/dusk-live/api';
import { ShaderChunk, ShaderLib } from 'three';
import type { IUniform, Material, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import { ENV_SLOT_COUNT, sharedTextureDecls, sharedUniforms, textureInstallers } from './state';

/** Shared state declarations. Include in custom shaders after calling `bindSharedUniforms`. */
export const SR_GLSL = /* glsl */ `
#ifndef SR_SHARED
#define SR_SHARED
uniform vec4 srEnv[${ENV_SLOT_COUNT}];
#define srTime (srEnv[0].x)
#define srNight (srEnv[0].y)
#define srExposure (srEnv[0].z)
#define srIndoor (srEnv[0].w)
#define srLightDir (srEnv[1].xyz)
#define srLightIntensity (srEnv[1].w)
#define srLightColor (srEnv[2].rgb)
#define srLightning (srEnv[2].w)
#define srWetness (srEnv[3].x)
#define srPuddles (srEnv[3].y)
#define srRain (srEnv[3].z)
#define srOvercast (srEnv[3].w)
#define srWind (srEnv[4].xy)
#define srCloudCover (srEnv[4].z)
#define srHaze (srEnv[4].w)
#define srSkyColor (srEnv[5].rgb)
#define srQuality (srEnv[5].w)
#define srHorizonColor (srEnv[6].rgb)
#define srFrame (srEnv[6].w)
#define srViewport (srEnv[7])
#define srMainCam (srEnv[8].xyz)
#define srSecondary (srEnv[8].w)
#define srSunDir (srEnv[9].xyz)
#define srBound (srEnv[9].w > 0.5)
#define SR_BAKE_API
float srCoverIn(vec4 b, float w, float fade, vec3 p) {
  vec2 e = min(p.xz - b.xy, b.zw - p.xz);
  return w * clamp(min(e.x, e.y) / max(fade, 0.01), 0.0, 1.0);
}
float srBakeCover(vec3 p) { return srCoverIn(srEnv[32], srEnv[34].x, srEnv[34].z, p); }
float srProbeCover(vec3 p) { return srCoverIn(srEnv[33], srEnv[34].y, srEnv[34].w, p); }
#endif
`;

/** Attach the shared uniforms to a custom shader's uniform map. */
export function bindSharedUniforms<T extends Record<string, IUniform>>(uniforms: T): T {
  return Object.assign(uniforms, sharedUniforms);
}

/**
 * Global hooks run in every three.js MeshStandard/MeshPhysical (and, where marked, Lambert/Phong)
 * material in the scene. Register them during init, before the first shader compiles.
 * Defining a per-material `SR_NO_<STAGE>` define (e.g. SR_NO_SURFACE) opts a material out.
 * Defining `SR_SIMPLE_WET` gives small props plain wet darkening and roughness only.
 *
 * Per-fragment controls any material patch may set before `#include <lights_fragment_begin>`:
 *  srWetMask (1) how much rain reaches/affects this fragment; srPorosity (0.5) darkening when wet;
 *  srPuddleMask (1) puddle allowance; srSurfaceHeight (0.5) 0..1 micro relief, low fills first;
 *  srSkyVis (1) baked large-scale sky visibility: scales outdoor IBL. Partial for open-sided halls.
 *  srIndoorMix (0) 0..1 enclosure: blocks the sun and replaces outdoor IBL with `srLocalIrradiance`.
 *  srLocalIrradiance (0) baked or authored irradiance (same units as three.js `irradiance`).
 *  srAO (1) fine self-occlusion of this object (within ~3 m); multiplies all indirect light.
 *  srOwnFixtures (0) 1 when srLocalIrradiance already holds this object's `ownerBaked` lights.
 *  srBakeMix (1) weight of the shared bake on this fragment.
 *  Define SR_OWN_LIGHTMAP when material.lightMap holds the complete diffuse lighting of the surface.
 *  srBakeCover(worldPos) and srProbeCover(worldPos) return 0..1 where shared lighting and probes apply.
 *  Define SR_LOCAL_ENV when material.envMap is your own interior probe, to keep its reflections.
 *
 * In scope at every stage: vec3 srWorld (world pos), vec3 srWorldN (world normal), vec3 normal.
 *  surface   : after surface maps. Mutate diffuseColor, roughnessFactor, metalnessFactor, normal,
 *              totalEmissiveRadiance. STANDARD only. Changes are copied into `material`.
 *  direct    : after direct lights. Use directLight + RE_Direct(...) or add to reflectedLight.
 *  indirect  : after IBL is gathered. Mutate irradiance, radiance (, clearcoatRadiance).
 *  output    : before write. Mutate outgoingLight. Also has totalDiffuse, totalSpecular,
 *              totalEmissiveRadiance, material.roughness. STANDARD only.
 */
export type GlobalStage = 'surface' | 'direct' | 'indirect' | 'output';

interface Hook { id: string; stage: GlobalStage; order: number; pars: string; body: string; anyLit: boolean }
let fogSurface = '';
const hooks: Hook[] = [];
let fog: { pars: string; fn: string } | null = null;
let fieldStage = { pars: '', direct: '', enclose: '', late: '' };

/** One local-light stage shared by every lit material, reached even under SR_NO_DIRECT. */
export function setFieldStage(s: typeof fieldStage): void { fieldStage = s; if (installed) rebuild(); }
const chunks = ShaderChunk as unknown as Record<string, string>;
const orig: Record<string, string> = {};
const touched = [
  'fog_pars_vertex', 'fog_vertex', 'fog_pars_fragment', 'fog_fragment',
  'lights_pars_begin', 'clipping_planes_pars_fragment', 'lights_fragment_begin',
  'lights_fragment_end', 'opaque_fragment',
];
let installed = false;
const LIBS = ['basic', 'lambert', 'phong', 'standard', 'physical', 'toon', 'matcap', 'points', 'dashed', 'sprite', 'shadow'];

export function addGlobalHook(stage: GlobalStage, id: string, pars: string, body: string, opts: { order?: number; anyLit?: boolean } = {}): void {
  const i = hooks.findIndex((h) => h.id === id);
  if (i >= 0) hooks.splice(i, 1);
  const anyLit = (stage === 'direct' || stage === 'indirect') && (opts.anyLit ?? false);
  hooks.push({ id, stage, pars, body, order: opts.order ?? 0, anyLit });
  hooks.sort((a, b) => a.order - b.order);
  if (installed) rebuild();
}

/**
 * Replace three.js fog in every fogged material while `scene.fog` is set.
 * Provide `vec3 srApplyFog(vec3 color, vec3 worldPos)`. `cameraPosition` is available.
 * `surface` optionally names a `vec3 (vec3 color, vec3 worldPos)` in `fn` applied per pixel before the fog.
 */
export function setGlobalFog(pars: string, fn: string, surface?: string): void {
  fog = { pars, fn }; fogSurface = surface ?? '';
  if (installed) rebuild();
}

/** GLSL for custom shaders that want the same fog: defines srApplyFog or a no-op. */
export function fogGlsl(): string {
  return SR_GLSL + (fog ? textureDecls() + fog.pars + '\n' + fog.fn : '\nvec3 srApplyFog(vec3 c, vec3 p) { return c; }\n');
}

function textureDecls(): string {
  return `\n#ifndef SR_TEX\n#define SR_TEX\n${sharedUniforms.srCityPools ? '#define SR_HAS_POOLS\n' : ''}${sharedTextureDecls.join('\n')}\n#endif\n`;
}

function guard(stage: GlobalStage, anyLit: boolean, code: string): string {
  const g = `#ifndef SR_NO_${stage.toUpperCase()}\n${code}\n#endif\n`;
  return anyLit ? g : `#ifdef STANDARD\n${g}#endif\n`;
}

function bodyFor(stage: GlobalStage): string {
  return hooks.filter((h) => h.stage === stage).map((h) => guard(stage, h.anyLit, `{ // ${h.id}\n${h.body}\n}`)).join('');
}

/** Wraps surface hooks so edits to the pre-material values reach `material`. */
function surfaceStage(): string {
  const body = bodyFor('surface');
  if (!body) return '';
  return `#ifdef STANDARD
vec3 srPrevAlb = diffuseColor.rgb; float srPrevR = roughnessFactor; float srPrevM = metalnessFactor;
${body}
if (diffuseColor.rgb != srPrevAlb || metalnessFactor != srPrevM) {
	material.diffuseColor = diffuseColor.rgb;
	material.diffuseContribution = diffuseColor.rgb * (1.0 - metalnessFactor);
	material.metalness = metalnessFactor;
	material.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, metalnessFactor);
}
if (roughnessFactor != srPrevR) material.roughness = min(max(roughnessFactor, 0.045) + geometryRoughness, 1.0);
#endif
`;
}

// Enclosure: fade outdoor indirect light out and add authored interior light.
const enclose = `\n#ifndef SR_NO_INDIRECT\n{ // enclosure
float srOpen = srSkyVis * (1.0 - srIndoorMix);
#if defined(USE_LIGHTMAP) && defined(RE_IndirectDiffuse)
irradiance -= lightMapIrradiance;
#endif
#ifdef RE_IndirectDiffuse
#ifdef SR_OWN_LIGHTMAP
irradiance = srLocalIrradiance;
#else
irradiance = irradiance * srOpen + srLocalIrradiance;
#endif
#endif
#if defined(USE_LIGHTMAP) && defined(RE_IndirectDiffuse)
irradiance += lightMapIrradiance;
#endif
#ifdef RE_IndirectDiffuse
irradiance *= srAO;
#endif
#ifndef SR_LOCAL_ENV
#ifdef RE_IndirectSpecular
vec3 srLocalSpec = srLocalIrradiance * RECIPROCAL_PI;
radiance = radiance * srOpen + srLocalSpec;
#if defined(USE_CLEARCOAT) && defined(STANDARD)
clearcoatRadiance = clearcoatRadiance * srOpen + srLocalSpec;
#endif
#endif
#endif
#if defined(RE_IndirectSpecular) && defined(STANDARD)
radiance *= mix(srAO, 1.0, 0.25 * (1.0 - material.roughness));
#endif
}\n#endif\n`;

// three.js only fills the multi-scatter term when a built-in light exists.
function directFixup(): string {
  if (!hooks.some((h) => h.stage === 'direct')) return '';
  return `
#if defined(STANDARD) && NUM_SUN_LIGHTS == 0 && NUM_DIR_LIGHTS == 0 && NUM_POINT_LIGHTS == 0 && NUM_SPOT_LIGHTS == 0
material.multiScatteringCompensation = 1.0 + material.specularColorBlended * (1.0 / (material.dfg.x + material.dfg.y) - 1.0);
#endif
`;
}

function rebuild(): void {
  const tex = textureDecls();
  // World position for fog is derived per vertex; lit hooks derive it from vViewPosition.
  chunks.fog_pars_vertex = orig.fog_pars_vertex + '\n#ifdef USE_FOG\nvarying vec3 vSrFogPos;\n#endif\n';
  chunks.fog_vertex = orig.fog_vertex + '\n#ifdef USE_FOG\nvSrFogPos = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);\n#endif\n';
  chunks.fog_pars_fragment = orig.fog_pars_fragment + (fog
    ? `\n#ifdef USE_FOG\nvarying vec3 vSrFogPos;\n${SR_GLSL}${tex}${fog.pars}\n${fog.fn}\n#endif\n` : '');
  chunks.fog_fragment = fog
    ? `\n#ifdef USE_FOG\nif (srBound) { gl_FragColor.rgb = srApplyFog(${fogSurface ? `${fogSurface}(gl_FragColor.rgb, vSrFogPos)` : 'gl_FragColor.rgb'}, vSrFogPos); } else {\n${orig.fog_fragment}\n}\n#endif\n`
    : orig.fog_fragment!;

  const controls = `
float srWetMask = 1.0;
float srPorosity = 0.5;
float srPuddleMask = 1.0;
float srSurfaceHeight = 0.5;
float srSkyVis = 1.0;
float srIndoorMix = 0.0;
vec3 srLocalIrradiance = vec3(0.0);
float srAO = 1.0;
float srOwnFixtures = 0.0;
#ifdef SR_OWN_LIGHTMAP
float srBakeMix = 0.0;
#else
float srBakeMix = 1.0;
#endif
`;
  const begin = orig.lights_fragment_begin!.replace(/(getSunLightInfo\([^\n]*\n[\s\S]*?)RE_Direct\(/, '$1directLight.color *= srSunVis;\nRE_Direct(');
  const pars = hooks.map((h) => guard(h.stage, h.anyLit, h.pars)).join('');
  chunks.lights_pars_begin = SR_GLSL + tex + orig.lights_pars_begin + '\n#define SR_LIT\n';
  chunks.clipping_planes_pars_fragment = orig.clipping_planes_pars_fragment + `\n#ifdef SR_LIT\n${controls}${pars}${fieldStage.pars}\n#endif\n`;

  const setup = `\nvec3 srWorld = transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz);\nvec3 srWorldN = transpose(mat3(viewMatrix)) * normal;\n`;
  const sunVis = 'float srSunVis = 1.0 - srIndoorMix;\n';
  chunks.lights_fragment_begin = setup + surfaceStage() + sunVis + begin + directFixup() + bodyFor('direct') + fieldStage.direct;
  chunks.lights_fragment_end = bodyFor('indirect') + fieldStage.enclose + enclose + orig.lights_fragment_end;
  chunks.opaque_fragment = fieldStage.late + bodyFor('output') + orig.opaque_fragment;
}

/** Install shared uniforms and hooks into three.js built-in shaders. Idempotent. */
export function installSharedShaders(): void {
  if (installed) { rebuild(); return; }
  installed = true;
  for (const k of touched) orig[k] = chunks[k]!;
  const add = (name: string, u: IUniform) => { for (const l of LIBS) ShaderLib[l]!.uniforms[name] = u; };
  for (const [k, u] of Object.entries(sharedUniforms)) add(k, u);
  textureInstallers.push((k, u) => { add(k, u); rebuild(); });
  rebuild();
}

// ---------- per-material extensions ----------

export type CompileParams = WebGLProgramParametersWithUniforms;
export interface MaterialExtension {
  /** Stable id; materials with the same ids share a program. */
  id: string;
  order?: number;
  /** Per-material uniforms; merged after the shared ones. */
  uniforms?: Record<string, IUniform>;
  apply(shader: CompileParams, renderer: WebGLRenderer): void;
}

interface ExtState { exts: MaterialExtension[]; prev?: Material['onBeforeCompile']; prevKey?: string }
const extState = new WeakMap<Material, ExtState>();

/** Compose several onBeforeCompile patches on one material without overwriting each other. */
export function extendMaterial<M extends Material>(mat: M, ext: MaterialExtension): M {
  let st = extState.get(mat);
  if (!st) {
    const custom = Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile');
    const s: ExtState = { exts: [], prev: custom ? mat.onBeforeCompile : undefined, prevKey: custom ? mat.customProgramCacheKey() : undefined };
    st = s;
    extState.set(mat, s);
    mat.onBeforeCompile = (shader, renderer) => {
      bindSharedUniforms(shader.uniforms);
      s.prev?.call(mat, shader, renderer);
      for (const e of s.exts) {
        if (e.uniforms) Object.assign(shader.uniforms, e.uniforms);
        e.apply(shader, renderer);
      }
      shader.fragmentShader = duskRole(s.exts.map((e) => e.id), shader.fragmentShader) + shader.fragmentShader;
    };
    mat.customProgramCacheKey = () => `sr:${s.prevKey ?? ''}|${s.exts.map((e) => e.id).join('|')}`;
  }
  const i = st.exts.findIndex((e) => e.id === ext.id);
  if (i >= 0) st.exts.splice(i, 1);
  st.exts.push(ext);
  st.exts.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  mat.needsUpdate = true;
  return mat;
}

/** Insert code before/after a chunk include, keeping the include so others can still find it. */
export function inject(src: string, chunk: string, code: string, where: 'before' | 'after' = 'after'): string {
  const tag = `#include <${chunk}>`;
  if (!src.includes(tag)) throw new Error(`inject: missing ${tag}`);
  return src.replace(tag, where === 'after' ? `${tag}\n${code}\n` : `\n${code}\n${tag}`);
}
