/**
 * Night lighting of the stand trees, worked out once per vertex. The lighting the full material runs for
 * every pixel runs here for a typical texel, and each pixel scales the result by its own colour and relief.
 * The uplight baked into the crowns is still shaded per pixel.
 */
import { ShaderChunk, type WebGLProgramParametersWithUniforms } from 'three';
import { VEG_GLSL } from '../../core/env';
import { kernel } from '../../runtime/bridge';
import { fogSplit } from '../../runtime/compact';
import { FRAG_STATE } from '../../runtime/glsl';
import { GREEN_GLSL } from '../../runtime/grade';

const chunks = ShaderChunk as unknown as Record<string, string>;
const inc = (n: string) => `#include <${n}>`;
/** Shared lighting hooks this path carries over. Any other keeps the full material. */
const KNOWN = ['citylight', 'sun-fill', 'enclosure', 'weather', 'probes', 'fx-rich-lights'];
const CITY_TEX = 'uniform highp sampler2D srCityData;\nuniform sampler2D srCityPools;';
const OUT = 'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;';
const FILL = 'vec3 nind = ind * gtN.x * top + material.diffuseContribution * vec3(1.0, 0.95, 0.8) * gtN.y * mix(0.5, 1.3, vegVis) * top;';
const DESAT = 'nind = mix(nind, vec3(dot(nind, GW)), (1.0 - gtN.z) * vegLeaf);';
const ROLL = 'ndir /= 1.0 + dot(ndir, GW) * 12.0;';
/** Mean texels of the leaf and bark cells. */
const LEAF = { a: 'vec4(0.074, 0.096, 0.042, 1.0)', b: '0.75', s: 'vec4(0.5, 0.5, 0.75, 0.54)' };
const BARK = { a: 'vec4(0.104, 0.094, 0.081, 1.0)', b: '0.67', s: 'vec4(0.5, 0.5, 0.67, 0.5)' };

/** Pieces of the full material's source. */
export interface NightParts { fpars: string; sample: string; surface: string; normal: string; lit: string }

const IO = /* glsl */ `
varying vec4 vGtI; // indirect light per unit of albedo, share of it that follows relief
varying vec4 vGtL; // direct light per unit of albedo, dimming of the night field
varying vec3 vGtS; // indirect sheen
varying vec4 vGtF; // fog added, light kept
`;

const between = (s: string, a: string, b: string) => { const i = s.indexOf(a), j = i < 0 ? -1 : s.indexOf(b, i + a.length); return j < 0 ? null : s.slice(i + a.length, j); };
const noVaryings = (s: string) => s.replace(/varying[^;]*;/g, '');

/** Whether the scene is lit the way this path expects. */
function fits(s: WebGLProgramParametersWithUniforms) {
  const p = s as unknown as Record<string, number | boolean | null>;
  if (p.numSunLights !== 1 || !p.envMapPMREM || typeof p.envMapMaxLod !== 'number' || p.toneMapping || !p.fog || !kernel?.fogGlsl) return false;
  if (p.numDirLights || p.numPointLights || p.numSpotLights || p.numRectAreaLights || p.numHemiLights || p.numLightProbeGrids || p.numClippingPlanes) return false;
  const all = (chunks.lights_fragment_begin ?? '') + (chunks.lights_fragment_end ?? '') + (chunks.opaque_fragment ?? '');
  return [...all.matchAll(/\{ \/\/ ([\w-]+)/g)].every((m) => KNOWN.includes(m[1]));
}

/** Move the lighting of a fully patched tree material to its vertex shader. Returns false and leaves the shader alone when it can't. */
export function lightPerVertex(s: WebGLProgramParametersWithUniforms, P: NightParts): boolean {
  if (!fits(s)) return false;
  const f = s.fragmentShader, v = s.vertexShader, lod = (s as unknown as { envMapMaxLod: number }).envMapMaxLod;
  const main = f.indexOf('void main()'), head = f.slice(0, Math.max(main, 0)), at = head.indexOf('#define STANDARD');
  const defs = head.slice(0, Math.max(at, 0));
  const own = between(head, inc('lights_physical_pars_fragment'), inc('transmission_pars_fragment'));
  const kit = between(head, inc('clipping_planes_pars_fragment'), VEG_GLSL);
  const prep = between(f, inc('emissivemap_fragment'), inc('lights_physical_fragment'));
  const light = between(f, inc('lights_physical_fragment'), 'vec3 totalDiffuse');
  const rest = between(f, OUT, inc('opaque_fragment'));
  const fog = kernel!.fogGlsl!(), tex = between(fog, '#ifndef SR_TEX', '#endif');
  if (main < 0 || at < 0 || own === null || kit === null || prep === null || light === null || rest === null || tex === null) return false;
  if (!rest.includes(P.lit) || !head.includes(P.fpars) || !defs.includes('#define SRC_VERTEX') || !v.includes(CITY_TEX) || !v.includes('void main() {') || !v.includes(inc('fog_vertex'))) return false;
  if (![DESAT, ROLL, FILL].every((x) => light.includes(x))) return false;
  // Only the varyings this path knows may cross between the stages.
  const moved = own + kit + prep + light;
  if (/\b(fwidth|gl_Frag\w*|gl_FrontFacing|discard)\b/.test(moved) || [...(defs + kit).matchAll(/varying\s+\w+\s+(\w+)/g)].some((m) => !['vSrcA', 'vSrcB', 'vGlE'].includes(m[1]))) return false;

  const field = chunks.opaque_fragment.includes('srFieldDim < 1.0');
  const body = light
    .replace(DESAT, 'gtShare = saturate(dot(ind * gtN.x * top, GW) / max(dot(nind, GW), 1e-7));')
    .replace(ROLL, '')
    .replace(/material\.dfg = textureLod\([^;]*;/, 'material.dfg = vec2(0.5);');
  const vpars = `
#undef USE_SHADOWMAP
#undef USE_FOG
#define ENVMAP_TYPE_PMREM
#define ENVMAP_MAX_LOD ${lod}.0
#define SR_NO_PROBES
#define dFdx(x) ((x) * 0.0)
#define dFdy(x) ((x) * 0.0)
${noVaryings(defs)}
${fog}
${fogSplit(fog)}
uniform vec3 diffuse; uniform vec3 emissive; uniform float roughness; uniform float metalness; uniform float opacity;
#include <envmap_common_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <lights_pars_begin>
#include <lights_physical_pars_fragment>
${own}
#include <clipping_planes_pars_fragment>
${noVaryings(kit).replace(/uniform vec4 glOpt;|uniform float glEngine;/g, '')}
uniform vec4 gtN, gtD; uniform vec3 gtGrade;
${IO}
float gtShare = 1.0;
void gtLight() {
  vec4 diffuseColor = vec4(diffuse, opacity);
  ReflectedLight reflectedLight = ReflectedLight(vec3(0.0), vec3(0.0), vec3(0.0), vec3(0.0));
  vec3 totalEmissiveRadiance = emissive;
  vegLeaf = step(0.5, vGt.x); vegHero = 1.0;
  vec4 vegA = vegLeaf > 0.5 ? ${LEAF.a} : ${BARK.a}, vegS = vegLeaf > 0.5 ? ${LEAF.s} : ${BARK.s};
  ${P.surface}
  float roughnessFactor = vegLeaf > 0.5 ? 0.68 : 0.9, metalnessFactor = metalness;
  vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;
  ${prep}
  #include <lights_physical_fragment>
  ${body}
  vec3 k = 1.0 / max(material.diffuseContribution, vec3(1e-4));
  float dim = 1.0;
  ${field ? '#ifdef SR_FIELD_LIT\ndim = srFieldDim;\n#endif' : ''}
  vGtI = vec4(reflectedLight.indirectDiffuse * k, gtShare);
  vGtL = vec4(reflectedLight.directDiffuse * k, dim);
  vGtS = reflectedLight.indirectSpecular + reflectedLight.directSpecular;
  vec3 wp = transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz), C = vec3(0.0), T = vec3(1.0);
  if (srBound) vegFog(wp, C, T);
  vGtF = vec4(C, T.x);
}
`;
  // Values only the lighting reads stay in the vertex stage.
  const inner = /varying ((vec4 vSrcA|vec3 vSrcB|vec3 vGlE|vec3 vGtO);)/g;
  s.vertexShader = v.replace(inner, '$1').replace(CITY_TEX, () => `#ifndef SR_TEX${tex}#endif`)
    .replace('void main() {', () => `${vpars}\nvoid main() {`).replace(inc('fog_vertex'), `${inc('fog_vertex')}\ngtLight();`);

  const fhead = head.replace(own, () => FRAG_STATE + GREEN_GLSL).replace(inner, '');
  s.fragmentShader = `#define SRD_OFF\n${fhead}${IO}
void main() {
  ${P.sample}
  vec4 vegS = textureGrad(gtSrf, guv, gdx, gdy);
  vec3 gAlb = vegA.rgb * vGtCol.rgb;
  vec3 alb = gAlb * mix(gtD.x * mix(0.7, 1.0, vegS.b), 1.0, vegLeaf);
  alb *= mix(vec3(1.0), gtGrade, vegGreen(alb) * vegLeaf);
  if (vegWet > 0.002) alb *= 1.0 - saturate(vegWet) * smoothstep(0.15, 0.8, vGtCol.a + 0.2) * mix(0.3, 0.12, vegLeaf);
  vec4 diffuseColor = vec4(alb, 1.0);
  float roughnessFactor = 0.68;
  vec3 normal = normalize(vNormal);
  ${P.normal}
  const vec3 GW = vec3(0.2126, 0.7152, 0.0722);
  float relief = mix(0.55, 1.0, vegS.b) / mix(0.55, 1.0, vegLeaf > 0.5 ? ${LEAF.b} : ${BARK.b});
  vec3 ind = alb * vGtI.rgb * mix(1.0, relief, vGtI.a);
  ind = mix(ind, vec3(dot(ind, GW)), (1.0 - gtN.z) * vegLeaf);
  vec3 dir = alb * vGtL.rgb;
  dir /= 1.0 + dot(dir, GW) * 12.0;
  // The post-process occlusion mask reads these.
  ReflectedLight reflectedLight = ReflectedLight(dir, vec3(0.0), ind, vGtS * relief);
  vec3 totalEmissiveRadiance = vec3(0.0);
  PhysicalMaterial material; material.roughness = roughnessFactor; material.diffuseContribution = alb; material.diffuseColor = alb;
  vec3 outgoingLight = dir + ind + reflectedLight.indirectSpecular;
  ${rest.replace(/if \(vGlE[^\n]*\n/, '')}
  ${field ? 'outgoingLight = max(outgoingLight - (dir + ind) * (1.0 - vGtL.a), vec3(0.0));' : ''}
  ${f.slice(f.indexOf(inc('opaque_fragment'))).replace(inc('fog_fragment'), 'gl_FragColor.rgb = gl_FragColor.rgb * vGtF.a + vGtF.rgb;')}`;
  return true;
}
