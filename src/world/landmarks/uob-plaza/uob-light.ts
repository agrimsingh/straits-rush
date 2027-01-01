// Daylight response of UOB Plaza: warm granite, separated facets in shade, recessed glazing that mirrors sky and neighbours.
// Night lighting is in uob-light-night.ts.
import { POD, T2 } from './plan';
import { BAY1, G1, G2, Q1, Q2 } from './uob-geo-plan';
import { UF_GLASS_LIT, UF_LIT, UF_PARS, UF_POST, UF_REST } from './uob-light-front';
import { UN_LIT, UN_PARS, UN_POST, UN_REST } from './uob-light-night';

const f = (v: number) => v.toFixed(3);

export const UL_PARS = UF_PARS + UN_PARS + /* glsl */`
const vec3 UL_TINT = vec3(1.080, 1.000, 0.900); // granite tint
const float UL_GAIN = 0.740; // overall daylight gain
const float UL_CONTRAST = 0.350; // contrast kept in the ambient light
const float UL_FORM = 0.650; // separation of facets in shade
const float UL_FORM_DARK = 0.700; // share of that separation on the darker side, from afar
const float UL_FORM_NEAR = 0.550; // the same up close
const float UL_FOLD = 0.600; // occlusion in inside corners and above setbacks
const float UL_REFL = 0.600; // reflection in punched windows
const float UL_FOLLOW = 0.040; // share of face light returned by glass
const float UL_BLUE = 1.100; // saturation of punched glazing
const float UL_JOINT = 0.600; // panel joints
const float UL_COURSE = 0.500; // grey courses along sill and head
const float UL_RECESS = 1.300; // depth of openings
const float UL_STRIP = 1.500; // reflection in glazed strips and curtain walls
const float UL_VARY = 0.300; // variation between panes
const float UL_FROST = 0.9; // gain on frosted glass
const float UL_ROOM = 0.9; // gain on lobby glazing
const float UL_HGRAD = 0.200; // brightening with height
const float UL_PODIUM = 0.880; // gain on the podium
const float UL_SELF = 0.700; // shadow thrown across inside corners
const float UL_SUN = 0.800; // gain on direct sun
const float UL_KNEE = 0.9; // where highlights start to roll off up close
const float UL_KNEE_FAR = 1.100; // the same from afar
const float UL_NEAR = 0.650; // gain on the near stretch
const float UL_FAR = 1.450; // gain on the far stretch
const float UL_GLASS_FAR = 1.150; // glass gain on the far stretch
const float UL_CALM = 0.300; // evening out of reflections in punched windows
const float UL_LINK = 0.700; // gain on the glazed links and bowed bay
const float UL_TWO = 1.060; // gain on Plaza Two
const float UL_TEX = 0.700; // granite texture
const float UL_STRIP_SAT = 0.800; // saturation of glazed strips
const float UL_WARM = 0.9; // warmth on facets turned to the key
const float UL_COOL = 0.500; // coolness on facets turned away
const float UL_GIND = 0.600; // independence of glass from facet shading
const float UL_GFLOOR = 0.800; // least sky in curtain glazing
const vec2 UL_TURN = vec2(0.506, 0.862); // turn of the shade key from the sun

float ulMix = 0.0;       // share of this shading
vec3 ulA = vec3(0.0);    // stone albedo
float ulK = 1.0;         // form factor on ambient
float ulSunK = 1.0;      // self shadow
float ulG = 0.0;         // glass cover
vec3 ulGlass = vec3(0.0);  // glass radiance in exposed units, independent of face light
vec3 ulGlassL = vec3(0.0); // glass response to face light

float ulL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float ulEx() {
#ifdef SR_LIT
  return srBound ? max(srExposure, 0.3) : 1.0;
#else
  return 1.0;
#endif
}
vec3 ulSun() {
#ifdef SR_LIT
  return srSunDir;
#else
  return normalize(vec3(0.67, 0.62, 0.41));
#endif
}
float ulDayW() {
#ifdef SR_LIT
  return srBound ? smoothstep(0.02, 0.3, srSunDir.y) * (1.0 - smoothstep(0.2, 0.9, max(srOvercast, srRain))) : 1.0;
#else
  return 1.0;
#endif
}

// Where a point sits on a tower. lp: position in the site frame, n: local normal.
// fold: metres to the nearest inside corner. kind 0 axis face, 1 diagonal face, 2 bay front, 3 bay chamfer, 4 bay return, 5 tip.
struct UlF { float fold; float kind; float two; float tier; };
UlF ulFace(vec2 lp, vec2 n, float y) {
  UlF F;
  F.two = lp.x > 60.0 ? 1.0 : 0.0;
  vec2 r = lp - F.two * vec2(${f(T2[0])}, ${f(T2[1])});
  vec2 q = abs(r);
  float a = max(q.x, q.y), b = min(q.x, q.y);
  vec2 an = abs(n);
  bool axis = max(an.x, an.y) > 0.97;
  float S, D;
  if (F.two < 0.5) {
    if (y < ${f(G1.bay)}) {
      F.tier = 0.0;
      if (axis && a > 19.0) { F.kind = 2.0; F.fold = 9.0; }
      else if (axis) { F.kind = 0.0; F.fold = b - 9.3; }
      else if (b < 2.0 && a > 21.0) { F.kind = 5.0; F.fold = 2.55 - b * 1.414; }
      else if (a > ${f(BAY1.at)} - 0.3) { F.kind = 3.0; F.fold = 9.0; }
      else { F.kind = 4.0; F.fold = (a - ${f(Q1.s1)}) * 1.05; }
      return F;
    }
    if (y < ${f(G1.s1)}) { S = ${f(Q1.s1)}; D = ${f(Q1.d1)}; F.tier = 1.0; }
    else if (y < ${f(G1.d1)}) { S = ${f(Q1.s2)}; D = ${f(Q1.d1)}; F.tier = 2.0; }
    else { S = ${f(Q1.s2)}; D = ${f(Q1.d3)}; F.tier = y < ${f(G1.s2)} ? 3.0 : 4.0; }
  } else {
    if (y < ${f(G2.oct)}) {
      F.tier = 0.0; F.fold = 9.0;
      F.kind = axis ? 0.0 : 1.0;
      return F;
    }
    S = ${f(Q2.s3)};
    if (y < ${f(G2.d)}) { D = ${f(Q2.d2)}; F.tier = 1.0; } else { D = ${f(Q2.d4)}; F.tier = 2.0; }
  }
  float c = D - S;
  if (axis) { F.kind = 0.0; F.fold = b - c; }
  else { F.kind = 1.0; F.fold = (c - b) * 1.414; }
  return F;
}

// Sky and neighbouring towers seen in the glazing. R reflected ray, y height, s metres along the wall.
vec3 ulEnv(vec3 R, float y, float s) {
  vec3 sun = ulSun();
  vec2 rh = normalize(R.xz + 1e-4);
  float az = atan(rh.y, rh.x);
  // neighbours stand to the south and east; the river opens to the north-west
  float city = smoothstep(-0.7, 0.6, dot(rh, normalize(vec2(0.55, 0.85))));
  float u = az * 9.0 + s * 0.035;
  float blk = lmH(vec2(floor(u), 3.0));
  float blk2 = lmH(vec2(floor(u * 2.3), 8.0));
  float top = mix(60.0, 170.0, city) * (0.55 + 0.9 * blk) + 20.0 * blk2;
  float hit = y + R.y / max(length(R.xz), 0.2) * 110.0;
  float sky = smoothstep(top - 6.0, top + 6.0, hit);
  float el = clamp(R.y, 0.0, 1.0);
  vec3 skyC = mix(vec3(0.62, 0.74, 0.95), vec3(0.26, 0.42, 0.85), smoothstep(0.0, 0.8, el));
  // clouds
  float cl = lmN(vec2(az * 2.5 + s * 0.01, el * 4.0 + y * 0.012));
  skyC = mix(skyC, vec3(0.9, 0.93, 1.0), smoothstep(0.55, 0.8, cl) * 0.4);
  // the face opposite is lit when the ray runs away from the sun
  float opp = smoothstep(-0.2, 0.7, -dot(rh, normalize(sun.xz + 1e-4)));
  float rows = 0.85 + 0.3 * lmH(vec2(floor(u * 2.3), floor(hit / 30.0)));
  vec3 bld = mix(vec3(0.07, 0.085, 0.11), vec3(0.42, 0.41, 0.4), opp * (0.4 + 0.6 * blk)) * rows;
  bld *= 0.8 + 0.2 * step(0.4, fract(hit / 8.0));
  return mix(bld, skyC, sky);
}
`;

const UL_POST0 = /* glsl */`
if (uLmNight < 1.0 && t4.x < 0.5) {
  vec2 lp = pLoc(vLmWorld.xz), n = normalize(pRot(lmWorldN.xz) + 1e-5);
  float y = vLmWorld.y - 4.0;
  vec3 ray = normalize(vLmWorld - cameraPosition);
  bool jamb = lmU0.y > 0.5, deep = lmU0.x > 0.5 && !jamb;
  bool tower = gFam > 10.5 && abs(gFam - 15.0) > 0.5;
  bool strip = abs(gFam - 18.0) < 0.5, drum = abs(gFam - 19.0) < 0.5;
  bool pier = gFam > 15.5 && gFam < 17.5;
  bool stoneF = t0.y < 0.2;
  bool curtain = !stoneF;
  float along = pAlong(lp, n);

  // opening
  vec2 l2 = lo, pn = pane, pm2 = pm, q2 = pf;
  float cv = cov;
  float res = 1.0 - smoothstep(0.35, 0.9, max(w.x, w.y));

  float day = 1.0 - uLmNight;
  ulMix = day;
  vec3 sun = ulSun();
  vec2 sunL = pRot(sun.xz);
  float ndl = dot(lmWorldN, sun);
  // ---- stone
  vec3 alb = vLmColor.rgb;
  float tex = 1.0;
  float nearK = 1.0 - smoothstep(0.08, 0.3, max(fw.x, fw.y));
  if (stoneF) {
    alb = mix(vec3(ulL(alb)), alb, 0.5) * UL_TINT;
    if (!jamb) {
      vec2 jc = vec2(cell.x / 2.0, cell.y / 3.0);
      vec2 jg = (uv - l2 * cell) / jc, jw = fw / jc;
      float j = max(fCov(jg.x, -0.015 / jc.x, 0.015 / jc.x, jw.x), fCov(jg.y, -0.015 / jc.y, 0.015 / jc.y, jw.y));
      float pv = (lmH(floor(jg) + side) - 0.5) * nearK;
      tex *= (1.0 - 0.35 * j * UL_JOINT) * (1.0 + pv * 0.08 * UL_JOINT);
      tex *= 1.0 + (lmN(vec2(along * 0.05, y * 0.03) + 7.0) - 0.5) * 0.08;
      if (uPOn > 0.5) {
        vec2 ts = vec2(5.2, 6.5);
        tex *= mix(1.0, clamp(ulL(pTile(P_STONE, uv / ts, fw / ts)) / 0.495, 0.7, 1.3), UL_TEX);
      }
      if (fill.y > 0.1) {
        float bh = 0.3 / cell.y;
        float course = max(fCov(g.y, l2.y - bh, l2.y, w.y), fCov(g.y, l2.y + fill.y, l2.y + fill.y + bh, w.y));
        tex *= 1.0 - 0.3 * course * UL_COURSE;
        // soft shade gathered around each opening
        vec2 e = vec2(0.25) / cell;
        float sur = fCov(g.x, l2.x - e.x, l2.x + fill.x + e.x, w.x + e.x) * fCov(g.y, l2.y - e.y, l2.y + fill.y + e.y, w.y + e.y);
        tex *= 1.0 - 0.18 * sur * UL_RECESS;
        // pale surrounds on a few windows
        float blk = floor(id.y / 11.0), at = 2.0 + floor(lmH(vec2(blk, side)) * 7.0);
        float pick = cell.y < 6.0 ? step(abs(mod(id.y, 11.0) - at), 0.5) * step(0.5, mod(id.x, 2.0)) * step(lmH(vec2(blk, side + 4.0)), 0.6) : 0.0;
        if (!tower) pick = cell.y > 8.0 ? step(abs(mod(id.x, 15.0) - 1.5), 1.0) + step(abs(mod(id.x, 15.0) - 12.5), 1.0) : 0.0;
        vec2 fe = vec2(0.3) / cell;
        float outer = fCov(g.x, l2.x - fe.x, l2.x + fill.x + fe.x, w.x) * fCov(g.y, l2.y - fe.y, l2.y + fill.y + fe.y, w.y);
        tex = mix(tex, 1.45, pick * outer * 0.6);
      }
      if (abs(gFam - 15.0) < 0.5 && y < 21.0) tex *= 1.0 - 0.22 * max(fIn(y, 12.8, 13.3, fw.y), fIn(y, 15.2, 15.45, fw.y));
    }
  }
  // ---- recess
  float rec2 = deep ? 0.32 : (stoneF ? 0.4 : 0.05) * UL_RECESS;
  vec3 tgW = inverseTransformDirection(lmTg, viewMatrix);
  float inner2 = 1.0;
  float rvK = 0.6;
  if (!deep && stoneF) {
    vec2 ps2 = pm2 + par * rec2;
    vec2 e2 = min(ps2, pn - ps2);
    inner2 = clamp(0.5 + min(e2.x, e2.y) / max(fw.x, fw.y), 0.0, 1.0);
    inner2 = mix(0.85, inner2, res);
    // reveal facing the sun is lit
    float sideS = ps2.x < 0.0 ? dot(tgW, sun) : -dot(tgW, sun);
    rvK = ps2.y > pn.y ? 0.42 : (0.55 + 0.5 * max(sideS, 0.0) * step(0.0, ndl));
    rvK = mix(0.6, rvK, res);
  }
  if (jamb) rvK = lmWorldN.y < -0.5 ? 0.5 : lmWorldN.y > 0.5 ? 0.9 : 0.72;
  float gK = cv * inner2;
  // sun shadow inside the opening
  float sh = 1.0;
  if (stoneF && ndl > 0.02) {
    vec2 so = vec2(dot(tgW, sun), sun.y) / max(ndl, 0.25) * rec2;
    vec2 sp = pm2 + so;
    vec2 e3 = min(sp, pn - sp);
    sh = clamp(0.5 + min(e3.x, e3.y) / (max(fw.x, fw.y) + 0.05), 0.0, 1.0);
    sh = mix(0.6, sh, res);
  }
  // ---- glass
  float r1b = lmH(sid + 3.7), r2b = lmH(grp + 5.3);
  vec3 R = reflect(ray, lmWorldN);
  R = normalize(R + vec3(tgW.x, 0.0, tgW.z) * (r1b - 0.5) * 0.06 * res + vec3(0.0, (r2b - 0.5) * 0.05 * res, 0.0));
  float ndv = clamp(-dot(ray, lmWorldN), 0.0, 1.0);
  float fres = 0.1 + 0.6 * pow(1.0 - ndv, 4.0);
  vec3 env = ulEnv(R, y, along);
  float satG = strip ? UL_STRIP_SAT : UL_BLUE;
  env = mix(vec3(ulL(env)), env, satG);
  float reflK2 = strip || curtain ? UL_STRIP : UL_REFL;
  if (curtain) env = max(env, vec3(0.30, 0.36, 0.45) * UL_GFLOOR);
  if (stoneF) env = mix(env, vec3(0.36, 0.40, 0.46), UL_CALM);
  if (curtain && !strip) reflK2 *= UL_LINK;
  float vary = 1.0 + (r2b - 0.5) * UL_VARY * res * (strip ? 0.3 : 1.0);
  // blinds behind some panes
  float bl = step(0.8, lmH(grp + 9.1)) * (1.0 - step(0.3 + 0.6 * r1b, 1.0 - q2.y)) * res * (strip || curtain ? 0.0 : 1.0);
  float headK = mix(1.0, mix(0.55, 1.0, smoothstep(0.0, 0.45, 1.0 - q2.y)), res * (stoneF ? 1.0 : 0.2));
  if (tower && stoneF && cell.y > 6.0) headK *= 1.0 - 0.7 * fIn(q2.y, 0.47, 0.53, fw.y / pn.y);
  vec3 tint = vec3(0.74, 0.95, 1.18);
  tint = mix(vec3(1.0), tint, satG);
  vec3 envN = env / 0.45;
  float fr = 0.7 + 2.0 * fres;
  ulGlass = env * tint * reflK2 * 0.1 * fr * vary * headK;
  ulGlassL = tint * UL_FOLLOW * vary * (0.4 + 0.6 * sh) * headK * (1.0 + 1.2 * bl)
    + envN * tint * reflK2 * 0.1 * fr * vary * headK;
  if (strip) {
    // slim mullions
    float mu = max(fCov(g.x, -0.04, 0.04, w.x), fCov(g.y, -0.05, 0.05, w.y));
    gK = 1.0 - mu * 0.8; cv = gK; alb = vec3(0.3);
  }
  vec3 st = alb * tex;
  if (jamb) st = alb * rvK;
  else st = mix(st, alb * rvK, cv * (1.0 - inner2) / max(1.0 - gK, 1e-3));
  ulA = st;
  ulG = gK;
  // ---- form
  float k = 1.0;
  if (tower && !drum && !pier && !jamb) {
    UlF F = ulFace(lp, n, y);
    k *= 1.0 - UL_FOLD * exp(-max(F.fold, 0.0) / 3.0);
    if (F.kind == 4.0) k *= 1.0 - 0.5 * UL_FOLD;
    // above a setback
    float base = F.two < 0.5 ? (F.tier < 0.5 ? -99.0 : F.tier < 1.5 ? ${f(G1.bay)} : F.tier < 2.5 ? ${f(G1.s1)} : ${f(G1.d1)}) : (F.tier < 0.5 ? -99.0 : F.tier < 1.5 ? ${f(G2.oct)} : ${f(G2.d)});
    k *= 1.0 - 0.6 * UL_FOLD * exp(-max(y - base, 0.0) / 4.0);
    // shadow thrown across an inside corner by the neighbouring facet
    if (F.fold < 8.9 && ndl > 0.0) {
      vec2 r = lp - F.two * vec2(${f(T2[0])}, ${f(T2[1])});
      vec2 sg = sign(r);
      bool sw = abs(r.x) < abs(r.y);
      vec2 s2 = sw ? (sunL * sg).yx : sunL * sg;
      // direction toward the corner in folded space
      vec2 toC = F.kind == 0.0 ? vec2(0.0, -1.0) : F.kind == 1.0 ? vec2(-0.7071, 0.7071) : vec2(-1.0, 0.0);
      vec2 nn = sw ? (n * sg).yx : n * sg;
      float tc = dot(s2, toC), tn = max(dot(s2, nn), 0.05);
      if (tc > 0.0) {
        float depth = F.two < 0.5 && F.tier < 0.5 ? 5.0 : 4.0;
        float len = min(depth * tc / tn, 12.0);
        ulSunK = 1.0 - UL_SELF * (1.0 - smoothstep(len - 0.6, len + 0.6, F.fold));
      }
    }
  }
  if (drum) k *= 0.6;
  if (!tower) k *= UL_PODIUM;
  else if (lp.x > 60.0) k *= UL_TWO;
  k *= pForm(lp, y, y > ${f(POD.soffit + 1)} ? max(lmWorldN.y, 0.0) : lmWorldN.y);
  ulK = k;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5), day);
  metalnessFactor = mix(metalnessFactor, 0.0, day);
  roughnessFactor = mix(roughnessFactor, 0.7, day);
  normal = normalize(mix(normal, lmN0, day));
  lmOcc = mix(lmOcc, 1.0, day);
  lmScanMask *= 1.0 - day;
  totalEmissiveRadiance *= 1.0 - day;
  pAdd = vec3(0.0); pKeep = 1.0; pSpec = 1.0; pShade = 1.0; pOn = 0.0; pGlass = 0.0;
} else if (uLmNight < 1.0 && uPOn > 0.5) {
  pAdd *= UL_ROOM;
}
`;

export const UL_POST = UL_POST0 + UF_POST + UN_POST;

const UL_REST0 = /* glsl */`
if (uLmNight < 1.0) {
  float day = 1.0 - uLmNight;
  if (kind > 0.5 && kind < 1.5 && t0.y < 0.2) {
    vec2 lp = pLoc(vLmWorld.xz), n = normalize(pRot(lmWorldN.xz) + 1e-5);
    float y = hgt;
    ulMix = day;
    vec3 alb = vLmColor.rgb;
    alb = mix(vec3(ulL(alb)), alb, 0.5) * UL_TINT;
    float tex = 1.0;
    vec2 wq = vec2(pAlong(lp, n), y);
    if (lmU0.z > 0.0 && wallK > 0.5) {
      vec2 jc = vec2(1.3, 1.3), jg = wq / jc, jw = qw / jc;
      float j = max(fCov(jg.x, -0.015 / jc.x, 0.015 / jc.x, jw.x), fCov(jg.y, -0.015 / jc.y, 0.015 / jc.y, jw.y));
      tex *= 1.0 - 0.35 * j * UL_JOINT;
      tex *= 1.0 + (lmH(floor(jg) + 11.0) - 0.5) * 0.08 * UL_JOINT * (1.0 - smoothstep(0.2, 0.6, max(jw.x, jw.y)));
      tex *= 1.0 - 0.25 * fCov((y - 0.6) / 2.6, 0.0, 0.12, qw.y / 2.6) * step(1.0, y) * UL_COURSE;
      tex *= 1.0 - 0.2 * (1.0 - smoothstep(0.1, 1.0, y));
    }
    if (uPOn > 0.5 && wallK > 0.5) {
      vec2 ts = vec2(5.2, 6.5);
      tex *= mix(1.0, clamp(ulL(pTile(P_STONE, wq / ts, qw / ts)) / 0.495, 0.7, 1.3), UL_TEX);
    }
    ulA = alb * tex;
    ulK = pForm(lp, y, y > ${f(POD.soffit + 1)} ? max(lmWorldN.y, 0.0) : lmWorldN.y);
    if (lp.x > ${f(POD.x0 - 1)} && lp.x < ${f(POD.x1 + 1)} && y < ${f(POD.upper + 2)}) ulK *= UL_PODIUM;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5), day);
    metalnessFactor = mix(metalnessFactor, 0.0, day);
    roughnessFactor = mix(roughnessFactor, 0.7, day);
    lmScanMask *= 1.0 - day;
    pAdd = vec3(0.0); pKeep = 1.0; pSpec = 1.0; pShade = 1.0; pOn = 0.0;
  } else if (kind > 4.5 && kind < 5.5 && uPOn > 0.5) {
    pAdd *= UL_FROST * vec3(0.9, 1.0, 1.05);
  }
}
`;

export const UL_REST = UL_REST0 + UF_REST + UN_REST;

const UL_LIT0 = /* glsl */`
if (ulMix > 0.0) {
  float ex = ulEx();
  vec3 dd = reflectedLight.directDiffuse * 2.0 * ex, di = reflectedLight.indirectDiffuse * 2.0 * ex;
  float y = vLmWorld.y - 4.0;
  vec3 sun = ulSun();
  float dw = ulDayW();
  float ei = ulL(di), ed = ulL(dd) * ulSunK;
  // form in shade: faces turned toward the bright side of the sky and the sunlit city opposite
  vec2 sh = normalize(sun.xz + 1e-4);
  vec2 nh = normalize(lmWorldN.xz + 1e-4);
  float wallK = 1.0 - smoothstep(0.5, 0.8, abs(lmWorldN.y));
  vec2 key = vec2(sh.x * UL_TURN.x + sh.y * UL_TURN.y, sh.y * UL_TURN.x - sh.x * UL_TURN.y);
  float form = dot(nh, key);
  // The camera's adaptive tone shows the near stretch of river-run about 2.5x brighter than the far one; ease part of it.
  float farK = smoothstep(165.0, 215.0, length(cameraPosition.xz - vec2(-257.0, -271.0)));
  float fk = 1.0 + UL_FORM * (form < 0.0 ? form * mix(UL_FORM_NEAR, UL_FORM_DARK, farK) : form) * wallK * dw;
  float ufT = 0.0, ufE = 1.0, ufS = ufW * dw * mix(1.0, UF_FARFORM, farK);
  if (ufW > 0.0) {
    vec2 nl = pRot(nh);
    ufT = ufSide(nl) * wallK * ufS * ufF;
    ufE = mix(1.0, ufForm(nl), wallK * ufF * ufS) * mix(1.0, ufK, dw) * mix(1.0, UF_GAINF, ufW * dw * farK) * mix(1.0, UF_CLOSE, ufW * dw * (1.0 - smoothstep(80.0, 140.0, ufDist())));
    fk = mix(fk, 1.0, ufS);
  }
  float hg = 1.0 + UL_HGRAD * (smoothstep(10.0, 160.0, y) - 0.5);
  // compress ambient
  float piv = 0.5;
  float ai = piv * pow(clamp(ei, 0.05, 3.0) / piv, UL_CONTRAST);
  float bal = mix(UL_NEAR, UL_FAR, farK);
  ai *= fk * hg * ulK;
  float ad = ed * ulK * UL_SUN;
  float e = (ai + ad) * UL_GAIN * mix(1.0, bal, dw);
  float kn = mix(UL_KNEE, UL_KNEE_FAR, farK);
  if (e > kn) e = kn + (e - kn) / (1.0 + (e - kn) / (kn * 0.6));
  float sunS = ad / max(ai + ad, 1e-3);
  vec3 tintA = mix(vec3(1.0), vec3(0.95, 0.99, 1.06), dw);
  vec3 tintD = mix(vec3(1.0), vec3(1.07, 1.0, 0.9), dw);
  vec3 lc = mix(tintA, tintD, max(sunS, UL_WARM * smoothstep(0.0, 0.8, form) * wallK * dw));
  lc = mix(lc, vec3(0.9, 0.98, 1.12), UL_COOL * smoothstep(0.0, 0.8, -form) * wallK * dw);
  lc *= mix(vec3(1.0), vec3(1.06, 1.0, 0.9), UF_TINT * ufW * dw * (1.0 - 0.6 * farK));
  lc *= mix(vec3(1.0), vec3(1.08, 1.0, 0.88), UF_WARM * max(ufT, 0.0));
  lc *= mix(vec3(1.0), vec3(0.93, 0.99, 1.08), UF_COOL * max(-ufT, 0.0));
  vec3 stoneC = ulA * e * ufE * lc;
  vec3 glassC = ulGlass * mix(1.0, UL_GLASS_FAR, farK) * mix(0.35, 1.0, dw) * mix(1.0, ulK, 0.7) + ulGlassL * e * (1.0 - 0.4 * sunS) / mix(1.0, fk, UL_GIND);
  if (ufW > 0.0) glassC = mix(ufSat(glassC, ufGS) * ufGK, ufG * ufBal(), ufGM);
  vec3 outC = mix(stoneC, glassC, ulG) / ex * ulMix;
  float keep = 1.0 - ulMix;
  reflectedLight.directDiffuse = reflectedLight.directDiffuse * keep + outC * sunS;
  reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * keep + outC * (1.0 - sunS);
  reflectedLight.directSpecular *= keep; reflectedLight.indirectSpecular *= keep;
}
`;

export const UL_LIT = UL_LIT0 + UF_LIT + UN_LIT;

export const UL_GLASS_LIT = /* glsl */`
if (uLmNight < 0.99) totalEmissiveRadiance *= 0.9;
` + UF_GLASS_LIT;

/** Skip shading that the daylight path replaces outright. */
export const ulSkipDay = (code: string, when: string) => `if (!(uLmNight <= 0.0 && (${when}))) {\n${code}\n}\n`;
