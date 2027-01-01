import type * as THREE from 'three';
import { injectChunk, patchMaterial } from '../../core/renderBridge';

// Structural-colour feathers are marked by vCrSurf.z on opaque parts and by vCrSurf.x on cards.
const PARS = /* glsl */`
float gKipIrid = 0.0;
// Emerald face-on, sliding through teal to blue and violet at grazing angles.
vec3 kipHue(float c) {
  vec3 green = vec3(0.10, 0.62, 0.30), teal = vec3(0.06, 0.48, 0.55), blue = vec3(0.14, 0.22, 0.75), violet = vec3(0.38, 0.14, 0.55);
  float t = clamp(1.0 - c, 0.0, 1.0) * 3.0;
  return t < 1.0 ? mix(green, teal, t) : t < 2.0 ? mix(teal, blue, t - 1.0) : mix(blue, violet, t - 2.0);
}
void kipDirect(const in IncidentLight light, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 CN, const in PhysicalMaterial m, inout ReflectedLight rl) {
  crDirect(light, P, N, V, CN, m, rl);
  if (gKipIrid > 0.01) {
    vec3 H = normalize(light.direction + V);
    float nh = saturate(dot(N, H));
    float lobe = pow(nh, 14.0) * 0.4 + pow(nh, 60.0) * 0.7;
    rl.directSpecular += light.color * kipHue(dot(V, H) * 0.6 + nh * 0.4) * lobe * gKipIrid * 0.13 * saturate(dot(N, light.direction) * 2.0 + 0.3);
  }
}
#undef RE_Direct
#define RE_Direct kipDirect
`;

const MARK = /* glsl */`
float kipMark = mix(vCrSurf.z, vCrSurf.x, crCard);
metalnessFactor *= 1.0 - crCard;
`;

const SETUP = /* glsl */`
if (kipMark > 0.01) {
  // The baked barb pattern modulates strength.
  gKipIrid = kipMark * clamp(0.6 + crC.g * 40.0, 0.0, 1.2) * (0.4 + 0.6 * crAO);
  vec3 kh = kipHue(saturate(dot(normal, normalize(vViewPosition))));
  material.specularColorBlended = mix(material.specularColorBlended, kh * 0.1, kipMark * 0.8);
  material.specularF90 = mix(material.specularF90, 0.15, kipMark);
}
`;

const AMBIENT = /* glsl */`
if (gKipIrid > 0.01) {
  float knv = saturate(dot(normal, geometryViewDir));
  vec3 amb = reflectedLight.indirectDiffuse / max(material.diffuseContribution, vec3(0.004));
  reflectedLight.indirectSpecular += min(amb, vec3(4.0)) * kipHue(knv) * gKipIrid * (0.006 + 0.022 * knv * knv) * crAO;
}
`;

/** The same effect behind `uKipIrid`, carried by every creature so Kip shares their program. */
const SHARED_MARK = /* glsl */`
float kipMark = 0.0;
if (uKipIrid > 0.5) {
  kipMark = mix(vCrSurf.z, vCrSurf.x, crCard);
  metalnessFactor *= 1.0 - crCard;
}
`;

/** Patch the creature fragment shader. With `shared`, `uKipIrid` switches the effect. */
export function iridescenceGlsl(f: string, shared = false): string {
  f = f.replace('#define RE_Direct crDirect', '#define RE_Direct crDirect\n' + (shared ? 'uniform float uKipIrid;\n' : '') + PARS);
  f = injectChunk(f, 'lights_physical_fragment', shared ? SHARED_MARK : MARK, 'before');
  f = injectChunk(f, 'lights_fragment_begin', SETUP, 'before');
  return injectChunk(f, 'aomap_fragment', AMBIENT, 'before');
}

/** Adds view-dependent structural colour to Kip's copy of the creature material. */
export function addIridescence(mat: THREE.Material) {
  if (mat.userData.kipIrid) return;
  mat.userData.kipIrid = true;
  const on = mat.userData.creature?.uKipIrid as THREE.IUniform<number> | undefined;
  if (on) { on.value = 1; return; }
  patchMaterial(mat, {
    id: 'kip-irid-v1',
    order: 10,
    apply(sh) { sh.fragmentShader = iridescenceGlsl(sh.fragmentShader); },
  });
}
