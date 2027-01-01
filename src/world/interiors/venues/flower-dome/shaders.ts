import * as THREE from 'three';
import { bindSharedUniforms, fogGlsl } from '../../../../render/lighting/shared';
import { wearGlsl, wearUniforms } from '../../../../render/materials/wear';
import { G } from './field';
import { LOD_GLSL } from './flora';

const f = (v: number) => v.toFixed(3);
export const LAMP_MAX = 6;

export function makeUniforms() {
  return {
    tLeaf: { value: null as THREE.Texture | null }, tLeafD: { value: null as THREE.Texture | null },
    tScan: { value: null as THREE.Texture | null }, tBark: { value: null as THREE.Texture | null },
    tLamp: { value: null as THREE.Texture | null }, tOcc: { value: null as THREE.Texture | null },
    tShadow: { value: null as THREE.Texture | null }, tSign: { value: null as THREE.Texture | null },
    uShadowM: { value: new THREE.Matrix4() }, uOrigin: { value: new THREE.Vector3() },
    /** rgb sun irradiance, w shadow on. */ uSun: { value: new THREE.Vector4() }, uSunL: { value: new THREE.Vector3(0, 1, 0) },
    uSky: { value: new THREE.Vector3() }, uBounce: { value: new THREE.Vector3() },
    /** x lamp gain, y overall gain, z emissive gain, w night. */ uGain: { value: new THREE.Vector4(0, 1, 1, 0) },
    uClock: { value: 0 },
    tInst: { value: null as THREE.Texture | null }, uEye: { value: new THREE.Vector4() }, uLod: { value: new THREE.Vector2(1, 1) },
  };
}
export type Uniforms = ReturnType<typeof makeUniforms>;

const COMMON = /* glsl */ `
uniform sampler2D tLamp, tOcc; uniform highp sampler2DShadow tShadow; uniform mat4 uShadowM;
uniform vec4 uSun, uGain; uniform vec3 uSunL, uSky, uBounce, uOrigin; uniform float uClock;
vec2 fdPlan(vec2 p) { return (p - vec2(${f(G.x0)}, ${f(G.z0)})) / vec2(${f((G.nx - 1) * G.s)}, ${f((G.nz - 1) * G.s)}); }
float fdIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float fdShadow(vec3 p, float bias) {
  if (uSun.w < 0.5) return 1.0;
  vec3 s = (uShadowM * vec4(p, 1.0)).xyz * 0.5 + 0.5;
  s.z -= bias;
  float a = fdIgn(gl_FragCoord.xy) * 6.283, r = 4.5 / 2048.0; vec2 o = vec2(cos(a), sin(a)) * r;
  return 0.12 + 0.22 * (texture(tShadow, vec3(s.xy + o, s.z)) + texture(tShadow, vec3(s.xy - o, s.z)) + texture(tShadow, vec3(s.xy + vec2(-o.y, o.x), s.z)) + texture(tShadow, vec3(s.xy + vec2(o.y, -o.x), s.z)));
}
// tOcc: r ground height / 16, g sky visibility, b contact occlusion, a canopy cover.
vec3 fdAmbient(vec3 p, vec3 n, float ao, vec4 occ) {
  float up = p.y - occ.r * 16.0;
  float vis = mix(occ.g, 1.0, smoothstep(0.0, 9.0, up));
  float con = mix(occ.b, 1.0, smoothstep(0.0, 1.2, up));
  return (uSky * (0.8 + 0.2 * n.y) * vis + uBounce * (0.7 - 0.3 * n.y) * mix(0.8, 1.0, vis)) * ao * con;
}
vec3 fdLamp(vec3 p, vec3 n, float ao, vec4 occ, vec2 lit) {
  if (uGain.x < 0.01) return vec3(0.0);
  vec4 l = textureLod(tLamp, fdPlan(p.xz), 0.0);
  float up = max(p.y - occ.r * 16.0, 0.0);
  // a: share of uplighting, which reaches into crowns; the rest pools low.
  float low = exp(-up / 1.1), high = exp(-up / 6.0) * (0.75 - 0.35 * n.y);
  // lit: direction from the plant to its uplight, so only one side is lit.
  if (dot(lit, lit) > 0.5) high *= 0.12 + 1.7 * clamp(dot(n, normalize(vec3(lit.x, -0.35, lit.y))) * 0.8 + 0.25, 0.0, 1.0);
  // Soft fill bounced into the upper canopy.
  vec3 fill = vec3(0.05, 0.065, 0.1) * smoothstep(1.5, 9.0, up) * (0.6 + 0.4 * n.y) * (0.3 + l.a);
  return (l.rgb * l.rgb * ${f(LAMP_MAX)} * mix(low * (0.7 + 0.3 * n.y), high, l.a) + fill) * uGain.x * mix(0.45, 1.0, ao);
}
`;
const OUT = `gl_FragColor = vec4(srApplyFog(col * uGain.y, vP + uOrigin), 1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>`;

const PLANT_V = /* glsl */ `
attribute vec4 aCol, aExt;
#ifdef FD_MERGED
attribute float aId; uniform highp sampler2D tInst;
${LOD_GLSL}
vec4 fdI(int i) { return texelFetch(tInst, ivec2(i & 1023, i >> 10), 0); }
#else
attribute vec4 iA, iB, iC;
#endif
uniform float uClock;
varying vec3 vP, vN; varying vec2 vUv; varying vec4 vC, vT; varying float vK; varying vec2 vLit, vF;
void main() {
#ifdef FD_MERGED
  int id = int(aId + 0.5) * 4; vec4 iA = fdI(id), iB = fdI(id + 1), iC = fdI(id + 2);
  iA.w *= fdLod(iA, fdI(id + 3), iC.a);
#endif
  float c = cos(iB.x), s = sin(iB.x);
  vec3 q = position * vec3(iA.w * iB.y, iA.w, iA.w * iB.y);
  float sw = aExt.y / 255.0;
  float ph = uClock * 1.3 + iA.x * 0.7 + iA.z * 0.5 + q.x * 1.7 + q.y;
  q += vec3(sin(ph), sin(ph * 1.7) * 0.4, cos(ph * 0.8)) * sw * 0.025;
  vLit = iB.w > 5.0 ? vec2(cos(iB.w - 10.0), sin(iB.w - 10.0)) : vec2(0.0);
  vP = iA.xyz + vec3(q.x * c + q.z * s, q.y, -q.x * s + q.z * c);
  vN = vec3(normal.x * c + normal.z * s, normal.y, -normal.x * s + normal.z * c);
  vUv = uv; vC = vec4(aCol.rgb * 2.0 * iB.z, aCol.a); vT = iC; vK = aExt.x; vF = vec2(aExt.z, aExt.w / 255.0);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(vP, 1.0);
}`;

const PLANT_F = /* glsl */ `
uniform sampler2D tLeaf, tLeafD, tBark; uniform highp sampler2DArray tScan;
varying vec3 vP, vN; varying vec2 vUv; varying vec4 vC, vT; varying float vK; varying vec2 vLit, vF;
void main() {
  int k = int(vK + 0.5);
  vec3 N = normalize(vN), V = normalize(cameraPosition - uOrigin - vP);
  vec3 alb; float ao = vC.a, leafK = 0.0, gloss = 0.0;
  vec2 gx = dFdx(vUv), gy = dFdy(vUv);
  vec3 px = dFdx(vP), py = dFdy(vP), G0 = normalize(cross(px, py) + 1e-9);
  int fl = int(vF.x + 0.5);
  if (k == 0) {
    vec2 uv = vUv;
    if (fl == 1) {
      vec3 an = abs(G0); vec2 w = (an.y > 0.65 ? vP.xz : an.x > an.z ? vP.zy : vP.xy) * 1.6;
      uv += (abs(fract(w) * 2.0 - 1.0) - 0.5) * 0.05; gx = vec2(length(px) * 0.16, 0.0); gy = vec2(0.0, length(py) * 0.16);
    }
    vec4 a = textureGrad(tLeaf, uv, gx, gy);
    float lod = max(0.0, 0.5 * log2(max(dot(gx, gx), dot(gy, gy)) * 9437184.0));
    vec4 d = textureGrad(tLeafD, uv, gx, gy);
    float al = a.a * (1.0 + lod * 0.1);
    if (fl == 2) {
      // Ragged rims on cropped sprays; sprays seen edge-on thin away.
      float rag = (textureLod(tLeafD, vUv, 1.5).b - 0.75) * 2.2 + 0.08 * sin(vUv.x * 900.0 + sin(vUv.y * 700.0) * 2.0) * sin(vUv.y * 800.0);
      al = min(al, (0.85 - vF.y + rag) * 6.0 + 0.45);
      al *= smoothstep(0.05, 0.3, abs(dot(G0, V)) + (1.0 - vF.y) * 0.2);
    }
    if (fl == 5) al *= smoothstep(0.04, 0.28, abs(dot(G0, V)));
    if (fl != 1 && fl != 4 && al < 0.45) discard;
    vec3 c = a.rgb * a.rgb;
    vec3 green = c * vC.rgb * (0.92 + 0.25 * vT.a);
    alb = mix(mix(vec3(dot(green, vec3(0.3, 0.6, 0.1))), green, 0.72), c * vT.rgb, d.r);
    ao *= mix(0.55, 1.1, d.b);
    vec3 T = normalize(cross(N, vec3(0.3, 0.1, 0.95))), B = cross(N, T);
    N = normalize(N + (T * (d.b - 0.75) + B * (fract(d.b * 7.0) - 0.5) * 0.3) * (fl == 3 ? 0.5 : 1.2));
    leafK = 1.0; gloss = 0.1 + 0.15 * d.b * (1.0 - d.r);
    if (fl == 3) { gloss = d.r > 0.5 ? 0.06 : 0.22; if (dot(N, V) < -0.3) N = normalize(N - 1.2 * dot(N, V) * V); }
  } else {
    if (k == 5 && dot(N, V) < 0.0) N = -N;
    alb = vC.rgb * (0.9 + 0.2 * vT.a);
    if (k == 9) {
      vec3 b = textureGrad(tBark, vUv, gx, gy).rgb; b *= b;
      float l = dot(b, vec3(0.3, 0.6, 0.1)), l2 = dot(textureGrad(tBark, vUv + vec2(0.004), gx, gy).rgb, vec3(0.33));
      alb = mix(alb, alb * mix(vec3(l), b, 0.4) * 3.6, 0.85);
      vec3 T = normalize(cross(vec3(0.0, 1.0, 0.01), N) + 1e-4), B = cross(N, T);
      N = normalize(N + (T + B) * (sqrt(l) - l2) * 3.0);
    } else {
    alb = mix(vec3(dot(alb, vec3(0.3, 0.6, 0.1))), alb, 0.9);
    float layer = k == 6 || k == 3 ? 5.0 : k == 1 || k == 8 || k == 2 ? 6.0 : 7.0;
    vec2 sc = k == 2 ? vec2(0.4, 0.5) : k == 3 ? vec2(1.0, 1.6) : k == 6 ? vec2(0.8) : vec2(1.0);
    vec3 tc = vec3(vUv * sc, layer);
    vec4 s = textureGrad(tScan, tc, gx * sc, gy * sc);
    float det = k == 4 || k == 5 || k == 7 ? 0.3 : k == 2 ? 0.45 : k == 3 ? 0.8 : 0.9;
    alb *= mix(1.0, s.r * 2.0, det);
    ao *= mix(1.0, s.a, det);
    vec3 T = normalize(cross(vec3(0.0, 1.0, 0.01), N) + 1e-4), B = cross(N, T);
    N = normalize(N + (T * (s.g - 0.5) + B * (s.b - 0.5)) * (k == 6 ? 3.2 : 2.0) * det);
    if (k == 3 || k == 2 || k == 6) {
      vec4 m2 = textureGrad(tScan, vec3(vUv * (k == 3 ? vec2(0.5, 0.2) : vec2(0.17)), k == 6 ? 6.0 : 7.0), gx * 0.2, gy * 0.15);
      alb *= 0.7 + 0.6 * m2.r; N = normalize(N + (T * (m2.g - 0.5) + B * (m2.b - 0.5)) * 1.0);
      // Leaf scars on palms, growth folds on smooth bark.
      float ring = sin(vUv.y * (k == 3 ? 52.0 : 6.0) + m2.r * 30.0 + s.r * 10.0) * (0.4 + m2.r), fd = (1.0 - smoothstep(0.015, 0.06, length(gy))) * (k == 6 ? 0.0 : 1.0);
      alb *= 1.0 - (k == 3 ? 0.07 : 0.05) * smoothstep(0.5, 1.0, ring) * fd; N = normalize(N + B * ring * 0.05 * fd);
      if (k == 6) alb = mix(alb, vec3(0.07, 0.09, 0.04), smoothstep(0.55, 0.9, N.y + m2.r - 0.5) * 0.5);
    }
    if (k == 4) { // ribs: crest at fract 0, areoles with radiating spines
      float rib = abs(fract(vUv.x + 0.5) - 0.5) * 2.0; float fd = 1.0 - smoothstep(0.15, 0.6, length(gx) + length(gy));
      vec2 g = vec2((fract(vUv.x + 0.5) - 0.5), fract(vUv.y) - 0.5);
      float ang = atan(g.y, g.x), rr = length(g);
      float sp = (1.0 - smoothstep(0.1, 0.35, abs(fract(ang * 1.4324 + floor(vUv.y) * 0.37) - 0.5))) * (1.0 - smoothstep(0.25, 0.5, rr));
      sp = max(sp, 1.0 - smoothstep(0.06, 0.12, rr));
      alb *= mix(0.8, 1.15 - 0.6 * rib, fd);
      alb = mix(alb, vec3(0.5, 0.4, 0.18), mix(0.3, sp * 0.7, fd) * (0.4 + 0.6 * (1.0 - rib)));
      gloss = 0.15; }
    if (k == 5) { float e = abs(vUv.x - 0.5) * 2.0; alb *= 0.75 + 0.35 * e; alb = mix(alb, alb * vec3(1.4, 1.3, 1.0), smoothstep(0.85, 1.0, e) * 0.5); alb = mix(alb, vec3(0.06, 0.04, 0.03), smoothstep(0.93, 1.0, vUv.y)); gloss = 0.35; leafK = 0.25; }
    }
  }
  vec4 occ = textureLod(tOcc, fdPlan(vP.xz), 0.0);
  float nl = dot(N, uSunL);
  float sh = uSun.r > 0.001 ? fdShadow(vP + N * 0.15 + uSunL * (leafK * 0.3), 0.0015) : 0.0;
  float dif = mix(max(nl, 0.0), clamp((nl + 0.4) / 1.4, 0.0, 1.0) * 0.92, leafK);
  float vl = max(dot(-V, uSunL), 0.0);
  vec3 trans = alb * vec3(1.1, 1.2, 0.8) * leafK * (max(-nl, 0.0) * 0.25 + vl * vl * vl * 0.5) * ao;
  // Sky light keeps a direction, so form reads in shade.
  float form = clamp(0.72 + 0.3 * N.y + 0.25 * dot(N, normalize(vec3(uSunL.x, 0.6, uSunL.z))), 0.55, 1.2);
  vec3 irr = fdAmbient(vP, N, ao, occ) * mix(1.0, form, 0.4 + 0.6 * leafK) + fdLamp(vP, N, ao, occ, vLit);
  vec3 H = normalize(uSunL + V);
  float spec = pow(max(dot(N, H), 0.0), 24.0) * gloss * 0.25;
  vec3 col = (alb * (irr + uSun.rgb * dif * sh * mix(0.45, 1.0, ao)) + trans * uSun.rgb * sh) * 0.3183 + uSun.rgb * spec * sh * 0.3183;
  col += uSky * gloss * 0.012 * ao * pow(1.0 - max(dot(N, V), 0.0), 3.0);
  if (fl == 3) col += uSky * gloss * 0.02 * ao * ao * pow(max(reflect(-V, N).y, 0.0), 6.0);
  ${OUT}
}`;

/** Surface materials. ext: x id, y gloss, z emission, w variant. */
export enum M { Pave, Soil, Gravel, Wood, Stone, Rock, Panel, Grille, Plain, Metal, Emit, Sign, Water, Bed, Slats, Tile, Fabric, Hall, Fascia }
export const SCANS = ['concrete-floor', 'soil', 'asphalt-worn', 'timber-deck', 'stone', 'kerb', 'bark', 'concrete', 'grass', 'timber'];

const SURF_V = /* glsl */ `
attribute vec4 aCol, aExt;
varying vec3 vP, vN; varying vec2 vUv; varying vec4 vC, vE;
void main() { vP = position; vN = normal; vUv = uv; vC = vec4(aCol.rgb * 2.0, aCol.a); vE = aExt; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;

const SURF_F = /* glsl */ `
uniform highp sampler2DArray tScan; uniform sampler2D tSign, tLeaf, tLeafD;
varying vec3 vP, vN; varying vec2 vUv; varying vec4 vC, vE;
float ln(float x, float w, float fw) { float d = abs(fract(x + 0.5) - 0.5); return (1.0 - smoothstep(w - fw, w + fw, d)) * (1.0 - smoothstep(0.1, 0.4, fw)); }
float hs(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
uniform float uFade;
void main() {
#ifdef FD_FADE
  if ((fdIgn(gl_FragCoord.xy) < abs(uFade)) == (uFade < 0.0)) discard;
#endif
  int m = int(vE.x + 0.5);
  vec3 N = normalize(vN), V = normalize(cameraPosition - uOrigin - vP);
  float gloss = vE.y / 255.0, emit = vE.z / 32.0, vr = vE.w;
  vec3 alb = vC.rgb; float ao = vC.a;
  float layer = 7.0, scale = 0.5, det = 0.5;
  if (m == 0) { layer = 0.0; scale = 0.55; det = 0.8; }
  else if (m == 1) { layer = vr > 0.5 ? 8.0 : 1.0; scale = 0.5; det = 1.0; }
  else if (m == 2) { layer = 2.0; scale = 0.9; det = 1.0; }
  else if (m == 3) { layer = vr > 0.5 ? 9.0 : 3.0; scale = 0.6; det = 1.0; }
  else if (m == 4) { layer = 4.0; scale = 0.5; det = 1.0; }
  else if (m == 5) { layer = 5.0; scale = 0.4; det = 1.0; }
  else if (m == 13) { layer = 8.0; scale = 0.7; det = 1.0; }
  else if (m == 16) det = 0.25;
  else if (m == 9 || m == 10 || m == 11 || m == 12) det = 0.15;
  vec2 uv = vUv * scale;
  vec3 dpx = dFdx(vP), dpy = dFdy(vP); vec2 gx = dFdx(vUv), gy = dFdy(vUv);
  vec2 fw2 = abs(gx) + abs(gy); float fw = max(max(fw2.x, fw2.y), 1e-4);
  vec4 s = textureGrad(tScan, vec3(uv, layer), gx * scale, gy * scale);
  float macro = textureGrad(tScan, vec3(vP.xz * 0.043 + vP.y * 0.05, 7.0), gx * 0.04, gy * 0.04).r;
  float mid = textureGrad(tScan, vec3(vUv * 0.21 + 0.37, 7.0), gx * 0.21, gy * 0.21).r;
  if (m <= 2 || m == 13) { // second, rotated sample hides tiling
    mat2 R2 = mat2(0.8, 0.6, -0.6, 0.8) * 0.73;
    s = mix(s, textureGrad(tScan, vec3(R2 * uv + 0.5, layer), R2 * gx * scale, R2 * gy * scale), smoothstep(0.42, 0.58, mid));
  }
  float edge = ao; if (m == 0) ao = 0.75 + 0.25 * smoothstep(0.0, 0.25, edge);
  alb *= mix(1.0, s.r * 2.0, det) * (0.86 + 0.28 * macro);
  ao *= mix(1.0, s.a, det);
  vec3 T = (dpx * gy.y - dpy * gx.y), B = (dpy * gx.x - dpx * gy.x);
  float sg = sign(gx.x * gy.y - gx.y * gy.x);
  T = normalize(T * sg + 1e-6); B = normalize(B * sg + 1e-6);
  vec2 bump = (s.gb - 0.5) * 2.0 * det;
  vec3 glow = vec3(0.0);
  if (m == 0) { // fine exposed-aggregate paving with faint joints, grime at the edges
    vec2 g = vUv / vec2(2.4, 2.4); float j = max(ln(g.x, 0.002, fw / 2.4), ln(g.y, 0.002, fw / 2.4));
    float grit = textureGrad(tScan, vec3(vUv * 1.7, 2.0), gx * 1.7, gy * 1.7).r;
    if (vr > 0.5) { // pebble paving inlaid with rings
      vec2 cell = floor(vUv / 7.0), q = vUv - (cell + 0.5) * 7.0 - (vec2(hs(cell), hs(cell + 3.0)) - 0.5) * 1.5;
      float rr = length(q), R = 1.2 + hs(cell + 9.0), ring = 1.0 - smoothstep(0.07, 0.07 + fw * 1.5, abs(rr - R));
      float peb = textureGrad(tScan, vec3(vUv * 0.9, 2.0), gx * 0.9, gy * 0.9).r;
      alb *= 0.6 + 0.8 * peb; alb = mix(alb, alb * 0.55, ring * 0.8); alb *= rr < R ? 1.08 : 1.0; bump *= 1.8;
    } else alb *= (1.0 - 0.25 * j) * (0.97 + 0.06 * hs(floor(g))) * (0.75 + 0.5 * grit);
    alb *= mix(vec3(0.78, 0.76, 0.72), vec3(1.0), smoothstep(0.0, 0.3, edge + (mid - 0.5) * 0.4));
  } else if (m == 6) { // cladding panels, each slightly off
    vec2 sz = vr > 0.5 ? vec2(1.8, 1.3) : vec2(1.2, 2.0), g = vUv / sz, id = floor(g);
    float j = max(ln(g.x, 0.006, fw / sz.x), ln(g.y, 0.007, fw / sz.y)), h1 = hs(id), h2 = hs(id + 7.1);
    alb *= (1.0 - 0.6 * j) * (0.92 + 0.16 * h1) * (0.9 + 0.2 * mid); bump += (vec2(h1, h2) - 0.5) * 0.06; gloss *= 0.6 + 0.8 * h2;
  } else if (m == 7) { // painted planter wall with upright vent slots
    vec2 g = vec2(fract(vUv.x / 0.75) * 0.75 - 0.375, vUv.y - 0.36), q = abs(g) - vec2(0.09, 0.17);
    float slot = 1.0 - smoothstep(-fw, fw, max(q.x, q.y)), fd = 1.0 - smoothstep(0.008, 0.025, fw);
    float j = ln(vUv.x / 1.5, 0.005, fw / 1.5);
    alb = mix(alb * (1.0 - 0.5 * j) * (0.94 + 0.12 * hs(vec2(floor(vUv.x / 1.5), 1.0))), alb * 0.22 * (1.0 + 0.5 * sin(vUv.y * 160.0) * fd) * (0.7 + 0.6 * smoothstep(-0.17, 0.17, -g.y)), slot);
  } else if (m == 18) { // ribbed fascia
    float g = vUv.x / 1.1, j = ln(g, 0.025, fw / 1.1), rib = ln(g + 0.06, 0.02, fw / 1.1);
    alb *= (1.0 - 0.55 * j + 0.25 * rib) * (0.93 + 0.14 * hs(vec2(floor(g), 3.0)));
  } else if (m == 17) { // glazing over a furnished hall
    vec3 V2 = -V; vec2 par = vec2(dot(V2, T), V2.y) / max(dot(V, N), 0.3);
    vec2 b = vUv + par * 1.6, q = vec2(abs(fract(b.x / 16.0) * 2.0 - 1.0), clamp(b.y / 4.2, 0.02, 0.98));
    vec3 room = textureLod(tLeaf, (vec2(12.0, 14.0) + 0.05 + q * vec2(3.9, 1.9)) / 16.0, clamp(log2(fw * 200.0), 0.0, 5.0)).rgb;
    room *= room;
    float mull = max(ln(vUv.x / 1.8, 0.015, fw / 1.8), ln(vUv.y / 2.7 - 0.02, 0.012, fw / 2.7));
    // After dark only points of light and a slow cycle of colour remain.
    float pts = smoothstep(0.6, 0.95, max(room.r, room.g));
    vec3 led = 0.5 + 0.5 * cos(uClock * 0.15 + vec3(0.0, 2.1, 4.2) + vUv.x * 0.05);
    vec3 night = room * (0.006 + 0.02 * vr + pts * 0.12) + led * 0.001 * (1.0 - vr);
    alb = vec3(0.015); glow = mix(room * (0.55 + 0.5 * vr), night, uGain.w) * (1.0 - mull); gloss *= (1.0 - mull) * 0.6;
  } else if (m == 14) { // vertical slats
    float fd = 1.0 - smoothstep(0.02, 0.06, fw); alb *= mix(0.8, 0.3 + 0.7 * smoothstep(0.0, 0.3, fract(vUv.x * 8.0)), fd);
  } else if (m == 13) { // planted ground under the beds
    vec2 w = vP.xz * 0.45 + (mid - 0.5) * 1.5, q = abs(fract(w) * 2.0 - 1.0); vec2 cu = (vec2(8.0, 14.0) + 0.1 + q * 1.8) / 16.0;
    vec2 gg = fw2 * 0.9 * 1.8 / 16.0;
    vec3 c = textureGrad(tLeaf, cu, vec2(gg.x, 0.0), vec2(0.0, gg.y)).rgb; float pm = textureGrad(tLeafD, cu, vec2(gg.x, 0.0), vec2(0.0, gg.y)).b;
    c *= c; float nearK = smoothstep(8.0, 26.0, length(cameraPosition - uOrigin - vP));
    alb = mix(mix(c, vec3(0.03, 0.06, 0.015) * (0.6 + c.r), pm), c * vC.rgb * 0.6, pm * vr / 255.0 * mix(0.3, 1.0, nearK)) * (0.85 + 0.3 * s.r) * mix(0.6, 1.0, nearK);
  } else if (m == 11) { alb = textureGrad(tSign, vUv, gx, gy).rgb; }
  else if (m == 12) { bump = (textureLod(tScan, vec3(vP.xz * 0.15 + uClock * 0.01, 2.0), 1.0).gb - 0.5) * 0.3; }
  vec4 occ = textureLod(tOcc, fdPlan(vP.xz + N.xz * 0.4), 0.0);
  WearIn wi = wearInput(m == 0 ? WEAR_CONCRETE : m == 3 || m == 14 ? WEAR_WOOD : m == 4 ? WEAR_STONE : m == 9 ? WEAR_METAL : m == 6 || m == 7 || m == 8 || m == 18 ? WEAR_PAINT : WEAR_NONE, vP + uOrigin, N);
  wi.indoor = 0.6; wi.zones = 0.0; wi.above = max(vP.y - occ.r * 16.0, 0.0);
  wi.walk = m == 0 ? smoothstep(0.2, 0.5, edge) : 0.0; wi.corner = m == 0 ? 1.0 - smoothstep(0.0, 0.2, edge) : 0.0;
  wi.touch = m != 0 && N.y > 0.7 ? 0.6 : 0.0;
  float rough = 1.0 - gloss * 0.8, metal = m == 9 ? 0.6 : 0.0;
  WearOut wo = wearApply(wi, alb, rough, metal);
  gloss = clamp((1.0 - rough) / 0.8, 0.0, 1.0) * wo.spec * (m == 12 || m == 17 ? 1.0 : 0.7 + 0.6 * mid);
  N = normalize(N + T * bump.x + B * bump.y + wo.tilt);
  float nl = max(dot(N, uSunL), 0.0);
  float sh = uSun.r > 0.001 && nl > 0.0 ? fdShadow(vP + N * 0.12, 0.0012) : 0.0;
  vec3 irr = fdAmbient(vP, N, ao, occ) + fdLamp(vP + N * 0.4, N, ao, occ, vec2(0.0));
  vec3 col = alb * (irr + uSun.rgb * nl * sh) * 0.3183;
  if (gloss > 0.01) {
    vec3 R = reflect(-V, N); float fr = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    vec3 envc = mix(uBounce * 0.3, uSky * 0.9, smoothstep(-0.1, 0.5, R.y)) * occ.g;
    if (m == 12) { vec2 gq = abs(fract(R.xz / max(R.y, 0.1) * 1.5) - 0.5); envc *= 0.35 * (0.7 + 0.3 * smoothstep(0.02, 0.08, min(gq.x, gq.y))); fr = min(fr, 0.5); envc += vec3(1.0, 0.7, 0.4) * uGain.x * 0.05; }
    if (m == 17) fr = max(fr, 0.12 * (1.0 - uGain.w));
    col += envc * fr * gloss * 0.3183 * 2.0 * ao + uSun.rgb * pow(max(dot(R, uSunL), 0.0), mix(8.0, 200.0, gloss)) * gloss * sh * 0.5;
    if (m == 9) col += alb * envc * 0.25 * gloss;
  }
  col += alb * emit * uGain.z + glow;
  ${OUT}
}`;

export function plantMaterial(u: Uniforms, merged = false) {
  return new THREE.ShaderMaterial({ name: 'fd-plant', defines: merged ? { FD_MERGED: 1 } : {}, uniforms: bindSharedUniforms({ ...u }), vertexShader: PLANT_V, fragmentShader: fogGlsl() + COMMON + PLANT_F, side: THREE.DoubleSide });
}
/** With `fade`, dithers in (positive) or out (negative) for crossfades. */
export function surfMaterial(u: Uniforms, fade?: { value: number }) {
  return new THREE.ShaderMaterial({ name: 'fd-surf', defines: fade ? { FD_FADE: 1 } : {}, uniforms: bindSharedUniforms({ ...u, ...wearUniforms, uFade: fade ?? { value: 1 } }), vertexShader: SURF_V, fragmentShader: fogGlsl() + wearGlsl + COMMON + SURF_F });
}
export function depthMaterial(u: Uniforms, inst: boolean) {
  return new THREE.ShaderMaterial({
    name: 'fd-depth', uniforms: { tLeaf: u.tLeaf }, side: THREE.DoubleSide,
    vertexShader: inst ? `attribute vec4 aExt, iA, iB; varying vec3 vU; void main(){ float c=cos(iB.x), s=sin(iB.x); vec3 q=position*vec3(iA.w*iB.y,iA.w,iA.w*iB.y); vU=vec3(uv,aExt.x); gl_Position=projectionMatrix*viewMatrix*vec4(iA.xyz+vec3(q.x*c+q.z*s,q.y,-q.x*s+q.z*c),1.0);}`
      : `varying vec3 vU; void main(){ vU=vec3(0.0,0.0,1.0); gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0);}`,
    fragmentShader: `uniform sampler2D tLeaf; varying vec3 vU; void main(){ if(vU.z<0.5 && texture2D(tLeaf,vU.xy).a<0.6) discard; gl_FragColor=vec4(1.0);}`,
  });
}
