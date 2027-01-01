/**
 * Shared effect lighting. Author emissive values display-referred (1 ≈ mid grey to white
 * range on screen, 4–10 hot cores) and lit colours as linear albedo (0–1).
 */
import * as THREE from 'three';
import { fxFog, liveEnv, renderKernel, type LightInfo } from '../../../vehicles/core/renderBridge';

const cityMods = import.meta.glob<{ cityLightGlsl?: (pre: string) => string }>('../../lighting/city/index.ts', { eager: true });

/** Effect lights that reach smoke where the city light grid is absent (studio, stubs). */
export interface LocalGlow { x: number; y: number; z: number; range: number; r: number; g: number; b: number }
const glows = new Set<LocalGlow>();
const MAX_GLOWS = 6;
/** Register in scene-referred light units. Mutate the object; call the result to remove it. */
export function addLocalGlow(g: LocalGlow): () => void { glows.add(g); return () => { glows.delete(g); }; }
export const hasSceneLights = () => !!liveEnv() && !!Object.values(cityMods)[0]?.cityLightGlsl;

/** GLSL `vec3 fxLocal(vec3 p)`: radiance-scale light from nearby lamps and effects. */
function localGlsl(city: boolean): string {
  if (city) return `${Object.values(cityMods)[0].cityLightGlsl!('')}\nvec3 fxLocal(vec3 p) { return srCityIrradiance(p) / PI; }\n`;
  return `uniform vec4 uFxLocP[${MAX_GLOWS}]; uniform vec4 uFxLocC[${MAX_GLOWS}];
vec3 fxLocal(vec3 p) {
  vec3 s = vec3(0.0);
  for (int i = 0; i < ${MAX_GLOWS}; i++) {
    vec4 L = uFxLocP[i];
    if (L.w <= 0.0) break;
    vec3 d = L.xyz - p; float d2 = dot(d, d), q = d2 / L.w, w = clamp(1.0 - q * q, 0.0, 1.0);
    s += uFxLocC[i].rgb * (w * w / (d2 + 1.5) / 3.14159);
  }
  return s;
}\n`;
}

const colors = new Map<THREE.ColorRepresentation, THREE.Color>();
/** Cached linear colour for a hex or CSS string. Do not mutate the result. */
export function fxColor(c: THREE.ColorRepresentation): THREE.Color {
  if ((c as THREE.Color).isColor) return c as THREE.Color;
  let o = colors.get(c);
  if (!o) colors.set(c, (o = new THREE.Color(c)));
  return o;
}

const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

/**
 * Multiplier turning display-referred emission into scene-referred output.
 * Most of the exposure change is compensated; a little extra lift at night lets effects glow.
 */
export function emissiveGain(l: LightInfo): number {
  const comp = Number.isFinite(l.exposureComp) && l.exposureComp > 0 ? l.exposureComp : 1;
  const n = Math.min(1, Math.max(0, l.night || 0));
  return comp * (1 + 0.3 * n);
}

/** How much background coverage emissive effects keep. Full in daylight for legibility. */
export const emissiveCover = (l: LightInfo) => 1 - 0.65 * Math.min(1, Math.max(0, l.night || 0));

export type FxUniforms = ReturnType<typeof makeFxUniforms>;

export function makeFxUniforms() {
  return {
    uFxGain: { value: 1 },
    /** x comp, y night, z cover scale, w time */
    uFxParams: { value: new THREE.Vector4(1, 0, 1, 0) },
    uFxSun: { value: new THREE.Color() },
    uFxSky: { value: new THREE.Color() },
    uFxLocP: { value: Array.from({ length: MAX_GLOWS }, () => new THREE.Vector4()) },
    uFxLocC: { value: Array.from({ length: MAX_GLOWS }, () => new THREE.Vector4()) },
    uFxSunDir: { value: new THREE.Vector3(0, 1, 0) },
    /** x near fade start, y near fade end, z world size of a pixel at 1 m, w viewport height */
    uFxView: { value: new THREE.Vector4(0.5, 2.2, 0.001, 900) },
  };
}

/** Refresh the shared uniforms from this frame's light. */
export function updateFxUniforms(u: FxUniforms, l: LightInfo, time: number, indoor = 0) {
  const comp = Number.isFinite(l.exposureComp) && l.exposureComp > 0 ? l.exposureComp : 1;
  const live = liveEnv();
  const inside = Math.min(1, Math.max(0, (live?.indoor as number | undefined) ?? indoor ?? 0));
  u.uFxGain.value = emissiveGain(l);
  u.uFxParams.value.set(comp, l.night, emissiveCover(l), time % 600);
  u.uFxSun.value.copy(l.sun).multiplyScalar((1 - inside) / Math.PI);
  u.uFxSky.value.copy(l.sky);
  if (inside > 0) u.uFxSky.value.lerp(TMP.copy(INDOOR).multiplyScalar(comp), inside);
  const night = Math.min(1, Math.max(0, l.night || 0));
  if (night > 0) {
    // Keep unlit smoke in the same tonal range as the scene at night; lamps supply the rest.
    const k = live ? 1 - 0.4 * night : 1 - 0.65 * night;
    const cur = lum(u.uFxSky.value) * k, floor = 0.025 * comp;
    u.uFxSky.value.multiplyScalar(k);
    if (cur < floor) { const add = (floor - cur) * night; u.uFxSky.value.r += add * 0.8; u.uFxSky.value.g += add * 0.9; u.uFxSky.value.b += add * 1.2; }
    if (!live) u.uFxSun.value.multiplyScalar(1 - 0.7 * night);
  }
  u.uFxSunDir.value.copy(l.sunDir).normalize();
  if (!hasSceneLights()) {
    let i = 0;
    for (const g of glows) {
      if (i >= MAX_GLOWS) break;
      if (g.r + g.g + g.b <= 0.01) continue;
      u.uFxLocP.value[i].set(g.x, g.y, g.z, g.range * g.range); u.uFxLocC.value[i++].set(g.r, g.g, g.b, 0);
    }
    if (i < MAX_GLOWS) u.uFxLocP.value[i].w = 0;
  }
}
const INDOOR = new THREE.Color(0.45, 0.43, 0.4), TMP = new THREE.Color();

/** Fragment declarations matching makeFxUniforms(). */
export const FX_LIGHT_GLSL = /* glsl */ `
uniform float uFxGain;
uniform vec4 uFxParams;
uniform vec3 uFxSun;
uniform vec3 uFxSky;
uniform vec3 uFxSunDir;
/** Scene radiance leaving a diffuse/participating surface. wrap 0 = lambert, 1 = fully wrapped. */
vec3 fxLight(vec3 albedo, vec3 n, vec3 v, float wrap, float scatter) {
  float ndl = dot(n, uFxSunDir);
  float d = clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
  float fwd = pow(max(dot(-v, uFxSunDir), 0.0), 5.0) * scatter;
  vec3 amb = uFxSky * (0.72 + 0.28 * n.y);
  return albedo * (amb + uFxSun * (d + fwd));
}
/** Pushes the hottest part of an emissive toward white while keeping the fringe saturated. */
vec3 fxHot(vec3 c, float heat) {
  float m = max(c.r, max(c.g, c.b));
  return mix(c, vec3(m), clamp(heat, 0.0, 1.0));
}
/** Light scattered toward the eye by smoke or spray. Thin media glow when backlit. */
vec3 fxSmokeLight(vec3 albedo, vec3 N, vec3 V, float occl, float dens) {
  float ndl = dot(N, uFxSunDir);
  float d = smoothstep(-0.8, 1.0, ndl) * occl;
  float back = max(dot(-V, uFxSunDir), 0.0);
  float fwd = (back * back * back * 0.9 + 0.12) * (1.0 - dens * 0.75);
  vec3 amb = uFxSky * mix(0.62, 1.0, N.y * 0.5 + 0.5) * mix(0.8, 1.0, occl);
  return albedo * (amb + uFxSun * (d * 0.85 + fwd * 0.6));
}
/** 1 for the hues of burning fuel and hot metal, 0 elsewhere. hue has its peak channel at 1. */
float fxWarm(vec3 hue) { return smoothstep(0.85, 1.0, hue.r) * smoothstep(0.08, 0.2, hue.g - hue.b) * (1.0 - smoothstep(0.15, 0.35, hue.b)); }
/** Restrains the saturation of hues outside combustion, as a camera records coloured light. */
vec3 fxNatural(vec3 c) {
  float m = max(max(c.r, max(c.g, c.b)), 1e-4);
  vec3 hue = c / m;
  float l = dot(hue, vec3(0.2126, 0.7152, 0.0722));
  vec3 o = mix(hue, vec3(max(l, 0.4)), 0.2 * (1.0 - fxWarm(hue)));
  return o / max(o.r, max(o.g, o.b)) * m;
}
/**
 * Emissive shading. Energy above ~1 is held back in the body, which keeps its hue,
 * and released in the hot core. Returns premultiplied radiance and coverage.
 */
vec4 fxEmit(vec3 c, float a, float heat, float cover) {
  float m = max(max(c.r, max(c.g, c.b)), 1e-4);
  vec3 hue = fxNatural(c) / m;
  // Even out perceived brightness across hues so teal does not bloom harder than rose or blue.
  float l = dot(hue, vec3(0.2126, 0.7152, 0.0722));
  float norm = clamp(pow(0.42 / max(l, 0.05), 0.7), 0.6, 1.6);
  float body = m < 0.7 ? m : 0.7 + (m - 0.7) / (1.0 + (m - 0.7) * 1.6);
  vec3 col = hue * body * norm * mix(1.0, 0.85, uFxParams.y) + fxHot(hue, 0.5) * ((m - body) * 0.8 + m * 0.2) * heat * mix(1.0, norm, 0.7);
  return vec4(col * a * uFxGain, clamp(a * 1.4, 0.0, 1.0) * cover * uFxParams.z * 0.95);
}
/**
 * Emission for gameplay cues. The body keeps its full saturation at a bounded exposure,
 * only heat runs toward white, and coverage survives after dark.
 */
vec4 fxSignal(vec3 c, float a, float heat, float cover) {
  float m = max(max(c.r, max(c.g, c.b)), 1e-4);
  vec3 hue = c / m;
  float l = dot(hue, vec3(0.2126, 0.7152, 0.0722));
  float norm = clamp(pow(0.42 / max(l, 0.05), 0.8), 0.6, 1.5);
  float body = m / (1.0 + m / mix(1.7, 1.15, uFxParams.y));
  vec3 col = hue * body * norm + mix(hue, vec3(1.0), 0.7) * (body * 0.8) * clamp(heat, 0.0, 1.0);
  return vec4(col * a * uFxGain, clamp(a * 1.6, 0.0, 1.0) * cover * mix(0.95, 0.85, uFxParams.y));
}
`;

/** Premultiplied output with fog. Needs fog glsl in scope. */
export const FX_OUT_GLSL = /* glsl */ `
void fxOut(vec3 rgb, float a, vec3 world) {
  vec3 ins = srApplyFog(vec3(0.0), world);
  vec3 tr = srApplyFog(vec3(16.0), world);
  tr = clamp((tr - ins) / 16.0, 0.0, 1.0);
  vec4 o = clamp(vec4(rgb * tr + ins * a, a), vec4(0.0), vec4(vec3(64.0), 1.0));
  gl_FragColor = any(isnan(o)) ? vec4(0.0) : o;
}
`;

/**
 * Material with premultiplied blending: output vec4(premultiplied rgb, coverage).
 * coverage 0 is additive, 1 is opaque. `fragment` must define main() and may use
 * fxLight, fxHot, uFxGain, uFxParams and fxOut(rgb, a, worldPos). Tone mapping for the
 * direct-to-canvas path is inserted at the `//FX_END` marker.
 */
export function fxMaterial(name: string, u: FxUniforms, vertex: string, fragment: string, extra: Record<string, THREE.IUniform> = {}): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = { ...u, ...extra };
  const fog = fxFog(uniforms);
  // Shaders that sample lamps include the `//FX_LOCAL` marker.
  const local = vertex.includes('//FX_LOCAL') ? localGlsl(hasSceneLights()) : '';
  if (local) vertex = (renderKernel && hasSceneLights() ? renderKernel.SR_GLSL : '') + '\n' + vertex.replace('//FX_LOCAL', local);
  const end = `
  #ifdef TONE_MAPPING
  vec3 fxo = gl_FragColor.rgb;
  float fxa = max(gl_FragColor.a, 0.25);
  fxo /= fxa;
  gl_FragColor.rgb = fxo;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb *= fxa;
  #endif`;
  const m = new THREE.ShaderMaterial({
    name, uniforms, vertexShader: vertex,
    fragmentShader: `${fog}\n${FX_LIGHT_GLSL}\n${FX_OUT_GLSL}\n${fragment.replace('//FX_END', end)}`,
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, forceSinglePass: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  return m;
}
