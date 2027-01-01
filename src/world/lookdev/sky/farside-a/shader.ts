// Filtered facades for towers seen from a kilometre or more, lit like the distant skyline.
import * as THREE from 'three';
import { SR_GLSL, bindSharedUniforms, fogGlsl } from '../../../../render/lighting/shared/shader';
import { SK_COMMON } from '../../skyline/shaders';
import { CELLS, SHARES, cellTexture } from './cells';

const VERT = /* glsl */ `
attribute vec4 aF;
varying vec2 vUv; varying vec4 vF; varying vec3 vN; varying vec3 vW;
varying vec3 vSun; varying vec3 vAmb; varying vec3 vSky; varying float vFoot;
void main() {
  vec3 wp = position;
  gl_Position = skClip(wp);
  // Light-only surfaces fold away by day.
  if (aF.y > 5.0 && srNight < 0.3) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  // Metres per pixel at each cluster's centre, so a whole cluster picks one level of pattern.
  vec3 c = wp.x < 1300.0 ? vec3(980.0, 80.0, -1930.0) : vec3(1950.0, 40.0, -1500.0);
  vFoot = max(-(viewMatrix * vec4(c, 1.0)).z, 1.0) * 2.0 / (projectionMatrix[1][1] * max(srViewport.y, 360.0));
  skFog(wp);
  // A little less haze than the far field, so facades stay crisp.
  vSkFogA *= 0.8; vSkFogT = mix(vSkFogT, vec3(1.0), 0.2);
  SkLight L = skLight();
  vSun = L.sun; vAmb = mix(L.bounce, L.sky, 0.62 + 0.38 * max(normal.y, -0.5));
  vSky = mix(L.sky, srHorizonColor, 0.45);
  vUv = uv; vF = vec4(aF.x, aF.y > 5.0 ? aF.y - 10.0 : aF.y, aF.zw); vN = normal; vW = wp;
}
`;

const FRAG = /* glsl */ `
uniform highp sampler2D uStyles;
uniform sampler2D uCells;
uniform vec4 uTune; // wall gain, room gain, wash gain, ambient gain
uniform vec4 uLook; // fit strength, body fill, tier gain, feature gain
varying vec2 vUv; varying vec4 vF; varying vec3 vN; varying vec3 vW;
varying vec3 vSun; varying vec3 vAmb; varying vec3 vSky; varying float vFoot;
vec4 S(int i, int k) { return texelFetch(uStyles, ivec2(k, i), 0); }
float I(float x, float d) { return floor(x) * d + clamp(fract(x), 0.0, d); }
float pulse(float x, float d, float w) { w = max(w, 1e-3); return (I(x + 0.5 * w, d) - I(x - 0.5 * w, d)) / w; }
vec3 lamp(float t) { return mix(vec3(0.92, 0.95, 1.0), vec3(1.0, 0.68, 0.4), t); }
// Band-limited stripe that fades to its mean near two pixels per period.
float wave(float x, float w) { return 0.5 - 0.5 * clamp(1.5 * cos(6.2832 * x), -1.0, 1.0) * (1.0 - smoothstep(0.42, 0.62, w)); }
// Room lookup that keeps edges crisp up close and filters with distance.
vec4 cells(vec2 c, vec2 w) {
  vec2 f = fract(c - 0.5), k = clamp((f - 0.5) / clamp(w * 0.7, vec2(0.05), vec2(1.0)) + 0.5, 0.0, 1.0);
  vec2 uv = (floor(c - 0.5) + 0.5 + k) / ${CELLS}.0;
  return textureGrad(uCells, uv, vec2(w.x * 0.7, 0.0) / ${CELLS}.0, vec2(0.0, w.y * 0.7) / ${CELLS}.0);
}
// Lit rooms for any share, between the baked levels.
float share(vec4 c, float s) {
  const vec4 L = vec4(${SHARES.map((v) => v.toFixed(2)).join(', ')});
  if (s < L.x) return c.x * s / L.x;
  if (s < L.y) return mix(c.x, c.y, (s - L.x) / (L.y - L.x));
  if (s < L.z) return mix(c.y, c.z, (s - L.y) / (L.z - L.y));
  if (s < L.w) return mix(c.z, c.w, (s - L.z) / (L.w - L.z));
  return c.w + (s - L.w) * 1.5 * (1.0 - c.w);
}
// Grid that keeps its rhythm a little past one cell per pixel, then settles to its mean.
float grid(float x, float d, float w) { return mix(pulse(x, d, w * 0.85), d, smoothstep(0.75, 1.3, w)); }

void main() {
  int id = int(vF.x + 0.5);
  vec4 s0 = S(id, 0), s1 = S(id, 1), s2 = S(id, 2), s3 = S(id, 3), s4 = S(id, 4), s5 = S(id, 5);
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  vec2 fw = max(fwidth(vUv), vec2(1e-3));
  float seed = floor(vF.y * 97.0 + 0.5), ao = vF.z, kind = s3.w, glow = vF.w;
  float night = smoothstep(0.15, 0.6, srNight);
  float ndl = max(dot(N, srLightDir), 0.0);
  vec3 amb = vAmb * uTune.w * ao, sun = vSun * (0.05 + 0.95 * ndl) * mix(0.45, 1.0, ao);
  vec3 wall = s0.rgb * uTune.x;
  vec2 g = vUv / s2.xy, w = fw / s2.xy;
  float fine = 1.0 - smoothstep(0.5, 1.4, max(w.x, w.y));
  float cov = 0.0, shade = 1.0, washK = 1.0;
  if (kind < 1.5 || kind > 4.5) {
    // Opening centred across the bay and set above the spandrel.
    vec2 o = s2.zw, q = g - vec2((1.0 - o.x) * 0.5, (1.0 - o.y) * 0.75);
    cov = (o.x > 0.0 ? grid(q.x, o.x, w.x) : 0.0) * (o.y > 0.0 ? grid(q.y, o.y, w.y) : 0.0);
    if (s5.x > 0.0) cov *= 1.0 - 0.7 * pulse(g.x * s5.x, 0.14, w.x * s5.x);
    // Shadow the slab above throws into the recess.
    float drop = clamp(s3.z / s2.y, 0.0, o.y);
    float under = o.y > 0.0 ? pulse(q.y - (o.y - drop), drop, w.y) / max(o.y, 0.05) : 0.0;
    shade = 1.0 - 0.65 * clamp(under, 0.0, 1.0);
    if (kind > 4.5) {
      // Stacked tiers: the lowest floor of each is a walled recess between posts.
      float deep = pulse(g.y / s5.z, s5.w, w.y / s5.z);
      cov = mix(cov, 0.85, deep);
      shade *= 1.0 - 0.45 * deep;
      // A lit course on every floor, strongest under the slab that crowns each tier.
      washK = (0.12 + 2.0 * pulse(g.y / s5.z - 0.55, 0.26, w.y / s5.z)) * (0.55 + 0.9 * grid(g.y - 0.1, 0.5, w.y));
    } else {
      if (kind > 0.5) {
        // Balcony parapets fill alternate half bays on alternate floors.
        float row = floor(g.y);
        float fin = pulse(g.x / 2.0 + mod(row, 2.0) * 0.5, 0.5, w.x / 2.0);
        fin *= pulse(q.y, o.y * 0.3, w.y) / max(o.y, 0.05);
        cov *= 1.0 - mix(0.15, clamp(fin, 0.0, 1.0), 1.0 - smoothstep(0.3, 0.6, w.y));
      }
      if (s5.z > 0.0) cov *= 1.0 - pulse(g.x / s5.z, s5.w, w.x / s5.z);
    }
  } else if (kind < 2.5) {
    wall *= mix(1.0, 0.3, pulse(g.x, s2.z, w.x));
    if (s2.w > 0.0) wall *= mix(1.0, 0.3, pulse(g.y, s2.w, w.y));
  } else if (kind < 3.5) {
    wall *= 0.85 + 0.25 * pulse(g.y, 0.6, w.y);
    wall *= 0.92 + 0.16 * skHash(floor(vUv / 6.0) + seed);
  } else {
    // Dome skin: radial ribs and panel seams.
    float seam = pulse(g.x, s2.z, w.x) + 0.6 * pulse(g.y, s2.w, w.y);
    wall *= 1.0 - 0.35 * min(seam, 1.0);
    washK = 0.6 + 1.5 * min(seam, 1.0);
  }
  float var = mix(1.0, 0.8 + 0.4 * skHash(floor(g / vec2(max(s3.y, 1.0), 1.0)) + seed), fine);
  float fr = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 R = reflect(-V, N);
  vec3 env = mix(vSky * 0.5, vSky * 1.2, smoothstep(-0.15, 0.3, R.y));
  vec3 refl = env * (s1.rgb * 3.0 + 0.04) * (0.55 + 0.8 * fr) * mix(0.5, 1.0, ao);
  refl += vSun * 0.5 * pow(max(dot(R, srLightDir), 0.0), 30.0);
  vec3 inside = (s1.rgb * 0.45 + 0.01) * (amb + sun * 0.5);
  vec3 win = mix(inside, refl + inside * 0.5, s0.a) * var * shade;
  vec3 col = mix(wall * (amb + sun), win, cov);
  if (night > 0.0) {
    vec4 s6 = S(id, 6), s7 = S(id, 7);
    float fx = s6.w, fit = uLook.x;
    // The earlier look lit larger panes, which read as about 1.3 times its share in this lattice.
    float lit = mix(min(s1.a * 1.3, max(s1.a, 0.5)), s6.x, fit), gain = mix(s5.y * 1.1, s6.y, fit);
    vec3 em = vec3(0.0), white = vec3(0.96, 0.97, 1.0);
    float fillK = mix(1.0, s6.z, fit), body = 0.0;
    vec3 washC = s4.rgb * s4.a * glow * uTune.z;
    vec3 wash = washC * washK * mix(vec3(1.0), wall * 1.4 + 0.1, 0.5) * (1.0 - (kind > 4.5 ? 0.5 : 0.6) * cov);
    // Metres per pixel, steadier than the derivative on slanted faces.
    float foot = vFoot;

    if (kind > 4.5) {
      // Tiers: an even gold course on every floor, rising toward the lip, over a narrow dark recess.
      float t = g.y / s5.z, tw = w.y / s5.z, ft = foot / (s2.y * s5.z);
      float c4 = wave(t * 4.0 + 0.25, tw * 4.0), c3 = wave(t * 3.0 + 0.1, tw * 3.0), c2 = wave(t * 2.0 - 0.25, tw * 2.0);
      float course = mix(mix(c4, c3, smoothstep(0.07, 0.09, ft)), c2, smoothstep(0.13, 0.16, ft));
      float deep = pulse(t + 0.03, mix(0.15, 0.24, smoothstep(0.06, 0.14, ft)), tw);
      float rise = mix(0.7, 1.25, smoothstep(0.15, 0.75, fract(t)));
      float facet = 0.82 + 0.3 * max(dot(N, normalize(vec3(-0.5, 0.0, 0.85))), 0.0);
      // Uplights scallop gently along each course.
      float scal = 0.9 + 0.2 * pulse(vUv.x / 9.0, 0.5, max(fw.x / 9.0, 0.5));
      vec3 gold = washC * facet * rise * scal * (0.25 + 1.4 * course) * (1.0 - 0.9 * deep) * uLook.z;
      wash = mix(wash, gold, 0.5 + 0.5 * fit);
      fillK = 0.4;
    } else if (fx > 4.5 && fx < 5.5) {
      // Row of white lights under each lip.
      float dots = mix(pulse(vUv.x / 5.0, 0.5, fw.x / 5.0), 0.5, smoothstep(0.4, 0.8, fw.x / 5.0));
      em += white * (0.4 + 1.6 * dots) * s4.a * glow * uTune.z * uLook.z;
      wash = washC * 0.5 * uLook.z;
    } else if (fx > 5.5 && fx < 6.5) {
      float facet = 0.7 + 0.45 * max(dot(N, normalize(vec3(-0.5, 0.0, 0.85))), 0.0);
      wash = washC * uLook.z * (1.0 - 0.4 * cov) * facet;
      if (s7.x > 0.0) wash *= 0.45 + 1.0 * wave(vUv.y / s7.x, fw.y / s7.x);
    } else if (fx > 6.5) {
      // Even, unshaded wash.
      wash = washC * (0.85 + 0.3 * max(dot(N, normalize(vec3(-0.6, 0.2, 0.8))), 0.0)) * (1.0 - 0.6 * cov);
    }

    if (fx > 3.5 && fx < 4.5) {
      // Crown cage: stacked white slats.
      float sl = wave(vUv.y / 3.0, fw.y / 3.0);
      em += white * s4.a * glow * uTune.z * (0.55 + 0.9 * sl) * uLook.w;
      wash = vec3(0.0); fillK = 0.0;
    }

    if (lit > 0.0) {
      vec2 rs = s7.yz;
      // Rooms merge into a coarser lattice once a floor nears two pixels.
      float k2 = smoothstep(0.36, 0.46, foot / rs.y);
      vec2 off = floor(vec2(seed * 7.0, seed * 3.0));
      float on = 0.0, mask = 0.0, pane = mix(max(s7.w, 0.8), s7.w, fit);
      for (int i = 0; i < 2; i++) {
        float wt = i == 0 ? 1.0 - k2 : k2;
        if (wt <= 0.0) continue;
        vec2 sz = rs * (i == 0 ? vec2(1.0) : vec2(1.25, 1.6));
        vec2 zc = vUv / sz, zw = fw / sz;
        vec4 C = cells(zc + off + float(i) * 17.0, zw);
        float m = mix(pulse(zc.y - (1.0 - pane) * 0.5, pane, zw.y * 0.8), pane, smoothstep(0.6, 1.0, zw.y));
        m *= mix(pulse(zc.x - 0.1, 0.8, zw.x * 0.8), 0.8, smoothstep(0.6, 1.0, zw.x));
        on += share(C, lit) * wt; mask += (i == 0 ? mix(cov * 0.9, m, smoothstep(0.12, 0.3, zw.y)) : m) * wt;
      }
      float pier = kind < 1.5 && s5.z > 0.0 ? pulse(g.x / s5.z, s5.w, w.x / s5.z) : 0.0;
      float warm = skHash(floor(vUv / (rs * vec2(2.0, 1.6))) + seed);
      // Rooms glow brighter toward the ceiling.
      float ceil = mix(0.75 + 0.5 * fract(vUv.y / rs.y), 1.0, smoothstep(0.15, 0.4, fw.y / rs.y));
      em += lamp(clamp(s3.x + (warm - 0.5) * 0.7, 0.0, 1.0)) * on * mask * ceil * (1.0 - pier) * gain * uTune.y * 1.8;
      body = (0.5 + 0.5 * warm) * (0.6 + 0.4 * mask / (pane * 0.8)) * (1.0 - pier);
    }

    if (fx > 1.5 && fx < 2.5) {
      // Ladder of short white bars down the core.
      float k2 = smoothstep(0.36, 0.46, foot / 3.4);
      float bars = mix(pulse(vUv.y / 3.4, 0.4, fw.y / 3.4), pulse(vUv.y / 5.6, 0.42, fw.y / 7.0), k2);
      em = white * bars * s4.a * uTune.z * uLook.w + white * 0.004;
      wash = vec3(0.0); fillK = 0.0;
    } else if (fx > 0.5 && fx < 3.5) {
      // Warm lobby at the foot of the condominiums.
      em += vec3(1.0, 0.72, 0.42) * 0.05 * (1.0 - smoothstep(7.0, 9.0, vUv.y)) * pulse(vUv.x / 6.0, 0.75, fw.x / 6.0);
      if (fx > 2.5) {
        // White band under the roof.
        float e = max(fw.y, 0.3) * 0.5;
        float b = smoothstep(s7.x - 4.5 - e, s7.x - 4.5 + e, vUv.y);
        em = mix(em, vec3(1.0, 0.97, 0.9) * 0.16 * uLook.w * (0.7 + 0.6 * pulse(vUv.x / 5.0, 0.6, fw.x / 5.0)), b);
      }
    }
    em += wash;
    // City glow keeps the facade grid readable between lit rooms.
    float side = 0.7 + 0.5 * max(dot(N, normalize(vec3(-0.6, 0.2, 0.8))), 0.0);
    float cityK = (0.012 + 0.02 * exp(-max(vW.y - 4.0, 0.0) / 14.0));
    em += vec3(0.95, 0.9, 0.86) * wall * side * ao * cityK * (1.0 - cov * 0.85) * fillK;
    // Faint light across the glazing keeps the body readable.
    em += vec3(0.95, 0.92, 0.9) * side * 0.004 * uLook.y * body * (0.4 + 0.6 * fit) * min(s6.z, 2.0) * mix(0.5, 1.0, smoothstep(0.6, 1.6, foot));
    // Soft shoulder keeps peaks out of the bloom.
    em = em / (1.0 + 0.6 * max(em.r, max(em.g, em.b)));
    col = col * (1.0 - 0.5 * night) + em * night;
  }
  gl_FragColor = skOut(col);
  ${SK_COMMON.encode}
}
`;

export type Tune = [number, number, number, number];
export const TUNE: Tune = [0.95, 0.18, 0.058, 1.15];
/** Fit strength (1 matches the photos, 0.5 sits halfway from the earlier look), body fill, tier gain, feature gain. */
export const LOOK: Tune = [1, 1.2, 1.7, 0.9];

export function farMaterial(styles: THREE.Texture, tune: Tune = TUNE, look: Tune = LOOK) {
  const cells = cellTexture();
  const uniforms = bindSharedUniforms({
    uSkFar: { value: 8000 }, uSkAmb: { value: 1 }, uStyles: { value: styles }, uCells: { value: cells },
    uTune: { value: new THREE.Vector4(...tune) }, uLook: { value: new THREE.Vector4(...look) },
  });
  const m = new THREE.ShaderMaterial({
    name: 'lookdev-sky-farside', uniforms,
    vertexShader: fogGlsl() + SK_COMMON.vert + VERT,
    fragmentShader: SR_GLSL + SK_COMMON.frag + FRAG,
  });
  m.addEventListener('dispose', () => cells.dispose());
  return m;
}
