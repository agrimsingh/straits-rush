// One extended kit material for the whole market, plus a cut-out twin for pierced ironwork that shares its program.
// spec.shift = role; vLmInfo.y = light weight; vLmInfo.z = per-part parameter.
import * as THREE from 'three';
import { served } from '../../crowds/shared/served';
import { extendUber, surface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { FLOOR_COLOR, FLOOR_SPAN, GRADE_BODY, GRADE_PARS, SIGN_EMIT, SIGN_SAMPLE } from './grade';
import { maskTexture, signTexture } from './atlas';
import { MAP_HALF, hallMap } from './hallmap';
import { HERO_H } from './heromap';
import { LIGHT_PARS, lightGather, lightMix, lightUniforms } from './halllight';
import { getPhotos, heroTexture, scanTexture } from './photos';
import { A, CEIL, DECK, E, G, INNER, LANT_Y1, ORIGIN, R, ROT, isRoute } from './plan';
import { THRESHOLD } from './route';

const ROLE = { ext: 0, hall: 1, roof: 2, sign: 3, lamp: 4, dial: 5, sky: 6, print: 7, glazing: 8, night: 9, far: 10, fan: 11, lit: 12, hero: 13 } as const;
type Role = keyof typeof ROLE;
/** Surface families that get their own wear and breakup (lmU0.w). */
const KIND = { plain: 0, iron: 1, floor: 2, ceil: 3, wood: 4, metal: 5, pave: 6, cloth: 7, stone: 8, wall: 9, paint: 10, mosaic: 11, terrazzo: 12, stripe: 13, rail: 14, brass: 15 } as const;
const f = (v: number) => v.toFixed(4);
const ROUTE_FACES = [0, 1, 2, 3, 4, 5, 6, 7].filter(isRoute);

const pars = () => /* glsl */`
// On the cut-out twin uLpsCut is 1 and uLpsMap holds the mask, which keeps the sampler count.
uniform sampler2D uLpsAtlas, uLpsMap, uLpsHero, uLpsTiles, uLpsSurf; uniform float uLpsServed, uLpsCut;
${LIGHT_PARS}
vec3 lpsAdd = vec3(0.0);
float lpsSpecK = 1.0, lpsFill = 1.0;
// (u across the nearest face, d outward, face index)
vec3 lpsFace(vec2 p) {
  float k = floor(atan(p.x, p.y) / 0.785398 + 0.5);
  float a = k * 0.785398, c = cos(a), s = sin(a);
  return vec3(p.x * c - p.y * s, p.x * s + p.y * c, k);
}
float lpsLine(float x, float w, float aa) { return mix(w * 2.0, clamp((w - abs(fract(x) - 0.5)) / max(aa, 1e-4) + 0.5, 0.0, 1.0), 1.0 - smoothstep(0.2, 0.6, aa)); }
// Coverage of a joint of half width w at distance d (metres), filtered by the pixel footprint.
float lpsJoint(float d, float w, float px, float pitch) {
  float c = clamp((w - d) / px + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / px + 0.15);
  return mix(c, 2.0 * w / pitch, smoothstep(pitch * 0.25, pitch * 0.8, px));
}
float lpsKeep = 1.0, lpsShade = 1.0;
vec3 lpsSat(vec3 c, float k) { return mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, k); }
${GRADE_PARS}
`;

const body = () => /* glsl */`
int role = int(t5.x + 0.5);
int kind = int(lmU0.w + 0.5);
float wgt = vLmInfo.y, par = vLmInfo.z;
bool lpsCut = uLpsCut > 0.5;
if (role == 13 && par > 2.0) { if (uLpsServed > 0.5) discard; par -= 2.0; } // meals marked in clutter.ts
if (lpsCut) {
  float cover = texture2D(uLpsMap, vLmUv).r;
  if (cover < 0.42) discard;
}
const vec2 rc = vec2(${f(Math.cos(ROT))}, ${f(Math.sin(ROT))});
const vec3 org = vec3(${f(ORIGIN[0])}, ${f(ORIGIN[1])}, ${f(ORIGIN[2])});
vec3 wp = vLmWorld - org;
vec3 lp = vec3(wp.x * rc.x - wp.z * rc.y, wp.y, wp.x * rc.y + wp.z * rc.x);
vec3 ln = vec3(lmWorldN.x * rc.x - lmWorldN.z * rc.y, lmWorldN.y, lmWorldN.x * rc.y + lmWorldN.z * rc.x);
vec3 fc = lpsFace(lp.xz);
float au = abs(fc.x);
float night = uLmNight;
// the hall's fittings carry the look from dusk on
float lpsOn = smoothstep(0.1, 0.7, uLmNight);
// pixel footprint in metres, taken outside any branch
vec3 dpx = dFdx(lp), dpy = dFdy(lp);
float px = max(max(length(dpx), length(dpy)), 1e-4);
float pxMin = max(min(length(dpx), length(dpy)), 1e-4);
float nearK = 1.0 - smoothstep(0.02, 0.08, pxMin);
// Exposure compensation: authored interior light is expressed for exposure ~1.
#ifdef SR_LIT
float ex = max(srExposure, 0.5);
float comp = 1.0 / ex;
float compE = mix(1.0, 1.25 / ex, 0.6) ;
#else
float comp = 1.0, compE = 1.0;
#endif
float ao = clamp(vLmColor.a * lmOcc, 0.0, 1.0);
#ifdef LM_SCAN_RENDER
float baked = lmBakeOn;
vec3 bakeL = lmBakeLight;
float bakeSky = lmBakeSky;
#else
float baked = 0.0, bakeSky = 1.0;
vec3 bakeL = vec3(0.0);
#endif
vec4 hm = lpsCut ? vec4(1.0, 0.3, 0.1, 0.3) : textureLod(uLpsMap, lp.xz / ${f(2 * MAP_HALF)} + 0.5, 0.0);
float pend = hm.g * 2.0, spill = hm.b * 2.0;
// how deep inside the hall: 0 at the eaves, 1 further in
float depthIn = 1.0 - smoothstep(${f(A - 9)}, ${f(A + 0.5)}, fc.y);
float encl = 0.0;
vec3 irr = vec3(0.0);
float within = 0.0;
// Warmth seen from the street starts at the threshold, so the hall glows on the approach.
float street = 0.0;
vec3 emit = totalEmissiveRadiance;
vec3 alb = diffuseColor.rgb;
vec3 warm = vec3(1.0, 0.8, 0.56);
vec2 wq = vec2(lp.x * 0.83 + lp.z * 0.56 + (lp.z - lp.x) * 0.21, lp.y);
float rough = roughnessFactor;

if (role == 2) { // weathered clay tiles
  vec2 q = vLmUv + lp.xz * 0.37;
  float streak = lmN(vec2(q.x * 0.9, q.y * 0.12)) * 0.6 + lmN(q * 0.35 + 4.0) * 0.4;
  alb *= 0.88 + 0.22 * streak;
  // tile-to-tile tone, with the odd replaced tile
  vec2 tc = vec2(vLmUv.x / 0.3, vLmUv.y / 0.36);
  tc.x += mod(floor(tc.y), 2.0) * 0.5;
  float th = lmH(floor(tc) + floor(lp.xz / 40.0)), tk = 1.0 - smoothstep(0.06, 0.25, pxMin);
  alb *= 1.0 + (th - 0.5) * 0.3 * tk;
  alb = mix(alb, alb * vec3(1.12, 0.98, 0.92), step(0.95, th) * tk);
  // rain run-off gathers toward the eaves and along the valleys
  float qd = min(au, abs(fc.y - ${f(R)}));
  float low = smoothstep(2.0, 6.0, qd) * step(lp.y, 11.5);
  float valley = (1.0 - smoothstep(0.0, 1.4, abs(au - abs(fc.y - ${f(R)})))) * step(au, ${f(G)}) * step(lp.y, 11.5);
  float run = smoothstep(0.45, 0.9, lmN(vec2(q.x * 2.3, q.y * 0.18 + 7.0))) * low;
  alb *= 1.0 - 0.2 * run - 0.18 * valley;
  rough = clamp(rough + (streak - 0.5) * 0.2 + (th - 0.5) * 0.15 * tk, 0.6, 1.0);
  alb = lpsSat(alb, mix(0.95, 0.6, night));
}
// wear on plain surfaces: lmU0.x grime at the foot, lmU0.y streaks, lmU0.z roughness swing
if (lmU0.x + lmU0.y + lmU0.z > 0.0) {
  float broad = lmN(wq * 0.7 + lp.zx * 0.3);
  float fine = lmN(vec2(wq.x * 6.0, wq.y * 0.5));
  float footG = (1.0 - smoothstep(0.0, 0.35 + 0.4 * broad, lp.y)) * lmVert * lmU0.x;
  float drip = smoothstep(0.6, 0.95, fine) * smoothstep(0.3, 0.7, broad) * lmVert * lmU0.y;
  alb *= mix(vec3(1.0), vec3(0.66, 0.63, 0.59), clamp(footG * 0.7 + drip * 0.45, 0.0, 1.0));
  rough += (broad - 0.5) * lmU0.z + (fine - 0.5) * lmU0.z * 0.5 + footG * 0.15;
#if LM_TIER >= 2
  if (pxMin < 0.03) {
    float sp = lmN(wq * 23.0 + lp.zx * 11.0), sp2 = lmN(wq * 61.0);
    alb *= 0.95 + 0.07 * sp + 0.03 * sp2;
    rough += (sp - 0.5) * 0.1;
    normal = normalize(normal + (lmTg * (sp - 0.5) + lmBt * (sp2 - 0.5)) * 0.08 * (1.0 - smoothstep(0.01, 0.03, pxMin)));
  }
#endif
}
if (kind == 1) { // painted cast iron: dust settles on ledges, hands rub the shafts
  float dust = smoothstep(0.5, 0.9, ln.y) * (0.5 + 0.5 * lmN(lp.xz * 3.0));
  alb = mix(alb, vec3(0.16, 0.15, 0.13), dust * 0.3);
  float rub = exp(-pow((lp.y - 1.3) / 0.35, 2.0)) * lmN(vec2(wq.x * 9.0, wq.y * 2.0));
  rough += dust * 0.25 - rub * 0.12;
  alb *= 0.92 + 0.16 * lmN(lp.xz * 0.21 + lp.y * 0.15);
} else if (kind == 4) { // timber: each piece a slightly different tone
  float piece = lmH(floor(vec2(lp.x + lp.z, lp.y * 0.7) * 0.8));
  alb *= 0.9 + 0.18 * piece;
  rough += (piece - 0.5) * 0.12;
} else if (kind == 5) { // brushed metal with handling marks
  float sm = lmN(wq * vec2(2.5, 4.0) + lp.zx) * 0.6 + lmN(wq * vec2(1.0, 18.0)) * 0.4;
  rough += (sm - 0.5) * 0.22;
  alb *= 0.93 + 0.12 * sm;
} else if (kind == 7) { // canvas: sun-faded on top, panel seams
  float seam = lpsJoint(abs(fract(vLmUv.x / 1.2) - 0.5) * 1.2, 0.008, pxMin, 1.2);
  alb *= (0.9 + 0.18 * lmN(vec2(vLmUv.x * 1.3, vLmUv.y * 0.4))) * (1.0 - 0.25 * seam);
  alb = mix(alb, alb * 1.25 + 0.01, smoothstep(0.3, 0.8, ln.y) * 0.5);
} else if (kind == 8) { // stone slabs with joints and slab-to-slab tone
  vec2 sc = abs(ln.y) > 0.7 ? vec2(fc.x, fc.y) : vec2(fc.x + fc.y, lp.y + 0.3);
  vec2 sq = sc / vec2(1.2, 0.6);
  sq.x += mod(floor(sq.y), 2.0) * 0.5;
  vec2 e = (0.5 - abs(fract(sq) - 0.5)) * vec2(1.2, 0.6);
  float j = lpsJoint(min(e.x, e.y), 0.005, pxMin, 0.6);
  alb *= (0.92 + 0.14 * lmH(floor(sq) + fc.z * 7.0)) * (1.0 - 0.35 * j);
  rough += j * 0.2;
} else if (kind == 9) { // tiled kitchen walls
  vec2 sq = vLmUv / vec2(0.2, 0.1);
  sq.x += mod(floor(sq.y), 2.0) * 0.5;
  vec2 e = (0.5 - abs(fract(sq) - 0.5)) * vec2(0.2, 0.1);
  float j = lpsJoint(min(e.x, e.y), 0.003, pxMin, 0.1) * lmVert;
  alb *= (0.95 + 0.1 * lmH(floor(sq)) * nearK) * (1.0 - 0.3 * j);
  rough += j * 0.3;
} else if (kind == 10) { // exterior paint: rain streaks hang below the tower's ledges
  float below = lp.y < ${f(LANT_Y1)} ? ${f(LANT_Y1)} - lp.y : (lp.y < 23.0 ? 23.0 - lp.y : 26.0 - lp.y);
  float st = smoothstep(0.5, 0.95, lmN(vec2(wq.x * 4.0, lp.y * 0.25))) * exp(-max(below, 0.0) / 1.6) * step(15.0, lp.y);
  alb *= 1.0 - 0.22 * st * lmVert;
  alb *= 1.0 - 0.12 * (1.0 - smoothstep(${f(DECK + 0.2)}, ${f(DECK + 1.4)}, lp.y)) * step(15.0, lp.y) * lmVert;
} else if (kind == 11) { // fine diagonal mosaic on counter fronts
  vec2 mq = vec2(vLmUv.x + vLmUv.y, vLmUv.x - vLmUv.y) / 0.035;
  float chk = mod(floor(mq.x) + floor(mq.y), 2.0) * (0.6 + 0.4 * lmH(floor(mq)));
  alb = mix(alb * 0.8, vec3(0.08, 0.08, 0.085), mix(0.4, chk, 1.0 - smoothstep(0.008, 0.025, pxMin)));
} else if (kind == 12) { // terrazzo chips
  float chip = smoothstep(0.55, 0.75, lmN(lp.xz * 38.0)) * (1.0 - smoothstep(0.01, 0.04, pxMin));
  alb *= 0.92 + 0.3 * chip;
} else if (kind == 13) { // green and cream striped canvas
  float st = mix(0.5, step(0.5, fract(vLmUv.x / 0.5)), 1.0 - smoothstep(0.08, 0.25, pxMin));
  alb = mix(alb, vec3(0.06, 0.13, 0.09), st);
} else if (kind == 6) { // forecourt paving
  float patchy = lmN(lp.xz * 0.23) * 0.6 + lmN(lp.xz * 0.9) * 0.4;
  alb *= 0.88 + 0.2 * patchy;
  alb *= mix(0.55, 1.0, hm.r);
  rough += (patchy - 0.5) * 0.2 - hm.a * 0.1;
  lmAO *= mix(0.6, 1.0, hm.r);
}

vec2 duv = dFdx(vLmUv), dvv = dFdy(vLmUv);
float heroMode = lmU1.x, heroGloss = lmU1.y;
if (role == 13) {
  if (heroMode > 0.5) {
    vec4 hx = textureGrad(uLpsHero, vLmUv, duv, dvv);
    if (heroMode > 1.5 && heroMode < 2.5) {
      // keep thin cut-outs from dissolving in the distance
      float lod = log2(max(max(length(duv * vec2(4096.0, ${f(HERO_H)})), length(dvv * vec2(4096.0, ${f(HERO_H)}))), 1.0));
      if (hx.a * (1.0 + lod * 0.25) < 0.5) discard;
    }
    alb = hx.rgb * vLmColor.rgb;
  }
}
bool inside = role == 1 || role == 3 || role == 4 || role == 6 || role == 7 || role >= 10;
if (role == 3 || role == 5 || role == 7 || role == 12) {
  vec3 tx = texture2D(uLpsAtlas, vLmUv).rgb;${SIGN_SAMPLE}
  if (role == 3 && par > 0.5 && max(tx.r, max(tx.g, tx.b)) < 0.12) discard; // free-standing letters
  alb = tx * vLmColor.rgb;
}

if (inside) {
  // Seen from the sunlit street the hall reads darker than it does from within, as in photographs.
  vec3 cw = cameraPosition - org;
  float camD = lpsFace(vec2(cw.x * rc.x - cw.z * rc.y, cw.x * rc.y + cw.z * rc.x)).y;
  float outside = smoothstep(${f(A - 4)}, ${f(A + 14)}, camD);
  float adapt = mix(1.0, 0.4, outside * (1.0 - night));
  lpsShade = mix(1.0, 0.6, outside * (1.0 - night));
  within = 1.0 - outside;
  street = smoothstep(${f(A - 1)}, ${f(A + 6)}, camD) * night;
  // street light reaches in under the eaves only
  lpsKeep = mix(1.0, mix(0.5, 0.05, depthIn), lpsOn * step(fc.y, ${f(A + 0.5)}));
  lpsFill = mix(1.0, mix(0.5, 0.1, depthIn), lpsOn * step(fc.y, ${f(A + 0.5)}));

  float low = 1.0 - smoothstep(1.5, 5.0, lp.y);
  // directional shaping so forms stay readable
  float side = 0.6 * ln.x + 0.8 * ln.z;
  float shape = 0.72 + 0.28 * ln.y + 0.16 * side;
  shape = mix(shape, 0.55 + 0.4 * ln.y + 0.2 * side, night);
  // ceilings catch light thrown up around the lamps and bounce from the floor
  float up = smoothstep(0.2, 0.6, -ln.y);
  shape = mix(shape, mix(0.1, 0.32, night) + mix(0.25, 0.3, night) * clamp(pend, 0.0, 1.3), up * smoothstep(${f(E - 1)}, ${f(E)}, lp.y));
  float hgt = mix(1.0, 0.82, smoothstep(6.0, 13.0, lp.y));
  // soft contact shadow where things meet the floor
  float contact = mix(hm.r, 1.0, smoothstep(0.0, 0.7, lp.y));
  float well = smoothstep(${f(G - 1.5)}, ${f(G + 2.0)}, au) * (1.0 - smoothstep(${f(INNER)}, ${f(INNER + 4.0)}, fc.y));
  // daylight comes in through the open sides and the skylights
  vec3 dayL = vec3(0.9, 0.94, 1.03) * (0.62 + 0.4 * well + 0.18 * (1.0 - depthIn));
  // fittings are near neutral; the spill from stalls is a touch warmer
  // neutral from within; from the street the lit hall reads warm against the evening sky
  vec3 lampC = mix(vec3(0.9, 0.96, 1.08), vec3(1.3, 0.8, 0.38), street), stallC = mix(vec3(0.94, 0.98, 1.04), vec3(1.25, 0.84, 0.46), street);
  // direct light from each pendant and each stall front
  vec3 Vw = normalize(cameraPosition - vLmWorld);
  vec3 Vl = vec3(Vw.x * rc.x - Vw.z * rc.y, Vw.y, Vw.x * rc.y + Vw.z * rc.x);
  float direct = 0.0, spec = 0.0, capL = 0.0;
  vec3 frontL = vec3(0.0), frontS = vec3(0.0), mapF = vec3(0.5), mapR = vec3(0.5);
  bool isFloor = kind == 2 && par < -0.5;
  vec3 Rf = reflect(-Vl, ln);
  float shine = kind == 1 ? 0.0 : kind == 5 || kind == 15 ? 1.0 : kind == 14 ? 0.5 : kind == 4 ? 0.4 : kind == 12 ? 0.6 : 0.0;
  ${lightGather()}
  vec3 art = lampC * pend + stallC * spill * low * 0.9;
  // gable recesses are uplit after dark
  float gable = (1.0 - smoothstep(${f(G - 1.0)}, ${f(G + 0.8)}, au)) * smoothstep(${f(R + 1.0)}, ${f(A - 2.0)}, fc.y) * smoothstep(${f(E - 1.3)}, ${f(E + 0.5)}, lp.y);
  vec3 wash = vec3(1.15, 0.72, 0.32) * (kind == 1 ? 0.45 : 1.0) * gable * (3.6 - 1.4 * clamp((fc.y - ${f(A - 1.8)}) / 1.8, 0.0, 1.0)) * exp(-max(lp.y - ${f(E)}, 0.0) / 12.0) * mix(0.4, 0.85, street);
  vec3 dayI = (dayL * 0.85 + art * 0.42) * mix(1.0, 0.9, depthIn) * adapt;
  vec3 bounce = mix(vec3(0.86, 0.94, 1.1) * (kind == 2 ? 0.06 : 0.2), vec3(1.25, 0.82, 0.45) * 0.36, street);
  // a camera inside the hall exposes for the interior
  float nightK = mix(4.2, 3.7, outside);
  vec3 nightI = (bounce + art * (kind == 2 ? 3.0 : 1.35)) * nightK;
  vec3 bN = lpsSat(min(bakeL, vec3(8.0)), 0.1) * mix(vec3(1.0), vec3(1.3, 0.82, 0.45), street);
  // With a live bake, part of the hand-shaped fill gives way to shadowed light from the same lamps.
  if (!full) {
    vec3 hand = mix(dayI, nightI, night) * shape * hgt * wgt + wash * night;
    vec3 live = (mix(dayI * 0.85, nightI * 0.62, night) * mix(1.0, shape, 0.9) * hgt * wgt) + bN * mix(0.22 * adapt, (kind == 2 ? 0.25 : 0.44) * nightK, night) * mix(1.0, wgt, 0.5) + wash * night * 0.8;
    irr = mix(hand, live, baked) * mix(0.35, 1.0, contact);
  }
  ${lightMix()}
  if (role == 11) {
    // uplights along the sill throw scallops that fade toward the apex
    float fk = mod(fc.z + 8.0, 8.0);
    float sill = ${ROUTE_FACES.map((k) => `abs(fk - ${f(k)}) < 0.5`).join(' || ')} ? ${f(CEIL + 1.2)} : ${f(E - 0.75)};
    float h = max(lp.y - sill, 0.0);
    float sc = 0.0;
    for (int i = -1; i <= 1; i++) {
      float dx = fc.x - float(i) * 2.4, wd = 0.7 + h * 0.9;
      sc += exp(-dx * dx / (wd * wd)) * exp(-h / 6.0) * (0.6 + 0.4 * smoothstep(0.0, 0.5, h));
    }
    vec3 dayF = vec3(0.46, 0.48, 0.52) * (0.3 + 0.6 * smoothstep(2.2, 4.2, length(vec2(fc.x, lp.y - ${f(E - 0.4)}))) + 0.12 * lmN(vec2(fc.x * 1.5, lp.y * 0.7)));
    vec3 nightF = vec3(1.2, 0.7, 0.28) * (1.8 + 4.5 * sc) * (0.9 + 0.2 * lmN(vec2(fc.x * 2.0, lp.y)));
    irr = mix(dayF, nightF, night) * wgt;
  }
  if (role == 12) irr = mix(vec3(1.0, 0.98, 0.96), vec3(1.2, 0.9, 0.62), street) * mix(1.3, 0.72 * nightK, night) * wgt * mix(1.0, adapt, 0.7);
  if (role == 13) {
    // light baked per vertex from the stall's own fittings
    vec3 tc = mix(vec3(0.9, 0.97, 1.08), vec3(1.12, 0.9, 0.68), par);
    tc = mix(tc, vec3(1.2, 0.9, 0.62), street);
    float K = mix(1.5 * mix(1.0, adapt, 0.7), 0.85 * nightK, night);
    irr = tc * (pow(max(wgt, 0.0), 1.3) * 1.5 / (1.0 + 0.2 * wgt)) * K;
    if (heroGloss > 0.0) {
      // a simple room reflection: bright ceiling fittings over a dark floor
      vec3 Rr = reflect(-Vl, ln);
      float band = exp(-pow((Rr.y - 0.35) / 0.16, 2.0)) + 0.6 * exp(-pow((Rr.y + 0.05) / 0.06, 2.0));
      float az = 0.55 + 0.45 * sin(atan(Rr.x, Rr.z) * 5.0 + lp.x * 0.7);
      float fr = 0.3 + 0.7 * pow(1.0 - clamp(abs(dot(ln, Vl)), 0.0, 1.0), 4.0);
      float lum = dot(alb, vec3(0.33));
      vec3 env = tc * (0.04 + 0.5 * band * az + 0.12 * smoothstep(0.0, 1.0, Rr.y)) * min(wgt, 2.0) * K;
      lpsAdd = env * heroGloss * (heroGloss > 0.6 ? (0.25 + lum) * 0.9 : fr * 0.5) * comp;
      if (heroGloss > 0.6) irr *= 0.65;
    }
    if (heroMode > 2.5) { // self-lit content: chillers and deeper rooms
      irr = vec3(0.0);
      if (heroMode < 3.5) alb = pow(alb, vec3(1.25));
      lpsAdd = alb * (heroMode > 3.5 ? 1.3 : 0.75) * mix(0.8, 1.5, night) * comp;
    }
    metalnessFactor = 0.0;
  }
  encl = mix(0.92, 0.98, depthIn);
  if (role == 11) encl = 0.95;
  if (role == 10) { // far stand-in for the lit hall
    float cellN = lmH(vec2(floor(vLmUv.x / 2.5), floor(vLmUv.y / 1.2)));
    irr *= 0.45 + 0.9 * cellN * step(1.0, vLmUv.y);
  }
  if (kind == 3 && par > 0.5) { // boarded ceiling with painted battens
    vec2 q = vLmUv / vec2(1.25, 1.5);
    vec2 w = vec2(pxMin) / vec2(1.25, 1.5);
    float bat = max(lpsLine(q.x * 0.5, 0.018, w.x * 0.5), lpsLine(q.y, 0.016, w.y));
    
    float panel = lmH(floor(vec2(q.x * 0.5 + 0.5, q.y + 0.5)));
    alb *= mix(vec3(1.0, 0.95, 0.82), vec3(1.0), night) * (0.86 + 0.28 * textureGrad(uLpsSurf, vLmUv / vec2(4.4, 2.4), duv / vec2(4.4, 2.4), dvv / vec2(4.4, 2.4)).r) * (0.95 + 0.08 * panel) * mix(vec3(1.0), vec3(0.88, 0.88, 0.88), bat);
    // shadow gathers beside each rafter and in the valleys
    float rb = abs(fract(vLmUv.x / 2.5 + 0.5) - 0.5) * 2.5;
    irr *= mix(0.85, 1.0, smoothstep(0.0, 0.4, rb));
    // dust gathers low on the slopes
    alb *= 1.0 - 0.1 * smoothstep(3.5, 6.0, min(au, abs(fc.y - ${f(R)})));
  } else if (kind == 2) { // timber-look planks with grey stone bands
    bool hallF = par < -0.5;
    // One run of planks follows the corridor; elsewhere they run out along each aisle.
    const float X0 = -7.0, X1 = 21.0;
    bool lane = hallF && lp.x > X0 && lp.x < X1;
    float fa = lane ? 0.0 : fc.z * 0.785398, fcs = cos(fa), fsn = sin(fa);
    vec2 fu = hallF ? (lane ? vec2(lp.z, lp.x) : vec2(fc.y, fc.x)) : vLmUv;
    mat2 toF = hallF ? mat2(fsn, fcs, fcs, -fsn) : mat2(1.0, 0.0, 0.0, -1.0);
    // short weathered boards laid from scans
    float span = ${FLOOR_SPAN};
    vec2 gu = fu / span, gdx = toF * dpx.xz / span, gdy = toF * dpy.xz / span;
    vec4 scan4 = textureGrad(uLpsTiles, gu, gdx, gdy);
    vec3 scan = 2.0 * scan4.rgb;
    vec3 wood = alb * max(scan, vec3(0.05));
    // broad, unrepeated drift in tone across the hall
    float drift = lmN(lp.xz * 0.18) * 0.6 + lmN(lp.xz * 0.7 + 3.0) * 0.4;
    wood *= 0.93 + 0.14 * drift;
    float scuff = clamp((0.92 - textureGrad(uLpsSurf, lp.xz / 11.0, dpx.xz / 11.0, dpy.xz / 11.0).g) * 3.0, 0.0, 1.0);
    float grime = textureGrad(uLpsSurf, lp.xz / 5.3 + 0.3, dpx.xz / 5.3, dpy.xz / 5.3).b, fr0 = clamp(0.61 - 1.0 * (dot(scan4.rgb, vec3(0.333)) - 0.48), 0.3, 0.9);
    wood *= (1.0 - 0.1 * scuff) * (0.92 + 0.16 * grime);
    // traffic dulls the walking lines; dirt stays along the edges
    float worn = clamp(hm.a + (lmN(lp.xz * 1.3) - 0.5) * 0.3, 0.0, 1.0);
    float edgeG = 1.0 - hm.r;
    wood = mix(wood, lpsSat(wood, 0.88) * 1.04, worn * 0.5);
    wood *= 1.0 - 0.25 * edgeG;
    float band = 0.0;
    if (hallF) {
      float az = abs(fu.x);
      wood = lpsBoards(wood, scan, gu, az, pxMin);
      float bw = max(pxMin, 0.004);
      band = lpsTiles(fu, lp.xz, lane ? 1.0 : 0.0, pxMin);
      // At the two race gates the boards ease into the tone of the paving outside.
      if (abs(lp.z) > abs(lp.x) && fc.y > ${f(THRESHOLD.d - 4)}) {
        float sill = smoothstep(${f(THRESHOLD.d - 3.5)}, ${f(THRESHOLD.d - 0.2)}, fc.y + (drift - 0.5) * 0.8);
        band = max(band, 0.7 * smoothstep(0.3, 1.0, sill));
        // Levels matched by eye to the paving at each gate; the entrance is dimmer on its left.
        float tone = lp.z > 0.0 ? mix(0.6, 1.05, smoothstep(-5.0, 4.0, lp.x)) : 2.2;
        irr = mix(irr, vec3(1.7, 1.62, 1.53) * tone, sill * lpsOn);
        lpsAdd *= 1.0 - 0.7 * sill * lpsOn;
      } else band = max(band, smoothstep(${f(A - 1.2)}, ${f(A - 1.2)} + bw, fc.y));
    }
    // honed grey slabs, 1.2 x 0.6 m
    vec2 sq = vec2(fu.y, fu.x) / vec2(1.2, 0.6);
    sq.x += mod(floor(sq.y), 2.0) * 0.5;
    vec2 se = (0.5 - abs(fract(sq) - 0.5)) * vec2(1.2, 0.6);
    float mott = textureGrad(uLpsSurf, lp.xz / 2.3 + lmH(floor(sq)), dpx.xz / 2.3, dpy.xz / 2.3).b;
    vec3 stone = vec3(0.12, 0.124, 0.135) * (0.7 + 0.6 * mott) * (0.94 + 0.12 * lmH(floor(sq) + 3.0)) * (1.0 - 0.4 * lpsJoint(min(se.x, se.y), 0.004, pxMin, 0.6)) * (1.0 - 0.25 * edgeG);
    alb = mix(wood, stone, band);
    // satin finish, broken up plank by plank and by use
    rough = mix(0.62, 0.55, worn) + (fr0 - 0.5) * 0.2;
    if (hallF) lpsAdd *= clamp(1.6 - 1.2 * fr0, 0.4, 1.4) * (1.1 - 0.5 * scuff) * (0.75 + 0.5 * grime);
  }
  irr *= 0.3 + 0.7 * ao;
#ifdef LM_SCAN_RENDER
  lmBakeLight = vec3(0.0);
  lmBakeSky = mix(1.0, bakeSky, role == 1 || role == 7 ? 0.8 : 0.3);
#endif
}
if (role == 3) {
  emit = lpsSat(alb, 1.3) * mix(vec3(1.0), vec3(1.12, 0.96, 0.78), street) * mix(mix(0.45, 1.5, within), mix(2.6, 3.6, within), night) * compE * wgt;
  lpsAdd = emit * 0.6 * night;${SIGN_EMIT}
  irr *= 0.25;
  alb *= 0.3;
  rough = 0.5 + (lmN(wq * 1.5) - 0.5) * 0.2;
} else if (role == 4) {
  emit = t3.rgb * mix(vec3(1.0), vec3(1.15, 0.8, 0.45), street) * mix(t5.w, mix(1.8, 5.0, street), night) * compE * wgt;
  lpsAdd = emit * 2.5 * night;
} else if (role == 5) {
  emit = alb * vec3(1.0, 0.86, 0.64) * 2.4 * night * uLmGlow * compE;
} else if (role == 6) { // glazing seen from below, each pane a little different
  float fr = max(lpsLine(vLmUv.x / 1.2, 0.04, pxMin / 1.2), lpsLine(vLmUv.y / 1.6, 0.03, pxMin / 1.6));
  float pane = 0.85 + 0.25 * lmH(floor(vLmUv / vec2(1.2, 1.6) + 0.5));
  vec3 skyC = vec3(0.9, 0.97, 1.08) * mix(2.2, 0.03, night) * pane + vec3(0.8, 0.78, 0.75) * 0.1 * night;
  emit = skyC * (1.0 - fr * 0.85) * wgt * comp;
  alb *= 0.5;
} else if (role == 0) {
  emit += alb * warm * wgt * night * uLmGlow * (1.0 - 0.8 * clamp(lmGlass, 0.0, 1.0)) * mix(1.0, 0.45, baked);
} else if (role == 2) {
  emit += alb * vec3(0.6, 0.6, 0.64) * wgt * 0.5 * night * uLmGlow;
} else if (role == 8) { // outer glazing: faint spill from the hall
  emit = warm * lmGlass * wgt * night * uLmGlow * (0.5 + lmN(lp.xz * 0.4));
} else if (role == 9) {
  emit = t3.rgb * night * uLmGlow * wgt * mix(1.0, 2.5, smoothstep(20.0, 50.0, distance(cameraPosition, vLmWorld)));
}
if (role == 1) alb = lpsSat(alb, mix(1.25, kind == 2 ? 1.0 : kind == 1 ? 1.0 : 1.1, night));
if (role == 12) alb = lpsSat(alb, 1.25);
if (role == 13) { alb = lpsSat(alb, 1.05); lpsKeep = 0.0; }${GRADE_BODY}
if (kind == 1) { alb = lpsSat(alb, mix(1.0, 0.6, night)) * mix(1.0, 0.8, night) * (0.75 + 0.5 * lmN(lp.xz * 0.9 + lp.y * 0.6)); rough = 0.8; metalnessFactor = 0.0; }
if (inside) lpsSpecK = mix(1.0, kind == 5 ? 0.6 : kind == 1 ? 0.05 : 0.2, night);

roughnessFactor = clamp(rough, 0.08, 1.0);
diffuseColor.rgb = alb;
totalEmissiveRadiance = emit;
if (inside) {
  #ifdef SR_LIT
  srIndoorMix = encl;
  srSkyVis = 0.6;
  srLocalIrradiance = irr * comp;
  #else
  lmAO = mix(0.75, 0.45, depthIn) * (0.4 + 0.6 * ao);
  totalEmissiveRadiance += alb * (1.0 - metalnessFactor * 0.7) * irr * 0.27;
  #endif
}
`;

// City light arrives unshadowed; the hall's own fittings carry its night look.
const LIT = /* glsl */`
reflectedLight.directDiffuse *= lpsKeep * lpsShade;
reflectedLight.directSpecular *= lpsKeep * lpsShade;
#if defined(SR_LIT) && defined(STANDARD)
// City lights add unshadowed fill here; keep the hall's own light.
vec3 lpsOwn = min(srLocalIrradiance * srAO * material.diffuseContribution * RECIPROCAL_PI * clamp(lmOcc, 0.0, 1.0), reflectedLight.indirectDiffuse);
reflectedLight.indirectDiffuse = lpsOwn + (reflectedLight.indirectDiffuse - lpsOwn) * lpsFill;
#endif
reflectedLight.indirectDiffuse *= lpsShade;
reflectedLight.indirectSpecular *= lpsShade * lpsSpecK;
totalEmissiveRadiance += lpsAdd;
`;

// Cut-out surfaces must keep to roles ext and hall and kinds plain and iron: the other roles and kinds
// read the solid twin's textures.
function ubers() {
  const uniforms: Record<string, THREE.IUniform> = { uLpsAtlas: { value: signTexture() }, uLpsMap: { value: hallMap() }, uLpsHero: { value: heroTexture() }, uLpsSurf: { value: scanTexture(getPhotos().surface, false) }, uLpsTiles: { value: scanTexture(getPhotos().tiles) }, uLpsServed: served.hidden, uLpsCut: { value: 0 } };
  Object.assign(uniforms, lightUniforms());
  const ext = { pass: 'double' as const, pars: pars(), code: body(), lit: LIT };
  return {
    solid: extendUber({ ...ext, id: 'lps-9', uniforms }),
    cut: extendUber({ ...ext, id: 'lps-cut-8', twin: 'lps-9', uniforms: { ...uniforms, uLpsMap: { value: maskTexture() }, uLpsCut: { value: 1 } } }),
  };
}
let cache: ReturnType<typeof make> | undefined;
export const look = () => (cache ??= make());
export type Look = ReturnType<typeof make>;

function make() {
  const { solid, cut } = ubers();
  const sf = (role: Role, spec: SurfaceSpec, m: THREE.Material = solid): Surface => surface({ variation: 0.12, ...spec, shift: ROLE[role], uber: m });
  const P = (foot: number, streak: number, swing: number, kind: keyof typeof KIND = 'plain') => [foot, streak, swing, KIND[kind]];
  // Only the broad surfaces receive a lightmap; fine members keep the hand-shaped light.
  const hall = (spec: SurfaceSpec) => sf('hall', { wet: 0, roughness: 0.65, grime: 0.05, bake: false, params: P(0.5, 0.15, 0.16), ...spec });
  const ext = (spec: SurfaceSpec) => sf('ext', { bake: false, params: P(0.7, 0.5, 0.15), ...spec });
  const wood = (color: number, roughness = 0.6, scanStrength = 1) => hall({ color, roughness, variation: 0.2, scan: 'timber', scanStrength, params: P(0.5, 0.1, 0.14, 'wood') });
  const metal = (color: number, roughness: number, metalness: number) => hall({ color, roughness, metalness, params: P(0.3, 0.15, 0.1, 'metal'), scan: 'metal-brushed' });
  const lamp = (color: number, intensity: number, day: number) => sf('lamp', { color: 0xd8d4cc, glow: { mode: 'emit', color, intensity, day }, wet: 0, bake: { density: 0, opacity: 0 } });
  // hero surfaces: lmU1 = (mode 0 solid, 1 photo, 2 cut-out, 3 deep room, 4 self-lit; gloss)
  const hero = (color: number, mode: number, gloss = 0) => sf('hero', { color, wet: 0, roughness: 0.7, variation: 0, grime: 0, bake: false, params: [0, 0, 0, 0, mode, gloss, 0, 0] });
  return {
    heroMatte: hero(0xffffff, 1, 0.15),
    heroTile: hero(0x8c867c, 1, 0.3),
    heroFood: hero(0xffffff, 1, 0.4),
    heroSteelT: hero(0xc0c0c0, 1, 0.9),
    heroCut: hero(0xffffff, 2),
    heroDeep: hero(0xffffff, 3),
    heroGlow: hero(0xffffff, 4),
    heroSteel: hero(0x9a9ea2, 0, 1),
    heroBlack: hero(0x1c1b1a, 0, 0.3),
    heroCeil: hero(0x8a867e, 0),
    heroFloor: hero(0x4a403a, 0, 0.3),
    heroWood: hero(0x4a3426, 0, 0.2),
    roof: sf('roof', { color: 0x5e3f3c, scan: 'clay-tile', scanStrength: 1.2, variation: 0.3, roughness: 0.82, bake: { density: 0.6 } }),
    ridge: ext({ color: 0x503b39, roughness: 0.82, scan: 'concrete', scanStrength: 0.6, bake: false }),
    gutter: ext({ color: 0x84827e, roughness: 0.6, metalness: 0.2, scan: 'metal-painted' }),
    trim: ext({ color: 0xb0aea8, roughness: 0.7, grime: 0.12, scan: 'metal-painted', scanStrength: 0.6 }),
    white: ext({ color: 0xc8c7c2, roughness: 0.72, grime: 0.15, scan: 'render', scanStrength: 0.8, params: P(0.7, 0.5, 0.15, 'paint'), bake: { density: 1.5 } }),
    whiteShade: ext({ color: 0xaeada8, roughness: 0.72, scan: 'render', scanStrength: 0.8, params: P(0.7, 0.5, 0.15, 'paint') }),
    louvre: ext({ color: 0xc0bfba, color2: 0x6a6966, pattern: 'louvres', cell: [4, 0.16], fill: [0.55, 1] }),
    vent: ext({ color: 0x84817e, color2: 0x3a3736, pattern: 'louvres', cell: [4, 0.12], fill: [0.5, 1] }),
    winExt: ext({ color: 0x3e4648, color2: 0xc8c7c2, pattern: 'curtain', cell: [0.45, 0.8], fill: [0.82, 0.9], reflect: 0.4, glow: { mode: 'emit', color: 0xffe0b8, intensity: 0.5 } }),
    deck: ext({ color: 0xa09f9a, scan: 'concrete', roughness: 0.88 }),
    glazing: sf('glazing', { color: 0x5e6a70, color2: 0xa8acac, pattern: 'curtain', cell: [1.0, 1.5], fill: [0.9, 0.95], reflect: 0.45, variation: 0.3, relief: 0.3, coated: true }),
    zinc: ext({ color: 0x74787a, pattern: 'fins', color2: 0x5a5e62, cell: [0.5, 4], fill: [0.85, 1], relief: 0.5, metalness: 0.2, roughness: 0.65 }),
    drumWall: ext({ color: 0xbdbcb6, color2: 0x86857f, pattern: 'louvres', cell: [4, 0.25], fill: [0.7, 1], relief: 0.6, bake: {} }),
    pave: ext({ color: 0x6a6866, scan: 'paving', roughness: 0.85, variation: 0.2, params: P(0, 0, 0.1, 'pave'), bake: { density: 0.5 } }),
    kerb: ext({ color: 0x6a6966, scan: 'concrete', roughness: 0.88 }),
    stone: ext({ color: 0x66645f, scan: 'granite', roughness: 0.75, params: P(0.7, 0.4, 0.15, 'stone') }),
    soil: ext({ color: 0x3e342c, scan: 'concrete', roughness: 1 }),
    grate: ext({ color: 0x55524e, color2: 0x1e1c1a, pattern: 'fins', cell: [0.08, 1], fill: [0.5, 1], metalness: 0.3, roughness: 0.6, bake: false }),

    iron: hall({ color: 0x244a32, roughness: 0.55, metalness: 0.05, params: P(0.6, 0.25, 0.18, 'iron'), variation: 0.12, scan: 'metal-painted', scanStrength: 0.7 }),
    ironCut: sf('hall', { params: P(0, 0, 0, 'iron'), color: 0x244a32, roughness: 0.55, metalness: 0.05, wet: 0, bake: { opacity: 0.4, density: 0 } }, cut),
    trimCut: sf('ext', { color: 0xb4b2ac, roughness: 0.7, bake: { opacity: 0.4, density: 0 } }, cut),
    rafter: hall({ color: 0xc4c0b8, roughness: 0.8, params: P(0, 0, 0, 'ceil') }),
    rail: hall({ color: 0x3a4a40, roughness: 0.5, params: P(0.3, 0, 0.1, 'rail') }),
    railTop: hall({ color: 0x8a7048, roughness: 0.4, params: P(0, 0, 0.1, 'brass') }),
    plinth: hall({ color: 0x5e5a54, roughness: 0.8, scan: 'granite', scanStrength: 0.8, params: P(0.6, 0.2, 0.1, 'stone') }),
    ceil: hall({ params: P(0, 0, 0.1, 'ceil'), color: 0xcfcbc2, roughness: 0.85, scan: 'render', scanStrength: 0.6, bake: {} }),
    fanBack: sf('fan', { color: 0x8a847a, roughness: 0.75, wet: 0, pattern: 'planks', cell: [5, 0.4], variation: 0.2, relief: 0.3, bake: false }),
    floor: hall({ params: P(0, 0, 0, 'floor'), color: FLOOR_COLOR, roughness: 0.62, variation: 0.1, bake: { density: 1.3 } }),
    sky: sf('sky', { color: 0x9aa4a8, roughness: 0.4, wet: 0, bake: false }),
    sign: sf('sign', { color: 0xffffff, wet: 0, roughness: 0.5, bake: { density: 0, emit: { color: 0xffe6cc, intensity: 1.5 } } }),
    print: sf('print', { color: 0xe8e8e8, wet: 0, roughness: 0.65, bake: false }),
    back: sf('lit', { color: 0xffffff, wet: 0, roughness: 0.7, bake: { density: 0, emit: { color: 0xffeedd, intensity: 0.6 } } }),
    dial: sf('dial', { color: 0xf4f4f4, roughness: 0.5, bake: false }),
    bulb: lamp(0xffe6c8, 5, 0.35),
    marker: lamp(0xffc890, 2.4, 0.3),
    strip: lamp(0xfff0dc, 2.4, 0.5),
    grey: hall({ color: 0x55524e, roughness: 0.75, scan: 'concrete', scanStrength: 0.4 }),
    dark: hall({ color: 0x32302e, roughness: 0.6 }),
    steel: metal(0x76787a, 0.42, 0.55),
    wood: wood(0x6a4c38),
    walnut: wood(0x4a3628, 0.55),
    black: hall({ color: 0x222120, roughness: 0.55, metalness: 0.15 }),
    kitchen: hall({ color: 0x5e5a54, roughness: 0.5, params: P(0.4, 0.2, 0.14, 'wall') }),
    steelDark: metal(0x5c5f62, 0.5, 0.45),
    keg: hall({ color: 0x9a9c9e, roughness: 0.45, metalness: 0.25, params: P(0.3, 0.15, 0.1, 'metal'), scan: 'metal-brushed' }),
    ember: lamp(0xff6a20, 1.6, 0.3),
    alu: metal(0x808282, 0.55, 0.4),
    counters: [0x5c4434, 0x6e6258, 0x74523e, 0x4a4038, 0x84705a, 0x5a4a40].map((c) => wood(c, 0.62, 0.7)),
    tileW: hall({ color: 0xc4c0b6, roughness: 0.45 }),
    mosaic: hall({ color: 0xc8c6c0, roughness: 0.45, params: P(0.4, 0, 0.1, 'mosaic') }),
    greenTile: hall({ color: 0x2c463c, roughness: 0.4, params: P(0.4, 0.1, 0.14, 'wall') }),
    // matte sintered-stone worktops: dark with pale veining, or a cool grey
    topDark: hall({ color: 0x3a3634, roughness: 0.6, scan: 'granite', scanStrength: 0.8 }),
    topGrey: hall({ color: 0x8e8e8c, roughness: 0.62, scan: 'granite', scanStrength: 0.8 }),
    terrazzo: hall({ color: 0x8e8a84, roughness: 0.4, params: P(0, 0, 0.1, 'terrazzo') }),
    mansard: [0x6a4a3a, 0x6e6a66, 0x7a5a40].map((color) => hall({ color, roughness: 0.7 })),
    kioskGreen: hall({ color: 0x1e302c, roughness: 0.6 }),
    panel: hall({ color: 0xa89880, roughness: 0.7 }),
    striped: hall({ color: 0xc8c4b8, roughness: 0.9, params: P(0, 0.2, 0.06, 'stripe') }),
    card: hall({ color: 0x9a7c58, roughness: 0.9 }),
    trays: [0x4a4440, 0x5a3e30, 0x3e7a7a, 0x3a3a3c].map((color) => hall({ color, roughness: 0.55, params: [] })),
    bag: hall({ color: 0xd0ccc4, roughness: 0.6, params: [] }),
    tileB: hall({ color: 0x46587a, roughness: 0.45 }),
    woodLight: wood(0xa08468),
    marble: hall({ color: 0xb2b0aa, roughness: 0.32, scan: 'granite', scanStrength: 0.5 }),
    china: hall({ color: 0xcac8c2, roughness: 0.35, params: [] }),
    stallWall: hall({ params: P(0.8, 0.4, 0.2), color: 0x7a7268, color2: 0x70685e, pattern: 'planks', cell: [4, 0.25], roughness: 0.8, relief: 0.35, variation: 0.15, scan: 'timber', scanStrength: 0.6, bake: {} }),
    stallRoof: hall({ color: 0x8a867f, roughness: 0.85, scan: 'concrete', bake: { density: 0.5 } }),
    accents: [0x96463a, 0x445a70, 0xa8864a, 0x506650, 0x5a4638, 0x2e2c2a].map((color) => hall({ color })),
    stools: [0x9cb0a4, 0xa8b4aa, 0x94a8a0, 0x8e9a94].map((color) => hall({ color, roughness: 0.6, bake: false })),
    food: [0xa87a40, 0x8a4a36, 0xb8a474, 0x627a4a].map((color) => hall({ color, roughness: 0.55, params: [] })),
    goods: [0xb4ae9e, 0x8c7a60, 0x5e6a74, 0x8a5a50, 0x6e7a62, 0xd0a830].map((color) => hall({ color, roughness: 0.7, params: P(0.3, 0, 0.15) })),
    red: hall({ color: 0x9a2e26, roughness: 0.5 }),
    glass: surface({ color: 0xa8bcc0, roughness: 0.1, metalness: 0.2, opacity: 0.14, variation: 0, wet: 0 }),
    glassC: hall({ color: 0x80909a, roughness: 0.2, metalness: 0.4, params: [] }),
    fan: hall({ color: 0x9c9ea0, roughness: 0.6, metalness: 0.2 }),
    bronze: hall({ color: 0x8e7454, roughness: 0.45, metalness: 0.7 }),
    awning: hall({ color: 0x3a3836, roughness: 0.9, scan: 'fabric', params: P(0, 0.2, 0.08, 'cloth') }),
    awningTop: ext({ color: 0x383634, roughness: 0.9, scan: 'fabric', params: P(0, 0.3, 0.08, 'cloth') }),
    parasol: [0xc8c0ae, 0xbeb6a4, 0x6a3634].map((color) => hall({ color, roughness: 0.92, scan: 'fabric', params: P(0, 0.2, 0.06, 'cloth') })),
    screen: hall({ color: 0x8a8a88, roughness: 0.65, metalness: 0.15 }),
    bunting: [0xb85a62, 0xc8a650, 0x5a84a4, 0xc08494].map((color) => hall({ color, roughness: 0.85 })),
    farBand: sf('far', { color: 0x68625a, wet: 0, bake: false }),
    festoon: sf('night', { color: 0xc8bca0, glow: { mode: 'emit', color: 0xffc070, intensity: 8 }, bake: false }),
    drumIn: hall({ color: 0xc8c4ba, color2: 0x98948c, pattern: 'louvres', cell: [4, 0.25], fill: [0.75, 1], bake: {} }),
    pot: hall({ color: 0x7a766e, scan: 'cast-stone', roughness: 0.85 }),
  };
}
