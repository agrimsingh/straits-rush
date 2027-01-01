/** Shading of the replanted trees from the light baked into their vertices. */
import * as THREE from 'three';
import { bindSharedUniforms, fogGlsl } from '../../../render/lighting/shared';
import { TONE_GLSL, type Tone } from '../../../render/lighting/photo/shade/tone';

/** Levels are display-linear luminance. */
export interface Look {
  /** Sky and city glow. */ amb: number;
  /** Floodlight at unit irradiance. */ flood: number;
  /** Bounce off the lit road. */ bounce: number;
  /** Contrast of the floodlight across the crown. */ gamma: number;
  /** Bark against foliage. */ bark: number;
  /** Strength of the texture's own light and shade. */ detail: number;
  sat: number;
  /** Warmth of the lit foliage. */ warm: number;
}

export const LOOKS: Record<string, Look> = {
  deep: { amb: 0.007, flood: 0.12, bounce: 0.008, gamma: 1.8, bark: 0.6, detail: 0.9, sat: 1.15, warm: 0 },
};

// One program serves bark and foliage alike; uniforms pick the surface and bark drops its back faces itself.
const vert = /* glsl */ `
${fogGlsl()}
${TONE_GLSL}
attribute vec4 nbL; // flood / 4, sky, bounce / 2, tone / 2
attribute vec4 nbM; // hue, sway, site gain / 2, phase
uniform vec4 nbK; // amb, flood, bounce, gamma
uniform vec4 nbT; // bark, detail, sat, warm
uniform vec4 nbTime;
uniform vec4 nbWood; // bark tint, 1 for bark
uniform vec3 nbLo; uniform vec3 nbSpan; uniform vec4 nbUv; // ranges of the 16-bit position and uv
varying vec2 vU; varying vec3 vC; varying vec4 vFog;
void main() {
  vec3 w = nbLo + position * nbSpan;
  float ph = nbM.w * 6.2832 + w.x * 0.21 + w.z * 0.17;
  w.xz += vec2(sin(nbTime.x * 1.3 + ph), cos(nbTime.x * 1.05 + ph * 1.3)) * nbM.y * nbTime.y;
  float fl = pow(nbL.x * 4.0, nbK.w) * nbM.z * 2.0, sky = nbL.y, bo = nbL.z * 2.0 * nbM.z * 2.0, tone = nbL.w * 2.0;
  // Soft shoulder so foliage right beside a lamp keeps its detail.
  float lit = nbK.y * fl; lit = lit / (1.0 + lit * 2.2);
  float amb = nbK.x * (0.25 + 1.1 * sky), b = nbK.z * bo;
  vec3 c;
  if (nbWood.w > 0.5) {
    c = nbWood.rgb * (amb * 1.1 + lit * nbT.x + b * nbT.x * 1.4);
  } else {
    float h = nbM.x * 2.0 - 1.0 + nbT.w;
    vec3 drift = vec3(1.0 + 0.13 * h, 1.0, 1.0 - 0.15 * h);
    vec3 lo = mix(vec3(1.0), vec3(0.76, 1.12, 0.62) * drift, nbT.z), hi = mix(vec3(1.0), vec3(0.8, 1.12, 0.56) * drift, nbT.z);
    c = lo * amb + hi * (lit + b);
  }
  vC = psUntone(c * tone) * psToneD.y;
  vU = nbUv.xy + uv * nbUv.zw;
  vFog.rgb = srApplyFog(vec3(0.0), w); vFog.a = srApplyFog(vec3(1.0), w).g - vFog.g;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;

const frag = /* glsl */ `
uniform sampler2D nbMap; uniform vec4 nbT; uniform vec3 nbMean;
uniform vec4 nbSurf; // 1 for bark, own colour, contrast (0 follows nbT.y), second reading
varying vec2 vU; varying vec3 vC; varying vec4 vFog;
void main() {
  vec4 t = texture2D(nbMap, vU);
  if (nbSurf.x > 0.5 ? !gl_FrontFacing : t.a < 0.5) discard;
  const vec3 W = vec3(0.2126, 0.7152, 0.0722);
  float mean = dot(nbMean, W);
  vec3 r = t.rgb / nbMean;
  float l = dot(t.rgb, W) / mean;
  // Keep a little of each leaf's own colour.
  vec3 d = mix(vec3(l), r, nbSurf.y);
  if (nbSurf.w > 0.5) {
    // A second, coarser reading of the same bark breaks up the repeat.
    float m = dot(texture2D(nbMap, vU * vec2(1.0, 0.37) + vec2(0.31, 0.0)).rgb, W) / mean;
    d = clamp(d * (0.8 + 0.2 * clamp(m, 0.4, 1.8)), 0.0, 2.2);
  } else {
    d = pow(clamp(d, 0.0, 3.0), vec3(nbSurf.z > 0.0 ? nbSurf.z : nbT.y));
  }
  gl_FragColor = vec4(vC * d * vFog.a + vFog.rgb, 1.0);
}`;

export function materials(tone: Tone) {
  const U = { nbK: { value: new THREE.Vector4() }, nbT: { value: new THREE.Vector4() }, nbTime: { value: new THREE.Vector4(0, 0.07, 0, 0) } };
  const made: THREE.ShaderMaterial[] = [];
  return {
    U,
    set(l: Look) { U.nbK.value.set(l.amb, l.flood, l.bounce, l.gamma); U.nbT.value.set(l.bark, l.detail, l.sat, l.warm); },
    make(map: THREE.Texture, mean: [number, number, number], wood: boolean, grain = false) {
      const tint = grain ? new THREE.Vector4(1.02, 0.86, 0.78, 1) : new THREE.Vector4(1.28, 0.94, 0.86, wood ? 1 : 0);
      const surf = grain ? new THREE.Vector4(1, 0.3, 1, 1) : wood ? new THREE.Vector4(1, 0.2, 1.5, 0) : new THREE.Vector4(0, 0.2, 0, 0);
      const m = new THREE.ShaderMaterial({
        name: wood ? 'nightform-b-bark' : 'nightform-b-leaf',
        uniforms: bindSharedUniforms({ ...tone.uniforms, ...U, nbMap: { value: map }, nbMean: { value: new THREE.Vector3(...mean) }, nbWood: { value: tint }, nbSurf: { value: surf },
          nbLo: { value: new THREE.Vector3() }, nbSpan: { value: new THREE.Vector3(1, 1, 1) }, nbUv: { value: new THREE.Vector4(0, 0, 1, 1) } }),
        vertexShader: vert, fragmentShader: frag, side: THREE.DoubleSide,
      });
      made.push(m);
      return m;
    },
    dispose() { made.forEach((m) => m.dispose()); },
  };
}
