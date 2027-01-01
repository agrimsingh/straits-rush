/**
 * Physically based surfaces and light for every kart and driver. Materials keep the scene's standard lighting.
 * Occlusion, visibility of direct light and bounce follow models fitted to a Cycles bake of a kart with its
 * driver, shared by all karts through the common fit volumes.
 */
import * as THREE from 'three';
import { trimPhysical } from './physicalTrim';
import { injectChunk, patchMaterial } from './renderBridge';

const KEYS = ['uRlA', 'uRlB', 'uRlC', 'uRlD', 'uRlE', 'uRlF', 'uRlG', 'uRlH', 'uRlI'] as const;
type Tune = Record<(typeof KEYS)[number], number[]>;
/**
 * A: sun gain, fill gain in open sun, self-shadow depth, occlusion depth.
 * B: road film, gloss, highlight ceiling, rubber reflectance.
 * C: night direct, night indirect, night shaping, share of the Cycles sky dome.
 * D: contrast of the sun's falloff, cool shade, paint depth, paint flop.
 * E: structured reflections, bounce, toe lift in shade, reflection gain.
 * F: chroma, relief, fibre sheen, rubber sheen.
 * G: night reflection gain, driver gain, metal gain, toe lift at night.
 * H: in building shade: rubber sheen, reflections, form, level.
 * I: on dark stretches at night: rubber sheen, reflections, form, spill.
 */
export const PHYS_LOOKS: Record<string, Tune> = {
  a: { uRlA: [1.2, 1, 0.7, 0.85], uRlB: [0.6, 0.9, 0.9, 0.018], uRlC: [0.95, 1, 1, 0.6], uRlD: [1.5, 0.5, 0.8, 0.3], uRlE: [0.8, 1.8, 0.7, 1], uRlF: [1, 1, 1, 0.9], uRlG: [1, 1, 1, 0.3], uRlH: [1.1, 1.1, 0.8, 0.95], uRlI: [1.6, 1, 1, 1.1] },
  b: { uRlA: [1.35, 1.05, 0.9, 0.95], uRlB: [0.6, 0.9, 0.9, 0.018], uRlC: [1.05, 1, 1.3, 0.8], uRlD: [1.8, 0.5, 0.72, 0.5], uRlE: [0.8, 2.2, 0.9, 1.2], uRlF: [1.05, 1.4, 1.3, 1], uRlG: [1.6, 1.05, 1.1, 0.3], uRlH: [1.4, 1.4, 1.1, 0.95], uRlI: [2, 1.3, 1.2, 1.3] },
  c: { uRlA: [1.2, 1, 0.7, 0.85], uRlB: [0.6, 0.9, 0.9, 0.018], uRlC: [0.95, 1, 1, 0.6], uRlD: [1.5, 0.5, 0.8, 0.3], uRlE: [0.8, 1.8, 0.7, 1], uRlF: [1, 1, 1, 0.9], uRlG: [1, 1, 1, 0.3], uRlH: [0.85, 0.85, 0.6, 0.95], uRlI: [1.3, 0.8, 0.8, 0.9] },
};
const look = PHYS_LOOKS[(typeof location !== 'undefined' && new URLSearchParams(location.search).get('physmat')) || 'c'] ?? PHYS_LOOKS.c;
export const physTune = Object.fromEntries(Object.entries(look).map(([k, v]) => [k, { value: new THREE.Vector4(...v) }])) as Record<keyof Tune, THREE.IUniform<THREE.Vector4>>;
if (typeof window !== 'undefined') (window as { __physmat?: unknown }).__physmat = { tune: physTune, looks: PHYS_LOOKS };

/** Surface helpers for material code. */
export const PHYSICAL_PARS = /* glsl */ `
float rlLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// Real pigments keep a floor in every channel and a ceiling on reflectance. Strong colours are deeper.
vec3 rlPigment(vec3 c, float sat, float top) {
  float l = rlLum(c), hi = max(c.r, max(c.g, c.b)), ch = 1.0 - min(c.r, min(c.g, c.b)) / max(hi, 1e-3);
  c = max(l + (c - l) * sat, 0.0) * mix(0.94, 0.78, smoothstep(0.3, 0.8, ch)) + 0.008;
  return c * min(1.0, top / max(max(c.r, c.g), max(c.b, 1e-4)));
}
// Optional hints from the owning material: reflectance before its caps, and lamp lenses.
float rlRaw = 0.0, rlLens = 0.0;
`;

const VARY = /* glsl */ `
varying vec3 vRlP;
flat varying vec3 vRlX; flat varying vec3 vRlY; flat varying vec3 vRlZ;
`;
const VERT = /* glsl */ `
vRlP = transformed;
vRlX = normalize(modelMatrix[0].xyz); vRlY = normalize(modelMatrix[1].xyz); vRlZ = normalize(modelMatrix[2].xyz);`;

const PARS = /* glsl */ `${VARY}
${KEYS.map((k) => `uniform vec4 ${k};`).join(' ')}
vec3 rlTr = vec3(1.0), rlP = vec3(0.0), rlKey = vec3(0.0), rlLamp = vec3(0.0);
float rlOcc = 1.0, rlFit = 1.0, rlRubber = 0.0, rlPaint = 0.0, rlBare = 0.0, rlFibre = 0.0, rlWear = 0.0;
float rlDay = 0.0, rlNight = 0.0, rlThin = 0.0, rlBounce = 0.0, rlInTub = 0.0, rlOwn = 1.0, rlBack = 1.0;

float rlHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float rlNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(rlHash(i), rlHash(i + vec3(1, 0, 0)), f.x), mix(rlHash(i + vec3(0, 1, 0)), rlHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(rlHash(i + vec3(0, 0, 1)), rlHash(i + vec3(0, 1, 1)), f.x), mix(rlHash(i + vec3(0, 1, 1)), rlHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float rlFbm(vec3 x) { return rlNoise(x) * 0.6 + rlNoise(x * 2.3 + 7.1) * 0.4; }
vec3 rlSat(vec3 c, float s) { float l = rlLum(c); return max(l + (c - l) * s, 0.0); }
vec3 rlLocal(vec3 L) { return vec3(dot(L, vRlX), dot(L, vRlY), dot(L, vRlZ)); }

// How far a point sits inside the cockpit shared by every kart.
float rlTub(vec3 p) {
  vec2 e = abs(p.xz - vec2(0.0, -0.05)) - vec2(0.24, 0.36);
  float inside = 1.0 - smoothstep(-0.02, 0.1, length(max(e, 0.0)) + min(max(e.x, e.y), 0.0));
  return inside * (1.0 - smoothstep(0.38, 0.72, p.y));
}
// Soft shadow of the seated driver, as one upright capsule.
float rlDriver(vec3 p, vec3 L) {
  vec3 a = vec3(0.0, 0.42, 0.14), b = vec3(0.0, 0.98, 0.2);
  vec3 ab = b - a, ao = p - a;
  float ll = dot(ab, ab), ld = dot(ab, L), den = max(ll - ld * ld, 1e-4);
  float s = clamp((dot(ao, ab) - ld * dot(ao, L)) / den, 0.0, 1.0);
  vec3 c = a + ab * s;
  float t = max(dot(c - p, L), 0.0);
  float d = length(p + L * t - c);
  float r = mix(0.2, 0.13, s), w = 0.03 + t * 0.12;
  return mix(1.0, smoothstep(r - w, r + w, d), smoothstep(0.02, 0.12, t));
}
// Visibility of a light in direction L, fitted to rays traced through the Cycles scene. Low on the body,
// light that has to cross the kart is blocked.
float rlVis(vec3 Lw) {
  #ifdef RL_DRIVER
  float v = 0.36 + 0.6 * rlFit;
  #else
  vec3 L = rlLocal(Lw);
  float high = smoothstep(0.3, 0.7, rlP.y);
  float across = saturate(-dot(normalize(rlP.xz + 1e-4), normalize(L.xz + 1e-4)));
  across = across * across * (3.0 - 2.0 * across);
  float v = -0.065 + 0.67 * rlFit - 0.36 * across * (1.0 - high) + 0.25 * high + 0.28 * rlDriver(rlP, L);
  #endif
  // Open, upward bodywork is fully lit; the fit's ceiling is lifted to match.
  v = saturate(v * 1.12);
  return clamp(1.0 - (1.0 - v) * uRlA.z, 0.0, 1.0);
}
vec3 rlTransfer() { return rlTr; }
// Sky over a road of 11% reflectance, as in the Cycles bake.
float rlDome(float up) { float h = 0.5 + 0.5 * up; return h + 0.11 * (1.0 - h); }

// Radiance mirrored by a kart. By day: open sky, a broken band of surroundings and the road.
// At night: a few banks of lamps overhead and the lit road below. sky and lamp are mean radiances.
vec3 rlEnv(vec3 R, float rough, vec3 sky, vec3 lamp, vec3 road, vec3 K) {
  float w = 0.04 + rough * rough * 1.2 + rough * 0.15, az = atan(R.z, R.x);
  vec2 ring = vec2(cos(az), sin(az));
  float ridge = 0.05 + 0.18 * rlNoise(vec3(ring * 2.5, 2.0)) + 0.05 * rlNoise(vec3(ring * 9.0, 5.0));
  float open = smoothstep(ridge - w, ridge + w, R.y), gnd = 1.0 - smoothstep(-w, w, R.y);
  float toK = 0.5 + 0.5 * dot(ring, normalize(K.xz + 1e-4));
  vec3 dome = sky * mix(vec3(1.7), vec3(1.0, 1.1, 1.35), smoothstep(ridge, 0.9, R.y));
  vec3 wall = sky * mix(0.7, 0.35, toK) * (0.75 + 0.5 * rlNoise(vec3(ring * 7.0, 8.0)));
  vec3 day = mix(mix(wall, dome, open), road, gnd);
  // Two broad banks of lamps either side, overhead.
  vec3 r = rlLocal(R);
  float bw = 0.1 + rough * 0.5;
  float bank = (1.0 - smoothstep(0.08, 0.08 + bw, abs(abs(r.x) - 0.45))) * smoothstep(0.25, 0.5, r.y) * 3.0 / (1.0 + rough * 4.0);
  // The lit surroundings of a floodlit track: a soft sheen that rises from the horizon toward the key light.
  float glow = smoothstep(0.0, 0.25 + w, R.y) * (1.0 - smoothstep(0.45, 0.95, R.y)) * mix(0.35, 1.3, toK);
  vec3 night = mix(sky * 0.8, road, gnd) + lamp * (bank + glow * 0.9 + 0.1 * (1.0 - gnd));
  return mix(day, night, rlNight);
}
// Surroundings mirrored away from direct light: open sky or city glow over a dark road, split at the horizon.
float rlSplit(vec3 R, float w) {
  float az = atan(R.z, R.x);
  vec2 ring = vec2(cos(az), sin(az));
  float ridge = 0.05 + 0.25 * rlNoise(vec3(ring * 3.0, 2.0));
  float open = smoothstep(ridge - w, ridge + w, R.y);
  float band = 1.0 - smoothstep(ridge, ridge + 0.55, R.y);
  float gaps = 0.6 + 0.8 * rlNoise(vec3(ring * 5.0, 8.0));
  return mix(0.12, (0.5 + 1.9 * band) * gaps, open);
}
// Holds bright values under a soft ceiling, keeping hue.
vec3 rlKnee(vec3 c, float top) {
  float l = max(rlLum(c), 1e-6), k = top * 0.6;
  float o = l < k ? l : k + (top - k) * (1.0 - exp(-(l - k) / (top - k)));
  return c * (o / l);
}
`;

// Runs once the owner has set albedo, roughness and metalness.
const surface = (o: Required<Omit<PhysicalOpts, 'driver' | 'hints'>>) => /* glsl */ `
rlP = vRlP;
rlRubber = ${o.rubber};
rlInTub = rlTub(rlP);
#ifdef SR_LIT
rlNight = srNight;
#endif
{
  float raw = rlLum(diffuseColor.rgb);
  #ifdef RL_DRIVER
  rlFibre = saturate(${o.fibre});
  rlPaint = saturate(${o.paint});
  float metal = step(0.5, metalnessFactor);
  rlBare = metal;
  vec3 c = rlSat(diffuseColor.rgb, mix(1.0, uRlF.x, 0.8)) * mix(1.0, uRlD.z, 0.5);
  diffuseColor.rgb = mix(c, diffuseColor.rgb, metal);
  roughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.62), rlFibre);
  float cap = 0.55;
  #else
  rlPaint = saturate(${o.paint});
  float metal = step(0.5, metalnessFactor) * (1.0 - step(0.01, rlPaint));
  rlBare = metal;
  if (rlRubber > 0.5) {
    // Used slick rubber: near black, scrubbed in bands around the crown.
    float s = rlNoise(vec3(rlP.x * 22.0, 1.7, 4.1)) * 0.65 + rlNoise(vec3(rlP.x * 60.0, 9.2, 0.3)) * 0.35;
    diffuseColor.rgb = vec3(uRlB.w * (0.85 + 0.35 * s));
    roughnessFactor = 0.5 + 0.15 * s;
    metalnessFactor = 0.0;
  } else {
    // A film of road dust rises from the sill and gathers behind the wheels, streaked along the airflow.
    float amt = (${o.wear}) * uRlB.x;
    float broad = rlFbm(rlP * vec3(3.0, 3.5, 2.0) + 11.0);
    float streak = rlNoise(rlP * vec3(16.0, 22.0, 2.0) + 3.0);
    float low = 1.0 - smoothstep(0.12, 0.5, rlP.y + (broad - 0.5) * 0.2);
    float thrown = smoothstep(0.25, 0.6, abs(rlP.x)) * smoothstep(-0.6, 0.6, rlP.z);
    rlWear = saturate((low * 0.7 + thrown * 0.35 * (0.5 + streak) + (streak - 0.5) * 0.3) * amt);
    vec3 c = rlSat(diffuseColor.rgb, uRlF.x) * mix(1.0, uRlD.z, step(0.01, ${o.wear}));
    c = mix(c, vec3(0.09, 0.085, 0.08), 0.25 * rlWear);
    // Bare metal: steel and alloy, a little dulled and less tinted. Brass and copper keep their colour.
    float mch = 1.0 - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)) / max(max(diffuseColor.r, diffuseColor.g), max(diffuseColor.b, 1e-3));
    vec3 bare = rlSat(diffuseColor.rgb, mix(0.45, 1.0, smoothstep(0.6, 0.8, mch))) * mix(0.85, 0.6, rlNight);
    diffuseColor.rgb = mix(c, bare, metal);
    // Flake paint keeps most of its diffuse colour.
    metalnessFactor = mix(min(metalnessFactor, 0.3), 1.0, metal);
    roughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.6), rlWear * 0.5 * (1.0 - metal));
    roughnessFactor = max(roughnessFactor, 0.26 * metal);
  }
  // No dielectric is brighter than weathered white paint.
  float cap = mix(0.45, 0.7, metal);
  #endif
  if (rlLum(diffuseColor.rgb) > cap * 0.6) diffuseColor.rgb = rlKnee(diffuseColor.rgb, cap);
  #if !defined(RL_DRIVER) && defined(RL_HINTS)
  raw = max(raw, rlRaw);
  #endif
  // White plates and decals get back what the caps took, where there is no glare to hold.
  vec3 dc = diffuseColor.rgb;
  float grey = min(dc.r, min(dc.g, dc.b)) / max(max(dc.r, max(dc.g, dc.b)), 1e-3);
  float white = smoothstep(0.4, 0.6, raw) * smoothstep(0.6, 0.85, grey) * (1.0 - max(max(metal, rlRubber), rlPaint));
  rlBack = mix(1.0, clamp(min(raw, 0.75) / max(rlLum(dc), 0.02), 1.0, 2.2), white);
}`;

const MAT = /* glsl */ `
{
  // Widen highlights on thin and curved parts so they stop sparkling.
  vec3 dn = max(abs(dFdx(normal)), abs(dFdy(normal)));
  float d1 = max(dn.x, max(dn.y, dn.z)), aa = min(d1, 0.35);
  rlThin = smoothstep(0.2, 0.7, d1);
  material.roughness = min(1.0, sqrt(material.roughness * material.roughness + aa * aa));
  if (rlRubber > 0.5) {
    material.specularColor = vec3(0.035); material.specularColorBlended = vec3(0.035); material.specularF90 = 0.6;
  }
  #ifdef RL_DRIVER
  material.specularF90 *= mix(1.0, 0.35, rlFibre);
  #endif
  #ifdef USE_CLEARCOAT
  material.clearcoat = mix(material.clearcoat, saturate(mix(material.clearcoat, 1.0, 0.6 * smoothstep(0.05, 0.3, material.clearcoat)) * uRlB.y), rlPaint) * (1.0 - rlWear * 0.5);
  material.clearcoatRoughness = min(1.0, material.clearcoatRoughness + 0.15 * rlWear + aa * 0.4);
  #endif
}`;

// Openness and bounce fitted to the Cycles bake: the model's own occlusion, the cockpit, the road and the driver.
const set = (ao: string) => /* glsl */ `
{
  float own = max(saturate(${ao}), 0.05);
  rlOwn = own;
  float down = 0.5 - 0.5 * dot(transpose(mat3(viewMatrix)) * normal, vRlY);
  #ifdef RL_DRIVER
  float occ = log(own) - 1.4 * rlInTub;
  rlBounce = max(0.005 + 0.076 * down - 0.006 * rlInTub, 0.0) * (1.0 - 0.7 * rlInTub);
  #else
  float low = 1.0 - smoothstep(0.02, 0.4, rlP.y);
  float near = 1.0 - smoothstep(0.6, 1.5, length((rlP - vec3(0.0, 0.6, 0.15)) / vec3(0.32, 0.45, 0.36)));
  float occ = log(own) * 0.7 - 1.1 * rlInTub - 0.9 * low - 0.35 * near;
  rlBounce = max(0.016 + 0.029 * down - 0.01 * rlInTub, 0.0);
  #endif
  rlFit = clamp(exp(occ), 0.04, 1.0);
  rlOcc = clamp(exp(occ * uRlA.w), 0.04, 1.0);
  rlTr = computeMultiBounceOcclusion(rlOcc, material.diffuseContribution);
}`;

// After the sun, before local lights.
const AFTER_SUN = /* glsl */ `
vec3 rlSunIn = vec3(0.0);
float rlOpen = 1.0;
#ifdef SR_LIT
{
  vec3 L = normalize(srLightDir);
  vec3 full = srLightColor * srLightIntensity;
  rlDay = (1.0 - smoothstep(0.2, 0.8, srNight)) * smoothstep(0.05, 0.25, L.y) * (1.0 - srIndoorMix) * step(0.01, srLightIntensity);
  #if defined(SR_OPEN_SUN) && defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_SUN_LIGHT_SHADOWS > 0 && SUN_LIGHT_CASCADES == 4
  if (rlDay > 0.0) rlOpen = srOpenSun(srWorld, 2.8);
  #endif
  rlSunIn = full * rlOpen * (1.0 - srIndoorMix);
  rlKey = L * rlLum(rlSunIn);
  // The shadow map already holds the coarser part of this occlusion.
  float k = mix(1.0, rlVis(L), 0.5);
  // Steeper falloff away from the sun.
  float nl = saturate(dot(normalize(srWorldN), L));
  float fall = mix(1.0, pow(max(nl, 0.02), uRlD.x - 1.0) * (0.5 + 0.5 * uRlD.x), rlDay);
  reflectedLight.directDiffuse *= k * fall; reflectedLight.directSpecular *= k;
  #ifdef USE_CLEARCOAT
  clearcoatSpecularDirect *= k;
  #endif
  #ifdef USE_SHEEN
  sheenSpecularDirect *= k;
  #endif
}
#endif
`;

export const LIGHT = /* glsl */ `
{
  vec3 tr = rlTransfer();
  float ao = saturate(rlLum(tr)), nv = saturate(dot(geometryNormal, geometryViewDir));
  float so = computeSpecularOcclusion(nv, ao, material.roughness);
  vec2 gain = vec2(1.0);
  float night = 0.0, unit = 1.0, sunny = 0.0;
  #ifdef SR_LIT
  night = srNight;
  sunny = rlDay * rlOpen;
  // In the shade of buildings the scene has already cut the fill, so the fitted losses are made up.
  gain = mix(vec2(1.0, 1.0 + 0.45 * rlDay), uRlA.xy, sunny);
  gain = mix(gain, uRlC.xy, night);
  unit = 1.0 / max(srExposure, 0.05);
  // Under floodlights the camera stops down, so ceilings follow the light that is there.
  unit = mix(unit, max(unit * 1.6, min(rlLum(rlLamp) * RECIPROCAL_PI, 1.5)), night);
  #endif
  #ifdef RL_DRIVER
  gain *= uRlG.y;
  #endif
  mat3 toW = transpose(mat3(viewMatrix));
  vec3 N = toW * geometryNormal, V = toW * geometryViewDir, G = toW * nonPerturbedNormal;
  float up = dot(N, vRlY);
  vec3 K = rlKey / max(length(rlKey), 1e-5);
  vec3 alb = material.diffuseContribution;

  // The scene's sky, reshaped to the falloff of the Cycles dome. Its level and any shade fill are kept.
  vec3 irr = irradiance, top0 = irradiance / max(0.78 + 0.22 * up, 0.3);
  #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
  vec3 raw = getIBLIrradiance(geometryNormal);
  vec3 keep = clamp(irradiance / max(raw, vec3(1e-5)), 0.0, 4.0);
  top0 = getIBLIrradiance(mat3(viewMatrix) * vRlY) * keep;
  #endif
  vec3 dome = top0 * rlDome(up) * 1.1;
  vec3 shape = mix(vec3(1.0), dome / max(irr, vec3(1e-5)), uRlC.w * mix(0.5, 1.0, max(sunny, night)));
  shape = min(shape, vec3(3.0));
  // Relief in the normal map still reads under an even sky.
  #ifdef RL_DRIVER
  float relief = clamp(1.0 + uRlF.y * 1.5 * dot(N - G, normalize(vRlY + K * 0.7)), 0.5, 1.6);
  #else
  float relief = clamp(1.0 + uRlF.y * 0.5 * dot(N - G, normalize(vRlY + K * 0.7)), 0.8, 1.2);
  #endif

  float form = smoothstep(-0.5, 0.9, up);
  // In building shade and on dark stretches at night, form rests on the sky and on spilled light.
  float shade = rlDay * smoothstep(0.3, 0.9, 1.0 - rlOpen);
  float lampL = rlLum(rlLamp) * RECIPROCAL_PI;
  float dark = night * (1.0 - smoothstep(0.12, 0.32, lampL));
  float rlDim = max(shade, dark);
  vec4 dk = mix(uRlH, uRlI, step(shade, dark));
  vec3 skyD = normalize(vRlY + vRlX * 0.55 - vRlZ * 0.35);
  float model = mix(0.72, 1.22, smoothstep(-0.2, 0.95, dot(N, skyD)));
  model *= clamp(1.0 + 1.2 * dot(N - G, skyD), 0.7, 1.4) * mix(1.0, rlOwn * rlOwn * 1.08, 0.5);
  float over = max(1.0 + (mix(0.7, 1.2, form) - 1.0) * uRlC.z * night, 0.2);
  reflectedLight.directDiffuse *= gain.x * over; reflectedLight.directSpecular *= gain.x;

  vec3 sunR = rlSunIn * RECIPROCAL_PI * rlDay;
  // Overlapping lamps add up beyond what any one face receives.
  vec3 lampR = min(rlLamp, vec3(6.0)) * RECIPROCAL_PI * 0.6;
  // Faces turned from the sun look out over sunlit ground.
  float away = 0.5 - 0.5 * dot(normalize(N.xz + 1e-4), normalize(K.xz + 1e-4));
  vec3 bounce = rlBounce * (sunR * mix(0.6, 1.5, away) + lampR) * uRlE.y;
  vec3 cool = mix(vec3(1.0), vec3(0.92, 0.98, 1.1), uRlD.y * rlDay);
  vec3 ind = (reflectedLight.indirectDiffuse * shape * tr * cool + bounce * alb) * relief * gain.y;
  vec3 skyR = top0 * RECIPROCAL_PI;
  // Spill from lit surroundings on a dark stretch, never wholly absent inside a city.
  vec3 spill = mix(vec3(1.0, 0.95, 0.9), rlLamp / max(rlLum(rlLamp), 1e-5), 0.5 * step(1e-3, lampL)) * (0.02 + 0.15 * lampL) * dark;
  if (rlDim > 0.0) {
    #ifdef RL_DRIVER
    ind *= mix(1.0, 0.9 * mix(1.0, model, 0.6 * dk.z), shade);
    ind += alb * spill * 0.6 * dk.w * ao * mix(0.6, 1.2, form);
    #else
    float fm = max(mix(1.0, model, dk.z), 0.2);
    float upw = 1.0 - abs(up);
    // Lacquer deepens in shade and leaves the form to its reflections.
    float sh = fm * dk.w * rlBack * mix(1.0, 1.1, saturate(dk.z)) * mix(1.0, 0.78, rlPaint);
    ind *= mix(vec3(1.0), sh * vec3(1.07, 1.0, 0.92), shade);
    ind = rlSat(ind, mix(1.0, 1.25, shade));
    // Light off the road reaches the lower, upright faces.
    ind += alb * rlLum(skyR) * vec3(1.05, 1.0, 0.95) * 0.35 * upw * mix(ao, rlOwn, 0.5) * shade * dk.w * (1.0 - rlRubber);
    reflectedLight.directDiffuse *= mix(1.0, rlBack, dark);
    vec3 fill = mix(alb, max(alb, vec3(0.06)), 0.5) * rlBack;
    ind += fill * spill * dk.w * mix(ao, rlOwn, 0.5) * fm * mix(0.4, 1.0, upw) * mix(1.0, 1.8, smoothstep(1.1, 1.5, rlBack)) * (1.0 - rlRubber);
    #ifdef RL_HINTS
    // Unlit lenses return a little of the sky through their reflector.
    ind += vec3(1.0, 0.03, 0.02) * rlLum(skyR) * 0.4 * rlLens * shade;
    #endif
    #endif
  }

  // Automotive paint darkens and deepens toward grazing angles.
  float flop = uRlD.w * rlPaint * (1.0 - smoothstep(0.1, 0.85, saturate(dot(G, V))));
  vec3 fl = vec3(1.0 - flop);
  reflectedLight.directDiffuse = rlSat(reflectedLight.directDiffuse * fl, 1.0 + flop * 0.6);
  ind = rlSat(ind * fl, 1.0 + flop * 0.6);

  // Fibres scatter light at grazing angles.
  float rim = pow(1.0 - saturate(dot(G, V)), 3.0) * rlFibre * uRlF.z;
  vec3 fib = (alb * 0.8 + 0.02) * rim;
  ind += fib * (dome * RECIPROCAL_PI * ao + bounce) * gain.y * 0.8;
  reflectedLight.directDiffuse += fib * reflectedLight.directDiffuse / max(alb, vec3(0.03)) * 0.35;
  reflectedLight.indirectDiffuse = ind;

  // Structured reflections in place of the blurred environment.
  vec3 sky = top0 * RECIPROCAL_PI;
  // Away from the lamps, metal and lacquer still mirror the glow of the city.
  vec3 lamp = max(lampR, vec3(0.012, 0.012, 0.013) * night * mix(0.5, 2.0, rlBare)) * uRlG.x * 0.5;
  vec3 road = (sky * 0.8 + sunR * max(K.y, 0.0) + lampR * 0.8) * 0.13;
  vec3 F = EnvironmentBRDF(geometryNormal, geometryViewDir, material.specularColorBlended, material.specularF90, material.roughness);
  float eg = mix(uRlE.w, 1.0, night) * mix(1.0, uRlG.z, rlBare);
  vec3 Rs = reflect(-V, normalize(mix(N, G, 0.85)));
  vec3 env = rlEnv(normalize(mix(Rs, G, material.roughness * material.roughness)), max(material.roughness, 0.15 + rlThin * 0.3), sky, lamp, road, K) * F * eg;
  // Metal in recesses mirrors the lit body around it.
  env = env * mix(so, 1.0, 0.35 * rlBare) + bounce * F * 2.5;
  float mixE = uRlE.x * (1.0 - rlFibre) * mix(1.0, 0.3, smoothstep(0.4, 0.75, material.roughness) * (1.0 - rlBare));
  #ifdef USE_CLEARCOAT
  // The coat carries the reflection of lacquered paint.
  mixE *= 1.0 - rlPaint;
  #endif
  reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular * so, env, mixE) * mix(1.0, gain.y, 0.5);
  vec3 glowR = (sky * 2.0 * shade + spill * 12.0) * dk.y;
  if (rlDim > 0.0) {
    vec3 Rm = reflect(-V, normalize(mix(N, G, 0.6)));
    float glossy = 1.0 - smoothstep(0.35, 0.8, material.roughness);
    vec3 sp = glowR * rlSplit(Rm, 0.04 + material.roughness * 0.3) * F * mix(ao, 1.0, 0.4);
    float share = mix(0.2 * glossy * (1.0 - rlPaint), 1.0, rlBare) * (1.0 - rlFibre) * (1.0 - rlRubber);
    #ifdef RL_DRIVER
    share *= 0.4;
    #endif
    // At night chrome picks out a narrow band above the horizon, so trim glints without outlining the body.
    float glint = smoothstep(0.0, 0.08, Rm.y) * (1.0 - smoothstep(0.15, 0.5, Rm.y)) * mix(0.25, 1.0, smoothstep(0.2, 0.6, nv));
    vec3 spN = rlKnee(glowR * (0.08 + 2.2 * glint) * F * mix(ao, 1.0, 0.3) * share, 0.09);
    reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, sp * 0.65, shade * rlBare * 0.6 * saturate(dk.y)) + sp * share * 0.15 * step(dark, shade) + spN * step(shade, dark);
  }

  if (rlRubber > 0.5) {
    // Rubber stays neutral; the crown carries a soft sheen and the foot sinks toward the road.
    float foot = mix(0.35, 1.0, smoothstep(0.0, 0.3, rlP.y));
    reflectedLight.directDiffuse = rlKnee(rlSat(reflectedLight.directDiffuse, 0.3), 0.035 * unit);
    reflectedLight.indirectDiffuse = rlSat(reflectedLight.indirectDiffuse, 0.3) * foot * 0.8;
    reflectedLight.indirectSpecular = rlKnee(rlSat(reflectedLight.indirectSpecular, 0.3) * foot * uRlF.w * mix(0.4, 1.2, form), 0.02 * unit);
    reflectedLight.directSpecular = rlKnee(rlSat(reflectedLight.directSpecular, 0.3) * uRlF.w, 0.09 * unit);
    if (rlDim > 0.0) {
      // Without a key light the crown still carries a broad sheen of the sky that falls off over the shoulders.
      vec3 g = rlLocal(G);
      float lvl = (rlLum(sky) * 0.04 * shade + rlLum(spill) * 0.1) * dk.x;
      // Scuffing runs around the tyre in soft bands, mottled with picked-up rubber.
      float b1 = rlNoise(vec3(rlP.x * 14.0, 3.1, 7.7)), b2 = rlNoise(vec3(rlP.x * 34.0, 5.3, 1.9));
      float mot = rlNoise(rlP * vec3(30.0, 16.0, 16.0) + 4.0);
      float bands = 0.7 + 0.6 * smoothstep(0.3, 0.7, b1 * 0.5 + b2 * 0.2 + mot * 0.3);
      float crown = 1.0 - smoothstep(0.1, 0.7, abs(g.x));
      vec3 Hh = normalize(V + normalize(vRlY - vRlZ * 1.2 + vRlX * 0.2 * sign(rlP.x)));
      float lobe = pow(saturate(dot(G, Hh)), 12.0);
      float dome2 = smoothstep(-0.3, 0.9, g.y);
      reflectedLight.indirectDiffuse *= mix(1.0, bands * mix(0.75, 1.1, crown), rlDim * 0.8);
      reflectedLight.indirectDiffuse += vec3(lvl * 0.65 * dome2 * dome2 * bands * mix(0.5, 1.0, crown));
      reflectedLight.indirectSpecular += vec3(lvl * 1.6 * lobe * bands * mix(0.4, 1.0, crown));
    }
  }

  // Ceilings in display terms: paint stays below white and glints stay small.
  float top = RL_TOP * unit * mix(uRlB.z, 1.1, night);
  float edge = 1.0 - 0.45 * rlThin;
  vec3 dif = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, held = rlKnee(dif, top);
  // Lift the deepest tones so detail in shade survives the grade.
  float dl = max(rlLum(held), 1e-6), toe = top * 0.05;
  float toeK = mix(uRlE.z, uRlG.w, night);
  #ifndef RL_DRIVER
  toeK *= 1.0 - 0.6 * shade * saturate(dk.z);
  #endif
  float hk = dl / max(rlLum(dif), 1e-6) * (1.0 + toeK * toe / (dl + toe) * 0.8 * (1.0 - 0.7 * rlRubber));
  reflectedLight.directDiffuse *= hk; reflectedLight.indirectDiffuse *= hk;
  reflectedLight.directSpecular = rlKnee(reflectedLight.directSpecular, top * mix(0.9, 1.5, night) * edge);
  reflectedLight.indirectSpecular = rlKnee(reflectedLight.indirectSpecular * edge, top * mix(0.9, 1.3, night));
  #ifdef USE_CLEARCOAT
  {
    vec3 cN = G;
    // Moulded panels are never perfectly flat.
    cN = normalize(cN + (vRlX * rlP.x * 0.25 + vRlZ * rlP.z * 0.12) * rlPaint);
    float cnv = saturate(dot(cN, V)), cso = computeSpecularOcclusion(cnv, ao, material.clearcoatRoughness);
    vec3 cF = EnvironmentBRDF(nonPerturbedNormal, geometryViewDir, vec3(0.045), 1.0, material.clearcoatRoughness);
    vec3 cenv = rlEnv(reflect(-V, cN), max(material.clearcoatRoughness, 0.12 + rlThin * 0.3), sky, lamp, road, K) * cF * mix(cso, 1.0, 0.3) * mix(uRlE.w, 1.0, night);
    vec3 cind = mix(clearcoatSpecularIndirect * cso, cenv, uRlE.x);
    if (rlDim > 0.0) {
      vec3 cR = reflect(-V, normalize(mix(cN, N, 0.8)));
      vec3 csp = glowR * rlSplit(cR, 0.05 + rlThin * 0.2) * cF * 1.5 * mix(cso, 1.0, 0.4);
      cind = mix(cind, csp * 1.2, shade * 0.8 * saturate(dk.y)) + csp * dark * 0.08;
    }
    clearcoatSpecularIndirect = rlKnee(cind * edge, top * mix(1.0, 1.6, night));
    clearcoatSpecularDirect = rlKnee(clearcoatSpecularDirect * gain.x, top * mix(1.1, 1.8, night) * edge);
  }
  #endif
  #ifdef USE_SHEEN
  sheenSpecularDirect *= gain.x; sheenSpecularIndirect *= ao * gain.y;
  #endif
}`;

// Dusk: the sky and lamps the road receives, falling off as over open ground, through the occlusion.
const DUSK = /* glsl */ `
  vec3 dOpen;
  vec3 dE = srDuskSat(srDuskKnee(rlDuskLamps(dP, dN, dOpen) * Q_lamp, Q_knee), Q_lampChroma);
  dOpen = srDuskSat(srDuskKnee(dOpen * Q_lamp, Q_knee), Q_lampChroma);
  vec3 dSky = dS * rlDome(dN.y) * (1.0 - Q_skyYield * saturate(dot(dOpen, SRD_W) / 0.6));
  vec3 dIn = ((dSky * rlTransfer() + rlBounce * uRlE.y * dOpen) * uRlC.y + dE * uRlC.x) * 1.4;
  #ifdef RL_DRIVER
  dIn *= uRlG.y;
  #endif
  float dNv = saturate(dot(geometryNormal, geometryViewDir));
  dIn *= 1.0 - uRlD.w * rlPaint * (1.0 - smoothstep(0.1, 0.85, dNv));
  vec3 dV = normalize(cameraPosition - dP), dR = reflect(-dV, dN);
  float dAo = saturate(rlLum(rlTransfer()));
  vec3 dF = EnvironmentBRDF(geometryNormal, geometryViewDir, material.specularColorBlended, material.specularF90, material.roughness);
  float dKeep = rlNight; rlNight = 0.7;
  vec3 dRoad = (dS + dOpen) * 0.13;
  vec3 dSpec = dF * rlEnv(dR, material.roughness, dS * 0.6, dOpen * 0.5 * uRlG.x, dRoad, vec3(0.0, 1.0, 0.0)) * dAo * SRD0.z * (1.0 - 0.6 * rlFibre);
  #ifdef USE_CLEARCOAT
  dSpec += material.clearcoat * EnvironmentBRDF(geometryNormal, geometryViewDir, vec3(0.05), 1.0, material.clearcoatRoughness)
    * rlEnv(dR, material.clearcoatRoughness, dS * 0.6, dOpen * 0.5 * uRlG.x, dRoad, vec3(0.0, 1.0, 0.0)) * dAo * SRD0.z;
  #endif
  rlNight = dKeep;
  dNew = dAlb * (1.0 - dF) * dIn * SRD0.z + dSpec + dRest;`;

/** Rewrites the shared light loops of this material only. */
export function relight(begin: string, pars: string, late: string) {
  // Firmer edges on the sun shadow the vehicle receives.
  begin = begin.replace('? getSunShadow( sunShadowMap[ i ], sunLightShadow, UNROLLED_LOOP_INDEX ) : 1.0;',
    '? smoothstep(0.25, 0.9, getSunShadow( sunShadowMap[ i ], sunLightShadow, UNROLLED_LOOP_INDEX )) : 1.0;');
  const city = begin.indexOf('{ // citylight');
  if (city >= 0) {
    let c = begin.slice(city);
    c = c.replace('gloss = max(wet,', 'gloss = 0.0 * max(wet,');
    // Lamps behind a face still light the road that bounces onto it.
    c = c.replace('if (NoL < -0.2) continue;', '');
    c = c.replace('accF += rad;', 'if (NoL >= -0.2) accF += rad;\n      if (K.w != 5.0) { rlLamp += rad; rlKey += L * rlLum(rad); rad *= rlVis(L) * mix(1.0, 0.45 + 0.9 * saturate(NoL), saturate(uRlC.z)); }');
    c = c.replace('float cA = max(material.clearcoatRoughness, 0.1);', 'float cA = max(material.clearcoatRoughness, 0.18);');
    c = c.replace('accD += o.rgb * rc;', 'accD += o.rgb * rc * rlLum(rlTransfer()); rlLamp += o.rgb;');
    c = c.replace('float fVis = 1.0;', 'float fVis = mix(rlLum(rlTransfer()), rlVis(fD), min(fC, 1.0)) * mix(1.0, 0.5 + 0.85 * saturate(dot(fN, fD)), saturate(uRlC.z) * min(fC, 1.0)); rlLamp += fRad; rlKey += fL * rlLum(fRad);');
    c = c.replace('if (SRF1.y > 0.0 && fH < 2.5 && fN.y > 0.6) fVis = srFieldKarts(srWorld, fD);', '');
    c = c.replace('if (SRF2.x > 0.5) fK *= 1.0 + 1.6 * smoothstep(0.2, 0.4, fAlb) * fUp;', '');
    c = c.replace('* 0.25 * SRF1.z);', '* 0.25 * SRF1.z * fVis);');
    begin = begin.slice(0, city) + AFTER_SUN + '\n' + c;
  } else begin += AFTER_SUN;
  const a = pars.indexOf('vec3 srDuskLamps('), b = a < 0 ? -1 : pars.indexOf('\n}\n', a);
  const body = /#elif defined\(SRD_BODY\)\n[\s\S]*?(?=#else)/;
  if (b > a && body.test(late)) {
    // One pass gathers both the light on this face and the light open ground would receive.
    const fn = pars.slice(a, b + 3)
      .replace('vec3 srDuskLamps(vec3 p, vec3 n, float wrap, float shade, float spread) {', 'vec3 rlDuskLamps(vec3 p, vec3 n, out vec3 open) { float wrap = 0.0, shade = 0.0, spread = 0.9; vec3 oSum = vec3(0.0), oTop = vec3(0.0);')
      .replace('float recv = mix(nl * 1.2, 1.0 + 1.5 * (dot(n, L) - L.y), up);', 'float inv2 = 1.0 / max(L.y, 0.5); float recv = nl > 0.0 ? nl * inv2 * rlVis(L) : 0.0;')
      .replace('sum += e; top = max(top, e);', 'sum += e; top = max(top, e); vec3 oe = B.rgb * (f * w * max(L.y, 0.0) * inv2 * vert); oSum += oe; oTop = max(oTop, oe);')
      .replace('vec3 res = top + (sum - top) * 0.3;', 'vec3 res = top + (sum - top) * 0.3; open = oTop + (oSum - oTop) * 0.3;');
    pars = pars.slice(0, b + 3) + fn + pars.slice(b + 3);
    late = late.replace(body, () => `#elif defined(SRD_BODY) && defined(STANDARD)${DUSK}\n`);
  }
  return { begin, pars, late };
}

export interface PhysicalOpts {
  /** GLSL expression for the material's own occlusion. */
  ao: string;
  /** The material declares PHYSICAL_PARS and sets its hints. */
  hints?: boolean;
  /** GLSL expressions in 0..1: tyre rubber, how much road film the surface takes, lacquered paint, cloth or fur. */
  rubber?: string;
  wear?: string;
  paint?: string;
  fibre?: string;
  driver?: boolean;
}

/** Light an adopted kart or driver material physically. */
export function physical<M extends THREE.Material>(m: M, { ao, rubber = '0.0', wear = '1.0', paint = '0.0', fibre = '0.0', driver = false, hints = false }: PhysicalOpts): M {
  const id = [ao, rubber, wear, paint, fibre, driver ? 'd' : hints ? 'h' : 'k'].join('').replace(/\W+/g, '');
  patchMaterial(m, { id: `veh-physical-${id}`, order: 50, uniforms: physTune, apply(sh) {
    sh.vertexShader = injectChunk(injectChunk(sh.vertexShader, 'common', VARY), 'project_vertex', VERT);
    let f = injectChunk(sh.fragmentShader, 'lights_physical_pars_fragment', `${driver ? '#define RL_DRIVER\n' : hints ? '#define RL_HINTS\n' : ''}#define RL_TOP 0.8\n${PARS}`);
    f = injectChunk(f, 'lights_physical_fragment', surface({ ao, rubber, wear, paint, fibre }), 'before');
    f = injectChunk(f, 'lights_fragment_begin', MAT + set(ao), 'before');
    sh.fragmentShader = injectChunk(f, 'aomap_fragment', LIGHT);
  } });
  // Last, so other patches still find the standard includes.
  return patchMaterial(m, { id: 'veh-physical-light', order: 1000, apply(sh) {
    const C = THREE.ShaderChunk as unknown as Record<string, string>;
    const r = relight(C.lights_fragment_begin, C.clipping_planes_pars_fragment, C.opaque_fragment);
    sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_pars_fragment>', () => r.pars)
      .replace('#include <lights_fragment_begin>', () => r.begin).replace('#include <lights_fragment_end>', () => C.lights_fragment_end).replace('#include <opaque_fragment>', () => r.late);
    sh.fragmentShader = trimPhysical(sh.fragmentShader);
  } });
}
