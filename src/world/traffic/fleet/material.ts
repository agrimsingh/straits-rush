import * as THREE from 'three';
import { bindSharedUniforms, extendMaterial, inject, SR_GLSL } from '../../../render/lighting/shared';
import { cityLightGlsl } from '../../../render/lighting/city';
import { DEPTH_PARS, FRAG_MAIN, FRAG_PARS, VERT_MAIN, VERT_PARS } from './glsl';
import { FAC_H, FAC_W } from './surroundConst';
import { FLAGS, flagBits, unify } from './unify';

export type Uniforms = Record<string, THREE.IUniform>;
export const FACADE_BYTES = FAC_W * FAC_H * 4 * 1.333;

const AFTER_MAT = /* glsl */ `
if (dot(flNrm, flNrm) > 0.5) normal = flNrm;
if (flBend != 0.0) normal = normalize(normal + mat3(viewMatrix)[1] * flBend);
#ifdef FL_DETAIL
if (dot(flTilt, flTilt) > 0.0) normal = normalize(normal + toViewDir(flTilt));
#endif
{
  // Under a clear coat the coat is the only air interface, so the base layer loses its own
  // white sheen. Street lights reach only the base layer, so some of it returns at night.
  float under = sat(flCoat) * mix(0.85, 0.45, uEnv.y);
  float k = flSpec * (1.0 - under);
  material.specularColor = mix(vec3(0.04), vec3(0.055), flGlass) * flF0 * k;
  material.specularF90 = mix(k * (1.0 - 0.5 * flSideGlass), 1.0, metalnessFactor * (1.0 - sat(flMetal * 1.5)));
  material.specularF90 = max(material.specularF90, max(material.specularColor.g, flMetal > 0.0 ? max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) * 0.6 : 0.0));
  material.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, metalnessFactor);
  material.roughness = min(roughnessFactor + flFoot * 0.5 * (1.0 - flGlass * 0.5), 1.0);
  flCoatA = min(flFoot * flFoot, 0.04);
}
#ifdef SR_LIT
srPuddleMask = 0.0;
srWetMask *= 0.25 * (1.0 - flGlass);
srPorosity = 0.1;
#endif
`;

// The coat highlight of the sun, once per pixel. directLight still holds the shadowed sun here.
const SUN_COAT = /* glsl */ `
#if ( NUM_SUN_LIGHTS > 0 ) || ( NUM_DIR_LIGHTS > 0 )
if (flCoat > 0.0) {
  vec3 L = directLight.direction, Lc = directLight.color;
  // the soft base sheen gives way to the sharper coat highlight
  reflectedLight.directSpecular *= 1.0 - 0.45 * flPaint * sat(flCoat) * (1.0 - 0.6 * flMetal);
  float nl = saturate(dot(geometryNormal, L));
  if (nl > 0.0 && Lc.g > 0.0) {
    vec3 H = normalize(L + geometryViewDir);
    float nh = saturate(dot(geometryNormal, H)), vh = saturate(dot(geometryViewDir, H));
    float al2;
#ifdef FL_DETAIL
    al2 = 0.0016 + flCoatA + flCoatR;
#else
    al2 = 0.0025 + flCoatA + flCoatR;
#endif
    float dd = nh * nh * (al2 - 1.0) + 1.0;
    float gg = al2 / (3.14159 * dd * dd);
    float x = 1.0 - vh, x2 = x * x;
    float F = 0.04 + 0.96 * x2 * x2 * x;
#ifdef FL_DETAIL
    // a tight halo keeps the pinpoint highlight readable on gently curved panels
    float ah = al2 + 0.006, dh = nh * nh * (ah - 1.0) + 1.0;
    gg = gg * 1.4 + 0.6 * ah / (3.14159 * dh * dh);
#else
    gg *= 2.0;
#endif
    reflectedLight.directSpecular += min(Lc * nl * gg * F * 0.25 / max(vh * vh, 0.1), vec3(30.0)) * flCoat;
#ifdef FL_NEAR
    if (flMetal > 0.0) {
      // flakes throw a broad tinted sheen around the highlight, broken into glints up close
      float a2 = 0.035, d2 = nh * nh * (a2 - 1.0) + 1.0;
      reflectedLight.directSpecular += Lc * nl * material.diffuseColor * (a2 / (3.14159 * d2 * d2) * 0.1 * (1.0 + flFlake * 0.7)) * flMetal;
    }
#endif
  }
}
#endif
`;

// Replaces the plain environment lookup for glossy surfaces with the surroundings.
const INDIRECT = /* glsl */ `
{
  mat3 toW = transpose(mat3(viewMatrix));
  vec3 wn = toW * normal;
  vec3 wr = toW * reflect(-geometryViewDir, normal);
  #if !defined(USE_ENVMAP)
    vec3 fallbackSky = mix(uHor.rgb, uSky.rgb, sqrt(sat(wr.y)));
    fallbackSky = mix(uGnd, fallbackSky, smoothstep(-0.08 - material.roughness * 0.5, 0.04 + material.roughness * 0.3, wr.y));
    radiance = mix(fallbackSky, (uSky.rgb * 0.7 + uGnd * 0.3), material.roughness * material.roughness);
  #endif
  float glossy = max(flCoat, 1.0 - smoothstep(0.15, 0.4, material.roughness));
  float flNV = sat(dot(normal, geometryViewDir));
  float gx = 1.0 - flNV, gx2 = gx * gx;
  float Fc;
  #ifdef FL_NEAR
  Fc = (0.06 + 0.94 * gx2 * gx2 * sqrt(gx)) * flCoat;
  Fc += flCarGlass * (0.07 + 0.25 * gx2) * (1.0 - 0.7 * uEnv.y);
  Fc += flSideGlass * (0.035 + 0.6 * gx2 * gx2 * gx) * (1.0 - 0.6 * uEnv.y);
  #else
  Fc = (0.05 + 0.95 * gx2 * gx2 * gx) * flCoat;
  Fc += flCarGlass * (0.04 + 0.2 * gx2) * (1.0 - 0.7 * uEnv.y);
  Fc += flSideGlass * (0.035 + 0.6 * gx2 * gx2 * gx) * (1.0 - 0.6 * uEnv.y);
  #endif
  if (glossy > 0.01 && (Fc > 0.0 || metalnessFactor > 0.0 || flGlass > 0.0)) {
    vec3 wp = toW * (-vViewPosition - viewMatrix[3].xyz);
    float rough = flCoat > 0.01 ? 0.002 + flCoatR * 1.5 : material.roughness * material.roughness * 0.8 + flHaze * 0.03 + flCarGlass * 0.003;
    float fp = rough + flFoot * 0.7;
    const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
    vec3 env = vec3(0.0);
    float have = 0.0;
    #if defined(SR_LIT) && defined(SR_PROBES) && !defined(FL_FAR)
    if (SR_PR0.x > 0.5) {
      // the captured surroundings on the higher tiers
      vec4 pr = srProbeSample(wp, wn, wr, clamp(sqrt(fp), 0.03, 0.4));
      env = mix(pr.rgb, vec3(dot(pr.rgb, LW)), 0.4); have = pr.a * 0.7;
    }
    #endif
    vec3 amb = uSky.rgb, gnd = uGnd;
    if (have < 0.99) {
      // the sky itself comes from the scene probe; the street around it is drawn here
      vec3 skyA;
      #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM) && !defined(FL_FAR)
        vec3 up = normalize(vec3(wr.x, max(wr.y, 0.18), wr.z));
        skyA = textureLod(envMap, envMapRotation * up, roughnessToMip(0.08 + rough)).rgb * envMapIntensity;
        float lvl = clamp(dot(skyA, LW) / max(dot(mix(uHor.rgb, uSky.rgb, sqrt(up.y)), LW), 1e-4), 0.6, 1.6);
        amb *= mix(1.0, lvl, 0.6); gnd *= mix(1.0, lvl, 0.6);
      #else
        skyA = mix(uHor.rgb * 1.15, uSky.rgb * 0.85, pow(sat(wr.y), 0.6));
        #ifndef FL_FAR
        vec2 cp = wr.xz / (max(wr.y, 0.0) + 0.15);
        float cl = textureLod(uGrain, cp * 0.12, 1.0).r;
        skyA = mix(skyA, vec3(dot(skyA, vec3(0.33))) * 1.5, smoothstep(0.5, 0.75, cl) * 0.6 * (1.0 - uEnv.y) * smoothstep(0.02, 0.2, wr.y));
        #endif
      #endif
      float hw = min(fp, 0.08);
      float below = 1.0 - smoothstep(-0.012 - hw, 0.004 + hw * 0.5, wr.y);
      vec3 e = gnd;
      if (below < 1.0) {
        bool street = false;
        #ifndef FL_FAR
        if (flSlot > 0) { e = localStreet(wr, wp, fp, amb, skyA); street = true; }
        #endif
        if (!street) e = plainStreet(wr, wp, fp, amb, skyA);
      }
      if (below > 0.0) e = mix(e, roadway(wr, wp, fp, gnd, amb), below);
      env = mix(e, env, have);
    }
    #ifndef FL_FAR
    bool beside = true;
    #ifndef FL_DETAIL
    beside = flFill.w > 0.5;
    #endif
    if (beside && (flNear & 1) != 0 && wr.y < 0.5 && wn.y < 0.8) { vec3 nc; float k = neighbour(wr, amb, fp, nc); env = mix(env, nc, k * 0.8 * (1.0 - smoothstep(0.5, 0.8, wn.y))); }
    #endif
    // bright metal stays close to neutral
    env = mix(env, vec3(dot(env, LW)), flNeutral);
    // coated paint keeps a soft reflection in its base layer
    float share = glossy * mix(1.0, 0.35, sat(flCoat));
    radiance = mix(radiance, env, share);
    flCoatOut = env * Fc * mix(1.1, 1.6, flPaint);
  }
  radiance *= 1.0 + flFlake * 0.12 * flMetal;
  irradiance += flFill.rgb * (0.65 + 0.35 * wn.y);
  if (uEnv.y > 0.01) {
    // After dark the street lights overhead model each body: lit roofs and shoulders over darker
    // flanks, and a sheen of lamps that slides along the panels as the vehicle moves.
    float away = smoothstep(6.0, 25.0, length(vViewPosition));
    float hc = cos(vRot.x), hs = sin(vRot.x);
    vec3 wq = toW * (-vViewPosition - viewMatrix[3].xyz);
    float along = dot(wq.xz, vec2(-hs, -hc));
    float pool = 0.5 + 0.5 * cos(along * 0.2618); // one lamp every 24 m
    vec3 key = vec3(1.0, 0.9, 0.78) * uEnv.y * uEnv.z * mix(0.55, 1.0, away);
    float over = sat(wn.y * 0.75 + 0.35);
    float have = dot(reflectedLight.directDiffuse, vec3(0.33)) / max(dot(material.diffuseColor, vec3(0.33)), 0.05) / uEnv.z;
    // only tops up bodies the street leaves dim
    float need = 1.0 - smoothstep(0.05, 0.4, have);
    irradiance += key * (0.06 + 0.14 * over * over) * (0.7 + 0.6 * pool) * smoothstep(0.1, 0.8, vLocal.y) * (0.25 + 0.75 * need);
    float shine = max(flCoat, flGlass * 0.5 * (1.0 - flTint));
    if (shine > 0.01) {
      // rows of lamps above both kerbs, stretched along the road
      float rs = wr.x * hc - wr.z * hs, rf = -wr.x * hs - wr.z * hc;
      float up = max(wr.y, 0.04);
      float t = min(8.0 / up, 60.0);
      float lat = (abs(rs * t + vLocal.x) - 5.0) / (1.0 + t * 0.06);
      float lz = (fract((along + rf * t) / 24.0) - 0.5) * 24.0 / (2.0 + t * 0.12);
      float lamps = exp(-lat * lat - lz * lz) * smoothstep(0.03, 0.15, wr.y);
      flCoatOut += key * shine * (0.06 + 0.5 * gx2) * lamps * 1.2;
    }
  }
  #ifndef FL_FAR
  // warm light thrown back up off the road onto the lower body
  irradiance += uGnd * vec3(1.08, 1.0, 0.9) * (sat(0.35 - wn.y) * 1.6) * (1.0 - flGlass);
  #endif
  #ifdef FL_NEAR
  if (flNear > 1) {
    float hc = cos(vRot.x), hs = sin(vRot.x);
    mat2 toL = mat2(hc, hs, -hs, hc);
    vec3 ln = vec3(0.0, wn.y, 0.0), lr = vec3(0.0, wr.y, 0.0);
    ln.xz = toL * wn.xz; lr.xz = toL * wr.xz;
    reflectedLight.directDiffuse += beamLight(ln, lr, material.diffuseColor * (0.25 + 0.75 * max(flPaint, flCoat)), max(flCoat, flGlass));
  }
  #endif
  reflectedLight.indirectDiffuse += flThru;
  reflectedLight.directDiffuse *= 1.0 - flGlass * mix(0.55, 0.8, flCarGlass);
  radiance *= 1.0 - Fc; irradiance *= 1.0 - Fc;
  reflectedLight.directDiffuse *= 1.0 - Fc * 0.7;
}
`;

const AO = /* glsl */ `
{
  float dv = sat(dot(normal, geometryViewDir));
  reflectedLight.indirectDiffuse *= flAO;
  #ifdef FL_BUS
  // shaded enamel picks up cooler, greyer skylight
  float il = dot(reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722));
  reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, il * vec3(0.92, 1.0, 1.15), 0.18 * sat(flPaint * 2.0) * (1.0 - uEnv.y));
  #endif
  reflectedLight.indirectSpecular *= computeSpecularOcclusion(dv, flAO, material.roughness);
  reflectedLight.directDiffuse *= mix(0.5, 1.0, flAO);
  if (flTint > 0.0) {
    // tinted bus glazing: hold back the grazing sheen that washes the bands out
    float g = mix(0.75, 0.2, smoothstep(0.2, 0.8, 1.0 - dv));
    reflectedLight.indirectSpecular *= mix(1.0, g, flTint);
    reflectedLight.directSpecular *= mix(1.0, 0.25, flTint);
    flCoatOut *= mix(1.0, g, flTint);
  }
  reflectedLight.indirectSpecular += flCoatOut * computeSpecularOcclusion(dv, flAO, 0.1);
}
`;

/** Each batch holds one model at one level, so it needs only the features of its kind. */
export const BODY_KINDS = { near: ['FL_CAR', 'FL_NEAR'], van: ['FL_CAR', 'FL_NEAR', 'FL_LET'], car: ['FL_CAR', 'FL_LET'], bus: ['FL_BUS', 'FL_LET'], far: ['FL_FAR'] } as const;
export type BodyKind = keyof typeof BODY_KINDS;

export function facadeTexture(texels: Uint8Array) {
  const t = new THREE.DataTexture(texels, FAC_W, FAC_H);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/**
 * Kinds that share one program. Each program costs about half a second of compiling on a cold start; sharing all five
 * adds roughly a fifth to the fleet's own draw cost, and keeping the close-up cars apart halves that.
 */
export type BodyGroups = readonly (readonly BodyKind[])[];
export const BODY_GROUPS: Record<string, BodyGroups> = {
  split: [['near'], ['van'], ['car'], ['bus'], ['far']],
  two: [['near', 'van'], ['car', 'bus', 'far']],
  one: [['near', 'van', 'car', 'bus', 'far']],
};
/** `?fleetshare=split|two|one` */
export const bodyGroups = (q?: string | null): BodyGroups => (q && Object.hasOwn(BODY_GROUPS, q) ? BODY_GROUPS[q] : BODY_GROUPS.one);

const sources = new Map<string, (s: string, top?: boolean) => string>();
function sourceFor(group: readonly BodyKind[]) {
  const key = group.join('+');
  let f = sources.get(key);
  if (!f) {
    const fixed: Record<string, boolean> = {};
    for (const fl of FLAGS) {
      const on = group.filter((k) => (BODY_KINDS[k] as readonly string[]).includes(fl)).length;
      if (on === 0 || on === group.length) fixed[fl] = on > 0;
    }
    const memo = new Map<string, string>();
    f = (src, top = false) => { let o = memo.get(src); if (o === undefined) memo.set(src, (o = unify(src, fixed, top))); return o; };
    sources.set(key, f);
  }
  return f;
}

export function createBodyMaterial(u: Uniforms, kind: BodyKind, groups: BodyGroups = BODY_GROUPS.split) {
  const group = groups.find((g) => g.includes(kind)) ?? [kind];
  const shared = group.length > 1, U = sourceFor(group);
  const defs = shared ? 'uniform int uFlKind;\n' : '';
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0 });
  m.name = 'traffic-fleet';
  m.shadowSide = THREE.DoubleSide;
  extendMaterial(m, {
    id: `traffic-fleet-v2-${group.join('+')}`, uniforms: shared ? { ...u, uFlKind: { value: flagBits(BODY_KINDS[kind]) } } : u,
    apply(sh) {
      let v = sh.vertexShader;
      v = inject(v, 'common', VERT_PARS);
      v = inject(v, 'beginnormal_vertex', VERT_MAIN + 'objectNormal = flN;', 'after');
      v = inject(v, 'begin_vertex', 'transformed = flP;');
      v = inject(v, 'project_vertex', 'if (flGone) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
      sh.vertexShader = v;
      let f = sh.fragmentShader;
      f = inject(f, 'shadowmap_pars_fragment', defs + U(FRAG_PARS, true));
      f = inject(f, 'emissivemap_fragment', U(FRAG_MAIN));
      f = inject(f, 'lights_physical_fragment', U(AFTER_MAT));
      // Open the lighting chunks so the coat lobe follows the sun alone and the shared probe
      // lookup, already taken here, is skipped.
      const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
      const begin = chunks.lights_fragment_begin, end = chunks.lights_fragment_end;
      const hook = begin.indexOf('#ifndef SR_NO_DIRECT');
      f = f.replace('#include <lights_fragment_begin>', hook < 0 ? begin + U(SUN_COAT) : begin.slice(0, hook) + U(SUN_COAT) + begin.slice(hook));
      const skip = end.includes('srProbeShare') ? 'srProbeShare = 0.0;' : '';
      const probes = end.replace(/if \(SR_PR0\.x > 0\.5 &&/, 'if (false && SR_PR0.x > 0.5 &&');
      f = f.replace('#include <lights_fragment_end>', `vec3 flCoatOut = vec3(0.0);\n#ifdef SR_PROBES\n${skip}\n#endif\n${U(INDIRECT)}\n${probes}`);
      f = inject(f, 'aomap_fragment', U(AO));
      // Screen-space AO picks out facets on smooth panels; the mesh carries its own occlusion.
      f = inject(f, 'premultiplied_alpha_fragment', '#if defined(SR_LIT) && defined(OPAQUE)\ngl_FragColor.a = 1.0 - (1.0 - gl_FragColor.a) * mix(0.6, 0.0, max(flCoat, flGlass));\n#endif');
      sh.fragmentShader = f;
    },
  });
  return m;
}

export function createDepthMaterial(u: Uniforms) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.name = 'traffic-fleet-depth';
  extendMaterial(m, {
    id: 'traffic-fleet-depth-v1', uniforms: { uData: u.uData },
    apply(sh) {
      let v = inject(sh.vertexShader, 'common', DEPTH_PARS);
      v = inject(v, 'begin_vertex', 'vec3 flN = aNrm.xyz; transformed -= flN * (aMeta.y > 0.5 && aMeta.y < 6.5 ? 0.07 : 0.035); flPose(transformed, flN);');
      v = inject(v, 'project_vertex', 'if (flHidden()) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
      sh.vertexShader = v;
    },
  });
  return m;
}

/** Points along a headlamp beam at which it is fitted to the road. */
export const BEAM_ROWS = 8;

/** Contact shadows, headlamp pools and tail glow, sharing one premultiplied shader. */
export function createGroundMaterial(u: Uniforms) {
  const m = new THREE.ShaderMaterial({
    name: 'traffic-fleet-ground',
    uniforms: bindSharedUniforms({ ...u }),
    transparent: true, depthWrite: false, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    vertexShader: /* glsl */ `
      attribute vec4 gA; // pos, heading
      attribute vec4 gB; // halfL, halfW, pitch, fade
      attribute vec4 gC; // kind, brake, light amount, tail amount
      attribute vec4 gD; // head y, tail y, distant light amount, blink bits
      attribute vec4 gE; // head x, z, tail x, z (on beams gD and gE hold the road's rise at each row)
      uniform vec4 uEnv; uniform vec4 uHor; uniform float uPx; varying vec2 vW;
      varying vec2 vG; flat varying vec4 vB; flat varying vec4 vC; flat varying float vF; varying float vDist;
      flat varying vec3 vL; flat varying vec2 vAxle;
      void main() {
        vec3 p = position; // x -1..1, z 0..1, kind in y
        vL = vec3(0.0); vAxle = vec2(0.0); vW = vec2(0.0);
        if (p.y > 5.5) {
          // reflection of the lamps in the asphalt, drawn out toward the eye
          float two = step(0.5, gC.x) * step(gC.x, 1.5);
          float c = cos(gA.w), s = sin(gA.w);
          vec2 fwd = vec2(-s, -c), right = vec2(c, -s);
          vec2 to = cameraPosition.xz - gA.xz;
          float dist = max(length(to), 0.1);
          vec2 tc = to / dist;
          float facing = dot(tc, fwd), rear = step(facing, 0.0);
          vec3 l = rear > 0.5 ? vec3(gE.z, gD.y, gE.w) : vec3(gE.x, gD.x, gE.y);
          float eye = cameraPosition.y - gA.y;
          float amt = gD.z * smoothstep(0.1, 0.55, abs(facing)) * (1.0 - smoothstep(220.0, 320.0, dist)) * smoothstep(4.0, 12.0, dist) * (1.0 - smoothstep(8.0, 25.0, eye));
          vec2 mid = gA.xz - fwd * l.z;
          vec2 dir = cameraPosition.xz - mid;
          float dm = max(length(dir), 0.1);
          dir /= dm;
          vec2 across = vec2(-dir.y, dir.x);
          float wet = uHor.w;
          float len = min(dm * mix(0.35, 0.8, wet), mix(16.0, 60.0, wet));
          // half spacing of the pair as seen from here, and the width of each streak
          float gap = abs(dot(right, across)) * abs(l.x);
          float pxw = dm * uPx / projectionMatrix[1][1];
          float wid = max(rear > 0.5 ? 0.3 : 0.45, pxw * 1.6) * mix(1.0, 0.8, wet);
          float half_ = gap + wid * 3.2 + 0.1;
          int code = int(gD.w + 0.5);
          float vary = float(code >> 2) / 63.0;
          vec3 col = rear > 0.5 ? vec3(1.0, 0.02, 0.01) * (0.022 + 0.05 * min(gC.y, 1.0)) : mix(vec3(0.82, 0.9, 1.0), vec3(1.0, 0.88, 0.72), step(0.72, vary)) * 0.07;
          vL = col * amt * (0.8 + 0.4 * vary) * mix(1.0, 2.6, wet) * uEnv.z * (two > 0.5 ? 1.3 : 1.0);
          vAxle = vec2(gap, wid);
          float along = p.z * len;
          vec2 at = mid + dir * along + across * p.x * half_;
          // follow the plane the vehicle stands on
          float ahead = dot(at - gA.xz, fwd);
          vec3 w = vec3(at.x, gA.y + 0.06 + clamp(ahead, -6.0, 6.0) * sin(gB.z) + along * 0.004, at.y);
          vG = vec2(p.x * half_, p.z); vB = gB; vC = gC; vF = 4.0;
          vW = at;
          vec4 mv = viewMatrix * vec4(w, 1.0);
          vDist = mv.z;
          gl_Position = amt > 0.002 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        if (p.y > 1.5) {
          // glare around each lamp, continuous from a few metres out to the horizon
          float id = floor(p.y + 0.5) - 2.0;
          float rear = step(1.5, id), sx = mod(id, 2.0) * 2.0 - 1.0;
          float two = step(0.5, gC.x) * step(gC.x, 1.5), bus = step(1.5, gC.x);
          float c = cos(gA.w), s = sin(gA.w);
          vec3 l = rear > 0.5 ? vec3(sx * gE.z, gD.y, gE.w) : vec3(sx * gE.x, gD.x, gE.y);
          l.y -= l.z * sin(gB.z);
          vec3 w = vec3(c * l.x + s * l.z, l.y, -s * l.x + c * l.z) + gA.xyz;
          vec3 toCam = cameraPosition - w;
          float dist = length(toCam);
          vec3 tc = toCam / dist;
          vec3 fw = vec3(-s, 0.0, -c) * (1.0 - 2.0 * rear);
          // both lamps of a pair share one facing, taken from the middle of that end
          vec3 mid = gA.xyz + fw * abs(l.z) + vec3(0.0, l.y, 0.0);
          vec3 tm = normalize(vec3(cameraPosition.x - mid.x, 0.0, cameraPosition.z - mid.z) + 1e-5);
          float facing = dot(tm, fw);
          float outer = dot(tm, vec3(c, 0.0, -s) * sx);
          float one = two > 0.5 && sx < 0.0 ? 0.0 : 1.0;
          int code = int(gD.w + 0.5), bl = code & 3;
          float vary = float(code >> 2) / 63.0;
          bool blink = (bl & (sx < 0.0 ? 1 : 2)) != 0;
          float pxw = dist * uPx / projectionMatrix[1][1]; // metres per pixel
          float far = smoothstep(60.0, 450.0, dist);
          float away = smoothstep(8.0, 30.0, dist), grow = smoothstep(10.0, 28.0, dist);
          // the lamp on the far corner hides behind the body up close
          float corner = two > 0.5 ? 1.0 : mix(smoothstep(-0.9, -0.5, outer), 1.0, smoothstep(60.0, 140.0, dist));
          float brake = min(gC.y, 1.0);
          float vis, rad, k;
          vec3 col;
          if (rear > 0.5) {
            vis = smoothstep(mix(0.0, -0.35, away), 0.5, facing) * mix(0.25 + 0.75 * brake, 1.0, away);
            rad = max((0.4 + 0.15 * brake) * mix(0.5, 1.0, grow), pxw * mix(6.0, 4.0, far));
            k = mix(0.5, 3.2, grow) * (1.0 + 1.2 * brake) * mix(1.0, 1.2, far);
            col = vec3(1.0, 0.015 + 0.02 * brake, 0.008);
          } else {
            // headlamps glare hardest when the eye is inside the beam
            float beam = smoothstep(0.55, 0.97, facing) * (1.0 - smoothstep(0.08, 0.35, tc.y));
            vis = smoothstep(mix(-0.1, -0.35, away), 0.45, facing);
            rad = max((0.5 + 0.5 * beam + 0.1 * bus) * mix(0.5, 1.0, grow), pxw * mix(6.0 + 5.0 * beam, 4.0 + 2.0 * beam, far));
            k = mix(0.5 + 1.2 * beam, 2.4 + 6.0 * beam, away) * mix(1.0, 0.8, smoothstep(50.0, 200.0, dist)) * (1.0 + 0.2 * bus);
            col = vary > 0.72 ? vec3(1.0, 0.86, 0.68) : vec3(0.84, 0.92, 1.0);
          }
          vis *= corner * gD.z * one;
          // far away the pair closes up, so share the energy between the two
          float gapPx = abs(l.x) * 2.0 / pxw;
          float pair = two > 0.5 ? 0.8 : mix(0.5, 1.0, smoothstep(2.0, 10.0, gapPx));
          if (blink) { col = vec3(1.0, 0.4, 0.05); k = max(k, 3.0); }
          vL = col * vis * k * pair * (0.8 + 0.4 * vary) * uEnv.z;
          vF = 2.0;
          vAxle = vec2(rear > 0.5 ? 0.0 : 0.5 * away * (1.0 - far), vary * 6.283);
          // held clear of the body so the halo is not cut by its own bumper or the road
          float push = min(min(0.7 + rad * 0.8, 4.0), dist * 0.4);
          vec4 mv = viewMatrix * vec4(w + tc * push, 1.0);
          vG = vec2(p.x, p.z * 2.0 - 1.0); vB = gB; vC = gC; vDist = mv.z;
          vec2 ext = vec2(rad * (rear > 0.5 ? 1.25 : 1.1), rad * (rear > 0.5 ? 0.9 : 1.0)) * (1.0 - push / dist);
          mv.xy += vG * ext * step(0.001, vis);
          gl_Position = projectionMatrix * mv;
          return;
        }
        bool pool = p.y > 0.5;
        vec2 g;
        float lift = 0.03;
        if (pool) {
          int row = int(p.z * ${BEAM_ROWS - 1}.0 + 0.5);
          lift = 0.05 + (row < 4 ? gD[row] : gE[row - 4]);
          float len = (gC.x > 1.5 ? 26.0 : gC.x > 0.5 ? 14.0 : 22.0) * step(0.01, gC.z);
          g = vec2(p.x * (gB.y + 1.6 + p.z * 4.5), -gB.x + 0.3 - p.z * len);
          vF = 1.0;
          if (gC.z > 0.01) {
            // beams show less where the street itself is brightly lit
            float c0 = cos(gA.w), s0 = sin(gA.w), ahead = gB.x + 6.0;
            float street = dot(srCityIrradiance(gA.xyz + vec3(-s0 * ahead, 0.2, -c0 * ahead)), vec3(0.2126, 0.7152, 0.0722)) * uEnv.z;
            vL.x = mix(1.0, 0.6, smoothstep(0.05, 0.6, street));
          }
        } else {
          g = vec2(p.x * (gB.y + 1.0), mix(-gB.x - 0.9, gB.x + 0.9 + gC.w * 0.8, p.z));
          vF = 0.0;
          // axle positions, estimated from the body length
          vAxle = gC.x > 1.5 ? vec2(-gB.x + 2.75, gB.x - 3.3) : gC.x > 0.5 ? vec2(-0.64, 0.64) : vec2(-gB.x + 0.93, gB.x - 1.0);
        }
        vG = g; vB = gB; vC = gC;
        vec3 q = vec3(g.x, lift - g.y * sin(gB.z), g.y * cos(gB.z));
        float c = cos(gA.w), s = sin(gA.w);
        q = vec3(c * q.x + s * q.z, q.y, -s * q.x + c * q.z) + gA.xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0);
        vDist = (viewMatrix * vec4(q, 1.0)).z;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec4 uEnv; uniform vec4 uHor; uniform float uFog; uniform sampler2D uGlare; varying vec2 vW;
      varying vec2 vG; flat varying vec4 vB; flat varying vec4 vC; flat varying float vF; varying float vDist; flat varying vec3 vL; flat varying vec2 vAxle;
      float rbox(vec2 p, vec2 b, float r) { vec2 d = abs(p) - b + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
      void main() {
        float a = 0.0; vec3 c = vec3(0.0);
        float fogK = exp(-uFog * uFog * vDist * vDist);
        vec2 hb = vB.yx;
        if (vF > 3.5) {
          float t = vG.y;
          // each lamp's streak runs straight at the eye; the two merge as they near it
          float x = abs(abs(vG.x) - vAxle.x * (1.0 - t * 0.5)) / (vAxle.y * (1.0 + t * 1.2));
          float lobe = 1.0 / (1.0 + x * x * 2.5);
          lobe *= lobe;
          vec4 g = texture2D(uGlare, vW * vec2(0.45, 0.45));
          float fall = smoothstep(0.0, 0.12, t) * pow(1.0 - t, 1.6);
          float k = lobe * fall * (0.7 + 0.7 * g.b) * (0.75 + 0.5 * g.a);
          gl_FragColor = vec4(vL * k * fogK, 0.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        if (vF > 1.5) {
          float r2 = dot(vG, vG);
          if (r2 > 1.0) discard;
          float cs = cos(vAxle.y), sn = sin(vAxle.y);
          vec2 q = mat2(cs, sn, -sn, cs) * vG;
          vec2 g = texture2D(uGlare, q * 0.5 + 0.5).rg;
          g *= g;
          gl_FragColor = vec4(vL * (g.r + g.g * 0.12 * vAxle.x) * mix(1.0, fogK, 0.5), 0.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        if (vF > 0.5) {
          // one broad, dim wash reaching down the lane
          float d = -vG.y - vB.x + 0.3;
          float two = step(0.5, vC.x) * step(vC.x, 1.5);
          float len = vC.x > 1.5 ? 26.0 : two > 0.5 ? 14.0 : 22.0;
          float spread = 0.9 + d * 0.16;
          float x = vG.x / (spread + hb.x * 0.5 * (1.0 - two));
          float l = exp(-x * x * 1.6);
          float fall = smoothstep(0.3, 5.0, d) * (1.0 - smoothstep(len * 0.3, len * 0.95, d)) / (1.0 + d * 0.08);
          float edgeX = 1.0 - smoothstep(0.6, 1.0, abs(vG.x) / (vB.y + 1.6 + d / len * 4.5));
          c = vec3(1.0, 0.93, 0.85) * l * fall * edgeX * vC.z * vL.x * uEnv.z * 0.11 * fogK;
        } else {
          float r = min(0.45, hb.x * 0.8);
          float sd = rbox(vG, hb - vec2(0.04, 0.08), r);
          float core = 1.0 - smoothstep(-0.4, 0.15, sd);
          float halo = 1.0 - smoothstep(-0.25, 0.85, sd);
          a = 0.5 * core + 0.4 * halo * halo;
          // from afar the patch under the body is hidden, so the shade around it carries the weight
          float away = smoothstep(20.0, 90.0, -vDist);
          a = mix(a, 0.92 * (1.0 - smoothstep(0.0, 0.75, sd)), away);
          // each tyre presses a darker patch into the road
          float two = step(0.5, vC.x) * step(vC.x, 1.5);
          vec2 tq = vec2((abs(vG.x) - (hb.x - 0.14) * (1.0 - two)) / 0.24, (abs(vG.y - vAxle.x) < abs(vG.y - vAxle.y) ? vG.y - vAxle.x : vG.y - vAxle.y) / 0.36);
          a = min(0.95, a + 0.3 * exp(-dot(tq, tq)));
          a *= two > 0.5 ? 0.6 : 1.0;
          if (vC.w > 0.0) {
            // a faint tint just behind the bumper; only wet roads carry more
            float wet = uHor.w;
            float d = vG.y - vB.x, dd = max(d, 0.0);
            float lx = hb.x * 0.75 * (1.0 - two);
            float g = exp(-dd * mix(4.0, 1.8, wet)) * exp(-pow(abs(abs(vG.x) - lx) / 0.35, 2.0));
            g *= smoothstep(-0.15, 0.1, d) * (1.0 - smoothstep(0.8, 1.6, d));
            c = vec3(1.0, 0.08, 0.05) * g * vC.w * (0.008 + 0.035 * vC.y) * (1.0 + 3.0 * wet) * uEnv.z * fogK;
          }
        }
        gl_FragColor = vec4(c * vB.w, a * vB.w * fogK);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  // resolved at compile time, once the city lighting is up
  m.onBeforeCompile = (sh) => { sh.vertexShader = SR_GLSL + cityLightGlsl() + sh.vertexShader; };
  return m;
}
