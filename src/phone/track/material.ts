/** The one shader every piece of the phone track shares. */
import * as THREE from 'three';
import type { WorldContext } from '../../core/world-types';
import type { PhoneLook } from '../core/services';
import { ALIAS, ATLAS_H, ATLAS_W, BIG, BIG_FIRST, BIG_PAD, BIG_Y, CELL, COLS, PAD, T, TILE_M, WEAR_LANES, WEAR_M } from './atlas';

export interface Look {
  /** Colour of the track's own lamps and how strongly they light it after dark. */
  lamp: number; lampGain: number;
  edge: number; kerbB: number; runoffB: number[];
  /** Strength of lane wear, rubber and grime on the road. */
  wear: [number, number, number];
  /** How far the road darkens between its own lamp pools when the scene light stays bright after dark, 0..1. */
  dusk?: number;
}
export interface Maps { atlas: THREE.Texture | null; wear: THREE.Texture | null; grain: THREE.Texture | null; leaves: THREE.Texture | null }

/** Road finishes carried in the upper bits of the marking byte. */
export const FINISH = { street: 0, circuit: 1, deck: 2, walk: 3, roof: 4, path: 5, garden: 6 } as const;

const vert = /* glsl */ `
attribute vec4 aNrm;
attribute vec4 aCol;
attribute vec4 aInfo;
attribute vec2 aExt;
varying vec3 vW;
varying vec3 vN;
varying vec2 vUv;
varying vec4 vCol;
varying vec4 vP;
flat varying vec4 vI;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = mat3(modelMatrix) * aNrm.xyz;
  vUv = uv;
  vCol = vec4(aCol.rgb * aCol.rgb, aCol.a);
  vI = aInfo;
  vec4 mv = viewMatrix * w;
  vP = vec4(aExt * 0.01, aNrm.w, -mv.z);
  if (aInfo.x > 31.5) {
    vI.x -= 32.0;
    // Overlays keep their place on screen and win the depth test.
    vec4 c = projectionMatrix * mv;
    vec4 b = projectionMatrix * vec4(mv.xyz * 0.996 - mv.xyz / max(length(mv.xyz), 0.5) * 0.04, 1.0);
    c.z = b.z / b.w * c.w;
    gl_Position = c;
  } else gl_Position = projectionMatrix * mv;
}`;

const frag = /* glsl */ `
uniform sampler2D uAtlas, uWear, uGrain, uLeaves;
uniform vec3 uWearK;
uniform vec3 uDusk;  // darkness between pools, strength of our own pools, light on marked foliage
uniform float uNight, uTime;
uniform vec3 uSunDir, uSunColor, uSkyColor, uGroundColor, uFogColor;
uniform vec2 uFogRange;
uniform vec3 uLamp, uEdge, uKerbB, uRunB0, uRunB1;
uniform vec4 uMisc;  // lamp gain, start lights, glow gain, has atlas
#define uSun uSunDir
#define uSunC uSunColor
#define uSky uSkyColor
#define uGnd uGroundColor
#define uFogC uFogColor
varying vec3 vW;
varying vec3 vN;
varying vec2 vUv;
varying vec4 vCol;
varying vec4 vP;
flat varying vec4 vI;

const vec2 AT = vec2(${ATLAS_W}.0, ${ATLAS_H}.0);
vec2 gdx, gdy;
const float TM[40] = float[40](${TILE_M.map((m) => (1 / m).toFixed(4)).join(',')});

vec3 tile(float i, vec2 uv, float k) {
  ${Object.entries(ALIAS).map(([a, b]) => `if (i == ${a}.0) i = ${b}.0;`).join(' ')}
  vec2 cell, lim; float n;
  if (i >= ${BIG_FIRST}.0) { float j = i - ${BIG_FIRST}.0; cell = vec2(mod(j, 4.0), floor(j / 4.0)) * ${BIG}.0 + vec2(${BIG_PAD}.0, ${BIG_Y + BIG_PAD}.0); n = ${BIG - 2 * BIG_PAD}.0; lim = vec2(0.05); }
  else { cell = vec2(mod(i, ${COLS}.0), floor(i / ${COLS}.0)) * ${CELL}.0 + ${PAD}.0; n = ${CELL - 2 * PAD}.0; lim = vec2(0.06); }
  vec2 sc = n / AT;
  vec3 c = textureGrad(uAtlas, (cell + fract(uv * k) * n) / AT, clamp(gdx * k, -lim, lim) * sc, clamp(gdy * k, -lim, lim) * sc).rgb;
  return mix(vec3(0.6), c, uMisc.w);
}
vec3 grainAt(vec2 p, float k) { return mix(vec3(0.5, 0.62, 0.5), textureGrad(uGrain, p * k, gdx * k, gdy * k).rgb, uMisc.w); }
float macro(vec2 uv) { return mix(0.22, tile(${T.macro}.0, uv, 1.0).g, uMisc.w); }
float hash1(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float band(float x, float c, float hw, float aa) { return 1.0 - smoothstep(hw - aa, hw + aa, abs(x - c)); }
float cover(float x, float c, float hw, float aa) { float a = max(aa, hw * 0.5); return (1.0 - smoothstep(hw - a, hw + a, abs(x - c))) * min(1.0, (hw * 2.0) / (a * 2.0 + 1e-4) + 0.25); }

#ifdef CUTOUT
void main() {
  vec4 t = texture(uLeaves, vUv);
  float night = uNight;
  // Keep coverage in the distance.
  vec2 tx = vUv * 1024.0; float lod = max(0.0, 0.5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx)))));
  if (t.a * (1.0 + lod * 0.22) < 0.45) discard;
  vec3 N = normalize(vN);
  vec3 alb = t.rgb * vCol.rgb * 1.3;
  float nl = clamp(dot(N, uSun) * 0.6 + 0.4, 0.0, 1.0);
  vec3 lit = mix(uGnd, uSky, N.y * 0.5 + 0.5) * 1.1 + uSunC * nl * mix(0.85, 0.45, night) + uLamp * vP.z * uMisc.x * night * 0.8;
  vec3 c = alb * lit * mix(1.0, 1.0 - uDusk.x * 0.6, night) + alb * vec3(1.0, 0.78, 0.58) * (vP.z * 0.2 * uDusk.y + vCol.a * uDusk.z) * night;
  gl_FragColor = vec4(mix(c, uFogC, smoothstep(uFogRange.x, uFogRange.y, vP.w)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
#else
void main() {
  gdx = dFdx(vUv); gdy = dFdy(vUv);
  vec2 aa = max(abs(gdx) + abs(gdy), vec2(1e-4)) * 0.75;
  int mode = int(vI.x + 0.5);
  float tl = vI.y, p0 = vI.z, p1 = vI.w;
  float night = uNight, time = uTime;
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  vec3 alb = vCol.rgb, emi = vec3(0.0);
  float glow = vCol.a, spec = 0.0, retro = 0.0, dim = 1.0;
  vec3 own = vec3(0.0);

  if (mode == 0) {
    alb *= tile(tl, vUv, 1.0) * 1.55;
    emi = alb * glow * (0.25 + 1.1 * night);
    if (p0 > 0.5) {
      // Painted steel lit by its own fittings, so it keeps its colour under any light.
      dim = mix(1.0, 0.15, night);
      own = vec3(1.0, 0.86, 0.72) * (0.3 + 0.4 * max(N.y, 0.0) + 0.2 * max(dot(N, V), 0.0)) * (0.55 + glow * 1.5) * night;
      emi *= 0.3;
    }
  } else if (mode == 1) {
    // Road: x across in metres, y along.
    float d = vUv.x, s = vUv.y, hw = vP.x, e = hw - abs(d);
    int code = int(p0 + 0.5), st = code & 7, fin = code >> 3;
    bool tar = tl < 0.5;
    float lanes = max(p1, 1.0), inset = st == 1 ? 0.55 : 0.4;
    float lw = (hw * 2.0 - inset * 2.0) / lanes;
    float lx = (d + hw - inset) / lw;
    // Wear follows the lanes on streets and the racing line elsewhere.
    bool laned = st == 2 || st == 3 || st == 4;
    float wu = laned ? lx : (d - vP.y) / 3.6 + 0.5;
    vec2 wsc = vec2(1.0 / (${WEAR_LANES}.0 * (laned ? lw : 3.6)), 1.0 / ${WEAR_M}.0);
    vec2 wuv = vec2(wu / ${WEAR_LANES}.0 + floor(s / ${WEAR_M}.0) * 0.375, s / ${WEAR_M}.0);
    vec3 W = mix(vec3(0.5, 0.0, 0.0), textureGrad(uWear, wuv, gdx * wsc, gdy * wsc).rgb, uMisc.w);
    vec3 G = grainAt(vUv, 0.42);
    vec3 G2 = grainAt(vUv.yx + 3.1, 0.061);
    float foot = sqrt(length(gdx) * length(gdy));
    float grit = (G.r - 0.5) * 5.9 * (1.0 + 0.8 * smoothstep(0.01, 0.06, foot));
    float mottle = (G2.b - 0.5) * 5.9;
    float tone = (W.r - 0.5) * uWearK.x, rub = W.g * uWearK.y, grime = W.b * uWearK.z;
    float r = abs(d - vP.y);
    float line = 1.0 - smoothstep(0.8, 3.4, r + mottle * 0.5);
    float ink = 0.0; vec3 inkC = uEdge;
    if (tar) {
      float k = 1.0 + clamp(grit * 0.26, -0.5, 0.8);
      k *= 1.0 + mottle * 0.07;
      float wk = fin == 1 || fin == 2 ? 0.8 : 1.0;
      k *= 1.0 + tone * 1.5 * wk;
      k *= 1.0 - 0.30 * rub * (fin == 1 || fin == 2 ? 0.5 + line : 1.0);
      if (!laned) k *= 1.0 - 0.16 * line;
      // Dust and grit gather outside the driven line.
      float dust = (1.0 - smoothstep(0.2, 2.6, e + mottle * 0.6)) * (0.5 + 0.5 * G2.g);
      alb *= k * (1.0 - 0.22 * grime);
      alb = mix(alb, alb * vec3(1.32, 1.24, 1.12), dust * 0.8);
      alb *= vec3(1.0 + tone * 0.12, 1.0, 1.0 - tone * 0.12);
      spec = 0.08 + 0.22 * rub + 0.1 * line + 0.05 * mottle;
      if (fin == 2) {
        // Expansion joints and a drainage channel on raised decks.
        float j = abs(fract(s / 24.0 + 0.5) - 0.5) * 24.0;
        float jm = cover(j, 0.0, 0.12, aa.y);
        alb = mix(alb, vec3(0.05) + 0.06 * step(0.5, fract(d * 6.0)) * (1.0 - smoothstep(0.02, 0.08, aa.x)), jm * 0.85);
        alb *= 1.0 - 0.35 * cover(e, 0.22, 0.1, aa.x);
      } else if (laned) {
        // Manhole covers.
        vec2 cell = vec2(floor(lx), floor(s / 37.0));
        float h = hash1(cell + 7.0);
        if (h < 0.1 && lx > 0.0 && lx < lanes) {
          vec2 o = vec2((fract(lx) - 0.35 - h) * lw, (fract(s / 37.0) - 0.5) * 37.0);
          float rr = length(o), m = 1.0 - smoothstep(0.33, 0.36 + aa.y, rr);
          alb = mix(alb, vec3(0.045, 0.042, 0.04) * (0.8 + 0.4 * step(0.5, fract(o.x * 12.0))), m * 0.6);
          alb *= 1.0 - 0.3 * band(rr, 0.37, 0.03, aa.y + 0.01);
        }
        // Gutter.
        alb *= 1.0 - 0.25 * (1.0 - smoothstep(0.15, 0.3, e));
      }
    } else {
      float k = TM[int(tl + 0.5)];
      vec3 g = tile(tl, vUv, k) * 1.55;
      bool soft = tl == ${T.lawn}.0 || tl == ${T.gravel}.0 || tl == ${T.grass}.0 || tl == ${T.dirt}.0;
      if (soft) {
        // A second, turned read hides the repeat.
        mat2 R = mat2(0.6, 0.8, -0.8, 0.6);
        vec3 g2 = tile(tl, R * vUv + 1.7, k * 0.63) * 1.55;
        g = mix(g, g2, smoothstep(-0.8, 0.8, mottle));
      }
      alb *= g * (1.0 + mottle * (soft ? 0.14 : 0.05));
      if (soft) {
        alb *= 1.0 - 0.25 * rub;
        if (tl == ${T.lawn}.0 || tl == ${T.grass}.0) alb = mix(alb, vec3(0.16, 0.12, 0.08) * g, clamp(rub * 1.3 + line * 0.25 + mottle * 0.1, 0.0, 0.8));
      } else {
        alb *= (1.0 + tone * 0.35) * (1.0 - 0.18 * grime) * (1.0 - 0.14 * rub) * (1.0 - 0.08 * line);
        // Per-slab tone.
        vec2 sl = floor(vUv / vec2(2.0, 2.0));
        if (tl == ${T.slab}.0) alb *= 0.93 + 0.14 * hash1(sl);
        spec = 0.06 + 0.1 * line;
      }
      if (fin == 3) {
        // Skyway deck: tread plate in panels, washed by scallops of warm light from fittings in the kick plates.
        float j = abs(fract(s / 2.4 + 0.5) - 0.5) * 2.4, q = abs(fract(d / 2.0 + 0.5) - 0.5) * 2.0;
        vec2 tp = vec2(d + s, d - s) * 11.0;
        float tr = mix(smoothstep(0.2, 0.5, abs(fract(tp.x) - 0.5) + abs(fract(tp.y) - 0.5)), 0.5, smoothstep(0.006, 0.02, foot));
        alb = vCol.rgb * (0.75 + 0.5 * tr) * (0.8 + 0.4 * G.r) * (0.9 + 0.2 * hash1(floor(vec2(d / 2.0, s / 2.4)))) * (1.0 + tone * 0.5);
        alb *= 1.0 - 0.5 * max(cover(j, 0.0, 0.02, aa.y), cover(q, 0.0, 0.02, aa.x));
        float ph = (fract(s / 7.0 + (d > 0.0 ? 0.0 : 0.5)) - 0.5) * 7.0, ee = max(e, 0.0);
        float sc = exp(-ee * 2.0);
        vec2 pq = vec2(ph / 1.9, (ee - min(1.6, hw * 0.55)) / 1.5);
        float pool = exp(-dot(pq, pq) * 1.3) + 0.08 * exp(-dot(pq, pq) * 0.3);
        pool = mix(pool, 0.4, smoothstep(0.8, 3.0, aa.y));
        dim = mix(1.0, 0.12, night);
        own = (vec3(1.0, 0.55, 0.24) * sc * 2.0 + vec3(1.0, 0.76, 0.54) * pool * 3.6 + vec3(0.10, 0.11, 0.14)) * night;
        spec = 0.05;
      } else if (fin == 4) {
        // Rooftop: stone margins, inlaid bands and a darker race lane.
        float m = 1.0 - smoothstep(1.1, 1.15, e);
        vec3 stone = tile(${T.flags}.0, vUv, TM[${T.flags}]) * 1.55 * vec3(0.30, 0.29, 0.27);
        float bnd = step(abs(fract(s / 12.0) * 12.0 - 6.0), 0.6);
        alb = mix(alb, stone * (0.9 + 0.2 * G.r), max(m, bnd));
        alb *= 1.0 - 0.5 * cover(e, 1.15, 0.05, aa.x);
        alb *= mix(1.0, 0.72, (1.0 - smoothstep(1.6, 2.4, r)) * (1.0 - m));
      } else if (fin == 5 || fin == 6) {
        // Edging course along garden paths.
        float m = 1.0 - smoothstep(0.45, 0.5, e);
        alb = mix(alb, alb * vec3(0.62, 0.6, 0.58) * (0.8 + 0.4 * step(0.08, fract(s / 0.8))), m);
      }
    }
    if (fin == 6) {
      // Garden paths: a stone inlay down the middle, cross bands and an edging course.
      float jt = mix(0.8 + 0.2 * step(0.1, fract(s / 0.6)), 0.97, smoothstep(0.05, 0.2, aa.y));
      vec3 stone = vCol.rgb * vec3(1.9, 1.75, 1.55) * jt * (0.8 + 0.4 * G.r);
      float mid = cover(abs(d), 0.0, 0.3, aa.x), rim = cover(abs(d), 0.4, 0.04, aa.x);
      float cb = cover(abs(fract(s / 16.0 + 0.5) - 0.5) * 16.0, 0.0, 0.3, aa.y);
      float eg = cover(e, 0.3, 0.3, aa.x);
      alb = mix(alb, stone, max(max(mid * 0.8, cb * 0.6), eg) * 0.85);
      alb *= 1.0 - 0.2 * rim;
      // Low studs set into the edging.
      float sd = length(vec2((fract(s / 4.0) - 0.5) * 4.0, e - 0.3));
      emi += vec3(1.0, 0.7, 0.4) * (1.0 - smoothstep(0.06, 0.1 + aa.y, sd)) * 1.6 * night * (1.0 - smoothstep(0.3, 1.0, aa.y));
      emi += vec3(1.0, 0.65, 0.35) * exp(-sd * 2.5) * 0.05 * night;
    }
    if (uDusk.x > 0.0 && fin != 3) {
      // Warm pools from alternating path lamps.
      float ph = (fract(s / 24.0 + (d > 0.0 ? 0.0 : 0.5)) - 0.5) * 24.0;
      vec2 pq = vec2(ph / 6.5, (max(e, 0.0) - 3.0) / 5.5);
      float pl = exp(-dot(pq, pq));
      dim = mix(1.0, 1.0 - uDusk.x, night);
      float lum = dot(alb, vec3(0.3, 0.6, 0.1));
      own = vec3(1.0, 0.76, 0.54) * pl * uDusk.y * night * min(1.0, 0.07 / max(lum, 0.01));
      spec *= 0.5;
    }
    if (st > 0) {
      float edge = cover(e, inset, st == 1 ? 0.12 : 0.08, aa.x);
      if (fin == 4) edge = cover(e, 1.35, 0.07, aa.x);
      float li = floor(lx + 0.5);
      float inner = step(0.5, li) * step(li, lanes - 0.5);
      float off = (lx - li) * lw;
      float dash = step(fract(s / 9.0), 0.36);
      dash = mix(dash, 0.36, smoothstep(1.5, 5.0, aa.y));
      if (st == 2 || st == 3) ink = cover(off, 0.0, 0.065, aa.x) * inner * dash;
      if (st == 4) ink = cover(abs(d), 0.14, 0.06, aa.x);
      if (st == 3) {
        float y = max(cover(e, 0.3, 0.055, aa.x), cover(e, 0.5, 0.055, aa.x));
        if (y > ink) { ink = y; inkC = vec3(0.55, 0.36, 0.06); }
      } else ink = max(ink, edge);
      float worn = smoothstep(0.25, 0.6, G.g - grime * 0.5 - rub * 0.25 + 0.12);
      ink *= mix(0.45, 0.95, worn);
      vec3 ic = inkC * mix(0.62, 0.8, night) * (1.0 + clamp(grit * 0.15, -0.3, 0.4)) * (1.0 - 0.3 * grime);
      alb = mix(alb, ic, ink);
      retro = ink;
      spec *= 1.0 - ink * 0.5;
    }
    if (fin != 3) alb *= 0.72 + 0.28 * smoothstep(0.0, 1.4, e);
  } else if (mode == 2) {
    alb *= textureGrad(uAtlas, vUv, gdx, gdy).rgb;
    emi = alb * glow * (0.15 + 1.3 * night);
  } else if (mode == 3) {
    float L = p1 * 0.1, q = vUv.y / L, f = fract(q * 0.5);
    float a = clamp(aa.y / L, 0.01, 0.5);
    float m = smoothstep(0.5 - a, 0.5 + a, f) * (1.0 - smoothstep(1.0 - a, 1.0, f));
    m = mix(m, 0.5, smoothstep(0.3, 0.8, aa.y / L));
    vec3 g = grainAt(vUv * vec2(1.2, 1.0), 0.4);
    alb = mix(alb, uKerbB, m) * (0.55 + 0.7 * g.r) * (0.7 + 0.4 * g.g);
    alb *= 0.85 + 0.15 * sin(vUv.y * 9.0) * (1.0 - smoothstep(0.05, 0.2, aa.y));
    retro = 0.35;
  } else if (mode == 4) {
    // Boost pad: x across -1..1, y metres along.
    float hw = vP.x, x = vUv.x * hw, y = vUv.y, L = vP.y;
    float rim = min(hw - abs(x), min(y, L - y));
    float c = fract((y + abs(x) * 0.75) / 1.7 - time * 1.6);
    float ch = smoothstep(0.0, 0.08, c) * (1.0 - smoothstep(0.42, 0.5, c));
    float body = smoothstep(0.22, 0.3, rim);
    float edge = band(rim, 0.14, 0.05, 0.03);
    vec2 led = fract(vec2(x, y) * 8.0) - 0.5;
    float dots = mix(1.0 - smoothstep(0.25, 0.45, length(led)), 0.6, smoothstep(0.02, 0.08, max(aa.y, aa.x * hw)));
    alb = vec3(0.03, 0.035, 0.04) + 0.02 * step(rim, 0.25);
    emi = vCol.rgb * (body * (0.06 + 1.25 * ch) * (0.45 + 0.75 * dots) + edge * 0.9) * uMisc.z;
    spec = 0.3;
  } else if (mode == 5) {
    // Ramp deck: x metres across, y metres from the foot.
    float hw = vP.x, L = vP.y, x = vUv.x, y = vUv.y;
    float n = max(1.0, floor(hw / 4.5 + 0.5)), cw = hw * 2.0 / n;
    float cx = (fract((x + hw) / cw) - 0.5) * cw;
    float inside = step(abs(x), hw);
    vec3 g = tile(${T.plate}.0, vUv, 0.42) * 1.55;
    alb = (p0 > 0.5 ? vec3(0.10, 0.13, 0.16) : vec3(0.16, 0.17, 0.18)) * g;
    float c = fract((y + abs(cx) * 0.7) / 2.8 - (glow > 0.5 ? time * 0.8 : 0.0));
    float ch = step(c, 0.24) * step(abs(cx), min(cw * 0.3, 1.8)) * step(1.0, y) * step(y, L - 0.5) * inside;
    float side = band(abs(x), hw - 0.2, 0.12, 0.03);
    float lip = step(L - 0.35, y) * inside;
    float mk = max(max(ch, side), lip);
    alb = mix(alb, vCol.rgb * 0.6, mk * 0.9);
    emi = vCol.rgb * mk * (0.12 + glow * 0.9) * uMisc.z;
    alb *= mix(0.7, 1.0, inside);
  } else if (mode == 6) {
    vec2 q = vW.xz;
    gdx = dFdx(q); gdy = dFdy(q);
    float a = tile(${T.water}.0, q + vec2(time * 0.9, time * 0.4), 0.07).g;
    float b = tile(${T.water}.0, q.yx * 1.0 - vec2(time * 0.7, -time * 0.5), 0.16).g;
    float h = (a + b) - 0.45;
    N = normalize(vec3((a - 0.22) * 0.5, 1.0, (b - 0.22) * 0.5));
    float fr = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    vec3 refl = mix(uFogC, uSky * 1.6, 0.5) * (0.8 + h);
    float sp = pow(max(dot(reflect(-V, N), uSun), 0.0), 120.0);
    emi = refl * fr * 0.9 + uSunC * sp * 2.0 + uLamp * night * vP.z * smoothstep(0.25, 0.6, h) * 0.5;
    alb *= (1.0 - fr) * (0.8 + h);
    // Broken water along the lane edges.
    float e = vP.x - abs(vUv.x);
    float fm = (1.0 - smoothstep(0.0, 0.9, e)) * smoothstep(0.15, 0.35, b) * p0;
    alb = mix(alb, vec3(0.7), fm * 0.5);
  } else if (mode == 7) {
    float k = 1.0;
    if (tl == 1.0) k = 0.7 + 0.3 * sin(time * 4.0);
    else if (tl == 2.0) k = step(0.5, fract(time * 1.2 + vW.x * 0.01));
    else if (tl == 3.0) k = 0.7 + 0.5 * smoothstep(0.6, 1.0, fract(vUv.x * 0.08 - time * 1.2));
    else if (tl == 4.0) k = 0.3 + 1.0 * smoothstep(0.5, 1.0, fract(vUv.x * 0.25 - time * 0.9));
    emi = alb * glow * k * uMisc.z * (1.0 + 0.8 * night);
    alb *= 0.5;
  } else if (mode == 8) {
    // Wall ride: x along, y up.
    float H = vP.x, y = vUv.y, x = vUv.x;
    alb = vec3(0.16, 0.16, 0.17) * tile(${T.concrete}.0, vUv, 0.25) * 1.55;
    alb *= 1.0 - 0.3 * cover(fract(x / 4.0) * 4.0, 2.0, 0.03, aa.x);
    float c = fract((x - abs(y - H * 0.45) * 0.8) / 9.0 - time * 0.5);
    float ch = step(c, 0.09) * step(abs(y - H * 0.45), H * 0.22);
    float ln = band(y, H - 0.35, 0.08, 0.03) + band(y, 0.5, 0.08, 0.03) + band(y, H * 0.45, 0.04, 0.03) * 0.5;
    emi = vCol.rgb * (ch * 0.7 + ln * 0.8) * uMisc.z;
    alb = mix(alb, vCol.rgb * 0.5, ch);
  } else if (mode == 9) {
    float c = step(0.5, fract((vUv.x + vUv.y) * 1.2));
    alb = mix(vec3(0.03), alb * 0.75, c) * (0.7 + 0.6 * grainAt(vUv, 0.4).r);
    retro = c * 0.4;
  } else if (mode == 10) {
    vec2 q = floor(vUv / 0.9);
    float c = mod(q.x + q.y, 2.0);
    c = mix(c, 0.5, smoothstep(0.3, 0.9, max(aa.x, aa.y)));
    alb = mix(vec3(0.03), alb * 0.75, c) * (0.6 + 0.8 * grainAt(vUv, 0.4).r);
    retro = c * 0.6;
  } else if (mode == 11) {
    vec3 g = grainAt(vW.xz, 0.4);
    alb *= (0.45 + 0.75 * g.r) * mix(0.6, 1.0, smoothstep(0.3, 0.6, g.g));
    retro = 0.6;
    emi = alb * glow * uMisc.z * (0.6 + 0.8 * night);
  } else if (mode == 12) {
    float L = uMisc.y;
    vec3 c = L > 5.5 ? vec3(0.1, 1.0, 0.25) : (p0 < L ? vec3(1.0, 0.06, 0.03) : vec3(0.0));
    alb = vec3(0.02); emi = c * 3.0;
  } else if (mode == 13) {
    float fr = 0.1 + 0.9 * pow(1.0 - abs(dot(N, V)), 3.0);
    emi = mix(uFogC, uSky * 1.5, 0.5) * (0.25 + fr * 0.6) + alb * glow * night;
    alb *= 0.6;
  } else if (mode == 14) {
    // Wake: broken white water.
    float u = vUv.y / max(vP.y, 1.0);
    float a = grainAt(vec2(vUv.x * 1.5, vUv.y * 0.5 - time * 1.2), 0.35).b;
    float b = grainAt(vec2(vUv.x, vUv.y - time * 2.0), 0.9).r;
    float side = abs(vUv.x) / max(vP.x, 1.0);
    float arms = band(abs(vUv.x), (1.0 - u) * vP.x * 0.8, 0.35, 0.3);
    float f = smoothstep(0.45, 0.8, (a - 0.5) * 1.6 + (b - 0.5) + u * u * 0.9 + arms * 0.5 + smoothstep(0.8, 1.0, side) * 0.3 * step(side, 1.05));
    f *= 1.0 - smoothstep(1.0, 1.5, side);
    alb = mix(alb * 1.3, vec3(0.75, 0.8, 0.82), f * 0.85);
    retro = f * 0.6;
    spec = 0.4;
  } else {
    // Painted run-off: x 0 at the inner edge, 1 outside.
    vec3 b = p0 > 0.5 ? uRunB1 : uRunB0;
    alb = mix(b, alb, smoothstep(0.13, 0.16, vUv.x));
    vec2 q = vec2(vUv.x * 3.0, vUv.y);
    float sk = textureGrad(uWear, q / vec2(28.0, 128.0), gdx / 28.0, gdy / 128.0).g;
    alb = mix(vec3(dot(alb, vec3(0.33))), alb, 0.75) * (0.5 + 0.7 * grainAt(q, 0.4).r) * (1.0 - 0.4 * sk * uMisc.w);
    retro = 0.25;
  }

  float nl = max(dot(N, uSun), 0.0);
  vec3 amb = mix(uGnd, uSky, N.y * 0.5 + 0.5);
  float lamp = vP.z * uMisc.x * night;
  // Lamps hang over the road: tops and faces toward it catch more.
  // After dark the key light stands for floodlighting; the baked lamp field shapes it along the road.
  float pool = mix(1.0, 0.55 + 0.75 * vP.z, night);
  vec3 lit = amb * mix(1.0, 0.8 + 0.3 * vP.z, night) + uSunC * nl * pool + uLamp * lamp * (0.45 + 0.35 * (1.0 - abs(N.y)) + 0.2 * max(N.y, 0.0));
  // Relighting hooks into this exact line. Our own light is added after it so it keeps its colour.
  vec3 c = alb * lit * dim + emi + alb * retro * night * (0.06 + 0.16 * vP.z);
  c += alb * own;
  if (spec > 0.0) {
    float fr = pow(1.0 - max(dot(N, V), 0.0), 4.0);
    c += (uSky * 0.8 + uLamp * lamp * 0.35) * fr * spec;
  }
  gl_FragColor = vec4(mix(c, uFogC, smoothstep(uFogRange.x, uFogRange.y, vP.w)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
#endif`;

/** Lanterns: one camera-facing quad each, shaped and lit in the fragment shader, with a soft halo. */
const lanternVert = /* glsl */ `
attribute vec4 aCol;
attribute vec4 aInfo;
attribute vec2 aExt;
varying vec2 vUv;
varying vec4 vCol;
varying vec4 vL;
void main() {
  vec3 c = (modelMatrix * vec4(position, 1.0)).xyz;
  vec3 to = cameraPosition - c;
  float d = length(to);
  to /= max(d, 1e-3);
  vec3 r = normalize(vec3(to.z, 0.0, -to.x) + vec3(1e-5, 0.0, 0.0));
  vec3 u = cross(to, r);
  float R = aExt.x * 0.01;
  // Keep far lanterns at least a pixel wide.
  float k = R * (1.0 + smoothstep(120.0, 400.0, d) * 0.8);
  vec3 w = c + (r * uv.x + u * uv.y) * k + to * R * 0.5;
  vUv = uv;
  vCol = vec4(aCol.rgb * aCol.rgb, aCol.a);
  vL = vec4(aExt.y * 0.01, aInfo.y, aInfo.z / 40.0, d);
  gl_Position = d > 520.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;

const lanternFrag = /* glsl */ `
uniform float uNight;
uniform vec3 uFogColor;
uniform vec2 uFogRange;
varying vec2 vUv;
varying vec4 vCol;
varying vec4 vL;
void main() {
  float T = vL.x, paper = vL.y, hang = vL.z, d = vL.w;
  vec2 p = vUv;
  float aa = max(fwidth(p.x), 0.004);
  float far = smoothstep(0.08, 0.3, aa);
  // Body: a squashed globe for silk, a rounder capsule for paper.
  float cap = paper > 0.5 ? 0.94 : 0.8;
  vec2 q = vec2(p.x, p.y / T);
  float e = paper > 0.5 ? pow(pow(abs(q.x), 2.3) + pow(abs(q.y), 2.3), 1.0 / 2.3) : length(q);
  float body = (1.0 - smoothstep(1.0 - aa, 1.0 + aa, e)) * (1.0 - smoothstep(cap * T - aa, cap * T + aa, abs(p.y)));
  float v = clamp(q.y, -1.0, 1.0), wid = sqrt(max(1.0 - v * v, 0.02));
  float x = clamp(q.x / wid, -1.0, 1.0);
  float face = sqrt(max(1.0 - e * e, 0.0));
  vec3 col = vCol.rgb;
  float on = mix(0.55, 1.0, uNight) * vCol.a;
  // Light inside the shade.
  vec2 hq = vec2(p.x, (p.y + 0.08 * T) / T);
  float core = exp(-dot(hq, hq) * 3.0);
  float ribs = mix(0.84 + 0.2 * (0.5 + 0.5 * sin((v + 0.12 * x * x) * 34.0)), 0.94, far);
  float gore = paper > 0.5 ? 1.0 : mix(0.82 + 0.18 * smoothstep(0.0, 0.35, abs(fract(asin(x) * 2.6) - 0.5) * 2.0), 0.95, far);
  vec3 hot = mix(col, vec3(1.0, 0.7, 0.36), paper > 0.5 ? 0.3 : 0.5);
  vec3 shade = mix(col * col, col, face) * (0.4 + 0.8 * face) + hot * core * (paper > 0.5 ? 0.8 : 1.5);
  shade *= ribs * gore * on;
  // Fittings.
  float ay = abs(p.y) - cap * T, cw = paper > 0.5 ? 0.3 : 0.46 - ay * 0.5;
  float fit = (1.0 - smoothstep(cw - aa, cw + aa, abs(p.x))) * step(-0.05, ay) * (1.0 - smoothstep(0.16, 0.16 + aa, ay));
  vec3 fitC = paper > 0.5 ? vec3(0.05, 0.04, 0.035) : vec3(0.6, 0.32, 0.06) * (0.5 + 0.7 * (1.0 - abs(p.x) / 0.5));
  float ty = -p.y - cap * T - 0.12, tw = 0.05 + 0.1 * clamp(ty / 1.1, 0.0, 1.0);
  float tassel = paper > 0.5 ? 0.0 : (1.0 - smoothstep(tw - aa, tw + aa, abs(p.x))) * step(0.0, ty) * (1.0 - smoothstep(1.0, 1.15, ty)) * (1.0 - far * 0.7);
  vec3 tasC = mix(col, vec3(0.8, 0.45, 0.1), step(ty, 0.18)) * 0.7;
  float cw2 = max(0.025, aa * 0.6);
  float cord = (1.0 - smoothstep(cw2 - aa * 0.5, cw2 + aa * 0.5, abs(p.x))) * step(cap * T, p.y) * step(p.y, T + hang) * min(1.0, 0.05 / cw2);
  float a = max(max(body, fit), max(tassel, cord));
  vec3 rgb = vec3(0.02) * cord;
  rgb = mix(rgb, tasC, tassel);
  rgb = mix(rgb, fitC, fit);
  rgb = mix(rgb, shade, body);
  // Halo.
  float hr = clamp((length(p) - 0.7) / 1.4, 0.0, 1.0);
  float halo = pow(1.0 - hr, 3.0) * 0.4 * uNight * vCol.a * (1.0 - a);
  float fog = smoothstep(uFogRange.x, uFogRange.y, d), fade = 1.0 - smoothstep(380.0, 520.0, d);
  rgb = mix(rgb, uFogColor * a, fog);
  gl_FragColor = vec4(rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4((gl_FragColor.rgb + sqrt(col) * halo * (1.0 - fog)) * fade, a * fade);
}`;

type Shared = PhoneLook['uniforms'];

export class TrackMaterial {
  readonly material: THREE.ShaderMaterial;
  readonly leaves: THREE.ShaderMaterial;
  readonly lanterns: THREE.ShaderMaterial;
  private own: Shared = {
    uNight: { value: 0 }, uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.2).normalize() },
    uSunColor: { value: new THREE.Color() }, uSkyColor: { value: new THREE.Color() }, uGroundColor: { value: new THREE.Color() },
    uFogColor: { value: new THREE.Color() }, uFogRange: { value: new THREE.Vector2(150, 2400) }, uTime: { value: 0 },
  };
  private misc = { value: new THREE.Vector4(1, 0, 1, 0) };
  private tmp = new THREE.Color();
  private blank: THREE.DataTexture;
  private bound: Shared | null = null;
  private dusk = new THREE.Vector3();
  private duskK: number;

  constructor(look: Look, maps: Maps) {
    this.blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); this.blank.needsUpdate = true;
    const atlas = maps.atlas && maps.wear && maps.grain ? maps.atlas : null;
    this.misc.value.set(look.lampGain, 0, 1, atlas ? 1 : 0);
    this.duskK = look.dusk ?? 0;
    this.dusk.set(0, 0, 3.0);
    const col = (c: number) => ({ value: new THREE.Color(c) });
    this.material = new THREE.ShaderMaterial({
      name: 'phone-track', vertexShader: vert, fragmentShader: frag,
      uniforms: {
        ...this.own, uAtlas: { value: atlas ?? this.blank }, uWear: { value: maps.wear ?? this.blank }, uGrain: { value: maps.grain ?? this.blank },
        uLeaves: { value: maps.leaves ?? this.blank }, uWearK: { value: new THREE.Vector3(...look.wear) }, uDusk: { value: this.dusk }, uMisc: this.misc,
        uLamp: col(look.lamp), uEdge: col(look.edge), uKerbB: col(look.kerbB), uRunB0: col(look.runoffB[0]), uRunB1: col(look.runoffB[1] ?? look.runoffB[0]),
      },
    });
    // Each material has its own table, so relighting can give foliage a role of its own.
    this.leaves = new THREE.ShaderMaterial({ name: 'phone-track-leaves', vertexShader: vert, fragmentShader: frag, uniforms: { ...this.material.uniforms }, defines: { CUTOUT: 1 }, side: THREE.DoubleSide });
    this.lanterns = new THREE.ShaderMaterial({
      name: 'phone-track-lanterns', vertexShader: lanternVert, fragmentShader: lanternFrag, uniforms: { ...this.material.uniforms },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
  }

  /** 0..5 red lamps lit, 6 green. */
  set startLights(v: number) { this.misc.value.y = v; }

  update(ctx: WorldContext, time: number) {
    const L = ctx.services.get('phoneLook')?.uniforms;
    if (L?.uSunColor && L.uFogRange && L.uTime) {
      if (this.bound !== L) {
        this.bound = L;
        for (const m of [this.material, this.leaves, this.lanterns]) for (const k of Object.keys(this.own) as (keyof Shared)[]) if (L[k]) m.uniforms[k] = L[k];
        this.material.uniformsNeedUpdate = true; this.leaves.uniformsNeedUpdate = true; this.lanterns.uniformsNeedUpdate = true;
      }
    } else {
      const u = this.own, env = ctx.env, d = env.sunDir, n = env.night, t = this.tmp;
      u.uNight.value = n; u.uTime.value = time;
      if (n > 0.5) u.uSunDir.value.set(-0.35, 0.85, 0.4).normalize(); else u.uSunDir.value.set(d.x, Math.max(0.3, d.y), d.z - 0.3).normalize();
      u.uSunColor.value.setRGB(1.32, 1.25, 1.15).lerp(t.setRGB(0.85, 0.78, 0.72), n);
      u.uSkyColor.value.setRGB(0.4, 0.46, 0.56).lerp(t.setRGB(0.25, 0.29, 0.38), n);
      u.uGroundColor.value.setRGB(0.28, 0.26, 0.23).lerp(t.setRGB(0.18, 0.16, 0.14), n);
      const bg = ctx.scene.background as THREE.Color | null;
      if (bg?.isColor) u.uFogColor.value.copy(bg); else u.uFogColor.value.copy(u.uSkyColor.value);
      u.uFogRange.value.set(150, 2400 - env.fog * 1500);
    }
    // Only make up for darkness the scene light leaves out, so nothing is darkened twice.
    const u = this.material.uniforms, key = u.uSunColor.value as THREE.Color, sky = u.uSkyColor.value as THREE.Color;
    const level = (key.r + key.g + key.b + sky.r + sky.g + sky.b) / 3;
    const k = u.plView || !this.duskK ? 0 : Math.min(1, Math.max(0, (level - 0.5) / 0.5));
    this.dusk.set(this.duskK * k, 1.2 * k, 3.0);
    this.misc.value.z = 0.9 + 0.4 * (this.material.uniforms.uNight.value as number);
  }

  dispose() { this.material.dispose(); this.leaves.dispose(); this.lanterns.dispose(); this.blank.dispose(); }
}
