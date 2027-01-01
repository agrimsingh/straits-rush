/** The one material every promenade visitor shares: idle and walking motion, and night light gathered from the city's lamps. */
import * as THREE from 'three';
import { cityLightGlsl } from '../../../render/lighting/city';
import { CELL_CAP, CUTOFF, GRID_N, STRIDE } from '../../../render/lighting/city/layout';
import { bindSharedUniforms, extendMaterial, inject, SR_GLSL } from '../../../render/lighting/shared';
import { BodyLight, LIT_GLSL, lightOf } from '../trim/bodylight';
import { PULL } from './batch';
import { TONE_GLSL } from './tone';

const VARY = 'varying vec4 vPr; varying vec3 vPrN; varying vec3 vPrL;\n';

const MOTION = /* glsl */ `
uniform float prTime;
vec3 prRX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
vec3 prRY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
// A slow drift that rests between moves.
float prDrift(float t, float s) { return sin(t * 0.37 + s * 40.0) * 0.6 + sin(t * 0.91 + s * 17.0) * 0.4; }

void prMove(int id, vec4 w, inout vec3 p, inout vec3 n) {
  vec4 neck = texelFetch(prRig, ivec2(0, id), 0), shR = texelFetch(prRig, ivec2(1, id), 0), shL = texelFetch(prRig, ivec2(2, id), 0), hip = texelFetch(prRig, ivec2(3, id), 0);
  float s = aYaw.y, t = prTime + s * 100.0, gait = aWho.y, walk = aWho.z;
  // Head: glances and small nods.
  if (w.x > 0.0) {
    float yaw = (prDrift(t, s) * 0.38 * neck.w + aAux.x * neck.w) * w.x;
    float nod = (sin(t * 1.3 + s * 9.0) * 0.035 + prDrift(t * 1.7, s + 0.3) * 0.05) * w.x;
    vec3 q = prRY(prRX(p - neck.xyz, nod), yaw);
    p = neck.xyz + q; n = prRY(prRX(n, nod), yaw);
  }
  // Arms: gestures in bursts while standing, a swing against the legs while walking.
  float aw = w.y + w.z;
  if (aw > 0.0) {
    float sg = w.z > w.y ? 1.0 : -1.0; vec3 sh = w.z > w.y ? shL.xyz : shR.xyz;
    float burst = smoothstep(0.1, 0.7, sin(t * 0.6 + s * 30.0 + sg));
    float g = (sin(t * 2.6 + sg * 2.0) * 0.12 + sin(t * 1.7) * 0.06) * burst;
    float a = mix(g, sin(gait) * sg * 0.26, walk) * aw;
    float b = mix(sin(t * 2.3 + sg) * 0.12 * burst, 0.0, walk) * aw;
    p = sh + prRY(prRX(p - sh, a), b); n = prRY(prRX(n, a), b);
  }
  if (walk > 0.0) {
    // Legs: swing about the hip, the knee folds while the leg comes through.
    float lw = abs(w.w), sg = w.w < 0.0 ? -1.0 : 1.0, ph = gait + (sg < 0.0 ? 3.14159 : 0.0);
    float leg = smoothstep(0.0, 0.25, lw) * walk;
    if (leg > 0.0) {
      vec3 H = vec3(p.x, hip.y, hip.z), K = vec3(p.x, hip.y * 0.55, hip.z);
      float swing = -sin(ph) * 0.3 * leg;
      float bend = max(cos(ph + 0.9), 0.0) * 0.4 * leg * smoothstep(0.06, -0.06, p.y - K.y);
      p = K + prRX(p - K, bend);
      p = H + prRX(p - H, swing); n = prRX(n, swing + bend);
    }
    p.y += (abs(cos(gait)) * 0.025 - 0.025) * walk;
    p.x += sin(gait) * 0.012 * walk;
  } else {
    // Weight shifts from foot to foot, and breathing.
    float up = smoothstep(0.0, 1.0, p.y) * shR.w;
    p.x += prDrift(t * 0.8, s + 0.7) * 0.025 * up;
    p.z += prDrift(t * 0.6, s + 0.1) * 0.015 * up;
    p.y += sin(t * 1.6) * 0.004 * smoothstep(1.0, 1.4, p.y);
  }
}
`;

const WEIGHT = 'const vec3 PR_W = vec3(0.2126, 0.7152, 0.0722);\n';

const LAMPS = /* glsl */ `
// E: light reaching the point from every side. dir: the way to the lamps, weighted by their strength.
void prGather(vec3 p, out vec3 E, out vec3 dir) {
  E = vec3(0.0); dir = vec3(0.0);
#ifdef SR_CITY
  if (!srBound || SRC_GRID.w < 0.5) return;
  float nearW = srCityNear(p);
  if (nearW > 0.0) {
    int base = srCityCell(p);
    vec4 list = srCityFetch(base);
    for (int i = 0; i < ${CELL_CAP}; i++) {
      if (i == 8) list = srCityFetch(base + 1);
      float word = list.x, hi = floor(word * (1.0 / 4096.0)), idf = word - hi * 4096.0;
      if (idf < 0.5) break;
      list = (i & 1) == 0 ? vec4(hi, list.yzw) : vec4(list.yzw, 0.0);
      int id = int(idf) * ${STRIDE};
      vec4 A = srCityFetch(id);
      vec3 d = A.xyz - p;
      float d2 = max(dot(d, d), 1e-4), q = d2 * abs(A.w);
      if (q >= 1.0) continue;
      vec3 L = d * inversesqrt(d2);
      vec4 B = srCityFetch(id + 1), K = srCityFetch(id + 3);
      float win = 1.0 - q * q;
      vec3 rad = B.rgb * (win * win * srCityBeam(srCityFetch(id + 2), K, L) / (d2 + B.w));
      float fade = max(rad.r, max(rad.g, rad.b)) * ${(1 / CUTOFF).toFixed(4)} - 1.0;
      if (fade <= 0.0) continue;
      rad *= min(fade, 1.0);
      E += rad; dir += L * dot(rad, PR_W);
    }
    if (SRC_MISC.x > 0.5) {
      vec4 o = srCityPool((p.xz - SRC_GRID.xy) * (SRC_GRID.z / ${GRID_N}.0), 1.0);
      float rc = srCityRecv(o.a, p.y, vec3(0.0, 1.0, 0.0));
      E += o.rgb * rc;
    }
    E *= nearW; dir *= nearW;
  }
  if (SRC_FAR.w > 0.0) {
    vec4 f = srCityFar(p.xz);
    float rc = (1.0 - nearW) * (1.0 - smoothstep(0.0, 10.0, p.y - f.a));
    E += f.rgb * rc;
  }
#ifdef SR_FIELD
  vec4 F; vec3 FL; float fh;
  srFieldAt(p, F, FL, fh);
  E += F.rgb; dir += FL * dot(F.rgb, PR_W);
#endif
#endif
}
`;

const KEY = /* glsl */ `
// The key comes from the nearest lamps, or from a lamp somewhere around the body where none is listed.
vec3 prKey(vec3 dir, float ka, float t) {
  vec3 own = normalize(vec3(cos(ka), 0.75, sin(ka)));
  vec3 lamp = length(dir) > 1e-4 ? normalize(dir) : own;
  lamp = normalize(vec3(lamp.x, clamp(lamp.y, 0.15, 0.8), lamp.z) + own * 0.35);
  return normalize(mix(own, lamp, t));
}
`;

const GATHER = WEIGHT + LAMPS + KEY;

/** A pass that gathers each body's light once. Add its uniforms before making the material. */
export const bodyLight = (r: THREE.WebGLRenderer) => BodyLight.make(r, cityLightGlsl(''), WEIGHT + LAMPS);

const VERT = VARY + PULL + MOTION + WEIGHT + `#ifdef PR_LIT\n${LIT_GLSL}#else\n${LAMPS}#endif\n` + KEY + /* glsl */ `
uniform vec4 prLook;  // gain in the dark, gain under lamps, irradiance halfway, shape
uniform vec4 prLook2; // tint, bay glow, bounce, debug
vec3 gP = vec3(0.0), gN = vec3(0.0, 1.0, 0.0); vec2 gUv = vec2(0.0);
void prPose() {
  int c = int(position.x + 0.5);
  gP = aPos.xyz; vPr = vec4(0.0); vPrL = vec3(0.0); vPrN = gN;
  if (c >= int(aYaw.w + 0.5) * 3) return;
  int base = int(texelFetch(prRig, ivec2(3, int(aWho.x + 0.5)), 0).w + 0.5);
  uvec4 A = texelFetch(prVerts, prAt(base + int(texelFetch(prIndex, prAt(int(aYaw.z + 0.5) + c), 0).r)), 0);
  vec2 zw = unpackHalf2x16(A.y);
  vec3 p = vec3(unpackHalf2x16(A.x), zw.x);
  float ch = floor((zw.y + 2.0) / 4.0);
  vec4 w = vec4(equal(vec4(ch), vec4(0.0, 1.0, 2.0, 3.0))) * (zw.y - ch * 4.0);
  vec4 na = prS8(A.w); vec3 n = na.xyz;
  gUv = unpackUnorm2x16(A.z);
  float glow = na.w < 0.0 ? 1.0 : 0.0;
  float ao = glow > 0.5 ? 1.0 : na.w * mix(0.75, 1.0, smoothstep(0.0, 0.6, p.y));
  float hgt = p.y;
  prMove(int(aWho.x + 0.5), w, p, n);
  p *= aPos.w;
  float face = aYaw.x + 3.14159265;
  gN = normalize(prRY(n, face));
  gP = aPos.xyz + prRY(p, face);

  // One reading per body, so the level is steady over the figure.
  vec3 E, dir;
  prGather(aPos.xyz + vec3(0.0, 1.3, 0.0), E, dir);
  float e = dot(E, PR_W);
  float t = e / (e + prLook.z);
  vec2 toBay = normalize(vec2(420.0, -300.0) - aPos.xz + 1e-3);
  vec3 K = prKey(dir, aAux.w, t);
  float key = smoothstep(-0.35, 0.85, dot(gN, K));
  float sky = 0.55 + 0.45 * gN.y;
  float bay = saturate(dot(gN, normalize(vec3(toBay.x, 0.2, toBay.y))) * 0.9 + 0.1);
  float bounce = saturate(0.5 - gN.y) * (1.0 - smoothstep(0.1, 1.5, hgt));
  float fall = mix(0.72, 1.08, smoothstep(0.2, 1.5, hgt));
  float form = mix(sky, 0.36 + 1.25 * key, prLook.w) * fall;
  float g = mix(prLook.x, prLook.y, t);
  vec3 hue = clamp(E / max(e, 1e-3), 0.6, 1.5);
  vec3 col = mix(vec3(1.0), mix(vec3(1.06, 0.99, 0.92), hue, t * 0.6), prLook2.x);
  vec3 L = col * g * form + vec3(0.92, 0.96, 1.08) * bay * prLook2.y + col * bounce * prLook2.z * (0.4 + t);
  vPrL = prLook2.w > 0.5 ? vec3(e / 8.0, t, key * 0.5) : L * aWho.w;
  vPr = vec4(ao, glow * aAux.z, aAux.y, hgt); vPrN = gN;
}
`;

export function promenadeMaterial(map: THREE.Texture, U: Record<string, THREE.IUniform>, motion?: string) {
  const city = cityLightGlsl('');
  const m = new THREE.MeshLambertMaterial({ map });
  m.name = 'promenade-crowd';
  Object.assign(m.userData, { srAdopted: true, pbr: 'own' });
  extendMaterial(m, {
    id: `characters-promenade${city.includes('srCityFetch(') ? '-c' : ''}${motion ? '-m' : ''}`, order: 50, uniforms: U,
    apply(sh) {
      let v = inject(sh.vertexShader, 'common', SR_GLSL + city + (motion ? VERT.replace(MOTION, () => motion) : VERT));
      v = inject(v, 'beginnormal_vertex', 'prPose(); objectNormal = gN;');
      sh.vertexShader = inject(v, 'begin_vertex', 'transformed = gP; vMapUv = gUv;');
      let f = inject(sh.fragmentShader, 'common', VARY + 'uniform vec4 prLook2; uniform vec4 prGrade;\n' + TONE_GLSL);
      f = f.replace('#include <normal_fragment_begin>', () => THREE.ShaderChunk.normal_fragment_begin.replace(/ \*= faceDirection;/g, ';'));
      f = '#define SR_NO_DIRECT\n#define SR_NO_INDIRECT\n#define SR_NO_OUTPUT\n#define SR_NO_SURFACE\n#define SR_NO_SHADE_FILL\n#define SRD_OFF\n' + f.replace(/#include <lights_fragment_begin>[\s\S]*?#include <aomap_fragment>/, () => `
if (vPr.z < 0.99 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > vPr.z) discard;
vec3 srWorld = transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz);
vec3 srWorldN = normalize(vPrN);
vec3 alb = diffuseColor.rgb;
alb = max(mix(vec3(dot(alb, PS_W)), alb, prGrade.x), 0.0);
float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
vec3 c = alb * vPrL * mix(1.0, vPr.x, 0.8) * (1.0 + prGrade.z * rim);
// Pale cloth rolls off before it glows.
float cl = dot(c, PS_W);
c /= 1.0 + prGrade.y * cl;
c = 0.08 * pow(max(c, vec3(1e-5)) / 0.08, vec3(prGrade.w));
c = mix(c, diffuseColor.rgb * 0.6, vPr.y);
if (prLook2.w > 0.5) c = vPrL;
vec3 e = psUntone(c) * psToneD.y;
reflectedLight.indirectDiffuse = e * 0.35; reflectedLight.directDiffuse = e * 0.65;
#include <aomap_fragment>`);
      sh.fragmentShader = f;
    },
  });
  lightOf(U)?.adopt(m);
  return m;
}

/** Soft shadows on the ground: a contact patch and a longer throw away from the key light. */
export function shadowMaterial(U: Record<string, THREE.IUniform>) {
  const m = new THREE.ShaderMaterial({
    uniforms: { prLook: U.prLook! }, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
    vertexShader: SR_GLSL + cityLightGlsl('') + GATHER + /* glsl */ `
uniform vec4 prLook;
attribute vec4 fA; attribute vec4 fB; varying vec3 vF;
void main() {
  vec2 q = position.xz * fB.xy; float a = fB.z;
  vec3 o = fA.xyz;
  if (fB.w > 0.5) {
    vec3 E, dir; prGather(fA.xyz + vec3(0.0, 1.3, 0.0), E, dir);
    float e = dot(E, PR_W), t = e / (e + prLook.z);
    vec3 K = prKey(dir, fA.w, t);
    vec2 d = -normalize(K.xz + 1e-4), s = vec2(-d.y, d.x);
    float len = fB.y * clamp(0.8 / max(K.y, 0.3), 0.8, 1.8);
    o.xz += d * len * 0.85 + d * position.z * len + s * position.x * fB.x * (1.0 + 0.5 * position.z);
    a *= (0.35 + 0.65 * t) * (0.75 - 0.45 * position.z);
  } else o.xz += q;
  vF = vec3(position.xz, a);
  gl_Position = projectionMatrix * viewMatrix * vec4(o + vec3(0.0, 0.02, 0.0), 1.0);
}`,
    fragmentShader: 'varying vec3 vF; void main(){ float d = clamp(1.0 - length(vF.xy), 0.0, 1.0); gl_FragColor = vec4(0.0, 0.0, 0.0, min(1.0, d * d * (3.0 - 2.0 * d) * vF.z)); }',
  });
  bindSharedUniforms(m.uniforms);
  return m;
}
