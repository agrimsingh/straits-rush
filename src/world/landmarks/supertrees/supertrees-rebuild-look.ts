// Shader additions for the rebuilt Supertrees, spliced into the shared Supertree material.
// Roles: 20 planted wall, 21 clump card, 22 core funnel, 23 green rib, 24 branch, 25 column, 26 far canopy shell,
// 27 observatory band, 28 lit fitting, 29 bare core, 30 lamp.

import * as THREE from 'three';
import { surface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { ORIGIN, SITES } from './sites';
import { FX_PARS, FX_REST } from './supertrees2-fix';
import { SL_CODE, SL_LAMPS, SL_PARS, SL_SHOW, SL_WEIGHT, slUniforms } from './supertrees-light';
import { PROFILES } from './supertrees-rebuild-shape';
import { nightReady, nightTex, wallTex } from './supertrees-rebuild-tex';
import { VARIANT } from './supertrees-rebuild-variant';

export const RB = { wall: 20, card: 21, cone: 22, rib: 23, bar: 24, col: 25, shell: 26, band: 27, line: 28, core: 29, lamp: 30 } as const;

/** Camera-facing strips: uv = (BAR_UV + side, half width), normal = direction along the strip. */
export const BAR_UV = 3000;

export const RB_VERT = /* glsl */`
else if (lmUv.x > 2990.0 && lmUv.x < 3010.0) {
  vec3 wp = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vec3 toCam = cameraPosition - wp;
  float d = length(toCam);
  vec3 sd = cross(normal, toCam / max(d, 1e-3));
  float l = length(sd);
  sd = l > 1e-3 ? sd / l : vec3(1.0, 0.0, 0.0);
  // Never much thinner than a pixel.
  float hw = max(lmUv.y, d * 0.0006);
  transformed += sd * ((lmUv.x - 3000.0) * hw);
}
`;

export const RB_PARS = /* glsl */`
uniform sampler2D uRbWall;
uniform sampler2D uRbNight;
uniform float uRbOn;
uniform vec4 uRbTree[18]; // top of planting, cone foot, cone rim, ribs
uniform vec4 uRbA; // cone gain, cone paleness, cone hot spot, cone rim tint
uniform vec4 uRbB; // branch gain, branch falloff, branch saturation, branches in front of the cone
uniform vec4 uRbC; // trunk gain, trunk contrast, leaf saturation, share of the shared trunk image
uniform vec4 uRbD; // trunk falloff with height, rim light on trunks, pool contrast, near trunk gain
uniform vec4 uRbE; // far side of the canopy, show colour on branches, share of lamps lit, rib gain
uniform vec4 uRbF; // column gain, overgrowth of columns, scale of the trunk image, trunk tint
uniform vec4 uRbG; // silver branch gain, silver cone gain, silver trunk gain, far trunk gain
uniform vec4 uRbH; // cone rise, cone foot light, branch floor, cone boost
${SL_PARS}${FX_PARS}vec3 rbE = vec3(0.0);
float rbOwn = 0.0, rbFill = 0.0, rbBoost = 1.0;

vec3 rbWall(vec2 q, vec2 dx, vec2 dy, float side) {
  vec2 f = fract(q), g = vec2(0.5, 1.0);
  // Hold the footprint so that the two halves never bleed far into each other.
  float m = max(length(dx), length(dy));
  float lim = m > 0.06 ? 0.06 / m : 1.0;
  return textureGrad(uRbWall, vec2(side + clamp(f.x, 0.002, 0.998) * 0.5, f.y), dx * g * lim, dy * g * lim).rgb;
}
vec3 rbLit(vec2 q, vec2 gx, vec2 gy) {
  float k = uRbOn > 0.5 ? (uSfOn > 0.5 ? uRbC.w : 0.0) : 1.0;
  if (k > 0.99) return textureGrad(uSfTex, q, gx, gy).rgb;
  vec3 c = textureGrad(uRbNight, q, gx, gy).rgb;
  return k > 0.01 ? mix(c, textureGrad(uSfTex, q, gx, gy).rgb, k) : c;
}
`;

export const RB_CODE = /* glsl */`
if (role >= 20) {
  float id = floor(vLmInfo.z + 0.005);
  float pr = clamp((vLmInfo.z - id) / 0.98, 0.0, 1.0);
  int ti = int(clamp(id, 0.0, 17.0));
  vec4 tree = uStTree[ti], rb = uRbTree[ti], S = uSfSize[ti];
  vec2 rel = vLmWorld.xz - tree.xy;
  float rad = max(length(rel), 0.05);
  vec3 outW = vec3(rel.x, 0.0, rel.y) / rad;
  float y = vLmWorld.y - ${ORIGIN[1].toFixed(1)};
  float ang = atan(-rel.y, rel.x);
  float w = vLmInfo.y;${SL_WEIGHT}  vec3 fdx = dFdx(vLmWorld), fdy = dFdy(vLmWorld);
  float px = length(abs(fdx) + abs(fdy));
  bool night = uLmNight > 0.002;
  bool silver = id > 14.5, big = tree.w > 4.0;
  bool lit = uRbOn + uSfOn > 0.5;
  vec3 A = vec3(0.5), B = vec3(0.5); float live = 0.0;
  if (night) sfShow(id, uLmTime, A, B, live);
  // Silver Garden: violet and blue washes, as photographed.
  if (silver) { A = id > 16.5 ? vec3(0.28, 0.36, 1.0) : vec3(0.66, 0.14, 1.0); B = id > 16.5 ? vec3(0.5, 0.25, 1.0) : vec3(0.3, 0.6, 0.95); }
${SL_SHOW}  vec3 nA = sfNorm(A), nB = sfNorm(B);
  float tt = uLmTime;
  float breathe = 0.93 + 0.07 * sin(tt * 0.9 + id * 1.7);
  float climb = stWave(tt * 0.3 - y / tree.z * 1.2 - id * 0.37) * live;
  vec3 V = normalize(cameraPosition - vLmWorld);
  float facing = dot(rel / rad, normalize(V.xz + 1e-4));
  vec3 e = vec3(0.0);
  rbOwn = 1.0;
  roughnessFactor = 0.85; metalnessFactor = 0.0;
  stMatte = 0.8;
  vec3 nW = lmWorldN;
  float nL = big ? 8.0 : 5.0;

  // Wrapped image of uplit planting.
  float reps = big ? 1.5 : 1.0;
  float wrapH = 6.2832 * S.x / reps * 0.6 * uRbF.z;
  vec2 tg = vec2(rel.y, -rel.x) / rad;
  vec2 gu = vec2(reps / (6.2832 * rad), -1.0 / wrapH);
  vec2 gx = vec2(dot(fdx.xz, tg), fdx.y) * gu, gy = vec2(dot(fdy.xz, tg), fdy.y) * gu;
  vec2 wq = vec2(fract(ang / 6.2832 + 1.0) * reps + floor(id * 5.0) / 16.0, -y / wrapH + fract(id * 0.61));

  if (role == 20 || role == 21) {
    vec3 alb; float up, sky;
    if (role == 20) {
      vec2 q = vec2(vLmUv.x, -vLmUv.y), dx = vec2(lmDu1.x, -lmDu1.y), dy = vec2(lmDu2.x, -lmDu2.y);
      vec3 c = rbWall(q, dx, dy, 0.0), l = rbWall(q, dx, dy, 0.5);
      alb = pow(c, vec3(2.2));
      up = l.r * 1.6; sky = l.b * 1.2;
      float hgt = l.g;
      // Ragged top of the planting.
      if (lmU0.y < 0.5 && y > rb.x - 3.0) {
        float edge = rb.x - y + 0.8 * sin(ang * 7.0 + id) + 0.5 * sin(ang * 13.0 - id);
        if (edge < 1.4 - hgt * 3.0) discard;
      }
      if (px < 0.05 && uLmNight < 0.7) {
        float o = 3.0 / 1024.0;
        float hx = rbWall(q + vec2(o, 0.0), dx, dy, 0.5).g - hgt, hy = rbWall(q + vec2(0.0, o), dx, dy, 0.5).g - hgt;
        normal = normalize(normal - (lmTg * hx - lmBt * hy) * 4.0);
      }
      alb *= vLmColor.rgb * 2.0;
      float bay = abs(fract(ang / 6.2832 * lmU0.z + lmU0.w) - 0.5) * 2.0;
      float groove = mix(1.0, 0.4, smoothstep(0.55, 1.0, bay) * lmU1.x);
      up *= groove * lmU1.y; sky *= groove * mix(1.0, lmU1.y, 0.6);
    } else {
      vec4 tx = texture2D(uStLeaf, vLmUv);
      float lod = max(0.0, log2(lmMetre * 2048.0));
      if (tx.a < 0.42 / (1.0 + lod * 0.35)) discard;
      float l = dot(tx.rgb, ST_LUM);
      up = min(l * 5.0, 1.25);
      sky = 0.4 + 0.6 * min(l * 6.0, 1.2);
      alb = tx.rgb * vLmColor.rgb * 2.0 / (0.6 + 0.5 * min(l * 6.0, 1.4));
      if (dot(nW, outW) < 0.0) nW = -nW;
      nW = normalize(mix(nW, normalize(outW + vec3(0.0, 0.5, 0.0)), 0.5));
      normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
    }
    diffuseColor.rgb = alb * (0.35 + 0.95 * sky);
    lmAO = clamp(0.45 + 0.55 * sky, 0.0, 1.0);
    stMatte = 1.0; rbFill = 1.0;
    if (night) {
      float yy = max(y, 0.0);
      vec2 ring = vec2(cos(ang), sin(ang)) * S.x;
      float lum = max(dot(alb, ST_LUM), 0.005);
      vec3 c;
      float far = smoothstep(0.04, 0.2, px);
      if (lit) {
        c = rbLit(wq, gx * 0.6, gy * 0.6);
        float l = dot(c, ST_LUM);
        float lod = clamp(log2(max(max(length(gx * vec2(2048.0, 1024.0)), length(gy * vec2(2048.0, 1024.0))), 1.0)) / 4.0, 0.0, 1.0);
        float l2 = 0.3 * pow(l / 0.3, uRbC.y + 0.7 * lod);
        c *= min(l2 / max(l, 1e-4), 4.0); l = l2;
        c = max(mix(vec3(l), c, uRbC.z + 0.5 * lod), 0.0);
        if (role == 21) {
          if (uLmNight > 0.35 && l < 0.008 * (1.0 - far)) discard;
          float own = clamp(up / 0.45, 0.4, 1.8);
          c *= mix(1.0, own, 0.35) * mix(1.05, w * 1.15, 0.5);
        } else c *= 0.9;
      } else {
        c = clamp(alb / lum, 0.3, 2.2) * 0.15 * pow(max(up, 0.0) / 0.5, 2.0) * w;
      }
      float beam = 0.5 + 0.5 * cos((ang - 0.3) * nL);
      float lift = 0.8 + 0.75 * exp(-yy / 4.5) * (0.4 + 1.2 * beam) + 0.35 * exp(-abs(yy - rb.x * 0.5) / 3.5);
      lift *= 0.75 + 0.5 * beam;
      lift *= mix(1.0, mix(1.35, 0.55, smoothstep(0.1, 0.9, yy / rb.x)), uRbD.x);
      float pool = lmN(vec2(ring.x * 0.55 + ring.y * 0.35 + id * 7.0, yy * 0.28 + ring.y * 0.25));
      lift *= mix(1.0, 0.4 + 1.35 * smoothstep(0.2, 0.8, pool), uRbD.z);
      lift *= 1.0 - 0.28 * uRbD.y + uRbD.y * (1.0 - smoothstep(0.1, 0.9, facing));
      float neck = smoothstep(rb.x - 5.0, rb.x + 0.5, y);
      c *= lift * uRbC.x * (big ? 0.85 : 1.0) * breathe * (1.0 + 0.5 * climb);
      c *= mix(uRbD.w, uRbG.w, smoothstep(0.03, 0.14, px));
      float l = dot(c, ST_LUM);
      if (silver) {
        float wash = 0.4 + 2.3 * exp(-yy / 4.5) + 0.3 * neck;
        float side = smoothstep(0.4, 0.7, lmN(vec2(ring.x * 1.1 + ring.y * 0.8, yy * 0.15 + id * 3.0)));
        c = mix(A, B, side * 0.6) * (0.035 + 2.5 * l) * wash * (0.7 + 0.5 * beam) * uRbG.z;
      } else {
        vec3 washC = mix(nA, nB, 0.25 * mod(id, 2.0));
        c = mix(c, mix(washC, nA, neck) * l * 1.05, clamp(uRbF.w + 0.1 * live + 0.3 * neck, 0.0, 1.0));
      }
      e = c;
    }
  } else if (role == 22 || role == 27 || role == 29) {
    // Core funnel: pale panels between the ribs, in courses.
    float bay = ang / 6.2832 * rb.w + lmU0.z;
    float cell = abs(fract(bay) - 0.5) * 2.0;
    float fw = min(max(fwidth(cell), 1e-3), 0.5);
    float H = rb.z - rb.y;
    float courses = big ? 10.0 : 8.0;
    float fc = fract(pr * courses);
    float bayW = 6.2832 * rad / rb.w;
    float seam = max(sfLine(pr * H, H / courses, 0.035, px), sfLine(bay * bayW * 2.0, bayW, 0.03, px) * 0.7);
    if (role != 22) seam = sfLine(y, 1.2, 0.03, px);
    float streak = lmN(vec2(cos(ang), sin(ang)) * 9.0 + vec2(0.0, y * 0.25));
    vec3 alb = vLmColor.rgb * (0.93 + 0.12 * streak) * (1.0 - 0.3 * seam);
    float ribM = lmU0.y > 0.0 ? (1.0 - smoothstep(lmU0.y, lmU0.y + fw + 0.02, 1.0 - cell)) : 0.0;
    alb = mix(alb, vec3(0.16, 0.27, 0.09), ribM);
    diffuseColor.rgb = alb * (1.0 - 0.2 * smoothstep(0.55, 1.0, cell));
    rbFill = 2.0; stMatte = 0.6;
    if (night) {
      float across = 1.0 - cell;
      if (role == 29) {
        float u = clamp((y - rb.x) / max(rb.y - rb.x, 1.0), 0.0, 1.0);
        float k = tree.z > 45.0 ? 0.04 + 0.16 * smoothstep(31.0, 38.6, y) : 0.04 + 0.2 * u * u;
        e = mix(vec3(1.0, 0.95, 0.9), nA, 0.5) * k * (0.5 + across * across) * w;
      } else {
        float beam = mix(0.45 + 0.75 * smoothstep(0.0, 0.9, across), 0.9 + 0.15 * across, smoothstep(0.0, 0.7, pr));
        float vary = 0.88 + 0.24 * lmH(vec2(mod(floor(bay), rb.w), id));
        float rise = mix(uRbH.y, 1.2, smoothstep(0.0, uRbH.x, pr)) * (1.0 - 0.25 * smoothstep(0.75, 1.0, pr));
        float res = 1.0 - smoothstep(0.15, 0.5, px * courses / H);
        float course = mix(1.0, 1.12 - 0.25 * fc, res);
        // The face toward the eye burns white; the flanks and rim keep the show colour.
        float hot = smoothstep(0.2, 0.95, facing) * (1.0 - smoothstep(0.6, 1.0, pr)) * smoothstep(0.1, 0.4, pr);
        float k = 0.85 * rise * beam * vary * course * (1.0 - 0.55 * seam) * w;
        k *= mix(1.0, 0.75 + 0.6 * hot, uRbA.z);
        if (role == 27) {
          // Three broad bands of light under the observatory deck.
          float ring = fract((y - 38.6) / 1.6);
          float on = smoothstep(0.12, 0.25, ring) * (1.0 - smoothstep(0.7, 0.9, ring));
          k = mix((0.08 + 0.7 * on * (1.15 - 0.4 * ring)) * (0.65 + 0.45 * across), 0.45, smoothstep(0.2, 0.6, px)) * mix(0.7, 1.0, smoothstep(0.3, 0.8, pr));
          hot = 0.3;
        }
        k *= uRbA.x * breathe * (1.0 + 0.25 * climb);
        float pale = clamp(uRbA.y + 0.25 * (k - 0.5) + 0.3 * uRbA.z * (hot - 0.4) - uRbA.w * smoothstep(0.55, 1.0, pr) - 0.15 * live, 0.0, 0.97);
        vec3 tintC = silver ? mix(sfNorm(mix(A, vec3(0.4, 0.5, 1.0), 0.35)), vec3(1.0), 0.15 + 0.35 * hot) * uRbG.y : mix(nA, vec3(1.0), pale);
        e = mix(tintC * k, vec3(0.6, 1.35, 0.25) * 0.18, ribM);
        rbBoost = mix(1.0, uRbH.w, (0.4 + 0.6 * hot) * (1.0 - ribM) * (role == 27 ? 0.4 : 1.0));
      }
    }
  } else if (role == 23) {
    normal = normalize((viewMatrix * vec4(normalize(nW * 0.6 + outW * 0.6), 0.0)).xyz);
    rbFill = 1.4;
    float across = vLmUv.x > 2990.0 ? abs(vLmUv.x - 3000.0) : 0.3;
    if (night) {
      vec3 green = vec3(0.6, 1.35, 0.25);
      e = mix(green, nA * green, 0.25) * (0.11 + 0.12 * pr) * uRbE.w * (1.3 - 0.6 * across * across) * w;
      if (silver) e = mix(A, vec3(1.0), 0.2) * 0.25;
    }
  } else if (role == 24 || role == 25 || role == 26) {
    float across = vLmUv.x > 2990.0 ? abs(vLmUv.x - 3000.0) : 0.3;
    vec3 sN = normalize(outW + vec3(0.0, role == 25 ? 0.1 : -0.3, 0.0));
    normal = normalize((viewMatrix * vec4(sN, 0.0)).xyz);
    float rnd = 1.0 - 0.3 * across * across;
    diffuseColor.rgb = vLmColor.rgb * rnd;
    rbFill = 0.7;
    if (role == 26) {
      // Far canopy: coverage of the lattice on a continuous shell. uv = (turns, progress).
      float v = vLmUv.y, u = vLmUv.x * 48.0;
      float z = abs(fract(v * 5.0 + floor(u) * 0.37) - 0.5);
      float a1 = abs(fract(u + z * 0.8) - 0.5), a2 = abs(fract(u * 0.5 - v * 6.0) - 0.5) * 1.4 + step(v, 0.3);
      float pw = clamp(fwidth(u), 0.02, 1.0);
      float thick = mix(0.3, 0.1, v);
      float bar = 1.0 - smoothstep(thick, thick + pw, min(a1, a2));
      float cov = clamp(thick * 2.6, 0.0, 1.0);
      float res = 1.0 - smoothstep(0.25, 0.7, pw);
      float dith = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))));
      if (v > 1.0 - 0.12 * lmH(vec2(floor(u), id))) discard;
      if (mix(cov, bar, res) < mix(dith, 0.5, res)) discard;
    }
    if (night) {
      if (role == 25) {
        // Crimson steel catching the uplight, overgrown in places.
        float yy = max(y, 0.0);
        float l = lit ? dot(rbLit(wq, gx * 6.0 + 0.002, gy * 6.0 + 0.002), ST_LUM) : 0.15;
        float hide = uRbF.y * (1.0 - smoothstep(rb.x - 4.0, rb.x - 0.5, y));
        if (hide > 0.0 && lit && uLmNight > 0.35) {
          float lc = dot(rbLit(wq + vec2(0.013, 0.0), gx * 2.0 + 0.001, gy * 2.0 + 0.001), ST_LUM);
          float over = smoothstep(0.04, 0.16, lc) + 0.5 * (lmN(vec2(ang * 14.0, yy * 1.3)) - 0.5);
          if (over > 1.0 - 0.7 * hide) discard;
        }
        float k = 0.03 + 0.5 * l + 0.1 * exp(-yy / 5.0);
        e = silver ? A * (0.1 + 1.2 * l) * (0.4 + 1.8 * exp(-yy / 4.5)) * uRbG.z : mix(vec3(2.4, 0.35, 0.7), nA, 0.14) * k * (1.2 * rnd) * uRbF.x * w;
      } else {
        float inner = exp(-max(pr - 0.05, 0.0) * uRbB.y);
        float sector = 0.75 + 0.4 * (0.5 + 0.5 * cos(ang * 6.0 + id * 2.0));
        float ring = stWave(tt * 0.4 - pr * 1.2 - id * 0.21) * live;
        float inside = 1.0 - smoothstep(rb.z - 2.5, rb.z + 0.5, y);
        float k = (uRbH.z + 0.3 * inner + 0.1 * ring) * sector * (1.2 * rnd) * uRbB.x * breathe * mix(1.0, uRbB.w, inside);
        k *= mix(uRbE.x, 1.0, smoothstep(-0.6, 0.4, facing));
        k *= mix(1.0, 1.5, smoothstep(0.08, 0.4, px));
        vec3 col = mix(vec3(1.0), mix(vec3(2.1, 0.5, 1.25), nA, clamp(uRbE.y + 0.3 * inner + 0.2 * live, 0.0, 1.0)), uRbB.z);
        if (lmU0.y > 1.5) col = mix(col, vec3(1.0, 0.95, 1.0), 0.6) * 0.5;
        else if (lmU0.y > 0.5) col = vec3(1.0, 0.95, 1.0) * 0.6;
        if (silver) e = A * (0.12 + 0.5 * inner) * sector * uRbG.x * mix(uRbE.x, 1.0, smoothstep(-0.6, 0.4, facing)) * (lmU0.y > 0.5 ? 0.6 : w);
        else e = col * k * w;
        if (role == 26) e = e * 0.9 + nB * 0.05 * (0.1 + 0.6 * live) * step(0.3, pr);
      }
    }
  } else if (role == 28) {
    diffuseColor.rgb = vLmColor.rgb * 0.5;
    if (night) e = (lmU0.y > 0.5 ? mix(nA, vec3(1.0), lmU0.z) : vLmColor.rgb) * w;
  } else if (role == 30) {
    float r = length(mod(vLmUv + 5.0, 10.0) - 5.0);
    float hh = fract(floor((vLmUv.x + 5.0) / 10.0) * 0.618 + id * 0.37);
    if (r > 1.0 || hh > max(max(uRbE.z, 0.8 * live), ${SL_LAMPS}) * (silver ? 0.3 : 1.0)) discard;
    diffuseColor.rgb = vec3(0.0);
    float tw = smoothstep(0.3, 1.0, sin(tt * (1.1 + hh * 2.0) + hh * 40.0) * 0.5 + 0.5);
    vec3 lc = silver ? mix(A, vec3(1.0), 0.3) : mix(mix(nA, vec3(1.0), 0.5), stLamp(fract(hh * 3.1), B), max(live, 0.15));
    e = lc * (0.9 + 0.8 * tw) * w * (1.0 - 0.7 * r);
  }
${SL_CODE}${FX_REST}  rbE = sfScene(e) * rbBoost * smoothstep(0.0, 0.7, uLmNight) * uLmGlow;
#ifdef SR_LIT
  srOwnFixtures = 1.0;
#endif
}
`;

export const RB_LIT = /* glsl */`
if (rbOwn > 0.5) {
  float keep = 1.0 - smoothstep(0.0, 0.7, uLmNight);
  reflectedLight.directDiffuse *= keep;
  reflectedLight.indirectDiffuse *= keep * (1.0 + rbFill * 0.6 * (1.0 - uLmNight));
  reflectedLight.directSpecular *= keep * 0.4;
  reflectedLight.indirectSpecular *= keep * 0.4;
  totalEmissiveRadiance = rbE;
}
`;

const v4 = (a: readonly number[]) => ({ value: new THREE.Vector4(a[0], a[1], a[2], a[3]) });
export const rbUniforms = () => ({
  ...slUniforms(),
  uRbWall: wallTex(), uRbNight: nightTex(), uRbOn: nightReady(),
  uRbTree: { value: SITES.map((t) => { const p = PROFILES[t.h]; return new THREE.Vector4(p.plant, p.cone[0][1], p.cone[p.cone.length - 1][1], p.ribs); }) },
  ...Object.fromEntries(Object.entries(VARIANT).map(([k, v]) => [`uRb${k.toUpperCase()}`, v4(v)])),
});

/** A surface drawn by the rebuilt roles on the shared Supertree material. */
export function rb(uber: THREE.Material | undefined, role: keyof typeof RB, spec: SurfaceSpec, ...p: number[]): Surface {
  const params = [RB[role], 0, 0, 0, 0, 0, 0, 0];
  p.forEach((v, i) => (params[i + 1] = v));
  return surface({ roughness: 0.85, metalness: 0, variation: 0, grime: 0, relief: 0, bake: false, ...spec, params, uber });
}
