// One extended kit material for the whole site. Stone coursing, weathering, per-pixel uplight scallops,
// recessed windows with rooms behind them and varied clay tiles are drawn here, so every LOD shares the look.
import * as THREE from 'three';
import { extendUber, surface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { H, ORIGIN, RUNS, UP } from './plan';
import { STOREFRONT } from './storefront';

const f3 = (v: number) => v.toFixed(3);
const runsA = RUNS.map((r) => new THREE.Vector4(r.F.o[0], r.F.o[1], r.F.d[0], r.F.d[1]));
const runsB = RUNS.map((r) => new THREE.Vector4(r.L, r.s0, r.step, r.n + 100 * Math.round(r.depth * 10)));

const PARS = /* glsl */`
flat varying vec2 fuK;
uniform vec4 fuA[${RUNS.length}], fuB[${RUNS.length}];
const vec3 FU_GOLD = vec3(1.0, 0.42, 0.1);
const vec3 FU_HOT = vec3(1.0, 0.58, 0.22);

// Coverage of the periodic interval [lo, hi] under a filter of width w.
float fuCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = hi - lo;
  vec2 i = floor(s) * d + min(fract(s), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float fuIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
float fuFbm(vec2 p) { return lmN(p) * 0.55 + lmN(p * 2.17 + 5.3) * 0.3 + lmN(p * 4.9 + 1.7) * 0.15; }
float fuSq(float x) { return x * x; }

// Uplight cone rising from a fitting at the origin.
float fuCone(float dx, float h, float w, float reach) {
  float up = max(h, 0.0);
  float sp = w * (0.4 + up * 0.13);
  float rise = smoothstep(-0.1, 0.4 + abs(dx) * 0.6, h);
  return rise * (exp(-fuSq(dx / sp) * 1.8) * (0.12 + 1.2 * exp(-up / reach)) + 0.7 * exp(-fuSq(dx / w) * 2.5 - fuSq(up) / 1.5));
}
// Gold light, paler in the hot core, with a soft shoulder instead of clipping.
vec3 fuLight(float L, vec3 tint) {
  L = max(L, 0.0);
  L *= 0.6;
  return mix(tint, FU_HOT, smoothstep(0.8, 3.0, L) * 0.5) * (L / (1.0 + L * 0.35));
}
`;

const BODY = /* glsl */`
int fuMode = t7.x < 0.0 ? int(-t7.x + 0.5) : 0;
vec3 fuP = vLmWorld - vec3(${ORIGIN.map(f3).join(', ')});
vec3 fuN = lmWorldN;
vec2 fuT = normalize(vec2(fuN.z, -fuN.x) + vec2(1e-5, 0.0));
vec2 fuFw = max(fwidth(vLmUv), vec2(1e-4));
float fuPx = max(max(length(dFdx(vLmWorld)), length(dFdy(vLmWorld))) * 0.8, 1e-3);
bool fuWall = abs(fuN.y) < 0.6;
vec2 fuQ = fuWall ? vec2(dot(fuP.xz, fuT) + floor(dot(fuP.xz, fuN.xz) / 3.0) * 1.37, fuP.y) : fuP.xz;

if (fuMode >= 1 && fuMode <= 3) {
  // ---------- masonry and painted trim ----------
  int skin = int(t4.x + 0.5);
  float wth = t5.z;
  vec3 alb = vLmColor.rgb;
  vec2 bump = vec2(0.0);
  float occ = 1.0, cav = 1.0, rough = t0.x;
  float near = 1.0 - smoothstep(0.03, 0.12, fuPx);
  float fine = uLmDetail > 0.5 ? 1.0 - smoothstep(0.008, 0.03, fuPx) : 0.0;
  vec2 q = skin == 3 || skin == 7 ? vLmUv : fuQ;

  float macro = fuFbm(q * vec2(0.13, 0.17));
  float mid = fuFbm(q * vec2(0.9, 0.7) + 3.0);
  alb *= 1.0 + ((macro - 0.5) * 0.34 + (mid - 0.5) * 0.16) * wth;
  // Shanghai plaster: salt-and-pepper aggregate.
  if (fine > 0.0) alb *= 1.0 + ((lmH(floor(q * 160.0)) - 0.5) * 0.16 + (lmN(q * 38.0) - 0.5) * 0.14) * fine * wth;
  rough += (mid - 0.5) * 0.25 * wth;

  if ((skin == 1 || skin == 2 || skin == 3 || skin == 7) && fuWall) {
    // 1 ashlar, 2 channelled rustication, 3 and 7 column drums.
    bool drum = skin == 3 || skin == 7;
    vec2 cs = skin == 1 ? vec2(1.45, 0.62) : skin == 2 ? vec2(2.6, 1.1) : vec2(50.0, 1.3);
    float cy = (fuP.y - (skin == 2 ? 0.6 : 0.2)) / cs.y;
    float row = floor(cy), fy = fract(cy);
    float cx = drum ? 0.5 : q.x / cs.x + mod(row, 2.0) * 0.5 + lmH(vec2(row, 1.0)) * 0.3;
    float id = lmH(vec2(floor(cx), row + 7.0));
    float aa = 1.0 - smoothstep(0.15, 0.7, fuPx / cs.y);
    float jw = skin == 2 ? 0.06 : 0.014;
    float jy = fuCov(cy, -jw / cs.y, jw / cs.y, fuPx / cs.y);
    float jx = drum ? 0.0 : fuCov(cx, -0.012 / cs.x, 0.012 / cs.x, fuPx / cs.x) * 0.8;
    float joint = max(jy, jx);
    alb *= 1.0 + (id - 0.5) * (skin == 1 ? 0.16 : 0.08) * aa;
    alb *= mix(vec3(1.0), vec3(1.04, 1.0, 0.94), lmH(vec2(floor(cx), row)) * aa);
    alb *= 1.0 - joint * (skin == 2 ? 0.55 : 0.4);
    cav *= 1.0 - joint * 0.6;
    occ *= 1.0 - joint * 0.4;
    rough += (id - 0.5) * 0.12;
    float dy = (fy < 0.5 ? fy : fy - 1.0) * cs.y;
    float bev = (1.0 - smoothstep(0.0, (skin == 2 ? 0.16 : 0.04) + fuPx, abs(dy))) * aa;
    bump.y = -sign(dy) * bev * (skin == 2 ? 0.8 : 0.4);
    // Light from below catches the lower arris of each course.
    cav *= 1.0 + (dy > 0.0 ? 0.2 : -0.25) * bev * (skin == 2 ? 0.4 : 1.0);
    if (skin == 2) alb *= mix(1.0, 0.93 + 0.1 * fy, aa);
  }
  if (skin == 4) { // coffered soffit
    vec2 c = fract(vLmUv / 1.9), e = min(c, 1.0 - c);
    float inset = mix(0.5, smoothstep(0.1, 0.14, min(e.x, e.y)), 1.0 - smoothstep(0.1, 0.4, fuPx));
    alb *= 1.0 - 0.22 * inset; cav *= 1.0 - 0.3 * inset;
  }
  if (skin == 5 && fuWall) { // horizontally banded white cladding
    float cy = (fuP.y - ${f3(UP.foot)}) / 0.62;
    float j = fuCov(cy, 0.0, 0.16, fuPx / 0.62);
    float j2 = fuCov(cy / 3.0, 0.0, 0.12, fuPx / 1.86);
    alb *= 1.0 - 0.3 * j - 0.18 * j2; cav *= 1.0 - 0.5 * j - 0.3 * j2;
    bump.y = 0.3 * j;
  }
  if (skin == 6 && fuWall) { // pierced balustrade; v runs 0..1 over its height
    float gap = fuCov(vLmUv.x / 0.4, 0.35, 0.75, fuFw.x / 0.4) * fuIn(vLmUv.y, 0.22, 0.78, fuFw.y);
    alb *= 1.0 - 0.55 * gap; cav *= 1.0 - 0.6 * gap; occ *= 1.0 - 0.3 * gap;
  }
  if (skin == 7) { // fluting for distant columns
    float c = vLmUv.x / 0.3, aa = 1.0 - smoothstep(0.05, 0.2, fuPx);
    float fl = cos(c * 6.2831) * aa;
    alb *= 0.94 + 0.08 * fl; cav *= 1.0 + 0.3 * fl;
    bump.x = 0.6 * sin(c * 6.2831) * aa;
  }

  // Rain streaks and grime below ledges.
  if (fuWall && wth > 0.0) {
    float streak = smoothstep(0.42, 0.85, lmN(vec2(q.x * 2.6, q.y * 0.16)) * 0.65 + mix(0.5, lmN(vec2(q.x * 9.0, q.y * 0.6)), 0.3 + 0.7 * near) * 0.35);
    float y = fuP.y;
    float below = y < 7.4 ? 7.3 - y : y < 18.2 ? 18.2 - y : y < 20.8 ? 20.7 - y : y < 28.1 ? 28.0 - y : 32.1 - y;
    float drip = fuMode == 1 ? exp(-max(below, 0.0) / 2.2) : 0.45;
    float foot = fuMode == 1 ? exp(-max(y, 0.0) / 0.9) * 0.8 + exp(-max(y - ${f3(H.base)}, 0.0) / 0.5) * step(${f3(H.base)}, y) * 0.5 : 0.0;
    float dirt = clamp((streak * (0.2 + 0.5 * drip) + foot) * wth * (0.6 + 0.8 * mid), 0.0, 0.8);
    alb = mix(alb, alb * vec3(0.62, 0.58, 0.52), dirt);
    rough += dirt * 0.1;
  } else if (wth > 0.0 && fuN.y > 0.6) alb *= 0.9 + 0.12 * mid;

  float down = smoothstep(0.2, 0.8, -fuN.y), upK = 1.0 - smoothstep(0.45, 0.85, fuN.y);
  float L = t8.x * vLmInfo.y;

  if (fuMode == 1) {
    // Nearest lit facade.
    float best = 1e4, s = 0.0, o = 0.0, ri = 0.0;
    vec4 B = vec4(10.0, 0.0, 5.0, 1.0), A = vec4(0.0, 0.0, 1.0, 0.0);
    for (int i = 0; i < ${RUNS.length}; i++) {
      vec4 a = fuA[i], bb = fuB[i];
      vec2 d = fuP.xz - a.xy;
      float ss = dot(d, a.zw), oo = dot(d, vec2(-a.w, a.z));
      float outside = max(max(-ss, ss - bb.x), 0.0);
      float facing = fuWall ? abs(dot(fuN.xz, vec2(-a.w, a.z))) : 1.0;
      float cost = abs(oo + 1.5) * 0.5 + outside * 4.0 + (1.0 - facing) * 2.2 + max(oo - 1.8, 0.0) * 5.0;
      if (cost < best) { best = cost; s = ss; o = oo; A = a; B = bb; ri = float(i); }
    }
    float n = mod(B.w, 100.0), depth = floor(B.w / 100.0) / 10.0;
    float k = clamp(floor((s - B.y) / B.z + 0.5), 0.0, n - 1.0);
    float dx = s - B.y - k * B.z;
    float y = fuP.y;
    float vary = 0.8 + 0.4 * lmH(vec2(k, ri * 3.0 + floor(y / 12.0)));
    float loggia = step(0.5, depth);
    float half_ = B.z * 0.5, gapD = max(half_ - abs(dx), 0.0); // 0 midway between fittings
    float face_ = fuWall ? dot(fuN.xz, vec2(-A.w, A.z)) : 0.0;
    float L1;
    if (y < ${f3(H.base - 0.02)}) {
      // Base stays low, with pools spilling from each ground-floor opening.
      float spill = exp(-fuSq(gapD) / 5.0) * exp(-fuSq(y - 2.6) / 9.0);
      L1 = 0.05 + 0.18 * spill * vary + 0.15 * fuCone(dx, y - 0.4, 0.8, 2.5) * (1.0 - loggia) + down * 0.5;
      occ *= mix(0.6, 1.0, smoothstep(0.0, 2.5, y));
    } else if (y < ${f3(H.colTop - 0.06)} || (y < ${f3(H.colTop + 0.05)} && down > 0.5)) {
      float h = y - ${f3(H.base)}, top = max(${f3(H.colTop)} - y, 0.0);
      occ *= 1.0 - 0.4 * exp(-top / 1.3) * (1.0 - down);
      if (down > 0.5 && top < 0.6) {
        // Loggia ceiling glows above each bay.
        float c = (s - B.y) / B.z;
        float pool = 0.5 - 0.5 * cos(c * 6.2831);
        L1 = (0.6 + 2.8 * (0.45 + 0.55 * pool) * smoothstep(0.2, 2.4, -o)) * (0.85 + 0.3 * lmH(vec2(floor(c), ri)));
      } else if (loggia > 0.5 && o > -2.1) {
        // Column: a fitting at each front flank.
        float sideK = abs(dot(fuN.xz, A.zw));
        float lobe = 0.06 + 2.0 * fuSq(max(0.0, sideK * 0.7 + face_ * 0.75)) + 0.2 * max(face_, 0.0);
        L1 = 0.04 + vary * lobe * (0.4 + 3.6 * exp(-h / 3.6)) * smoothstep(0.0, 0.5, h) + 0.5 * exp(-top / 0.9);
        occ *= 1.0 - 0.3 * (0.5 - 0.5 * face_);
      } else if (loggia > 0.5) {
        // Back wall of the loggia.
        float c1 = exp(-fuSq(dx / (0.45 + h * 0.11)) * 1.5);
        float endK = smoothstep(0.4, 3.0, min(s, B.x - s));
        L1 = 0.06 + vary * (0.05 + 1.5 * c1) * (0.25 + 1.0 * exp(-h / 4.5)) * smoothstep(-0.2, 0.8, h) + 1.6 * exp(-top / 1.4) * (0.6 + 0.4 * min(abs(dx) / half_, 1.0));
        L1 *= mix(0.55, 1.0, endK);
        occ *= 0.78 * mix(0.6, 1.0, endK);
      } else {
        L1 = 0.08 + vary * 3.0 * fuCone(dx, h - 0.2, 0.9, 5.0) + 0.25 * exp(-top / 1.0);
      }
      if (top >= 0.6) L1 += down * 0.4;
    } else if (y < ${f3(H.deck - 0.05)}) {
      // Entablature, cornice soffit and the attic course above it.
      float over = exp(-fuSq(dx) / 3.0);
      L1 = 0.07 + 0.8 * exp(-max(y - ${f3(H.colTop)}, 0.0) / 0.8) * (0.4 + 0.8 * over) + 0.6 * exp(-abs(y - ${f3(H.frieze + 0.6)}) / 0.22) * (1.1 - 0.6 * over);
      L1 = mix(L1, 2.0 * (1.2 - 0.6 * over) * vary, down);
      if (y > ${f3(H.cornice + 0.05)}) L1 = 0.08 + 0.9 * exp(-(y - ${f3(H.cornice)}) / 0.5) * (0.5 + 0.7 * over) + 0.5 * exp(-(${f3(H.deck)} - y) / 0.25) * loggia;
      occ *= 1.0 - 0.35 * smoothstep(${f3(H.frieze - 0.6)}, ${f3(H.frieze + 0.5)}, y) * (1.0 - down) * step(y, ${f3(H.frieze + 0.6)});
    } else {
      // Terrace storey under the eave.
      float under = max(${f3(H.eave - 0.35)} - y, 0.0);
      L1 = 0.08 + vary * 1.7 * fuCone(dx, y - ${f3(H.deck + 0.3)}, 1.2, 3.0) + 0.8 * exp(-under / 0.6);
      L1 = mix(L1, (1.0 + 1.6 * exp(-fuSq(gapD) / 4.0)) * vary, down);
      occ *= 1.0 - 0.4 * exp(-under / 0.9) * (1.0 - down);
    }
    L = mix(0.1, L1, 1.0 - smoothstep(6.0, 9.0, best)) * t8.x * vLmInfo.y;
  } else if (fuMode == 3) {
    // Single fitting: uv is (across, up) from it; phase is the height of the lit panel.
    float h = vLmUv.y;
    L = t8.x * (t7.z + 2.6 * fuCone(vLmUv.x, h, t5.y, t5.x)) * vLmInfo.y;
    occ *= 1.0 - 0.3 * exp(-max(vLmInfo.z - h, 0.0) / 0.6);
  }
  L *= mix(upK, 1.0, 0.12);
  vec3 em = alb * fuLight(L * cav, t3.rgb) * mix(1.0, vLmColor.a, 0.3);
#ifndef SR_LIT
  alb *= 1.0 - 0.25 * uLmWetU * t7.y;
#endif
  diffuseColor.rgb = alb;
  roughnessFactor = clamp(rough, 0.05, 1.0);
  normal = normalize(lmN0 + lmTg * bump.x + lmBt * bump.y);
  totalEmissiveRadiance = em * uLmNight * uLmGlow;
  lmOcc = occ;
  lmAO = clamp(vLmColor.a * occ, 0.0, 1.0);
}

if (fuMode == 4) {
  // ---------- recessed window ----------
  // uv spans the opening; glow packs size and pane counts, phase carries the room id.
  float pk = floor(fuK.x + 0.5);
  vec2 cnt = max(vec2(mod(pk, 16.0), mod(floor(pk / 16.0), 16.0)), 1.0);
  vec2 size = vec2(mod(floor(pk / 256.0), 128.0), floor(pk / 32768.0)) * 0.1;
  float id = floor(fuK.y + 0.5);
  vec2 m = vLmUv * size;
  float px = max(fuFw.x * size.x, fuFw.y * size.y);
  vec3 V = normalize(vViewPosition);
  // Stable frame from the normal; derivative tangents shimmer at long range.
  vec3 tg = mat3(viewMatrix) * vec3(fuT.x, 0.0, fuT.y), bt = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
  vec3 rv = vec3(dot(-V, tg), dot(-V, bt), max(dot(V, lmN0), 0.2));
  vec2 par = clamp(rv.xy / rv.z, vec2(-2.5), vec2(2.5));
  vec2 g = m + par * t5.y;
  float inner = fuIn(g.x, 0.0, size.x, px) * fuIn(g.y, 0.0, size.y, px);
  float r1 = lmH(vec2(id, 1.7)), r2 = lmH(vec2(id, 5.3)), r3 = lmH(vec2(id, 9.1)), r4 = lmH(vec2(id, 13.7));

  // Joinery: outer frame, glazing bars, optional heavy transom.
  vec2 pc = g / size * cnt, pw = px / size * cnt;
  vec2 bar = min(0.035 / size * cnt, vec2(0.2));
  float fr = t5.z;
  float bars = max(fuCov(pc.x, -bar.x, bar.x, pw.x), fuCov(pc.y, -bar.y, bar.y, pw.y));
  bars = max(bars, 1.0 - fuIn(g.x, fr, size.x - fr, px) * fuIn(g.y, fr, size.y - fr, px));
  if (t7.z > 0.0) bars = max(bars, fuIn(g.y, size.y * t7.z - 0.07, size.y * t7.z + 0.07, px));
  float glass = 1.0 - bars;

  // Room behind the glass.
  vec2 rs = vec2(max(size.x + 1.2, 3.0), max(size.y + 0.8, 3.0));
  vec3 ro = vec3(clamp((g - size * 0.5) / rs + vec2(0.5, 0.55), 0.01, 0.99), 0.0);
  vec3 rd = vec3(rv.xy, rv.z) / vec3(rs, 4.5);
  vec3 tw = max((step(0.0, rd) - ro) / (rd + 1e-4), 0.0);
  float tt = min(tw.x, min(tw.y, tw.z));
  vec3 hp = ro + rd * tt;
  float room;
  if (tw.y <= tt) room = rd.y > 0.0 ? 1.25 : 0.3;
  else if (tw.z <= tt) {
    vec2 l = hp.xy - vec2(0.25 + 0.5 * r3, 0.45);
    room = 0.45 + 1.3 * exp(-dot(l, l) * 9.0) + 0.25 * hp.y;
    room *= 1.0 - 0.5 * step(hp.y, 0.3) * step(0.3, lmH(vec2(floor(hp.x * 4.0), id)));
  } else room = 0.5 + 0.4 * hp.y - 0.2 * hp.z;
  room = mix(0.75, room, 0.35 + 0.65 * (1.0 - smoothstep(0.3, 1.0, px)));

  // Curtains.
  vec2 gf = clamp(g / size, 0.0, 1.0);
  float draw = t5.x * (r4 < 0.2 ? 1.0 : r4 < 0.75 ? 0.12 + 0.3 * fract(r4 * 7.0) : 0.05);
  float curt = draw > 0.9 ? 1.0 : 1.0 - fuIn(gf.x, draw * (0.7 + 0.6 * r2), 1.0 - draw * (1.3 - 0.6 * r2), px / size.x);
  float fold = mix(0.8, 0.65 + 0.35 * sin(g.x * 28.0), 1.0 - smoothstep(0.03, 0.1, px));

  float level = step(r1, t4.x * uLmOccupancy) * (0.3 + 0.9 * r2 * r2 + 0.2 * r3);
  level = max(level, t8.x * (0.6 + 0.8 * r2));
  vec3 lc = r4 > 0.97 ? vec3(1.0, 0.62, 0.34) : mix(vec3(1.0, 0.36, 0.08), vec3(1.0, 0.56, 0.22), r3 * 0.85);
  float headSh = 1.0 - 0.5 * smoothstep(size.y - 0.45, size.y, g.y);
  vec3 frameC = t2.rgb;
  vec3 glassC = mix(vLmColor.rgb * (0.55 + 0.6 * room), vec3(0.17, 0.16, 0.14) * fold, curt * 0.7);
  vec3 reveal = frameC * (g.y < 0.0 ? 0.7 : g.y > size.y ? 0.26 : 0.4);
  float gk = glass * inner;
  float metal = (t2.w * (1.0 - curt * 0.7) + 0.3 * pow(1.0 - clamp(dot(lmN0, V), 0.0, 1.0), 3.0)) * gk;
  float rough = mix(0.6, 0.06, gk);
#if !defined(USE_ENVMAP) && !defined(SR_LIT)
  metal *= 0.35; rough = max(rough, 0.3);
#endif
  float I = level * t4.w;
  vec3 em = (lc * I * mix(room, 0.32 * fold, curt) * (0.6 + 0.4 * headSh) + vec3(1.0, 0.6, 0.3) * 0.012) * gk;
  em += frameC * FU_GOLD * 0.5 * t3.r * (1.0 - gk) * (1.3 - 0.8 * gf.y) * mix(0.8, 1.0, inner) + lc * I * 0.12 * (1.0 - inner);
  diffuseColor.rgb = mix(reveal, mix(frameC * 0.85, glassC, glass) * headSh, inner);
  roughnessFactor = rough;
  metalnessFactor = clamp(metal, 0.0, 1.0);
  normal = lmN0;
  totalEmissiveRadiance = em * uLmNight * uLmGlow;
  lmOcc = 0.8; lmAO = 0.8;
#ifdef SR_LIT
  srWetMask = 0.3; srPorosity = 0.0;
#endif
}

if (fuMode == 5) {
  // ---------- clay tiles ----------
  vec2 wq = vec2(dot(fuP.xz, fuT), fuP.y * 1.5);
  vec2 c = wq / vec2(0.3, 0.36);
  c.x += mod(floor(c.y), 2.0) * 0.5;
  float aa = 1.0 - smoothstep(0.08, 0.3, fuPx);
  vec2 f = fract(c);
  float r = lmH(floor(c));
  float patchy = fuFbm(wq * vec2(0.22, 0.4)), clump = lmN(wq * 1.6);
  vec3 alb = vLmColor.rgb * mix(vec3(0.84, 0.82, 0.84), vec3(1.1, 1.05, 1.0), smoothstep(0.25, 0.75, patchy)) * (0.95 + 0.1 * clump);
  // Weathering runs down the slope.
  alb = mix(alb, alb * vec3(0.6, 0.62, 0.66), smoothstep(0.5, 0.9, lmN(vec2(wq.x * 1.3, wq.y * 0.15))) * 0.35);
  vec3 tc = r > 0.95 ? vec3(1.15, 1.18, 1.1) : r < 0.06 ? vec3(0.78) : vec3(0.9 + 0.2 * r);
  alb *= mix(vec3(0.88), tc * (0.72 + 0.4 * f.y * (1.0 - abs(f.x - 0.5))), aa);
  diffuseColor.rgb = alb;
  roughnessFactor = 0.62 + 0.25 * clump;
  normal = normalize(lmN0 + lmTg * (f.x - 0.5) * 0.7 * aa - lmBt * 0.35 * aa);
  totalEmissiveRadiance = alb * t3.rgb * uLmNight * uLmGlow;
}

if (fuMode == 6) ${STOREFRONT}
`;

const uber = extendUber({ id: 'fullerton-r2', pars: PARS, code: BODY, vertexPars: 'flat varying vec2 fuK;', vertex: 'fuK = lmInfo.yz;', uniforms: { fuA: { value: runsA }, fuB: { value: runsB } } });

/** Any kit surface, drawn in the shared pass. */
export const S = (spec: SurfaceSpec): Surface => surface((spec.opacity ?? 1) < 1 ? spec : { ...spec, uber });

export const GOLD = 0xffa040;
const SKIN = { plain: 0, ashlar: 1, rustic: 2, drum: 3, coffer: 4, banded: 5, rail: 6, fluted: 7 };
type Skin = keyof typeof SKIN;
interface SkinOpts { skin?: Skin; weather?: number; rough?: number; light?: number; wet?: number }

function masonry(mode: number, color: number, level: number, o: SkinOpts, extra: { a?: number; b?: number; c?: number } = {}): Surface {
  return S({
    color, roughness: o.rough ?? 0.82, wet: o.wet ?? 1, variation: 0, grime: 0, seed: 1, shift: extra.b ?? 0,
    glow: { mode: 'emit', color: o.light ?? GOLD, intensity: 1, day: -1, speed: -mode, lit: SKIN[o.skin ?? 'plain'], base: extra.a ?? 0, reach: o.weather ?? 1, cluster: extra.c ?? 0, floor: level },
  });
}
/** Stone lit by the facade fittings in RUNS. */
export const facade = (color: number, k = 1, o: SkinOpts = {}) => masonry(1, color, k, o);
/** Evenly washed surface; scale with per-vertex glow. */
export const washed = (color: number, k: number, o: SkinOpts = {}) => masonry(2, color, k, o);
/** Surface lit by one fitting; draw with `spot`. */
export const spotted = (color: number, k: number, o: SkinOpts & { w?: number; reach?: number; fill?: number } = {}) =>
  masonry(3, color, k, o, { a: o.w ?? 0.9, b: o.reach ?? 3, c: o.fill ?? 0.15 });

export interface Glazing { share: number; gain: number; glass?: number; frame?: number; recess?: number; bar?: number; transom?: number; curtains?: number; floor?: number; spill?: number; reflect?: number }
/** Window drawn with `pane`. Unused kit parameters carry the settings. */
export const glazing = (o: Glazing): Surface => S({
  color: o.glass ?? 0x3a4044, color2: o.frame ?? 0xd8d2c4, reflect: o.reflect ?? 0.3, variation: 0, relief: o.gain, grime: 0, seed: 1, shift: o.curtains ?? 1, wet: 0,
  glow: { mode: 'emit', color: 0xffffff, intensity: o.spill ?? 0.3, day: -1, speed: -4, lit: o.share, base: o.recess ?? 0.25, reach: o.bar ?? 0.08, cluster: o.transom ?? 0, floor: o.floor ?? 0 },
});
export const tiles = (color: number, k: number): Surface => S({ color, roughness: 0.75, variation: 0, grime: 0, seed: 1, glow: { mode: 'emit', color: 0xffa070, intensity: k, day: -1, speed: -5 } });
export const storefront = (spec: SurfaceSpec): Surface => S({ ...spec, glow: { mode: 'emit', intensity: 0, day: -1, speed: -6 } });

