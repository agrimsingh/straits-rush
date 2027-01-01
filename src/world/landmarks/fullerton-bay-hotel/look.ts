// Surfaces of the hotel and pier: one extended kit shader for everything opaque and one for clear glass.
import { extendUber, surface, type BakeSurface, type ScanId, type Surface, type SurfaceSpec } from '../_kit/kit';
import { DECK, FRAME, H, P, PZ, WATER } from './plan';

const c = Math.cos(FRAME.rotationY).toFixed(5), s = Math.sin(FRAME.rotationY).toFixed(5);
const f1 = (v: number) => v.toFixed(2);

const PARS = /* glsl */`
float fbCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 q = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = hi - lo;
  vec2 i = floor(q) * d + min(fract(q), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float fbSq(float x) { return x * x; }
float fbIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
float fbBox(vec2 p, vec2 a, vec2 b, float w) { return fbIn(p.x, a.x, b.x, w) * fbIn(p.y, a.y, b.y, w); }
float fbK() {
#ifdef SR_LIT
  return 1.1 / max(srExposure, 0.8);
#else
  return 0.8;
#endif
}
float fbProbe(vec3 p) {
#if defined(SR_BAKE_API) && defined(SR_LIT)
  return srProbeCover(p);
#else
  return 0.0;
#endif
}
vec3 fbLocal(vec3 w) {
  vec3 p = w - vec3(${FRAME.origin.map(f1).join(', ')});
  return vec3(p.x * ${c} - p.z * ${s}, p.y, p.x * ${s} + p.z * ${c});
}
float fbSpec = 1.0, fbDiff = 1.0;
const vec3 FB_WARM = vec3(1.0, 0.90, 0.78);
const vec3 FB_LAMP = vec3(1.0, 0.76, 0.52);
vec3 fbTone(float L) {
  L = max(L, 0.0);
  return mix(FB_LAMP, FB_WARM, smoothstep(0.02, 0.7, L)) * (L / (1.0 + L * 0.3));
}
// Clifford Pier and its wings are lit warmer than the hotel.
float fbPier(vec3 p) { return 1.0 - smoothstep(${f1(PZ + 20)}, ${f1(PZ + 24)}, p.z); }
vec3 fbPierTone(float L) {
  L = max(L, 0.0);
  return mix(vec3(1.0, 0.59, 0.28), vec3(1.0, 0.74, 0.47), smoothstep(0.05, 1.2, L)) * (L / (1.0 + L * 0.3)) * 1.35;
}
// Analytic stand-in for the pier fittings: an uplight at each pier foot and a strip under the eaves.
float fbUp(float bay, float y) {
  float dx = abs(bay - floor(bay + 0.5)) * 6.0, h = max(y - 0.3, 0.0);
  float e = dx / (0.6 + h * 0.3);
  return exp(-e * e) * 3.0 / (1.0 + h * h * 0.12);
}
float fbFit(float bay, float y) {
  return fbUp(bay, y) + 0.12 + 0.5 * exp(-max(${f1(P.wall)} - y, 0.0) / 0.8) * step(y, ${f1(P.wall + 0.05)});
}
// Room behind glazing. ro: entry point in the room, box: room size. kind 0 guest room, 1 public hall.
vec3 fbRoom(vec3 ro, vec3 box, vec3 rd, float seed, float kind, out vec3 lamp) {
  lamp = vec3(0.0);
  vec3 d = rd + 1e-4;
  vec3 tw = max((step(0.0, d) * box - ro) / d, 0.0);
  float t = min(tw.x, min(tw.y, tw.z));
  vec3 h = ro + d * t;
  float tone = lmH(vec2(seed, 3.1));
  vec3 wall = mix(vec3(0.62, 0.56, 0.47), vec3(0.50, 0.42, 0.34), tone);
  vec3 col;
  if (tw.y <= t) {
    if (d.y > 0.0) {
      col = vec3(0.6, 0.57, 0.52);
      vec2 g = fract(h.xz / (kind > 0.5 ? 2.4 : 1.5)) - 0.5;
      lamp = FB_LAMP * 2.2 * smoothstep(0.12, 0.05, length(g));
      if (kind < 0.5) lamp += FB_LAMP * 0.5 * exp(-min(h.x, box.x - h.x) * 3.0);
    } else col = kind > 0.5 ? vec3(0.55, 0.50, 0.44) * (0.9 + 0.2 * lmH(floor(h.xz / 1.2))) : vec3(0.30, 0.22, 0.16) * (0.85 + 0.3 * lmH(vec2(floor(h.x * 5.0), seed)));
  } else {
    bool rear = tw.z <= t;
    float u = rear ? h.x : h.z;
    col = wall * (rear ? 1.0 : 0.72) * mix(0.7, 1.0, h.y / box.y);
    if (kind < 0.5) {
      if (rear) {
        col = mix(col, vec3(0.24, 0.15, 0.10), fbBox(h.xy, vec2(0.6, 0.0), vec2(box.x - 1.4, 1.5), 0.02));
        lamp += FB_LAMP * 0.9 * exp(-length(vec2(min(abs(h.x - 0.9), abs(h.x - (box.x - 1.7))), h.y - 1.1)) * 2.2);
      } else col = mix(col, vec3(0.35, 0.30, 0.26), fbBox(vec2(u, h.y), vec2(2.0, 1.2), vec2(3.2, 2.2), 0.02) * 0.8);
    } else {
      float px = mod(u, 4.0);
      col *= (1.0 - 0.35 * fbIn(px, 0.0, 0.5, 0.03)) * (0.45 + 0.8 * lmH(vec2(floor(u / 4.0), seed)));
      col = mix(col, vec3(0.28, 0.18, 0.12), step(h.y, 1.1) * 0.8);
      lamp += FB_LAMP * 0.6 * exp(-length(vec2(px - 2.2, h.y - 2.6)) * 1.2);
    }
#if LM_TIER >= 2
    col *= 1.0 - 0.3 * smoothstep(box.y - 0.4, box.y, h.y) - 0.25 * step(h.y, 0.12);
    if (kind < 0.5 && !rear) col *= 1.0 - 0.5 * fbBox(vec2(h.z, h.y), vec2(box.z - 1.6, 0.0), vec2(box.z - 0.6, 2.3), 0.02);
#endif
  }
  col *= 1.0 - 0.4 * h.z / box.z;
  float fd = kind > 0.5 ? 3.0 : 1.6 + tone;
  vec2 f = ro.xy + d.xy / d.z * fd;
  if (fd / d.z < t) {
    if (kind > 0.5) {
      float cell = floor(f.x / 2.6), fx = abs(fract(f.x / 2.6) - 0.5) * 2.6, r = lmH(vec2(cell, seed));
      float obj = max(step(fx, 0.6) * step(abs(f.y - 0.75), 0.06), step(abs(fx - 0.85), 0.22) * step(f.y, 0.95));
      col = mix(col, vec3(0.16, 0.12, 0.09), obj * step(0.25, r));
      lamp += FB_LAMP * 1.8 * smoothstep(0.22, 0.1, length(vec2(fx, f.y - 3.0)));
    } else {
      float fx = abs(f.x - box.x * (0.3 + 0.4 * tone));
      col = mix(col, vec3(0.36, 0.32, 0.28), step(fx, 0.45) * step(f.y, 0.8));
    }
  }
#if LM_TIER >= 3
  float f3 = box.z * 0.75;
  vec2 g3 = ro.xy + d.xy / d.z * f3;
  if (f3 / d.z < t) col = mix(col, vec3(0.7, 0.67, 0.62), step(abs(g3.x - box.x * 0.45), 1.0) * step(g3.y, 0.6) * 0.8);
#endif
  return col;
}
`;

const CODE = /* glsl */`
int role = int(lmU0.x + 0.5);
vec3 P = fbLocal(vLmWorld);
vec2 fw = max(fwidth(vLmUv), vec2(1e-4));
float px = max(fw.x, fw.y);
float near = 1.0 - smoothstep(0.02, 0.12, px);
vec3 alb = vLmColor.rgb;
vec3 Vv = normalize(vViewPosition);
vec3 rd = vec3(dot(-Vv, lmTg), dot(-Vv, lmBt), max(dot(Vv, lmN0), 0.12));
float fres = pow(1.0 - clamp(dot(Vv, lmN0), 0.0, 1.0), 4.0);
float nk = uLmNight * uLmGlow * fbK();
vec2 bump = vec2(0.0);
vec3 emit = vec3(0.0);
float rough = roughnessFactor;
totalEmissiveRadiance = vec3(0.0);
vec3 N = lmWorldN;
float wallK = 1.0 - smoothstep(0.4, 0.8, abs(N.y));
vec2 T2 = normalize(vec2(N.z, -N.x) + 1e-5);
vec2 wq = wallK > 0.5 ? vec2(dot(P.xz, T2), P.y) : P.xz;

if (role == 0) {
  // Exterior. lmU0.y skin, lmU0.z weathering, lmU0.w gain on night light. lmU1.x spacing of ledges that shed streaks.
  int skin = int(lmU0.y + 0.5);
  float wth = lmU0.z;
  vec2 q = vLmUv;
  float mid = lmN(wq * 0.35 + 3.0);
  if (skin == 1) {
    // channelled rustication
    float g = (P.y - 0.6) / 0.95, w = px / 0.95, groove = fbCov(g, 0.0, 0.16, w), aa = 1.0 - smoothstep(0.15, 0.5, w);
    alb *= (1.0 - 0.5 * groove) * (1.0 + (lmH(vec2(floor(g), 2.0)) - 0.5) * 0.06 * aa);
    lmOcc *= 1.0 - 0.5 * groove;
    bump.y += (step(0.16, fract(g)) * (1.0 - smoothstep(0.16, 0.22, fract(g))) - smoothstep(0.95, 1.0, fract(g))) * 0.3 * aa;
  } else if (skin == 2) {
    // louvres
    float g = q.y / 0.08, w = fw.y / 0.08, gap = fbCov(g, 0.0, 0.35, w), aa = 1.0 - smoothstep(0.2, 0.6, w);
    alb *= 1.0 - 0.55 * gap; lmOcc *= 1.0 - 0.5 * gap; bump.y += 0.4 * aa;
  } else if (skin == 3) {
    // standing-seam roof: q.x across the sheets, q.y up the slope
    float g = q.x / 0.5, w = fw.x / 0.5, seam = fbCov(g, 0.0, 0.1, w), aa = 1.0 - smoothstep(0.15, 0.6, w);
    float sheet = lmH(vec2(floor(g), 1.0)), run = lmH(vec2(floor(g / 6.0), 5.0));
    alb *= (0.96 + 0.08 * mix(0.5, sheet, aa)) * (0.97 + 0.06 * run) * (1.0 - 0.3 * seam);
    bump.x += (fbCov(g, 0.1, 0.2, w) - fbCov(g, 0.9, 1.0, w)) * 0.5 * aa;
    // sun fade and rain running down the pans
    float fade = lmN(q * vec2(0.06, 0.12));
    float streak = smoothstep(0.55, 0.95, lmN(vec2(q.x * 1.4, q.y * 0.07)));
    alb = mix(alb, vec3(dot(alb, vec3(0.33))) * 1.1, 0.06 * fade);
    alb *= 1.0 - 0.14 * streak - 0.12 * exp(-max(q.y, 0.0) / 1.2);
    rough += (fade - 0.5) * 0.16 + (sheet - 0.5) * 0.08 + streak * 0.1;
#if LM_TIER >= 2
    float lap = fbCov(q.y / 6.0 + 0.3, 0.0, 0.01, fw.y / 6.0);
    alb *= 1.0 - 0.2 * lap;
    bump.y += (lmN(q * vec2(2.0, 0.8)) - 0.5) * 0.03;
#endif
  } else if (skin == 4) {
    // cladding panels
    vec2 cell = vec2(1.5, 1.7), g = q / cell;
    float j = max(fbCov(g.x, 0.0, 0.012, fw.x / cell.x), fbCov(g.y, 0.0, 0.01, fw.y / cell.y));
    float r = lmH(floor(g));
    alb *= (0.96 + 0.08 * r) * (1.0 - 0.45 * j);
    rough += (r - 0.5) * 0.1;
  } else if (skin == 5) {
    // coffered soffit
    vec2 g = P.xz / 1.2;
    float j = max(fbCov(g.x, 0.0, 0.05, px / 1.2), fbCov(g.y, 0.0, 0.05, px / 1.2));
    alb *= (0.97 + 0.06 * lmH(floor(g))) * (1.0 - 0.3 * j);
  } else if (skin == 6) {
    // stone slabs
    vec2 cell = vec2(1.4, 0.7), g = q / cell;
    g.x += mod(floor(g.y), 2.0) * 0.5;
    float j = max(fbCov(g.x, 0.0, 0.01, fw.x / cell.x), fbCov(g.y, 0.0, 0.02, fw.y / cell.y));
    float r = lmH(floor(g));
    alb *= (0.95 + 0.1 * r) * (1.0 - 0.35 * j); rough += (r - 0.5) * 0.12;
  } else if (skin == 7) {
    // horizontal timber boarding
    float g = q.y / 0.14, w = fw.y / 0.14, aa = 1.0 - smoothstep(0.2, 0.7, w);
    float row = floor(g), len = q.x / 2.4 + lmH(vec2(row, 3.0));
    float r = lmH(vec2(row, floor(len)));
    float gap = fbCov(g, 0.0, 0.1, w);
    alb *= mix(vec3(1.0), vec3(0.86 + 0.28 * r) * mix(vec3(1.0), vec3(1.04, 0.98, 0.94), lmH(vec2(r, 1.0))), aa) * (1.0 - 0.45 * gap);
    alb *= 0.94 + 0.12 * lmN(q * vec2(0.5, 0.9));
    rough += (r - 0.5) * 0.14 * aa;
    bump.y += (fract(g) - 0.5) * 0.2 * aa;
#if LM_TIER >= 2
    alb *= 1.0 + (lmN(q * vec2(3.0, 60.0)) - 0.5) * 0.12 * near - 0.3 * fbCov(len, 0.0, 0.004, fw.x / 2.4) * near;
#endif
  } else if (skin == 8) {
    // paving: worn walking lines and grime along walls
    float wear = lmN(P.xz * 0.2);
    alb *= 0.95 + 0.1 * wear;
    rough += (wear - 0.5) * 0.25;
    alb *= 1.0 - 0.18 * (1.0 - smoothstep(0.55, 0.9, lmBakeSky)) * lmBakeOn;
#if LM_TIER >= 2
    vec2 sc = floor(P.xz / 0.75);
    alb *= 1.0 + (lmH(sc) - 0.5) * 0.07 * near; rough += (lmH(sc + 3.0) - 0.5) * 0.12;
#endif
  } else if (skin == 9) {
    alb *= 0.75 + 0.5 * lmN(P.xz * 5.0);
  } else if (skin == 10) {
    // decking boards running along x
    float g = P.z / 0.15, w = px / 0.15, aa = 1.0 - smoothstep(0.2, 0.7, w);
    float row = floor(g), len = P.x / 3.0 + lmH(vec2(row, 7.0));
    float r = lmH(vec2(row, floor(len)));
    float gap = max(fbCov(g, 0.0, 0.08, w), fbCov(len, 0.0, 0.004, px / 3.0));
    alb *= (1.0 + (r - 0.5) * 0.3 * aa) * (1.0 - 0.5 * gap);
    // traffic polishes and pales the middle of each walk
    float walk = max(exp(-fbSq((P.x - 37.5) / 1.6)), max(exp(-fbSq((P.z - ${f1(PZ + 18)}) / 1.3)), exp(-fbSq((P.z - ${f1(PZ - 18.5)}) / 1.5))));
    walk *= 0.7 + 0.6 * lmN(P.xz * 0.4);
    alb = mix(alb, alb * vec3(1.12, 1.14, 1.16), walk * 0.7);
    rough += (r - 0.5) * 0.12 - walk * 0.15;
    alb *= 1.0 - 0.2 * (1.0 - smoothstep(0.55, 0.9, lmBakeSky)) * lmBakeOn;
  } else if (skin == 11) {
    // concrete piles and quay: tidal band and algae above the waterline
    float h = P.y - ${f1(WATER)} + (lmN(vec2(wq.x * 1.5, 2.0)) - 0.5) * 0.5;
    float tide = 1.0 - smoothstep(0.3, 1.1, h);
    alb = mix(alb, alb * vec3(0.42, 0.45, 0.36), tide * 0.85);
    rough -= tide * 0.25;
    alb *= 1.0 - 0.18 * smoothstep(0.55, 0.9, lmN(vec2(wq.x * 3.0, P.y * 0.3)));
  } else if (skin == 12) {
    // flat roof panels with seams and ponding marks
    vec2 g = P.xz / vec2(1.2, 2.4);
    float j = max(fbCov(g.x, 0.0, 0.07, px / 1.2), fbCov(g.y, 0.0, 0.03, px / 2.4));
    alb *= (1.0 - 0.4 * j) * (0.9 + 0.2 * lmH(floor(g))) * (0.92 + 0.16 * lmN(P.xz * 0.25));
  } else if (skin == 13) {
    // fluted fascia
    float g = q.x / 0.12, w = fw.x / 0.12, aa = 1.0 - smoothstep(0.2, 0.6, w);
    alb *= 1.0 - 0.35 * fbCov(g, 0.0, 0.35, w); bump.x += sin(g * 6.283) * 0.4 * aa;
  } else if (skin == 14) {
    // fabric folds
    alb *= 0.92 + 0.08 * sin(q.x * 9.0 + lmN(q) * 3.0) * near;
  } else if (skin == 15) {
    // brushed or painted metal: handling marks
    rough += (lmN(wq * vec2(1.5, 6.0)) - 0.5) * 0.18;
  } else if (skin == 16) {
    // limestone core: fine horizontal joints
    float g = P.y / 0.95, w = px / 0.95;
    alb *= (1.0 - 0.25 * fbCov(g, 0.0, 0.06, w)) * (0.97 + 0.06 * lmH(vec2(floor(g), floor(wq.x / 2.4))));
  } else if (skin == 18) {
    // thin recessed joints between stone courses
    float g = (P.y - 0.6) / 0.95, w = px / 0.95;
    alb *= (1.0 - 0.45 * fbCov(g, 0.0, 0.05, w)) * (0.97 + 0.06 * lmH(vec2(floor(g), 4.0)));
  } else if (skin == 19) {
    // vertical slats
    alb *= 1.0 - 0.5 * fbCov(q.x / 0.12, 0.0, 0.4, fw.x / 0.12);
  } else if (skin == 20) {
    // glazed roof grid
    vec2 g = P.xz / vec2(1.4, 2.2);
    float j = max(fbCov(g.x, 0.0, 0.1, px / 1.4), fbCov(g.y, 0.0, 0.06, px / 2.2));
    alb = mix(alb * (0.9 + 0.2 * lmH(floor(g))), vec3(0.4), j * 0.6);
    rough = mix(rough, 0.5, j);
  } else if (skin == 17) {
    // wicker
    alb *= 0.85 + 0.3 * mix(0.5, lmN(q * 30.0), near);
  }
  if (wth > 0.0) {
    float y = P.y - ${f1(DECK)};
    if (wallK > 0.5) {
      float sp = lmU1.x > 0.0 ? lmU1.x : 5.3;
      float below = sp - mod(y, sp);
      float st = lmN(vec2(wq.x * 2.4, y * 0.2)) * 0.65 + mix(0.5, lmN(vec2(wq.x * 9.0, y * 0.6)), near) * 0.35;
      float streak = smoothstep(0.52, 0.92, st);
      float drip = exp(-below / 1.1);
      float foot = exp(-max(y, 0.0) / 0.6);
      float crev = (1.0 - smoothstep(0.4, 0.8, lmBakeSky)) * lmBakeOn;
      float dirt = clamp((streak * (0.06 + 0.55 * drip) + foot * 0.7 + crev * 0.2) * wth * (0.8 + 0.4 * mid), 0.0, 0.75);
      alb = mix(alb, alb * vec3(0.66, 0.64, 0.59), dirt);
      rough += dirt * 0.12 + (mid - 0.5) * 0.1 + (st - 0.5) * 0.08;
#if LM_TIER >= 2
      if (near > 0.0) bump += (vec2(lmN(wq * 14.0), lmN(wq * 14.0 + 9.0)) - 0.5) * 0.035 * near;
#endif
#if LM_TIER >= 3
      if (near > 0.0) { float gr = lmN(wq * 40.0); alb *= 1.0 + (gr - 0.5) * 0.05 * near; rough += (gr - 0.5) * 0.12; }
#endif
    } else if (N.y > 0.5) {
      alb *= 1.0 - 0.12 * wth * mid;
      rough += (mid - 0.5) * 0.1;
    }
  }
  diffuseColor.rgb = alb;
  roughnessFactor = clamp(rough, 0.08, 1.0);
  float L = vLmInfo.y > 0.0 ? fbFit(vLmInfo.z, P.y) * vLmInfo.y : -vLmInfo.y;
  L *= lmU0.w;
  if (lmBakeOn > 0.0) {
    float lb = dot(lmBakeLight, vec3(0.4, 0.45, 0.15)) * lmU0.w;
    lb = max(lb - 0.03, 0.0) * 0.65;
    // keep the pool of each pier uplight crisp on top of the bake
    L = mix(L, lb + 0.45 * fbUp(vLmInfo.z, P.y) * max(vLmInfo.y, 0.0) * lmU0.w, lmBakeOn * 0.85);
    lmBakeLight = vec3(0.0);
  }
  emit = alb * (1.0 - 0.6 * metalnessFactor) * mix(fbTone(L), fbPierTone(L), fbPier(P)) * lmOcc;
  // lmU1.y: warm wash kept on top of the bake. lmU1.w: the wash brightens up the clerestory.
  // negative values give a broken reddish wash
  emit += lmU1.y < 0.0 ? alb * vec3(1.0, 0.5, 0.32) * -lmU1.y * (0.2 + 1.4 * fbSq(0.5 + 0.5 * sin(P.z * 1.46))) : alb * vec3(1.0, 0.72, 0.12) * lmU1.y * (0.85 + 0.3 * mid) * mix(1.0, 0.7 + 0.5 * smoothstep(${f1(P.eave)}, ${f1(P.roofEave)}, P.y), lmU1.w);
  // lmU1.z: daylight bounced into soffits
  totalEmissiveRadiance = alb * lmU1.z * (1.0 - uLmNight) * fbK();
#ifdef SR_LIT
  srOwnFixtures = 1.0;
#endif
} else if (role == 1) {
  // Guest-room glazing. lmU0.yz size; lmU1.x drawn mullions. vLmInfo.y night level, vLmInfo.z seed.
  vec2 size = lmU0.yz, q = vLmUv;
  float seed = floor(vLmInfo.z * 97.0) + 0.5;
  float r1 = lmH(vec2(seed, 8.0)), r2 = lmH(vec2(seed, 2.0)), r3 = lmH(vec2(seed, 5.0));
  vec3 box = vec3(size.x + 1.4, size.y + 0.1, 6.5), lamp;
  vec3 room = fbRoom(vec3(q.x + 1.2, q.y, 0.0), box, rd, seed, 0.0, lamp);
  vec2 gq = q + rd.xy / rd.z * 0.12;
  // sheer curtains drawn to taste, heavier drapes at the sides
  float drape = max(fbIn(gq.x, -2.0, 0.1 + 0.4 * r2, fw.x), fbIn(gq.x, size.x - 0.1 - 0.4 * r3, size.x + 2.0, fw.x));
  float sheerW = r1 < 0.1 ? 1.0 : r1 < 0.35 ? 0.15 + 0.2 * r3 : 0.0;
  float sheer = fbIn(gq.x, -2.0, size.x * sheerW, fw.x) * step(0.01, sheerW);
  float fold = 0.88 + 0.12 * sin(gq.x * 22.0) * (1.0 - smoothstep(0.03, 0.1, px));
  vec3 cloth = mix(vec3(0.70, 0.69, 0.66), vec3(0.46, 0.42, 0.37), drape) * fold;
  float cov = max(drape, sheer * 0.8);
  float trans = 1.0 - 0.7 * fres;
  // one raked leaf beside two upright side lights
  float m1 = size.x * 0.2, m2 = size.x * 0.42;
  float leaf = fbIn(q.x, m2, size.x + 1.0, fw.x);
  vec3 gl = mix(alb * (0.45 + 0.5 * leaf), cloth * 0.35, cov * 0.8 * (1.0 - leaf * 0.6));
  float lit = vLmInfo.y;
  vec3 tint = mix(FB_LAMP, FB_WARM, r2 * 0.7);
  vec3 ge = (mix(room, cloth * mix(0.75, 0.3, drape), cov) * tint * 0.9 + lamp * 0.4 * (1.0 - cov)) * lit * trans;
  // the raked leaf catches the bright sky
  vec3 skyC = vec3(0.62, 0.64, 0.72) * (0.55 + 0.45 * q.y / size.y) * (0.7 + 0.5 * r3);
  float up = smoothstep(-0.2, 0.05, rd.y);
  vec3 day = (room * 0.05 * (1.0 - cov) * trans + skyC * leaf * (0.08 + 0.3 * up) * (1.0 - 0.5 * cov)) * (1.0 - uLmNight) * fbK();
  fbSpec = 0.7;
  float solid = lmU1.x * max(max(fbIn(q.x, m1 - 0.04, m1 + 0.04, fw.x), fbIn(q.x, m2 - 0.04, m2 + 0.04, fw.x)), fbIn(q.y, size.y - 0.4, size.y - 0.33, fw.y));
  vec2 pid = vec2(step(m1, q.x) + step(m2, q.x), seed);
  diffuseColor.rgb = mix(gl, t2.rgb, solid);
  roughnessFactor = mix(0.07 + 0.05 * lmH(pid) + 0.05 * cov, 0.5, solid);
  metalnessFactor = mix(0.6, 0.92, fres) * (1.0 - 0.6 * cov) * (1.0 - solid);
  bump = ((vec2(lmH(pid), lmH(pid + 4.0)) - 0.5) * 0.03 + vec2(0.0, 0.12 * leaf)) * (1.0 - solid);
  emit = mix(ge, t2.rgb * 0.04 * lit, solid);
  totalEmissiveRadiance = day * (1.0 - solid);
#ifdef SR_LIT
  srWetMask = 0.1; srPorosity = 0.0;
#endif
} else if (role == 2) {
  // Modelled interior. lmU0.y daylight, lmU0.z lamp gain, lmU0.w pattern. vLmInfo.y lamp level, vLmInfo.z daylight lost with depth. lmU1.x keeps the plainer lamp colour.
  int pat = int(lmU0.w + 0.5);
  vec2 q = vLmUv;
  if (pat == 1) {
    float r = floor(q.y / 0.15);
    alb *= 0.86 + 0.26 * lmH(vec2(r, floor(q.x / 1.6 + lmH(vec2(r, 1.0)))));
  } else if (pat == 2) {
    vec2 g = q / 1.2;
    alb *= (0.93 + 0.12 * lmH(floor(g))) * (1.0 - 0.2 * max(fbCov(g.x, 0.0, 0.01, fw.x / 1.2), fbCov(g.y, 0.0, 0.01, fw.y / 1.2)));
  } else if (pat == 3) {
    alb *= 0.8 + 0.2 * sin(q.x * 25.0);
  }
  float far = 0.0;
  if (pat == 4) {
    // far side of the hall: dim arched openings between dark piers
    float x = (fract(q.x / 5.9) - 0.5) * 5.9, y = max(q.y - ${f1(P.spring)}, 0.0);
    far = 1.0 - smoothstep(0.9, 1.05, length(vec2(x / 2.3, y / ${f1(P.rise)})));
    far *= step(0.9, q.y) * (0.2 + 1.0 * lmH(vec2(floor(q.x / 5.9), 4.0))) * (1.0 - 0.6 * fbCov(q.x / 1.5, 0.0, 0.08, fw.x / 1.5));
  }
  diffuseColor.rgb = alb;
  float form = 0.62 + 0.3 * N.y + 0.25 * dot(N, normalize(vec3(0.6, 0.2, 0.7)));
  float dayL = lmU0.y * (1.0 - vLmInfo.z) * form;
  vec2 pc = (fract(P.xz / 6.2 + 0.5) - 0.5) * 6.2;
  float pool = 0.6 + 0.8 * exp(-dot(pc, pc) * 0.25);
  float pier = fbPier(P);
  vec3 lampC = mix(FB_LAMP, vec3(1.0, 0.60, 0.28), pier * (1.0 - lmU1.x));
  pool = mix(pool, 0.4 + 1.3 * exp(-dot(pc, pc) * 0.3), pier);
  vec3 nightL = lampC * lmU0.z * vLmInfo.y * form * pool;
#ifdef SR_LIT
  srIndoorMix = 1.0; srWetMask = 0.0; srSkyVis = 0.0;
#endif
  totalEmissiveRadiance = (alb * (vec3(0.92, 0.95, 1.0) * dayL + nightL * 0.08) * 0.32 + vec3(0.03, 0.035, 0.035) * far) * (1.0 - uLmNight) * lmDisplay();
  emit = alb * nightL + lampC * 0.5 * far;
  if (pat == 4) {
    // separate table lamps and pendants deep in the hall
    vec2 g = vec2(q.x / 1.7, (q.y - 1.0) / 1.9), id = floor(g);
    float r = lmH(id + 11.0), rad = max(0.18, px);
    vec2 o = (fract(g) - vec2(0.3 + 0.4 * r, 0.3 + 0.3 * lmH(id + 5.0))) * vec2(1.7, 1.9);
    float dd = dot(o, o), on = step(0.45, r) * step(0.0, g.y) * step(g.y, 2.0);
    emit += vec3(1.0, 0.62, 0.25) * on * (8.0 * exp(-dd / (rad * rad)) * min(1.0, 0.06 / (rad * rad)) + 0.8 * exp(-dd * 3.0));
  }
  fbSpec = 0.0; fbDiff = 0.0;
} else if (role == 3) {
  // Lamp. lmU0.y day share, lmU0.z level, lmU0.w falloff along uv.y for linear fittings.
  float core = clamp(dot(lmN0, Vv), 0.0, 1.0);
  float vary = 0.9 + 0.2 * lmH(floor(P.xz * 0.7 + P.y * 0.3));
  vec3 e = t2.rgb * lmU0.z * vLmInfo.y * (0.65 + 0.4 * core) * vary;
  if (lmU0.w > 0.0) e *= mix(1.0, 0.55 + 0.6 * sin(clamp(vLmUv.y / lmU0.w, 0.0, 1.0) * 3.1416), 1.0);
  totalEmissiveRadiance = e * lmU0.y * (1.0 - uLmNight) * fbK();
  emit = e;
} else if (role == 4) {
  // Curtain wall. uv in metres from the floor line. lmU0.y pane width, lmU0.z storey, lmU0.w night level.
  // lmU1.x drawn mullions, lmU1.y kind (0 rooms, 1 hall, 2 spandrel), lmU1.z share of lit rooms or hall daylight, lmU1.w reflectance.
  vec2 q = vLmUv;
  float pw = lmU0.y, sh = lmU0.z, kind = lmU1.y;
  float fl = floor(q.y / sh), fy = q.y - fl * sh;
  float rw_ = kind > 0.5 ? pw * 6.0 : pw * 4.0;
  float rc = floor(q.x / rw_);
  float seed = rc * 7.0 + fl * 13.0 + floor(P.x * 0.02) + 1.0;
  float r1 = lmH(vec2(seed, 1.0)), r2 = lmH(vec2(seed, 6.0));
  vec3 lamp = vec3(0.0), room = vec3(0.0);
  float span = kind > 1.5 ? 1.0 : kind > 0.5 ? 0.0 : fbIn(fy, sh - 0.7, sh + 1.0, fw.y);
  float cov = 0.0;
  if (kind < 1.5) {
    vec3 box = vec3(rw_, sh, kind > 0.5 ? 9.0 : 6.0);
    room = fbRoom(vec3(q.x - rc * rw_, fy, 0.0), box, rd, seed, kind, lamp);
    if (kind < 0.5) {
      vec2 gq = vec2(q.x - rc * rw_, fy) + rd.xy / rd.z * 0.15;
      cov = r1 < 0.4 ? fbIn(gq.y, sh * (1.0 - 0.3 - 0.6 * r2), sh + 1.0, fw.y) * 0.8 : max(fbIn(gq.x, -1.0, 0.8 * r2 + 0.2, fw.x), fbIn(gq.x, rw_ - 0.3 - r1, rw_ + 1.0, fw.x)) * 0.8;
    }
  }
  float rows = kind > 1.5 ? 1.0 : kind > 0.5 ? max(2.0, floor(sh / 3.4 + 0.5)) : 2.0;
  vec2 cell = vec2(pw, sh / rows), g = q / cell, id = floor(g);
  float solid = lmU1.x * max(fbCov(g.x, 0.0, 0.07 / cell.x, fw.x / cell.x), fbCov(g.y, 0.0, 0.07 / cell.y, fw.y / cell.y));
  float trans = (1.0 - 0.75 * fres) * (1.0 - span);
  float probe = fbProbe(vLmWorld);
  vec3 rw = reflect(-inverseTransformDirection(Vv, viewMatrix), N);
  // Without local probes, hint at the towers opposite.
  float az = atan(rw.z, rw.x) * 5.0;
  float skyline = 0.15 + 0.35 * lmH(vec2(floor(az), 3.0));
  float sky = mix(smoothstep(skyline - 0.03, skyline + 0.03, rw.y), 1.0, probe);
  float pr = lmH(id + 17.0);
  vec3 gl = alb * (0.93 + 0.14 * pr) * mix(0.72, 1.08, sky);
  gl = mix(gl, vec3(0.5, 0.5, 0.48), cov * 0.3 * trans);
  gl *= 1.0 - 0.15 * span;
  diffuseColor.rgb = mix(gl, t2.rgb, solid);
  float smudge = 0.0;
#if LM_TIER >= 2
  smudge = smoothstep(0.6, 0.95, lmN(q * vec2(3.0, 0.4))) * 0.05;
#endif
  roughnessFactor = mix(0.06 + 0.06 * pr + smudge, 0.45, solid);
  bool hallK = kind > 0.5 && kind < 1.5;
  metalnessFactor = mix(hallK ? 1.0 : lmU1.w, 0.95, fres) * (1.0 - solid);
  if (hallK) fbSpec = mix(lmU1.w, 0.9, fres); else fbSpec = mix(0.8, 1.0, fres);
  vec2 f = fract(g) - 0.5;
  bump = ((vec2(pr, lmH(id + 2.0)) - 0.5) * 0.018 + f * (pr - 0.5) * 0.02) * (1.0 - solid);
  float on = kind > 0.5 ? 0.25 + 1.1 * r2 * r2 + 0.3 * lmN(q * 0.15) : step(1.0 - lmU1.z, lmH(vec2(seed, 9.0))) * (0.4 + 0.6 * r2);
  vec3 ge = (mix(room, vec3(0.5, 0.46, 0.4), cov) * FB_LAMP + lamp * 0.4 * (1.0 - cov)) * lmU0.w * on * trans;
  emit = ge * (1.0 - solid);
  totalEmissiveRadiance = (room * (hallK ? 0.2 * lmU1.z : 0.06) + lamp * 0.03 * step(0.5, kind)) * trans * (1.0 - cov) * (1.0 - solid) * (1.0 - uLmNight) * fbK();
} else if (role == 5) {
  // Distant balcony run. uv.x in bays, uv.y metres above the deck.
  float x = fract(vLmUv.x), w = fw.x, fl = floor(vLmUv.y / ${f1(H.storey)}), y = fract(vLmUv.y / ${f1(H.storey)}), wy = fw.y / ${f1(H.storey)};
  float slab = fbCov(vLmUv.y / ${f1(H.storey)} + 0.1, 0.0, 0.22, wy);
  float fin = fbCov(vLmUv.x + 0.1, 0.0, 0.2, w);
  float r = lmH(vec2(floor(vLmUv.x), fl));
  vec3 col = mix(mix(vec3(0.10, 0.12, 0.13), vec3(0.3), step(0.6, r) * 0.5), alb, fin);
  col = mix(col, t2.rgb, slab);
  diffuseColor.rgb = col;
  float strip = fbCov(vLmUv.x + 0.04, 0.0, 0.08, w) * (1.0 - slab);
  emit = FB_WARM * 2.4 * strip + FB_LAMP * 0.35 * step(0.85, r) * (1.0 - max(slab, fin)) * step(0.0, y);
} else if (role == 6) {
  // Distant arcade. uv.x in bays, uv.y metres.
  float x = (fract(vLmUv.x) - 0.5) * 2.0, y = vLmUv.y - ${f1(P.spring)};
  float a = y < 0.0 ? abs(x) / 0.82 : length(vec2(x / 0.82, y / ${f1(P.rise)}));
  float hole = 1.0 - smoothstep(0.95, 1.05, a);
  diffuseColor.rgb = mix(alb, vec3(0.07, 0.07, 0.07), hole);
  emit = mix(alb * fbPierTone(fbFit(vLmUv.x, vLmUv.y)), FB_LAMP * 0.5, hole);
} else if (role == 7) {
  // Pool water.
  vec2 w1 = vec2(lmN(P.xz * 1.3 + uLmTime * 0.3), lmN(P.xz * 1.3 + 7.0 - uLmTime * 0.25)) - 0.5;
  bump = w1 * 0.12;
  diffuseColor.rgb = alb * (0.9 + 0.2 * lmN(P.xz * 0.8));
  emit = alb * vec3(0.5, 0.9, 1.0) * lmU0.y;
} else if (role == 8) {
  // Flag, uv in metres over 1.8 x 1.2.
  vec2 q = vLmUv / vec2(1.8, 1.2);
  if (lmU0.y > 0.5) {
    vec2 m = (q - vec2(0.2, 0.75)) * vec2(1.5, 1.0);
    float moon = step(length(m), 0.16) * step(0.15, length(m - vec2(0.06, 0.0)));
    diffuseColor.rgb = mix(q.y > 0.5 ? vec3(0.55, 0.06, 0.07) : vec3(0.7), vec3(0.75), moon);
  }
}
#if !defined(USE_ENVMAP) && !defined(SR_LIT)
metalnessFactor *= 0.5; roughnessFactor = max(roughnessFactor, 0.3);
#endif
totalEmissiveRadiance += emit * nk;
normal = normalize(normal + lmTg * bump.x + lmBt * bump.y);
#ifndef SR_LIT
lmAO = clamp(vLmColor.a * lmOcc, 0.0, 1.0);
#endif
`;

const GLASS = /* glsl */`
// lmU0.xy pane size, lmU0.z seams, lmU0.w reflection compensation. lmU1.x thins grazing opacity, lmU1.y frosted lower band.
if (!gl_FrontFacing) discard;
vec3 Vv = normalize(vViewPosition);
if (lmU1.z > 0.0) {
  // Fountain spray: uv.y runs 0 at the nozzle to 1 at the tip.
  float v = clamp(vLmUv.y, 0.0, 1.0), core = abs(dot(Vv, lmN0));
  vec2 s = vec2(vLmUv.x * 9.0 + vLmInfo.z * 20.0, v * 5.0 - uLmTime * 3.0);
  float n = lmN(s) * 0.55 + lmN(s * vec2(2.7, 2.3)) * 0.45;
  float a = smoothstep(0.35, 0.7, n + 0.3 * (1.0 - v) - 0.3 * (1.0 - core)) * smoothstep(1.0, 0.65, v) * smoothstep(0.1, 0.6, core);
  vec3 foam = vLmColor.rgb * (0.7 + 0.4 * n);
  diffuseColor = vec4(foam, clamp(a * t6.w, 0.0, 0.92));
  roughnessFactor = 0.8;
  totalEmissiveRadiance = foam * (0.12 * (1.0 - uLmNight) + lmU1.z * uLmNight * uLmGlow * (1.0 - 0.5 * v)) * fbK();
} else {
float fres = pow(1.0 - abs(dot(Vv, lmN0)), 4.0);
vec2 cell = lmU0.xy, g = vLmUv / cell, id = floor(g), fw = max(fwidth(g), vec2(1e-4));
float seam = lmU0.z * max(fbCov(g.x, 0.0, 0.02 / cell.x, fw.x), fbCov(g.y, 0.0, 0.02 / cell.y, fw.y));
vec2 wob = (vec2(lmH(id), lmH(id + 5.0)) - 0.5) * 0.03 + (vec2(lmN(vLmUv * 0.7), lmN(vLmUv * 0.7 + 7.0)) - 0.5) * 0.012;
normal = normalize(normal + lmTg * wob.x + lmBt * wob.y);
float smudge = lmH(id + 11.0) * 0.6 + smoothstep(0.55, 0.95, lmN(vLmUv * vec2(4.0, 0.5))) * 0.8;
float frost = lmU1.y > 0.0 ? fbIn(vLmUv.y, -1.0, lmU1.y, fw.y * cell.y) : 0.0;
diffuseColor.rgb = mix(mix(vLmColor.rgb, vec3(0.2, 0.24, 0.24), seam * 0.6), vec3(0.55, 0.58, 0.56), frost);
diffuseColor.a = clamp(t6.w * mix(1.0, 0.5, uLmNight) + fres * 0.5 * (1.0 - lmU1.x) + seam * 0.35 + frost * 0.55, 0.0, 0.95);
roughnessFactor = mix(0.05 + 0.05 * smudge, 0.5, frost);
totalEmissiveRadiance = vec3(0.0);
}
`;
const GLASS_LIT = /* glsl */`
float k = lmU1.z > 0.0 ? 0.3 : lmU0.w * mix(1.0, 0.5, uLmNight) / max(diffuseColor.a, 0.1);
reflectedLight.indirectSpecular *= k;
reflectedLight.directSpecular *= min(k, 3.0);
`;

const LIT = 'reflectedLight.indirectSpecular *= fbSpec; reflectedLight.directSpecular *= fbSpec; reflectedLight.indirectDiffuse *= fbDiff; reflectedLight.directDiffuse *= fbDiff;';
const uber = extendUber({ id: 'fbh', pars: PARS, code: CODE, lit: LIT });
const glassUber = extendUber({ id: 'fbh-glass', pass: 'glass', pars: PARS, code: GLASS, lit: GLASS_LIT });
// Back faces are discarded, so one pass is enough.
glassUber.userData.singlePass = true;
const S = (params: number[], spec: SurfaceSpec): Surface => surface({ variation: 0, grime: 0, roughness: 0.75, seed: 1, ...spec, params, uber });

const SKIN = { plain: 0, rustic: 1, louvre: 2, seam: 3, clad: 4, coffer: 5, slab: 6, board: 7, pave: 8, soil: 9, deck: 10, pile: 11, membrane: 12, flute: 13, cloth: 14, metal: 15, lime: 16, wicker: 17, joint: 18, slat: 19, grid: 20 };
interface Ext { skin?: keyof typeof SKIN; wth?: number; gain?: number; rough?: number; metal?: number; wet?: number; scan?: ScanId; str?: number; ledge?: number; wash?: number; rise?: number; bounce?: number; bake?: BakeSurface | false }
const ext = (color: number, o: Ext = {}) => S([0, SKIN[o.skin ?? 'plain'], o.wth ?? 0.5, o.gain ?? 1, o.ledge ?? 0, o.wash ?? 0, o.bounce ?? 0, o.rise ?? 0], {
  color, roughness: o.rough ?? 0.78, metalness: o.metal ?? 0, wet: o.wet ?? 1, scan: o.scan, scanStrength: o.str ?? 0.5, scanMacro: 0.25, bake: o.bake,
});
const inside = (color: number, pat = 0, o: { day?: number; gain?: number; rough?: number; plain?: number } = {}) =>
  S([2, o.day ?? 0.3, o.gain ?? 1.0, pat, o.plain ?? 0], { color, roughness: o.rough ?? 0.7, wet: 0, bake: { density: 0 } });
const lamp = (glow: number, k: number, day = 0, len = 0, color = 0xd8d2c4) => S([3, day, k, len], { color, color2: glow, roughness: 0.4, bake: { density: 0, opacity: 0 } });
const glass = (color: number, opacity: number, cell: [number, number], seam: number, boost: number, thinEdge = 0, frost = 0) =>
  surface({ color, opacity, roughness: 0.05, variation: 0, grime: 0, params: [cell[0], cell[1], seam, boost, thinEdge, frost], uber: glassUber });
const curtain = (color: number, pw: number, sh: number, level: number, drawn: boolean, kind: number, share = 0.3, refl = 0.7) =>
  S([4, pw, sh, level, drawn ? 1 : 0, kind, share, refl], { color, color2: 0xa9adae, roughness: 0.08, wet: 0.3, bake: { density: 0, emit: { color: 0xffc890, intensity: kind === 1 ? 0.4 : 0.05 } } });

export const WHITE = 0xdcdad4, TIMBER = 0x7a4636, STONE = 0xa8a194, ROOF = 0xbc5a50, GLAZE = 0x5c7280;
const fine = { density: 0, opacity: 0.7, inherit: true }, thin = { density: 0, opacity: 0 };
const L = H.storey;

export const M = {
  // hotel
  edge: ext(0x98a498, { scan: 'metal-painted', str: 0.4, wth: 0.35, rough: 0.5, ledge: L, gain: 0.8 }),
  fin: ext(0xb4b4ae, { scan: 'render', str: 0.3, wth: 0.3, rough: 0.6, ledge: L, wet: 0.3 }),
  timber: ext(TIMBER, { skin: 'board', scan: 'timber', str: 0.5, wth: 0.15, rough: 0.62, wet: 0.3, ledge: L }),
  timberBit: ext(TIMBER, { skin: 'board', scan: 'timber', str: 0.5, wth: 0.15, rough: 0.62, wet: 0.3, bake: fine }),
  soffit: ext(0x6e4636, { skin: 'board', wth: 0, rough: 0.65, wet: 0, bake: { density: 0.5 } }),
  floor: ext(0x8a7a68, { skin: 'slab', wth: 0.2, rough: 0.6, wet: 0.4, bake: { density: 0.4 } }),
  mullion: ext(0xa6aaab, { skin: 'metal', wth: 0, rough: 0.42, metal: 0.6, gain: 0.4, bake: thin }),
  frame: ext(0x8d9193, { skin: 'metal', wth: 0, rough: 0.45, metal: 0.5, gain: 0.6, wet: 0.2, bake: thin }),
  steel: ext(0xb4b7b8, { skin: 'metal', scan: 'metal-brushed', wth: 0, rough: 0.3, metal: 1, gain: 0.5, bake: thin }),
  beam: ext(0xe6e4de, { scan: 'render', str: 0.25, wth: 0.2, rough: 0.7, ledge: 10.2 }),
  porchCeil: ext(0xc9c6bd, { skin: 'coffer', wth: 0, wet: 0 }),
  lime: ext(0xc4b8a2, { skin: 'lime', scan: 'cast-stone', str: 0.4, wth: 0.35, rough: 0.7, ledge: 30 }),
  limeBit: ext(0xc4b8a2, { scan: 'cast-stone', str: 0.4, wth: 0.3, rough: 0.7, bake: fine }),
  clad: ext(0x8e9090, { skin: 'clad', scan: 'granite', wth: 0.4, rough: 0.65 }),
  podClad: ext(0xa8aaa8, { skin: 'clad', scan: 'granite', str: 0.35, wth: 0.3, rough: 0.6 }),
  band: ext(0x4a403c, { wth: 0.2, rough: 0.5, bake: fine }),
  slats: ext(0x6f9a96, { skin: 'slat', wth: 0, rough: 0.6, gain: 0.5 }),
  column: ext(0xd8ccb0, { scan: 'render', str: 0.3, wth: 0.3, rough: 0.65, ledge: 10 }),
  white: ext(0xcfcfcb, { skin: 'pile', scan: 'concrete', str: 0.4, wth: 0, rough: 0.7, gain: 0.6, bake: { density: 0.4 } }),
  glaze: curtain(GLAZE, 1.4, L, 0.8, false, 0, 0.14),
  glazeFar: curtain(GLAZE, 1.4, L, 0.8, true, 0, 0.14),
  hall: curtain(0x56666c, 1.4, 2 * L, 0.3, false, 1, 0.5, 0.6),
  hallFar: curtain(0x56666c, 1.4, 2 * L, 0.3, true, 1, 0.5, 0.6),
  link: curtain(0x3a6c70, 2.4, 6.8, 0.8, false, 1, 0.5, 0.4),
  linkFar: curtain(0x3a6c70, 2.4, 6.8, 0.8, true, 1, 0.5, 0.4),
  pierFar: curtain(0x2a3030, 1.5, 5, 1.6, true, 1, 0.3, 0.25),
  lobby: S([4, 1.6, 8, 0.4, 0, 1, 0.12, 0.15], { color: 0x1c1a18, color2: 0x3a3028, roughness: 0.12, bake: { density: 0 } }),
  skylight: curtain(0x6c7c80, 2.4, 3, 0, true, 2, 0, 0.7),
  fanlight: S([4, 0.9, 3, 0.9, 0, 1, 0.4, 0.5], { color: 0x2c3644, color2: 0xc8c6c0, roughness: 0.1, bake: { density: 0 } }),
  crown: curtain(0x667a86, 1.4, 2.5, 0, false, 2, 0, 0.75),
  crownFar: curtain(0x667a86, 1.4, 2.5, 0, true, 2, 0, 0.75),
  strip: lamp(0xfff1e0, 3.6, 0, 2.8, 0xb4b4ae),
  ember: lamp(0xff7048, 2.0, 0, 0, 0x8a847c),
  down: lamp(0xffd6aa, 1.6, 0.04),
  bulb: lamp(0xffd2a0, 2.0),
  cove: lamp(0xffc98a, 1.5),
  eaveWash: ext(0xd8d0bc, { wth: 0.2, rough: 0.8, gain: 0.3, wash: 3.0, rise: 1 }),
  crystal: lamp(0xffd8a8, 1.4, 0.1, 0, 0x8a8478),
  pendant: lamp(0xffc488, 1.6, 0.08, 0, 0x8a7c68),
  red: lamp(0xffc090, 1.3, 0.03, 0, 0x8e4a40),
  redFrame: ext(0x8a2c26, { wth: 0, rough: 0.5, bake: thin }),
  cool: lamp(0xc8d8ff, 1.2, 0.02, 0, 0x8a9098),
  // pier
  wall: ext(WHITE, { scan: 'render', str: 0.35, wth: 0.7, rough: 0.8, ledge: P.wall }),
  trim: ext(WHITE, { scan: 'cast-stone', str: 0.3, wth: 0.5, rough: 0.76, ledge: P.wall }),
  bit: ext(WHITE, { scan: 'cast-stone', str: 0.3, wth: 0.4, rough: 0.76, bake: fine }),
  grey: ext(0x8f8b83, { scan: 'shanghai-plaster', str: 0.6, wth: 0.5, rough: 0.8, ledge: P.eave }),
  greyBit: ext(0x8a867e, { scan: 'shanghai-plaster', str: 0.5, wth: 0.4, rough: 0.8, bake: fine }),
  flute: ext(0x8f8b83, { skin: 'flute', wth: 0.4, rough: 0.8, ledge: P.eave }),
  fascia: ext(0x4c4a47, { skin: 'clad', wth: 0.2, rough: 0.7, gain: 0.5, bake: { density: 0.4 } }),
  eaveSoffit: ext(0xc8c4ba, { wth: 0, wet: 0, bake: { density: 0.6 } }),
  aisle: ext(0x8c8a84, { wth: 0, wet: 0, gain: 1.2, bake: { density: 0.6 } }),
  roof: ext(ROOF, { skin: 'seam', scan: 'metal-painted', str: 0.3, wth: 0, rough: 0.62, metal: 0.1, gain: 0.5, wash: 0.03, bake: { density: 0.4 } }),
  ridge: ext(0xa8524a, { wth: 0.3, rough: 0.55, metal: 0.25, gain: 0.4, bake: fine }),
  membrane: ext(0x5a5652, { skin: 'membrane', scan: 'membrane', wth: 0.5, gain: 0.3, bake: { density: 0.3 } }),
  stone: ext(STONE, { scan: 'shanghai-plaster', str: 0.5, wth: 0.6, rough: 0.8, ledge: 11 }),
  rustic: ext(STONE, { skin: 'rustic', scan: 'shanghai-plaster', str: 0.5, wth: 0.6, rough: 0.8, ledge: 11 }),
  joint: ext(STONE, { skin: 'joint', scan: 'shanghai-plaster', str: 0.5, wth: 0.5, rough: 0.8, ledge: 11 }),
  stoneBit: ext(STONE, { scan: 'cast-stone', str: 0.4, wth: 0.4, rough: 0.8, bake: fine }),
  groove: ext(0x7c766a, { wth: 0.3, rough: 0.85 }),
  canopy: ext(0x6e706e, { skin: 'flute', wth: 0.2, rough: 0.5, metal: 0.4 }),
  canopyUnder: ext(0xdcdad4, { skin: 'coffer', wth: 0, wet: 0, bounce: 0.07 }),
  vault: ext(STONE, { scan: 'shanghai-plaster', str: 0.5, wth: 0, rough: 0.8, bounce: 0.06 }),
  pile: ext(0xc2c0b8, { skin: 'pile', scan: 'concrete', str: 0.7, wth: 0, rough: 0.85, gain: 0.6, bake: { density: 0.4 } }),
  pileBit: ext(0xc2c0b8, { skin: 'pile', scan: 'concrete', str: 0.7, wth: 0, rough: 0.85, gain: 0.6, bake: fine }),
  under: ext(0x55534e, { skin: 'pile', wth: 0, rough: 0.9, gain: 0.3, bake: { density: 0.15 } }),
  quay: ext(0x8c8a84, { skin: 'pile', scan: 'concrete', str: 0.7, wth: 0, rough: 0.85, gain: 0.5, bake: { density: 0.3 } }),
  fender: ext(0x2e2d2b, { wth: 0, rough: 0.7, gain: 0.4, bake: fine }),
  // grounds and furniture
  deck: ext(0x7a6656, { skin: 'deck', scan: 'timber', str: 0.5, wth: 0, rough: 0.72, bake: { density: 0.5 } }),
  deckLight: ext(0x9a8068, { skin: 'deck', scan: 'timber', str: 0.5, wth: 0, rough: 0.72, bake: { density: 0.5 } }),
  roofDeck: ext(0x8e8a84, { skin: 'deck', scan: 'timber', str: 0.4, wth: 0, rough: 0.72, bake: { density: 0.5 } }),
  pave: ext(0x96918a, { skin: 'pave', scan: 'paving', str: 0.9, wth: 0.2, rough: 0.72, bake: { density: 0.4 } }),
  plinth: ext(0xa9a7a0, { skin: 'slab', scan: 'granite', wth: 0.5, rough: 0.6 }),
  kerb: ext(0x8e8a83, { scan: 'granite', wth: 0.5, rough: 0.68, bake: { density: 0.5 } }),
  soil: ext(0x4a3e30, { skin: 'soil', wth: 0, rough: 0.95, gain: 0.5, bake: { density: 0.3 } }),
  hedge: ext(0x46553a, { skin: 'soil', wth: 0, rough: 0.95, gain: 0.5, bake: fine }),
  iron: ext(0x2c2d2e, { skin: 'metal', wth: 0, rough: 0.5, metal: 0.5, gain: 0.6, bake: thin }),
  bronze: ext(0x5a4630, { skin: 'metal', wth: 0, rough: 0.42, metal: 0.7, bake: thin }),
  dark: ext(0x3a3a38, { wth: 0.2, rough: 0.6, gain: 0.6, bake: fine }),
  post: ext(0xc4c2bc, { scan: 'metal-painted', wth: 0.2, rough: 0.5, bake: fine }),
  pergola: ext(0x6c7a78, { skin: 'grid', wth: 0.2, rough: 0.4, metal: 0.2, bake: { density: 0.4 } }),
  barCeil: ext(0x8a6a5c, { wth: 0, wet: 0, wash: -1.6, bake: fine }),
  canvas: ext(0xc8c4ba, { skin: 'cloth', scan: 'fabric', wth: 0.15, rough: 0.92, bake: fine }),
  taupe: ext(0xa09a90, { skin: 'cloth', scan: 'fabric', wth: 0.15, rough: 0.92, bake: fine }),
  cushion: ext(0xb8ae9c, { scan: 'fabric', wth: 0, rough: 0.9, wet: 0.3, bake: thin }),
  rattan: ext(0x4a4038, { skin: 'wicker', wth: 0, rough: 0.8, wet: 0.3, bake: thin }),
  russet: ext(0x5a3a30, { skin: 'soil', wth: 0, rough: 0.9, bake: fine }),
  shrub: ext(0x6f7a3a, { skin: 'soil', wth: 0, rough: 0.8, bake: thin }),
  mulch: ext(0x74483a, { skin: 'soil', wth: 0, rough: 0.95, bake: { density: 0.3 } }),
  spray: surface({ color: 0xe0e4e6, opacity: 0.85, roughness: 0.8, variation: 0, grime: 0, params: [1, 1, 0, 1, 0, 0, 0.4], uber: glassUber }),
  pot: ext(0x4a4642, { scan: 'concrete', wth: 0.3, bake: fine }),
  plant: ext(0xa5a6a2, { scan: 'metal-painted', wth: 0.3, rough: 0.55, gain: 0.3, bake: fine }),
  grille: ext(0x6f7271, { skin: 'louvre', wth: 0, gain: 0.3, rough: 0.55, bake: fine }),
  blind: ext(0xa8a69e, { skin: 'cloth', wth: 0.1, rough: 0.9, bake: fine }),
  yellow: ext(0xb8962e, { wth: 0.2, rough: 0.5, bake: thin }),
  life: ext(0xc8c4bc, { wth: 0, rough: 0.5, bake: thin }),
  orange: ext(0xb5552c, { wth: 0, rough: 0.5, bake: thin }),
  pool: S([7, 0.5], { color: 0x4f8fa3, roughness: 0.08, wet: 0, bake: { density: 0 } }),
  // interiors
  inWall: inside(0xcfc9bc),
  inTruss: inside(0xd8d0c0, 0, { gain: 1.3 }),
  inBlind: inside(0xb8c0c0, 0, { day: 0.5, gain: 0.9, plain: 1 }),
  inFar: inside(0x5e5246, 4, { day: 0.17, gain: 1.8 }),
  inCeil: inside(0xbdb6a8),
  inFloor: inside(0x8a7a68, 2, { rough: 0.4 }),
  inMarble: inside(0xb8b0a2, 2, { rough: 0.25 }),
  inWood: inside(0x4e3626),
  inCloth: inside(0xd2ccbe),
  inSeat: inside(0x8a7c68),
  inDrape: inside(0xb5ab98, 3),
  inDark: inside(0x2a2826),
  inLeaf: inside(0x3c5230),
  inGold: inside(0xa88a50, 0, { gain: 1.4 }),
  clear: glass(0x0a100f, 0.3, [1.5, 6], 0, 0.4),
  rail: glass(0x3a4a48, 0.14, [1.6, 9], 0.6, 0.6, 0.6, 0.3),
  railClear: glass(0x2a3a3a, 0.1, [1.8, 9], 0.5, 0.5, 0.7),
  far: S([5], { color: TIMBER, color2: 0xa8aaa4 }),
  farArcade: S([6], { color: WHITE }),
  flag: S([8, 1], { color: 0xffffff, roughness: 0.9, bake: { density: 0, opacity: 0 } }),
};

/** Interior-mapped guest-room glazing of a fixed size. */
export function pane(w: number, h: number, drawn: boolean): Surface {
  const r = (v: number) => Math.round(v * 20) / 20;
  return S([1, r(w), r(h), 0, drawn ? 1 : 0], { color: 0x4e606c, color2: 0x8d9193, roughness: 0.08, wet: 0, bake: { density: 0, emit: { color: 0xffb870, intensity: 0.06 } } });
}
