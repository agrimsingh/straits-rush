// Shading for the baked tower. Glazing borrows the city shader's reflection helpers so it sits with its neighbours.
import { FRAG_PARS as CITY_PARS } from '../../../buildings/render/glsl';

function borrow(from: string, last: string) {
  const a = CITY_PARS.indexOf(from), l = CITY_PARS.indexOf(last, a), b = CITY_PARS.indexOf('}\n', l);
  if (a < 0 || l < 0 || b < 0) throw new Error(`ntuc-b shader: '${from}' not found`);
  return CITY_PARS.slice(a, b + 2);
}

export const VERT_PARS = /* glsl */ `
attribute vec4 nbAux;
varying vec2 vNbUv; varying vec4 vNbAux; varying vec3 vNbW; varying vec3 vNbN;
`;
export const VERT_MAIN = /* glsl */ `
vNbUv = uv; vNbAux = nbAux;
vNbW = (modelMatrix * vec4(transformed, 1.0)).xyz;
vNbN = normalize(mat3(modelMatrix) * objectNormal);
`;

export const FRAG_PARS = /* glsl */ `
uniform sampler2D nbAlb; uniform sampler2D nbNrm; uniform sampler2D nbDat; uniform sampler2D nbEmit; uniform sampler2D nbNoise;
uniform vec4 bEnv; uniform vec3 bSun;
uniform vec4 nbF0;    // glass reflectance, neighbour density
uniform vec4 nbGain;  // albedo, emission, night body, relief
uniform vec4 nbMisc;  // ground, tilt, saturation of the reflected sky, late-night weight
uniform vec4 nbNight; // fill on the facade, highlight roll-off, saturation, unused
varying vec2 vNbUv; varying vec4 vNbAux; varying vec3 vNbW; varying vec3 vNbN;
${borrow('float bH(', 'float bRes(')}
${borrow('vec3 bEnvAt(', 'vec4 bTowers(')}
struct NbO { float glass; float ao; float sky; float probe; vec2 tilt; vec3 emit; };
NbO nb;
`;

export const FRAG_MAIN = /* glsl */ `
{
  vec3 N = normalize(vNbN);
  vec3 T = abs(N.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(N.z, 0.0, -N.x));
  vec3 B = cross(N, T);
  vec3 alb = texture2D(nbAlb, vNbUv).rgb * nbGain.x;
  vec3 dat = texture2D(nbDat, vNbUv).rgb;
  vec2 nm = texture2D(nbNrm, vNbUv).xy * 2.0 - 1.0;
  float dist = length(cameraPosition - vNbW), hag = vNbW.y - nbMisc.x, night = bEnv.x;
  nb.glass = dat.b; nb.ao = dat.r * vNbAux.x; nb.tilt = nm * nbMisc.y;
  vec2 rn = nm * nbGain.w * (1.0 - smoothstep(0.0, 0.5, nb.glass)) + nb.tilt;
  vec3 n = normalize(N + T * rn.x + B * rn.y);
  float ct = clamp(hag / 100.0, 0.0, 1.0);
  nb.sky = mix(mix(0.58, 0.34, smoothstep(80.0, 400.0, dist)), 1.0, ct * (1.6 - 0.6 * ct));
  if (N.y > 0.7) nb.sky = mix(nb.sky, 1.0, 0.5);
  nb.probe = 0.0;
#if defined(SR_BAKE_API) && defined(SR_LIT)
  nb.sky = mix(nb.sky, 1.0, srBakeCover(vNbW));
#ifndef SR_PROBES
  if (nb.glass > 0.0 && srSecondary < 0.5) nb.probe = srProbeCover(vNbW);
#endif
#endif
  nb.sky *= vNbAux.y;
  float on = smoothstep(0.15, 0.6, night);
  nb.emit = vec3(0.0);
  if (on > 0.0) {
    vec3 e0 = texture2D(nbEmit, vNbUv).rgb;
    // city glow on the facade keeps mullions, spandrels and edges readable after dark
    float face = 0.75 + 0.25 * dot(N, normalize(vec3(0.6, 0.5, -0.6)));
    vec3 fill = mix(alb, vec3(bLum(alb)), 0.4) * vec3(0.92, 1.0, 1.06) * nbNight.x * face * nb.ao * (1.0 - 0.6 * nb.glass) * mix(1.3, 0.8, smoothstep(0.0, 120.0, hag));
    vec3 e = e0 * nbGain.y;
    float hi = max(max(e0.r, e0.g), e0.b), lo = min(min(e0.r, e0.g), e0.b);
    float signK = smoothstep(0.5, 0.7, (hi - lo) / max(hi, 1e-4));
    e = max(mix(vec3(bLum(e)), e, mix(nbNight.z, 1.0, signK)), 0.0);
    float pk = max(max(e.r, e.g), e.b);
    e /= 1.0 + pk * nbNight.y * (1.0 - 0.6 * signK);
    nb.emit = (e + fill) * on;
  }
  diffuseColor.rgb = alb * mix(0.75, 1.0, nb.ao);
  roughnessFactor = mix(max(dat.g, 0.08), mix(0.06, 0.2, smoothstep(60.0, 600.0, dist)), nb.glass);
  metalnessFactor = vNbAux.z;
  normal = normalize(mat3(viewMatrix) * n);
  totalEmissiveRadiance = vec3(0.0);
#ifdef SR_LIT
  srWetMask = mix(1.0, 0.3, nb.glass); srPorosity = vNbAux.z > 0.3 ? 0.1 : 0.5; srPuddleMask = 0.3;
  srSkyVis = nb.sky; srOwnFixtures = 1.0;
#ifdef SR_BAKE_API
  srAO = mix(nb.ao, 1.0, 0.4 * nb.glass);
#endif
#endif
}
`;

export const FRAG_PHYS = /* glsl */ `
if (nb.glass > 0.0) {
  material.diffuseContribution += vec3(0.02);
  material.specularColor = mix(material.specularColor, nbF0.rgb * nb.probe, nb.glass);
  material.specularColorBlended = mix(material.specularColorBlended, nbF0.rgb * nb.probe, nb.glass);
  material.specularF90 *= 1.0 - nb.glass * (1.0 - nb.probe);
}
`;

export const FRAG_AO = /* glsl */ `
{
  float night = bEnv.x;
  vec3 N0 = normalize(vNbN);
  vec3 dd = reflectedLight.directDiffuse;
#if !(defined(SR_BAKE_API) && defined(SR_LIT))
  reflectedLight.indirectDiffuse *= nb.ao; reflectedLight.indirectSpecular *= nb.ao;
#endif
#ifndef SR_LIT
  reflectedLight.indirectDiffuse *= nb.sky;
#endif
  float sunK = mix(1.0, nb.sky, 0.5) * (1.0 - 0.65 * nb.glass) * mix(0.6, 1.0, nb.ao);
  reflectedLight.directDiffuse = dd * sunK;
  vec3 sc = bSunCol();
  if (night < 0.9) {
    float up = clamp(0.4 - N0.y * 0.6, 0.0, 1.0);
    vec3 bounce = mix(vec3(bLum(sc)), sc, 0.6) * max(bSun.y, 0.0) * 0.05 * up * (1.0 - night);
#if defined(SR_BAKE_API) && defined(SR_LIT)
    bounce *= 1.0 - srBakeCover(vNbW);
#endif
    reflectedLight.indirectDiffuse += material.diffuseContribution * bounce * nb.ao * nb.ao;
  }
  vec3 dsp = reflectedLight.directSpecular * (1.0 - 0.8 * nb.glass) * (1.0 - night * 0.8);
  reflectedLight.directSpecular = dsp / (1.0 + max(max(dsp.r, dsp.g), dsp.b) * mix(0.2, 1.0, nb.glass));
  float mirror = 0.0;
#ifdef SR_LIT
  mirror = step(0.5, srSecondary);
#endif
  vec3 emit = nb.emit;
  if (nb.glass > 0.0) {
    vec3 idc = 1.0 / max(material.diffuseContribution, vec3(1e-3));
    vec3 E = dd * idc;
    reflectedLight.directDiffuse = max(reflectedLight.directDiffuse - E * 0.02 * sunK, 0.0);
    reflectedLight.indirectDiffuse *= max(1.0 - 0.02 * idc, 0.0);
    vec3 toE = cameraPosition - vNbW; float dist = length(toE); vec3 Vv = toE / dist;
    float c1 = 1.0 - clamp(dot(N0, Vv), 0.0, 1.0), c2 = c1 * c1;
    vec3 F = nbF0.rgb + max(vec3(0.9) - nbF0.rgb, 0.0) * (c2 * c2 * c1) * 0.5;
    if (nb.probe < 0.99) {
      vec3 amb = irradiance * RECIPROCAL_PI / max(bFill() * nb.sky, 0.2);
      vec3 T0 = abs(N0.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(N0.z, 0.0, -N0.x));
      vec3 off = T0 * nb.tilt.x + cross(N0, T0) * nb.tilt.y;
      vec3 R = reflect(-Vv, normalize(N0 + off));
      float foot = dist * 0.0013, el = R.y;
      vec2 rh = R.xz + vec2(1e-5, 0.0);
#ifdef SR_LIT
      vec3 sky = bEnvAt(normalize(vec3(rh.x, max(el, 0.0) * 0.9 + 0.13 * length(rh), rh.y)), 0.08);
      float cover = clamp(srCloudCover, 0.2, 0.7), over = srOvercast;
#else
      vec3 sky = bEnvAt(normalize(vec3(rh.x, max(el, 0.04), rh.y)), 0.05);
      float cover = 0.4, over = 0.0;
#endif
      sky = max(mix(vec3(bLum(sky)), sky, mix(nbMisc.z, 0.75, night)), 0.0) * mix(1.2, 0.75, smoothstep(0.02, 0.5, el));
      vec4 tw = vec4(0.0);
      if (mirror < 0.5) {
        if (night < 0.95) {
          vec3 cp = vNbW + R * (500.0 / (0.7 + max(el, 0.0)));
          vec4 cn = textureLod(nbNoise, (cp.xz + vec2(cp.y * 0.6, -cp.y * 0.5)) / 1400.0, clamp(log2(max(foot * 3.0, 1.0)), 0.7, 6.0));
          float cd = cn.r * 0.75 + cn.b * 0.25, th = 0.7 - cover * 0.3;
          vec3 ccol = mix(amb * 1.1 + sc * 0.8, amb * 0.8, smoothstep(th, th + 0.3, cd) * 0.6);
          sky = mix(sky, ccol, smoothstep(th - 0.08, th + 0.14, cd) * 0.5 * (1.0 - over * 0.7) * (1.0 - night)) * (0.8 + 0.4 * cn.b);
        }
        if (nbF0.w > 0.01) {
          vec3 Rs = reflect(-Vv, normalize(N0 + off * 0.4));
          float lod = max(foot, 0.12) * (1.0 + 80.0 / max(dist, 30.0));
          tw = bTowers(vNbW, Rs, 180.0, 60.0, mix(40.0, 230.0, nbF0.w), nbF0.w * 0.9, lod, 13.0, amb * bFill(), sc);
        }
      }
      sky = sky * (1.0 + 0.4 * night) + vec3(0.012, 0.011, 0.012) * exp(-max(el, 0.0) * 4.0) * night;
      float below = 1.0 - smoothstep(-0.03, 0.07, el);
      sky = mix(sky, amb * bFill() * vec3(0.36, 0.35, 0.34) + sc * 0.04, below);
      vec3 env = mix(amb * 0.45, mix(sky, tw.rgb, tw.a), smoothstep(0.25, 0.75, nb.ao));
      float sv = (1.0 - tw.a) * (1.0 - below), pk = 0.0;
#ifdef SR_PROBES
      if (SR_PR0.x > 0.5) {
        vec4 pr = srProbeSample(vNbW, N0, R, 0.12);
        pk = pr.a * 0.85; env = mix(env, pr.rgb, pk); sv *= 1.0 - 0.5 * pk;
      }
#endif
      vec3 refl = env * F;
      float ndl = dot(N0, bSun), sd = dot(R, bSun);
      if (sd > 0.9 && ndl > 0.0 && sv > 0.0) {
        float vis = clamp(E.g / max(sc.g * max(ndl, 0.05), 1e-3), 0.0, 1.0) * smoothstep(0.0, 0.15, ndl);
        refl += mix(sc, vec3(bLum(sc)), 0.5) * (pow(sd, 40.0) * 1.3 + pow(sd, 300.0) * 2.2) * vis * sv * (0.3 + F);
      }
      refl /= 1.0 + max(refl.g - 1.5, 0.0) * 0.6;
      reflectedLight.indirectSpecular += refl * nb.glass * (1.0 - nb.probe) * mix(1.0, nb.ao, 0.7) * mix(nb.sky, 1.0, pk);
    }
    emit *= mix(vec3(1.0), 1.0 - F * 0.4, nb.glass);
  }
  totalEmissiveRadiance = emit;
}
`;

/** After the shared light: dim the body after dark and add the baked light, as the neighbouring towers do. */
export const FRAG_OUT = /* glsl */ `
{
  float late = nbMisc.w, ex = 1.0, sec = 0.0;
#ifdef SR_LIT
  ex = 1.0 / max(srExposure, 1.0); sec = step(0.5, srSecondary);
#endif
  vec3 body = max(outgoingLight - totalEmissiveRadiance, 0.0);
  float hag = vNbW.y - nbMisc.x;
  body *= mix(1.0, nbGain.z, late * smoothstep(8.0, 20.0, hag));
  outgoingLight = body + totalEmissiveRadiance * mix(bEnv.z * 0.5, ex * (1.0 - 0.3 * sec), late);
}
`;
