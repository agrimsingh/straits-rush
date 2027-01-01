/**
 * Material for the Guli and Tingkat pickups: vitreous enamel, pressed steel, turned wood and a
 * refracting glass marble. The rich variant adds shared scans, probe-lit refraction and finer detail.
 */
import * as THREE from 'three';
import type { MaterialService } from '../../core/world-types';
import { pbrGlsl } from '../../render/materials/pbr/glsl';
import { pbrUniforms } from '../../render/materials/pbr/store';
import { adoptMaterial, injectChunk, patchMaterial } from '../core/renderBridge';
import { floralTexture } from './floral';
import { itemMaterial, itemUniforms } from './material';

/** Direction toward the sun in world space. */
export const pickupSun = { value: new THREE.Vector3(0.55, 0.75, -0.45).normalize() };

/** Splice code in right after the sun has been shaded and before local lights. */
export function afterSun(f: string, code: string) {
  const begin = (THREE.ShaderChunk as unknown as Record<string, string>).lights_fragment_begin;
  const hook = begin.indexOf('#ifndef SR_NO_DIRECT');
  const grab = `vec3 pSunL = vec3(0.0, 1.0, 0.0), pSunC = vec3(0.0);
#if ( NUM_SUN_LIGHTS > 0 ) || ( NUM_DIR_LIGHTS > 0 )
pSunL = directLight.direction; pSunC = directLight.color;
#endif
${code}
`;
  return f.replace('#include <lights_fragment_begin>', hook < 0 ? begin + '\n' + grab : begin.slice(0, hook) + grab + begin.slice(hook));
}

const VPARS = /* glsl */`
attribute vec4 iCol; attribute vec4 iPbr; attribute vec4 iPat; attribute vec4 iRig; attribute vec3 iPiv;
attribute vec4 iA; attribute vec4 iB;
uniform vec3 pSun;
varying vec4 vC; varying vec4 vP; varying vec4 vU; varying vec3 vO; varying vec3 vV; varying vec3 vS; varying vec4 vI;
`;

// vU: uv, pattern, height above the base. vI: glow, seed, grounded, scale.
const VMAIN = /* glsl */`
{
  mat4 M = modelMatrix;
  #ifdef USE_INSTANCING
  M = M * instanceMatrix;
  #endif
  mat3 toO = transpose(mat3(M));
  float sc = max(1e-6, dot(M[0].xyz, M[0].xyz));
  vC = vec4(iCol.rgb * iCol.rgb, iCol.a);
  vP = iPbr;
  vU = vec4(uv, iPat.x, iPat.w);
  vO = position;
  vV = toO * (cameraPosition - (M * vec4(transformed, 1.0)).xyz) / sc;
  vS = normalize(toO * pSun);
  vI = vec4(iB.x, iA.w, iB.w, sqrt(sc));
}
`;
const VDEFORM = /* glsl */`
vec3 pPos = vec3(position);
if (iRig.x > 0.5 && iA.x > 0.0) {
  float c = cos(iRig.y * iA.x), s = sin(iRig.y * iA.x);
  mat3 R = mat3(1, 0, 0, 0, c, s, 0, -s, c);
  pPos = R * pPos + iPiv * iA.x; objectNormal = R * objectNormal;
}
`;

const FPARS = /* glsl */`
varying vec4 vC; varying vec4 vP; varying vec4 vU; varying vec3 vO; varying vec3 vV; varying vec3 vS; varying vec4 vI;
uniform sampler2D iDetail; uniform sampler2D pFloral; uniform vec4 iLook; uniform float iTime;
#ifdef PICK_RICH
#define P_STEPS 28
#else
#define P_STEPS 16
#endif
float pH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 pFrameN(vec3 n, vec3 dp1, vec3 dp2, vec2 du1, vec2 du2, vec2 b) {
  vec3 p2 = cross(dp2, n), p1 = cross(n, dp1);
  vec3 T = p2 * du1.x + p1 * du2.x, B = p2 * du1.y + p1 * du2.y;
  float det = max(dot(T, T), dot(B, B));
  return det > 0.0 ? normalize(n + (T * b.x + B * b.y) * inversesqrt(det)) : n;
}
vec3 pEnv(vec3 d, float r) {
  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
  return getIBLRadiance(-d, d, r);
  #else
  return vec3(0.25);
  #endif
}
const float P_TW = 2.1;
vec2 pTwist(vec3 x) { float c = cos(x.y * P_TW), s = sin(x.y * P_TW); return vec2(c * x.x - s * x.z, s * x.x + c * x.z); }
`;

const FSURF = /* glsl */`
vec3 alb = vC.rgb;
float ao = vC.a, rgh = vP.x, mtl = vP.y, amt = vP.w;
int pat = int(vU.z + 0.5);
vec2 uv0 = vU.xy;
// Metre coordinates for surface detail.
vec2 mu = pat == 28 ? vec2(uv0.x * 0.84, uv0.y * 0.25 + floor(vO.y * 3.0) * 0.71) : uv0;
mu += vI.y * vec2(3.1, 1.7);
vec2 mdx = dFdx(mu), mdy = dFdy(mu), udx = dFdx(uv0), udy = dFdy(uv0);
vec4 n0 = textureGrad(iDetail, mu * 0.9, mdx * 0.9, mdy * 0.9);
vec4 n1 = textureGrad(iDetail, mu * 4.3 + 0.3, mdx * 4.3, mdy * 4.3);
vec2 tilt = vec2(0.0);
float coat = 0.0;
// vI.z is half the model height while it rests on the road, else 0.
float above = vO.y + vI.z;
float grounded = step(0.001, vI.z);
vec3 vane = vec3(0.0); float vcov = 0.0, vlit = 0.0;
if (pat == 27) {
  vec3 P = normalize(vO), I = -normalize(vV), L = normalize(vS);
  vec3 Rf = refract(I, P, 0.68);
  const float VR = 0.57, VY = 0.68, B = 0.7;
  float bb = -dot(P, Rf), disc = bb * bb - (1.0 - B * B);
  if (disc > 0.0) {
    float sq = sqrt(disc), ds = 2.0 * sq / float(P_STEPS);
    vec3 xp = P + Rf * (bb - sq);
    vec2 r0 = pTwist(xp);
    for (int k = 1; k <= P_STEPS; k++) {
      vec3 x = P + Rf * (bb - sq + ds * float(k));
      vec2 r1 = pTwist(x);
      float fx = r0.x * r1.x < 0.0 ? r0.x / (r0.x - r1.x) : 2.0, fy = r0.y * r1.y < 0.0 ? r0.y / (r0.y - r1.y) : 2.0;
      for (int j = 0; j < 2; j++) {
        bool X = (j == 0) == (fx < fy);
        float fr = X ? fx : fy;
        if (fr > 1.0) continue;
        vec3 h = mix(xp, x, fr);
        float yn = h.y / VY, ext = VR * pow(max(0.0, 1.0 - yn * yn), 0.8), rr = length(h.xz);
        if (ext <= 1e-3 || rr >= ext) continue;
        float e = rr / ext, side = X ? mix(r0.y, r1.y, fr) : mix(r0.x, r1.x, fr);
        vec3 vn = normalize(vec3(-h.z, rr * P_TW, h.x) + 1e-5);
        if (dot(vn, Rf) > 0.0) vn = -vn;
        // Amber and gold vanes with a soft milky streak; one pair runs to burnt orange.
        float flow = 0.07 * sin(h.y * 6.0 + side * 2.0 + (X ? 0.0 : 2.0));
        vec3 gold = vec3(0.9, 0.42, 0.02), amber = vec3(0.72, 0.17, 0.01), milk = vec3(0.8, 0.68, 0.46);
        vec3 c = X ? mix(gold, amber, smoothstep(0.45, 1.0, e)) : mix(amber * 0.9, gold, smoothstep(0.1, 0.9, e + flow));
        float rib = 1.0 - smoothstep(0.02, 0.12, abs(e + flow - (side > 0.0 ? 0.38 : 0.6)));
        c = mix(c, milk, rib * (X ? 0.6 : 0.3));
        c = mix(c, vec3(0.4, 0.08, 0.01), smoothstep(0.8, 1.0, e) * 0.75);
        #ifdef PICK_RICH
        c *= 0.88 + 0.24 * textureLod(iDetail, vec2(e * 1.5, h.y * 0.2), 1.0).r;
        #endif
        float op = 0.97 * smoothstep(1.0, 0.93, e) * (1.0 - vcov);
        float depth = (1.0 - 0.45 * float(k) / float(P_STEPS)) * (0.75 + 0.25 * abs(dot(vn, Rf)));
        vane += c * op * depth;
        // Coloured glass is translucent, so light reaches both faces.
        vlit += (0.2 + 0.8 * saturate(dot(vn, L) * 0.6 + 0.4)) * op * depth;
        vcov += op;
      }
      if (vcov > 0.97) break;
      xp = x; r0 = r1;
    }
  }
  // Diffuse is discarded later; a light albedo keeps probes from treating the ball as glazing.
  alb = vec3(0.6); rgh = 0.05; mtl = 0.0; ao = 1.0;
} else if (pat == 28 || pat == 29) {
  alb *= 0.95 + 0.1 * n0.r;
  if (pat == 28) {
    // One spray per repeat, kept to its natural 2:1 shape.
    float fit = amt > 1.5 ? 1.7 : 1.4;
    vec2 f = vec2((fract(uv0.x) - 0.5) * fit + 0.5, uv0.y);
    vec2 sc = vec2(fit, 0.5);
    if (f.x > 0.0 && f.x < 1.0) {
      vec4 fl = textureGrad(pFloral, vec2(f.x, clamp(f.y, 0.01, 0.99) * 0.5 + (amt > 1.5 ? 0.5 : 0.0)), udx * sc, udy * sc);
      alb = mix(alb, fl.rgb, fl.a * 0.95);
    }
    amt = 0.0;
  }
  // Fired enamel undulates gently and carries faint handling marks.
  tilt = (vec2(n0.r, n0.a) - 0.5) * 0.05 + (n1.rg - 0.5) * 0.015;
  rgh = vP.x + (n0.g - 0.5) * 0.1 + smoothstep(0.55, 0.8, n1.r) * 0.08;
  coat = 1.0;
  if (amt > 0.2) {
    // A few small chips, gathered in one or two clusters on exposed edges.
    float cl = textureLod(iDetail, vec2(mu.x * 0.5, vO.y * 1.3 + mu.y) + 0.61, 2.0).r;
    vec4 sp = textureGrad(iDetail, mu * vec2(3.0, 4.0), mdx * 3.5, mdy * 3.5);
    float chip = smoothstep(0.86, 0.9, cl) * smoothstep(0.62, 0.66, sp.r * 0.6 + (1.0 - sp.a) * 0.5) * smoothstep(0.6, 0.95, amt);
    alb = mix(alb, vec3(0.05, 0.05, 0.055), chip); rgh = mix(rgh, 0.6, chip); coat *= 1.0 - chip;
  }
} else if (pat == 30) {
  float s1 = textureGrad(iDetail, vec2(mu.x * 0.15, mu.y * 14.0), mdx * vec2(0.15, 14.0), mdy * vec2(0.15, 14.0)).r;
  alb *= 0.9 + 0.2 * s1;
  rgh = vP.x + (s1 - 0.5) * 0.16 + (n0.r - 0.5) * 0.12;
  tilt = vec2(0.0, (s1 - 0.5) * 0.06);
} else if (pat == 31) {
  float g1 = textureGrad(iDetail, vec2(mu.x * 0.5, mu.y * 9.0), mdx * vec2(0.5, 9.0), mdy * vec2(0.5, 9.0)).r;
  float g2 = textureGrad(iDetail, vec2(mu.x * 1.2, mu.y * 30.0), mdx * vec2(1.2, 30.0), mdy * vec2(1.2, 30.0)).r;
  alb *= mix(0.7 + 0.45 * g1 + 0.2 * g2, 0.92 + 0.16 * g1, amt);
  rgh = vP.x + (g1 - 0.5) * 0.2;
  tilt = vec2(0.0, (g2 - 0.5) * 0.12);
}
#ifdef PICK_RICH
if (pat != 27) {
  int id = pat == 30 ? PBR_STEEL_BRUSHED : pat == 31 ? PBR_TIMBER_GRAIN : PBR_PAINTED_METAL;
  PbrSample ps = pbrSampleLod(id, mu * 1.5, mdx * 1.5, mdy * 1.5, 1.0);
  float k = pat == 30 ? 0.8 : pat == 31 ? mix(1.0, 0.4, amt) : 0.35;
  alb *= mix(vec3(1.0), ps.rel, k);
  rgh += ps.dRough * k;
  tilt += ps.normal * k * (pat == 30 || pat == 31 ? 0.6 : 0.25);
}
#endif
if (pat != 27 && grounded > 0.0) {
  // Light road dust low on the body, and the road hiding the lower sky.
  float dust = (1.0 - smoothstep(0.0, 0.16, above + (n0.r - 0.5) * 0.08)) * 0.22;
  alb = mix(alb, vec3(0.2, 0.18, 0.15), dust); rgh = mix(rgh, 0.6, dust * 1.5); mtl *= 1.0 - dust;
  ao *= mix(0.55, 1.0, smoothstep(0.0, 0.3, above));
}
diffuseColor.rgb = clamp(alb, 0.0, 0.85 + 0.15 * mtl) * mix(0.6, 1.0, ao);
roughnessFactor = clamp(rgh, 0.05, 1.0);
metalnessFactor = mtl;
`;

const FNORM = /* glsl */`
{
  vec3 pdx = dFdx(-vViewPosition), pdy = dFdy(-vViewPosition);
  if (pat != 27) normal = pFrameN(normal, pdx, pdy, mdx, mdy, tilt);
}
#ifdef SR_LIT
srPuddleMask = 0.0; srWetMask = 0.3;
#endif
`;

const FLIGHT = /* glsl */`
reflectedLight.indirectDiffuse *= ao;
reflectedLight.indirectSpecular *= ao * ao;
reflectedLight.directSpecular *= ao;
{
  vec3 V = geometryViewDir;
  float dist = length(vViewPosition), night = iLook.w, gain = iLook.x;
  vec3 amb = irradiance * RECIPROCAL_PI, sun = pSunC * RECIPROCAL_PI;
  float nv = saturate(dot(nonPerturbedNormal, V));
  float farK = smoothstep(8.0, 40.0, dist);
  if (pat == 27) {
    vec3 N = nonPerturbedNormal, I = -V, g1 = refract(I, N, 0.66);
    vec3 ex = N - 2.0 * dot(N, g1) * g1;
    vec3 rd = refract(g1, -ex, 1.0 / 0.66);
    if (dot(rd, rd) < 0.1) rd = reflect(g1, -ex);
    rd = normalize(mix(g1, rd, 0.7));
    vec3 tr = pEnv(rd, 0.08);
    #ifdef SR_LIT
    tr = tr * srSkyVis * (1.0 - srIndoorMix) + srLocalIrradiance * RECIPROCAL_PI;
    #if defined(SR_PROBES) && defined(PICK_RICH)
    if (SR_PR0.x > 0.5) { vec3 wd = transpose(mat3(viewMatrix)) * rd; vec4 pr = srProbeSample(srWorld, wd, wd, 0.1); tr = mix(tr, pr.rgb, pr.a); }
    #endif
    #endif
    // Rays that leave downward meet the road just behind the marble.
    vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    float down = smoothstep(0.05, -0.25, dot(rd, upV)) * grounded;
    vec3 road = vec3(0.09, 0.088, 0.085) * (amb + sun * max(dot(upV, pSunL), 0.0) * 0.6);
    // Keep what shows through in proportion to the light around the marble.
    float around = dot(amb + sun * 0.25, vec3(0.333)) + 1e-4, tl = dot(tr, vec3(0.333)) + 1e-4;
    tr *= min(0.8, around * 1.3 / tl);
    tr = mix(tr, road, down * 0.85);
    // Soda-lime glass: a faint green that deepens toward the rim.
    vec3 tint = mix(vec3(0.3, 0.32, 0.26), vec3(0.9, 0.88, 0.8), smoothstep(0.1, 0.7, nv));
    float F = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
    vec3 through = tr * tint * (1.0 - vcov);
    // Local lamps reach the core too.
    vec3 lamps = min(max(reflectedLight.directDiffuse - gSunD, 0.0) / 0.6, vec3(2.0 * gain)) * night;
    vec3 core = vane * (amb * 0.75 + lamps * 0.4) + vane / max(vcov, 1e-3) * vlit * sun * 0.45;
    // Sunlight gathered inside the far side of the ball.
    float caus = pow(saturate(dot(N, normalize(-pSunL + V * 0.6))), 10.0);
    through += sun * vec3(1.0, 0.75, 0.4) * caus * 0.3 * (1.0 - vcov * 0.6);
    // Readability: the core keeps some warmth far off and after dark.
    vec3 lift = vane * (0.05 + 0.4 * farK + 0.8 * night) * gain * vI.x;
    lift += vec3(1.0, 0.6, 0.2) * (1.0 - vcov) * nv * nv * (0.12 * farK + 0.18 * night) * gain * vI.x;
    // A brief glint that catches the eye at speed.
    float ph = fract(iTime * 0.7 + vI.y * 3.7), gl = smoothstep(0.0, 0.08, ph) * smoothstep(0.22, 0.08, ph);
    float g = saturate(dot(N, normalize(vec3(-0.4, 0.5, 0.75))));
    lift += vec3(1.0, 0.95, 0.85) * pow(g, mix(400.0, 60.0, farK)) * gl * (4.0 + 10.0 * farK) * gain;
    totalEmissiveRadiance += (through + core) * (1.0 - F) + lift;
    reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
    reflectedLight.indirectSpecular *= 0.85;
  } else {
    // Glossy fired surface: a tight second lobe over the base.
    if (coat > 0.0) {
      vec3 H = normalize(pSunL + V);
      float nh = saturate(dot(normal, H));
      reflectedLight.directSpecular += pSunC * pow(nh, 300.0) * 0.6 * coat * ao * step(0.0, dot(normal, pSunL));
    }
    // Bounce from the sunlit road onto the lower body.
    vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    float side = 1.0 - abs(dot(normal, upV));
    reflectedLight.indirectDiffuse += material.diffuseContribution * sun * max(dot(upV, pSunL), 0.0) * 0.06 * side * grounded * ao;
    // Restrained separation at distance and after dark.
    float rim = pow(1.0 - nv, 3.0);
    vec3 rc = mix(vec3(1.0, 0.97, 0.92), clamp(vC.rgb * 2.0, 0.0, 1.0), 0.5);
    totalEmissiveRadiance += rc * rim * (0.03 + 0.3 * farK) * iLook.y * ao;
    totalEmissiveRadiance += vC.rgb * (night * 0.22 + 0.06 * farK + max(vI.x - 1.0, 0.0) * 0.25) * gain * ao;
  }
}
`;

const mats: (THREE.MeshStandardMaterial | null)[] = [null, null];

export function pickupMaterial(rich: boolean, svc?: MaterialService): THREE.MeshStandardMaterial {
  const i = rich ? 1 : 0;
  if (mats[i]) return mats[i]!;
  itemMaterial(svc);
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
  m.name = rich ? 'pickups-rich' : 'pickups';
  m.defines = { ...m.defines, SR_SIMPLE_WET: '', ...(rich ? { PICK_RICH: '' } : {}) };
  m.userData.pbr = 'own';
  const uniforms = { ...itemUniforms, pSun: pickupSun, pFloral: { value: floralTexture() }, ...(rich ? pbrUniforms : {}) };
  patchMaterial(m, { id: `${m.name}-1`, uniforms, apply: (sh) => {
    let v = injectChunk(sh.vertexShader, 'common', VPARS);
    v = injectChunk(v, 'beginnormal_vertex', VDEFORM);
    sh.vertexShader = injectChunk(v, 'begin_vertex', 'transformed = pPos;\n' + VMAIN);
    let f = injectChunk(sh.fragmentShader, 'common', rich ? pbrGlsl : '');
    f = injectChunk(f, 'envmap_physical_pars_fragment', FPARS);
    f = injectChunk(f, 'metalnessmap_fragment', FSURF);
    f = injectChunk(f, 'emissivemap_fragment', FNORM);
    f = afterSun(f, 'vec3 gSunD = reflectedLight.directDiffuse;');
    sh.fragmentShader = injectChunk(f, 'aomap_fragment', FLIGHT);
  } });
  return (mats[i] = adoptMaterial(m, svc, { wettable: 0.3 }));
}
