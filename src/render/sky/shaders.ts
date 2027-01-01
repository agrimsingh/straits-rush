import { SKY_SHAPE, SKY_SHAPE_PARS } from '../lighting/step/haze';
import { SR_GLSL } from '../lighting/shared';
import { LUT_H, LUT_W } from './atmosphere';
import { FOG_GLSL } from './fog';
import { DOME_GLSL } from './gpu';

export const COMPOSITE_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uLut, uA, uB;
uniform float uBlend;
uniform vec2 uSunAz;
uniform vec3 uSun, uTop, uBot;
uniform vec3 uCity;      // glow added to cloud undersides
uniform vec2 uCityDir;   // direction of the densest city glow
uniform float uEdge, uHaze, uSunSide, uWisp, uWispFade;
${SR_GLSL}
${FOG_GLSL}
${DOME_GLSL}
void main() {
  vec3 d = srDomeDir(vUv);
  vec2 h = normalize(d.xz + vec2(1e-6, 0.0));
  float az = acos(clamp(dot(h, uSunAz), -1.0, 1.0)) / 3.14159265;
  float e = asin(clamp(d.y, 0.0, 1.0)) * 0.63661977;
  vec2 l = vec2(pow(az, 0.6666667), sqrt(e));
  l = (l * vec2(${LUT_W - 1}.0, ${LUT_H - 1}.0) + 0.5) / vec2(${LUT_W}.0, ${LUT_H}.0);
  vec3 sky = texture(uLut, l).rgb;
  vec3 fog = srFogSky(d);
  vec4 c = uBlend >= 1.0 ? texture(uB, vUv) : mix(texture(uA, vUv), texture(uB, vUv), uBlend);
  c *= 1.0 - uWispFade;
  // Late-day warmth concentrates on the sun's side of the sky.
  float side = mix(1.0, mix(0.6, 1.15, 1.0 - smoothstep(0.1, 0.8, az)), uSunSide);
  vec3 sunC = mix(vec3(dot(uSun, vec3(0.2126, 0.7152, 0.0722))), uSun, mix(1.0, 1.0 - smoothstep(0.2, 0.9, az) * 0.4, uSunSide));
  // City glow stays low over the urban core and thins overhead.
  float urban = mix(0.35, 1.3, 0.5 + 0.5 * dot(h, uCityDir)) * (0.2 + 0.8 * exp(-d.y * 4.5));
  vec3 cl = c.r * sunC * side + c.g * uTop + c.b * (uBot + uCity * urban);
  // Thin wisps in twilight pick up the colour of the sky behind them.
  if (uWisp > 0.0) cl = mix(cl, (sky * 2.0 + uTop * 0.4) * c.a, uWisp);
  cl = mix(cl, fog * c.a, (1.0 - exp(-uHaze / max(d.y, 0.004))) * 0.92);
  vec3 col = sky * (1.0 - c.a) + cl;
  // Fully fog at the horizon so geometry and sky meet without a seam.
  float hz = 1.0 - smoothstep(0.002, uEdge, d.y);
  col = mix(col, fog, hz * hz);
  o = vec4(min(col, vec3(24.0)), 1.0 - c.a * (1.0 - hz));
}`;

export const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
}`;

export const SKY_FRAG = /* glsl */ `
varying vec3 vDir;
uniform sampler2D uDome;
uniform vec3 uSunD, uDisc, uMoonD, uMoonC, uFlashD, uBelow;
uniform float uStars, uFlash;
${SR_GLSL}
${FOG_GLSL}
${DOME_GLSL}
${SKY_SHAPE_PARS}
vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
void main() {
  vec3 d = normalize(vDir);
  vec3 dh = normalize(vec3(d.x, max(d.y, 0.0), d.z));
  // Catmull-Rom upsample (5 bilinear taps) keeps cloud edges defined.
  vec2 ts = vec2(textureSize(uDome, 0));
  vec2 sp = srDomeUv(dh) * ts;
  vec2 tc = floor(sp - 0.5) + 0.5;
  vec2 f = sp - tc;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0 = (tc - 1.0) / ts, t3 = (tc + 2.0) / ts, t12 = (tc + w2 / w12) / ts;
  vec4 s = textureLod(uDome, vec2(t12.x, t0.y), 0.0) * (w12.x * w0.y)
         + textureLod(uDome, vec2(t0.x, t12.y), 0.0) * (w0.x * w12.y)
         + textureLod(uDome, t12, 0.0) * (w12.x * w12.y)
         + textureLod(uDome, vec2(t3.x, t12.y), 0.0) * (w3.x * w12.y)
         + textureLod(uDome, vec2(t12.x, t3.y), 0.0) * (w12.x * w3.y);
  s = max(s / (w12.x * (w0.y + w12.y + w3.y) + w12.y * (w0.x + w3.x)), 0.0);
  s.a = min(s.a, 1.0);
  vec3 col = s.rgb;
  ${SKY_SHAPE}
  float T = s.a;
  if (d.y < 0.0) col = mix(col, uBelow, smoothstep(0.0, 0.35, -d.y));
  T *= smoothstep(-0.004, 0.006, d.y);
  // sun disc, slightly enlarged, limb darkened
  float cs = dot(d, uSunD);
  float ang = length(d - uSunD);
  const float SR = 0.0085;
  float disc = 1.0 - smoothstep(SR * 0.8, SR * 1.15, ang);
  float limb = 0.75 + 0.25 * sqrt(max(0.0, 1.0 - ang * ang / (SR * SR)));
  col += uDisc * (disc * limb * T + (exp(-ang * 18.0) * 0.06) * mix(0.25, 1.0, T) * step(0.0, cs) * smoothstep(-0.01, 0.02, d.y));
  // moon
  if (uMoonC.g > 0.0 && dot(d, uMoonD) > 0.99) {
    const float MR = 0.011;
    vec3 q = (d - uMoonD) / MR;
    float rr = dot(q, q);
    float m = (1.0 - smoothstep(0.8, 1.1, rr));
    vec3 n = normalize(q - uMoonD * sqrt(max(1.0 - rr, 0.0)) + 1e-5);
    float lit = smoothstep(-0.05, 0.25, dot(n, uSunD));
    col += uMoonC * m * (0.03 + lit) * T;
  }
  if (uStars > 0.0 && d.y > 0.25) {
    vec3 g = d * 90.0;
    vec3 i = floor(g);
    vec3 r = hash33(i);
    if (r.x > 0.975) {
      vec3 c = i + 0.25 + 0.5 * r;
      float st = 1.0 - smoothstep(0.0, 0.22, length(g - c));
      col += vec3(0.9, 0.95, 1.0) * st * st * uStars * (0.3 + r.y) * T * smoothstep(0.25, 0.6, d.y);
    }
  }
  if (uFlash > 0.0) {
    float f = dot(dh, uFlashD);
    float loc = pow(max(f, 0.0), 6.0) * 1.6 + 0.25;
    col += vec3(0.72, 0.78, 1.0) * uFlash * loc * (0.3 + 0.7 * (1.0 - s.a)) * (0.6 + 4.0 * min(dot(s.rgb, vec3(0.33)), 0.3));
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
