// Daylight on the lower floors and street frontage of UOB Plaza, laid over uob-light.ts:
// firmer light and shade between facets, deeper glazing, a shaded undercroft and darker green lobby glass.
import { PIERS, POD, T2 } from './plan';
import { G1, G2 } from './uob-geo-plan';

const f = (v: number) => v.toFixed(3);
const CX = (POD.x0 + POD.x1) / 2;

export const UF_PARS = /* glsl */`
const float UF_FAR = 1.600; // gain on authored radiance on the far stretch
const float UF_TURN = 0.900; // turn of the key from the sun, in radians
const float UF_LIT = 2.100; // gain on faces in full light
const float UF_MID = 1.420; // gain on faces in half light
const float UF_SHADE = 0.720; // gain on faces in shade
const float UF_DARK = 0.600; // gain on faces turned fully away
const float UF_FARFORM = 0.700; // share of the new shaping from afar
const float UF_GAINF = 1.080; // overall gain from afar
const float UF_CLOSE = 1.150; // extra gain right beside the complex
const float UF_WARM = 0.600; // warmth of lit faces
const float UF_COOL = 0.800; // coolness of shaded faces
const float UF_TINT = 0.500; // warmth of all granite
const float UF_CANYON = 0.080; // light lost toward the street
const float UF_FOLD = 0.200; // extra occlusion in inside corners
const float UF_NOTCH = 0.200; // occlusion of the faces set back between the bays of Plaza One
const float UF_GAP = 0.200; // occlusion in the gaps beside the podium
const float UF_SWEEP = 0.080; // falloff across broad faces
const float UF_CORNICE = 0.350; // shadow under cornices
const float UF_POD = 1.050; // gain on the podium
const float UF_BOW = 0.800; // rounding of the bowed bay
const float UF_COURSE = 0.150; // grey courses
const float UF_DEEP = 0.120; // shade around openings
const float UF_JOINT = 0.180; // panel joints
const float UF_JAMB = 0.750; // gain on reveals
const float UF_GROW = 1.050; // growth of openings from afar
const float UF_WIN = 0.680; // gain on punched glazing
const float UF_WINF = 0.820; // the same from afar
const float UF_BLUE = 0.600; // saturation of punched glazing
const float UF_COH = 0.350; // reflection shared across a wall
const float UF_VARY = 0.300; // variation between panes
const float UF_HEAD = 0.300; // shade under window heads
const float UF_BLIND = 0.800; // blinds
const float UF_GFOLLOW = 0.500; // how far glass follows the shaping
const float UF_STRIP = 0.550; // gain on glazed chamfers
const float UF_BAY = 0.022; // radiance of the bowed bay
const float UF_LINK = 0.022; // radiance of the glazed links
const float UF_SLAB = 0.800; // grid and slab edges in the links
const float UF_ROOM = 0.220; // lobby interiors
const float UF_ROOMSAT = 0.700; // saturation of lobby interiors
const float UF_GREEN = 0.800; // green cast of lobby glazing
const float UF_NEWROOM = 0.800; // share of the reworked lobby
const float UF_OLDK = 0.700; // gain on the earlier lobby
const float UF_DEPTH = 1.300; // parallax of interiors
const float UF_LAMP = 1.000; // fittings inside
const float UF_MIRROR = 0.040; // reflection in lobby glazing
const float UF_FROST = 0.120; // frosted glazing
const float UF_HALL = 0.130; // interior of the banking hall
const float UF_HALLF = 0.600; // gain on frosted glazing under the podium
const float UF_HALLD = 0.950; // share of the hall seen through its frosted front
const float UF_SOFFIT = 0.040; // soffit of the podium
const float UF_ARCH = 1.100; // gain on the arched beam
const float UF_PIER = 1.500; // stone under the podium
const float UF_PAVE = 0.500; // paving under the podium
const float UF_METAL = 0.800; // metalwork under the podium
float ufW = 0.0;          // share of this layer
float ufK = 1.0;          // extra shaping of the light on stone
float ufF = 1.0;          // how much facet shaping this surface takes
vec3 ufG = vec3(0.0);     // authored glass radiance in exposed units
float ufGM = 0.0;         // share of that glass
float ufGK = 1.0;         // gain on the earlier glass
float ufGS = 1.0;         // saturation kept in the earlier glass
vec3 ufC = vec3(0.0);     // radiance that replaces the surface, in exposed units
float ufR = 0.0;          // share of that replacement
float ufM = 1.0;          // multiplier on surfaces left to the scene light

float ufL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 ufSat(vec3 c, float s) { return max(mix(vec3(ufL(c)), c, s), vec3(0.0)); }
float ufIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
float ufEx() {
#ifdef SR_LIT
  return srBound ? max(srExposure, 0.3) : 1.0;
#else
  return 1.0;
#endif
}
float ufDay() {
#ifdef SR_LIT
  return srBound ? smoothstep(0.02, 0.3, srSunDir.y) * (1.0 - smoothstep(0.2, 0.9, max(srOvercast, srRain))) : 1.0;
#else
  return 1.0;
#endif
}
vec2 ufSunH() {
#ifdef SR_LIT
  return normalize(srSunDir.xz + 1e-4);
#else
  return normalize(vec2(0.667, 0.409));
#endif
}
float ufDist() { return length(cameraPosition.xz - vec2(-257.0, -271.0)); }
float ufFar() { return smoothstep(165.0, 215.0, ufDist()); }
// Authored radiance follows the same balance between the near and far stretches as the stone.
float ufBal() { return mix(1.0, UF_FAR, ufFar()) * mix(0.4, 1.0, ufDay()); }
float ufWeight() { return (1.0 - uLmNight) * step(0.5, uPOn); }

// Key light in the site frame: the sun's bearing turned toward the river, as in uob-light.ts.
vec2 ufKey() {
  vec2 s = ufSunH();
  float c = cos(UF_TURN), n = sin(UF_TURN);
  return pRot(vec2(s.x * c + s.y * n, s.y * c - s.x * n));
}
// Gain on a wall facing n: full light, half light, shade, deep shade.
float ufForm(vec2 n) {
  float t = dot(n, ufKey());
  if (t > 0.4) return mix(UF_MID, UF_LIT, smoothstep(0.4, 0.95, t));
  if (t > -0.35) return mix(UF_SHADE, UF_MID, smoothstep(-0.35, 0.4, t));
  return mix(UF_DARK, UF_SHADE, smoothstep(-0.95, -0.35, t));
}
// -1 in shade .. 1 in full light
float ufSide(vec2 n) { return clamp((dot(n, ufKey()) - 0.35) * 1.6, -1.0, 1.0); }

// Metres inside the podium footprint.
float ufUnder(vec2 lp) { return min(min(lp.x - ${f(POD.x0)}, ${f(POD.x1)} - lp.x), min(lp.y - ${f(POD.z0)}, ${f(POD.z1)} - lp.y)); }

// Broad reflection of sky and neighbouring towers, shared by every pane of a wall. Around 1.
float ufSky(float x, float y, vec3 ray, vec2 n, float scale) {
  vec2 uv = vec2(x / scale + ray.x * 0.5 + ray.z * 0.3 + n.x * 0.6 + n.y * 0.35, 0.52 + 0.3 * pFold(y / (scale * 0.8) + ray.y * 0.6));
  return clamp(ufL(pOnce(P_REFL, uv, vec2(0.012))) / 0.56, 0.5, 1.5);
}

// The street opposite in lobby glazing: trees below, towers and sky above.
vec3 ufMirror(float x, float y, vec3 ray, vec2 n, vec2 fw, float blur) {
  vec2 r = pRot(ray.xz);
  float across = clamp(pAlong(r, n) / max(-dot(r, n), 0.35), -2.5, 2.5);
  vec2 uv = vec2(x / 50.0 + across * 0.4 + n.x * 0.7 + n.y * 0.3, 0.25 + y / 28.0 + ray.y * 0.7);
  return ufSat(pOnce(P_REFL, uv, fw / 40.0 + blur), 0.5);
}

// Interior behind the banking hall glazing.
vec3 ufHall(vec2 p, vec2 fw) {
  vec3 rm = pOnce(P_HALL, vec2(p.x / 28.0 + 0.5, 0.06 + clamp((p.y - 0.3) / 11.5, 0.0, 1.0) * 0.6), fw / 22.0);
  float l = ufL(rm);
  vec3 o = ufSat(rm, 0.5) / (1.0 + l * 2.5) * UF_HALL * vec3(0.88, 1.03, 1.0);
  // fittings stay bright
  o += vec3(1.0, 0.88, 0.7) * smoothstep(0.45, 0.8, l) * 0.025 * UF_LAMP;
  // teal counters along the floor, as in commons-137279416
  float cnt = ufIn(p.y, 0.7, 1.8, fw.y) * step(0.5, lmH(vec2(floor(p.x / 6.0), 3.0))) * pCov(p.x / 6.0, 0.15, 0.85, fw.x / 6.0);
  o += vec3(0.002, 0.014, 0.017) * cnt * UF_LAMP;
  return o;
}

// Clear street glazing. Returns radiance in exposed units on the near stretch.
vec3 ufClear(vec2 lp, float y, vec2 n, vec3 ray, vec2 fw) {
  bool hall = lp.x > 50.0 && lp.x < 88.5 && lp.y > -22.0;
  bool two = !hall && lp.x > 60.0;
  vec2 c = hall ? vec2(72.0, 5.0) : two ? vec2(${f(T2[0])}, ${f(T2[1])}) : vec2(0.0);
  vec2 r = pRot(ray.xz);
  float into = max(-dot(r, n), 0.3);
  vec2 d = clamp(vec2(pAlong(r, n), ray.y) / into, vec2(-1.6), vec2(1.6));
  float x = pAlong(lp - c, n);
  vec2 p = vec2(x, y) + d * UF_DEPTH;
  float ndv = clamp(-dot(r, n), 0.0, 1.0);
  float fres = 0.06 + 0.6 * pow(1.0 - ndv, 4.0);
  float pr = lmH(floor(vec2(x, y) / vec2(2.0, 3.0)) + n * 5.0);
  vec3 mir = ufMirror(x + (pr - 0.5) * 0.6, y, ray, n, fw, 0.006);
  if (hall) {
    vec3 o = ufHall(p, fw) + mir * UF_MIRROR * 0.25;
    return o * mix(1.0, 0.6, smoothstep(7.0, 12.0, y));
  }
  bool front = !two && max(abs(n.x), abs(n.y)) > 0.97 && dot(lp, n) > 20.0;
  float top = two ? ${f(G2.lobby)} : ${f(G1.lobby)};
  vec3 rm;
  float v = (p.y - 0.3) / 11.5;
  if (front) {
    // the round screen stands behind the entrance only
    rm = pOnce(P_LOBBY, vec2(p.x / 22.0 + 0.5, v), fw / 16.0);
  } else {
    rm = pTex(P_LOBBY, vec2(0.02 + 0.38 * pFold(p.x / 9.0 + n.x * 0.4 + n.y * 0.2), 1.0 - clamp(v, 0.0, 1.0)), fw / 16.0) * 1.15;
  }
  float l = ufL(rm);
  // compress the pale marble so the lobby reads as a dim interior through green glass
  vec3 o = ufSat(rm, UF_ROOMSAT) / (1.0 + l * 0.8) * UF_ROOM * mix(vec3(1.0), vec3(0.78, 1.06, 1.02), UF_GREEN);
  o += vec3(1.0, 0.85, 0.65) * smoothstep(0.5, 0.8, l) * 0.06 * UF_LAMP;
  float side = mix(1.0, ufForm(n), 0.5);
  o += mir * UF_MIRROR * (0.5 + 2.5 * fres) * side * vec3(0.85, 1.03, 1.0) * (0.9 + 0.2 * pr);
  // shade under the head of the opening
  o *= mix(1.0, 0.7, smoothstep(top - 6.0, top - 3.0, y));
  // keep some of the earlier lobby
  vec3 old = pEase(pRoom(lp, y, n, ray, fw)) * 1.125;
  return mix(ufSat(old, 0.8) * mix(vec3(1.0), vec3(0.8, 1.05, 1.0), UF_GREEN) * UF_OLDK, o, UF_NEWROOM);
}

// Frosted green-grey glazing.
vec3 ufFrost(vec2 lp, float y, vec2 n, vec3 ray, vec2 fw) {
  float x = pAlong(lp, n);
  bool slot = lp.x > 28.0 && lp.x < 86.0 && (abs(lp.x - ${f(PIERS.xw)}) < 1.0 || abs(lp.x - ${f(PIERS.xe)}) < 1.0) && (abs(lp.y - ${f(PIERS.zn)}) < 2.5 || abs(lp.y - ${f(PIERS.zs)}) < 2.5);
  bool hall = !slot && lp.x > 50.0 && lp.x < 88.5;
  vec2 s = vec2(22.0, 10.0);
  vec3 fr = mix(P_FRM, pOnce(P_FROST, vec2(x / s.x, (y - 2.5) / s.y), fw / s), 0.45);
  vec3 mir = ufMirror(x, y, ray, n, fw, 0.015);
  fr *= mix(vec3(1.0), clamp(mir / 0.3, 0.5, 1.6), 0.3);
  fr = ufSat(fr, 0.8) * vec3(0.92, 1.04, 0.95);
  float side = mix(1.0, ufForm(n), 0.7);
  vec3 o = fr * UF_FROST * side;
  if (slot) return o * 0.4;
  if (hall) {
    vec2 r = pRot(ray.xz);
    vec2 d = clamp(vec2(pAlong(r, n), ray.y) / max(-dot(r, n), 0.3), vec2(-1.6), vec2(1.6));
    vec2 p = vec2(pAlong(lp - vec2(72.0, 5.0), n), y) + d * UF_DEPTH;
    vec3 deep = ufHall(p, fw) + mir * UF_MIRROR * 0.25;
    o = mix(o * UF_HALLF, deep, mix(UF_HALLD, UF_HALLD * 0.6, ufFar()));
    o *= mix(1.0, 0.6, smoothstep(7.0, 12.0, y));
  }
  return o;
}
`;

/** Runs after UL_POST. */
export const UF_POST = /* glsl */`
ufW = ufWeight();
if (ufW > 0.0) {
  vec2 lp = pLoc(vLmWorld.xz), n = normalize(pRot(lmWorldN.xz) + 1e-5);
  float y = vLmWorld.y - 4.0;
  vec3 ray = normalize(vLmWorld - cameraPosition);
  if (t4.x > 0.5) {
    ufC = ufClear(lp, y, n, ray, fw);
    ufR = ufW;
  } else {
    bool jamb = lmU0.y > 0.5;
    bool tower = gFam > 10.5 && abs(gFam - 15.0) > 0.5;
    bool strip = abs(gFam - 18.0) < 0.5;
    bool stoneF = t0.y < 0.2;
    bool pod = abs(gFam - 15.0) < 0.5;
    float along = pAlong(lp, n);
    float res = 1.0 - smoothstep(0.3, 0.8, max(w.x, w.y));
    float k = 1.0;
    float sd = ufSide(n), fm = ufForm(n);
    // sky closes in toward the street
    k *= mix(1.0 - UF_CANYON, 1.0, smoothstep(0.0, 70.0, y));
    if (tower && gFam < 18.5) {
      UlF F = ulFace(lp, n, y);
      vec2 r = lp - F.two * vec2(${f(T2[0])}, ${f(T2[1])});
      if (!jamb) {
        k *= 1.0 - UF_FOLD * exp(-max(F.fold, 0.0) / 4.0);
        if (F.kind == 4.0) k *= 1.0 - 0.6 * UF_FOLD;
        if (F.kind == 0.0 && F.tier < 0.5 && F.two < 0.5) k *= 1.0 - UF_NOTCH;
        // faces turned into the gap beside the podium
        float toPod = F.two < 0.5 ? n.x : -n.x;
        k *= 1.0 - UF_GAP * smoothstep(0.3, 1.0, toPod) * (1.0 - smoothstep(15.0, 45.0, y));
        // soft falloff across each broad face, away from the key
        vec2 tg = vec2(n.y, -n.x);
        float across = clamp(dot(r, tg) / 9.0, -1.0, 1.0) * dot(tg, ufKey());
        k *= 1.0 + UF_SWEEP * across;
      }
      // shadow line under the cornice of the base
      float cb = (F.two < 0.5 ? ${f(G1.base)} : ${f(G2.base)}) - 0.3;
      if (y < cb) k *= 1.0 - UF_CORNICE * exp(-(cb - y) / 0.8);
    }
    float bx = (lp.x - ${f(CX)}) / 10.0;
    float bz = min(lp.y - ${f(POD.z0 + 1.8)}, ${f(POD.z1 - 1.8)} - lp.y);
    if (pod) {
      k *= UF_POD;
      if (y < ${f(POD.top - 0.3)}) k *= 1.0 - UF_CORNICE * exp(-(${f(POD.top - 0.3)} - y) / 0.9);
      else if (y < ${f(POD.upper - 0.2)} && y > ${f(POD.top + 0.7)}) {
        k *= 1.0 - 0.8 * UF_CORNICE * exp(-(y - ${f(POD.top + 0.7)}) / 1.0);
        k *= 1.0 - 0.8 * UF_CORNICE * exp(-(${f(POD.upper - 0.2)} - y) / 0.6);
      }
      float endd = min(lp.x - ${f(POD.x0)}, ${f(POD.x1)} - lp.x);
      k *= 1.0 - 0.5 * UF_GAP * exp(-max(endd, 0.0) / 5.0);
      // round off the bowed bay
      if (abs(bx) < 1.02 && y > ${f(POD.top - 1.4)} && fill.y < 0.1 && bz < -0.25) {
        k *= 1.0 + UF_BOW * (0.35 * bx * sign(ufKey().x) - 0.35 * bx * bx + 0.05);
      }
    }
    ufK = mix(1.0, k, ufW);

    if (stoneF && !jamb) {
      float tex = 1.0;
      if (fill.y > 0.1) {
        // grey courses along sill and head
        float bh = (pod ? 0.4 : 0.45) / cell.y;
        float course = max(fCov(g.y, lo.y - bh, lo.y, w.y), fCov(g.y, lo.y + fill.y, lo.y + fill.y + bh, w.y));
        tex *= 1.0 - UF_COURSE * course;
        // deeper surround
        vec2 e = vec2(0.3, 0.3) / cell;
        float sur = fCov(g.x, lo.x - e.x, lo.x + fill.x + e.x, w.x + e.x) * fCov(g.y, lo.y - e.y * 0.5, lo.y + fill.y + e.y * 1.3, w.y + e.y);
        tex *= 1.0 - UF_DEEP * sur;
        // panel joints, readable at street distance
        vec2 jc = vec2(cell.x / max(floor(cell.x / 1.4 + 0.5), 2.0), cell.y / max(floor(cell.y / 1.8 + 0.5), 2.0));
        vec2 jg = (uv - lo * cell) / jc, jw = fw / jc;
        float j = max(fCov(jg.x, -0.025 / jc.x, 0.025 / jc.x, jw.x), fCov(jg.y, -0.025 / jc.y, 0.025 / jc.y, jw.y));
        float jn = 1.0 - smoothstep(0.2, 0.6, max(jw.x, jw.y));
        tex *= (1.0 - UF_JOINT * j * jn) * (1.0 + (lmH(floor(jg) + side + 3.0) - 0.5) * 0.25 * UF_JOINT * jn);
      } else if (abs(lmWorldN.y) < 0.5) {
        float course = fCov(y / 2.6, 0.0, 0.14, fw.y / 2.6);
        tex *= 1.0 - 0.7 * UF_COURSE * course;
        vec2 jc = vec2(1.0, 1.3), jg = vec2(along, y) / jc, jw = fw / jc;
        float j = max(fCov(jg.x, -0.025 / jc.x, 0.025 / jc.x, jw.x), fCov(jg.y, -0.025 / jc.y, 0.025 / jc.y, jw.y));
        tex *= 1.0 - UF_JOINT * j * (1.0 - smoothstep(0.2, 0.6, max(jw.x, jw.y)));
      }
      ulA *= mix(1.0, tex, ufW * (1.0 - cov));
      // reveals drawn in the shader
      ulA *= mix(1.0, UF_JAMB, ufW * cov);
      // from afar, let the openings read a little larger
      if (fill.y > 0.1 && lmU0.x < 0.5) ulG = mix(ulG, min(1.0, ulG * UF_GROW), ufW * (1.0 - res));
    }
    if (jamb) {
      float jk = UF_JAMB;
      // a reveal turned to the key catches light
      if (abs(lmWorldN.y) < 0.5) jk *= 1.0 + 0.3 * sd;
      ulA *= mix(1.0, jk, ufW);
      ufF = mix(1.0, 0.6, ufW);
    }

    // ---- glass
    vec3 gc = vec3(0.0);
    float gk = 1.0;
    float gm = 0.0, gs = 1.0;
    float follow = mix(1.0, fm / 1.3, UF_GFOLLOW) * mix(1.0, k, 0.6);
    if (stoneF && !jamb && fill.y > 0.1) {
      float rf = mix(1.0, ufSky(along, y, ray, n, 110.0), UF_COH);
      float h1 = lmH(grp + 61.0), h2 = lmH(sid + 17.0), h3 = lmH(grp + 23.0);
      float lvl = mix(UF_WIN, UF_WINF, ufFar()) * rf * follow * mix(1.0, 1.0 + (h3 - 0.5) * UF_VARY + (h2 - 0.5) * 0.4 * UF_VARY, res);
      // shade under the head
      lvl *= mix(1.0, mix(1.0 - UF_HEAD, 1.1, smoothstep(0.0, 0.5, 1.0 - pf.y)), res);
      // blinds in a few runs of windows
      float drop = h1 > 0.85 ? 0.25 + 0.4 * fract(h1 * 13.0) : 0.0;
      float bl = drop > 0.0 ? fIn(1.0 - pf.y, -1.0, drop, fw.y / pane.y) : 0.0;
      lvl *= 1.0 + bl * res * UF_BLIND;
      if (pod && cell.y < 6.0) lvl *= 1.0 - 0.5 * fIn(pm.x, pane.x * 0.5 - 0.07, pane.x * 0.5 + 0.07, fw.x) * res;
      gk = lvl; gs = UF_BLUE;
    } else if (strip) {
      // glazed chamfers: darker glass with a line at each storey
      float rf = mix(1.0, ufSky(along, y, ray, n, 90.0), 0.7);
      float fl4 = fCov(y / 4.0, 0.0, 0.22, fw.y / 4.0);
      gk = UF_STRIP * rf * follow * (1.0 - 0.55 * fl4); gs = UF_BLUE + 0.2;
      ulA *= mix(1.0, 0.6, ufW);
    } else if (gFam < 0.5 && abs(lmWorldN.y) < 0.6) {
      if (abs(bx) < 1.05 && y > ${f(POD.top)} && y < ${f(POD.upper)}) {
        // bowed bay: a curved band of dark glass with one soft highlight
        float v = clamp((y - ${f(POD.top + 1)}) / 2.9, 0.0, 1.0);
        float hl = bx - 0.4 * sign(ufKey().x);
        float curve = 0.55 + 0.45 * (1.0 - bx * bx) + 1.2 * exp(-hl * hl / 0.08);
        float mu = fCov(asin(clamp(bx, -0.99, 0.99)) * 5.0, -0.04, 0.04, fw.x / 2.0);
        gc = vec3(0.75, 1.05, 1.12) * UF_BAY * mix(1.0, curve, UF_BOW) * mix(1.15, 0.7, v);
        gc = mix(gc, vec3(0.05) * fm, mu * 0.6);
        ulG = mix(ulG, 1.0, ufW);
        gm = 1.0;
      } else if (y < ${f(POD.top)} && y > ${f(POD.soffit - 0.5)}) {
        // glazed links: grey glass in a pale grid, with slab edges
        float rf = mix(1.0, ufSky(along, y * 3.0, ray, n, 60.0), 0.6);
        float sl = fCov((y - 12.0) / 4.2, 0.0, 0.07, fw.y / 4.2);
        float gr = max(fCov(g.x, -0.035, 0.035, w.x), fCov(g.y, -0.025, 0.025, w.y));
        float pr = 0.8 + 0.4 * lmH(sid + 2.0);
        float fl = fract((y - 12.0) / 4.2);
        gc = vec3(0.9, 1.0, 1.1) * UF_LINK * rf * mix(1.0, pr, res) * mix(1.0, fm / 1.3, 0.6) * mix(1.2, 0.7, fl);
        gc = mix(gc, vec3(0.09, 0.09, 0.088) * fm / 1.3, max(sl, gr * 0.6) * UF_SLAB);
        ulG = mix(ulG, 1.0, ufW);
        gm = 1.0;
      }
    }
    ufGK = mix(1.0, gk, ufW); ufGS = mix(1.0, gs, ufW);
    ufG = gc; ufGM = gm * ufW;
  }
}
`;

/** Runs after UL_REST. */
export const UF_REST = /* glsl */`
ufW = ufWeight();
if (ufW > 0.0) {
  vec2 lp = pLoc(vLmWorld.xz), n = normalize(pRot(lmWorldN.xz) + 1e-5);
  float y = hgt;
  float under = ufUnder(lp);
  if (kind > 0.5 && kind < 1.5 && t0.y < 0.2) {
    float k = 1.0;
    bool soffit = lmU0.y < 0.01 && lmU0.z > 1.0 && lmU0.z < 1.25 && abs(lmU0.z - lmU0.w) < 0.01;
    if (soffit) {
      if (under > -0.5 && y > 9.0 && y < 12.5) {
        // the soffit and its arched edge take bounce from the paving
        bool down = lmWorldN.y < -0.5;
        vec2 g2 = (down ? lp : vec2(pAlong(lp, n), y)) / 1.5;
        float j = max(fCov(g2.x, -0.02, 0.02, qw.x / 1.5), fCov(g2.y, -0.02, 0.02, qw.y / 1.5));
        float lvl = down ? mix(1.0, 0.4, smoothstep(0.0, 14.0, under)) : UF_ARCH * mix(1.2, 0.8, smoothstep(10.4, 12.0, y));
        ufC = vec3(1.0, 0.98, 0.95) * UF_SOFFIT * lvl * (1.0 - 0.3 * j);
        ufR = ufW;
      }
    } else {
      k *= mix(1.0 - UF_CANYON, 1.0, smoothstep(0.0, 70.0, y));
      if (under > -0.5 && y < 12.0) {
        // piers under the slab keep their front lit and fall off inward
        k *= mix(1.0, UF_PIER, smoothstep(0.0, 0.5, under) * 0.6 + 0.4 * smoothstep(0.5, 6.0, under));
        k *= 1.0 - 0.3 * smoothstep(8.0, 12.0, y);
      }
      if (lmU0.z > 0.0 && wallK > 0.5) {
        float course = fCov((y - 0.6) / 2.6, 0.0, 0.14, qw.y / 2.6) * step(1.0, y);
        vec2 jc = vec2(1.3, 1.3), jg = vec2(pAlong(lp, n), y) / jc, jw = qw / jc;
        float j = max(fCov(jg.x, -0.02 / jc.x, 0.02 / jc.x, jw.x), fCov(jg.y, -0.02 / jc.y, 0.02 / jc.y, jw.y));
        ulA *= mix(1.0, (1.0 - 0.8 * UF_COURSE * course) * (1.0 - 0.8 * UF_JOINT * j * (1.0 - smoothstep(0.2, 0.6, max(jw.x, jw.y)))), ufW);
      }
      // shade at the head of the lobby piers
      if (wallK > 0.5 && under < -0.5) {
        float hd = lp.x < 40.0 ? ${f(G1.lobby)} : ${f(G2.lobby)};
        if (y < hd) k *= 1.0 - UF_CORNICE * exp(-(hd - y) / 1.2);
      }
    }
    ufK = mix(1.0, k, ufW);
  } else if (kind > 4.5 && kind < 5.5) {
    ufC = ufFrost(lp, y, n, normalize(vLmWorld - cameraPosition), qw);
    ufR = ufW;
  } else if (kind > 3.5 && kind < 4.5) {
    ufM = mix(1.0, UF_PAVE, ufW * smoothstep(-1.0, 6.0, under));
  } else if (kind > 0.5 && kind < 1.5 && under > -0.5 && y < 12.5) {
    ufM = mix(1.0, UF_METAL, ufW);
  }
}
`;

/** Runs after UL_LIT. */
export const UF_LIT = /* glsl */`
if (ufM != 1.0) {
  reflectedLight.directDiffuse *= ufM; reflectedLight.indirectDiffuse *= ufM;
  reflectedLight.directSpecular *= ufM; reflectedLight.indirectSpecular *= ufM;
  totalEmissiveRadiance *= ufM;
}
if (ufR > 0.0) {
  float keep = 1.0 - ufR;
  reflectedLight.directDiffuse *= keep; reflectedLight.indirectDiffuse *= keep;
  reflectedLight.directSpecular *= keep; reflectedLight.indirectSpecular *= keep;
  totalEmissiveRadiance = totalEmissiveRadiance * keep + ufC * ufBal() / ufEx() * ufR;
}
`;

export const UF_GLASS = /* glsl */`
if (ufWeight() > 0.0 && gl_FrontFacing) {
  vec2 lp = pLoc(vLmWorld.xz), n = normalize(pRot(lmWorldN.xz) + 1e-5);
  ufC = ufClear(lp, vLmWorld.y - 4.0, n, normalize(vLmWorld - cameraPosition), max(fwidth(vLmUv), vec2(1e-3)));
  ufR = ufWeight();
}
`;

export const UF_GLASS_LIT = /* glsl */`
if (ufR > 0.0) totalEmissiveRadiance = mix(totalEmissiveRadiance, ufC * ufBal() / ufEx(), ufR);
`;
