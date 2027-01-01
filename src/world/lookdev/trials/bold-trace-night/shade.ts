// Shaders lit by the path-traced lightmap and probes.
import * as THREE from 'three';
import { bindSharedUniforms, extendMaterial, fogGlsl } from '../../../../render/lighting/shared';
import { T } from '../fixtures/light';
import { LIFT } from '../fixtures/plan';
import { ROAD_PARS, roadUniform } from '../nightfix-road/surface';
import { K } from './dress';

export const LAMPS = 16, KARTS = 6, HOPS = 3;

const COMMON = /* glsl */ `
uniform sampler2D tLight; uniform highp sampler3D tProbe; uniform vec4 tSpan; uniform vec4 tK; uniform vec4 tK2; uniform vec4 tK3; uniform vec3 tMap;
// tSpan: s0, 1/length, overlap past the end, route rows. tMap: half width of the route maps, reach of the probes.
// tK: x output scale, y road gain, z sheen, w grain. tK2: x solid gain, y glow, z board gain, w shadow.
// tK3: x fade in, y fade out (metres), z extra light down the view, w far lamp glow.
vec3 lightAt(float c0, float n, float u, float s) {
  return textureLod(tLight, vec2((c0 + clamp(u * n, 0.5, n - 0.5)) / 256.0, (s - tSpan.x) * tSpan.y), 0.0).rgb;
}
float probeH(float h) {
  // Heights 0.4, 1.6, 3.5, 6.5, 11, 18.
  return h < 1.6 ? (h - 0.4) / 1.2 : h < 3.5 ? 1.0 + (h - 1.6) / 1.9 : h < 6.5 ? 2.0 + (h - 3.5) / 3.0 : h < 11.0 ? 3.0 + (h - 6.5) / 4.5 : 4.0 + (h - 11.0) / 7.0;
}
vec3 probeFace(float f, vec3 q) { return textureLod(tProbe, vec3(q.xy, (f * 6.0 + q.z + 0.5) / 36.0), 0.0).rgb; }
// r = (s, d, h); n in route axes (left, up, forward).
vec3 probe(vec3 r, vec3 n) {
  vec3 q = vec3(r.y / (2.0 * tMap.y) + 0.5, (r.x - tSpan.x) * tSpan.y, clamp(probeH(r.z), 0.0, 5.0)); vec3 w = n * n;
  return w.x * probeFace(n.x > 0.0 ? 0.0 : 1.0, q) + w.y * probeFace(n.y > 0.0 ? 2.0 : 3.0, q) + w.z * probeFace(n.z > 0.0 ? 4.0 : 5.0, q);
}
// Slow swells of light between groups of floodlight heads, shared by the road and the walls.
float swellAt(float s, float d) { return 0.5 + 0.5 * sin(s / 3.8 + d * 0.1) * (0.7 + 0.3 * sin(s / 11.0)); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;

const FADE = /* glsl */ `
// Share of this surface where it eases onto the road beneath at each end. tSpan.z carries the last fade past the end.
float fadeAt(float s) {
  float a = (s - tSpan.x) / max(tK3.x, 1e-3), b = (tSpan.x + 1.0 / tSpan.y + tSpan.z - s) / max(tK3.y, 1e-3);
  float out_ = tK3.y > 0.0 ? smoothstep(0.0, 1.0, b) : 1.0;
  // Over a darker deck, fall off early so the eye sees an even ramp.
  if (tSpan.z > 0.0) out_ *= out_;
  return (tK3.x > 0.0 ? smoothstep(0.0, 1.0, a) : 1.0) * out_;
}
`;

const ROAD_V = /* glsl */ `
uniform highp sampler2D tRoute; uniform sampler2D tWear; uniform vec4 tSpan; uniform vec4 tNear; uniform vec4 tK3; uniform vec3 tMap; uniform vec3 tHop[${HOPS}];
varying vec3 vW; varying vec4 vR; varying vec3 vL; varying vec3 vF;
${FADE}
// position: x across -1..1, y along (metres from the near origin when z = 1, else absolute s). tNear.zw bounds the opaque road.
void main() {
  bool near = position.z > 0.5;
  float s = near ? tNear.x + position.y : position.y;
#ifndef FADE
  s = clamp(s, tNear.z, tNear.w);
#endif
  float f = s - tSpan.x; int i = int(clamp(floor(f), 0.0, tSpan.w - 2.0)); float u = f - float(i);
  vec4 A = mix(texelFetch(tRoute, ivec2(0, i), 0), texelFetch(tRoute, ivec2(0, i + 1), 0), u);
  vec4 B = mix(texelFetch(tRoute, ivec2(1, i), 0), texelFetch(tRoute, ivec2(1, i + 1), 0), u);
  float d = position.x * (A.w + 0.1);
  vec3 P = A.xyz + B.xyz * d;
  // Hops' ramps, evaluated exactly so their lips stay sharp.
  float hop = 0.0;
  for (int k = 0; k < ${HOPS}; k++) if (s > tHop[k].x && s <= tHop[k].y) { float q = (s - tHop[k].x) / (tHop[k].y - tHop[k].x); hop = tHop[k].z * q * sqrt(q); }
  vec2 m = vec2(d / (2.0 * tMap.x) + 0.5, f * tSpan.y);
  // Stays within about a centimetre, so decals laid on the road keep covering it.
  float lift = clamp((textureLod(tWear, m, 0.0).g - 0.5) * 0.02, -0.012, 0.012) * fadeAt(s);
#ifndef FADE
  if (!near && s > tNear.x + 1.0 && s < tNear.x + tNear.y - 1.0) lift -= 0.3;
#endif
#ifdef FADE
  // Clear of the neighbouring deck past the end.
  if (tSpan.z > 0.0 && f > 0.5 / tSpan.y) lift = 0.02;
#endif
  P.y += ${LIFT.toFixed(3)} + hop + lift;
  vW = P; vR = vec4(d, s, A.w, hop > 0.0 ? 1.0 : 0.0);
  vL = normalize(B.xyz); vF = normalize(vec3(B.z, 0.0, -B.x));
  gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
}`;

const ROAD_F = ROAD_PARS + /* glsl */ `
uniform sampler2D tPaint, tWear, tGrain, tKart; uniform vec4 tK4;
// tK4: x scanned wear, y procedural wear, z paint wear.
uniform vec4 tLamp[${LAMPS}]; uniform vec4 tKarts[${KARTS}]; uniform vec4 tKartF[${KARTS}];
varying vec3 vW; varying vec4 vR; varying vec3 vL; varying vec3 vF;
${FADE}
void main() {
  float d = vR.x, s = vR.y, hw = vR.z, end = tSpan.x + 1.0 / tSpan.y;
  // Past the end the baked maps fold back on themselves.
  float sb = s > end ? 2.0 * end - s : s;
  vec2 uv = vR.xy, dx = dFdx(uv), dy = dFdy(uv), sc = vec2(0.5 / tMap.x, tSpan.y), m = vec2(d * sc.x + 0.5, (sb - tSpan.x) * tSpan.y);
  float dist = length(cameraPosition - vW); vec3 V = (cameraPosition - vW) / dist;
  vec3 paint = textureGrad(tPaint, m, dx * sc, dy * sc).rgb, wear = textureGrad(tWear, m, dx * sc, dy * sc).rgb;
  // Fine scanned aggregate at two scales, the second turned. Capped anisotropy keeps it from combing into streaks.
  float la = length(dx), lb = length(dy), cap = max(la, lb) / 3.0;
  vec2 ga = dx * max(1.0, cap / max(la, 1e-6)), gb = dy * max(1.0, cap / max(lb, 1e-6));
  const float F1 = 1.0 / 1.6, F2 = 1.0 / 2.3; const mat2 R2 = mat2(0.8, 0.6, -0.6, 0.8);
  vec3 g1 = textureGrad(tGrain, uv * F1, ga * F1, gb * F1).rgb - 0.5;
  vec3 g2 = textureGrad(tGrain, R2 * uv * F2 + 0.37, R2 * ga * F2, R2 * gb * F2).rgb - 0.5;
  float grain = (g1.r + g2.r) * tK.w;
  vec2 bn = vec2(g1.g, g2.g) * 0.5;

  float tone = wear.r + 0.5;
  // Mid-scale wear, either from a second scan or drawn procedurally.
  const float F3 = 1.0 / 5.3, F4 = 1.0 / 1.3;
  float w1 = (textureGrad(tGrain, R2 * uv * F3 + 0.11, ga * F3, gb * F3).b - 0.5) * 5.9, w2 = (textureGrad(tGrain, uv * F4 + 0.53, ga * F4, gb * F4).b - 0.5) * 5.9;
  float scanW = w1 * 0.7 + w2 * 0.5;
  vec3 nr = nrAsphalt(uv, dx, dy, 0.0, 1.0) / (1.02 * (1.0 + nrG * 0.1));
  float procW = nr.g * nrLane(mod(d + 1.6, 3.6) - 1.8, floor((d + 1.6) / 3.6), 3.6, 1.0);
  tone *= (1.0 + scanW * 0.07 * tK4.x) * mix(1.0, procW / 0.97, tK4.y);
  vec3 alb = vec3(0.101, 0.1, 0.099) * tone * max(1.0 + grain, 0.5);
  float pm = max(paint.r, max(paint.g, paint.b));
  vec3 pc = (paint.r * vec3(0.39, 0.385, 0.37) + paint.g * vec3(0.37, 0.25, 0.06) + paint.b * vec3(0.22, 0.055, 0.045)) / max(paint.r + paint.g + paint.b, 1e-3);
  // Paint sits on the stones, breaks up at its edges and wears through in places.
  float farP = smoothstep(0.06, 0.4, max(la, lb));
  float chip = mix(nrChip, w2 * 0.8 + g1.r * 3.0 + g2.r * 3.0, tK4.x / max(tK4.x + tK4.y, 1e-3));
  float worn = clamp((1.0 - pm) * 2.2 + 0.25, 0.0, 1.0) * tK4.z;
  float body = mix(smoothstep(0.15, 0.6, pm + chip * 0.12 * tK4.z), clamp(pm * 1.25, 0.0, 1.0), farP);
  float left = mix(0.25 + 0.75 * smoothstep(-2.2, -0.9, chip - worn * 2.0), 1.0 - 0.35 * worn, farP);
  pm = body * mix(1.0, left, min(tK4.z, 1.0)) * mix(1.0, 0.9, min(tK4.z, 1.0));
  alb = mix(alb, pc * (1.0 + grain * 0.6), pm);
  alb = mix(alb, vec3(0.06, 0.058, 0.056) * (1.0 + grain), smoothstep(0.3, 0.6, wear.b));
  float rough = clamp(0.68 + (tone - 1.0) * 0.6 + g1.g * 0.2 - pm * 0.04, 0.5, 1.0);

  vec3 L = normalize(vL), F = normalize(vF), G = normalize(cross(F, L)); if (G.y < 0.0) G = -G;
  vec3 N = normalize(G + L * bn.x + F * bn.y);
  vec3 E = lightAt(0.0, 128.0, d / hw * 0.5 + 0.5, sb);
  // Relief under the dominant light: the difference of the probes' two sides.
  vec3 r = vec3(sb, d, 1.0);
  vec3 side = probe(r, vec3(1.0, 0.0, 0.0)) - probe(r, vec3(-1.0, 0.0, 0.0)), along = probe(r, vec3(0.0, 0.0, 1.0)) - probe(r, vec3(0.0, 0.0, -1.0));
  vec3 dif = max(E + (side * bn.x + along * bn.y) * 1.5, E * 0.6);
  // Shape the traced light: a brighter band toward the main truss that eases off to the walls,
  // slow swells between groups of heads, and more light returned at grazing angles.
  float across = (d / hw - 0.12 - 0.12 * sin(s / 23.0)) / 0.62;
  float swell = swellAt(s, d);
  dif *= mix(0.6, 1.3, exp(-across * across)) * mix(0.84, 1.18, swell) * (1.0 + tK3.z * smoothstep(4.0, 35.0, dist));
  // A broad sheen down the view, where the floods ahead reflect off the asphalt.
  float lean = (dot(-V, L) - 0.06) / 0.2;
  float sheen = exp(-lean * lean) * smoothstep(5.0, 22.0, dist) * (1.0 - 0.5 * smoothstep(60.0, 140.0, dist));
  sheen *= max(0.3, 1.0 + grain * 1.5 - (tone - 1.0) * 2.0) * mix(0.7, 1.3, swell);

  // Grazing sheen from the lamps ahead.
  float a = rough * rough, a2 = a * a, NoV = max(dot(N, V), 0.02), spe = 0.0;
  for (int i = 0; i < ${LAMPS}; i++) {
    if (tLamp[i].w <= 0.0) continue;
    vec3 D = tLamp[i].xyz - vW; float d2 = dot(D, D); vec3 Ld = D * inversesqrt(d2);
    float nl = max(dot(N, Ld), 0.0); vec3 H = normalize(Ld + V); float nh = max(dot(N, H), 0.0), vh = max(dot(V, H), 0.0);
    float q = nh * nh * (a2 - 1.0) + 1.0, Dg = a2 / (q * q);
    float vis = 0.5 / (nl * (NoV * (1.0 - a) + a) + NoV * (nl * (1.0 - a) + a) + 1e-4);
    float Fr = 0.04 + 0.96 * pow(1.0 - vh, 5.0);
    spe += Dg * vis * Fr * nl * tLamp[i].w / (d2 + 20.0);
  }
  float sh = 1.0;
  for (int i = 0; i < ${KARTS}; i++) {
    vec4 k = tKarts[i]; if (k.w <= 0.0) continue;
    vec2 o = vW.xz - k.xz; if (dot(o, o) > 16.0) continue;
    vec4 kf = tKartF[i]; vec2 l = vec2(dot(o, vec2(-kf.y, kf.x)), dot(o, kf.xy));
    // In the air the shadow spreads and softens.
    float air = min(kf.w, 2.0);
    vec3 t3 = textureLod(tKart, l / (6.0 * (1.0 + 0.25 * air)) + 0.5, air * 2.0).rgb;
    float occ = kf.z < 0.0 ? mix(t3.g, t3.r, -kf.z) : mix(t3.g, t3.b, kf.z);
    sh = min(sh, 1.0 - occ * k.w * tK2.w);
  }
  // Ease the light down toward a darker deck beyond the end.
  float ease = tSpan.z > 0.0 ? mix(1.0, 0.45, smoothstep(end - 16.0, end + 8.0, s)) : 1.0;
  vec3 col = srApplyFog((alb * dif * tK.y + (spe * tK.z + sheen * 0.035) * min(E.g, 1.5)) * sh * ease * tK.x, vW);
#ifdef FADE
  gl_FragColor = vec4(col, fadeAt(s));
#else
  gl_FragColor = vec4(col, 1.0);
#endif
}`;

const SOLID_V = /* glsl */ `
attribute vec2 dUv; attribute vec4 dCol; attribute vec4 dSurf; attribute vec4 dLight; attribute vec2 dAx;
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec4 vCol; flat varying vec4 vS; varying vec4 vR; varying vec2 vAx;
void main() {
  vW = position; vN = normal; vUv = dUv; vCol = dCol; vS = dSurf; vR = dLight; vAx = dAx;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const SOLID_F = /* glsl */ `
uniform sampler2D tAtlas; uniform mediump sampler2DArray fTiles;
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec4 vCol; flat varying vec4 vS; varying vec4 vR; varying vec2 vAx;
void main() {
  int id = int(vS.x + 0.5);
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW), alb = vCol.rgb;
  vec2 ux = dFdx(vUv), uy = dFdy(vUv);
  if (id == ${T.glow}) {
    // Distant heads dim so their glare stays in separate points.
    float far = smoothstep(25.0, 110.0, distance(cameraPosition, vW));
    gl_FragColor = vec4(srApplyFog(alb * vS.y * tK2.y * mix(1.0, tK3.w, far) * tK.x, vW), 1.0); return;
  }
  float s = vR.x, d = vR.y, h = vR.z, hw = vR.w, o = abs(d) - hw;
  vec3 Lx = vec3(vAx.x, 0.0, vAx.y), Fw = vec3(vAx.y, 0.0, -vAx.x);
  vec3 n = vec3(dot(N, Lx), N.y, dot(N, Fw));
  float inward = -n.x * sign(d);
  float rough = vS.z > 0.0 ? vS.z : 0.7, metal = 0.0, gain = tK2.x;
  vec2 cuv = abs(N.y) > 0.7 ? vec2(d, s) : vec2(abs(n.x) > 0.5 ? s : d, h);
  vec2 cx = dFdx(cuv), cy = dFdy(cuv);
  const float C1 = 1.0 / 2.4; const vec2 C2 = vec2(1.0 / 7.0, 1.0 / 5.0);
  float c = textureGrad(fTiles, vec3(cuv * C1, 1.0), cx * C1, cy * C1).r - 0.6;
  float c2 = textureGrad(fTiles, vec3(cuv * C2 + 0.3, 1.0), cx * C2, cy * C2).r - 0.6;
  float dirt = 1.0 - smoothstep(0.0, 0.4, h + c2 * 0.8);
  vec2 bn = vec2(0.0);
  bool board = id == ${K.board} || id == ${T.pic};
  if (id == ${K.wall} || id == ${T.concrete} || id == ${K.kerb}) {
    alb *= clamp(1.0 + c * 1.6 + c2 * 0.8, 0.5, 1.5);
    alb = mix(alb, alb * vec3(0.62, 0.6, 0.56), dirt * 0.7);
    bn = textureGrad(fTiles, vec3(cuv * C1, 6.0), cx * C1, cy * C1).rg * 2.0 - 1.0;
  } else if (board) {
    vec3 t = textureGrad(tAtlas, vUv, ux, uy).rgb;
    alb *= mix(vec3(dot(t, vec3(0.3, 0.6, 0.1))), t, 0.92);
    float low = h < 2.0 ? 1.0 - smoothstep(0.3, 0.6, h + c2 * 0.5) : 0.0;
    alb *= 1.0 + c2 * 0.3;
    alb = mix(alb, alb * vec3(0.7, 0.67, 0.62), low * 0.5);
    gain *= tK2.z;
  } else if (id == ${K.galv} || id == ${T.metal}) {
    metal = 0.5; alb *= 0.85 + c2 * 0.6;
  } else if (id == ${K.walk} || id == ${T.worn}) {
    vec2 q = abs(fract(cuv / vec2(0.6, 0.6)) - 0.5); float j = smoothstep(0.47, 0.5, max(q.x, q.y)) * (1.0 - smoothstep(0.02, 0.1, length(cx)));
    alb *= (1.0 + c) * (0.9 + 0.2 * h21(floor(cuv / 0.6))) * (1.0 - 0.4 * j);
  } else if (id == ${T.grass}) {
    alb *= pow(textureGrad(fTiles, vec3(vUv / 2.0, 2.0), ux / 2.0, uy / 2.0).rgb, vec3(2.2)) / 0.325;
  } else if (id == ${K.foam}) {
    alb *= 0.95 + c2 * 0.5; alb *= 1.0 - 0.3 * dirt;
  }
  vec3 Nb = normalize(n + (abs(n.x) > 0.5 ? vec3(0.0, bn.y, bn.x) : vec3(bn.x, 0.0, bn.y)));
  vec3 E = probe(vec3(s, d, h) + n * 0.4, Nb);
  if (o > -0.8 && o < 0.3 && h < 1.05 && inward > 0.6) E = lightAt(d > 0.0 ? 224.0 : 240.0, 16.0, (h - 0.02), s) * (1.0 + bn.y * 0.6);
  else if (o > 0.6 && o < 12.0 && n.y > 0.8 && h < 0.6) E = lightAt(d > 0.0 ? 128.0 : 176.0, 48.0, (o - 0.7) / 11.3, s);
  // Boards face the floods across the road and banners have lamps of their own.
  if (board) E = max(E, vec3(h > 3.0 ? 0.6 : 0.45));
  // The same slow swells carry onto the walls.
  E *= mix(mix(0.72, 1.2, swellAt(s, d)) * mix(0.75, 1.1, smoothstep(0.0, 1.1, h)), 1.0, smoothstep(2.0, 4.0, h));
  E *= gain;
  vec3 col = alb * E * (1.0 - 0.4 * metal);
  vec3 Rf = reflect(-V, N); vec3 rn = vec3(dot(Rf, Lx), Rf.y, dot(Rf, Fw));
  float fr = 0.03 + 0.5 * pow(1.0 - max(dot(N, V), 0.0), 5.0) * (1.0 - rough);
  col += probe(vec3(s, d, h), rn) * tK2.x * mix(vec3(fr), alb * 0.5, metal);
  gl_FragColor = vec4(srApplyFog(col * tK.x, vW), 1.0);
}`;

export function roadShader(u: Record<string, THREE.IUniform>, fade = false) {
  const def = fade ? '#define FADE\n' : '';
  const m = new THREE.ShaderMaterial({ uniforms: bindSharedUniforms({ ...roadUniform(), ...u }), vertexShader: def + ROAD_V, fragmentShader: def + fogGlsl() + COMMON + ROAD_F, side: THREE.DoubleSide });
  if (fade) Object.assign(m, { transparent: true, depthWrite: false, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  m.name = fade ? 'trace-fade' : 'trace-road'; return m;
}
export function solidShader(u: Record<string, THREE.IUniform>) {
  const m = new THREE.ShaderMaterial({ uniforms: bindSharedUniforms({ ...u }), vertexShader: SOLID_V, fragmentShader: fogGlsl() + COMMON + SOLID_F });
  m.name = 'trace-solid'; return m;
}

// Trees beside the run: muted, varied greens, deeper shade inside crowns and darker trunk bases.
// Shared by every build, since a compiled program keeps the uniforms it was linked with.
const leafBox = new THREE.Vector4(), leafK = new THREE.Vector4(0, 0.8, 0.65, 1.0);
const LEAF_V = /* glsl */ `
uniform vec4 trLeafBox; uniform vec4 trLeafK; varying vec2 vTrLeaf;
float trIn(vec3 r) { return trLeafK.x * (1.0 - smoothstep(trLeafBox.z - 30.0, trLeafBox.z, distance(r.xz, trLeafBox.xy))); }
`;
const LEAF_AT = 'vec3 wn = normalize(vegRotY(', IMP_AT = 'vImpRot = vec3(vegI1.xy, hero ? -vegI1.z : vegI1.z);';
const LEAF = /* glsl */ `
vTrLeaf = vec2(0.0, 1.0);
{
  float k = trIn(root);
  if (k > 0.0 && tall) {
    float mid = iMdl.z * sc, r = length(lp.xz), own = fract(seed * 17.31);
    if (leaf > 0.5) {
      float open = clamp(0.65 * smoothstep(0.8, 4.0, r) + 0.35 * smoothstep(mid - 3.0, mid + 2.5, rel.y), 0.0, 1.0);
      vec3 cp = (root + rel) * 1.1; float clump = clamp(0.5 + 0.3 * sin(cp.x * 1.3 + sin(cp.z) * 2.0 + cp.y) + 0.25 * sin(cp.z * 2.1 - cp.y * 1.7), 0.0, 1.0);
      vTrLeaf = vec2(k, trLeafK.w * mix(trLeafK.z, 1.1, open) * mix(0.8, 1.15, clump) * mix(0.88, 1.08, own));
      #ifndef VEG_CASTER
      vVegTint.rgb *= mix(vec3(1.0), mix(vec3(0.94, 1.0, 1.08), vec3(1.1, 1.03, 0.9), fract(own + clump * 0.5)), k);
      #endif
    } else vTrLeaf = vec2(k * 0.5, mix(0.6, 0.95, smoothstep(0.0, 1.6, rel.y)) * mix(0.85, 1.05, own));
  }
}
`;
const LEAF_F = /* glsl */ `
uniform vec4 trLeafK; varying vec2 vTrLeaf;
vec3 trTone(vec3 c) { return mix(c, mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, trLeafK.y) * vTrLeaf.y, vTrLeaf.x); }
`;
const LEAF_TONE = 'reflectedLight.directDiffuse = trTone(reflectedLight.directDiffuse); reflectedLight.indirectDiffuse = trTone(reflectedLight.indirectDiffuse);\n';
const LEAN_AT = 'vec3 outgoingLight = reflectedLight.indirectDiffuse + reflectedLight.directDiffuse + vVegC.rgb;';
const LIT_AT = 'reflectedLight.directDiffuse *= k; reflectedLight.indirectDiffuse *= k;\n}';

/** Weather the trees within `radius` of (x, z). */
export function weatherTrees(scene: THREE.Object3D, x: number, z: number, radius: number) {
  leafBox.set(x, z, radius, 0); leafK.x = 1;
  const seen = new WeakSet<THREE.Material>();
  let root: THREE.Object3D | undefined;
  return {
    k: leafK,
    scan() {
      if (!root?.parent) root = scene.getObjectByName('vegetation');
      root?.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (!m || seen.has(m) || !/^veg-(inst|pull|imp)/.test(m.name)) return;
        seen.add(m);
        extendMaterial(m, { id: 'trace-leaf', order: 41, uniforms: { trLeafBox: { value: leafBox }, trLeafK: { value: leafK } }, apply(s) {
          const v = s.vertexShader, f = s.fragmentShader;
          if (!(v.includes(LEAF_AT) || v.includes(IMP_AT)) || !(f.includes(LEAN_AT) || f.includes(LIT_AT))) return;
          s.vertexShader = LEAF_V + (v.includes(LEAF_AT) ? v.replace(LEAF_AT, () => LEAF + LEAF_AT) : v.replace(IMP_AT, () => `${IMP_AT}\nvTrLeaf = vec2(trIn(root), trLeafK.w * mix(trLeafK.z, 1.1, 0.7));`));
          s.fragmentShader = (f.includes(LEAN_AT) ? f.replace(LEAN_AT, () => LEAF_TONE + LEAN_AT) : f.replace(LIT_AT, () => LIT_AT + '\n' + LEAF_TONE)).replace('void main()', () => LEAF_F + 'void main()');
        } });
      });
    },
    release() { leafK.x = 0; },
  };
}
