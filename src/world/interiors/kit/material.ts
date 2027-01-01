import * as THREE from 'three';
import { extendMaterial, inject } from '../../../render/lighting/shared';

/** Shared lighting knobs for one venue. */
export interface VenueLight {
  uLamp: THREE.IUniform<THREE.Vector3>;
  uLamp2: THREE.IUniform<THREE.Vector3>;
  uBounce: THREE.IUniform<THREE.Vector3>;
  /** x: daylight bounce gain, y: emissive gain, z: night compensation, w: wetness outdoors. */
  uGain: THREE.IUniform<THREE.Vector4>;
}

export function venueLight(lamp = [1, 0.86, 0.68], lamp2 = [0.92, 0.97, 1.05], bounce = [1, 0.92, 0.82], gain = [1, 1, 0.85, 1]): VenueLight {
  return {
    uLamp: { value: new THREE.Vector3(...(lamp as [number, number, number])) },
    uLamp2: { value: new THREE.Vector3(...(lamp2 as [number, number, number])) },
    uBounce: { value: new THREE.Vector3(...(bounce as [number, number, number])) },
    uGain: { value: new THREE.Vector4(...(gain as [number, number, number, number])) },
  };
}

const PARS = /* glsl */ `
varying vec4 vSurf; varying vec4 vLight; varying vec2 vTx;
uniform vec3 uLamp, uLamp2, uBounce; uniform vec4 uGain;
float iHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float iNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(iHash(i), iHash(i + vec2(1, 0)), f.x), mix(iHash(i + vec2(0, 1)), iHash(i + vec2(1, 1)), f.x), f.y); }
float iFbm(vec2 p) { return iNoise(p) * 0.55 + iNoise(p * 2.3 + 7.1) * 0.3 + iNoise(p * 5.1 + 3.3) * 0.15; }
vec3 iBump(vec3 v, vec3 n, float h, float fd) {
  vec3 px = dFdx(v), py = dFdy(v); float hx = dFdx(h), hy = dFdy(h);
  vec3 r1 = cross(py, n), r2 = cross(n, px); float det = dot(px, r1) * fd;
  vec3 g = sign(det) * (hx * r1 + hy * r2);
  return normalize(abs(det) * n - g);
}`;

const SURF = /* glsl */ `
int pat = int(vSurf.w * 31.875 + 0.5);
roughnessFactor = vSurf.x; metalnessFactor = vSurf.y;
vec3 alb = diffuseColor.rgb; float hgt = 0.0;
vec2 tx = vTx; float fw = max(length(fwidth(tx)), 1e-5);
float fade = 1.0 - smoothstep(0.004, 0.03, fw);
if (pat == 1) { float n = iNoise(tx * 9.0) * 0.6 + iNoise(tx * 47.0) * 0.4; alb *= 0.9 + 0.2 * n; roughnessFactor += (n - 0.5) * 0.15; }
else if (pat == 2 || pat == 3) {
  float sz = pat == 2 ? 0.3 : 0.2; vec2 g = tx / sz, id = floor(g), f = abs(fract(g) - 0.5);
  float e = (0.5 - max(f.x, f.y)) * sz, aa = fw * 0.8;
  float grout = 1.0 - smoothstep(0.003 - aa, 0.003 + aa, e);
  grout *= 1.0 - smoothstep(0.01, 0.08, fw) * 0.8;
  float rnd = iHash(id), grime = iFbm(tx * 0.7), speck = iNoise(tx * 60.0);
  alb *= (0.93 + 0.12 * rnd) * (pat == 2 ? 0.82 + 0.3 * grime : 0.97 + 0.05 * grime) * (0.97 + 0.06 * speck * fade);
  alb = mix(alb, pat == 2 ? vec3(0.16, 0.13, 0.1) : alb * 0.6, grout * 0.75);
  roughnessFactor = mix(roughnessFactor * (0.7 + 0.8 * grime + 0.2 * rnd), 0.9, grout);
  hgt = -grout * 0.0015 + rnd * 0.0008 * fade;
} else if (pat == 4 || pat == 5) {
  float per = pat == 4 ? 0.076 : 0.075, c = per > fw * 2.5 ? 1.0 : max(0.0, per / (fw * 2.5) - 0.5);
  float w = pat == 4 ? sin(tx.x / per * 6.2832) : (abs(fract(tx.y / per) - 0.5) * 4.0 - 1.0);
  hgt = w * (pat == 4 ? 0.008 : 0.006) * c;
  float st = iFbm(vec2(tx.x * 1.3, tx.y * 0.25));
  alb *= (1.0 + w * 0.07 * c) * (pat == 4 ? 0.78 + 0.4 * st : 0.93 + 0.1 * st);
} else if (pat == 6) { float n = iNoise(vec2(tx.x * 3.0, tx.y * 300.0)); float s2 = iNoise(tx * 6.0); roughnessFactor *= 0.75 + 0.5 * s2 + 0.2 * n * fade; alb *= 0.95 + 0.08 * n; }
else if (pat == 7) { float n = iFbm(vec2(tx.x * 2.0, tx.y * 40.0)); alb *= 0.7 + 0.55 * n; hgt = n * 0.001 * fade; }
else if (pat == 8) { float n = iFbm(tx * 1.2), st = iFbm(vec2(tx.x * 4.0, tx.y * 0.5)); alb *= (0.88 + 0.18 * n) * (0.93 + 0.1 * st); hgt = iNoise(tx * 30.0) * 0.0012 * fade; }
else if (pat == 9) { float w = smoothstep(0.0, 0.15, fract(tx.y / 0.12)) ; alb *= 0.6 + 0.4 * w; hgt = w * 0.01; }
diffuseColor.rgb = alb;
roughnessFactor = clamp(roughnessFactor, 0.05, 1.0);
normal = iBump(-vViewPosition, normal, hgt, faceDirection);
float comp = mix(1.0, 1.0 / max(srExposure, 0.5), uGain.z);
totalEmissiveRadiance += alb * vSurf.z * 7.97 * uGain.y * comp;
vec3 wN = inverseTransformDirection(normal, viewMatrix);
float dirK = 0.62 + 0.55 * wN.y + 0.12 * wN.x - 0.12 * max(-wN.y, 0.0);
float ao = vLight.y;
srSkyVis = vLight.x * ao;
float skyL = dot(srSkyColor, vec3(0.3, 0.5, 0.2));
vec3 skyN = mix(vec3(skyL), srSkyColor, 0.35);
vec3 lampC = mix(uLamp, uLamp2, vLight.w);
srLocalIrradiance = (lampC * vLight.z * 2.55 * dirK * comp + skyN * uBounce * uGain.x * (1.0 - vLight.x) * (0.8 + 0.2 * wN.y)) * ao;
srWetMask = uGain.w * smoothstep(0.8, 1.0, vLight.x); srPuddleMask = 0.0;`;

/**
 * One material for all baked interior geometry. `map` multiplies albedo and emission (signage atlases).
 * `extra` GLSL runs with `alb`, `tx`, `fw`, `hgt` and `roughnessFactor` in scope.
 */
export function interiorMaterial(light: VenueLight, o: { map?: THREE.Texture; id?: string; extra?: string; pars?: string; vertex?: string; vertexPars?: string; side?: THREE.Side } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: o.map ?? null, roughness: 1, metalness: 0, side: o.side ?? THREE.FrontSide });
  return extendMaterial(m, {
    id: 'interior-' + (o.id ?? 'base'), uniforms: light as unknown as Record<string, THREE.IUniform>,
    apply(sh) {
      sh.vertexShader = `attribute vec4 aSurf; attribute vec4 aLight; varying vec4 vSurf; varying vec4 vLight; varying vec2 vTx; ${o.vertexPars ?? ''}\n` +
        inject(sh.vertexShader, 'begin_vertex', `vSurf = aSurf; vLight = aLight; vTx = uv; ${o.vertex ?? ''}`);
      sh.fragmentShader = inject(sh.fragmentShader, 'common', PARS + (o.pars ?? ''));
      sh.fragmentShader = inject(sh.fragmentShader, 'lights_physical_fragment', SURF.replace('diffuseColor.rgb = alb;', (o.extra ?? '') + '\ndiffuseColor.rgb = alb;'), 'before');
    },
  });
}
