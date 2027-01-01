/** The one surface shader for karts, drivers, items and the recovery tug. */
import * as THREE from 'three';
import { BONES, KB, LIVERY_GAIN, LIVERY_REF } from './format';
import { RIG_GLSL, type Rig } from './light';

/** Metres covered by a normalised position in merged vehicle geometry. */
export const SPACE = 4;

const VERT = /* glsl */ `
attribute vec4 aPos; attribute vec4 aNrm; attribute vec4 aCol; attribute vec4 aSrf; attribute vec4 aSkin; attribute vec2 aUv;
uniform vec4 uRig;
varying vec3 vW; varying vec3 vN; varying vec4 vC; varying vec4 vS; varying vec4 vE; varying vec2 vUv;
#ifdef SKIN
uniform vec4 uBones[${BONES * 3}];
uniform vec3 uLiv1; uniform vec3 uLiv2; uniform vec3 uLiv3;
uniform vec4 uLamp;   // head, tail, boost, aux
uniform vec4 uInst;   // decal offset xy, flash, ghost (negative: emphasis for a rival)
uniform vec3 uFlash;
varying vec3 vO;
flat varying int vK;  // 1 hazard, 2 planks, 3 tyre; +4 own kart maps, +8 own driver maps, +16 driver, +32 paint
vec3 xf(int b, vec4 p) { int i = b * 3; return vec3(dot(uBones[i], p), dot(uBones[i + 1], p), dot(uBones[i + 2], p)); }
#else
uniform vec4 uBox;    // origin, scale
attribute vec4 aInst; // morph, glow, seed + 2 * fade step, motion
varying float vFade;
#ifdef MORPH
attribute vec4 aMorph;
#endif
#endif
void main() {
  int cd = int(aPos.w + 0.5);
  int slot = cd & 3, ch = (cd >> 2) & 7;
  vec3 c = aCol.rgb * aCol.rgb;
  float e = aSrf.z * 4.0;
  vec2 uv = aUv;
  vec3 n = aNrm.xyz;
  vec4 w;
#ifdef SKIN
  vec4 p = vec4(aPos.xyz * (${SPACE.toFixed(1)} / 32767.0), 1.0);
  vO = p.xyz;
  int b0 = int(aSkin.x * 255.0 + 0.5), b1 = int(aSkin.y * 255.0 + 0.5);
  bool drv = b0 >= ${KB.count};
  vK = ((cd & 256) != 0 ? 1 : (cd & 512) != 0 ? 2 : (cd & 2048) != 0 ? 3 : 0) + ((cd & 1024) != 0 ? (drv ? 8 : 4) : 0) + (drv ? 16 : 0) + (slot > 0 ? 32 : 0);
  vec3 q = xf(b0, p); vec3 nn = xf(b0, vec4(n, 0.0));
  if (aSkin.z > 0.0) { q = mix(q, xf(b1, p), aSkin.z); nn = mix(nn, xf(b1, vec4(n, 0.0)), aSkin.z); }
  w = modelMatrix * vec4(q, 1.0);
  vN = mat3(modelMatrix) * nn;
  vec3 tint = vec3(1.0);
  if (slot > 0) tint = ${LIVERY_GAIN.toFixed(1)} * mix(vec3(${LIVERY_REF.toFixed(2)}), slot == 1 ? uLiv1 : slot == 2 ? uLiv2 : uLiv3, aCol.a);
  if ((cd & 32) != 0) uv += uInst.xy;
  float lv = ch == 1 ? uLamp.x : ch == 2 ? uLamp.y : ch == 4 ? uLamp.z : ch == 5 ? uLamp.w : ch == 6 ? 0.4 + 0.6 * pow(0.5 + 0.5 * sin(uRig.y * 9.0), 3.0) : 1.0;
  // Unlit lenses read darker than their light.
  float lens = ch == 0 || ch == 3 ? 1.0 : mix(0.18, 0.5, clamp(lv, 0.0, 1.0));
  vC = vec4(c * tint * lens, aNrm.w);
  vE = vec4(c * tint * e * lv, (cd & 64) != 0 ? 1.0 : 0.0);
#else
  vec3 q = aPos.xyz / 32767.0;
  #ifdef MORPH
  q = mix(q, aMorph.xyz / 32767.0, aInst.x);
  #endif
  q = uBox.xyz + q * uBox.w;
  float step_ = floor(aInst.z * 0.5); vFade = step_ / 63.0;
  float t = uRig.y + (aInst.z - step_ * 2.0) * 7.3, fl = aSkin.w;
  if (fl > 0.0) {
    if (aSkin.x > 0.0) { float a = fl * fl * (0.06 + 0.1 * aInst.w); q.x += sin(t * 13.0 - fl * 9.0 + q.x * 3.0) * a; q.y += sin(t * 9.0 - fl * 6.0) * a * 0.6; }
    else q.z += sin(t * 17.0 + q.x * 9.0 + q.y * 7.0) * fl * 0.05 * (0.3 + aInst.w);
  }
  mat4 M = modelMatrix * instanceMatrix;
  w = M * vec4(q, 1.0);
  vN = mat3(M) * n;
  float lv = aInst.y;
  if (ch == 6) lv *= 0.55 + 0.75 * (0.5 + 0.5 * sin(aSkin.y * 255.0 / 200.0 * 18.85 - uRig.y * 7.5));
  vC = vec4(c, aNrm.w);
  vE = vec4(c * e * lv, (cd & 64) != 0 ? 1.0 : 0.0);
#endif
  vS = aSrf; vUv = uv; vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
${RIG_GLSL}
uniform sampler2D uAtlas; uniform samplerCube uEnv; uniform vec2 uEnvK;
#ifdef SKIN
uniform vec4 uInst; uniform vec3 uFlash; varying vec3 vO; flat varying int vK;
#else
varying float vFade;
#endif
#ifdef HERO
uniform sampler2D uColA; uniform sampler2D uSrfA; uniform sampler2D uColB; uniform sampler2D uSrfB;
#endif
varying vec3 vW; varying vec3 vN; varying vec4 vC; varying vec4 vS; varying vec4 vE; varying vec2 vUv;

float hash1(float x) { return fract(sin(x * 91.7) * 4375.85); }

// What paint and chrome mirror: the scene's environment, given a crisper horizon and skyline.
vec3 envAt(vec3 R, float r) {
  float w = 0.02 + r * 0.6, night = uRig.x;
  vec3 skyA = uSky * 0.3183, gndA = uGround * 0.3183, sunA = uSun * 0.3183;
  vec3 base;
  if (uEnvK.y > 0.0) { float k = clamp(r, 0.0, 1.0); base = textureLod(uEnv, R, uEnvK.x * k * (2.0 - k)).rgb * uEnvK.y; }
  else base = mix(gndA * 0.8, mix(skyA * 1.2 + sunA * 0.1, skyA * 0.8, clamp(R.y * 1.5, 0.0, 1.0)), smoothstep(-w, w, R.y));
  float sharp = 1.0 - smoothstep(0.1, 0.6, r);
  if (sharp <= 0.0) return base;
  float az = atan(R.z, R.x) * 0.15915 + 0.5;
  float cell = floor(az * 36.0), h = 0.05 + 0.3 * hash1(cell) * hash1(cell + 7.0) * 1.6;
  float wall = (1.0 - smoothstep(h - w, h + w, R.y)) * smoothstep(-w, w, R.y);
  float tone = 0.35 + 0.9 * hash1(cell + 3.0);
  vec3 city = mix(gndA, skyA, 0.5) * tone;
  float win = step(0.6, hash1(floor(az * 180.0) + floor(R.y * 30.0) * 17.0));
  city += vec3(1.0, 0.72, 0.42) * win * night * 1.6 * uRig.w;
  // Bright band over the skyline and a dark road below give lacquer its contrast.
  vec3 c = base * mix(1.2, 2.2, smoothstep(0.05, 0.6, R.y) * (1.0 - night * 0.6));
  c += (skyA + sunA * 0.4) * exp(-max(R.y - 0.15, 0.0) * 4.0) * 0.8 * (1.0 - night);
  // Long bright openings overhead draw streaks along the bodywork.
  float streak = smoothstep(0.55, 0.75, sin(az * 31.4 + R.y * 3.0) * 0.5 + 0.5) * smoothstep(0.3, 0.45, R.y) * (1.0 - smoothstep(0.7, 0.85, R.y));
  c += (skyA + sunA * 0.5) * streak * 1.2 * (1.0 - night);
  c = mix(c, city * 0.8, wall * 0.85);
  c = mix(c, gndA * 0.35, smoothstep(0.0, -0.12 - w, R.y) * 0.8);
  // Overhead lamps after dark.
  float lamp = smoothstep(0.86, 0.95, fract(az * 7.0 + 0.3)) * smoothstep(0.25, 0.32, R.y) * (1.0 - smoothstep(0.42, 0.5, R.y));
  c += vec3(1.0, 0.8, 0.6) * lamp * night * 5.0 * uRig.w;
  return mix(base, c, sharp);
}

float ggx(float nh, float r) { float a = max(r * r, 0.03); a *= a; float d = nh * nh * (a - 1.0) + 1.0; return min(a / (3.1416 * d * d) * 0.25, 16.0); }

void main() {
#ifndef SKIN
  // Screen-door fade keeps faded pickups in the opaque pass.
  if (vFade > 0.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < vFade) discard;
#endif
  vec3 toC = cameraPosition - vW; float dist = length(toC); vec3 V = toC / dist;
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 N0 = N;
  float rough = vS.x, metal = vS.y, coat = vS.w, ao = vC.a;
  vec3 tex;
  float drv = 0.0, tyre = 0.0, paintK = 0.0;
#ifdef SKIN
  int kind = vK & 3;
  drv = (vK & 16) != 0 ? 1.0 : 0.0; tyre = kind == 3 ? 1.0 : 0.0; paintK = (vK & 32) != 0 ? 1.0 : 0.0;
#endif
#ifdef HERO
  vec3 dp1 = dFdx(vW), dp2 = dFdy(vW); vec2 du1 = dFdx(vUv), du2 = dFdy(vUv);
  if ((vK & 12) != 0) {
    vec3 s;
    if ((vK & 4) != 0) { tex = textureGrad(uColA, vUv, du1, du2).rgb; s = textureGrad(uSrfA, vUv, du1, du2).rgb; }
    else { tex = textureGrad(uColB, vUv, du1, du2).rgb; s = textureGrad(uSrfB, vUv, du1, du2).rgb; }
    rough = s.z;
    vec3 p2 = cross(dp2, N), p1 = cross(N, dp1);
    vec3 T = p2 * du1.x + p1 * du2.x, B = p2 * du1.y + p1 * du2.y;
    float sg = dot(cross(dp1, dp2), N) < 0.0 ? -1.0 : 1.0;
    T -= N * dot(N, T); B -= N * dot(N, B);
    float lt = dot(T, T), lb = dot(B, B);
    if (lt > 1e-24 && lb > 1e-24) {
      vec2 m = (s.xy * 2.0 - 1.0) * sg;
      N = normalize(T * inversesqrt(lt) * m.x + B * inversesqrt(lb) * m.y + N * sqrt(max(1.0 - dot(m, m), 0.1)));
    }
  } else tex = textureGrad(uAtlas, vUv, du1, du2).rgb;
#else
  tex = texture2D(uAtlas, vUv).rgb;
#endif
  vec3 alb = vC.rgb * tex;
#ifdef SKIN
  if (kind == 1) {
    float h = (vO.x + vO.y + vO.z) * 8.0, w = clamp(fwidth(h), 0.02, 0.5);
    alb = mix(vec3(0.015), alb, mix(smoothstep(0.5 - w, 0.5 + w, abs(fract(h) - 0.5) * 2.0), 0.5, smoothstep(0.3, 0.5, w)));
  } else if (kind == 2) {
    float h = (vO.y + abs(vO.x) * 0.35) / 0.09, w = fwidth(h), row = floor(h);
    float tone = 0.85 + 0.3 * fract(sin(row * 12.9898 + floor(vO.z / 1.1 + row * 0.37) * 7.1) * 437.58);
    float seam = 1.0 - smoothstep(0.02, 0.04 + w, 0.5 - abs(fract(h) - 0.5));
    alb *= mix(tone * (1.0 - 0.6 * seam), 1.0, smoothstep(0.25, 0.6, w));
  } else if (kind == 3) {
    alb = vec3(0.016, 0.016, 0.018) + min(alb, vec3(0.3)) * 0.08; rough = clamp(rough, 0.5, 0.75); metal = 0.0; coat = 0.0;
  }
  if (drv < 0.5) {
    // The road hides the sky low on the body.
    ao *= mix(0.55, 1.0, smoothstep(0.02, 0.4, vO.y));
    if (paintK > 0.5 && vE.w < 0.5) {
      coat = 1.0; rough = min(rough, 0.35);
      // Deeper, richer pigment under the lacquer.
      float l = dot(alb, vec3(0.2126, 0.7152, 0.0722));
      alb = max(mix(vec3(l), alb, 1.2), 0.0) * 0.85;
    }
  }
#endif
  rough = clamp(rough, 0.08, 1.0);
  float nl = dot(N, uSunDir), nv = clamp(dot(N, V), 1e-3, 1.0), nv0 = clamp(dot(N0, V), 1e-3, 1.0);
  float diff = max(nl, 0.0);
  diff = mix(diff, max(nl * 0.75 + 0.25, 0.0), drv * 0.6);
  diff = mix(diff, 0.35 + 0.5 * abs(nl), vE.w);
  vec3 amb = mix(uGround * 0.8, uSky, mix(N.y * 0.5 + 0.5, 0.8, vE.w));
  vec3 dif = alb * (1.0 - metal);
  float sunVis = mix(0.35, 1.0, ao);
  vec3 col = dif * (uSun * diff * sunVis + amb * ao * ao * 0.95 + amb * ao * 0.1) * 0.3183;

  vec3 L = uSunDir, H = normalize(L + V);
  float nh = max(dot(N, H), 0.0), fr = pow(1.0 - nv, 5.0);
#ifdef SKIN
  // A soft key over the camera's shoulder models the side the player sees.
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), V) + 1e-4);
  vec3 K = normalize(V * 0.6 + vec3(0.0, 0.9, 0.0) + side * 0.6);
  vec3 keyC = (uSky * 0.5 + uSun * 0.25) * 0.3183 * (0.35 + uRig.z * 2.0);
  float nk = max(dot(N, K), 0.0);
  col += dif * keyC * nk * ao;
  // Rim from the sky separates the silhouette from the road.
  col += (dif + 0.04) * uSky * 0.3183 * pow(1.0 - nv0, 3.0) * (0.6 + 0.8 * drv) * ao * smoothstep(-0.2, 0.5, N0.y);
  if (uInst.w < 0.0) {
    // Rivals after dark: a broader rim and a little lift keep them apart from the road.
    float k = -uInst.w, edge = pow(1.0 - nv0, 2.0) * smoothstep(-0.4, 0.3, N0.y);
    vec3 rimC = mix(vec3(1.0, 0.92, 0.82), clamp(alb * 3.0, 0.0, 1.0), 0.35);
    col += (rimC * edge * 0.75 + alb * 0.3 * (0.5 + 0.5 * N.y)) * k * mix(0.5, 1.0, ao) * (1.0 - 0.6 * tyre) * uRig.w;
  }
#endif

  vec3 R = normalize(mix(reflect(-V, N), N, rough * rough * rough * rough));
  float spec = mix(1.0, 0.25, tyre) * mix(1.0, mix(1.0, 0.45, smoothstep(0.5, 0.8, rough)), drv);
  vec3 f0 = mix(vec3(0.04 * spec), alb, metal);
  vec3 F = f0 + (max(vec3((1.0 - rough) * spec), f0) - f0) * fr;
  float so = clamp(ao * ao * 1.3, 0.0, 1.0);
  float lit = step(0.0, nl) * ao;
  col += envAt(R, rough) * F * so;
  col += uSun * F * ggx(nh, rough) * max(nl, 0.0) * ao;
#ifdef SKIN
  vec3 HK = normalize(K + V);
  col += keyC * 3.1416 * F * ggx(max(dot(N, HK), 0.0), max(rough, 0.25)) * nk * ao;
#endif
  if (coat > 0.01) {
    vec3 Nc = normalize(mix(N0, N, 0.5));
    float nvc = clamp(dot(Nc, V), 1e-3, 1.0);
    float fc = (0.1 + 0.9 * pow(1.0 - nvc, 3.5)) * coat;
    col *= 1.0 - fc * 0.7;
    col += envAt(reflect(-V, Nc), 0.03) * fc * mix(0.5, 1.0, so) * 1.3;
    col += uSun * ggx(max(dot(Nc, H), 0.0), 0.12) * 0.08 * coat * lit;
#ifdef SKIN
    col += keyC * 3.1416 * ggx(max(dot(Nc, HK), 0.0), 0.2) * 0.12 * coat * so;
#endif
  }
  vec3 em = vE.rgb * tex * uRig.w;
#ifdef SKIN
  col += uFlash * uInst.z * (0.08 + 1.2 * pow(1.0 - nv, 2.5)) * uRig.w;
  if (uInst.w > 0.0) {
    float rim = pow(1.0 - nv, 2.0);
    gl_FragColor = vec4(vec3(0.35, 0.95, 1.0) * (0.5 + rim * 1.4) * uRig.w, clamp(uInst.w * (0.6 + rim * 1.6), 0.0, 0.9));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
#else
  // Items stay legible far off and after dark.
  float farK = smoothstep(10.0, 50.0, dist);
  col += alb * (0.08 + 0.3 * uRig.x + 0.12 * farK) * uRig.w;
  col += mix(vec3(1.0), alb, 0.5) * pow(1.0 - nv, 3.0) * (0.05 + 0.25 * farK) * uRig.w;
#endif
  col += em;
  col = mix(col, uFog, fogAt(dist));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export type Shared = Rig & { uAtlas: { value: THREE.Texture | null }; uEnv: { value: THREE.Texture }; uEnvK: { value: THREE.Vector2 } };

let blank: THREE.CubeTexture | null = null;
function blankCube() {
  if (!blank) {
    blank = new THREE.CubeTexture(Array.from({ length: 6 }, () => new THREE.DataTexture(new Uint8Array(4), 1, 1)) as never);
    blank.needsUpdate = true;
  }
  return blank;
}
export const makeShared = (rig: Rig, atlas: THREE.Texture | null = null): Shared => ({ ...rig, uAtlas: { value: atlas }, uEnv: { value: blankCube() }, uEnvK: { value: new THREE.Vector2() } });

/** Reflect the scene's prefiltered environment when it has one. */
export function useEnv(sh: Shared, env: THREE.Texture | null, gain: number) {
  const t = env as (THREE.Texture & { isPMREMTexture?: boolean }) | null;
  if (t?.isPMREMTexture && t.mipmaps?.length) { sh.uEnv.value = t; sh.uEnvK.value.set(t.mipmaps.length - 1, gain); }
  else if (sh.uEnvK.value.y) { sh.uEnv.value = blankCube(); sh.uEnvK.value.set(0, 0); }
}

export interface SkinUniforms {
  uBones: { value: Float32Array };
  uLiv1: { value: THREE.Color }; uLiv2: { value: THREE.Color }; uLiv3: { value: THREE.Color };
  uLamp: { value: THREE.Vector4 };
  uInst: { value: THREE.Vector4 };
  uFlash: { value: THREE.Color };
}

/** Close-up maps of one model: colour, and tangent normal xy with roughness. */
export interface OwnMaps { col: THREE.Texture; srf: THREE.Texture }

export function skinMaterial(sh: Shared, ghost = false, own?: { kart: OwnMaps | null; driver: OwnMaps | null }): THREE.ShaderMaterial & { uniforms: Shared & SkinUniforms } {
  const hero = own && (own.kart || own.driver) ? { uColA: { value: own.kart?.col ?? sh.uAtlas.value }, uSrfA: { value: own.kart?.srf ?? sh.uAtlas.value }, uColB: { value: own.driver?.col ?? sh.uAtlas.value }, uSrfB: { value: own.driver?.srf ?? sh.uAtlas.value } } : null;
  const m = new THREE.ShaderMaterial({
    name: hero ? 'phone-kart-hero' : 'phone-kart', vertexShader: VERT, fragmentShader: FRAG, defines: hero ? { SKIN: '', HERO: '' } : { SKIN: '' },
    uniforms: { ...sh, ...hero, uBones: { value: new Float32Array(BONES * 12) }, uLiv1: { value: new THREE.Color() }, uLiv2: { value: new THREE.Color() }, uLiv3: { value: new THREE.Color() }, uLamp: { value: new THREE.Vector4(0.3, 0.3, 0, 0) }, uInst: { value: new THREE.Vector4(0, 0, 0, 0) }, uFlash: { value: new THREE.Color(1, 1, 1) } },
    transparent: ghost, depthWrite: true,
  });
  return m as THREE.ShaderMaterial & { uniforms: Shared & SkinUniforms };
}

export function itemMaterial(sh: Shared, origin: readonly number[], scale: number, morph: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'phone-item', vertexShader: VERT, fragmentShader: FRAG, defines: morph ? { MORPH: '' } : {}, side: THREE.DoubleSide,
    uniforms: { ...sh, uBox: { value: new THREE.Vector4(origin[0], origin[1], origin[2], scale) } },
  });
}

/** Write a matrix as three rows. */
export function putBone(a: Float32Array, i: number, m: THREE.Matrix4) {
  const e = m.elements, o = i * 12;
  a[o] = e[0]; a[o + 1] = e[4]; a[o + 2] = e[8]; a[o + 3] = e[12];
  a[o + 4] = e[1]; a[o + 5] = e[5]; a[o + 6] = e[9]; a[o + 7] = e[13];
  a[o + 8] = e[2]; a[o + 9] = e[6]; a[o + 10] = e[10]; a[o + 11] = e[14];
  // three only treats a flat uniform array as flat when its first value is nonzero.
  if (o === 0 && a[0] === 0) a[0] = 1e-7;
}
