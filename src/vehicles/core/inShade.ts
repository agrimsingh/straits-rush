import * as THREE from 'three';
import { injectChunk, patchMaterial, renderKernel } from './renderBridge';
import { PROBES, probeUniforms } from './shadeProbe';

/**
 * Fill light kept by karts and drivers standing in the shade of trees and buildings.
 * x diffuse, y reflections, z cool tint, w strength. `?inshade=0` or `?shadowfix=0` turns it off.
 */
const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
export const inShadeTune = { value: new THREE.Vector4(0.42, 0.5, 0.5, q?.get('inshade') === '0' || q?.get('shadowfix') === '0' ? 0 : 1) };
if (typeof window !== 'undefined') (window as { __inShade?: unknown }).__inShade = inShadeTune.value;

const VPARS = /* glsl */ `
uniform vec4 uVsAt[${PROBES}];
uniform int uVsN;
uniform highp sampler2D uVsHist;
flat varying float vVsOpen;
`;
// Vehicles share materials, so each vertex takes the eased reading of the nearest probe.
const VERT = /* glsl */ `
vVsOpen = -1.0;
if (uVsN > 0) {
  vec3 vsW = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);
  float vsBest = 9.0; int vsI = -1;
  for (int i = 0; i < ${PROBES}; i++) {
    if (i >= uVsN) break;
    vec3 o = vsW - uVsAt[i].xyz; float d = dot(o, o);
    if (d < vsBest) { vsBest = d; vsI = i; }
  }
  if (vsI >= 0) vVsOpen = texelFetch(uVsHist, ivec2(vsI, 0), 0).g;
}`;

const GUARD = '#if defined(SR_LIT) && defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_SUN_LIGHT_SHADOWS > 0 && SUN_LIGHT_CASCADES == 4';

const pars = (mask: boolean) => /* glsl */ `
flat varying float vVsOpen;
${GUARD}
#define VS_ON
uniform vec4 uVsK;
// Sun visibility around a point, read past the vehicle so its own shadow does not count.
#ifdef SR_OPEN_SUN
float vsOpen(vec3 wp) { return srOpenSun(wp, 2.8); }
#else
float vsOpen(vec3 wp) {
  SunLightShadow L = sunLightShadows[0];
  if (L.shadowIntensity <= 0.0) return 1.0;
  vec3 d = normalize(srLightDir);
  vec3 at = wp + d * 2.8;
  vec3 u = normalize(cross(d, vec3(0.0, 1.0, 0.001))) * 0.7, v = cross(d, u);
  float open = 1.0;
  for (int i = 0; i < 4; i++) {
    vec4 C = sunShadowCascade[i];
    mat4 M = sunShadowMatrix[i];
    vec3 p = (M * vec4(at, 1.0)).xyz;
    vec2 e = abs(p.xy - (vec2(float(i & 1), float(i >> 1)) * 0.5 + 0.25)) / 0.25;
    if (max(e.x, e.y) < 0.9 && p.z > 0.0 && p.z < 1.0) {
      #ifdef USE_REVERSED_DEPTH_BUFFER
      p.z += C.w * L.shadowBias;
      #else
      p.z -= C.w * L.shadowBias;
      #endif
      vec2 a = (mat3(M) * u).xy, b = (mat3(M) * v).xy;
      open = texture(sunShadowMap[0], p) * 2.0;
      for (int k = 0; k < 8; k++) {
        float t = float(k) * 0.7854, r = (k & 1) == 0 ? 1.0 : 0.55;
        open += texture(sunShadowMap[0], vec3(p.xy + (a * cos(t) + b * sin(t)) * r, p.z));
      }
      open /= 10.0;
      break;
    }
  }
  ${mask ? 'open *= srSunMask(wp);' : ''}
  return mix(1.0, open, L.shadowIntensity);
}
#endif
#endif
`;

/**
 * Share of a fragment left to this response once the renderer's shared one (`SR_SHADE_FILL`) is
 * installed. That one skips meshes that don't receive shadows and fades out with distance, so its
 * coverage terms are read back from the installed chunk. Without them, receiving decides.
 */
export function leftToUs(end: string): string {
  const slot = /vec4 isK = (srEnv\[\d+\]);/.exec(end)?.[1];
  const terms = [...end.matchAll(/float isObj = ([^;]+);|isObj \*= ([^;]+);/g)].map((m) => m[1] ?? m[2]);
  const cover = slot && terms.length ? `(isK.x + isK.y > 0.0 ? clamp((${terms.join(') * (')}), 0.0, 1.0) : 0.0)` : '1.0';
  return `float vsLeft = 1.0;
#if defined(SR_SHADE_FILL) && defined(USE_ENVMAP) && defined(RE_IndirectDiffuse) && !defined(SR_NO_INDIRECT) && !defined(SR_LOCAL_ENV) && !defined(SR_OWN_LIGHTMAP) && !defined(SR_NO_SHADE_FILL)
if (receiveShadow) { ${slot && terms.length ? `vec4 isK = ${slot}; float isFar = distance(srWorld, srMainCam);` : ''} vsLeft = 1.0 - ${cover}; }
#endif`;
}

const apply = (k: string, left: string) => /* glsl */ `
#ifdef VS_ON
${left}
if (uVsK.w > 0.0 && srQuality > 0.5 && vsLeft > 0.0) {
  float vsDay = uVsK.w * vsLeft * smoothstep(0.1, 0.3, srSunDir.y) * (1.0 - smoothstep(0.15, 0.6, max(srOvercast, srRain))) * (1.0 - srNight) * (1.0 - srIndoorMix);
  float vsShade = vsDay > 0.0 ? (1.0 - (vVsOpen >= 0.0 ? vVsOpen : vsOpen(vSunShadowWorldPosition.xyz))) * vsDay : 0.0;
  if (vsShade > 0.0) {
    vec3 vsCool = mix(vec3(1.0), vec3(0.93, 1.0, 1.1), uVsK.z * vsShade);
    vec3 vsD = vsCool * mix(1.0, uVsK.x, vsShade${k}), vsS = vsCool * mix(1.0, uVsK.y, vsShade${k});
    reflectedLight.indirectDiffuse *= vsD;
    reflectedLight.indirectSpecular *= vsS;
    #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= vsS;
    #endif
    #ifdef USE_SHEEN
    sheenSpecularIndirect *= vsD;
    #endif
    // Distant levels of detail skip the per-pixel lookup.
    if (!receiveShadow) {
      reflectedLight.directDiffuse *= 1.0 - vsShade;
      reflectedLight.directSpecular *= 1.0 - vsShade;
    }
  }
}
#endif
`;

/** Let a kart or driver material lose fill light while the vehicle stands in shade. */
export function shadeAware<M extends THREE.Material>(m: M, driver = false): M {
  if (!renderKernel || !(m as unknown as THREE.MeshStandardMaterial).isMeshStandardMaterial) return m;
  return patchMaterial(m, { id: driver ? 'veh-inshade-driver-2' : 'veh-inshade-2', order: 300, uniforms: { uVsK: inShadeTune, ...probeUniforms }, apply: (sh) => {
    sh.vertexShader = injectChunk(injectChunk(sh.vertexShader, 'common', VPARS), 'project_vertex', VERT);
    const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
    const f = injectChunk(sh.fragmentShader, 'shadowmap_pars_fragment', pars(chunks.shadowmap_pars_fragment.includes('float srSunMask(')));
    const sum = 'vec3 totalDiffuse =';
    // Drivers sit inside the cockpit and already carry deep occlusion, so they keep more fill.
    sh.fragmentShader = f.replace(sum, `${apply(driver ? ' * 0.7' : '', leftToUs(chunks.lights_fragment_end))}\n${sum}`);
  } });
}

export const shadeAwareDriver = <M extends THREE.Material>(m: M): M => shadeAware(m, true);
