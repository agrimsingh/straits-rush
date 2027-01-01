// One opaque shader and one clear-glass shader for the whole building.
import type * as THREE from 'three';
import { extendUber, surface, type Surface, type SurfaceSpec } from '../../_kit/kit';
import { withAtlas } from '../fullerton-mat/atlas';
import { ORIGIN, oneF } from '../plan';
import { DROP, DRUM, L, MODULE, RIDGE_O } from './layout';

const f = (v: number) => v.toFixed(4);
export const WARM = 0xffe8d0;

const COMMON = /* glsl */ `
// Building coordinates: x = s, y = height, z = o.
vec3 ofQ(vec3 w) {
  vec2 d = w.xz - vec2(${f(oneF.o[0] + ORIGIN[0])}, ${f(oneF.o[1] + ORIGIN[2])});
  return vec3(dot(d, vec2(${f(oneF.d[0])}, ${f(oneF.d[1])})), w.y - ${f(ORIGIN[1])}, dot(d, vec2(${f(oneF.n[0])}, ${f(oneF.n[1])})));
}
vec3 ofN(vec3 n) { return vec3(dot(n.xz, vec2(${f(oneF.d[0])}, ${f(oneF.d[1])})), n.y, dot(n.xz, vec2(${f(oneF.n[0])}, ${f(oneF.n[1])}))); }
float ofLine(float x, float per, float hw, float px) {
  float d = abs(fract(x / per + 0.5) - 0.5) * per, w = max(hw, px * 0.5);
  return (1.0 - smoothstep(w - px * 0.5, w + px * 0.5, d)) * (hw / w);
}
float ofBox(float x, float a, float b, float e) { return smoothstep(a - e, a + e, x) * (1.0 - smoothstep(b - e, b + e, x)); }
// Authored light in display units, so it holds under the game's exposure.
float ofK() {
#ifdef SR_LIT
  return srBound ? 1.25 / max(srExposure, 0.4) : 1.0;
#else
  return 0.8;
#endif
}
// Share of the reflection still left to invention where local probes do not reach.
float ofFake() {
#if defined(SR_BAKE_API) && defined(SR_LIT)
  return 1.0 - srProbeCover(vLmWorld);
#else
  return 1.0;
#endif
}
// Without probes, break the even sky reflection with a loose skyline and tree line.
float ofSkyline(vec3 rw) {
  float az = atan(rw.z, rw.x) * 9.0, id = floor(az);
  float top = 0.08 + 0.5 * lmH(vec2(id, 3.0)) * lmH(vec2(floor(az / 3.0), 8.0)) * 1.6;
  float tower = (1.0 - smoothstep(top - 0.02, top + 0.02, rw.y)) * step(0.15, fract(az));
  float trees = 1.0 - smoothstep(0.02, 0.1 + 0.06 * lmN(vec2(az * 3.0, 1.0)), rw.y);
  return mix(1.0, 0.55, tower) * mix(1.0, 0.5, trees);
}
// Fine vertical run-off, 0..1.
float ofRun(float x, float seed) {
  return smoothstep(0.45, 0.85, lmN(vec2(x * 7.0, seed)) * 0.65 + lmN(vec2(x * 19.0, seed + 4.0)) * 0.35);
}
const vec3 OF_WARM = vec3(1.0, 0.86, 0.72);
const vec3 OF_WHITE = vec3(1.0, 0.97, 0.94);
const vec3 OF_COOL = vec3(0.84, 1.0, 1.06);
const vec3 OF_GOLD = vec3(1.0, 0.74, 0.46);
// Upper rooms are lit cool white, with an occasional warmer one.
vec3 ofUpper(float s) { return mix(OF_COOL, mix(OF_COOL, OF_WARM, 0.5), step(0.8, lmH(vec2(floor(s / 24.0 + 0.3), 4.0)))); }

// Enclosure under the passage soffit and inside the drop-off.
float ofCover(vec3 q) {
  float p = ofBox(q.x, ${f(-L.pass - 0.3)}, ${f(L.pass + 0.3)}, 0.3) * ofBox(q.z, -6.0, 11.0, 5.0) * (1.0 - smoothstep(10.6, 11.0, q.y));
  float d = ofBox(q.x, ${f(DROP.s0 - 0.2)}, ${f(DROP.s1 + 0.2)}, 0.2) * ofBox(q.z, ${f(L.clad + 1.5)}, ${f(DROP.back + 0.3)}, 1.5) * (1.0 - smoothstep(4.9, 5.2, q.y));
  float a = ofBox(q.z, ${f(L.shopE - 0.3)}, ${f(L.glassE - 0.8)}, 1.0) * (1.0 - smoothstep(3.6, 3.8, q.y)) * ofBox(q.x, -96.0, 56.0, 1.0);
  return max(max(p, d), a * 0.6);
}
// Approximate night irradiance for unbaked trim and for the fallback look.
vec3 ofLight(vec3 q, vec3 n) {
  float ax = abs(q.x);
  float pass = (1.0 - smoothstep(${f(L.pass)}, ${f(L.pass + 2.5)}, ax)) * ofBox(q.z, -13.0, 18.0, 3.0) * (1.0 - smoothstep(10.8, 11.2, q.y));
  vec2 c = vec2(fract(q.x / 3.6 + 0.5) - 0.5, fract(q.z / 3.6 + 0.5) - 0.5) * 3.6;
  float pool = exp(-dot(c, c) / 1.6);
  vec3 l = OF_WHITE * pass * (0.25 + 0.5 * pool) * (0.75 + 0.35 * n.y);
  float drop = ofBox(q.x, ${f(DROP.s0)}, ${f(DROP.s1)}, 1.0) * ofBox(q.z, ${f(L.clad + 0.5)}, ${f(DROP.back + 0.5)}, 1.0) * (1.0 - smoothstep(4.9, 5.3, q.y));
  l += OF_WHITE * drop * (0.3 + 0.6 * pool);
  // Bay terraces.
  float bay = ofBox(q.z, ${f(L.shopE)}, ${f(L.terrace)}, 1.5) * ofBox(q.x, -98.0, 64.0, 3.0) * (1.0 - smoothstep(3.4, 4.6, q.y));
  float lamp = 0.45 + 0.3 * cos(q.x * 1.4);
  l += mix(OF_WARM, OF_WHITE, step(0.5, fract(floor(q.x / 5.0) * 0.5 + 0.1))) * bay * lamp * (1.45 - 0.55 * smoothstep(${f(L.shopE)}, ${f(L.terrace)}, q.z)) * (0.8 + 0.3 * n.y);
  // Road side: a broad wash with soft pools under the eave.
  float road = ofBox(q.z, -13.5, ${f(L.glassW + 0.3)}, 1.0) * ofBox(q.x, -92.0, 58.0, 3.0);
  float r = (fract(q.x / 9.0) - 0.5) * 9.0;
  l += OF_WHITE * road * (0.2 + 0.3 * exp(-r * r / 10.0) * smoothstep(0.0, 7.0, q.y)) * (1.0 - smoothstep(0.2, 0.8, n.y));
  // Ends.
  float ends = max(smoothstep(-90.0, -96.0, q.x), smoothstep(55.0, 60.0, q.x)) * (1.0 - smoothstep(3.6, 5.0, q.y));
  l += OF_WHITE * ends * (0.2 + 0.35 * pool);
  // Roof terrace.
  vec2 e = (q.xz - vec2(${f(DRUM.s)}, ${f(DRUM.o)})) / vec2(${f(DRUM.rs)}, ${f(DRUM.ro)});
  float deck = (1.0 - smoothstep(0.95, 1.15, length(e))) * smoothstep(${f(DRUM.deck - 0.2)}, ${f(DRUM.deck + 0.2)}, q.y);
  l += OF_WARM * deck * (0.12 + 0.4 * exp(-max(q.y - ${f(DRUM.deck)}, 0.0) / 1.5));
  return l + vec3(0.02, 0.02, 0.024);
}
`;

// Roof-edge strips carry 100 + their signed half width in phase and widen with distance so they stay continuous.
const VERT = /* glsl */ `
#ifndef USE_INSTANCING
if (lmInfo.z > 50.0) {
  float hw = lmInfo.z - 100.0;
  vec3 toEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - transformed;
  float dist = max(length(toEye), 1.0);
  float grow = max(0.0, dist * 0.00055 - abs(hw)) * smoothstep(0.1, 0.5, uLmNight);
  transformed.y += sign(hw) * grow;
  transformed += toEye / dist * min(grow * 2.0, 1.0);
}
#endif
`;

const CODE = /* glsl */ `
int role = int(lmU0.x + 0.5);
vec3 q = ofQ(vLmWorld), n = ofN(lmWorldN);
float px = max(lmMetre, 1e-4);
vec3 col = diffuseColor.rgb;
vec2 bump = vec2(0.0);
float K = ofK();
float night = uLmNight * uLmGlow * K;
float day = (1.0 - uLmNight) * K;
vec3 irr = vec3(0.0);
vec3 emit = vec3(0.0), glow = vec3(0.0), wash = vec3(0.0);
float indoor = lmU1.x;
float glassK = 0.0;
vec2 uv = vLmUv;

if (role == 1) {
  // Composite cladding. lmU0.y = joint pitch (0 = none), lmU0.z = 1 draws the full coursing for distant LODs.
  // Run-off streaks hanging from the coping (phase holds its height) and, more faintly, from each joint.
  float along = q.x + q.z;
  float course = floor(q.y / 1.2), fy0 = max(fract(q.y / 1.2) * 1.2 - ${f(MODULE.reveal / 2)}, 0.0), below = max(1.2 - ${f(MODULE.reveal)} - fy0, 0.0);
  float near = 1.0 - smoothstep(0.03, 0.12, px);
  float patchy = smoothstep(0.35, 0.75, lmN(vec2(along * 0.45, course * 3.0 + 1.0)));
  float streak = mix(0.3, ofRun(along, course * 7.0), near) * patchy * exp(-below / 0.5) * 0.8;
  if (vLmInfo.z > 0.5) {
    float fall = max(vLmInfo.z - q.y, 0.0);
    float src = smoothstep(0.4, 0.8, lmN(vec2(along * 0.6, 5.0)));
    streak += mix(0.3, ofRun(along, 11.0), near) * src * exp(-fall / (0.7 + 1.8 * lmN(vec2(along * 2.0, 2.0)))) * 1.3;
  }
  streak = min(streak, 1.0) * lmVert;
  col *= mix(vec3(1.0), vec3(0.74, 0.73, 0.7), streak);
  // Splash grime at the foot of the wall and dirt settled on each course.
  float foot = 1.0 - smoothstep(0.0, 0.8 + 0.4 * lmN(vec2(along * 1.5, 0.0)), q.y);
  float silt = (1.0 - smoothstep(0.0, 0.3, fy0)) * lmVert * (0.5 + 0.5 * lmN(vec2(along * 1.1, course)));
  col *= mix(vec3(1.0), vec3(0.72, 0.7, 0.66), foot * 0.8);
  col *= 1.0 - 0.08 * silt;
  // Each cassette weathers and sits a little differently.
  vec2 cas = vec2(floor(along / 1.55), course);
  float cr = lmH(cas + 2.0);
  roughnessFactor += (cr - 0.5) * 0.14 + streak * 0.15 + foot * 0.15;
  vec2 cf = vec2(fract(along / 1.55), fy0 / 1.2) - 0.5;
  bump += ((vec2(cr, lmH(cas + 6.0)) - 0.5) * 0.05 + cf * 0.06) * lmVert * (1.0 - smoothstep(0.05, 0.2, px));
  // Rolled edges of the cassettes.
  float bev = 1.0 - smoothstep(0.01, 0.04, px);
  bump.y += (smoothstep(0.07, 0.02, below) - smoothstep(0.07, 0.02, fy0)) * 0.5 * bev * lmVert;
#if LM_TIER >= 2
  // Scuffs at hand height and faint chalking of the coating.
  float scuff = smoothstep(0.62, 0.8, lmN(vec2(along * 2.0, q.y * 30.0))) * ofBox(q.y, 0.5, 1.5, 0.3) * lmFineK;
  float chalk = lmN(vec2(along * 0.9, q.y * 0.7) + cr * 9.0);
  col *= 1.0 - 0.1 * scuff;
  col = mix(col, col * vec3(1.03, 1.02, 1.0), chalk);
  roughnessFactor += (chalk - 0.5) * 0.12 + scuff * 0.2;
#endif
#if LM_TIER >= 3
  // Dirt caught in the vertical joints and fixings at the cassette corners.
  float jx = abs(fract(along / 1.5 + 0.5) - 0.5) * 1.5;
  col *= 1.0 - 0.1 * (1.0 - smoothstep(0.0, 0.12, jx)) * lmVert * bev;
  vec2 fx2 = vec2(jx - 0.07, min(fy0, below) - 0.08);
  float rivet = (1.0 - smoothstep(0.008, 0.012 + px, length(fx2))) * lmVert * (1.0 - smoothstep(0.005, 0.02, px));
  col *= 1.0 - 0.35 * rivet;
  roughnessFactor += (lmN(vec2(along * 14.0, q.y * 14.0)) - 0.5) * 0.08 * lmFineK;
#endif
  if (lmU0.z > 0.5) {
    float row = floor(uv.y / 1.2), fy = fract(uv.y / 1.2) * 1.2;
    float alt = mod(row, 2.0);
    const float P = ${f(MODULE.pitch)}, R = ${f(MODULE.reveal / 2)}, G = ${f(MODULE.gap / 2)};
    float cell = floor(uv.x / P), fx = fract(uv.x / P) * P, k = mod(cell, 5.0);
    float joint = ofLine(uv.y, 1.2, R, px);
    joint = max(joint, ofLine(uv.x, P, G, px) * alt);
    float vent = step(0.0, cell) * (abs(k - 1.0) < 0.5 || abs(k - 3.0) < 0.5 ? 1.0 : 0.0) * alt * step(row, 4.0);
    vent *= ofBox(fx, G, P - G, px) * ofBox(fy, R, 1.2 - R, px);
    col *= 1.0 - 0.72 * joint;
    float slat = max(ofLine(uv.y, 0.135, 0.035, px), 1.0 - smoothstep(0.05, 0.05 + px, abs(fx - P * 0.5)));
    col = mix(col, vec3(0.01) + vec3(0.05) * slat, vent);
    bump.y += (ofLine(uv.y - R, 1.2, 0.03, px) - ofLine(uv.y + R, 1.2, 0.03, px)) * 0.6;
    col *= 0.96 + 0.08 * lmH(vec2(floor(uv.x / 1.5), row));
  } else if (lmU0.y > 0.0) {
    float j = ofLine(uv.x, lmU0.y, 0.008, px);
    col *= (1.0 - 0.4 * j) * (0.97 + 0.06 * lmH(vec2(floor(uv.x / lmU0.y), floor(uv.y / 1.2 + 0.01))));
  }
} else if (role == 2) {
  // Standing-seam roof: seams run down the slope.
  float per = 0.6;
  float seam = ofLine(q.x, per, 0.025, px);
  float id = floor(q.x / per);
  float aa = 1.0 - smoothstep(0.1, 0.4, px);
  col *= (1.0 - 0.3 * seam) * (1.0 + (lmH(vec2(id, 1.0)) - 0.5) * 0.08 * aa);
  float fx = fract(q.x / per);
  bump.x += (smoothstep(0.9, 1.0, fx) - smoothstep(0.1, 0.0, fx)) * 0.7 * aa;
  float lap = ofLine(q.z + lmH(vec2(floor(id / 6.0), 2.0)) * 4.0, 7.0, 0.02, px);
  col *= 1.0 - 0.15 * lap;
  col *= 0.93 + 0.12 * lmN(vec2(q.x * 0.8, q.z * 0.12));
  roughnessFactor += (lmH(vec2(id, 5.0)) - 0.5) * 0.14 * aa;
  // Silt washed toward the eaves.
  float down = clamp(abs(q.z - ${f(RIDGE_O)}) / 14.0, 0.0, 1.0);
  col *= mix(vec3(1.0), vec3(0.8, 0.78, 0.74), down * down * (0.4 + 0.6 * lmN(vec2(q.x * 1.6, 4.0))));
  // Soft wash spilling inward from the lit eaves; phase carries the distance to the leading edge.
  float eave = min(q.z - ${f(L.roofW)}, ${f(L.roofE)} - q.z);
  float edgeD = max(min(eave, vLmInfo.z > 0.0 ? vLmInfo.z : 99.0), 0.0);
  wash = OF_GOLD * exp(-edgeD / 1.3) * 1.3;
} else if (role == 3) {
  // Panel joints on soffits and fascias.
  vec2 cell = lmU0.yz;
  float j = max(ofLine(uv.x, cell.x, 0.012, px), ofLine(uv.y, cell.y, 0.012, px));
  float r = lmH(floor(uv / cell) + 0.5);
  col *= (1.0 - 0.5 * j) * (0.95 + 0.1 * r);
  roughnessFactor += (r - 0.5) * 0.14;
  // Weathering on exposed fascias and piers.
  float wa = q.x + q.z;
  float wr = ofRun(wa, 21.0) * smoothstep(0.4, 0.8, lmN(vec2(wa * 0.5, floor(q.y / 3.0)))) * lmVert * (1.0 - smoothstep(0.03, 0.12, px));
  col *= 1.0 - 0.14 * wr;
  col *= mix(0.8, 1.0, smoothstep(0.0, 0.7, q.y));
  roughnessFactor += wr * 0.12;
#if LM_TIER >= 2
  bump += (vec2(r, lmH(floor(uv / cell) + 4.5)) - 0.5) * 0.05;
#endif
  if (lmU0.w > 0.0) {
    // Distant LODs: downlights drawn into the panels.
    vec2 c = (fract(uv / (cell * 2.0)) - 0.5) * cell * 2.0;
    float d = length(c);
    glow += OF_WHITE * (1.0 - smoothstep(0.12, 0.16 + px, d)) * 3.0 * min(1.0, 0.3 / px);
    irr += OF_WHITE * exp(-d * 1.5) * 1.5;
  }
  // Spill of the strip onto its fascia, falling off quickly.
  if (lmU1.z > 0.0) glow += col * OF_GOLD * lmU1.z * exp(-max(uv.y - 0.1, 0.0) / 0.3);
} else if (role == 4 && FM_SKIP) {
  // The baked pass draws this glazing; only the mullion cover is needed.
  glassK = 1.0;
  if (lmU1.y > 0.5 && lmU1.y < 1.5) glassK = 1.0 - max(max(ofLine(uv.x, 2.4, 0.05, px), ofLine(q.y - 0.6, 1.2, 0.045, px)), ofBox(q.y, lmU1.z, lmU1.z + 1.2, px) * step(0.1, lmU1.z));
  ofGlass = glassK;
} else if (role == 4) {
  // Opaque curtain glazing with an interior-mapped room. lmU0.y = floor, z = ceiling, w = lit share.
  // phase = room seed. lmU1.y = 1 draws mullions.
  vec3 V = normalize(vViewPosition);
  vec3 upV = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
  vec3 tgV = normalize(cross(upV, lmN0) + 1e-5);
  vec3 rd = vec3(dot(-V, tgV), dot(-V, upV), max(dot(V, lmN0), 0.15));
  float fl = lmU0.y, ce = lmU0.z, W = 8.0, D = 7.0;
  bool upper = abs(fl - ${f(L.slab)}) < 0.1;
  // Tall glazing is split into storeys.
  float storeys = max(1.0, floor((ce - fl) / 3.4 + 0.3)), sh = (ce - fl) / storeys;
  float st = clamp(floor((q.y - fl) / sh), 0.0, storeys - 1.0);
  fl += st * sh; ce = fl + sh;
  float id = floor(uv.x / W);
  vec2 key = vec2(id, floor(vLmInfo.z * 10.0) + fl);
  float r1 = lmH(key), r2 = lmH(key + 7.3);
  vec3 size = vec3(W, ce - fl, D);
  vec3 p = vec3(fract(uv.x / W), clamp((q.y - fl) / size.y, 0.002, 0.998), 0.0);
  vec3 d = rd / size;
  vec3 tw = max((step(0.0, d) - p) / (d + 1e-5), 0.0);
  float t = min(tw.x, min(tw.y, tw.z));
  vec3 h = (p + d * t) * size;
  vec3 wallC = mix(vec3(0.72, 0.66, 0.58), vec3(0.62, 0.64, 0.62), step(0.6, r2));
  if (upper) wallC = mix(vec3(0.76, 0.75, 0.72), vec3(0.6, 0.66, 0.66), r2);
  vec3 c;
  if (tw.y <= tw.x && tw.y <= tw.z) {
    if (d.y > 0.0) {
      vec2 g = (fract(h.xz / vec2(2.25, 2.6)) - 0.5) * vec2(2.25, 2.6);
      c = wallC * 0.22 + vec3(6.0) * (1.0 - smoothstep(0.08, 0.18, length(g)));
      c += wallC * 0.5 * exp(-length(g) * 1.6);
      // Upper floors have pale ceilings with linear fittings.
      if (upper) c = wallC * (0.55 + 0.3 * cos(h.z * 2.4)) * (1.0 - 0.6 * step(abs(fract(h.x / 4.0) - 0.5), 0.04)) + vec3(2.5) * step(abs(g.y), 0.07) * step(abs(g.x), 0.8);
    } else c = vec3(0.3, 0.22, 0.16) * (0.8 + 0.3 * lmN(h.xz * vec2(1.0, 6.0)));
  } else if (tw.z <= tw.x) {
    float wash = 0.18 + 1.1 * pow(0.5 + 0.5 * cos(h.x * 2.6), 4.0) * smoothstep(0.0, size.y, h.y);
    c = wallC * (upper ? 0.45 + 0.8 * wash : wash);
    float bar = ofBox(h.x, 1.5, 7.5, 0.05) * step(upper ? 0.55 : 0.35, r1);
    c = mix(c, vec3(0.9, 0.7, 0.45) * (0.4 + 1.2 * lmN(h.xy * vec2(9.0, 5.0))) * ofBox(fract(h.y / 0.45), 0.1, 0.8, 0.05), bar * ofBox(h.y, 1.3, 2.6, 0.03));
    c *= 1.0 - 0.6 * bar * step(h.y, 1.05);
    if (upper) {
      // Doorways and framed pictures.
      float dx = fract(h.x / 4.0 + r1) * 4.0;
      c *= 1.0 - 0.65 * ofBox(dx, 0.6, 1.6, 0.03) * step(h.y, 2.3) * step(0.4, r2);
      c = mix(c, vec3(0.3, 0.32, 0.3) * (0.6 + lmN(h.xy * 3.0)), ofBox(dx, 2.2, 3.4, 0.03) * ofBox(h.y, 1.2, 2.1, 0.03) * step(r1, 0.7));
    }
  } else c = wallC * ((upper ? 0.4 : 0.12) + 0.35 * h.y / size.y) * (0.6 + 0.6 * pow(0.5 + 0.5 * cos(h.z * 2.6), 3.0));
  c *= 1.0 - (upper ? 0.4 : 0.5) * h.z / D;
  // Furniture and pendants on two nearer planes.
  // Counted up: a countdown here slows every pixel of this material, even while the branch is skipped.
  for (int layer = 0; layer < 2; layer++) {
    int i = 1 - layer;
    float dep = i == 0 ? 2.2 : 4.8, tt = dep / rd.z;
    if (tt < t) {
      vec2 m = vec2(uv.x, q.y - fl) + rd.xy * tt;
      float ci = floor(m.x / 2.4), fx = (fract(m.x / 2.4) - 0.5) * 2.4;
      float rr = lmH(vec2(ci, float(i) + fl));
      float ax = abs(fx);
      float furn = max(step(ax, 0.55) * step(abs(m.y - 0.76), 0.04), step(abs(ax - 0.8), 0.16) * step(m.y, 0.9) * step(0.4, m.y));
      furn = max(furn, step(ax, 0.05) * step(m.y, 0.76));
      c = mix(c, vec3(0.08, 0.06, 0.05), furn * step(0.25, rr));
      if (upper) {
        // Seated figures and a column near the glass.
        vec2 hd = vec2(ax - 0.8, m.y - 1.12);
        float fig = max(step(length(hd), 0.11), step(abs(hd.x), 0.2) * step(m.y, 1.02) * step(0.6, m.y));
        c = mix(c, vec3(0.1, 0.1, 0.11), fig * step(0.55, rr) * step(0.0, fx + (fract(rr * 9.0) - 0.5) * 3.0));
        float post = step(abs(fract(m.x / 8.0 + float(i) * 0.4) - 0.5) * 8.0, 0.22);
        float screen = step(m.y, 1.3) * step(0.78, lmH(vec2(floor(m.x / 4.0), float(i) + 3.0))) * step(0.3, fract(m.x / 0.2));
        c = mix(c, vec3(0.14, 0.13, 0.12), max(post, screen));
      }
      float pd = length(vec2(fx, m.y - 2.2));
      c += (upper ? vec3(3.0) : vec3(4.0, 3.4, 2.8)) * (1.0 - smoothstep(0.1, 0.16, pd)) * step(0.4, rr) + 0.25 * exp(-pd * 2.0) * step(0.4, rr);
    }
  }
#if LM_TIER >= 2
  // A nearer plane: partitions and sheer curtains drawn to one side.
  float tt = 0.7 / rd.z;
  if (tt < t) {
    vec2 m = vec2(uv.x, q.y - fl) + rd.xy * tt;
    float ci = floor(m.x / 4.0), fx = fract(m.x / 4.0) * 4.0, rr = lmH(vec2(ci, fl + 17.0));
    float fold = 0.75 + 0.25 * sin(fx * 28.0);
    float sheer = step(0.6, rr) * step(lmU0.w, 1.0) * step(fx, 0.5 + 1.2 * fract(rr * 7.0));
    c = mix(c, vec3(0.45, 0.43, 0.4) * (upper ? 1.8 : 1.0) * fold, sheer * 0.5);
    if (upper) {
      // Tall plants and a low banquette against the glass.
      float px2 = fx - 3.0, py = m.y - 1.1;
      float leaf = step(abs(px2), 0.45 * sin(clamp(py / 1.3, 0.0, 1.0) * 3.14) * (0.6 + 0.6 * lmN(m * 7.0))) * step(0.0, py);
      leaf = max(leaf, step(abs(px2), 0.2) * step(m.y, 0.6)) * step(0.45, fract(rr * 13.0));
      leaf = max(leaf, step(abs(px2), 0.03) * step(m.y, 1.2) * step(0.45, fract(rr * 13.0)));
      c = mix(c, vec3(0.07, 0.1, 0.06), leaf);
      c = mix(c, vec3(0.16, 0.15, 0.14), step(m.y, 0.95) * step(0.3, rr) * step(rr, 0.6) * step(fx, 3.2));
    }
    float part = step(rr, 0.3) * step(abs(fx - 2.0), 0.9) * step(m.y, 1.5) * step(0.5, fract(fx / 0.16));
    c = mix(c, vec3(0.16, 0.11, 0.07), part);
  }
#endif
#if LM_TIER >= 3
  // A third row of tables and a column in the middle of the room.
  float tm = 3.5 / rd.z;
  if (tm < t) {
    vec2 m = vec2(uv.x, q.y - fl) + rd.xy * tm;
    float fx = abs(fract(m.x / 8.0) - 0.5) * 8.0, gx = abs(fract(m.x / 2.0 + 0.3) - 0.5) * 2.0;
    c = mix(c, wallC * (0.15 + 0.3 * m.y / size.y), step(fx, 0.25) * step(0.5, r1));
    float tab = max(step(gx, 0.4) * step(abs(m.y - 0.75), 0.03), max(step(gx, 0.04) * step(m.y, 0.75), step(abs(gx - 0.62), 0.12) * step(m.y, 0.95)));
    c = mix(c, vec3(0.1, 0.075, 0.06), tab * step(0.3, r2));
  }
#endif
  float on = step(1.0 - lmU0.w, lmH(key + 3.1)) * (lmU0.w > 1.0 ? 0.85 : 0.45 + 0.5 * r1) * vLmInfo.y;
  vec3 tint = mix(OF_WARM, OF_WHITE, r2 * 0.7);
  if (upper) {
    // Whole tenancies switch together, three bays at a time, and the top storey is mostly dark.
    vec2 run = vec2(floor(uv.x / (W * 3.0) + 0.3), fl);
    float lit = max(step(1.0 - lmU0.w, lmH(run + 3.1)) * step(0.12, lmH(key + 3.1)), step(1.0, lmU0.w));
    lit *= st > 0.5 ? step(0.75, lmH(run + 8.0)) : 1.0;
    on = lit * (0.6 + 0.6 * r1) * vLmInfo.y * mix(1.2, 0.95, smoothstep(0.08, 0.3, px));
    tint = ofUpper(q.x);
  }
  // Per-pane tilt so reflections break up.
  vec2 pane = floor(vec2(uv.x / 2.4, q.y / 1.2));
  float pr = lmH(pane);
  float far = smoothstep(0.15, 0.6, px);
  // Each pane is tilted and slightly bowed, so reflections kink at the mullions.
  vec2 pf = vec2(fract(uv.x / 2.4), fract(q.y / 1.2)) - 0.5;
  bump = ((vec2(pr, lmH(pane + 9.1)) - 0.5) * 0.03 + pf * (0.02 + 0.03 * pr)) * (1.0 - far);
  // Dust and dried rain along the lower edge of each pane.
  float dust = (1.0 - smoothstep(-0.5, -0.25, pf.y)) * lmN(vec2(uv.x * 6.0, pane.y)) * (1.0 - far);
  roughnessFactor += dust * 0.12 + pr * 0.03;
#if LM_TIER >= 2
  bump += (vec2(lmN(uv * vec2(1.5, 5.0)), lmN(uv * vec2(1.5, 5.0) + 7.0)) - 0.5) * 0.012 * (1.0 - far);
  roughnessFactor += ofRun(uv.x, pane.y) * 0.05 * lmFineK;
#endif
  c = mix(c, vec3(upper ? 0.6 : 0.3), far);
  on = mix(on, min(lmU0.w, 1.0) * 0.8 * vLmInfo.y, far * (upper ? 0.4 : 0.7));
  col = vLmColor.rgb * (0.92 + 0.16 * pr);
  // Blinds drawn partway in some rooms.
  float blind = step(upper ? 0.88 : 0.75, r2) * step(lmU0.w, 1.0) * step(size.y * (0.35 + 0.4 * fract(r1 * 5.0)), q.y - fl);
  c = mix(c, vec3(upper ? 0.6 : 0.28) * (0.94 + 0.06 * sin(uv.x * 20.0) * (1.0 - far)), blind);
  glow += min(c, vec3(4.0)) * tint * (on * 0.7 + 0.004);
  // Daylight falling off into the room, plus a few lamps left on.
  float depthK = 1.0 - 0.6 * clamp(h.z / D, 0.0, 1.0);
  vec3 lit = (min(c, vec3(0.8)) * (upper ? 0.28 : 0.6) + wallC * 0.06 * (1.0 - blind)) * depthK;
  lit = mix(lit, vec3(0.14), far);
  totalEmissiveRadiance += lit * vec3(0.82, 0.96, 1.0) * 0.15 * lmU1.w * (0.7 + 0.6 * r1) * day;
  glassK = 1.0;
  if (lmU1.y > 1.5) {
    // Farthest LOD: a dim warm band at ground level and broken runs of lit upper rooms.
    float run = step(1.0 - lmU0.w, lmH(vec2(floor(uv.x / 24.0 + 0.3), lmU0.y) + 3.1)) * step(q.y, 7.2) * (0.5 + lmH(vec2(floor(uv.x / 8.0), 2.0))) * (1.0 - 0.6 * ofLine(uv.x, 2.7, 0.3, px));
    glow = (lmU0.y < 1.0 ? OF_WARM * 0.24 : upper ? ofUpper(q.x) * (0.03 + 0.11 * run) : OF_WARM * 0.05) * (0.7 + 0.6 * lmN(vec2(uv.x * 0.15, 1.0)));
  } else if (lmU1.y > 0.5) {
    float m = max(ofLine(uv.x, 2.4, 0.05, px), ofLine(q.y - 0.6, 1.2, 0.045, px));
    float sp = ofBox(q.y, lmU1.z, lmU1.z + 1.2, px) * step(0.1, lmU1.z);
    col = mix(col, vec3(0.03, 0.036, 0.04), sp);
    col = mix(col, vec3(0.45, 0.47, 0.48), m);
    metalnessFactor = mix(metalnessFactor, 0.4, m);
    roughnessFactor = mix(roughnessFactor, 0.4, max(m, sp * 0.4));
    glassK = 1.0 - max(m, sp);
    glow *= glassK;
    totalEmissiveRadiance *= glassK;
    irr += ofLight(q, n) * m * 0.5;
  }
  ofGlass = glassK;
} else if (role == 5) {
  // Lamp.
  glow += (lmU0.w > 0.5 && q.y > 3.9 ? ofUpper(q.x) : t2.rgb) * lmU0.y * vLmInfo.y;
  if (lmU0.w < -0.5) glow *= 0.45 + 0.9 * smoothstep(-0.9, 0.2, -abs(n.y)) * (0.75 + 0.25 * ofLine(q.y, 0.05, 0.015, px));
  totalEmissiveRadiance += t2.rgb * lmU0.z * max(vLmInfo.y, 0.3) * day * (q.y > 3.9 && q.y < 11.0 ? 0.5 : 1.0);
} else if (role == 6) {
  // Louvre drawn in shading.
  float per = lmU0.y, fy = fract(uv.y / per);
  float aa = 1.0 - smoothstep(per * 0.3, per, px);
  col *= mix(0.6, mix(0.25, 1.1, smoothstep(0.3, 0.6, fy)), aa);
  bump.y += 0.6 * aa;
} else if (role == 7) {
  // Granite paving with scattered darker slabs.
  vec2 cell = vec2(0.9, 0.6);
  vec2 g = q.xz / cell; g.x += mod(floor(g.y), 2.0) * 0.5;
  vec2 id = floor(g), fg = fract(g);
  float r = lmH(id);
  float j = max(ofLine(g.x * cell.x, cell.x, 0.006, px), ofLine(g.y * cell.y, cell.y, 0.006, px));
  col *= (0.9 + 0.16 * r) * (r > 0.93 ? 0.78 : 1.0) * (1.0 - 0.35 * j);
  roughnessFactor += (r - 0.5) * 0.15;
  // The walked middle of the passage is worn smoother; dirt gathers toward the walls.
  float worn = 1.0 - smoothstep(2.0, 7.0, abs(q.x) + lmN(q.xz * 0.4) * 2.0);
  roughnessFactor -= worn * 0.15;
  col *= mix(0.86, 1.02, worn);
#if LM_TIER >= 3
  // Chamfered slab edges and dark spots of old gum.
  vec2 ed = min(fg, 1.0 - fg) * cell;
  float ch = 1.0 - smoothstep(0.01, 0.03, px);
  bump += (step(0.5, fg) * 2.0 - 1.0) * (1.0 - smoothstep(0.005, 0.02, ed)) * 0.5 * ch;
  vec2 sp = q.xz / 0.7, sid = floor(sp);
  vec2 off = (fract(sp) - 0.2 - 0.6 * vec2(lmH(sid + 1.0), lmH(sid + 2.0))) * 0.7;
  col *= 1.0 - 0.3 * step(0.8, lmH(sid + 3.0)) * (1.0 - smoothstep(0.015, 0.025 + px, length(off))) * ch;
#endif
} else if (role == 9) {
  // Back-bar shelving and display goods.
  vec2 g = uv / vec2(0.11, 0.42);
  vec2 id = floor(g), fg = fract(g);
  float r = lmH(id + floor(q.x));
  float hgt = 0.45 + 0.4 * r;
  float item = step(abs(fg.x - 0.5), fg.y > hgt * 0.7 ? 0.14 : 0.36) * step(fg.y, hgt) * step(0.15, lmH(id + 4.0));
  float pick = lmH(floor(id / vec2(4.0, 1.0)) + floor(q.x));
  vec3 ic = pick < 0.35 ? vec3(0.32, 0.15, 0.05) : pick < 0.6 ? vec3(0.08, 0.13, 0.07) : pick < 0.8 ? vec3(0.36, 0.33, 0.27) : vec3(0.16, 0.05, 0.04);
  ic = mix(ic, vec3(0.5, 0.45, 0.36), ofBox(fg.y, 0.15, 0.35, 0.02) * 0.6) * (0.75 + 0.5 * r);
  float aa = 1.0 - smoothstep(0.03, 0.1, px);
  col = mix(vec3(0.2, 0.14, 0.09), mix(vec3(0.12, 0.08, 0.05), ic, item), aa);
  float shelf = exp(-(1.0 - fg.y) * 3.0);
  glow += (col * 0.9 + 0.01) * (q.y > 3.9 ? ofUpper(q.x) : OF_WARM) * (0.25 + 1.0 * shelf) * vLmInfo.y;
  totalEmissiveRadiance += col * OF_WARM * (0.4 + shelf) * 0.25 * day * lmU1.y;
} else if (role == 10) {
  // Deck boards.
  float id = floor(uv.y / 0.14);
  col *= (0.85 + 0.3 * lmH(vec2(id, floor(uv.x / 2.4 + lmH(vec2(id, 1.0)))))) * (1.0 - 0.5 * ofLine(uv.y, 0.14, 0.006, px));
#if LM_TIER >= 3
  // Grain along each board and a sheen that differs from board to board.
  col *= 0.93 + 0.14 * mix(0.5, lmN(vec2(uv.x * 1.5 + id * 3.0, uv.y * 60.0)), lmFineK);
  roughnessFactor += (lmH(vec2(id, 8.0)) - 0.5) * 0.2;
#endif
} else if (role == 11) {
  // Fabric: soft folds.
  col *= 0.9 + 0.1 * sin(uv.x * 5.0 + lmN(uv * 2.0) * 2.0);
  // Sun-faded and rain-marked canvas.
  col = mix(col, vec3(dot(col, vec3(0.33))) * 1.1, 0.15 + 0.15 * lmN(uv * 0.7));
  col *= 1.0 - 0.12 * ofRun(uv.x, 3.0) * (1.0 - smoothstep(0.03, 0.1, px));
} else if (role == 13) {
  // Concrete and asphalt of the drop-off: formwork joints on walls, tyre tracks on the floor.
  if (lmVert > 0.5) {
    float j = max(ofLine(uv.x, 2.4, 0.008, px), ofLine(uv.y, 1.2, 0.008, px));
    col *= (1.0 - 0.3 * j) * mix(0.75, 1.0, smoothstep(0.0, 1.0, q.y)) * (1.0 - 0.1 * ofRun(uv.x, 9.0));
  } else {
    float td = abs(q.z + 5.6) - 0.8;
    float tr = exp(-td * td / 0.08) * (0.6 + 0.4 * lmN(vec2(q.x * 0.5, 1.0)));
    col *= 1.0 - 0.25 * tr;
    roughnessFactor -= 0.2 * tr;
  }
} else if (role == 14) {
  // Planting in the terrace planter boxes, catching the light of the tables.
  vec2 lp = abs(n.z) > 0.6 ? q.xy + q.z * 0.3 : abs(n.y) > 0.6 ? q.xz + q.y * 0.3 : q.zy;
  float aa = 1.0 - smoothstep(0.02, 0.08, px);
  float clump = lmN(lp * 5.0), leaf = mix(0.5, smoothstep(0.3, 0.7, lmN(lp * 16.0) * 0.6 + lmN(lp * 41.0) * 0.4), aa);
  col *= (0.8 + 0.4 * clump) * (0.7 + 0.6 * leaf);
  col = mix(col, col * vec3(1.15, 1.1, 0.8), smoothstep(0.55, 0.8, clump) * 0.6);
  bump += (vec2(lmN(lp * 11.0), lmN(lp * 11.0 + 5.0)) - 0.5) * 1.2 * aa;
  float hgt = smoothstep(0.55, 1.15, q.y);
  col *= 0.6 + 0.4 * hgt;
  float pools = 0.7 + 0.5 * (0.5 + 0.5 * cos(q.x * 1.3));
  irr += mix(OF_WARM, OF_WHITE, 0.5) * (0.3 + 0.7 * hgt) * (0.75 + 0.35 * n.y - 0.25 * n.z) * pools * (0.6 + 0.8 * leaf);
} else if (role == 0 && lmU1.x < 0.5) {
  // General weathering on trim, stone and render.
  float wa = q.x + q.z;
  col *= mix(0.82, 1.0, smoothstep(0.0, 0.6, q.y));
  roughnessFactor = clamp(roughnessFactor + (lmN(uv * vec2(1.3, 0.8)) - 0.5) * 0.12, 0.05, 1.0);
  if (lmU0.y > 0.5) col *= 1.0 - lmU0.y * 0.2 * ofRun(wa, 31.0) * smoothstep(0.35, 0.8, lmN(vec2(wa * 0.4, q.y * 0.3))) * lmVert;
}

if (role == 12) {
  // Instanced dining sets: inside or outside by position.
  float inside = ofBox(q.z, ${f(L.glassW)}, q.y > 3.9 ? ${f(L.glassE)} : ${f(L.shopE)}, 0.1) * step(${f(L.pass)}, abs(q.x)) * step(q.y, 11.0);
  inside = max(inside, step(55.0, q.x) * step(q.z, ${f(L.glassE)}));
  indoor = inside;
  col *= mix(vec3(1.0), vec3(0.85, 0.85, 0.88), step(0.5, fract(vLmInfo.z * 3.7)));
}

float cover = ofCover(q);
if (indoor > 0.5) {
  // Interior light: pools under ceiling lamps, dimmer toward the floor.
  // Rooms carry their floor height in phase.
  float floorY = role != 12 && vLmInfo.z > 0.5 ? vLmInfo.z : q.y > 3.9 ? ${f(L.slab)} : 0.0;
  float lvl = q.y - floorY;
  vec2 c = (fract(q.xz / 3.0) - 0.5) * 3.0;
  float pool = exp(-dot(c, c) / 2.4);
  float k = (0.32 + 1.0 * pool) * (0.75 + 0.4 * n.y) * mix(0.6, 1.2, smoothstep(0.0, 2.8, lvl));
  // Wall washers scallop the vertical surfaces.
  float along = abs(n.x) > 0.5 ? q.z : q.x;
  float sc = (fract(along / 2.4) - 0.5) * 2.4, drop = max(3.3 - lvl, 0.0);
  if (abs(n.y) < 0.5) k = 0.28 + 1.2 * exp(-sc * sc / (0.08 + drop * drop * 0.5)) * exp(-drop * 0.45);
  if (n.y < -0.5) k = 0.28 + 1.1 * exp(-dot(c, c) * 1.5);
  bool upper = q.y > 3.9 && q.y < 11.0;
  if (upper) {
    // Even, office-bright light upstairs.
    float zone = 0.65 + 0.6 * lmN(vec2(q.x * 0.25, 7.0));
    k = zone * (abs(n.y) < 0.5 ? (0.5 + 0.75 * exp(-sc * sc / (0.2 + drop * drop * 0.6))) * mix(0.6, 1.1, smoothstep(0.0, 2.5, lvl)) : n.y < -0.5 ? 0.6 + 0.7 * pool : (0.6 + 0.6 * pool) * mix(0.7, 1.1, smoothstep(0.0, 2.8, lvl)));
  } else k = k * 1.7 + 0.15;
  float lv = role == 12 ? 1.0 : vLmInfo.y;
  k *= lmU1.y * mix(1.0, lmAO, 0.8);
  // Upper rooms sit behind tinted glass.
  float tintK = q.y > 3.9 ? mix(0.2, 1.9, uLmNight) : 1.0;
#if LM_TIER >= 2
  // Contact shade where walls meet floor and ceiling.
  if (abs(n.y) < 0.5) k *= mix(0.6, 1.0, smoothstep(0.0, 0.5, lvl)) * mix(1.0, 0.75, smoothstep(2.9, 3.5, lvl));
#endif
  vec3 li = mix(vec3(1.0, 0.95, 0.9) * 0.75 * max(lv, 0.45), (upper ? ofUpper(q.x) * 1.6 : OF_WARM * 1.8) * lv, uLmNight) * k * K * tintK;
#ifdef SR_LIT
  srIndoorMix = 1.0; srLocalIrradiance = li; srWetMask = 0.0;
#else
  totalEmissiveRadiance += col * li * 0.32;
  col *= 0.15;
#endif
} else {
  if (role != 4 && role != 5) irr += ofLight(q, n) * lmU1.w * vLmInfo.y;
  // Large-scale shelter where render's bake does not reach.
#ifdef SR_BAKE_API
  cover *= 1.0 - srBakeCover(vLmWorld);
#endif
  float shelter = 1.0 - 0.35 * cover;
  col *= mix(1.0, shelter, 0.4);
  lmOcc *= shelter;
  emit = col * (1.0 - 0.5 * metalnessFactor) * irr * 0.32;
}
// The pale slab edge over the terraces would otherwise glare at night.
if (role == 3 && lmU1.z <= 0.0 && q.z > ${f(L.glassE - 0.4)} && q.y > 3.45 && q.y < 4.15) col *= mix(1.0, 0.55, uLmNight);
diffuseColor.rgb = col;
lmAO = clamp(vLmColor.a * lmOcc, 0.0, 1.0);
normal = normalize(normal + lmTg * bump.x + lmBt * bump.y);
totalEmissiveRadiance += (emit + glow + col * wash * 0.1) * night;
#ifdef LM_SCAN_RENDER
// Rebuild the hue from brightness to drop compression chroma noise: near-neutral on the walls, a little
// warmer under the soffits, and a mix of warm and neutral fittings along the terraces.
float bl = dot(lmBakeLight, vec3(0.2126, 0.7152, 0.0722));
vec3 hue = mix(vec3(1.0, 0.95, 0.9), vec3(1.0, 0.84, 0.7), smoothstep(0.5, 0.9, -n.y));
float mixed = smoothstep(0.35, 0.65, lmN(vec2(q.x * 0.22, 3.0)) * 0.8 + 0.2 * step(${f(L.glassE)}, q.z));
hue = mix(hue, mix(vec3(1.0, 0.93, 0.86), vec3(1.0, 0.8, 0.62), mixed), smoothstep(${f(L.shopE - 2.0)}, ${f(L.shopE + 1.0)}, q.z) * step(q.y, 4.5) * step(${f(L.pass)}, abs(q.x)));
// Lift the terraces and hold back the slab edge above them.
float terraceK = smoothstep(${f(L.shopE - 0.5)}, ${f(L.shopE + 0.5)}, q.z) * step(${f(L.pass)}, abs(q.x));
bl *= mix(1.0, q.y < 3.4 ? 1.15 : 0.5, terraceK * step(q.y, 4.3));
if (role == 1 || (role == 0 && q.z < ${f(L.glassW)})) bl *= 1.2;
lmBakeLight = hue * bl / dot(hue, vec3(0.2126, 0.7152, 0.0722)) + wash * 0.3 * K;
#if LM_TIER >= 2
// Tier detail borrows light from nearby baked surfaces. Interiors and lamps keep their own light,
// and trim that has no chart of its own takes the same weights as baked trim.
if (indoor > 0.5 || role == 5) lmBakeOn = 0.0;
else if (lmS1.y > 0.99 && role != 4) lmS1.y = 0.15;
// Trim marked for restraint: borrowed light overstates what thin members receive.
if (role == 0 && lmU1.z > 0.0) lmBakeLight *= lmU1.z;
#endif
#endif
`;

// Glass cover carried to the lighting stage.
const LIT = /* glsl */ `
if (ofGlass > 0.0 && !FM_SKIP) {
  float fake = ofFake();
  if (fake > 0.0) reflectedLight.indirectSpecular *= mix(1.0, ofSkyline(inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix)), fake * ofGlass);
  // Coated glass keeps some blue-teal even where probes supply green and grey surroundings.
  float probe = (1.0 - fake) * ofGlass;
  if (probe > 0.0) {
    vec3 sp = reflectedLight.indirectSpecular;
    reflectedLight.indirectSpecular = mix(sp, dot(sp, vec3(0.3, 0.6, 0.1)) * vec3(0.5, 1.0, 1.4), probe * 0.75);
  }
}
`;

const GLASS = /* glsl */ `
vec3 V = normalize(vViewPosition);
float ndv = clamp(abs(dot(lmN0, V)), 0.0, 1.0);
float fres = lmU0.x + (1.0 - lmU0.x) * pow(1.0 - ndv, 4.0);
vec2 pane = floor(vec2(vLmUv.x / 2.4, vLmUv.y / 1.2));
float pr = lmH(pane + 1.7);
normal = normalize(lmN0 + (lmTg * (pr - 0.5) + lmBt * (lmH(pane + 5.3) - 0.5)) * 0.012);
diffuseColor.rgb = vLmColor.rgb;
metalnessFactor = 1.0;
roughnessFactor = 0.05 + 0.03 * pr + 0.04 * lmN(vLmUv * 1.5);
#if LM_TIER >= 2
roughnessFactor += 0.08 * ofRun(vLmUv.x, pane.y) * (1.0 - smoothstep(0.0, 0.4, fract(vLmUv.y / 1.2)));
#endif
ofFres = fres * mix(1.0, 0.6, uLmNight);
ofBody = lmU0.y * mix(1.0, 0.35, uLmNight);
`;
// Keep reflections at full strength while the pane stays see-through.
const GLASS_LIT = /* glsl */ `
// The real reflection, boosted only where no local probes supply the surroundings.
float fake = ofFake();
vec3 env = reflectedLight.indirectSpecular;
if (fake > 0.0) env *= mix(1.0, ofSkyline(inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix)), fake);
env = mix(env, dot(env, vec3(0.3, 0.6, 0.1)) * vec3(0.5, 1.0, 1.4), (1.0 - fake) * 0.7 * step(0.3, lmU0.y));
vec3 refl = (env + min(reflectedLight.directSpecular, vec3(6.0))) * ofFres * mix(1.3, 1.6, fake);
float lum = dot(refl, vec3(0.3, 0.6, 0.1)) / ofK();
float a = clamp(max(ofBody + ofFres * 0.6, lum / (lum + 1.0)), 0.04, 0.9);
reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = refl / a;
totalEmissiveRadiance = vec3(0.0);
diffuseColor.a = a;
`;

let opaque: THREE.Material | undefined, clear: THREE.Material | undefined;

interface O { p?: number[]; indoor?: number; fb?: number; x?: number; y?: number }
function S(role: number, spec: SurfaceSpec, o: O = {}): Surface {
  opaque ??= extendUber(withAtlas({ id: 'one-fullerton-1', pars: COMMON + 'float ofGlass = 0.0;', code: CODE, lit: LIT, vertex: VERT, vertexStatic: true }));
  const p = o.p ?? [];
  const baked = spec.bake !== false;
  return surface({
    variation: 0.08, grime: 0, ...spec,
    bake: baked ? { keep: role === 4 || role === 5 ? 1 : 0.05, ...(spec.bake || {}) } : false,
    params: [role, p[0] ?? 0, p[1] ?? 0, p[2] ?? 0, o.indoor ? 1 : 0, o.indoor ?? o.x ?? 0, o.y ?? 0, o.fb ?? 1],
    uber: opaque,
  });
}
function G(color: number, f0: number, body: number): Surface {
  clear ??= extendUber({ id: 'one-fullerton-glass-1', pass: 'glass', pars: COMMON + 'float ofFres = 0.0; float ofBody = 0.0;', code: GLASS, lit: GLASS_LIT });
  return surface({ color, opacity: 0.3, variation: 0, grime: 0, wet: 0, params: [f0, body], uber: clear });
}

const trim = { bake: false as const, scan: 'metal-painted' as const, scanStrength: 0.5 };
const room = (color: number, spec: SurfaceSpec = {}, k = 1, role = 0, p: number[] = []) => S(role, { color, roughness: 0.7, wet: 0, bake: false, ...spec }, { indoor: k, p });

function make(lod: number) {
  const far = lod > 0;
  const glaze = (fl: number, ce: number, lit: number, spandrel = 0, color = 0x2a3c42, dayK = 1) => S(4, {
    color, roughness: 0.05, metalness: 0.9, variation: 0, bake: far ? { density: 0.25, light: 0.2, emit: { color: WARM, intensity: 0.25 * Math.min(lit, 1) } } : false,
  }, { p: [fl, ce, lit], x: lod, y: spandrel, fb: dayK });
  const lamp = (c: number, i: number, day = 0, body = 0xd8d4cc, upper = 0) => S(5, { color: body, color2: c, roughness: 0.4, bake: false }, { p: [i, day, upper] });
  const awn = [0x34463f, 0x6e3a34, 0xc4bcaa, 0x2e4034, 0x2a3d36, 0x3c4048];
  return {
    clad: S(1, { color: 0xb2b3b1, roughness: 0.42, metalness: 0.15, scan: 'metal-painted', scanStrength: 0.8, bake: { density: 1.3, nightSky: 0.4 } }, { p: [1.5, far ? 1 : 0] }),
    cladBlock: S(1, { color: 0xb6b7b5, roughness: 0.4, metalness: 0.15, scan: 'metal-painted', scanStrength: 0.8, bake: { density: 1.3, nightSky: 0.4 } }),
    groove: S(0, { color: 0x44484a, roughness: 0.6, metalness: 0.2, scan: 'metal-painted', bake: { density: 0.6 } }),
    roof: S(2, { color: 0x8e9193, roughness: 0.55, metalness: 0.25, scan: 'metal-brushed', scanScale: 4, scanStrength: 0.6, scanMacro: 1.5, bake: { density: 0.3, nightSky: 0.6 } }, { fb: 0.3 }),
    gutter: S(0, { color: 0x4c4f51, roughness: 0.6, metalness: 0.3, bake: false }, { fb: 0.3 }),
    fascia: S(3, { color: 0xc4c6c6, roughness: 0.4, metalness: 0.3, scan: 'metal-painted', bake: { density: 0.8 } }, { p: [2.4, 50] }),
    fasciaLit: S(3, { color: 0xc4c6c6, roughness: 0.4, metalness: 0.3, scan: 'metal-painted', bake: { density: 0.8, keep: 1 } }, { p: [2.4, 50], y: 0.28 }),
    soffit: S(3, { color: 0xb8bab9, roughness: 0.5, metalness: 0.12, wet: 0.2, scan: 'metal-painted', bake: { density: 1 } }, { p: [1.5, 3.0, far ? 1 : 0] }),
    belly: S(3, { color: 0xaeb1b2, roughness: 0.45, metalness: 0.2, wet: 0, scan: 'metal-brushed', scanScale: 3, scanStrength: 0.6, bake: { density: 1.4 } }, { p: [1.8, 1.8, far ? 1 : 0] }),
    frame: S(0, { color: 0xaeb2b3, roughness: 0.34, metalness: 0.5, ...trim }),
    pier: S(3, { color: 0x9da1a3, roughness: 0.42, metalness: 0.35, scan: 'metal-painted', bake: { density: 0.8 } }, { p: [50, 1.2] }),
    steel: S(0, { color: 0xa4a8aa, roughness: 0.3, metalness: 0.7, bake: false, scan: 'metal-brushed' }),
    dark: S(0, { color: 0x2e3133, roughness: 0.5, metalness: 0.4, ...trim }),
    void: S(0, { color: 0x1c1e20, roughness: 0.8, bake: false }),
    blade: S(0, { color: 0x4e5255, roughness: 0.55, metalness: 0.25, ...trim }, { fb: 1.8 }),
    bladePale: S(0, { color: 0xa4a8aa, roughness: 0.5, metalness: 0.25, ...trim }, { fb: 1 }),
    louvre: S(6, { color: 0x5c6062, roughness: 0.5, metalness: 0.3, bake: { density: 0.5 } }, { p: [0.14] }),
    louvrePale: S(6, { color: 0xb0b4b6, roughness: 0.5, metalness: 0.3, bake: { density: 0.5 } }, { p: [0.14] }),
    glassUp: glaze(L.slab, 11.5, 0.35, far ? 7.2 : 0),
    glassBay: glaze(L.slab, 11.5, 0.55, far ? 7.2 : 0),
    glassRoom: glaze(L.slab, 11.5, 1.1),
    glassDrum: glaze(DRUM.base - 3.5, DRUM.deck, 0.25, 0, 0x161c20, 0.6),
    glassLow: glaze(0, L.ceil, 0.8),
    glassLobby: glaze(0, L.ceil, 1.1, 0, 0x2a3c42, 1.4),
    spandrel: S(0, { color: 0x2c363a, roughness: 0.14, metalness: 0.8, variation: 0.05, bake: { density: 0.3, light: 0.4 } }, { fb: 0.5 }),
    clear: G(0xa8b2b4, 0.08, 0.14),
    clearUp: G(0x92a6ac, 0.2, 0.5),
    rail: G(0xa8c0c0, 0.06, 0.06),
    pave: S(7, { color: 0xa8a59e, roughness: 0.55, wet: 0.4, scan: 'granite', bake: { density: 1.2 } }),
    granite: S(3, { color: 0x4a4c4e, roughness: 0.3, scan: 'granite', bake: { density: 1 } }, { p: [1.2, 50] }),
    stone: S(0, { color: 0x8f8c86, roughness: 0.7, scan: 'granite' }, { p: [1] }),
    concrete: S(13, { color: 0x8a8884, roughness: 0.85, scan: 'concrete', scanStrength: 0.35, scanMacro: 0.4, wet: 0.3 }),
    asphalt: S(13, { color: 0x4c4c4c, roughness: 0.9, scan: 'concrete', scanStrength: 0.4, scanMacro: 0.4, wet: 0.3 }),
    render: S(0, { color: 0xc4c1ba, roughness: 0.8, scan: 'render', wet: 0.2 }, { p: [1] }),
    deckTop: S(0, { color: 0x8e8c88, roughness: 0.85, scan: 'membrane', bake: { density: 0.35 } }),
    boards: S(10, { color: 0x6c5c4e, roughness: 0.7, scan: 'timber' }),
    wood: S(0, { color: 0x74604e, roughness: 0.6, scan: 'timber', bake: false }),
    soil: S(0, { color: 0x2a2a1c, roughness: 1, pattern: 'foliage', cell: [0.25, 0.25], bake: false }, { fb: 0.4 }),
    hedge: S(14, { color: 0x46602c, roughness: 0.75, bake: false }, { fb: 0 }),
    slats: S(0, { color: 0x56656c, roughness: 0.7, scan: 'timber', bake: false }),
    awnings: awn.map((c) => S(11, { color: c, roughness: 0.9, scan: 'fabric', bake: { density: 0.6 } })),
    canvas: S(11, { color: 0xd8d0bf, roughness: 0.9, scan: 'fabric', bake: false }),
    paint: S(0, { color: 0xa88a44, roughness: 0.6, bake: false }),
    white: S(0, { color: 0xd0d0cc, roughness: 0.6, bake: false }),
    red: S(0, { color: 0x8c2e28, roughness: 0.5, bake: false }),
    lamp: lamp(0xfff0de, 4.5, 0.4),
    bulb: lamp(0xffd6a4, 3.5, 0.2),
    lantern: lamp(0xffc890, 1.0, 0.1, 0xb89a70, -1),
    led: lamp(0xffc47e, 1.6),
    letter: lamp(0xfff0dc, 1.9, 0.12, 0xe6e6e2),
    letterSide: S(0, { color: 0x8a8c8e, roughness: 0.35, metalness: 0.6, bake: false }, { fb: 2 }),
    signs: [0x1d1f22, 0x23402f, 0x5a1f1c, 0x1f2c40].map((c) => S(0, { color: c, roughness: 0.5, ...trim }, { fb: 2 })),
    // Interiors.
    inFloor: room(0x7c6c5c, { scan: 'timber', roughness: 0.5 }, 1, 10),
    inTile: room(0xa39d92, { scan: 'paving', roughness: 0.4 }),
    inCeil: room(0x8a857c, { scan: 'render' }, 0.9),
    upCeil: room(0xa8aaa8, { scan: 'render' }, 1),
    upWall: room(0xa4a6a2, { scan: 'render' }),
    inWalls: [0xa09484, 0x8a7662, 0x66726a, 0xa8a49c].map((c, i) => room(c, { scan: i === 1 ? 'timber' : 'render' })),
    inWood: room(0x6a5646, { scan: 'timber' }),
    inDark: room(0x2a2a2a, { roughness: 0.5 }),
    inTop: room(0xcfcac0, { scan: 'granite', roughness: 0.3 }),
    inSeat: [0x6e443a, 0x465a56, 0x806a4c, 0x4c4c54].map((c) => room(c, { scan: 'fabric', roughness: 0.9 })),
    inShelf: room(0x806040, {}, 1, 9),
    inLamp: lamp(0xffdcb4, 3, 1.2, 0xd8d4cc, 1),
    inScreen: lamp(0xc4ccd6, 0.6, 0.8, 0x202830),
    inLeaf: room(0x46553a, { roughness: 0.7 }),
    inBottle: [0x6a3c1c, 0x2c3a28, 0x8a8478].map((c) => room(c, { roughness: 0.3 })),
    seatWood: S(12, { color: 0x68564a, roughness: 0.6, scan: 'timber', bake: false }, { x: 1 }),
    seatMetal: S(12, { color: 0x2c2c2c, roughness: 0.5, metalness: 0.3, bake: false }, { x: 1 }),
    seatWeave: S(12, { color: 0x8c7c68, roughness: 0.85, scan: 'fabric', bake: false }, { x: 1 }),
    seatCloth: S(12, { color: 0x6e6a62, roughness: 0.9, scan: 'fabric', bake: false }, { x: 1 }),
    seatStone: S(12, { color: 0xb8b2a8, roughness: 0.4, bake: false }, { x: 1 }),
    seatLamp: lamp(0xffd8ac, 2.2, 0.3, 0xd8c8a8, 1),
    // Tier detail only.
    cap: S(0, { color: 0x5c6062, roughness: 0.6, metalness: 0.2, bake: false }, { fb: 0.3, y: 0.3 }),
    screen: S(0, { color: 0x4a3c32, roughness: 0.7, scan: 'timber', bake: false }, { fb: 0.4, y: 0.45 }),
  };
}
export type Mats = ReturnType<typeof make>;
const cache = new Map<number, Mats>();
export const mats = (lod: number): Mats => { let m = cache.get(lod); if (!m) cache.set(lod, (m = make(lod))); return m; };
