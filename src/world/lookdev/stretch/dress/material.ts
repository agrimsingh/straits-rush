import { FIELD_ADOPT_BAND } from '../../../../render/lighting/step/night-field/api';
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import { extendMaterial } from '../../../../render/lighting/shared';
import { HERO_MATS } from '../../../buildings/hero/api';
import { loadHeroTextures, noiseTexture, type HeroTextures } from '../../../buildings/hero/textures';
import { beamGain, movingLoop, withLoop } from '../light';
import { DRESS_ASSETS } from '../plan';
import { withSunAround } from '../sunshade';
import type { Rect } from './geo';

export interface Kit {
  tex: HeroTextures; atlas: THREE.Texture; rects: Record<string, Rect[]>; noise: THREE.Texture; grain: THREE.Texture;
  /** x: lamps on 0..1, y: 1/exposure, z: time, w: daylight bounce. */
  env: { value: THREE.Vector4 };
  /** Tuning: x baked gain, y emission gain, z interior day gain, w shaping of the authored stretch (0 off). */
  tune: { value: THREE.Vector4 };
  bytes: number;
  dispose(): void;
}

/** Seamless asphalt aggregate: r tone, g height, ba normal. */
export function grainTexture(n = 256) {
  let s = 77; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const tone = new Float32Array(n * n).fill(0.42), hgt = new Float32Array(n * n).fill(0.3);
  for (let i = 0; i < n * n; i++) tone[i] += (rnd() - 0.5) * 0.16;
  for (let k = 0; k < 5200; k++) {
    const cx = rnd() * n, cy = rnd() * n, r = 0.8 + rnd() * rnd() * 2.6, v = 0.38 + rnd() * 0.4 + (rnd() < 0.06 ? 0.2 : 0), h = 0.5 + rnd() * 0.5;
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const d = Math.hypot(x - cx, y - cy) / r; if (d > 1) continue;
      const i = ((y + n) % n) * n + ((x + n) % n); tone[i] = v; hgt[i] = h * (1 - d * d * 0.6);
    }
  }
  const o = new Uint8Array(n * n * 4), H = (x: number, y: number) => hgt[((y + n) % n) * n + ((x + n) % n)];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    o.set([Math.min(255, tone[i] * 255), hgt[i] * 255, 128 + (H(x - 1, y) - H(x + 1, y)) * 120, 128 + (H(x, y - 1) - H(x, y + 1)) * 120], i * 4);
  }
  const t = new THREE.DataTexture(o, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

export async function loadKit(renderer: THREE.WebGLRenderer, level: number): Promise<Kit> {
  const size = level >= 2 ? 4096 : 2048;
  const [rects, b] = await Promise.all([assetIO.json<Record<string, Rect[]>>(DRESS_ASSETS + 'atlas.json'), assetIO.read(DRESS_ASSETS + 'atlas.webp')]);
  const bmp = await createImageBitmap(new Blob([b], { type: 'image/webp' }), { imageOrientation: 'flipY', resizeWidth: size, resizeHeight: size, resizeQuality: 'high', premultiplyAlpha: 'none' });
  const t = new THREE.Texture(bmp); t.flipY = false; t.needsUpdate = true;
  const atlasData = { t, rects, bytes: size * size * 5.33 };
  // The same level as the buildings, so both share one GPU copy.
  const tex = await loadHeroTextures(renderer, level);
  const atlas = atlasData.t; atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = level >= 2 ? 8 : 4;
  atlas.generateMipmaps = true; atlas.minFilter = THREE.LinearMipmapLinearFilter;
  const noise = noiseTexture(), grain = grainTexture();
  return {
    tex, atlas, rects: atlasData.rects, noise, grain,
    env: { value: new THREE.Vector4(1, 0.3, 0, 0) }, tune: { value: new THREE.Vector4(1, 1, 1, 0) },
    bytes: atlasData.bytes + 350000,
    dispose() { tex.dispose(); atlas.dispose(); noise.dispose(); grain.dispose(); },
  };
}

const MOVING = movingLoop();
/** Our surfaces carry their own baked light; only headlights and effects stay live. */
function movingOnly(src: string) {
  const chunk = withLoop(MOVING);
  return chunk ? src.replace('#include <lights_fragment_begin>', () => chunk) : '#define SR_NO_DIRECT\n' + src;
}

const VERT_PARS = /* glsl */ `
attribute vec2 dUv; attribute vec4 dCol; attribute vec4 dSurf; attribute vec4 dLight;
varying vec2 vDUv; varying vec4 vDCol; varying vec4 vDSurf; varying vec4 vDLight; varying vec3 vDW; varying vec3 vDN;
uniform vec4 dEnv;
`;
const COMMON = /* glsl */ `
uniform mediump sampler2DArray dAlb; uniform mediump sampler2DArray dNrm; uniform mediump sampler2DArray dOrm; uniform mediump sampler2DArray dRooms;
uniform sampler2D dAtlas; uniform sampler2D dNoise; uniform sampler2D dGrain;
uniform vec4 dEnv; uniform vec4 dTune; uniform vec4 dMat[${HERO_MATS.length * 3}]; uniform float dBack;
varying vec2 vDUv; varying vec4 vDCol; varying vec4 vDSurf; varying vec4 vDLight; varying vec3 vDW; varying vec3 vDN;
float dH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float dLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// Night shaping: dim spill falls away and the pools near lamps gain.
vec3 dShape(vec3 c) { float l = max(dLum(c), 1e-4); return c * mix(1.0, clamp(pow(l / 0.9, 0.45) * 1.25, 0.45, 2.2), dTune.w * dEnv.x); }
float dLine(float d, float w, float fw) { return clamp((w - abs(d)) / fw + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / fw); }
`;

const MAIN = /* glsl */ `
float dAO = vDCol.a; float dEnc = vDSurf.w; vec3 dEmit = vec3(0.0); float dGlass = 0.0; float dTrans = 0.0;
{
  int id = int(vDSurf.x + 0.5); float em = vDSurf.y, par = vDSurf.z, enc = vDSurf.w;
  vec3 N = normalize(vDN); vec3 toE = cameraPosition - vDW; float dist = length(toE); vec3 V = toE / dist;
  vec2 uv = vDUv, dx = dFdx(uv), dy = dFdy(uv); vec3 px = dFdx(vDW), py = dFdy(vDW);
  float fw = max(length(dx), length(dy)) + 1e-5, near = 1.0 - smoothstep(0.01, 0.05, fw);
  vec3 c1 = cross(py, N), c2 = cross(N, px);
  vec3 T = c1 * dx.x + c2 * dy.x, B = c1 * dx.y + c2 * dy.y; float tl = max(dot(T, T), dot(B, B));
  if (tl > 1e-24) { float iv = inversesqrt(tl); T *= iv; B *= iv; }
  vec3 alb = vDCol.rgb; float rough = 0.6, metal = 0.0; vec2 bn = vec2(0.0);
  float on = dEnv.x, inv = dEnv.y;
  float lit = max(on, enc * 0.85);
  int scan = id < 40 ? id : -1; float calm = 0.75; vec2 suv = uv;
  if (id == 47) scan = 28; else if (id == 49 || id == 59) scan = 20; else if (id == 51) scan = 15; else if (id == 53) scan = 28; else if (id == 56) scan = 7; else if (id == 48) scan = 12; else if (id == 61) scan = 0;
  if (scan >= 0) {
    vec4 m0 = dMat[scan * 3], m1 = dMat[scan * 3 + 1];
    float sc = 1.0 / m0.w; vec3 st = vec3(suv * sc, m1.w);
    vec3 a = textureGrad(dAlb, st, dx * sc, dy * sc).rgb;
    vec3 o = textureGrad(dOrm, st, dx * sc, dy * sc).rgb;
    #ifndef D_LITE
    bn = (textureGrad(dNrm, st, dx * sc, dy * sc).xy * 2.0 - 1.0) * 0.8;
    #endif
    float dl = dLum(a) / max(dLum(m0.rgb), 0.005);
    if (scan == 6 || scan == 12 || scan == 26) calm = 0.5;
    alb = min(alb * clamp(mix(vec3(1.0), mix(vec3(dl), a / m0.rgb, 0.35), calm), 0.3, 2.0), vec3(0.92));
    rough = o.g; metal = m1.y; dAO *= mix(1.0, o.r, 0.7);
    if (id < 40 && par > 0.0) rough = clamp(par + (o.g - m1.x), 0.05, 1.0);
    if (enc < 0.5 && abs(N.y) < 0.7) {
      vec2 wp = vec2(vDW.x + vDW.z, vDW.y);
      float n1 = textureGrad(dNoise, wp / 23.0, (px.xz + px.yy) / 23.0, (py.xz + py.yy) / 23.0).r;
      alb *= 0.93 + 0.14 * n1;
    }
  }
  vec2 wq = abs(N.y) > 0.7 ? vDW.xz : vec2(vDW.x + vDW.z, vDW.y);
  vec2 wdx = abs(N.y) > 0.7 ? px.xz : vec2(px.x + px.z, px.y), wdy = abs(N.y) > 0.7 ? py.xz : vec2(py.x + py.z, py.y);
  vec4 wn = textureGrad(dNoise, wq / 3.1, wdx / 3.1, wdy / 3.1);
  if (id == 40) rough = par;
  else if (id == 41) rough = 0.34;
  else if (id == 42) { rough = par; metal = 0.85; }
  else if (id == 43 || id == 57) { alb *= textureGrad(dAtlas, uv, dx, dy).rgb * (0.9 + 0.12 * wn.r); rough = id == 57 ? 0.45 : 0.65; }
  else if (id == 52) { vec4 t = textureGrad(dAtlas, uv, dx, dy); if (t.a < 0.45) discard; alb *= t.rgb; rough = 0.55; dTrans = 1.0; }
  else if (id == 62) { vec4 t = textureGrad(dAtlas, uv, dx, dy); if (t.a < 0.45) discard; alb *= t.rgb; rough = 0.5; }
  else if (id == 60) { rough = 0.9; vec4 ga = textureGrad(dGrain, wq / 1.7, wdx / 1.7, wdy / 1.7); alb *= (0.84 + 0.32 * textureGrad(dNoise, wq / 37.0, wdx / 37.0, wdy / 37.0).r) * (1.0 + (ga.r - 0.5) * 0.9); }
  else if (id == 61) {
    vec2 gq = abs(fract(uv / par + 0.5) - 0.5) * par; float band = max(dLine(gq.x, 0.12, fw), dLine(gq.y, 0.12, fw));
    vec2 f = fract(uv / 0.6); float k = 1.0 - smoothstep(0.02, 0.1, fw);
    alb *= mix(1.0, 0.9 + 0.2 * dH(floor(uv / 0.6)), k) * (1.0 - 0.3 * band) * (1.0 - 0.4 * k * dLine(min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)), 0.01, fw / 0.6)); rough = 0.75;
  }
  else if (id == 44) { rough = 0.4; }
  else if (id == 54) { rough = 0.3; }
  else if (id == 45) {
    // Silk lantern: ribs, a hot core where the bulb sits, darker toward the caps.
    float ribs = dLine(fract(uv.y * 16.0) - 0.5, 0.08, fw * 16.0 + 0.02);
    float gores = dLine(fract(uv.x * 12.0) - 0.5, 0.04, fw * 12.0 + 0.02);
    float facing = clamp(dot(N, V), 0.0, 1.0);
    float core = exp(-pow((uv.y - 0.5) * 3.2, 2.0)) * (0.15 + 0.85 * pow(facing, 2.5));
    float mark = 0.0;
    if (par > 0.5 && par < 1.5) { vec2 q = vec2(fract(uv.x * 2.0 + 0.25) - 0.5, uv.y - 0.5) * vec2(3.2, 1.6); mark = (1.0 - smoothstep(0.3, 0.33, abs(q.x) + abs(q.y))) * 0.55; }
    float body = (1.0 - 0.45 * ribs) * (1.0 - 0.25 * gores) * (1.0 - mark);
    vec3 deep = alb * alb * 1.3 + vec3(0.03, 0.015, 0.01);
    dEmit = mix(deep, alb * vec3(1.0, 1.25, 1.0) + vec3(0.12, 0.07, 0.01), core * core) * em * (0.3 + 1.5 * core) * body * on * inv * dTune.y;
    // Pale paper lanterns glow through the whole body.
    if (par > 1.5) dEmit = mix(alb * mix(vec3(1.0), alb, 0.6) * 1.1, alb + vec3(0.1, 0.07, 0.03), 0.2 + 0.4 * core) * em * (0.55 + 0.75 * core) * body * on * inv * dTune.y;
    alb *= (0.55 + 0.45 * body) * 0.7 * (0.6 + 0.4 * sin(uv.y * 3.1416)); rough = 0.7; em = 0.0; dTrans = 1.0;
  }
  else if (id == 46) {
    // Parallax room behind glazing. uv spans the opening; vDLight is unused here.
    float layer = floor(par + 0.001), seed = fract(par);
    vec3 Tg = normalize(vec3(N.z, 0.0, -N.x) + 1e-5), Bg = cross(N, Tg);
    vec2 os = max(vec2(length(T) > 0.0 ? 1.0 : 1.0), vec2(1.0));
    // Opening size recovered from the screen derivatives.
    float du = length(vec2(dx.x, dy.x)), dv = length(vec2(dx.y, dy.y));
    os = vec2(length(px * dx.x + py * dy.x) / max(du * du, 1e-12), length(px * dx.y + py * dy.y) / max(dv * dv, 1e-12));
    os = clamp(os, vec2(0.5), vec2(12.0));
    vec3 rd = normalize(vec3(-dot(V, Tg), -dot(V, Bg), max(dot(V, N), 0.08)));
    float rh = max(os.y, 2.9), rw = max(os.x, rh * 1.5);
    vec3 Rm = vec3(rw, rh, 5.0), p = vec3(clamp(uv, 0.0, 1.0) * os + vec2((rw - os.x) * (0.2 + 0.6 * seed), (rh - os.y) * 0.6), 0.0);
    vec3 iv = 1.0 / (rd + vec3(equal(rd, vec3(0.0))) * 1e-4 + 1e-5);
    vec3 tw = max(-p * iv, (Rm - p) * iv);
    vec3 h = clamp((p + rd * min(min(tw.x, tw.y), tw.z)) / Rm, 0.0, 1.0);
    vec2 iuv = 0.5 + (h.xy - 0.5) / (1.0 + dBack * h.z);
    if (seed > 0.5) iuv.x = 1.0 - iuv.x;
    vec3 room = textureLod(dRooms, vec3(iuv, layer), clamp(log2(fw * 300.0), 0.0, 6.0)).rgb;
    room = pow(max(room, 0.0) / 0.3, vec3(1.2)) * 0.3;
    // Curtains drawn to the sides in some rooms.
    float cur = seed < 0.45 ? smoothstep(0.26, 0.22, min(uv.x, 1.0 - uv.x)) : 0.0;
    vec3 cc = vec3(0.55, 0.48, 0.38) * (0.8 + 0.2 * sin(uv.x * 60.0));
    room = mix(room, cc * 0.5, cur * 0.85);
    dEmit = room * alb * em * on * inv * dTune.y * (1.0 + smoothstep(0.5, 1.0, dLum(room)));
    alb = room * 0.35 + 0.01; rough = 0.08; dGlass = 1.0; em = 0.0;
  }
  else if (id == 47) { // louvres inside a frame
    float s = fract(uv.y / 0.055); float k = 1.0 - smoothstep(0.012, 0.04, fw);
    alb *= mix(0.85, mix(0.45, 1.05, smoothstep(0.0, 0.7, s)), k); bn.y += (s - 0.5) * 0.8 * k;
  }
  else if (id == 48) { float s = fract(uv.y / 0.08); float k = 1.0 - smoothstep(0.015, 0.05, fw); alb *= mix(0.9, 0.7 + 0.35 * sin(s * 3.1416), k); bn.y += (0.5 - s) * 0.9 * k; rough = 0.45; metal = 0.4; }
  else if (id == 49) { float s = fract(uv.x / 0.5); float st = smoothstep(0.5 - fw * 2.0, 0.5 + fw * 2.0, s) * (1.0 - smoothstep(1.0 - fw * 2.0, 1.0, s)); alb = mix(alb, vec3(0.72, 0.68, 0.6), st * 0.92); dTrans = 0.6; }
  else if (id == 59) dTrans = 0.6;
  else if (id == 50) {
    vec2 t = uv / 0.15, q = fract(t) - 0.5; float r = length(q), c = length(abs(q) - 0.5);
    float pet = 1.0 - smoothstep(0.2, 0.24, r + 0.07 * cos(atan(q.y, q.x) * 4.0));
    float cor = 1.0 - smoothstep(0.2, 0.24, c);
    vec3 base = vec3(0.72, 0.66, 0.55);
    vec3 col = mix(mix(base, alb, pet), vec3(0.55, 0.32, 0.08), cor);
    col = mix(col, base, 1.0 - smoothstep(0.06, 0.09, r));
    float k = 1.0 - smoothstep(0.01, 0.05, fw);
    alb = mix(mix(base, alb, 0.4), col, k) * (1.0 - 0.3 * dLine(0.5 - max(abs(q.x), abs(q.y)), 0.02, fw / 0.15)); rough = 0.25;
  }
  else if (id == 51) { float b = uv.x / 0.14; alb *= (0.85 + 0.3 * dH(vec2(floor(b), 3.0))) * (1.0 - 0.6 * dLine(fract(b + 0.5) - 0.5, 0.04, fw / 0.14)); }
  else if (id == 53) { vec2 q = abs(fract(uv / 0.2) - 0.5); float l = max(dLine(q.x - 0.5, 0.07, fw * 5.0), max(dLine(q.y - 0.5, 0.07, fw * 5.0), dLine(q.x + q.y - 0.3, 0.06, fw * 5.0))); if (l < 0.5 && fw < 0.03) discard; }
  else if (id == 55) rough = 0.85;
  else if (id == 58) { float s = step(0.5, fract((uv.x + uv.y) / 0.4)); alb = mix(alb, vec3(0.03), s); rough = 0.5; }
  if (id != 44 && id != 54 && id != 45 && id != 46) {
    // Photographic restraint: calmer pigment, broken-up roughness, faint dust in recesses.
    alb = mix(vec3(dLum(alb)), alb, 0.9) * (0.94 + 0.1 * wn.b);
    alb = mix(alb, alb * vec3(0.8, 0.77, 0.72), (1.0 - dAO) * 0.6 * wn.r);
    rough = clamp(rough + (wn.a - 0.5) * 0.22 + 0.06, 0.08, 1.0);
  }
  if (em > 0.0) {
    if (id == 44 || id == 54) { dEmit = alb * em * lit * inv * dTune.y; alb *= 0.5; }
    else dEmit = alb * em * max(lit, id == 57 ? 0.25 * (par < 0.5 ? 1.0 : min(1.0, on * 20.0)) : 0.0) * inv * dTune.y;
  }
  diffuseColor.rgb = alb * mix(0.7, 1.0, dAO);
  roughnessFactor = rough; metalnessFactor = metal;
  normal = normalize((viewMatrix * vec4(normalize(N + T * bn.x + B * bn.y), 0.0)).xyz);
  totalEmissiveRadiance = dEmit;
  #ifdef SR_LIT
  float encK = enc;
  srSkyVis = mix(1.0, 0.25, encK); srIndoorMix = encK * 0.8;
  srWetMask = 0.5 * (1.0 - encK); srPuddleMask = 0.0;
  srAO = dAO;
  // Baked lamp light; inside shops the lamps stay on by day.
  float k = mix(on, 1.1 * dTune.z, encK * (1.0 - on));
  vec3 irr = dShape(vDLight.rgb) * k * inv * dTune.x;
  // Soft bounce under cover and in street shade by day. Most of it comes off sunlit surroundings,
  // so it fades where the street around this point is shaded too.
  float bounce = (1.0 - on) * dEnv.w;
  #ifdef LD_AROUND
  if (bounce > 0.0 && dGlass < 0.5) {
    vec3 bL = normalize(srLightDir), bS = normalize(cross(bL, vec3(0.0, 1.0, 0.001))) * 1.5, bO = bL * 3.0;
    bounce *= mix(0.3, 1.0, 0.5 * (ldSunAround(bO + bS) + ldSunAround(bO - bS)));
  }
  #endif
  irr += bounce * vec3(1.0, 0.93, 0.85) * (0.6 + 0.4 * N.y + 0.3) * (1.0 - encK * 0.5);
  srLocalIrradiance = dGlass > 0.5 ? vec3(0.0) : irr; srOwnFixtures = 1.0;
  #endif
}
`;

const AFTER = /* glsl */ `
if (dTrans > 0.0) reflectedLight.indirectDiffuse += reflectedLight.directDiffuse * 0.25 * dTrans + irradiance * 0.1 * material.diffuseContribution * dTrans;
if (dGlass > 0.5) { reflectedLight.directDiffuse *= 0.3; }
if (dTune.w > 0.0 && dEnc < 0.5) {
  // Deeper shade and a little more sun by day; less sky fill after dark so the lamps carry the frame.
  float dayK = 1.0 - dEnv.x;
  reflectedLight.indirectDiffuse *= mix(0.45, 0.72, dayK);
  reflectedLight.indirectSpecular *= mix(0.6, 0.85, dayK);
  reflectedLight.directDiffuse *= mix(1.0, 1.18, dayK);
}
`;

function uniforms(k: Kit): Record<string, THREE.IUniform> {
  return { dAlb: { value: k.tex.albedo }, dNrm: { value: k.tex.normal }, dOrm: { value: k.tex.orm }, dRooms: { value: k.tex.rooms }, dAtlas: { value: k.atlas }, dNoise: { value: k.noise }, dGrain: { value: k.grain }, dEnv: k.env, dTune: k.tune, dMat: { value: k.tex.mats }, dBack: { value: 1 / k.tex.roomBack - 1 } };
}

export function dressMaterial(k: Kit, lite: boolean, live: boolean) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0 });
  m.name = 'dress-uber'; m.userData.pbr = 'own';
  // Runs last, so other patches of this material never touch the inlined shadow chunk.
  extendMaterial(m, { id: 'dress-around', order: 90, apply(s) { s.fragmentShader = withSunAround(s.fragmentShader); } });
  return extendMaterial(m, {
    id: `dress-uber2-${lite ? 1 : 0}${live ? 1 : 0}`, uniforms: uniforms(k),
    apply(s) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vDUv = dUv; vDCol = dCol; vDSurf = dSurf; vDLight = dLight; vDW = (modelMatrix * vec4(transformed, 1.0)).xyz; vDN = normalize(mat3(modelMatrix) * objectNormal);`);
      let f = s.fragmentShader.replace('#include <common>', '#include <common>\n' + (lite ? '#define D_LITE\n' : '') + COMMON)
        .replace('#include <lights_physical_fragment>', MAIN + '\n#include <lights_physical_fragment>')
        .replace('#include <aomap_fragment>', AFTER + '\n#include <aomap_fragment>');
      if (!live) f = lite ? '#define SR_NO_DIRECT\n' + f : movingOnly(f);
      s.fragmentShader = FIELD_ADOPT_BAND + f;
    },
  });
}

// ---------------------------------------------------------------- road

export interface RoadMaps { light: THREE.Texture; /** s0, 1/length, half span, 0 */ span: THREE.Vector4; end: number }

const ROAD = /* glsl */ `
float rAO = 1.0;
{
  // vDUv = (lateral, along); vDSurf = (half width, forward xz, racing line)
  vec2 uv = vDUv; float hw = vDSurf.x; vec2 fwd = normalize(vDSurf.yz); vec2 lft = vec2(fwd.y, -fwd.x);
  vec2 dx = dFdx(uv), dy = dFdy(uv); float fw = max(length(dx), length(dy)) + 1e-5, fwn = min(length(dx), length(dy)) + 1e-5;
  float fx = max(abs(dx.x), abs(dy.x)) + 0.002, fy = max(abs(dx.y), abs(dy.y)) + 0.002;
  float edge = hw - abs(uv.x), s = uv.y;
  float on = dEnv.x, inv = dEnv.y;
  vec4 n1 = textureGrad(dNoise, uv / 37.0, dx / 37.0, dy / 37.0), n2 = textureGrad(dNoise, uv / 6.3, dx / 6.3, dy / 6.3);
  float wear = exp(-pow((uv.x - vDSurf.w) / 1.6, 2.0));

  // Asphalt: fine aggregate at two scales over broad mottling.
  vec4 ga = textureGrad(dGrain, uv / 1.7, dx / 1.7, dy / 1.7), gb = textureGrad(dGrain, uv.yx / 4.3 + 0.31, dx.yx / 4.3, dy.yx / 4.3);
  float sc = 1.0 + (ga.r - 0.5) * 0.9 + (gb.r - 0.5) * 0.5, hgt = ga.g;
  vec2 bn = vec2(0.0);
  #ifndef D_LITE
  bn = (ga.ba * 2.0 - 1.0) * 0.25;
  #endif
  vec3 alb = vec3(0.098, 0.098, 0.098) * clamp(sc, 0.6, 1.5);
  alb *= 0.84 + 0.32 * n1.r;
  float rough = 0.88 + (n2.a - 0.5) * 0.12;
  // Repair patches and sealed cracks.
  vec2 pc = floor(uv / vec2(3.0, 11.0)); vec2 pf = fract(uv / vec2(3.0, 11.0));
  float ph = dH(pc + 3.7);
  float patchM = step(0.72, ph) * step(0.15, pf.x) * step(pf.x, 0.85) * step(0.2, pf.y) * step(pf.y, 0.3 + 0.5 * fract(ph * 13.0));
  alb *= 1.0 - 0.16 * patchM;
  alb *= 1.0 - 0.12 * smoothstep(0.55, 0.8, n1.b * 0.6 + n2.r * 0.4);
  float streak = textureGrad(dNoise, vec2(uv.x * 0.9, uv.y / 60.0), dx * vec2(0.9, 0.016), dy * vec2(0.9, 0.016)).g;
  alb *= 1.0 - wear * (0.04 + 0.14 * streak);

  float yellow = 0.0, white = 0.0;
  if (s < 856.0) {
    // Smith and Trengganu Streets: double yellow lines.
    yellow = max(dLine(edge - 0.55, 0.05, fx), dLine(edge - 0.75, 0.05, fx));
    // Yellow T marks bounding the outdoor seating on Smith Street.
    if (s > 708.0 && s < 768.0 && uv.x < 0.0 && edge > 0.9 && edge < 2.0) {
      float q = mod(s, 5.4) - 2.7;
      yellow = max(yellow, max(dLine(q, 0.04, fy), dLine(edge - 1.95, 0.04, fx) * step(abs(q), 0.35)));
    }
    // Hatched box at the head of the canopy.
    if (s > 706.0 && s < 709.0 && abs(uv.x) < 1.6) yellow = max(yellow, max(dLine(fract((uv.x + s) / 0.6) - 0.5, 0.1, fw / 0.6), dLine(abs(uv.x) - 1.55, 0.05, fx)));
  } else if (s < 906.0) {
    // Kreta Ayer Square: pale granite slabs on a darker grid.
    vec2 w = vec2(dot(vDW.xz, vec2(0.87, 0.493)), dot(vDW.xz, vec2(-0.493, 0.87)));
    vec2 cell = floor(w / 0.6), f = fract(w / 0.6);
    float k = 1.0 - smoothstep(0.03, 0.15, mix(fwn, fw, 0.4));
    vec2 gq = abs(fract(w / 3.6 + 0.5) - 0.5) * 3.6;
    float band = max(dLine(gq.x, 0.12, fw), dLine(gq.y, 0.12, fw));
    float joint = dLine(min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * 0.6, 0.005, fwn + 0.002) * k;
    alb = mix(vec3(0.27, 0.268, 0.262), vec3(0.19, 0.19, 0.19), band) * mix(1.0, 0.9 + 0.2 * dH(cell), k) * clamp(mix(1.0, sc, 0.5), 0.7, 1.3);
    alb *= (0.85 + 0.3 * n1.r) * (1.0 - 0.5 * joint);
    rough = 0.75; bn *= 0.4;
    if (s > 900.0) yellow = dLine(edge - 0.6, 0.05, fx);
  } else {
    // Banda Street: white edge lines, parking bays on the right, arrows.
    white = dLine(uv.x - (hw - 0.6), 0.06, fx);
    float bay = -hw + 2.6;
    white = max(white, dLine(uv.x - bay, 0.05, fx));
    if (uv.x < bay && edge > 0.3) white = max(white, dLine(mod(s, 5.4) - 2.7, 0.05, fy));
    vec2 a = vec2(uv.x - 1.0, 6.0 - mod(s - 909.0, 36.0)); // traffic runs against the route
    float shaft = dLine(a.x, 0.12, fx) * step(-2.5, a.y) * step(a.y, 1.0);
    float head = step(1.0, a.y) * step(a.y, 2.5) * clamp(((2.5 - a.y) * 0.36 - abs(a.x)) / fx + 0.5, 0.0, 1.0);
    white = max(white, max(shaft, head));
  }
  // Cast-iron covers.
  vec2 mc = vec2(floor(s / 23.0), 0.0); vec2 mp = vec2((dH(mc) - 0.5) * 4.0, (mc.x + 0.3 + 0.4 * dH(mc + 3.0)) * 23.0);
  vec2 mq = abs(uv - mp);
  if (max(mq.x, mq.y) < 0.3 && dH(mc + 9.0) < 0.5) { alb = vec3(0.07) * (max(mq.x, mq.y) > 0.27 ? 1.5 : 0.8 + 0.3 * step(0.5, fract(mq.x * 12.0))); rough = 0.6; yellow = white = 0.0; }
  float keep = 0.7 + 0.3 * smoothstep(0.25, 0.6, n2.a * 0.6 + hgt * 0.4);
  alb = mix(alb, vec3(0.5, 0.36, 0.1), yellow * keep);
  alb = mix(alb, vec3(0.6), white * keep);
  rough = mix(rough, 0.7, max(yellow, white));
  rAO *= mix(0.6, 1.0, smoothstep(0.0, 0.8, edge));

  vec2 off = lft * bn.x + fwd * bn.y;
  vec3 N = normalize(vec3(off.x, 1.0, off.y));
  vec4 L = textureLod(dLightMap, vec2((s - dSpan.x) * dSpan.y, uv.x / dSpan.z * 0.5 + 0.5), 0.0);
  float fadeEnd = smoothstep(0.0, 10.0, min(s - dSpan.x, dEnd - s));
  diffuseColor.rgb = alb; roughnessFactor = clamp(rough, 0.06, 1.0); metalnessFactor = 0.0;
  normal = normalize((viewMatrix * vec4(N, 0.0)).xyz);
  #ifdef SR_LIT
  srAO = rAO; srSkyVis = mix(0.9, 0.7, L.a); srWetMask = 0.4; srPuddleMask = 0.0; srSurfaceHeight = hgt;
  srLocalIrradiance = mix(vec3(0.2), dShape(L.rgb * 4.0) * 2.0, fadeEnd) * on * inv * dTune.x;
  #endif
}
`;

export function roadMaterial(k: Kit, maps: RoadMaps, lite: boolean, live = false) {
  // Sits under the pickup decals, which float 4 cm above the track.
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.name = 'dress-road'; m.userData.pbr = 'own';
  return extendMaterial(m, {
    id: `dress-road-${lite ? 1 : 0}${live ? 1 : 0}`, uniforms: { ...uniforms(k), dLightMap: { value: maps.light }, dSpan: { value: maps.span }, dEnd: { value: maps.end } },
    apply(s) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vDUv = dUv; vDCol = dCol; vDSurf = dSurf; vDLight = dLight; vDW = (modelMatrix * vec4(transformed, 1.0)).xyz; vDN = vec3(0, 1, 0);`);
      const f = (s.fragmentShader.replace('#include <common>', '#include <common>\n' + (lite ? '#define D_LITE\n' : '') + COMMON + 'uniform sampler2D dLightMap; uniform vec4 dSpan; uniform float dEnd;\n')
        .replace('#include <lights_physical_fragment>', ROAD + '\n#include <lights_physical_fragment>')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectSpecular *= 0.5; reflectedLight.directSpecular *= 0.5; reflectedLight.indirectDiffuse *= mix(0.5, 0.75, 1.0 - dEnv.x); reflectedLight.directDiffuse *= mix(1.0, 1.15, 1.0 - dEnv.x);\n#include <aomap_fragment>'));
      s.fragmentShader = live ? f : beamGain(movingOnly(f), '0.5');
    },
  });
}

/** Tinted roof glazing. */
export function glassMaterial(k: Kit) {
  return new THREE.ShaderMaterial({
    uniforms: { dEnv: k.env },
    vertexShader: `attribute vec4 dCol; varying vec4 vC; varying vec3 vW; void main(){ vC = dCol; vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec4 dEnv; varying vec4 vC; varying vec3 vW; void main(){
      vec3 V = normalize(cameraPosition - vW); float fr = pow(1.0 - abs(V.y), 3.0);
      vec3 day = mix(vC.rgb * 1.6, vec3(1.2, 1.35, 1.5), fr * 0.4);
      vec3 night = vC.rgb * vec3(0.10, 0.09, 0.08) * dEnv.y;
      gl_FragColor = vec4(mix(day, night, dEnv.x), clamp(vC.a + fr * 0.3, 0.0, 0.9)); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  });
}

/** Soft contact shadows: multiply-blended quads. uv in -1..1, col.a = strength. */
export function shadeMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: `attribute vec2 dUv; attribute vec4 dCol; varying vec2 vU; varying float vA; void main(){ vU = dUv; vA = dCol.a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vU; varying float vA; void main(){ float r = length(max(abs(vU) - 0.35, 0.0)) / 0.65; float a = (1.0 - smoothstep(0.0, 1.0, r)) * vA; gl_FragColor = vec4(vec3(1.0 - a), 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, fog: false,
  });
}
