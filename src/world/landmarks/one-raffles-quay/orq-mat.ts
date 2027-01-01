// Baked facade materials of One Raffles Quay. One atlas holds, for each of the eight tower faces, the office light
// at night, the composed daylight curtain wall with traced reflections of the neighbouring towers, and a coarse map
// of those reflections. Faces are found from the world position, so every LOD reads the same detail.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { moduleLoad } from '../_kit/moduleload';
import { surface, surfaceInput, type Surface, type UberExtension } from '../_kit/kit';

const ATLAS = 'landmarks/one-raffles-quay/orq-mat-facade.webp';

// A one-texel stand-in keeps the drawn facade until the atlas arrives.
const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blank.needsUpdate = true;
const slot: THREE.IUniform<THREE.Texture> = { value: blank };

async function load() {
  // The extension is created on the main thread, whose texture wins over the blank one of a worker build.
  if (typeof window === 'undefined' || typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return;
  try {
    const buf = await assetIO.tryRead(ATLAS);
    if (!buf) return;
    const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }));
    // A canvas lets the kit block-compress the atlas.
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    c.getContext('2d')!.drawImage(img, 0, 0);
    img.close();
    const t = new THREE.CanvasTexture(c);
    t.name = 'one-raffles-quay-orq-mat';
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8; t.needsUpdate = true;
    slot.value = t;
  } catch (e) { console.warn('one-raffles-quay facade atlas unavailable', e); }
}
// Settles before any tower that shares the facade program builds.
moduleLoad(load());

/** Mark a surface for the baked materials. 1: louvre band, 2: reveal, 3: spine. */
export function orqTag(s: Surface, tag: number): Surface {
  const i = surfaceInput(s.index);
  return surface({ ...i, params: [0, 1, 2, 3, 4, 5].map((k) => i.params?.[k] ?? 0).concat(tag) });
}

const PARS = /* glsl */`
uniform sampler2D uOmTex;
// Per face: start and width along the face (m), panes, floors. North Tower sides 0-3, South Tower 4-7.
const vec4 OM_FACE[8] = vec4[8](vec4(-28.0000, 56.0000, 37.0000, 58.0000), vec4(-19.8000, 39.8000, 27.0000, 58.0000), vec4(-28.0000, 56.0000, 37.0000, 58.0000), vec4(-20.0000, 39.8000, 27.0000, 58.0000), vec4(-25.0000, 50.0000, 33.0000, 33.0000), vec4(-24.5000, 49.0000, 33.0000, 33.0000), vec4(-25.0000, 50.0000, 33.0000, 33.0000), vec4(-24.5000, 49.0000, 33.0000, 33.0000));
const vec4 OM_NIGHT[8] = vec4[8](vec4(0.003906, 0.003906, 0.144531, 0.453125), vec4(0.148438, 0.003906, 0.105469, 0.453125), vec4(0.253906, 0.003906, 0.144531, 0.453125), vec4(0.398438, 0.003906, 0.105469, 0.453125), vec4(0.003906, 0.464844, 0.128906, 0.257812), vec4(0.132812, 0.464844, 0.128906, 0.257812), vec4(0.261719, 0.464844, 0.128906, 0.257812), vec4(0.390625, 0.464844, 0.128906, 0.257812));
const vec4 OM_DAY[8] = vec4[8](vec4(0.511719, 0.003906, 0.108398, 0.396484), vec4(0.620117, 0.003906, 0.079102, 0.396484), vec4(0.699219, 0.003906, 0.108398, 0.396484), vec4(0.807617, 0.003906, 0.079102, 0.396484), vec4(0.511719, 0.408203, 0.096680, 0.225586), vec4(0.608398, 0.408203, 0.096680, 0.225586), vec4(0.705078, 0.408203, 0.096680, 0.225586), vec4(0.801758, 0.408203, 0.096680, 0.225586));
const vec4 OM_ENV[8] = vec4[8](vec4(0.003906, 0.732422, 0.054199, 0.169922), vec4(0.058105, 0.732422, 0.039551, 0.169922), vec4(0.097656, 0.732422, 0.054199, 0.169922), vec4(0.151855, 0.732422, 0.039551, 0.169922), vec4(0.199219, 0.732422, 0.048340, 0.096680), vec4(0.247559, 0.732422, 0.048340, 0.096680), vec4(0.295898, 0.732422, 0.048340, 0.096680), vec4(0.344238, 0.732422, 0.048340, 0.096680));
// World to the North and South Tower frames.
const mat2 OM_R0 = mat2(0.8485, 0.5292, -0.5292, 0.8485), OM_R1 = mat2(0.9004, 0.4350, -0.4350, 0.9004);

vec3 omC = vec3(0.0);
float omK = 0.0;
float omLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// Display-linear colour to scene radiance.
vec3 omScene(vec3 c) {
  vec3 y = max(c, 0.0), lo = min(y, 0.8);
  vec3 s = pow(0.3334 * lo / (1.0 - 0.9927 * lo), vec3(0.6897)) * 1.08 + max(y - 0.8, 0.0) * 2.5;
#ifdef SR_LIT
  return s * (srBound ? 1.0 / max(srExposure, 0.5) : 0.6);
#else
  return s * 0.6;
#endif
}
vec3 omTex(vec4 r, vec2 t, vec2 dx, vec2 dy) {
  vec2 m = 1.0 / (r.zw * 2048.0);
  return textureGrad(uOmTex, r.xy + clamp(vec2(t.x, 1.0 - t.y), m, 1.0 - m) * r.zw, dx * r.zw * vec2(1.0, -1.0), dy * r.zw * vec2(1.0, -1.0)).rgb;
}
// Soft limit on brightness that keeps the hue.
vec3 omCap(vec3 c, float top) {
  float l = omLum(c), k = top * 0.4;
  if (l <= k) return c;
  float r = top - k;
  return c * ((k + r * (1.0 - exp(-(l - k) / r))) / l);
}

// Night: window gain, body level, saturation, soft limit, grid strength.
const float OM_GAIN = 1.9, OM_BODY = 0.0095, OM_SAT = 0.7, OM_CAP = 1.1, OM_GRID = 1.6;
// Dusk: body level and window gain relative to night.
const float OM_DUSK_BODY = 0.0018, OM_DUSK_GAIN = 0.36;
const vec3 OM_NIGHT_TINT = vec3(0.85, 0.95, 1.1) * OM_BODY, OM_DUSK_TINT = vec3(0.95, 1.0, 1.08) * OM_DUSK_BODY;
`;

const CODE = /* glsl */`
int omKind = t7.x < 0.0 ? int(-t7.x + 0.5) : 0;
int omTag = int(lmU1.z + 0.5);
// Office glazing of the towers; seed 17 is the strip over the link.
bool omGlass = omKind == 1 && lmU1.x > 0.0 && t8.x < 0.5 && t4.y != 17.0;
bool omCrown = omKind == 3 && lmU1.x > 0.0;
vec3 omDx = dFdx(vLmWorld), omDy = dFdy(vLmWorld);
if ((omGlass || omCrown || omTag > 0) && abs(lmWorldN.y) < 0.5 && textureSize(uOmTex, 0).x > 1) {
  omMine = true;
  vec2 lp = OM_R0 * (vLmWorld.xz - vec2(-97.6, 166.0));
  vec2 ln = OM_R0 * lmWorldN.xz;
  vec3 Vw = normalize(vLmWorld - cameraPosition);
  vec2 rx = OM_R0 * omDx.xz, ry = OM_R0 * omDy.xz;
  float y = vLmWorld.y - 4.0;
  int tw = 0;
  if (lp.x < -40.0) { tw = 1; lp = OM_R1 * (lp - vec2(-76.8, 29.6)); ln = OM_R1 * ln; rx = OM_R1 * rx; ry = OM_R1 * ry; }
  int side = abs(ln.x) > abs(ln.y) ? (ln.x > 0.0 ? 1 : 3) : (ln.y > 0.0 ? 2 : 0);
  vec2 n2 = side == 0 ? vec2(0, -1) : side == 1 ? vec2(1, 0) : side == 2 ? vec2(0, 1) : vec2(-1, 0);
  vec2 r2 = vec2(n2.y, -n2.x);
  int fi = tw * 4 + side;
  vec4 F = OM_FACE[fi];
  vec2 ext = vec2(F.y, F.w * 4.25);
  vec2 t = vec2(dot(lp, r2) - F.x, y) / ext;
  vec2 dx = vec2(dot(rx, r2), omDx.y) / ext, dy = vec2(dot(ry, r2), omDy.y) / ext;
  vec2 cell = t * F.zw;
  vec2 cw = max((abs(dx) + abs(dy)) * F.zw, vec2(1e-4));
  float fres = pow(1.0 - clamp(-dot(Vw, lmWorldN), 0.0, 1.0), 4.0);
  float night = smoothstep(0.25, 0.62, uLmNight);
  float dusk = 1.0 - smoothstep(0.7, 1.0, uLmNight);
  float sun = 0.0;
#ifdef SR_LIT
  sun = clamp(dot(lmWorldN, srLightDir), 0.0, 1.0) * (1.0 - uLmNight);
#endif
  vec3 C;
  float spand = qCov(cell.y, 0.0, 0.32, cw.y);
  vec3 shell = mix(OM_NIGHT_TINT, OM_DUSK_TINT, dusk);
  if (omTag == 1) {
    // Louvre bands on the lower floors of the South Tower.
    float sl = qCov(y / 0.48, 0.0, 0.55, cw.y * 8.9);
    float post = qCov(cell.x / 2.0, -0.03, 0.03, cw.x / 2.0);
    vec3 day = vec3(0.16, 0.15, 0.15) * (0.6 + 0.7 * sl) * (1.0 + 0.6 * sun) * (1.0 + 0.6 * post);
    C = mix(day, shell * vec3(1.15, 1.05, 1.0) * (1.2 + 1.8 * sl + 0.8 * post), night);
  } else if (omTag >= 2) {
    // Pale reveal on the South Tower, recessed slot and spine on the North Tower.
    vec3 day = tw == 1 ? vec3(0.30, 0.36, 0.40) : (omTag == 3 ? vec3(0.16, 0.2, 0.22) : vec3(0.03, 0.06, 0.08));
    C = mix(day * (0.85 + 0.3 * spand), shell * (tw == 1 ? 1.8 : 0.8), night);
  } else {
    vec3 D = omTex(OM_DAY[fi], t, dx, dy);
    vec3 dayC = vec3(0.0), nightC = vec3(0.0);
    if (night < 1.0) dayC = max(mix(vec3(omLum(D)), D, 1.1), 0.0) * (1.0 + 0.25 * fres + 0.3 * sun);
    if (night > 0.0) {
      float mull = qCov(cell.x, -0.05, 0.05, cw.x);
      float fin = qCov(cell.x / 4.0, -0.025, 0.025, cw.x / 4.0);
      vec3 env = omTex(OM_ENV[fi], t, dx, dy); // sky share, neighbour brightness, sky visibility
      // Facade structure read from the daylight bake keeps the unlit glass readable.
      float st = clamp(sqrt(omLum(D) / 0.12), 0.6, 1.6);
      float grid = max(1.0 + OM_GRID * (0.7 * spand - 0.22 + 0.5 * mull + 0.9 * fin), 0.2);
      float sk = 0.8 + 0.3 * env.x + 0.3 * env.y;
      vec3 body = mix(OM_NIGHT_TINT, OM_DUSK_TINT * (1.0 + fres), dusk) * sk * st * grid;
      vec3 E;
      if (omCrown) {
        float cy = clamp(vLmUv.y / t1.w, 0.0, 1.0);
        float rows = qCov(vLmUv.y / 1.4, 0.15, 0.85, cw.y * 3.0);
        E = vec3(0.75, 0.95, 0.95) * (0.5 + 0.5 * rows) * (1.0 - 0.6 * mull) * (1.1 - 0.4 * cy) * 0.6;
      } else {
        E = omTex(OM_NIGHT[fi], t, dx * 0.7, dy * 0.7) * 2.0 * OM_GAIN;
        E = omCap(max(mix(vec3(omLum(E)), E, OM_SAT), 0.0), OM_CAP);
      }
      nightC = body + E * mix(1.0, OM_DUSK_GAIN, dusk);
    }
    C = mix(dayC, nightC, night);
  }
  omC = omScene(C);
  omK = 1.0;
  diffuseColor.rgb = vec3(0.1, 0.16, 0.18);
  roughnessFactor = 0.1;
  metalnessFactor = 0.8;
  totalEmissiveRadiance = vec3(0.0);
}
`;

const LIT = /* glsl */`
if (omK > 0.0) {
  reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
  reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
  totalEmissiveRadiance = omC;
}
`;

/** Add the baked materials to the shared facade program. Other towers' surfaces are untouched. */
export function orqMat(ext: UberExtension): UberExtension {
  return {
    ...ext,
    pars: (ext.pars ?? '') + PARS,
    code: `bool omMine = false;\n${CODE}\nif (!omMine) {\n${ext.code}\n}`,
    lit: `${ext.lit ?? ''}\n${LIT}`,
    uniforms: { ...ext.uniforms, uOmTex: slot },
  };
}
