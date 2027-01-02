/** The three shaders the phone city draws with. */
import * as THREE from 'three';
import type { EnvState } from '../../core/world-types';
import type { PhoneLook } from '../core/services';
import atlas from './atlas.json';
import { SHADOW_MAX, TREE_NEAR } from './format';

export type LookUniforms = PhoneLook['uniforms'];

const KIND: Record<string, number> = { plain: 0, roof: 0, wall: 1, glass: 2, shop: 3, front: 4, sign: 5, glow: 6 };

/** Stand-in lighting used while no look system is running. */
export function fallbackLook(): LookUniforms {
  return {
    uNight: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color() },
    uSkyColor: { value: new THREE.Color() }, uGroundColor: { value: new THREE.Color() }, uFogColor: { value: new THREE.Color() },
    uFogRange: { value: new THREE.Vector2(300, 4000) }, uTime: { value: 0 },
  };
}
const tmp = new THREE.Color();
export function updateFallback(u: LookUniforms, env: EnvState, bg?: THREE.Color | null) {
  const n = env.night, d = env.sunDir, low = THREE.MathUtils.clamp(1 - d.y * 2.2, 0, 1);
  u.uNight.value = n;
  if (n > 0.5) u.uSunDir.value.set(-0.4, 0.7, 0.5).normalize(); else u.uSunDir.value.set(d.x, Math.max(0.15, d.y), d.z).normalize();
  u.uSunColor.value.setRGB(1.32, 1.25, 1.15).lerp(tmp.setRGB(1.5, 1.25, 1.0), low).lerp(tmp.setRGB(0.8, 0.74, 0.7), n);
  u.uSkyColor.value.setRGB(0.4, 0.46, 0.56).lerp(tmp.setRGB(0.26, 0.3, 0.4), n);
  u.uGroundColor.value.setRGB(0.28, 0.26, 0.23).lerp(tmp.setRGB(0.18, 0.16, 0.14), n);
  if (bg) u.uFogColor.value.copy(bg); else u.uFogColor.value.setRGB(0.55, 0.65, 0.78).lerp(tmp.setRGB(0.02, 0.03, 0.06), n);
  u.uFogRange.value.set(180, 2600 - n * 600);
}

const COMMON = /* glsl */ `
uniform float uNight; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uSkyColor; uniform vec3 uGroundColor;
uniform vec3 uFogColor; uniform vec2 uFogRange; uniform float uTime;
uniform vec4 uGain; // x sun, y ambient, z emission, w night fill
uniform vec4 uMood; // x share of lit windows, y night foliage
uniform sampler2D uLight; uniform vec4 uNearRect; uniform float uShadows;
varying vec3 vWorld; varying vec3 vNrm;
// After dark the key light stands for floodlighting on the track; the city around it gets less.
vec3 ambient(vec3 n) { return mix(uGroundColor, uSkyColor, n.y * 0.5 + 0.5) * uGain.y * mix(1.0, 0.55, uNight); }
vec3 sunLight() { return uSunColor * uGain.x * mix(1.0, 0.3, uNight); }
vec3 applyFog(vec3 c, float d) { return mix(c, uFogColor, smoothstep(uFogRange.x, uFogRange.y, d)); }
// The look system redefines uSunColor when it injects its own form shading, night fill and foliage dimming.
#ifdef uSunColor
const float OWN = 0.0;
#else
const float OWN = 1.0;
#endif
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 lightUv(vec2 p) { return (p - uNearRect.xy) / uNearRect.zw; }
float inLight(vec2 a) { vec2 e = min(a, 1.0 - a); return smoothstep(0.0, 0.03, min(e.x, e.y)); }
/** 1 in sunlight, 0 under the baked shadow ceiling. */
float sunVis(float enc, float y, float soft) { float c = enc * enc * ${SHADOW_MAX.toFixed(1)}; return enc < 0.02 ? 1.0 : smoothstep(c - soft, c + soft, y); }
`;
const OUT = /* glsl */ `
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const SOLID_V = /* glsl */ `
attribute vec4 aPos; attribute vec4 aNrm; attribute vec2 aUv; attribute vec4 aCol;
uniform vec4 uTiles[64];
varying vec3 vWorld; varying vec3 vNrm; varying vec2 vUv; varying vec3 vCol; varying float vAo; varying float vShade;
flat varying vec4 vTile; flat varying vec4 vInfo;
void main() {
  vec4 w = modelMatrix * vec4(aPos.xyz, 1.0);
  vWorld = w.xyz; vNrm = aNrm.xyz; vAo = aNrm.w; vShade = floor((aPos.w + 0.5) / 256.0) / 255.0;
  vUv = aUv / 256.0;
  vCol = aCol.rgb * aCol.rgb;
  int t = int(aPos.w + 0.5) & 63;
  vec4 T = uTiles[t];
  vTile = vec4(float(t % 8), float(t / 8), T.xy);
  float L = floor(aCol.a * 255.0 + 0.5);
  vInfo = vec4(T.z, mod(L, 16.0), mod(floor(L / 16.0), 8.0) / 7.0, step(127.5, L));
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const SOLID_F = /* glsl */ `
${COMMON}
uniform sampler2D uMap; uniform sampler2D uMask;
varying vec2 vUv; varying vec3 vCol; varying float vAo; varying float vShade;
flat varying vec4 vTile; flat varying vec4 vInfo;
const float INNER = ${(1 - 2 * atlas.pad).toFixed(5)};
const float PAD = ${atlas.pad.toFixed(5)};
vec2 atlasUv(vec2 f) { return (vTile.xy + PAD + vec2(f.x, 1.0 - f.y) * INNER) / 8.0; }
void main() {
  vec3 N = normalize(vNrm);
  vec3 V = cameraPosition - vWorld; float dist = length(V); V /= dist;
  vec2 gx = dFdx(vUv) * (INNER / 8.0), gy = dFdy(vUv) * (INNER / 8.0);
  float gl = max(length(gx), length(gy)); float lim = min(1.0, 0.012 / max(gl, 1e-6)); gx *= lim; gy *= lim;
  vec2 f = fract(vUv);
  vec2 uv = atlasUv(f);
  vec3 m = textureGrad(uMask, uv, gx, gy).rgb;
  float kind = vInfo.x;
  bool facade = kind > 0.5 && kind < 4.5;
  vec3 T = normalize(vec3(N.z, 0.0, -N.x) + vec3(1e-5, 0.0, 0.0));
  vec2 cells = kind > 2.5 && kind < 3.5 ? vec2(3.0, 1.0) : vTile.zw;
  vec2 cell = vUv * cells;
  vec2 seed = vec2(vInfo.y * 7.31, vInfo.y * 3.17);
  // interiors slide behind the glass
  vec2 iuv = uv;
  if (facade && m.r > 0.3 && dist < 200.0) {
    vec2 off = -vec2(dot(V, T), V.y) / max(dot(V, N), 0.35) * 0.2;
    vec2 c = clamp(fract(cell) + off, 0.08, 0.92);
    vec2 uv2 = atlasUv(fract((floor(cell) + c) / cells));
    if (textureGrad(uMask, uv2, gx, gy).r > 0.3) iuv = uv2;
  }
  vec3 tex = textureGrad(uMap, iuv, gx, gy).rgb;
  vec3 alb = tex * mix(vec3(1.0), vCol * 1.25, m.g);
  // broad weathering so repeats do not read
  float macro = sin(vWorld.x * 0.21 + vWorld.y * 0.13) * sin(vWorld.z * 0.17 - vWorld.y * 0.09);
  alb *= 1.0 + macro * 0.06;
  float ao = mix(vAo, vAo * vAo, 0.35);
  float ndl = max(dot(N, uSunDir), 0.0);
  vec2 la = lightUv(vWorld.xz + N.xz * 2.5);
  float inl = inLight(la);
  float L = texture2D(uLight, la).r;
  float vis = uShadows > 0.5 ? mix(1.0, sunVis(L, vWorld.y + 0.6, 1.2), inl) : 1.0;
  vis *= 1.0 - smoothstep(0.44, 0.56, vShade);
  vec3 amb = ambient(N);
  // Directional sky fill, turned off the sun's bearing, keeps reveals and fins readable on shaded walls.
  float own = OWN;
  vec2 sb = normalize(uSunDir.xz + vec2(1e-4));
  float side = dot(N.xz, mat2(0.5, 0.866, -0.866, 0.5) * sb);
  amb *= (1.0 + mix(0.16, 0.3, own) * mix(1.0, own, uNight) * side) * mix(1.0, mix(0.8, 0.65, own), max(-N.y, 0.0));
  amb *= mix(vec3(1.0), mix(vec3(0.92, 0.98, 1.08), vec3(1.06, 1.0, 0.94), side * 0.5 + 0.5), (1.0 - uNight) * mix(0.6, 1.0, own));
  amb *= mix(1.0, mix(0.88, 1.08, smoothstep(4.0, 50.0, vWorld.y)), own);
  // light bounced up from the sunlit street
  amb += uSunColor * vec3(0.08, 0.07, 0.055) * (1.0 - uNight) * (1.0 - abs(N.y)) * exp(-max(vWorld.y - 4.0, 0.0) / 25.0);
  vec3 col = alb * (amb * ao + sunLight() * ndl * vis * mix(0.6, 1.0, ao));

  if (m.r > 0.05) {
    float jit = hash12(floor(cell) + seed) - 0.5;
    vec3 R = reflect(-V, normalize(N + T * jit * 0.05 + vec3(0.0, jit * 0.03, 0.0)));
    float fres = 0.1 + 0.65 * pow(1.0 - max(dot(V, N), 0.0), 4.0);
    vec3 sky = mix(uFogColor * 1.1, uSkyColor * vec3(0.9, 1.1, 1.5), smoothstep(0.0, 0.7, R.y));
    // reflected skyline
    float az = atan(R.z, R.x) * 6.0;
    float skyline = 0.05 + 0.3 * hash12(vec2(floor(az), 1.0)) * (0.6 + 0.4 * hash12(vec2(floor(az * 3.0), 2.0)));
    float open = smoothstep(skyline - 0.02, skyline + 0.02, R.y);
    vec3 refl = mix(uGroundColor * 0.55 + uSkyColor * 0.15, sky, open) * mix(vec3(1.0), vCol * 1.8, 0.45);
    float k = m.r * (kind == 2.0 ? 0.4 + fres : 0.12 + fres * 0.6);
    col = mix(col, refl * mix(0.6, 1.0, ao), clamp(k, 0.0, 0.85) * (1.0 - 0.75 * uNight));
    col += sunLight() * pow(max(dot(R, uSunDir), 0.0), 160.0) * m.r * 3.0 * vis * (1.0 - uNight);
  }

  if (uNight > 0.01) {
    // keep facades readable: sky glow from above and street light from below
    float hgt = max(vWorld.y - 4.0, 0.0);
    float low = exp(-hgt / 10.0);
    float lampL = uShadows > 0.5 ? 0.5 : L * inl;
    // The look system reads the warm part of this fill back out and shapes it into uplight, so keep its form.
    vec3 fill = vec3(0.5, 0.6, 0.9) * (0.07 + 0.04 * N.x) + vec3(1.0, 0.72, 0.45) * (0.12 + 0.3 * lampL) * low;
    if (own > 0.5) {
      float pool = 0.7 + 0.3 * sin(dot(vWorld.xz, T.xz) * 0.45 + vInfo.y);
      vec3 upl = vec3(1.0, 0.6, 0.3) * (0.2 + 0.45 * lampL) * exp(-hgt / 8.0) * pool * (1.0 + max(-N.y, 0.0));
      fill = (vec3(0.5, 0.6, 0.95) * (0.06 + 0.04 * side) + upl) * (0.4 + 0.6 * ao);
    }
    col += alb * fill * uGain.w * uNight * mix(0.5, 1.0, ao);
    float e = m.b;
    if (e > 0.02) {
      vec3 warm = mix(vec3(0.82, 0.9, 1.0), vec3(1.0, 0.7, 0.4), vInfo.w);
      vec3 em;
      if (kind > 5.5) em = vCol * 2.4;
      else if (kind > 4.5) em = tex * 1.3;
      else if (kind > 3.5) em = tex * vec3(1.2, 1.0, 0.78) * 1.05 * e;
      else {
        vec2 c = floor(cell);
        float px = gl * 8.0 * max(cells.x, cells.y);
        float extra = uMood.x - 1.0;
        // the extra share favours low-rise streets, where homes and shophouses light window by window
        float lowrise = 1.0 - smoothstep(25.0, 60.0, vWorld.y);
        float home = (kind > 2.5 || (extra > 0.0 && vInfo.w > 0.5 && kind != 2.0)) ? 1.0 : 0.0;
        float share = home > 0.5 ? clamp(max(vInfo.z * 0.6, 0.3) + (0.1 + 0.5 * extra) * (kind > 2.5 ? 1.0 : mix(0.2, 1.0, lowrise)), 0.0, 0.75) : vInfo.z * 0.75 * (1.0 + extra * mix(0.2, 1.2, lowrise));
        float style = hash12(seed + 1.3);
        // tenants occupy blocks of floors and long runs along each floor
        float stack = 1.0 + floor(hash12(seed + 4.1) * 3.0);
        float grp = floor(c.y / stack);
        float zone = hash12(vec2(floor(c.y / 8.0), 5.0) + seed);
        float fl = hash12(vec2(grp, 11.0) + seed);
        float runLen = home > 0.5 ? 1.0 + floor(style * 2.0) : 6.0 + floor(style * 10.0);
        float runId = floor((c.x + fl * 13.0) / runLen);
        float run = hash12(vec2(runId, grp) + seed);
        float p = home > 0.5 ? share : share * (fl < 0.45 - 0.6 * extra * lowrise ? 0.0 : 1.9) * (0.4 + 1.2 * zone);
        float on = step(run, p);
        float b = 0.6 + 0.5 * hash12(vec2(runId, grp) + seed * 1.7);
        b *= 0.85 + 0.25 * hash12(c + seed);
        // very far: whole floors only
        float farOn = step(1.0 - share, hash12(vec2(floor(c.y / 3.0), 2.0) + seed)) * 0.8;
        on = mix(on, farOn, smoothstep(0.7, 1.6, px));
        on = mix(on, share * 0.7, smoothstep(3.0, 7.0, px));
        vec3 tint = mix(mix(warm, vec3(1.0, 0.85, 0.65), 0.25 * zone), vec3(1.0, 0.6, 0.28), home * 0.9);
        float inner = mix(0.7 + 0.6 * fract(cell.y), 1.0, smoothstep(0.2, 0.6, px));
        // light leaks through closed shutters too
        float ee = kind > 2.5 ? max(e, min(e * 4.0, 0.5)) : e;
        em = (tex * 2.4 + 0.06 + 0.3 * home + 0.25 * extra * lowrise) * tint * on * b * ee * inner * (1.6 + 0.8 * extra);
        em += tex * tint * 0.05 * e;
      }
      col += em * uNight * uGain.z;
    }
  }
  col = applyFog(col, dist);
  ${OUT}
}`;

const GROUND_V = /* glsl */ `
attribute vec4 aPos; attribute vec4 aNrm;
varying vec3 vWorld; varying vec3 vNrm;
void main() { vec4 w = modelMatrix * vec4(aPos.xyz, 1.0); vWorld = w.xyz; vNrm = aNrm.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

const GROUND_F = /* glsl */ `
${COMMON}
uniform sampler2D uNear; uniform sampler2D uFar; uniform sampler2D uDetail; uniform vec4 uFarRect;
void main() {
  vec3 V = cameraPosition - vWorld; float dist = length(V);
  vec2 p = vWorld.xz;
  vec2 a = lightUv(p);
  float inside = inLight(a);
  vec3 alb = texture2D(uFar, (p - uFarRect.xy) / uFarRect.zw).rgb;
  vec3 lm = texture2D(uLight, a).rgb;
  vec3 nearC = texture2D(uNear, a).rgb;
  float lum = dot(alb, vec3(0.3, 0.59, 0.11));
  float g0 = smoothstep(0.0, 0.25, (alb.g - max(alb.r, alb.b)) / max(lum, 0.01));
  alb = mix(alb, nearC, inside);
  vec3 d1 = texture2D(uDetail, p / 4.0).rgb, d2 = texture2D(uDetail, p / 19.0 + 0.37).rgb, d3 = texture2D(uDetail, p / 71.0).rgb;
  float fade = 1.0 - smoothstep(80.0, 320.0, dist);
  // crisp, slightly ragged borders between surfaces
  float grass = mix(g0, smoothstep(0.4, 0.6, lm.g + (d1.r - 0.5) * 0.5 * fade), inside);
  float asph = smoothstep(0.4, 0.6, lm.b) * inside;
  float det = mix(mix((d1.g - 0.5) * 1.1, (d1.b - 0.5) * 1.2, asph), (d1.r - 0.5) * 1.5 + (d2.r - 0.5) * 0.9, grass);
  alb *= max(0.3, 1.0 + det * fade + (d3.r - 0.5) * 0.5 * grass);
  alb *= mix(vec3(1.0), mix(vec3(0.9, 1.0, 0.95), vec3(1.12, 1.05, 0.85), d3.b), grass);
  // darker seam where grass meets paving
  alb *= 1.0 - 0.18 * (1.0 - abs(grass * 2.0 - 1.0)) * fade;
  vec3 N = normalize(vNrm);
  float vis = uShadows > 0.5 ? mix(1.0, sunVis(lm.r, vWorld.y + 0.4, 0.5), inside) : 1.0;
  vec3 col = alb * (ambient(N) + sunLight() * max(dot(N, uSunDir), 0.0) * vis);
  if (uNight > 0.01) {
    col *= mix(1.0, 0.55 * mix(1.0, uMood.y, grass * OWN), uNight);
    float lampL = uShadows > 0.5 ? 0.3 : lm.r * inside;
    col += alb * (vec3(0.45, 0.55, 0.85) * 0.08 + vec3(1.0, 0.76, 0.52) * 0.75 * lampL * lampL + vec3(1.0, 0.8, 0.6) * 0.12 * lampL) * uGain.w * uNight;
  }
  col = applyFog(col, dist);
  ${OUT}
}`;

const tid = (n: string) => `${atlas.trees.indexOf(n)}.0`;

const TREE_V = /* glsl */ `
attribute vec4 iPos; attribute vec4 iInfo;
attribute vec3 aCard;  // corner x -0.5..0.5, y 0..1, part
attribute vec4 aOff;   // offset in the crown and size
uniform float uTime; uniform vec3 uFade; // x near cut, y fade start, z fade end
uniform sampler2D uLight; uniform vec4 uNearRect; uniform float uShadows;
varying vec3 vWorld; varying vec3 vNrm; varying vec2 vUv; varying vec3 vTint; varying vec3 vLit; // shade, sun, lamp
float h1(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  float code = floor(iInfo.x * 255.0 + 0.5);
  bool rich = code > 63.5; float kind = mod(code, 64.0);
  float H = iPos.w / 100.0, W = H * iInfo.z * 2.55;
  vec3 base = (modelMatrix * vec4(iPos.xyz, 1.0)).xyz;
  float yaw = iInfo.y * 6.2832;
  vec3 toCam = cameraPosition - base; float dist = length(toCam);
  vec2 fw = normalize(toCam.xz + 1e-4);
  vec2 rt = vec2(fw.y, -fw.x);
  float part = aCard.z; vec2 q = aCard.xy;
  bool palm = kind == ${tid('palm')};
  bool wide = kind == ${tid('rain')} || kind == ${tid('rain2')};
  bool tall = kind == ${tid('tall')};
  vec3 pos; vec3 n; float cell = kind; float shade = 1.0; vec2 uvq = vec2(q.x + 0.5, q.y);
  float cy = H * (wide ? 0.66 : 0.62), ry = H * (wide ? 0.24 : tall ? 0.36 : 0.32), rx = W * 0.5;
  float scale = 1.0 - smoothstep(uFade.y, uFade.z, dist);
  float sway = 0.0;
#if MODE == 0
  if (dist > uFade.x) scale = 0.0;
  float cs = cos(yaw), sn = sin(yaw);
  mat2 rot = mat2(cs, sn, -sn, cs);
  if (part < 0.5) {
    // trunk
    float top = palm ? H * 0.78 : cy;
    float r = (palm ? 0.022 : wide ? 0.04 : 0.03) * H * mix(1.25, 0.7, q.y);
    vec2 o = rot * aOff.xz * r;
    pos = base + vec3(o.x, q.y * top - 0.3, o.y);
    n = normalize(vec3(o.x, 0.1, o.y)); cell = ${tid('bark')};
    uvq = vec2(aOff.w * 0.3 + (q.x + 0.5) * 0.3, q.y);
    shade = mix(0.7, 0.45, q.y);
  } else if (part < 1.5) {
    // limbs
    vec2 o = rot * aOff.xz;
    vec3 a = base + vec3(0.0, cy - ry * 1.1, 0.0), b = base + vec3(o.x * rx * 0.6, cy + aOff.y * ry * 0.3, o.y * rx * 0.6);
    pos = mix(a, b, q.y) + vec3(rt.x, 0.0, rt.y) * q.x * H * 0.025 * (1.0 - q.y * 0.6);
    if (palm) pos = base;
    n = normalize(vec3(o.x, 0.3, o.y)); cell = ${tid('bark')}; uvq = vec2(q.x * 0.2 + 0.5, q.y); shade = 0.5;
  } else if (palm) {
    float k = aOff.w;
    if (k > 2.5) { pos = base; n = vec3(0.0, 1.0, 0.0); }
    else {
      float a = yaw + k * 2.094; vec2 d = k < 0.5 ? rt : vec2(cos(a), sin(a));
      float s = W * 1.15;
      pos = base + vec3(d.x * q.x * s, H * 0.8 + (q.y - 0.58) * s, d.y * q.x * s);
      n = normalize(vec3(d.x * q.x * 1.5 + fw.x * 0.4, 0.6 + q.y, d.y * q.x * 1.5 + fw.y * 0.4));
      shade = 0.75 + 0.3 * q.y;
    }
    cell = ${tid('palmtop')}; sway = 1.0;
  } else {
    float j = h1(aOff.w * 12.9 + yaw * 7.0);
    vec3 o = vec3(aOff.x, aOff.y, aOff.z) * (0.85 + 0.3 * j);
    o.xz = rot * o.xz;
    vec3 c = base + vec3(o.x * rx * 0.62, cy + o.y * ry * 0.62, o.z * rx * 0.62);
    float s = (rx * 0.82 + ry * 0.66) * (0.75 + 0.35 * j);
    vec3 up = normalize(cross(vec3(rt.x, 0.0, rt.y), -normalize(toCam)) );
    up = normalize(mix(vec3(0.0, 1.0, 0.0), up.y < 0.0 ? -up : up, 0.7));
    vec2 e = vec2(q.x, q.y - 0.5);
    pos = c + (vec3(rt.x, 0.0, rt.y) * e.x * (wide ? 1.2 : 1.0) + up * e.y * (wide ? 0.8 : 1.0)) * s;
    n = normalize(vec3(o.x + rt.x * e.x, o.y * 0.9 + e.y + 0.25, o.z + rt.y * e.x));
    cell = (wide || j > 0.6) ? ${tid('clump2')} : ${tid('clump')};
    if (j < 0.5) uvq.x = 1.0 - uvq.x;
    shade = clamp(0.62 + 0.35 * o.y + 0.25 * length(o.xz) + 0.1 * e.y, 0.45, 1.1);
    sway = 1.0;
  }
#else
  if (MODE == 1 && rich && dist <= uFade.x) scale = 0.0;
  if (MODE == 1) {
    // one card per distant tree, leaning back when seen from above
    float lean = smoothstep(0.25, 0.9, toCam.y / max(dist, 1.0)) * (palm ? 0.4 : 1.0);
    vec3 up = normalize(vec3(-fw.x * lean * 1.6, 1.0, -fw.y * lean * 1.6));
    vec3 mid = base + vec3(0.0, H * 0.5, 0.0);
    pos = mid + up * (q.y - 0.5) * H + vec3(rt.x, 0.0, rt.y) * q.x * W;
    n = normalize(vec3(rt.x * q.x * 1.6 + fw.x * 0.5, (q.y - 0.4) * 1.8 + lean, rt.y * q.x * 1.6 + fw.y * 0.5));
    shade = mix(0.6, 1.05, q.y);
    if (iInfo.y > 0.5) uvq.x = 1.0 - uvq.x;
    sway = q.y * q.y;
  } else if (part < 1.5) {
    float a = yaw + part * 1.5708;
    vec2 d = part < 0.5 ? rt : vec2(cos(a), sin(a));
    float s = part < 0.5 ? 1.0 : 0.9;
    pos = base + vec3(d.x * q.x * W * s, q.y * H * (part < 0.5 ? 1.0 : 0.97), d.y * q.x * W * s);
    n = normalize(vec3(d.x * q.x * 1.6 + fw.x * 0.5, (q.y - 0.4) * 1.8, d.y * q.x * 1.6 + fw.y * 0.5));
    shade = mix(0.6, 1.05, q.y) * (part < 0.5 ? 1.0 : 0.85);
    if ((iInfo.y > 0.5) != (part > 0.5)) uvq.x = 1.0 - uvq.x;
    sway = q.y * q.y;
  } else {
    cell = ${tid('top')};
    vec2 r = vec2(cos(yaw), sin(yaw)); vec2 o = vec2(q.x, q.y - 0.5) * W;
    vec2 w = vec2(r.x * o.x - r.y * o.y, r.y * o.x + r.x * o.y);
    pos = base + vec3(w.x, cy + ry * 0.3, w.y);
    n = normalize(vec3(w.x / W, 1.0, w.y / W));
    if (palm || toCam.y < H * 1.2) pos = base;
  }
#endif
  pos = base + (pos - base) * scale;
  float sw = sin(uTime * 1.3 + yaw * 3.0 + base.x * 0.1 + aOff.w) * 0.008 * H * sway;
  pos.x += sw; pos.z += sw * 0.6;
  vec2 g = vec2(mod(cell, 4.0), floor(cell / 4.0));
  vUv = (g + vec2(uvq.x, 1.0 - uvq.y) * 0.965 + 0.0175) / 4.0;
  float t = iInfo.w;
  vTint = cell == ${tid('bark')} ? vec3(0.8) : mix(vec3(0.82, 0.95, 0.85), vec3(1.15, 1.08, 0.82), t) * (0.85 + 0.3 * fract(t * 7.0));
  vec2 la = (pos.xz - uNearRect.xy) / uNearRect.zw;
  float L = textureLod(uLight, la, 1.0).r;
  float inside = step(0.0, min(min(la.x, la.y), 1.0 - max(la.x, la.y)));
  float ceil = L * L * ${SHADOW_MAX.toFixed(1)};
  // only shadows cast from well above the crown count
  float vis = uShadows > 0.5 && inside > 0.5 && L > 0.02 ? smoothstep(ceil - 6.0, ceil - 1.0, max(pos.y, base.y + H) + 2.0) : 1.0;
  vLit = vec3(shade, vis, uShadows > 0.5 ? 0.4 : L * inside * exp(-max(pos.y - base.y, 0.0) / 9.0));
  vWorld = pos; vNrm = n;
  gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
}`;

const TREE_F = /* glsl */ `
${COMMON}
uniform sampler2D uMap;
varying vec2 vUv; varying vec3 vTint; varying vec3 vLit;
void main() {
  vec4 t = texture2D(uMap, vUv);
  vec3 V = cameraPosition - vWorld; float dist = length(V); V /= dist;
  // hold coverage in the distance
  float a = t.a * (1.0 + min(dist / 400.0, 1.0) * 0.6);
  if (a < 0.42) discard;
  vec3 alb = t.rgb * vTint * 1.3;
  vec3 N = normalize(vNrm);
  float ndl = clamp(dot(N, uSunDir) * 0.65 + 0.35, 0.0, 1.0);
  float back = pow(max(dot(-V, uSunDir), 0.0), 4.0) * 0.3;
  vec3 day = alb * (ambient(N) * vLit.x + sunLight() * (ndl * 0.85 + back) * vLit.x * vLit.y);
  // after dark foliage goes dim and grey-green, picked out from below by lamps
  float l = dot(alb, vec3(0.3, 0.59, 0.11));
  vec3 na = mix(alb, vec3(l), 0.45);
  vec3 night = na * (uSkyColor * 0.45 * vLit.x + uSunColor * 0.12 * ndl * vLit.x) + alb * vec3(1.0, 0.78, 0.55) * (0.15 + 1.3 * vLit.z) * (1.3 - vLit.x * 0.6) * uGain.w;
  float leaf = mix(1.0, uMood.y, OWN);
  night *= leaf * mix(vec3(1.0), vec3(0.8, 0.95, 1.25), (1.0 - leaf) * 1.5);
  vec3 col = applyFog(mix(day, night, uNight), dist);
  ${OUT}
}`;

export interface CityTextures { facade: THREE.Texture; mask: THREE.Texture; trees: THREE.Texture; detail: THREE.Texture; near: THREE.Texture; far: THREE.Texture; light: THREE.Texture }

/** Per-track balance after dark: share of lit windows and foliage brightness. */
const MOODS: Record<string, [number, number]> = {
  'chinatown-sprint': [1.7, 1],
  'supertree-loop': [1, 0.7],
};

export function cityMaterials(look: LookUniforms, tx: CityTextures, near: number[], far: number[], sun?: number[], track = '') {
  const [lit, leaves] = MOODS[track] ?? [1, 1];
  const shared = { ...look, uGain: { value: new THREE.Vector4(1, 1, 1, 1) }, uMood: { value: new THREE.Vector4(lit, leaves, 0, 0) }, uLight: { value: tx.light }, uNearRect: { value: new THREE.Vector4(...near) }, uShadows: { value: sun ? 1 : 0 } };
  const tiles = Array.from({ length: 64 }, (_, i) => { const t = atlas.tiles[i]; return t ? new THREE.Vector4(t.cx, t.cy, KIND[t.kind] ?? 0, 0) : new THREE.Vector4(1, 1, 0, 0); });
  const solid = new THREE.ShaderMaterial({ name: 'phone-city', vertexShader: SOLID_V, fragmentShader: SOLID_F, uniforms: { ...shared, uTiles: { value: tiles }, uMap: { value: tx.facade }, uMask: { value: tx.mask } } });
  const ground = new THREE.ShaderMaterial({
    name: 'phone-city-ground', vertexShader: GROUND_V, fragmentShader: GROUND_F,
    uniforms: { ...shared, uNear: { value: tx.near }, uFar: { value: tx.far }, uDetail: { value: tx.detail }, uFarRect: { value: new THREE.Vector4(...far) } },
  });
  const tree = (mode: number, a: number, b: number) => new THREE.ShaderMaterial({ name: 'phone-city-trees', defines: { MODE: mode }, vertexShader: TREE_V, fragmentShader: TREE_F, side: THREE.DoubleSide, uniforms: { ...shared, uMap: { value: tx.trees }, uFade: { value: new THREE.Vector3(TREE_NEAR, a, b) } } });
  return { solid, ground, near: tree(0, 1e5, 2e5), trees: tree(1, 1300, 1600), bushes: tree(2, 170, 215), gain: shared.uGain.value, shadows: shared.uShadows };
}
