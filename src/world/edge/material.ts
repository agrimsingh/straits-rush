// Three programs cover every prop: an opaque surface, a blended layer for mesh fencing and contact shade,
// and an additive layer for distant lamp glare.
import * as THREE from 'three';
import { bindSharedUniforms, fogGlsl } from '../../render/lighting/shared';
import { pbrGlsl } from '../../render/materials/pbr/glsl';
import { pbrUniforms } from '../../render/materials/pbr/store';

export interface EdgeUniforms {
  uTime: { value: number };
  uNight: { value: number };
  /** 1 / exposure. */
  uInv: { value: number };
  uAtlas: { value: THREE.Texture };
  uMacro: { value: THREE.Texture };
  uGrain: { value: THREE.Texture };
  [k: string]: THREE.IUniform;
}

// Scan and strength per surface kind, in the order of K.
const SCANS: [string, number][] = [
  ['PAINT', 0.3], ['CONCRETE_BARRIER', 1.0], ['BRUSHED_METAL', 0.7], ['PAINTED_METAL', 0.7], ['CONCRETE_FLOOR', 0.5], ['TIMBER_GRAIN', 1.0],
  ['FABRIC', 0.9], ['PAINT', 0.5], ['PAINT', 0.2], ['PAINT', 0.15], ['PAINT', 0.2], ['PAINT', 0.4], ['PAINT', 0.3],
  ['', 0], ['', 0], ['', 0], ['', 0], ['PAINTED_METAL', 0.6], ['PAINT', 0.3],
];

const BLINK = /* glsl */ `
float eFlash(float t, float ph) { float f = fract(t * 1.1 + ph); return smoothstep(0.0, 0.06, f) * (1.0 - smoothstep(0.42, 0.55, f)); }
float eSpin(float t, float ph) { return 0.25 + 0.75 * pow(0.5 + 0.5 * sin((t * 1.6 + ph) * 6.2832), 3.0); }
float eChase(float t, float x) { float f = fract(t * 0.9) * 1.5; float u = clamp((1.0 - x) / 2.0, 0.0, 1.0); return step(u, f) * step(f, 1.3); }
`;

const VHEAD = /* glsl */ `
attribute vec2 aUv; attribute vec4 aCol; attribute vec4 aSurf;
varying vec2 vEUv; varying vec4 vECol; varying vec4 vESurf; varying vec4 vELoc; varying float vEUp; varying vec2 vEW;
`;
const VERT = /* glsl */ `
{
  vec4 tint = vec4(1.0); vec3 wn = objectNormal;
#ifdef USE_BATCHING
  wn = mat3(batchingMatrix) * objectNormal;
#endif
#ifdef USE_BATCHING_COLOR
  tint = getBatchingColor(getIndirectIndex(gl_DrawID));
#endif
  float code = aSurf.z, t = step(31.5, code);
  vECol = vec4(aCol.rgb * mix(vec3(1.0), tint.rgb, t), aCol.a);
  vESurf = vec4(aSurf.xy, code - 32.0 * t, aSurf.w);
  vEUv = aUv; vELoc = vec4(position, tint.a); vEUp = normalize(wn).y;
  vec4 wp = vec4(position, 1.0);
#ifdef USE_BATCHING
  wp = batchingMatrix * wp;
#endif
  vEW = vec2(wp.x + wp.z, wp.y);
}
`;

const HEAD = /* glsl */ `
uniform float uTime, uNight, uInv; uniform sampler2D uAtlas, uMacro, uGrain;
varying vec2 vEUv; varying vec4 vECol; varying vec4 vESurf; varying vec4 vELoc; varying float vEUp; varying vec2 vEW;
const int E_SCAN[19] = int[19](${SCANS.map(([s]) => (s ? `PBR_${s}` : '-1')).join(', ')});
const float E_K[19] = float[19](${SCANS.map(([, k]) => k.toFixed(2)).join(', ')});
${BLINK}
float eBand(float x, float duty, float w) { float f = fract(x); return smoothstep(0.0, w, f) * (1.0 - smoothstep(duty, duty + w, f)); }
`;

const SURF = /* glsl */ `
vec2 eBmp = vec2(0.0); float eAO = vECol.a, eRetro = 0.0;
vec2 eM = vEUv + vec2(vELoc.w * 37.0, vELoc.w * 11.0);
vec2 eGx = dFdx(vEUv), eGy = dFdy(vEUv);
{
  int id = clamp(int(vESurf.z + 0.5), 0, 18);
  vec3 alb = vECol.rgb; float rgh = vESurf.x, met = vESurf.y, glow = vESurf.w, ph = vELoc.w;
  bool printed = id == 9 || id == 10;
  vec2 p = printed ? vELoc.xy + vec2(ph * 37.0, ph * 11.0) : eM;
  vec2 lx = dFdx(vELoc.xy), ly = dFdy(vELoc.xy);
  if (printed) { eGx = lx; eGy = ly; }
  float fw = max(length(eGx), length(eGy)) + 1e-4;
  float near = 1.0 - smoothstep(0.01, 0.06, fw);
  vec4 art = textureGrad(uAtlas, vEUv, dFdx(vEUv), dFdy(vEUv));
  vec4 mac = textureGrad(uMacro, p / 5.0, eGx / 5.0, eGy / 5.0);
  vec4 fine = textureGrad(uMacro, p / 1.3 + 0.37, eGx / 1.3, eGy / 1.3);
  vec4 gr = textureGrad(uGrain, p / 0.7, eGx / 0.7, eGy / 0.7);
  float vary = fract(ph * 7.31);

  if (printed) alb *= art.rgb * (id == 9 ? 1.0 : 0.9);
  if (id == 11 || id == 12) {
    float per = id == 11 ? 0.24 : 0.5;
    float s = mix(0.5, eBand((vEUv.x + vEUv.y) / per, 0.5, clamp(fw / per * 1.5, 0.01, 0.5)), 1.0 - smoothstep(0.1, 0.4, fw / per));
    alb = mix(id == 11 ? vec3(0.02) : vec3(0.62, 0.6, 0.57), alb, s);
    eRetro = id == 12 ? 0.6 : 0.25;
  }
  if (id == 8) eRetro = 1.0;
  if (id == 9) eRetro = 0.8;
  if (id == 17) {
    // Pressed ribs of sheet hoarding where they are not modelled.
    float f = fract(vELoc.x / 0.4), s = (smoothstep(0.25, 0.35, f) - smoothstep(0.35, 0.45, f)) - (smoothstep(0.65, 0.75, f) - smoothstep(0.75, 0.85, f));
    eBmp.x += s * 0.5 * (1.0 - smoothstep(0.03, 0.12, fw));
    alb *= 1.0 - 0.06 * smoothstep(0.3, 0.7, f) * (1.0 - smoothstep(0.05, 0.2, fw));
  }
  if (E_SCAN[id] >= 0) {
    float k = E_K[id];
    PbrSample s = pbrSample(E_SCAN[id], p, eGx, eGy);
    pbrApply(s, k, 1.0, alb, rgh, met);
    eBmp += s.normal * k; eAO *= mix(1.0, s.ao, k);
    // Fallback grain while scans are absent.
    float fb = (1.0 - pbrReady()) * k * near;
    alb *= 1.0 + (gr.r - 0.5) * 0.5 * fb; eBmp += (gr.gb - 0.5) * 0.8 * fb;

    float soft = printed && id == 9 ? 0.15 : id == 18 || id == 10 ? 0.45 : 1.0;
    alb *= (id == 10 ? 1.0 : id == 18 ? 0.97 + 0.05 * vary : 0.93 + 0.12 * vary) * (1.0 + ((mac.r - 0.5) * 0.22 + (fine.a - 0.5) * 0.14) * soft);
    rgh += ((mac.a - 0.5) * 0.3 + (fine.r - 0.5) * 0.2) * soft + (vary - 0.5) * 0.08;
    // Sun-faded pigment.
    alb = mix(vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))), alb, id == 9 ? 1.0 : id == 10 ? 0.95 : 0.9 + 0.08 * vary);
    float h = vELoc.y;
    if (id == 7) {
      float wet = 1.0 - smoothstep(0.02, 0.22 + mac.a * 0.12, h);
      alb = mix(alb, alb * vec3(0.42, 0.45, 0.3), wet * 0.85); rgh = mix(rgh, 0.3, wet);
    } else {
      float upright = 1.0 - smoothstep(0.6, 0.9, abs(vEUp));
      // Road splash at the foot and rain runs down upright faces.
      float splash = (1.0 - smoothstep(0.0, 0.25 + 0.45 * mac.a + 0.15 * fine.a, h)) * (id == 9 ? 0.0 : 1.0);
      // Streaks gather in patches along a run, so neighbouring panels differ.
      float patchy = smoothstep(0.45, 0.75, textureLod(uMacro, vEW / vec2(23.0, 40.0), 0.0).r);
      float runs = smoothstep(0.55, 0.9, mac.g) * upright * (id == 1 || id == 3 || id == 17 ? 1.0 : id == 18 || id == 10 ? 0.8 : 0.4) * mix(0.15, 1.2, patchy);
      float dirt = clamp(splash * (id == 18 || id == 10 ? 0.3 : 0.45) * mix(0.6, 1.2, patchy) + runs * 0.16 * (id == 18 || id == 10 ? 0.8 : soft), 0.0, 0.7);
      alb = mix(alb, alb * vec3(0.55, 0.5, 0.44) + vec3(0.012, 0.01, 0.008), dirt);
      rgh = mix(rgh, 0.9, dirt * 0.7); met *= 1.0 - dirt * 0.6;
      eAO *= mix(0.72, 1.0, smoothstep(-0.05, 0.5, h));
      // Scuffs on plastic and paint at bumper height.
      if (id == 0 || id == 3 || id == 1) {
        float sc = smoothstep(0.72, 0.85, fine.g * 0.6 + mac.a * 0.5) * smoothstep(0.15, 0.3, h) * (1.0 - smoothstep(0.6, 0.9, h)) * upright;
        alb = mix(alb, vec3(0.05), sc * 0.35 * near);
      }
      float dust = smoothstep(0.7, 0.95, vEUp) * smoothstep(0.3, 0.8, mac.a);
      alb = mix(alb, vec3(0.24, 0.22, 0.19), dust * 0.22); rgh += dust * 0.1;
    }
  }
  vec3 em = vec3(0.0);
  if (id >= 13 && id <= 16) {
    float on = id == 13 ? eFlash(uTime, ph) : id == 14 ? eSpin(uTime, ph) : id == 16 ? eChase(uTime, vELoc.x) : 1.0;
    float day = id == 15 ? uNight : mix(0.55, 1.0, uNight);
    em = alb * glow * on * day;
    alb *= 0.45;
  }
  diffuseColor.rgb = alb; roughnessFactor = clamp(rgh, 0.08, 1.0); metalnessFactor = met;
  totalEmissiveRadiance = em * uInv;
}
`;

const NORMAL = /* glsl */ `
normal = pbrPerturb(normal, dFdx(-vViewPosition), dFdy(-vViewPosition), eGx, eGy, eBmp);
#ifdef SR_LIT
srAO *= eAO; srPuddleMask = 0.0;
#endif
`;
const LIGHT = /* glsl */ `
{
#ifndef SR_LIT
  reflectedLight.indirectDiffuse *= eAO; reflectedLight.indirectSpecular *= eAO;
#endif
  // Retro-reflective sheeting returns the viewer's headlamps.
  float d = length(vViewPosition);
  float facing = clamp(dot(normal, vViewPosition / d), 0.0, 1.0);
  float back = eRetro * uNight * (0.12 + 0.8 * facing * facing * (1.0 - smoothstep(15.0, 110.0, d)));
  // A little ambient spill keeps silhouettes readable away from street lamps.
  float fill = 0.14 * uNight * eAO;
  reflectedLight.indirectDiffuse += material.diffuseContribution * (back + fill) * 0.32 * uInv;
}
`;

export function surfaceMaterial(u: EdgeUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.7 });
  m.name = 'edge-surface';
  m.userData.pbr = 'own';
  m.defines = { SR_SIMPLE_WET: '' };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, pbrUniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VHEAD}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${pbrGlsl}\n${HEAD}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${SURF}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${NORMAL}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${LIGHT}`);
  };
  m.customProgramCacheKey = () => 'edge-surface-1';
  return m;
}

/** Blended layer. aK.x: 0 contact shade, 1 chain-link mesh, 2 water ring. */
export function layerMaterial(u: EdgeUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.name = 'edge-layer'; m.forceSinglePass = true;
  m.userData.pbr = 'own';
  m.defines = { SR_NO_DIRECT: '' };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aK; varying vec4 vK; varying vec2 vL;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvK = aK; vL = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime, uNight; varying vec4 vK; varying vec2 vL;')
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float d = length(vViewPosition);
  if (vK.x < 0.5) {
    vec2 q = max(abs(vL) * vK.yz - (vK.yz - 0.6), 0.0) / 0.6;
    float a = 1.0 - clamp(length(q), 0.0, 1.0);
    diffuseColor = vec4(0.0, 0.0, 0.0, a * a * vK.w * (1.0 - smoothstep(40.0, 90.0, d)));
  } else if (vK.x < 1.5) {
    vec2 g = vec2(vL.x + vL.y, vL.x - vL.y) / 0.09;
    vec2 w = fwidth(g), e = abs(fract(g) - 0.5);
    vec2 l = 1.0 - smoothstep(vec2(0.04), vec2(0.04) + w, 0.5 - e);
    float avg = 0.16;
    float a = mix(max(l.x, l.y) * 0.9, avg, smoothstep(0.15, 0.6, max(w.x, w.y)));
    diffuseColor = vec4(0.05, 0.1, 0.065, a * (1.0 - smoothstep(180.0, 260.0, d)));
  } else {
    float r = length(vL);
    float ring = smoothstep(0.45, 0.55, r) * (1.0 - smoothstep(0.55, 1.0, r));
    float rip = 0.5 + 0.5 * sin(r * 22.0 - uTime * 2.0 + vK.y * 6.0);
    diffuseColor = vec4(0.5, 0.52, 0.5, ring * (0.12 + 0.18 * rip) * (1.0 - smoothstep(60.0, 140.0, d)));
  }
}`);
  };
  m.customProgramCacheKey = () => 'edge-layer-1';
  return m;
}

/** Camera-facing glare. aG: corner xy, phase, mode. */
export function glareMaterial(u: EdgeUniforms): THREE.ShaderMaterial {
  const fog = fogGlsl();
  const tr = fog.includes('srFogTransmittance') ? '(srBound ? srFogTransmittance(vW) : 1.0)' : '1.0';
  return new THREE.ShaderMaterial({
    uniforms: bindSharedUniforms({ uTime: u.uTime, uNight: u.uNight, uInv: u.uInv }),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: /* glsl */ `
attribute vec4 aG; uniform float uTime, uNight; varying vec2 vC; varying vec3 vE; varying vec3 vW;
${BLINK}
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = -mv.z, mode = aG.w;
  float on = mode < 0.5 ? eFlash(uTime, aG.z) : mode < 1.5 ? eSpin(uTime, aG.z) : mode < 2.5 ? eChase(uTime, 0.0) : 1.0;
  vec3 col = mode > 2.5 ? vec3(1.0, 0.85, 0.65) : vec3(1.0, 0.42, 0.05);
  float k = (mode > 2.5 ? uNight * 0.7 : uNight) * on;
  float size = max(0.35, d * 0.006);
  k *= mix(1.0, 0.45, smoothstep(100.0, 600.0, d)) * smoothstep(2.0, 8.0, d);
  mv.xyz *= 1.0 - min(0.5, 0.4 / max(d, 0.1)); mv.xy += aG.xy * size * step(0.001, k);
  vC = aG.xy; vE = col * k; vW = position;
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: /* glsl */ `
${fog}
uniform float uInv; varying vec2 vC; varying vec3 vE; varying vec3 vW;
void main() {
  float r = length(vC); if (r > 1.0) discard;
  float a = exp(-r * r * 18.0) * 2.5 + (1.0 - r) * (1.0 - r) * 0.35;
  gl_FragColor = vec4(vE * a * uInv * ${tr}, 1.0);
}`,
  });
}
