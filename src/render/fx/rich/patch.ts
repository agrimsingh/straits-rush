/** Rich-tier variants of the shared particle and ribbon shaders. The originals stay untouched. */
import { PARTICLE_FRAG, PARTICLE_VERT, RIBBON_FRAG, RIBBON_VERT } from '../lib/shaders';
import { MEDIA_GLSL } from './glsl';
import { RICH_LIGHT_GLSL } from './lights';
import { SCENE_GLSL } from './scene';

function sub(src: string, ...pairs: [string, string][]) {
  for (const [a, b] of pairs) {
    if (!src.includes(a)) throw new Error(`rich shader patch: missing ${a}`);
    src = src.replace(a, () => b);
  }
  return src;
}
/** Replace everything from `a` up to, not including, `b`. */
function swap(src: string, a: string, b: string, body: string) {
  const i = src.indexOf(a), j = src.indexOf(b, i);
  if (i < 0 || j < 0) throw new Error(`rich shader patch: missing ${a}`);
  return src.slice(0, i) + body + src.slice(j);
}
const VARY = 'varying vec2 vRich;\n';
const HEAD = `precision highp sampler3D;\nuniform sampler3D uVol;\n${SCENE_GLSL}${RICH_LIGHT_GLSL}${MEDIA_GLSL}${VARY}`;
const LOCAL = (g: string) => `fxSoftCap(fxRichScatter(vWorld, -V, ${g}) * 1.4, 0.8)`;

export const richParticleVert = () => sub(PARTICLE_VERT,
  ['//FX_LOCAL', `//FX_LOCAL\n${SCENE_GLSL}${VARY}`],
  ['if (vapour) hw = min(hw, max(dist * 0.4, 0.6));', 'if (vapour) hw = min(hw, max(dist * 0.7, 0.6));'],
  ['  gl_Position = projectionMatrix * viewMatrix * vec4(Pv, 1.0);',
    `  vec4 vv = viewMatrix * vec4(P, 1.0);
  vRich = vec2(-vv.z, uFxLit > 0.5 ? fxSunVis(c + vec3(0.0, 0.2, 0.0)) : 1.0);
  if (shape == 29.0) { vT = c; vMisc.x = hw; vWorld = c + (P - c) * 1.25; Pv = cameraPosition + (vWorld - cameraPosition) * max(0.2, 1.0 - hw / dist); }
  gl_Position = projectionMatrix * viewMatrix * vec4(Pv, 1.0);`],
);

const DOME = /* glsl */ `
// Hollow shell of ice grains around vT, cut off at the ground.
vec4 dome(out float cv) {
  vec3 D = normalize(vWorld - cameraPosition), w = cameraPosition - vT;
  float R = vMisc.x, b = dot(w, D), disc = b * b - dot(w, w) + R * R;
  cv = 0.0;
  if (disc <= 0.0) return vec4(0.0);
  disc = sqrt(disc);
  float t = vMisc.z;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    vec3 q = w + D * (-b + (i == 0 ? -disc : disc));
    if (q.y < -0.3) continue;
    vec3 n = q / R;
    float rim = 1.0 - abs(dot(n, D));
    vec4 nz = textureLod(uVol, n * 0.8 + vMisc.y * 3.0 + t * 0.2, 0.0);
    vec3 g = n * 34.0;
    vec3 cell = floor(g), f = fract(g) - 0.5;
    float h = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float grain = (1.0 - smoothstep(0.15, 0.5, length(f))) * step(0.3 + t * 0.5, h);
    float tw = 0.5 + 0.5 * sin(h * 90.0 + uFxParams.w * 30.0);
    vec3 tint = h > 0.93 ? vec3(0.6, 0.9, 0.7) : h > 0.86 ? vec3(0.95, 0.65, 0.7) : h > 0.82 ? vec3(0.85, 0.65, 0.5) : vec3(0.88, 0.94, 1.0);
    float shell = smoothstep(0.45 + t * 0.6, 0.95 + t * 0.4, nz.r + nz.a * 0.4) * smoothstep(-0.2, 0.8, q.y);
    float k = (i == 0 ? 1.0 : 0.5) * shell;
    acc += (vCol.rgb * (0.08 + rim * rim * 0.2) * nz.g * 1.4 + tint * grain * (1.5 + 2.5 * tw)) * k;
    cv += k * (0.1 + rim * rim * 0.15 + grain * 0.6);
  }
  return vec4(acc, 0.0);
}
`;

const RIME = /* glsl */ `
    } else if (sh == 30) {
      // Feathery frost crystals growing out from a ring.
      float r = length(p), an = atan(p.y, p.x);
      vec2 dir = p / max(r, 1e-3);
      vec4 n = texture2D(uNoise, dir * 0.35 + o);
      vec4 f = texture2D(uNoise, vec2(an * 3.0, r * 1.5) + o);
      float x = r - 0.75 + (n.r - 0.5) * 0.05;
      float reach = 0.05 + 0.2 * f.r * f.g * 2.0;
      float fern = (1.0 - smoothstep(0.0, reach, abs(x))) * (0.45 + 0.9 * f.b);
      float core = exp(-x * x * 500.0) * smoothstep(0.3, 0.8, f.g) * 0.8;
      float inner = 0.0;
      if (vLook.w > 0.0) { float y = (r - vLook.w * 0.75 + (n.g - 0.5) * 0.03) / 0.04; inner = exp(-y * y * 0.6) * smoothstep(0.3, 0.8, f.g + n.r * 0.3); }
      float grit = texture2D(uNoise, vWorld.xz * 2.5).a;
      a = clamp((fern * 1.1 + core * 0.8 + inner * 0.8) * (0.6 + 0.8 * grit) - vLook.y * smoothstep(0.4, 1.0, t), 0.0, 1.0) * op * (1.0 - smoothstep(0.9, 1.0, r));
      nq = (f.rg - 0.5); thick = 0.3; lift = 0.2; gain = 1.0 + core * 0.5;
`;

// Whitewater: dense foam low in each clump, thinning upward into strands and single drops.
const SPRAY = /* glsl */ `    if (sh == 20) {
      vec4 w = texture2D(uVapour, vec2(p.x * 0.32, p.y * 0.26 - t * 0.1) + o);
      vec2 q = p + (w.ba - 0.5) * 0.6;
      float up = p.y * 0.5 + 0.5;
      float wid = mix(0.65, 0.95, up);
      float body = clamp(1.0 - (q.x * q.x) / (wid * wid) - q.y * q.y * 1.15, 0.0, 1.0);
      vec2 fl = vec2(q.x * 0.9, q.y * 0.5 - t * 0.12) + o;
      vec4 nz = texture2D(uNoise, fl);
      vec4 gr = texture2D(uNoise, vec2(q.x * 1.7, q.y * 1.2 - t * 0.2) + o * 1.7);
      float d = body * 1.15 + (nz.r - 0.5) * 0.9 + (w.r - 0.5) * 0.5 + (gr.a - 0.5) * 0.4 - 0.3 - t * 0.8 - up * 0.4;
      float foam = smoothstep(-0.1, 0.6, d) * smoothstep(0.0, 0.25, body);
      float fringe = smoothstep(-0.5, 0.05, d) * smoothstep(0.0, 0.15, body + 0.05);
      float sp = specks(vec2(p.x * 9.0, p.y * 7.0) + o * 10.0, fringe * 0.75, 0.15, 1.5, 0.0, px * 9.0, id);
      a = max(foam * (0.55 + 0.35 * nz.g + 0.2 * (gr.a - 0.5)), sp * 0.9) * min(op, 1.0);
      // Shade each lump from the slope of the noise toward the sun.
      vec2 ls = vec2(dot(uFxSunDir, vT), dot(uFxSunDir, vB));
      float ahead = texture2D(uNoise, fl + ls * 0.06).r;
      occl = clamp(0.9 + (nz.r - ahead) * 1.4 + dot(p, ls) * 0.2, 0.6, 1.15);
      nq = vec2(q.x * 0.5 + (nz.r - 0.5), q.y * 0.4 + 0.3); thick = 0.5 * foam; lift = 0.26 + 0.12 * nz.g;
      gain = 1.1 + 0.2 * gr.a + 0.2 * (nz.g - 0.5) + 0.25 * sp * (1.0 - foam);
    } else if (sh == 21) {
      // Drops travel in loose clumps; the gaps between clumps stay clear.
      vec4 cl = texture2D(uNoise, vec2(p.x * 0.6, p.y * 0.4) + o);
      float env = clamp(1.0 - dot(p, p) * 1.15, 0.0, 1.0);
      float keep = env * smoothstep(0.4, 0.75, cl.r + 0.1) * 1.1 * (1.0 - t * 0.6);
      float sc = 1.0 - t * 0.35;
      vec2 g = p * sc;
      float s1 = specks(g * 8.0 + o * 9.0, keep * 0.7, 0.14, 1.8, 0.0, px * 8.0 * sc, id);
      float gl = 0.3 + 1.2 * step(0.88, fract(id * 17.0));
      float s2 = specks(g * 14.0 + o * 5.0, keep, 0.17, 1.5, 0.0, px * 14.0 * sc, id);
      a = (max(s1, s2 * 0.8) + keep * keep * 0.25 * cl.g) * op;
      thick = 0.1; lift = 0.3; gain = 1.15 + s1 * gl * 0.5 + 0.1 * sin(uFxParams.w * 25.0 + id * 80.0);
`;

// A burning fuel jet: a lumpy, fairly bounded body whose temperature falls toward the rim.
const FLAME = /* glsl */ `    float ends = smoothstep(-0.03, 0.03, s) * (1.0 - smoothstep(0.6, 1.0, sc + (nz.r - 0.5) * 0.3));
    float ph = fract(sc * knots) - 0.5;
    float knot = exp(-ph * ph * 22.0) * (1.0 - smoothstep(0.1, 0.6, sc)) * smoothstep(0.0, 0.5 / knots, sc) * 0.5;
    float rad = mix(0.16, 0.38, smoothstep(0.0, 0.35, sc)) * mix(1.0, 0.45, smoothstep(0.45, 1.0, sc)) * mix(1.0, 0.8 + nz.g * 0.4, turb);
    float fd = 1.0 - sqrt(rr) / (rad * 1.4) + (fine - 0.5) * 0.8 * turb + (v3.g - 0.5) * 0.4 * turb - sc * 0.2;
    float body = smoothstep(0.0, 0.5, fd) * ends;
    coreE += plumeCore(dot(r, r), s, knot) * (0.75 + 0.5 * fine);
    sheathE += body * (0.8 + 0.8 * clamp(fd, 0.0, 1.0));
    // Share of the gathered emission that is cool: the rim and the tail.
    tailE += body * (0.8 + 0.8 * clamp(fd, 0.0, 1.0)) * clamp(sc * 0.6 + (1.0 - clamp(fd * 1.4, 0.0, 1.0)) * 0.8, 0.0, 1.0);
`;

export const richParticleFrag = () => sub(swap(swap(PARTICLE_FRAG, '    if (sh == 20) {', '    } else if (sh == 22) {', SPRAY), '    float ends = smoothstep(-0.03, 0.04, s)', '  }\n  // Normalise by radius', FLAME),
  ['uniform sampler2D uAtlas;', `${HEAD}uniform sampler2D uAtlas;`],
  ['  vec3 col = fxSmokeLight(alb, N, V, occl, dens);', '  vec3 col = fxSmokeLight(alb, N, V, occl * vRich.y, dens * vRich.y + (1.0 - vRich.y));'],
  ['  return col + alb * vLocal * 2.2;', `  return col + alb * (vLocal * 1.8 + ${LOCAL('0.5')});`],
  ['float plumeCoreR(float sc, float knot) { return mix(0.1, 0.055, sc) * (0.7 + 0.55 * knot); }', 'float plumeCoreR(float sc, float knot) { return mix(0.09, 0.05, sc) * (0.7 + 0.6 * knot); }'],
  ['  if (t1 <= t0) return vec3(0.0);', '  t1 = min(t1, fxSceneDepth(fxScreenUv()) / max(vRich.x / length(vWorld - cameraPosition), 0.05));\n  if (t1 <= t0) return vec3(0.0);'],
  ['  const int N = 16;', '  const int N = 24;'],
  ['    float turb = smoothstep(0.05, 0.5, sc);', '    float turb = smoothstep(0.03, 0.45, sc);'],
  ['  float sh = 1.0 - exp(-sheathE * 1.1);', '  float sh = 1.0 - exp(-sheathE * 1.6);'],
  ['  vec3 bodyc = mix(mix(hot, cool, mix(0.95, 0.45, sh * sh)), cool, clamp(tailE / max(sheathE, 1e-3) * 1.6, 0.0, 1.0)) * norm;',
    '  float heatT = clamp(1.0 - tailE / max(sheathE, 1e-3), 0.0, 1.0) * smoothstep(0.3, 0.95, sh);\n  vec3 bodyc = mix(cool, hot, smoothstep(0.15, 0.7, heatT)) * norm * mix(0.8, 1.7, heatT * heatT);'],
  ['  return bodyc * sh * (0.5 + 0.25 * sh) + hotc * ce;', '  return bodyc * sh * 0.75 + hotc * ce * 0.7;'],
  ['  cover = sh * 0.85;', '  cover = smoothstep(0.1, 0.8, sh) * 0.95;'],
  ['    float fine = textureLod(uVapour, vec2(sc * 1.1 - tm * 4.7 + seed * 5.0, r.y * 0.7 - r.x * 0.45 + seed), 0.0).g;',
    '    vec4 v3 = textureLod(uVol, vec3(r * 0.45, sc * 0.6 - tm * 4.0) + seed * 3.0, 0.0);\n    float fine = v3.r * 0.8 + v3.a * 0.3;'],
  ['    vec2 rw = r + (nz.ba - 0.5) * turb * 1.2;', '    vec2 rw = r + ((nz.ba - 0.5) * 0.6 + (v3.gb - 0.5) * 0.8) * turb;'],
  ['float noise1(float x)', `${DOME}float noise1(float x)`],
  ['  if (sh == 15 && uFxLit < 0.5) {', `  if (sh == 29) {
    float cv; vec3 e = dome(cv).rgb * vCol.a;
    if (!(cv > 0.003)) discard;
    fxOut(e * uFxGain, min(cv, 1.0) * vLook.x * vCol.a, vWorld);
  } else if (sh == 15 && uFxLit < 0.5) {`],
  ['    if (vFloor > -9e3) win *= smoothstep(0.0, sh == 22 ? (vLook.w > 1.5 ? 0.4 : 0.6) : sh == 25 ? 0.35 : 0.06, vWorld.y - vFloor);',
    '    if (vFloor > -9e3) win *= smoothstep(0.0, sh == 22 ? (vLook.w > 1.5 ? 0.4 : 0.6) : sh == 25 ? 0.35 : 0.06, vWorld.y - vFloor);\n    if (sh != 30) win *= smoothstep(0.0, sh <= 21 ? 0.12 : 0.25, fxSceneDepth(fxScreenUv()) - vRich.x);'],
  ['    } else {\n      vec2 hs', `${RIME}    } else {\n      vec2 hs`],
  ['    vec3 col = fxAirLight(vCol.rgb, N, V, occl, thick, lift) * gain + vGlow * uFxGain;',
    `    vec3 col = fxAirLight(vCol.rgb, N, V, occl, thick, lift) * gain + vGlow * uFxGain;
    if (sh <= 21) {
      // Water picks up the colour of what lies behind it and glints in the sun.
      if (uSceneOn.w > 0.5) col = mix(col, textureLod(uSceneColor, fxScreenUv() + nq * 0.01, 0.0).rgb * 1.3 + col * 0.5, 0.25 * (1.0 - a));
      col += uFxSun * vRich.y * min(hg(dot(-V, uFxSunDir), 0.75), 6.0) * 0.12;
    }`],
  ['    //FX_SPARK',
    `    if (sh == 16 && param < 0.5) {
      // Incandescent: a narrow, very bright filament whose radiance falls steeply as it cools.
      float s = p.y * 0.5 + 0.5, x = abs(p.x);
      float along = mix(0.4, 1.0, s) * smoothstep(0.0, 0.25, s) * (1.0 - smoothstep(0.85, 1.0, s));
      float fil = exp(-x * x * mix(7.0, 10.0, uFxParams.y)) * along;
      float halo = exp(-x * x * 3.0) * along * 0.12 * (1.0 - x);
      float cool = (1.0 - t) * (1.0 - t) * 0.8 + 0.35;
      float fl = 0.8 + 0.4 * fract(sin(floor(uFxParams.w * 40.0) + seed * 91.0) * 4375.85);
      vec3 c = fxNatural(vCol.rgb);
      float m = max(max(c.r, max(c.g, c.b)), 1e-4);
      float norm = clamp(pow(0.42 / max(dot(c / m, vec3(0.2126, 0.7152, 0.0722)), 0.05), 0.7), 0.6, 1.6);
      // Hold the streak's exposure down so it keeps its hue, as a camera exposes for the sparks.
      float warm = fxWarm(c / m), ex = m * cool * fl;
      float held = ex / (1.0 + ex / mix(7.0, mix(2.8, 4.5, warm), uFxParams.y));
      c *= held / m * norm * 0.85;
      vec3 hot = fxHot(c, mix(0.3, 0.2, warm) * (1.0 - t));
      e = vec4((c * (halo + fil * 0.85) + hot * fil * fil * 0.25) * vCol.a * uFxGain, clamp(fil * 1.6, 0.0, 1.0) * min(vLook.x * 1.2, 1.0) * uFxParams.z);
    }`],
  ['    col += vCol.rgb * vLocal * 1.2;\n', `    col += vCol.rgb * (vLocal * 1.2 + ${LOCAL('0.4')});\n`],
  ['    if (sh == 17 || sh == 18) col += vCol.rgb * vLocal * 2.0;', `    col = col * mix(0.55, 1.0, vRich.y) + vCol.rgb * (vLocal * (sh == 17 || sh == 18 ? 2.0 : 1.0) + ${LOCAL('0.0')});`],
);

export const richRibbonVert = () => sub(RIBBON_VERT,
  ['//FX_LOCAL', `//FX_LOCAL\n${SCENE_GLSL}${VARY}`],
  ['  gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);',
    '  vec4 vv = viewMatrix * vec4(P, 1.0);\n  vRich = vec2(-vv.z, uFxLit > 0.5 ? fxSunVis(P + vec3(0.0, 0.15, 0.0)) : 1.0);\n  gl_Position = projectionMatrix * vv;'],
);

const CHURN = /* glsl */ `  } else if (st == 8) {
    // Churned whitewater close behind the hull, opening into lace as it ages.
    vec2 w = vWorld.xz;
    vec4 n = texture2D(uNoise, w * 0.25);
    vec2 q = mat2(0.8, -0.6, 0.6, 0.8) * w + (n.rg - 0.5) * 0.8;
    vec4 l1 = texture2D(uNoise, q * 0.8), l2 = texture2D(uNoise, q.yx * 2.1 + 0.3);
    float band = 1.0 - x * x;
    float cover = band * (0.4 + 1.0 * n.r) * (1.0 - t * 0.9);
    float v = l1.b * 0.4 + l1.g * 0.4 + l2.a * 0.45 + cover * 0.5;
    a = smoothstep(0.7, 1.15, v) * smoothstep(0.0, 0.6, band) * smoothstep(0.0, 0.1, t + 0.03) * mix(1.0, 0.6, uFxParams.y);
    heat = l2.a;
`;

export const richRibbonFrag = () => sub(swap(RIBBON_FRAG, '  } else if (st == 8) {', '  } else if (st == 9) {', CHURN),
  ['uniform sampler2D uNoise;', `${HEAD}uniform sampler2D uNoise;`],
  ['    float cut = t * 1.3 - 0.1;\n    a = band * smoothstep(cut - 0.1, cut + 0.15, n) * (0.65 + 0.5 * n2) * (1.0 - t * t);',
    '    float cut = t * 0.9 - 0.4;\n    a = min(band * 1.4, 1.0) * smoothstep(cut - 0.3, cut + 0.4, n * 0.6 + n2 * 0.4) * (0.8 + 0.4 * n2) * (1.0 - t * t) * smoothstep(1.5, 4.5, vRich.x);'],
  ['  a *= clamp(vCol.a, 0.0, 4.0);', '  a *= clamp(vCol.a, 0.0, 4.0);\n  if ((st >= 12 && st < 16) || st == 10 || st == 7) a *= smoothstep(0.0, 0.3, fxSceneDepth(fxScreenUv()) - vRich.x);'],
  ['      col = fxSmokeLight(vCol.rgb, vec3(0.0, 0.8, 0.0), V, 1.0, 0.3) * (1.0 + heat * 0.5);', '      col = fxSmokeLight(vCol.rgb, vec3(0.0, 0.8, 0.0), V, vRich.y, 0.3) * (1.0 + heat * 0.5);'],
  ['    else if (st == 8) col = vCol.rgb * (uFxSky * 0.85 + uFxSun * max(uFxSunDir.y, 0.0) * 0.8) * mix(1.0, 0.6, uFxParams.y);',
    '    else if (st == 8) col = vCol.rgb * ((uFxSky * 0.9 + uFxSun * vRich.y * max(uFxSunDir.y, 0.0) * 0.85) * (0.85 + 0.3 * heat) + fxNightFloor(0.08)) * mix(1.0, 0.6, uFxParams.y);'],
  ['      col += vCol.rgb * vLocal * 2.2;', `      col += vCol.rgb * (vLocal * 1.8 + ${LOCAL('0.5')});`],
  ['    else if (st == 7) col = fxSmokeLight(vCol.rgb, vec3(0.0, 0.8, 0.0), V, 0.8, 0.4);', `    else if (st == 7) col = fxSmokeLight(vCol.rgb, vec3(0.0, 0.8, 0.0), V, 0.8 * vRich.y, 0.4) + vCol.rgb * ${LOCAL('0.4')};`],
);
