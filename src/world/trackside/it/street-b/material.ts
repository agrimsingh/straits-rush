// One lit material for every module of the kit, and a soft contact shadow.
import * as THREE from 'three';
import { extendMaterial } from '../../../../render/lighting/shared';
import type { Rect } from './kit';

const PARS = /* glsl */ `
uniform sampler2D kAtlas; uniform vec4 kWear; uniform vec4 kTune;
varying vec2 vKUv; varying vec4 vKCol; varying vec4 vKMat; varying vec3 vKW;
vec3 kMask(vec2 p, vec2 dx, vec2 dy) {
  vec2 sz = kWear.zw - kWear.xy;
  // The atlas is decoded as sRGB; bring the masks back to their stored range.
  return pow(textureGrad(kAtlas, kWear.xy + fract(p) * sz, dx * sz, dy * sz).rgb, vec3(0.4545));
}
`;

const BODY = /* glsl */ `
{
  int code = int(vKMat.x + 0.5); bool printed = code >= 16; int kind = printed ? code - 16 : code;
  float rgh = vKMat.y / 255.0, met = vKMat.z / 255.0, foot = vKMat.w / 50.0, ao = vKCol.a;
  vec3 alb = pow(vKCol.rgb, vec3(2.2));
  vec2 dx = dFdx(vKUv), dy = dFdy(vKUv);
  vec3 wdx = dFdx(vKW), wdy = dFdy(vKW);
  // Wear coordinates in metres: along the surface and up it.
  vec2 wp = printed ? vec2(vKW.x + vKW.z, vKW.y + vKW.z * 0.37) : vKUv;
  vec2 wdx2 = printed ? vec2(wdx.x + wdx.z, wdx.y) : dx, wdy2 = printed ? vec2(wdy.x + wdy.z, wdy.y) : dy;
  const float S1 = 0.42, S2 = 1.7;
  vec3 m1 = kMask(wp * S1, wdx2 * S1, wdy2 * S1);
  vec3 m2 = kMask(wp * S2 + 0.31, wdx2 * S2, wdy2 * S2);
  if (printed) alb *= textureGrad(kAtlas, vKUv, dx, dy).rgb * 0.82;
  float low = 1.0 - smoothstep(0.0, 0.28 + 0.3 * m1.r, foot);
  vec3 dirt = vec3(0.16, 0.14, 0.12);
  float wear = kTune.x;
  if (kind == 0) {
    // Rotomoulded polyethylene: chalky sun fade, road film at the foot, rubber scuffs at bumper height.
    float l = dot(alb, vec3(0.3, 0.59, 0.11));
    alb = mix(alb, vec3(l) * 1.1 + 0.02, 0.12 * m1.r * wear);
    alb *= 0.9 + 0.16 * m1.r + 0.06 * (m2.b - 0.5);
    alb = mix(alb, dirt, low * 0.45 * wear);
    float band = smoothstep(0.1, 0.25, foot) * (1.0 - smoothstep(0.5, 0.75, foot));
    float sc = smoothstep(0.25, 0.8, m1.g) * band * smoothstep(0.35, 0.6, m1.r) * wear;
    alb = mix(alb, vec3(0.03), sc * 0.7);
    rgh += (m1.r - 0.5) * 0.25 + low * 0.2;
  } else if (kind == 1 || kind == 6) {
    // Galvanised steel with patchy spangle and dull oxide.
    alb *= 0.82 + 0.3 * m2.r;
    rgh += (m2.r - 0.5) * 0.3 + (m1.r - 0.5) * 0.15;
    met *= 1.0 - 0.35 * smoothstep(0.5, 0.8, m1.r);
    alb = mix(alb, dirt, low * 0.3 * wear);
  } else if (kind == 2) {
    alb *= 0.8 + 0.5 * m2.b; alb = mix(alb, dirt * 0.8, (low * 0.35 + m1.r * 0.12) * wear);
  } else if (kind == 8) {
    // Painted tyres and steel: chipped paint and dust.
    float chip = smoothstep(0.45, 0.75, m2.g * 0.8 + (m1.r - 0.5) * 0.8) * wear;
    alb *= 0.88 + 0.2 * m1.r;
    alb = mix(alb, vec3(0.035), chip * (rgh > 0.7 ? 0.75 : 0.3));
    alb = mix(alb, dirt, low * 0.4 * wear);
    rgh += (m2.b - 0.5) * 0.2;
  } else if (kind == 3) {
    alb *= 0.94 + 0.1 * m1.r; rgh += (m1.r - 0.5) * 0.2;
    alb = mix(alb, dirt, low * 0.3 * wear);
  } else if (kind == 4) {
    alb *= 0.75 + 0.35 * m1.r + 0.25 * (m2.b - 0.5);
  } else if (kind == 5) {
    alb *= 0.92 + 0.12 * m1.r + 0.05 * (m2.b - 0.5);
    alb = mix(alb, dirt, low * 0.25 * wear);
  }
  float l0 = dot(alb, vec3(0.2126, 0.7152, 0.0722));
  alb = mix(vec3(l0), alb, kTune.y) * kTune.z;
  diffuseColor.rgb = alb * mix(0.62, 1.0, ao);
  roughnessFactor = clamp(rgh, 0.2, 1.0); metalnessFactor = met;
  float night = 0.0;
#ifdef SR_LIT
  night = srNight;
  srAO = mix(0.25, 1.0, ao); srPuddleMask = 0.0; srPorosity = kind == 4 || kind == 5 ? 0.6 : 0.15;
#endif
  if (kind == 7) totalEmissiveRadiance += alb * (0.6 + 1.5 * night) * kTune.w;
}
`;

const AFTER = /* glsl */ `
{
  int code = int(vKMat.x + 0.5); int kind = code >= 16 ? code - 16 : code;
  // Thin cloth and hollow plastic pass a little light.
  if (kind == 5) reflectedLight.indirectDiffuse += (reflectedLight.directDiffuse * 0.2 + reflectedLight.indirectDiffuse * 0.25);
  if (kind == 2 || kind == 4) reflectedLight.indirectSpecular *= 0.6;
}
`;

export function kitMaterial(atlas: THREE.Texture, wear: Rect) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 });
  m.name = 'it-street-b-kit'; m.userData.pbr = 'own';
  /** x wear, y saturation, z albedo gain, w glow gain. */
  const tune = { value: new THREE.Vector4(1, 0.9, 1, 1) };
  extendMaterial(m, {
    id: 'it-street-b-kit', uniforms: { kAtlas: { value: atlas }, kWear: { value: new THREE.Vector4(...wear) }, kTune: tune },
    apply(s) {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 kUv; attribute vec4 kCol; attribute vec4 kMat; varying vec2 vKUv; varying vec4 vKCol; varying vec4 vKMat; varying vec3 vKW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKUv = kUv; vKCol = kCol; vKMat = kMat; vKW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      s.fragmentShader = '#define SR_SIMPLE_WET\n' + s.fragmentShader
        .replace('#include <common>', `#include <common>\n${PARS}`)
        .replace('#include <lights_physical_fragment>', `${BODY}\n#include <lights_physical_fragment>`)
        .replace('#include <aomap_fragment>', `${AFTER}\n#include <aomap_fragment>`);
    },
  });
  return { material: m, tune };
}

/** Multiply-blended contact shadow. `kSh` holds (across -1..1, along -1..1, strength). */
export function shadeMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: 'attribute vec3 kSh; varying vec3 vSh; void main(){ vSh = kSh; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 vSh; void main(){ vec2 q = max(abs(vSh.xy) - vec2(0.3, 0.0), 0.0) / vec2(0.7, 1.0); float a = (1.0 - smoothstep(0.0, 1.0, length(q))) * vSh.z; gl_FragColor = vec4(vec3(1.0 - a), 1.0); }',
    transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, fog: false, side: THREE.DoubleSide,
  });
}
